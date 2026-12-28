// Results of a lookup. New words are saved here; each word of a list succeeds or fails on its own.

import { h, clear, readQuery, wordProblem, plural, uniq } from '../core/util.js';
import { icon, button, spinner, progressBar, catTag, toast } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { entryRow } from '../entries/entry-list.js';
import { createButton, createCustom } from '../entries/custom-form.js';
import { lookup } from '../dictionary/lookup.js';
import { existing } from '../dictionary/wiktionary.js';
import { logSearch } from '../stats/history.js';
import { wordLink } from './search-bar.js';
import * as quota from '../quota/quota.js';
import { limitNotice } from '../quota/meter.js';
import { feature } from '../settings/settings.js';
import { wordParts } from '../morphology/blocks.js';
import { analyzeWord } from '../morphology/collection.js';

const handled = new Set(); // addresses already processed, so Back does not repeat a lookup with a stale message

export async function searchPage(ctx) {
  const { words: all, whole, likely } = readQuery(ctx.query.q);
  const words = all.slice(0, 60);
  const cats = (ctx.query.cats || '').split('.').filter((id) => C.byId(id));
  if (!words.length) { go('/words', { replace: true }); return null; }
  if (words.length === 1) return single(ctx, words[0], cats);
  if (ctx.query.as === 'list' || !whole) return batch(ctx, words, cats, whole);
  if (ctx.query.as === 'phrase' || E.findByWord(whole).length) return single(ctx, whole, cats, true);
  return listOrPhrase(ctx, words, whole, likely, cats);
}

/** "easy come, easy go" or a list of two idioms? A phrase some dictionary knows wins; anything else is a list. */
function listOrPhrase(ctx, words, whole, likely, cats) {
  const box = h('div', h('div.page.narrow', h('h1', `\u201c${whole}\u201d`), spinner('Checking whether this is one phrase')));
  (async () => {
    let known = false;
    if (!wordProblem(whole)) { try { known = likely ? (await lookup(whole)).status !== 'none' : (await existing([whole, whole.toLowerCase()])).length > 0; } catch { /* treat it as a list */ } }
    if (!ctx.alive()) return;
    const node = known ? await single(ctx, whole, cats, true) : batch(ctx, words, cats, likely ? whole : '');
    if (node && ctx.alive()) clear(box, node);
  })();
  return box;
}
const asPhrase = (whole) => '/search' + query({ q: whole, as: 'phrase', t: Date.now().toString(36) });
const asList = (whole) => '/search' + query({ q: whole, as: 'list', t: Date.now().toString(36) });

const inCats = (e, cats) => !cats.length || cats.some((c) => e.cats?.includes(c));

function filterNote(cats) { return h('span.inline-tags', cats.map((id) => catTag(C.byId(id)))); }

async function single(ctx, word, cats, commas = false) {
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
      h('div.rows', (hits.length ? hits : have).map((e) => entryRow(e))), h('div.row', createButton(word)));
    return box;
  }
  const close = ctx.query.anyway ? [] : E.closeMatches(word);
  if (close.length) {
    if (fresh) logSearch(word, 'found');
    clear(box, h('h1', `\u201c${word}\u201d`), h('p.lead', close.length === 1 ? 'You have this expression already, in slightly different words:' : 'You have very similar expressions already:'),
      h('div.rows', close.map((e) => entryRow(e))),
      h('div.row', button('Look it up separately', () => go('/search' + query({ q: word, as: commas ? 'phrase' : '', anyway: 1, t: Date.now().toString(36) })), { ico: 'search' }), createButton(word)));
    return box;
  }

  const problem = wordProblem(word);
  if (problem) { clear(box, h('h1', `\u201c${word}\u201d`), h('p.lead', problem)); return box; }

  clear(box, h('h1', `\u201c${word}\u201d`), spinner('Looking it up'));
  E.addWord(word).then((r) => {
    logSearch(word, r.status);
    if (!ctx.alive()) { if (r.status === 'added') toast(`${r.word} added to your dictionary.${quota.usedNote()}`, 'good'); return; }
    if (r.status === 'none') return clear(box, notFound(word, r, commas));
    if (r.status === 'added') toast((r.entries.length === 1 ? `${r.word} added to your dictionary.` : `${r.word} added with ${r.entries.length} meanings.`) + quota.usedNote(), 'good');
    if (r.note && r.basic) toast(`${r.note} These details come from the bundled dictionary. Open the word later to fetch the rest.`, 'warn', { ms: 9000 });
    if (r.entries.length === 1) return go(E.href(r.entries[0]).slice(1), { replace: true });
    const also = E.search({ q: word, cats }).filter((e) => !r.entries.some((x) => x.id === e.id)).slice(0, 8);
    clear(box, h('h1', r.word),
      h('p.lead', viaText(r), r.status === 'added' ? `Added ${r.entries.length} separate meanings to your dictionary.` : 'Already in your dictionary, with these meanings:'),
      h('div.rows', r.entries.map((e) => entryRow(E.get(e.id) || e))),
      r.more?.length ? moreMeanings(r.more) : null,
      h('p.muted.own-hint', 'Missing the meaning you want? ', h('button.link', { type: 'button', onclick: () => createCustom(r.word) }, 'Create custom entry')),
      also.length ? [h('h2', 'Also in your dictionary'), h('div.rows', also.map((e) => entryRow(e)))] : null);
    return null;
  }).catch((e) => {
    if (!ctx.alive()) { if (quota.isLimit(e)) toast(`${word} was not added. ${e.message}`, 'warn', { ms: 9000 }); return; }
    if (quota.isLimit(e)) { logSearch(e.found?.word || word, 'limit'); clear(box, notAdded(word, e)); return; }
    clear(box, h('h1', `\u201c${word}\u201d`), h('p.lead', e.message), h('div.row', button('Try again', () => go('/search' + query({ q: word, cats, t: Date.now().toString(36) }), { replace: true }), { kind: 'primary', ico: 'refresh' })));
  });
  return box;
}

const viaText = (r) => (r.via?.kind === 'listed' ? `Dictionaries list \u201c${r.via.from}\u201d as \u201c${r.word}\u201d. ` : r.via && r.via.from.toLowerCase() !== r.word.toLowerCase() ? `\u201c${r.via.from}\u201d is ${formOf(r.via.kind)} of ${r.word}. ` : '');
export const formOf = (kind) => (kind === 'form' ? 'a form' : /^(alternative|archaic|obsolete|informal|eye dialect|attributive)/i.test(kind) ? `an ${kind}`.replace(/^an (?![aeio])/i, 'a ') : `the ${kind}`);

export function moreMeanings(drafts, onadded) {
  const box = h('section.more-meanings', h('h2', 'Rarer or historical meanings'), h('p.muted', 'These were not saved automatically.'));
  for (const d of drafts) {
    const row = h('div.offer', h('div', h('b', d.summary.label), h('span.pos', d.summary.pos.join(', ')), h('p', d.summary.def)), button('Add', async (ev) => {
      ev.currentTarget.disabled = true;
      let e;
      try { [e] = await E.saveDrafts([d]); } catch (err) { toast(err.message, 'error', { ms: 9000 }); row.lastChild.disabled = false; return; }
      row.lastChild.replaceWith(h('a.btn', { href: E.href(e) }, 'Open'));
      onadded?.(e);
    }));
    box.append(row);
  }
  return box;
}

/** The day is full: show what the word means, without saving it. */
function notAdded(word, e) {
  const r = e.found;
  return [h('h1', r?.word || word), limitNotice(`${r?.word || word} was not added to your dictionary. ${e.message}`),
    r ? h('section.more-meanings', h('h2', r.groups.length === 1 ? 'What it means' : 'What it can mean'), r.groups.map((d) => h('div.offer', h('div', h('b', d.summary.label), h('span.pos', d.summary.pos.join(', ')), h('p', d.summary.def))))) : null,
    r && feature('formation') && !/\s/.test(r.word) ? h('section.more-meanings', h('h2', 'Word formation'), wordParts(() => analyzeWord(r.word))) : null];
}

function notFound(word, r, commas) {
  const what = word.includes(' ') ? 'phrase' : 'word';
  return h('div.not-found', h('h1', `\u201c${word}\u201d`),
    h('p.lead', r.reached === false ? `${r.note} The bundled dictionary does not have this ${what} either.` : `No dictionary source has this ${what}. You can still save it with your own meaning.`),
    r.suggestions?.length ? h('p.did-you-mean', 'Did you mean ', r.suggestions.map((w, i) => [i ? ', ' : '', h('a.word-link', { href: '#/search' + query({ q: w, t: Date.now().toString(36) + i }) }, w)]), '?') : null,
    h('div.row', r.reached === false ? button('Try again', () => go('/search' + query({ q: word, as: commas ? 'phrase' : '', t: Date.now().toString(36) }), { replace: true }), { kind: 'primary', ico: 'refresh' }) : null,
      createButton(word, r.reached === false ? {} : { kind: 'primary' })),
    commas ? h('p', h('a', { href: '#' + asList(word) }, 'Look up the parts as a list of words')) : null);
}

// ---- several words ----------------------------------------------------------------------------------
function batch(ctx, words, cats, whole = '') {
  const fresh = !handled.has(ctx.query.t);
  if (ctx.query.t) handled.add(ctx.query.t);
  const jobs = words.map((word) => ({ word, state: 'waiting', entries: [], msg: '' }));
  const bar = h('div');
  const head = h('p.lead');
  const notice = h('div');
  const listEl = h('div.batch');
  let stop = false;
  ctx.leave(() => { /* lookups already queued finish and are saved even if you leave */ });

  const drawJob = (j) => {
    const st = { waiting: ['clock', 'Waiting'], working: ['refresh', 'Looking it up'], added: ['check', j.entries.length > 1 ? `Added ${j.entries.length} meanings` : 'Added'], exists: ['book', 'Already saved'], none: ['x', 'Not found'], error: ['x', 'Failed'], invalid: ['x', 'Not a word'], limit: ['clock', 'Over the daily limit'], stopped: ['x', 'Skipped'] }[j.state];
    const el = h('div.job.' + j.state, h('div.job-head', icon(st[0], 18), h('b', j.word), h('span', st[1])),
      j.msg ? h('p.muted', j.msg) : null,
      j.suggestions?.length ? h('p', 'Did you mean ', j.suggestions.slice(0, 3).map((w, i) => [i ? ', ' : '', wordLink(w)]), '?') : null,
      ['error', 'stopped'].includes(j.state) || (j.state === 'none' && j.offline) ? button('Try again', () => run(j)) : null,
      j.state === 'none' && !j.offline ? createButton(j.word) : null,
      j.entries.length ? h('div.rows', j.entries.map((e) => entryRow(E.get(e.id) || e, { compact: true }))) : null);
    if (j.el) j.el.replaceWith(el); else listEl.append(el);
    j.el = el;
  };
  const drawHead = () => {
    const n = (s) => jobs.filter((j) => s.includes(j.state)).length;
    const left = n(['waiting', 'working']);
    const parts = [n(['added']) && `${n(['added'])} added`, n(['exists']) && `${n(['exists'])} already saved`, n(['none', 'error', 'invalid']) && `${n(['none', 'error', 'invalid'])} not added`, n(['limit']) && `${n(['limit'])} over the daily limit`, n(['stopped']) && `${n(['stopped'])} skipped`].filter(Boolean).join(', ');
    clear(bar, left ? [progressBar(jobs.length - left, jobs.length, 'Words looked up'), button('Stop', () => { stop = true; jobs.forEach((j) => { if (j.state === 'waiting') { j.state = 'stopped'; drawJob(j); } }); drawHead(); })] : null);
    clear(notice, n(['limit']) ? limitNotice() : null);
    head.textContent = left ? `Word ${Math.min(jobs.length - left + 1, jobs.length)} of ${jobs.length}. ${parts}` : `Finished. ${parts}.`;
  };
  async function run(j) {
    const bad = wordProblem(j.word);
    if (bad) { j.state = 'invalid'; j.msg = bad; drawJob(j); drawHead(); return; }
    if (quota.isFull() && !E.findByWord(j.word).length) { j.state = 'limit'; j.msg = ''; drawJob(j); drawHead(); return; } // no need to look it up
    j.state = 'working'; j.msg = ''; drawJob(j); drawHead();
    try {
      const r = await E.addWord(j.word);
      j.state = r.status; j.entries = r.entries; j.suggestions = r.suggestions; j.offline = r.reached === false;
      j.msg = [viaText({ ...r, word: r.word }), r.note && (r.basic || r.status === 'none') ? r.note + (r.basic ? ' Saved with the bundled details.' : '') : ''].join('');
      if (fresh) logSearch(j.word, r.status === 'exists' ? 'found' : r.status);
    } catch (e) { if (quota.isLimit(e)) { j.state = 'limit'; j.msg = ''; if (fresh) logSearch(e.found?.word || j.word, 'limit'); } else { j.state = 'error'; j.msg = e.message; } }
    drawJob(j); drawHead();
  }
  jobs.forEach(drawJob);
  drawHead();
  (async () => { for (const j of jobs) if (!stop && j.state === 'waiting') await run(j); })();
  const title = plural(words.length, words.some((w) => w.includes(' ')) ? 'expression' : 'word');
  const all = () => uniq(jobs.flatMap((j) => j.entries), (e) => e.id);
  return h('div.page.narrow', h('h1', { dataset: { title: title } }, title), head, notice, bar, listEl,
    h('div.row', button('Study these words', () => { const ids = all().map((e) => e.id); if (!ids.length) return toast('Nothing was saved from this list yet.'); sessionStorage.setItem('av-pick', JSON.stringify(ids)); go('/exercise' + query({ source: 'selected' })); }, { ico: 'cards' })),
    whole ? h('p.muted', 'Did you mean one phrase? ', h('a', { href: '#' + asPhrase(whole) }, `Look up \u201c${whole}\u201d as a whole`), '.') : null,
    cats.length ? h('p.muted', 'The category filter ', filterNote(cats), ' does not limit new words. Each one gets its own categories.') : null);
}
