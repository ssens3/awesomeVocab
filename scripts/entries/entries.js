// Everything that changes the personal dictionary: adding, duplicate checks, refresh, split, merge.

import * as store from '../core/store.js';
import * as lexicon from '../dictionary/lexicon.js';
import * as wt from '../dictionary/wiktionary.js';
import { lookup, dictText, sameness } from '../dictionary/lookup.js';
import { labelFrom } from '../dictionary/meanings.js';
import { suggest } from '../categories/categories.js';
import { cleanWord, wordKey, collator, slug, wordSlug, uid, uniq } from '../core/util.js';
import { isPhrase, tightKey, looseKey } from '../dictionary/phrases.js';
import { dialect } from '../settings/settings.js';
import * as quota from '../quota/quota.js';

export const all = () => store.all('entries');
export const get = (id) => store.get('entries', id);
export const personal = (id) => store.get('personal', id) || {};
export const setPersonal = (id, fields) => store.patch('personal', id, fields);
export const href = (e) => `#/word/${encodeURIComponent(e.id)}`;

/** The spelling to show, following the chosen dialect. */
export const shown = (e, d = dialect()) => (e.us && e.uk && !e.spellNote ? e[d] || e.word : e.word);
export const siblings = (e) => all().filter((x) => x.key === e.key).sort(byOrder);
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.added - b.added;
/** Position among entries with the same spelling, printed as a small raised number (bank\u00b9 bank\u00b2). */
export function homograph(e) { const s = siblings(e); return s.length > 1 ? s.findIndex((x) => x.id === e.id) + 1 : 0; }
/** "bank (financial institution)" when there are several banks, else just the word. */
export const titleOf = (e) => (siblings(e).length > 1 ? `${shown(e)} (${e.label})` : shown(e));

/** Written by you, not taken from a dictionary. (Entries added by hand before `custom` existed have only the status.) */
export const isCustom = (e) => !!e.custom || e.status === 'own';

/**
 * All entries for a word, whatever the case or dialect spelling it was typed in. Phrases also match
 * whatever the punctuation, and under every wording that led to them (`also`).
 */
export function findByWord(word) {
  const k = wordKey(word);
  const c = lexicon.canonicalKey(k);
  const t = isPhrase(k) ? tightKey(k) : null;
  return all().filter((e) => e.key === c || e.key === k || e.word.toLowerCase() === k || e.us === k || e.uk === k
    || (t && (tightKey(e.word) === t || e.also?.some((a) => tightKey(a) === t)))).sort(byOrder);
}
/** Saved phrases that differ only in a leading "a", "the" or "to", or in whose they are. */
export function closeMatches(word) {
  if (!isPhrase(word)) return [];
  const t = looseKey(word);
  const have = new Set(findByWord(word).map((e) => e.id));
  return all().filter((e) => !have.has(e.id) && looseKey(e.word) === t).sort(byOrder);
}

const inFlight = new Map();
/**
 * Look a word up and save every meaning found.
 * status: 'exists' (already saved, nothing changed), 'added', or 'none' (no source knows it)
 */
export function addWord(input, opts = {}) {
  const k = lexicon.canonicalKey(input);
  if (!inFlight.has(k)) inFlight.set(k, addWordOnce(input, opts).finally(() => inFlight.delete(k)));
  return inFlight.get(k);
}
async function addWordOnce(input, opts) {
  await lexicon.init();
  const word = cleanWord(input);
  let have = findByWord(word);
  if (have.length) return { status: 'exists', word, entries: have, more: [], note: '' };
  const r = await lookup(word, opts);
  if (r.status === 'none') return { status: 'none', word, entries: [], more: [], note: r.note, reached: r.reached, suggestions: r.suggestions };
  have = findByWord(r.word); // "ran" leads to "run", which may be saved already
  const also = isPhrase(word) && tightKey(word) !== tightKey(r.word) ? [word] : [];
  if (have.length) {
    if (also.length) await store.putMany(have.map((e) => ({ col: 'entries', id: e.id, data: { ...e, also: uniq([...(e.also || []), ...also]) } })));
    return { status: 'exists', word: r.word, via: r.via, entries: have.map((e) => get(e.id)), more: [], note: '' };
  }
  let entries;
  try { entries = await saveDrafts(r.groups, also.length ? { also } : {}); } catch (e) { e.found = r; throw e; } // the page can still show what it means
  return { status: 'added', word: r.word, via: r.via, entries, more: r.more, note: r.note, basic: r.status === 'basic' };
}

/**
 * Count new words before they are saved, and give each entry its proof of that for firestore.rules:
 *   day   the list the word is on
 *   from  another entry of the same word, when that one was saved before words were counted
 * Another meaning of a saved word is free. Throws LimitError without room for all; with `partial`,
 * returns the items that have to stay out. For the owner this does nothing.
 */
export async function admit(items, { partial = false } = {}) {
  if (!items.length || !await quota.counts()) return new Set();
  const known = new Map();
  for (const e of all()) if (!known.get(e.key)?.day) known.set(e.key, e);
  const guest = quota.isGuest();
  const fresh = [];
  for (const i of items) {
    const old = get(i.id);
    const twin = old?.key === i.data.key ? old : known.get(i.data.key);
    if (!twin) { fresh.push(i); continue; }
    if (quota.nameOf(twin) !== quota.nameOf(i.data)) i.data.word = twin.word; // "grey" joins "gray"
    if (guest) continue;
    const proof = twin.day ? { day: twin.day } : { from: twin.from || (twin.id === i.id ? undefined : twin.id) };
    delete i.data.day; delete i.data.from;
    Object.assign(i.data, proof);
  }
  const first = new Map();
  for (const { data } of fresh) { const f = first.get(data.key); if (!f) first.set(data.key, data); else if (quota.nameOf(f) !== quota.nameOf(data)) data.word = f.word; }
  const todo = fresh.filter((i) => !i.data.day);
  const { day, refused } = await quota.claim(todo.map((i) => quota.nameOf(i.data)), { partial });
  const out = new Set();
  for (const i of todo) if (refused.includes(quota.nameOf(i.data))) out.add(i); else if (day) i.data.day = day;
  return out;
}

export async function saveDrafts(drafts, extra = {}) {
  const now = Date.now();
  const items = drafts.map((d) => {
    let id = d.summary.id;
    if (get(id) && (get(id).label !== d.summary.label || get(id).key !== d.summary.key)) id += '-' + uid().slice(0, 4);
    const cats = suggest(d.summary, d.dict);
    return { col: 'entries', id, dict: d.dict, data: { ...d.summary, id, cats, auto: true, added: now, spellNote: d.dict.sp?.note, ...extra } };
  });
  await admit(items);
  await store.putMany(items);
  return items.map((i) => get(i.id));
}

// a label made from your own wording, without a dangling last word ("wiser than")
const autoLabel = (def, word) => labelFrom(def, word).replace(/(?<=\S)(?:\s+(?:than|when|while|as|about|into|because|if|but|not|is|are|be|can|your|you|their|his|her|my|who|what|how|so))+$/, '');
/** The label you typed for a custom entry, or '' when it was made from the meaning. */
export const typedLabel = (e, def) => (e.labelEdited || ![labelFrom(def, e.word), autoLabel(def, e.word)].includes(e.label) ? e.label : '');

/** The types offered for a custom entry. */
export const TYPES = {
  'Single words': ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'interjection', 'determiner'],
  Expressions: ['idiom', 'phrasal verb', 'phrase', 'expression', 'proverb'],
  Anything: ['other'],
};

/**
 * Save an entry the person wrote. It lives in the same collections as every other entry, so search,
 * categories, flashcards and export treat it alike; `custom: true` marks where it came from.
 * Notes and examples go where the notes panel keeps them.
 */
export async function addCustom({ word, label = '', pos, def, examples = [], notes = '', cats = [] }) {
  word = cleanWord(word);
  def = def.trim();
  const key = lexicon.canonicalKey(word);
  const edited = !!label.trim();
  label = label.trim() || autoLabel(def, word);
  const have = findByWord(word);
  const twin = have.find((e) => e.label.toLowerCase() === label.toLowerCase() || e.def.trim().toLowerCase() === def.toLowerCase());
  if (twin) return { status: 'exists', entries: [twin] };
  // file it with an entry that differs only in punctuation, so both show up as meanings of one phrase
  const summary = { id: `${wordSlug(key)}_${slug(label)}`, word, key: have[0]?.key || key, label, order: have.length, pos: [pos], def, status: 'own', custom: true, links: [], dom: [] };
  const dict = { v: 1, word, parts: [{ pos, senses: [{ def, own: true }] }], src: [{ k: 'own' }], status: 'own', at: Date.now() };
  const extra = { ...(edited ? { labelEdited: true } : {}), ...(cats.length ? { cats, auto: false } : {}) };
  const [e] = await saveDrafts([{ summary, dict }], extra);
  await setNotes(e.id, { notes, examples });
  return { status: 'added', entries: [e] };
}
export const addByHand = addCustom;

/** Change a custom entry. Its id stays the same, so review progress and history stay attached. */
export async function updateCustom(id, { word, label = '', pos, def, examples = [], notes = '', cats }) {
  const e = get(id);
  if (!e || !isCustom(e)) throw new Error('Only entries you wrote yourself can be edited this way.');
  const d = await store.getDict(id);
  word = cleanWord(word);
  def = def.trim();
  const key = tightKey(word) === tightKey(e.word) ? e.key : lexicon.canonicalKey(word);
  const typed = label.trim();
  label = typed || autoLabel(def, word);
  if (all().some((x) => x.id !== id && x.key === key && x.label.toLowerCase() === label.toLowerCase())) throw new Error('Another entry already has this word and label. Change the short label to tell them apart.');
  const parts = d?.parts?.length ? d.parts.map((p, i) => (i ? p : { ...p, pos, senses: p.senses.map((s, j) => (j ? s : { ...s, def, own: true })) })) : [{ pos, senses: [{ def, own: true }] }];
  const data = { ...e, word, key, label, pos: uniq(parts.map((p) => p.pos)), def, custom: true };
  if (typed) data.labelEdited = true; else delete data.labelEdited;
  if (key !== e.key) data.order = all().filter((x) => x.id !== id && x.key === key).length;
  if (cats) { data.cats = uniq(cats); if (String(data.cats) !== String(e.cats || [])) data.auto = false; }
  if (quota.nameOf(data) !== quota.nameOf(e) && await quota.counts()) { // a different word counts as a new one
    delete data.day; delete data.from;
    const twin = all().find((x) => x.id !== id && (quota.isGuest() ? x.key === key : quota.nameOf(x) === quota.nameOf(data)));
    if (!twin && !(quota.isGuest() && key === e.key)) { const { day } = await quota.claim([quota.nameOf(data)]); if (day) data.day = day; }
    if (twin && !quota.isGuest()) { if (twin.day) data.day = twin.day; else data.from = twin.from || twin.id; }
  }
  await store.putMany([{ col: 'entries', id, data, dict: { ...(d || { v: 1, src: [{ k: 'own' }], status: 'own' }), word, parts, at: Date.now() } }]);
  await setNotes(id, { notes, examples });
  return get(id);
}
async function setNotes(id, { notes, examples }) {
  const p = personal(id);
  const f = {};
  const list = uniq(examples.map((x) => x.trim()).filter(Boolean));
  if ((p.notes || '') !== notes.trim()) f.notes = notes.trim();
  if (JSON.stringify(p.examples || []) !== JSON.stringify(list)) f.examples = list;
  if (Object.keys(f).length) await setPersonal(id, f);
}

export async function removeEntries(ids) {
  await store.remove('personal', ids.filter((i) => store.get('personal', i)));
  await store.remove('cards', ids.filter((i) => store.get('cards', i)));
  await store.remove('entries', ids);
}

/** For undo: grab everything about some entries before deleting them. */
export async function snapshot(ids) {
  const items = [];
  for (const id of ids) {
    items.push({ col: 'entries', id, data: get(id), dict: await store.getDict(id) });
    for (const col of ['personal', 'cards']) if (store.get(col, id)) items.push({ col, id, data: store.get(col, id) });
  }
  return () => store.putMany(items);
}

// ---- refresh -------------------------------------------------------------------------------------------
const FROM_DICT = ['pos', 'def', 'us', 'uk', 'ipaUs', 'ipaUk', 'lv', 'lvEst', 'status', 'links', 'dom'];
const untouched = (e) => e.auto && !e.labelEdited && !e.merged && !store.get('personal', e.id) && !store.get('cards', e.id);

/**
 * Fetch the dictionary data for a word again. Only `dict` and the summary fields copied from it
 * change. Notes, favorites, categories, labels and review progress are separate and stay as they are.
 */
export async function refresh(entry) {
  if (isCustom(entry)) throw new Error('You wrote this entry yourself, so there is no dictionary data to update.');
  const mine = siblings(entry).filter((e) => !isCustom(e)); // your own entries are never overwritten
  await wt.forget(entry.word);
  wt.resetPause();
  const r = await lookup(entry.word);
  if (!r.reached) throw new Error(`${r.note} Your saved data is unchanged.`);
  if (r.status === 'none') throw new Error('No source has this word at the moment. Your saved data is unchanged.');
  const drafts = [...r.groups, ...r.more];

  // Saved from the bundled dictionary and never touched: simply replace with the full entries
  // (save first, remove after: the new entries take over the old ones' proof that the word was counted)
  if (mine.every((e) => e.status === 'basic' && untouched(e)) && (mine[0].day || !quota.info().counted || quota.isGuest())) {
    const saved = await saveDrafts(r.groups);
    await store.remove('entries', mine.map((e) => e.id).filter((id) => !saved.some((s) => s.id === id)));
    return { updated: saved.length, extra: r.more, entry: saved[0] };
  }
  // Otherwise hand every new sense to the saved meaning it resembles most, so your splits survive
  const old = [];
  for (const e of mine) {
    const d = await store.getDict(e.id);
    const own = (d?.parts || []).flatMap((p) => p.senses.filter((s) => s.own).map((s) => ({ p, s }))); // meanings you wrote and merged in
    old.push({ e, text: dictText(d) + ' ' + e.label, got: [], own });
  }
  const min = mine.some((e) => e.status === 'basic') ? 0.12 : 0.2;
  const extra = [];
  for (const d of drafts) {
    const votes = new Map();
    const placed = d.dict.parts.flatMap((p) => p.senses.map((s) => {
      const text = [s.def, ...(s.sub || []).map((x) => x.def)].join(' ');
      let best = null, score = min;
      for (const o of old) { const v = sameness(text, o.text); if (v > score) { score = v; best = o; } }
      if (best) votes.set(best, (votes.get(best) || 0) + score);
      return { p, s, best };
    }));
    if (!votes.size) { extra.push(d); continue; }
    const home = [...votes].sort((a, b) => b[1] - a[1])[0][0];
    for (const x of placed) (x.best || home).got.push({ d, p: x.p, s: x.s });
  }
  const items = [];
  for (const o of old) {
    if (!o.got.length) continue;
    const main = uniq(o.got.map((g) => g.d)).sort((a, b) => o.got.filter((g) => g.d === b).length - o.got.filter((g) => g.d === a).length)[0];
    const parts = [];
    for (const g of o.got) {
      let part = parts.find((p) => p.pos === g.p.pos);
      if (!part) parts.push(part = { ...g.p, senses: [] });
      part.senses.push(g.s);
    }
    for (const { p, s } of o.own) { const t = parts.find((x) => x.pos === p.pos); if (t) t.senses.push(s); else parts.push({ pos: p.pos, senses: [s] }); }
    const dict = { ...main.dict, parts };
    const fresh = Object.fromEntries(FROM_DICT.map((k) => [k, main.summary[k]]));
    fresh.pos = uniq(parts.map((p) => p.pos));
    fresh.def = parts[0].senses[0].def || o.e.def;
    items.push({ col: 'entries', id: o.e.id, dict, data: { ...o.e, ...fresh } });
  }
  await store.putMany(items);
  return { updated: items.length, extra, entry: get(entry.id) };
}

/** Meanings the sources list that are not saved (rare, obsolete, or deleted earlier). */
export async function otherMeanings(entry) {
  const r = await lookup(entry.word);
  const mine = siblings(entry);
  const texts = [];
  for (const e of mine) texts.push(dictText(await store.getDict(e.id)));
  return { list: [...r.groups, ...r.more].filter((d) => !mine.some((e) => e.id === d.summary.id) && !texts.some((t) => sameness(dictText(d.dict), t) > 0.6)), known: r.status !== 'none', note: r.reached ? '' : r.note };
}

// ---- split and merge ---------------------------------------------------------------------------------------
/** Move some senses of an entry into a new entry. `picks` is a list of [partIndex, senseIndex]. */
export async function split(entry, picks, label) {
  const dict = await store.getDict(entry.id);
  const has = (i, j) => picks.some(([a, b]) => a === i && b === j);
  const take = [], keep = [];
  dict.parts.forEach((p, i) => {
    const a = p.senses.filter((_, j) => has(i, j)), b = p.senses.filter((_, j) => !has(i, j));
    if (a.length) take.push({ ...p, senses: a });
    if (b.length) keep.push({ ...p, senses: b });
  });
  if (!take.length || !keep.length) throw new Error('Pick at least one meaning to move and leave at least one behind.');
  const def = take[0].senses[0].def || take[0].senses[0].sub?.[0]?.def || '';
  label = (label || '').trim() || labelFrom(def, entry.word);
  let id = `${wordSlug(entry.key)}_${slug(label)}`;
  if (get(id)) id += '-' + uid().slice(0, 4);
  const summary = { ...entry, id, label, labelEdited: true, order: siblings(entry).length, def, pos: uniq(take.map((p) => p.pos)), added: Date.now() };
  await admit([{ id, data: summary }]); // another meaning of a saved word, so it is free
  await store.putMany([
    { col: 'entries', id, dict: { ...dict, parts: take }, data: summary },
    { col: 'entries', id: entry.id, dict: { ...dict, parts: keep }, data: { ...entry, pos: uniq(keep.map((p) => p.pos)), def: keep[0].senses[0].def || entry.def } },
  ]);
  return get(id);
}

/** Fold `other` into `entry`. Notes from both are kept. */
export async function merge(entry, other) {
  const [a, b] = [await store.getDict(entry.id), await store.getDict(other.id)];
  const parts = a.parts.map((p) => ({ ...p, senses: [...p.senses] }));
  const mark = isCustom(other) ? (p) => ({ ...p, senses: p.senses.map((s) => ({ ...s, own: true })) }) : (p) => p;
  for (const p of b.parts.map(mark)) { const t = parts.find((x) => x.pos === p.pos); if (t) t.senses.push(...p.senses); else parts.push(p); }
  const join = (k, key = (x) => x) => uniq([...(a[k] || []), ...(b[k] || [])], key);
  const dict = { ...a, parts, syn: join('syn', (x) => x.w), ant: join('ant', (x) => x.w), der: join('der'), rel: join('rel'), phr: join('phr', (x) => x.p), src: join('src', (x) => x.k) };
  if (!a.ety && b.ety) dict.ety = b.ety;
  const pa = personal(entry.id), pb = personal(other.id);
  const items = [{ col: 'entries', id: entry.id, dict, data: { ...entry, merged: true, pos: uniq(parts.map((p) => p.pos)), cats: uniq([...(entry.cats || []), ...(other.cats || [])]) } }];
  if (Object.keys(pb).length) {
    items.push({ col: 'personal', id: entry.id, data: { ...pb, ...pa, notes: [pa.notes, pb.notes].filter(Boolean).join('\n\n'), def: pa.def || pb.def, examples: uniq([...(pa.examples || []), ...(pb.examples || [])]), fav: pa.fav || pb.fav, hard: pa.hard || pb.hard } });
  }
  const cb = store.get('cards', other.id), ca = store.get('cards', entry.id);
  if (cb && (!ca || cb.reps > ca.reps)) items.push({ col: 'cards', id: entry.id, data: cb });
  await store.putMany(items);
  await removeEntries([other.id]);
}

// ---- finding ------------------------------------------------------------------------------------------------
/** Filter the dictionary. Words may match by spelling, label, definition or your own notes. */
export function search({ q = '', cats = [], match = 'any', sort = 'az', flag = '', level = 0, pos = '' } = {}) {
  const k = wordKey(q);
  const c = k && lexicon.canonicalKey(k);
  const t = k && isPhrase(k) ? tightKey(k) : '';
  let rows = all().filter((e) => {
    if (cats.length && !(match === 'all' ? cats.every((x) => e.cats?.includes(x)) : cats.some((x) => e.cats?.includes(x)))) return false;
    if (flag === 'fav' && !personal(e.id).fav) return false;
    if (flag === 'hard' && !personal(e.id).hard) return false;
    if (flag === 'basic' && e.status !== 'basic') return false;
    if (flag === 'custom' && !isCustom(e)) return false;
    if (level && e.lv !== level) return false;
    if (pos && !e.pos.includes(pos)) return false;
    return true;
  }).map((e) => ({ e, s: k ? score(e, k, c, t) : 1 })).filter((x) => x.s > 0);
  const cmp = SORTS[sort]?.[1] || SORTS.az[1];
  rows.sort((a, b) => (k && sort === 'az' ? b.s - a.s : 0) || cmp(a.e, b.e));
  return rows.map((x) => x.e);
}
function score(e, k, c, t) {
  const names = [e.word, e.us, e.uk, ...(e.also || [])].filter(Boolean).map((x) => x.toLowerCase());
  if (names.includes(k) || e.key === c) return 5;
  if (names.some((n) => n.startsWith(k))) return 4;
  if (t) { // several words: punctuation and apostrophes do not matter
    const loose = names.map(tightKey);
    if (loose.includes(t)) return 5;
    if (loose.some((n) => n.startsWith(t))) return 4;
    if (loose.some((n) => n.includes(t))) return 3;
  }
  if (k.length < 3) return 0;
  if (names.some((n) => n.includes(k))) return 3;
  if (e.label.toLowerCase().includes(k)) return 2;
  const p = personal(e.id);
  return `${e.def} ${p.notes || ''} ${p.def || ''}`.toLowerCase().includes(k) ? 1 : 0;
}
const az = (a, b) => collator.compare(shown(a), shown(b)) || byOrder(a, b);
export const SORTS = {
  az: ['A to Z', az],
  za: ['Z to A', (a, b) => -az(a, b)],
  new: ['Newest first', (a, b) => b.added - a.added || az(a, b)],
  old: ['Oldest first', (a, b) => a.added - b.added || az(a, b)],
  hard: ['Hardest level first', (a, b) => (b.lv || 0) - (a.lv || 0) || az(a, b)],
  easy: ['Easiest level first', (a, b) => (a.lv || 9) - (b.lv || 9) || az(a, b)],
};
