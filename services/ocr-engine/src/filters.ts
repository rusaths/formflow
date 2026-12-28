export interface CheckboxObservation {
  label: string;
  checked: boolean;
  pageNumber: number;
  confidence: number | null;
}

const SINHALA_UNICODE_REGEX = /[\u0D80-\u0DFF]+/g;

/**
 * Removes Sinhala Unicode script blocks from mixed bilingual form lines so
 * downstream field identification only sees English labels and handwritten text.
 */
export function stripSinhalaText(input: string): string {
  return input
    .replace(SINHALA_UNICODE_REGEX, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function normalizeOcrLines(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => stripSinhalaText(line))
    .filter((line) => line.length > 0);
}

/**
 * Detects checkbox selections written in OCR text using common symbols
 * produced by handwriting OCR engines: [x], [X], (x), ☑, ✓, ✔, ☒ vs [ ], ☐, □.
 */
export function detectCheckboxesInLines(
  lines: string[],
  pageNumber: number
): CheckboxObservation[] {
  const results: CheckboxObservation[] = [];
  const pattern = /(\[[xX✓✔\s]\]|[☑☒✓✔☐□])\s*([A-Za-z0-9][A-Za-z0-9 /&().'-]{0,48})/g;

  for (const line of lines) {
    let match: RegExpExecArray | null;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(line)) !== null) {
      const marker = match[1]!;
      const label = match[2]!.trim().replace(/[:.,;]+$/, '').trim();
      if (!label) continue;
      const checked =
        marker === '☑' ||
        marker === '☒' ||
        marker === '✓' ||
        marker === '✔' ||
        /^\[[xX✓✔]\]$/.test(marker);
      results.push({
        label,
        checked,
        pageNumber,
        confidence: checked ? 0.88 : 0.82
      });
    }
  }

  return results;
}
