import {
  createOcrAdapter,
  runOcrRecognitionPipeline,
  type OcrPageInput
} from '@formflow/ocr-engine';
import {
  createExtractionAdapter,
  runAdmissionExtractionPipeline
} from '@formflow/ai-extraction';
import type { FieldValueWithMeta } from '@formflow/shared-types';
import type { StudentAdmissionForm, StudentRecord } from '@formflow/form-schema';
import type { StoredOcrRun } from './store/fileStore';
import type { DataStore } from './store/types';

function isFieldMeta(val: unknown): val is FieldValueWithMeta<unknown> {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    'ocrRawValue' in (val as Record<string, unknown>) &&
    'extractedValue' in (val as Record<string, unknown>) &&
    'userCorrectedValue' in (val as Record<string, unknown>)
  );
}

/**
 * Merges newly extracted OCR/AI values into an existing form while ALWAYS
 * preserving any userCorrectedValue that staff previously entered.
 */
function mergeFormPreservingCorrections<T>(existing: T, incoming: T): T {
  if (isFieldMeta(existing) && isFieldMeta(incoming)) {
    const hasUserCorrection =
      existing.userCorrectedValue !== null && existing.userCorrectedValue !== undefined;
    return {
      ...incoming,
      userCorrectedValue: hasUserCorrection ? existing.userCorrectedValue : null,
      needsReview: hasUserCorrection ? false : incoming.needsReview
    } as unknown as T;
  }

  if (Array.isArray(existing) && Array.isArray(incoming)) {
    return incoming.map((item, idx) =>
      idx < existing.length ? mergeFormPreservingCorrections(existing[idx], item) : item
    ) as unknown as T;
  }

  if (
    existing &&
    incoming &&
    typeof existing === 'object' &&
    typeof incoming === 'object'
  ) {
    const result: Record<string, unknown> = { ...(existing as Record<string, unknown>) };
    for (const [key, val] of Object.entries(incoming as Record<string, unknown>)) {
      result[key] =
        key in result ? mergeFormPreservingCorrections(result[key], val) : val;
    }
    return result as T;
  }

  return incoming;
}

export interface RunOcrOptions {
  ocrProvider?: string;
  aiProvider?: string;
  institutionalConsentGranted?: boolean;
}

export async function executeStudentOcrPipeline(
  store: DataStore,
  studentId: string,
  options: RunOcrOptions = {}
): Promise<{ student: StudentRecord; ocrRun: StoredOcrRun }> {
  const existing = await store.getStudent(studentId);
  if (!existing) {
    throw new Error('STUDENT_NOT_FOUND');
  }
  if (existing.pages.length === 0) {
    throw new Error('NO_PAGES_ATTACHED');
  }

  const pageInputs: OcrPageInput[] = [];
  for (const page of existing.pages) {
    const content = await store.readPageContent(studentId, page.id);
    if (!content) continue;
    pageInputs.push({
      pageNumber: page.pageNumber,
      mimeType: page.mimeType,
      bytes: new Uint8Array(content.buffer)
    });
  }

  if (pageInputs.length === 0) {
    throw new Error('PAGE_FILES_MISSING');
  }

  await store.updateStudent(studentId, { processingStatus: 'ocr_processing' });

  try {
    const ocrAdapter = createOcrAdapter(options.ocrProvider);
    const ocrResult = await runOcrRecognitionPipeline(pageInputs, ocrAdapter);

    const aiAdapter = createExtractionAdapter(options.aiProvider);
    const consent =
      options.institutionalConsentGranted ?? process.env.INSTITUTIONAL_AI_CONSENT === 'true';

    const extraction = await runAdmissionExtractionPipeline(ocrResult.pages, aiAdapter, {
      providerId: aiAdapter.id,
      institutionalConsentGranted: consent
    });

    const mergedForm: StudentAdmissionForm = mergeFormPreservingCorrections(
      existing.form,
      extraction.form
    );

    const updatedStudent = await store.updateStudent(studentId, {
      form: mergedForm,
      processingStatus: 'awaiting_review',
      sectionStatuses: {
        identity: 'awaiting_review',
        contacts: 'awaiting_review',
        guardians_siblings: 'awaiting_review',
        special_needs: 'awaiting_review',
        socioeconomic: 'awaiting_review'
      }
    });

    const ocrRun: StoredOcrRun = {
      studentId,
      ocrProviderId: ocrResult.providerId,
      aiProviderId: extraction.providerId,
      pages: ocrResult.pages.map((p, idx) => ({
        pageNumber: idx + 1,
        rawText: p.rawText,
        filteredLines: p.filteredLines,
        tokenCount: p.tokens.length,
        checkboxCount: p.checkboxes.length,
        diagnostics: p.diagnostics,
        processedAt: p.processedAt
      })),
      stageTraces: [...ocrResult.stageTraces, ...extraction.stageTraces],
      warnings: extraction.warnings,
      validationIssueCount: extraction.validationIssues.length,
      completedAt: new Date().toISOString()
    };

    await store.saveOcrRun(ocrRun);

    return {
      student: updatedStudent!,
      ocrRun
    };
  } catch (err) {
    await store.updateStudent(studentId, { processingStatus: 'error' });
    throw err;
  }
}
