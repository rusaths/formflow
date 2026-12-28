import type {
  BatchSummary,
  ConnectionState,
  RealtimeActivityEvent,
  StudentRecordSummary
} from '@formflow/shared-types';
import type { StudentRecord } from '@formflow/form-schema';

export interface DashboardMetrics {
  totalStudents: number;
  totalScannedRecords: number;
  pendingOcr: number;
  awaitingReview: number;
  completedRecords: number;
  totalBatches: number;
}

export interface AppSettingsState {
  ocrProvider: 'local-stub' | 'google-vision' | 'azure-document-intelligence' | 'aws-textract';
  aiProvider: 'local-rule' | 'gemini' | 'openai';
  institutionalConsent: boolean;
  communicationMode: 'lan' | 'relay';
  retentionDays: number;
  autoDetectDocument: boolean;
}

export interface AppStoreState {
  studentRecords: StudentRecord[];
  students: StudentRecordSummary[];
  batches: BatchSummary[];
  activity: RealtimeActivityEvent[];
  mobileConnection: ConnectionState;
  settings: AppSettingsState;
  isHydrated: boolean;
}
