// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiServer } from '../../services/api/src/index';

describe('Phase 4 API OCR & extraction endpoints', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('runs 8-stage OCR pipeline, preserves raw output, keeps user corrections intact on re-run, and hides API keys', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-ocr-api-'));
    tempDirs.push(tmpDir);

    const server = createApiServer(tmpDir);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. Check /api/providers never exposes API keys
      const provRes = await fetch(`${baseUrl}/api/providers`);
      expect(provRes.status).toBe(200);
      const provText = await provRes.text();
      expect(provText).not.toMatch(/GEMINI_API_KEY|OPENAI_API_KEY|AZURE_DOC_INTEL_KEY/);

      // 2. Create student and attach English text payload (representing OCR test fixture)
      const stuRes = await fetch(`${baseUrl}/api/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const { student } = (await stuRes.json()) as { student: { id: string } };

      const page1Base64 = Buffer.from(
        'Full Name *: N. K. KASUN PERERA\nDate of Birth *: 05/03/2020\nGender *: [x] Male\nReligion *: [x] Buddhism\nStudent Mobile Number *: 0771122334\n'
      ).toString('base64');

      await fetch(`${baseUrl}/api/students/${student.id}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: 'image/jpeg', base64Data: page1Base64, pageNumber: 1 })
      });

      // 3. Run OCR pipeline
      const ocrRes = await fetch(`${baseUrl}/api/students/${student.id}/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocrProvider: 'local-stub', aiProvider: 'local-rule' })
      });
      expect(ocrRes.status).toBe(200);
      const ocrData = (await ocrRes.json()) as {
        student: {
          processingStatus: string;
          form: { identity: { fullName: { extractedValue: string; userCorrectedValue: string | null } } };
        };
        ocrRun: { stageTraces: unknown[]; pages: Array<{ rawText: string }> };
      };
      expect(ocrData.student.processingStatus).toBe('awaiting_review');
      expect(ocrData.student.form.identity.fullName.extractedValue).toBe('N. K. KASUN PERERA');
      expect(ocrData.ocrRun.stageTraces).toHaveLength(8);
      expect(ocrData.ocrRun.pages[0]?.rawText).toContain('N. K. KASUN PERERA');

      // 4. Fetch preserved raw OCR output
      const getOcrRes = await fetch(`${baseUrl}/api/students/${student.id}/ocr`);
      expect(getOcrRes.status).toBe(200);

      // 5. Staff manually corrects fullName, then re-runs OCR -> correction must be preserved
      const updatedForm = structuredClone(ocrData.student.form);
      updatedForm.identity.fullName.userCorrectedValue = 'N. K. KASUN SILVA';
      await fetch(`${baseUrl}/api/students/${student.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ form: updatedForm })
      });

      const rerunRes = await fetch(`${baseUrl}/api/students/${student.id}/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocrProvider: 'local-stub', aiProvider: 'local-rule' })
      });
      const rerunData = (await rerunRes.json()) as {
        student: {
          form: { identity: { fullName: { extractedValue: string; userCorrectedValue: string | null } } };
        };
      };
      expect(rerunData.student.form.identity.fullName.extractedValue).toBe('N. K. KASUN PERERA');
      expect(rerunData.student.form.identity.fullName.userCorrectedValue).toBe('N. K. KASUN SILVA');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
