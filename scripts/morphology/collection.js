// Your collection of word parts. Nothing here is stored twice: the parts are worked out from the
// words in your dictionary, so a new word adds its parts by itself, a part exists once however many
// words share it, and the list of related words is always current.
//
// Stored are only things you decide yourself: a favorite (personal/part_<id>) and the review schedule
// (cards/part_<id>). They sync and back up like the notes and cards of your words.

import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import * as R from './reference.js';
import { POS_CODE } from '../dictionary/lexicon.js';
import { uniq } from '../core/util.js';

const key = (id) => 'part_' + id;
export const isPartDoc = (id) => typeof id === 'string' && id.startsWith('part_');

export const isFavorite = (id) => !!store.get('personal', key(id))?.fav;
export async function setFavorite(id, on) {
  if (on) await store.put('personal', key(id), { fav: true, t: Date.now() });
  else if (store.get('personal', key(id))) await store.remove('personal', key(id));
}
export const cardId = key;

// ---- one word ---------------------------------------------------------------------------------------------
/**
 * What is known about how a word is built:
 *   state   'parts'    items holds its parts, first to last
 *           'whole'    the sources tell its origin but name no smaller parts
 *           'unknown'  no source used here explains it
 *           'phrase'   more than one word, not taken apart
 *   items   { part } | { either: [part, part] } | { gap, g }  each with h (joined in Latin or Greek), u (uncertain)
 *           and from: 'etymology' (Wiktionary), 'morphynet', or 'list' (Wikipedia's lists of roots)
 *   many    several words of different origin share this spelling, and it is not certain which one this is
 */
export function describe(word, items, { many = false, text = '', unsure = false } = {}) {
  const list = (items || []).map((x) => ({ ...(x.i != null ? { part: R.partAt(x.i) } : x.b ? { part: x.b } : x.either ? { either: x.either.map(R.partAt) } : { gap: x.gap, g: x.g || '', kind: x.n }), h: !!x.h, u: !!x.u, from: x.v === 'm' ? 'morphynet' : x.v === 'w' ? 'list' : 'etymology' }));
  const state = list.length ? 'parts' : text ? 'whole' : 'unknown';
  return { word, state, items: list, many: many && !!list.length, unsure: unsure || list.some((x) => x.u) };
}
const single = (w) => /^[\p{L}\p{M}'\u2019-]+$/u.test(w);

/** A word by itself, without an entry (for a word that was looked up but not saved). */
export async function analyzeWord(word) {
  await R.load();
  if (!single(word)) return { word, state: 'phrase', items: [], many: false, unsure: false };
  const r = R.indexed(word);
  return describe(word, r?.items, { many: r?.many });
}

const cache = new WeakMap(); // entry object -> analysis; a changed entry is a new object
export async function analyze(e, dict) {
  await R.load();
  if (cache.has(e)) return cache.get(e);
  const p = work(e, dict);
  cache.set(e, p);
  p.catch(() => cache.delete(e));
  return p;
}
async function work(e, dict) {
  if (!single(e.word)) return { word: e.word, state: 'phrase', items: [], many: false, unsure: false };
  const r = [e.word, e.us, e.uk, e.key].filter(Boolean).map(R.indexed).find(Boolean);
  const twins = E.siblings(e).length > 1;
  // The index is enough when the spelling has one origin. Otherwise your entry's own etymology decides.
  if (r && !r.many && !twins) return describe(e.word, r.items);
  const d = dict || await store.getDict(e.id);
  const text = d?.ety?.t || '';
  if (text) {
    const info = { pos: uniq((d.parts || []).map((p) => POS_CODE[p.pos]).filter(Boolean)), defs: (d.parts || []).flatMap((p) => p.senses.map((s) => s.def)).filter(Boolean), ant: (d.ant || []).map((x) => x.w) };
    const items = await R.fromText(e.word, text, info);
    if (items.length) {
      const same = r && !r.many && share(items, r.items);
      return describe(e.word, same ? r.items : items, { text, unsure: d.ety.unc && !r });
    }
    // twins with the same origin may use the index; a text that names other origins may not
    if (r && !r.many && d.ety.shared) return describe(e.word, r.items);
    if (r && (r.many || twins)) return describe(e.word, twins ? null : r.items, { many: true, text, unsure: d.ety.unc });
    return describe(e.word, null, { text, unsure: d.ety.unc });
  }
  return describe(e.word, r?.items, { many: r?.many });
}
const roots = (list) => list.flatMap((x) => (x.i != null && R.partAt(x.i).kind === 'r' ? [x.i] : x.w ? ['=' + x.w.toLowerCase()] : []));
const share = (a, b) => { const x = roots(a), y = roots(b); return (!x.length && !y.length) || x.some((i) => y.includes(i)); };

// ---- all of them -----------------------------------------------------------------------------------------------
/** Words you looked up on a day when no more could be saved. */
export function searchedOnly() {
  const have = new Set(E.all().flatMap((e) => [e.key, e.word.toLowerCase()]));
  return uniq(store.all('searchHistory').flatMap((d) => d.items || []).filter((i) => i.r === 'limit' && typeof i.q === 'string').sort((a, b) => a.t - b.t).map((i) => ({ word: i.q, t: i.t })), (i) => i.word.toLowerCase())
    .filter((i) => !have.has(i.word.toLowerCase()) && !E.findByWord(i.word).length);
}

/**
 * Map of part id -> { part, entries: [{ e, a }], searched: [word], since }, in the order the parts were met.
 * A part that is a favorite or under review stays even when its last word is deleted.
 */
export async function collect() {
  await R.load();
  const out = new Map();
  const at = (p, t) => { let c = out.get(p.id); if (!c) out.set(p.id, c = { part: p, entries: [], searched: [], since: t }); return c; };
  const list = [...E.all()].sort((a, b) => a.added - b.added);
  for (let i = 0; i < list.length; i += 300) {
    const chunk = list.slice(i, i + 300);
    const res = await Promise.all(chunk.map((e) => analyze(e).catch(() => null)));
    res.forEach((a, k) => { for (const p of partsIn(a)) at(p, chunk[k].added).entries.push({ e: chunk[k], a }); });
  }
  for (const s of searchedOnly()) for (const p of partsIn(await analyzeWord(s.word))) at(p, s.t).searched.push(s.word);
  for (const col of ['personal', 'cards']) for (const d of store.all(col)) if (isPartDoc(d.id)) { const p = R.part(d.id.slice(5)); if (p) at(p, d.t || d.first || Date.now()); }
  return out;
}
/** The parts of an analysis that go into the collection. Names (Syria) and look-alikes that cannot be told apart do not. */
export const partsIn = (a) => uniq((a?.items || []).filter((x) => x.part && !(x.part.base && /^\p{Lu}/u.test(x.part.name))).map((x) => x.part), (p) => p.id);
