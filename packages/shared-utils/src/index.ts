import type { ConfidenceLevel, FieldValueWithMeta } from '@formflow/shared-types';

export function createId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${random}`;
}

export function getEffectiveFieldValue<T>(field: FieldValueWithMeta<T>): T | null {
  if (field.userCorrectedValue !== null && field.userCorrectedValue !== undefined) {
    return field.userCorrectedValue;
  }
  return field.extractedValue;
}

export function classifyConfidence(score: number | null): ConfidenceLevel {
  if (score === null || Number.isNaN(score) || score < 0.5) {
    return 'unrecognised';
  }
  if (score >= 0.85) {
    return 'high';
  }
  return 'needs_review';
}

export function formatIsoDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function redactForLog(value: string | null | undefined): string {
  if (!value) {
    return '[empty]';
  }
  if (value.length <= 4) {
    return '***';
  }
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

export * from './pairing';
export * from './transfer';
export * from './connect';
