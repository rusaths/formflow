import {
  createEmptyField, createEmptyStudentAdmissionForm, INITIAL_SECTION_STATUSES,
  type StudentRecord
} from '@formflow/form-schema';
import type { Records } from '../storage/backup';

type Row = Records['students'][number];

const text = (row: Row, key: string): string | null => {
  const value = row[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};

// Accepts YYYY-MM-DD or DD/MM/YYYY. Anything else stays empty so a wrong date is never filled.
export function toIsoDate(value: string | null): string | null {
  if (!value) return null;
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  const iso = local ? `${local[3]}-${local[2]!.padStart(2, '0')}-${local[1]!.padStart(2, '0')}` : value;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) && iso.length === 10 ? iso : null;
}

/** Converts the flat record saved by the review screen into a SIS record. */
function fromReview(row: Row): StudentRecord {
  const form = createEmptyStudentAdmissionForm();
  const { identity, contacts, guardiansAndSiblings, specialNeeds, socioeconomic } = form;

  // The reviewer never answered these, so leave them unset instead of assuming "No".
  specialNeeds.hasSpecialEducationalNeeds = createEmptyField<boolean>();
  guardiansAndSiblings.siblingsAvailable = createEmptyField<boolean>();
  for (const guardian of [guardiansAndSiblings.guardian1, guardiansAndSiblings.guardian2]) {
    guardian.addressSameAsStudent = createEmptyField<boolean>();
    guardian.isPrimaryGuardian = createEmptyField<boolean>();
    guardian.isLegalGuardian = createEmptyField<boolean>();
  }
  for (const key of ['schoolMealProgramme', 'studentShoesProgramme', 'studentStationeryProgramme',
    'sanitaryNapkinProgramme', 'grade05Bursary', 'otherBursaryOrScholarship'] as const) {
    socioeconomic[key] = createEmptyField<boolean>();
  }

  const set = <K extends 'fullName' | 'nameWithInitials' | 'dateOfBirth' | 'grade' | 'nicNumber' | 'birthCertificateNumber'>(
    key: K, value: string | null
  ) => { if (value) identity[key] = createEmptyField<string>(value); };

  set('fullName', text(row, 'fullName'));
  set('nameWithInitials', text(row, 'nameWithInitials'));
  set('dateOfBirth', toIsoDate(text(row, 'dateOfBirth')));
  set('grade', text(row, 'gradeApplying'));
  const idNumber = text(row, 'nicOrBirthCertNo');
  const isNic = idNumber !== null && /^(\d{9}[VvXx]|\d{12})$/.test(idNumber);
  set(isNic ? 'nicNumber' : 'birthCertificateNumber', idNumber);

  const gender = text(row, 'gender')?.toLowerCase();
  if (gender === 'male' || gender === 'female') {
    identity.gender = createEmptyField(gender === 'male' ? 'Male' as const : 'Female' as const);
  }
  const address = text(row, 'address');
  if (address) contacts.addressLine1 = createEmptyField<string>(address);
  const guardianName = text(row, 'guardianName');
  if (guardianName) guardiansAndSiblings.guardian1.fullName = createEmptyField<string>(guardianName);
  const phone = text(row, 'guardianPhone');
  if (phone) guardiansAndSiblings.guardian1.contactNumber = createEmptyField<string>(phone);

  const updatedAt = text(row, 'updatedAt') ?? new Date().toISOString();
  return {
    id: row.id as string,
    batchId: null,
    processingStatus: 'awaiting_review',
    sectionStatuses: { ...INITIAL_SECTION_STATUSES },
    pages: [],
    form,
    createdAt: updatedAt,
    updatedAt
  };
}

/** Converts reviewed rows and skips incomplete ones so the panel cannot crash on them. */
export function toStudents(rows: Records['students']): StudentRecord[] {
  return rows.flatMap((row) => {
    if (typeof row.id !== 'string') return [];
    if (row.form && row.sectionStatuses) return [row as unknown as StudentRecord];
    return row.status === 'reviewed' ? [fromReview(row)] : [];
  });
}

export function saveStudent(student: StudentRecord, merge: (records: Records) => Promise<void>): Promise<void> {
  const row = { ...student, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>;
  return merge({ students: [row], batches: [], documents: [] });
}
