// Live dictionary source: English Wiktionary (CC BY-SA 4.0).
//
// fetchEnglish() asks the MediaWiki API for the rendered English section of a page.
// parseEnglish() turns that HTML into plain data. Only text is taken out of the HTML; the
// markup itself is never inserted into the app.

import { sleep } from '../core/util.js';
import * as store from '../core/store.js';

const API = 'https://en.wiktionary.org/w/api.php';
export const SITE = 'https://en.wiktionary.org/wiki/';
export const pageUrl = (title) => SITE + encodeURIComponent(title.replace(/ /g, '_')) + '#English';

export class SourceError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }

// ---- polite request queue ---------------------------------------------------------
// Since 2026 Wikimedia limits anonymous browser requests to a few hundred an hour. Requests run
// one at a time with a gap, identical requests share one promise, and after a refusal we stop
// asking for a while (1 minute, then 2, 4 ... up to 15).

let chain = Promise.resolve();
let lastAt = 0;
let pausedUntil = 0;
let refusals = 0;
const running = new Map();
export const pausedFor = () => Math.max(0, pausedUntil - Date.now());

function request(params, gap) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`;
  if (running.has(url)) return running.get(url);
  const p = chain.then(async () => {
    if (pausedFor()) throw new SourceError('busy', 'Wiktionary asked us to slow down.');
    const wait = lastAt + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    return send(url);
  });
  chain = p.catch(() => {});
  running.set(url, p);
  p.catch(() => {}).finally(() => running.delete(url));
  return p;
}

let useHeader = true; // Wikimedia asks browser apps to identify themselves with this header
async function send(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    let r;
    try {
      r = await fetch(url, { signal: ctl.signal, headers: useHeader ? { 'Api-User-Agent': `awesomeVocab/1.0 (personal vocabulary app; ${location.origin})` } : {} });
    } catch (e) {
      if (!useHeader || ctl.signal.aborted || !navigator.onLine) throw e;
      useHeader = false; // some networks strip the pre-flight; try once more without the header
      r = await fetch(url, { signal: ctl.signal });
    }
    if (r.status === 429 || r.status === 503) { refuse(+r.headers.get('retry-after') || 0); throw new SourceError('busy', 'Wiktionary asked us to slow down.'); }
    if (!r.ok) throw new SourceError('down', `Wiktionary answered with error ${r.status}.`);
    refusals = 0;
    return await r.json();
  } catch (e) {
    if (e instanceof SourceError) throw e;
    if (!navigator.onLine) throw new SourceError('offline', 'You are offline.');
    if (e.name === 'AbortError') throw new SourceError('down', 'Wiktionary took too long to answer.');
    // A rate-limit refusal has no CORS header, so the browser reports it as a plain network failure.
    refuse(0);
    throw new SourceError('down', 'Wiktionary could not be reached.');
  } finally { clearTimeout(timer); }
}
function refuse(seconds) {
  refusals++;
  pausedUntil = Date.now() + Math.max(seconds * 1000, Math.min(15, 2 ** (refusals - 1)) * 60000);
}
export function resetPause() { pausedUntil = 0; refusals = 0; useHeader = true; }

/** Rendered HTML of the English section, or null when there is no such page or section. */
export async function fetchEnglish(title, { gap = 300 } = {}) {
  const cached = await store.cacheGet('wt:' + title, 30 * 86400000);
  if (cached !== undefined) return cached;
  const base = { action: 'parse', page: title, redirects: '1', disablelimitreport: '1', disableeditsection: '1', disabletoc: '1' };
  // English is nearly always the first section, so guess that first and save a request.
  let j = await request({ ...base, prop: 'text', section: '1' }, gap);
  let out = null;
  if (j.error) {
    if (!/missingtitle|nosuchsection|invalidtitle|pagecannotexist/.test(j.error.code)) throw new SourceError('down', 'Wiktionary: ' + j.error.info);
    if (j.error.code !== 'nosuchsection') { store.cachePut('wt:' + title, null); return null; }
  } else if (/<h2[^>]*id="English"/.test(j.parse.text)) out = { title: j.parse.title, html: j.parse.text };
  if (!out) {
    j = await request({ ...base, prop: 'tocdata|sections' }, gap);
    const list = j.parse?.tocdata?.sections || j.parse?.sections || [];
    const s = list.find((x) => (x.line || '').replace(/<[^>]+>/g, '') === 'English');
    if (s) {
      j = await request({ ...base, prop: 'text', section: String(s.index) }, gap);
      if (j.parse) out = { title: j.parse.title, html: j.parse.text };
    }
  }
  store.cachePut('wt:' + title, out);
  return out;
}
/** Which of these pages exist? One request for up to 24 titles; redirects are followed and the order is kept. */
export async function existing(titles, { gap = 300 } = {}) {
  const key = 'wf:' + titles.join('|');
  const cached = await store.cacheGet(key, 30 * 86400000);
  if (cached) return cached;
  const j = await request({ action: 'query', titles: titles.join('|'), redirects: '1' }, gap);
  if (j.error) throw new SourceError('down', 'Wiktionary: ' + j.error.info);
  const q = j.query || {};
  const step = new Map([...(q.normalized || []), ...(q.redirects || [])].map((x) => [x.from, x.to]));
  const have = new Set((q.pages || []).filter((p) => p.ns === 0 && !p.missing && !p.invalid).map((p) => p.title));
  const out = [];
  for (let t of titles) {
    for (let i = 0; i < 3 && !have.has(t) && step.has(t); i++) t = step.get(t);
    if (have.has(t) && !out.includes(t)) out.push(t);
  }
  store.cachePut(key, out);
  return out;
}
/** Page titles that match a search, best first. */
export async function searchTitles(text, { gap = 300 } = {}) {
  const key = 'ws:' + text;
  const cached = await store.cacheGet(key, 30 * 86400000);
  if (cached) return cached;
  const j = await request({ action: 'query', list: 'search', srsearch: text, srnamespace: '0', srlimit: '8', srprop: '', srinfo: '' }, gap);
  if (j.error) throw new SourceError('down', 'Wiktionary: ' + j.error.info);
  const out = (j.query?.search || []).map((x) => x.title);
  store.cachePut(key, out);
  return out;
}
export const forget = (title) => store.cachePut('wt:' + title, undefined);

// ---- parsing --------------------------------------------------------------------------

const POS = { Noun: 'noun', Verb: 'verb', Adjective: 'adjective', Adverb: 'adverb', Pronoun: 'pronoun', Preposition: 'preposition', Conjunction: 'conjunction', Interjection: 'interjection', Determiner: 'determiner', Article: 'article', Numeral: 'numeral', Number: 'numeral', Particle: 'particle', 'Proper noun': 'proper noun', Phrase: 'phrase', 'Prepositional phrase': 'phrase', Idiom: 'idiom', Proverb: 'proverb', Prefix: 'prefix', Suffix: 'suffix', Contraction: 'contraction', Postposition: 'postposition', Participle: 'participle', Adverbial: 'adverb', 'Verb phrase': 'phrase', 'Noun phrase': 'phrase', Letter: 'letter', Symbol: 'symbol', Interfix: 'interfix', Affix: 'affix', 'Combining form': 'combining form' };
const LANG = { en: 'English', enm: 'Middle English', ang: 'Old English', fro: 'Old French', frm: 'Middle French', fr: 'French', xno: 'Anglo-Norman', la: 'Latin', grc: 'Ancient Greek', el: 'Greek', non: 'Old Norse', de: 'German', goh: 'Old High German', gmh: 'Middle High German', nl: 'Dutch', dum: 'Middle Dutch', odt: 'Old Dutch', it: 'Italian', es: 'Spanish', pt: 'Portuguese', ar: 'Arabic', fa: 'Persian', sa: 'Sanskrit', hi: 'Hindi', sco: 'Scots', 'gem-pro': 'Proto-Germanic', 'gmw-pro': 'Proto-West Germanic', 'ine-pro': 'Proto-Indo-European', osx: 'Old Saxon', ofs: 'Old Frisian', ga: 'Irish', ja: 'Japanese', he: 'Hebrew', ru: 'Russian' };

const txt = (n) => (n?.textContent || '').replace(/\u200e|\u200f|\u2060/g, '').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '\u2026' : s);
const lc = (s) => s.toLowerCase();

export function parseEnglish(html, title) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') || doc.body;
  root.querySelectorAll('style, link, script, .NavFrame, sup.reference, .mw-editsection, #toc, .was-wotd, .interproject-box, .thumb, figure, .mw-empty-elt, .request-box, .maintenance-line, table.wikitable, .t-verb-table').forEach((n) => n.remove());

  // 1. flat list of sections
  const secs = [];
  for (const n of [...root.children]) {
    const hd = n.matches('h2,h3,h4,h5,h6') ? n : n.classList.contains('mw-heading') ? n.querySelector('h2,h3,h4,h5,h6') : null;
    if (hd) secs.push({ level: +hd.tagName[1], title: txt(hd), nodes: [] });
    else if (secs.length) secs[secs.length - 1].nodes.push(n);
  }

  // 2. hang them on etymologies and parts of speech
  const page = { title, etyms: [], pron: [], alt: [] };
  let ety = null;
  let part = null;
  const newEty = (n) => { ety = { n, text: '', chain: [], comps: [], uncertain: false, pron: [], alt: [], parts: [], extra: {} }; page.etyms.push(ety); part = null; return ety; };
  for (const s of secs) {
    if (s.level === 2) continue;
    const name = s.title.replace(/\s+\d+$/, '');
    if (/^Etymology/.test(name)) {
      newEty(page.etyms.length + 1);
      Object.assign(ety, parseEtymology(s.nodes));
      ety.level = s.level;
      continue;
    }
    if (part && s.level <= part.level && !(name in POS)) part = null;
    if (name in POS) {
      if (!ety) newEty(1);
      part = { level: s.level, pos: POS[name], ...parsePart(s.nodes), syn: [], ant: [], der: [], rel: [], usage: [], colloc: [], see: [], alt: [] };
      if (part.senses.length) ety.parts.push(part);
      continue;
    }
    const box = part || ety || page;
    if (/^Pronunciation/.test(name)) {
      const p = parsePronunciation(s.nodes);
      if (ety && s.level > (ety.level || 3)) ety.pron.push(p); else page.pron.push(p);
    } else if (/^(Alternative (forms|spellings)|Alternative reconstructions)$/.test(name)) (box.alt ||= []).push(...parseAlt(s.nodes));
    else if (name === 'Synonyms') push(box, 'syn', parseWordList(s.nodes));
    else if (name === 'Antonyms') push(box, 'ant', parseWordList(s.nodes));
    else if (name === 'Derived terms') push(box, 'der', plainWords(s.nodes));
    else if (name === 'Related terms') push(box, 'rel', plainWords(s.nodes));
    else if (name === 'See also' || name === 'Coordinate terms') push(box, 'see', plainWords(s.nodes));
    else if (name === 'Usage notes') push(box, 'usage', parseNotes(s.nodes));
    else if (name === 'Collocations') push(box, 'colloc', s.nodes.flatMap((n) => [...n.querySelectorAll('.e-example, li')].filter((x) => !x.querySelector('li, .e-example')).map((x) => clip(txt(x), 80))).filter(Boolean));
  }
  // sections written at etymology level belong to all of its parts of speech
  for (const e of page.etyms) for (const k of ['syn', 'ant', 'der', 'rel', 'see', 'usage', 'colloc']) if (e[k]) { e.extra[k] = e[k]; delete e[k]; }
  page.etyms = page.etyms.filter((e) => e.parts.length);
  return page;
}
const push = (box, k, v) => { (box[k] ||= []).push(...v); };

function parseEtymology(nodes) {
  const ps = nodes.filter((n) => n.matches('p, ul, dl, ol, div') && txt(n));
  const text = clip(ps.map(txt).join(' ').replace(/\[(quotations|Term)[^\]]*\]/g, '').replace(/\(Can this[^)]*\)\s*/g, ''), 1400);
  const chain = [];
  const comps = [];
  let lang = '';
  let tail = '';        // text since the last form, to spot "x + y"
  let last = null;
  const walk = (n) => {
    if (n.nodeType === 3) { tail += n.data; return; }
    if (n.nodeType !== 1) return;
    if (n.classList.contains('etyl')) { lang = txt(n); tail += lang; return; }
    if (n.classList.contains('mention-gloss')) { if (last && !last.gloss) last.gloss = clip(txt(n), 60); return; }
    if (n.classList.contains('tr')) { if (last && !last.tr) last.tr = txt(n); return; }
    if (n.classList.contains('mention')) {
      const code = n.getAttribute('lang') || '';
      const form = txt(n);
      if (!form) return;
      const item = { lang: lang && (!LANG[code] || LANG[code] === lang || code !== 'en') ? lang : LANG[code] || lang, form, tr: '', gloss: '' };
      const link = n.querySelector('a[title]')?.getAttribute('title') || '';
      if (link && link !== form && !/does not exist/.test(link)) item.to = link; // "petr(o)-" links to "petro-"
      if (code && LANG[code] && code !== 'und' && LANG[code] !== lang && (code === 'en' || !lang)) item.lang = LANG[code];
      // live pages put an invisible left-to-right mark after the plus sign
      const joined = /^[\s\u201c\u201d"'),]*\+[\s("']*$/.test(tail.replace(/[\u200e\u200f\u2060]/g, '').replace(/\([^)]*\)/g, ''));
      if (last && joined) { if (!comps.includes(last)) comps.push(last); comps.push(item); }
      else chain.push(item);
      last = item;
      tail = '';
      return;
    }
    n.childNodes.forEach(walk);
  };
  if (ps[0]) walk(ps[0]);
  const seen = new Set();
  return {
    text,
    chain: chain.filter((c) => { const k = c.lang + c.form; if (seen.has(k) || !c.lang) return false; seen.add(k); return true; }).slice(0, 8),
    comps: comps.slice(0, 6),
    uncertain: /\b(uncertain|unknown|unclear|obscure|disputed|perhaps|possibly|probably|maybe|conjectur|speculat|may be (from|related)|might be|of unknown origin|likely)\b/i.test(text),
  };
}

function accents(el) { return [...new Set([...el.querySelectorAll('.usage-label-accent')].flatMap((x) => txt(x).split(/,\s*/)).filter(Boolean))]; }
export function region(labels) {
  const out = new Set();
  for (const l of labels) {
    if (/^(US|USA|General American|GenAm|GA|America|American|American English|North America|Mid-Atlantic US|California|Northern American)$/i.test(l)) out.add('us');
    if (/^(UK|Received Pronunciation|RP|British|England|Britain|British English|Southern England|South East England|Standard Southern British|SSB|SSBE|Southern British|London)$/i.test(l)) out.add('uk');
  }
  return out;
}
function parsePronunciation(nodes) {
  const p = { ipa: [], audio: [], homophones: [], rhymes: '', hyphenation: '' };
  for (const li of nodes.flatMap((n) => [...n.querySelectorAll('li')])) {
    const own = li.cloneNode(true);
    own.querySelectorAll('ul, ol, dl').forEach((x) => x.remove());
    const t = txt(own);
    if (/^Rhymes?:/.test(t)) { p.rhymes ||= txt(own.querySelector('.IPA')); continue; }
    if (own.querySelector('.homophones')) {
      p.homophones.push(...[...own.querySelectorAll('.homophones [lang="en"]')].map(txt));
      continue;
    }
    if (/^(Hyphenation|Syllabification)/.test(t)) { p.hyphenation ||= txt(own.querySelector('[lang="en"]')); continue; }
    const audio = own.querySelector('audio');
    if (audio) {
      const src = own.querySelector('source[type^="audio/mpeg"]') || own.querySelector('source');
      if (src) {
        const file = audio.getAttribute('data-mwtitle') || '';
        const lab = accents(own);
        let r = [...region(lab)];
        if (!lab.length) r = /en-us/i.test(file) ? ['us'] : /en-(uk|gb)/i.test(file) ? ['uk'] : [];
        const u = src.getAttribute('src');
        p.audio.push({ url: u.startsWith('//') ? 'https:' + u : u, file, label: lab.join(', '), region: r[0] || '' });
      }
      continue;
    }
    const ipa = [...own.querySelectorAll('.IPA')].map(txt).filter((x) => /^[/[]/.test(x));
    if (!ipa.length) continue;
    const labels = accents(own);
    const q = [...own.querySelectorAll('.qualifier-content')].filter((x) => !x.querySelector('.usage-label-accent') && !x.closest('.usage-label-accent')).map(txt).join(', ');
    p.ipa.push({ labels, region: [...region(labels)], old: labels.some((l) => /obsolete|archaic|dated/i.test(l)), q: clip(q, 40), ipa: ipa.slice(0, 4) });
  }
  p.homophones = [...new Set(p.homophones)];
  return p;
}

function parsePart(nodes) {
  const head = nodes.map((n) => n.querySelector?.('.headword-line')).find(Boolean);
  const forms = [];
  const gram = [];
  if (head) {
    const kids = [...head.childNodes];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k.nodeType !== 1 || k.tagName !== 'I') continue;
      const label = txt(k);
      const vals = [];
      for (let j = i + 1; j < kids.length && kids[j].tagName !== 'I'; j++) if (kids[j].tagName === 'B') vals.push(txt(kids[j]));
      if (vals.length) forms.push({ l: label, v: vals.join(' or ') });
      else if (label && !/^(or|and)$/.test(label)) gram.push(label);
    }
  }
  const senses = [];
  for (const n of nodes) if (n.tagName === 'OL') for (const li of n.children) if (li.tagName === 'LI') { const s = parseSense(li, 0); if (s) senses.push(s); }
  return { forms, gram, senses };
}

function parseSense(li, depth) {
  const el = li.cloneNode(true);
  const s = { def: '', labels: [], ex: [], syn: [], ant: [], sub: [], id: '' };
  const anchor = li.id || li.querySelector(':scope > .senseid')?.id || '';
  if (/^English:_/.test(anchor)) s.id = anchor.replace(/^English:_/, '').replace(/_/g, ' ');
  for (const ol of el.querySelectorAll(':scope > ol')) {
    for (const c of ol.children) if (c.tagName === 'LI' && depth < 2) { const x = parseSense(c, depth + 1); if (x) s.sub.push(x); }
    ol.remove();
  }
  for (const box of el.querySelectorAll(':scope > dl, :scope > ul')) {
    for (const n of box.querySelectorAll('.nyms')) {
      const kind = n.classList.contains('synonym') || n.classList.contains('near-synonym') ? 'syn' : n.classList.contains('antonym') ? 'ant' : '';
      if (kind) s[kind].push(...nymItems(n));
    }
    for (const x of box.querySelectorAll('.h-usage-example')) {
      const t = txt(x.querySelector('.e-example') || x);
      if (t) s.ex.push({ t: clip(t, 320), k: x.classList.contains('collocation') || x.querySelector('.collocation') ? 'colloc' : 'example' });
    }
    for (const x of box.querySelectorAll('.citation-whole')) {
      const q = txt(x.querySelector('.e-quotation'));
      if (q && q.length <= 260) s.ex.push({ t: q, k: 'quote', src: citation(x.querySelector('.cited-source')) });
    }
    box.remove();
  }
  const lab = el.querySelector('.usage-label-sense');
  if (lab) { s.labels = splitLabels(txt(lab.querySelector('.ib-content') || lab)); lab.remove(); }
  const date = el.querySelector('.defdate');
  if (date) { s.date = txt(date).replace(/^\[|\]$/g, ''); date.remove(); }
  const fo = el.querySelector('.form-of-definition');
  if (fo) {
    const target = txt(fo.querySelector('.form-of-definition-link'));
    if (target) { s.formOf = target; s.formKind = txt(fo).replace(target, '').replace(/\s+of\s*$/, '').trim(); }
  }
  el.querySelectorAll('sup, .maintenance-line, .nyms, .h-usage-example').forEach((x) => x.remove());
  s.def = clip(txt(el).replace(/^[;:,.\s]+/, ''), 600);
  if (!s.def && !s.sub.length) return null;
  return s;
}
function splitLabels(t) {
  const out = [];
  for (const x of t.replace(/^\(|\)$/g, '').split(/,\s*|\s+or\s+(?=US|UK)/).map((y) => y.trim()).filter(Boolean)) {
    // "of a smell, taste" is one remark, not two labels
    if (out.length && /^(of|with|followed by) /.test(out[out.length - 1]) && /^[a-z ]{2,24}$/.test(x) && !KNOWN.test(x)) out[out.length - 1] += ', ' + x;
    else out.push(x);
  }
  return out.slice(0, 8);
}
const KNOWN = /^(formal|informal|slang|colloquial|dated|archaic|obsolete|rare|literary|poetic|figuratively|literally|transitive|intransitive|countable|uncountable|usually|often|chiefly|now|by extension|derogatory|vulgar|humorous|idiomatic|historical|especially)\b/i;
function citation(n) {
  if (!n) return '';
  const year = txt(n.querySelector('b'));
  const work = txt(n.querySelector('cite'));
  const c = n.cloneNode(true);
  c.querySelectorAll('small, sup, .external').forEach((x) => x.remove());
  const author = txt(c).replace(year, '').replace(/^[,\s]*(January|February|March|April|May|June|July|August|September|October|November|December)?\s*\d{0,2}[,\s]*/, '').split(/,|\u201c/)[0].trim();
  return clip([year, author && author !== work ? author : '', work].filter(Boolean).join(', '), 140);
}

function nymItems(n) {
  const out = [];
  let cur = null;
  const walk = (x) => {
    for (const c of x.children) {
      if (c.getAttribute('lang') === 'en') { const w = txt(c); if (w && !/^Thesaurus:/.test(w)) { cur = { w }; out.push(cur); } }
      else if (c.classList.contains('qualifier-content') || c.classList.contains('label-content')) { if (cur) cur.q = clip(txt(c), 60); }
      else walk(c);
    }
  };
  walk(n);
  return out;
}
function parseWordList(nodes) {
  const out = [];
  for (const li of nodes.flatMap((n) => [...n.querySelectorAll('li')])) {
    const first = li.querySelector('.sense-content, .ib-content');
    const lead = first && !first.closest('.Latn') && txt(li).startsWith('(') ? txt(first) : '';
    for (const it of nymItems(li)) out.push(lead ? { ...it, s: lead } : it);
  }
  if (!out.length) for (const n of nodes) out.push(...nymItems(n));
  return out.slice(0, 40);
}
function plainWords(nodes) {
  const out = nodes.flatMap((n) => [...n.querySelectorAll('[lang="en"]')]).filter((x) => !x.parentElement.closest('.Latn')).map(txt);
  return [...new Set(out)].filter((w) => w && !/^Thesaurus:/.test(w)).slice(0, 160);
}
function parseAlt(nodes) {
  return nodes.flatMap((n) => [...n.querySelectorAll('li')]).map((li) => {
    const w = [...li.querySelectorAll('[lang="en"]')].map(txt).join(', ');
    return { w, l: clip([...li.querySelectorAll('.label-content, .qualifier-content')].map(txt).join(', '), 80) };
  }).filter((x) => x.w).slice(0, 12);
}
function parseNotes(nodes) {
  const out = [];
  for (const n of nodes) {
    if (n.matches('ul, ol')) out.push(...[...n.children].map((x) => clip(txt(x), 500)));
    else if (n.matches('p, dl, div')) out.push(clip(txt(n), 700));
  }
  return out.filter((x) => x.length > 8).slice(0, 8);
}
export { lc, clip };
