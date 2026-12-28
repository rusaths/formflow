import { useEffect, useState } from 'react';
import { FileText, ZoomIn, ZoomOut } from 'lucide-react';
import type { ScannedPage } from '@formflow/shared-types';
import { loadPageDataUrl } from '../../services/storage/repository';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';

export function SplitDocumentViewer({ pages }: { pages: ScannedPage[] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    setSelectedIndex(0);
  }, [pages.length]);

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

  const current = pages[selectedIndex];
  const currentUrl = current ? urls[current.id] : undefined;

  return (
    <Card className="p-4 flex flex-col gap-3 h-[calc(100vh-14rem)] sticky top-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {pages.length === 0 ? (
            <span className="text-xs font-medium text-slate-600">Original Form Scan</span>
          ) : (
            pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  idx === selectedIndex
                    ? 'bg-forest-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-forest-50'
                }`}
              >
                Page {p.pageNumber}
              </button>
            ))
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <span className="text-[11px] text-slate-500 w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto rounded-lg bg-slate-100 border border-slate-200 flex items-start justify-center p-2">
        {!current ? (
          <div className="py-16 text-center text-xs text-slate-500 max-w-[200px]">
            No scanned pages attached yet. Upload an image/PDF or scan from mobile to compare side by side.
          </div>
        ) : !currentUrl ? (
          <div className="py-16 text-xs text-slate-400">Loading scanned page...</div>
        ) : current.mimeType === 'application/pdf' ? (
          <div className="p-6 text-center space-y-2">
            <FileText className="w-8 h-8 text-forest-800 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              PDF Document (Page {current.pageNumber})
            </p>
            <a
              href={currentUrl}
              download={`student-${current.studentId}-page-${current.pageNumber}.pdf`}
              className="text-xs text-forest-900 underline"
            >
              Download PDF
            </a>
          </div>
        ) : (
          <img
            src={currentUrl}
            alt={`Scanned admission page ${current.pageNumber}`}
            style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
            className="rounded shadow-xs"
          />
        )}
      </div>
    </Card>
  );
}
