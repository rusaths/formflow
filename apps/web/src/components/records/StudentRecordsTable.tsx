import { Link } from 'react-router-dom';
import { Eye, FileText, Pencil, Trash2 } from 'lucide-react';
import type { BatchSummary, StudentRecordSummary } from '@formflow/shared-types';
import { EmptyState } from '../ui/EmptyState';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface StudentRecordsTableProps {
  students: StudentRecordSummary[];
  batches: BatchSummary[];
  onViewDocuments: (studentId: string) => void;
  onMoveBatch: (studentId: string, batchId: string | null) => void;
  onDelete: (studentId: string, displayName: string) => void;
}

export function StudentRecordsTable({
  students,
  batches,
  onViewDocuments,
  onMoveBatch,
  onDelete
}: StudentRecordsTableProps) {
  if (students.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="w-5 h-5" />}
        title="No matching student records"
        description="Create a student record, import PDF forms in Batch Management, or adjust your search filters."
      />
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Student Name</th>
              <th className="px-4 py-3 font-medium">Admission No.</th>
              <th className="px-4 py-3 font-medium">Grade</th>
              <th className="px-4 py-3 font-medium">Batch</th>
              <th className="px-4 py-3 font-medium">Pages</th>
              <th className="px-4 py-3 font-medium">EMIS Progress</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((student) => {
              const appliedCount = Object.values(student.sectionStatuses).filter(
                (s) => s === 'applied'
              ).length;
              const statusTone =
                student.processingStatus === 'completed'
                  ? 'success'
                  : student.processingStatus === 'partially_applied' ||
                      student.processingStatus === 'awaiting_review'
                    ? 'warning'
                    : student.processingStatus === 'error'
                      ? 'danger'
                      : 'forest';

              return (
              <tr key={student.id} className="hover:bg-forest-50/40 transition-colors">
                <td className="px-4 py-3 font-medium text-slate-900">
                  <Link
                    to={`/students/${student.id}`}
                    className="hover:text-forest-800 hover:underline"
                  >
                    {student.displayName}
                  </Link>
                </td>
                <td className="px-4 py-3 text-slate-600">{student.admissionNumber ?? '—'}</td>
                <td className="px-4 py-3 text-slate-600">{student.grade ?? '—'}</td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`Batch for ${student.displayName}`}
                    value={student.batchId ?? ''}
                    onChange={(e) => onMoveBatch(student.id, e.target.value || null)}
                    className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700"
                  >
                    <option value="">Unassigned</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-slate-600">{student.pageCount}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-forest-800 transition-all"
                        style={{ width: `${(appliedCount / 5) * 100}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                      {appliedCount}/5
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={statusTone}>{student.processingStatus.replace(/_/g, ' ')}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onViewDocuments(student.id)}
                      title="View scanned documents"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                    <Link
                      to={`/students/${student.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-forest-900 hover:bg-forest-50"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDelete(student.id, student.displayName)}
                      title="Delete student record"
                      className="text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
