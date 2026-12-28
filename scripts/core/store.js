// Local-first storage.
//
// Every read and write in the app goes to IndexedDB on this device, so the app is fast and
// works offline. Each change is flagged "dirty"; firebase/sync.js later copies dirty
// documents to Firestore and pulls in what changed on other devices.
//
// Collections (same names as in Firestore under users/{uid}/):
//   entries         one meaning of one word: summary fields + `dict` (the dictionary data)
//   personal        your notes for an entry. Kept apart so refreshing `entries` cannot touch it.
//                   Also set.<id>, one exercise set each (exercise/sets.js)
//   cards           spaced-repetition state for an entry
//   categories      name, color, description ...
//   categoryImages  compressed cover image for a category
//   settings        one document, "app"
//   studyHistory    one document per day and device with that day's reviews.
//                   Also quiz.<id>, one finished quiz each
//   searchHistory   one document per month and device with recent searches

import { uid } from './util.js';

export const COLLECTIONS = ['settings', 'categories', 'entries', 'personal', 'cards', 'categoryImages', 'studyHistory', 'searchHistory'];

let idb = null;
let namespace = null;
const mem = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
const listeners = new Set();
let pendingCols = new Set();
let emitQueued = false;

function openDb(name, upgrade) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => upgrade(r.result);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Another tab is holding the database open. Close other awesomeVocab tabs and reload.'));
  });
}
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error || new Error('Could not write to this device\u2019s storage.')); });
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const dbName = (ns) => `awesomevocab-${ns}`;
const openNs = (ns) => openDb(dbName(ns), (d) => {
  d.createObjectStore('docs', { keyPath: 'k' }).createIndex('dirty', 'dirty');
  d.createObjectStore('dicts');           // heavy dictionary data, loaded only when an entry is opened
  d.createObjectStore('meta');
});

/** Open the storage for "guest" or for a Firebase user id, and load the light data into memory. */
export async function open(ns) {
  if (idb) idb.close();
  idb = await openNs(ns);
  idb.onversionchange = () => idb.close();
  namespace = ns;
  for (const c of COLLECTIONS) mem[c].clear();
  const rows = await req(idb.transaction('docs').objectStore('docs').getAll());
  for (const r of rows) if (!r.deleted) mem[r.col].set(r.id, r.data);
  emit(...COLLECTIONS);
}
export const currentNamespace = () => namespace;

export async function exists(ns) {
  if (!indexedDB.databases) return true;
  return (await indexedDB.databases()).some((d) => d.name === dbName(ns));
}
export async function destroy(ns) {
  if (namespace === ns && idb) { idb.close(); idb = null; }
  await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(dbName(ns)); r.onsuccess = res; r.onerror = () => rej(r.error); r.onblocked = res; });
}
/** Read every document of another namespace (used to copy guest data into an account). */
export async function readAll(ns) {
  const d = await openNs(ns);
  const rows = await req(d.transaction('docs').objectStore('docs').getAll());
  const keys = await req(d.transaction('dicts').objectStore('dicts').getAllKeys());
  const vals = await req(d.transaction('dicts').objectStore('dicts').getAll());
  d.close();
  const dicts = new Map(keys.map((k, i) => [k, vals[i]]));
  return rows.filter((r) => !r.deleted).map((r) => ({ col: r.col, id: r.id, data: r.data, dict: dicts.get(r.id), mtime: r.mtime }));
}

/** Take documents out of another namespace, without a trace (they have moved into an account). */
export async function prune(ns, rows) {
  const d = await openNs(ns);
  const tx = d.transaction(['docs', 'dicts'], 'readwrite');
  for (const r of rows) { tx.objectStore('docs').delete(`${r.col}/${r.id}`); if (r.col === 'entries') tx.objectStore('dicts').delete(r.id); }
  await done(tx);
  d.close();
}

// ---- reading ------------------------------------------------------------
export const all = (col) => [...mem[col].values()];
export const map = (col) => mem[col];
export const get = (col, id) => mem[col].get(id);
export const getDict = (id) => req(idb.transaction('dicts').objectStore('dicts').get(id));

// ---- writing ------------------------------------------------------------
/**
 * Save one document. `data` replaces the previous version.
 * For entries pass the dictionary data as `dict`; leave it undefined to keep what is stored.
 */
export function put(col, id, data, { dict, mtime } = {}) {
  return putMany([{ col, id, data, dict, mtime }]);
}
export async function putMany(items) {
  if (!items.length) return;
  const tx = idb.transaction(['docs', 'dicts'], 'readwrite');
  const docs = tx.objectStore('docs');
  const now = Date.now();
  for (const it of items) {
    const data = JSON.parse(JSON.stringify(it.data)); // drops undefined, which Firestore rejects
    data.id = it.id;
    mem[it.col].set(it.id, data);
    docs.put({ k: `${it.col}/${it.id}`, col: it.col, id: it.id, data, dirty: 1, mtime: it.mtime || now, rev: uid() });
    if (it.dict !== undefined) tx.objectStore('dicts').put(JSON.parse(JSON.stringify(it.dict)), it.id);
  }
  emit(...new Set(items.map((i) => i.col)));
  await done(tx);
  changed();
}
/** Merge fields into an existing document. */
export const patch = (col, id, fields) => put(col, id, { ...(mem[col].get(id) || {}), ...fields });

/** Delete. A small marker stays behind so other devices learn about the deletion. */
export async function remove(col, ids) {
  ids = [ids].flat();
  if (!ids.length) return;
  const tx = idb.transaction(['docs', 'dicts'], 'readwrite');
  for (const id of ids) {
    mem[col].delete(id);
    tx.objectStore('docs').put({ k: `${col}/${id}`, col, id, data: null, deleted: 1, dirty: 1, mtime: Date.now(), rev: uid() });
    if (col === 'entries') tx.objectStore('dicts').delete(id);
  }
  emit(col);
  await done(tx);
  changed();
}

// ---- sync support ---------------------------------------------------------
let changed = () => {};
export const onLocalChange = (fn) => { changed = fn; };

export async function dirtyDocs(limit = 400) {
  const rows = await req(idb.transaction('docs').objectStore('docs').index('dirty').getAll(1, limit));
  for (const r of rows) if (r.col === 'entries' && !r.deleted) r.dict = await getDict(r.id);
  return rows;
}
const count = (range) => (idb ? req(idb.transaction('docs').objectStore('docs').index('dirty').count(range)) : Promise.resolve(0));
export const dirtyCount = () => count(IDBKeyRange.lowerBound(1));

// Words the daily limit has no room for yet are flagged 2: safe here, left out of uploads for now.
export const waitingCount = () => count(2);
export async function hold(row) {
  const tx = idb.transaction('docs', 'readwrite');
  const cur = await req(tx.objectStore('docs').get(row.k));
  if (cur && cur.rev === row.rev) { cur.dirty = 2; tx.objectStore('docs').put(cur); }
  await done(tx);
}
export async function release() {
  if (!await waitingCount()) return;
  const tx = idb.transaction('docs', 'readwrite');
  const s = tx.objectStore('docs');
  for (const r of await req(s.index('dirty').getAll(2))) { r.dirty = 1; s.put(r); }
  await done(tx);
}

/** After a successful upload: clear the flag, unless the document changed again meanwhile. */
export async function markClean(rows) {
  const tx = idb.transaction('docs', 'readwrite');
  const s = tx.objectStore('docs');
  for (const r of rows) {
    const cur = await req(s.get(r.k));
    if (cur && cur.rev === r.rev) { cur.dirty = 0; s.put(cur); }
  }
  await done(tx);
}
/** Mark everything for upload again (used by "Upload everything again"). */
export async function markAllDirty() {
  const tx = idb.transaction('docs', 'readwrite');
  const s = tx.objectStore('docs');
  for (const r of await req(s.getAll())) { r.dirty = 1; s.put(r); }
  await done(tx);
  changed();
}

/** Apply documents pulled from Firestore. The most recent edit of a document wins. */
export async function applyRemote(items) {
  const tx = idb.transaction(['docs', 'dicts'], 'readwrite');
  const s = tx.objectStore('docs');
  const cols = new Set();
  let n = 0;
  for (const it of items) {
    const k = `${it.col}/${it.id}`;
    const cur = await req(s.get(k));
    if (cur && cur.rev === it.rev) continue;                    // our own upload coming back
    if (cur && cur.dirty && cur.mtime > it.mtime) continue;     // a newer local edit is waiting to upload
    s.put({ k, col: it.col, id: it.id, data: it.deleted ? null : it.data, deleted: it.deleted ? 1 : 0, dirty: 0, mtime: it.mtime, rev: it.rev });
    if (it.deleted) { mem[it.col].delete(it.id); if (it.col === 'entries') tx.objectStore('dicts').delete(it.id); }
    else { mem[it.col].set(it.id, it.data); if (it.dict !== undefined) tx.objectStore('dicts').put(it.dict, it.id); }
    cols.add(it.col);
    n++;
  }
  await done(tx);
  if (cols.size) emit(...cols);
  return n;
}
export const getMeta = (key) => req(idb.transaction('meta').objectStore('meta').get(key));
export async function setMeta(key, value) { const tx = idb.transaction('meta', 'readwrite'); tx.objectStore('meta').put(value, key); await done(tx); }

// ---- change events ----------------------------------------------------------
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(...cols) {
  cols.forEach((c) => pendingCols.add(c));
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => { emitQueued = false; const s = pendingCols; pendingCols = new Set(); listeners.forEach((fn) => { try { fn(s); } catch (e) { console.error(e); } }); });
}

// ---- shared cache for dictionary lookups (not personal, not synced) -----------
let cacheDb;
const cache = () => (cacheDb ||= openDb('awesomevocab-cache', (d) => d.createObjectStore('lookups')));
export async function cacheGet(key, maxAge) {
  try {
    const v = await req((await cache()).transaction('lookups').objectStore('lookups').get(key));
    return v && Date.now() - v.t < maxAge ? v.v : undefined;
  } catch { return undefined; }
}
export async function cachePut(key, v) {
  try { const tx = (await cache()).transaction('lookups', 'readwrite'); tx.objectStore('lookups').put({ t: Date.now(), v }, key); await done(tx); } catch { /* the cache is optional */ }
}
export async function cacheClear() { const tx = (await cache()).transaction('lookups', 'readwrite'); tx.objectStore('lookups').clear(); await done(tx); }

/** A stable id for this browser, so two devices never write the same history document. */
export function deviceId() {
  let d = null;
  try { d = localStorage.getItem('av-device'); if (!d) localStorage.setItem('av-device', d = uid().slice(0, 8)); } catch { d = 'nodevice'; }
  return d;
}
