import type { OcrProviderAdapter, OcrRecognitionResult, OcrToken } from '../index';
import { detectCheckboxesInLines, normalizeOcrLines } from '../filters';

interface VisionAnnotateResponse {
  responses?: Array<{
    fullTextAnnotation?: {
      text?: string;
      pages?: Array<{
        blocks?: Array<{
          paragraphs?: Array<{
            words?: Array<{
              confidence?: number;
              symbols?: Array<{ text?: string }>;
            }>;
          }>;
        }>;
      }>;
    };
    error?: { message?: string };
  }>;
}

/**
 * Google Cloud Vision DOCUMENT_TEXT_DETECTION adapter with English language hint.
 * Reads GOOGLE_VISION_API_KEY strictly on the server.
 */
export class GoogleVisionOcrAdapter implements OcrProviderAdapter {
  readonly id = 'google-vision';
  readonly supportsHandwriting = true;

  constructor(private readonly apiKey = process.env.GOOGLE_VISION_API_KEY ?? '') {}

  async recognizeEnglishHandwriting(
    imageBytes: Uint8Array,
    pageNumber: number
  ): Promise<OcrRecognitionResult> {
    if (!this.apiKey) {
      throw new Error(
        'Google Cloud Vision API key missing. Set GOOGLE_VISION_API_KEY on the server.'
      );
    }

    const endpoint = `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(
      this.apiKey
    )}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: { content: Buffer.from(imageBytes).toString('base64') },
            features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
            imageContext: { languageHints: ['en'] }
          }
        ]
      })
    });

    if (!res.ok) {
      throw new Error(`Google Vision OCR failed with status ${res.status}`);
    }

    const json = (await res.json()) as VisionAnnotateResponse;
    const first = json.responses?.[0];
    if (first?.error?.message) {
      throw new Error(`Google Vision error: ${first.error.message}`);
    }

    const rawText = first?.fullTextAnnotation?.text ?? '';
    const filteredLines = normalizeOcrLines(rawText);
    const checkboxes = detectCheckboxesInLines(filteredLines, pageNumber);

    const tokens: OcrToken[] = [];
    for (const page of first?.fullTextAnnotation?.pages ?? []) {
      for (const block of page.blocks ?? []) {
        for (const para of block.paragraphs ?? []) {
          for (const word of para.words ?? []) {
            const wordText = (word.symbols ?? []).map((s) => s.text ?? '').join('');
            if (!wordText) continue;
            tokens.push({
              text: wordText,
              confidence: typeof word.confidence === 'number' ? word.confidence : null,
              pageNumber
            });
          }
        }
      }
    }

    return {
      providerId: this.id,
      pageNumber,
      language: 'en',
      rawText,
      filteredLines,
      tokens,
      checkboxes,
      diagnostics: ['Recognised using Google Cloud Vision DOCUMENT_TEXT_DETECTION (en hint).'],
      processedAt: new Date().toISOString()
    };
  }
}
