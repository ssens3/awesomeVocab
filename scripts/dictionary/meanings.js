// Deciding what counts as "a different meaning".
//
// Rule of thumb used by lexicographers: words that merely look alike (bank/bank) have separate
// origins, so Wiktionary's numbered etymologies are the first cut. Noun, verb and adjective uses
// that share an origin stay together in one entry.
//
// Second cut: one origin can still cover clearly different things (crane: a bird / a machine;
// mouse: an animal / a device). When WordNet's sense clusters confidently place senses
// in different concrete domains, those senses become their own entry.
//
// No free source draws these lines perfectly, so every entry can be split or merged by hand.

import { tokens, overlap, slug } from '../core/util.js';

const OLD = /^(now |chiefly |largely )?(obsolete|archaic|historical|dated|rare|very rare|uncommon|nonce word|dialectal|dialect|nonstandard|Scotland|Geordie|Northern England|Northumbria|Northern Ireland|Ulster|Yorkshire|Cockney rhyming slang|US dialectal|UK dialectal|UK dialect|Internet slang)$/i;
const TECH = /^(computing|Internet|computer security|video games|graphical user interface|programming)$/i;
const MAIN_POS = new Set(['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'interjection', 'determiner', 'article', 'numeral', 'particle', 'phrase', 'idiom', 'proverb', 'contraction', 'participle', 'postposition']);
const MAX_ENTRIES = 6;

export const isOld = (s) => s.labels.some((l) => OLD.test(l)) || (!!s.sub.length && !s.def && s.sub.every(isOld));

/** Remove senses that only say "plural of X"; report X so the caller can follow it. */
function realSenses(part, forms) {
  const keep = [];
  for (const s of part.senses) {
    if (s.formOf) forms.push({ target: s.formOf, kind: s.formKind, pos: part.pos });
    else keep.push(s);
  }
  return keep;
}

/**
 * @param page   result of parseEnglish()
 * @param rec    bundled record for the same word (or null)
 * @returns { groups, more, forms }  groups: entries to save; more: rare/obsolete ones to offer
 */
export function groupMeanings(page, rec, { proper = false } = {}) {
  const forms = [];
  const groups = [];
  for (const e of page.etyms) {
    const parts = e.parts.map((p) => ({ ...p, senses: realSenses(p, forms) })).filter((p) => p.senses.length);
    if (!parts.length) continue;
    // "From the noun." is the same meaning used as another part of speech, not a new word
    const same = groups.length && e.text.length < 170 && /\b((from|of|see|after|verbing of|conversion of) (the )?(above |preceding |foregoing )?(noun|verb|adjective|adverb)|etymology 1|verbed from|see above)\b/i.test(e.text);
    if (same) { groups[groups.length - 1].parts.push(...parts); continue; }
    groups.push({ ety: e, parts, split: 0 });
  }
  const cut = groups.flatMap((g) => splitByDomain(g, rec));
  for (const g of cut) {
    const all = g.parts.flatMap((p) => p.senses);
    g.main = g.parts.some((p) => MAIN_POS.has(p.pos));
    g.rare = all.every(isOld) || (!g.main && !proper);
    // living senses first, historical ones last, and the sense people meet most often on top
    for (const p of g.parts) p.senses = [...leadSense(p.senses.filter((s) => !isOld(s)), p.pos, rec), ...p.senses.filter(isOld)];
  }
  let live = cut.filter((g) => !g.rare);
  let more = cut.filter((g) => g.rare);
  if (!live.length) { live = more.slice(0, 1); more = more.slice(1); }
  if (live.length > MAX_ENTRIES) { more = [...live.slice(MAX_ENTRIES), ...more]; live = live.slice(0, MAX_ENTRIES); }
  nameGroups([...live, ...more], rec);
  return { groups: live, more, forms };
}

/**
 * Wiktionary often opens with an older or narrower sense ("poignant: neat; eloquent"). The lead
 * sense becomes the short definition in lists and on flashcards, so pick it with evidence:
 * position, number of examples, and closeness to the senses WordNet puts first.
 */
function leadSense(senses, pos, rec) {
  if (senses.length < 2) return senses;
  const top = (rec?.senses || []).filter((w) => w.pos === pos).slice(0, 2).map((w, i) => [tokens([w.def, ...w.syn, ...w.similar, w.hyper].join(' ')), 1 - i * 0.25]);
  const score = (s, i) => {
    const t = tokens(senseText(s));
    const near = Math.max(0, ...top.map(([w, k]) => overlap(t, w) * k));
    const marked = s.labels.filter((l) => /figurative|by extension|slang|chiefly|UK|US|of a |computing|nautical|specifically/i.test(l)).length;
    return Math.max(0, 0.3 - i * 0.06) + Math.min(4, s.ex.length + s.sub.length) * 0.09 + near * 1.1 - marked * 0.12;
  };
  const ranked = senses.map((s, i) => [score(s, i), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const [best, at] = ranked[0];
  if (at === 0 || best - score(senses[0], 0) < 0.12) return senses;
  return [senses[at], ...senses.filter((_, i) => i !== at)];
}

const CLASS = { animal: 'animal', plant: 'plant', food: 'plant', substance: 'substance', body: 'body', artifact: 'artifact', object: 'nature', location: 'nature', person: 'person', time: 'time' };
const concrete = (x) => { const [p, c] = x.split('.'); return p === 'noun' ? CLASS[c] || '' : ''; };
const senseText = (s) => [s.def, ...s.syn.map((x) => x.w), ...s.sub.map((x) => x.def)].join(' ');

/** Best WordNet sense for a dictionary sense, or null when nothing is close enough. */
export function matchSense(s, pos, rec, min = 0.2) {
  if (!rec) return null;
  const a = tokens(senseText(s));
  let best = null;
  let score = min;
  for (const w of rec.senses) {
    if (w.pos !== pos) continue;
    const b = tokens([w.def, ...w.syn, w.hyper].join(' '));
    const v = overlap(a, b);
    if (v > score) { score = v; best = w; }
  }
  return best && { sense: best, score };
}

function splitByDomain(g, rec) {
  if (!rec) return [g];
  const noun = g.parts.find((p) => p.pos === 'noun');
  if (!noun || noun.senses.length < 2) return [g];
  // place each noun sense
  const where = noun.senses.map((s) => {
    if (s.labels.some((l) => TECH.test(l))) return { key: 'tech' };
    const m = matchSense(s, 'noun', rec, 0.24);
    const c = m && concrete(m.sense.lexname);
    return c ? { key: c, group: m.sense.group } : null;
  });
  const first = where.findIndex(Boolean);
  if (first < 0) return [g];
  const home = where[first].key;
  const homeGroup = where[first].group;
  const buckets = new Map([[home, []]]);
  let current = home;
  noun.senses.forEach((s, i) => {
    const w = where[i];
    // person senses are usually an extension of the main one ("star", "head"), so they stay
    if (w && !isOld(s)) current = w.key === 'person' || (w.group != null && w.group === homeGroup) ? home : w.key;
    else if (!w && current !== home && overlap(tokens(senseText(s)), tokens(buckets.get(current).map(senseText).join(' '))) < 0.12) current = home;
    if (!buckets.has(current)) buckets.set(current, []);
    buckets.get(current).push(s);
  });
  if (buckets.size < 2) return [g];
  const out = [];
  let i = 0;
  for (const [, senses] of buckets) { out.push({ ety: g.ety, split: ++i, parts: [{ ...noun, senses }] }); }
  // send verb/adjective senses to the split they talk about, by default to the main one
  for (const p of g.parts) {
    if (p === noun) continue;
    const by = out.map(() => []);
    for (const s of p.senses) {
      const t = tokens(senseText(s));
      const m = matchSense(s, p.pos, rec);
      const scores = out.map((o, k) => overlap(t, tokens(o.parts[0].senses.map(senseText).join(' '))) + (m && [...where].some((w, j) => w?.group === m.sense.group && buckets.get([...buckets.keys()][k]).includes(noun.senses[j])) ? 0.2 : 0));
      const top = Math.max(...scores);
      // "to lift with a crane" belongs to the crane that is a tool
      const tool = rec.word && new RegExp(`\\b(with|using|by means of|in|on)\\b[^.;]*\\b(a|an|the) ${rec.word.replace(/[^\p{L} -]/gu, '')}\\b`, 'i').test(s.def) ? [...buckets.keys()].findIndex((k) => k === 'artifact' || k === 'tech') : -1;
      by[tool >= 0 ? tool : top > 0.08 ? scores.indexOf(top) : 0].push(s);
    }
    by.forEach((senses, k) => { if (senses.length) out[k].parts.push({ ...p, senses }); });
  }
  return out;
}

// ---- labels -----------------------------------------------------------------------------------

const LEAD = /^(?:(?:a|an|the|any|one|some|to be|to)\s+)?(?:(?:of (?:various|several|numerous|a|an|the)|of|member of|kind of|type of|sort of|form of|piece of|act of|state of|quality of|condition of|process of|instance of|group of|set of|series of|small|large|long|certain|particular|various|several|numerous|very|usually|especially)\s+)*(?:(?:a|an|the)\s+)?/i;
const CUT = /\s*(?:[,;:.([\u2013\u2014]|\b(?:that|which|who|whom|whose|where|in which|on which|used|for|with|from|having|consisting|such as|especially|usually|typically|as|when|by|so|because|about|containing|characteri[sz]ed|caused|resulting|made|designed|intended|of the (?:order|family|genus|class|species)|or)\b)/i;

const VAGUE = /^(device|thing|person|someone|something|place|act|action|state|part|area|item|object|substance|condition|quality|group|piece|way|method|process|structure|instrument|tool|machine|container|material|unit|event|position|amount|collection|member|animal|plant)$/i;
/** A short plain label from a definition: "An institution where one can ..." -> "institution" */
export function labelFrom(def, word, min = 1) {
  let t = def.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(characteri[sz]ed by|marked by|relating to|of,? or relating to|of,? relating to)[, ]+(or )?/i, '');
  t = t.replace(LEAD, '') || t;
  const words = [];
  let rest = t;
  for (let guard = 0; guard < 6 && words.length < 5; guard++) {
    const m = CUT.exec(rest);
    const chunk = (m ? rest.slice(0, m.index) : rest).trim();
    if (chunk) words.push(...chunk.split(' '));
    if (!m || (words.length >= min && chunk)) break;
    const joiner = m[0].trim();
    rest = rest.slice(m.index + m[0].length);
    if (/^[a-z ]+$/i.test(joiner) && words.length) words.push(joiner);
  }
  const out = words.slice(0, 5);
  while (out.length > 1 && /^(a|an|the|of|in|on|at|to|and|or|one|its|with|for|by|from|that|which|used)$/i.test(out[out.length - 1])) out.pop();
  const s = out.join(' ').replace(/[^\p{L}\p{N}' -]/gu, '').trim().toLowerCase();
  if (min < 3 && VAGUE.test(s)) return labelFrom(def, word, 3); // "device" alone says nothing, "device used to store coins" does
  return s && s !== word.toLowerCase() ? s : def.split(' ').slice(0, 5).join(' ').toLowerCase().replace(/[.,;:]+$/, '');
}

function firstSense(g) {
  for (const p of g.parts) for (const s of p.senses) if (s.def) return { s, pos: p.pos }; else if (s.sub[0]?.def) return { s: s.sub[0], pos: p.pos };
  return { s: { def: '', labels: [], syn: [], sub: [], id: '' }, pos: g.parts[0]?.pos };
}
function nameGroups(groups, rec) {
  const word = rec?.word || '';
  const used = new Set();
  for (const g of groups) {
    const { s, pos } = firstSense(g);
    const cands = [];
    if (s.id && s.id.length < 32 && /[a-z]/i.test(s.id) && s.id.toLowerCase() !== word) cands.push(s.id.toLowerCase());
    let plain = labelFrom(s.def, word);
    if (pos !== 'noun' && !plain.includes(' ')) plain = labelFrom(s.def, word, 3); // "lasting" says too little
    const m = matchSense(s, pos, rec, 0.22);
    // WordNet's own category is often the clearest label: "financial institution" beats "institution"
    if (m && m.sense.hyper && m.sense.hyper !== plain && plain && m.sense.hyper.split(' ').includes(plain.split(' ').pop())) cands.unshift(m.sense.hyper);
    cands.push(plain, labelFrom(s.def, word, 3), labelFrom(s.def, word, 5));
    let label = cands.find((c) => c && !used.has(c)) || `meaning ${used.size + 1}`;
    used.add(label);
    g.label = label;
    g.sig = slug(label);
  }
}

/** Groups built only from the bundled dictionary, for when Wiktionary cannot be reached. */
export function groupsFromRecord(rec) {
  const by = new Map();
  for (const w of rec.senses) {
    if (!by.has(w.group)) by.set(w.group, new Map());
    const parts = by.get(w.group);
    if (!parts.has(w.pos)) parts.set(w.pos, { pos: w.pos, forms: [], gram: [], senses: [], syn: [], ant: [], der: [], rel: [], usage: [], colloc: [], see: [], alt: [] });
    parts.get(w.pos).senses.push({ id: '', def: w.def[0].toUpperCase() + w.def.slice(1), labels: [...w.tags], ex: w.ex.map((t) => ({ t, k: 'example', wn: true })), syn: w.syn.map((x) => ({ w: x })), ant: w.ant.map((x) => ({ w: x.replace('~', ''), ...(x[0] === '~' ? { q: 'indirect opposite' } : {}) })), sub: [], wn: w });
  }
  const groups = [...by.values()].map((m) => ({ ety: null, split: 0, parts: [...m.values()] }));
  const live = groups.slice(0, MAX_ENTRIES);
  const more = groups.slice(MAX_ENTRIES);
  nameGroups([...live, ...more], rec);
  return { groups: live, more, forms: [] };
}
