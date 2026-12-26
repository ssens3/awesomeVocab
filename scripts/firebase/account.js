// Switching between "this device only" and a signed-in account.

import * as auth from './auth.js';
import * as sync from './sync.js';
import * as store from '../core/store.js';
import * as C from '../categories/categories.js';
import { applyTheme } from '../settings/theme.js';
import { toast, dialog } from '../core/ui.js';
import { h, plural } from '../core/util.js';
import { render } from '../core/router.js';

/** Open the right storage for the user (or guest) and start syncing. */
export async function enter(user) {
  if (!user) {
    sync.stop();
    if (store.currentNamespace() !== 'guest') await store.open('guest');
    await C.seed();
    applyTheme();
    return;
  }
  if (store.currentNamespace() !== user.uid) await store.open(user.uid);
  applyTheme();
  await sync.start(auth.app, user.uid);
  const first = sync.sync({ force: true }).then(afterSync);
  // The first visit on a device waits for the account's words; later visits show the local copy at once.
  if (!store.all('entries').length && !store.all('categories').length) await first;
}

/**
 * Starter categories are created only after the account has been read once, so a new device never
 * brings back categories you deleted or renamed. If the first sync failed, this runs on a later one.
 */
async function afterSync(ok) {
  if (!ok) return;
  applyTheme();
  if (!store.get('settings', 'app')?.seeded) { await C.seed(); await C.suggestMissing(); }
}
sync.onStatus((s) => { if (s.state === 'synced' && sync.active()) afterSync(true); });

export async function signInFlow() {
  try {
    const u = await auth.signIn();
    if (!u) return;
    await offerGuestData(u);
  } catch (e) { toast(e.message, 'error', { ms: 12000 }); }
}

/** Words collected before signing in can move into the account. */
export async function offerGuestData(u) {
  if (!await store.exists('guest')) return;
  const guest = (await store.readAll('guest')).filter((r) => r.col !== 'settings');
  const n = guest.filter((r) => r.col === 'entries').length;
  if (!n) return;
  const yes = await dialog({ title: 'Move your words into your account?', body: h('p', `This device has ${plural(n, 'entry', 'entries')} saved without an account. They can move into ${u.email || 'your account'}. Anything already in the account stays as it is.`), actions: [{ label: 'Not now', value: false }, { label: 'Move them', kind: 'primary', value: true }] });
  if (!yes) return;
  while (store.currentNamespace() !== u.uid) await new Promise((r) => setTimeout(r, 100));
  await sync.sync({ force: true });
  // untouched starter categories stay behind unless a word uses them
  const used = new Set(guest.filter((r) => r.col === 'entries').flatMap((r) => r.data.cats || []));
  await store.putMany(guest.filter((r) => !store.get(r.col, r.id) && (r.col !== 'categories' || !r.data.auto || used.has(r.id))).map(({ col, id, data, dict, mtime }) => ({ col, id, data, dict, mtime })));
  await store.destroy('guest');
  toast(`${plural(n, 'entry', 'entries')} moved into your account.`, 'good');
}

export async function signOutFlow() {
  const uid = auth.user?.uid;
  let wipe = false;
  await sync.sync({ force: true });
  const left = await store.dirtyCount();
  const ok = await dialog({ title: 'Sign out?', body: h('div.form', left ? h('p.notice', `${plural(left, 'change')} could not be uploaded yet. They stay on this device and upload the next time you sign in here.`) : h('p', 'Everything is saved in your account.'),
    left ? null : h('label.check', h('input', { type: 'checkbox', onchange: (e) => { wipe = e.target.checked; } }), 'Also remove my words from this device (use this on a shared computer)')),
  actions: [{ label: 'Cancel', value: false }, { label: 'Sign out', kind: 'primary', value: true }] });
  if (!ok) return;
  sync.stop();
  await auth.signOut();
  if (wipe && uid) { while (store.currentNamespace() === uid) await new Promise((r) => setTimeout(r, 50)); await store.destroy(uid); }
  toast('Signed out.');
}
export { render };
