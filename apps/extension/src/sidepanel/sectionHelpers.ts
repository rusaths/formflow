import type { FieldValueWithMeta, SectionId } from '@formflow/shared-types';
import { getFieldValue, type StudentAdmissionForm } from '@formflow/form-schema';

export function getSectionFieldEntries(
  form: StudentAdmissionForm,
  sectionId: SectionId
): Record<string, FieldValueWithMeta<string | boolean>> {
  if (sectionId === 'identity') {
    const id = form.identity;
    return {
      fullName: id.fullName,
      firstName: id.firstName,
      middleName: id.middleName,
      lastName: id.lastName,
      nameWithInitials: id.nameWithInitials,
      previousFullName: id.previousFullName,
      dateOfBirth: id.dateOfBirth,
      gender: id.gender as FieldValueWithMeta<string | boolean>,
      ethnicity: id.ethnicity as FieldValueWithMeta<string | boolean>,
      religion: id.religion as FieldValueWithMeta<string | boolean>,
      nicNumber: id.nicNumber,
      admissionNumber: id.admissionNumber,
      dateOfAdmission: id.dateOfAdmission,
      grade: id.grade,
      academicYear: id.academicYear,
      birthCertificateAvailable: id.birthCertificateAvailable as FieldValueWithMeta<string | boolean>,
      birthCertificateNumber: id.birthCertificateNumber,
      ageEstimationCertificateNumber: id.ageEstimationCertificateNumber,
      birthProvince: id.birthProvince,
      birthDistrict: id.birthDistrict,
      birthDivisionalSecretariat: id.birthDivisionalSecretariat
    };
  }

  if (sectionId === 'contacts') {
    const c = form.contacts;
    return {
      addressType: c.addressType as FieldValueWithMeta<string | boolean>,
      addressLine1: c.addressLine1,
      addressLine2: c.addressLine2,
      residenceSince: c.residenceSince,
      postalCode: c.postalCode,
      province: c.province,
      district: c.district,
      cityOrTown: c.cityOrTown,
      divisionalSecretariat: c.divisionalSecretariat,
      gramaNiladhariDivision: c.gramaNiladhariDivision,
      studentEmail: c.studentEmail,
      studentMobileNumber: c.studentMobileNumber,
      homeTelephoneNumber: c.homeTelephoneNumber,
      modeOfTravel: c.modeOfTravel as FieldValueWithMeta<string | boolean>,
      distanceToSchoolKm: c.distanceToSchoolKm
    };
  }

  if (sectionId === 'guardians_siblings') {
    const g1 = form.guardiansAndSiblings.guardian1;
    return {
      'guardian1.title': g1.title as FieldValueWithMeta<string | boolean>,
      'guardian1.fullName': g1.fullName,
      'guardian1.relationshipToStudent': g1.relationshipToStudent as FieldValueWithMeta<string | boolean>,
      'guardian1.nicOrIdNumber': g1.nicOrIdNumber,
      'guardian1.contactNumber': g1.contactNumber,
      'guardian1.email': g1.email,
      'guardian1.occupation': g1.occupation,
      'guardian1.isPrimaryGuardian': g1.isPrimaryGuardian as FieldValueWithMeta<string | boolean>,
      'guardian1.isLegalGuardian': g1.isLegalGuardian as FieldValueWithMeta<string | boolean>
    };
  }

  if (sectionId === 'special_needs') {
    return {
      hasSpecialEducationalNeeds: form.specialNeeds
        .hasSpecialEducationalNeeds as FieldValueWithMeta<string | boolean>,
      conditionOrSupportDetails: form.specialNeeds.conditionOrSupportDetails
    };
  }

  const se = form.socioeconomic;
  return {
    householdIncomeStatus: se.householdIncomeStatus as FieldValueWithMeta<string | boolean>,
    householdSize: se.householdSize,
    schoolMealProgramme: se.schoolMealProgramme as FieldValueWithMeta<string | boolean>,
    studentShoesProgramme: se.studentShoesProgramme as FieldValueWithMeta<string | boolean>,
    studentStationeryProgramme: se.studentStationeryProgramme as FieldValueWithMeta<string | boolean>,
    sanitaryNapkinProgramme: se.sanitaryNapkinProgramme as FieldValueWithMeta<string | boolean>,
    grade05Bursary: se.grade05Bursary as FieldValueWithMeta<string | boolean>,
    otherBursaryOrScholarship: se.otherBursaryOrScholarship as FieldValueWithMeta<string | boolean>
  };
}

export function extractFlatSectionValues(
  form: StudentAdmissionForm,
  sectionId: SectionId
): Record<string, string | boolean | null> {
  const entries = getSectionFieldEntries(form, sectionId);
  const flat: Record<string, string | boolean | null> = {};
  for (const [k, field] of Object.entries(entries)) {
    flat[k] = getFieldValue(field);
  }
  return flat;
}

export function updateFormFieldValue(
  form: StudentAdmissionForm,
  sectionId: SectionId,
  fieldKey: string,
  newValue: string | boolean | null
): StudentAdmissionForm {
  const next = structuredClone(form);
  const applyMeta = <T,>(target: FieldValueWithMeta<T>) => {
    target.userCorrectedValue = newValue as T | null;
    target.needsReview =
      newValue === null || (typeof newValue === 'string' && newValue.trim() === '');
  };

  if (sectionId === 'identity' && fieldKey in next.identity) {
    applyMeta(
      (next.identity as unknown as Record<string, FieldValueWithMeta<unknown>>)[fieldKey]!
    );
  } else if (sectionId === 'contacts' && fieldKey in next.contacts) {
    applyMeta(
      (next.contacts as unknown as Record<string, FieldValueWithMeta<unknown>>)[fieldKey]!
    );
  } else if (sectionId === 'guardians_siblings' && fieldKey.startsWith('guardian1.')) {
    const subKey = fieldKey.replace('guardian1.', '');
    const g1Map = next.guardiansAndSiblings.guardian1 as unknown as Record<
      string,
      FieldValueWithMeta<unknown>
    >;
    if (subKey in g1Map) applyMeta(g1Map[subKey]!);
  } else if (sectionId === 'special_needs' && fieldKey in next.specialNeeds) {
    applyMeta(
      (next.specialNeeds as unknown as Record<string, FieldValueWithMeta<unknown>>)[fieldKey]!
    );
  } else if (sectionId === 'socioeconomic' && fieldKey in next.socioeconomic) {
    applyMeta(
      (next.socioeconomic as unknown as Record<string, FieldValueWithMeta<unknown>>)[fieldKey]!
    );
  }

  return next;
}
