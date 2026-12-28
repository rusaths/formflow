import type { SectionId } from '@formflow/shared-types';

export interface ControlDiagnosticInfo {
  selector: string;
  tagName: string;
  type: string;
  name: string;
  id: string;
  label: string;
  optionCount?: number;
}

export type FieldApplyOutcomeStatus =
  | 'filled_verified'
  | 'skipped_empty_value'
  | 'skipped_existing_value'
  | 'unmapped'
  | 'ambiguous_mapping'
  | 'ambiguous_option'
  | 'option_not_found'
  | 'dependency_timeout'
  | 'verification_failed';

export interface FieldApplyResult {
  fieldKey: string;
  label: string;
  status: FieldApplyOutcomeStatus;
  selector: string | null;
  expectedValue: string | boolean | null;
  actualValue: string | boolean | null;
  message: string;
}

export interface SectionApplySummary {
  sectionId: SectionId;
  filledCount: number;
  attentionCount: number;
  skippedCount: number;
  verifiedAll: boolean;
  results: FieldApplyResult[];
}

export interface FieldDiagnostic {
  fieldKey: string;
  label: string;
  status: 'mapped' | 'unmapped' | 'ambiguous';
  matchedSelector: string | null;
  matchedLabel: string | null;
  candidates: string[];
  overriddenByUser: boolean;
}

export type ExtensionMessage =
  | { type: 'EMIS_GET_STATUS' }
  | {
      type: 'EMIS_STATUS_RESPONSE';
      authorized: boolean;
      url: string;
      detectedControls: number;
      detectedSection: SectionId | null;
      controls: ControlDiagnosticInfo[];
    }
  | {
      type: 'EMIS_DIAGNOSE_SECTION';
      sectionId: SectionId;
      manualOverrides?: Record<string, string>;
    }
  | {
      type: 'EMIS_DIAGNOSE_RESPONSE';
      sectionId: SectionId;
      diagnostics: FieldDiagnostic[];
      controls: ControlDiagnosticInfo[];
    }
  | {
      type: 'EMIS_APPLY_SECTION';
      sectionId: SectionId;
      values: Record<string, string | boolean | null>;
      manualOverrides?: Record<string, string>;
      allowOverwrite?: boolean;
    }
  | {
      type: 'EMIS_APPLY_RESPONSE';
      summary: SectionApplySummary;
    }
  | {
      type: 'EMIS_SECTION_CHANGED';
      detectedSection: SectionId | null;
      url: string;
    };
