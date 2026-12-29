import type { ReviewedFields } from '../storage/database';

export interface OcrResult {
  text: string;
  confidence?: number;
  engine: 'tesseract' | 'text-detector' | 'manual';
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

let sharedWorkerPromise: Promise<TesseractWorkerLike> | null = null;

async function getTesseractWorker(): Promise<TesseractWorkerLike | null> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = (async () => {
      // Dynamic import via variable avoids static bundler resolution if tesseract.js is optional.
      const pkg = 'tesseract.js';
      const mod = (await import(/* @vite-ignore */ pkg)) as {
        createWorker?: (lang?: string) => Promise<TesseractWorkerLike>;
      };
      if (typeof mod.createWorker !== 'function') {
        throw new Error('createWorker unavailable');
      }
      return await mod.createWorker('eng');
    })();
  }
  try {
    return await sharedWorkerPromise;
  } catch {
    sharedWorkerPromise = null;
    return null;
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

async function runBrowserTextDetector(dataUrl: string): Promise<string | null> {
  const Detector = (globalThis as { TextDetector?: new () => { detect(img: ImageBitmap): Promise<Array<{ rawValue?: string }>> } }).TextDetector;
  if (!Detector) return null;
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const detector = new Detector();
    const blocks = await detector.detect(bitmap);
    return blocks.map((b) => b.rawValue ?? '').filter(Boolean).join('\n');
  } finally {
    bitmap.close();
  }
}

/**
 * Runs on-device OCR using Tesseract.js if installed, falling back to Chromium's
 * native TextDetector API, and finally allowing manual transcription if neither is available.
 */
export async function recognizePageImage(dataUrl: string): Promise<OcrResult> {
  const worker = await getTesseractWorker();
  if (worker) {
    const out = await worker.recognize(dataUrl);
    return {
      text: (out.data?.text ?? '').trim(),
      confidence: typeof out.data?.confidence === 'number' ? Math.round(out.data.confidence) : undefined,
      engine: 'tesseract'
    };
  }

  try {
    const detected = await runBrowserTextDetector(dataUrl);
    if (detected !== null) {
      return {
        text: detected.trim(),
        engine: 'text-detector',
        warning: detected.trim()
          ? 'Used browser TextDetector. Review handwriting carefully.'
          : 'No text detected automatically. Type or edit fields manually.'
      };
    }
  } catch {
    // Fall through to manual mode.
  }

  return {
    text: '',
    engine: 'manual',
    warning:
      'On-device Tesseract worker is not installed yet (run: corepack pnpm --filter @formflow/extension add tesseract.js). You can still type or paste text and edit fields manually.'
  };
}
