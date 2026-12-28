import type { FieldValueWithMeta } from '@formflow/shared-types';
import {
  ADDRESS_TYPE_OPTIONS,
  ETHNICITY_OPTIONS,
  GENDER_OPTIONS,
  GUARDIAN_RELATIONSHIP_OPTIONS,
  GUARDIAN_TITLE_OPTIONS,
  HOUSEHOLD_INCOME_OPTIONS,
  RELIGION_OPTIONS,
  TRAVEL_MODE_OPTIONS,
  type AddressTypeOption,
  type EthnicityOption,
  type GenderOption,
  type GuardianRelationshipOption,
  type GuardianTitleOption,
  type HouseholdIncomeOption,
  type ReligionOption,
  type TravelModeOption
} from '@formflow/form-schema';
import {
  isValidSriLankanNic,
  normalizeDateToIso,
  normalizeSriLankanPhone
} from '@formflow/validation';
import { classifyConfidence } from '@formflow/shared-utils';

const UNREADABLE_PATTERNS = new Set([
  '?',
  '??',
  '???',
  'n/a',
  'na',
  '-',
  '--',
  '...',
  'illegible',
  'unreadable',
  '[unreadable]',
  '[illegible]',
  'unclear'
]);

export function isUnreadableText(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (UNREADABLE_PATTERNS.has(trimmed.toLowerCase())) return true;
  // Pure dots/underscores from blank form lines
  if (/^[._\-\s]+$/.test(trimmed)) return true;
  return false;
}

export function buildFieldMeta<T>(
  rawText: string | null,
  normalizedValue: T | null,
  confidenceScore: number | null,
  sourcePage?: number,
  notes?: string
): FieldValueWithMeta<T> {
  if (normalizedValue === null) {
    return {
      ocrRawValue: rawText && rawText.trim() ? rawText.trim() : null,
      extractedValue: null,
      userCorrectedValue: null,
      confidence: 'unrecognised',
      confidenceScore: rawText ? (confidenceScore ?? 0.2) : null,
      needsReview: true,
      sourcePage,
      notes
    };
  }

  const level = classifyConfidence(confidenceScore);
  return {
    ocrRawValue: rawText && rawText.trim() ? rawText.trim() : String(normalizedValue),
    extractedValue: normalizedValue,
    userCorrectedValue: null,
    confidence: level,
    confidenceScore,
    needsReview: level !== 'high',
    sourcePage,
    notes
  };
}

export function normalizeStringValue(raw: string | null | undefined): string | null {
  if (isUnreadableText(raw)) return null;
  return raw!.trim().replace(/\s{2,}/g, ' ');
}

export function normalizeDateField(raw: string | null | undefined): {
  value: string | null;
  valid: boolean;
} {
  const cleaned = normalizeStringValue(raw);
  if (!cleaned) return { value: null, valid: false };
  const iso = normalizeDateToIso(cleaned);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return { value: iso, valid: true };
    }
  }
  return { value: null, valid: false };
}

export function normalizePhoneField(raw: string | null | undefined): {
  value: string | null;
  valid: boolean;
} {
  const cleaned = normalizeStringValue(raw);
  if (!cleaned) return { value: null, valid: false };
  const norm = normalizeSriLankanPhone(cleaned);
  if (/^(?:\+94|0)\d{9}$/.test(norm)) {
    return { value: norm, valid: true };
  }
  // Keep digits-only raw if partially readable, but mark invalid for review
  const digits = cleaned.replace(/[^\d+]/g, '');
  return digits.length >= 7 ? { value: digits, valid: false } : { value: null, valid: false };
}

export function normalizeNicField(raw: string | null | undefined): {
  value: string | null;
  valid: boolean;
} {
  const cleaned = normalizeStringValue(raw);
  if (!cleaned) return { value: null, valid: false };
  const compact = cleaned.replace(/\s+/g, '').toUpperCase();
  if (isValidSriLankanNic(compact)) {
    return { value: compact, valid: true };
  }
  return { value: null, valid: false };
}

export function matchExactEnum<T extends string>(
  raw: string | null | undefined,
  options: readonly T[]
): T | null {
  const cleaned = normalizeStringValue(raw);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const opt of options) {
    if (opt.toLowerCase() === lower) {
      return opt;
    }
  }
  return null;
}

export function parseYesNo(raw: string | null | undefined): boolean | null {
  const cleaned = normalizeStringValue(raw);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (['yes', 'y', 'true', 'checked', 'present'].includes(lower)) return true;
  if (['no', 'n', 'false', 'unchecked', 'absent'].includes(lower)) return false;
  return null;
}

export const ENUM_LOOKUP = {
  gender: GENDER_OPTIONS as readonly GenderOption[],
  ethnicity: ETHNICITY_OPTIONS as readonly EthnicityOption[],
  religion: RELIGION_OPTIONS as readonly ReligionOption[],
  addressType: ADDRESS_TYPE_OPTIONS as readonly AddressTypeOption[],
  travelMode: TRAVEL_MODE_OPTIONS as readonly TravelModeOption[],
  guardianTitle: GUARDIAN_TITLE_OPTIONS as readonly GuardianTitleOption[],
  guardianRelationship: GUARDIAN_RELATIONSHIP_OPTIONS as readonly GuardianRelationshipOption[],
  householdIncome: HOUSEHOLD_INCOME_OPTIONS as readonly HouseholdIncomeOption[]
};
