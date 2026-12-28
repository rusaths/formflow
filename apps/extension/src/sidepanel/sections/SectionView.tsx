import { AlertTriangle, CheckCircle2, Link2 } from 'lucide-react';
import { getFieldSpecsForSection } from '@formflow/field-mapping';
import { getFieldValue, type SectionDefinition, type StudentAdmissionForm } from '@formflow/form-schema';
import type { SectionStatus } from '@formflow/shared-types';
import type {
  ControlDiagnosticInfo,
  FieldApplyResult,
  FieldDiagnostic
} from '../../messaging';
import { getSectionFieldEntries } from '../sectionHelpers';

export interface SectionViewProps {
  section: SectionDefinition;
  status: SectionStatus;
  form: StudentAdmissionForm | null;
  diagnostics: FieldDiagnostic[];
  controls: ControlDiagnosticInfo[];
  manualOverrides: Record<string, string>;
  applyResults: FieldApplyResult[];
  onFieldChange: (fieldKey: string, value: string | boolean | null) => void;
  onOverrideChange: (fieldKey: string, selector: string) => void;
}

export function SectionView({
  section,
  status,
  form,
  diagnostics,
  controls,
  manualOverrides,
  applyResults,
  onFieldChange,
  onOverrideChange
}: SectionViewProps) {
  const specs = getFieldSpecsForSection(section.id);
  const fieldMap = form ? getSectionFieldEntries(form, section.id) : {};
  const diagMap = new Map(diagnostics.map((d) => [d.fieldKey, d]));
  const resultMap = new Map(applyResults.map((r) => [r.fieldKey, r]));

  return (
    <div className="space-y-2.5">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-forest-800">
            Section {section.order} of 5
          </span>
          <h2 className="text-xs font-semibold text-slate-900 mt-0.5">{section.title}</h2>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-forest-100 text-forest-900 capitalize">
          {status.replace('_', ' ')}
        </span>
      </div>

      {!form ? (
        <div className="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-500">
          Select or sync a student record to review and apply {section.shortTitle} fields.
        </div>
      ) : (
        <div className="space-y-2">
          {specs.map((spec) => {
            const meta = fieldMap[spec.fieldKey];
            const val = meta ? getFieldValue(meta) : null;
            const diag = diagMap.get(spec.fieldKey);
            const result = resultMap.get(spec.fieldKey);
            const isMissing = Boolean(spec.required && (val === null || val === ''));
            const isBool = spec.controlType === 'checkbox';

            return (
              <div
                key={spec.fieldKey}
                className={`rounded-lg border p-2.5 bg-white space-y-1.5 ${
                  isMissing
                    ? 'border-rose-300 bg-rose-50/30'
                    : meta?.needsReview && meta.userCorrectedValue === null
                      ? 'border-amber-300 bg-amber-50/30'
                      : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-[11px] font-medium text-slate-800">
                    {spec.label} {spec.required ? <span className="text-rose-600">*</span> : null}
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {diag ? (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${
                          diag.status === 'mapped'
                            ? 'bg-emerald-50 text-emerald-700'
                            : diag.status === 'ambiguous'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {diag.overriddenByUser ? 'Manual' : diag.status}
                      </span>
                    ) : null}
                    {isMissing ? (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-rose-100 text-rose-700">
                        Missing
                      </span>
                    ) : meta?.confidence === 'needs_review' ? (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-amber-100 text-amber-800">
                        Review
                      </span>
                    ) : null}
                  </div>
                </div>

                {isBool ? (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={(e) => onFieldChange(spec.fieldKey, e.target.checked)}
                    />
                    {val ? 'Yes / Selected' : 'No / Unselected'}
                  </label>
                ) : (
                  <input
                    type={spec.controlType === 'date' ? 'date' : 'text'}
                    value={val === null ? '' : String(val)}
                    onChange={(e) => onFieldChange(spec.fieldKey, e.target.value || null)}
                    className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:border-forest-700"
                  />
                )}

                {/* Manual selector mapping override when controls are detected */}
                {controls.length > 0 ? (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <Link2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <select
                      aria-label={`Mapping for ${spec.label}`}
                      value={manualOverrides[spec.fieldKey] ?? ''}
                      onChange={(e) => onOverrideChange(spec.fieldKey, e.target.value)}
                      className="flex-1 text-[10px] border border-slate-200 rounded px-1.5 py-0.5 bg-slate-50 text-slate-600"
                    >
                      <option value="">
                        Auto {diag?.matchedSelector ? `(${diag.matchedSelector})` : '(unmapped)'}
                      </option>
                      {controls.map((c) => (
                        <option key={c.selector} value={c.selector}>
                          {c.label || c.name || c.id || c.selector} [{c.type}]
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {result ? (
                  <p
                    className={`text-[10px] flex items-center gap-1 ${
                      result.status === 'filled_verified'
                        ? 'text-emerald-700'
                        : result.status.startsWith('skipped_')
                          ? 'text-slate-500'
                          : 'text-amber-700'
                    }`}
                  >
                    {result.status === 'filled_verified' ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    )}
                    <span>{result.message}</span>
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {form && section.id === 'guardians_siblings' ? (
        <div className="rounded-lg border border-forest-100 bg-forest-50/50 p-2.5 space-y-2 text-[11px]">
          <p className="font-semibold text-forest-900">
            Guardian 2 &amp; Siblings Reference
          </p>
          {getFieldValue(form.guardiansAndSiblings.guardian2.fullName) ? (
            <div className="bg-white rounded border border-slate-200 p-2 space-y-0.5 text-slate-700">
              <p className="font-medium text-slate-900">
                Guardian 2: {getFieldValue(form.guardiansAndSiblings.guardian2.fullName)}
              </p>
              <p>
                {getFieldValue(form.guardiansAndSiblings.guardian2.relationshipToStudent) ?? '—'} ·
                NIC: {getFieldValue(form.guardiansAndSiblings.guardian2.nicOrIdNumber) ?? '—'}
              </p>
              <p>
                Tel: {getFieldValue(form.guardiansAndSiblings.guardian2.contactNumber) ?? '—'}
              </p>
            </div>
          ) : (
            <p className="text-slate-500">No Guardian 2 recorded.</p>
          )}
          {form.guardiansAndSiblings.siblings.length > 0 ? (
            <div className="space-y-1">
              <p className="font-medium text-slate-800">
                Siblings ({form.guardiansAndSiblings.siblings.length}):
              </p>
              {form.guardiansAndSiblings.siblings.map((sib) => (
                <div
                  key={sib.number}
                  className="bg-white rounded border border-slate-200 px-2 py-1 text-slate-700"
                >
                  {sib.number}. {getFieldValue(sib.fullName) ?? 'Unnamed'} ·{' '}
                  {getFieldValue(sib.grade) ?? '—'} ·{' '}
                  {getFieldValue(sib.schoolCurrentlyAttending) ?? '—'}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">No siblings recorded.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
