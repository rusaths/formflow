import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { getFieldValue, type StudentRecord } from '@formflow/form-schema';
import type { BatchSummary } from '@formflow/shared-types';

export interface StudentSelectorProps {
  students: StudentRecord[];
  batches: BatchSummary[];
  selectedBatchId: string;
  currentIndex: number;
  onSelectBatchId: (batchId: string) => void;
  onSelectIndex: (index: number) => void;
}

export function StudentSelector({
  students,
  batches,
  selectedBatchId,
  currentIndex,
  onSelectBatchId,
  onSelectIndex
}: StudentSelectorProps) {
  const current = students[currentIndex];
  const displayName = current
    ? getFieldValue(current.form.identity.fullName) ||
      getFieldValue(current.form.identity.nameWithInitials) ||
      `Student ${current.id.slice(-6)}`
    : null;
  const admNo = current ? getFieldValue(current.form.identity.admissionNumber) : null;

  return (
    <div className="bg-white border-b border-slate-200 px-3.5 py-2.5 space-y-2">
      <select
        aria-label="Filter by batch"
        value={selectedBatchId}
        onChange={(e) => onSelectBatchId(e.target.value)}
        className="w-full text-[11px] border border-slate-200 rounded-md px-2 py-1 bg-slate-50 text-slate-700"
      >
        <option value="">All Batches</option>
        {batches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} ({b.studentCount})
          </option>
        ))}
      </select>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {displayName ?? 'No matching student records'}
          </p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
            <Users className="w-3 h-3 text-forest-800" />
            {current
              ? `Record ${currentIndex + 1} of ${students.length} · ${admNo ?? 'No Admission No.'}`
              : 'Review a scanned form in the dashboard'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={() => onSelectIndex(Math.max(0, currentIndex - 1))}
            aria-label="Previous student"
            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-forest-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={currentIndex >= students.length - 1}
            onClick={() => onSelectIndex(Math.min(students.length - 1, currentIndex + 1))}
            aria-label="Next student"
            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-forest-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
