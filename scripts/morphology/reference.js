// The reference table of word parts and the index of dictionary words, both in data/morphology.json.
// The file is loaded the first time something about word parts is shown (about half a megabyte).
//
//   parts   roots, prefixes and suffixes with meaning, origin and sources
//   bases   English words that other words are built on (teach, sun)
//   words   which parts a word has:  inspect -> in- + spec
//
// README.md, "How word parts are found", says how the file was made. Words that are not in it, and words
// with several origins, are read from the etymology saved with your entry (see analyze.js).

import { analyzer } from './analyze.js';
import { plain } from './stems.js';
import * as lexicon from '../dictionary/lexicon.js';
import { uniq } from '../core/util.js';

const FILE = new URL('../../data/morphology.json', import.meta.url);
let ref = null;
let loading = null;

export const KINDS = { r: 'root', p: 'prefix', s: 'suffix' };
const CLASS = { N: 'nouns', V: 'verbs', J: 'adjectives', R: 'adverbs' };

const WIKI = 'https://en.wikipedia.org/wiki/';
const TEXT = 'CC BY-SA 4.0';
export const wiktionary = (title, section = 'English') => ({ name: `Wiktionary, \u201c${title}\u201d`, url: `https://en.wiktionary.org/wiki/${encodeURIComponent(title)}#${section}`, license: TEXT });
function source(code) {
  if (code === 'dk') return { name: 'Word roots deck by jupsh, adapted from Wikipedia', url: 'https://github.com/jupsh/anki-word-roots', license: TEXT };
  if (code === 'wm') return { name: 'Wikipedia, List of medical roots and affixes', url: WIKI + 'List_of_medical_roots_and_affixes', license: TEXT };
  if (code.startsWith('wl')) return { name: `Wikipedia, List of Greek and Latin roots in English, letter ${code.slice(2)}`, url: `${WIKI}List_of_Greek_and_Latin_roots_in_English/${code.slice(2)}`, license: TEXT };
  const [title, section] = code.slice(2).split('#');
  return wiktionary(title, section);
}
export const MORPHYNET = { name: 'MorphyNet', url: 'https://github.com/kbatsuren/MorphyNet', license: 'CC BY-SA 3.0' };

/** Entries share the first letters with the one before: "3tator" after "spectacle" is "spetator". */
function unfold(text) {
  const m = new Map();
  let prev = '';
  for (const line of text.split('\n')) {
    const t = line.indexOf('\t');
    prev = prev.slice(0, parseInt(line[0], 36)) + line.slice(1, t);
    m.set(prev, line.slice(t + 1));
  }
  return m;
}

function partOf([id, kind, forms, meaning, lang, origin, gloss, via, path, src, makes, examples, count, differs]) {
  const bare = (f) => f.replace(/-/g, '');
  const names = kind === 'r' ? uniq(forms.map(bare)) : forms;
  const [from, says] = gloss.includes('|') ? gloss.split('|') : ['', gloss];
  return {
    id, kind, name: names[0], forms: names, meaning, lang, origin, from, says, via, path, examples, count,
    differs: !!differs, sources: src.map(source),
    makes: makes ? makes.split(':')[0].split(',').map((x) => [CLASS[x[0]], CLASS[x[1]]]) : [],
  };
}
const baseId = (w, g) => `b.${w}${g ? '~' + (g.toLowerCase().match(/[a-z]{3,}/)?.[0] || 'old') : ''}`;
const baseOf = ([w, says, lang, origin, gloss]) => ({
  id: baseId(w, says), kind: 'r', base: true, name: w, forms: [w], meaning: says, special: !!says, lang: lang || 'English', origin, from: '', says: gloss, via: '', path: [], examples: [], count: 0, differs: false,
  sources: [wiktionary(w)], makes: [],
});

export const loaded = () => !!ref;
export function load() {
  return (loading ||= fetch(FILE).then((r) => {
    if (!r.ok) throw new Error('The list of word parts could not be loaded. Check that data/morphology.json was uploaded, or try again when you are online.');
    return r.json();
  }).then((j) => {
    const parts = j.parts.map(partOf);
    const bases = j.bases.map(baseOf);
    const byId = new Map(parts.map((p) => [p.id, p]));
    for (const b of bases) if (!byId.has(b.id)) byId.set(b.id, b);
    const db = {
      parts: j.parts.map((p) => ({ i: p[0], k: p[1], f: p[2], m: p[3], g: p[6].split('|').pop(), a: { L: p[14], G: p[15] }, sf: p[16] || undefined, r: p[17] || {}, neg: p[18] ? p[18] === 1 : undefined })),
      comb: j.comb, double: j.double,
    };
    ref = { parts, bases, byId, db, words: unfold(j.words), lemma: unfold(j.lemma) };
    return ref;
  }).catch((e) => { loading = null; throw e; }));
}

export const part = (id) => ref?.byId.get(id) || null;
/** Entries written the same way with another meaning or origin: in- "not" and in- "into". */
export const lookalikes = (p) => {
  const mine = new Set(p.forms.map((f) => f.toLowerCase()));
  return p.base ? [] : ref.parts.filter((x) => x.id !== p.id && x.kind === p.kind && x.forms.some((f) => mine.has(f.toLowerCase()))).slice(0, 6);
};

// ---- reading the index ------------------------------------------------------------------------------
/** "17;gy';+δείκνυμι|show" as a list of elements, with indexes into the table. */
function decode(code) {
  return code.replace(/^!/, '').split(';').map((t) => {
    const flags = /['?*~]*$/.exec(t)[0];
    const body = t.slice(0, t.length - flags.length);
    const f = { ...(flags.includes("'") ? { h: true } : {}), ...(flags.includes('?') ? { u: true } : {}), ...(flags.includes('*') ? { v: 'm' } : flags.includes('~') ? { v: 'w' } : {}) };
    if (body[0] === '+') { const [gap, g] = body.slice(1).split('|'); return { gap, ...(g ? { g } : {}), n: /^-/.test(gap) ? 's' : /-$/.test(gap) ? 'p' : 'r', ...f }; }
    if (body[0] === '=') { const b = ref.byId.get(ref.bases[parseInt(body.slice(1), 36)].id); return { w: b.name, ...(b.special ? { g: b.meaning } : {}), b, ...f }; }
    if (body.includes('/')) return { either: body.split('/').map((x) => parseInt(x, 36)), ...f };
    return { i: parseInt(body, 36), ...f };
  });
}
/** What the index says about a word: { items, many } or null. `many`: several words share this spelling. */
export function indexed(word) {
  for (const w of [word, word.toLowerCase()]) { const c = ref.words.get(w); if (c) return { items: decode(c), many: c[0] === '!' }; }
  return null;
}
export const known = (word) => ref.words.has(word) || ref.words.has(word.toLowerCase());

// ---- reading an etymology on the spot -------------------------------------------------------------------
/**
 * The parts named by an etymology text, by the same rules the index was made with.
 * `info` describes the word itself: { pos: ['a'], defs: ['not happy'] }
 */
export async function fromText(word, text, info = {}) {
  const facts = new Map([[word, { pos: info.pos || [], defs: info.defs || [], ant: info.ant || [] }]]);
  for (let round = 0; round < 4; round++) {
    const missing = new Set();
    const fact = (w) => { if (!facts.has(w)) { missing.add(w); return { pos: [], defs: [], ant: [] }; } return facts.get(w); };
    const a = analyzer(ref.db, {
      base: (w) => { const r = indexed(w); return r && !r.many ? r.items : null; },
      pos: (w) => fact(w).pos, def: (w) => fact(w).defs,
      opposite: (x, y) => fact(x).ant.includes(y) || fact(y).ant.includes(x),
      lemma: (_, f) => (ref.lemma.get(plain(f)) || '').split(';').filter(Boolean).map((x) => ({ i: parseInt(x, 36) })),
    });
    const items = a.read(word, text);
    if (!missing.size) return finish(items);
    await Promise.all([...missing].map(async (w) => {
      const r = /^[\p{L}'-]+$/u.test(w) ? await lexicon.record(w).catch(() => null) : null;
      facts.set(w, { pos: uniq((r?.senses || []).map((s) => lexicon.POS_CODE[s.pos]).filter(Boolean)), defs: (r?.senses || []).map((s) => s.def), ant: (r?.senses || []).flatMap((s) => s.ant) });
    }));
  }
  return [];
}
// a single English word is not an analysis, and base words get their table entry
function finish(items) {
  if (!items.some((x) => x.i != null || x.either) && items.filter((x) => x.w).length < 2) return [];
  return items.map((x) => (x.w && !x.b ? { ...x, b: ref.byId.get(baseId(x.w, x.g)) || addBase(x) } : x));
}
function addBase(x) {
  const b = baseOf([x.w, x.g || '', '', '', '']);
  ref.byId.set(b.id, b);
  return b;
}
/** Can this part still be seen in how the word is written? */
export const visible = (p, word) => { const w = plain(word); return p.forms.some((f) => { const x = plain(f); return p.kind === 'p' ? w.startsWith(x) : p.kind === 's' ? w.endsWith(x) || w.endsWith(x.replace(/e$/, '')) : w.includes(x) || (p.base && w.includes(x.replace(/[ey]$/, ''))); }); };
export const partAt = (i) => ref.parts[i];
/** Common words that contain a part: from the table, or for a base word by going through the index. */
export function examplesOf(p) {
  if (!p.base) return p.examples;
  if (!p.found) {
    const at = ref.bases.flatMap((b, i) => (b.id === p.id ? [i.toString(36)] : []));
    const re = new RegExp(`(?:^!?|;)=(?:${at.join('|')})(?=[;'*?]|$)`);
    p.found = !at.length ? [] : [...ref.words].filter(([w, c]) => c[0] !== '!' && re.test(c) && /^\p{Ll}+$/u.test(w)).map(([w]) => w).sort((a, b) => lexicon.rank(a) - lexicon.rank(b) || a.length - b.length).slice(0, 12);
  }
  return p.found;
}
