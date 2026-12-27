// Google sign-in through Firebase Authentication.
//
// The Firebase code (about 440 KB) is loaded only when the project is configured. Sign-in uses
// a pop-up: Firebase's redirect method breaks on sites that Firebase itself does not host.

import { firebaseConfig, emulators, isConfigured } from './config.js';

let ready = null;
let auth = null;
let mod = null;
export let app = null;
export let user = null;
export let known = false; // whether Firebase has said who is signed in, or that nobody is
const listeners = new Set();
export const onUser = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Loads Firebase and resolves with the signed-in user, or null. */
export function init() {
  if (!isConfigured()) return Promise.resolve(null);
  return (ready ||= (async () => {
    const [{ initializeApp }, m] = await Promise.all([import('../../vendor/firebase-app.js'), import('../../vendor/firebase-auth.js')]);
    mod = m;
    app = initializeApp(firebaseConfig);
    auth = m.initializeAuth(app, { persistence: [m.indexedDBLocalPersistence, m.browserLocalPersistence], popupRedirectResolver: m.browserPopupRedirectResolver });
    if (emulators?.auth) m.connectAuthEmulator(auth, emulators.auth, { disableWarnings: true });
    return new Promise((res) => m.onAuthStateChanged(auth, (u) => { user = u; known = true; res(u); listeners.forEach((f) => f(u)); }));
  })().catch((e) => { ready = null; throw e; }));
}

const MESSAGES = {
  'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/user-cancelled': '',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/unauthorized-domain': `This address (${location.hostname}) is not on the authorized list. Add it in the Firebase console under Authentication, Settings, Authorized domains.`,
  'auth/operation-not-allowed': 'Google sign-in is not switched on. Enable it in the Firebase console under Authentication, Sign-in method.',
  'auth/configuration-not-found': 'Authentication is not set up in this Firebase project yet. Open Authentication in the Firebase console and press Get started.',
  'auth/admin-restricted-operation': 'New accounts are switched off. If this is your website, allow them in the Firebase console under Authentication, Settings, User actions.',
  'auth/network-request-failed': 'Google could not be reached. Check your connection and try again.',
  'auth/internal-error': 'Google\u2019s sign-in window could not start. An ad blocker, privacy extension or strict network may be blocking apis.google.com. Allow it for this site and try again.',
  'auth/invalid-api-key': 'The API key in scripts/firebase/config.js is wrong. Copy the configuration again from the Firebase console.',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The API key in scripts/firebase/config.js is wrong. Copy the configuration again from the Firebase console.',
};

export async function signIn() {
  await init();
  const p = new mod.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { return (await mod.signInWithPopup(auth, p)).user; } catch (e) {
    const m = MESSAGES[e.code];
    if (m === '') return null;
    throw new Error(m || `Sign-in failed (${e.code || e.message}).`);
  }
}
export async function signOut() { if (auth) await mod.signOut(auth); }
