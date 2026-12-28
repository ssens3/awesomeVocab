// Import from a JSON backup, a text export, or a plain list of words.

import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import * as quota from '../quota/quota.js';
import * as lexicon from '../dictionary/lexicon.js';
import { lookup, dictText, sameness } from '../dictionary/lookup.js';
import { FORMAT } from './export.js';
import { cleanWord, wordProblem, splitWords, uniq, slug, tokens } from '../core/util.js';
import { isSafeDataUrl } from '../categories/image.js';
import { toHex } from '../categories/color.js';
import { isPartDoc } from '../morphology/collection.js';
import { isSetDoc, isResultDoc, relinked } from '../exercise/sets.js';

// ---- reading files ------------------------------------------------------------------------------------
/** Works out what a file is: { kind: 'backup', data } or { kind: 'words', items } */
export function parseFile(text, name = '') {
  const t = text.replace(/^\uFEFF/, '').trim();
  if (!t) throw new Error('That file is empty.');
  if (t[0] === '{' || t[0] === '[' || /\.json$/i.test(name)) {
    let j;
    try { j = JSON.parse(t); } catch { throw new Error('That JSON file is damaged and cannot be read.'); }
    if (j?.format === FORMAT) return { kind: 'backup', data: checkBackup(j) };
    if (Array.isArray(j) && j.every((x) => typeof x === 'string')) return { kind: 'words', items: splitWords(j.join('\n')).map((word) => ({ word })) };
    throw new Error('That JSON file is not an awesomeVocab backup.');
  }
  return { kind: 'words', items: parseText(t) };
}

/** Lines such as "bank (side of a river) : the land ...", comma lists, or one word per line. */
export function parseText(text) {
  const items = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) { cur = null; continue; }
    if (/^\s{2,}|^\t/.test(raw) && cur) {                       // details from the extended export
      const m = /^\s*(My notes|My definition|Part of speech|My example|Type):\s*(.+)$/.exec(raw);
      if (m?.[1] === 'My example') (cur.examples ||= []).push(m[2].trim());
      else if (m?.[1] === 'Type') cur.custom = /custom/i.test(m[2]);
      else if (m) cur[{ 'My notes': 'notes', 'My definition': 'own', 'Part of speech': 'pos' }[m[1]]] = m[2].trim();
      continue;
    }
    const m = /^(.+?)(?:\s*\(([^)]*)\))?\s+[:\u2013\u2014-]\s+(.+)$/.exec(raw.trim()) || /^([^:,]+?)(?:\s*\(([^)]*)\))?\s*:\s*(.+)$/.exec(raw.trim());
    // our own export writes " : ", and there a comma belongs to the phrase
    if (m && (!m[1].includes(',') || (/^.+? : ./.test(raw) && m[1].includes(' ')))) { cur = { word: cleanWord(m[1]), label: (m[2] || '').trim(), def: m[3].trim() }; items.push(cur); continue; }
    cur = null;
    for (const w of splitWords(raw)) {
      const p = /^(.+?)\s*\(([^)]+)\)?$/.exec(w);
      items.push(p ? { word: cleanWord(p[1]), label: p[2] } : { word: w });
    }
  }
  return uniq(items, (i) => `${i.word.toLowerCase()}|${i.label || ''}|${i.def || ''}`);
}

const str = (v, n = 5000) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const okId = (v) => typeof v === 'string' && v.length > 0 && v.length < 200 && !v.includes('/') && !/^\.\.?$|^__.*__$/.test(v);
/** Keep only well-formed records, so a hand-edited or damaged file cannot break the app. */
function checkBackup(j) {
  const arr = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
  const out = {
    entries: arr(j.entries).filter((e) => okId(e.id) && str(e.word) && str(e.key) && Array.isArray(e.dict?.parts) && e.dict.parts.every((p) => Array.isArray(p?.senses))).map((e) => ({ ...e, pos: Array.isArray(e.pos) ? e.pos.map(String) : ['other'], cats: Array.isArray(e.cats) ? e.cats.filter(okId) : [], label: String(e.label || e.word), def: String(e.def || ''), added: +e.added || Date.now() })),
    personal: arr(j.personal).filter((p) => okId(p.id)), cards: arr(j.cards).filter((c) => okId(c.id) && Number.isFinite(c.due)),
    categories: arr(j.categories).filter((c) => okId(c.id) && str(c.name)).map((c) => ({ ...c, color: toHex(c.color) || '#c3cdd2', ...('color2' in c ? { color2: toHex(c.color2) || '' } : {}) })),
    categoryImages: arr(j.categoryImages).filter((c) => okId(c.id) && isSafeDataUrl(c.data)),
    studyHistory: arr(j.studyHistory).filter((d) => okId(d.id) && Array.isArray(d.events)), searchHistory: arr(j.searchHistory).filter((d) => okId(d.id) && Array.isArray(d.items)),
    settings: j.settings && typeof j.settings === 'object' ? j.settings : null, exportedAt: j.exportedAt,
  };
  out.dropped = arr(j.entries).length - out.entries.length;
  if (!out.entries.length && !out.categories.length) throw new Error('That backup has no words or categories in it.');
  return out;
}

// ---- restoring a backup ----------------------------------------------------------------------------------
const twinOf = (e) => E.get(e.id) || E.all().find((x) => x.key === e.key && x.label.toLowerCase() === e.label.toLowerCase());

export function compareBackup(b) {
  const dup = b.entries.filter(twinOf);
  const keys = new Set(E.all().map((e) => e.key));
  return { fresh: b.entries.length - dup.length, dup: dup.length, newWords: uniq(b.entries.map((e) => e.key)).filter((k) => !keys.has(k)).length, categories: b.categories.filter((c) => !store.get('categories', c.id)).length, total: b.entries.length };
}

/**
 * policy  'keep'     entries you already have stay exactly as they are (default)
 *         'fill'     also add notes, favorites and progress where yours are empty
 *         'replace'  the backup wins (only after the person has confirmed)
 * New words in it count toward the daily limit. Entries there is no room for come back in `over`.
 */
export async function restore(b, { policy = 'keep', settings = false } = {}, onprogress = () => {}) {
  const res = { added: 0, kept: 0, replaced: 0, filled: 0, failed: [], over: [] };
  const news = b.entries.filter((e) => policy === 'replace' || !twinOf(e)).map((e) => ({ e, id: twinOf(e)?.id || e.id, data: { word: e.word, key: e.key } }));
  if (news.length && await quota.counts()) {
    // a word this account counted before, then deleted, comes back without counting twice
    const before = await quota.countedOn(news.map((n) => n.e.day));
    for (const n of news) if (before.get(n.e.day)?.has(quota.nameOf(n.data))) n.data.day = n.e.day;
  }
  const over = new Set([...await E.admit(news, { partial: true })].map((n) => n.e));
  const proof = new Map(news.map((n) => [n.e, n.data]));
  const idMap = new Map();
  const personal = new Map(b.personal.map((p) => [p.id, p]));
  const cards = new Map(b.cards.map((c) => [c.id, c]));

  // categories first, so the entries can point at them; same name means same category
  // Starter categories nobody has edited give way to the ones in the backup.
  const catMap = new Map();
  if (!E.all().length) await store.remove('categories', store.all('categories').filter((c) => c.auto && !b.categories.some((x) => x.id === c.id)).map((c) => c.id));
  for (const c of b.categories) {
    const twin = store.get('categories', c.id) || store.all('categories').find((x) => x.name.toLowerCase() === c.name.toLowerCase());
    catMap.set(c.id, twin?.id || c.id);
    if (!twin || twin.auto || policy === 'replace') await store.put('categories', twin?.id || c.id, { ...c, id: twin?.id || c.id });
    const img = b.categoryImages.find((i) => i.id === c.id);
    const id = twin?.id || c.id;
    if (img && (policy === 'replace' || !store.get('categoryImages', id))) await store.put('categoryImages', id, { ...img, id });
  }

  let n = 0;
  for (const x of b.entries) {
    if (over.has(x)) { res.over.push(x.word); n++; continue; }
    try {
      const { dict, day, from, ...own } = x;
      const e = { ...own, ...proof.get(x) };
      const twin = twinOf(e);
      const id = twin?.id || e.id;
      idMap.set(e.id, id);
      const p = personal.get(e.id), c = cards.get(e.id);
      const cats = e.cats.map((k) => catMap.get(k) || k).filter((k) => store.get('categories', k));
      const items = [];
      if (!twin || policy === 'replace') {
        items.push({ col: 'entries', id, dict, data: { ...e, id, cats } });
        if (p) items.push({ col: 'personal', id, data: { ...p, id } });
        if (c) items.push({ col: 'cards', id, data: { ...c, id } });
        if (twin) res.replaced++; else res.added++;
      } else if (policy === 'fill') {
        const mine = store.get('personal', id);
        if (p) { const merged = { ...p, ...Object.fromEntries(Object.entries(mine || {}).filter(([, v]) => v && (!Array.isArray(v) || v.length))), id }; if (JSON.stringify(merged) !== JSON.stringify(mine)) { items.push({ col: 'personal', id, data: merged }); res.filled++; } }
        if (c && !store.get('cards', id)) items.push({ col: 'cards', id, data: { ...c, id } });
        const all = uniq([...(twin.cats || []), ...cats]);
        if (all.length > (twin.cats || []).length) items.push({ col: 'entries', id, data: { ...twin, cats: all } });
        res.kept++;
      } else res.kept++;
      await store.putMany(items);
    } catch (err) { res.failed.push({ word: x.word, why: err.message }); }
    if (++n % 20 === 0 || n === b.entries.length) onprogress(n, b.entries.length);
  }

  // favorites and review progress of word parts, which belong to no entry
  for (const [col, list] of [['personal', b.personal], ['cards', b.cards]]) for (const x of list) if (isPartDoc(x.id) && (policy === 'replace' || !store.get(col, x.id))) await store.put(col, x.id, x);

  // exercise sets and quiz results. Those already here stay as they are, unless the backup is to win
  for (const [col, list, mine] of [['personal', b.personal, isSetDoc], ['studyHistory', b.studyHistory, isResultDoc]]) for (const x of list) if (mine(x.id) && (policy === 'replace' || !store.get(col, x.id))) await store.put(col, x.id, relinked(x, idMap, catMap));

  // study history: add the answers that are not here yet
  const seen = new Set(store.all('studyHistory').flatMap((d) => (d.events || []).map((v) => `${v.t}${v.id}`)));
  for (const d of b.studyHistory.filter((x) => !isResultDoc(x.id))) {
    const events = d.events.map((v) => ({ ...v, id: idMap.get(v.id) || v.id })).filter((v) => Number.isFinite(v.t) && !seen.has(`${v.t}${v.id}`));
    if (!events.length) continue;
    const cur = store.get('studyHistory', d.id);
    await store.put('studyHistory', d.id, { ...d, events: [...(cur?.events || []), ...events].sort((a, z) => a.t - z.t) });
  }
  for (const d of b.searchHistory) if (!store.get('searchHistory', d.id)) await store.put('searchHistory', d.id, d);
  if (settings && b.settings) await store.put('settings', 'app', { ...b.settings, seeded: true });
  return res;
}

// ---- importing words ---------------------------------------------------------------------------------------------
/**
 * One line of a list. Returns { state: 'added' | 'exists' | 'none', entries, note }.
 * A line with a definition is matched to the closest dictionary meaning; if none fits, the line
 * itself becomes the entry, marked as your own.
 */
export async function importItem(item, { gap = 1200, offline = false } = {}) {
  const bad = wordProblem(item.word);
  if (bad) return { state: 'invalid', entries: [], note: bad };
  await lexicon.init();
  if (!item.def && !item.label) {
    const r = await E.addWord(item.word, { gap, offline });
    return { state: r.status, entries: r.entries, note: r.status === 'none' ? r.note || '' : r.basic ? 'Saved with the bundled details.' : '' };
  }
  if (item.custom && item.def) { // exported from an entry you wrote: bring it back as it was
    const r = await E.addCustom({ word: item.word, label: item.label || '', pos: (item.pos || 'other').split(',')[0], def: item.def, examples: item.examples || [], notes: item.notes || '' });
    if (r.status === 'exists') await addNotes(r.entries[0], item);
    return { state: r.status, entries: r.entries, note: '' };
  }
  const have = E.findByWord(item.word);
  const mine = [];
  for (const e of have) mine.push({ x: e, label: e.label, dict: await store.getDict(e.id) });
  const known = closest(item, mine);
  if (known) { await addNotes(known, item); return { state: 'exists', entries: [known], note: '' }; }
  const r = await lookup(item.word, { gap, offline }).catch(() => ({ groups: [], more: [] }));
  const best = closest(item, [...r.groups, ...r.more].map((d) => ({ x: d, label: d.summary.label, dict: d.dict })));
  if (best) {
    const twin = E.get(best.summary.id);
    if (twin) { await addNotes(twin, item); return { state: 'exists', entries: [twin], note: '' }; }
    if (item.label) { best.summary.label = item.label; best.summary.labelEdited = true; }
    const [e] = await E.saveDrafts([best]);
    await addNotes(e, { ...item, own: item.own || (item.def && sameness(item.def, e.def) < 0.75 ? item.def : '') });
    return { state: 'added', entries: [e], note: r.status === 'basic' ? 'Saved with the bundled details.' : '' };
  }
  if (!item.def) return { state: 'none', entries: [], note: `No source has a meaning called \u201c${item.label}\u201d.` };
  const own = await E.addByHand({ word: item.word, label: item.label || '', pos: (item.pos || 'other').split(',')[0], def: item.def });
  await addNotes(own.entries[0], item);
  return { state: own.status, entries: own.entries, note: own.status === 'added' ? 'Saved with your own definition, because no dictionary meaning matched it.' : '' };
}
/**
 * Which meaning does a line describe? Compares its label and definition with everything known about
 * each meaning (definitions, synonyms, examples) and accepts only a clear winner.
 */
function closest(item, list) {
  if (item.label) { const hit = list.find((m) => slug(m.label) === slug(item.label)); if (hit) return hit.x; }
  const want = tokens(`${item.label || ''} ${item.def || ''}`);
  if (!want.size) return null;
  want.delete([...tokens(item.word)][0]);
  const ranked = list.map((m) => {
    const senses = m.dict.parts.flatMap((p) => p.senses);
    const have = tokens([m.label, dictText(m.dict), ...(m.dict.syn || []).map((s) => s.w), ...senses.flatMap((s) => (s.ex || []).map((e) => e.t))].join(' '));
    const lead = tokens(`${m.label} ${senses[0]?.def || ''}`);
    let n = 0;
    for (const t of want) if (have.has(t)) n += lead.has(t) ? 1.3 : 1;
    return [n / want.size, m.x];
  }).sort((a, b) => b[0] - a[0]);
  const [top, second] = ranked;
  return top && top[0] >= 0.25 && (!second || top[0] > second[0] * 1.25) ? top[1] : null;
}
/** Bring notes over without touching anything already written. */
async function addNotes(e, item) {
  const p = E.personal(e.id);
  const f = {};
  if (item.notes && !p.notes) f.notes = item.notes;
  if (item.own && !p.def) f.def = item.own;
  if (item.examples?.length && !p.examples?.length) f.examples = item.examples;
  if (Object.keys(f).length) await E.setPersonal(e.id, f);
}
