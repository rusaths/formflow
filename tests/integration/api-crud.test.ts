// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiServer } from '../../services/api/src/index';

describe('Phase 2 API CRUD & document storage', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('creates, renames, populates, exports, and deletes batches and student records', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-api-test-'));
    tempDirs.push(tmpDir);

    const server = createApiServer(tmpDir);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Create batch
      const batchRes = await fetch(`${baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Grade 01 Batch A', description: 'Morning intake' })
      });
      expect(batchRes.status).toBe(201);
      const { batch } = (await batchRes.json()) as { batch: { id: string; name: string } };
      expect(batch.name).toBe('Grade 01 Batch A');

      // Rename batch
      const renameRes = await fetch(`${baseUrl}/api/batches/${batch.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Grade 01 Batch A1' })
      });
      expect(renameRes.status).toBe(200);
      const renamed = (await renameRes.json()) as { batch: { name: string } };
      expect(renamed.batch.name).toBe('Grade 01 Batch A1');

      // Create student in batch
      const stuRes = await fetch(`${baseUrl}/api/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: batch.id })
      });
      expect(stuRes.status).toBe(201);
      const { student } = (await stuRes.json()) as { student: { id: string } };

      // Attach a scanned page
      const sampleBytes = Buffer.from('fake-jpeg-bytes').toString('base64');
      const pageRes = await fetch(`${baseUrl}/api/students/${student.id}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: 'image/jpeg', base64Data: sampleBytes })
      });
      expect(pageRes.status).toBe(201);
      const { page } = (await pageRes.json()) as { page: { id: string } };

      // Fetch private document content
      const docRes = await fetch(
        `${baseUrl}/api/students/${student.id}/pages/${page.id}/content`
      );
      expect(docRes.status).toBe(200);
      expect(await docRes.text()).toBe('fake-jpeg-bytes');

      // Export batch
      const exportRes = await fetch(`${baseUrl}/api/batches/${batch.id}/export`);
      expect(exportRes.status).toBe(200);
      const exported = (await exportRes.json()) as { students: Array<{ id: string }> };
      expect(exported.students).toHaveLength(1);

      // Delete student & batch
      const delStu = await fetch(`${baseUrl}/api/students/${student.id}`, { method: 'DELETE' });
      expect(delStu.status).toBe(200);

      const delBatch = await fetch(`${baseUrl}/api/batches/${batch.id}`, { method: 'DELETE' });
      expect(delBatch.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
