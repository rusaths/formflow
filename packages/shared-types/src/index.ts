export type ConfidenceLevel = 'high' | 'needs_review' | 'unrecognised';

export type SectionId =
  | 'identity'
  | 'contacts'
  | 'guardians_siblings'
  | 'special_needs'
  | 'socioeconomic';

export type SectionStatus =
  | 'not_started'
  | 'awaiting_review'
  | 'ready_to_apply'
  | 'applying'
  | 'applied'
  | 'needs_attention';

export type ProcessingStatus =
  | 'captured'
  | 'pending_ocr'
  | 'ocr_processing'
  | 'awaiting_review'
  | 'verified'
  | 'partially_applied'
  | 'completed'
  | 'error';

export type ConnectionState =
  | 'disconnected'
  | 'pairing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface FieldValueWithMeta<T = string | boolean | number | null> {
  ocrRawValue: string | null;
  extractedValue: T | null;
  userCorrectedValue: T | null;
  confidence: ConfidenceLevel;
  confidenceScore: number | null;
  needsReview: boolean;
  sourcePage?: number;
  notes?: string;
}

export interface ScannedPage {
  id: string;
  studentId: string;
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  width?: number;
  height?: number;
  blurScore?: number;
  capturedAt: string;
  storageKey: string;
  previewDataUrl?: string;
}

export interface BatchSummary {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  studentCount: number;
  completedCount: number;
}

export interface StudentRecordSummary {
  id: string;
  batchId: string | null;
  displayName: string;
  admissionNumber: string | null;
  grade: string | null;
  academicYear: string | null;
  processingStatus: ProcessingStatus;
  sectionStatuses: Record<SectionId, SectionStatus>;
  pageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DevicePairingSession {
  sessionId: string;
  pairingToken: string;
  expiresAt: string;
  desktopClientId: string;
  mobileDeviceLabel?: string;
  connectionState: ConnectionState;
  transportMode: 'lan' | 'relay';
}

export interface RealtimeActivityEvent {
  id: string;
  timestamp: string;
  category: 'scanner' | 'ocr' | 'review' | 'batch' | 'extension' | 'security';
  message: string;
  studentId?: string;
}
