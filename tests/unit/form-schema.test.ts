import { describe, expect, it } from 'vitest';
import {
  createEmptyField,
  createEmptyStudentAdmissionForm,
  deriveStudentSummary,
  INITIAL_SECTION_STATUSES,
  studentAdmissionFormSchema,
  type StudentRecord
} from '../../packages/form-schema/src/index';
import {
  normalizeDateToIso,
  validateStudentSection
} from '../../packages/validation/src/index';

describe('Phase 2 Student Admission Form Schema & Validation', () => {
  it('validates a complete empty admission form structure against Zod schema', () => {
    const form = createEmptyStudentAdmissionForm();
    const parsed = studentAdmissionFormSchema.safeParse(form);
    expect(parsed.success).toBe(true);
  });

  it('enforces conditional birth certificate vs age estimation validation', () => {
    const form = createEmptyStudentAdmissionForm();
    form.identity.fullName = createEmptyField('DEWMI GEHANSA', 'high');
    form.identity.firstName = createEmptyField('DEWMI', 'high');
    form.identity.nameWithInitials = createEmptyField('K.S.T.D. GEHANSA', 'high');
    form.identity.dateOfBirth = createEmptyField('2020-04-12', 'high');
    form.identity.gender = createEmptyField('Female', 'high');
    form.identity.religion = createEmptyField('Buddhism', 'high');
    form.identity.admissionNumber = createEmptyField('ADM-001', 'high');
    form.identity.dateOfAdmission = createEmptyField('2026-01-15', 'high');
    form.identity.grade = createEmptyField('Grade 01', 'high');
    form.identity.academicYear = createEmptyField('2026', 'high');
    form.identity.birthProvince = createEmptyField('Western', 'high');
    form.identity.birthDistrict = createEmptyField('Colombo', 'high');
    form.identity.birthDivisionalSecretariat = createEmptyField('Thimbirigasyaya', 'high');
    form.identity.birthCertificateAvailable = createEmptyField(true, 'high');

    const issuesMissingBc = validateStudentSection(form, 'identity');
    expect(issuesMissingBc.some((i) => i.fieldPath === 'identity.birthCertificateNumber')).toBe(
      true
    );

    form.identity.birthCertificateNumber = createEmptyField('BC-784512', 'high');
    const issuesClean = validateStudentSection(form, 'identity');
    expect(issuesClean).toHaveLength(0);
  });

  it('requires exactly one primary guardian when guardian details are present', () => {
    const form = createEmptyStudentAdmissionForm();
    form.guardiansAndSiblings.guardian1.title = createEmptyField('Mr', 'high');
    form.guardiansAndSiblings.guardian1.fullName = createEmptyField('SUNIL PERERA', 'high');
    form.guardiansAndSiblings.guardian1.relationshipToStudent = createEmptyField('Father', 'high');
    form.guardiansAndSiblings.guardian1.nicOrIdNumber = createEmptyField('841234567V', 'high');
    form.guardiansAndSiblings.guardian1.contactNumber = createEmptyField('0771234567', 'high');
    form.guardiansAndSiblings.guardian1.occupation = createEmptyField('Accountant', 'high');

    const issuesNoPrimary = validateStudentSection(form, 'guardians_siblings');
    expect(
      issuesNoPrimary.some((i) => i.fieldPath === 'guardiansAndSiblings.guardian1.isPrimaryGuardian')
    ).toBe(true);

    form.guardiansAndSiblings.guardian1.isPrimaryGuardian = createEmptyField(true, 'high');
    const issuesOk = validateStudentSection(form, 'guardians_siblings');
    expect(issuesOk).toHaveLength(0);
  });

  it('normalizes DD/MM/YYYY dates to ISO YYYY-MM-DD and derives student summary', () => {
    expect(normalizeDateToIso('12/04/2020')).toBe('2020-04-12');
    const form = createEmptyStudentAdmissionForm();
    form.identity.fullName = createEmptyField('TEST STUDENT', 'high');
    form.identity.admissionNumber = createEmptyField('ADM-2026-99', 'high');

    const record: StudentRecord = {
      id: 'stu_test1234',
      batchId: null,
      processingStatus: 'captured',
      sectionStatuses: { ...INITIAL_SECTION_STATUSES },
      pages: [],
      form,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    };

    const summary = deriveStudentSummary(record);
    expect(summary.displayName).toBe('TEST STUDENT');
    expect(summary.admissionNumber).toBe('ADM-2026-99');
  });
});
