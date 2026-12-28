import crypto from 'node:crypto';
import type { BatchSummary, RealtimeActivityEvent, ScannedPage } from '@formflow/shared-types';
import {
  createEmptyStudentAdmissionForm,
  INITIAL_SECTION_STATUSES,
  studentRecordSchema,
  type StudentAdmissionForm,
  type StudentRecord
} from '@formflow/form-schema';
import { createId } from '@formflow/shared-utils';
import {
  createOcrAdapter,
  listOcrProviderStatuses,
  runOcrRecognitionPipeline
} from '@formflow/ocr-engine';
import {
  createExtractionAdapter,
  listAiProviderStatuses,
  runAdmissionExtractionPipeline
} from '@formflow/ai-extraction';
import type { FieldValueWithMeta } from '@formflow/shared-types';
import { z } from 'zod';

export interface BlobStoreAdapter {
  getText(key: string): Promise<string | null>;
  setText(key: string, value: string): Promise<void>;
  getBytes(key: string): Promise<Uint8Array | null>;
  setBytes(key: string, value: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
}

interface StoredBatch {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredOcrRun {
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

interface StoredPairingSession {
  sessionId: string;
  pairingToken: string;
  desktopSecret: string;
  expiresAt: string;
  transportMode: 'lan' | 'relay';
  batchId: string | null;
  connectionState: 'pairing' | 'connected' | 'disconnected';
  mobileDeviceLabel: string | null;
  revoked: boolean;
  groupToStudentId: Record<string, string>;
  receivedPages: Array<{
    transferId: string;
    studentGroupId: string;
    studentId: string;
    pageId: string;
    pageNumber: number;
    totalPages: number;
    blurScore: number | null;
    receivedAt: string;
  }>;
}

interface PersistedDb {
  batches: StoredBatch[];
  students: StudentRecord[];
  activity: RealtimeActivityEvent[];
  ocrRuns: Record<string, StoredOcrRun>;
  pairingSessions: Record<string, StoredPairingSession>;
}

const DB_KEY = 'db/state.json';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function emptyDb(): PersistedDb {
  return {
    batches: [],
    students: [],
    activity: [],
    ocrRuns: {},
    pairingSessions: {}
  };
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Pairing-Token, X-Desktop-Secret'
  };
}

function jsonResponse(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(req)
    }
  });
}

function appendActivity(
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

function isFieldMeta(val: unknown): val is FieldValueWithMeta<unknown> {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    'ocrRawValue' in (val as Record<string, unknown>) &&
    'extractedValue' in (val as Record<string, unknown>) &&
    'userCorrectedValue' in (val as Record<string, unknown>)
  );
}

function mergeFormPreservingCorrections<T>(existing: T, incoming: T): T {
  if (isFieldMeta(existing) && isFieldMeta(incoming)) {
    const hasCorrection =
      existing.userCorrectedValue !== null && existing.userCorrectedValue !== undefined;
    return {
      ...incoming,
      userCorrectedValue: hasCorrection ? existing.userCorrectedValue : null,
      needsReview: hasCorrection ? false : incoming.needsReview
    } as unknown as T;
  }
  if (Array.isArray(existing) && Array.isArray(incoming)) {
    return incoming.map((item, idx) =>
      idx < existing.length ? mergeFormPreservingCorrections(existing[idx], item) : item
    ) as unknown as T;
  }
  if (existing && incoming && typeof existing === 'object' && typeof incoming === 'object') {
    const out: Record<string, unknown> = { ...(existing as Record<string, unknown>) };
    for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
      out[k] = k in out ? mergeFormPreservingCorrections(out[k], v) : v;
    }
    return out as T;
  }
  return incoming;
}

const createBatchSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).optional()
});

const moveBatchSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1),
  targetBatchId: z.string().min(1).nullable()
});

const uploadPageSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
  base64Data: z.string().min(1),
  pageNumber: z.number().int().positive().optional(),
  blurScore: z.number().optional()
});

const runOcrSchema = z.object({
  ocrProvider: z.string().min(1).optional(),
  aiProvider: z.string().min(1).optional(),
  institutionalConsentGranted: z.boolean().optional()
});

const createPairingSchema = z.object({
  desktopClientId: z.string().min(1).default('desktop-dashboard'),
  transportMode: z.enum(['lan', 'relay']).default('relay'),
  batchId: z.string().nullable().optional()
});

const mobilePairUploadSchema = z.object({
  studentGroupId: z.string().min(1),
  pageNumber: z.number().int().positive().default(1),
  totalPages: z.number().int().positive().default(1),
  mimeType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
  base64Data: z.string().min(1),
  blurScore: z.number().optional()
});

function summarizeBatches(db: PersistedDb): BatchSummary[] {
  return db.batches.map((b) => {
    const inBatch = db.students.filter((s) => s.batchId === b.id);
    return {
      ...b,
      studentCount: inBatch.length,
      completedCount: inBatch.filter((s) => s.processingStatus === 'completed').length
    };
  });
}

function normalizePathname(rawPath: string): string {
  // Netlify redirects /.netlify/functions/api/api/... -> strip function prefix if present
  const stripped = rawPath.replace(/^\/\.netlify\/functions\/api/, '');
  return stripped || '/';
}

export async function handleFormFlowRequest(
  req: Request,
  blobs: BlobStoreAdapter
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const url = new URL(req.url);
  const pathname = normalizePathname(url.pathname);

  const loadDb = async (): Promise<PersistedDb> => {
    const raw = await blobs.getText(DB_KEY);
    if (!raw) return emptyDb();
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedDb>;
      return {
        batches: Array.isArray(parsed.batches) ? parsed.batches : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        ocrRuns: parsed.ocrRuns && typeof parsed.ocrRuns === 'object' ? parsed.ocrRuns : {},
        pairingSessions:
          parsed.pairingSessions && typeof parsed.pairingSessions === 'object'
            ? parsed.pairingSessions
            : {}
      };
    } catch {
      return emptyDb();
    }
  };

  const saveDb = async (db: PersistedDb): Promise<void> => {
    await blobs.setText(DB_KEY, JSON.stringify(db));
  };

  const runOcrForStudent = async (
    db: PersistedDb,
    studentId: string,
    options: z.infer<typeof runOcrSchema>
  ) => {
    const student = db.students.find((s) => s.id === studentId);
    if (!student) throw new Error('STUDENT_NOT_FOUND');
    if (student.pages.length === 0) throw new Error('NO_PAGES_ATTACHED');

    const pageInputs = [];
    for (const page of student.pages) {
      const bytes = await blobs.getBytes(`documents/${page.storageKey}`);
      if (!bytes) continue;
      pageInputs.push({
        pageNumber: page.pageNumber,
        mimeType: page.mimeType,
        bytes
      });
    }
    if (pageInputs.length === 0) throw new Error('PAGE_FILES_MISSING');

    const ocrAdapter = createOcrAdapter(options.ocrProvider);
    const ocrResult = await runOcrRecognitionPipeline(pageInputs, ocrAdapter);
    const aiAdapter = createExtractionAdapter(options.aiProvider);
    const consent =
      options.institutionalConsentGranted ?? process.env.INSTITUTIONAL_AI_CONSENT === 'true';

    const extraction = await runAdmissionExtractionPipeline(ocrResult.pages, aiAdapter, {
      providerId: aiAdapter.id,
      institutionalConsentGranted: consent
    });

    student.form = mergeFormPreservingCorrections(
      student.form,
      extraction.form
    ) as StudentAdmissionForm;
    student.processingStatus = 'awaiting_review';
    student.sectionStatuses = {
      identity: 'awaiting_review',
      contacts: 'awaiting_review',
      guardians_siblings: 'awaiting_review',
      special_needs: 'awaiting_review',
      socioeconomic: 'awaiting_review'
    };
    student.updatedAt = new Date().toISOString();

    const ocrRun: StoredOcrRun = {
      studentId,
      ocrProviderId: ocrResult.providerId,
      aiProviderId: extraction.providerId,
      pages: ocrResult.pages.map((p, idx) => ({
        pageNumber: idx + 1,
        rawText: p.rawText,
        filteredLines: p.filteredLines,
        tokenCount: p.tokens.length,
        checkboxCount: p.checkboxes.length,
        diagnostics: p.diagnostics,
        processedAt: p.processedAt
      })),
      stageTraces: [...ocrResult.stageTraces, ...extraction.stageTraces],
      warnings: extraction.warnings,
      validationIssueCount: extraction.validationIssues.length,
      completedAt: new Date().toISOString()
    };

    db.ocrRuns[studentId] = ocrRun;
    appendActivity(
      db,
      'ocr',
      `Completed 8-stage OCR & extraction for ${studentId} (${ocrRun.ocrProviderId}/${ocrRun.aiProviderId})`,
      studentId
    );
    await saveDb(db);
    return { student, ocrRun };
  };

  try {
    if (req.method === 'GET' && pathname === '/health') {
      return jsonResponse(req, 200, {
        service: 'formflow-netlify-api',
        mode: 'serverless',
        status: 'ok',
        ocrProvider: process.env.OCR_PROVIDER ?? 'local-stub',
        aiProvider: process.env.AI_PROVIDER ?? 'local-rule',
        devFixturesEnabled: process.env.ENABLE_DEV_FIXTURES === 'true',
        timestamp: new Date().toISOString()
      });
    }

    if (req.method === 'GET' && pathname === '/api/providers') {
      return jsonResponse(req, 200, {
        activeOcrProvider: process.env.OCR_PROVIDER ?? 'local-stub',
        activeAiProvider: process.env.AI_PROVIDER ?? 'local-rule',
        institutionalConsentConfigured: process.env.INSTITUTIONAL_AI_CONSENT === 'true',
        ocrProviders: listOcrProviderStatuses(),
        aiProviders: listAiProviderStatuses()
      });
    }

    if (req.method === 'GET' && pathname === '/api/network-info') {
      return jsonResponse(req, 200, {
        mode: 'netlify-serverless',
        lanIps: [],
        apiPort: 443,
        publicWebUrl: process.env.URL || `${url.protocol}//${url.host}`,
        publicWsUrl: null
      });
    }

    if (req.method === 'GET' && pathname === '/api/activity') {
      const db = await loadDb();
      return jsonResponse(req, 200, { activity: db.activity });
    }

    // ---- Batches ----
    if (req.method === 'GET' && pathname === '/api/batches') {
      const db = await loadDb();
      return jsonResponse(req, 200, { batches: summarizeBatches(db) });
    }

    if (req.method === 'POST' && pathname === '/api/batches') {
      const parsed = createBatchSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid batch payload' });
      const db = await loadDb();
      const now = new Date().toISOString();
      const batch: StoredBatch = {
        id: createId('batch'),
        name: parsed.data.name,
        description: parsed.data.description,
        createdAt: now,
        updatedAt: now
      };
      db.batches.unshift(batch);
      appendActivity(db, 'batch', `Created batch "${batch.name}"`);
      await saveDb(db);
      return jsonResponse(req, 201, {
        batch: { ...batch, studentCount: 0, completedCount: 0 }
      });
    }

    const batchExportMatch = pathname.match(/^\/api\/batches\/([^/]+)\/export$/);
    if (req.method === 'GET' && batchExportMatch) {
      const batchId = batchExportMatch[1]!;
      const db = await loadDb();
      const batch = summarizeBatches(db).find((b) => b.id === batchId);
      if (!batch) return jsonResponse(req, 404, { error: 'Batch not found' });
      return jsonResponse(req, 200, {
        exportedAt: new Date().toISOString(),
        batch,
        students: db.students.filter((s) => s.batchId === batchId)
      });
    }

    const batchOcrMatch = pathname.match(/^\/api\/batches\/([^/]+)\/ocr$/);
    if (req.method === 'POST' && batchOcrMatch) {
      const batchId = batchOcrMatch[1]!;
      const parsed = runOcrSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid batch OCR options' });
      const db = await loadDb();
      const candidates = db.students.filter((s) => s.batchId === batchId && s.pages.length > 0);
      const results: Array<{ studentId: string; status: 'ok' | 'error'; message?: string }> = [];
      for (const s of candidates) {
        try {
          await runOcrForStudent(db, s.id, parsed.data);
          results.push({ studentId: s.id, status: 'ok' });
        } catch (err) {
          results.push({
            studentId: s.id,
            status: 'error',
            message: err instanceof Error ? err.message : 'OCR failed'
          });
        }
      }
      return jsonResponse(req, 200, { batchId, processedCount: results.length, results });
    }

    const batchMatch = pathname.match(/^\/api\/batches\/([^/]+)$/);
    if (batchMatch) {
      const batchId = batchMatch[1]!;
      const db = await loadDb();
      if (req.method === 'PATCH') {
        const parsed = createBatchSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid batch payload' });
        const target = db.batches.find((b) => b.id === batchId);
        if (!target) return jsonResponse(req, 404, { error: 'Batch not found' });
        target.name = parsed.data.name;
        if (parsed.data.description !== undefined) target.description = parsed.data.description;
        target.updatedAt = new Date().toISOString();
        appendActivity(db, 'batch', `Renamed batch to "${target.name}"`);
        await saveDb(db);
        const summary = summarizeBatches(db).find((b) => b.id === batchId)!;
        return jsonResponse(req, 200, { batch: summary });
      }
      if (req.method === 'DELETE') {
        const target = db.batches.find((b) => b.id === batchId);
        if (!target) return jsonResponse(req, 404, { error: 'Batch not found' });
        const deleteStudents = url.searchParams.get('deleteStudents') === 'true';
        db.batches = db.batches.filter((b) => b.id !== batchId);
        if (deleteStudents) {
          const removed = db.students.filter((s) => s.batchId === batchId);
          for (const s of removed) {
            for (const p of s.pages) await blobs.delete(`documents/${p.storageKey}`);
            delete db.ocrRuns[s.id];
          }
          db.students = db.students.filter((s) => s.batchId !== batchId);
        } else {
          for (const s of db.students) {
            if (s.batchId === batchId) s.batchId = null;
          }
        }
        appendActivity(db, 'batch', `Deleted batch "${target.name}"`);
        await saveDb(db);
        return jsonResponse(req, 200, { deleted: true });
      }
    }

    // ---- Serverless HTTPS Pairing & Multi-Page Transfer ----
    if (req.method === 'POST' && pathname === '/api/pairing/sessions') {
      const parsed = createPairingSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid pairing payload' });
      const db = await loadDb();
      const ttl = Math.max(60, Number(process.env.PAIRING_TOKEN_TTL_SECONDS ?? 600));
      const session: StoredPairingSession = {
        sessionId: `pair_${crypto.randomBytes(8).toString('hex')}`,
        pairingToken: crypto.randomBytes(24).toString('base64url'),
        desktopSecret: crypto.randomBytes(24).toString('base64url'),
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
        transportMode: 'relay',
        batchId: parsed.data.batchId ?? null,
        connectionState: 'pairing',
        mobileDeviceLabel: null,
        revoked: false,
        groupToStudentId: {},
        receivedPages: []
      };
      db.pairingSessions[session.sessionId] = session;
      await saveDb(db);
      return jsonResponse(req, 201, {
        session: {
          sessionId: session.sessionId,
          pairingToken: session.pairingToken,
          desktopSecret: session.desktopSecret,
          expiresAt: session.expiresAt,
          transportMode: session.transportMode,
          batchId: session.batchId
        }
      });
    }

    const pairActionMatch = pathname.match(/^\/api\/pairing\/sessions\/([^/]+)\/pair$/);
    if (req.method === 'POST' && pairActionMatch) {
      const sessionId = pairActionMatch[1]!;
      const body = (await req.json().catch(() => ({}))) as {
        pairingToken?: string;
        deviceLabel?: string;
      };
      const db = await loadDb();
      const session = db.pairingSessions[sessionId];
      if (!session || session.revoked || new Date(session.expiresAt).getTime() <= Date.now()) {
        return jsonResponse(req, 403, { error: 'Invalid or expired pairing session' });
      }
      if (!body.pairingToken || !safeEquals(session.pairingToken, body.pairingToken)) {
        return jsonResponse(req, 403, { error: 'Invalid pairing token' });
      }
      session.connectionState = 'connected';
      session.mobileDeviceLabel = body.deviceLabel || 'Mobile Browser';
      session.expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      appendActivity(db, 'scanner', `Mobile device "${session.mobileDeviceLabel}" paired via HTTPS`);
      await saveDb(db);
      return jsonResponse(req, 200, {
        paired: true,
        sessionId: session.sessionId,
        batchId: session.batchId
      });
    }

    const pairStatusMatch = pathname.match(/^\/api\/pairing\/sessions\/([^/]+)\/status$/);
    if (req.method === 'GET' && pairStatusMatch) {
      const sessionId = pairStatusMatch[1]!;
      const secret = req.headers.get('x-desktop-secret') || url.searchParams.get('secret') || '';
      const db = await loadDb();
      const session = db.pairingSessions[sessionId];
      if (!session || session.revoked || !secret || !safeEquals(session.desktopSecret, secret)) {
        return jsonResponse(req, 403, { error: 'Unauthorized session status check' });
      }
      return jsonResponse(req, 200, {
        sessionId: session.sessionId,
        connectionState: session.connectionState,
        mobileDeviceLabel: session.mobileDeviceLabel,
        receivedPages: session.receivedPages
      });
    }

    const pairPagesMatch = pathname.match(/^\/api\/pairing\/sessions\/([^/]+)\/pages$/);
    if (req.method === 'POST' && pairPagesMatch) {
      const sessionId = pairPagesMatch[1]!;
      const token = req.headers.get('x-pairing-token') || '';
      const db = await loadDb();
      const session = db.pairingSessions[sessionId];
      if (!session || session.revoked || new Date(session.expiresAt).getTime() <= Date.now()) {
        return jsonResponse(req, 403, { error: 'Session expired or revoked' });
      }
      if (!token || !safeEquals(session.pairingToken, token)) {
        return jsonResponse(req, 403, { error: 'Invalid pairing token' });
      }
      const parsed = mobilePairUploadSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid scanned page payload' });

      let studentId = session.groupToStudentId[parsed.data.studentGroupId];
      let student = studentId ? db.students.find((s) => s.id === studentId) : undefined;
      if (!student) {
        const now = new Date().toISOString();
        student = {
          id: createId('stu'),
          batchId: session.batchId,
          processingStatus: 'pending_ocr',
          sectionStatuses: { ...INITIAL_SECTION_STATUSES },
          pages: [],
          form: createEmptyStudentAdmissionForm(),
          createdAt: now,
          updatedAt: now
        };
        db.students.unshift(student);
        session.groupToStudentId[parsed.data.studentGroupId] = student.id;
      }

      const pageId = createId('page');
      const ext =
        parsed.data.mimeType === 'application/pdf'
          ? 'pdf'
          : parsed.data.mimeType === 'image/png'
            ? 'png'
            : 'jpg';
      const storageKey = `${student.id}_${pageId}.${ext}`;
      await blobs.setBytes(`documents/${storageKey}`, new Uint8Array(Buffer.from(parsed.data.base64Data, 'base64')));

      const page: ScannedPage = {
        id: pageId,
        studentId: student.id,
        pageNumber: parsed.data.pageNumber,
        mimeType: parsed.data.mimeType,
        blurScore: parsed.data.blurScore,
        capturedAt: new Date().toISOString(),
        storageKey
      };
      student.pages = student.pages
        .filter((p) => p.pageNumber !== page.pageNumber)
        .concat(page)
        .sort((a, b) => a.pageNumber - b.pageNumber);
      student.updatedAt = new Date().toISOString();

      const transferInfo = {
        transferId: createId('tx'),
        studentGroupId: parsed.data.studentGroupId,
        studentId: student.id,
        pageId: page.id,
        pageNumber: page.pageNumber,
        totalPages: parsed.data.totalPages,
        blurScore: parsed.data.blurScore ?? null,
        receivedAt: page.capturedAt
      };
      session.receivedPages.unshift(transferInfo);
      appendActivity(
        db,
        'scanner',
        `Received mobile scan page ${page.pageNumber} for ${student.id}`,
        student.id
      );
      await saveDb(db);
      return jsonResponse(req, 201, transferInfo);
    }

    const pairDeleteMatch = pathname.match(/^\/api\/pairing\/sessions\/([^/]+)$/);
    if (req.method === 'DELETE' && pairDeleteMatch) {
      const db = await loadDb();
      const session = db.pairingSessions[pairDeleteMatch[1]!];
      if (!session) return jsonResponse(req, 404, { error: 'Session not found' });
      session.revoked = true;
      session.connectionState = 'disconnected';
      await saveDb(db);
      return jsonResponse(req, 200, { revoked: true });
    }

    // ---- Students ----
    if (req.method === 'GET' && pathname === '/api/students') {
      const batchId = url.searchParams.get('batchId') ?? undefined;
      const db = await loadDb();
      const students = batchId ? db.students.filter((s) => s.batchId === batchId) : db.students;
      return jsonResponse(req, 200, { students });
    }

    if (req.method === 'POST' && pathname === '/api/students') {
      const body = (await req.json().catch(() => ({}))) as { batchId?: string | null };
      const db = await loadDb();
      const now = new Date().toISOString();
      const student: StudentRecord = {
        id: createId('stu'),
        batchId: typeof body.batchId === 'string' ? body.batchId : null,
        processingStatus: 'captured',
        sectionStatuses: { ...INITIAL_SECTION_STATUSES },
        pages: [],
        form: createEmptyStudentAdmissionForm(),
        createdAt: now,
        updatedAt: now
      };
      db.students.unshift(student);
      appendActivity(db, 'review', `Created student record ${student.id}`, student.id);
      await saveDb(db);
      return jsonResponse(req, 201, { student });
    }

    if (req.method === 'POST' && pathname === '/api/students/move-batch') {
      const parsed = moveBatchSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid move-batch payload' });
      const db = await loadDb();
      let movedCount = 0;
      for (const s of db.students) {
        if (parsed.data.studentIds.includes(s.id)) {
          s.batchId = parsed.data.targetBatchId;
          s.updatedAt = new Date().toISOString();
          movedCount += 1;
        }
      }
      await saveDb(db);
      return jsonResponse(req, 200, { movedCount });
    }

    const pageContentMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages\/([^/]+)\/content$/);
    if (req.method === 'GET' && pageContentMatch) {
      const db = await loadDb();
      const student = db.students.find((s) => s.id === pageContentMatch[1]);
      const page = student?.pages.find((p) => p.id === pageContentMatch[2]);
      if (!page) return jsonResponse(req, 404, { error: 'Document page not found' });
      const bytes = await blobs.getBytes(`documents/${page.storageKey}`);
      if (!bytes) return jsonResponse(req, 404, { error: 'Document bytes missing' });
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
          'Content-Type': page.mimeType,
          'Cache-Control': 'private, no-store',
          ...corsHeaders(req)
        }
      });
    }

    const pageDeleteMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages\/([^/]+)$/);
    if (req.method === 'DELETE' && pageDeleteMatch) {
      const db = await loadDb();
      const student = db.students.find((s) => s.id === pageDeleteMatch[1]);
      const page = student?.pages.find((p) => p.id === pageDeleteMatch[2]);
      if (!student || !page) return jsonResponse(req, 404, { error: 'Page not found' });
      await blobs.delete(`documents/${page.storageKey}`);
      student.pages = student.pages
        .filter((p) => p.id !== page.id)
        .map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
      student.updatedAt = new Date().toISOString();
      await saveDb(db);
      return jsonResponse(req, 200, { deleted: true });
    }

    const pagesUploadMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages$/);
    if (req.method === 'POST' && pagesUploadMatch) {
      const parsed = uploadPageSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid document payload' });
      const db = await loadDb();
      const student = db.students.find((s) => s.id === pagesUploadMatch[1]);
      if (!student) return jsonResponse(req, 404, { error: 'Student not found' });

      const pageId = createId('page');
      const ext =
        parsed.data.mimeType === 'application/pdf'
          ? 'pdf'
          : parsed.data.mimeType === 'image/png'
            ? 'png'
            : 'jpg';
      const storageKey = `${student.id}_${pageId}.${ext}`;
      await blobs.setBytes(`documents/${storageKey}`, new Uint8Array(Buffer.from(parsed.data.base64Data, 'base64')));

      const page: ScannedPage = {
        id: pageId,
        studentId: student.id,
        pageNumber: parsed.data.pageNumber ?? student.pages.length + 1,
        mimeType: parsed.data.mimeType,
        blurScore: parsed.data.blurScore,
        capturedAt: new Date().toISOString(),
        storageKey
      };
      student.pages.push(page);
      if (student.processingStatus === 'captured') student.processingStatus = 'pending_ocr';
      student.updatedAt = new Date().toISOString();
      appendActivity(db, 'scanner', `Attached page ${page.pageNumber} to ${student.id}`, student.id);
      await saveDb(db);
      return jsonResponse(req, 201, { page });
    }

    const studentOcrMatch = pathname.match(/^\/api\/students\/([^/]+)\/ocr$/);
    if (studentOcrMatch) {
      const studentId = studentOcrMatch[1]!;
      const db = await loadDb();
      if (req.method === 'GET') {
        const ocrRun = db.ocrRuns[studentId];
        if (!ocrRun) return jsonResponse(req, 404, { error: 'No OCR run found' });
        return jsonResponse(req, 200, { ocrRun });
      }
      if (req.method === 'POST') {
        const parsed = runOcrSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid OCR options' });
        const result = await runOcrForStudent(db, studentId, parsed.data);
        return jsonResponse(req, 200, result);
      }
    }

    const studentMatch = pathname.match(/^\/api\/students\/([^/]+)$/);
    if (studentMatch) {
      const studentId = studentMatch[1]!;
      const db = await loadDb();
      if (req.method === 'GET') {
        const student = db.students.find((s) => s.id === studentId);
        if (!student) return jsonResponse(req, 404, { error: 'Student not found' });
        return jsonResponse(req, 200, { student });
      }
      if (req.method === 'PATCH') {
        const parsed = studentRecordSchema.partial().safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) return jsonResponse(req, 400, { error: 'Invalid update payload' });
        const idx = db.students.findIndex((s) => s.id === studentId);
        if (idx === -1) return jsonResponse(req, 404, { error: 'Student not found' });
        const existing = db.students[idx]!;
        const patch = { ...parsed.data };
        if (patch.sectionStatuses && !patch.processingStatus) {
          const vals = Object.values(patch.sectionStatuses);
          const appliedCount = vals.filter((s) => s === 'applied').length;
          const readyOrApplied = vals.filter((s) => s === 'ready_to_apply' || s === 'applied').length;
          if (appliedCount === 5) patch.processingStatus = 'completed';
          else if (appliedCount > 0) patch.processingStatus = 'partially_applied';
          else if (readyOrApplied === 5) patch.processingStatus = 'verified';
        }
        const updated: StudentRecord = {
          ...existing,
          ...patch,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: new Date().toISOString()
        };
        db.students[idx] = updated;
        appendActivity(db, 'review', `Updated student record ${studentId}`, studentId);
        await saveDb(db);
        return jsonResponse(req, 200, { student: updated });
      }
      if (req.method === 'DELETE') {
        const target = db.students.find((s) => s.id === studentId);
        if (!target) return jsonResponse(req, 404, { error: 'Student not found' });
        for (const p of target.pages) await blobs.delete(`documents/${p.storageKey}`);
        db.students = db.students.filter((s) => s.id !== studentId);
        delete db.ocrRuns[studentId];
        appendActivity(db, 'review', `Deleted student record ${studentId}`);
        await saveDb(db);
        return jsonResponse(req, 200, { deleted: true });
      }
    }

    return jsonResponse(req, 404, { error: 'Not found' });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    if (code === 'STUDENT_NOT_FOUND') return jsonResponse(req, 404, { error: 'Student not found' });
    if (code === 'NO_PAGES_ATTACHED' || code === 'PAGE_FILES_MISSING') {
      return jsonResponse(req, 400, { error: 'Attach at least one scanned page before running OCR' });
    }
    if (code.startsWith('CONSENT_REQUIRED:')) return jsonResponse(req, 403, { error: code });
    return jsonResponse(req, 500, { error: 'Internal server error' });
  }
}
