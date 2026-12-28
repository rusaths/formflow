import { z } from 'zod';
import {
  getFieldValue,
  type GuardianRecord,
  type StudentAdmissionForm
} from '@formflow/form-schema';
import type { SectionId } from '@formflow/shared-types';

/**
 * Sri Lankan NIC supports legacy 9-digit + V/X format and modern 12-digit format.
 */
export const sriLankanNicSchema = z
  .string()
  .trim()
  .regex(
    /^(\d{9}[VvXx]|\d{12})$/,
    'Invalid Sri Lankan NIC format (expected 9 digits + V/X or 12 digits)'
  );

/**
 * Sri Lankan phone numbers commonly use 0XX-XXXXXXX or +94XXXXXXXXX.
 */
export const sriLankanPhoneSchema = z
  .string()
  .trim()
  .regex(/^(?:\+94|0)\d{9}$/, 'Invalid Sri Lankan telephone number');

export const isoDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected ISO date YYYY-MM-DD');

export interface ValidationIssue {
  sectionId: SectionId;
  fieldPath: string;
  label: string;
  message: string;
  severity: 'error' | 'warning';
}

export function normalizeSriLankanPhone(input: string): string {
  const digitsOnly = input.replace(/[^\d+]/g, '');
  if (digitsOnly.startsWith('+94') && digitsOnly.length === 12) {
    return digitsOnly;
  }
  if (digitsOnly.startsWith('94') && digitsOnly.length === 11) {
    return `+${digitsOnly}`;
  }
  if (digitsOnly.startsWith('0') && digitsOnly.length === 10) {
    return digitsOnly;
  }
  return input.trim();
}

export function isValidSriLankanNic(value: string): boolean {
  return sriLankanNicSchema.safeParse(value).success;
}

export function normalizeDateToIso(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const ddmmyyyy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    return `${yyyy}-${mm!.padStart(2, '0')}-${dd!.padStart(2, '0')}`;
  }
  return trimmed;
}

function isBlank(val: string | null | undefined): boolean {
  return !val || val.trim().length === 0;
}

function hasAnyGuardianContent(guardian: GuardianRecord): boolean {
  return Boolean(
    getFieldValue(guardian.fullName)?.trim() ||
      getFieldValue(guardian.nicOrIdNumber)?.trim() ||
      getFieldValue(guardian.contactNumber)?.trim()
  );
}

export function validateStudentSection(
  form: StudentAdmissionForm,
  sectionId: SectionId
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (sectionId === 'identity') {
    const id = form.identity;
    const req: Array<[string, string, string | null]> = [
      ['identity.fullName', 'Full Name', getFieldValue(id.fullName)],
      ['identity.firstName', 'First Name', getFieldValue(id.firstName)],
      ['identity.nameWithInitials', 'Name with Initials', getFieldValue(id.nameWithInitials)],
      ['identity.dateOfBirth', 'Date of Birth', getFieldValue(id.dateOfBirth)],
      ['identity.gender', 'Gender', getFieldValue(id.gender)],
      ['identity.religion', 'Religion', getFieldValue(id.religion)],
      ['identity.admissionNumber', 'Admission No.', getFieldValue(id.admissionNumber)],
      ['identity.dateOfAdmission', 'Date of Admission', getFieldValue(id.dateOfAdmission)],
      ['identity.grade', 'Grade', getFieldValue(id.grade)],
      ['identity.academicYear', 'Academic Year', getFieldValue(id.academicYear)],
      ['identity.birthProvince', 'Birth Province', getFieldValue(id.birthProvince)],
      ['identity.birthDistrict', 'Birth District', getFieldValue(id.birthDistrict)],
      [
        'identity.birthDivisionalSecretariat',
        'Birth Divisional Secretariat',
        getFieldValue(id.birthDivisionalSecretariat)
      ]
    ];

    for (const [fieldPath, label, value] of req) {
      if (isBlank(value)) {
        issues.push({ sectionId, fieldPath, label, message: `${label} is required`, severity: 'error' });
      }
    }

    const bcAvailable = getFieldValue(id.birthCertificateAvailable);
    if (bcAvailable === null) {
      issues.push({
        sectionId,
        fieldPath: 'identity.birthCertificateAvailable',
        label: 'Birth Certificate Available?',
        message: 'Select Yes or No for Birth Certificate availability',
        severity: 'error'
      });
    } else if (bcAvailable && isBlank(getFieldValue(id.birthCertificateNumber))) {
      issues.push({
        sectionId,
        fieldPath: 'identity.birthCertificateNumber',
        label: 'Birth Certificate Number',
        message: 'Birth Certificate Number is required when certificate is available',
        severity: 'error'
      });
    } else if (!bcAvailable && isBlank(getFieldValue(id.ageEstimationCertificateNumber))) {
      issues.push({
        sectionId,
        fieldPath: 'identity.ageEstimationCertificateNumber',
        label: 'Age Estimation Certificate No.',
        message: 'Age Estimation Certificate No. is required when no birth certificate is available',
        severity: 'warning'
      });
    }

    const nic = getFieldValue(id.nicNumber);
    if (!isBlank(nic) && !isValidSriLankanNic(nic!)) {
      issues.push({
        sectionId,
        fieldPath: 'identity.nicNumber',
        label: 'NIC Number',
        message: 'Invalid Sri Lankan NIC format',
        severity: 'warning'
      });
    }
  }

  if (sectionId === 'contacts') {
    const c = form.contacts;
    const req: Array<[string, string, string | null]> = [
      ['contacts.addressType', 'Address Type', getFieldValue(c.addressType)],
      ['contacts.addressLine1', 'Address Line 1', getFieldValue(c.addressLine1)],
      ['contacts.residenceSince', 'Residence Since', getFieldValue(c.residenceSince)],
      ['contacts.postalCode', 'Postal Code', getFieldValue(c.postalCode)],
      ['contacts.province', 'Province', getFieldValue(c.province)],
      ['contacts.district', 'District', getFieldValue(c.district)],
      ['contacts.cityOrTown', 'City / Town', getFieldValue(c.cityOrTown)],
      ['contacts.divisionalSecretariat', 'DS Division', getFieldValue(c.divisionalSecretariat)],
      ['contacts.gramaNiladhariDivision', 'Grama Niladari Division', getFieldValue(c.gramaNiladhariDivision)],
      ['contacts.studentMobileNumber', 'Student Mobile Number', getFieldValue(c.studentMobileNumber)],
      ['contacts.modeOfTravel', 'Mode of Travel to School', getFieldValue(c.modeOfTravel)],
      ['contacts.distanceToSchoolKm', 'Distance to School (km)', getFieldValue(c.distanceToSchoolKm)]
    ];

    for (const [fieldPath, label, value] of req) {
      if (isBlank(value)) {
        issues.push({ sectionId, fieldPath, label, message: `${label} is required`, severity: 'error' });
      }
    }

    const mobile = getFieldValue(c.studentMobileNumber);
    if (!isBlank(mobile) && !sriLankanPhoneSchema.safeParse(normalizeSriLankanPhone(mobile!)).success) {
      issues.push({
        sectionId,
        fieldPath: 'contacts.studentMobileNumber',
        label: 'Student Mobile Number',
        message: 'Expected Sri Lankan mobile format (07XXXXXXXX or +947XXXXXXXX)',
        severity: 'warning'
      });
    }
  }

  if (sectionId === 'guardians_siblings') {
    const gs = form.guardiansAndSiblings;
    const g1 = gs.guardian1;
    const g2 = gs.guardian2;

    const checkGuardian = (g: GuardianRecord, prefix: 'guardian1' | 'guardian2', required: boolean) => {
      if (!required && !hasAnyGuardianContent(g)) return;
      const fields: Array<[string, string, string | null]> = [
        [`guardiansAndSiblings.${prefix}.title`, `${prefix} Title`, getFieldValue(g.title)],
        [`guardiansAndSiblings.${prefix}.fullName`, `${prefix} Full Name`, getFieldValue(g.fullName)],
        [
          `guardiansAndSiblings.${prefix}.relationshipToStudent`,
          `${prefix} Relationship`,
          getFieldValue(g.relationshipToStudent)
        ],
        [`guardiansAndSiblings.${prefix}.nicOrIdNumber`, `${prefix} NIC / ID`, getFieldValue(g.nicOrIdNumber)],
        [`guardiansAndSiblings.${prefix}.contactNumber`, `${prefix} Contact Number`, getFieldValue(g.contactNumber)],
        [`guardiansAndSiblings.${prefix}.occupation`, `${prefix} Occupation`, getFieldValue(g.occupation)]
      ];
      for (const [fieldPath, label, val] of fields) {
        if (isBlank(val)) {
          issues.push({ sectionId, fieldPath, label, message: `${label} is required`, severity: 'error' });
        }
      }
      if (getFieldValue(g.addressSameAsStudent) === false && isBlank(getFieldValue(g.addressLine1))) {
        issues.push({
          sectionId,
          fieldPath: `guardiansAndSiblings.${prefix}.addressLine1`,
          label: `${prefix} Address Line 1`,
          message: 'Guardian address is required when different from student address',
          severity: 'error'
        });
      }
    };

    checkGuardian(g1, 'guardian1', true);
    checkGuardian(g2, 'guardian2', false);

    const g1Primary = Boolean(getFieldValue(g1.isPrimaryGuardian));
    const g2Primary = Boolean(getFieldValue(g2.isPrimaryGuardian));
    if (hasAnyGuardianContent(g1) && g1Primary === g2Primary) {
      issues.push({
        sectionId,
        fieldPath: 'guardiansAndSiblings.guardian1.isPrimaryGuardian',
        label: 'Primary Guardian Role',
        message: 'Select exactly one primary guardian (Guardian 1 or Guardian 2)',
        severity: 'error'
      });
    }
  }

  if (sectionId === 'special_needs') {
    const sn = form.specialNeeds;
    const hasNeeds = getFieldValue(sn.hasSpecialEducationalNeeds);
    if (hasNeeds === null) {
      issues.push({
        sectionId,
        fieldPath: 'specialNeeds.hasSpecialEducationalNeeds',
        label: 'Has Special Educational Needs?',
        message: 'Select Yes or No',
        severity: 'error'
      });
    } else if (hasNeeds && isBlank(getFieldValue(sn.conditionOrSupportDetails))) {
      issues.push({
        sectionId,
        fieldPath: 'specialNeeds.conditionOrSupportDetails',
        label: 'Disability / Condition / Support Needed',
        message: 'Provide condition/support details when Special Educational Needs is Yes',
        severity: 'error'
      });
    }
  }

  if (sectionId === 'socioeconomic') {
    const se = form.socioeconomic;
    if (isBlank(getFieldValue(se.householdIncomeStatus))) {
      issues.push({
        sectionId,
        fieldPath: 'socioeconomic.householdIncomeStatus',
        label: 'Household Income Status',
        message: 'Household Income Status is required',
        severity: 'error'
      });
    }
    if (isBlank(getFieldValue(se.householdSize))) {
      issues.push({
        sectionId,
        fieldPath: 'socioeconomic.householdSize',
        label: 'Household Size',
        message: 'Household Size is required',
        severity: 'error'
      });
    }
  }

  return issues;
}

export function validateStudentRecord(form: StudentAdmissionForm): ValidationIssue[] {
  const sections: SectionId[] = [
    'identity',
    'contacts',
    'guardians_siblings',
    'special_needs',
    'socioeconomic'
  ];
  return sections.flatMap((sec) => validateStudentSection(form, sec));
}
