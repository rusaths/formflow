import type { ReviewedFields } from '../storage/database';

export interface OcrResult {
  text: string;
  confidence?: number;
  engine: 'tesseract' | 'vision' | 'text-detector' | 'manual';
  warning?: string;
}

export function emptyFields(): ReviewedFields {
  return {
    fullName: '',
    nameWithInitials: '',
    dateOfBirth: '',
    gender: '',
    nicOrBirthCertNo: '',
    gradeApplying: '',
    medium: '',
    guardianName: '',
    guardianPhone: '',
    address: '',
    previousSchool: '',
    notes: ''
  };
}

/** Extracts candidate admission fields from raw OCR lines using label patterns. */
export function parseAdmissionFields(rawText: string, existing?: Partial<ReviewedFields>): ReviewedFields {
  const base: ReviewedFields = { ...emptyFields(), ...existing };
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const pick = (patterns: RegExp[]): string => {
    for (const line of lines) {
      for (const pattern of patterns) {
        const match = line.match(pattern);
        if (match && match[1]) return match[1].trim();
      }
    }
    // Printed forms often have dotted blanks, or the value on the line below the label.
    const tail = String.raw`\s*[:\-]\s*(.+)$`;
    for (const [i, line] of lines.entries()) {
      for (const pattern of patterns) {
        const loose = new RegExp(pattern.source.replace(tail, '') + String.raw`(?:\s*[:.\-_|=]+\s*|\s{2,}|\s*$)(.*)$`, 'i');
        const match = line.match(loose);
        if (!match) continue;
        const below = lines[i + 1] ?? '';
        const value = match[1]?.trim() || (below.includes(':') ? '' : below);
        if (value) return value;
      }
    }
    return '';
  };

  const fullName = pick([/^(?:full\s*name|student\s*name|name\s*in\s*full)\s*[:\-]\s*(.+)$/i]);
  const nameWithInitials = pick([/^(?:name\s*with\s*initials|initials)\s*[:\-]\s*(.+)$/i]);
  const dateOfBirth =
    pick([/^(?:date\s*of\s*birth|dob|birth\s*date)\s*[:\-]\s*(.+)$/i]) ||
    (rawText.match(/\b(\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]\d{4})\b/)?.[1] ?? '');
  const gender =
    pick([/^(?:gender|sex)\s*[:\-]\s*(.+)$/i]) ||
    (rawText.match(/\b(male|female)\b/i)?.[1] ?? '');
  const nicOrBirthCertNo = pick([/^(?:nic|birth\s*cert(?:ificate)?(?:\s*no)?|bc\s*no)\s*[:\-]\s*(.+)$/i]);
  const gradeApplying = pick([/^(?:grade|class|grade\s*applying)\s*[:\-]\s*(.+)$/i]);
  const medium = pick([/^(?:medium|language)\s*[:\-]\s*(.+)$/i]);
  const guardianName = pick([/^(?:guardian|parent|father|mother)(?:\s*name)?\s*[:\-]\s*(.+)$/i]);
  const guardianPhone =
    pick([/^(?:phone|mobile|tel|contact(?:\s*no)?)\s*[:\-]\s*(.+)$/i]) ||
    (rawText.match(/\b(?:0\d{9}|\+94\d{9})\b/)?.[0] ?? '');
  const address = pick([/^(?:address|residence)\s*[:\-]\s*(.+)$/i]);
  const previousSchool = pick([/^(?:previous\s*school|last\s*school|school)\s*[:\-]\s*(.+)$/i]);

  return {
    fullName: base.fullName || fullName,
    nameWithInitials: base.nameWithInitials || nameWithInitials,
    dateOfBirth: base.dateOfBirth || dateOfBirth,
    gender: base.gender || gender,
    nicOrBirthCertNo: base.nicOrBirthCertNo || nicOrBirthCertNo,
    gradeApplying: base.gradeApplying || gradeApplying,
    medium: base.medium || medium,
    guardianName: base.guardianName || guardianName,
    guardianPhone: base.guardianPhone || guardianPhone,
    address: base.address || address,
    previousSchool: base.previousSchool || previousSchool,
    notes: base.notes
  };
}

export interface ValidationIssue {
  field: keyof ReviewedFields;
  message: string;
}

export function validateReviewedFields(fields: ReviewedFields): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!fields.fullName.trim() && !fields.nameWithInitials.trim()) {
    issues.push({ field: 'fullName', message: 'Enter either Full Name or Name with Initials.' });
  }
  if (!fields.dateOfBirth.trim()) {
    issues.push({ field: 'dateOfBirth', message: 'Date of Birth is recommended before EMIS entry.' });
  }
  if (!fields.gradeApplying.trim()) {
    issues.push({ field: 'gradeApplying', message: 'Grade Applying is required.' });
  }
  if (fields.guardianPhone.trim() && !/^[+\d\s()-]{7,20}$/.test(fields.guardianPhone.trim())) {
    issues.push({ field: 'guardianPhone', message: 'Guardian phone number format looks invalid.' });
  }
  return issues;
}

interface TesseractWorkerLike {
  recognize(image: string): Promise<{ data?: { text?: string; confidence?: number } }>;
  terminate(): Promise<unknown>;
}

interface TesseractModule {
  createWorker(lang: string, oem: number, options: Record<string, unknown>): Promise<TesseractWorkerLike>;
}

let sharedWorkerPromise: Promise<TesseractWorkerLike> | null = null;

async function getTesseractWorker(): Promise<TesseractWorkerLike> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = (async () => {
      const mod = (await import('tesseract.js')) as unknown as TesseractModule & { default?: TesseractModule };
      const createWorker = mod.default?.createWorker ?? mod.createWorker;
      // Manifest V3 forbids remote code, so every OCR file is loaded from the extension itself.
      return createWorker('eng', 1, {
        workerPath: chrome.runtime.getURL('ocr/worker.min.js'),
        corePath: chrome.runtime.getURL('ocr/core'),
        langPath: chrome.runtime.getURL('ocr/lang'),
        workerBlobURL: false
      });
    })();
  }
  try {
    return await sharedWorkerPromise;
  } catch (error) {
    sharedWorkerPromise = null;
    throw error;
  }
}

export async function terminateOcrWorker(): Promise<void> {
  const current = sharedWorkerPromise;
  sharedWorkerPromise = null;
  if (!current) return;
  try {
    const worker = await current;
    await worker.terminate();
  } catch {
    // Ignore cleanup errors on already-closed workers.
  }
}

// Google Cloud Vision reads handwriting and Sinhala. The key stays in this browser.
async function recognizeWithVision(dataUrl: string, key: string): Promise<OcrResult> {
  const response = await fetch('https://vision.googleapis.com/v1/images:annotate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ requests: [{ image: { content: dataUrl.split(',')[1] }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }] }] })
  });
  const body = await response.json();
  const problem = body.error ?? body.responses?.[0]?.error;
  if (problem) throw new Error(problem.message);
  return { text: (body.responses?.[0]?.fullTextAnnotation?.text ?? '').trim(), engine: 'vision' };
}

/** Runs OCR. On failure the reviewer can still type the fields. */
export async function recognizePageImage(dataUrl: string): Promise<OcrResult> {
  try {
    const key = localStorage.getItem('ff-vision-key');
    if (key) return await recognizeWithVision(dataUrl, key);
    const worker = await getTesseractWorker();
    const out = await worker.recognize(dataUrl);
    return {
      text: (out.data?.text ?? '').trim(),
      confidence: typeof out.data?.confidence === 'number' ? Math.round(out.data.confidence) : undefined,
      engine: 'tesseract'
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { text: '', engine: 'manual', warning: `OCR could not run (${reason}). Type the fields manually.` };
  }
}
