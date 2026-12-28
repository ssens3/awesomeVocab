// Spaced repetition with FSRS (Free Spaced Repetition Scheduler), via the ts-fsrs library.
//
// FSRS keeps two numbers per card: stability (how many days until recall drops to 90%) and
// difficulty (1 to 10). After each answer it predicts when you are about to forget and
// schedules the next review for that moment.

import { fsrs, createEmptyCard, Rating, State } from '../../vendor/ts-fsrs.js';
import * as store from '../core/store.js';
import { settings } from '../settings/settings.js';
import { fmtSpan, fmtDate, plural, DAY } from '../core/util.js';
import { logReview, logAll, newToday, unlogReview } from '../stats/history.js';

export const RATINGS = [[Rating.Again, 'Again', 'I forgot it'], [Rating.Hard, 'Hard', 'Right, with effort'], [Rating.Good, 'Good', 'Right'], [Rating.Easy, 'Easy', 'Instantly']];

const engine = () => fsrs({ request_retention: Math.min(0.97, Math.max(0.7, settings().study.retention)), enable_fuzz: true, enable_short_term: true });
const load = (c) => (c ? { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined } : createEmptyCard(new Date()));
const dump = (c) => ({ due: +c.due, last_review: c.last_review ? +c.last_review : null, stability: c.stability, difficulty: c.difficulty, elapsed_days: c.elapsed_days, scheduled_days: c.scheduled_days, learning_steps: c.learning_steps, reps: c.reps, lapses: c.lapses, state: c.state });

export const card = (id) => store.get('cards', id);
export const isDue = (id, now = Date.now()) => { const c = card(id); return !!c && c.due <= now; };
export const dueEntries = (now = Date.now()) => store.all('entries').filter((e) => isDue(e.id, now)).sort((a, b) => card(a.id).due - card(b.id).due);
export const newEntries = () => store.all('entries').filter((e) => !card(e.id)).sort((a, b) => a.added - b.added);
export const newAllowance = () => Math.max(0, settings().study.newPerDay - newToday());

/** What a review session holds now: everything due, plus today's remaining share of new words. */
export const queue = () => [...dueEntries(), ...newEntries().slice(0, newAllowance())];

/** Next interval for each answer, shown on the buttons: { 1: '10 minutes', ... } */
export function preview(id) {
  const now = new Date();
  const r = engine().repeat(load(card(id)), now);
  return Object.fromEntries(RATINGS.map(([v]) => [v, fmtSpan(r[v].card.due - now)]));
}

/** Move a card to its next date. Used for words and for word parts. Returns { ok, isNew, t, undo }. */
export async function grade(id, rating) {
  const now = new Date();
  const before = card(id);
  const { card: next } = engine().next(load(before), now, rating);
  const ok = rating !== Rating.Again;
  await store.put('cards', id, { ...dump(next), seen: (before?.seen || 0) + 1, right: (before?.right || 0) + (ok ? 1 : 0), first: before?.first || +now });
  return { ok, isNew: !before, t: +now, undo: () => (before ? store.put('cards', id, before) : store.remove('cards', id)) };
}
/** Record an answer. Returns a function that undoes it. */
export async function answer(entry, rating) {
  const { ok, isNew, t, undo } = await grade(entry.id, rating);
  await logReview({ t, id: entry.id, w: entry.word, m: 'srs', r: rating, ok, ...(isNew ? { n: 1 } : {}) });
  return async () => { await undo(); await unlogReview(t); };
}
/** Practice outside the schedule: goes into the history and statistics, never moves a due date. */
export async function practice(entry, ok) {
  const t = Date.now();
  await logReview({ t, id: entry.id, w: entry.word, m: 'practice', ok });
  return () => unlogReview(t);
}

/** One matching card holds several words: each gets its own grade or practice mark. list: [{ entry, ok, rating }] */
export async function answerAll(list, srs) {
  const undo = [], log = [];
  const t0 = Date.now();
  for (const [i, { entry, ok, rating }] of list.entries()) {
    const t = t0 + i; // every answer in the history has its own time
    if (!srs) { log.push({ t, id: entry.id, w: entry.word, m: 'practice', ok }); continue; }
    const g = await grade(entry.id, rating ?? (ok ? Rating.Good : Rating.Again));
    undo.unshift(g.undo);
    log.push({ t, id: entry.id, w: entry.word, m: 'srs', r: rating ?? (ok ? Rating.Good : Rating.Again), ok: g.ok, ...(g.isNew ? { n: 1 } : {}) });
  }
  await logAll(log);
  return async () => { for (const u of undo) await u(); await unlogReview(log.map((x) => x.t)); };
}

export function stateName(c) { return c ? ({ [State.New]: 'New', [State.Learning]: 'Learning', [State.Review]: 'Review', [State.Relearning]: 'Relearning' })[c.state] : 'New'; }
export function cardStatus(id) {
  const c = card(id);
  if (!c) return { text: 'Not studied yet.', detail: '' };
  const wait = c.due - Date.now();
  return {
    text: wait <= 0 ? 'Due for review now.' : `Next review in ${fmtSpan(wait)}.`,
    detail: `${plural(c.seen || c.reps, 'review')}, ${c.right || 0} remembered. Last on ${fmtDate(c.last_review)}. Difficulty ${c.difficulty.toFixed(1)} of 10, memory lasts about ${plural(Math.max(1, Math.round(c.stability)), 'day')}.`,
  };
}
/** Well learned: the memory is expected to last three weeks or more. */
export const isMature = (c) => c && c.state === State.Review && c.stability >= 21;
export const dueWithin = (days) => { const t = Date.now() + days * DAY; return store.all('cards').filter((c) => c.due <= t && store.get('entries', c.id)).length; };
