import { describe, expect, it } from 'vitest';
import {
  detectCheckboxesInLines,
  LocalStubOcrAdapter,
  normalizeOcrLines,
  runOcrRecognitionPipeline,
  stripSinhalaText
} from '../../services/ocr-engine/src/index';

describe('Phase 4 OCR Engine (English-only & adapter pipeline)', () => {
  it('strips Sinhala labels while preserving English handwritten text and checkbox marks', () => {
    const mixed = 'Full Name * සම්පූර්ණ නම: DEWMI GEHANSA ☑ Female ගැහැණු';
    const cleaned = stripSinhalaText(mixed);
    expect(cleaned).toBe('Full Name * : DEWMI GEHANSA ☑ Female');
    expect(cleaned).not.toMatch(/[\u0D80-\u0DFF]/);
  });

  it('detects checked and unchecked checkbox observations', () => {
    const lines = normalizeOcrLines(
      'Gender: [ ] Male [x] Female\nReligion: ☑ Buddhism ☐ Hinduism\n☐ School Meal Programme [x] Student Stationery Programme'
    );
    const observations = detectCheckboxesInLines(lines, 1);
    const byLabel = new Map(observations.map((o) => [o.label.toLowerCase(), o.checked]));
    expect(byLabel.get('male')).toBe(false);
    expect(byLabel.get('female')).toBe(true);
    expect(byLabel.get('buddhism')).toBe(true);
    expect(byLabel.get('hinduism')).toBe(false);
    expect(byLabel.get('school meal programme')).toBe(false);
    expect(byLabel.get('student stationery programme')).toBe(true);
  });

  it('does not invent text for raw binary JPEG bytes on local-stub adapter', async () => {
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const adapter = new LocalStubOcrAdapter();
    const res = await adapter.recognizeEnglishHandwriting(jpegHeader, 1);
    expect(res.rawText).toBe('');
    expect(res.tokens).toHaveLength(0);
    expect(res.diagnostics[0]).toMatch(/No live handwriting OCR provider configured/i);
  });

  it('runs stages 1–4 pipeline across a two-page English admission form transcript', async () => {
    const enc = new TextEncoder();
    const adapter = new LocalStubOcrAdapter();
    const res = await runOcrRecognitionPipeline(
      [
        { pageNumber: 1, mimeType: 'image/jpeg', bytes: enc.encode('Full Name: DEWMI GEHANSA\n[x] Female') },
        { pageNumber: 2, mimeType: 'image/jpeg', bytes: enc.encode('G1 Full Name: SUNIL PERERA') }
      ],
      adapter
    );

    expect(res.pages).toHaveLength(2);
    expect(res.stageTraces.map((s) => s.stage)).toEqual([
      'image_preprocessing',
      'document_detection',
      'ocr_recognition',
      'text_extraction'
    ]);
    expect(res.stageTraces[2]?.status).toBe('completed');
    expect(res.stageTraces[3]?.status).toBe('completed');
  });
});
