import { STORES, type Records, type Store } from './backup';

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

export function deleteAllRecords(): Promise<void> {
  return transact('readwrite', (tx) => {
    for (const store of STORES) tx.objectStore(store).clear();
  });
}
