import { useState } from 'react';
import { FolderKanban, Pencil, Trash2, Upload, Download, Play } from 'lucide-react';
import type { BatchSummary } from '@formflow/shared-types';
import { EmptyState } from '../ui/EmptyState';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';

export interface BatchGridProps {
  batches: BatchSummary[];
  selectedBatchId: string | null;
  onSelectBatch: (batchId: string) => void;
  onRenameBatch: (batchId: string, newName: string) => void;
  onDeleteBatch: (batchId: string, name: string) => void;
  onImportFiles: (batchId: string, files: FileList | null) => void;
  onExportBatch: (batchId: string) => void;
  onProcessBatch: (batchId: string) => void;
}

export function BatchGrid({
  batches,
  selectedBatchId,
  onSelectBatch,
  onRenameBatch,
  onDeleteBatch,
  onImportFiles,
  onExportBatch,
  onProcessBatch
}: BatchGridProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  if (batches.length === 0) {
    return (
      <EmptyState
        icon={<FolderKanban className="w-5 h-5" />}
        title="No admission batches created"
        description="Create a batch to group intake forms, import PDF documents, process OCR in bulk, and export records."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {batches.map((batch) => {
        const isSelected = selectedBatchId === batch.id;
        const isEditing = editingId === batch.id;
        return (
          <Card
            key={batch.id}
            className={`p-4 space-y-3 transition-colors ${
              isSelected ? 'ring-2 ring-forest-800 border-forest-800' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              {isEditing ? (
                <form
                  className="flex-1 flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameText.trim()) {
                      onRenameBatch(batch.id, renameText.trim());
                    }
                    setEditingId(null);
                  }}
                >
                  <input
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    className="flex-1 px-2 py-1 text-sm border border-slate-300 rounded-md"
                    autoFocus
                  />
                  <Button type="submit" size="sm">
                    Save
                  </Button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectBatch(batch.id)}
                  className="text-left flex-1 cursor-pointer"
                >
                  <h3 className="font-semibold text-slate-900 hover:text-forest-800">
                    {batch.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {batch.description || 'Admission intake batch'}
                  </p>
                </button>
              )}

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  title="Rename batch"
                  onClick={() => {
                    setEditingId(batch.id);
                    setRenameText(batch.name);
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  title="Delete batch"
                  className="text-rose-600 hover:bg-rose-50"
                  onClick={() => onDeleteBatch(batch.id, batch.name)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100">
              <span>{batch.studentCount} student(s)</span>
              <span>{batch.completedCount} completed</span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-forest-50 cursor-pointer">
                <Upload className="w-3 h-3" />
                Import PDF/Image
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  multiple
                  className="hidden"
                  onChange={(e) => onImportFiles(batch.id, e.target.files)}
                />
              </label>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onProcessBatch(batch.id)}
                disabled={batch.studentCount === 0}
              >
                <Play className="w-3 h-3" />
                Queue OCR
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onExportBatch(batch.id)}
                disabled={batch.studentCount === 0}
              >
                <Download className="w-3 h-3" />
                Export
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
