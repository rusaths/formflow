import { AlertTriangle, CheckCircle2, FileSearch, Sparkles } from 'lucide-react';
import type { OcrRunSummary } from '../../services/ocr';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';

export function OcrDiagnosticsPanel({ ocrRun }: { ocrRun: OcrRunSummary }) {
  return (
    <Card className="p-5 space-y-4 border-forest-200 bg-forest-50/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSearch className="w-4 h-4 text-forest-800" />
          <h3 className="text-sm font-semibold text-slate-900">
            Raw OCR Output &amp; 8-Stage Pipeline Diagnostics
          </h3>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge tone="forest">OCR: {ocrRun.ocrProviderId}</Badge>
          <Badge tone="forest">
            <Sparkles className="w-3 h-3" />
            AI: {ocrRun.aiProviderId}
          </Badge>
        </div>
      </div>

      {/* Pipeline Stages */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {ocrRun.stageTraces.map((trace) => (
          <div
            key={trace.stage}
            className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs space-y-1"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-medium text-slate-800 capitalize">
                {trace.stage.replace(/_/g, ' ')}
              </span>
              {trace.status === 'completed' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-slate-500">{trace.detail}</p>
          </div>
        ))}
      </div>

      {/* Extraction Warnings */}
      {ocrRun.warnings.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1">
          <p className="text-xs font-semibold text-amber-900">
            Extraction Warnings &amp; Inconsistencies ({ocrRun.warnings.length})
          </p>
          <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
            {ocrRun.warnings.map((w, idx) => (
              <li key={`${w.fieldPath}-${idx}`}>
                <span className="font-mono text-[11px]">{w.fieldPath}</span>: {w.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Preserved Raw OCR Text per Page */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-800">Preserved Raw English OCR Text</p>
        {ocrRun.pages.map((page) => (
          <div key={page.pageNumber} className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium">Page {page.pageNumber}</span>
              <span>
                {page.tokenCount} tokens · {page.checkboxCount} checkbox(es)
              </span>
            </div>
            {page.diagnostics.map((d, i) => (
              <p key={i} className="text-[11px] text-slate-500 italic">
                {d}
              </p>
            ))}
            {page.rawText ? (
              <pre className="text-[11px] font-mono bg-slate-50 border border-slate-100 rounded p-2.5 overflow-x-auto max-h-48 whitespace-pre-wrap text-slate-700">
                {page.rawText}
              </pre>
            ) : (
              <p className="text-xs text-amber-700">
                No text extracted on this page. Check the configured OCR provider.
              </p>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
