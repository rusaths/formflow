import { RotateCcw } from 'lucide-react';
import type { ConfidenceLevel, FieldValueWithMeta } from '@formflow/shared-types';
import { getFieldValue } from '@formflow/form-schema';
import { Badge } from '../ui/Badge';
import { cn } from '../../utils/cn';

export function applyUserCorrection<T>(
  field: FieldValueWithMeta<T>,
  value: T | null
): FieldValueWithMeta<T> {
  const isEmpty = value === null || (typeof value === 'string' && value.trim() === '');
  return {
    ...field,
    userCorrectedValue: value,
    needsReview: isEmpty
  };
}

export function revertToExtracted<T>(field: FieldValueWithMeta<T>): FieldValueWithMeta<T> {
  return {
    ...field,
    userCorrectedValue: null,
    needsReview: field.extractedValue === null || field.confidence !== 'high'
  };
}

export function getFieldConfidenceTone(confidence: ConfidenceLevel): 'success' | 'warning' | 'danger' {
  if (confidence === 'high') return 'success';
  if (confidence === 'needs_review') return 'warning';
  return 'danger';
}

export function getFieldConfidenceLabel(confidence: ConfidenceLevel): string {
  if (confidence === 'high') return 'High';
  if (confidence === 'needs_review') return 'Needs review';
  return 'Unrecognised';
}

export function isFieldUncertain<T>(field: FieldValueWithMeta<T>): boolean {
  if (field.userCorrectedValue !== null && field.userCorrectedValue !== undefined) {
    return false;
  }
  return field.needsReview || field.confidence !== 'high';
}

function FieldMetaHeader<T>({
  label,
  required,
  field,
  missing,
  onRevert
}: {
  label: string;
  required?: boolean;
  field: FieldValueWithMeta<T>;
  missing: boolean;
  onRevert?: () => void;
}) {
  const hasCorrection = field.userCorrectedValue !== null && field.userCorrectedValue !== undefined;
  const showConfidence =
    !hasCorrection && (field.ocrRawValue !== null || field.extractedValue !== null || field.confidence !== 'unrecognised');

  return (
    <div className="flex items-center justify-between gap-2 mb-1">
      <label className="text-xs font-medium text-slate-700 leading-tight">
        {label} {required ? <span className="text-rose-600">*</span> : null}
      </label>
      <div className="flex items-center gap-1.5 shrink-0">
        {missing ? (
          <Badge tone="danger" className="text-[10px] px-1.5 py-0">
            Missing
          </Badge>
        ) : hasCorrection ? (
          <>
            <Badge tone="forest" className="text-[10px] px-1.5 py-0">
              Edited
            </Badge>
            {onRevert ? (
              <button
                type="button"
                onClick={onRevert}
                title="Revert to original OCR extracted value"
                className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 hover:text-forest-900 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset
              </button>
            ) : null}
          </>
        ) : showConfidence ? (
          <Badge
            tone={getFieldConfidenceTone(field.confidence)}
            className="text-[10px] px-1.5 py-0"
          >
            {getFieldConfidenceLabel(field.confidence)}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}

function getBorderClass<T>(field: FieldValueWithMeta<T>, missing: boolean): string {
  if (missing) {
    return 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20';
  }
  if (isFieldUncertain(field)) {
    return 'border-amber-300 bg-amber-50/40 focus:border-amber-500 focus:ring-amber-500/20';
  }
  return 'border-slate-200 bg-white focus:border-forest-700 focus:ring-forest-700/20';
}

export function ReviewTextField({
  label,
  required,
  field,
  type = 'text',
  placeholder,
  needsReviewOnly = false,
  onChange
}: {
  label: string;
  required?: boolean;
  field: FieldValueWithMeta<string>;
  type?: 'text' | 'date' | 'email';
  placeholder?: string;
  needsReviewOnly?: boolean;
  onChange: (next: FieldValueWithMeta<string>) => void;
}) {
  const val = getFieldValue(field) ?? '';
  const missing = Boolean(required && val.trim() === '');
  if (needsReviewOnly && !missing && !isFieldUncertain(field)) {
    return null;
  }

  return (
    <div className="min-w-0">
      <FieldMetaHeader
        label={label}
        required={required}
        field={field}
        missing={missing}
        onRevert={
          field.ocrRawValue !== null || field.extractedValue !== null
            ? () => onChange(revertToExtracted(field))
            : undefined
        }
      />
      <input
        type={type}
        value={val}
        placeholder={placeholder}
        onChange={(e) => onChange(applyUserCorrection(field, e.target.value || null))}
        className={cn(
          'w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 transition-colors',
          getBorderClass(field, missing)
        )}
      />
      {field.ocrRawValue !== null ? (
        <p className="text-[11px] text-slate-500 mt-1 truncate" title={field.ocrRawValue}>
          OCR: <span className="font-mono text-slate-600">{field.ocrRawValue}</span>
          {field.sourcePage ? ` (p.${field.sourcePage})` : ''}
        </p>
      ) : null}
    </div>
  );
}

export function ReviewSelectField<T extends string>({
  label,
  required,
  field,
  options,
  needsReviewOnly = false,
  onChange
}: {
  label: string;
  required?: boolean;
  field: FieldValueWithMeta<T>;
  options: readonly T[];
  needsReviewOnly?: boolean;
  onChange: (next: FieldValueWithMeta<T>) => void;
}) {
  const val = getFieldValue(field) ?? '';
  const missing = Boolean(required && !val);
  if (needsReviewOnly && !missing && !isFieldUncertain(field)) {
    return null;
  }

  return (
    <div className="min-w-0">
      <FieldMetaHeader
        label={label}
        required={required}
        field={field}
        missing={missing}
        onRevert={
          field.ocrRawValue !== null || field.extractedValue !== null
            ? () => onChange(revertToExtracted(field))
            : undefined
        }
      />
      <select
        value={val}
        onChange={(e) =>
          onChange(applyUserCorrection(field, (e.target.value || null) as T | null))
        }
        className={cn(
          'w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 transition-colors',
          getBorderClass(field, missing)
        )}
      >
        <option value="">Select...</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
      {field.ocrRawValue !== null ? (
        <p className="text-[11px] text-slate-500 mt-1 truncate" title={field.ocrRawValue}>
          OCR: <span className="font-mono text-slate-600">{field.ocrRawValue}</span>
        </p>
      ) : null}
    </div>
  );
}

export function ReviewRadioGroup<T extends string>({
  label,
  name,
  required,
  field,
  options,
  needsReviewOnly = false,
  onChange
}: {
  label: string;
  name: string;
  required?: boolean;
  field: FieldValueWithMeta<T>;
  options: readonly T[];
  needsReviewOnly?: boolean;
  onChange: (next: FieldValueWithMeta<T>) => void;
}) {
  const val = getFieldValue(field);
  const missing = Boolean(required && val === null);
  if (needsReviewOnly && !missing && !isFieldUncertain(field)) {
    return null;
  }

  return (
    <div className="min-w-0">
      <FieldMetaHeader
        label={label}
        required={required}
        field={field}
        missing={missing}
        onRevert={
          field.ocrRawValue !== null || field.extractedValue !== null
            ? () => onChange(revertToExtracted(field))
            : undefined
        }
      />
      <div
        className={cn(
          'flex flex-wrap gap-2 p-2 rounded-lg border',
          missing
            ? 'border-rose-300 bg-rose-50/40'
            : isFieldUncertain(field)
              ? 'border-amber-300 bg-amber-50/40'
              : 'border-slate-200 bg-white'
        )}
      >
        {options.map((opt) => {
          const checked = val === opt;
          return (
            <label
              key={opt}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors',
                checked
                  ? 'bg-forest-900 text-white border-forest-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-forest-50'
              )}
            >
              <input
                type="radio"
                name={name}
                value={opt}
                checked={checked}
                onChange={() => onChange(applyUserCorrection(field, opt))}
                className="sr-only"
              />
              <span>{opt}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function ReviewBooleanRadio({
  label,
  name,
  required,
  field,
  yesLabel = 'Yes',
  noLabel = 'No',
  needsReviewOnly = false,
  onChange
}: {
  label: string;
  name: string;
  required?: boolean;
  field: FieldValueWithMeta<boolean>;
  yesLabel?: string;
  noLabel?: string;
  needsReviewOnly?: boolean;
  onChange: (next: FieldValueWithMeta<boolean>) => void;
}) {
  const val = getFieldValue(field);
  const missing = Boolean(required && val === null);
  if (needsReviewOnly && !missing && !isFieldUncertain(field)) {
    return null;
  }

  return (
    <div className="min-w-0">
      <FieldMetaHeader
        label={label}
        required={required}
        field={field}
        missing={missing}
        onRevert={
          field.ocrRawValue !== null || field.extractedValue !== null
            ? () => onChange(revertToExtracted(field))
            : undefined
        }
      />
      <div
        className={cn(
          'flex gap-2 p-2 rounded-lg border',
          missing
            ? 'border-rose-300 bg-rose-50/40'
            : isFieldUncertain(field)
              ? 'border-amber-300 bg-amber-50/40'
              : 'border-slate-200 bg-white'
        )}
      >
        {[
          { v: true, text: yesLabel },
          { v: false, text: noLabel }
        ].map((item) => {
          const checked = val === item.v;
          return (
            <label
              key={item.text}
              className={cn(
                'flex-1 text-center px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors',
                checked
                  ? 'bg-forest-900 text-white border-forest-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-forest-50'
              )}
            >
              <input
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(applyUserCorrection(field, item.v))}
                className="sr-only"
              />
              {item.text}
            </label>
          );
        })}
      </div>
    </div>
  );
}
