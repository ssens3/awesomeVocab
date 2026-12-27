// One lookup = Wiktionary (live) + the bundled dictionary, merged into ready-to-save entries.
//
//   lookup('banks') -> { word:'bank', key:'bank', via:{from:'banks', kind:'plural'}, status:'full',
//                        groups:[draft...], more:[draft...], suggestions:[] }
//
// A draft is { summary, dict }: `summary` is the light part used in lists, `dict` the full data.

import { cleanWord, uniq, overlap, tokens, wordSlug, cap } from '../core/util.js';
import { isPhrase, tightKey, looseKey, variants } from './phrases.js';
import * as lexicon from './lexicon.js';
import * as wt from './wiktionary.js';
import { groupMeanings, groupsFromRecord, matchSense, isOld } from './meanings.js';

export const SOURCES = {
  wiktionary: { name: 'Wiktionary', license: 'CC BY-SA 4.0' },
  oewn: { name: 'Open English WordNet', license: 'CC BY 4.0', url: 'https://en-word.net/' },
  cefrj: { name: 'CEFR-J Vocabulary Profile', license: 'free with citation', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj' },
  octanove: { name: 'Octanove Vocabulary Profile', license: 'CC BY-SA 4.0', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj' },
  varcon: { name: 'VarCon', license: 'permissive (SCOWL)', url: 'http://wordlist.aspell.net/varcon/' },
  ipadict: { name: 'ipa-dict', license: 'MIT', url: 'https://github.com/open-dict-data/ipa-dict' },
  britfone: { name: 'Britfone', license: 'MIT', url: 'https://github.com/JoseLlarena/Britfone' },
  cmudict: { name: 'CMU Pronouncing Dictionary', license: 'permissive', url: 'https://github.com/cmusphinx/cmudict' },
  bigrams: { name: 'SymSpell bigram list', license: 'MIT', url: 'https://github.com/wolfgarbe/SymSpell' },
  wordfreq: { name: 'wordfreq', license: 'CC BY-SA 4.0', url: 'https://github.com/rspeer/wordfreq' },
  roots: { name: 'Wikipedia, lists of Greek and Latin roots in English', license: 'CC BY-SA 4.0', url: 'https://en.wikipedia.org/wiki/List_of_Greek_and_Latin_roots_in_English' },
  rootDeck: { name: 'Word roots deck by jupsh', license: 'CC BY-SA 4.0', url: 'https://github.com/jupsh/anki-word-roots' },
  morphynet: { name: 'MorphyNet', license: 'CC BY-SA 3.0', url: 'https://github.com/kbatsuren/MorphyNet' },
};

/**
 * Look a word up.
 * @param opts.offline  use only the bundled dictionary
 * @param opts.gap      milliseconds between requests (larger for bulk imports)
 */
export async function lookup(input, { offline = false, gap = 300 } = {}) {
  await lexicon.init();
  const asked = cleanWord(input);
  let word = asked;
  let via = null;
  let note = '';
  let page = null;
  let reached = !offline;
  let near = [];
  const phrase = isPhrase(asked);

  if (!offline) {
    try {
      ({ page, word, via, near = [] } = await resolve(asked, gap));
    } catch (e) {
      if (!(e instanceof wt.SourceError)) throw e;
      reached = false;
      note = e.message;
    }
  } else note = 'Looked up in the bundled dictionary only.';

  let rec = await lexicon.record(word);
  if (!rec && !page && phrase) {
    for (const v of variants(asked)) { rec = await lexicon.record(v); if (rec) { word = rec.word; if (tightKey(word) !== tightKey(asked)) via = { from: asked, kind: 'listed' }; break; } }
  }
  if (!rec && !page) {
    // maybe an inflected form: try the simple endings against the bundled list
    const base = baseForm(asked.toLowerCase());
    if (base) { rec = await lexicon.record(base); if (rec) { via = { from: asked, kind: 'form' }; word = base; } }
  }
  const spell = lexicon.spellings(word);
  if (spell && !spell.note) {
    // "colour" and "color" are one word: file it under the US spelling, show both
    if (word.toLowerCase() === spell.uk && !page) { const other = await lexicon.record(spell.us); if (other) { rec = other; word = spell.us; } }
  }

  const proper = /^\p{Lu}/u.test(word) && word === asked;
  let found = page ? groupMeanings(page, rec, { proper }) : { groups: [], more: [] };
  let status = 'full';
  if (!found.groups.length && rec?.senses.length) { found = groupsFromRecord(rec); status = reached && !page ? 'full' : 'basic'; page = null; }
  if (!found.groups.length) {
    return { word: asked, key: lexicon.canonicalKey(asked), via: null, status: 'none', reached, note, groups: [], more: [], suggestions: phrase ? near : lexicon.nearMisses(asked) };
  }
  const ctx = { word, rec, page, spell, status, via, single: found.groups.length + found.more.length === 1 };
  const build = (g, i) => draft(g, i, ctx);
  return { word, key: lexicon.canonicalKey(word), via, status, reached, note, groups: found.groups.map(build), more: found.more.map((g, i) => build(g, found.groups.length + i)), suggestions: [] };
}

/** Find the Wiktionary page, following "plural of ..." and "British spelling of ..." links. */
async function resolve(asked, gap) {
  const low = asked.toLowerCase();
  let raw = null;
  let near = [];
  if (isPhrase(asked)) ({ raw, near } = await phrasePage(asked, gap));
  else {
    for (const t of uniq([asked === low ? low : asked, low, cap(low), low.toUpperCase()])) {
      if (t === low.toUpperCase() && low.length > 6) continue;
      raw = await wt.fetchEnglish(t, { gap });
      if (raw) break;
    }
  }
  if (!raw) return { page: null, word: asked, via: null, near };
  let page = wt.parseEnglish(raw.html, raw.title);
  let word = raw.title;
  let via = isPhrase(asked) && tightKey(word) !== tightKey(asked) ? { from: asked, kind: 'listed' } : null;
  for (let hop = 0; hop < 2; hop++) {
    const senses = page.etyms.flatMap((e) => e.parts.flatMap((p) => p.senses));
    const forms = senses.filter((s) => s.formOf);
    if (!senses.length || forms.length < senses.length) break;
    const target = forms[0].formOf;
    const next = await wt.fetchEnglish(target, { gap });
    if (!next) break;
    via = { from: asked, kind: forms[0].formKind || 'form' };
    page = wt.parseEnglish(next.html, next.title);
    word = next.title;
  }
  return { page: page.etyms.length ? page : null, word, via };
}

/**
 * The page for a phrase. Dictionaries file "a blessing in disguise" under "blessing in disguise" and
 * "not my cup of tea" under "someone's cup of tea", so the likely titles are checked together first,
 * then the site's own search finds titles that differ only in commas, apostrophes or capitals.
 */
async function phrasePage(asked, gap) {
  const same = (t) => tightKey(t) === tightKey(asked);
  const close = (t) => looseKey(t) === looseKey(asked);
  const open = async (titles) => { for (const t of titles.slice(0, 3)) { const raw = await wt.fetchEnglish(t, { gap }); if (raw) return raw; } return null; };
  let raw = null;
  if (asked === asked.toLowerCase() && tightKey(asked) === looseKey(asked)) raw = await wt.fetchEnglish(asked, { gap });
  if (!raw) raw = await open(await wt.existing(variants(asked), { gap }));
  if (raw) return { raw, near: [] };
  let titles = await wt.searchTitles(`intitle:"${tightKey(asked)}"`, { gap });
  let hits = [...titles.filter(same), ...titles.filter((t) => !same(t) && close(t))];
  if (!hits.length) {
    titles = uniq([...titles, ...await wt.searchTitles(looseKey(asked), { gap })]);
    hits = [...titles.filter(same), ...titles.filter((t) => !same(t) && close(t))];
  }
  raw = await open(hits);
  // offer only titles that share most of the words, in plain English letters
  const want = new Set(looseKey(asked).split(' ').filter((w) => w.length > 2));
  const near = titles.filter((t) => /^[\x20-\x7e]+$/.test(t) && isPhrase(t) && !hits.includes(t) && [...want].filter((w) => looseKey(t).split(' ').includes(w)).length >= Math.max(1, want.size / 2)).slice(0, 5);
  return { raw, near };
}

function baseForm(w) {
  const c = [];
  if (w.endsWith('ies')) c.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) c.push(w.slice(0, -2));
  if (w.endsWith('s')) c.push(w.slice(0, -1));
  if (w.endsWith('ied')) c.push(w.slice(0, -3) + 'y');
  if (w.endsWith('ed')) c.push(w.slice(0, -2), w.slice(0, -1), w.slice(0, -3));
  if (w.endsWith('ing')) c.push(w.slice(0, -3), w.slice(0, -3) + 'e', w.slice(0, -4));
  return c.find((x) => x.length > 2 && lexicon.has(x)) || '';
}

const short = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '\u2026' : s);

// ---- building one entry -------------------------------------------------------------------------
function draft(g, order, ctx) {
  const { word, rec, page, spell, status, via } = ctx;
  const src = [];
  const use = (k, url) => { if (!src.some((s) => s.k === k)) src.push({ k, ...(url ? { url } : {}) }); };
  if (page) use('wiktionary', wt.pageUrl(page.title));
  else if (rec) use('oewn');

  const matched = new Set();  // WordNet senses that correspond to this meaning
  let led = false; // did the first sense find its WordNet counterpart?
  const parts = g.parts.map((p, pi) => {
    const code = lexicon.POS_CODE[p.pos];
    if (pi === 0 && page && rec) { const m = matchSense(p.senses[0], p.pos, rec, 0.16); if (m) { matched.add(m.sense); led = true; } }
    const senses = p.senses.slice(0, 30).map((s) => sense(s, p.pos, rec, matched));
    const level = rec?.cefr[code];
    return clean({
      pos: p.pos, forms: p.forms.length ? p.forms : fallbackForms(rec, code), gram: p.gram, senses,
      usage: p.usage, colloc: p.colloc, lv: level ? { l: level.level, s: level.src } : undefined,
    });
  });
  if (!page) g.parts.forEach((p) => p.senses.forEach((s) => s.wn && matched.add(s.wn)));
  // A lone meaning owns everything WordNet knows about these parts of speech
  if (ctx.single && rec) rec.senses.forEach((s) => { if (parts.some((p) => p.pos === s.pos)) matched.add(s); });
  for (const p of parts) if (p.lv) use(p.lv.s.startsWith('CEFR') ? 'cefrj' : 'octanove');

  // Senses worded too differently to match one by one: compare the whole meaning with each
  // WordNet cluster, and take the closest cluster's senses for this entry's main part of speech.
  if (page && rec && !ctx.single && !led) {
    const mine = tokens(parts.flatMap((p) => p.senses.flatMap((s) => [s.def, ...(s.ex || []).map((x) => x.t)])).join(' '));
    const by = new Map();
    for (const w of rec.senses) by.set(w.group, [by.get(w.group)?.[0] || '', []].map((x, i) => (i ? [...(by.get(w.group)?.[1] || []), w] : `${x} ${w.def} ${w.ex.join(' ')} ${w.hyper} ${w.hypo.join(' ')}`)));
    const best = [...by.values()].map(([t, list]) => [overlap(mine, tokens(t)), list]).sort((a, b) => b[0] - a[0])[0];
    if (best && best[0] > 0.1) {
      const add = best[1].filter((w) => w.pos === parts[0].pos).slice(0, 3);
      const before = [...matched];
      matched.clear();
      [...add, ...before].forEach((w) => matched.add(w));
    }
  }
  const rank = new Map(parts.map((p, i) => [p.pos, i]));
  const wn = [...matched].sort((a, b) => (rank.get(a.pos) ?? 9) - (rank.get(b.pos) ?? 9));
  const low = word.toLowerCase();
  const notSelf = (x) => x.w.toLowerCase() !== low && x.w.toLowerCase() !== spell?.uk && x.w.toLowerCase() !== spell?.us;
  const flat = (k) => g.parts.flatMap((p) => p.senses.flatMap((s) => [s, ...s.sub].flatMap((q) => (q[k] || []).map((x) => ({ ...x, d: short(q.def, 90) })))));
  const extra = g.ety?.extra || {};
  const first = !g.split || g.split === 1;
  const lists = (k) => g.parts.flatMap((p) => p[k] || []).concat(first ? extra[k] || [] : []);
  const syn = uniq([...flat('syn'), ...lists('syn'), ...wn.flatMap((s) => s.syn.map((w) => ({ w, d: s.def, o: 1 }))), ...wn.flatMap((s) => s.similar.map((w) => ({ w, q: 'similar', d: s.def, o: 1 })))].filter(notSelf), (x) => x.w.toLowerCase()).slice(0, 24);
  const ant = uniq([...flat('ant'), ...lists('ant'), ...wn.flatMap((s) => s.ant.map((w) => (w[0] === '~' ? { w: w.slice(1), q: 'indirect opposite', d: s.def, o: 1 } : { w, d: s.def, o: 1 })))].filter(notSelf), (x) => x.w.toLowerCase()).slice(0, 14);
  if (wn.length && (syn.some((x) => x.o) || ant.some((x) => x.o))) use('oewn');

  const derived = uniq([...lists('der'), ...(first ? [] : [])]);
  const phrasesW = derived.filter((w) => w.includes(' '));
  const singles = derived.filter((w) => !w.includes(' ') && !w.startsWith('-'));
  const offered = first && rec ? rec.phrases : [];
  const phr = uniq([...offered.map((p) => ({ p: p.p, pos: p.pos, g: p.g })), ...phrasesW.map((p) => ({ p }))], (x) => x.p.toLowerCase())
    .map((x, i) => ({ x, i, k: idiomatic(x) })).sort((a, b) => b.k - a.k || a.i - b.i).map((o) => o.x).slice(0, 60);
  if (offered.length) use('oewn');

  const pron = pronunciation(g, ctx, use);
  const e = g.ety;
  const ety = e?.text ? clean({ t: e.text, unc: e.uncertain, chain: e.chain, comps: e.comps, shared: g.split > 1 }) : undefined;
  const col = first && rec?.colloc ? rec.colloc : undefined;
  if (col) use('bigrams');

  const alt = uniq([...(e?.alt || []), ...g.parts.flatMap((p) => p.alt || []), ...(page?.alt || []), ...(extra.alt || [])], (x) => x.w);
  const sp = spelling(word, spell, alt, use);
  const doms = uniq(wn.map((s) => s.lexname));
  const best = Math.min(...parts.map((p) => p.lv?.l || 9));
  const est = best === 9 && rec?.zipf ? lexicon.estimateLevel(rec.zipf) : 0;
  if (est) use('wordfreq');

  const dict = clean({
    v: 1, word, parts, ety, pron, syn, ant,
    der: singles.slice(0, 80), rel: uniq([...lists('rel'), ...(first ? rec?.related || [] : [])]).filter((w) => w.toLowerCase() !== low && !singles.includes(w)).slice(0, 40),
    phr, see: uniq(lists('see')).slice(0, 20), alt, sp, col,
    kind: uniq(wn.filter((s) => s.pos === parts[0].pos).map((s) => s.hyper).filter(Boolean)).slice(0, 6), eg: uniq(wn.filter((s) => s.pos === parts[0].pos).flatMap((s) => s.hypo)).slice(0, 10),
    est: est || undefined, zipf: rec?.zipf || undefined, dom: doms, src, via, status, at: Date.now(),
  });
  const def = parts.flatMap((p) => p.senses).map((s) => s.def || s.sub?.[0]?.def).find(Boolean) || '';
  const key = lexicon.canonicalKey(word);
  return {
    dict,
    summary: clean({
      id: `${wordSlug(key)}_${g.sig}`, word, key, label: g.label, order, pos: uniq(parts.map((p) => p.pos)), def: short(def, 220),
      us: sp.us, uk: sp.uk, ipaUs: pron.us?.[0]?.ipa, ipaUk: pron.uk?.[0]?.ipa || pron.gen?.[0]?.ipa,
      lv: best === 9 ? est : best, lvEst: best === 9 && !!est, status,
      links: uniq([...syn.slice(0, 8).map((x) => x.w), ...ant.slice(0, 4).map((x) => x.w), ...(dict.rel || []).slice(0, 8), ...singles.slice(0, 8)].filter((w) => !w.includes(' '))).slice(0, 24),
      dom: doms.slice(0, 6),
    }),
  };
}

/** Real idioms and phrasal verbs ("break the bank", "bank on") before plain compounds ("bank card"). */
function idiomatic({ p, pos }) {
  const w = p.toLowerCase().split(' ');
  if (/^(verb|adverb|phrase)$/.test(pos || '')) return 3;
  if (w.slice(1).some((x) => /^(on|in|out|up|off|down|over|away|into|to|for|with|through|back|around|by|about|along)$/.test(x))) return 3;
  return w.some((x) => /^(a|an|the|one's|someone's|and|or|of|as|like|not|all|no)$/.test(x)) ? 2 : pos === 'adjective' ? 1 : 0;
}

const REG = /^(US|American|North America|UK|British|Britain|England|Commonwealth|Australia|Ireland|Scotland|Canada|New Zealand|India|South Africa|Hiberno-English)\b/i;
const REGISTER = /^(chiefly |usually |often |now |mostly )?(formal|informal|colloquial|slang|vulgar|literary|poetic|derogatory|offensive|humorous|ironic|euphemistic|dated|archaic|obsolete|rare|technical|academic|childish|jocular|pejorative|uncommon|historical|figurative|figuratively|literal|literally|by extension|metonymically|idiomatic|proscribed|nonstandard)$/i;
const GRAM = /(transitive|countable|uncountable|reflexive|copulative|auxiliary|modal|attributive|predicative|plural|singular|comparable|not comparable|passive|imperative|collective|ergative|postpositive|with |followed by|in combination|impersonal|stative|ambitransitive|ditransitive|usually in|chiefly in|of )/i;

function sense(s, pos, rec, matched) {
  const m = s.wn ? { sense: s.wn, score: 1 } : matchSense(s, pos, rec);
  if (m) matched.add(m.sense);
  const labels = s.labels;
  const fig = labels.some((l) => /figurative|metaphor|by extension/i.test(l)) || (s.wn && s.wn.tags.includes('figurative'));
  const ex = s.ex.filter((x) => x.k !== 'colloc').slice(0, 5);
  // WordNet example sentences only when it is clearly the same sense
  if (m && m.score > 0.35 && ex.filter((x) => x.k === 'example').length < 2 && !s.wn) ex.push(...m.sense.ex.slice(0, 2).map((t) => ({ t, k: 'example', wn: true })));
  return clean({
    def: s.def, labels, reg: labels.filter((l) => REG.test(l.replace(/^(chiefly|mainly|especially|now) /i, ''))),
    use: labels.filter((l) => REGISTER.test(l)), gram: labels.filter((l) => GRAM.test(l) && !REGISTER.test(l)),
    fig: fig || undefined, lit: labels.some((l) => /^literal/i.test(l)) || undefined, old: isOld(s) || undefined, date: s.date,
    ex, coll: s.ex.filter((x) => x.k === 'colloc').map((x) => x.t), fr: m ? m.sense.frames.slice(0, 4) : [],
    sub: s.sub.slice(0, 8).map((x) => sense(x, pos, null, matched)),
  });
}

function fallbackForms(rec, code) {
  const f = rec?.irregular?.[code];
  return f ? [{ l: 'irregular forms', v: f.join(', ') }] : [];
}

function pronunciation(g, ctx, use) {
  const { page, rec } = ctx;
  const secs = g.ety?.pron?.length ? g.ety.pron : page?.pron || [];
  const out = { us: [], uk: [], gen: [], other: [], audio: [], hom: [], rhy: '', hyph: '' };
  for (const p of secs) {
    for (const r of p.ipa) {
      if (r.old) continue;
      const list = r.ipa.map((ipa) => ({ ipa, ...(r.q ? { q: r.q } : {}) }));
      if (!r.region.length) (r.labels.length ? out.other : out.gen).push(...list.map((x) => ({ ...x, l: r.labels.join(', ') })));
      for (const k of r.region) out[k].push(...list);
    }
    out.audio.push(...p.audio);
    out.hom.push(...p.homophones);
    out.rhy ||= p.rhymes;
    out.hyph ||= p.hyphenation;
  }
  const wrap = (x) => (/^[/[]/.test(x) ? x : `/${x}/`);
  // Fill gaps from the bundled pronunciation lists, and say so
  for (const [k, list, alt] of [['us', rec?.ipaUs, 'ipadict'], ['uk', rec?.ipaUk, 'britfone']]) {
    if (out[k].length || !list?.length) continue;
    out[k] = list.map((x) => ({ ipa: wrap(x.ipa), s: x.alt ? alt : 'oewn' }));
    use(list[0].alt ? alt : 'oewn');
  }
  for (const k of ['us', 'uk', 'gen', 'other']) out[k] = uniq(out[k], (x) => x.ipa + (x.l || '')).slice(0, 5);
  out.audio = uniq(out.audio, (a) => a.url).slice(0, 8);
  out.hom = uniq(out.hom).slice(0, 8);
  return clean(out);
}

function spelling(word, spell, alt, use) {
  if (spell) { use('varcon'); return clean({ us: spell.us, uk: spell.uk, note: spell.note.replace(/^<N>\s*\|?\s*/, 'as a noun ').replace(/^<V>\s*\|?\s*/, 'as a verb ').trim(), ox: spell.z }); }
  for (const a of alt) {
    const l = a.l || '';
    if (/\b(US|American)\b/i.test(l) && !/rare|obsolete|dated|nonstandard/i.test(l)) return { us: a.w.split(', ')[0], uk: word };
    if (/\b(UK|British|Commonwealth)\b/i.test(l) && !/rare|obsolete|dated|nonstandard/i.test(l)) return { us: word, uk: a.w.split(', ')[0] };
  }
  return {};
}

/** Drop empty strings, lists and undefined so stored documents stay small. */
function clean(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = v;
  }
  return out;
}

// ---- comparing meanings (duplicates, refresh) -------------------------------------------------------
export const dictText = (d) => (d?.parts || []).flatMap((p) => p.senses.flatMap((s) => [s.def, ...(s.sub || []).map((x) => x.def)])).join(' ');
export const sameness = (a, b) => overlap(tokens(a), tokens(b));

/** What a phrase or word part means, fetched on demand for the idioms and word-formation sections. */
export async function explain(term) {
  const rec = await lexicon.record(term).catch(() => null);
  try {
    const raw = await wt.fetchEnglish(term);
    if (raw) {
      const page = wt.parseEnglish(raw.html, raw.title);
      const defs = page.etyms.flatMap((e) => e.parts.flatMap((p) => p.senses.filter((s) => s.def).map((s) => ({ pos: p.pos, def: s.def, labels: s.labels, ex: s.ex.find((x) => x.k === 'example')?.t || '' }))));
      if (defs.length) return { defs: defs.slice(0, 4), origin: page.etyms.map((e) => e.text).find(Boolean) || '', uncertain: page.etyms.some((e) => e.uncertain), source: 'wiktionary', url: wt.pageUrl(raw.title) };
    }
  } catch (e) { if (!rec?.senses.length) throw e; }
  if (rec?.senses.length) return { defs: rec.senses.slice(0, 3).map((s) => ({ pos: s.pos, def: s.def, labels: s.tags, ex: s.ex[0] || '' })), origin: '', source: 'oewn', url: SOURCES.oewn.url };
  return null;
}
