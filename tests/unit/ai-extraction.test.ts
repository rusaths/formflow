import { describe, expect, it } from 'vitest';
import { getFieldValue } from '../../packages/form-schema/src/index';
import {
  LocalStubOcrAdapter,
  runOcrRecognitionPipeline
} from '../../services/ocr-engine/src/index';
import {
  GeminiExtractionAdapter,
  LocalRuleExtractionAdapter,
  runAdmissionExtractionPipeline
} from '../../services/ai-extraction/src/index';

const SAMPLE_PAGE_1 = `
School Name: WP/CO Royal Model Vidyalaya
Census / School No: 01024
Full Name *: KARIYAWASAM DEWMI GEHANSA
First Name *: DEWMI
Middle Name: ???
Last Name / Surname: KARIYAWASAM
Name with Initials *: K.D. GEHANSA
Date of Birth *: 12/04/2020
Gender *: [x] Female [ ] Male
Ethnicity: [x] Sinhalese [ ] Sri Lankan Tamil
Religion *: [x] Buddhism [ ] Hinduism
Admission No. *: ADM-2026-014
Date of Admission to the School *: 15/01/2026
Grade *: Grade 01
Academic Year *: 2026
Birth Certificate Available? *: [x] Yes [ ] No
Birth Certificate Number *: BC-992241
Birth Province *: Western
Birth District *: Colombo
Birth Divisional Secretariat *: Thimbirigasyaya
Address Type *: Residence
Address Line 1 *: No. 18, Lake Road
Address Line 2: Nugegoda
Residence Since *: 01/05/2019
Postal Code *: 10250
Province *: Western
District *: Colombo
City / Town *: Nugegoda
DS Division *: Sri Jayawardenepura Kotte
Grama Niladari Division *: 522B Gangodawila South
Student Mobile Number *: 077-456 7890
Home Telephone Number: 011-285 1234
Mode of Travel to School *: [x] School Van [ ] Walking
Distance to School (km) *: 4.2
`;

const SAMPLE_PAGE_2 = `
G1 Title: Mr
G1 Full Name: K. SUNIL PERERA
G1 Relationship: Father
G1 NIC / ID: 841234567V
G1 Contact Number: 077 456 7890
G1 Occupation: Engineer
G1 Address same as student?: Yes
G1 Role: [x] Primary guardian [x] Legal guardian
G2 Title: Mrs
G2 Full Name: M. NIMALA PERERA
G2 Relationship: Mother
G2 NIC / ID: 865432198V
G2 Contact Number: 071 222 3344
G2 Occupation: Teacher
G2 Role: [x] Primary guardian [ ] Legal guardian
Sibling 1: K. KAVINDU PERERA | 20/08/2017 | Grade 04 | WP/CO Royal Model Vidyalaya | ADM-2023-118
Sibling 2: K. KAVINDU PERERA | 20/08/2017 | Grade 04 | WP/CO Royal Model Vidyalaya | ADM-2023-118
Has Special Educational Needs? *: No
Household Income Status *: [x] Middle Income [ ] Low Income
Household Size *: 4
Programmes: [x] School Meal Programme [x] Student Stationery Programme
Name of Parent / Guardian: K. SUNIL PERERA
Date: 10/01/2026
Checked By: A. Silva
Entered By: R. Fernando
Entered Date: 16/01/2026
`;

describe('Phase 4 AI Field Extraction Engine', () => {
  it('extracts two-page handwritten English form fields, checkboxes, guardians, siblings, and detects inconsistencies', async () => {
    const enc = new TextEncoder();
    const ocrRes = await runOcrRecognitionPipeline(
      [
        { pageNumber: 1, mimeType: 'image/jpeg', bytes: enc.encode(SAMPLE_PAGE_1) },
        { pageNumber: 2, mimeType: 'image/jpeg', bytes: enc.encode(SAMPLE_PAGE_2) }
      ],
      new LocalStubOcrAdapter()
    );

    const extracted = await runAdmissionExtractionPipeline(
      ocrRes.pages,
      new LocalRuleExtractionAdapter(),
      { providerId: 'local-rule', institutionalConsentGranted: false }
    );

    // 4 extraction stages completed
    expect(extracted.stageTraces.map((s) => s.stage)).toEqual([
      'field_identification',
      'data_normalisation',
      'validation',
      'structured_output'
    ]);

    // Identity fields + date normalization
    expect(getFieldValue(extracted.form.identity.fullName)).toBe('KARIYAWASAM DEWMI GEHANSA');
    expect(getFieldValue(extracted.form.identity.dateOfBirth)).toBe('2020-04-12');
    expect(getFieldValue(extracted.form.identity.gender)).toBe('Female');
    expect(getFieldValue(extracted.form.identity.ethnicity)).toBe('Sinhalese');
    expect(getFieldValue(extracted.form.identity.religion)).toBe('Buddhism');
    expect(getFieldValue(extracted.form.identity.birthCertificateAvailable)).toBe(true);

    // Unreadable field ("???") returns null and flags review
    expect(extracted.form.identity.middleName.extractedValue).toBeNull();
    expect(extracted.form.identity.middleName.ocrRawValue).toBe('???');
    expect(extracted.form.identity.middleName.needsReview).toBe(true);
    expect(extracted.form.identity.middleName.confidence).toBe('unrecognised');

    // Contacts & phones normalized
    expect(getFieldValue(extracted.form.contacts.studentMobileNumber)).toBe('0774567890');
    expect(getFieldValue(extracted.form.contacts.homeTelephoneNumber)).toBe('0112851234');
    expect(getFieldValue(extracted.form.contacts.modeOfTravel)).toBe('School Van');

    // Guardians & Socioeconomic checkboxes
    expect(getFieldValue(extracted.form.guardiansAndSiblings.guardian1.nicOrIdNumber)).toBe('841234567V');
    expect(getFieldValue(extracted.form.guardiansAndSiblings.guardian2.fullName)).toBe('M. NIMALA PERERA');
    expect(getFieldValue(extracted.form.socioeconomic.householdIncomeStatus)).toBe('Middle Income');
    expect(getFieldValue(extracted.form.socioeconomic.schoolMealProgramme)).toBe(true);
    expect(getFieldValue(extracted.form.socioeconomic.studentStationeryProgramme)).toBe(true);
    expect(getFieldValue(extracted.form.socioeconomic.grade05Bursary)).toBe(false);

    // Siblings table
    expect(extracted.form.guardiansAndSiblings.siblings).toHaveLength(2);
    expect(getFieldValue(extracted.form.guardiansAndSiblings.siblings[0]!.dateOfBirth)).toBe('2017-08-20');

    // Inconsistency & duplicate detection
    expect(
      extracted.warnings.some((w) => w.reason.includes('Both Guardian 1 and Guardian 2'))
    ).toBe(true);
    expect(
      extracted.warnings.some((w) => w.reason.includes('Duplicate sibling entry'))
    ).toBe(true);
  });

  it('refuses to send student OCR text to cloud AI providers without institutional consent', async () => {
    const adapter = new GeminiExtractionAdapter('fake-key-for-test');
    await expect(
      adapter.extractStudentAdmission([], {
        providerId: 'gemini',
        institutionalConsentGranted: false
      })
    ).rejects.toThrow(/CONSENT_REQUIRED/);
  });
});
