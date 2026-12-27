// Matching phrases and idioms, whose wording varies more than that of single words.
//
//   tightKey   ignores capitals, spacing and punctuation:  "Dot the i's, and cross the t's" = "dot the is and cross the ts"
//   looseKey   also ignores a leading a / the / to / be, and whose tea it is:  "not my cup of tea" = "not someone's cup of tea"
//   variants   the page titles a dictionary might use for a phrase
//
// Single words are left alone: "we're" and "were" must never count as the same word.

import { cleanWord, wordKey, uniq, cap } from '../core/util.js';

export const isPhrase = (s) => /[^\s-][\s-]+[^\s-]/.test(cleanWord(s));

const tight = new Map();
export function tightKey(s) {
  let k = tight.get(s);
  if (k === undefined) {
    k = isPhrase(s) ? wordKey(s).replace(/['.,;:!?()\u2026]/g, '').replace(/[-/]/g, ' ').replace(/\s+/g, ' ').trim() : wordKey(s);
    if (tight.size > 20000) tight.clear();
    tight.set(s, k);
  }
  return k;
}

const LEAD = /^(?:an?|the|to|be|to be)\s+(?=\S+\s+\S)/;
const OWNER = /\b(?:my|your|his|her|our|their|ones|someones|somebodys)\b/g;
const SELF = /\b(?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves)\b/g;
export const looseKey = (s) => (isPhrase(s) ? tightKey(s).replace(LEAD, '').replace(OWNER, 'ones').replace(SELF, 'oneself').replace(/\bsomebody\b/g, 'someone') : tightKey(s));

/** Likely titles, best first. */
export function variants(input) {
  const p = cleanWord(input);
  const base = uniq([p, p.toLowerCase()]);
  if (!isPhrase(p)) return base;
  const out = [...base];
  const bare = base.map((x) => x.replace(/^(?:an?|the|to be|to|be)\s+(?=\S+\s+\S)/i, ''));
  out.push(...bare);
  for (const x of uniq([...base, ...bare])) {
    if (/\b(my|your|his|her|our|their)\b/i.test(x)) for (const o of ["one's", "someone's"]) out.push(x.replace(/\b(my|your|his|her|our|their)\b/gi, o));
    if (/\b(myself|yourself|himself|herself|ourselves|themselves)\b/i.test(x)) out.push(x.replace(/\b(myself|yourself|himself|herself|ourselves|themselves)\b/gi, 'oneself'));
    if (/\bsomebody\b/i.test(x)) out.push(x.replace(/\bsomebody\b/gi, 'someone'));
  }
  const low = p.toLowerCase();
  if (!/^(?:an?|the)\s/.test(low)) out.push('the ' + low, 'a ' + low);
  out.push(cap(low));
  const plain = /^not (?:my|your|his|her|our|their|one's|someone's) (.+ .+)$/.exec(low)?.[1]; // "not my cup of tea": some dictionaries list only "cup of tea"
  if (plain) out.push(plain);
  if (low.includes('-')) out.push(low.replace(/-/g, ' ')); else if (low.split(' ').length === 2) out.push(low.replace(' ', '-'));
  return uniq(out).slice(0, 24);
}

/** A first guess at what kind of expression something is; the form lets the person change it. */
export function guessType(s) {
  const w = wordKey(s).split(' ');
  if (w.length === 1) return 'noun';
  if (w.length <= 3 && w.slice(1).every((x) => /^(up|down|on|off|in|out|over|away|back|through|around|along|by|into|after|for|with|to|about|across|against|apart|aside|forward|together)$/.test(x))) return 'phrasal verb';
  return 'idiom';
}
