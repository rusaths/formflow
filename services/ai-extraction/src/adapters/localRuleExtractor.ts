import type { OcrRecognitionResult } from '@formflow/ocr-engine';
import {
  createEmptySibling,
  createEmptyStudentAdmissionForm,
  getFieldValue,
  type EthnicityOption,
  type GenderOption,
  type GuardianRecord,
  type ReligionOption,
  type StudentAdmissionForm
} from '@formflow/form-schema';
import type {
  AiExtractionAdapter,
  ExtractionProviderConfig,
  ExtractionWarning,
  StructuredExtractionResponse
} from '../index';
import {
  buildFieldMeta,
  ENUM_LOOKUP,
  matchExactEnum,
  normalizeDateField,
  normalizeNicField,
  normalizePhoneField,
  normalizeStringValue,
  parseYesNo
} from '../normalizers';

interface LineEntry {
  text: string;
  pageNumber: number;
}

function findLabeledValue(
  entries: LineEntry[],
  labels: RegExp[]
): { raw: string; pageNumber: number } | null {
  for (const entry of entries) {
    for (const regex of labels) {
      const match = entry.text.match(regex);
      if (match && match[1] !== undefined) {
        const value = match[1].trim();
        if (value.length > 0) {
          return { raw: value, pageNumber: entry.pageNumber };
        }
      }
    }
  }
  return null;
}

function findCheckedOption<T extends string>(
  pages: OcrRecognitionResult[],
  options: readonly T[],
  scopeHints?: RegExp[]
): { value: T | null; raw: string | null; pageNumber?: number; ambiguous?: boolean } {
  const checkedMatches: Array<{ value: T; raw: string; pageNumber: number }> = [];

  for (const page of pages) {
    for (const cb of page.checkboxes) {
      if (!cb.checked) continue;
      const lower = cb.label.toLowerCase();
      for (const opt of options) {
        if (lower === opt.toLowerCase() || lower.startsWith(`${opt.toLowerCase()} `)) {
          checkedMatches.push({ value: opt, raw: cb.label, pageNumber: cb.pageNumber });
        }
      }
    }

    // Fallback to checking labeled inline lines like "Gender: [x] Female"
    if (scopeHints) {
      for (const line of page.filteredLines) {
        if (!scopeHints.some((rx) => rx.test(line))) continue;
        for (const opt of options) {
          const rx = new RegExp(`(?:\\[x\\]|☑|☒|✓|✔)\\s*${opt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
          if (rx.test(line)) {
            if (!checkedMatches.some((m) => m.value === opt)) {
              checkedMatches.push({ value: opt, raw: opt, pageNumber: page.pageNumber });
            }
          }
        }
      }
    }
  }

  if (checkedMatches.length === 0) {
    return { value: null, raw: null };
  }
  if (checkedMatches.length > 1) {
    return {
      value: null,
      raw: checkedMatches.map((m) => m.raw).join(', '),
      pageNumber: checkedMatches[0]!.pageNumber,
      ambiguous: true
    };
  }
  return {
    value: checkedMatches[0]!.value,
    raw: checkedMatches[0]!.raw,
    pageNumber: checkedMatches[0]!.pageNumber
  };
}

function hasCheckedKeyword(pages: OcrRecognitionResult[], keyword: RegExp): boolean {
  for (const page of pages) {
    for (const cb of page.checkboxes) {
      if (cb.checked && keyword.test(cb.label)) {
        return true;
      }
    }
    for (const line of page.filteredLines) {
      const checkedInline = new RegExp(
        `(?:\\[x\\]|☑|☒|✓|✔)\\s*${keyword.source}`,
        'i'
      );
      if (checkedInline.test(line)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deterministic, offline English-only extraction adapter tailored to
 * Student_Admission_Form_v5.pdf. Never invents unreadable values; returns
 * null with needsReview=true whenever a field cannot be read reliably.
 */
export class LocalRuleExtractionAdapter implements AiExtractionAdapter {
  readonly id = 'local-rule';

  async extractStudentAdmission(
    pages: OcrRecognitionResult[],
    _config: ExtractionProviderConfig
  ): Promise<StructuredExtractionResponse> {
    const warnings: ExtractionWarning[] = [];
    const form: StudentAdmissionForm = createEmptyStudentAdmissionForm();

    const entries: LineEntry[] = [];
    for (const page of pages) {
      for (const line of page.filteredLines) {
        entries.push({ text: line, pageNumber: page.pageNumber });
      }
    }

    const assignText = (
      section: string,
      fieldName: string,
      labels: RegExp[]
    ) => {
      const hit = findLabeledValue(entries, labels);
      if (!hit) {
        return buildFieldMeta<string>(null, null, null, undefined, 'Not found in OCR output');
      }
      const val = normalizeStringValue(hit.raw);
      if (!val) {
        warnings.push({
          fieldPath: `${section}.${fieldName}`,
          reason: `Unreadable OCR value "${hit.raw}" marked null for manual review.`,
          severity: 'warning'
        });
        return buildFieldMeta<string>(hit.raw, null, 0.25, hit.pageNumber, 'Unreadable entry');
      }
      return buildFieldMeta<string>(hit.raw, val, 0.89, hit.pageNumber);
    };

    const assignDate = (section: string, fieldName: string, labels: RegExp[]) => {
      const hit = findLabeledValue(entries, labels);
      if (!hit) {
        return buildFieldMeta<string>(null, null, null);
      }
      const norm = normalizeDateField(hit.raw);
      if (!norm.valid) {
        warnings.push({
          fieldPath: `${section}.${fieldName}`,
          reason: `Could not parse date "${hit.raw}" (expected DD/MM/YYYY or YYYY-MM-DD).`,
          severity: 'warning'
        });
        return buildFieldMeta<string>(hit.raw, null, 0.3, hit.pageNumber, 'Invalid date format');
      }
      return buildFieldMeta<string>(hit.raw, norm.value, 0.9, hit.pageNumber);
    };

    const assignPhone = (section: string, fieldName: string, labels: RegExp[]) => {
      const hit = findLabeledValue(entries, labels);
      if (!hit) return buildFieldMeta<string>(null, null, null);
      const norm = normalizePhoneField(hit.raw);
      if (!norm.value) {
        warnings.push({
          fieldPath: `${section}.${fieldName}`,
          reason: `Unreadable telephone number "${hit.raw}".`,
          severity: 'warning'
        });
        return buildFieldMeta<string>(hit.raw, null, 0.25, hit.pageNumber);
      }
      if (!norm.valid) {
        warnings.push({
          fieldPath: `${section}.${fieldName}`,
          reason: `Telephone "${hit.raw}" does not match standard Sri Lankan format.`,
          severity: 'warning'
        });
      }
      return buildFieldMeta<string>(hit.raw, norm.value, norm.valid ? 0.9 : 0.65, hit.pageNumber);
    };

    const assignNic = (section: string, fieldName: string, labels: RegExp[]) => {
      const hit = findLabeledValue(entries, labels);
      if (!hit) return buildFieldMeta<string>(null, null, null);
      const norm = normalizeNicField(hit.raw);
      if (!norm.valid) {
        warnings.push({
          fieldPath: `${section}.${fieldName}`,
          reason: `NIC "${hit.raw}" failed Sri Lankan NIC format validation.`,
          severity: 'warning'
        });
        return buildFieldMeta<string>(hit.raw, null, 0.3, hit.pageNumber, 'Invalid NIC format');
      }
      return buildFieldMeta<string>(hit.raw, norm.value, 0.92, hit.pageNumber);
    };

    // ---------------- SECTION 1: STUDENT IDENTITY ----------------
    form.identity.schoolName = assignText('identity', 'schoolName', [/^school name\s*[:=-]\s*(.+)$/i]);
    form.identity.censusSchoolNumber = assignText('identity', 'censusSchoolNumber', [
      /^census\s*\/?\s*school\s*no\.?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.fullName = assignText('identity', 'fullName', [/^full name\s*\*?\s*[:=-]\s*(.+)$/i]);
    form.identity.firstName = assignText('identity', 'firstName', [/^first name\s*\*?\s*[:=-]\s*(.+)$/i]);
    form.identity.middleName = assignText('identity', 'middleName', [/^middle name\s*[:=-]\s*(.+)$/i]);
    form.identity.lastName = assignText('identity', 'lastName', [
      /^last name(?:\s*\/\s*surname)?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.nameWithInitials = assignText('identity', 'nameWithInitials', [
      /^name with initials\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.previousFullName = assignText('identity', 'previousFullName', [
      /^previous full name\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.dateOfBirth = assignDate('identity', 'dateOfBirth', [
      /^date of birth\s*\*?\s*[:=-]\s*(.+)$/i
    ]);

    // Gender checkbox or labeled text
    const genderHit = findLabeledValue(entries, [/^gender\s*\*?\s*[:=-]\s*([A-Za-z]+)$/i]);
    const genderCb = findCheckedOption(pages, ENUM_LOOKUP.gender, [/^gender/i]);
    if (genderCb.ambiguous) {
      warnings.push({
        fieldPath: 'identity.gender',
        reason: `Multiple gender options appear checked (${genderCb.raw}); select manually.`,
        severity: 'warning'
      });
      form.identity.gender = buildFieldMeta<GenderOption>(genderCb.raw, null, 0.35, genderCb.pageNumber);
    } else if (genderCb.value) {
      form.identity.gender = buildFieldMeta(genderCb.raw, genderCb.value, 0.88, genderCb.pageNumber);
    } else if (genderHit) {
      const val = matchExactEnum(genderHit.raw, ENUM_LOOKUP.gender);
      form.identity.gender = buildFieldMeta(genderHit.raw, val, val ? 0.88 : 0.3, genderHit.pageNumber);
    }

    // Ethnicity
    const ethHit = findLabeledValue(entries, [/^ethnicity\s*[:=-]\s*(.+)$/i]);
    const ethCb = findCheckedOption(pages, ENUM_LOOKUP.ethnicity, [/^ethnicity/i]);
    if (ethCb.ambiguous) {
      warnings.push({
        fieldPath: 'identity.ethnicity',
        reason: `Multiple ethnicity options appear checked (${ethCb.raw}).`,
        severity: 'warning'
      });
      form.identity.ethnicity = buildFieldMeta<EthnicityOption>(ethCb.raw, null, 0.35, ethCb.pageNumber);
    } else if (ethCb.value) {
      form.identity.ethnicity = buildFieldMeta(ethCb.raw, ethCb.value, 0.86, ethCb.pageNumber);
    } else if (ethHit) {
      const val = matchExactEnum(ethHit.raw, ENUM_LOOKUP.ethnicity);
      form.identity.ethnicity = buildFieldMeta(ethHit.raw, val, val ? 0.86 : 0.3, ethHit.pageNumber);
    }

    // Religion
    const relHit = findLabeledValue(entries, [/^religion\s*\*?\s*[:=-]\s*(.+)$/i]);
    const relCb = findCheckedOption(pages, ENUM_LOOKUP.religion, [/^religion/i]);
    if (relCb.ambiguous) {
      warnings.push({
        fieldPath: 'identity.religion',
        reason: `Multiple religion options appear checked (${relCb.raw}).`,
        severity: 'warning'
      });
      form.identity.religion = buildFieldMeta<ReligionOption>(relCb.raw, null, 0.35, relCb.pageNumber);
    } else if (relCb.value) {
      form.identity.religion = buildFieldMeta(relCb.raw, relCb.value, 0.86, relCb.pageNumber);
    } else if (relHit) {
      const val = matchExactEnum(relHit.raw, ENUM_LOOKUP.religion);
      form.identity.religion = buildFieldMeta(relHit.raw, val, val ? 0.86 : 0.3, relHit.pageNumber);
    }

    form.identity.nicNumber = assignNic('identity', 'nicNumber', [
      /^(?:student\s+)?nic(?:\s*number)?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.admissionNumber = assignText('identity', 'admissionNumber', [
      /^admission no\.?\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.dateOfAdmission = assignDate('identity', 'dateOfAdmission', [
      /^date of admission(?: to(?: the)? school)?\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.grade = assignText('identity', 'grade', [/^grade\s*\*?\s*[:=-]\s*(.+)$/i]);
    form.identity.academicYear = assignText('identity', 'academicYear', [
      /^academic year\s*\*?\s*[:=-]\s*(.+)$/i
    ]);

    const parseYesNoOrCheckbox = (raw: string): boolean | null => {
      const plain = parseYesNo(raw);
      if (plain !== null) return plain;
      const yes = /(?:\[x\]|☑|☒|✓|✔)\s*yes\b/i.test(raw);
      const no = /(?:\[x\]|☑|☒|✓|✔)\s*no\b/i.test(raw);
      if (yes && !no) return true;
      if (no && !yes) return false;
      return null;
    };

    const bcAvailHit = findLabeledValue(entries, [
      /^birth certificate available\??\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    if (bcAvailHit) {
      const yesNo = parseYesNoOrCheckbox(bcAvailHit.raw);
      form.identity.birthCertificateAvailable = buildFieldMeta(
        bcAvailHit.raw,
        yesNo,
        yesNo !== null ? 0.88 : 0.3,
        bcAvailHit.pageNumber
      );
    } else {
      const bcLine = entries.find((e) => /birth certificate available/i.test(e.text));
      if (bcLine) {
        const yesNo = parseYesNoOrCheckbox(bcLine.text);
        form.identity.birthCertificateAvailable = buildFieldMeta(
          bcLine.text,
          yesNo,
          yesNo !== null ? 0.88 : 0.25,
          bcLine.pageNumber
        );
      }
    }

    form.identity.birthCertificateNumber = assignText('identity', 'birthCertificateNumber', [
      /^birth certificate (?:number|no\.?)\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.ageEstimationCertificateNumber = assignText(
      'identity',
      'ageEstimationCertificateNumber',
      [/^age estimation certificate no\.?\s*[:=-]\s*(.+)$/i]
    );
    form.identity.birthProvince = assignText('identity', 'birthProvince', [
      /^birth province\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.birthDistrict = assignText('identity', 'birthDistrict', [
      /^birth district\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.identity.birthDivisionalSecretariat = assignText('identity', 'birthDivisionalSecretariat', [
      /^birth (?:divisional secretariat|ds division)\s*\*?\s*[:=-]\s*(.+)$/i
    ]);

    // ---------------- SECTION 2: CONTACTS & ADDRESS ----------------
    const addrTypeHit = findLabeledValue(entries, [/^address type\s*\*?\s*[:=-]\s*(.+)$/i]);
    if (addrTypeHit) {
      const val = matchExactEnum(addrTypeHit.raw, ENUM_LOOKUP.addressType);
      form.contacts.addressType = buildFieldMeta(addrTypeHit.raw, val, val ? 0.88 : 0.3, addrTypeHit.pageNumber);
    } else if (hasCheckedKeyword(pages, /residence/i)) {
      form.contacts.addressType = buildFieldMeta('Residence', 'Residence', 0.86);
    }

    form.contacts.addressLine1 = assignText('contacts', 'addressLine1', [
      /^address line 1\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.addressLine2 = assignText('contacts', 'addressLine2', [
      /^address line 2\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.residenceSince = assignDate('contacts', 'residenceSince', [
      /^residence since\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.postalCode = assignText('contacts', 'postalCode', [
      /^postal code\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.province = assignText('contacts', 'province', [/^province\s*\*?\s*[:=-]\s*(.+)$/i]);
    form.contacts.district = assignText('contacts', 'district', [/^district\s*\*?\s*[:=-]\s*(.+)$/i]);
    form.contacts.cityOrTown = assignText('contacts', 'cityOrTown', [
      /^city\s*\/?\s*town\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.divisionalSecretariat = assignText('contacts', 'divisionalSecretariat', [
      /^(?:ds division|divisional secretariat)\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.gramaNiladhariDivision = assignText('contacts', 'gramaNiladhariDivision', [
      /^grama nilad[ah]ri division\s*\*?\s*[:=-]\s*(.+)$/i,
      /^gn (?:no\.?\s*&\s*name|division)\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.studentEmail = assignText('contacts', 'studentEmail', [
      /^student email\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.studentMobileNumber = assignPhone('contacts', 'studentMobileNumber', [
      /^student mobile(?: number)?\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    form.contacts.homeTelephoneNumber = assignPhone('contacts', 'homeTelephoneNumber', [
      /^home telephone(?: number)?\s*[:=-]\s*(.+)$/i
    ]);

    const travelHit = findLabeledValue(entries, [
      /^mode of travel(?: to school)?\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    const travelCb = findCheckedOption(pages, ENUM_LOOKUP.travelMode, [/^mode of travel/i]);
    if (travelCb.value) {
      form.contacts.modeOfTravel = buildFieldMeta(travelCb.raw, travelCb.value, 0.87, travelCb.pageNumber);
    } else if (travelHit) {
      const val = matchExactEnum(travelHit.raw, ENUM_LOOKUP.travelMode);
      form.contacts.modeOfTravel = buildFieldMeta(travelHit.raw, val, val ? 0.87 : 0.3, travelHit.pageNumber);
    }

    form.contacts.distanceToSchoolKm = assignText('contacts', 'distanceToSchoolKm', [
      /^distance to school(?:\s*\(km\))?\s*\*?\s*[:=-]\s*(.+)$/i
    ]);

    // ---------------- SECTION 3 & 5: GUARDIAN 1 & 2 ----------------
    const parseGuardian = (prefix: 'G1' | 'G2', target: GuardianRecord, sectionKey: string) => {
      const pfx = prefix === 'G1' ? 'guardian\\s*1|g1' : 'guardian\\s*2|g2';
      const titleHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+title\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (titleHit) {
        const val = matchExactEnum(titleHit.raw, ENUM_LOOKUP.guardianTitle);
        target.title = buildFieldMeta(titleHit.raw, val, val ? 0.88 : 0.3, titleHit.pageNumber);
      }

      const nameHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+full name\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (nameHit) {
        const val = normalizeStringValue(nameHit.raw);
        target.fullName = buildFieldMeta(nameHit.raw, val, val ? 0.88 : 0.25, nameHit.pageNumber);
      }

      const relHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+relationship\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (relHit) {
        const val = matchExactEnum(relHit.raw, ENUM_LOOKUP.guardianRelationship);
        target.relationshipToStudent = buildFieldMeta(relHit.raw, val, val ? 0.88 : 0.3, relHit.pageNumber);
      }

      const nicHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+nic(?:\\s*\\/\\s*id)?\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (nicHit) {
        const norm = normalizeNicField(nicHit.raw);
        if (!norm.valid) {
          warnings.push({
            fieldPath: `${sectionKey}.nicOrIdNumber`,
            reason: `Guardian NIC "${nicHit.raw}" failed validation.`,
            severity: 'warning'
          });
        }
        target.nicOrIdNumber = buildFieldMeta(
          nicHit.raw,
          norm.value,
          norm.valid ? 0.91 : 0.3,
          nicHit.pageNumber
        );
      }

      const phoneHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+contact(?:\\s+number)?\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (phoneHit) {
        const norm = normalizePhoneField(phoneHit.raw);
        target.contactNumber = buildFieldMeta(
          phoneHit.raw,
          norm.value,
          norm.valid ? 0.9 : 0.55,
          phoneHit.pageNumber
        );
      }

      const emailHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+email\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (emailHit) {
        const val = normalizeStringValue(emailHit.raw);
        target.email = buildFieldMeta(emailHit.raw, val, val ? 0.88 : 0.3, emailHit.pageNumber);
      }

      const occHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+occupation\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (occHit) {
        const val = normalizeStringValue(occHit.raw);
        target.occupation = buildFieldMeta(occHit.raw, val, val ? 0.88 : 0.3, occHit.pageNumber);
      }

      const sameAddrHit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+address same as student\\??\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (sameAddrHit) {
        const yn = parseYesNo(sameAddrHit.raw);
        target.addressSameAsStudent = buildFieldMeta(sameAddrHit.raw, yn, yn !== null ? 0.88 : 0.3, sameAddrHit.pageNumber);
      }

      const addr1Hit = findLabeledValue(entries, [
        new RegExp(`^(?:${pfx})\\s+address line 1\\s*[:=-]\\s*(.+)$`, 'i')
      ]);
      if (addr1Hit) {
        const val = normalizeStringValue(addr1Hit.raw);
        target.addressLine1 = buildFieldMeta(addr1Hit.raw, val, val ? 0.86 : 0.3, addr1Hit.pageNumber);
      }

      const roleLine = entries.find((e) => new RegExp(`^(?:${pfx})\\s+role`, 'i').test(e.text));
      if (roleLine) {
        const isPrimary = /(?:\[x\]|☑|☒|✓|✔)\s*primary/i.test(roleLine.text) || /role\s*[:=-].*\bprimary\b/i.test(roleLine.text);
        const isLegal = /(?:\[x\]|☑|☒|✓|✔)\s*legal/i.test(roleLine.text) || /role\s*[:=-].*\blegal\b/i.test(roleLine.text);
        target.isPrimaryGuardian = buildFieldMeta(roleLine.text, isPrimary, 0.86, roleLine.pageNumber);
        target.isLegalGuardian = buildFieldMeta(roleLine.text, isLegal, 0.86, roleLine.pageNumber);
      }
    };

    parseGuardian('G1', form.guardiansAndSiblings.guardian1, 'guardiansAndSiblings.guardian1');
    parseGuardian('G2', form.guardiansAndSiblings.guardian2, 'guardiansAndSiblings.guardian2');

    // ---------------- SECTION 4: SIBLINGS (TABLE ROWS 1–4) ----------------
    const sibAvailHit = findLabeledValue(entries, [/^siblings available\??\s*[:=-]\s*(.+)$/i]);
    if (sibAvailHit) {
      const yn = parseYesNoOrCheckbox(sibAvailHit.raw);
      form.guardiansAndSiblings.siblingsAvailable = buildFieldMeta(
        sibAvailHit.raw,
        yn,
        yn !== null ? 0.88 : 0.3,
        sibAvailHit.pageNumber
      );
    }

    const parsedSiblings = [];
    for (const entry of entries) {
      const rowMatch = entry.text.match(/^sibling\s+([1-4])\s*[:=-]\s*(.+)$/i);
      if (!rowMatch) continue;
      const num = Number(rowMatch[1]);
      const cols = rowMatch[2]!.split('|').map((c) => c.trim());
      const sib = createEmptySibling(num);
      const nameVal = normalizeStringValue(cols[0]);
      const dobNorm = normalizeDateField(cols[1]);
      const gradeVal = normalizeStringValue(cols[2]);
      const schoolVal = normalizeStringValue(cols[3]);
      const admVal = normalizeStringValue(cols[4]);

      sib.fullName = buildFieldMeta(cols[0] ?? null, nameVal, nameVal ? 0.86 : 0.3, entry.pageNumber);
      sib.dateOfBirth = buildFieldMeta(cols[1] ?? null, dobNorm.value, dobNorm.valid ? 0.86 : 0.3, entry.pageNumber);
      sib.grade = buildFieldMeta(cols[2] ?? null, gradeVal, gradeVal ? 0.86 : 0.3, entry.pageNumber);
      sib.schoolCurrentlyAttending = buildFieldMeta(cols[3] ?? null, schoolVal, schoolVal ? 0.85 : 0.3, entry.pageNumber);
      sib.admissionNumber = buildFieldMeta(cols[4] ?? null, admVal, admVal ? 0.85 : 0.4, entry.pageNumber);
      parsedSiblings.push(sib);
    }

    if (parsedSiblings.length > 0) {
      form.guardiansAndSiblings.siblingsAvailable = buildFieldMeta('Yes', true, 0.9);
      form.guardiansAndSiblings.siblings = parsedSiblings.slice(0, 4);
    }

    // ---------------- SECTION 6: SPECIAL NEEDS ----------------
    const snHit = findLabeledValue(entries, [
      /^has special educational needs\??\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    if (snHit) {
      const yn = parseYesNoOrCheckbox(snHit.raw);
      form.specialNeeds.hasSpecialEducationalNeeds = buildFieldMeta(
        snHit.raw,
        yn,
        yn !== null ? 0.88 : 0.3,
        snHit.pageNumber
      );
    }
    form.specialNeeds.conditionOrSupportDetails = assignText('specialNeeds', 'conditionOrSupportDetails', [
      /^(?:disability\s*\/?\s*condition|special needs details|support needed)\s*[:=-]\s*(.+)$/i
    ]);

    // ---------------- SECTION 7: SOCIOECONOMIC ----------------
    const incHit = findLabeledValue(entries, [
      /^household income status\s*\*?\s*[:=-]\s*(.+)$/i
    ]);
    const incCb = findCheckedOption(pages, ENUM_LOOKUP.householdIncome, [/^household income/i]);
    if (incCb.value) {
      form.socioeconomic.householdIncomeStatus = buildFieldMeta(incCb.raw, incCb.value, 0.88, incCb.pageNumber);
    } else if (incHit) {
      const val = matchExactEnum(incHit.raw, ENUM_LOOKUP.householdIncome);
      form.socioeconomic.householdIncomeStatus = buildFieldMeta(
        incHit.raw,
        val,
        val ? 0.88 : 0.3,
        incHit.pageNumber
      );
    }
    form.socioeconomic.householdSize = assignText('socioeconomic', 'householdSize', [
      /^household size\s*\*?\s*[:=-]\s*(.+)$/i
    ]);

    form.socioeconomic.schoolMealProgramme = buildFieldMeta(
      hasCheckedKeyword(pages, /school meal/i) ? 'School Meal Programme' : null,
      hasCheckedKeyword(pages, /school meal/i),
      0.86
    );
    form.socioeconomic.studentShoesProgramme = buildFieldMeta(
      hasCheckedKeyword(pages, /student shoes/i) ? 'Student Shoes Programme' : null,
      hasCheckedKeyword(pages, /student shoes/i),
      0.86
    );
    form.socioeconomic.studentStationeryProgramme = buildFieldMeta(
      hasCheckedKeyword(pages, /student stationery/i) ? 'Student Stationery Programme' : null,
      hasCheckedKeyword(pages, /student stationery/i),
      0.86
    );
    form.socioeconomic.sanitaryNapkinProgramme = buildFieldMeta(
      hasCheckedKeyword(pages, /sanitary napkin/i) ? 'Sanitary Napkin Programme' : null,
      hasCheckedKeyword(pages, /sanitary napkin/i),
      0.86
    );
    form.socioeconomic.grade05Bursary = buildFieldMeta(
      hasCheckedKeyword(pages, /grade 05 bursary/i) ? 'Grade 05 Bursary' : null,
      hasCheckedKeyword(pages, /grade 05 bursary/i),
      0.86
    );
    form.socioeconomic.otherBursaryOrScholarship = buildFieldMeta(
      hasCheckedKeyword(pages, /other bursary|scholarship payments/i)
        ? 'Other Bursary or Scholarship Payments'
        : null,
      hasCheckedKeyword(pages, /other bursary|scholarship payments/i),
      0.86
    );

    // ---------------- SOURCE AUDIT SIGN-OFF ----------------
    form.sourceAudit.parentOrGuardianName = assignText('sourceAudit', 'parentOrGuardianName', [
      /^name of parent\s*\/?\s*guardian\s*[:=-]\s*(.+)$/i
    ]);
    form.sourceAudit.signedDate = assignDate('sourceAudit', 'signedDate', [
      /^(?:signed )?date\s*[:=-]\s*(.+)$/i
    ]);
    form.sourceAudit.checkedBy = assignText('sourceAudit', 'checkedBy', [
      /^checked by\s*[:=-]\s*(.+)$/i
    ]);
    form.sourceAudit.enteredBy = assignText('sourceAudit', 'enteredBy', [
      /^entered by\s*[:=-]\s*(.+)$/i
    ]);
    form.sourceAudit.enteredDate = assignDate('sourceAudit', 'enteredDate', [
      /^entered date\s*[:=-]\s*(.+)$/i
    ]);

    // ---------------- INCONSISTENCY & DUPLICATE CHECKS ----------------
    const dob = getFieldValue(form.identity.dateOfBirth);
    const admDate = getFieldValue(form.identity.dateOfAdmission);
    if (dob && admDate && dob > admDate) {
      warnings.push({
        fieldPath: 'identity.dateOfBirth',
        reason: `Inconsistency detected: Date of Birth (${dob}) is later than Date of Admission (${admDate}).`,
        severity: 'error'
      });
    }

    const g1Primary = Boolean(getFieldValue(form.guardiansAndSiblings.guardian1.isPrimaryGuardian));
    const g2Primary = Boolean(getFieldValue(form.guardiansAndSiblings.guardian2.isPrimaryGuardian));
    if (g1Primary && g2Primary) {
      warnings.push({
        fieldPath: 'guardiansAndSiblings.guardian1.isPrimaryGuardian',
        reason: 'Both Guardian 1 and Guardian 2 are marked as Primary Guardian. Select exactly one.',
        severity: 'error'
      });
    }

    const g1Nic = getFieldValue(form.guardiansAndSiblings.guardian1.nicOrIdNumber);
    const g2Nic = getFieldValue(form.guardiansAndSiblings.guardian2.nicOrIdNumber);
    if (g1Nic && g2Nic && g1Nic === g2Nic) {
      warnings.push({
        fieldPath: 'guardiansAndSiblings.guardian2.nicOrIdNumber',
        reason: `Duplicate entry detected: Guardian 1 and Guardian 2 share the same NIC (${g1Nic}).`,
        severity: 'warning'
      });
    }

    const seenSibNames = new Set<string>();
    for (const sib of form.guardiansAndSiblings.siblings) {
      const sName = getFieldValue(sib.fullName)?.toLowerCase();
      if (!sName) continue;
      if (seenSibNames.has(sName)) {
        warnings.push({
          fieldPath: `guardiansAndSiblings.siblings.${sib.number - 1}.fullName`,
          reason: `Duplicate sibling entry detected for "${getFieldValue(sib.fullName)}".`,
          severity: 'warning'
        });
      }
      seenSibNames.add(sName);
    }

    return {
      providerId: this.id,
      form,
      extractedFields: form as unknown as Record<string, unknown>,
      warnings,
      extractedAt: new Date().toISOString()
    };
  }
}
