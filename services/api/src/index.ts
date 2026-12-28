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
import { executeStudentOcrPipeline } from './ocrRunner';
import { seedLocalDevFixtures } from './fixtures/devFixtures';

const PORT = Number(process.env.API_PORT ?? 4000);
const HOST = process.env.API_HOST ?? '127.0.0.1';
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const DATA_DIR = process.env.DATA_DIR ?? './.data';
const MAX_BODY_BYTES = 25 * 1024 * 1024;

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
  transportMode: z.enum(['lan', 'relay']).default('lan'),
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

export function createApiServer(dataDir = DATA_DIR): http.Server {
  const store = new FileDataStore(dataDir);
  const pairingRegistry = new PairingSessionRegistry();

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      res.setHeader('Access-Control-Allow-Origin', WEB_ORIGIN);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = url.pathname;

    try {
      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          service: 'formflow-api',
          status: 'ok',
          ocrProvider: process.env.OCR_PROVIDER ?? 'local-stub',
          aiProvider: process.env.AI_PROVIDER ?? 'local-rule',
          devFixturesEnabled: process.env.ENABLE_DEV_FIXTURES === 'true',
          timestamp: new Date().toISOString()
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/network-info') {
        sendJson(res, 200, {
          lanIps: getLocalLanAddresses(),
          apiPort: PORT,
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
          transportMode: parsed.data.transportMode,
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
        sendJson(res, 200, { activity: store.listActivity() });
        return;
      }

      // Batches
      if (req.method === 'GET' && pathname === '/api/batches') {
        sendJson(res, 200, { batches: store.listBatches() });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/batches') {
        const parsed = createBatchSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid batch payload' });
          return;
        }
        const batch = store.createBatch(parsed.data.name, parsed.data.description);
        sendJson(res, 201, { batch });
        return;
      }

      const batchExportMatch = pathname.match(/^\/api\/batches\/([^/]+)\/export$/);
      if (req.method === 'GET' && batchExportMatch) {
        const batchId = batchExportMatch[1]!;
        const batch = store.listBatches().find((b) => b.id === batchId);
        if (!batch) {
          sendJson(res, 404, { error: 'Batch not found' });
          return;
        }
        const students = store.listStudents(batchId);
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
          const updated = store.renameBatch(batchId, parsed.data.name, parsed.data.description);
          if (!updated) {
            sendJson(res, 404, { error: 'Batch not found' });
            return;
          }
          sendJson(res, 200, { batch: updated });
          return;
        }
        if (req.method === 'DELETE') {
          const deleteStudents = url.searchParams.get('deleteStudents') === 'true';
          const ok = store.deleteBatch(batchId, deleteStudents);
          sendJson(res, ok ? 200 : 404, ok ? { deleted: true } : { error: 'Batch not found' });
          return;
        }
      }

      // Students
      if (req.method === 'GET' && pathname === '/api/students') {
        const batchId = url.searchParams.get('batchId') ?? undefined;
        sendJson(res, 200, { students: store.listStudents(batchId) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/students') {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const batchId = typeof body.batchId === 'string' ? body.batchId : null;
        const student = store.createStudent({ batchId });
        sendJson(res, 201, { student });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/students/move-batch') {
        const parsed = moveBatchSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid move-batch payload' });
          return;
        }
        const movedCount = store.moveStudentsToBatch(
          parsed.data.studentIds,
          parsed.data.targetBatchId
        );
        sendJson(res, 200, { movedCount });
        return;
      }

      const pageContentMatch = pathname.match(/^\/api\/students\/([^/]+)\/pages\/([^/]+)\/content$/);
      if (req.method === 'GET' && pageContentMatch) {
        const content = store.readPageContent(pageContentMatch[1]!, pageContentMatch[2]!);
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
        const ok = store.deletePage(pageMatch[1]!, pageMatch[2]!);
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
        const page = store.attachPage(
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
          const student = store.getStudent(studentId);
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
          const updated = store.updateStudent(studentId, patch);
          if (!updated) {
            sendJson(res, 404, { error: 'Student not found' });
            return;
          }
          sendJson(res, 200, { student: updated });
          return;
        }
        if (req.method === 'DELETE') {
          const ok = store.deleteStudent(studentId);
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
          const ocrRun = store.getOcrRun(studentId);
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
          const result = await executeStudentOcrPipeline(store, studentId, parsed.data);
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
        const candidates = store.listStudents(batchId).filter((s) => s.pages.length > 0);
        const processed: Array<{ studentId: string; status: 'ok' | 'error'; message?: string }> = [];
        for (const s of candidates) {
          try {
            await executeStudentOcrPipeline(store, s.id, parsed.data);
            processed.push({ studentId: s.id, status: 'ok' });
          } catch (err) {
            processed.push({
              studentId: s.id,
              status: 'error',
              message: err instanceof Error ? err.message : 'OCR failed'
            });
          }
        }
        sendJson(res, 200, { batchId, processedCount: processed.length, results: processed });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/dev/seed-fixtures') {
        if (process.env.ENABLE_DEV_FIXTURES !== 'true') {
          sendJson(res, 403, { error: 'Dev fixtures are disabled' });
          return;
        }
        const seeded = seedLocalDevFixtures(store);
        sendJson(res, 201, seeded);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      if (code === 'STUDENT_NOT_FOUND') {
        sendJson(res, 404, { error: 'Student not found' });
        return;
      }
      if (code === 'NO_PAGES_ATTACHED' || code === 'PAGE_FILES_MISSING') {
        sendJson(res, 400, { error: 'Attach at least one scanned page before running OCR' });
        return;
      }
      if (code.startsWith('CONSENT_REQUIRED:')) {
        sendJson(res, 403, { error: code });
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
      console.error('[formflow-api] request error:', code);
      sendJson(res, 500, { error: 'Internal server error' });
    }
  });

  attachRealtimeWebSocket(server, pairingRegistry, (input) => {
    let student = input.studentGroupId.startsWith('stu_')
      ? store.getStudent(input.studentGroupId)
      : null;
    if (!student) {
      student = store.createStudent({ batchId: input.batchId });
    }
    const page = store.attachPage(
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
  });

  return server;
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]!).href;

if (isEntryPoint) {
  const server = createApiServer();
  server.listen(PORT, HOST, () => {
    console.log(`[formflow-api] listening on http://${HOST}:${PORT}`);
  });
}
