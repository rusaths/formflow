import type {
  BatchSummary,
  RealtimeActivityEvent,
  ScannedPage
} from '@formflow/shared-types';
import type { StudentRecord } from '@formflow/form-schema';
import type { StoredOcrRun } from './fileStore';

export type MaybePromise<T> = T | Promise<T>;

export interface DataStore {
  readonly kind: 'file' | 'postgres';
  listActivity(): MaybePromise<RealtimeActivityEvent[]>;
  listBatches(): MaybePromise<BatchSummary[]>;
  createBatch(name: string, description?: string): MaybePromise<BatchSummary>;
  renameBatch(batchId: string, name: string, description?: string): MaybePromise<BatchSummary | null>;
  deleteBatch(batchId: string, deleteStudents?: boolean): MaybePromise<boolean>;
  listStudents(batchId?: string): MaybePromise<StudentRecord[]>;
  getStudent(id: string): MaybePromise<StudentRecord | null>;
  createStudent(input?: Partial<StudentRecord>): MaybePromise<StudentRecord>;
  updateStudent(id: string, patch: Partial<StudentRecord>): MaybePromise<StudentRecord | null>;
  deleteStudent(id: string): MaybePromise<boolean>;
  saveOcrRun(run: StoredOcrRun): MaybePromise<void>;
  getOcrRun(studentId: string): MaybePromise<StoredOcrRun | null>;
  moveStudentsToBatch(studentIds: string[], targetBatchId: string | null): MaybePromise<number>;
  attachPage(
    studentId: string,
    mimeType: ScannedPage['mimeType'],
    base64Data: string,
    pageNumber?: number,
    blurScore?: number
  ): MaybePromise<ScannedPage | null>;
  readPageContent(
    studentId: string,
    pageId: string
  ): MaybePromise<{ mimeType: string; buffer: Buffer } | null>;
  deletePage(studentId: string, pageId: string): MaybePromise<boolean>;
  healthCheck?(): Promise<boolean>;
  close?(): Promise<void>;
}
