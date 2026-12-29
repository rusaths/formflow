import { describe, expect, it } from 'vitest';
import { toIsoDate, toStudents } from '../../apps/extension/src/sidepanel/localRecords';

describe('Reviewed records in the side panel', () => {
  it('converts a flat reviewed record without inventing answers', () => {
    const [student] = toStudents([
      { id: 's1', status: 'reviewed', fullName: 'Test Person', dateOfBirth: '01/02/2015' }
    ]);
    expect(student?.form.identity.fullName.extractedValue).toBe('Test Person');
    expect(student?.form.identity.dateOfBirth.extractedValue).toBe('2015-02-01');
    expect(student?.form.specialNeeds.hasSpecialEducationalNeeds.extractedValue).toBeNull();
  });

  it('leaves impossible dates empty', () => {
    expect(toIsoDate('31/02/2015')).toBeNull();
    expect(toIsoDate('next week')).toBeNull();
  });
});
