import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import type { StudentRecordSummary } from '@formflow/shared-types';

export interface StudentSelectorProps {
  students: StudentRecordSummary[];
  currentIndex: number;
  onSelectIndex: (index: number) => void;
}

export function StudentSelector({
  students,
  currentIndex,
  onSelectIndex
}: StudentSelectorProps) {
  const current = students[currentIndex];

  return (
    <div className="bg-white border-b border-slate-200 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
            Selected Student
          </p>
          <p className="text-sm font-semibold text-slate-900 truncate">
            {current ? current.displayName : 'No student loaded'}
          </p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
            <Users className="w-3 h-3 text-forest-800" />
            {current
              ? `Record #${currentIndex + 1} · ${current.admissionNumber ?? 'Pending ID'}`
              : 'Sync records from Desktop Dashboard in Phase 7'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={() => onSelectIndex(Math.max(0, currentIndex - 1))}
            aria-label="Previous student"
            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-forest-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={currentIndex >= students.length - 1}
            onClick={() => onSelectIndex(Math.min(students.length - 1, currentIndex + 1))}
            aria-label="Next student"
            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-forest-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
