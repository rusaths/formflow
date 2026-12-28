import type { OcrRecognitionResult } from '@formflow/ocr-engine';
import { studentAdmissionFormSchema } from '@formflow/form-schema';
import type {
  AiExtractionAdapter,
  ExtractionProviderConfig,
  StructuredExtractionResponse
} from '../index';

const EXTRACTION_SYSTEM_PROMPT = `You are FormFlow's strict data-extraction engine for the Sri Lankan Student Admission & Information Form (English entries only).
Never guess missing or unreadable values; set extractedValue to null, needsReview to true, and confidence to "unrecognised". Preserve ocrRawValue. Keep userCorrectedValue as null. Respond with strict JSON matching StudentAdmissionForm.`;

/**
 * OpenAI structured JSON extraction adapter.
 * Strictly gated by institutionalConsentGranted === true and server-side OPENAI_API_KEY.
 */
export class OpenAiExtractionAdapter implements AiExtractionAdapter {
  readonly id = 'openai';

  constructor(private readonly apiKey = process.env.OPENAI_API_KEY ?? '') {}

  async extractStudentAdmission(
    pages: OcrRecognitionResult[],
    config: ExtractionProviderConfig
  ): Promise<StructuredExtractionResponse> {
    if (!config.institutionalConsentGranted) {
      throw new Error(
        'CONSENT_REQUIRED: Institutional permission must be granted before sending student data to OpenAI.'
      );
    }
    if (!this.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured on the server.');
    }

    const ocrPayload = pages
      .map((p, idx) => `--- PAGE ${idx + 1} ---\n${p.filteredLines.join('\n')}`)
      .join('\n\n');

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: EXTRACTION_SYSTEM_PROMPT },
          { role: 'user', content: ocrPayload }
        ]
      })
    });

    if (!res.ok) {
      throw new Error(`OpenAI extraction failed with HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = json.choices?.[0]?.message?.content ?? '{}';
    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = studentAdmissionFormSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('OpenAI returned JSON that did not match StudentAdmissionForm schema.');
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
