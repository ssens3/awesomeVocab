// The dictionary that ships with the app (data/*.json).
//
// It is built from Open English WordNet, CEFR-J, Octanove, VarCon, ipa-dict, Britfone,
// wordfreq and the SymSpell bigram list (see LICENSES.md). It supplies what Wiktionary does
// not have (CEFR, collocations, frequency) and keeps the app usable when Wiktionary is down.
//
// lexicon.json is a list of about 33,000 words for suggestions and recommendations.
// d00..d63.json hold the full records; a word lives in the file picked by hash(word).

import { wordKey } from '../core/util.js';

const BASE = new URL('../../data/', import.meta.url);
let lex = null;
let ready = null;
const shards = new Map();
const usToUk = new Map();
const ukToUs = new Map();

export const LEVELS = ['', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const POS_NAMES = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb', d: 'determiner', p: 'preposition', o: 'pronoun', c: 'conjunction', i: 'interjection', m: 'number', t: 'particle', x: 'other' };
export const POS_CODE = { noun: 'n', verb: 'v', adjective: 'a', adverb: 'r', determiner: 'd', article: 'd', preposition: 'p', pronoun: 'o', conjunction: 'c', interjection: 'i', numeral: 'm', number: 'm', particle: 't' };
const DOM = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_.~!*+=@%';

export function init() {
  return (ready ||= fetch(new URL('lexicon.json', BASE)).then((r) => {
    if (!r.ok) throw new Error('The bundled word list could not be loaded. Check that the data folder was uploaded.');
    return r.json();
  }).then((j) => {
    const words = j.words.split('|');
    lex = { ...j, words, index: new Map(words.map((w, i) => [w, i])) };
    for (const [us, uk, note, z] of j.variants) {
      if (!usToUk.has(us)) usToUk.set(us, { other: uk, note: note || '', z: z || '' });
      if (!ukToUs.has(uk)) ukToUs.set(uk, { other: us, note: note || '', z: z || '' });
    }
    return lex;
  }).catch((e) => { ready = null; throw e; }));
}

function shardOf(word) {
  let x = 5381;
  for (const ch of word.toLowerCase()) x = (Math.imul(x, 33) + ch.codePointAt(0)) >>> 0;
  return x % lex.shards;
}
function loadShard(i) {
  if (!shards.has(i)) {
    const p = fetch(new URL(`d${String(i).padStart(2, '0')}.json`, BASE)).then((r) => { if (!r.ok) throw new Error('missing data file ' + i); return r.json(); });
    p.catch(() => shards.delete(i));
    shards.set(i, p);
  }
  return shards.get(i);
}

/** The records in a few of the files, those already loaded first. Gives a supply of ordinary words without reading all 64. */
export async function some(n = 3) {
  await init();
  const pick = [...shards.keys()].slice(0, n);
  while (pick.length < Math.min(n, lex.shards)) { const i = Math.floor(Math.random() * lex.shards); if (!pick.includes(i)) pick.push(i); }
  const data = await Promise.all(pick.map((i) => loadShard(i).catch(() => ({}))));
  return data.flatMap((d) => Object.keys(d).map((w) => ({ ...expand(w, d[w]), lv: quickLevel(w).level })));
}

/** Full record for a word, or null. Tries the usual capitalizations. */
export async function record(word) {
  await init();
  const w = word.trim();
  const data = await loadShard(shardOf(w));
  const low = w.toLowerCase();
  for (const c of [w, low, low[0].toUpperCase() + low.slice(1), low.toUpperCase()]) if (Object.hasOwn(data, c)) return expand(c, data[c]);
  return null;
}

// Give the compact fields readable names.
function expand(word, r) {
  const mark = (list) => (list || []).map((x) => (x[0] === '~' ? { ipa: x.slice(1), alt: true } : { ipa: x, alt: false }));
  return {
    word,
    zipf: r.z || 0,
    cefr: Object.fromEntries(Object.entries(r.c || {}).map(([p, v]) => [p, { level: +v[0], src: v[1] === 'J' ? 'CEFR-J Vocabulary Profile' : 'Octanove Vocabulary Profile' }])),
    ipaUs: mark(r.us), ipaUk: mark(r.uk),
    related: r.r || [], irregular: r.f || {}, phrases: (r.p || []).map(([p, pos, g]) => ({ p, pos: POS_NAMES[pos] || '', g })),
    colloc: r.k || null,
    senses: (r.s || []).map((s) => ({
      pos: POS_NAMES[s.p], def: s.d, lexname: lex.lexnames[s.l], group: s.g, syn: s.y || [], ex: s.e || [], ant: s.a || [], similar: s.m || [],
      hyper: s.h || '', hypo: s.o || [], frames: (s.f || []).map((i) => lex.frames[i]), tags: (s.t || []).filter((t) => t[0] !== '@'), topics: (s.t || []).filter((t) => t[0] === '@').map((t) => t.slice(1)),
    })),
  };
}

// ---- levels -------------------------------------------------------------------
/** Level estimated from how common a word is. Never shown without the word "estimated". */
export function estimateLevel(zipf) {
  if (!zipf) return 0;
  return 1 + lex.thresholds.filter((t) => zipf < t).length;
}
/** Quick level lookup from the in-memory list: { level, estimated } */
export function quickLevel(word) {
  const i = lex?.index.get(word.toLowerCase());
  if (i == null) return { level: 0, estimated: false };
  const v = parseInt(lex.levels[i], 16);
  return v > 6 ? { level: v - 6, estimated: true } : { level: v, estimated: false };
}
export const has = (word) => !!lex?.index.has(word.toLowerCase());
export const rank = (word) => lex?.index.get(word.toLowerCase()) ?? Infinity;

/** Everything needed to pick recommendations without loading a data file. */
export function listing() {
  return lex.words.map((w, i) => { const v = parseInt(lex.levels[i], 16); return { w, level: v > 6 ? v - 6 : v, estimated: v > 6, pos: POS_NAMES[lex.pos[i]] || '', domain: lex.lexnames[DOM.indexOf(lex.domains[i])] || '' }; });
}

// ---- spelling ---------------------------------------------------------------------
/** US and UK spelling of a word: { us, uk, note, z } or null when the spelling is shared. */
export function spellings(word) {
  const w = word.toLowerCase();
  if (usToUk.has(w)) { const v = usToUk.get(w); return { us: w, uk: v.other, note: v.note, z: v.z }; }
  if (ukToUs.has(w)) { const v = ukToUs.get(w); return { us: v.other, uk: w, note: v.note, z: v.z }; }
  return null;
}
/**
 * One key for "colour" and "color" so both count as the same word. Pairs that differ only in
 * one meaning (cheque/check, storey/story) carry a note in the data and stay separate words.
 */
export function canonicalKey(word) {
  const k = wordKey(word);
  const s = spellings(k);
  return s && !s.note ? s.us : k;
}

export function complete(prefix, n = 6) {
  if (!lex || prefix.length < 2) return [];
  const p = prefix.toLowerCase();
  const out = [];
  for (const w of lex.words) if (w.startsWith(p) && w !== p) { out.push(w); if (out.length >= n) break; }
  return out;
}

/** "Did you mean": close spellings, most common first. */
export function nearMisses(word, n = 5) {
  if (!lex) return [];
  const w = word.toLowerCase();
  const max = w.length <= 4 ? 1 : 2;
  const hits = [];
  lex.words.forEach((c, i) => {
    if (Math.abs(c.length - w.length) > max || c === w) return;
    const d = distance(w, c, max);
    if (d <= max) hits.push([d + (c[0] === w[0] ? 0 : 0.6) + i / 60000, c]);
  });
  return hits.sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}
// Damerau-Levenshtein with an early exit
function distance(a, b, max) {
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}
