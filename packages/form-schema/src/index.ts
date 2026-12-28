import { z } from 'zod';
import type {
  ConfidenceLevel,
  FieldValueWithMeta,
  ProcessingStatus,
  ScannedPage,
  SectionId,
  SectionStatus,
  StudentRecordSummary
} from '@formflow/shared-types';

export interface SectionDefinition {
  id: SectionId;
  order: number;
  title: string;
  shortTitle: string;
  description: string;
  emisSupported: boolean;
}

export const ADMISSION_SECTIONS: readonly SectionDefinition[] = [
  {
    id: 'identity',
    order: 1,
    title: 'Student Identity Information',
    shortTitle: 'Student Identity',
    description: 'Core student demographics, school admission details, and birth registration.',
    emisSupported: true
  },
  {
    id: 'contacts',
    order: 2,
    title: 'Contacts & Address',
    shortTitle: 'Contacts & Address',
    description: 'Residential address hierarchy, telephone/email contacts, and travel details.',
    emisSupported: true
  },
  {
    id: 'guardians_siblings',
    order: 3,
    title: 'Guardian & Sibling Information',
    shortTitle: 'Guardian & Siblings',
    description: 'Guardian 1 & 2 details, primary/legal roles, and up to four siblings.',
    emisSupported: true
  },
  {
    id: 'special_needs',
    order: 4,
    title: 'Special Needs',
    shortTitle: 'Special Needs',
    description: 'Special educational needs indicator and support condition details.',
    emisSupported: true
  },
  {
    id: 'socioeconomic',
    order: 5,
    title: 'Socioeconomic Information',
    shortTitle: 'Socioeconomic',
    description: 'Household income status, family size, and welfare/bursary programmes.',
    emisSupported: true
  }
] as const;

export const INITIAL_SECTION_STATUSES: Record<SectionId, SectionStatus> = {
  identity: 'not_started',
  contacts: 'not_started',
  guardians_siblings: 'not_started',
  special_needs: 'not_started',
  socioeconomic: 'not_started'
};

export const GENDER_OPTIONS = ['Male', 'Female'] as const;
export const ETHNICITY_OPTIONS = [
  'Sinhalese',
  'Sri Lankan Tamil',
  'Indian Tamil',
  'Sri Lankan Moor',
  'Burgher',
  'Malay',
  'Other'
] as const;
export const RELIGION_OPTIONS = [
  'Buddhism',
  'Hinduism',
  'Islam',
  'Roman Catholic',
  'Other Christian',
  'Other'
] as const;
export const ADDRESS_TYPE_OPTIONS = ['Residence', 'Other'] as const;
export const TRAVEL_MODE_OPTIONS = [
  'Walking',
  'Bicycle',
  'School Van',
  'Public Bus',
  'Three-wheeler',
  'Private Vehicle',
  'Other'
] as const;
export const GUARDIAN_TITLE_OPTIONS = ['Mr', 'Mrs', 'Miss', 'Rev', 'Dr', 'Other'] as const;
export const GUARDIAN_RELATIONSHIP_OPTIONS = ['Father', 'Mother', 'Other'] as const;
export const HOUSEHOLD_INCOME_OPTIONS = ['Low Income', 'Middle Income', 'High Income'] as const;

export const WELFARE_PROGRAMMES = [
  { key: 'schoolMealProgramme', label: 'School Meal Programme' },
  { key: 'studentShoesProgramme', label: 'Student Shoes Programme' },
  { key: 'studentStationeryProgramme', label: 'Student Stationery Programme' },
  { key: 'sanitaryNapkinProgramme', label: 'Sanitary Napkin Programme (for female students)' },
  { key: 'grade05Bursary', label: 'Grade 05 Bursary' },
  { key: 'otherBursaryOrScholarship', label: 'Other Bursary or Scholarship Payments' }
] as const;

export type GenderOption = (typeof GENDER_OPTIONS)[number];
export type EthnicityOption = (typeof ETHNICITY_OPTIONS)[number];
export type ReligionOption = (typeof RELIGION_OPTIONS)[number];
export type AddressTypeOption = (typeof ADDRESS_TYPE_OPTIONS)[number];
export type TravelModeOption = (typeof TRAVEL_MODE_OPTIONS)[number];
export type GuardianTitleOption = (typeof GUARDIAN_TITLE_OPTIONS)[number];
export type GuardianRelationshipOption = (typeof GUARDIAN_RELATIONSHIP_OPTIONS)[number];
export type HouseholdIncomeOption = (typeof HOUSEHOLD_INCOME_OPTIONS)[number];

export interface StudentIdentitySection {
  schoolName: FieldValueWithMeta<string>;
  censusSchoolNumber: FieldValueWithMeta<string>;
  fullName: FieldValueWithMeta<string>;
  firstName: FieldValueWithMeta<string>;
  middleName: FieldValueWithMeta<string>;
  lastName: FieldValueWithMeta<string>;
  nameWithInitials: FieldValueWithMeta<string>;
  previousFullName: FieldValueWithMeta<string>;
  dateOfBirth: FieldValueWithMeta<string>;
  gender: FieldValueWithMeta<GenderOption>;
  ethnicity: FieldValueWithMeta<EthnicityOption>;
  ethnicityOther: FieldValueWithMeta<string>;
  religion: FieldValueWithMeta<ReligionOption>;
  religionOther: FieldValueWithMeta<string>;
  nicNumber: FieldValueWithMeta<string>;
  admissionNumber: FieldValueWithMeta<string>;
  dateOfAdmission: FieldValueWithMeta<string>;
  grade: FieldValueWithMeta<string>;
  academicYear: FieldValueWithMeta<string>;
  birthCertificateAvailable: FieldValueWithMeta<boolean>;
  birthCertificateNumber: FieldValueWithMeta<string>;
  ageEstimationCertificateNumber: FieldValueWithMeta<string>;
  birthProvince: FieldValueWithMeta<string>;
  birthDistrict: FieldValueWithMeta<string>;
  birthDivisionalSecretariat: FieldValueWithMeta<string>;
}

export interface ContactsAddressSection {
  addressType: FieldValueWithMeta<AddressTypeOption>;
  addressTypeOther: FieldValueWithMeta<string>;
  addressLine1: FieldValueWithMeta<string>;
  addressLine2: FieldValueWithMeta<string>;
  residenceSince: FieldValueWithMeta<string>;
  postalCode: FieldValueWithMeta<string>;
  province: FieldValueWithMeta<string>;
  district: FieldValueWithMeta<string>;
  cityOrTown: FieldValueWithMeta<string>;
  divisionalSecretariat: FieldValueWithMeta<string>;
  gramaNiladhariDivision: FieldValueWithMeta<string>;
  gnNumberAndName: FieldValueWithMeta<string>;
  studentEmail: FieldValueWithMeta<string>;
  studentMobileNumber: FieldValueWithMeta<string>;
  homeTelephoneNumber: FieldValueWithMeta<string>;
  modeOfTravel: FieldValueWithMeta<TravelModeOption>;
  modeOfTravelOther: FieldValueWithMeta<string>;
  distanceToSchoolKm: FieldValueWithMeta<string>;
}

export interface GuardianRecord {
  title: FieldValueWithMeta<GuardianTitleOption>;
  titleOther: FieldValueWithMeta<string>;
  fullName: FieldValueWithMeta<string>;
  relationshipToStudent: FieldValueWithMeta<GuardianRelationshipOption>;
  relationshipOther: FieldValueWithMeta<string>;
  nicOrIdNumber: FieldValueWithMeta<string>;
  contactNumber: FieldValueWithMeta<string>;
  email: FieldValueWithMeta<string>;
  addressSameAsStudent: FieldValueWithMeta<boolean>;
  addressLine1: FieldValueWithMeta<string>;
  addressLine2: FieldValueWithMeta<string>;
  occupation: FieldValueWithMeta<string>;
  isPrimaryGuardian: FieldValueWithMeta<boolean>;
  isLegalGuardian: FieldValueWithMeta<boolean>;
}

export interface SiblingRecord {
  number: number;
  fullName: FieldValueWithMeta<string>;
  dateOfBirth: FieldValueWithMeta<string>;
  grade: FieldValueWithMeta<string>;
  schoolCurrentlyAttending: FieldValueWithMeta<string>;
  admissionNumber: FieldValueWithMeta<string>;
}

export interface GuardiansAndSiblingsSection {
  guardian1: GuardianRecord;
  guardian2: GuardianRecord;
  siblingsAvailable: FieldValueWithMeta<boolean>;
  siblings: SiblingRecord[];
}

export interface SpecialNeedsSection {
  hasSpecialEducationalNeeds: FieldValueWithMeta<boolean>;
  conditionOrSupportDetails: FieldValueWithMeta<string>;
}

export interface SocioeconomicSection {
  householdIncomeStatus: FieldValueWithMeta<HouseholdIncomeOption>;
  householdSize: FieldValueWithMeta<string>;
  schoolMealProgramme: FieldValueWithMeta<boolean>;
  studentShoesProgramme: FieldValueWithMeta<boolean>;
  studentStationeryProgramme: FieldValueWithMeta<boolean>;
  sanitaryNapkinProgramme: FieldValueWithMeta<boolean>;
  grade05Bursary: FieldValueWithMeta<boolean>;
  otherBursaryOrScholarship: FieldValueWithMeta<boolean>;
}

export interface SourceAuditSignOff {
  parentOrGuardianName: FieldValueWithMeta<string>;
  signaturePresent: FieldValueWithMeta<boolean>;
  signedDate: FieldValueWithMeta<string>;
  checkedBy: FieldValueWithMeta<string>;
  enteredBy: FieldValueWithMeta<string>;
  enteredDate: FieldValueWithMeta<string>;
  principalSignaturePresent: FieldValueWithMeta<boolean>;
}

export interface StudentAdmissionForm {
  identity: StudentIdentitySection;
  contacts: ContactsAddressSection;
  guardiansAndSiblings: GuardiansAndSiblingsSection;
  specialNeeds: SpecialNeedsSection;
  socioeconomic: SocioeconomicSection;
  sourceAudit: SourceAuditSignOff;
}

export interface StudentRecord {
  id: string;
  batchId: string | null;
  processingStatus: ProcessingStatus;
  sectionStatuses: Record<SectionId, SectionStatus>;
  pages: ScannedPage[];
  form: StudentAdmissionForm;
  isDevFixture?: boolean;
  createdAt: string;
  updatedAt: string;
}

export function createEmptyField<T = string>(
  initialValue: T | null = null,
  confidence: ConfidenceLevel = initialValue === null ? 'unrecognised' : 'high'
): FieldValueWithMeta<T> {
  return {
    ocrRawValue: null,
    extractedValue: initialValue,
    userCorrectedValue: null,
    confidence,
    confidenceScore: null,
    needsReview: initialValue === null
  };
}

export function createEmptyGuardian(): GuardianRecord {
  return {
    title: createEmptyField<GuardianTitleOption>(),
    titleOther: createEmptyField<string>(),
    fullName: createEmptyField<string>(),
    relationshipToStudent: createEmptyField<GuardianRelationshipOption>(),
    relationshipOther: createEmptyField<string>(),
    nicOrIdNumber: createEmptyField<string>(),
    contactNumber: createEmptyField<string>(),
    email: createEmptyField<string>(),
    addressSameAsStudent: createEmptyField<boolean>(true, 'high'),
    addressLine1: createEmptyField<string>(),
    addressLine2: createEmptyField<string>(),
    occupation: createEmptyField<string>(),
    isPrimaryGuardian: createEmptyField<boolean>(false, 'high'),
    isLegalGuardian: createEmptyField<boolean>(false, 'high')
  };
}

export function createEmptySibling(number: number): SiblingRecord {
  return {
    number,
    fullName: createEmptyField<string>(),
    dateOfBirth: createEmptyField<string>(),
    grade: createEmptyField<string>(),
    schoolCurrentlyAttending: createEmptyField<string>(),
    admissionNumber: createEmptyField<string>()
  };
}

export function createEmptyStudentAdmissionForm(): StudentAdmissionForm {
  return {
    identity: {
      schoolName: createEmptyField<string>(),
      censusSchoolNumber: createEmptyField<string>(),
      fullName: createEmptyField<string>(),
      firstName: createEmptyField<string>(),
      middleName: createEmptyField<string>(),
      lastName: createEmptyField<string>(),
      nameWithInitials: createEmptyField<string>(),
      previousFullName: createEmptyField<string>(),
      dateOfBirth: createEmptyField<string>(),
      gender: createEmptyField<GenderOption>(),
      ethnicity: createEmptyField<EthnicityOption>(),
      ethnicityOther: createEmptyField<string>(),
      religion: createEmptyField<ReligionOption>(),
      religionOther: createEmptyField<string>(),
      nicNumber: createEmptyField<string>(),
      admissionNumber: createEmptyField<string>(),
      dateOfAdmission: createEmptyField<string>(),
      grade: createEmptyField<string>(),
      academicYear: createEmptyField<string>(),
      birthCertificateAvailable: createEmptyField<boolean>(null, 'unrecognised'),
      birthCertificateNumber: createEmptyField<string>(),
      ageEstimationCertificateNumber: createEmptyField<string>(),
      birthProvince: createEmptyField<string>(),
      birthDistrict: createEmptyField<string>(),
      birthDivisionalSecretariat: createEmptyField<string>()
    },
    contacts: {
      addressType: createEmptyField<AddressTypeOption>('Residence', 'high'),
      addressTypeOther: createEmptyField<string>(),
      addressLine1: createEmptyField<string>(),
      addressLine2: createEmptyField<string>(),
      residenceSince: createEmptyField<string>(),
      postalCode: createEmptyField<string>(),
      province: createEmptyField<string>(),
      district: createEmptyField<string>(),
      cityOrTown: createEmptyField<string>(),
      divisionalSecretariat: createEmptyField<string>(),
      gramaNiladhariDivision: createEmptyField<string>(),
      gnNumberAndName: createEmptyField<string>(),
      studentEmail: createEmptyField<string>(),
      studentMobileNumber: createEmptyField<string>(),
      homeTelephoneNumber: createEmptyField<string>(),
      modeOfTravel: createEmptyField<TravelModeOption>(),
      modeOfTravelOther: createEmptyField<string>(),
      distanceToSchoolKm: createEmptyField<string>()
    },
    guardiansAndSiblings: {
      guardian1: createEmptyGuardian(),
      guardian2: createEmptyGuardian(),
      siblingsAvailable: createEmptyField<boolean>(false, 'high'),
      siblings: []
    },
    specialNeeds: {
      hasSpecialEducationalNeeds: createEmptyField<boolean>(false, 'high'),
      conditionOrSupportDetails: createEmptyField<string>()
    },
    socioeconomic: {
      householdIncomeStatus: createEmptyField<HouseholdIncomeOption>(),
      householdSize: createEmptyField<string>(),
      schoolMealProgramme: createEmptyField<boolean>(false, 'high'),
      studentShoesProgramme: createEmptyField<boolean>(false, 'high'),
      studentStationeryProgramme: createEmptyField<boolean>(false, 'high'),
      sanitaryNapkinProgramme: createEmptyField<boolean>(false, 'high'),
      grade05Bursary: createEmptyField<boolean>(false, 'high'),
      otherBursaryOrScholarship: createEmptyField<boolean>(false, 'high')
    },
    sourceAudit: {
      parentOrGuardianName: createEmptyField<string>(),
      signaturePresent: createEmptyField<boolean>(false, 'high'),
      signedDate: createEmptyField<string>(),
      checkedBy: createEmptyField<string>(),
      enteredBy: createEmptyField<string>(),
      enteredDate: createEmptyField<string>(),
      principalSignaturePresent: createEmptyField<boolean>(false, 'high')
    }
  };
}

export function getFieldValue<T>(field: FieldValueWithMeta<T>): T | null {
  if (field.userCorrectedValue !== null && field.userCorrectedValue !== undefined) {
    return field.userCorrectedValue;
  }
  return field.extractedValue;
}

export function deriveStudentSummary(record: StudentRecord): StudentRecordSummary {
  const fullName = getFieldValue(record.form.identity.fullName);
  const nameWithInitials = getFieldValue(record.form.identity.nameWithInitials);
  const displayName =
    (fullName && fullName.trim()) ||
    (nameWithInitials && nameWithInitials.trim()) ||
    `Student ${record.id.slice(-6)}`;

  return {
    id: record.id,
    batchId: record.batchId,
    displayName,
    admissionNumber: getFieldValue(record.form.identity.admissionNumber),
    grade: getFieldValue(record.form.identity.grade),
    academicYear: getFieldValue(record.form.identity.academicYear),
    processingStatus: record.processingStatus,
    sectionStatuses: record.sectionStatuses,
    pageCount: record.pages.length,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export function fieldMetaSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  return z.object({
    ocrRawValue: z.string().nullable(),
    extractedValue: valueSchema.nullable(),
    userCorrectedValue: valueSchema.nullable(),
    confidence: z.enum(['high', 'needs_review', 'unrecognised']),
    confidenceScore: z.number().min(0).max(1).nullable(),
    needsReview: z.boolean(),
    sourcePage: z.number().int().positive().optional(),
    notes: z.string().optional()
  });
}

const strField = fieldMetaSchema(z.string());
const boolField = fieldMetaSchema(z.boolean());

const guardianSchema = z.object({
  title: fieldMetaSchema(z.enum(GUARDIAN_TITLE_OPTIONS)),
  titleOther: strField,
  fullName: strField,
  relationshipToStudent: fieldMetaSchema(z.enum(GUARDIAN_RELATIONSHIP_OPTIONS)),
  relationshipOther: strField,
  nicOrIdNumber: strField,
  contactNumber: strField,
  email: strField,
  addressSameAsStudent: boolField,
  addressLine1: strField,
  addressLine2: strField,
  occupation: strField,
  isPrimaryGuardian: boolField,
  isLegalGuardian: boolField
});

const siblingSchema = z.object({
  number: z.number().int().min(1).max(4),
  fullName: strField,
  dateOfBirth: strField,
  grade: strField,
  schoolCurrentlyAttending: strField,
  admissionNumber: strField
});

export const studentAdmissionFormSchema = z.object({
  identity: z.object({
    schoolName: strField,
    censusSchoolNumber: strField,
    fullName: strField,
    firstName: strField,
    middleName: strField,
    lastName: strField,
    nameWithInitials: strField,
    previousFullName: strField,
    dateOfBirth: strField,
    gender: fieldMetaSchema(z.enum(GENDER_OPTIONS)),
    ethnicity: fieldMetaSchema(z.enum(ETHNICITY_OPTIONS)),
    ethnicityOther: strField,
    religion: fieldMetaSchema(z.enum(RELIGION_OPTIONS)),
    religionOther: strField,
    nicNumber: strField,
    admissionNumber: strField,
    dateOfAdmission: strField,
    grade: strField,
    academicYear: strField,
    birthCertificateAvailable: boolField,
    birthCertificateNumber: strField,
    ageEstimationCertificateNumber: strField,
    birthProvince: strField,
    birthDistrict: strField,
    birthDivisionalSecretariat: strField
  }),
  contacts: z.object({
    addressType: fieldMetaSchema(z.enum(ADDRESS_TYPE_OPTIONS)),
    addressTypeOther: strField,
    addressLine1: strField,
    addressLine2: strField,
    residenceSince: strField,
    postalCode: strField,
    province: strField,
    district: strField,
    cityOrTown: strField,
    divisionalSecretariat: strField,
    gramaNiladhariDivision: strField,
    gnNumberAndName: strField,
    studentEmail: strField,
    studentMobileNumber: strField,
    homeTelephoneNumber: strField,
    modeOfTravel: fieldMetaSchema(z.enum(TRAVEL_MODE_OPTIONS)),
    modeOfTravelOther: strField,
    distanceToSchoolKm: strField
  }),
  guardiansAndSiblings: z.object({
    guardian1: guardianSchema,
    guardian2: guardianSchema,
    siblingsAvailable: boolField,
    siblings: z.array(siblingSchema).max(4)
  }),
  specialNeeds: z.object({
    hasSpecialEducationalNeeds: boolField,
    conditionOrSupportDetails: strField
  }),
  socioeconomic: z.object({
    householdIncomeStatus: fieldMetaSchema(z.enum(HOUSEHOLD_INCOME_OPTIONS)),
    householdSize: strField,
    schoolMealProgramme: boolField,
    studentShoesProgramme: boolField,
    studentStationeryProgramme: boolField,
    sanitaryNapkinProgramme: boolField,
    grade05Bursary: boolField,
    otherBursaryOrScholarship: boolField
  }),
  sourceAudit: z.object({
    parentOrGuardianName: strField,
    signaturePresent: boolField,
    signedDate: strField,
    checkedBy: strField,
    enteredBy: strField,
    enteredDate: strField,
    principalSignaturePresent: boolField
  })
});

export const studentRecordSchema = z.object({
  id: z.string().min(1),
  batchId: z.string().nullable(),
  processingStatus: z.enum([
    'captured',
    'pending_ocr',
    'ocr_processing',
    'awaiting_review',
    'verified',
    'partially_applied',
    'completed',
    'error'
  ]),
  sectionStatuses: z.object({
    identity: z.enum(['not_started', 'awaiting_review', 'ready_to_apply', 'applying', 'applied', 'needs_attention']),
    contacts: z.enum(['not_started', 'awaiting_review', 'ready_to_apply', 'applying', 'applied', 'needs_attention']),
    guardians_siblings: z.enum(['not_started', 'awaiting_review', 'ready_to_apply', 'applying', 'applied', 'needs_attention']),
    special_needs: z.enum(['not_started', 'awaiting_review', 'ready_to_apply', 'applying', 'applied', 'needs_attention']),
    socioeconomic: z.enum(['not_started', 'awaiting_review', 'ready_to_apply', 'applying', 'applied', 'needs_attention'])
  }),
  pages: z.array(
    z.object({
      id: z.string().min(1),
      studentId: z.string().min(1),
      pageNumber: z.number().int().positive(),
      mimeType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      width: z.number().optional(),
      height: z.number().optional(),
      blurScore: z.number().optional(),
      capturedAt: z.string(),
      storageKey: z.string(),
      previewDataUrl: z.string().optional()
    })
  ),
  form: studentAdmissionFormSchema,
  isDevFixture: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
