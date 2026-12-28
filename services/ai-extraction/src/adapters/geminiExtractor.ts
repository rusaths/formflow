import type { OcrRecognitionResult } from '@formflow/ocr-engine';
import { studentAdmissionFormSchema } from '@formflow/form-schema';
import type {
  AiExtractionAdapter,
  ExtractionProviderConfig,
  StructuredExtractionResponse
} from '../index';

const EXTRACTION_SYSTEM_PROMPT = `You are FormFlow's strict data-extraction engine for the Sri Lankan Student Admission & Information Form (English entries only).
Rules:
1. Extract ONLY information explicitly present in the OCR text.
2. NEVER guess or invent missing values. Return null for unreadable or missing fields and set needsReview=true and confidence="unrecognised".
3. Preserve original raw OCR text in ocrRawValue.
4. Keep userCorrectedValue as null.
5. Output valid JSON strictly matching the StudentAdmissionForm schema.`;

/**
 * Google Gemini structured JSON extraction adapter.
 * Strictly gated by institutionalConsentGranted === true and server-side GEMINI_API_KEY.
 */
export class GeminiExtractionAdapter implements AiExtractionAdapter {
  readonly id = 'gemini';

  constructor(private readonly apiKey = process.env.GEMINI_API_KEY ?? '') {}

  async extractStudentAdmission(
    pages: OcrRecognitionResult[],
    config: ExtractionProviderConfig
  ): Promise<StructuredExtractionResponse> {
    if (!config.institutionalConsentGranted) {
      throw new Error(
        'CONSENT_REQUIRED: Institutional permission must be granted before sending student data to Gemini.'
      );
    }
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }

    const ocrPayload = pages
      .map((p, idx) => `--- PAGE ${idx + 1} ---\n${p.filteredLines.join('\n')}`)
      .join('\n\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      this.apiKey
    )}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: EXTRACTION_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: ocrPayload }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini extraction failed with HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = studentAdmissionFormSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Gemini returned JSON that did not match StudentAdmissionForm schema.');
    }

    return {
      providerId: this.id,
      form: validated.data,
      extractedFields: validated.data as unknown as Record<string, unknown>,
      warnings: [],
      extractedAt: new Date().toISOString()
    };
  }
}
