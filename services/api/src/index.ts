import http from 'node:http';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { studentRecordSchema } from '@formflow/form-schema';
import {
  attachRealtimeWebSocket,
  PairingSessionRegistry
} from '@formflow/realtime';
import { listOcrProviderStatuses } from '@formflow/ocr-engine';
import { listAiProviderStatuses } from '@formflow/ai-extraction';
import { FileDataStore } from './store/fileStore';
import { PostgresDataStore } from './store/postgresStore';
import type { DataStore } from './store/types';
import { executeStudentOcrPipeline } from './ocrRunner';
import { seedLocalDevFixtures } from './fixtures/devFixtures';
import {
  applyCorsHeaders,
  applySecurityHeaders,
  isOriginAllowed,
  resolveSecurityConfig,
  sanitizeErrorCode,
  verifyApiAuth,
  type SecurityConfig
} from './security';

export interface ApiServerOptions {
  dataDir?: string;
  store?: DataStore;
  security?: SecurityConfig;
}

const MAX_BODY_BYTES = 25 * 1024 * 1024;

function resolveServerPort(): number {
  const raw = process.env.PORT ?? process.env.API_PORT ?? '4000';
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    return 4000;
  }
  return parsed;
}

function resolveServerHost(isProduction: boolean): string {
  if (process.env.API_HOST && process.env.API_HOST.trim()) {
    return process.env.API_HOST.trim();
  }
  return isProduction ? '0.0.0.0' : '127.0.0.1';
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
  pageNumber: z.number().int().positive().optional()
});

const createPairingSchema = z.object({
  desktopClientId: z.string().min(1).default('desktop-web'),
  transportMode: z.enum(['lan', 'relay']).default('relay'),
  batchId: z.string().nullable().optional()
});

const runOcrSchema = z.object({
  ocrProvider: z.string().min(1).optional(),
  aiProvider: z.string().min(1).optional(),
  institutionalConsentGranted: z.boolean().optional()
});

function getLocalLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(nets)) {
    for (const info of entries ?? []) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createConfiguredStore(dataDir: string, isProduction: boolean): DataStore | null {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresDataStore({
      connectionString: databaseUrl,
      storeDocumentsInPostgres: process.env.PRIVATE_DOC_STORAGE_MODE !== 'external'
    });
  }
  if (isProduction) {
    // Never silently fall back to ephemeral local JSON files in production.
    return null;
  }
  return new FileDataStore(dataDir);
}

export interface ApiServerRuntime {
  server: http.Server;
  shutdown: (signal?: string) => Promise<void>;
}

export function createApiServer(dataDirOrOptions?: string | ApiServerOptions): http.Server {
  return createApiServerRuntime(dataDirOrOptions).server;
}

export function createApiServerRuntime(dataDirOrOptions?: string | ApiServerOptions): ApiServerRuntime {
  const options: ApiServerOptions =
    typeof dataDirOrOptions === 'string'
      ? { dataDir: dataDirOrOptions }
      : (dataDirOrOptions ?? {});

  const security = options.security ?? resolveSecurityConfig();
  const dataDir = options.dataDir ?? process.env.DATA_DIR ?? './.data';
  const store: DataStore | null =
    options.store !== undefined ? options.store : createConfiguredStore(dataDir, security.isProduction);

  const pairingRegistry = new PairingSessionRegistry();

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);

    const originAllowed = applyCorsHeaders(req, res, security);
    if (!originAllowed) {
      sendJson(res, 403, { error: 'Origin not allowed' });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = url.pathname;

    try {
      // Public liveness probe (no secrets, no PII, no internal provider config)
      if (req.method === 'GET' && pathname === '/health') {
        const dbStatus = !store
          ? 'unconfigured'
          : store.kind === 'postgres'
            ? 'postgres'
            : 'local-file';
        sendJson(res, 200, {
          service: 'formflow-api',
          status: 'ok',
          database: dbStatus,
          authConfigured: Boolean(security.authToken),
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Every /api/* endpoint requires authentication (fail-closed in production)
      if (pathname.startsWith('/api/')) {
        const auth = verifyApiAuth(req, security);
        if (!auth.ok) {
          sendJson(res, auth.status, { error: auth.message, code: auth.code });
          return;
        }
      }

      // Fail closed if production database is not configured
      if (pathname.startsWith('/api/') && !store) {
        sendJson(res, 503, {
          error: 'Production database is not configured',
          code: 'DATABASE_NOT_CONFIGURED'
        });
        return;
      }

      const activeStore = store!;

      if (req.method === 'GET' && pathname === '/api/network-info') {
        sendJson(res, 200, {
          lanIps: security.isProduction ? [] : getLocalLanAddresses(),
          apiPort: resolveServerPort(),
          publicWebUrl: process.env.PUBLIC_WEB_URL ?? null,
          publicWsUrl: process.env.PUBLIC_WS_URL ?? null
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/pairing/sessions') {
        const parsed = createPairingSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid pairing session payload' });
          return;
        }
        const ttlSeconds = Number(process.env.PAIRING_TOKEN_TTL_SECONDS ?? 300);
        const session = pairingRegistry.createSession({
          desktopClientId: parsed.data.desktopClientId,
          transportMode: security.isProduction ? 'relay' : parsed.data.transportMode,
          batchId: parsed.data.batchId ?? null,
          ttlSeconds
        });
        sendJson(res, 201, {
          session: {
            sessionId: session.sessionId,
            pairingToken: session.pairingToken,
            desktopSecret: session.desktopSecret,
            expiresAt: session.expiresAt,
            transportMode: session.transportMode,
            batchId: session.batchId
          }
        });
        return;
      }

      const pairingDeleteMatch = pathname.match(/^\/api\/pairing\/sessions\/([^/]+)$/);
      if (req.method === 'DELETE' && pairingDeleteMatch) {
        const ok = pairingRegistry.revokeSession(pairingDeleteMatch[1]!);
        sendJson(res, ok ? 200 : 404, ok ? { revoked: true } : { error: 'Session not found' });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/activity') {
        sendJson(res, 200, { activity: await activeStore.listActivity() });
        return;
      }

      // Batches
      if (req.method === 'GET' && pathname === '/api/batches') {
        sendJson(res, 200, { batches: await activeStore.listBatches() });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/batches') {
        const parsed = createBatchSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid batch payload' });
          return;
        }
        const batch = await activeStore.createBatch(parsed.data.name, parsed.data.description);
        sendJson(res, 201, { batch });
        return;
      }

      const batchExportMatch = pathname.match(/^\/api\/batches\/([^/]+)\/export$/);
      if (req.method === 'GET' && batchExportMatch) {
        const batchId = batchExportMatch[1]!;
        const batches = await activeStore.listBatches();
        const batch = batches.find((b) => b.id === batchId);
        if (!batch) {
          sendJson(res, 404, { error: 'Batch not found' });
          return;
        }
        const students = await activeStore.listStudents(batchId);
        sendJson(res, 200, { exportedAt: new Date().toISOString(), batch, students });
        return;
      }

      const batchMatch = pathname.match(/^\/api\/batches\/([^/]+)$/);
      if (batchMatch) {
        const batchId = batchMatch[1]!;
        if (req.method === 'PATCH') {
          const parsed = createBatchSchema.safeParse(await readJsonBody(req));
          if (!parsed.success) {
            sendJson(res, 400, { error: 'Invalid batch payload' });
            return;
          }
          const updated = await activeStore.renameBatch(
            batchId,
            parsed.data.name,
            parsed.data.description
          );
          if (!updated) {
            sendJson(res, 404, { error: 'Batch not found' });
            return;
          }
          sendJson(res, 200, { batch: updated });
          return;
        }
        if (req.method === 'DELETE') {
          const deleteStudents = url.searchParams.get('deleteStudents') === 'true';
          const ok = await activeStore.deleteBatch(batchId, deleteStudents);
          sendJson(res, ok ? 200 : 404, ok ? { deleted: true } : { error: 'Batch not found' });
          return;
        }
      }

      // Students
      if (req.method === 'GET' && pathname === '/api/students') {
        const batchId = url.searchParams.get('batchId') ?? undefined;
        sendJson(res, 200, { students: await activeStore.listStudents(batchId) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/students') {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const batchId = typeof body.batchId === 'string' ? body.batchId : null;
        const student = await activeStore.createStudent({ batchId });
        sendJson(res, 201, { student });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/students/move-batch') {
        const parsed = moveBatchSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid move-batch payload' });
          return;
        }
        const movedCount = await activeStore.moveStudentsToBatch(
          parsed.data.studentIds,
          parsed.data.targetBatchId
        );
        sendJson(res, 200, { movedCount });
        return;
      }

      const pageContentMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages\/([^/]+)\/content$/);
      if (req.method === 'GET' && pageContentMatch) {
        const content = await activeStore.readPageContent(pageContentMatch[1]!, pageContentMatch[2]!);
        if (!content) {
          sendJson(res, 404, { error: 'Document page not found' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': content.mimeType,
          'Cache-Control': 'private, no-store'
        });
        res.end(content.buffer);
        return;
      }

      const pageMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages\/([^/]+)$/);
      if (req.method === 'DELETE' && pageMatch) {
        const ok = await activeStore.deletePage(pageMatch[1]!, pageMatch[2]!);
        sendJson(res, ok ? 200 : 404, ok ? { deleted: true } : { error: 'Page not found' });
        return;
      }

      const pagesUploadMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages$/);
      if (req.method === 'POST' && pagesUploadMatch) {
        const parsed = uploadPageSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid document payload' });
          return;
        }
        const page = await activeStore.attachPage(
          pagesUploadMatch[1]!,
          parsed.data.mimeType,
          parsed.data.base64Data,
          parsed.data.pageNumber
        );
        if (!page) {
          sendJson(res, 404, { error: 'Student not found' });
          return;
        }
        sendJson(res, 201, { page });
        return;
      }

      const studentMatch = pathname.match(/^\/api\/students\/([^/]+)$/);
      if (studentMatch) {
        const studentId = studentMatch[1]!;
        if (req.method === 'GET') {
          const student = await activeStore.getStudent(studentId);
          if (!student) {
            sendJson(res, 404, { error: 'Student not found' });
            return;
          }
          sendJson(res, 200, { student });
          return;
        }
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const partialSchema = studentRecordSchema.partial();
          const parsed = partialSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, { error: 'Invalid student update payload' });
            return;
          }
          const patch = { ...parsed.data };
          if (patch.sectionStatuses && !patch.processingStatus) {
            const values = Object.values(patch.sectionStatuses);
            const appliedCount = values.filter((s) => s === 'applied').length;
            const readyOrAppliedCount = values.filter(
              (s) => s === 'ready_to_apply' || s === 'applied'
            ).length;
            if (appliedCount === 5) {
              patch.processingStatus = 'completed';
            } else if (appliedCount > 0) {
              patch.processingStatus = 'partially_applied';
            } else if (readyOrAppliedCount === 5) {
              patch.processingStatus = 'verified';
            }
          }
          const updated = await activeStore.updateStudent(studentId, patch);
          if (!updated) {
            sendJson(res, 404, { error: 'Student not found' });
            return;
          }
          sendJson(res, 200, { student: updated });
          return;
        }
        if (req.method === 'DELETE') {
          const ok = await activeStore.deleteStudent(studentId);
          sendJson(res, ok ? 200 : 404, ok ? { deleted: true } : { error: 'Student not found' });
          return;
        }
      }

      if (req.method === 'GET' && pathname === '/api/providers') {
        sendJson(res, 200, {
          activeOcrProvider: process.env.OCR_PROVIDER ?? 'local-stub',
          activeAiProvider: process.env.AI_PROVIDER ?? 'local-rule',
          institutionalConsentConfigured: process.env.INSTITUTIONAL_AI_CONSENT === 'true',
          ocrProviders: listOcrProviderStatuses(),
          aiProviders: listAiProviderStatuses()
        });
        return;
      }

      const studentOcrMatch = pathname.match(/^\/api\/students\/([^/]+)\/ocr$/);
      if (studentOcrMatch) {
        const studentId = studentOcrMatch[1]!;
        if (req.method === 'GET') {
          const ocrRun = await activeStore.getOcrRun(studentId);
          if (!ocrRun) {
            sendJson(res, 404, { error: 'No OCR results found for this student' });
            return;
          }
          sendJson(res, 200, { ocrRun });
          return;
        }
        if (req.method === 'POST') {
          const parsed = runOcrSchema.safeParse(await readJsonBody(req));
          if (!parsed.success) {
            sendJson(res, 400, { error: 'Invalid OCR request options' });
            return;
          }
          const result = await executeStudentOcrPipeline(activeStore, studentId, parsed.data);
          sendJson(res, 200, result);
          return;
        }
      }

      const batchOcrMatch = pathname.match(/^\/api\/batches\/([^/]+)\/ocr$/);
      if (req.method === 'POST' && batchOcrMatch) {
        const batchId = batchOcrMatch[1]!;
        const parsed = runOcrSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid batch OCR options' });
          return;
        }
        const candidates = (await activeStore.listStudents(batchId)).filter(
          (s) => s.pages.length > 0
        );
        const processed: Array<{ studentId: string; status: 'ok' | 'error'; message?: string }> = [];
        for (const s of candidates) {
          try {
            await executeStudentOcrPipeline(activeStore, s.id, parsed.data);
            processed.push({ studentId: s.id, status: 'ok' });
          } catch (err) {
            processed.push({
              studentId: s.id,
              status: 'error',
              message: sanitizeErrorCode(err)
            });
          }
        }
        sendJson(res, 200, { batchId, processedCount: processed.length, results: processed });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/dev/seed-fixtures') {
        if (!security.devFixturesAllowed || !(activeStore instanceof FileDataStore)) {
          sendJson(res, 403, { error: 'Dev fixtures are disabled' });
          return;
        }
        const seeded = seedLocalDevFixtures(activeStore);
        sendJson(res, 201, seeded);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const code = sanitizeErrorCode(err);
      if (code === 'STUDENT_NOT_FOUND') {
        sendJson(res, 404, { error: 'Student not found' });
        return;
      }
      if (code === 'NO_PAGES_ATTACHED' || code === 'PAGE_FILES_MISSING') {
        sendJson(res, 400, { error: 'Attach at least one scanned page before running OCR' });
        return;
      }
      if (code === 'CONSENT_REQUIRED') {
        sendJson(res, 403, { error: 'Institutional AI consent is required', code });
        return;
      }
      if (code === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'Document payload exceeds 25 MB limit' });
        return;
      }
      if (code === 'INVALID_JSON') {
        sendJson(res, 400, { error: 'Malformed JSON body' });
        return;
      }
      if (code === 'DATABASE_NOT_CONFIGURED' || code === 'DATABASE_UNAVAILABLE') {
        console.error('[formflow-api] database error:', code);
        sendJson(res, 503, { error: 'Database service unavailable', code });
        return;
      }
      if (code === 'STORAGE_NOT_CONFIGURED') {
        sendJson(res, 503, { error: 'Private document storage is not configured', code });
        return;
      }
      // Log only sanitized error code — never student data or secrets
      console.error('[formflow-api] request error:', code);
      sendJson(res, 500, { error: 'Internal server error' });
    }
  });

  const wss = attachRealtimeWebSocket(
    server,
    pairingRegistry,
    async (input) => {
      if (!store) {
        throw new Error('DATABASE_NOT_CONFIGURED');
      }
      let student = input.studentGroupId.startsWith('stu_')
        ? await store.getStudent(input.studentGroupId)
        : null;
      if (!student) {
        student = await store.createStudent({ batchId: input.batchId });
      }
      const page = await store.attachPage(
        student.id,
        input.mimeType,
        input.base64Data,
        input.pageNumber,
        input.blurScore
      );
      if (!page) {
        throw new Error('FAILED_TO_PERSIST_SCANNED_PAGE');
      }
      return {
        studentId: student.id,
        pageId: page.id,
        pageNumber: page.pageNumber
      };
    },
    {
      isOriginAllowed: (origin) => isOriginAllowed(origin, security)
    }
  );

  let closing = false;
  const shutdown = async (signal = 'SIGTERM'): Promise<void> => {
    if (closing) return;
    closing = true;
    console.log(`[formflow-api] shutting down on ${signal}`);
    await new Promise<void>((resolve) => {
      for (const client of wss.clients) {
        client.close(1001, 'Server shutting down');
      }
      wss.close(() => {
        server.close(() => resolve());
      });
    });
    if (store?.close) {
      await store.close();
    }
  };

  return { server, shutdown };
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]!).href;

if (isEntryPoint) {
  const security = resolveSecurityConfig();
  const port = resolveServerPort();
  const host = resolveServerHost(security.isProduction);
  const { server, shutdown } = createApiServerRuntime({ security });

  if (security.isProduction && !security.authToken) {
    console.error('[formflow-api] WARNING: API_AUTH_TOKEN is missing; all /api/* routes will fail closed (503).');
  }
  if (security.isProduction && !process.env.DATABASE_URL?.trim()) {
    console.error('[formflow-api] WARNING: DATABASE_URL is missing; all /api/* routes will fail closed (503).');
  }

  server.on('error', (err) => {
    console.error('[formflow-api] startup error:', sanitizeErrorCode(err));
    process.exit(1);
  });

  server.listen(port, host, () => {
    console.log(
      `[formflow-api] listening on http://${host}:${port} (env=${security.isProduction ? 'production' : 'development'})`
    );
  });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      const forceTimer = setTimeout(() => {
        console.error('[formflow-api] forced exit after shutdown timeout');
        process.exit(1);
      }, 10_000);
      forceTimer.unref();

      void shutdown(signal)
        .then(() => {
          clearTimeout(forceTimer);
          process.exit(0);
        })
        .catch(() => {
          clearTimeout(forceTimer);
          process.exit(1);
        });
    });
  }
}
