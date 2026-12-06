// Tallennus IndexedDB:hen. Jokainen kirjaus on oma tietueensa.
// Kirjoitus katsotaan onnistuneeksi vasta, kun transaktio on valmis (oncomplete).

const DB_NAME = 'tyoaika';
const DB_VER = 1;
export const STORES = ['sessions', 'drives', 'days', 'kv'];

let dbp = null;
export function open() {
  if (dbp) return dbp;
  dbp = new Promise((ok, no) => {
    if (!('indexedDB' in self)) return no(new Error('no-idb'));
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('drives')) db.createObjectStore('drives', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => db.close();
      ok(db);
    };
    r.onerror = () => no(r.error || new Error('idb-open'));
    r.onblocked = () => no(new Error('idb-blocked'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}

export async function getAll(store) {
  const db = await open();
  return new Promise((ok, no) => {
    const q = db.transaction(store, 'readonly').objectStore(store).getAll();
    q.onsuccess = () => ok(q.result || []);
    q.onerror = () => no(q.error);
  });
}

// writes = [[store, record], ...] kirjoitetaan yhdessä transaktiossa: kaikki tai ei mitään.
export async function putMany(writes) {
  if (!writes.length) return;
  const db = await open();
  const names = [...new Set(writes.map(w => w[0]))];
  return new Promise((ok, no) => {
    let tx;
    try { tx = db.transaction(names, 'readwrite', { durability: 'strict' }); }
    catch (e) { tx = db.transaction(names, 'readwrite'); }
    for (const [s, rec] of writes) tx.objectStore(s).put(rec);
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error || new Error('idb-write'));
    tx.onabort = () => no(tx.error || new Error('idb-abort'));
  });
}

export const put = (store, rec) => putMany([[store, rec]]);

// Pysyvä poisto (vain käyttäjän vahvistamana Poistetut kirjaukset -listasta). dels = [[store, key], ...]
export async function delMany(dels) {
  if (!dels.length) return;
  const db = await open();
  const names = [...new Set(dels.map(d => d[0]))];
  return new Promise((ok, no) => {
    const tx = db.transaction(names, 'readwrite');
    for (const [s, k] of dels) tx.objectStore(s).delete(k);
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error || new Error('idb-delete'));
    tx.onabort = () => no(tx.error || new Error('idb-abort'));
  });
}
