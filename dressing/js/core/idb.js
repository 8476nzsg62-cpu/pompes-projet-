// Stockage local (IndexedDB). Tout reste sur l'appareil.

const DB_NAME = 'dressing';
const VERSION = 1;
export const STORES = ['items', 'outfits', 'images', 'kv', 'wishlist'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB indisponible'));
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Base bloquée par un autre onglet'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

const asPromise = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction annulée'));
  });

export async function get(store, key) {
  const db = await open();
  return asPromise(db.transaction(store).objectStore(store).get(key));
}

export async function getAll(store) {
  const db = await open();
  return asPromise(db.transaction(store).objectStore(store).getAll());
}

export async function getAllEntries(store) {
  const db = await open();
  const tx = db.transaction(store);
  const os = tx.objectStore(store);
  const [keys, values] = await Promise.all([asPromise(os.getAllKeys()), asPromise(os.getAll())]);
  return keys.map((k, i) => [k, values[i]]);
}

export async function put(store, key, value) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value, key);
  return done(tx);
}

export async function putMany(store, entries) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const [k, v] of entries) os.put(v, k);
  return done(tx);
}

export async function del(store, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}

export async function clear(store) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  return done(tx);
}

/* ---------- Images : stockées en ArrayBuffer (le plus compatible avec Safari) ---------- */

export async function putImage(id, blob) {
  const data = await blob.arrayBuffer();
  await put('images', id, { type: blob.type || 'image/jpeg', data });
  return id;
}

export async function getImage(id) {
  const rec = await get('images', id);
  if (!rec) return null;
  return new Blob([rec.data], { type: rec.type });
}

export async function deleteImage(id) {
  if (id) await del('images', id);
}

/** Demande au navigateur de ne pas effacer les données en cas de manque de place. */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (_) {
    /* ignoré */
  }
  return false;
}

export async function estimate() {
  try {
    if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate();
  } catch (_) {
    /* ignoré */
  }
  return null;
}
