export const STORES = ['students', 'batches', 'documents'] as const;
export type Store = (typeof STORES)[number];
export type Records = Record<Store, Array<Record<string, unknown>>>;

const KEY: Record<Store, string> = { students: 'id', batches: 'id', documents: 'key' };

export function createBackup(records: Records): string {
  return JSON.stringify({ format: 'formflow-backup', version: 1, ...records });
}

// Validate the whole file before anything is written, so a bad import changes nothing.
export function parseBackup(text: string): Records {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // The parser's message can quote file contents, so replace it.
    throw new Error('This file is not valid JSON.');
  }
  const file = data as { format?: unknown; version?: unknown } & Partial<Records>;
  if (file?.format !== 'formflow-backup' || file.version !== 1) {
    throw new Error('This is not a FormFlow backup.');
  }
  for (const store of STORES) {
    const rows: unknown = file[store];
    const valid =
      Array.isArray(rows) &&
      rows.every((row) => typeof row?.[KEY[store]] === 'string' && row[KEY[store]] !== '');
    if (!valid) throw new Error(`The backup has invalid ${store}.`);
  }
  return { students: file.students!, batches: file.batches!, documents: file.documents! };
}
