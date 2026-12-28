import { useEffect, useState } from 'react';
import { X, FileText } from 'lucide-react';
import type { ScannedPage } from '@formflow/shared-types';
import { loadPageDataUrl } from '../../services/storage/repository';
import { Button } from '../ui/Button';

export interface DocumentPreviewModalProps {
  studentName: string;
  pages: ScannedPage[];
  onClose: () => void;
}

export function DocumentPreviewModal({
  studentName,
  pages,
  onClose
}: DocumentPreviewModalProps) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    Promise.all(
      pages.map(async (page) => {
        const dataUrl = page.previewDataUrl ?? (await loadPageDataUrl(page));
        return [page.id, dataUrl ?? ''] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const map: Record<string, string> = {};
      for (const [id, url] of entries) {
        if (url) map[id] = url;
      }
      setUrls(map);
    });
    return () => {
      active = false;
    };
  }, [pages]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Scanned Documents — {studentName}
            </h3>
            <p className="text-xs text-slate-500">{pages.length} attached page(s)</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close preview">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {pages.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No scanned images or PDFs attached to this student record yet.
            </div>
          ) : (
            pages.map((page) => {
              const url = urls[page.id];
              return (
                <div key={page.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium">
                      Page {page.pageNumber} ({page.mimeType})
                    </span>
                    <span>{new Date(page.capturedAt).toLocaleString()}</span>
                  </div>
                  {!url ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Loading document preview...
                    </div>
                  ) : page.mimeType === 'application/pdf' ? (
                    <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                        <FileText className="w-4 h-4 text-forest-800" />
                        PDF Admission Document (Page {page.pageNumber})
                      </span>
                      <a
                        href={url}
                        download={`student-${page.studentId}-page-${page.pageNumber}.pdf`}
                        className="text-xs font-medium text-forest-900 underline"
                      >
                        Download PDF
                      </a>
                    </div>
                  ) : (
                    <img
                      src={url}
                      alt={`Scanned page ${page.pageNumber}`}
                      className="w-full max-h-[420px] object-contain rounded-lg bg-slate-50"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
