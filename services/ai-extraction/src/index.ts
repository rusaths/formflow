import type { OcrRecognitionResult } from '@formflow/ocr-engine';

export interface ExtractionWarning {
  fieldPath: string;
  reason: string;
  severity: 'info' | 'warning' | 'error';
}

export interface ExtractionProviderConfig {
  providerId: string;
  institutionalConsentGranted: boolean;
}

export interface StructuredExtractionResponse {
  providerId: string;
  extractedFields: Record<string, unknown>;
  warnings: ExtractionWarning[];
  extractedAt: string;
}

export interface AiExtractionAdapter {
  readonly id: string;
  extractStudentAdmission(
    pages: OcrRecognitionResult[],
    config: ExtractionProviderConfig
  ): Promise<StructuredExtractionResponse>;
}
