// The information sections of a word page. Each function returns a node, or null when the
// sources have nothing for this word, in which case the section is not shown at all.

import { h, clear, uniq, cap, tokens, overlap } from '../core/util.js';
import { icon, button, spinner } from '../core/ui.js';
import * as lexicon from '../dictionary/lexicon.js';
import { explain, SOURCES } from '../dictionary/lookup.js';
import { recordingFor, playRecording, speak, commonsPage } from '../dictionary/audio.js';
import { wordLink } from '../search/search-bar.js';
import { soundsIn, soundById, symbol } from '../ipa/sounds.js';
import { soundHref } from '../ipa/ipa-page.js';
import { feature, dialect } from '../settings/settings.js';
import { wordParts } from '../morphology/blocks.js';
import { analyze } from '../morphology/collection.js';

const NAME = { us: 'American', uk: 'British' };
const order = () => (dialect() === 'uk' ? ['uk', 'us'] : ['us', 'uk']);
const srcLink = (k, url) => { const s = SOURCES[k]; return s ? h('a.src', { href: url || s.url, target: '_blank', rel: 'noopener' }, s.name) : null; };
const more = (items, n, render, box = h('div')) => {
  const rest = items.slice(n);
  add(box, items.slice(0, n));
  if (rest.length) {
    const b = button(`Show ${rest.length} more`, () => { slot.remove(); add(box, rest); }, { kind: 'quiet' });
    const slot = /^[OU]L$/.test(box.tagName) ? h('li.more-item', b) : b; // a list may only contain list items
    box.append(slot);
  }
  function add(el, list) { list.forEach((x) => el.append(render(x))); }
  return box;
};

// ---- A, B. meanings and parts of speech -------------------------------------------------------------
export function meanings(d, entry, { onsplit } = {}) {
  let n = 0;
  return h('div.meanings', d.parts.map((p) => {
    const live = p.senses.filter((s) => !s.old), old = p.senses.filter((s) => s.old);
    const draw = (s) => senseItem(s, ++n, entry?.custom || entry?.status === 'own');
    return h('section.part',
      h('h3', h('i', p.pos), p.gram?.length ? h('span.gram', p.gram.join(', ')) : null),
      more(live, 7, draw, h('ol.senses')),
      old.length ? h('details.old', h('summary', `Older or rare uses (${old.length})`), h('ol.senses', old.map(draw))) : null);
  }), onsplit ? h('div.row', onsplit) : null);
}
function senseItem(s, n, custom) {
  const tags = [];
  if (s.fig) tags.push(h('span.sense-tag.fig', { title: 'Used in a non-literal way' }, 'figurative'));
  if (s.lit) tags.push(h('span.sense-tag', 'literal'));
  if (s.own && !custom) tags.push(h('span.sense-tag', 'your own'));
  for (const l of s.labels || []) if (!/^(figurative|figuratively|literal|literally)$/i.test(l)) tags.push(h('span.sense-tag' + ((s.reg || []).includes(l) ? '.region' : ''), l));
  return h('li', { value: n }, s.def ? h('p.def', tags.length ? h('span.sense-tags', tags) : null, s.def) : tags.length ? h('p.def', h('span.sense-tags', tags)) : null,
    s.sub?.length ? h('ol.subsenses', s.sub.map((x) => h('li', (x.labels || []).map((l) => h('span.sense-tag', l)), x.def))) : null);
}

// ---- J. pronunciation -------------------------------------------------------------------------------
export function audioRow(d, word, { big = false } = {}) {
  if (!feature('audio')) return null;
  return h('div.audio-row' + (big ? '.big' : ''), order().map((r) => {
    const rec = recordingFor(d, r);
    const text = d.sp?.[r] && !d.sp.note ? d.sp[r] : word;
    return h('span.audio', h('button.btn', { type: 'button', onclick: () => (rec ? playRecording(rec, text, r) : speak(text, r)), 'aria-label': `Play the ${NAME[r]} pronunciation, ${rec ? 'recorded' : 'computer voice'}` }, icon(rec ? 'play' : 'voice', 18), NAME[r]), h('small', rec ? 'recording' : 'computer voice'));
  }));
}
export function pronunciation(d, word) {
  const p = d.pron || {};
  const rec = (p.audio || []);
  return h('div', audioRow(d, word, { big: true }),
    h('p.muted', 'A recording is a real person, from Wikimedia Commons. The computer voice is your device reading the word aloud, so it can be wrong.'),
    rec.length ? h('div', h('h3.sub', 'All recordings'), h('ul.plain', rec.map((a) => h('li', h('button.link', { type: 'button', onclick: () => playRecording(a, word, a.region || 'us') }, a.label || 'Unlabeled accent'), ' ', a.file ? h('a.src', { href: commonsPage(a.file), target: '_blank', rel: 'noopener' }, 'speaker and license') : null)))) : h('p', 'No dictionary recording is available for this word.'),
    p.hyph ? h('p', h('b', 'Syllables: '), p.hyph) : null, p.rhy ? h('p', h('b', 'Rhymes: '), h('span.ipa', p.rhy)) : null,
    p.hom?.length ? h('p', h('b', 'Sounds the same as: '), join(p.hom.map((w) => wordLink(w)))) : null);
}
const join = (nodes) => nodes.flatMap((x, i) => (i ? [', ', x] : [x]));

// ---- K. IPA ---------------------------------------------------------------------------------------------
export function ipa(d) {
  const p = d.pron || {};
  if (!p.us && !p.uk && !p.gen && !p.other) return null;
  const line = (label, list) => h('div.ipa-line', h('dt', label), h('dd', list?.length ? list.map((x) => h('span.ipa-item', h('span.ipa', x.ipa), x.q ? h('small', x.q) : null, x.l ? h('small', x.l) : null, x.s ? srcLink(x.s) : null)) : h('span.muted', 'not available')));
  const acc = order().find((r) => p[r]?.length);
  const ids = acc && feature('ipaGuide') ? uniq(soundsIn(p[acc][0].ipa, acc)) : [];
  return h('div', h('dl.ipa-list', order().map((r) => line(NAME[r], p[r])), p.gen ? line('No accent given', p.gen) : null, p.other ? line('Other accents', p.other) : null),
    ids.length ? h('p.sound-chips', h('span.muted', `Sounds in the ${NAME[acc]} pronunciation:`), ids.map((id) => { const x = soundById(id); return h('a.sound-chip', { href: soundHref(id, acc), title: `About /${symbol(x, acc)}/`, 'aria-label': `About the sound ${symbol(x, acc)}` }, symbol(x, acc)); })) : null);
}

// ---- 5. American and British English ------------------------------------------------------------------------
export function dialects(d) {
  const rows = [];
  const sp = d.sp || {};
  if (sp.us && sp.uk) rows.push(['Spelling', sp.us, [sp.uk, sp.ox ? h('small', ` also ${sp.ox} (Oxford spelling)`) : null], sp.note ? `This difference applies only ${/^as /.test(sp.note) ? sp.note : `to the sense \u201c${sp.note}\u201d`}.` : '']);
  const a = d.pron?.us?.[0]?.ipa, b = d.pron?.uk?.[0]?.ipa;
  const same = a && b && a.replace(/[ˈˌ.\s]/g, '') === b.replace(/[ˈˌ.\s]/g, '');
  if (a && b && !same && feature('ipa')) rows.push(['Pronunciation', h('span.ipa', a), h('span.ipa', b), '']);
  const us = [], uk = [];
  for (const p of d.parts) for (const s of p.senses) for (const x of [s, ...(s.sub || [])]) for (const r of x.reg || []) {
    if (/\b(US|American|North America)\b/i.test(r)) us.push(x); else if (/\b(UK|British|Britain|England|Commonwealth)\b/i.test(r)) uk.push(x);
  }
  const pick = (re) => [...(d.syn || []), ...(d.alt || []).map((x) => ({ w: x.w, q: x.l }))].filter((x) => re.test(x.q || ''));
  const vu = pick(/\b(US|American|North America)\b/i), vk = pick(/\b(UK|British|Commonwealth)\b/i);
  const uses = (list) => (list.length ? h('ul.plain', uniq(list).slice(0, 4).map((s) => h('li', s.def))) : h('span.muted', 'none marked'));
  if (us.length || uk.length) rows.push(['Meanings used mainly here', uses(us), uses(uk), '']);
  const words = (list) => (list.length ? join(uniq(list, (x) => x.w).slice(0, 6).map((x) => wordLink(x.w))) : h('span.muted', 'none marked'));
  if (vu.length || vk.length) rows.push(['Words preferred for this', words(vu), words(vk), '']);
  if (!rows.length) return h('p', a && b ? 'No difference: the sources give the same spelling and pronunciation for American and British English.' : 'The sources mark no difference between American and British English for this word.');
  const first = order()[0] === 'us';
  return h('div.table-wrap', h('table.compare', h('thead', h('tr', h('td'), h('th', { scope: 'col' }, first ? 'American' : 'British'), h('th', { scope: 'col' }, first ? 'British' : 'American'))),
    h('tbody', rows.map(([l, u, k, note]) => h('tr', h('th', { scope: 'row' }, l), h('td', first ? u : k), h('td', first ? k : u, note ? h('p.muted', note) : null))))),
    same ? h('p.muted', 'Pronunciation is the same in both.') : null);
}

// ---- I. examples ------------------------------------------------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Every form a word can take in a sentence, each with the name of that form. */
function formsOf(d, p) {
  const m = new Map();
  for (const w of [d.word, d.sp?.us, d.sp?.uk]) if (w) m.set(w.toLowerCase(), '');
  for (const f of p.forms || []) for (const v of f.v.split(/ or |, /)) if (v && !/^(more|most) /.test(v)) m.set(v.toLowerCase(), f.l.replace('third-person singular simple present', 'present tense with he, she or it').replace('simple past and past participle', 'past form'));
  const base = d.word.toLowerCase();
  for (const x of [base + 's', base + 'es', base + 'ed', base + 'd', base + 'ing', base.replace(/e$/, '') + 'ing', base.replace(/y$/, 'ies'), base.replace(/y$/, 'ied')]) if (!m.has(x)) m.set(x, '');
  return m;
}
const PREP = new Set('of to in for on with at by from about into through over against between among under upon toward towards within without after before during across along behind beyond off out up down away back'.split(' '));
const BE = new Set("is are was were be been being am seem seems seemed feel feels felt become becomes became look looks looked remain remains remained sound sounds sounded i'm he's she's it's you're we're they're".split(' '));
const SKIP = new Set('the a an this that these those my your his her its our their and or but as than when while who which if because so not i you he she it we they'.split(' '));
export function highlight(text, forms) {
  const list = [...forms.keys()].sort((a, b) => b.length - a.length).map(esc);
  const re = new RegExp(`(?<![\\p{L}'])(${list.join('|')})(?![\\p{L}])`, 'iu');
  const m = re.exec(text);
  if (!m) return { nodes: [text], hit: null };
  return { nodes: [text.slice(0, m.index), h('mark', m[0]), text.slice(m.index + m[0].length)], hit: { form: m[0], name: forms.get(m[0].toLowerCase()) || '', before: text.slice(0, m.index).toLowerCase().match(/[\p{L}']+/gu) || [], after: text.slice(m.index + m[0].length) } };
}
/** One plain sentence on how the word is used, built only from what can be seen in the example. */
function howUsed(hit, p, s) {
  if (!hit) return `Shows the word as ${p.pos === 'phrase' ? 'a phrase' : /^[aeiou]/.test(p.pos) ? 'an ' + p.pos : 'a ' + p.pos}.`;
  const next = /^\s*([\p{L}'-]+)/u.exec(hit.after)?.[1]?.toLowerCase() || '';
  const prev = hit.before[hit.before.length - 1] || '';
  let t = cap(p.pos);
  if (hit.name) t += `, here in the ${hit.name}`;
  const bits = [];
  if (p.pos === 'adjective') {
    if (BE.has(prev) || (hit.before.length > 1 && BE.has(hit.before[hit.before.length - 2]) && /ly$|^(very|so|too|quite|more|most)$/.test(prev))) bits.push('it comes after the verb and describes the subject');
    else if (next && !PREP.has(next) && !SKIP.has(next)) bits.push(`it stands before \u201c${next}\u201d and describes it`);
  }
  if (p.pos === 'verb' && next && !PREP.has(next) && next !== 'to' && (s.gram || []).some((g) => /^transitive|, transitive/i.test(g))) bits.push('it takes a direct object');
  if (PREP.has(next)) bits.push(`it is followed by \u201c${next}\u201d`);
  if (p.pos === 'noun' && PREP.has(prev)) bits.push(`it follows \u201c${prev}\u201d`);
  return `${t}${bits.length ? '; ' + bits.slice(0, 2).join(' and ') : ''}.`;
}
export function examples(d, personal = []) {
  const all = [];
  for (const p of d.parts) for (const s of p.senses) for (const x of [s, ...(s.sub || [])]) for (const e of x.ex || []) all.push({ e, p, s: x, def: x.def || s.def });
  if (!all.length && !personal.length) return null;
  // one from each sense first, everyday examples before literary quotations
  const rank = new Map();
  all.forEach((x) => { const k = x.s; const n = rank.get(k) || 0; rank.set(k, n + 1); x.r = n * 2 + (x.e.k === 'quote' ? 1 : 0) + (x.s.old ? 6 : 0); });
  all.sort((a, b) => a.r - b.r);
  const forms = new Map(d.parts.map((p) => [p, formsOf(d, p)]));
  const render = ({ e, p, s, def }) => {
    const { nodes, hit } = highlight(e.t, forms.get(p));
    const ctx = [e.k === 'quote' ? `Quotation: ${e.src || 'source not given'}` : '', ...(s.use || []).map((u) => ({ figuratively: 'figurative use', literally: 'literal use', 'by extension': 'extended meaning' })[u.toLowerCase()] || `${u} use`), ...(s.reg || [])].filter(Boolean).join('; ');
    return h('li.example', h('blockquote', nodes), h('dl',
      h('div', h('dt', 'Meaning here'), h('dd', def)),
      h('div', h('dt', 'How it is used'), h('dd', howUsed(hit, p, s))),
      ctx ? h('div', h('dt', 'Context'), h('dd', cap(ctx))) : null));
  };
  return h('div', personal.length ? h('div', h('h3.sub', 'Your own'), h('ul.plain', personal.map((t) => h('li.own-example', highlight(t, forms.get(d.parts[0])).nodes)))) : null,
    all.length ? more(all, 5, render, h('ul.examples')) : null);
}

// ---- G, H. grammar ---------------------------------------------------------------------------------------------------
const FRAME = (f, w) => f.replace(/----s/g, h3(w)).replace(/----ing/g, ing(w)).replace(/\bPP\b/, 'somewhere').replace('INFINITIVE', 'do something').replace('CLAUSE', '(something happens)').replace('VERB-ing', 'doing something').replace('V-ing', 'doing').replace('Adjective/Noun', '(adjective or noun)').replace('Adjective', '(adjective)');
const h3 = (w) => { const [a, ...r] = w.split(' '); return [/(s|x|z|ch|sh|o)$/.test(a) ? a + 'es' : /[^aeiou]y$/.test(a) ? a.slice(0, -1) + 'ies' : a + 's', ...r].join(' '); };
const ing = (w) => (/[^e]e$/.test(w) ? w.slice(0, -1) : w) + 'ing';
export function grammar(d) {
  const out = [];
  const formRows = d.parts.flatMap((p) => (p.forms || []).map((f) => [p.pos, cap(f.l), f.v]));
  if (formRows.length) out.push(h('div', h('h3.sub', 'Forms'), h('div.table-wrap', h('table.forms', h('tbody', d.parts.filter((p) => p.forms?.length || p.pos === 'verb').map((p) => [h('tr', h('th', { scope: 'row' }, `${cap(p.pos)}, base form`), h('td', d.word)), (p.forms || []).map((f) => h('tr', h('th', { scope: 'row' }, cap(f.l)), h('td', f.v)))]))))));
  const verb = d.parts.find((p) => p.pos === 'verb');
  const vf = Object.fromEntries((verb?.forms || []).map((f) => [f.l, f.v]));
  const tp = vf['third-person singular simple present'], ip = vf['present participle'], sp = vf['simple past'] || vf['simple past and past participle'], pp = vf['past participle'] || vf['simple past and past participle'];
  if (tp && ip && sp && pp) {
    const one = (x) => x.split(' or ')[0];
    out.push(h('details.conj', h('summary', 'Verb conjugation'), h('div.table-wrap', h('table.forms', h('tbody', [['Present', `I ${d.word}, she ${one(tp)}`], ['Past', `I ${one(sp)}`], ['Present continuous', `I am ${one(ip)}`], ['Present perfect', `I have ${one(pp)}`], ['Past perfect', `I had ${one(pp)}`], ['Future', `I will ${d.word}`], ['Imperative', `${cap(d.word)}!`], ['Passive (when it takes an object)', `it is ${one(pp)}`]].map(([a, b]) => h('tr', h('th', { scope: 'row' }, a), h('td', b))))))));
  }
  const gram = uniq(d.parts.flatMap((p) => p.senses.flatMap((s) => (s.gram || []).map((g) => `${g}|${p.pos}`)))).slice(0, 12);
  const whole = d.parts.flatMap((p) => (p.gram || []).map((g) => `${g}|${p.pos}`));
  const notes = uniq([...whole, ...gram]).map((x) => x.split('|')).map(([g, pos]) => h('li', explainGram(g, pos)));
  const frames = uniq((verb?.senses || []).flatMap((s) => s.fr || [])).slice(0, 8);
  if (frames.length) out.push(h('div', h('h3.sub', 'Sentence patterns'), h('ul.patterns', frames.map((f) => h('li', FRAME(f, d.word))))));
  if (notes.length) out.push(h('div', h('h3.sub', 'How it behaves'), h('ul', notes)));
  const co = d.col || {};
  const phrases = uniq(d.parts.flatMap((p) => [...(p.colloc || []), ...p.senses.flatMap((s) => s.coll || [])]));
  if (co.p?.length || co.n?.length || co.b?.length || phrases.length) {
    const adj = d.parts.some((p) => p.pos === 'adjective') && !d.parts.some((p) => p.pos === 'noun');
    out.push(h('div', h('h3.sub', 'Words it goes with'), h('dl.colloc',
      co.p?.length ? h('div', h('dt', 'Often followed by'), h('dd', join(co.p.map((x) => h('span.pair', h('b', d.word), ' ', x))))) : null,
      co.b?.length ? h('div', h('dt', 'Common words before'), h('dd', join(co.b.map((x) => h('span.pair', x, ' ', h('b', d.word)))))) : null,
      co.n?.length ? h('div', h('dt', adj ? 'Things it describes' : 'Common words after'), h('dd', join(co.n.map((x) => h('span.pair', h('b', d.word), ' ', x))))) : null,
      phrases.length ? h('div', h('dt', 'Typical combinations'), h('dd', join(phrases.slice(0, 12).map((x) => h('span.pair', x))))) : null),
    co.p || co.b || co.n ? h('p.muted', 'Counted by how often the words appear side by side in a large body of English, for all meanings of this spelling together.') : null));
  }
  const reg = uniq(d.parts.flatMap((p) => p.senses.flatMap((s) => (s.use || []).filter((u) => !/figurative|literal/i.test(u)).map((u) => [u, s.def])))).slice(0, 6);
  if (reg.length) out.push(h('div', h('h3.sub', 'Register'), h('ul', reg.map(([u, def]) => h('li', h('b', cap(u)), ` when it means \u201c${def}\u201d`)))));
  const tips = watchOuts(d);
  if (tips.length) out.push(h('div', h('h3.sub', 'Watch out for'), h('ul', tips.map((t) => h('li', t)))));
  const usage = uniq(d.parts.flatMap((p) => p.usage || []));
  if (usage.length) out.push(h('div', h('h3.sub', 'Usage notes'), usage.map((t) => h('p', t))));
  return out.length ? h('div.stack', out) : null;
}
function explainGram(g, pos) {
  const x = g.toLowerCase();
  const why = /ambitransitive|transitive and intransitive|transitive, intransitive/.test(x) ? 'works with or without an object' : /intransitive/.test(x) ? 'takes no object' : /transitive/.test(x) ? 'needs an object' : /countable and uncountable/.test(x) ? 'can be counted in some senses and not in others' : /uncountable/.test(x) ? 'normally has no plural and no \u201ca\u201d or \u201can\u201d' : /countable/.test(x) ? 'has a plural' : /not comparable/.test(x) ? 'has no \u201cmore\u201d or \u201cmost\u201d form' : /attributive|before a noun/.test(x) ? 'goes before the noun' : /predicative|after a verb/.test(x) ? 'goes after a verb such as \u201cbe\u201d' : /plural/.test(x) ? 'mostly used in the plural' : /reflexive/.test(x) ? 'used with \u201cmyself\u201d, \u201cyourself\u201d and so on' : '';
  return [h('b', cap(g)), ` as ${/^[aeiou]/.test(pos) ? 'an' : 'a'} ${pos}`, why ? `: ${why}` : ''];
}
function watchOuts(d) {
  const t = [];
  for (const p of d.parts) {
    const g = (p.gram || []).join(' ').toLowerCase();
    const comp = (p.forms || []).find((f) => f.l === 'comparative');
    if (comp && /^more /.test(comp.v) && !/ or /.test(comp.v)) t.push(`Say \u201c${comp.v}\u201d, not \u201c${d.word.replace(/e$/, '')}er\u201d.`);
    if (/uncountable/.test(g) && !/countable and/.test(g)) t.push(`It is uncountable as a ${p.pos}, so avoid \u201c${/^[aeiou]/.test(d.word) ? 'an' : 'a'} ${d.word}\u201d.`);
    const past = (p.forms || []).find((f) => /^simple past/.test(f.l));
    if (p.pos === 'verb' && past && !/ed\b/.test(past.v)) t.push(`The past is irregular: \u201c${past.v}\u201d.`);
    const pl = (p.forms || []).find((f) => f.l === 'plural');
    if (p.pos === 'noun' && pl && !/s\b/.test(pl.v)) t.push(`The plural is irregular: \u201c${pl.v}\u201d.`);
  }
  if (d.pron?.hom?.length) t.push(['Easy to confuse in writing with ', join(d.pron.hom.map((w) => h('b', w))), ', which sounds the same.']);
  if (d.sp?.us && d.sp?.uk && !d.sp.note) t.push(`Keep one spelling per text: \u201c${d.sp.us}\u201d is American, \u201c${d.sp.uk}\u201d is British.`);
  return t;
}

// ---- F. synonyms and antonyms -------------------------------------------------------------------------------------------
export function synonyms(d) {
  if (!d.syn?.length && !d.ant?.length) return null;
  const box = h('div.stack');
  const table = (title, list) => { const body = h('tbody'); fill(body, list.slice(0, 10), d); const rest = list.slice(10); return h('div', h('h3.sub', title), h('div.table-wrap', h('table.nuance', h('thead', h('tr', ['Word', 'What it adds', 'How common', 'Level'].map((x) => h('th', { scope: 'col' }, x)))), body)), rest.length ? h('p', 'Also: ', join(rest.map((x) => h('span', wordLink(x.w), x.q ? h('small', ` ${x.q}`) : null)))) : null); };
  if (d.syn?.length) box.append(table('Close in meaning', d.syn));
  if (d.ant?.length) box.append(table('Opposite', d.ant));
  box.append(h('p.muted', 'Read \u201cwhat it adds\u201d before swapping one word for another. Synonyms are rarely identical.'));
  return box;
}
async function fill(body, list, d) {
  clear(body, h('tr', h('td', { colSpan: 4 }, spinner('Comparing'))));
  const recs = await Promise.all(list.map((x) => lexicon.record(x.w).catch(() => null)));
  clear(body, list.map((x, i) => {
    const r = recs[i];
    const ctx = tokens(`${x.d || ''} ${d.parts[0].senses[0]?.def || ''}`);
    const best = r?.senses.length ? [...r.senses].map((s, k) => [overlap(tokens([s.def, ...s.syn, s.hyper].join(' ')), ctx) - k * 0.012 + (s.syn.includes(d.word) ? 0.3 : 0), s]).sort((a, b) => b[0] - a[0])[0][1] : null;
    const diff = r?.zipf && d.zipf ? r.zipf - d.zipf : null;
    const freq = diff == null ? '' : diff > 0.9 ? 'much more common' : diff > 0.35 ? 'more common' : diff < -0.9 ? 'much rarer' : diff < -0.35 ? 'rarer' : 'about as common';
    const lv = r ? Math.min(...Object.values(r.cefr).map((c) => c.level), 9) : 9;
    const q = lexicon.quickLevel(x.w);
    const shared = best && best.syn.includes(d.word);
    return h('tr', h('th', { scope: 'row' }, wordLink(x.w), x.q ? h('small', x.q) : null), h('td', best ? [best.def, shared ? h('small', ' interchangeable here') : null] : h('span.muted', 'no definition available')), h('td', freq), h('td', lv < 9 ? lexicon.LEVELS[lv] : q.level ? h('span', lexicon.LEVELS[q.level], h('small', ' est.')) : ''));
  }));
}

// ---- E. idioms and phrases --------------------------------------------------------------------------------------------------
export function idioms(d) {
  if (!d.phr?.length) return null;
  return more(d.phr, 10, phraseItem, h('ul.phrases'));
}
function phraseItem(x) {
  const out = h('div.phrase-more');
  const b = button(x.g ? 'More' : 'What it means', async () => {
    b.disabled = true;
    clear(out, spinner('Looking it up'));
    try {
      const r = await explain(x.p);
      clear(out, r ? [r.defs.slice(0, 3).map((f) => h('p', f.labels?.length ? h('span.sense-tag', f.labels[0]) : null, f.def, f.ex ? h('em.ex', ` ${f.ex}`) : null)),
        feature('etymology') ? h('p.origin', h('b', 'Origin: '), r.origin ? [r.uncertain ? 'uncertain. ' : '', r.origin] : 'not recorded in the sources.') : null, h('p', srcLink(r.source, r.url))] : h('p.muted', 'No source explains this phrase.'));
      b.remove();
    } catch (e) { clear(out, h('p.muted', e.message)); b.disabled = false; }
  }, { kind: 'quiet' });
  return h('li', h('div.phrase-head', h('b', wordLink(x.p)), x.pos ? h('span.pos', x.pos) : null, b), x.g ? h('p', x.g) : null, out);
}

// ---- C. word formation --------------------------------------------------------------------------------------------------------
export function formation(d, entry) {
  const comps = d.ety?.comps || [];
  const der = d.der || [];
  const phrase = /\s/.test(d.word); // phrases are not taken apart; what Wiktionary lists for them is shown as it is
  if (phrase && !comps.length && !der.length) return null;
  const kind = (f) => (/^-.*-$/.test(f) ? 'linking part' : f.startsWith('-') ? 'suffix' : f.endsWith('-') ? 'prefix' : 'base');
  return h('div.stack',
    phrase ? (comps.length ? h('div.morphs', comps.map((c, i) => [i ? h('span.plus', '+') : null, morph(c, kind(c.form))])) : null) : wordParts(() => analyze(entry, d)),
    der.length ? h('div', h('h3.sub', `Built from ${d.word}`), more(der, 24, (w) => h('span.chip', wordLink(w)), h('div.chips'))) : null);
}
function morph(c, kind) {
  const g = h('span.morph-gloss', c.gloss ? `\u201c${c.gloss}\u201d` : '');
  const el = h('div.morph', h('b', c.form), h('small', `${kind}${c.lang && c.lang !== 'English' ? `, ${c.lang}` : ''}`), g);
  if (!c.gloss && c.lang === 'English') {
    const b = button('Meaning', async () => { b.disabled = true; try { const r = await explain(c.to || c.form); g.textContent = r?.defs[0]?.def || 'no explanation in the sources'; b.remove(); } catch (e) { g.textContent = e.message; b.disabled = false; } }, { kind: 'quiet' });
    el.append(b);
  }
  return el;
}

// ---- D. etymology ---------------------------------------------------------------------------------------------------------------
export function etymology(d) {
  const e = d.ety;
  const old = d.parts.flatMap((p) => p.senses.filter((s) => s.old || s.date).map((s) => ({ ...s, pos: p.pos }))).filter((s) => s.def);
  if (!e && !old.length) return null;
  const chain = (e?.chain || []).filter((c) => c.lang !== 'English');
  return h('div.stack',
    e?.unc ? h('p.uncertain', icon('flag', 16), 'Parts of this origin are uncertain. The source itself says \u201cperhaps\u201d, \u201cprobably\u201d or similar.') : null,
    e?.shared ? h('p.muted', 'This meaning shares its origin with another meaning of the same word.') : null,
    chain.length ? h('ol.lineage', h('li.now', h('small', 'English'), h('b', d.word)), chain.map((c) => h('li', h('small', c.lang), h('b', c.form), c.tr ? h('i', c.tr) : null, c.gloss ? h('span', `\u201c${c.gloss}\u201d`) : null))) : null,
    e ? h('p.ety-text', e.t) : null,
    old.length ? h('div', h('h3.sub', 'Meanings over time'), h('ul', old.slice(0, 8).map((s) => h('li', s.def, s.date ? h('small', ` ${s.date}`) : null, s.old ? h('small', ` ${(s.labels || []).join(', ')}`) : null)))) : null);
}

// ---- M. related words -------------------------------------------------------------------------------------------------------------
export function related(d) {
  const groups = [['Same family', d.rel], ['A kind of', d.kind], ['Examples of it', d.eg], ['See also', d.see], ['Other written forms', (d.alt || []).map((a) => a.w)]].filter(([, l]) => l?.length);
  if (!groups.length) return null;
  return h('div.stack', groups.map(([t, l]) => h('div', h('h3.sub', t), more(l, 18, (w) => h('span.chip', t === 'Other written forms' ? w : wordLink(w)), h('div.chips')))));
}

// ---- sources ------------------------------------------------------------------------------------------------------------------------
export function sources(d) {
  const own = d.src?.some((s) => s.k === 'own');
  return h('div', h('ul.sources', (d.src || []).filter((s) => SOURCES[s.k]).map((s) => h('li', srcLink(s.k, s.url), h('small', ` ${SOURCES[s.k].license}`)))),
    own ? h('p', 'You wrote this entry yourself.') : null,
    h('p.muted', `Retrieved ${new Date(d.at).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}. Text from Wiktionary is reused under CC BY-SA 4.0 and has been shortened and rearranged.`));
}
