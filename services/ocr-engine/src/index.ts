import type { CheckboxObservation } from './filters';
import { LocalStubOcrAdapter } from './adapters/localTextAdapter';
import { AzureDocumentIntelligenceAdapter } from './adapters/azureAdapter';
import { GoogleVisionOcrAdapter } from './adapters/googleVisionAdapter';

export type OcrStage =
  | 'image_preprocessing'
  | 'document_detection'
  | 'ocr_recognition'
  | 'text_extraction'
  | 'field_identification'
  | 'data_normalisation'
  | 'validation'
  | 'structured_output';

export interface OcrStageTrace {
  stage: OcrStage;
  status: 'completed' | 'warning' | 'skipped' | 'failed';
  durationMs: number;
  detail: string;
}

export interface OcrToken {
  text: string;
  confidence: number | null;
  pageNumber: number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface OcrRecognitionResult {
  providerId: string;
  pageNumber: number;
  language: 'en';
  rawText: string;
  filteredLines: string[];
  tokens: OcrToken[];
  checkboxes: CheckboxObservation[];
  diagnostics: string[];
  processedAt: string;
}

export interface OcrProviderAdapter {
  readonly id: string;
  readonly supportsHandwriting: boolean;
  recognizeEnglishHandwriting(imageBytes: Uint8Array, pageNumber: number): Promise<OcrRecognitionResult>;
}

export function createOcrAdapter(providerId?: string): OcrProviderAdapter {
  const selected = providerId ?? process.env.OCR_PROVIDER ?? 'local-stub';
  switch (selected) {
    case 'azure-document-intelligence':
      return new AzureDocumentIntelligenceAdapter();
    case 'google-vision':
      return new GoogleVisionOcrAdapter();
    default:
      return new LocalStubOcrAdapter();
  }
}

export function listOcrProviderStatuses() {
  return [
    {
      id: 'local-stub',
      label: 'Local Development Adapter',
      supportsHandwriting: false,
      configured: true
    },
    {
      id: 'azure-document-intelligence',
      label: 'Azure Document Intelligence (prebuilt-read)',
      supportsHandwriting: true,
      configured: Boolean(process.env.AZURE_DOC_INTEL_ENDPOINT && process.env.AZURE_DOC_INTEL_KEY)
    },
    {
      id: 'google-vision',
      label: 'Google Cloud Vision (DOCUMENT_TEXT_DETECTION)',
      supportsHandwriting: true,
      configured: Boolean(process.env.GOOGLE_VISION_API_KEY)
    }
  ];
}

export * from './filters';
export * from './pipeline';
export { LocalStubOcrAdapter, AzureDocumentIntelligenceAdapter, GoogleVisionOcrAdapter };
