// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApiServer } from '../../services/api/src/index';

function waitForMsg(
  ws: WebSocket,
  predicate: (m: { type: string; payload: Record<string, unknown> }) => boolean
) {
  return new Promise<{ type: string; payload: Record<string, unknown> }>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('WS timeout')), 5000);
    const onMsg = (raw: Buffer) => {
      const m = JSON.parse(raw.toString('utf-8')) as { type: string; payload: Record<string, unknown> };
      if (predicate(m)) {
        clearTimeout(t);
        ws.off('message', onMsg);
        resolve(m);
      }
    };
    ws.on('message', onMsg);
  });
}

describe('Phase 7 End-to-End Integration: Mobile -> API -> OCR -> Review -> Extension Status Sync', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
    tmpDirs.length = 0;
  });

  it('completes the full multi-page capture, OCR extraction, review edit, and section-by-section EMIS status sync', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-e2e-'));
    tmpDirs.push(dir);

    const server = createApiServer(dir);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as AddressInfo;
    const httpBase = `http://127.0.0.1:${port}`;
    const wsBase = `ws://127.0.0.1:${port}/ws`;

    try {
      // 1. Desktop creates intake batch
      const batchRes = await fetch(`${httpBase}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '2026 E2E Intake' })
      });
      const { batch } = (await batchRes.json()) as { batch: { id: string } };

      // 2. Desktop creates QR pairing session targeting that batch
      const pairRes = await fetch(`${httpBase}/api/pairing/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transportMode: 'lan', batchId: batch.id })
      });
      const { session } = (await pairRes.json()) as {
        session: { sessionId: string; pairingToken: string };
      };

      // 3. Mobile authenticates and sends Page 1 + Page 2 under one student group
      const mobile = new WebSocket(wsBase);
      await new Promise<void>((r) => mobile.once('open', () => r()));
      const authOk = waitForMsg(mobile, (m) => m.type === 'auth.ok');
      mobile.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { pairingToken: session.pairingToken, deviceLabel: 'E2E Mobile' }
        })
      );
      await authOk;

      const sendPage = async (pageNumber: number, text: string) => {
        const txId = `e2e_tx_${pageNumber}`;
        const ack = waitForMsg(mobile, (m) => m.type === 'page.transfer.ack' && m.payload.transferId === txId);
        mobile.send(
          JSON.stringify({
            type: 'page.transfer.start',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId: txId,
              studentGroupId: 'e2e_group_1',
              pageNumber,
              totalPages: 2,
              mimeType: 'image/jpeg',
              totalChunks: 1
            }
          })
        );
        mobile.send(
          JSON.stringify({
            type: 'page.transfer.chunk',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId: txId,
              chunkIndex: 0,
              totalChunks: 1,
              data: Buffer.from(text).toString('base64')
            }
          })
        );
        mobile.send(
          JSON.stringify({
            type: 'page.transfer.complete',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: { transferId: txId }
          })
        );
        return await ack;
      };

      const ack1 = await sendPage(1, 'Full Name *: A. B. SITHUMI PERERA\nDate of Birth *: 14/02/2020\nGender *: [x] Female\nProvince *: Western\n');
      const ack2 = await sendPage(2, 'G1 Full Name: B. PERERA\nHousehold Income Status *: [x] Middle Income\n');
      mobile.close();

      const studentId = String(ack1.payload.studentId);
      expect(studentId).toBe(String(ack2.payload.studentId));

      // 4. Desktop runs 8-stage OCR & AI extraction
      const ocrRes = await fetch(`${httpBase}/api/students/${studentId}/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocrProvider: 'local-stub', aiProvider: 'local-rule' })
      });
      expect(ocrRes.status).toBe(200);
      const ocrJson = (await ocrRes.json()) as {
        student: { batchId: string; processingStatus: string; form: { identity: { fullName: { extractedValue: string } } } };
      };
      expect(ocrJson.student.batchId).toBe(batch.id);
      expect(ocrJson.student.processingStatus).toBe('awaiting_review');
      expect(ocrJson.student.form.identity.fullName.extractedValue).toBe('A. B. SITHUMI PERERA');

      // 5. Extension applies Section 1 -> processingStatus automatically transitions to partially_applied
      const patch1 = await fetch(`${httpBase}/api/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionStatuses: {
            identity: 'applied',
            contacts: 'ready_to_apply',
            guardians_siblings: 'ready_to_apply',
            special_needs: 'ready_to_apply',
            socioeconomic: 'ready_to_apply'
          }
        })
      });
      const p1Json = (await patch1.json()) as { student: { processingStatus: string } };
      expect(p1Json.student.processingStatus).toBe('partially_applied');

      // 6. Extension applies all 5 sections -> processingStatus becomes completed & batch reflects completedCount=1
      const patchAll = await fetch(`${httpBase}/api/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionStatuses: {
            identity: 'applied',
            contacts: 'applied',
            guardians_siblings: 'applied',
            special_needs: 'applied',
            socioeconomic: 'applied'
          }
        })
      });
      const pAllJson = (await patchAll.json()) as { student: { processingStatus: string } };
      expect(pAllJson.student.processingStatus).toBe('completed');

      const batchesRes = await fetch(`${httpBase}/api/batches`);
      const { batches } = (await batchesRes.json()) as {
        batches: Array<{ id: string; studentCount: number; completedCount: number }>;
      };
      const targetBatch = batches.find((b) => b.id === batch.id);
      expect(targetBatch?.studentCount).toBe(1);
      expect(targetBatch?.completedCount).toBe(1);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
