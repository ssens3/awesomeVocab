// Small helpers shared by every module.

/**
 * Build a DOM element. Text always goes in through text nodes, never innerHTML,
 * so nothing that comes from a dictionary source or an import can run as code.
 *   h('button.primary', { onclick: fn }, 'Save')
 */
export function h(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = (el.className + ' ' + v).trim();
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) {
        if (val == null) continue;
        if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val;
      }
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && !['list', 'form', 'role', 'width', 'height'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}

export function add(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export const clear = (el, ...children) => { el.replaceChildren(); return add(el, children); };

// ---- words ---------------------------------------------------------------

/** Tidy what a person typed: spaces, quotes, stray punctuation. Case is kept. */
export function cleanWord(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC\u0060\u00B4]/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, '-')
    .replace(/["\u201C\u201D]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.,;:!?()[\]{}]+|[,;:!?()[\]{}]+$/g, '')
    .trim();
}

/** Lookup key: the same for "  Poignant " and "poignant". */
export const wordKey = (s) => cleanWord(s).toLowerCase();

/** Long enough for any proverb; a longer text belongs in an example or a note. */
export const MAX_LENGTH = 300;

/** Returns an error message when the text cannot be a word or phrase, else ''. */
export function wordProblem(s) {
  const w = cleanWord(s);
  if (!w) return 'Type a word or phrase first.';
  if (w.length > MAX_LENGTH) return `That is longer than ${MAX_LENGTH} characters. Save a long passage as an example or a note instead.`;
  if (!/\p{L}/u.test(w) && !/\d\s*[^\d\s]+\s*\d/.test(w)) return 'That has no letters in it.'; // "24/7" is an expression, "12345" is not
  if (/[<>|{}[\]\\]/.test(w)) return 'That contains characters that never appear in a word or phrase.';
  return '';
}

/** Split "a, b; c" or lines into unique cleaned words, keeping order. "Double quotes" keep commas together. */
export function splitWords(text) {
  const quoted = [];
  const safe = String(text || '').replace(/["\u201C]([^"\u201C\u201D\r\n]+)["\u201D]/g, (_, q) => `\u0001${quoted.push(q) - 1}\u0001`);
  const seen = new Set();
  const out = [];
  for (const part of safe.split(/[,;\n\r\t]+/)) {
    const w = cleanWord(part.replace(/\u0001(\d+)\u0001/g, (_, i) => quoted[i] ?? ''));
    const k = w.toLowerCase();
    if (!w || seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out;
}

/**
 * What did the person type: one phrase or a list? Commas are ambiguous ("easy come, easy go").
 *   words   the text as a list
 *   whole   the text as one phrase, when it could be one, else ''
 *   likely  true when some part has several words, which a list of plain words does not
 */
export function readQuery(text) {
  const words = splitWords(text);
  const likely = words.some((w) => w.includes(' '));
  if (words.length < 2 || /[;\r\n\t"\u201C\u201D]/.test(text) || (!likely && words.length > 6)) return { words, whole: '', likely };
  return { words, whole: cleanWord(text), likely };
}

export function slug(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';
}

/** The word part of an entry id. Short words give the same id as always; long phrases get a checksum so two never collide. */
export function wordSlug(s) {
  const full = String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  if (full.length <= 60) return full || 'x';
  let n = 5381;
  for (const ch of full) n = (Math.imul(n, 33) ^ ch.codePointAt(0)) >>> 0;
  return `${full.slice(0, 50).replace(/-+$/, '')}-${n.toString(36)}`;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);

export const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const uniq = (a, key = (x) => x) => { const s = new Set(); return a.filter((x) => { const k = key(x); if (s.has(k)) return false; s.add(k); return true; }); };

// ---- text matching (used to line up senses from different sources) --------

const STOP = new Set('a an the of and or to in on for with by from as at is are be been being that which who whom whose this these those it its into not no any some one two usually especially often used using use something someone somebody having have has had made make making more most less very such than then so other others another can may might will would could should do does done when where while whether if but over under between about after before during without within through against up down out off all each every both either neither also only same own part parts person people thing things act action quality state particular certain kind type form general given eg ie etc'.split(' '));
const SUF = ['ational', 'ations', 'ation', 'ings', 'ing', 'ies', 'ied', 'edly', 'ed', 'ers', 'er', 'es', 'ly', 's', 'al', 'ity', 'e', 'y'];
export function tokens(s) {
  const out = new Set();
  for (let t of String(s || '').toLowerCase().match(/[a-z]+/g) || []) {
    if (t.length < 3 || STOP.has(t)) continue;
    for (const x of SUF) if (t.endsWith(x) && t.length - x.length >= 4) { t = t.slice(0, -x.length); break; }
    out.add(t);
  }
  return out;
}
export function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n / Math.sqrt(a.size * b.size);
}

// ---- time ------------------------------------------------------------------

export const DAY = 86400000;
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12).getTime());
}
export const fmtDate = (t) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
export function fmtSpan(ms) {
  const m = ms / 60000;
  if (m < 1) return 'under a minute';
  if (m < 60) return plural(Math.round(m), 'minute');
  if (m < 60 * 24) return plural(Math.round(m / 60), 'hour');
  const d = m / 1440;
  if (d < 45) return plural(Math.round(d), 'day');
  if (d < 365) return plural(Math.round(d / 30.4), 'month');
  return `${(d / 365).toFixed(1).replace('.0', '')} years`;
}
export function ago(t) {
  const d = Date.now() - t;
  if (d < 60000) return 'just now';
  return fmtSpan(d) + ' ago';
}

export function debounce(fn, ms) {
  let id;
  return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
