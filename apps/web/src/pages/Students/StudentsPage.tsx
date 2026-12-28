import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StudentRecordsTable } from '../../components/records/StudentRecordsTable';
import { DocumentPreviewModal } from '../../components/records/DocumentPreviewModal';

export function StudentsPage() {
  const navigate = useNavigate();
  const {
    students,
    studentRecords,
    batches,
    createStudent,
    moveStudentsToBatch,
    deleteStudent
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((student) => {
      const matchesQuery =
        !q ||
        student.displayName.toLowerCase().includes(q) ||
        (student.admissionNumber ?? '').toLowerCase().includes(q);
      const matchesBatch =
        batchFilter === 'all' ||
        (batchFilter === 'unassigned' ? student.batchId === null : student.batchId === batchFilter);
      const matchesStatus = statusFilter === 'all' || student.processingStatus === statusFilter;
      return matchesQuery && matchesBatch && matchesStatus;
    });
  }, [students, query, batchFilter, statusFilter]);

  const previewRecord = previewStudentId
    ? studentRecords.find((s) => s.id === previewStudentId)
    : undefined;
  const previewSummary = previewStudentId
    ? students.find((s) => s.id === previewStudentId)
    : undefined;

  const handleCreateStudent = async () => {
    const targetBatch =
      batchFilter !== 'all' && batchFilter !== 'unassigned' ? batchFilter : null;
    const created = await createStudent(targetBatch);
    navigate(`/students/${created.id}`);
  };

  const handleDelete = async (studentId: string, displayName: string) => {
    if (!window.confirm(`Delete student record "${displayName}"? This cannot be undone.`)) {
      return;
    }
    await deleteStudent(studentId);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Records"
        subtitle="Search, filter, edit, and verify digitised student admission forms."
        actions={
          <Button onClick={() => void handleCreateStudent()}>
            <Plus className="w-4 h-4" />
            New Student Record
          </Button>
        }
      />

      <Card className="p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by student name or admission number..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-forest-700/20 focus:border-forest-700"
          />
        </div>
        <select
          aria-label="Filter by batch"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Batches</option>
          <option value="unassigned">Unassigned</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by processing status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="captured">Captured</option>
          <option value="pending_ocr">Pending OCR</option>
          <option value="awaiting_review">Awaiting Review</option>
          <option value="verified">Verified</option>
          <option value="completed">Completed</option>
        </select>
      </Card>

      <StudentRecordsTable
        students={filteredStudents}
        batches={batches}
        onViewDocuments={(id) => setPreviewStudentId(id)}
        onMoveBatch={(id, bId) => void moveStudentsToBatch([id], bId)}
        onDelete={(id, name) => void handleDelete(id, name)}
      />

      {previewRecord ? (
        <DocumentPreviewModal
          studentName={previewSummary?.displayName ?? previewRecord.id}
          pages={previewRecord.pages}
          onClose={() => setPreviewStudentId(null)}
        />
      ) : null}
    </div>
  );
}
