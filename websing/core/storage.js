// (1.1.10) websing: copied from Cantora src/core/storage.js (adapted: its own database, 'map-websing', so it never
// meets another program's 'cantora' database on the same site)
// Tiny IndexedDB key-value wrapper. Stores: 'projects', 'voicebanks', 'assets', 'cache'.
const DB_NAME = 'map-websing'; // (1.1.10)
const DB_VERSION = 1;
const STORES = ['projects', 'voicebanks', 'assets', 'cache'];

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const os = tx.objectStore(store);
        const req = fn(os);
        tx.oncomplete = () => resolve(req?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export const idb = {
  get: (store, key) => run(store, 'readonly', (os) => os.get(key)),
  set: (store, key, value) => run(store, 'readwrite', (os) => os.put(value, key)),
  del: (store, key) => run(store, 'readwrite', (os) => os.delete(key)),
  keys: (store) => run(store, 'readonly', (os) => os.getAllKeys()),
  clear: (store) => run(store, 'readwrite', (os) => os.clear()),
};
