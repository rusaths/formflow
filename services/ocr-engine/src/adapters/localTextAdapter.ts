import type { OcrProviderAdapter, OcrRecognitionResult, OcrToken } from '../index';
import { detectCheckboxesInLines, normalizeOcrLines } from '../filters';

function isMostlyPrintableText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  // Detect common binary image/PDF magic headers
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return false; // JPEG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return false; // PNG
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return false; // PDF

  const sampleSize = Math.min(bytes.length, 512);
  let printable = 0;
  for (let i = 0; i < sampleSize; i++) {
    const b = bytes[i]!;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126)) {
      printable += 1;
    }
  }
  return printable / sampleSize > 0.85;
}

/**
 * Local development adapter.
 *
 * IMPORTANT: Never invents fake student data for binary images. If a plain UTF-8
 * English transcription payload is passed (used in offline tests/dev pipelines),
 * it tokenizes and preserves it faithfully. For raw JPEG/PNG/PDF bytes without
 * a configured handwriting OCR provider, it returns an empty result with an
 * explicit diagnostic warning.
 */
export class LocalStubOcrAdapter implements OcrProviderAdapter {
  readonly id = 'local-stub';
  readonly supportsHandwriting = false;

  async recognizeEnglishHandwriting(
    imageBytes: Uint8Array,
    pageNumber: number
  ): Promise<OcrRecognitionResult> {
    if (!isMostlyPrintableText(imageBytes)) {
      return {
        providerId: this.id,
        pageNumber,
        language: 'en',
        rawText: '',
        filteredLines: [],
        tokens: [],
        checkboxes: [],
        diagnostics: [
          'No live handwriting OCR provider configured (OCR_PROVIDER=local-stub). Configure azure-document-intelligence or google-vision on the server to recognise scanned JPEG/PNG/PDF handwriting.'
        ],
        processedAt: new Date().toISOString()
      };
    }

    const rawText = new TextDecoder('utf-8').decode(imageBytes);
    const filteredLines = normalizeOcrLines(rawText);
    const checkboxes = detectCheckboxesInLines(filteredLines, pageNumber);

    const tokens: OcrToken[] = [];
    for (const line of filteredLines) {
      for (const word of line.split(/\s+/)) {
        if (!word) continue;
        tokens.push({
          text: word,
          confidence: 0.9,
          pageNumber
        });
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
      diagnostics: [
        'Processed English text input using local-stub adapter (Sinhala script filtered).'
      ],
      processedAt: new Date().toISOString()
    };
  }
}
