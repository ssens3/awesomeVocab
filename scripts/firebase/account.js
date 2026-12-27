// Switching between "this device only" and a signed-in account.

import * as auth from './auth.js';
import * as sync from './sync.js';
import * as store from '../core/store.js';
import * as quota from '../quota/quota.js';
import * as C from '../categories/categories.js';
import * as E from '../entries/entries.js';
import { applyTheme } from '../settings/theme.js';
import { toast, dialog } from '../core/ui.js';
import { h, plural, uniq } from '../core/util.js';
import { render } from '../core/router.js';

/** Open the right storage for the user (or guest) and start syncing. */
export async function enter(user) {
  quota.wait();
  if (!user) {
    sync.stop();
    if (store.currentNamespace() !== 'guest') await store.open('guest');
    await quota.startGuest();
    await C.seed();
    applyTheme();
    return;
  }
  if (store.currentNamespace() !== user.uid) await store.open(user.uid);
  applyTheme();
  await sync.start(auth.app, user.uid);
  quota.start(user.uid).catch((e) => console.warn('quota', e)); // new words wait for it, reading does not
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

/** Words saved in this browser while signed out. */
export async function guestWords() {
  if (!await store.exists('guest')) return [];
  return (await store.readAll('guest')).filter((r) => r.col === 'entries').sort((a, b) => (a.data.added || 0) - (b.data.added || 0));
}

/**
 * Words collected before signing in can move into the account. They count like any other new word,
 * so what is over today's limit stays in this browser and can move on another day (Settings).
 */
export async function offerGuestData(u) {
  if (!(await guestWords()).length) return;
  while (store.currentNamespace() !== u.uid) await new Promise((r) => setTimeout(r, 100));
  await sync.sync({ force: true });
  await quota.counts().catch(() => false);
  const entries = await guestWords();
  const keys = new Set(E.all().map((e) => e.key));
  const fresh = uniq(entries.map((r) => r.data.key)).filter((k) => !keys.has(k)).length;
  const q = quota.info();
  const over = q.counted && fresh > q.left;
  const n = plural(entries.length, 'entry', 'entries');
  if (over && !q.left && fresh === uniq(entries.map((r) => r.data.key)).length) return void toast(`This browser has ${n} saved without an account. You can move them into your account ${quota.resetText(q)}, under Settings.`, 'info', { ms: 12000 });
  const yes = await dialog({ title: 'Move your words into your account?', body: h('div.form', h('p', `This device has ${n} saved without an account. They can move into ${u.email || 'your account'}. Anything already in the account stays as it is.`),
    over ? h('p.notice', `They contain ${plural(fresh, 'new word')}, and you can add ${q.left} more today. The rest stay in this browser, and you can move them ${quota.resetText(q)} under Settings.`) : null), actions: [{ label: 'Not now', value: false }, { label: over ? `Move ${plural(q.left, 'word')} now` : 'Move them', kind: 'primary', value: true }] });
  if (!yes) return;
  try {
    const { moved, left } = await moveGuestData();
    toast(`${plural(moved, 'entry', 'entries')} moved into your account.${left ? ` ${plural(left, 'entry waits', 'entries wait')} in this browser for your next daily allowance.` : ''}`, 'good', { ms: 8000 });
  } catch (e) { toast(e.message, 'error', { ms: 12000 }); }
}
async function moveGuestData() {
  const guest = (await store.readAll('guest')).filter((r) => r.col !== 'settings');
  const entries = guest.filter((r) => r.col === 'entries').sort((a, b) => (a.data.added || 0) - (b.data.added || 0)).map(({ col, id, data, dict, mtime }) => { const { day, from, ...own } = data; return { col, id, data: own, dict, mtime }; });
  const already = new Set(entries.filter((r) => store.get('entries', r.id)).map((r) => r.id));
  const stay = new Set([...await E.admit(entries.filter((r) => !already.has(r.id)), { partial: true })].map((r) => r.id));
  const goes = entries.filter((r) => !stay.has(r.id));
  // untouched starter categories stay behind unless a word uses them
  const used = new Set(goes.flatMap((r) => r.data.cats || []));
  const about = (r) => ['personal', 'cards'].includes(r.col);
  const rest = guest.filter((r) => r.col !== 'entries' && !(about(r) && stay.has(r.id)));
  await store.putMany([...goes, ...rest].filter((r) => !store.get(r.col, r.id) && (r.col !== 'categories' || !r.data.auto || used.has(r.id))).map(({ col, id, data, dict, mtime }) => ({ col, id, data, dict, mtime })));
  // what has moved leaves this browser's signed-out storage; categories stay while words that use them do
  if (!stay.size) await store.destroy('guest');
  else await store.prune('guest', [...goes, ...rest.filter((r) => !['categories', 'categoryImages'].includes(r.col))]);
  return { moved: goes.length - already.size, left: stay.size };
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
  quota.wait();
  await auth.signOut();
  if (wipe && uid) { while (store.currentNamespace() === uid) await new Promise((r) => setTimeout(r, 50)); await store.destroy(uid); }
  toast('Signed out.');
}
export { render };
