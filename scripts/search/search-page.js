// Results of a lookup. New words are saved here; each word of a list succeeds or fails on its own.

import { h, clear, splitWords, wordProblem, plural, uniq } from '../core/util.js';
import { icon, button, spinner, progressBar, catTag, toast, dialog, field, select } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { entryRow } from '../entries/entry-list.js';
import { logSearch } from '../stats/history.js';
import { wordLink } from './search-bar.js';

const handled = new Set(); // addresses already processed, so Back does not repeat a lookup with a stale message

export async function searchPage(ctx) {
  const words = splitWords(ctx.query.q).slice(0, 60);
  const cats = (ctx.query.cats || '').split('.').filter((id) => C.byId(id));
  if (!words.length) { go('/words', { replace: true }); return null; }
  return words.length === 1 ? single(ctx, words[0], cats) : batch(ctx, words, cats);
}

const inCats = (e, cats) => !cats.length || cats.some((c) => e.cats?.includes(c));

function filterNote(cats) { return h('span.inline-tags', cats.map((id) => catTag(C.byId(id)))); }

async function single(ctx, word, cats) {
  const box = h('div.page.narrow');
  const have = E.findByWord(word);
  const hits = have.filter((e) => inCats(e, cats));
  const fresh = !handled.has(ctx.query.t);
  if (ctx.query.t) handled.add(ctx.query.t);

  if (hits.length === 1 && (have.length === 1 || cats.length)) { if (fresh) logSearch(word, 'found'); go(E.href(hits[0]).slice(1), { replace: true }); return null; }
  if (have.length) {
    if (fresh) logSearch(word, 'found');
    clear(box, h('h1', `\u201c${word}\u201d`),
      hits.length
        ? h('p.lead', cats.length ? ['Your saved meanings in ', filterNote(cats)] : 'Already in your dictionary, with these meanings:')
        : h('p.lead', 'This word is in your dictionary, but not in ', filterNote(cats), '. Here is what you have:'),
      h('div.rows', (hits.length ? hits : have).map((e) => entryRow(e))));
    return box;
  }

  const problem = wordProblem(word);
  if (problem) { clear(box, h('h1', `\u201c${word}\u201d`), h('p.lead', problem)); return box; }

  clear(box, h('h1', `\u201c${word}\u201d`), spinner('Looking it up'));
  E.addWord(word).then((r) => {
    logSearch(word, r.status);
    if (!ctx.alive()) { if (r.status === 'added') toast(`${r.word} added to your dictionary.`, 'good'); return; }
    if (r.status === 'none') return clear(box, notFound(word, r, ctx));
    if (r.status === 'added') toast(r.entries.length === 1 ? `${r.word} added to your dictionary.` : `${r.word} added with ${r.entries.length} meanings.`, 'good');
    if (r.note && r.basic) toast(`${r.note} These details come from the bundled dictionary. Open the word later to fetch the rest.`, 'warn', { ms: 9000 });
    if (r.entries.length === 1) return go(E.href(r.entries[0]).slice(1), { replace: true });
    const also = E.search({ q: word, cats }).filter((e) => !r.entries.some((x) => x.id === e.id)).slice(0, 8);
    clear(box, h('h1', r.word),
      h('p.lead', viaText(r), r.status === 'added' ? `Added ${r.entries.length} separate meanings to your dictionary.` : 'Already in your dictionary, with these meanings:'),
      h('div.rows', r.entries.map((e) => entryRow(E.get(e.id) || e))),
      r.more?.length ? moreMeanings(r.more) : null,
      also.length ? [h('h2', 'Also in your dictionary'), h('div.rows', also.map((e) => entryRow(e)))] : null);
    return null;
  }).catch((e) => {
    if (!ctx.alive()) return;
    clear(box, h('h1', `\u201c${word}\u201d`), h('p.lead', e.message), h('div.row', button('Try again', () => go('/search' + query({ q: word, cats, t: Date.now().toString(36) }), { replace: true }), { kind: 'primary', ico: 'refresh' })));
  });
  return box;
}

const viaText = (r) => (r.via && r.via.from.toLowerCase() !== r.word.toLowerCase() ? `\u201c${r.via.from}\u201d is ${formOf(r.via.kind)} of ${r.word}. ` : '');
export const formOf = (kind) => (kind === 'form' ? 'a form' : /^(alternative|archaic|obsolete|informal|eye dialect|attributive)/i.test(kind) ? `an ${kind}`.replace(/^an (?![aeio])/i, 'a ') : `the ${kind}`);

export function moreMeanings(drafts, onadded) {
  const box = h('section.more-meanings', h('h2', 'Rarer or historical meanings'), h('p.muted', 'These were not saved automatically.'));
  for (const d of drafts) {
    const row = h('div.offer', h('div', h('b', d.summary.label), h('span.pos', d.summary.pos.join(', ')), h('p', d.summary.def)), button('Add', async (ev) => {
      ev.currentTarget.disabled = true;
      const [e] = await E.saveDrafts([d]);
      row.lastChild.replaceWith(h('a.btn', { href: E.href(e) }, 'Open'));
      onadded?.(e);
    }));
    box.append(row);
  }
  return box;
}

function notFound(word, r, ctx) {
  return h('div', h('h1', `\u201c${word}\u201d`),
    h('p.lead', r.reached === false ? `${r.note} The bundled dictionary does not have this word either.` : 'No dictionary source has this word.'),
    r.suggestions?.length ? h('p.did-you-mean', 'Did you mean ', r.suggestions.map((w, i) => [i ? ', ' : '', h('a.word-link', { href: '#/search' + query({ q: w, t: Date.now().toString(36) + i }) }, w)]), '?') : null,
    h('div.row', r.reached === false ? button('Try again', () => go('/search' + query({ q: word, t: Date.now().toString(36) }), { replace: true }), { kind: 'primary', ico: 'refresh' }) : null,
      button('Add it by hand', () => addByHand(word), { ico: 'edit' })));
}

export async function addByHand(word = '') {
  const w = h('input', { type: 'text', value: word, required: true });
  const label = h('input', { type: 'text', placeholder: 'financial institution' });
  const def = h('textarea', { rows: 3 });
  let pos = 'noun';
  const id = await dialog({
    title: 'Add a word by hand',
    body: h('div.form', field('Word or phrase', w), field('Part of speech', select(['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'interjection', 'phrase', 'idiom'].map((x) => [x, x]), pos, (v) => { pos = v; })), field('Definition', def), field('Short label (optional)', label, 'Tells this meaning apart from others with the same spelling.')),
    actions: [{ label: 'Cancel' }, { label: 'Add word', kind: 'primary', run: async () => {
      const p = wordProblem(w.value);
      if (p) throw new Error(p);
      if (!def.value.trim()) throw new Error('Write a definition first.');
      const r = await E.addByHand({ word: w.value, label: label.value, pos, def: def.value.trim() });
      toast(r.status === 'exists' ? 'You already have that meaning.' : 'Word added.', r.status === 'exists' ? 'info' : 'good');
      return r.entries[0].id;
    } }],
  });
  if (id) go(`/word/${encodeURIComponent(id)}`);
}

// ---- several words ----------------------------------------------------------------------------------
function batch(ctx, words, cats) {
  const fresh = !handled.has(ctx.query.t);
  if (ctx.query.t) handled.add(ctx.query.t);
  const jobs = words.map((word) => ({ word, state: 'waiting', entries: [], msg: '' }));
  const bar = h('div');
  const head = h('p.lead');
  const listEl = h('div.batch');
  let stop = false;
  ctx.leave(() => { /* lookups already queued finish and are saved even if you leave */ });

  const drawJob = (j) => {
    const st = { waiting: ['clock', 'Waiting'], working: ['refresh', 'Looking it up'], added: ['check', j.entries.length > 1 ? `Added ${j.entries.length} meanings` : 'Added'], exists: ['book', 'Already saved'], none: ['x', 'Not found'], error: ['x', 'Failed'], invalid: ['x', 'Not a word'], stopped: ['x', 'Skipped'] }[j.state];
    const el = h('div.job.' + j.state, h('div.job-head', icon(st[0], 18), h('b', j.word), h('span', st[1])),
      j.msg ? h('p.muted', j.msg) : null,
      j.suggestions?.length ? h('p', 'Did you mean ', j.suggestions.slice(0, 3).map((w, i) => [i ? ', ' : '', wordLink(w)]), '?') : null,
      ['error', 'stopped'].includes(j.state) || (j.state === 'none' && j.offline) ? button('Try again', () => run(j)) : null,
      j.state === 'none' && !j.offline ? button('Add it by hand', () => addByHand(j.word)) : null,
      j.entries.length ? h('div.rows', j.entries.map((e) => entryRow(E.get(e.id) || e, { compact: true }))) : null);
    if (j.el) j.el.replaceWith(el); else listEl.append(el);
    j.el = el;
  };
  const drawHead = () => {
    const n = (s) => jobs.filter((j) => s.includes(j.state)).length;
    const left = n(['waiting', 'working']);
    const parts = [n(['added']) && `${n(['added'])} added`, n(['exists']) && `${n(['exists'])} already saved`, n(['none', 'error', 'invalid']) && `${n(['none', 'error', 'invalid'])} not added`, n(['stopped']) && `${n(['stopped'])} skipped`].filter(Boolean).join(', ');
    clear(bar, left ? [progressBar(jobs.length - left, jobs.length, 'Words looked up'), button('Stop', () => { stop = true; jobs.forEach((j) => { if (j.state === 'waiting') { j.state = 'stopped'; drawJob(j); } }); drawHead(); })] : null);
    head.textContent = left ? `Word ${Math.min(jobs.length - left + 1, jobs.length)} of ${jobs.length}. ${parts}` : `Finished. ${parts}.`;
  };
  async function run(j) {
    const bad = wordProblem(j.word);
    if (bad) { j.state = 'invalid'; j.msg = bad; drawJob(j); drawHead(); return; }
    j.state = 'working'; j.msg = ''; drawJob(j); drawHead();
    try {
      const r = await E.addWord(j.word);
      j.state = r.status; j.entries = r.entries; j.suggestions = r.suggestions; j.offline = r.reached === false;
      j.msg = [viaText({ ...r, word: r.word }), r.note && (r.basic || r.status === 'none') ? r.note + (r.basic ? ' Saved with the bundled details.' : '') : ''].join('');
      if (fresh) logSearch(j.word, r.status === 'exists' ? 'found' : r.status);
    } catch (e) { j.state = 'error'; j.msg = e.message; }
    drawJob(j); drawHead();
  }
  jobs.forEach(drawJob);
  drawHead();
  (async () => { for (const j of jobs) if (!stop && j.state === 'waiting') await run(j); })();
  const all = () => uniq(jobs.flatMap((j) => j.entries), (e) => e.id);
  return h('div.page.narrow', h('h1', { dataset: { title: plural(words.length, 'word') } }, plural(words.length, 'word')), head, bar, listEl,
    h('div.row', button('Study these words', () => { const ids = all().map((e) => e.id); if (!ids.length) return toast('Nothing was saved from this list yet.'); sessionStorage.setItem('av-pick', JSON.stringify(ids)); go('/study' + query({ source: 'selected' })); }, { ico: 'cards' })),
    cats.length ? h('p.muted', 'The category filter ', filterNote(cats), ' does not limit new words. Each one gets its own categories.') : null);
}
