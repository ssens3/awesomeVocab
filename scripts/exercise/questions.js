// Turning a word into a question. Every maker returns a plain object, or null when the saved
// information is not enough for a fair question of that type.
//
//   type, id        the type and the entry it asks about
//   ask, note       the question and its instruction
//   quote | text | lines | scene    what it is about: a meaning, a sentence, a conversation, a situation
//   form            'one' (radio buttons), 'many' (checkboxes), 'text' (typing), 'match', 'think' (nothing to enter)
//   options         [{ t, ok, w?, d?, why? }]
//   about           { id, word, pos, def, ex } for the explanation afterward

import { material, bundled, distinct, clash, closeTexts, fits, mask, tidy, inline, isGloss, isExpression, isAffix, kindOf, sameText, GAP } from './material.js';
import { shuffle, uniq, tokens, overlap } from '../core/util.js';

const chance = (p) => Math.random() < p;
const any = (list) => list[Math.floor(Math.random() * list.length)];
const q = (s) => `\u201c${s}\u201d`;

// ---- choosing a meaning --------------------------------------------------------------------------------
/** Mostly the main meaning, now and then one of the next. A meaning that names the word is a last resort. */
function senseOf(m, { gloss = false, seen = 0 } = {}) {
  const list = m.senses.slice(0, 6).filter((s) => !gloss || isGloss(s.text));
  if (!list.length) return null;
  const clean = list.filter((s) => !m.re || s.text.search(m.re) < 0);
  const from = clean.length ? clean : list;
  if (seen) return from[seen % from.length];
  return from.length > 1 && from[1].pos === from[0].pos && chance(0.25) ? from[1] : from[0];
}
const hide = (s, m) => mask(s.text, m.re);
const several = (m) => m.senses.length + m.twins.length > 1;
function about(m, s, ex) {
  const found = ex || m.heard.plain.find((x) => x.sense === s && x.full)?.whole || m.heard.plain.find((x) => x.sense === s)?.whole || '';
  return { id: m.id, word: m.word, pos: s.pos, def: s.text, ...(found ? { ex: found } : {}) };
}

// ---- wrong answers ---------------------------------------------------------------------------------------
/**
 * Other words for wrong answers, the most plausible first: same part of speech, related subject, similar
 * level. Your own words come first; ordinary words from the bundled dictionary fill up when they run short.
 */
async function* others(ctx, m, pos) {
  const phrase = isExpression(m.word, pos);
  const near = (e) => (e.dom || []).some((d) => m.dom.includes(d)) * 1.4 + (e.cats || []).some((c) => m.cats.includes(c)) * 0.8 + (e.lv && m.lv && Math.abs(e.lv - m.lv) <= 1 ? 0.8 : 0) + Math.random() * 2.4;
  const same = [], rest = [];
  for (const e of ctx.all) {
    if (e.id === m.id || e.key === m.key) continue;
    if (isAffix(e.word) !== isAffix(m.word)) continue;
    const alikeKind = phrase === isExpression(e.word, e.pos?.[0]);
    (alikeKind && e.pos?.includes(pos) ? same : rest).push([near(e) + (e.pos?.[0] === pos ? 1 : 0) + (alikeKind ? 4 : 0), e]);
  }
  const best = (l) => l.sort((a, b) => b[0] - a[0]);
  for (const [, e] of best(same).slice(0, 60)) yield material(e);
  const more = await bundled().catch(() => []);
  const fit = more.filter((x) => phrase === isExpression(x.word, x.pos) && x.pos === pos);
  for (const [, x] of best(fit.map((x) => [near(x), x])).slice(0, 80)) yield x;
  for (const [, e] of best(rest).slice(0, 30)) yield material(e);
}
/**
 * Pick n wrong answers for the meaning `def` of m. A candidate is refused when it is a synonym, a relative
 * or shares a meaning, when its own meaning could describe m, or when m's meaning could describe it.
 */
async function wrong(ctx, m, s, n, { also = [], length = 0 } = {}) {
  const got = [];
  const want = length ? n + 3 : n; // a few spare ones to choose answers of similar length from
  const taken = new Set(m.names);
  for await (const o of others(ctx, m, s.pos)) {
    if (o.names.some((x) => taken.has(x))) continue;
    const os = o.senses.find((x) => x.pos === s.pos && isGloss(x.text) === isGloss(s.text)) || o.senses.find((x) => x.pos === s.pos) || o.senses[0];
    if (!os || (length && o.re && os.text.search(o.re) >= 0) || !distinct(m, s.text, o, os.text)) continue;
    if (also.some((c) => fits(c, o) || closeTexts(c, os.text))) continue;
    if (got.some((g) => clash(g.m, o) || closeTexts(g.def, os.text))) continue; // two that mean the same give each other away
    o.names.forEach((x) => taken.add(x));
    got.push({ m: o, s: os, def: os.text, shown: hide(os, o) });
    if (got.length >= want) break;
  }
  if (length) got.sort((a, b) => Math.abs(Math.log(a.shown.length / length)) - Math.abs(Math.log(b.shown.length / length)));
  return got.slice(0, n);
}
const wordOption = (w, t = w.m.word) => ({ t, ok: false, d: w.def, ...(w.m.id ? { id: w.m.id } : {}) });
const meaningOption = (w) => ({ t: w.shown, ok: false, w: w.m.word, ...(w.m.id ? { id: w.m.id } : {}) });
const alike = (options) => new Set(options.map((o) => o.t.toLowerCase())).size < options.length;

/** Word choices for a blank. When the sentence needs a form such as a plural, the wrong answers get the same form if it is known. */
function inForm(m, form, list) {
  const base = m.names.includes(form.toLowerCase());
  if (base) return { right: m.word, wrong: list.map((w) => wordOption(w)), note: '' };
  const label = m.forms.find((f) => f.v.toLowerCase() === form.toLowerCase())?.l;
  const same = label && list.map((w) => w.m.forms.find((f) => f.l === label)?.v);
  if (same && same.length && same.every(Boolean)) return { right: form.toLowerCase() === form || /^\p{Lu}\p{Ll}/u.test(form) ? form.toLowerCase() : form, wrong: list.map((w, i) => wordOption(w, same[i])), note: '' };
  return { right: m.word, wrong: list.map((w) => wordOption(w)), note: `In the sentence the ${kindOf(m)} has a different form.` };
}
/** Everything that counts as typing the word itself, and the listed synonyms, which are accepted with a remark. */
const accepts = (m, form, s) => ({ form: form || m.word, words: uniq([form, m.word, ...m.names, ...m.forms.map((f) => f.v)].filter(Boolean), (x) => x.toLowerCase()), also: uniq(m.syn.filter((x) => !x.q && (x.d ? s.def.startsWith(x.d.replace(/\u2026$/, '').trim()) || closeTexts(s.def, x.d) : m.senses.length === 1)).map((x) => x.w)).slice(0, 24) });

// ---- the makers --------------------------------------------------------------------------------------------
const make = {
  show: async (ctx, m) => (m.senses.length ? { type: 'show', id: m.id } : null),
  recall: async (ctx, m) => (m.senses.length ? { type: 'recall', id: m.id } : null),

  async meaning(ctx, m, o) {
    const s = senseOf(m, o);
    if (!s) return null;
    const text = hide(s, m);
    const w = await wrong(ctx, m, s, ctx.cfg.choices - 1, { length: text.length });
    if (!w.length) return null;
    const options = shuffle([{ t: text, ok: true }, ...w.map(meaningOption)]);
    if (alike(options)) return null;
    return { type: 'meaning', id: m.id, form: 'one', ask: `What does ${q(m.word)} mean?`, pos: s.pos, note: several(m) ? 'It has several meanings. Only one of them is listed.' : '', options, about: about(m, s) };
  },

  async word(ctx, m, o) {
    const s = senseOf(m, o);
    if (!s) return null;
    const w = await wrong(ctx, m, s, ctx.cfg.choices - 1);
    if (!w.length) return null;
    const options = shuffle([{ t: m.word, ok: true }, ...w.map((x) => wordOption(x))]);
    return { type: 'word', id: m.id, form: 'one', ask: `Which ${kindOf(m)} has this meaning?`, pos: s.pos, quote: hide(s, m), options, about: about(m, s) };
  },

  async blank(ctx, m, o) {
    const real = m.heard.plain;
    let s, text, form, whole = '', made = false;
    if (real.length) {
      const x = real[o.seen ? o.seen % real.length : chance(0.65) ? 0 : Math.floor(Math.random() * Math.min(3, real.length))];
      ({ text, form, whole } = x); s = x.sense;
    } else {
      s = senseOf(m, { ...o, gloss: true }) || senseOf(m, o);
      if (!s) return null;
      const d = inline(hide(s, m), s.pos);
      if (d.includes(GAP)) return null;
      text = isGloss(s.text) ? any([`The ${kindOf(m)} for ${q(d)} is ${q(GAP)}.`, `If you mean ${q(d)}, you can say ${q(GAP)}.`]) : `The ${kindOf(m)} ${q(GAP)} is ${d}.`;
      form = m.word; made = true;
    }
    return gapped(ctx, m, s, { type: 'blank', text, made, form, whole, ask: whole && !/[.!?\u2026]["\u201d]?$/.test(whole) ? 'Complete the phrase' : 'Complete the sentence', clue: made ? '' : hide(s, m) });
  },

  async talk(ctx, m, o) {
    const [A, B] = shuffle(any([['Mina', 'Leo'], ['Ana', 'Sam'], ['Nora', 'Kai'], ['Ruth', 'Ben'], ['Ivy', 'Omar'], ['Tara', 'Jon']]));
    const { talks, plain } = m.heard;
    if (talks.length && !(o.seen % 2)) {
      const x = any(talks);
      return gapped(ctx, m, x.sense, { type: 'talk', lines: x.lines, form: x.form, whole: x.whole, ask: 'Complete the conversation', clue: hide(x.sense, m) });
    }
    const x = plain.filter((p) => p.full)[o.seen || 0] || plain.find((p) => p.full);
    const s = x?.sense || senseOf(m, { ...o, gloss: true }) || senseOf(m, o);
    if (!s) return null;
    const d = inline(hide(s, m), s.pos);
    if (d.includes(GAP)) return null;
    const kind = kindOf(m);
    const gloss = isGloss(s.text);
    const says = gloss ? `It means ${q(d)}.` : `It is ${d}.`;
    const lines = x ? any([
      [[A, x.text], [B, any([`What does that ${kind} mean?`, `Sorry, I do not know that ${kind}. What does it mean?`])], [A, says]],
      ...(gloss ? [[[A, `Is there ${kind === 'word' ? 'a word' : 'an expression'} for ${q(d)}?`], [B, `Yes. You could say: ${q(x.text.replace(/"/g, "'"))}`]]] : []),
    ]) : any([
      ...(gloss ? [[[A, `I am trying to remember ${kind === 'word' ? 'a word' : 'an expression'}. It means ${q(d)}.`], [B, `Do you mean ${q(GAP)}?`], [A, 'Yes, that is the one. Thank you!']]] : []),
      [[A, `I learned a new ${kind} today: ${q(GAP)}.`], [B, 'What does it mean?'], [A, says]],
    ]);
    return gapped(ctx, m, s, { type: 'talk', lines: lines.map(([who, t]) => ({ who, t })), form: x?.form || m.word, whole: x?.whole || '', made: true, ask: 'Complete the conversation', clue: '' });
  },

  async use(ctx, m, o) {
    const s = senseOf(m, { ...o, gloss: true });
    if (!s) return null;
    const d = inline(hide(s, m), s.pos);
    const kind = kindOf(m);
    const need = kind === 'expression' ? `You want an expression that means ${q(d)}.` : s.pos === 'noun' ? `You need a word for ${q(d)}.` : s.pos === 'adjective' ? `You want to describe someone or something as ${q(d)}.` : `You want to say ${q(d)} in one word.`;
    const w = await wrong(ctx, m, s, ctx.cfg.choices - 1);
    if (!w.length) return null;
    return { type: 'use', id: m.id, form: 'one', ask: `Which ${kind} is the most appropriate?`, scene: [setting(s), need].filter(Boolean).join(' '), options: shuffle([{ t: m.word, ok: true }, ...w.map((x) => wordOption(x))]), about: about(m, s) };
  },

  /** Several words side by side. Each meaning may suit only one of them. */
  async match(ctx, m, o, next) {
    const rows = [];
    for await (const x of (async function* () { yield m; yield* next(); })()) {
      const s = x.senses.find((z) => !x.re || z.text.search(x.re) < 0) || x.senses[0];
      if (!s || rows.some((r) => !distinct(r.m, r.s.text, x, s.text))) { if (x === m) return null; continue; }
      rows.push({ m: x, s });
      if (rows.length >= ctx.cfg.pairs) break;
    }
    if (rows.length < 3) return null;
    return { type: 'match', id: m.id, ids: rows.map((r) => r.m.id), form: 'match', ask: 'Match each one with its meaning', note: 'Choose a word, then its meaning. Each meaning belongs to one word.',
      pairs: rows.map((r) => ({ id: r.m.id, w: r.m.word, d: hide(r.s, r.m), pos: r.s.pos })), order: shuffle(rows.map((_, i) => i)) };
  },

  async multi(ctx, m, o) {
    const ways = [meanings, synonyms];
    if (o.seen % 2) ways.reverse();
    for (const f of ways) { const r = await f(ctx, m); if (r) return r; }
    return null;
  },
};

/** A text with a gap: choose the word, type it, or think of it. */
async function gapped(ctx, m, s, { form, whole, ask, ...x }) {
  const base = { id: m.id, ask, pos: s.pos, about: about(m, s, whole), ...x };
  const how = ctx.cfg.blank;
  if (how === 'think') return { ...base, form: 'think', answer: form };
  if (how === 'type') return { ...base, form: 'text', accept: accepts(m, form, s) };
  const w = await wrong(ctx, m, s, ctx.cfg.choices - 1);
  if (!w.length) return null;
  const f = inForm(m, form, w);
  const options = shuffle([{ t: f.right, ok: true }, ...f.wrong]);
  return alike(options) ? null : { ...base, form: 'one', note: f.note, options, answer: form };
}

const TOPICS = { medicine: 'medicine', pathology: 'medicine', anatomy: 'the body', law: 'the law', computing: 'computers', programming: 'computers', internet: 'the internet', music: 'music', chemistry: 'chemistry', biology: 'biology', genetics: 'biology', physics: 'physics', mathematics: 'mathematics', geometry: 'mathematics', statistics: 'statistics', linguistics: 'language', grammar: 'grammar', rhetoric: 'rhetoric', finance: 'money', banking: 'money', economics: 'the economy', business: 'business', marketing: 'business', sports: 'sports', cooking: 'cooking', architecture: 'buildings', religion: 'religion', christianity: 'religion', politics: 'politics', government: 'politics', military: 'the military', nautical: 'ships and sailing', botany: 'plants', zoology: 'animals', geology: 'rocks and the earth', astronomy: 'the stars', meteorology: 'the weather', philosophy: 'philosophy', psychology: 'psychology', art: 'art', theater: 'the theater', photography: 'photography', engineering: 'engineering', education: 'school', journalism: 'the news', mythology: 'old myths', geography: 'places on a map' };
/** The setting comes from the labels the dictionary gives this meaning, such as "formal" or "law". No label, no setting. */
function setting(s) {
  for (const l of s.labels) {
    const k = l.toLowerCase().replace(/^(chiefly|mainly|usually|often|especially|mostly) /, '');
    if (k === 'formal') return 'You are writing a formal letter.';
    if (k === 'informal' || k === 'colloquial') return 'You are chatting with a friend.';
    if (k === 'literary' || k === 'poetic') return 'You are writing a story.';
    if (/^(uk|british|britain)$/.test(k)) return 'You are talking to someone from Britain.';
    if (/^(us|american)$/.test(k)) return 'You are talking to someone from the United States.';
    if (Object.hasOwn(TOPICS, k)) return `You are writing about ${TOPICS[k]}.`;
  }
  return '';
}

// ---- several correct answers ---------------------------------------------------------------------------------------
const ALL = 'Select all correct answers. There is more than one.';
/** How many of n choices are right: at least two, and always at least one wrong. */
const rights = (have, n) => 2 + Math.floor(Math.random() * (Math.min(have, n - 1, 4) - 1));

/** Meanings of the word that clearly differ from one another, across all entries of the same spelling. */
export function separateSenses(m) {
  const out = [];
  for (const s of [...m.senses.slice(0, 8), ...m.twins.slice(0, 8)]) {
    if (s.own !== undefined && !s.text) continue;
    const t = tokens(s.text);
    if (!t.size || (m.re && s.text.search(m.re) >= 0)) continue;
    if (out.some((x) => sameText(x.text, s.text) || overlap(tokens(x.text), t) > 0.4)) continue;
    out.push(s);
  }
  return out;
}
async function meanings(ctx, m) {
  const list = separateSenses(m);
  if (list.length < 2) return null;
  const n = Math.max(3, ctx.cfg.choices);
  const k = rights(list.length, n);
  // the main meaning is always there, the others are drawn from the first few
  const right = [list[0], ...shuffle(list.slice(1, Math.max(k, 6))).slice(0, k - 1)];
  const w = await wrong(ctx, m, right[0], n - k, { also: right.slice(1).map((s) => s.text), length: right.reduce((a, s) => a + s.text.length, 0) / k });
  if (!w.length) return null;
  const options = shuffle([...right.map((s) => ({ t: s.text, ok: true, why: `A meaning of ${q(m.word)} as ${/^[aeiou]/.test(s.pos) ? 'an' : 'a'} ${s.pos}.` })), ...w.map(meaningOption)]);
  if (alike(options)) return null;
  return { type: 'multi', id: m.id, form: 'many', ask: `Which of these are meanings of ${q(m.word)}?`, note: ALL, options, about: about(m, right[0]) };
}

/** Synonyms the dictionary lists for one and the same meaning. Loose or marked ones are left out. */
export function synonymGroup(m) {
  const by = new Map();
  for (const x of m.syn) {
    // the text saved with a synonym is the meaning it belongs to; one that was cut short is matched to the full one
    if (x.q || !x.d || m.names.includes(x.w.toLowerCase())) continue;
    if (!by.has(x.d)) by.set(x.d, []);
    by.get(x.d).push(x.w);
  }
  for (const [d, list] of by) {
    const words = uniq(list, (w) => w.toLowerCase());
    if (words.length < 2) continue;
    const cutOff = d.endsWith('\u2026');
    const start = d.replace(/\u2026$/, '').trim();
    const same = m.senses.find((x) => (cutOff ? x.def.startsWith(start) : sameText(x.def, d)));
    if (!same && (cutOff || m.known.some((k) => k.startsWith(start)))) continue; // it belongs to a meaning no longer in use
    const sense = same || m.senses.find((x) => closeTexts(x.def, d)) || m.senses[0];
    return { sense, text: same ? same.text : tidy(d), words, exact: !!same };
  }
  return null;
}
async function synonyms(ctx, m) {
  const g = synonymGroup(m);
  if (!g) return null;
  const n = Math.max(3, ctx.cfg.choices);
  const k = rights(g.words.length, n);
  const right = shuffle(g.words.slice(0, 6)).slice(0, k);
  // an opposite is a good wrong answer, and never a right one
  const opposite = shuffle(m.ant.filter((x) => !x.q && !m.near.has(x.w.toLowerCase()))).slice(0, 1).map((x) => ({ t: x.w, ok: false, why: `Listed as an opposite of ${q(m.word)}.` }));
  const named = right.map((r) => [...tokens(r)]).filter((t) => t.length);
  const w = (await wrong(ctx, m, g.sense, n - k - opposite.length + 1, { also: g.exact ? [] : [g.text] })).filter((x) => { const t = tokens(x.def); return !named.some((r) => r.every((y) => t.has(y))); });
  const bad = [...opposite, ...w.map((x) => wordOption(x))].slice(0, n - k);
  if (!bad.length) return null;
  const options = shuffle([...right.map((t) => ({ t, ok: true, why: `Listed as a synonym of ${q(m.word)} in this meaning.` })), ...bad]);
  if (alike(options)) return null;
  return { type: 'multi', id: m.id, form: 'many', ask: `Which of these mean about the same as ${q(m.word)}?`, note: ALL, pos: g.sense.pos, quote: g.text, options, about: about(m, g.sense) };
}

// ---- what a word is good for ------------------------------------------------------------------------------------------
/** 2: from saved material as it is. 1: possible, with a sentence built from the meaning. 0: not enough information. */
export function can(m, type) {
  if (!m.senses.length) return 0;
  if (isAffix(m.word) && ['blank', 'talk', 'use', 'multi'].includes(type)) return 0;
  if (type === 'blank') return m.heard.plain.length ? 2 : makes(m) ? 1 : 0;
  if (type === 'talk') return m.heard.talks.length || m.heard.plain.some((x) => x.full && hide(x.sense, m).indexOf(GAP) < 0) ? 2 : makes(m) ? 1 : 0;
  if (type === 'use') return m.senses.slice(0, 6).some((s) => isGloss(s.text)) ? 2 : 0;
  if (type === 'multi') return separateSenses(m).length > 1 || synonymGroup(m) ? 2 : 0;
  return 2;
}
const makes = (m) => m.senses.slice(0, 6).some((s) => !hide(s, m).includes(GAP));
export const maker = make;
