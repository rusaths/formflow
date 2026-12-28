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

export function isAuthorizedEmisUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === AUTHORIZED_EMIS_HOST;
  } catch {
    return false;
  }
}
