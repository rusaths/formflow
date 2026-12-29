// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApiServerRuntime } from '../../services/api/src/index';
import { resolveSecurityConfig } from '../../services/api/src/security';
import { PostgresDataStore, type PgPoolLike } from '../../services/api/src/store/postgresStore';

function createMockPgPool(options?: { fail?: boolean }) {
  const queries: Array<{ text: string; values?: unknown[] }> = [];
  const pool: PgPoolLike = {
    async query<Row = Record<string, unknown>>(text: string, values?: unknown[]) {
      queries.push({ text, values });
      if (options?.fail) {
        throw new Error('password=secret-should-not-leak ECONNREFUSED');
      }
      if (text.includes('SELECT 1')) {
        return { rows: [{ ok: 1 } as Row], rowCount: 1 };
      }
      if (text.includes('INSERT INTO batches')) {
        return {
          rows: [
            {
              id: String(values?.[0]),
              name: String(values?.[1]),
              description: values?.[2] ?? null,
              created_at: new Date(),
              updated_at: new Date()
            } as Row
          ],
          rowCount: 1
        };
      }
      if (text.includes('FROM batches b')) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    async end() {}
  };
  return { pool, queries };
}

describe('Render production server, CORS, authentication, and Postgres adapter', () => {
  it('enforces explicit production CORS allowlist and rejects localhost/arbitrary origins', async () => {
    const security = resolveSecurityConfig({
      nodeEnv: 'production',
      webOrigin: 'http://localhost:5173,https://admin.example.edu',
      authToken: 'super-secret-prod-token-1234567890'
    });
    const { pool } = createMockPgPool();
    const store = new PostgresDataStore({ connectionString: 'postgres://u:p@h/db', pool });
    const { server, shutdown } = createApiServerRuntime({ security, store });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    try {
      // 1. /health returns 200 without leaking secrets
      const health = await fetch(`${baseUrl}/health`);
      expect(health.status).toBe(200);
      const healthBody = (await health.json()) as Record<string, unknown>;
      expect(healthBody.status).toBe('ok');
      expect(healthBody.database).toBe('postgres');
      expect(JSON.stringify(healthBody)).not.toContain('super-secret');

      // 2. Allowed Netlify origin passes OPTIONS preflight with exact origin (never *)
      const preflightOk = await fetch(`${baseUrl}/api/batches`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://formflowweb.netlify.app' }
      });
      expect(preflightOk.status).toBe(204);
      expect(preflightOk.headers.get('access-control-allow-origin')).toBe(
        'https://formflowweb.netlify.app'
      );

      // 3. Disallowed arbitrary origin is rejected with 403 and no ACAO header
      const badOrigin = await fetch(`${baseUrl}/api/batches`, {
        headers: { Origin: 'https://evil.example.com' }
      });
      expect(badOrigin.status).toBe(403);
      expect(badOrigin.headers.get('access-control-allow-origin')).toBeNull();

      // 4. Localhost origin is rejected in production even if listed in WEB_ORIGIN
      const localhostOrigin = await fetch(`${baseUrl}/api/batches`, {
        headers: { Origin: 'http://localhost:5173' }
      });
      expect(localhostOrigin.status).toBe(403);
      expect(localhostOrigin.headers.get('access-control-allow-origin')).toBeNull();

      // 5. All protected endpoints reject unauthenticated requests with 401
      const protectedCalls: Array<[string, string]> = [
        ['GET', '/api/students'],
        ['POST', '/api/students'],
        ['GET', '/api/students/stu_1'],
        ['DELETE', '/api/students/stu_1'],
        ['GET', '/api/students/stu_1/pages/page_1/content'],
        ['POST', '/api/students/stu_1/ocr'],
        ['GET', '/api/batches'],
        ['POST', '/api/batches'],
        ['DELETE', '/api/batches/batch_1'],
        ['GET', '/api/activity'],
        ['GET', '/api/providers'],
        ['GET', '/api/network-info'],
        ['POST', '/api/pairing/sessions']
      ];
      for (const [method, path] of protectedCalls) {
        const res = await fetch(`${baseUrl}${path}`, {
          method,
          headers: { Origin: 'https://formflowweb.netlify.app' }
        });
        expect(res.status, `${method} ${path} should require auth`).toBe(401);
      }

      // 6. Wrong bearer token returns 401
      const wrongAuth = await fetch(`${baseUrl}/api/batches`, {
        headers: { Authorization: 'Bearer wrong-token' }
      });
      expect(wrongAuth.status).toBe(401);

      // 7. Valid bearer token succeeds
      const okAuth = await fetch(`${baseUrl}/api/batches`, {
        headers: {
          Origin: 'https://formflowweb.netlify.app',
          Authorization: 'Bearer super-secret-prod-token-1234567890'
        }
      });
      expect(okAuth.status).toBe(200);
      expect(okAuth.headers.get('access-control-allow-origin')).toBe(
        'https://formflowweb.netlify.app'
      );

      // 8. Dev fixtures endpoint stays disabled in production
      const seedRes = await fetch(`${baseUrl}/api/dev/seed-fixtures`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret-prod-token-1234567890' }
      });
      expect(seedRes.status).toBe(403);

      // 9. /api/network-info exposes no LAN IPs in production
      const netRes = await fetch(`${baseUrl}/api/network-info`, {
        headers: { Authorization: 'Bearer super-secret-prod-token-1234567890' }
      });
      const netBody = (await netRes.json()) as { lanIps: string[] };
      expect(netBody.lanIps).toEqual([]);

      // 10. WebSocket upgrade rejects disallowed Origin with 403
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, { origin: 'https://evil.example.com' });
        ws.once('unexpected-response', (_req, res) => {
          expect(res.statusCode).toBe(403);
          resolve();
        });
        ws.once('open', () => {
          ws.close();
          reject(new Error('Disallowed WS origin should have been rejected'));
        });
        ws.once('error', () => {
          // Handled via unexpected-response in ws
        });
      });

      // 11. WebSocket accepts allowed Origin and still requires pairing auth
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, { origin: 'https://formflowweb.netlify.app' });
        ws.once('open', () => {
          ws.send(
            JSON.stringify({
              type: 'page.transfer.start',
              sessionId: 'fake',
              timestamp: new Date().toISOString(),
              payload: {}
            })
          );
        });
        ws.once('message', (raw) => {
          const msg = JSON.parse(raw.toString('utf-8')) as {
            type: string;
            payload: { code?: string };
          };
          expect(msg.type).toBe('auth.error');
          expect(msg.payload.code).toBe('UNAUTHENTICATED');
          ws.close();
          resolve();
        });
        ws.once('error', reject);
      });
    } finally {
      await shutdown('TEST');
    }
  });

  it('fails closed (503) in production when API_AUTH_TOKEN or DATABASE_URL is missing', async () => {
    const securityNoAuth = resolveSecurityConfig({
      nodeEnv: 'production',
      authToken: null
    });
    const { server, shutdown } = createApiServerRuntime({ security: securityNoAuth, store: undefined });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/students`);
      expect(res.status).toBe(503);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe('AUTH_NOT_CONFIGURED');
    } finally {
      await shutdown('TEST');
    }

    const securityNoDb = resolveSecurityConfig({
      nodeEnv: 'production',
      authToken: 'valid-token-123456'
    });
    const prevDb = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const runtime2 = createApiServerRuntime({ security: securityNoDb });
    await new Promise<void>((resolve) => runtime2.server.listen(0, '127.0.0.1', () => resolve()));
    const port2 = (runtime2.server.address() as AddressInfo).port;

    try {
      const res = await fetch(`http://127.0.0.1:${port2}/api/students`, {
        headers: { Authorization: 'Bearer valid-token-123456' }
      });
      expect(res.status).toBe(503);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe('DATABASE_NOT_CONFIGURED');
    } finally {
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
      await runtime2.shutdown('TEST');
    }
  });

  it('uses parameterized SQL and handles database connection failures safely without leaking credentials', async () => {
    const okMock = createMockPgPool();
    const okStore = new PostgresDataStore({
      connectionString: 'postgres://user:secret@host/db?sslmode=require',
      pool: okMock.pool
    });
    const created = await okStore.createBatch("Grade 1 ' DROP TABLE batches; --", 'Test');
    expect(created.name).toBe("Grade 1 ' DROP TABLE batches; --");
    expect(okMock.queries[0]?.text).toContain('$1, $2, $3');
    expect(okMock.queries[0]?.text).not.toContain('DROP TABLE');

    const failMock = createMockPgPool({ fail: true });
    const failStore = new PostgresDataStore({
      connectionString: 'postgres://user:secret@host/db?sslmode=require',
      pool: failMock.pool
    });
    const security = resolveSecurityConfig({
      nodeEnv: 'production',
      authToken: 'valid-token-123456'
    });
    const { server, shutdown } = createApiServerRuntime({ security, store: failStore });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/batches`, {
        headers: { Authorization: 'Bearer valid-token-123456' }
      });
      expect(res.status).toBe(503);
      const text = await res.text();
      expect(text).toContain('DATABASE_UNAVAILABLE');
      expect(text).not.toContain('secret');
      expect(text).not.toContain('ECONNREFUSED');
    } finally {
      await shutdown('TEST');
    }
  });
});
