export type OcrStage =
  | 'image_preprocessing'
  | 'document_detection'
  | 'ocr_recognition'
  | 'text_extraction'
  | 'field_identification'
  | 'data_normalisation'
  | 'validation'
  | 'structured_output';

export interface OcrToken {
  text: string;
  confidence: number | null;
  pageNumber: number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface OcrRecognitionResult {
  providerId: string;
  language: 'en';
  rawText: string;
  tokens: OcrToken[];
  processedAt: string;
}

export interface OcrProviderAdapter {
  readonly id: string;
  readonly supportsHandwriting: boolean;
  recognizeEnglishHandwriting(imageBytes: Uint8Array, pageNumber: number): Promise<OcrRecognitionResult>;
}
