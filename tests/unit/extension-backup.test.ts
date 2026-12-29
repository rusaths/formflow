import { describe, expect, it } from 'vitest';
import { createBackup, parseBackup, type Records } from '../../apps/extension/src/storage/backup';

const records: Records = {
  students: [{ id: 's1' }],
  batches: [{ id: 'b1' }],
  documents: [{ key: 'd1' }]
};

describe('Extension backup format', () => {
  it('round-trips records', () => {
    expect(parseBackup(createBackup(records))).toEqual(records);
  });

  it('rejects other files and records without an ID', () => {
    expect(() => parseBackup('private text')).toThrow('not valid JSON');
    expect(() => parseBackup('{}')).toThrow('not a FormFlow backup');
    expect(() => parseBackup(createBackup({ ...records, students: [{}] }))).toThrow('invalid students');
  });
});
