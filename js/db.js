// IndexedDB mínimo: registros do diário e configurações (perfil, chave, etc.).
const DB_NAME = 'keephealthy';
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('entries')) {
        const s = db.createObjectStore('entries', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const result = fn(t.objectStore(store));
        t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const getSetting = (key) => tx('settings', 'readonly', (s) => s.get(key));
export const setSetting = (key, value) => tx('settings', 'readwrite', (s) => s.put(value, key));

export const addEntry = (entry) => tx('entries', 'readwrite', (s) => s.put(entry));
export const deleteEntry = (id) => tx('entries', 'readwrite', (s) => s.delete(id));
export const entriesByDate = (date) => tx('entries', 'readonly', (s) => s.index('date').getAll(date));
export const allEntries = () => tx('entries', 'readonly', (s) => s.getAll());

export async function exportAll() {
  const entries = await allEntries();
  const keys = ['profile', 'overrides', 'model', 'bottle'];
  const settings = {};
  for (const k of keys) settings[k] = await getSetting(k);
  // A chave de API nunca vai para o backup.
  return { app: 'keephealthy', version: 1, exportedAt: new Date().toISOString(), settings, entries };
}

export async function importAll(data) {
  if (!data || data.app !== 'keephealthy' || !Array.isArray(data.entries)) {
    throw new Error('Arquivo de backup inválido.');
  }
  for (const [k, v] of Object.entries(data.settings || {})) {
    if (v !== undefined && ['profile', 'overrides', 'model', 'bottle'].includes(k)) await setSetting(k, v);
  }
  for (const e of data.entries) {
    if (e && e.id && e.date) await addEntry(e);
  }
  return data.entries.length;
}
