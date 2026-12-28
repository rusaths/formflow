import type { SectionId } from '@formflow/shared-types';

export const AUTHORIZED_EMIS_ORIGIN = 'https://sis.emis.moe.gov.lk';
export const AUTHORIZED_EMIS_HOST = 'sis.emis.moe.gov.lk';

export type EmisControlType =
  | 'text'
  | 'textarea'
  | 'date'
  | 'select'
  | 'custom_dropdown'
  | 'radio'
  | 'checkbox';

export interface FieldMappingSpec {
  fieldKey: string;
  sectionId: SectionId;
  label: string;
  controlType: EmisControlType;
  labelHints: string[];
  required?: boolean;
  dependsOn?: string;
}

export interface DependentDropdownChain {
  id: string;
  sectionId: SectionId;
  steps: string[];
}

export const DEPENDENT_DROPDOWN_CHAINS: readonly DependentDropdownChain[] = [
  {
    id: 'birth_location',
    sectionId: 'identity',
    steps: ['birthProvince', 'birthDistrict', 'birthDivisionalSecretariat']
  },
  {
    id: 'residential_location',
    sectionId: 'contacts',
    steps: ['province', 'district', 'divisionalSecretariat', 'gramaNiladhariDivision']
  }
] as const;

export const EMIS_FIELD_SPECS: readonly FieldMappingSpec[] = [
  // ---- Section 1: Student Identity ----
  { fieldKey: 'fullName', sectionId: 'identity', label: 'Full Name', controlType: 'text', required: true, labelHints: ['full name', 'name in full', 'student full name'] },
  { fieldKey: 'firstName', sectionId: 'identity', label: 'First Name', controlType: 'text', required: true, labelHints: ['first name', 'given name'] },
  { fieldKey: 'middleName', sectionId: 'identity', label: 'Middle Name', controlType: 'text', labelHints: ['middle name'] },
  { fieldKey: 'lastName', sectionId: 'identity', label: 'Last Name / Surname', controlType: 'text', labelHints: ['last name', 'surname'] },
  { fieldKey: 'nameWithInitials', sectionId: 'identity', label: 'Name with Initials', controlType: 'text', required: true, labelHints: ['name with initials', 'initials'] },
  { fieldKey: 'previousFullName', sectionId: 'identity', label: 'Previous Full Name', controlType: 'text', labelHints: ['previous full name', 'previous name'] },
  { fieldKey: 'dateOfBirth', sectionId: 'identity', label: 'Date of Birth', controlType: 'date', required: true, labelHints: ['date of birth', 'dob', 'birth date'] },
  { fieldKey: 'gender', sectionId: 'identity', label: 'Gender', controlType: 'radio', required: true, labelHints: ['gender', 'sex'] },
  { fieldKey: 'ethnicity', sectionId: 'identity', label: 'Ethnicity', controlType: 'select', labelHints: ['ethnicity', 'race', 'nationality'] },
  { fieldKey: 'religion', sectionId: 'identity', label: 'Religion', controlType: 'select', required: true, labelHints: ['religion'] },
  { fieldKey: 'nicNumber', sectionId: 'identity', label: 'NIC Number', controlType: 'text', labelHints: ['nic number', 'national identity', 'student nic'] },
  { fieldKey: 'admissionNumber', sectionId: 'identity', label: 'Admission Number', controlType: 'text', required: true, labelHints: ['admission no', 'admission number'] },
  { fieldKey: 'dateOfAdmission', sectionId: 'identity', label: 'Date of Admission', controlType: 'date', required: true, labelHints: ['date of admission', 'admission date'] },
  { fieldKey: 'grade', sectionId: 'identity', label: 'Grade', controlType: 'select', required: true, labelHints: ['grade', 'class', 'admission grade'] },
  { fieldKey: 'academicYear', sectionId: 'identity', label: 'Academic Year', controlType: 'select', required: true, labelHints: ['academic year', 'year'] },
  { fieldKey: 'birthCertificateAvailable', sectionId: 'identity', label: 'Birth Certificate Available', controlType: 'radio', required: true, labelHints: ['birth certificate available', 'has birth certificate'] },
  { fieldKey: 'birthCertificateNumber', sectionId: 'identity', label: 'Birth Certificate Number', controlType: 'text', labelHints: ['birth certificate no', 'birth certificate number', 'bc number'] },
  { fieldKey: 'ageEstimationCertificateNumber', sectionId: 'identity', label: 'Age Estimation Certificate No.', controlType: 'text', labelHints: ['age estimation', 'age certificate'] },
  { fieldKey: 'birthProvince', sectionId: 'identity', label: 'Birth Province', controlType: 'select', required: true, labelHints: ['birth province', 'province of birth'] },
  { fieldKey: 'birthDistrict', sectionId: 'identity', label: 'Birth District', controlType: 'select', required: true, dependsOn: 'birthProvince', labelHints: ['birth district', 'district of birth'] },
  { fieldKey: 'birthDivisionalSecretariat', sectionId: 'identity', label: 'Birth Divisional Secretariat', controlType: 'select', required: true, dependsOn: 'birthDistrict', labelHints: ['birth divisional secretariat', 'birth ds division', 'ds division of birth'] },

  // ---- Section 2: Contacts & Address ----
  { fieldKey: 'addressType', sectionId: 'contacts', label: 'Address Type', controlType: 'radio', required: true, labelHints: ['address type'] },
  { fieldKey: 'addressLine1', sectionId: 'contacts', label: 'Address Line 1', controlType: 'text', required: true, labelHints: ['address line 1', 'permanent address', 'street'] },
  { fieldKey: 'addressLine2', sectionId: 'contacts', label: 'Address Line 2', controlType: 'text', labelHints: ['address line 2'] },
  { fieldKey: 'residenceSince', sectionId: 'contacts', label: 'Residence Since', controlType: 'date', required: true, labelHints: ['residence since', 'residing since'] },
  { fieldKey: 'postalCode', sectionId: 'contacts', label: 'Postal Code', controlType: 'text', required: true, labelHints: ['postal code', 'zip code'] },
  { fieldKey: 'province', sectionId: 'contacts', label: 'Province', controlType: 'select', required: true, labelHints: ['province'] },
  { fieldKey: 'district', sectionId: 'contacts', label: 'District', controlType: 'select', required: true, dependsOn: 'province', labelHints: ['district'] },
  { fieldKey: 'cityOrTown', sectionId: 'contacts', label: 'City / Town', controlType: 'text', required: true, labelHints: ['city', 'town', 'city / town'] },
  { fieldKey: 'divisionalSecretariat', sectionId: 'contacts', label: 'Divisional Secretariat', controlType: 'select', required: true, dependsOn: 'district', labelHints: ['ds division', 'divisional secretariat'] },
  { fieldKey: 'gramaNiladhariDivision', sectionId: 'contacts', label: 'Grama Niladhari Division', controlType: 'select', required: true, dependsOn: 'divisionalSecretariat', labelHints: ['grama niladhari', 'grama niladari', 'gn division'] },
  { fieldKey: 'studentEmail', sectionId: 'contacts', label: 'Student Email', controlType: 'text', labelHints: ['student email', 'email address', 'email'] },
  { fieldKey: 'studentMobileNumber', sectionId: 'contacts', label: 'Student Mobile Number', controlType: 'text', required: true, labelHints: ['student mobile', 'mobile number', 'mobile no'] },
  { fieldKey: 'homeTelephoneNumber', sectionId: 'contacts', label: 'Home Telephone Number', controlType: 'text', labelHints: ['home telephone', 'telephone number', 'landline'] },
  { fieldKey: 'modeOfTravel', sectionId: 'contacts', label: 'Mode of Travel to School', controlType: 'select', required: true, labelHints: ['mode of travel', 'transport mode', 'travel mode'] },
  { fieldKey: 'distanceToSchoolKm', sectionId: 'contacts', label: 'Distance to School (km)', controlType: 'text', required: true, labelHints: ['distance to school', 'distance (km)', 'distance'] },

  // ---- Section 3: Guardian & Siblings ----
  { fieldKey: 'guardian1.title', sectionId: 'guardians_siblings', label: 'Guardian 1 Title', controlType: 'select', required: true, labelHints: ['guardian 1 title', 'guardian title', 'title'] },
  { fieldKey: 'guardian1.fullName', sectionId: 'guardians_siblings', label: 'Guardian 1 Full Name', controlType: 'text', required: true, labelHints: ['guardian 1 full name', 'guardian 1 name', 'guardian full name', 'parent name'] },
  { fieldKey: 'guardian1.relationshipToStudent', sectionId: 'guardians_siblings', label: 'Guardian 1 Relationship', controlType: 'select', required: true, labelHints: ['relationship to student', 'relationship'] },
  { fieldKey: 'guardian1.nicOrIdNumber', sectionId: 'guardians_siblings', label: 'Guardian 1 NIC / ID', controlType: 'text', required: true, labelHints: ['guardian 1 nic', 'guardian nic', 'nic / id number', 'guardian id'] },
  { fieldKey: 'guardian1.contactNumber', sectionId: 'guardians_siblings', label: 'Guardian 1 Contact', controlType: 'text', required: true, labelHints: ['guardian contact', 'contact number', 'guardian phone'] },
  { fieldKey: 'guardian1.email', sectionId: 'guardians_siblings', label: 'Guardian 1 Email', controlType: 'text', labelHints: ['guardian email'] },
  { fieldKey: 'guardian1.occupation', sectionId: 'guardians_siblings', label: 'Guardian 1 Occupation', controlType: 'text', required: true, labelHints: ['guardian occupation', 'occupation'] },
  { fieldKey: 'guardian1.isPrimaryGuardian', sectionId: 'guardians_siblings', label: 'Guardian 1 Primary', controlType: 'checkbox', labelHints: ['primary guardian'] },
  { fieldKey: 'guardian1.isLegalGuardian', sectionId: 'guardians_siblings', label: 'Guardian 1 Legal', controlType: 'checkbox', labelHints: ['legal guardian'] },

  // ---- Section 4: Special Needs ----
  { fieldKey: 'hasSpecialEducationalNeeds', sectionId: 'special_needs', label: 'Has Special Educational Needs?', controlType: 'radio', required: true, labelHints: ['special educational needs', 'special needs', 'has disability'] },
  { fieldKey: 'conditionOrSupportDetails', sectionId: 'special_needs', label: 'Condition / Support Needed', controlType: 'textarea', labelHints: ['disability', 'condition', 'support needed', 'special needs details'] },

  // ---- Section 5: Socioeconomic ----
  { fieldKey: 'householdIncomeStatus', sectionId: 'socioeconomic', label: 'Household Income Status', controlType: 'select', required: true, labelHints: ['household income', 'income status', 'income level'] },
  { fieldKey: 'householdSize', sectionId: 'socioeconomic', label: 'Household Size', controlType: 'text', required: true, labelHints: ['household size', 'family members', 'number of family members'] },
  { fieldKey: 'schoolMealProgramme', sectionId: 'socioeconomic', label: 'School Meal Programme', controlType: 'checkbox', labelHints: ['school meal'] },
  { fieldKey: 'studentShoesProgramme', sectionId: 'socioeconomic', label: 'Student Shoes Programme', controlType: 'checkbox', labelHints: ['student shoes', 'shoes programme'] },
  { fieldKey: 'studentStationeryProgramme', sectionId: 'socioeconomic', label: 'Student Stationery Programme', controlType: 'checkbox', labelHints: ['student stationery', 'stationery programme'] },
  { fieldKey: 'sanitaryNapkinProgramme', sectionId: 'socioeconomic', label: 'Sanitary Napkin Programme', controlType: 'checkbox', labelHints: ['sanitary napkin'] },
  { fieldKey: 'grade05Bursary', sectionId: 'socioeconomic', label: 'Grade 05 Bursary', controlType: 'checkbox', labelHints: ['grade 05 bursary', 'grade 5 bursary'] },
  { fieldKey: 'otherBursaryOrScholarship', sectionId: 'socioeconomic', label: 'Other Bursary / Scholarship', controlType: 'checkbox', labelHints: ['other bursary', 'scholarship'] }
] as const;

export function getFieldSpecsForSection(sectionId: SectionId): FieldMappingSpec[] {
  return EMIS_FIELD_SPECS.filter((spec) => spec.sectionId === sectionId);
}

export function getDependentChainsForSection(sectionId: SectionId): DependentDropdownChain[] {
  return DEPENDENT_DROPDOWN_CHAINS.filter((chain) => chain.sectionId === sectionId);
}

export function isAuthorizedEmisUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === AUTHORIZED_EMIS_HOST;
  } catch {
    return false;
  }
}

/**
 * Safety guard ensuring FormFlow never clicks Save as Draft, Submit, Delete,
 * or any other state-mutating submission button automatically.
 */
export function isForbiddenSubmissionLabel(labelText: string): boolean {
  const lower = labelText.trim().toLowerCase();
  return /\b(submit|save as draft|approve|confirm submission|delete record|finalize|send for approval)\b/.test(
    lower
  );
}
