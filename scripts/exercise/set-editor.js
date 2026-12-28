// Create or edit a set, for flashcards or for a quiz.

import { h, clear, plural, debounce } from '../core/util.js';
import { button, field, segmented, toast, catTag, emptyState, icon } from '../core/ui.js';
import { go } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { feature } from '../settings/settings.js';
import * as S from './sets.js';
import { defaults, normal, MAX_QUESTIONS } from './types.js';
import { typePicker, moreOptions, problem } from './options.js';
import { offNotice } from './exercise-page.js';
import { beginSet, pickedIds } from '../flashcards/study-page.js';
import { startQuiz } from './quiz-page.js';

export function setEditorPage(ctx) {
  if (!feature('flashcards')) return offNotice();
  const old = ctx.params.id ? S.getSet(ctx.params.id) : null;
  if (ctx.params.id && !old) return emptyState('This set does not exist', 'It may have been deleted on another device.', h('a.btn.primary', { href: '#/exercise' }, 'Back to Exercise'));
  const mode = old?.mode || (ctx.query.mode === 'quiz' ? 'quiz' : 'flash');
  const quiz = mode === 'quiz';
  const o = old || start(mode, ctx.query);
  const chosen = new Set(o.ids);
  const home = quiz ? '/exercise/quiz' : '/exercise';
  const words = () => S.entriesOf({ ...o, ids: [...chosen] });

  // ---- name: follows the categories until you write your own ----
  let named = !!old || !!o.name;
  const name = h('input', { type: 'text', value: o.name, maxLength: 80, placeholder: quiz ? 'For example: Emotions quiz' : 'For example: Words for my essay', oninput: () => { named = !!name.value.trim(); } });
  const suggest = () => { if (!named) name.value = o.source === 'cat' ? o.cats.map((c) => C.byId(c)?.name).filter(Boolean).slice(0, 3).join(', ') : { all: 'Whole dictionary', favorites: 'Favorites', difficult: 'Difficult words', words: '' }[o.source]; };

  // ---- words ----
  const source = h('div.words-from');
  const size = h('p.muted', { role: 'status' });
  const changed = debounce(() => ctx.alive() && types.refresh(), 250);
  const drawSize = () => { const n = words().length; size.textContent = n ? `${plural(n, 'word')} in this set` : o.source === 'cat' ? 'Choose at least one category.' : o.source === 'words' ? 'Choose at least one word.' : 'No words here yet.'; count.hint(); more.retotal(); changed(); };
  function drawSource() {
    if (o.source === 'cat') {
      const n = C.counts();
      const cats = C.list();
      clear(source, cats.length ? h('div.cat-filter', { role: 'group', 'aria-label': 'Categories' }, cats.map((c) => catTag(c, { pressed: o.cats.includes(c.id), count: n.get(c.id) || 0, onclick: () => { o.cats = o.cats.includes(c.id) ? o.cats.filter((x) => x !== c.id) : [...o.cats, c.id]; suggest(); drawSource(); source.querySelector(`[data-cat="${CSS.escape(c.id)}"]`)?.focus(); drawSize(); } }))) : h('p.muted', 'You have no categories yet.'), h('small.hint', 'Words you add to these categories later join the set by themselves.'));
    } else if (o.source === 'words') clear(source, wordPicker());
    else clear(source, h('small.hint', { all: 'All your words, including the ones you add later.', favorites: 'Every word marked with a star.', difficult: 'Every word marked as difficult.' }[o.source]));
  }
  function wordPicker() {
    const q = h('input', { type: 'search', placeholder: 'Find a word', 'aria-label': 'Find a word', oninput: debounce(() => draw(), 100) });
    const only = h('input', { type: 'checkbox', onchange: () => draw() });
    const box = h('div.pick-list', { role: 'group', 'aria-label': 'Words' });
    const all = button('Select all shown', () => { rows.forEach((e) => chosen.add(e.id)); draw(); drawSize(); }, { kind: 'quiet' });
    const none = button('Clear', () => { chosen.clear(); draw(); drawSize(); }, { kind: 'quiet' });
    let rows = [];
    const draw = () => {
      rows = E.search({ q: q.value }).filter((e) => !only.checked || chosen.has(e.id));
      const shown = rows.slice(0, 300);
      clear(box, shown.length ? shown.map((e) => h('label', h('input', { type: 'checkbox', checked: chosen.has(e.id), onchange: (ev) => { if (ev.target.checked) chosen.add(e.id); else chosen.delete(e.id); drawSize(); } }), h('span', h('b', E.titleOf(e)), h('small.muted', ` ${e.def}`)))) : h('p.muted.pick-none', E.all().length ? 'No word matches.' : 'Your dictionary is empty.'),
        rows.length > shown.length ? h('p.muted.pick-none', `${(rows.length - shown.length).toLocaleString('en')} more. Search to find them.`) : null);
    };
    draw();
    return h('div.word-picker', h('div.toolbar', h('div.search-inline', icon('search', 18), q), h('label.check', only, 'Only chosen'), all, none), box);
  }

  // ---- number ----
  const count = (() => {
    const input = h('input', { type: 'number', min: 1, max: MAX_QUESTIONS, inputMode: 'numeric', value: o.count || 10, oninput: () => { o.count = Math.min(MAX_QUESTIONS, Math.max(1, Math.round(+input.value) || 1)); hint(); more.retotal(); }, onblur: () => { if (!input.disabled) input.value = o.count; } });
    const note = h('small.hint');
    const hint = () => { const n = words().length; note.textContent = !quiz && !o.count ? '' : n && o.count > n && !(o.types.length > 1) ? `The set has ${plural(n, 'word')}, so there will be ${plural(n, quiz ? 'question' : 'card')} at most.` : `Between 1 and ${MAX_QUESTIONS}.${n && o.count > n ? ` With ${plural(n, 'word')} some come up more than once, each time in another type.` : ''}`; };
    if (quiz) return { el: h('div.count-field', field('Number of questions', input), note), hint };
    const every = h('input', { type: 'checkbox', checked: !o.count, onchange: () => { o.count = every.checked ? 0 : Math.min(MAX_QUESTIONS, Math.max(1, +input.value || 10)); input.disabled = every.checked; hint(); more.retotal(); } });
    input.disabled = !o.count;
    return { el: h('div.field.count-field', h('span.label', 'Number of cards'), h('label.check', every, 'One card for every word'), h('label.check', 'or ', input, ' cards'), note), hint };
  })();

  const more = moreOptions(o, { size: () => o.count || words().length, onchange: () => {}, open: o.mix === 'percent' });
  const types = typePicker(o, words, () => { more.refresh(); count.hint(); });
  const error = h('p.form-error', { role: 'alert' });

  const SOURCES = [...(feature('categories') ? [['cat', 'Categories']] : []), ['words', 'Particular words'], ['all', 'Whole dictionary'], ['favorites', 'Favorites'], ['difficult', 'Difficult']];
  if (!SOURCES.some(([k]) => k === o.source)) o.source = 'words';
  suggest(); drawSource(); drawSize();

  async function save() {
    const bad = !name.value.trim() ? [name, 'Give the set a name.'] : !words().length && o.source === 'cat' && !o.cats.length ? [source.querySelector('button'), 'Choose at least one category.'] : o.source === 'words' && !chosen.size ? [source.querySelector('input'), 'Choose at least one word.'] : problem(o) ? [null, problem(o)] : null;
    if (bad) { error.textContent = bad[1]; if (o.mix === 'percent' && !bad[0]) more.el.open = true; (bad[0] || error).focus?.(); return null; }
    error.textContent = '';
    const id = await S.saveSet({ ...o, id: old?.id || '', name: name.value.trim(), ids: o.source === 'words' ? [...chosen].filter(E.get) : [], cats: o.source === 'cat' ? o.cats : [] });
    return S.getSet(id);
  }
  const done = async () => { const s = await save(); if (s) { toast(old ? 'Changes saved.' : `\u201c${s.name}\u201d created.`, 'good'); go(home); } };
  const play = async () => { const s = await save(); if (!s) return; if (!S.entriesOf(s).length) { toast('Saved. The set has no words yet.'); go(home); return; } if (quiz) startQuiz(s, { set: s.id, name: s.name }); else beginSet(s); };

  return h('div.page.narrow.set-editor', { dataset: { mode } }, h('p.crumb', h('a', { href: '#' + home }, 'Exercise')), h('h1', old ? 'Edit set' : quiz ? 'New quiz' : 'New flashcard set'),
    h('section.panel', field('Name', name), h('div.field', h('span.label', 'Words'), segmented('Where the words come from', SOURCES, o.source, (v) => { o.source = v; suggest(); drawSource(); drawSize(); }), source, size)),
    h('section.panel', count.el, types.el,
      quiz ? null : h('div.field', h('span.label', 'How to study'), segmented('How to study', [['practice', 'Free practice'], ['srs', 'Spaced repetition']], o.plan, (v) => { o.plan = v; }), h('small.hint', 'With spaced repetition you grade each answer and it decides when the word comes back.')), more.el),
    error, h('div.row', button('Save and start', play, { kind: 'primary', ico: quiz ? 'quiz' : 'cards' }), button('Save', done), h('a.btn.quiet', { href: '#' + home }, 'Cancel')));
}

/** A new set, filled in from where the person came: a category, a deck, or words they had selected. */
function start(mode, q) {
  const o = defaults(mode);
  const src = q.source || '';
  if (src.startsWith('cat:') && C.byId(src.slice(4))) o.cats = [src.slice(4)];
  else if (src === 'selected') { o.source = 'words'; o.ids = pickedIds(); } else if (['all', 'favorites', 'difficult'].includes(src)) o.source = src;
  else if (!E.all().some((e) => e.cats?.length)) o.source = 'all';
  if (q.types) o.types = q.types.split('.');
  return { ...normal({ ...o, count: o.count }, mode) };
}
