import type { OcrProviderAdapter, OcrRecognitionResult, OcrToken } from '../index';
import type { CheckboxObservation } from '../filters';
import { normalizeOcrLines } from '../filters';

interface AzureAnalyzeResponse {
  analyzeResult?: {
    content?: string;
    pages?: Array<{
      pageNumber: number;
      words?: Array<{
        content: string;
        confidence?: number;
        polygon?: number[];
      }>;
      selectionMarks?: Array<{
        state: 'selected' | 'unselected';
        confidence?: number;
        polygon?: number[];
      }>;
      lines?: Array<{
        content: string;
        polygon?: number[];
      }>;
    }>;
  };
}

/**
 * Azure Document Intelligence handwriting-capable adapter (prebuilt-read).
 * Credentials remain strictly server-side (AZURE_DOC_INTEL_ENDPOINT & AZURE_DOC_INTEL_KEY).
 */
export class AzureDocumentIntelligenceAdapter implements OcrProviderAdapter {
  readonly id = 'azure-document-intelligence';
  readonly supportsHandwriting = true;

  constructor(
    private readonly endpoint = process.env.AZURE_DOC_INTEL_ENDPOINT ?? '',
    private readonly apiKey = process.env.AZURE_DOC_INTEL_KEY ?? ''
  ) {}

  async recognizeEnglishHandwriting(
    imageBytes: Uint8Array,
    pageNumber: number
  ): Promise<OcrRecognitionResult> {
    if (!this.endpoint || !this.apiKey) {
      throw new Error(
        'Azure Document Intelligence credentials missing. Set AZURE_DOC_INTEL_ENDPOINT and AZURE_DOC_INTEL_KEY on the server.'
      );
    }

    const base = this.endpoint.replace(/\/+$/, '');
    const submitUrl = `${base}/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30&locale=en-US`;
    const bodyBase64 = Buffer.from(imageBytes).toString('base64');

    const submitRes = await fetch(submitUrl, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': this.apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ base64Source: bodyBase64 })
    });

    if (!submitRes.ok) {
      throw new Error(`Azure OCR submit failed with status ${submitRes.status}`);
    }

    const operationLocation = submitRes.headers.get('operation-location');
    if (!operationLocation) {
      throw new Error('Azure OCR response missing operation-location header');
    }

    let resultJson: AzureAnalyzeResponse | null = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const pollRes = await fetch(operationLocation, {
        headers: { 'Ocp-Apim-Subscription-Key': this.apiKey }
      });
      if (!pollRes.ok) {
        throw new Error(`Azure OCR poll failed with status ${pollRes.status}`);
      }
      const statusPayload = (await pollRes.json()) as { status?: string } & AzureAnalyzeResponse;
      if (statusPayload.status === 'succeeded') {
        resultJson = statusPayload;
        break;
      }
      if (statusPayload.status === 'failed') {
        throw new Error('Azure OCR analysis job failed');
      }
    }

    if (!resultJson?.analyzeResult) {
      throw new Error('Azure OCR timed out before returning results');
    }

    const rawText = resultJson.analyzeResult.content ?? '';
    const filteredLines = normalizeOcrLines(rawText);
    const tokens: OcrToken[] = [];
    const checkboxes: CheckboxObservation[] = [];

    for (const page of resultJson.analyzeResult.pages ?? []) {
      for (const word of page.words ?? []) {
        tokens.push({
          text: word.content,
          confidence: typeof word.confidence === 'number' ? word.confidence : null,
          pageNumber
        });
      }
      for (const mark of page.selectionMarks ?? []) {
        checkboxes.push({
          label: `selection_mark_${checkboxes.length + 1}`,
          checked: mark.state === 'selected',
          pageNumber,
          confidence: typeof mark.confidence === 'number' ? mark.confidence : null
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
      diagnostics: ['Recognised using Azure Document Intelligence prebuilt-read (en-US).'],
      processedAt: new Date().toISOString()
    };
  }
}
