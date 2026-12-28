import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { BatchGrid } from '../../components/batches/BatchGrid';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StudentRecordsTable } from '../../components/records/StudentRecordsTable';
import { DocumentPreviewModal } from '../../components/records/DocumentPreviewModal';
import { runBatchOcrApi } from '../../services/ocr';

export function BatchesPage() {
  const {
    batches,
    students,
    studentRecords,
    settings,
    createBatch,
    renameBatch,
    deleteBatch,
    createStudent,
    attachDocumentToStudent,
    moveStudentsToBatch,
    deleteStudent,
    queueBatchForOcr,
    refreshFromApi
  } = useAppStore();

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null);

  const batchStudents = useMemo(() => {
    if (!selectedBatchId) return [];
    return students.filter((s) => s.batchId === selectedBatchId);
  }, [students, selectedBatchId]);

  const selectedBatch = batches.find((b) => b.id === selectedBatchId);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createBatch(newName.trim(), newDesc.trim() || undefined);
    setNewName('');
    setNewDesc('');
    setSelectedBatchId(created.id);
    setStatusMessage(`Created batch "${created.name}".`);
  };

  const handleDeleteBatch = async (batchId: string, name: string) => {
    if (
      !window.confirm(
        `Delete batch "${name}"? Students inside this batch will become unassigned.`
      )
    ) {
      return;
    }
    await deleteBatch(batchId, false);
    if (selectedBatchId === batchId) setSelectedBatchId(null);
    setStatusMessage(`Deleted batch "${name}".`);
  };

  const handleImportFiles = async (batchId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    let imported = 0;
    for (const file of Array.from(files)) {
      const mimeType =
        file.type === 'application/pdf'
          ? 'application/pdf'
          : file.type === 'image/png'
            ? 'image/png'
            : 'image/jpeg';
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const student = await createStudent(batchId);
      await attachDocumentToStudent(student.id, mimeType, dataUrl);
      imported += 1;
    }
    setSelectedBatchId(batchId);
    setStatusMessage(`Imported ${imported} form document(s) into batch.`);
  };

  const handleExportBatch = (batchId: string) => {
    const batch = batches.find((b) => b.id === batchId);
    const records = studentRecords.filter((s) => s.batchId === batchId);
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), batch, students: records },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(batch?.name ?? batchId).replace(/[^a-z0-9-_]+/gi, '_')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${records.length} student record(s).`);
  };

  const handleProcessBatch = async (batchId: string) => {
    try {
      const res = await runBatchOcrApi(batchId, {
        ocrProvider: settings.ocrProvider,
        aiProvider: settings.aiProvider,
        institutionalConsentGranted: settings.institutionalConsent
      });
      await refreshFromApi();
      const okCount = res.results.filter((r) => r.status === 'ok').length;
      const errCount = res.results.length - okCount;
      setStatusMessage(
        `Batch OCR completed: ${okCount} succeeded${errCount > 0 ? `, ${errCount} failed` : ''}.`
      );
    } catch {
      const count = await queueBatchForOcr(batchId);
      setStatusMessage(`API offline — queued ${count} scanned record(s) locally for OCR.`);
    }
  };

  const previewRecord = previewStudentId
    ? studentRecords.find((s) => s.id === previewStudentId)
    : undefined;
  const previewSummary = previewStudentId
    ? students.find((s) => s.id === previewStudentId)
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch Management"
        subtitle="Create intake batches, import PDF/image forms, move records, and export verified data."
      />

      <Card className="p-4">
        <form onSubmit={(e) => void handleCreateBatch(e)} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New batch name (e.g., 2026 Grade 01 Intake)"
            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-forest-700/20 focus:border-forest-700"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (optional)"
            className="sm:w-64 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-forest-700/20 focus:border-forest-700"
          />
          <Button type="submit">
            <Plus className="w-4 h-4" />
            Create Batch
          </Button>
        </form>
      </Card>

      {statusMessage ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {statusMessage}
        </div>
      ) : null}

      <BatchGrid
        batches={batches}
        selectedBatchId={selectedBatchId}
        onSelectBatch={(id) => setSelectedBatchId(id)}
        onRenameBatch={(id, name) => void renameBatch(id, name)}
        onDeleteBatch={(id, name) => void handleDeleteBatch(id, name)}
        onImportFiles={(id, files) => void handleImportFiles(id, files)}
        onExportBatch={handleExportBatch}
        onProcessBatch={(id) => void handleProcessBatch(id)}
      />

      {selectedBatch ? (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Students in &ldquo;{selectedBatch.name}&rdquo; ({batchStudents.length})
            </h2>
            <Button size="sm" variant="secondary" onClick={() => void createStudent(selectedBatch.id)}>
              <Plus className="w-3.5 h-3.5" />
              Add Student to Batch
            </Button>
          </div>
          <StudentRecordsTable
            students={batchStudents}
            batches={batches}
            onViewDocuments={(id) => setPreviewStudentId(id)}
            onMoveBatch={(id, bId) => void moveStudentsToBatch([id], bId)}
            onDelete={(id, name) => {
              if (window.confirm(`Delete student "${name}"?`)) {
                void deleteStudent(id);
              }
            }}
          />
        </div>
      ) : null}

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
