import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type { SectionId, SectionStatus } from '@formflow/shared-types';
import { ADMISSION_SECTIONS } from '@formflow/form-schema';
import { cn } from '../../utils/cn';
import { Badge } from '../ui/Badge';

const STATUS_META: Record<
  SectionStatus,
  { label: string; tone: 'neutral' | 'warning' | 'forest' | 'success' | 'danger' }
> = {
  not_started: { label: 'Not Started', tone: 'neutral' },
  awaiting_review: { label: 'Awaiting Review', tone: 'warning' },
  ready_to_apply: { label: 'Ready to Apply', tone: 'forest' },
  applying: { label: 'Applying', tone: 'forest' },
  applied: { label: 'Applied', tone: 'success' },
  needs_attention: { label: 'Needs Attention', tone: 'danger' }
};

export function SectionStatusBar({
  activeSection,
  sectionStatuses,
  issueCounts,
  onSelectSection
}: {
  activeSection: SectionId;
  sectionStatuses: Record<SectionId, SectionStatus>;
  issueCounts: Record<SectionId, number>;
  onSelectSection: (sectionId: SectionId) => void;
}) {
  const readyCount = Object.values(sectionStatuses).filter(
    (s) => s === 'ready_to_apply' || s === 'applied'
  ).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Review progress:{' '}
          <strong className="text-forest-900">{readyCount} / 5</strong> sections ready or applied
        </span>
        <div className="w-40 h-2 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-forest-800 transition-all"
            style={{ width: `${(readyCount / 5) * 100}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {ADMISSION_SECTIONS.map((sec) => {
          const active = sec.id === activeSection;
          const status = sectionStatuses[sec.id];
          const meta = STATUS_META[status];
          const issues = issueCounts[sec.id] ?? 0;

          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => onSelectSection(sec.id)}
              className={cn(
                'p-2.5 rounded-xl border text-left transition-all cursor-pointer space-y-1.5',
                active
                  ? 'bg-forest-900 text-white border-forest-900 shadow-xs'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-forest-700 hover:bg-forest-50/40'
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    'text-[10px] font-semibold uppercase tracking-wider',
                    active ? 'text-emerald-200' : 'text-slate-400'
                  )}
                >
                  Section {sec.order}
                </span>
                {status === 'ready_to_apply' || status === 'applied' ? (
                  <CheckCircle2
                    className={cn('w-3.5 h-3.5', active ? 'text-emerald-300' : 'text-emerald-600')}
                  />
                ) : issues > 0 ? (
                  <AlertCircle
                    className={cn('w-3.5 h-3.5', active ? 'text-amber-300' : 'text-amber-500')}
                  />
                ) : (
                  <Clock className={cn('w-3.5 h-3.5', active ? 'text-emerald-200/70' : 'text-slate-300')} />
                )}
              </div>
              <p className="text-xs font-semibold leading-tight truncate">{sec.shortTitle}</p>
              <div className="flex items-center justify-between gap-1">
                <Badge
                  tone={active ? 'neutral' : meta.tone}
                  className={cn(
                    'text-[10px] px-1.5 py-0',
                    active ? 'bg-forest-800 text-emerald-100 border-forest-700' : ''
                  )}
                >
                  {meta.label}
                </Badge>
                {issues > 0 ? (
                  <span
                    className={cn(
                      'text-[10px] font-semibold',
                      active ? 'text-amber-200' : 'text-rose-600'
                    )}
                  >
                    {issues}!
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
