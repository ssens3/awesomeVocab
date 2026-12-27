// One shared connection to Firestore, for sync.js and quota.js.

import { emulators } from './config.js';

export let fs = null; // the Firestore module, loaded on first use
export let db = null;

export async function connect(app) {
  if (!fs) fs = await import('../../vendor/firebase-firestore-lite.js');
  if (!db) { db = fs.getFirestore(app); if (emulators?.firestore) fs.connectFirestoreEmulator(db, ...emulators.firestore); }
}
/** Does this error carry the given Firestore code, such as 'permission-denied'? */
export const isCode = (e, code) => String(e?.code || '').includes(code);
