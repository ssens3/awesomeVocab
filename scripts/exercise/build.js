// Putting a session together: which word gets which type of question.
//
// Types that few words can serve are given out first, so the planned mix is met whenever your words allow
// it. A word comes up once; only when a set asks for more questions than it has words does one return,
// and then with another type of question. When there is not enough information, fewer questions are made
// and the person is told why. Nothing is filled up with guesses.

import * as E from '../entries/entries.js';
import * as F from '../flashcards/scheduler.js';
import { material } from './material.js';
import { maker, can } from './questions.js';
import { plan, spread } from './plan.js';
import { TYPES, MAX_BUILT } from './types.js';
import { shuffle, collator, plural, uniq } from '../core/util.js';

const SIMPLE = new Set(['show', 'recall']);
const FEW = { multi: 'have several meanings or synonyms on file', use: 'have a meaning that fits this type', match: 'have meanings that differ enough to be matched' };

/** Put entries in the order a person chose. */
export function sorted(entries, order = 'random') {
  if (order === 'az') return [...entries].sort((a, b) => collator.compare(E.shown(a), E.shown(b)));
  if (order === 'new') return [...entries].sort((a, b) => b.added - a.added);
  if (order === 'weak') return [...entries].sort((a, b) => (F.card(a.id)?.stability ?? -1) - (F.card(b.id)?.stability ?? -1));
  return shuffle(entries);
}

/**
 * @param cfg      a set or the options of one session (see types.js)
 * @param entries  the words to ask about
 * @param keep     entries come in a fixed order (a review session), and each must appear
 * @returns { items: [{ id, ids?, q? }], notes: [text] }  q is left out for the two classic card types
 */
export async function build(cfg, entries, { keep = false, all = E.all() } = {}) {
  const words = keep ? entries : sorted(entries, cfg.order);
  const cover = keep || !cfg.count;                 // one card for every word
  const types = cfg.types;
  if (!words.length) return { items: [], notes: [] };
  if (types.every((t) => SIMPLE.has(t))) {
    const n = cover ? words.length : Math.min(cfg.count, words.length);
    const seq = plan(n, cfg);
    return { items: words.slice(0, n).map((e, i) => ({ id: e.id, type: seq[i] })), notes: cfg.count > n ? [`This set has ${plural(n, 'word')}, so there ${n === 1 ? 'is 1 card' : `are ${n} cards`}.`] : [] };
  }

  const ctx = { cfg, all };
  const list = cover ? words.slice(0, MAX_BUILT) : words;
  const notes = [];
  if (list.length < words.length) notes.push(`This session covers ${MAX_BUILT} of ${words.length.toLocaleString('en')} words.`);
  const at = new Map(list.map((e, i) => [e.id, i]));

  // ---- load words step by step, not a whole dictionary at once
  const pool = [];
  const load = async (n) => { const next = list.slice(pool.length, pool.length + n); pool.push(...await Promise.all(next.map(material))); return next.length; };
  await load(cover ? list.length : Math.max(60, cfg.count * 2));
  const LIMIT = 500;

  const uses = new Map();                           // spelling -> how often it is asked about
  const seen = new Map();                           // entry -> how often
  const done = new Set();                           // entry|type
  const count = (m) => uses.get(m.key) || 0;
  const mark = (m, t) => { uses.set(m.key, count(m) + 1); seen.set(m.id, (seen.get(m.id) || 0) + 1); done.add(`${m.id}|${t}`); };
  const byId = new Map();

  /** One question of a type, about the word used least so far that suits it best. */
  async function one(t, { fresh = false } = {}) {
    const rank = (m) => count(m) * 10 - can(m, t);
    const open = () => pool.filter((m) => can(m, t) && !done.has(`${m.id}|${t}`) && (!fresh || !seen.get(m.id)));
    let may = open();
    while (!may.some((m) => !count(m) && can(m, t) === 2) && pool.length < Math.min(list.length, LIMIT)) { if (!await load(60)) break; may = open(); }
    may.sort((a, b) => rank(a) - rank(b));
    for (const m of may.slice(0, 14)) {
      const partners = async function* () { for (const x of may.filter((y) => y !== m && !(fresh && seen.get(y.id)))) yield x; };
      const q = await maker[t](ctx, m, { seen: seen.get(m.id) || 0 }, partners);
      if (!q) { done.add(`${m.id}|${t}`); continue; }
      for (const id of q.ids || [m.id]) { const x = pool.find((y) => y.id === id); mark(x, t); byId.set(id, x); }
      return q;
    }
    return null;
  }

  const planned = (() => {
    if (!cover) return plan(cfg.count, cfg);
    // a matching card takes several words, so fewer cards cover them all
    const seq = [];
    let left = list.length;
    const share = plan(list.length, cfg);
    while (left > 0) { const t = share[seq.length]; seq.push(t); left -= t === 'match' ? cfg.pairs : 1; }
    return seq;
  })();
  const want = {};
  for (const t of planned) want[t] = (want[t] || 0) + 1;
  const eligible = Object.fromEntries(types.map((t) => [t, pool.filter((m) => can(m, t) === 2).length]));

  const got = Object.fromEntries(types.map((t) => [t, []]));
  let missing = 0;
  for (const t of [...types].sort((a, b) => (a === 'match') - (b === 'match') || eligible[a] / (want[a] || 1) - eligible[b] / (want[b] || 1))) {
    for (let i = 0; i < (want[t] || 0); i++) { const q = await one(t, { fresh: cover }); if (q) got[t].push(q); else { missing += want[t] - i; break; } }
  }
  const short = types.filter((t) => got[t].length < (want[t] || 0)).map((t) => [t, got[t].length]);
  // types that ran dry give their places to the others
  let open = shuffle(types.filter((t) => !short.some(([s]) => s === t)));
  if (!cover) for (; missing > 0 && open.length; ) {
    const t = open.shift();
    const q = await one(t);
    if (q) { got[t].push(q); open.push(t); missing--; }
  }
  // in a session for every word, those still without a card get any type that works, at worst the plain card
  if (cover) for (const m of pool.filter((x) => !seen.get(x.id))) {
    let q = null;
    for (const t of shuffle(types.filter((x) => x !== 'match'))) if (!q && can(m, t)) q = await maker[t](ctx, m, { seen: 0 });
    if (!q && cfg.mode !== 'quiz') q = { type: types.includes('recall') && !types.includes('show') ? 'recall' : 'show', id: m.id };
    if (q) { (got[q.type] ||= []).push(q); mark(m, q.type); }
  }

  const made = Object.values(got).reduce((a, l) => a + l.length, 0);
  for (const [t, n] of short) if (types.length > 1 || made < planned.length) {
    const why = FEW[t] ? `${plural(eligible[t], 'word')} in this set ${eligible[t] === 1 ? FEW[t].replace(/^have/, 'has') : FEW[t]}` : 'the words in this set do not give more';
    notes.push(`\u201c${TYPES[t].name}\u201d has ${plural(n, 'question')}, because ${why}.${!cover && made === planned.length ? ' Other types took the remaining places.' : ''}`);
  }
  if (!cover && made < cfg.count) notes.push(made ? `This set has enough information for ${plural(made, 'question')}, not ${cfg.count}.` : '');

  return { items: arrange(got, planned, cfg, cover || cfg.order !== 'random' ? at : null, keep || cfg.order !== 'random').map((q) => (SIMPLE.has(q.type) ? { id: q.id, type: q.type } : { id: q.id, ...(q.ids ? { ids: q.ids } : {}), type: q.type, q })), notes: notes.filter(Boolean) };
}

function arrange(got, planned, cfg, at, fixed) {
  const all = Object.values(got).flat();
  if (fixed && at) return all.sort((a, b) => first(a, at) - first(b, at));
  const count = Object.fromEntries(Object.entries(got).map(([t, l]) => [t, l.length]).filter(([, n]) => n));
  const same = cfg.mix === 'random' && Object.keys(count).every((t) => count[t] === planned.filter((x) => x === t).length) && planned.length === all.length;
  const left = Object.fromEntries(Object.entries(got).map(([t, l]) => [t, shuffle(l)]));
  const out = (same ? planned : spread(count)).map((t) => left[t].pop());
  // the same word should not come twice within a few questions
  for (let i = 1; i < out.length; i++) {
    const near = (q, k) => [1, 2, 3].some((d) => k - d >= 0 && out[k - d] !== q && ids(out[k - d]).some((x) => ids(q).includes(x)));
    if (!near(out[i], i)) continue;
    const j = out.findIndex((q, k) => k > i && q.type === out[i].type && !near(q, i));
    if (j > 0) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const ids = (q) => q.ids || [q.id];
const first = (q, at) => Math.min(...ids(q).map((id) => at.get(id) ?? 1e9));

/** For the set editor: how many of the words can serve each type. Looks at up to `most` words. */
export async function capacity(entries, types, most = 300) {
  const some = entries.length > most ? shuffle(entries).slice(0, most) : entries;
  const ms = await Promise.all(some.map(material));
  const spellings = uniq(ms, (m) => m.key).length;
  return { looked: some.length, total: entries.length, spellings, by: Object.fromEntries(types.map((t) => { const r = ms.map((m) => can(m, t)); return [t, { good: r.filter((x) => x === 2).length, some: r.filter((x) => x === 1).length }]; })) };
}
