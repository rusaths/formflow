import { describe, expect, it } from 'vitest';
import { ADMISSION_SECTIONS } from '../../packages/form-schema/src/index';
import { isAuthorizedEmisUrl, DEPENDENT_DROPDOWN_CHAINS } from '../../packages/field-mapping/src/index';
import { isValidSriLankanNic, normalizeSriLankanPhone } from '../../packages/validation/src/index';
import { classifyConfidence, redactForLog } from '../../packages/shared-utils/src/index';

describe('Phase 1 shared packages', () => {
  it('defines all five EMIS admission sections in order', () => {
    expect(ADMISSION_SECTIONS.map((s) => s.id)).toEqual([
      'identity',
      'contacts',
      'guardians_siblings',
      'special_needs',
      'socioeconomic'
    ]);
  });

  it('restricts authorized EMIS URL check strictly to https://sis.emis.moe.gov.lk', () => {
    expect(isAuthorizedEmisUrl('https://sis.emis.moe.gov.lk/admission')).toBe(true);
    expect(isAuthorizedEmisUrl('http://sis.emis.moe.gov.lk/admission')).toBe(false);
    expect(isAuthorizedEmisUrl('https://evil.example.com/sis.emis.moe.gov.lk')).toBe(false);
    expect(isAuthorizedEmisUrl('not-a-url')).toBe(false);
  });

  it('includes dependent dropdown chains for birth and residential locations', () => {
    expect(DEPENDENT_DROPDOWN_CHAINS).toHaveLength(2);
    expect(DEPENDENT_DROPDOWN_CHAINS[1]?.steps).toEqual([
      'province',
      'district',
      'divisionalSecretariat',
      'gramaNiladhariDivision'
    ]);
  });

  it('validates Sri Lankan NICs and normalizes phone numbers', () => {
    expect(isValidSriLankanNic('951234567V')).toBe(true);
    expect(isValidSriLankanNic('200512345678')).toBe(true);
    expect(isValidSriLankanNic('12345')).toBe(false);
    expect(normalizeSriLankanPhone('077-123 4567')).toBe('0771234567');
    expect(normalizeSriLankanPhone('+94 77 123 4567')).toBe('+94771234567');
  });

  it('classifies confidence levels and redacts sensitive strings', () => {
    expect(classifyConfidence(0.92)).toBe('high');
    expect(classifyConfidence(0.72)).toBe('needs_review');
    expect(classifyConfidence(0.3)).toBe('unrecognised');
    expect(classifyConfidence(null)).toBe('unrecognised');
    expect(redactForLog('200512345678')).toBe('20***78');
  });
});
