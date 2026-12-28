// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApiServer } from '../../services/api/src/index';

function waitForMessage(ws: WebSocket, predicate?: (msg: { type: string; payload: Record<string, unknown> }) => boolean) {
  return new Promise<{ type: string; sessionId: string; payload: Record<string, unknown> }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 5000);
    const handler = (raw: Buffer) => {
      const parsed = JSON.parse(raw.toString('utf-8')) as {
        type: string;
        sessionId: string;
        payload: Record<string, unknown>;
      };
      if (!predicate || predicate(parsed)) {
        clearTimeout(timeout);
        ws.off('message', handler);
        resolve(parsed);
      }
    };
    ws.on('message', handler);
  });
}

describe('Phase 3 Realtime QR Pairing & Multi-Page Transfer', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('rejects unauthenticated or invalid-token WebSocket clients and groups Page 1 + Page 2 for paired clients', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-ws-test-'));
    tempDirs.push(tmpDir);

    const server = createApiServer(tmpDir);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseHttp = `http://127.0.0.1:${port}`;
    const baseWs = `ws://127.0.0.1:${port}/ws`;

    try {
      // 1. Create authenticated pairing session
      const pairRes = await fetch(`${baseHttp}/api/pairing/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transportMode: 'lan' })
      });
      expect(pairRes.status).toBe(201);
      const { session } = (await pairRes.json()) as {
        session: { sessionId: string; pairingToken: string; desktopSecret: string };
      };

      // 2. Reject unauthenticated transfer attempt
      const unauthWs = new WebSocket(baseWs);
      await new Promise<void>((resolve) => unauthWs.once('open', () => resolve()));
      const unauthErrPromise = waitForMessage(unauthWs, (m) => m.type === 'auth.error');
      unauthWs.send(
        JSON.stringify({
          type: 'page.transfer.start',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: {}
        })
      );
      const unauthErr = await unauthErrPromise;
      expect(unauthErr.payload.code).toBe('UNAUTHENTICATED');
      unauthWs.close();

      // 3. Reject wrong pairing token
      const badTokenWs = new WebSocket(baseWs);
      await new Promise<void>((resolve) => badTokenWs.once('open', () => resolve()));
      const badErrPromise = waitForMessage(badTokenWs, (m) => m.type === 'auth.error');
      badTokenWs.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { pairingToken: 'wrong-token' }
        })
      );
      const badErr = await badErrPromise;
      expect(badErr.payload.code).toBe('UNAUTHORIZED');
      badTokenWs.close();

      // 4. Connect Desktop + Mobile with valid credentials & stream Page 1 + Page 2
      const desktopWs = new WebSocket(baseWs);
      await new Promise<void>((resolve) => desktopWs.once('open', () => resolve()));
      const desktopAuth = waitForMessage(desktopWs, (m) => m.type === 'auth.ok');
      desktopWs.send(
        JSON.stringify({
          type: 'auth.desktop',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { desktopSecret: session.desktopSecret }
        })
      );
      await desktopAuth;

      const mobileWs = new WebSocket(baseWs);
      await new Promise<void>((resolve) => mobileWs.once('open', () => resolve()));
      const mobileAuth = waitForMessage(mobileWs, (m) => m.type === 'auth.ok');
      mobileWs.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: session.sessionId,
          timestamp: new Date().toISOString(),
          payload: { pairingToken: session.pairingToken, deviceLabel: 'Test Pixel Phone' }
        })
      );
      await mobileAuth;

      const sendPage = async (pageNumber: number, content: string) => {
        const txId = `tx_p${pageNumber}`;
        const desktopDone = waitForMessage(
          desktopWs,
          (m) => m.type === 'page.transfer.complete' && m.payload.transferId === txId
        );
        const mobileAck = waitForMessage(
          mobileWs,
          (m) => m.type === 'page.transfer.ack' && m.payload.transferId === txId
        );

        mobileWs.send(
          JSON.stringify({
            type: 'page.transfer.start',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId: txId,
              studentGroupId: 'mob_group_1',
              pageNumber,
              totalPages: 2,
              mimeType: 'image/jpeg',
              totalChunks: 1,
              blurScore: 145.2
            }
          })
        );
        mobileWs.send(
          JSON.stringify({
            type: 'page.transfer.chunk',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId: txId,
              chunkIndex: 0,
              totalChunks: 1,
              data: Buffer.from(content).toString('base64')
            }
          })
        );
        mobileWs.send(
          JSON.stringify({
            type: 'page.transfer.complete',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: { transferId: txId }
          })
        );

        const [ack, complete] = await Promise.all([mobileAck, desktopDone]);
        return { ack, complete };
      };

      const p1 = await sendPage(1, 'page-1-jpeg');
      const p2 = await sendPage(2, 'page-2-jpeg');

      // Both pages grouped into the exact same studentId
      expect(p1.ack.payload.studentId).toBe(p2.ack.payload.studentId);
      expect(p1.complete.payload.pageNumber).toBe(1);
      expect(p2.complete.payload.pageNumber).toBe(2);

      // Verify persisted student record has 2 pages
      const stuRes = await fetch(`${baseHttp}/api/students/${p1.ack.payload.studentId}`);
      const { student } = (await stuRes.json()) as { student: { pages: unknown[] } };
      expect(student.pages).toHaveLength(2);

      mobileWs.close();
      desktopWs.close();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
