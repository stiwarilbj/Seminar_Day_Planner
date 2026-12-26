/**
 * Keeps one encrypted planner in this browser (IndexedDB). It is only used when staff turn on
 * "Save on this computer". Every project page of a GitHub account shares this storage, which is
 * one reason only encrypted bytes are ever written here.
 */

const DATABASE = "seminar-day-planner";
const STORE = "saved-planner";
const KEY = "current";

function finished<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const db = await finished(opening);
  try {
    const transaction = db.transaction(STORE, mode, { durability: "strict" });
    // Wait for the whole transaction: a write can still fail after its request succeeds.
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const [result] = await Promise.all([finished(use(transaction.objectStore(STORE))), committed]);
    return result;
  } finally {
    db.close();
  }
}

export interface DeviceStore {
  load(): Promise<Uint8Array | null>;
  save(sealed: Uint8Array): Promise<void>;
  remove(): Promise<void>;
}

export const deviceStore: DeviceStore = {
  async load() {
    // Listing first means a visitor who never saves gets no storage at all.
    const existing = await indexedDB.databases?.();
    if (existing && !existing.some((item) => item.name === DATABASE)) return null;
    const saved = await withStore("readonly", (store) => store.get(KEY));
    return saved instanceof Uint8Array ? saved : null;
  },
  async save(sealed) {
    await withStore("readwrite", (store) => store.put(sealed, KEY));
  },
  async remove() {
    await finished(indexedDB.deleteDatabase(DATABASE));
  },
};
