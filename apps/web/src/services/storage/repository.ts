import type {
  BatchSummary,
  RealtimeActivityEvent,
  ScannedPage
} from '@formflow/shared-types';
import {
  createEmptyField,
  createEmptySibling,
  createEmptyStudentAdmissionForm,
  INITIAL_SECTION_STATUSES,
  type StudentRecord
} from '@formflow/form-schema';
import { createId } from '@formflow/shared-utils';
import { idbDelete, idbGet, idbGetAll, idbPut, type StoredDocumentBlob } from './indexedDb';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

export interface StoredBatchRecord {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

async function tryApi<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {})
      }
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function computeBatchSummaries(
  batches: StoredBatchRecord[],
  students: StudentRecord[]
): BatchSummary[] {
  return batches.map((b) => {
    const inBatch = students.filter((s) => s.batchId === b.id);
    return {
      ...b,
      studentCount: inBatch.length,
      completedCount: inBatch.filter((s) => s.processingStatus === 'completed').length
    };
  });
}

export async function loadInitialWorkspaceData(): Promise<{
  batches: StoredBatchRecord[];
  students: StudentRecord[];
  activity: RealtimeActivityEvent[];
  apiSynced: boolean;
}> {
  const [apiBatches, apiStudents, apiActivity] = await Promise.all([
    tryApi<{ batches: StoredBatchRecord[] }>('/api/batches'),
    tryApi<{ students: StudentRecord[] }>('/api/students'),
    tryApi<{ activity: RealtimeActivityEvent[] }>('/api/activity')
  ]);

  if (apiBatches && apiStudents) {
    await Promise.all([
      ...apiBatches.batches.map((b) => idbPut('batches', b)),
      ...apiStudents.students.map((s) => idbPut('students', s))
    ]);
    return {
      batches: apiBatches.batches,
      students: apiStudents.students,
      activity: apiActivity?.activity ?? [],
      apiSynced: true
    };
  }

  const [batches, students, activity] = await Promise.all([
    idbGetAll<StoredBatchRecord>('batches'),
    idbGetAll<StudentRecord>('students'),
    idbGetAll<RealtimeActivityEvent>('activity')
  ]);

  batches.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  students.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  activity.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return { batches, students, activity, apiSynced: false };
}

export async function persistBatchCreate(
  name: string,
  description?: string
): Promise<StoredBatchRecord> {
  const apiRes = await tryApi<{ batch: StoredBatchRecord }>('/api/batches', {
    method: 'POST',
    body: JSON.stringify({ name, description })
  });
  const now = new Date().toISOString();
  const batch: StoredBatchRecord = apiRes?.batch ?? {
    id: createId('batch'),
    name: name.trim(),
    description: description?.trim(),
    createdAt: now,
    updatedAt: now
  };
  await idbPut('batches', batch);
  return batch;
}

export async function persistBatchRename(
  batch: StoredBatchRecord,
  name: string,
  description?: string
): Promise<StoredBatchRecord> {
  const apiRes = await tryApi<{ batch: StoredBatchRecord }>(`/api/batches/${batch.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name, description })
  });
  const updated: StoredBatchRecord = apiRes?.batch ?? {
    ...batch,
    name: name.trim(),
    description: description !== undefined ? description.trim() : batch.description,
    updatedAt: new Date().toISOString()
  };
  await idbPut('batches', updated);
  return updated;
}

export async function persistBatchDelete(batchId: string, deleteStudents = false): Promise<void> {
  await tryApi(`/api/batches/${batchId}?deleteStudents=${deleteStudents}`, { method: 'DELETE' });
  await idbDelete('batches', batchId);
}

export async function persistStudentCreate(batchId: string | null = null): Promise<StudentRecord> {
  const apiRes = await tryApi<{ student: StudentRecord }>('/api/students', {
    method: 'POST',
    body: JSON.stringify({ batchId })
  });
  const now = new Date().toISOString();
  const student: StudentRecord = apiRes?.student ?? {
    id: createId('stu'),
    batchId,
    processingStatus: 'captured',
    sectionStatuses: { ...INITIAL_SECTION_STATUSES },
    pages: [],
    form: createEmptyStudentAdmissionForm(),
    createdAt: now,
    updatedAt: now
  };
  await idbPut('students', student);
  return student;
}

export async function persistStudentUpdate(student: StudentRecord): Promise<StudentRecord> {
  const next: StudentRecord = { ...student, updatedAt: new Date().toISOString() };
  const apiRes = await tryApi<{ student: StudentRecord }>(`/api/students/${student.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      batchId: next.batchId,
      processingStatus: next.processingStatus,
      sectionStatuses: next.sectionStatuses,
      form: next.form
    })
  });
  const finalRecord = apiRes?.student ?? next;
  await idbPut('students', finalRecord);
  return finalRecord;
}

export async function persistStudentDelete(studentId: string): Promise<void> {
  await tryApi(`/api/students/${studentId}`, { method: 'DELETE' });
  await idbDelete('students', studentId);
}

export async function persistPageAttachment(
  student: StudentRecord,
  mimeType: ScannedPage['mimeType'],
  dataUrl: string
): Promise<{ student: StudentRecord; page: ScannedPage }> {
  const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1]! : dataUrl;
  const apiRes = await tryApi<{ page: ScannedPage }>(`/api/students/${student.id}/pages`, {
    method: 'POST',
    body: JSON.stringify({ mimeType, base64Data })
  });

  const pageId = apiRes?.page.id ?? createId('page');
  const storageKey = apiRes?.page.storageKey ?? `${student.id}_${pageId}`;
  const page: ScannedPage = apiRes?.page ?? {
    id: pageId,
    studentId: student.id,
    pageNumber: student.pages.length + 1,
    mimeType,
    capturedAt: new Date().toISOString(),
    storageKey
  };

  await idbPut<StoredDocumentBlob>('documents', {
    key: storageKey,
    mimeType,
    dataUrl,
    createdAt: page.capturedAt
  });

  const updatedStudent: StudentRecord = {
    ...student,
    pages: [...student.pages, page],
    processingStatus: student.processingStatus === 'captured' ? 'pending_ocr' : student.processingStatus,
    updatedAt: new Date().toISOString()
  };
  await idbPut('students', updatedStudent);
  return { student: updatedStudent, page };
}

export async function loadPageDataUrl(page: ScannedPage): Promise<string | null> {
  const local = await idbGet<StoredDocumentBlob>('documents', page.storageKey);
  if (local?.dataUrl) return local.dataUrl;
  try {
    const res = await fetch(`${API_BASE}/api/students/${page.studentId}/pages/${page.id}/content`);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function persistActivityEvent(event: RealtimeActivityEvent): Promise<void> {
  await idbPut('activity', event);
}

export function createLocalDevFixtureBundle(): {
  batch: StoredBatchRecord;
  student: StudentRecord;
} {
  const now = new Date().toISOString();
  const batch: StoredBatchRecord = {
    id: createId('batch'),
    name: '2026 Grade 01 Intake (Dev Fixture)',
    description: 'Local development synthetic admission test batch',
    createdAt: now,
    updatedAt: now
  };

  const form = createEmptyStudentAdmissionForm();
  form.identity.schoolName = createEmptyField('WP/CO Royal Model Vidyalaya', 'high');
  form.identity.censusSchoolNumber = createEmptyField('01024', 'high');
  form.identity.fullName = createEmptyField('KARIYAWASAM SINGAPPULI THANTHREEGE DEWMI GEHANSA', 'high');
  form.identity.firstName = createEmptyField('DEWMI', 'high');
  form.identity.middleName = createEmptyField('GEHANSA', 'high');
  form.identity.lastName = createEmptyField('KARIYAWASAM', 'high');
  form.identity.nameWithInitials = createEmptyField('K.S.T.D. GEHANSA', 'high');
  form.identity.dateOfBirth = createEmptyField('2020-04-12', 'high');
  form.identity.gender = createEmptyField('Female', 'high');
  form.identity.ethnicity = createEmptyField('Sinhalese', 'high');
  form.identity.religion = createEmptyField('Buddhism', 'high');
  form.identity.admissionNumber = createEmptyField('ADM-2026-001', 'high');
  form.identity.dateOfAdmission = createEmptyField('2026-01-15', 'high');
  form.identity.grade = createEmptyField('Grade 01', 'high');
  form.identity.academicYear = createEmptyField('2026', 'high');
  form.identity.birthCertificateAvailable = createEmptyField(true, 'high');
  form.identity.birthCertificateNumber = createEmptyField('BC-784512', 'needs_review');
  form.identity.birthCertificateNumber.needsReview = true;
  form.identity.birthProvince = createEmptyField('Western', 'high');
  form.identity.birthDistrict = createEmptyField('Colombo', 'high');
  form.identity.birthDivisionalSecretariat = createEmptyField('Thimbirigasyaya', 'needs_review');

  form.contacts.addressType = createEmptyField('Residence', 'high');
  form.contacts.addressLine1 = createEmptyField('No. 42, Temple Road', 'high');
  form.contacts.addressLine2 = createEmptyField('Nugegoda', 'high');
  form.contacts.residenceSince = createEmptyField('2019-06-01', 'high');
  form.contacts.postalCode = createEmptyField('10250', 'high');
  form.contacts.province = createEmptyField('Western', 'high');
  form.contacts.district = createEmptyField('Colombo', 'high');
  form.contacts.cityOrTown = createEmptyField('Nugegoda', 'high');
  form.contacts.divisionalSecretariat = createEmptyField('Sri Jayawardenepura Kotte', 'high');
  form.contacts.gramaNiladhariDivision = createEmptyField('522B Gangodawila South', 'needs_review');
  form.contacts.studentMobileNumber = createEmptyField('0771234567', 'high');
  form.contacts.modeOfTravel = createEmptyField('School Van', 'high');
  form.contacts.distanceToSchoolKm = createEmptyField('3.5', 'high');

  form.guardiansAndSiblings.guardian1.title = createEmptyField('Mr', 'high');
  form.guardiansAndSiblings.guardian1.fullName = createEmptyField('K.S.T. SUNIL PERERA', 'high');
  form.guardiansAndSiblings.guardian1.relationshipToStudent = createEmptyField('Father', 'high');
  form.guardiansAndSiblings.guardian1.nicOrIdNumber = createEmptyField('841234567V', 'high');
  form.guardiansAndSiblings.guardian1.contactNumber = createEmptyField('0771234567', 'high');
  form.guardiansAndSiblings.guardian1.occupation = createEmptyField('Accountant', 'high');
  form.guardiansAndSiblings.guardian1.isPrimaryGuardian = createEmptyField(true, 'high');
  form.guardiansAndSiblings.guardian1.isLegalGuardian = createEmptyField(true, 'high');

  const sib1 = createEmptySibling(1);
  sib1.fullName = createEmptyField('K.S.T. KAVINDU PERERA', 'high');
  sib1.dateOfBirth = createEmptyField('2017-08-20', 'high');
  sib1.grade = createEmptyField('Grade 04', 'high');
  sib1.schoolCurrentlyAttending = createEmptyField('WP/CO Royal Model Vidyalaya', 'high');
  sib1.admissionNumber = createEmptyField('ADM-2023-118', 'high');
  form.guardiansAndSiblings.siblingsAvailable = createEmptyField(true, 'high');
  form.guardiansAndSiblings.siblings = [sib1];

  form.specialNeeds.hasSpecialEducationalNeeds = createEmptyField(false, 'high');
  form.socioeconomic.householdIncomeStatus = createEmptyField('Middle Income', 'high');
  form.socioeconomic.householdSize = createEmptyField('4', 'high');
  form.socioeconomic.studentStationeryProgramme = createEmptyField(true, 'high');

  const student: StudentRecord = {
    id: createId('stu'),
    batchId: batch.id,
    processingStatus: 'awaiting_review',
    sectionStatuses: { ...INITIAL_SECTION_STATUSES },
    pages: [],
    form,
    isDevFixture: true,
    createdAt: now,
    updatedAt: now
  };

  return { batch, student };
}
