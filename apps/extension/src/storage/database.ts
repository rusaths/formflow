import { STORES, type Records, type Store } from './backup';

export type ReviewStatus = 'unprocessed' | 'ocr_done' | 'reviewed';

export interface ReviewedFields {
  fullName: string;
  nameWithInitials: string;
  dateOfBirth: string;
  gender: string;
  nicOrBirthCertNo: string;
  gradeApplying: string;
  medium: string;
  guardianName: string;
  guardianPhone: string;
  address: string;
  previousSchool: string;
  notes: string;
}

export interface StoredDocument extends Record<string, unknown> {
  key: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
  updatedAt?: string;
  reviewStatus?: ReviewStatus;
  ocrText?: string;
  ocrConfidence?: number;
  fields?: ReviewedFields;
  studentId?: string;
}

// Extension pages (side panel and dashboard) share this database.
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('formflow-db', 1);
    request.onupgradeneeded = () => {
      for (const store of STORES) {
        request.result.createObjectStore(store, { keyPath: store === 'documents' ? 'key' : 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// One transaction across all stores: every change succeeds or none does.
async function transact(mode: IDBTransactionMode, work: (tx: IDBTransaction) => void): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([...STORES], mode);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      work(tx);
    });
  } finally {
    db.close();
  }
}

export async function readAll(): Promise<Records> {
  const requests = {} as Record<Store, IDBRequest>;
  await transact('readonly', (tx) => {
    for (const store of STORES) requests[store] = tx.objectStore(store).getAll();
  });
  return {
    students: requests.students.result,
    batches: requests.batches.result,
    documents: requests.documents.result
  };
}

/** Adds records, replacing any that have the same ID. */
export function mergeRecords(records: Records): Promise<void> {
  return transact('readwrite', (tx) => {
    for (const store of STORES) {
      for (const row of records[store]) tx.objectStore(store).put(row);
    }
  });
}

/** Updates a single scanned document in place without touching other stores. */
export function updateDocument(key: string, patch: Partial<StoredDocument>): Promise<void> {
  return transact('readwrite', (tx) => {
    const store = tx.objectStore('documents');
    const getReq = store.get(key);
    getReq.onsuccess = () => {
      const existing = getReq.result as StoredDocument | undefined;
      if (!existing) return;
      store.put({
        ...existing,
        ...patch,
        key,
        updatedAt: new Date().toISOString()
      });
    };
  });
}

/** Saves a reviewed document and creates or updates its linked student record. */
export function saveReviewedStudent(
  doc: StoredDocument,
  fields: ReviewedFields,
  ocrText: string,
  ocrConfidence?: number
): Promise<string> {
  // Pages scanned for one student share the part of the key before '~'.
  const studentId = doc.studentId || `stu-${String(doc.key).split('~')[0]}`;
  const now = new Date().toISOString();
  return transact('readwrite', (tx) => {
    tx.objectStore('documents').put({
      ...doc,
      ocrText,
      ocrConfidence,
      fields,
      reviewStatus: 'reviewed' satisfies ReviewStatus,
      studentId,
      updatedAt: now
    });
    tx.objectStore('students').put({
      id: studentId,
      sourceDocumentKey: doc.key,
      ...fields,
      status: 'reviewed',
      updatedAt: now
    });
  }).then(() => studentId);
}

export function deleteAllRecords(): Promise<void> {
  return transact('readwrite', (tx) => {
    for (const store of STORES) tx.objectStore(store).clear();
  });
}
