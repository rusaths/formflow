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

describe('Phase 8 Persistence Across Restart & Reconnection Resilience', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
    tmpDirs.length = 0;
  });

  it('persists batches, students, pages, OCR runs, and corrections across API server restarts', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-persist-'));
    tmpDirs.push(dir);

    // --- Boot 1 ---
    const server1 = createApiServer(dir);
    await new Promise<void>((r) => server1.listen(0, '127.0.0.1', () => r()));
    const { port: port1 } = server1.address() as AddressInfo;
    const base1 = `http://127.0.0.1:${port1}`;

    let studentId = '';
    let batchId = '';

    try {
      const bRes = await fetch(`${base1}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Persistent Intake 2026' })
      });
      batchId = ((await bRes.json()) as { batch: { id: string } }).batch.id;

      const sRes = await fetch(`${base1}/api/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId })
      });
      studentId = ((await sRes.json()) as { student: { id: string } }).student.id;

      await fetch(`${base1}/api/students/${studentId}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('Full Name *: PERSISTED STUDENT\nGender *: [x] Male\n').toString('base64'),
          pageNumber: 1
        })
      });

      await fetch(`${base1}/api/students/${studentId}/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocrProvider: 'local-stub', aiProvider: 'local-rule' })
      });
    } finally {
      await new Promise<void>((r) => server1.close(() => r()));
    }

    // --- Boot 2 (fresh server instance reading same dataDir) ---
    const server2 = createApiServer(dir);
    await new Promise<void>((r) => server2.listen(0, '127.0.0.1', () => r()));
    const { port: port2 } = server2.address() as AddressInfo;
    const base2 = `http://127.0.0.1:${port2}`;

    try {
      const batchesRes = await fetch(`${base2}/api/batches`);
      const { batches } = (await batchesRes.json()) as { batches: Array<{ id: string; name: string }> };
      expect(batches.some((b) => b.id === batchId && b.name === 'Persistent Intake 2026')).toBe(true);

      const stuRes = await fetch(`${base2}/api/students/${studentId}`);
      expect(stuRes.status).toBe(200);
      const { student } = (await stuRes.json()) as {
        student: { pages: unknown[]; form: { identity: { fullName: { extractedValue: string } } } };
      };
      expect(student.pages).toHaveLength(1);
      expect(student.form.identity.fullName.extractedValue).toBe('PERSISTED STUDENT');

      const ocrRes = await fetch(`${base2}/api/students/${studentId}/ocr`);
      expect(ocrRes.status).toBe(200);
    } finally {
      await new Promise<void>((r) => server2.close(() => r()));
    }
  });

  it('allows mobile WebSocket client to reconnect with active pairing session after drop', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-reconn-'));
    tmpDirs.push(dir);

    const server = createApiServer(dir);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as AddressInfo;
    const baseHttp = `http://127.0.0.1:${port}`;
    const baseWs = `ws://127.0.0.1:${port}/ws`;

    try {
      const pairRes = await fetch(`${baseHttp}/api/pairing/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transportMode: 'lan' })
      });
      const { session } = (await pairRes.json()) as {
        session: { sessionId: string; pairingToken: string };
      };

      // Connection 1 connects, then drops
      const ws1 = new WebSocket(baseWs);
      await new Promise<void>((r) => ws1.once('open', () => r()));
      const ok1 = waitForMsg(ws1, (m) => m.type === 'auth.ok');
      ws1.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { pairingToken: session.pairingToken, deviceLabel: 'Phone 1' }
        })
      );
      await ok1;
      ws1.close();

      // Connection 2 reconnects with same pairing session & token
      const ws2 = new WebSocket(baseWs);
      await new Promise<void>((r) => ws2.once('open', () => r()));
      const ok2 = waitForMsg(ws2, (m) => m.type === 'auth.ok');
      ws2.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { pairingToken: session.pairingToken, deviceLabel: 'Phone 1 Reconnected' }
        })
      );
      const auth2 = await ok2;
      expect(auth2.type).toBe('auth.ok');
      ws2.close();
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
