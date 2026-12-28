import type { SectionId } from '@formflow/shared-types';

export type ExtensionMessage =
  | { type: 'EMIS_GET_STATUS' }
  | { type: 'EMIS_STATUS_RESPONSE'; authorized: boolean; url: string; detectedControls: number }
  | { type: 'EMIS_APPLY_SECTION'; sectionId: SectionId; fields: Record<string, unknown> };
