import type { SectionDefinition } from '@formflow/form-schema';
import type { SectionStatus } from '@formflow/shared-types';

export interface SectionViewProps {
  section: SectionDefinition;
  status: SectionStatus;
}

export function SectionView({ section, status }: SectionViewProps) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-forest-800">
            Section {section.order} of 5
          </span>
          <h2 className="text-sm font-semibold text-slate-900 mt-0.5">{section.title}</h2>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-700 capitalize">
          {status.replace('_', ' ')}
        </span>
      </div>

      <p className="text-xs text-slate-600">{section.description}</p>

      <div className="rounded-lg bg-forest-50 border border-forest-100 p-3 text-xs text-forest-900">
        Editable extracted fields, confidence badges, and live DOM mapping diagnostics for{' '}
        <span className="font-semibold">{section.shortTitle}</span> will populate here when a
        student record is selected.
      </div>
    </div>
  );
}
