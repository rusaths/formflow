import {
  createEmptyField,
  createEmptySibling,
  createEmptyStudentAdmissionForm,
  type StudentRecord
} from '@formflow/form-schema';
import type { FileDataStore } from '../store/fileStore';

/**
 * Generates clearly marked local-development dummy records for testing UI & workflows.
 * Only active when ENABLE_DEV_FIXTURES=true.
 */
export function seedLocalDevFixtures(store: FileDataStore): {
  batchId: string;
  students: StudentRecord[];
} {
  const batch = store.createBatch(
    '2026 Grade 01 Intake (Dev Fixture)',
    'Synthetic local-development test batch'
  );

  const form1 = createEmptyStudentAdmissionForm();
  form1.identity.schoolName = createEmptyField('WP/CO Royal Model Vidyalaya', 'high');
  form1.identity.censusSchoolNumber = createEmptyField('01024', 'high');
  form1.identity.fullName = createEmptyField('KARIYAWASAM SINGAPPULI THANTHREEGE DEWMI GEHANSA', 'high');
  form1.identity.firstName = createEmptyField('DEWMI', 'high');
  form1.identity.middleName = createEmptyField('GEHANSA', 'high');
  form1.identity.lastName = createEmptyField('KARIYAWASAM', 'high');
  form1.identity.nameWithInitials = createEmptyField('K.S.T.D. GEHANSA', 'high');
  form1.identity.dateOfBirth = createEmptyField('2020-04-12', 'high');
  form1.identity.gender = createEmptyField('Female', 'high');
  form1.identity.ethnicity = createEmptyField('Sinhalese', 'high');
  form1.identity.religion = createEmptyField('Buddhism', 'high');
  form1.identity.admissionNumber = createEmptyField('ADM-2026-001', 'high');
  form1.identity.dateOfAdmission = createEmptyField('2026-01-15', 'high');
  form1.identity.grade = createEmptyField('Grade 01', 'high');
  form1.identity.academicYear = createEmptyField('2026', 'high');
  form1.identity.birthCertificateAvailable = createEmptyField(true, 'high');
  form1.identity.birthCertificateNumber = createEmptyField('BC-784512', 'needs_review');
  form1.identity.birthCertificateNumber.needsReview = true;
  form1.identity.birthProvince = createEmptyField('Western', 'high');
  form1.identity.birthDistrict = createEmptyField('Colombo', 'high');
  form1.identity.birthDivisionalSecretariat = createEmptyField('Thimbirigasyaya', 'needs_review');

  form1.contacts.addressType = createEmptyField('Residence', 'high');
  form1.contacts.addressLine1 = createEmptyField('No. 42, Temple Road', 'high');
  form1.contacts.addressLine2 = createEmptyField('Nugegoda', 'high');
  form1.contacts.residenceSince = createEmptyField('2019-06-01', 'high');
  form1.contacts.postalCode = createEmptyField('10250', 'high');
  form1.contacts.province = createEmptyField('Western', 'high');
  form1.contacts.district = createEmptyField('Colombo', 'high');
  form1.contacts.cityOrTown = createEmptyField('Nugegoda', 'high');
  form1.contacts.divisionalSecretariat = createEmptyField('Sri Jayawardenepura Kotte', 'high');
  form1.contacts.gramaNiladhariDivision = createEmptyField('522B Gangodawila South', 'needs_review');
  form1.contacts.studentMobileNumber = createEmptyField('0771234567', 'high');
  form1.contacts.modeOfTravel = createEmptyField('School Van', 'high');
  form1.contacts.distanceToSchoolKm = createEmptyField('3.5', 'high');

  form1.guardiansAndSiblings.guardian1.title = createEmptyField('Mr', 'high');
  form1.guardiansAndSiblings.guardian1.fullName = createEmptyField('K.S.T. SUNIL PERERA', 'high');
  form1.guardiansAndSiblings.guardian1.relationshipToStudent = createEmptyField('Father', 'high');
  form1.guardiansAndSiblings.guardian1.nicOrIdNumber = createEmptyField('841234567V', 'high');
  form1.guardiansAndSiblings.guardian1.contactNumber = createEmptyField('0771234567', 'high');
  form1.guardiansAndSiblings.guardian1.occupation = createEmptyField('Accountant', 'high');
  form1.guardiansAndSiblings.guardian1.isPrimaryGuardian = createEmptyField(true, 'high');
  form1.guardiansAndSiblings.guardian1.isLegalGuardian = createEmptyField(true, 'high');

  const sibling1 = createEmptySibling(1);
  sibling1.fullName = createEmptyField('K.S.T. KAVINDU PERERA', 'high');
  sibling1.dateOfBirth = createEmptyField('2017-08-20', 'high');
  sibling1.grade = createEmptyField('Grade 04', 'high');
  sibling1.schoolCurrentlyAttending = createEmptyField('WP/CO Royal Model Vidyalaya', 'high');
  sibling1.admissionNumber = createEmptyField('ADM-2023-118', 'high');
  form1.guardiansAndSiblings.siblingsAvailable = createEmptyField(true, 'high');
  form1.guardiansAndSiblings.siblings = [sibling1];

  form1.specialNeeds.hasSpecialEducationalNeeds = createEmptyField(false, 'high');
  form1.socioeconomic.householdIncomeStatus = createEmptyField('Middle Income', 'high');
  form1.socioeconomic.householdSize = createEmptyField('4', 'high');
  form1.socioeconomic.studentStationeryProgramme = createEmptyField(true, 'high');

  const s1 = store.createStudent({
    batchId: batch.id,
    processingStatus: 'awaiting_review',
    form: form1,
    isDevFixture: true
  });

  return { batchId: batch.id, students: [s1] };
}
