import type { OcrRecognitionResult } from '@formflow/ocr-engine';
import type { StudentAdmissionForm } from '@formflow/form-schema';
import { LocalRuleExtractionAdapter } from './adapters/localRuleExtractor';
import { GeminiExtractionAdapter } from './adapters/geminiExtractor';
import { OpenAiExtractionAdapter } from './adapters/openaiExtractor';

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
  form: StudentAdmissionForm;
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

export function createExtractionAdapter(providerId?: string): AiExtractionAdapter {
  const selected = providerId ?? process.env.AI_PROVIDER ?? 'local-rule';
  switch (selected) {
    case 'gemini':
      return new GeminiExtractionAdapter();
    case 'openai':
      return new OpenAiExtractionAdapter();
    default:
      return new LocalRuleExtractionAdapter();
  }
}

export function listAiProviderStatuses() {
  return [
    {
      id: 'local-rule',
      label: 'Local Rule Engine (Offline)',
      requiresConsent: false,
      configured: true
    },
    {
      id: 'gemini',
      label: 'Google Gemini Structured Extraction',
      requiresConsent: true,
      configured: Boolean(process.env.GEMINI_API_KEY)
    },
    {
      id: 'openai',
      label: 'OpenAI Structured Extraction',
      requiresConsent: true,
      configured: Boolean(process.env.OPENAI_API_KEY)
    }
  ];
}

export * from './normalizers';
export * from './pipeline';
export { LocalRuleExtractionAdapter, GeminiExtractionAdapter, OpenAiExtractionAdapter };
