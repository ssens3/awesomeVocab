// What a question about a word may be built from. Everything here is read from your own dictionary:
// the saved meanings, their example sentences and synonyms, and the examples you wrote. Nothing is made up.
//
//   material(entry)   the usable meanings, sentences and conversations of one entry
//   clash(a, b)       could b be a right answer where a is asked? Then b is never offered as a wrong one
//   fits(def, m)      could this text pass as a meaning of the word m?

import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import * as lexicon from '../dictionary/lexicon.js';
import { tokens, overlap, uniq } from '../core/util.js';
import { looseKey } from '../dictionary/phrases.js';

export const GAP = '\u0001'; // stands for the missing word inside a text

// ---- texts ------------------------------------------------------------------------------------------------
const EXPRESSION = /^(idiom|phrase|phrasal verb|proverb|expression|prepositional phrase|adverbial phrase)$/;
export const isExpression = (word, pos) => EXPRESSION.test(pos || '') || /\s/.test(word);
/** -ness, un-: a piece of a word, which cannot stand in a sentence. */
export const isAffix = (word) => /^-|-$/.test(word);
export const kindOf = (m) => (isAffix(m.word) ? 'word part' : isExpression(m.word, m.pos) ? 'expression' : 'word');

/** Lines such as "plural of X" or "alternative form of X" say nothing about the meaning. */
const FORM_OF = /^\(?(?:[\w-]+ ){0,4}(?:plural|singular|participle|past|tense|comparative|superlative|gerund|form|spelling|misspelling|abbreviation|initialism|acronym|clipping|contraction|ellipsis|synonym|variant|inflection|diminutive|alternative|short) (?:[\w-]+ ){0,3}(?:of|for)\b/i;
/** "Used to express surprise" explains a use. It cannot stand where a meaning like "to jump" can. */
const NON_GLOSS = /^(?:used|indicat|express(?:es|ing)|denot|introduc|said (?:of|by|to|when|as)|a term of|an? (?:expression|exclamation|intensifier|greeting|response|interjection)|form(?:s|ing) |added|append|attached|placed|signif|marks? |shows? that|see )/i;
/** "A branch office of such an institution" leans on the line above it in the dictionary and says little by itself. */
const LEANS = /\bsuch an? [\w-]+$|\bof (?:this|these|those)\b|\b(?:the above|the preceding|the former|the latter|the foregoing|thereof|aforementioned|aforesaid|previous sense|sense \d)\b/i;
export const isGloss = (def) => !NON_GLOSS.test(def);

/** One style for all answers, whatever source they come from: capital first, no full stop, not endless. */
export function tidy(def, max = 190) {
  let t = String(def || '').replace(/\s+/g, ' ').trim().replace(/^[;:,.\s]+/, '').replace(/[\s.;:,]+$/, '');
  if (t.length > max) {
    const at = [...t.slice(0, max).matchAll(/[;.](?=\s)/g)].map((x) => x.index).filter((i) => i > 40).pop();
    if (at) t = t.slice(0, at).trim();
  }
  if ((t.match(/\(/g) || []).length > (t.match(/\)/g) || []).length) t += ')';
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
const PROPER = /^(?:I|[A-Z][a-z]*[A-Z]\w*|[A-Z]{2,}.*|(?:English|French|German|Greek|Roman|Latin|British|American|Chinese|Japanese|Indian|Irish|Scottish|Spanish|Italian|European|Christian|Jewish|Muslim|Islamic|Catholic|Buddhist|Hindu|Christ|God|Earth|Internet|January|February|March|April|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b.*)$/;
/** The same text inside a sentence: "Lasting a short time" -> "lasting a short time". */
export const inline = (def, pos = '') => {
  const t = tidy(def);
  const low = PROPER.test(t.split(' ')[0]) ? t : t[0].toLowerCase() + t.slice(1);
  return pos === 'verb' && isGloss(t) && !/^(?:to|not to|\()/.test(low) ? 'to ' + low : low; // some sources leave the "to" out
};
const plainText = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const sameText = (a, b) => plainText(a) === plainText(b);

// ---- finding the word in a sentence ---------------------------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2019]/g, "['\u2019]").replace(/[ -]/g, '[ -]');
const OWNER = "(?:my|your|his|her|its|our|their|one['\u2019]s|\\p{L}+['\u2019]s?)";
const SELF = '(?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves|oneself)';

/** Regular endings: bank -> banks, banked, banking. Irregular forms come from the saved entry. */
export function inflect(w) {
  const l = w.toLowerCase();
  const out = [w, w + 's', w + 'es', w + 'ed', w + 'ing', w + 'er', w + 'est'];
  if (/e$/.test(l)) out.push(w + 'd', w.slice(0, -1) + 'ing', w + 'r', w + 'st');
  if (/[^aeiou]y$/.test(l)) out.push(...['ies', 'ied', 'ier', 'iest'].map((x) => w.slice(0, -1) + x));
  if (/[^aeiou][aeiou][bdfgklmnprtvz]$/.test(l)) out.push(...['ed', 'ing', 'er', 'est'].map((x) => w + l.at(-1) + x));
  return out;
}
function patternOf(names, forms) {
  const alts = [];
  for (const n of uniq([...names, ...forms])) {
    if (!n || /\b(someone|somebody|something|sth|sb)\b/i.test(n)) continue; // "take someone for a ride" has a hole in the middle
    const words = n.split(' ');
    if (words.length === 1) { alts.push(...inflect(n).map(esc)); continue; }
    const rest = words.slice(1).map((w) => (/^one['\u2019]s$/i.test(w) ? OWNER : /^oneself$/i.test(w) ? SELF : esc(w))).join('[ -]');
    const first = /^one['\u2019]s$/i.test(words[0]) ? OWNER : `(?:${uniq(inflect(words[0])).map(esc).join('|')})`;
    alts.push(`${first}[ -]${rest}`);
  }
  if (!alts.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}\\p{M}-]|\\p{L}['\u2019])(?:${uniq(alts).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}\\p{M}-])`, 'giu');
}
/** Take the word out of a sentence. Returns { text with GAP, form } or null when it is not there exactly once. */
export function cut(sentence, re) {
  if (!re) return null;
  const hits = [...sentence.matchAll(re)];
  if (hits.length !== 1) return null;
  const { index, 0: form } = hits[0];
  // "an ___" would give away the first letter
  const before = sentence.slice(0, index).replace(/(^|[^\p{L}])(an?)(\s+)$/iu, (_, a, art, sp) => `${a}${art[0]}(n)${sp}`);
  return { text: before + GAP + sentence.slice(index + form.length), form };
}
export const mask = (def, re) => (re ? def.replace(re, GAP) : def);

// ---- sentences and conversations -----------------------------------------------------------------------------------
const FULL = /^["'\u201C\u2018(]?\p{Lu}[\s\S]*[.!?\u2026]["'\u201D\u2019)]*$/u;
const ODD = /[[\]{}=<>|\u2192\u21D2]|\.\.\.|\u2026|https?:/;
/** "Anna: Was it long? Ben: No." or "\u2013 Was it long? \u2013 No." becomes [{ who, t }]. */
export function dialogue(text) {
  const s = String(text || '').trim();
  const marks = [...s.matchAll(/(?:^|[\s/|])(\p{Lu}[\p{L}'\u2019]{0,14}(?: \p{Lu}[\p{L}'\u2019]{0,14})?):\s+/gu)];
  if (marks.length >= 2 && marks[0].index === 0) {
    const lines = marks.map((m, i) => ({ who: m[1], t: s.slice(m.index + m[0].length, marks[i + 1]?.index ?? s.length).replace(/[\s/|]+$/, '') })).filter((l) => l.t);
    if (lines.length >= 2 && new Set(lines.map((l) => l.who)).size >= 2) return lines;
  }
  if (/^[\u2013\u2014-]\s*\S/.test(s)) {
    const parts = s.split(/(?:^|\s)[\u2013\u2014-]\s*(?=["\u201C\p{Lu}])/u).map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 2 && parts.every((x) => /[.!?\u2026]["\u201D]?$/.test(x))) return parts.map((t, i) => ({ who: 'AB'[i % 2], t }));
  }
  return null;
}
/** Some sources print "she had to work overtime" without a capital and a full stop. It is a whole sentence all the same. */
const CLAUSE = /^(?:(?:i|you|he|she|it|we|they|there)(?:['\u2019]\w+)? \S+ \S+|let['\u2019]s \S+ \S+|don['\u2019]t \S+ \S+|(?:this|that) (?:is|was|will|has) \S+)/i;
const written = (t) => (CLAUSE.test(t) ? t[0].toUpperCase() + t.slice(1).replace(/\bi(?=\b)(?!\.)/g, 'I') + (/[.!?\u2026]["'\u201D\u2019)]*$/.test(t) ? '' : '.') : t);
const wordsIn = (s) => (s.match(/[\p{L}\p{N}'\u2019-]+/gu) || []).length;

function usable(text, re) {
  const t = written(text.replace(/\s+/g, ' ').trim());
  if (t.length > 220 || ODD.test(t)) return null;
  const c = cut(t, re);
  if (!c) return null;
  const others = wordsIn(c.text);
  const full = FULL.test(t);
  return others >= (full ? 2 : 3) ? { ...c, whole: t, full } : null;
}

// ---- one word ----------------------------------------------------------------------------------------------------------
const cache = new WeakMap(); // entry object -> material; an entry that changes is a new object
const lower = (list) => list.map((x) => String(x).toLowerCase());
const PLAIN = /^[\p{L}][\p{L}\p{M} '\u2019-]*$/u;

/** All meanings in one flat list. A meaning with finer divisions counts once. */
function sensesOf(dict) {
  return (dict?.parts || []).flatMap((p) => p.senses.flatMap((s) => (s.def ? [s] : (s.sub || []).filter((x) => x.def)).map((x) => ({
    pos: p.pos, def: x.def, labels: x.labels || [], old: !!x.old, own: !!x.own, ex: (x.ex || []).filter((q) => q.k === 'example').map((q) => q.t).concat((s === x ? s.sub || [] : []).flatMap((q) => (q.ex || []).filter((r) => r.k === 'example').map((r) => r.t))),
  }))));
}

export async function material(e) {
  const mine = E.personal(e.id).examples || [];
  const old = cache.get(e);
  if (old && old.mine === JSON.stringify(mine)) return old.m;
  const [dict, ...twins] = await Promise.all([store.getDict(e.id), ...E.siblings(e).filter((x) => x.id !== e.id).map((x) => store.getDict(x.id))]);
  const m = make({ id: e.id, key: e.key, word: E.shown(e), names: [E.shown(e), e.word, e.us, e.uk, e.key, ...(e.also || [])], pos: e.pos?.[0] || 'other', lv: e.lv || 0, dom: e.dom || [], cats: e.cats || [], links: e.links || [] },
    dict || { parts: [{ pos: e.pos?.[0] || 'other', senses: [{ def: e.def, own: true }] }] }, twins, mine);
  cache.set(e, { mine: JSON.stringify(mine), m });
  return m;
}

function make(head, dict, twins, mine) {
  const names = uniq(head.names.filter(Boolean), (x) => x.toLowerCase());
  const formList = (dict.parts || []).flatMap((p) => (p.forms || []).flatMap((f) => String(f.v || '').split(/,\s*|\s+or\s+/).map((v) => ({ pos: p.pos, l: f.l, v: v.trim() })))).filter((f) => f.v && !/^(more|most) /.test(f.v) && f.v !== '-');
  const re = patternOf(names, formList.map((f) => f.v));
  const all = sensesOf(dict);
  const live = all.filter((s) => !FORM_OF.test(s.def) && tidy(s.def).length > 2);
  const good = live.filter((s) => !s.old);
  const clear = good.filter((s) => !LEANS.test(tidy(s.def)));
  const senses = (clear.length ? clear : good.length ? good : live).map((s, i) => ({ ...s, n: i, text: tidy(s.def) }));
  const syn = (dict.syn || []).filter((x) => PLAIN.test(x.w));
  const ant = (dict.ant || []).filter((x) => PLAIN.test(x.w));
  const twinSenses = twins.flatMap(sensesOf);
  return {
    ...head, names: lower(names), re, forms: formList, senses,
    /** every meaning on file, old ones and those of the same spelling included: what a wrong answer must not match */
    known: [...all, ...twinSenses].map((s) => s.def),
    twins: twinSenses.filter((s) => !s.old && !FORM_OF.test(s.def) && !LEANS.test(tidy(s.def))).map((s) => ({ ...s, text: tidy(s.def) })),
    syn, ant,
    near: new Set(lower([...syn.map((x) => x.w), ...twins.flatMap((t) => (t?.syn || []).map((x) => x.w)), ...(dict.kind || []), ...(dict.eg || []), ...(dict.alt || []).map((x) => x.w)])),
    mine,
    get heard() { return this.sentenceList ||= sentences(this); },
    get tok() { return this.tokList ||= this.known.map(tokens); },
    get stem() { return this.stemList ||= this.names.map(tokens).filter((t) => t.size); },
  };
}

/** Example sentences with the word taken out, yours first, whole sentences before fragments. */
function sentences(m) {
  const own = m.mine.map((t) => ({ t, s: m.senses[0], own: true }));
  const found = m.senses.flatMap((s) => s.ex.map((t) => ({ t, s })));
  const plain = [], talks = [];
  for (const x of [...own, ...found]) {
    if (!x.s) continue;
    const lines = dialogue(x.t);
    if (lines) {
      const cuts = lines.map((l) => cut(l.t, m.re));
      const all = lines.reduce((n, l) => n + [...l.t.matchAll(m.re || /$^/g)].length, 0);
      const at = cuts.findIndex(Boolean);
      if (at >= 0 && all === 1 && x.t.length <= 420) talks.push({ lines: lines.map((l, i) => (i === at ? { who: l.who, t: cuts[at].text } : l)), form: cuts[at].form, sense: x.s, own: x.own, whole: x.t });
      continue;
    }
    const u = usable(x.t, m.re);
    if (u) plain.push({ ...u, sense: x.s, own: x.own });
  }
  const rank = (x) => (x.own ? 0 : 1) + (x.full ? 0 : 2) + Math.min(4, x.sense.n) * 0.3;
  return { plain: plain.sort((a, b) => rank(a) - rank(b)), talks };
}

/** The entry of a word in the bundled dictionary, in the same shape. Used for wrong answers when your own words run short. */
export function fromRecord(r) {
  const s = r.senses;
  return make({ id: '', key: r.word.toLowerCase(), word: r.word, names: [r.word], pos: s[0].pos, lv: r.lv || 0, dom: uniq(s.map((x) => x.lexname)), cats: [], links: [], bundled: true },
    { parts: uniq(s.map((x) => x.pos)).map((pos) => ({ pos, forms: [], senses: s.filter((x) => x.pos === pos).map((x) => ({ def: x.def, labels: x.tags, ex: [] })) })), syn: s.flatMap((x) => [...x.syn, ...x.similar].map((w) => ({ w }))), ant: s.flatMap((x) => x.ant.map((w) => ({ w: w.replace('~', '') }))), kind: s.map((x) => x.hyper).filter(Boolean), eg: s.flatMap((x) => x.hypo) }, [], []);
}

// ---- could this be right too? --------------------------------------------------------------------------------------------
const TOO_CLOSE = 0.34;
const root = (w) => w.replace(/^(un|in|im|dis|re|non|over|under|mis)(?=.{4})/, '');
function sameFamily(a, b) {
  if (/\s/.test(a) || /\s/.test(b)) { // "cup of tea" and "someone's cup of tea" are one expression
    const [x, y] = [a, b].map((s) => looseKey(s).replace(/\b(?:ones|someone|something|oneself) ?/g, '').trim()).sort((p, q) => p.length - q.length);
    return x === y || (x.length > 3 && ` ${y} `.includes(` ${x} `));
  }
  const n = Math.min(a.length, b.length);
  for (const [x, y] of [[a, b], [root(a), root(b)]]) { const k = Math.min(n, 5); if (k >= 3 && x.length >= k && y.length >= k && x.slice(0, k) === y.slice(0, k) && (n >= 5 || x === y || x.startsWith(y) || y.startsWith(x))) return true; }
  return false;
}
/** Could `def` pass as a meaning of the word m? Then it must not be shown as a wrong answer for it, nor m for it. */
export function fits(def, m) {
  const t = tokens(def);
  if (m.known.some((k) => sameText(k, def))) return true;
  if (m.tok.some((k) => overlap(t, k) >= TOO_CLOSE)) return true;
  if (m.re && def.search(m.re) >= 0) return true;
  if (m.stem.some((s) => [...s].every((x) => t.has(x)))) return true;               // the definition names the word itself
  if (t.size <= 3) for (const s of m.near) { const st = tokens(s); if (st.size && [...st].every((x) => t.has(x))) return true; } // "Joyful" for "happy"
  return false;
}
const pairs = new WeakMap();
/** Are two words too close in meaning, spelling or origin for one to be a fair wrong answer for the other? */
export function clash(a, b) {
  let row = pairs.get(a);
  if (!row) pairs.set(a, row = new WeakMap());
  if (!row.has(b)) row.set(b, related(a, b));
  return row.get(b);
}
function related(a, b) {
  if (a.key === b.key || a.names.some((n) => b.names.includes(n))) return true;
  if (a.names.some((n) => b.near.has(n)) || b.names.some((n) => a.near.has(n))) return true;
  if (a.names.some((x) => b.names.some((y) => sameFamily(x, y)))) return true;
  for (const n of a.near) if (b.near.has(n)) return true; // a synonym in common
  return false;
}
export const closeTexts = (a, b) => sameText(a, b) || overlap(tokens(a), tokens(b)) >= TOO_CLOSE;
/** May the word b, with the meaning db, stand beside a (with da) as a wrong answer? */
export const distinct = (a, da, b, db) => !clash(a, b) && !fits(db, a) && !fits(da, b) && !closeTexts(da, db);

// ---- more words for wrong answers ---------------------------------------------------------------------------------------------
let extra = null;
const BLUNT = /vulgar|offensive|slur|derogatory|obscene|disparaging|taboo|slang/i;
/** Ordinary words from the bundled dictionary. Reads a few of its 64 files, once per visit. */
export function bundled() {
  extra ||= lexicon.some(3).then((list) => list.filter((r) => r.senses.length && r.senses.length <= 6 && (r.zipf >= 3 || (r.word.includes(' ') && r.senses[0].pos !== 'noun')) && PLAIN.test(r.word) && r.word === r.word.toLowerCase() && r.word.length > 2 && !r.senses.some((s) => s.tags.some((t) => BLUNT.test(t)) || BLUNT.test(s.def))).map(fromRecord));
  extra.catch(() => { extra = null; });
  return extra;
}
