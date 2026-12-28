import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import type {
  ConnectionState,
  ProcessingStatus,
  RealtimeActivityEvent,
  ScannedPage
} from '@formflow/shared-types';
import {
  deriveStudentSummary,
  type StudentRecord
} from '@formflow/form-schema';
import { createId } from '@formflow/shared-utils';
import type { AppSettingsState, DashboardMetrics } from '../types';
import {
  computeBatchSummaries,
  createLocalDevFixtureBundle,
  loadInitialWorkspaceData,
  persistActivityEvent,
  persistBatchCreate,
  persistBatchDelete,
  persistBatchRename,
  persistPageAttachment,
  persistStudentCreate,
  persistStudentDelete,
  persistStudentUpdate,
  type StoredBatchRecord
} from '../services/storage/repository';
import { idbPut } from '../services/storage/indexedDb';

interface AppStoreContextValue {
  studentRecords: StudentRecord[];
  students: ReturnType<typeof deriveStudentSummary>[];
  batches: ReturnType<typeof computeBatchSummaries>;
  activity: RealtimeActivityEvent[];
  mobileConnection: ConnectionState;
  settings: AppSettingsState;
  metrics: DashboardMetrics;
  isHydrated: boolean;
  updateSettings: (partial: Partial<AppSettingsState>) => void;
  createBatch: (name: string, description?: string) => Promise<StoredBatchRecord>;
  renameBatch: (batchId: string, name: string, description?: string) => Promise<void>;
  deleteBatch: (batchId: string, deleteStudents?: boolean) => Promise<void>;
  createStudent: (batchId?: string | null) => Promise<StudentRecord>;
  updateStudent: (student: StudentRecord) => Promise<StudentRecord>;
  deleteStudent: (studentId: string) => Promise<void>;
  moveStudentsToBatch: (studentIds: string[], targetBatchId: string | null) => Promise<void>;
  attachDocumentToStudent: (
    studentId: string,
    mimeType: ScannedPage['mimeType'],
    dataUrl: string
  ) => Promise<ScannedPage | null>;
  queueBatchForOcr: (batchId: string) => Promise<number>;
  refreshFromApi: () => Promise<void>;
  seedDevFixtures: () => Promise<void>;
}

const defaultSettings: AppSettingsState = {
  ocrProvider: 'local-stub',
  aiProvider: 'local-rule',
  institutionalConsent: false,
  communicationMode: 'lan',
  retentionDays: 30,
  autoDetectDocument: true
};

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [rawBatches, setRawBatches] = useState<StoredBatchRecord[]>([]);
  const [studentRecords, setStudentRecords] = useState<StudentRecord[]>([]);
  const [activity, setActivity] = useState<RealtimeActivityEvent[]>([]);
  const [mobileConnection] = useState<ConnectionState>('disconnected');
  const [settings, setSettings] = useState<AppSettingsState>(defaultSettings);
  const [isHydrated, setIsHydrated] = useState(false);

  const logActivity = useCallback(
    async (
      category: RealtimeActivityEvent['category'],
      message: string,
      studentId?: string
    ) => {
      const event: RealtimeActivityEvent = {
        id: createId('act'),
        timestamp: new Date().toISOString(),
        category,
        message,
        studentId
      };
      setActivity((prev) => [event, ...prev].slice(0, 50));
      await persistActivityEvent(event);
    },
    []
  );

  useEffect(() => {
    let active = true;
    loadInitialWorkspaceData()
      .then((data) => {
        if (!active) return;
        setRawBatches((prev) => (prev.length > 0 ? prev : data.batches));
        setStudentRecords((prev) => (prev.length > 0 ? prev : data.students));
        setActivity((prev) => (prev.length > 0 ? prev : data.activity));
        setIsHydrated(true);
      })
      .catch(() => {
        if (active) setIsHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const students = useMemo(
    () => studentRecords.map(deriveStudentSummary),
    [studentRecords]
  );

  const batches = useMemo(
    () => computeBatchSummaries(rawBatches, studentRecords),
    [rawBatches, studentRecords]
  );

  const metrics = useMemo<DashboardMetrics>(() => {
    return {
      totalStudents: studentRecords.length,
      totalScannedRecords: studentRecords.filter((s) => s.pages.length > 0).length,
      pendingOcr: studentRecords.filter(
        (s) => s.processingStatus === 'pending_ocr' || s.processingStatus === 'ocr_processing'
      ).length,
      awaitingReview: studentRecords.filter((s) => s.processingStatus === 'awaiting_review').length,
      completedRecords: studentRecords.filter((s) => s.processingStatus === 'completed').length,
      totalBatches: rawBatches.length
    };
  }, [studentRecords, rawBatches]);

  const updateSettings = (partial: Partial<AppSettingsState>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const createBatch = async (name: string, description?: string) => {
    const batch = await persistBatchCreate(name, description);
    setRawBatches((prev) => [batch, ...prev]);
    await logActivity('batch', `Created batch "${batch.name}"`);
    return batch;
  };

  const renameBatch = async (batchId: string, name: string, description?: string) => {
    const existing = rawBatches.find((b) => b.id === batchId);
    if (!existing) return;
    const updated = await persistBatchRename(existing, name, description);
    setRawBatches((prev) => prev.map((b) => (b.id === batchId ? updated : b)));
    await logActivity('batch', `Renamed batch to "${updated.name}"`);
  };

  const deleteBatch = async (batchId: string, deleteStudents = false) => {
    const existing = rawBatches.find((b) => b.id === batchId);
    await persistBatchDelete(batchId, deleteStudents);
    setRawBatches((prev) => prev.filter((b) => b.id !== batchId));
    if (deleteStudents) {
      setStudentRecords((prev) => prev.filter((s) => s.batchId !== batchId));
    } else {
      setStudentRecords((prev) =>
        prev.map((s) => (s.batchId === batchId ? { ...s, batchId: null } : s))
      );
    }
    await logActivity('batch', `Deleted batch "${existing?.name ?? batchId}"`);
  };

  const createStudent = async (batchId: string | null = null) => {
    const student = await persistStudentCreate(batchId);
    setStudentRecords((prev) => [student, ...prev]);
    await logActivity('review', `Created student record ${student.id}`, student.id);
    return student;
  };

  const updateStudent = async (student: StudentRecord) => {
    const updated = await persistStudentUpdate(student);
    setStudentRecords((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    await logActivity('review', `Saved updates for record ${updated.id}`, updated.id);
    return updated;
  };

  const deleteStudent = async (studentId: string) => {
    await persistStudentDelete(studentId);
    setStudentRecords((prev) => prev.filter((s) => s.id !== studentId));
    await logActivity('review', `Deleted student record ${studentId}`);
  };

  const moveStudentsToBatch = async (studentIds: string[], targetBatchId: string | null) => {
    const updatedRecords = await Promise.all(
      studentRecords
        .filter((s) => studentIds.includes(s.id))
        .map((s) => persistStudentUpdate({ ...s, batchId: targetBatchId }))
    );
    const updatedMap = new Map(updatedRecords.map((s) => [s.id, s]));
    setStudentRecords((prev) => prev.map((s) => updatedMap.get(s.id) ?? s));
    await logActivity('batch', `Moved ${updatedRecords.length} student(s) between batches`);
  };

  const attachDocumentToStudent = async (
    studentId: string,
    mimeType: ScannedPage['mimeType'],
    dataUrl: string
  ) => {
    const target = studentRecords.find((s) => s.id === studentId);
    if (!target) return null;
    const { student: updated, page } = await persistPageAttachment(target, mimeType, dataUrl);
    setStudentRecords((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
    await logActivity('scanner', `Imported document page ${page.pageNumber} for ${studentId}`, studentId);
    return page;
  };

  const queueBatchForOcr = async (batchId: string) => {
    const targets = studentRecords.filter((s) => s.batchId === batchId && s.pages.length > 0);
    const nextStatus: ProcessingStatus = 'pending_ocr';
    const updatedList = await Promise.all(
      targets.map((s) => persistStudentUpdate({ ...s, processingStatus: nextStatus }))
    );
    const map = new Map(updatedList.map((s) => [s.id, s]));
    setStudentRecords((prev) => prev.map((s) => map.get(s.id) ?? s));
    await logActivity('ocr', `Queued ${updatedList.length} scanned form(s) for OCR`);
    return updatedList.length;
  };

  const refreshFromApi = useCallback(async () => {
    const data = await loadInitialWorkspaceData();
    if (data.apiSynced) {
      setRawBatches(data.batches);
      setStudentRecords(data.students);
      setActivity(data.activity);
    }
  }, []);

  const seedDevFixtures = async () => {
    const { batch, student } = createLocalDevFixtureBundle();
    await idbPut('batches', batch);
    await idbPut('students', student);
    setRawBatches((prev) => [batch, ...prev]);
    setStudentRecords((prev) => [student, ...prev]);
    await logActivity('batch', 'Loaded synthetic local-dev test fixture');
  };

  return (
    <AppStoreContext.Provider
      value={{
        studentRecords,
        students,
        batches,
        activity,
        mobileConnection,
        settings,
        metrics,
        isHydrated,
        updateSettings,
        createBatch,
        renameBatch,
        deleteBatch,
        createStudent,
        updateStudent,
        deleteStudent,
        moveStudentsToBatch,
        attachDocumentToStudent,
        queueBatchForOcr,
        refreshFromApi,
        seedDevFixtures
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error('useAppStore must be used inside AppStoreProvider');
  }
  return ctx;
}
