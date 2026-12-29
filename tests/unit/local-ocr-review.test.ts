import { describe, expect, it } from 'vitest';
import { emptyFields, parseAdmissionFields, validateReviewedFields } from '../../apps/extension/src/ocr/localOcr';

describe('Local OCR field parsing and validation', () => {
  it('extracts labeled fields from OCR text without overwriting manual edits', () => {
    const raw = [
      'Full Name: Kasun Anuradha Perera',
      'Name with Initials: K. A. Perera',
      'Date of Birth: 2015-04-12',
      'Gender: Male',
      'Grade Applying: Grade 6',
      'Medium: Sinhala',
      'Guardian Name: Nimal Perera',
      'Phone: 0771234567'
    ].join('\n');

    const parsed = parseAdmissionFields(raw, { ...emptyFields(), fullName: 'Edited Name' });
    expect(parsed.fullName).toBe('Edited Name');
    expect(parsed.nameWithInitials).toBe('K. A. Perera');
    expect(parsed.dateOfBirth).toBe('2015-04-12');
    expect(parsed.gradeApplying).toBe('Grade 6');
    expect(parsed.guardianPhone).toBe('0771234567');
  });

  it('flags missing required review fields and accepts valid entries', () => {
    const missing = validateReviewedFields(emptyFields());
    expect(missing.length).toBeGreaterThanOrEqual(2);

    const valid = validateReviewedFields({
      ...emptyFields(),
      fullName: 'Kasun Perera',
      dateOfBirth: '2015-04-12',
      gradeApplying: 'Grade 6',
      guardianPhone: '0771234567'
    });
    expect(valid).toEqual([]);
  });
});
