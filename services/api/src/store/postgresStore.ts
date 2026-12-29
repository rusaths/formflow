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
import type { StoredOcrRun } from './fileStore';
import type { DataStore } from './types';

export interface PgQueryResult<Row = Record<string, unknown>> {
  rows: Row[];
  rowCount: number | null;
}

export interface PgPoolLike {
  query<Row = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<PgQueryResult<Row>>;
  end(): Promise<void>;
}

export interface PostgresStoreOptions {
  connectionString: string;
  pool?: PgPoolLike;
  /**
   * When true, scanned page bytes are stored privately in PostgreSQL BYTEA
   * (never exposed publicly). For large volumes, configure a private object
   * storage provider adapter instead.
   */
  storeDocumentsInPostgres?: boolean;
}

interface PgStudentRow {
  id: string;
  batch_id: string | null;
  processing_status: StudentRecord['processingStatus'];
  section_statuses: StudentRecord['sectionStatuses'];
  form_data: StudentRecord['form'];
  is_dev_fixture: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface PgPageRow {
  id: string;
  student_id: string;
  page_number: number;
  mime_type: ScannedPage['mimeType'];
  width: number | null;
  height: number | null;
  blur_score: number | null;
  storage_key: string;
  captured_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapPageRow(row: PgPageRow): ScannedPage {
  return {
    id: row.id,
    studentId: row.student_id,
    pageNumber: row.page_number,
    mimeType: row.mime_type,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
    blurScore: row.blur_score ?? undefined,
    storageKey: row.storage_key,
    capturedAt: toIso(row.captured_at)
  };
}

/**
 * Neon PostgreSQL storage adapter using strictly parameterized SQL queries.
 * Preserves the DataStore interface so FileDataStore remains available for
 * local development and offline tests.
 */
export class PostgresDataStore implements DataStore {
  readonly kind = 'postgres' as const;
  private pool: PgPoolLike | null;
  private readonly connectionString: string;
  private readonly storeDocumentsInPostgres: boolean;

  constructor(options: PostgresStoreOptions) {
    this.connectionString = options.connectionString.trim();
    this.pool = options.pool ?? null;
    this.storeDocumentsInPostgres = options.storeDocumentsInPostgres ?? true;
  }

  private async getPool(): Promise<PgPoolLike> {
    if (this.pool) {
      return this.pool;
    }
    if (!this.connectionString) {
      throw new Error('DATABASE_NOT_CONFIGURED');
    }
    let pgModule: { Pool: new (cfg: Record<string, unknown>) => PgPoolLike };
    try {
      // Loaded dynamically so the API bundle stays clean even when pg is installed externally
      // or mocked in unit tests.
      const specifier = 'pg';
      pgModule = (await import(specifier)) as {
        Pool: new (cfg: Record<string, unknown>) => PgPoolLike;
      };
    } catch {
      throw new Error('DATABASE_NOT_CONFIGURED');
    }

    const isNeonOrTls =
      this.connectionString.includes('sslmode=require') ||
      this.connectionString.includes('neon.tech') ||
      process.env.NODE_ENV === 'production';

    this.pool = new pgModule.Pool({
      connectionString: this.connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isNeonOrTls ? { rejectUnauthorized: true } : undefined
    });
    return this.pool;
  }

  private async query<Row = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<PgQueryResult<Row>> {
    const pool = await this.getPool();
    try {
      return await pool.query<Row>(text, values);
    } catch {
      // Never propagate raw DB errors containing SQL params or connection strings
      throw new Error('DATABASE_UNAVAILABLE');
    }
  }

  private async appendActivity(
    category: RealtimeActivityEvent['category'],
    message: string,
    studentId?: string
  ): Promise<void> {
    await this.query(
      `INSERT INTO activity_events (id, timestamp, category, message, student_id)
       VALUES ($1, NOW(), $2, $3, $4)`,
      [createId('act'), category, message, studentId ?? null]
    );
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.query('SELECT 1 AS ok');
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async listActivity(): Promise<RealtimeActivityEvent[]> {
    const res = await this.query<{
      id: string;
      timestamp: Date | string;
      category: RealtimeActivityEvent['category'];
      message: string;
      student_id: string | null;
    }>(
      `SELECT id, timestamp, category, message, student_id
       FROM activity_events
       ORDER BY timestamp DESC
       LIMIT 50`
    );
    return res.rows.map((r) => ({
      id: r.id,
      timestamp: toIso(r.timestamp),
      category: r.category,
      message: r.message,
      studentId: r.student_id ?? undefined
    }));
  }

  async listBatches(): Promise<BatchSummary[]> {
    const res = await this.query<{
      id: string;
      name: string;
      description: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      student_count: string | number;
      completed_count: string | number;
    }>(
      `SELECT b.id, b.name, b.description, b.created_at, b.updated_at,
              COUNT(s.id) AS student_count,
              COUNT(s.id) FILTER (WHERE s.processing_status = 'completed') AS completed_count
       FROM batches b
       LEFT JOIN students s ON s.batch_id = b.id
       GROUP BY b.id
       ORDER BY b.created_at DESC`
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
      studentCount: Number(r.student_count ?? 0),
      completedCount: Number(r.completed_count ?? 0)
    }));
  }

  async createBatch(name: string, description?: string): Promise<BatchSummary> {
    const id = createId('batch');
    const cleanName = name.trim();
    const cleanDesc = description?.trim() || null;
    const res = await this.query<{
      id: string;
      name: string;
      description: string | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `INSERT INTO batches (id, name, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, created_at, updated_at`,
      [id, cleanName, cleanDesc]
    );
    const row = res.rows[0]!;
    await this.appendActivity('batch', `Created batch ${id}`);
    return {
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
      studentCount: 0,
      completedCount: 0
    };
  }

  async renameBatch(
    batchId: string,
    name: string,
    description?: string
  ): Promise<BatchSummary | null> {
    const res = await this.query<{ id: string }>(
      `UPDATE batches
       SET name = $2,
           description = COALESCE($3, description),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id`,
      [batchId, name.trim(), description !== undefined ? description.trim() : null]
    );
    if (res.rows.length === 0) return null;
    await this.appendActivity('batch', `Renamed batch ${batchId}`);
    const batches = await this.listBatches();
    return batches.find((b) => b.id === batchId) ?? null;
  }

  async deleteBatch(batchId: string, deleteStudents = false): Promise<boolean> {
    if (deleteStudents) {
      await this.query(`DELETE FROM students WHERE batch_id = $1`, [batchId]);
    } else {
      await this.query(
        `UPDATE students SET batch_id = NULL, updated_at = NOW() WHERE batch_id = $1`,
        [batchId]
      );
    }
    const res = await this.query(`DELETE FROM batches WHERE id = $1`, [batchId]);
    const deleted = (res.rowCount ?? 0) > 0;
    if (deleted) {
      await this.appendActivity('batch', `Deleted batch ${batchId}`);
    }
    return deleted;
  }

  private async loadPagesForStudents(studentIds: string[]): Promise<Map<string, ScannedPage[]>> {
    const map = new Map<string, ScannedPage[]>();
    if (studentIds.length === 0) return map;
    const res = await this.query<PgPageRow>(
      `SELECT id, student_id, page_number, mime_type, width, height, blur_score, storage_key, captured_at
       FROM scanned_pages
       WHERE student_id = ANY($1::text[])
       ORDER BY page_number ASC`,
      [studentIds]
    );
    for (const row of res.rows) {
      const list = map.get(row.student_id) ?? [];
      list.push(mapPageRow(row));
      map.set(row.student_id, list);
    }
    return map;
  }

  async listStudents(batchId?: string): Promise<StudentRecord[]> {
    const res = batchId
      ? await this.query<PgStudentRow>(
          `SELECT id, batch_id, processing_status, section_statuses, form_data, is_dev_fixture, created_at, updated_at
           FROM students
           WHERE batch_id = $1
           ORDER BY created_at DESC`,
          [batchId]
        )
      : await this.query<PgStudentRow>(
          `SELECT id, batch_id, processing_status, section_statuses, form_data, is_dev_fixture, created_at, updated_at
           FROM students
           ORDER BY created_at DESC`
        );

    const pagesByStudent = await this.loadPagesForStudents(res.rows.map((r) => r.id));
    return res.rows.map((row) => ({
      id: row.id,
      batchId: row.batch_id,
      processingStatus: row.processing_status,
      sectionStatuses: row.section_statuses,
      pages: pagesByStudent.get(row.id) ?? [],
      form: row.form_data,
      isDevFixture: row.is_dev_fixture || undefined,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    }));
  }

  async getStudent(id: string): Promise<StudentRecord | null> {
    const res = await this.query<PgStudentRow>(
      `SELECT id, batch_id, processing_status, section_statuses, form_data, is_dev_fixture, created_at, updated_at
       FROM students
       WHERE id = $1`,
      [id]
    );
    const row = res.rows[0];
    if (!row) return null;
    const pagesByStudent = await this.loadPagesForStudents([row.id]);
    return {
      id: row.id,
      batchId: row.batch_id,
      processingStatus: row.processing_status,
      sectionStatuses: row.section_statuses,
      pages: pagesByStudent.get(row.id) ?? [],
      form: row.form_data,
      isDevFixture: row.is_dev_fixture || undefined,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    };
  }

  async createStudent(input?: Partial<StudentRecord>): Promise<StudentRecord> {
    const id = input?.id ?? createId('stu');
    const batchId = input?.batchId ?? null;
    const processingStatus = input?.processingStatus ?? 'captured';
    const sectionStatuses = input?.sectionStatuses ?? { ...INITIAL_SECTION_STATUSES };
    const form = input?.form ?? createEmptyStudentAdmissionForm();
    const isDevFixture = Boolean(input?.isDevFixture);

    const res = await this.query<PgStudentRow>(
      `INSERT INTO students (id, batch_id, processing_status, section_statuses, form_data, is_dev_fixture)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
       RETURNING id, batch_id, processing_status, section_statuses, form_data, is_dev_fixture, created_at, updated_at`,
      [
        id,
        batchId,
        processingStatus,
        JSON.stringify(sectionStatuses),
        JSON.stringify(form),
        isDevFixture
      ]
    );
    const row = res.rows[0]!;
    await this.appendActivity('review', `Created student record ${id}`, id);
    return {
      id: row.id,
      batchId: row.batch_id,
      processingStatus: row.processing_status,
      sectionStatuses: row.section_statuses,
      pages: [],
      form: row.form_data,
      isDevFixture: row.is_dev_fixture || undefined,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    };
  }

  async updateStudent(id: string, patch: Partial<StudentRecord>): Promise<StudentRecord | null> {
    const existing = await this.getStudent(id);
    if (!existing) return null;

    const batchId = patch.batchId !== undefined ? patch.batchId : existing.batchId;
    const processingStatus = patch.processingStatus ?? existing.processingStatus;
    const sectionStatuses = patch.sectionStatuses ?? existing.sectionStatuses;
    const form = patch.form ?? existing.form;

    await this.query(
      `UPDATE students
       SET batch_id = $2,
           processing_status = $3,
           section_statuses = $4::jsonb,
           form_data = $5::jsonb,
           updated_at = NOW()
       WHERE id = $1`,
      [id, batchId, processingStatus, JSON.stringify(sectionStatuses), JSON.stringify(form)]
    );
    await this.appendActivity('review', `Updated student record ${id}`, id);
    return await this.getStudent(id);
  }

  async deleteStudent(id: string): Promise<boolean> {
    const res = await this.query(`DELETE FROM students WHERE id = $1`, [id]);
    const deleted = (res.rowCount ?? 0) > 0;
    if (deleted) {
      await this.appendActivity('review', `Deleted student record ${id}`);
    }
    return deleted;
  }

  async saveOcrRun(run: StoredOcrRun): Promise<void> {
    await this.query(
      `INSERT INTO ocr_runs (
         student_id, ocr_provider_id, ai_provider_id, pages, stage_traces, warnings, validation_issue_count, completed_at
       )
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8::timestamptz)
       ON CONFLICT (student_id) DO UPDATE SET
         ocr_provider_id = EXCLUDED.ocr_provider_id,
         ai_provider_id = EXCLUDED.ai_provider_id,
         pages = EXCLUDED.pages,
         stage_traces = EXCLUDED.stage_traces,
         warnings = EXCLUDED.warnings,
         validation_issue_count = EXCLUDED.validation_issue_count,
         completed_at = EXCLUDED.completed_at`,
      [
        run.studentId,
        run.ocrProviderId,
        run.aiProviderId,
        JSON.stringify(run.pages),
        JSON.stringify(run.stageTraces),
        JSON.stringify(run.warnings),
        run.validationIssueCount,
        run.completedAt
      ]
    );
    await this.appendActivity(
      'ocr',
      `Completed OCR run for ${run.studentId} (${run.ocrProviderId}/${run.aiProviderId})`,
      run.studentId
    );
  }

  async getOcrRun(studentId: string): Promise<StoredOcrRun | null> {
    const res = await this.query<{
      student_id: string;
      ocr_provider_id: string;
      ai_provider_id: string;
      pages: StoredOcrRun['pages'];
      stage_traces: StoredOcrRun['stageTraces'];
      warnings: StoredOcrRun['warnings'];
      validation_issue_count: number;
      completed_at: Date | string;
    }>(
      `SELECT student_id, ocr_provider_id, ai_provider_id, pages, stage_traces, warnings, validation_issue_count, completed_at
       FROM ocr_runs
       WHERE student_id = $1`,
      [studentId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      studentId: row.student_id,
      ocrProviderId: row.ocr_provider_id,
      aiProviderId: row.ai_provider_id,
      pages: row.pages,
      stageTraces: row.stage_traces,
      warnings: row.warnings,
      validationIssueCount: row.validation_issue_count,
      completedAt: toIso(row.completed_at)
    };
  }

  async moveStudentsToBatch(studentIds: string[], targetBatchId: string | null): Promise<number> {
    const res = await this.query(
      `UPDATE students
       SET batch_id = $2, updated_at = NOW()
       WHERE id = ANY($1::text[])`,
      [studentIds, targetBatchId]
    );
    const count = res.rowCount ?? 0;
    if (count > 0) {
      await this.appendActivity('batch', `Moved ${count} student record(s)`);
    }
    return count;
  }

  async attachPage(
    studentId: string,
    mimeType: ScannedPage['mimeType'],
    base64Data: string,
    pageNumber?: number,
    blurScore?: number
  ): Promise<ScannedPage | null> {
    if (!this.storeDocumentsInPostgres) {
      throw new Error('STORAGE_NOT_CONFIGURED');
    }
    const existing = await this.getStudent(studentId);
    if (!existing) return null;

    const pageId = createId('page');
    const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
    const storageKey = `${studentId}_${pageId}.${ext}`;
    const nextPageNumber = pageNumber ?? existing.pages.length + 1;
    const buffer = Buffer.from(base64Data, 'base64');

    const res = await this.query<PgPageRow>(
      `INSERT INTO scanned_pages (id, student_id, page_number, mime_type, blur_score, storage_key, content_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, student_id, page_number, mime_type, width, height, blur_score, storage_key, captured_at`,
      [pageId, studentId, nextPageNumber, mimeType, blurScore ?? null, storageKey, buffer]
    );

    if (existing.processingStatus === 'captured') {
      await this.query(
        `UPDATE students SET processing_status = 'pending_ocr', updated_at = NOW() WHERE id = $1`,
        [studentId]
      );
    } else {
      await this.query(`UPDATE students SET updated_at = NOW() WHERE id = $1`, [studentId]);
    }

    await this.appendActivity('scanner', `Attached page ${nextPageNumber} to ${studentId}`, studentId);
    return mapPageRow(res.rows[0]!);
  }

  async readPageContent(
    studentId: string,
    pageId: string
  ): Promise<{ mimeType: string; buffer: Buffer } | null> {
    const res = await this.query<{ mime_type: string; content_bytes: Buffer | null }>(
      `SELECT mime_type, content_bytes
       FROM scanned_pages
       WHERE student_id = $1 AND id = $2`,
      [studentId, pageId]
    );
    const row = res.rows[0];
    if (!row || !row.content_bytes) return null;
    return { mimeType: row.mime_type, buffer: row.content_bytes };
  }

  async deletePage(studentId: string, pageId: string): Promise<boolean> {
    const res = await this.query(
      `DELETE FROM scanned_pages WHERE student_id = $1 AND id = $2`,
      [studentId, pageId]
    );
    const deleted = (res.rowCount ?? 0) > 0;
    if (!deleted) return false;

    const remaining = await this.query<{ id: string }>(
      `SELECT id FROM scanned_pages WHERE student_id = $1 ORDER BY page_number ASC, captured_at ASC`,
      [studentId]
    );
    for (let i = 0; i < remaining.rows.length; i++) {
      await this.query(`UPDATE scanned_pages SET page_number = $2 WHERE id = $1`, [
        remaining.rows[i]!.id,
        i + 1
      ]);
    }
    await this.appendActivity('scanner', `Removed document page from ${studentId}`, studentId);
    return true;
  }
}
