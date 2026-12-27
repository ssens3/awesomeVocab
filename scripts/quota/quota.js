// New words a day.
//
// Everyone except the owner may add 50 new words a day. A word counts once, however many meanings
// are saved with it, and words that are in the dictionary already do not count.
//
// This file is the polite half: it counts a word before saving it and explains when the day is
// full. The half that cannot be avoided is in firestore.rules, which Google's servers apply to
// every request. They accept a new word only if it is on the day's list, and the list only if it
// is today's by the server's own clock, has at most 50 words and has lost none.
//
//   users/{uid}/usage/clock   which day it is for this person: { date, start, offset }
//   users/{uid}/usage/{day}   the words counted that day: { date, words: ['key|word', ...] }
//   owners/{uid}              made by hand in the Firebase console; that account has no limit

import * as store from '../core/store.js';
import { fs, db, isCode } from '../firebase/cloud.js';
import { plural, uniq, sleep, fmtSpan } from '../core/util.js';

/** What the pages show. dailyLimit() in firestore.rules is what counts, so change both together. */
export const DAILY_LIMIT = 50;

const MIN = 60000, DAY = 86400000;
const GAP = 23 * 3600000; // the shortest day there is, when summer time begins

// ---- which day is it ---------------------------------------------------------------------------------
// A date is the number of milliseconds at midnight UTC of that date, whatever the time zone.
const dateOf = (t, offset) => Math.floor((t + offset * MIN) / DAY) * DAY;
const keepIn = (x) => Math.max(-720, Math.min(840, x));
/** Minutes ahead of UTC at a moment, for example 420 in Bangkok. */
export const localOffset = (t) => -Math.round(new Date(t).getTimezoneOffset());

/**
 * The day to count on at the moment `now`, given the clock saved last.
 * Normally the local date. After a flight the day may run a little longer, because the rules
 * start a new one only 23 hours after the last one began.
 */
export function planDay(clock, now, offsetAt = localOffset) {
  const tz = keepIn(offsetAt(now));
  const today = dateOf(now, tz);
  const fresh = (offset) => ({ date: today, start: today - offset * MIN, offset, isNew: true, changed: true });
  if (!clock) return fresh(tz);
  if (today > clock.date) {
    if (today - tz * MIN >= clock.start + GAP) return fresh(tz);
    const later = keepIn(Math.floor((today - clock.start - GAP) / MIN)); // flew east: begin the day later
    if (today - later * MIN >= clock.start + GAP && dateOf(now, later) === today) return fresh(later);
  }
  // still the same day, perhaps seen from another time zone
  if (dateOf(now, clock.offset) === clock.date) return { ...clock, isNew: false, changed: false };
  const offset = today === clock.date ? tz : today > clock.date ? keepIn(Math.ceil((clock.date + DAY - now) / MIN) - 1) : keepIn(Math.ceil((clock.date - now) / MIN));
  return { ...clock, offset, isNew: false, changed: true };
}
/** When the next day begins: local midnight, or a little later after a flight. */
export function resetTime(clock, now, offsetAt = localOffset) {
  const day = planDay(clock, now, offsetAt);
  const midnight = (guess) => day.date + DAY - offsetAt(guess) * MIN;
  const a = midnight(now), b = midnight(a); // they differ when the clocks change tonight
  const begins = [Math.min(a, b), Math.max(a, b)].find((t) => dateOf(t, offsetAt(t)) > day.date) ?? Math.max(a, b);
  return Math.max(begins, day.start + GAP);
}

// ---- state --------------------------------------------------------------------------------------------
//   off      Firebase is not set up: a private copy on one device, no limit
//   unknown  signed in or signing in, and it is not known yet whether this is the owner
//   guest    signed out: the same limit, kept in this browser only (nothing reaches the database)
//   limited  a signed-in account
//   owner    listed in `owners`
let mode = 'off';
let uid = null;
let clock = null;
let words = [];     // the list of the day in `clock`
let skew = 0;       // how far this device's clock is behind the server's
let problem = null; // why the account could not be checked
let ready = Promise.resolve();
let open = () => {};
let timer = 0;

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function emit() {
  clearTimeout(timer);
  const i = info();
  if (i.counted) timer = setTimeout(emit, Math.min(Math.max(i.resetAt - now(), 0) + 1000, 2 ** 31 - 1)); // midnight
  listeners.forEach((fn) => { try { fn(i); } catch (e) { console.error(e); } });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') emit(); });

export const now = () => Date.now() + skew;
export function info() {
  if (mode !== 'limited' && mode !== 'guest') return { mode, counted: false, problem };
  const t = now();
  const used = planDay(clock, t).isNew ? 0 : words.length;
  return { mode, counted: true, used, limit: DAILY_LIMIT, left: Math.max(0, DAILY_LIMIT - used), resetAt: resetTime(clock, t), problem };
}
export const isFull = () => { const i = info(); return i.counted && !i.left; };
export const isOwner = () => mode === 'owner';
export const isGuest = () => mode === 'guest';

/** While it is not known who is signed in: at start-up and when the account changes. */
export function wait() { uid = null; mode = 'unknown'; clock = null; words = []; problem = null; ready = new Promise((r) => { open = r; }); emit(); }
/** Google's sign-in code could not be loaded, for example offline: go by the last visit. */
export async function assume(namespace) {
  if (mode !== 'unknown') return;
  if (namespace === 'guest') return void await startGuest();
  const s = await store.getMeta('quota');
  if (mode === 'unknown' && s?.mode) { mode = s.mode; clock = s.clock; words = s.words || []; }
  open(); emit();
}

/** Signed out: count in this browser. */
export async function startGuest() {
  if (mode === 'off') return;
  uid = null; mode = 'guest'; problem = null;
  await readHere();
  open(); emit();
}
async function readHere() { const s = await store.getMeta('quota'); clock = s?.clock || null; words = s?.words || []; }

/** Signed in: find out whether this is the owner, and how much of today is used. */
export async function start(userId) {
  uid = userId; mode = 'unknown'; problem = null; clock = null; words = [];
  const s = await store.getMeta('quota'); // what was known at the last visit, for a start without connection
  if (uid !== userId) return;
  if (s?.mode) { mode = s.mode; clock = s.clock; words = s.words || []; }
  emit();
  await check();
  open();
}
const place = (...path) => fs.doc(db, ...path);
const usage = (name) => place('users', uid, 'usage', name);
const save = () => (uid ? store.setMeta('quota', { mode, clock, words }).catch(() => {}) : null);

async function check() {
  const me = uid;
  if (!me || !fs) return;
  try {
    const owner = (await fs.getDoc(place('owners', me))).exists();
    if (uid !== me) return;
    if (owner) { mode = 'owner'; clock = null; words = []; } else {
      await readDay();
      // Is it really a new day, or is this device's clock wrong? Ask before showing 0/50.
      if (clock && planDay(clock, now()).isNew) await askTime();
      if (uid !== me) return;
      mode = 'limited';
    }
    problem = null;
    save();
  } catch (e) { if (uid !== me) return; problem = explain(e); console.warn('quota', e); }
  emit();
}
const toClock = (d) => ({ date: d.date.toMillis(), start: d.start.toMillis(), offset: d.offset });
async function readDay() {
  const me = uid;
  if (clock && !planDay(clock, now()).isNew) { // still the day we know: only its list can have changed
    const l = await fs.getDoc(usage(String(clock.date)));
    if (uid === me && l.exists()) words = l.data().words;
    return;
  }
  const c = await fs.getDoc(usage('clock'));
  const next = c.exists() ? toClock(c.data()) : null;
  const l = next && await fs.getDoc(usage(String(next.date)));
  if (uid !== me) return;
  clock = next;
  words = l?.exists() ? l.data().words : [];
  // the server wrote this clock earlier, so a device that thinks it is earlier still is wrong
  if (c.exists()) skew = Math.max(skew, c.data().updatedAt.toMillis() - Date.now());
}
/** Another device may have added words. Called after each sync; `all` also asks again who the owner is. */
export async function refresh(all = false) {
  if (!uid) return;
  if (all || mode === 'unknown') return void await check();
  if (mode === 'limited') { try { await readDay(); save(); } catch { /* the next claim reads it anyway */ } emit(); }
}

/** Are new words counted for this person? Waits until that is known. */
export async function counts() {
  if (mode === 'unknown') {
    await Promise.race([ready, sleep(10000)]);
    if (mode === 'unknown') await check();
    if (mode === 'unknown') throw problem || new Error('Your account could not be checked yet. Try again in a moment.');
  }
  return mode === 'limited' || mode === 'guest';
}

// ---- counting ----------------------------------------------------------------------------------------------
/** How a word is written in the list. Capital letters make no difference, so "Polish" and "polish" are one. */
export const nameOf = (e) => `${e.key}|${/^[\x20-\x7e]*$/.test(e.word) ? e.word.toLowerCase() : e.word}`;

export class LimitError extends Error {
  constructor(wanted) {
    super(limitText(wanted));
    this.code = 'limit';
    this.wanted = wanted;
  }
}
export const isLimit = (e) => e?.code === 'limit';

let queue = Promise.resolve();
/**
 * Count words before they are saved. Words already on today's list are free.
 * Without room for all of them nothing is counted and LimitError is thrown; with `partial`, as many
 * as fit are counted and the others come back in `refused`.
 * Returns { day, refused }: `day` goes into each entry, so the server can find the word on the list.
 */
export function claim(names, { partial = false } = {}) {
  const p = queue.then(() => run(uniq(names), partial));
  queue = p.catch(() => {});
  return p;
}
async function run(names, partial) {
  if (!names.length || !await counts()) return { day: null, refused: [] };
  return mode === 'guest' ? countHere(names, partial) : countInCloud(names, partial);
}
function pick(names, have, partial) {
  const fresh = names.filter((n) => !have.includes(n));
  const room = Math.max(0, DAILY_LIMIT - have.length);
  if (fresh.length > room && !partial) throw new LimitError(fresh.length);
  return { take: fresh.slice(0, room), refused: fresh.slice(room) };
}

async function countHere(names, partial) {
  await readHere(); // another tab may have added words
  const day = planDay(clock, now());
  const have = day.isNew ? [] : words;
  const { take, refused } = pick(names, have, partial);
  if (take.length) { clock = { date: day.date, start: day.start, offset: day.offset }; words = [...have, ...take]; await store.setMeta('quota', { clock, words }); }
  emit();
  return { day: null, refused };
}

async function countInCloud(names, partial) {
  if (!planDay(clock, now()).isNew && names.every((n) => words.includes(n))) return { day: String(clock.date), refused: [] };
  const me = uid;
  for (let tries = 0; ; tries++) {
    try {
      const r = await fs.runTransaction(db, (t) => add(t, names, partial));
      if (uid !== me) throw new Error('The account changed while the word was being added. Try again.');
      ({ clock, words } = r);
      problem = null;
      save(); emit();
      return { day: String(r.clock.date), refused: r.refused };
    } catch (e) {
      if (isLimit(e)) { if (uid === me) await refresh(); throw new LimitError(e.wanted); }
      if (!isCode(e, 'permission-denied') || tries > 3) throw explain(e);
      // Refused: this device's clock is wrong, or another device was quicker. Get the server's time, then look again.
      try { if (!tries) await askTime(); else await sleep(200 * tries * (0.5 + Math.random())); } catch (x) { throw explain(x); }
    }
  }
}
/** Read the list and write it back with the new words, all or nothing. */
async function add(t, names, partial) {
  const c = await t.get(usage('clock'));
  const day = planDay(c.exists() ? toClock(c.data()) : null, now());
  const id = String(day.date);
  const l = await t.get(usage(id));
  const have = l.exists() ? l.data().words : [];
  const { take, refused } = pick(names, have, partial);
  const next = { date: day.date, start: day.start, offset: day.offset };
  if (!take.length) return { clock: day.isNew ? null : next, words: have, refused };
  const at = (ms) => fs.Timestamp.fromMillis(ms);
  if (day.changed) t.set(usage('clock'), { date: at(day.date), start: at(day.start), offset: day.offset, updatedAt: fs.serverTimestamp() });
  t.set(usage(id), { date: at(day.date), words: [...have, ...take], updatedAt: fs.serverTimestamp() });
  return { clock: next, words: [...have, ...take], refused };
}
async function askTime() {
  const before = Date.now();
  await fs.setDoc(usage('ping'), { updatedAt: fs.serverTimestamp() });
  const after = Date.now();
  skew = (await fs.getDoc(usage('ping'))).data().updatedAt.toMillis() - (before + after) / 2;
}

/** Which words were counted on earlier days? Lets a backup of this account come back without counting twice. */
export async function countedOn(days) {
  const found = new Map();
  if (mode !== 'limited') return found;
  for (const d of uniq(days.filter((x) => /^\d{12,14}$/.test(x))).slice(0, 400)) {
    const l = await fs.getDoc(usage(d)).catch(() => null);
    if (l?.exists()) found.set(d, new Set(l.data().words));
  }
  return found;
}

/**
 * Firestore refused an entry although the word was saved here, for example one added while the
 * account had no limit. Returns the proof it needs, or null when it has to wait for another day.
 */
export async function settle(id, entry) {
  if (!await counts()) return null;
  const name = nameOf(entry);
  const twin = store.all('entries').find((e) => e.id !== id && e.day && e.day !== entry.day && nameOf(e) === name);
  if (twin) return { day: twin.day };
  const { day, refused } = await claim([name], { partial: true });
  return refused.length ? null : { day };
}

/** For "Delete all my data": remove the lists that are old enough. Today's stays, so the count cannot be reset. */
export async function wipe() {
  if (!uid) return;
  const all = await fs.getDocs(fs.collection(db, 'users', uid, 'usage'));
  for (const d of all.docs) if (/^\d+$/.test(d.id) && +d.id < now() - 2 * DAY - 60000) await fs.deleteDoc(d.ref);
}

function explain(e) {
  const text = isCode(e, 'permission-denied') ? 'The database refused to count new words. If this is your website, publish the current firestore.rules in the Firebase console (SETUP.md, step 6).'
    : isCode(e, 'resource-exhausted') ? 'This website has used up its free database allowance for today, so new words cannot be added right now. Your saved words are safe. Try again tomorrow.'
      : !navigator.onLine || isCode(e, 'unavailable') || /fetch|network/i.test(e?.message || '') ? 'Adding new words needs a connection, because they are counted in your account. Everything you have saved works offline.'
        : e?.message || 'New words could not be counted. Try again.';
  return Object.assign(new Error(text), { code: e?.code });
}

// ---- wording --------------------------------------------------------------------------------------------------
/** "after midnight (in 5 hours)" */
export function resetText(i = info()) {
  const at = new Date(i.resetAt);
  const midnight = !at.getHours() && !at.getMinutes();
  return `after ${midnight ? 'midnight' : at.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })} (in ${fmtSpan(Math.max(MIN, i.resetAt - now()))})`;
}
export const usedText = (i = info()) => `${i.used}/${i.limit} words used today`;
/** Added to a confirmation, so the count is in view on a phone too. */
export const usedNote = () => { const i = info(); return i.counted ? ` ${usedText(i)}.` : ''; };
export function limitText(wanted = 1) {
  const i = info();
  if (!i.counted) return '';
  if (i.left) return `You can add ${plural(i.left, 'more word')} today, and this needs ${wanted}. The count starts again ${resetText(i)}.`;
  return `You have added ${i.limit} new words today, which is the daily limit. You can add more ${resetText(i)}.`;
}
