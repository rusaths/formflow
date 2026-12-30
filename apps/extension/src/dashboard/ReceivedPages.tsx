import { useEffect, useMemo, useRef, useState } from 'react';
import {
  emptyFields,
  parseAdmissionFields,
  recognizePageImage,
  terminateOcrWorker,
  validateReviewedFields
} from '../ocr/localOcr';
import {
  readAll,
  saveReviewedStudent,
  updateDocument,
  type ReviewedFields,
  type ReviewStatus,
  type StoredDocument
} from '../storage/database';
import './dashboard-glass.css';

const sectionOf = (key: unknown) => String(key).split('~')[1] ?? '';

const FIELD_LABELS: Array<{ key: keyof ReviewedFields; label: string; placeholder?: string; multiline?: boolean }> = [
  { key: 'fullName', label: 'Full Name', placeholder: 'e.g. Kasun Perera' },
  { key: 'nameWithInitials', label: 'Name with Initials', placeholder: 'e.g. K. A. Perera' },
  { key: 'dateOfBirth', label: 'Date of Birth', placeholder: 'YYYY-MM-DD' },
  { key: 'gender', label: 'Gender', placeholder: 'Male / Female' },
  { key: 'nicOrBirthCertNo', label: 'NIC / Birth Certificate No.' },
  { key: 'gradeApplying', label: 'Grade Applying', placeholder: 'e.g. Grade 6' },
  { key: 'medium', label: 'Medium', placeholder: 'Sinhala / Tamil / English' },
  { key: 'guardianName', label: 'Parent / Guardian Name' },
  { key: 'guardianPhone', label: 'Guardian Phone', placeholder: '07XXXXXXXX' },
  { key: 'previousSchool', label: 'Previous School' },
  { key: 'address', label: 'Address', multiline: true },
  { key: 'notes', label: 'Review Notes', multiline: true }
];

const STATUS_BADGE: Record<ReviewStatus, { label: string; className: string }> = {
  unprocessed: { label: 'Needs OCR', className: 'bg-amber-100 text-amber-900 border-amber-300' },
  ocr_done: { label: 'OCR Ready — Review', className: 'bg-sky-100 text-sky-900 border-sky-300' },
  reviewed: { label: 'Reviewed & Saved', className: 'bg-emerald-100 text-emerald-900 border-emerald-300' }
};

export function ReceivedPages({ refresh = 0 }: { refresh?: number }) {
  const [loadedKey, setLoadedKey] = useState('');
  const [visionKey, setVisionKey] = useState(() => localStorage.getItem('ff-vision-key') ?? '');
  const shownKey = useRef('');
  const [pages, setPages] = useState<StoredDocument[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [filter, setFilter] = useState<'all' | ReviewStatus>('all');
  const [ocrText, setOcrText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | undefined>(undefined);
  const [fields, setFields] = useState<ReviewedFields>(emptyFields);
  const [zoom, setZoom] = useState(1);
  const [runningOcr, setRunningOcr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const loadPages = async (keepSelection = true) => {
    try {
      const records = await readAll();
      const docs = (records.documents as StoredDocument[])
        .filter((page) => String(page.dataUrl).startsWith('data:image/'))
        .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
      setPages(docs);
      if (docs.length > 0 && (!keepSelection || !docs.some((d) => d.key === selectedKey))) {
        setSelectedKey(docs[0]?.key ?? '');
      } else if (docs.length === 0) {
        setSelectedKey('');
      }
    } catch {
      setError('Could not read local storage.');
    }
  };

  useEffect(() => {
    void loadPages(false);
    return () => {
      void terminateOcrWorker();
    };
  }, []);

  useEffect(() => {
    if (refresh) void loadPages(true);
  }, [refresh]);

  const selectedPage = useMemo(
    () => pages.find((page) => page.key === selectedKey) ?? null,
    [pages, selectedKey]
  );

  useEffect(() => {
    if (!selectedPage) {
      setOcrText('');
      setOcrConfidence(undefined);
      setFields(emptyFields());
      return;
    }
    setOcrText(selectedPage.ocrText ?? '');
    setOcrConfidence(selectedPage.ocrConfidence);
    // Combine the fields of this student's pages; the latest edit wins.
    const [group] = String(selectedPage.key).split('~');
    const merged = emptyFields();
    pages
      .filter((page) => String(page.key).split('~')[0] === group)
      .sort((a, b) => String(a.updatedAt ?? '').localeCompare(String(b.updatedAt ?? '')))
      .forEach((page) => Object.entries(page.fields ?? {}).forEach(([k, v]) => { if (v) merged[k as keyof ReviewedFields] = v; }));
    setFields(merged);
    setStatusMsg('');
    setError('');
    setZoom(1);
    shownKey.current = selectedPage.key;
    setLoadedKey(selectedPage.key);
  }, [selectedPage?.key]);

  // New pages are read and filled without pressing a button.
  useEffect(() => {
    if (loadedKey && loadedKey === selectedPage?.key && !runningOcr && !selectedPage.reviewStatus) void handleRunOcr();
  }, [loadedKey, runningOcr]);

  const filteredPages = useMemo(() => {
    if (filter === 'all') return pages;
    return pages.filter((page) => (page.reviewStatus ?? 'unprocessed') === filter);
  }, [pages, filter]);

  const issues = useMemo(() => validateReviewedFields(fields), [fields]);

  const handleRunOcr = async () => {
    if (!selectedPage) return;
    setRunningOcr(true);
    setError('');
    setStatusMsg('Running on-device text recognition…');
    try {
      const result = await recognizePageImage(selectedPage.dataUrl);
      const nextText = result.text || ocrText;
      let mapped = parseAdmissionFields(nextText, fields);
      // On a guardian section, "Name" means the guardian, not the student.
      if (sectionOf(selectedPage.key) === 'Guardian') {
        const found = parseAdmissionFields(nextText);
        mapped = { ...mapped, fullName: fields.fullName, guardianName: fields.guardianName || found.guardianName || found.fullName };
      }
      const stillShown = shownKey.current === selectedPage.key;
      if (stillShown) {
        setOcrText(nextText);
        setOcrConfidence(result.confidence);
        setFields(mapped);
      }
      await updateDocument(selectedPage.key, {
        ocrText: nextText,
        ocrConfidence: result.confidence,
        fields: mapped,
        reviewStatus: 'ocr_done'
      });
      await loadPages(true);
      setStatusMsg(
        result.warning ??
          `OCR complete${typeof result.confidence === 'number' ? ` (${result.confidence}% confidence)` : ''}. Verify fields below.`
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'OCR failed on this page.');
      setStatusMsg('');
    } finally {
      setRunningOcr(false);
    }
  };

  const handleReparseFromText = () => {
    setFields((prev) => parseAdmissionFields(ocrText, prev));
    setStatusMsg('Filled empty fields from OCR text.');
  };

  const handleSaveDraft = async () => {
    if (!selectedPage) return;
    setSaving(true);
    setError('');
    try {
      await updateDocument(selectedPage.key, {
        ocrText,
        ocrConfidence,
        fields,
        reviewStatus: selectedPage.reviewStatus === 'reviewed' ? 'reviewed' : 'ocr_done'
      });
      await loadPages(true);
      setStatusMsg('Draft edits saved locally.');
    } catch {
      setError('Could not save draft changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveAndSave = async () => {
    if (!selectedPage) return;
    setSaving(true);
    setError('');
    try {
      const studentId = await saveReviewedStudent(selectedPage, fields, ocrText, ocrConfidence);
      await loadPages(true);
      setStatusMsg(`Saved reviewed record (${studentId}). Ready for EMIS filling.`);
    } catch {
      setError('Could not save reviewed student record.');
    } finally {
      setSaving(false);
    }
  };

  if (pages.length === 0) {
    return (
      <div className="mt-4 text-sm">
        <p>{error || '0 scanned pages stored. Use Pair scanner to receive pages from your phone or test page.'}</p>
      </div>
    );
  }

  return (
    <div className="ff-glass mt-4 space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <p className="font-medium">
          {pages.length} scanned {pages.length === 1 ? 'page' : 'pages'} stored locally
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'unprocessed', 'ocr_done', 'reviewed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded border px-2.5 py-1 text-xs cursor-pointer ${
                filter === tab
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {tab === 'all'
                ? `All (${pages.length})`
                : `${STATUS_BADGE[tab].label} (${pages.filter((p) => (p.reviewStatus ?? 'unprocessed') === tab).length})`}
            </button>
          ))}
        </div>
      </div>

      <label className="block text-xs">
        Google Vision API key (empty: offline English OCR). With a key, scans are sent to Google.
        <input
          type="password"
          value={visionKey}
          onChange={(e) => { setVisionKey(e.target.value); localStorage.setItem('ff-vision-key', e.target.value.trim()); }}
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
        />
      </label>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-red-800">
          {error}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-900">
          {statusMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left rail: Scanned page queue */}
        <aside className="space-y-2 lg:col-span-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scanned Pages</h2>
          <div className="max-h-[72vh] space-y-2 overflow-y-auto pr-1">
            {filteredPages.map((page, idx) => {
              const status: ReviewStatus = page.reviewStatus ?? 'unprocessed';
              const badge = STATUS_BADGE[status];
              const isSelected = page.key === selectedPage?.key;
              return (
                <button
                  key={page.key}
                  type="button"
                  onClick={() => setSelectedKey(page.key)}
                  className={`flex w-full items-start gap-2.5 rounded border p-2 text-left cursor-pointer ${
                    isSelected ? 'border-slate-900 bg-slate-100' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <img
                    src={page.dataUrl}
                    alt={`Page ${idx + 1}`}
                    className="h-14 w-11 shrink-0 rounded border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">
                      {page.fields?.fullName || page.fields?.nameWithInitials || `Page ${idx + 1}`}
                      {sectionOf(page.key) && ` (${sectionOf(page.key)})`}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {page.createdAt ? new Date(page.createdAt).toLocaleString() : page.key}
                    </div>
                    <span className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[11px] ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center: Document image viewer & OCR controls */}
        <section className="space-y-2 lg:col-span-5">
          {selectedPage && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Document Scan</h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs cursor-pointer"
                  >
                    −
                  </button>
                  <span className="text-xs text-slate-600">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    disabled={runningOcr}
                    onClick={() => void handleRunOcr()}
                    className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                  >
                    {runningOcr ? 'Running OCR…' : selectedPage.ocrText ? 'Re-run OCR' : 'Run OCR'}
                  </button>
                </div>
              </div>

              <div className="max-h-[72vh] overflow-auto rounded border border-slate-300 bg-slate-100 p-2">
                <img
                  src={selectedPage.dataUrl}
                  alt="Selected scanned admission form"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                  className="max-w-full transition-transform"
                />
              </div>
            </>
          )}
        </section>

        {/* Right: Raw OCR text + Manual field editor */}
        <section className="space-y-3 lg:col-span-4">
          {selectedPage && (
            <>
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="raw-ocr-text" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Recognized Text (Editable)
                    {typeof ocrConfidence === 'number' ? ` · ${ocrConfidence}%` : ''}
                  </label>
                  <button
                    type="button"
                    onClick={handleReparseFromText}
                    className="text-xs text-slate-700 underline cursor-pointer"
                  >
                    Auto-fill empty fields
                  </button>
                </div>
                <textarea
                  id="raw-ocr-text"
                  rows={4}
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  placeholder="Run OCR or type/paste recognized text here…"
                  className="mt-1 w-full rounded border border-slate-300 p-2 font-mono text-xs"
                />
              </div>

              <div className="space-y-2 rounded border border-slate-200 bg-white p-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Student Admission Fields (Manual Review)
                </h2>

                {issues.length > 0 && (
                  <ul className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                    {issues.map((issue) => (
                      <li key={issue.field}>• {issue.message}</li>
                    ))}
                  </ul>
                )}

                <div className="max-h-[44vh] space-y-2 overflow-y-auto pr-1">
                  {FIELD_LABELS.map(({ key, label, placeholder, multiline }) => (
                    <div key={key}>
                      <label htmlFor={`field-${key}`} className="block text-xs font-medium text-slate-700">
                        {label}
                      </label>
                      {multiline ? (
                        <textarea
                          id={`field-${key}`}
                          rows={2}
                          value={fields[key]}
                          placeholder={placeholder}
                          onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      ) : (
                        <input
                          id={`field-${key}`}
                          type="text"
                          value={fields[key]}
                          placeholder={placeholder}
                          onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveDraft()}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleApproveAndSave()}
                    className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Mark Reviewed & Save Record'}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
