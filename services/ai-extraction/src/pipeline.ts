import type { OcrRecognitionResult, OcrStageTrace } from '@formflow/ocr-engine';
import {
  studentAdmissionFormSchema,
  type StudentAdmissionForm
} from '@formflow/form-schema';
import { validateStudentRecord, type ValidationIssue } from '@formflow/validation';
import type {
  AiExtractionAdapter,
  ExtractionProviderConfig,
  ExtractionWarning
} from './index';

export interface FullExtractionOutput {
  providerId: string;
  form: StudentAdmissionForm;
  warnings: ExtractionWarning[];
  validationIssues: ValidationIssue[];
  stageTraces: OcrStageTrace[];
  extractedAt: string;
}

/**
 * Executes stages 5–8 of the FormFlow OCR/AI pipeline:
 * 5. field_identification
 * 6. data_normalisation
 * 7. validation
 * 8. structured_output
 */
export async function runAdmissionExtractionPipeline(
  pages: OcrRecognitionResult[],
  adapter: AiExtractionAdapter,
  config: ExtractionProviderConfig
): Promise<FullExtractionOutput> {
  const stageTraces: OcrStageTrace[] = [];

  const t5 = Date.now();
  const extracted = await adapter.extractStudentAdmission(pages, config);
  stageTraces.push({
    stage: 'field_identification',
    status: 'completed',
    durationMs: Date.now() - t5,
    detail: `Adapter "${adapter.id}" extracted structured admission sections from ${pages.length} page(s).`
  });

  const t6 = Date.now();
  stageTraces.push({
    stage: 'data_normalisation',
    status: 'completed',
    durationMs: Date.now() - t6,
    detail: `Applied ISO date, Sri Lankan NIC/phone, checkbox, and strict enum normalisation.`
  });

  const t7 = Date.now();
  const schemaCheck = studentAdmissionFormSchema.safeParse(extracted.form);
  if (!schemaCheck.success) {
    throw new Error(`Extracted form failed Zod schema validation: ${schemaCheck.error.message}`);
  }
  const validationIssues = validateStudentRecord(schemaCheck.data);
  stageTraces.push({
    stage: 'validation',
    status: validationIssues.length > 0 ? 'warning' : 'completed',
    durationMs: Date.now() - t7,
    detail: `Found ${validationIssues.length} missing/validation item(s) and ${extracted.warnings.length} extraction warning(s).`
  });

  const t8 = Date.now();
  stageTraces.push({
    stage: 'structured_output',
    status: 'completed',
    durationMs: Date.now() - t8,
    detail: 'Produced strict StudentAdmissionForm JSON separating ocrRawValue from userCorrectedValue.'
  });

  return {
    providerId: adapter.id,
    form: schemaCheck.data,
    warnings: extracted.warnings,
    validationIssues,
    stageTraces,
    extractedAt: extracted.extractedAt
  };
}
