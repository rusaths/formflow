import fs from 'node:fs';
import path from 'node:path';
import type {
  BatchSummary,
  RealtimeActivityEvent,
  ScannedPage
} from '@formflow/shared-types';
import {
  createEmptyStudentAdmissionForm,
  INITIAL_SECTION_STATUSES,
  type StudentRecord
} from '@formflow/form-schema';
import { createId } from '@formflow/shared-utils';

export interface StoredBatch {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredOcrRun {
  studentId: string;
  ocrProviderId: string;
  aiProviderId: string;
  pages: Array<{
    pageNumber: number;
    rawText: string;
    filteredLines: string[];
    tokenCount: number;
    checkboxCount: number;
    diagnostics: string[];
    processedAt: string;
  }>;
  stageTraces: Array<{
    stage: string;
    status: string;
    durationMs: number;
    detail: string;
  }>;
  warnings: Array<{
    fieldPath: string;
    reason: string;
    severity: 'info' | 'warning' | 'error';
  }>;
  validationIssueCount: number;
  completedAt: string;
}

interface PersistedDb {
  batches: StoredBatch[];
  students: StudentRecord[];
  activity: RealtimeActivityEvent[];
  ocrRuns: Record<string, StoredOcrRun>;
}

export class FileDataStore {
  readonly kind = 'file' as const;
  private readonly dbPath: string;
  private readonly docsDir: string;

  constructor(baseDir: string) {
    const resolved = path.resolve(baseDir);
    this.dbPath = path.join(resolved, 'db.json');
    this.docsDir = path.join(resolved, 'documents');
    fs.mkdirSync(this.docsDir, { recursive: true });
    if (!fs.existsSync(this.dbPath)) {
      this.writeDb({ batches: [], students: [], activity: [], ocrRuns: {} });
    }
  }

  private readDb(): PersistedDb {
    try {
      const raw = fs.readFileSync(this.dbPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDb>;
      return {
        batches: Array.isArray(parsed.batches) ? parsed.batches : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        ocrRuns: parsed.ocrRuns && typeof parsed.ocrRuns === 'object' ? parsed.ocrRuns : {}
      };
    } catch {
      return { batches: [], students: [], activity: [], ocrRuns: {} };
    }
  }

  private writeDb(db: PersistedDb): void {
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  private appendActivity(
    db: PersistedDb,
    category: RealtimeActivityEvent['category'],
    message: string,
    studentId?: string
  ): void {
    db.activity.unshift({
      id: createId('act'),
      timestamp: new Date().toISOString(),
      category,
      message,
      studentId
    });
    if (db.activity.length > 50) {
      db.activity = db.activity.slice(0, 50);
    }
  }

  listActivity(): RealtimeActivityEvent[] {
    return this.readDb().activity;
  }

  listBatches(): BatchSummary[] {
    const db = this.readDb();
    return db.batches.map((b) => {
      const inBatch = db.students.filter((s) => s.batchId === b.id);
      return {
        ...b,
        studentCount: inBatch.length,
        completedCount: inBatch.filter((s) => s.processingStatus === 'completed').length
      };
    });
  }

  createBatch(name: string, description?: string): BatchSummary {
    const db = this.readDb();
    const now = new Date().toISOString();
    const batch: StoredBatch = {
      id: createId('batch'),
      name: name.trim(),
      description: description?.trim(),
      createdAt: now,
      updatedAt: now
    };
    db.batches.unshift(batch);
    this.appendActivity(db, 'batch', `Created batch "${batch.name}"`);
    this.writeDb(db);
    return { ...batch, studentCount: 0, completedCount: 0 };
  }

  renameBatch(batchId: string, name: string, description?: string): BatchSummary | null {
    const db = this.readDb();
    const target = db.batches.find((b) => b.id === batchId);
    if (!target) return null;
    target.name = name.trim();
    if (description !== undefined) {
      target.description = description.trim();
    }
    target.updatedAt = new Date().toISOString();
    this.appendActivity(db, 'batch', `Renamed batch to "${target.name}"`);
    this.writeDb(db);
    const inBatch = db.students.filter((s) => s.batchId === target.id);
    return {
      ...target,
      studentCount: inBatch.length,
      completedCount: inBatch.filter((s) => s.processingStatus === 'completed').length
    };
  }

  deleteBatch(batchId: string, deleteStudents = false): boolean {
    const db = this.readDb();
    const target = db.batches.find((b) => b.id === batchId);
    if (!target) return false;
    db.batches = db.batches.filter((b) => b.id !== batchId);

    if (deleteStudents) {
      const removed = db.students.filter((s) => s.batchId === batchId);
      for (const student of removed) {
        this.deleteStudentDocFiles(student);
      }
      db.students = db.students.filter((s) => s.batchId !== batchId);
    } else {
      for (const student of db.students) {
        if (student.batchId === batchId) {
          student.batchId = null;
          student.updatedAt = new Date().toISOString();
        }
      }
    }

    this.appendActivity(db, 'batch', `Deleted batch "${target.name}"`);
    this.writeDb(db);
    return true;
  }

  listStudents(batchId?: string): StudentRecord[] {
    const db = this.readDb();
    if (batchId) {
      return db.students.filter((s) => s.batchId === batchId);
    }
    return db.students;
  }

  getStudent(id: string): StudentRecord | null {
    const db = this.readDb();
    return db.students.find((s) => s.id === id) ?? null;
  }

  createStudent(input?: Partial<StudentRecord>): StudentRecord {
    const db = this.readDb();
    const now = new Date().toISOString();
    const record: StudentRecord = {
      id: input?.id ?? createId('stu'),
      batchId: input?.batchId ?? null,
      processingStatus: input?.processingStatus ?? 'captured',
      sectionStatuses: input?.sectionStatuses ?? { ...INITIAL_SECTION_STATUSES },
      pages: input?.pages ?? [],
      form: input?.form ?? createEmptyStudentAdmissionForm(),
      isDevFixture: input?.isDevFixture,
      createdAt: now,
      updatedAt: now
    };
    db.students.unshift(record);
    this.appendActivity(db, 'review', `Created student record ${record.id}`, record.id);
    this.writeDb(db);
    return record;
  }

  updateStudent(id: string, patch: Partial<StudentRecord>): StudentRecord | null {
    const db = this.readDb();
    const idx = db.students.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    const existing = db.students[idx]!;
    const updated: StudentRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    };
    db.students[idx] = updated;
    this.appendActivity(db, 'review', `Updated student record ${updated.id}`, updated.id);
    this.writeDb(db);
    return updated;
  }

  deleteStudent(id: string): boolean {
    const db = this.readDb();
    const target = db.students.find((s) => s.id === id);
    if (!target) return false;
    this.deleteStudentDocFiles(target);
    db.students = db.students.filter((s) => s.id !== id);
    delete db.ocrRuns[id];
    this.appendActivity(db, 'review', `Deleted student record ${id}`);
    this.writeDb(db);
    return true;
  }

  saveOcrRun(run: StoredOcrRun): void {
    const db = this.readDb();
    db.ocrRuns[run.studentId] = run;
    this.appendActivity(
      db,
      'ocr',
      `Completed 8-stage OCR & extraction for ${run.studentId} (${run.ocrProviderId}/${run.aiProviderId})`,
      run.studentId
    );
    this.writeDb(db);
  }

  getOcrRun(studentId: string): StoredOcrRun | null {
    return this.readDb().ocrRuns[studentId] ?? null;
  }

  moveStudentsToBatch(studentIds: string[], targetBatchId: string | null): number {
    const db = this.readDb();
    let count = 0;
    const now = new Date().toISOString();
    for (const student of db.students) {
      if (studentIds.includes(student.id)) {
        student.batchId = targetBatchId;
        student.updatedAt = now;
        count += 1;
      }
    }
    if (count > 0) {
      this.appendActivity(
        db,
        'batch',
        `Moved ${count} student record(s) ${targetBatchId ? `to batch ${targetBatchId}` : 'out of batch'}`
      );
      this.writeDb(db);
    }
    return count;
  }

  attachPage(
    studentId: string,
    mimeType: ScannedPage['mimeType'],
    base64Data: string,
    pageNumber?: number,
    blurScore?: number
  ): ScannedPage | null {
    const db = this.readDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return null;

    const pageId = createId('page');
    const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
    const storageKey = `${studentId}_${pageId}.${ext}`;
    const buffer = Buffer.from(base64Data, 'base64');
    fs.writeFileSync(path.join(this.docsDir, storageKey), buffer);

    const nextPageNumber = pageNumber ?? student.pages.length + 1;
    const page: ScannedPage = {
      id: pageId,
      studentId,
      pageNumber: nextPageNumber,
      mimeType,
      blurScore,
      capturedAt: new Date().toISOString(),
      storageKey
    };
    student.pages.push(page);
    student.updatedAt = new Date().toISOString();
    if (student.processingStatus === 'captured') {
      student.processingStatus = 'pending_ocr';
    }
    this.appendActivity(db, 'scanner', `Attached page ${nextPageNumber} to ${studentId}`, studentId);
    this.writeDb(db);
    return page;
  }

  readPageContent(studentId: string, pageId: string): { mimeType: string; buffer: Buffer } | null {
    const student = this.getStudent(studentId);
    if (!student) return null;
    const page = student.pages.find((p) => p.id === pageId);
    if (!page) return null;
    const filePath = path.join(this.docsDir, path.basename(page.storageKey));
    if (!fs.existsSync(filePath)) return null;
    return { mimeType: page.mimeType, buffer: fs.readFileSync(filePath) };
  }

  deletePage(studentId: string, pageId: string): boolean {
    const db = this.readDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return false;
    const page = student.pages.find((p) => p.id === pageId);
    if (!page) return false;

    const filePath = path.join(this.docsDir, path.basename(page.storageKey));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    student.pages = student.pages
      .filter((p) => p.id !== pageId)
      .map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
    student.updatedAt = new Date().toISOString();
    this.appendActivity(db, 'scanner', `Removed document page from ${studentId}`, studentId);
    this.writeDb(db);
    return true;
  }

  private deleteStudentDocFiles(student: StudentRecord): void {
    for (const page of student.pages) {
      const filePath = path.join(this.docsDir, path.basename(page.storageKey));
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
  }
}
