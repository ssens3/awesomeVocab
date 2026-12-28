// Exercise sets and quiz results.
//
// Both live in collections that exist already, so no security rule had to change and they sync, back up
// and move into an account like everything else:
//   personal/set.<id>        a set: name, words, number of questions, types ...
//   studyHistory/quiz.<id>   one finished quiz: score, time, missed questions
// The dot keeps them apart from entries, whose ids never contain one.

import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { uid, collator, uniq } from '../core/util.js';
import { normal, defaults } from './types.js';

export const isSetDoc = (id) => typeof id === 'string' && id.startsWith('set.');
export const isResultDoc = (id) => typeof id === 'string' && id.startsWith('quiz.');
/** Long lists are stored as text in the account. An older version of the app may hand them back that way. */
const list = (x) => { try { while (typeof x === 'string') x = JSON.parse(x); } catch { return []; } return Array.isArray(x) ? x : []; };

// ---- sets ---------------------------------------------------------------------------------------------
const read = (d) => ({ ...normal({ ...d, ids: list(d.ids) }), id: d.id, created: d.created || 0, updated: d.updated || 0 });
export const allSets = (mode) => store.all('personal').filter((d) => isSetDoc(d.id) && (!mode || (d.mode === 'quiz' ? 'quiz' : 'flash') === mode)).map(read).sort((a, b) => b.created - a.created || collator.compare(a.name, b.name));
export const getSet = (id) => { const d = isSetDoc(id) && store.get('personal', id); return d ? read(d) : null; };

export async function saveSet(set) {
  const { id: given, ...rest } = set;
  const id = given || 'set.' + uid();
  const now = Date.now();
  await store.put('personal', id, { ...normal(rest), kind: 'set', created: store.get('personal', id)?.created || rest.created || now, updated: now });
  return id;
}
export const removeSet = (id) => store.remove('personal', id);
export function copyName(name, mode) {
  const taken = new Set(allSets(mode).map((s) => s.name.toLowerCase()));
  const base = name.replace(/ \(copy(?: \d+)?\)$/, '');
  for (let i = 1; ; i++) { const n = `${base} (copy${i > 1 ? ' ' + i : ''})`; if (!taken.has(n.toLowerCase())) return n; }
}
export const duplicateSet = (id) => { const s = getSet(id); return saveSet({ ...s, id: '', created: 0, name: copyName(s.name, s.mode) }); };
/** The same set for the other mode. Types the other mode does not have become their nearest counterpart. */
export function converted(s, mode) {
  const twin = { show: 'meaning', recall: 'word', meaning: 'show', word: 'recall', use: 'recall' };
  const types = uniq(s.types.map((t) => (['blank', 'talk', 'match', 'multi'].includes(t) ? t : twin[t])));
  return normal({ ...s, mode, types, mix: s.mix === 'percent' ? 'equal' : s.mix, pct: {}, blank: s.blank === 'think' ? 'choose' : s.blank, count: mode === 'quiz' ? s.count || defaults('quiz').count : s.count }, mode);
}

const SOURCES = { all: () => E.all(), favorites: () => E.all().filter((e) => E.personal(e.id).fav), difficult: () => E.all().filter((e) => E.personal(e.id).hard) };
/** The words of a set as they are now. A category set follows its categories, so new words join by themselves. */
export function entriesOf(s) {
  if (s.source === 'cat') { const want = new Set(s.cats); return E.all().filter((e) => e.cats?.some((c) => want.has(c))); }
  if (s.source === 'words') return s.ids.map(E.get).filter(Boolean);
  return SOURCES[s.source]();
}
export const sourceName = (s) => ({ all: 'Whole dictionary', favorites: 'Favorites', difficult: 'Marked as difficult', words: 'Chosen words' })[s.source] || s.cats.map((c) => C.byId(c)?.name).filter(Boolean).join(', ') || 'No category';

// ---- results --------------------------------------------------------------------------------------------
/** { id, set, name, t, ms, total, right, types: { type: [right, all] }, missed: [{ q, a }], ids } */
export const allResults = (setId) => store.all('studyHistory').filter((d) => isResultDoc(d.id) && (!setId || d.set === setId)).sort((a, b) => a.t - b.t);
export const getResult = (id) => { const d = isResultDoc(id) && store.get('studyHistory', id); return d ? { ...d, missed: list(d.missed), types: d.types || {} } : null; };
export async function saveResult(r) {
  const id = 'quiz.' + uid();
  // `events` is empty on purpose: every document here has one, and the answers are counted day by day elsewhere
  await store.put('studyHistory', id, { kind: 'quiz', events: [], ...r });
  return id;
}
export const removeResult = (id) => store.remove('studyHistory', id);
export const percent = (r) => (r.total ? Math.round((100 * r.right) / r.total) : 0);
export function clock(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
/** 3:35, for places with little room. */
export function shortClock(ms) { const s = Math.max(0, Math.round(ms / 1000)); const two = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`; }

// ---- backups ---------------------------------------------------------------------------------------------
/** Point a set or result from a backup at the entries and categories they became here. */
export function relinked(d, idMap, catMap) {
  const to = (id) => idMap.get(id) || id;
  if (isSetDoc(d.id)) return { ...d, ids: list(d.ids).map(to), cats: list(d.cats).map((c) => catMap.get(c) || c) };
  const fix = (q) => ({ ...q, id: to(q.id), ...(q.ids ? { ids: q.ids.map(to) } : {}), ...(q.about ? { about: { ...q.about, id: to(q.about.id) } } : {}), ...(q.options ? { options: q.options.map((o) => (o.id ? { ...o, id: to(o.id) } : o)) } : {}), ...(q.pairs ? { pairs: q.pairs.map((p) => ({ ...p, id: to(p.id) })) } : {}) });
  return { ...d, missed: list(d.missed).filter((m) => m?.q).map((m) => ({ ...m, q: fix(m.q) })), ...(d.ids ? { ids: list(d.ids).map(to) } : {}) };
}
