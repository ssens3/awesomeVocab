// Keeps this device and Firestore in step.
//
//   push  documents changed here are written in batches, stamped with the server's clock
//   pull  asks each collection only for documents stamped after the last one we saw
//
// A session therefore costs a few reads plus whatever really changed, instead of one read for
// every word you own. That is what keeps a large dictionary inside the free daily quota.

import * as store from '../core/store.js';
import { emulators } from './config.js';
import { debounce, sleep } from '../core/util.js';

let fs = null;        // the Firestore module
let db = null;
let uid = null;
let running = null;
let again = false;
let blockedUntil = 0; // set when the free quota is used up or access is refused
export const status = { state: 'local', message: 'Saved on this device only', last: 0 };
const listeners = new Set();
export const onStatus = (fn) => { listeners.add(fn); fn(status); return () => listeners.delete(fn); };
function set(state, message) { Object.assign(status, { state, message }); if (state === 'synced') status.last = Date.now(); listeners.forEach((f) => f(status)); }

// These fields are stored as JSON text. Firestore cannot hold lists inside lists, and indexing
// every field of a long dictionary entry would waste the free storage.
const PACKED = { entries: ['dict'], studyHistory: ['events'], searchHistory: ['items'] };
const pack = (col, data, dict) => { const o = { ...data }; if (dict !== undefined) o.dict = dict; for (const k of PACKED[col] || []) if (o[k] !== undefined) o[k] = JSON.stringify(o[k]); return o; };
function unpack(col, raw) { const o = { ...raw }; for (const k of PACKED[col] || []) if (typeof o[k] === 'string') o[k] = JSON.parse(o[k]); const { dict, updatedAt, mtime, rev, ...data } = o; return { data, dict }; }

export async function start(app, userId) {
  if (!fs) fs = await import('../../vendor/firebase-firestore-lite.js');
  if (!db) { db = fs.getFirestore(app); if (emulators?.firestore) fs.connectFirestoreEmulator(db, ...emulators.firestore); }
  uid = userId;
  blockedUntil = 0;
}
export function stop() { uid = null; set('local', 'Saved on this device only'); }
export const active = () => !!uid;

/** Run one full round. Calls made meanwhile are folded into one more round. */
export function sync({ force = false } = {}) {
  if (!uid) return Promise.resolve(false);
  if (running) { again = true; return running; }
  if (!force && Date.now() < blockedUntil) return Promise.resolve(false);
  if (!navigator.onLine) { set('offline', 'Offline. Changes are saved here and will upload later'); return Promise.resolve(false); }
  running = (async () => {
    set('syncing', 'Syncing');
    try {
      do { again = false; await push(); await pull(); } while (again && uid);
      if (uid) set('synced', 'Synced');
      return true;
    } catch (e) { return fail(e); } finally { running = null; }
  })();
  return running;
}
function fail(e) {
  console.warn('sync', e);
  const code = String(e.code || '');
  if (code.includes('resource-exhausted')) { blockedUntil = Date.now() + 3600000; set('error', 'The free daily quota is used up. Changes are safe on this device and will upload after the reset'); }
  else if (code.includes('permission-denied')) { blockedUntil = Date.now() + 300000; set('error', 'Firestore refused access. Check that firestore.rules is published (SETUP.md, step 5)'); }
  else if (code.includes('not-found')) { blockedUntil = Date.now() + 300000; set('error', 'The Firestore database does not exist yet (SETUP.md, step 4)'); }
  else if (code.includes('unauthenticated')) set('error', 'Your sign-in expired. Sign out and in again');
  else set('error', navigator.onLine ? 'Could not sync. Trying again soon' : 'Offline. Changes are saved here and will upload later');
  return false;
}
const ref = (col, id) => fs.doc(db, 'users', uid, col, id);

async function push() {
  for (;;) {
    const rows = await store.dirtyDocs(300);
    if (!rows.length || !uid) return;
    // Firestore takes up to 500 writes and about 10 MB per batch; stay well below both
    let batch = fs.writeBatch(db), group = [], size = 0;
    const commit = async () => { if (!group.length) return; await batch.commit(); await store.markClean(group); batch = fs.writeBatch(db); group = []; size = 0; };
    for (const r of rows) {
      const base = { mtime: r.mtime, rev: r.rev, updatedAt: fs.serverTimestamp() };
      const body = r.deleted ? { deleted: true, ...base } : { ...pack(r.col, r.data, r.dict), ...base };
      const n = JSON.stringify(body).length;
      if (n > 900000) { console.warn('too large to sync', r.k); await store.markClean([r]); continue; }
      if (size + n > 3000000 || group.length >= 200) await commit();
      batch.set(ref(r.col, r.id), body);
      group.push(r); size += n;
    }
    await commit();
    if (rows.length < 300) return;
  }
}

const PAGE = 200;
async function pull() {
  for (const col of store.COLLECTIONS) {
    for (;;) {
      if (!uid) return;
      const cur = await store.getMeta('cursor:' + col);
      const parts = [fs.orderBy('updatedAt'), fs.limit(PAGE)];
      if (cur) parts.unshift(fs.where('updatedAt', '>', new fs.Timestamp(cur.s, cur.n)));
      const snap = await fs.getDocs(fs.query(fs.collection(db, 'users', uid, col), ...parts));
      if (snap.empty) break;
      const items = snap.docs.map((d) => { const raw = d.data(); return raw.deleted ? { col, id: d.id, deleted: true, mtime: raw.mtime, rev: raw.rev } : { col, id: d.id, mtime: raw.mtime, rev: raw.rev, ...unpack(col, raw) }; });
      await store.applyRemote(items);
      const last = snap.docs[snap.docs.length - 1].data().updatedAt;
      await store.setMeta('cursor:' + col, { s: last.seconds, n: last.nanoseconds });
      if (snap.size < PAGE) break;
    }
  }
}

/** Forget what has been pulled and read everything again. */
export async function resync() { for (const c of store.COLLECTIONS) await store.setMeta('cursor:' + c, null); return sync({ force: true }); }

/** Permanently delete every document of this account from Firestore. */
export async function wipeCloud(onprogress = () => {}) {
  let n = 0;
  for (const col of store.COLLECTIONS) {
    for (;;) {
      const snap = await fs.getDocs(fs.query(fs.collection(db, 'users', uid, col), fs.limit(200)));
      if (snap.empty) break;
      const b = fs.writeBatch(db);
      snap.docs.forEach((d) => b.delete(d.ref));
      await b.commit();
      onprogress(n += snap.size);
      await sleep(50);
    }
  }
}

// ---- when to sync --------------------------------------------------------------------------------
const soon = debounce(() => sync(), 2500);
store.onLocalChange(() => { if (uid) { if (status.state !== 'syncing') set('pending', 'Saving'); soon(); } });
addEventListener('online', () => sync({ force: true }));
addEventListener('offline', () => { if (uid) set('offline', 'Offline. Changes are saved here and will upload later'); });
document.addEventListener('visibilitychange', () => { if (!uid) return; if (document.visibilityState === 'hidden') sync(); else if (Date.now() - status.last > 20000) sync(); });
setInterval(() => { if (uid && document.visibilityState === 'visible') sync(); }, 4 * 60000);
