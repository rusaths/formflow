import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Save, ScanSearch, AlertTriangle, Settings2 } from 'lucide-react';
import {
  ADMISSION_SECTIONS,
  INITIAL_SECTION_STATUSES,
  type StudentRecord
} from '@formflow/form-schema';
import type { BatchSummary, SectionId, SectionStatus } from '@formflow/shared-types';
import type { FieldApplyResult, FieldDiagnostic } from '../messaging';
import { useEmisTabStatus } from './hooks/useEmisTabStatus';
import { Header } from './components/Header';
import { StudentSelector } from './components/StudentSelector';
import { SectionView } from './sections/SectionView';
import { extractFlatSectionValues, updateFormFieldValue } from './sectionHelpers';
import { getLocalExtensionState, setLocalExtensionState } from '../storage';

const DEFAULT_API_BASE = 'http://localhost:4000';
const OVERRIDES_KEY = 'formflow_manual_mapping_overrides';
const CACHE_KEY = 'formflow_extension_cache_v1';

interface ExtensionCacheState {
  apiBaseUrl: string;
  students: StudentRecord[];
  batches: BatchSummary[];
  selectedBatchId: string;
  selectedStudentId: string | null;
  sectionIndex: number;
  autoFollowSection: boolean;
}

export function SidePanel() {
  const { status: tabStatus, refreshStatus, diagnoseSection, applySection } = useEmisTabStatus();
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_BASE);
  const [showSettings, setShowSettings] = useState(false);
  const [autoFollowSection, setAutoFollowSection] = useState(true);

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [apiConnected, setApiConnected] = useState(false);
  const [studentIndex, setStudentIndex] = useState(0);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [manualOverrides, setManualOverrides] = useState<Record<string, string>>({});
  const [diagnostics, setDiagnostics] = useState<FieldDiagnostic[]>([]);
  const [applyResults, setApplyResults] = useState<FieldApplyResult[]>([]);
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'warning'; text: string } | null>(null);
  const [applying, setApplying] = useState(false);

  const filteredStudents = useMemo(() => {
    if (!selectedBatchId) return students;
    return students.filter((s) => s.batchId === selectedBatchId);
  }, [students, selectedBatchId]);

  const safeStudentIndex = Math.min(studentIndex, Math.max(0, filteredStudents.length - 1));
  const currentSection = ADMISSION_SECTIONS[sectionIndex] ?? ADMISSION_SECTIONS[0]!;
  const currentStudent = filteredStudents[safeStudentIndex] ?? null;
  const sectionStatuses = currentStudent?.sectionStatuses ?? INITIAL_SECTION_STATUSES;

  const persistCache = useCallback(
    (patch: Partial<ExtensionCacheState>) => {
      const cache: ExtensionCacheState = {
        apiBaseUrl: patch.apiBaseUrl ?? apiBaseUrl,
        students: patch.students ?? students,
        batches: patch.batches ?? batches,
        selectedBatchId: patch.selectedBatchId ?? selectedBatchId,
        selectedStudentId:
          patch.selectedStudentId !== undefined
            ? patch.selectedStudentId
            : (currentStudent?.id ?? null),
        sectionIndex: patch.sectionIndex ?? sectionIndex,
        autoFollowSection: patch.autoFollowSection ?? autoFollowSection
      };
      void setLocalExtensionState(CACHE_KEY, cache);
    },
    [apiBaseUrl, students, batches, selectedBatchId, currentStudent, sectionIndex, autoFollowSection]
  );

  const loadWorkspaceRecords = useCallback(
    async (baseUrl = apiBaseUrl) => {
      try {
        const [sRes, bRes] = await Promise.all([
          fetch(`${baseUrl}/api/students`),
          fetch(`${baseUrl}/api/batches`)
        ]);
        if (!sRes.ok) throw new Error('API unavailable');
        const sData = (await sRes.json()) as { students: StudentRecord[] };
        const bData = bRes.ok ? ((await bRes.json()) as { batches: BatchSummary[] }) : { batches: [] };
        setStudents(sData.students ?? []);
        setBatches(bData.batches ?? []);
        setApiConnected(true);
        void setLocalExtensionState(CACHE_KEY, {
          apiBaseUrl: baseUrl,
          students: sData.students ?? [],
          batches: bData.batches ?? [],
          selectedBatchId,
          selectedStudentId: currentStudent?.id ?? null,
          sectionIndex,
          autoFollowSection
        } satisfies ExtensionCacheState);
      } catch {
        setApiConnected(false);
      }
    },
    [apiBaseUrl, selectedBatchId, currentStudent?.id, sectionIndex, autoFollowSection]
  );

  // Hydrate cached state on open, then refresh from live API
  useEffect(() => {
    void getLocalExtensionState<Record<string, string>>(OVERRIDES_KEY).then((saved) => {
      if (saved) setManualOverrides(saved);
    });
    void getLocalExtensionState<ExtensionCacheState>(CACHE_KEY).then((cached) => {
      const targetUrl = cached?.apiBaseUrl || DEFAULT_API_BASE;
      if (cached) {
        setApiBaseUrl(targetUrl);
        setStudents(cached.students ?? []);
        setBatches(cached.batches ?? []);
        setSelectedBatchId(cached.selectedBatchId ?? '');
        setSectionIndex(cached.sectionIndex ?? 0);
        setAutoFollowSection(cached.autoFollowSection ?? true);
        if (cached.selectedStudentId && cached.students?.length) {
          const idx = cached.students.findIndex((s) => s.id === cached.selectedStudentId);
          if (idx >= 0) setStudentIndex(idx);
        }
      }
      void loadWorkspaceRecords(targetUrl);
    });
  }, []);

  // Auto-follow section when the EMIS page transitions dynamically
  useEffect(() => {
    if (!autoFollowSection || !tabStatus.detectedSection) return;
    const matchIdx = ADMISSION_SECTIONS.findIndex((s) => s.id === tabStatus.detectedSection);
    if (matchIdx >= 0 && matchIdx !== sectionIndex) {
      setSectionIndex(matchIdx);
    }
  }, [autoFollowSection, tabStatus.detectedSection]);

  // Run mapping diagnostics whenever section or tab changes
  useEffect(() => {
    setApplyResults([]);
    if (!tabStatus.authorized) {
      setDiagnostics([]);
      return;
    }
    void diagnoseSection(currentSection.id, manualOverrides).then((res) => {
      if (res) setDiagnostics(res.diagnostics);
    });
  }, [tabStatus.authorized, currentSection.id, manualOverrides, diagnoseSection]);

  const handleFieldChange = (fieldKey: string, value: string | boolean | null) => {
    if (!currentStudent) return;
    const updatedForm = updateFormFieldValue(currentStudent.form, currentSection.id, fieldKey, value);
    const nextStudents = students.map((s) =>
      s.id === currentStudent.id ? { ...s, form: updatedForm } : s
    );
    setStudents(nextStudents);
    persistCache({ students: nextStudents });
  };

  const handleOverrideChange = (fieldKey: string, selector: string) => {
    const next = { ...manualOverrides };
    if (selector) {
      next[fieldKey] = selector;
    } else {
      delete next[fieldKey];
    }
    setManualOverrides(next);
    void setLocalExtensionState(OVERRIDES_KEY, next);
  };

  const handleSaveCorrections = async (overrideStatus?: SectionStatus) => {
    if (!currentStudent) return;
    const nextStatuses = overrideStatus
      ? { ...currentStudent.sectionStatuses, [currentSection.id]: overrideStatus }
      : currentStudent.sectionStatuses;
    const payload = {
      form: currentStudent.form,
      sectionStatuses: nextStatuses
    };

    try {
      const res = await fetch(`${apiBaseUrl}/api/students/${currentStudent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Save failed');
      const data = (await res.json()) as { student: StudentRecord };
      const nextStudents = students.map((s) => (s.id === data.student.id ? data.student : s));
      setStudents(nextStudents);
      persistCache({ students: nextStudents });
      setFeedback({ tone: 'success', text: 'Synced corrections to FormFlow Desktop.' });
    } catch {
      setFeedback({ tone: 'warning', text: 'Offline — changes cached locally until Desktop reconnects.' });
    }
  };

  const handleApplySection = async () => {
    if (!currentStudent) {
      setFeedback({ tone: 'warning', text: 'Load a student record before applying.' });
      return;
    }
    if (!tabStatus.authorized) {
      setFeedback({
        tone: 'warning',
        text: 'Navigate to https://sis.emis.moe.gov.lk/ to apply this section.'
      });
      return;
    }

    setApplying(true);
    setFeedback({ tone: 'info', text: `Applying ${currentSection.shortTitle}...` });

    const flatValues = extractFlatSectionValues(currentStudent.form, currentSection.id);
    const summary = await applySection(
      currentSection.id,
      flatValues,
      manualOverrides,
      allowOverwrite
    );

    setApplying(false);
    if (!summary) {
      setFeedback({
        tone: 'warning',
        text: 'Could not communicate with the EMIS page. Refresh the tab and retry.'
      });
      return;
    }

    setApplyResults(summary.results);
    const nextStatus: SectionStatus = summary.verifiedAll ? 'applied' : 'needs_attention';
    const nextStudents = students.map((s) =>
      s.id === currentStudent.id
        ? {
            ...s,
            sectionStatuses: { ...s.sectionStatuses, [currentSection.id]: nextStatus }
          }
        : s
    );
    setStudents(nextStudents);
    await handleSaveCorrections(nextStatus);

    setFeedback({
      tone: summary.verifiedAll ? 'success' : 'warning',
      text: `${summary.filledCount} field(s) filled & verified · ${summary.attentionCount} need attention · ${summary.skippedCount} skipped.`
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-slate-900">
      <Header
        tabStatus={tabStatus}
        apiConnected={apiConnected}
        onRefresh={() => {
          refreshStatus();
          void loadWorkspaceRecords();
        }}
      />

      <div className="bg-forest-900 px-3.5 py-1.5 flex items-center justify-between text-[10px] text-emerald-100 border-b border-forest-800">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={autoFollowSection}
            onChange={(e) => {
              setAutoFollowSection(e.target.checked);
              persistCache({ autoFollowSection: e.target.checked });
            }}
          />
          Auto-follow EMIS section
        </label>
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
        >
          <Settings2 className="w-3 h-3" />
          API
        </button>
      </div>

      {showSettings ? (
        <div className="bg-white border-b border-slate-200 px-3.5 py-2 flex gap-1.5">
          <input
            type="url"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            placeholder="http://localhost:4000"
            className="flex-1 text-[11px] px-2 py-1 border border-slate-200 rounded"
          />
          <button
            type="button"
            onClick={() => {
              persistCache({ apiBaseUrl });
              void loadWorkspaceRecords(apiBaseUrl);
              setShowSettings(false);
            }}
            className="px-2.5 py-1 rounded bg-forest-900 text-white text-[11px] font-medium cursor-pointer"
          >
            Connect
          </button>
        </div>
      ) : null}

      <StudentSelector
        students={filteredStudents}
        batches={batches}
        selectedBatchId={selectedBatchId}
        currentIndex={safeStudentIndex}
        onSelectBatchId={(batchId) => {
          setSelectedBatchId(batchId);
          setStudentIndex(0);
          setApplyResults([]);
          persistCache({ selectedBatchId: batchId });
        }}
        onSelectIndex={(idx) => {
          setStudentIndex(idx);
          setApplyResults([]);
          setFeedback(null);
          persistCache({ selectedStudentId: filteredStudents[idx]?.id ?? null });
        }}
      />

      <nav className="px-2.5 py-2 bg-white border-b border-slate-200 flex gap-1 overflow-x-auto">
        {ADMISSION_SECTIONS.map((section, idx) => {
          const active = idx === sectionIndex;
          const st: SectionStatus = sectionStatuses[section.id];
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => {
                setSectionIndex(idx);
                setFeedback(null);
                persistCache({ sectionIndex: idx });
              }}
              className={`px-2 py-1.5 rounded-md text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                active
                  ? 'bg-forest-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-forest-50'
              }`}
            >
              <span>
                {section.order}. {section.shortTitle}
              </span>
              {st === 'applied' ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : null}
            </button>
          );
        })}
      </nav>

      <main className="flex-1 p-3 space-y-2.5 overflow-y-auto">
        {feedback ? (
          <div
            className={`rounded-lg border px-2.5 py-2 text-[11px] flex items-start gap-1.5 ${
              feedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : feedback.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <div className="flex items-center justify-between text-[11px] text-slate-600 px-0.5">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={allowOverwrite}
              onChange={(e) => setAllowOverwrite(e.target.checked)}
            />
            Allow overwriting existing EMIS values
          </label>
          <button
            type="button"
            onClick={() =>
              void diagnoseSection(currentSection.id as SectionId, manualOverrides).then((r) => {
                if (r) setDiagnostics(r.diagnostics);
              })
            }
            className="inline-flex items-center gap-1 text-forest-900 hover:underline cursor-pointer"
          >
            <ScanSearch className="w-3 h-3" />
            Re-scan
          </button>
        </div>

        <SectionView
          section={currentSection}
          status={sectionStatuses[currentSection.id]}
          form={currentStudent?.form ?? null}
          diagnostics={diagnostics}
          controls={tabStatus.controls}
          manualOverrides={manualOverrides}
          applyResults={applyResults}
          onFieldChange={handleFieldChange}
          onOverrideChange={handleOverrideChange}
        />
      </main>

      <footer className="p-3 bg-white border-t border-slate-200 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={sectionIndex <= 0}
            onClick={() => setSectionIndex((i) => Math.max(0, i - 1))}
            className="px-2 py-2 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={!currentStudent}
            onClick={() => void handleSaveCorrections()}
            className="px-2 py-2 rounded-lg border border-forest-800/30 text-[11px] font-medium text-forest-900 hover:bg-forest-50 disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <Save className="w-3 h-3" />
            Save
          </button>
          <button
            type="button"
            disabled={sectionIndex >= ADMISSION_SECTIONS.length - 1}
            onClick={() =>
              setSectionIndex((i) => Math.min(ADMISSION_SECTIONS.length - 1, i + 1))
            }
            className="px-2 py-2 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
        <button
          type="button"
          disabled={applying}
          onClick={() => void handleApplySection()}
          className="w-full px-3 py-2.5 rounded-lg bg-forest-900 hover:bg-forest-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          {applying ? 'Applying...' : `Apply ${currentSection.shortTitle} to EMIS`}
        </button>
        <p className="text-[10px] text-center text-slate-400">
          FormFlow never clicks Save as Draft or Submit automatically.
        </p>
      </footer>
    </div>
  );
}

export default SidePanel;
