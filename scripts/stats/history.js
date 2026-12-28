// The log of what you studied and searched. Every statistic is computed from these records.
//
// Reviews are grouped into one document per day and device, so a session of fifty cards costs
// a handful of Firestore writes instead of fifty.

import * as store from '../core/store.js';
import { dayKey, addDays, debounce } from '../core/util.js';

/**
 * One review: { t: time, id: entry, w: word, m: 'srs' | 'practice' | 'quiz', r: rating 1-4 (srs only),
 *               ok: remembered?, n: 1 when the word was new }
 */
export const logReview = (ev) => logAll([ev]);
/** Several answers at once: a matching question tells something about each of its words. */
export async function logAll(list) {
  if (!list.length) return;
  const day = dayKey(list[0].t);
  const id = `${day}_${store.deviceId()}`;
  const doc = store.get('studyHistory', id) || { day, events: [] };
  await store.put('studyHistory', id, { ...doc, events: [...doc.events, ...list] });
}
/** Take answers back. Accepts one time or several of the same day. */
export async function unlogReview(t) {
  const times = new Set([t].flat());
  const id = `${dayKey([...times][0])}_${store.deviceId()}`;
  const doc = store.get('studyHistory', id);
  if (doc) await store.put('studyHistory', id, { ...doc, events: doc.events.filter((e) => !times.has(e.t)) });
}
export const events = () => store.all('studyHistory').flatMap((d) => d.events || []).sort((a, b) => a.t - b.t);

export function newToday() { const k = dayKey(); return new Set(store.all('studyHistory').filter((d) => d.day === k).flatMap((d) => d.events).filter((e) => e.n && e.m === 'srs').map((e) => e.id)).size; }

/** Map of day -> { total, ok, ids } */
export function byDay(list = events()) {
  const m = new Map();
  for (const e of list) { const k = dayKey(e.t); const d = m.get(k) || { total: 0, ok: 0, ids: new Set() }; d.total++; if (e.ok) d.ok++; d.ids.add(e.id); m.set(k, d); }
  return m;
}
export function streaks(days = byDay()) {
  let current = 0;
  let k = dayKey();
  if (!days.has(k)) k = addDays(k, -1); // today still counts as open until midnight
  while (days.has(k)) { current++; k = addDays(k, -1); }
  let longest = 0, run = 0, prev = null;
  for (const d of [...days.keys()].sort()) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; longest = Math.max(longest, run); prev = d; }
  return { current, longest };
}
/** Latest answer for each entry. */
export function latest(list = events()) { const m = new Map(); for (const e of list) m.set(e.id, e); return m; }

// ---- searches (feed the recommendations) ------------------------------------------------------
let queue = [];
const flush = debounce(async () => {
  const items = queue; queue = [];
  const month = dayKey().slice(0, 7);
  const id = `${month}_${store.deviceId()}`;
  const doc = store.get('searchHistory', id) || { month, items: [] };
  await store.put('searchHistory', id, { ...doc, items: [...doc.items, ...items].slice(-400) });
}, 800);
export function logSearch(q, result) { queue.push({ t: Date.now(), q, r: result }); flush(); }
export const recentSearches = (n = 30) => store.all('searchHistory').flatMap((d) => d.items || []).sort((a, b) => b.t - a.t).slice(0, n);
