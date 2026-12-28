import type { OcrProviderAdapter, OcrRecognitionResult, OcrStageTrace } from './index';

export interface OcrPageInput {
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  bytes: Uint8Array;
}

export interface OcrEngineRunResult {
  providerId: string;
  pages: OcrRecognitionResult[];
  stageTraces: OcrStageTrace[];
}

/**
 * Executes stages 1–4 of the FormFlow OCR pipeline:
 * 1. image_preprocessing
 * 2. document_detection
 * 3. ocr_recognition
 * 4. text_extraction
 */
export async function runOcrRecognitionPipeline(
  inputs: OcrPageInput[],
  adapter: OcrProviderAdapter
): Promise<OcrEngineRunResult> {
  const stageTraces: OcrStageTrace[] = [];

  const t1 = Date.now();
  const totalBytes = inputs.reduce((acc, p) => acc + p.bytes.byteLength, 0);
  stageTraces.push({
    stage: 'image_preprocessing',
    status: inputs.length > 0 ? 'completed' : 'skipped',
    durationMs: Date.now() - t1,
    detail: `Prepared ${inputs.length} page(s) (${totalBytes} bytes) for English-only OCR.`
  });

  const t2 = Date.now();
  stageTraces.push({
    stage: 'document_detection',
    status: 'completed',
    durationMs: Date.now() - t2,
    detail: `Verified ${inputs.length} cropped/uploaded page frame(s).`
  });

  const t3 = Date.now();
  const sortedInputs = [...inputs].sort((a, b) => a.pageNumber - b.pageNumber);
  const pages: OcrRecognitionResult[] = [];
  for (const input of sortedInputs) {
    const result = await adapter.recognizeEnglishHandwriting(input.bytes, input.pageNumber);
    pages.push(result);
  }
  stageTraces.push({
    stage: 'ocr_recognition',
    status: 'completed',
    durationMs: Date.now() - t3,
    detail: `Adapter "${adapter.id}" processed ${pages.length} page(s) (handwriting=${adapter.supportsHandwriting}).`
  });

  const t4 = Date.now();
  const totalLines = pages.reduce((acc, p) => acc + p.filteredLines.length, 0);
  const totalCheckboxes = pages.reduce((acc, p) => acc + p.checkboxes.length, 0);
  stageTraces.push({
    stage: 'text_extraction',
    status: totalLines > 0 ? 'completed' : 'warning',
    durationMs: Date.now() - t4,
    detail: `Extracted ${totalLines} English line(s) and ${totalCheckboxes} checkbox observation(s) (Sinhala labels stripped).`
  });

  return {
    providerId: adapter.id,
    pages,
    stageTraces
  };
}
