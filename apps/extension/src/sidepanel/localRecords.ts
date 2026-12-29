import type { StudentRecord } from '@formflow/form-schema';
import type { Records } from '../storage/backup';

/** Skips incomplete rows (for example from a hand-edited import) so the panel cannot crash on them. */
export function toStudents(rows: Records['students']): StudentRecord[] {
  return rows.filter(
    (row) => typeof row.id === 'string' && typeof row.form === 'object' && row.form !== null &&
      typeof row.sectionStatuses === 'object' && row.sectionStatuses !== null
  ) as unknown as StudentRecord[];
}

export function saveStudent(student: StudentRecord, merge: (records: Records) => Promise<void>): Promise<void> {
  const row = { ...student, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>;
  return merge({ students: [row], batches: [], documents: [] });
}
