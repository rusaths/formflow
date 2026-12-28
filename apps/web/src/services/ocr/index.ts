import type { StudentRecord } from '@formflow/form-schema';

export interface WebOcrClientConfig {
  apiBaseUrl: string;
}

export interface OcrStageTraceItem {
  stage: string;
  status: string;
  durationMs: number;
  detail: string;
}

export interface OcrRunSummary {
  studentId: string;
  ocrProviderId: string;
  aiProviderId: string;
  pages: Array<{
    pageNumber: number;
    rawText: string;
    filteredLines: string[];
    tokenCount: number;
    checkboxCount: number;
    diagnostics: string[];
    processedAt: string;
  }>;
  stageTraces: OcrStageTraceItem[];
  warnings: Array<{
    fieldPath: string;
    reason: string;
    severity: 'info' | 'warning' | 'error';
  }>;
  validationIssueCount: number;
  completedAt: string;
}

export function getWebOcrConfig(): WebOcrClientConfig {
  return {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'
  };
}

export async function runStudentOcrApi(
  studentId: string,
  options: {
    ocrProvider?: string;
    aiProvider?: string;
    institutionalConsentGranted?: boolean;
  } = {}
): Promise<{ student: StudentRecord; ocrRun: OcrRunSummary }> {
  const { apiBaseUrl } = getWebOcrConfig();
  const res = await fetch(`${apiBaseUrl}/api/students/${studentId}/ocr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `OCR pipeline failed (HTTP ${res.status})`);
  }
  return (await res.json()) as { student: StudentRecord; ocrRun: OcrRunSummary };
}

export async function fetchStudentOcrRunApi(studentId: string): Promise<OcrRunSummary | null> {
  const { apiBaseUrl } = getWebOcrConfig();
  try {
    const res = await fetch(`${apiBaseUrl}/api/students/${studentId}/ocr`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ocrRun: OcrRunSummary };
    return data.ocrRun;
  } catch {
    return null;
  }
}

export async function runBatchOcrApi(
  batchId: string,
  options: {
    ocrProvider?: string;
    aiProvider?: string;
    institutionalConsentGranted?: boolean;
  } = {}
): Promise<{
  batchId: string;
  processedCount: number;
  results: Array<{ studentId: string; status: 'ok' | 'error'; message?: string }>;
}> {
  const { apiBaseUrl } = getWebOcrConfig();
  const res = await fetch(`${apiBaseUrl}/api/batches/${batchId}/ocr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Batch OCR failed (HTTP ${res.status})`);
  }
  return (await res.json()) as {
    batchId: string;
    processedCount: number;
    results: Array<{ studentId: string; status: 'ok' | 'error'; message?: string }>;
  };
}
