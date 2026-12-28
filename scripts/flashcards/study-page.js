// Flashcards: the built-in decks, the options before a session, and the session itself.
// The Exercise page (exercise/exercise-page.js) puts them next to your own sets and the quizzes.

import { h, clear, plural, shuffle, collator } from '../core/util.js';
import { icon, button, iconButton, segmented, select, toast, emptyState, spinner, progressBar, catTag, field } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import * as F from './scheduler.js';
import { recommend, exclude, targetLevels } from './recommend.js';
import { settings, update, feature, dialect } from '../settings/settings.js';
import { headword, levelBadge } from '../entries/entry-list.js';
import { LEVELS } from '../dictionary/lexicon.js';
import { speak, recordingFor, playRecording } from '../dictionary/audio.js';
import { getDict } from '../core/store.js';
import { build, sorted } from '../exercise/build.js';
import { questionView, explanation } from '../exercise/question-view.js';
import { typePicker, moreOptions, problem } from '../exercise/options.js';
import { normal } from '../exercise/types.js';
import * as S from '../exercise/sets.js';
import { offNotice } from '../exercise/exercise-page.js';

export const pickedIds = () => { try { return JSON.parse(sessionStorage.getItem('av-pick') || '[]'); } catch { return []; } };
const picked = pickedIds;
let session = null; // survives going to a word page and back

/** The card options used last. Older versions stored only which side comes first; that choice is carried over. */
export function cardOptions() {
  const st = settings().study;
  return normal({ choices: 4, ...st.cards, types: st.cards?.types?.length ? st.cards.types : [st.direction === 'meaning' ? 'recall' : 'show'], order: st.order }, 'flash');
}
function rememberOptions(o) {
  const { types, mix, pct, choices, pairs, blank, clue } = o;
  return update({ study: { ...settings().study, order: o.order, direction: types.includes('show') || !types.includes('recall') ? 'word' : 'meaning', cards: { types, mix, pct, choices, pairs, blank, clue } } });
}

export function decks() {
  const all = E.all();
  return {
    due: { name: 'Due for review', get: F.queue, text: () => { const d = F.dueEntries().length, n = Math.min(F.newEntries().length, F.newAllowance()); return `${plural(d, 'word')} due, ${n} new`; } },
    all: { name: 'Whole dictionary', get: () => all },
    favorites: { name: 'Favorites', get: () => all.filter((e) => E.personal(e.id).fav) },
    difficult: { name: 'Marked as difficult', get: () => all.filter((e) => E.personal(e.id).hard) },
    selected: { name: 'Selected words', get: () => picked().map(E.get).filter(Boolean) },
    recommended: { name: 'Recommended new words' },
  };
}
const deckOf = (source) => { if (source?.startsWith('cat:')) { const c = C.byId(source.slice(4)); return c && { name: c.name, get: () => C.entriesIn(c.id), cat: c }; } return decks()[source]; };

/** The options page of a deck: #/exercise?source=... */
export function deckPage(ctx) {
  if (!feature('flashcards')) return offNotice();
  return setup(ctx, ctx.query.source);
}
export const isDeck = (source) => !!(source && deckOf(source));

export function resumeNotice() {
  return session && session.i < session.items.length ? h('p.notice', `You are ${session.i} of ${session.items.length} cards into \u201c${session.name}\u201d. `, h('a', { href: '#/exercise/session' }, 'Continue')) : null;
}
export function reviewHero() {
  const due = F.dueEntries().length;
  const fresh = Math.min(F.newEntries().length, F.newAllowance());
  return h('section.review-hero', h('div', h('h2', due || fresh ? `${plural(due, 'word')} to review` : E.all().length ? 'Nothing to review right now' : 'No words to study yet'),
    h('p', due || fresh ? `${fresh ? `Plus ${plural(fresh, 'new word')} for today. ` : ''}Answer honestly and each word comes back just before you would forget it.` : E.all().length ? `Next up: ${nextUp()}` : 'Look up a few words first. They turn into cards by themselves.')),
  due || fresh ? h('div.row', button('Start review', () => begin({ source: 'due', mode: 'srs' }), { kind: 'primary', ico: 'cards' }), h('a.btn', { href: '#/exercise?source=due' }, 'Card types')) : null);
}
/** Decks that need no set-up. They always hold the words that match right now. */
export function builtInDecks() {
  const d = decks();
  const counts = C.counts();
  return h('section', h('h2', 'Ready-made decks'),
    h('div.decks', ['all', 'favorites', 'difficult', ...(picked().length ? ['selected'] : [])].map((k) => deckLink(k, d[k].name, d[k].get().length)), feature('recommendations') ? h('a.deck', { href: '#/exercise?source=recommended' }, h('b', 'Recommended'), h('span', 'New words picked for you')) : null),
    feature('categories') ? [h('h3', 'By category'), h('div.decks', C.list().map((c) => h('a.deck.cat-deck', { href: '#/exercise' + query({ source: 'cat:' + c.id }) }, catTag(c), h('span', plural(counts.get(c.id) || 0, 'card')))))] : null);
}
const deckLink = (k, name, n) => h('a.deck', { href: '#/exercise' + query({ source: k }) }, h('b', name), h('span', plural(n, 'card')));
function nextUp() { const c = E.all().map((e) => F.card(e.id)).filter(Boolean).sort((a, b) => a.due - b.due)[0]; return c ? F.cardStatus(c.id).text.replace('Next review in ', 'the first card is due in ') : `you have reached today\u2019s limit of ${plural(settings().study.newPerDay, 'new word')}. Change it below a deck or in Settings.`; }

function setup(ctx, source) {
  if (source === 'recommended') return recommendedSetup(ctx);
  const deck = deckOf(source);
  const due = source === 'due';
  const o = { ...cardOptions(), plan: due ? 'srs' : 'practice', limit: 0 };
  const root = h('div.page.narrow');
  const list = deck.get();
  const chosen = new Set(list.map((e) => e.id));
  const start = h('div.row');
  const hint = h('p.muted', { id: 'mode-hint' }, modeHint(o.plan));
  const amount = () => (o.limit ? Math.min(o.limit, chosen.size) : chosen.size);
  const drawStart = () => clear(start, button(o.types.includes('match') ? `Start with ${plural(amount(), 'word')}` : `Start with ${plural(amount(), 'card')}`, async () => {
    if (!chosen.size) return toast('Pick at least one word.');
    const bad = problem(o);
    if (bad) { more.el.open = true; return toast(bad, 'warn'); }
    await rememberOptions(o);
    return begin({ source, mode: o.plan, order: o.order, limit: o.limit, ids: [...chosen] });
  }, { kind: 'primary', ico: 'cards', disabled: !chosen.size }), due ? null : [button('Save as a set', () => toSet('flash'), { ico: 'plus' }), button('Make a quiz', () => toSet('quiz'), { ico: 'quiz' })]);
  // a part of a deck becomes a set of particular words, a whole deck stays linked to its category
  const toSet = (mode) => { const part = chosen.size < list.length; if (part) sessionStorage.setItem('av-pick', JSON.stringify([...chosen])); go('/exercise/new' + query({ mode, source: part ? 'selected' : source, ...(mode === 'flash' ? { types: o.types } : {}) })); };
  const more = moreOptions(o, { size: amount, order: false, open: false, onchange: () => rememberSoon() });
  const types = typePicker(o, () => list.filter((e) => chosen.has(e.id)), () => { more.refresh(); drawStart(); rememberSoon(); });
  const rememberSoon = () => { if (!problem(o)) rememberOptions(o); };
  drawStart();
  clear(root, h('p.crumb', h('a', { href: '#/exercise' }, 'Exercise')), h('h1', deck.name), deck.cat ? h('p', catTag(deck.cat, { href: `#/category/${deck.cat.id}` })) : null,
    !list.length ? (due ? emptyState('Nothing to review right now', 'Words appear here when they are due.', h('a.btn.primary', { href: '#/exercise' }, 'Back to Exercise')) : emptyState('This deck is empty', deck.cat ? 'Add words to this category first.' : source === 'favorites' ? 'Tap the star on a word to add it here.' : source === 'difficult' ? 'Tap the flag on a word to add it here.' : 'Look up some words first.', h('a.btn.primary', { href: '#/words' }, 'Open my words'))) : [
      due ? h('p.lead', deck.text()) : h('div.form.options',
        h('div.field', h('span.label', 'How to study'), segmented('How to study', [['srs', 'Spaced repetition'], ['practice', 'Free practice']], o.plan, (v) => { o.plan = v; hint.textContent = modeHint(v); })),
        field('Order', select([['random', 'Random'], ['az', 'A to Z'], ['new', 'Newest first'], ['weak', 'Weakest first']], o.order, (v) => { o.order = v; rememberSoon(); })),
        field('Number of words', select([[0, 'All'], [10, '10'], [20, '20'], [50, '50']], 0, (v) => { o.limit = +v; drawStart(); more.retotal(); }))),
      due ? null : hint, h('section.panel', types.el, more.el), start,
      due ? null : h('details.pick-cards', h('summary', 'Choose particular words'), h('div.row', button('All', () => { root.querySelectorAll('.pick-cards .pick-list input').forEach((i) => { i.checked = true; }); list.forEach((e) => chosen.add(e.id)); drawStart(); types.refresh(); }), button('None', () => { root.querySelectorAll('.pick-cards .pick-list input').forEach((i) => { i.checked = false; }); chosen.clear(); drawStart(); types.refresh(); })),
        h('div.pick-list', [...list].sort((a, b) => collator.compare(E.titleOf(a), E.titleOf(b))).map((e) => h('label', h('input', { type: 'checkbox', checked: true, onchange: (ev) => { if (ev.target.checked) chosen.add(e.id); else chosen.delete(e.id); drawStart(); types.refresh(); } }), E.titleOf(e))))),
    ]);
  return root;
}
const modeHint = (m) => (m === 'srs' ? 'You grade each answer, and FSRS decides when the word comes back.' : 'Flip through as often as you like. Results count in your statistics but do not change the review schedule.');

function recommendedSetup(ctx) {
  const root = h('div.page.narrow', h('p.crumb', h('a', { href: '#/exercise' }, 'Exercise')), h('h1', 'Recommended new words'));
  const body = h('div', spinner('Choosing words'));
  root.append(levelPicker(() => load()), body);
  async function load() {
    clear(body, spinner('Choosing words'));
    const list = await recommend(15);
    if (!ctx.alive()) return;
    clear(body, list.length ? [button(`Start with ${plural(list.length, 'card')}`, () => { session = { source: 'recommended', name: 'Recommended new words', mode: 'new', items: list, i: 0, results: [] }; go('/exercise/session'); }, { kind: 'primary', ico: 'cards' }), h('ul.plain.rec-list', list.map((r) => h('li', h('b', r.w), h('span.muted', r.reason))))] : emptyState('No suggestions at these levels', 'Allow more levels, or look up a few more words so there is something to go on.'));
  }
  load();
  return root;
}
export function levelPicker(onchange) {
  const box = h('fieldset.level-picker', h('legend', 'Levels to suggest'));
  const draw = () => {
    const { levels, auto } = targetLevels();
    clear(box, h('legend', 'Levels to suggest'), LEVELS.slice(1).map((l, i) => h('button.lv', { type: 'button', 'aria-pressed': String(levels.has(i + 1)), onclick: async () => {
      const s = new Set(targetLevels().levels);
      if (s.has(i + 1)) s.delete(i + 1); else s.add(i + 1);
      await update({ rec: { ...settings().rec, levels: [...s].sort() } }); draw(); onchange?.();
    } }, l)), auto ? h('span.muted', 'Chosen from your dictionary') : h('button.link', { type: 'button', onclick: async () => { await update({ rec: { ...settings().rec, levels: [] } }); draw(); onchange?.(); } }, 'Choose for me'));
  };
  draw();
  return box;
}

/** Study a deck. A review keeps the order in which words are due, and every word gets a card. */
export async function begin({ source, mode = 'srs', order = 'random', limit = 0, ids, cards }) {
  const deck = deckOf(source);
  let words = ids ? ids.map(E.get).filter(Boolean) : deck.get();
  if (!words.length) return toast('This deck is empty.');
  const due = source === 'due';
  if (limit) words = sorted(words, order).slice(0, limit);
  const cfg = { ...cardOptions(), ...cards, order, count: 0 };
  return open(cfg, words, { keep: due, mode, name: deck.name, again: () => (due && !F.queue().length ? toast('Nothing else is due today.') : begin({ source, mode, order, limit, cards, ids: due ? undefined : ids })) });
}
/** Study one of your own sets. */
export function beginSet(s) {
  return open(s, S.entriesOf(s), { mode: s.plan, name: s.name, again: () => beginSet(S.getSet(s.id) || s) });
}
async function open(cfg, words, { keep = false, ...rest }) {
  const simple = cfg.types.every((t) => t === 'show' || t === 'recall');
  const wait = simple ? null : toast('Preparing the cards\u2026', 'info', { ms: 60000 });
  let r;
  try { r = await build(cfg, words, { keep }); } finally { wait?.remove(); }
  if (!r.items.length) return toast('This set has no words with a meaning yet.');
  session = { ...rest, cfg, items: r.items, notes: r.notes, i: 0, results: [] };
  return go('/exercise/session');
}

// ---- the session ------------------------------------------------------------------------------------------
export function sessionPage(ctx) {
  if (!session) { go('/exercise', { replace: true }); return null; }
  const s = session;
  const root = h('div.page.session');
  let shown = false;   // the answer is visible
  let checked = null;  // { a, r } once an answer was given and checked
  let view = null;     // the question on a card that asks one
  let busy = false;

  const entryAt = (i) => (s.mode === 'new' ? s.items[i] : E.get(s.items[i]?.id));
  const alive = (i) => entryAt(i) && (s.items[i].ids || []).every(E.get);
  const reset = () => { shown = false; checked = null; view = null; };
  function next() { s.i++; reset(); draw(); }
  const srs = () => s.mode === 'srs';

  /** value: a grade from 1 to 4 with spaced repetition, true or false in free practice */
  async function rate(value) {
    if (busy) return;
    const item = s.items[s.i];
    const e = entryAt(s.i);
    busy = true;
    try {
      const ok = srs() ? value > 1 : value;
      const words = item.ids ? item.ids.map((id, k) => ({ entry: E.get(id), ok: value === 'pairs' ? checked.r.rows[k] : ok, ...(srs() && value !== 'pairs' ? { rating: value } : {}) })) : null;
      const undo = words ? await F.answerAll(words, srs()) : srs() ? await F.answer(e, value) : await F.practice(e, value);
      const missed = words ? words.filter((w) => !w.ok).map((w) => w.entry.id) : ok ? [] : [e.id];
      s.results[s.i] = { ok: !missed.length, undo, missed };
      // a forgotten card comes round again before the session ends, one from a matching card as a plain card
      if (srs()) {
        const back = missed.filter((id) => !s.items.slice(s.i + 1).some((x) => x.id === id && !x.ids)).map((id) => (words ? { id, type: 'show', again: true } : { ...item, again: true, ...(item.q?.options ? { q: { ...item.q, options: shuffle(item.q.options) } } : {}) }));
        s.items.splice(Math.min(s.items.length, s.i + 6), 0, ...back);
        s.results[s.i].again = back;
      }
    } finally { busy = false; }
    next();
  }

  function draw() {
    while (s.mode !== 'new' && s.i < s.items.length && !alive(s.i)) s.items.splice(s.i, 1); // deleted meanwhile
    if (s.i >= s.items.length) return finish();
    const e = entryAt(s.i);
    const face = s.mode === 'new' ? newCard(e) : s.items[s.i].q ? questionCard(e, s.items[s.i].q) : wordCard(e);
    clear(root,
      h('div.session-top', h('h1', s.name), h('span.muted', `Card ${s.i + 1} of ${s.items.length}`), iconButton('x', 'End session', () => finish(true))),
      progressBar(s.i, s.items.length, 'Session progress'),
      s.i === 0 && s.notes?.length ? h('details.notice.q-notes', h('summary', 'About this session'), s.notes.map((n) => h('p', n))) : null,
      face, controls(e));
    (view && !shown && view.answer && s.items[s.i].q.form === 'text' ? view.el.querySelector('input') : root.querySelector('.flash'))?.focus({ preventScroll: true });
    if (shown && s.items[s.i].q) root.querySelector('.answers')?.scrollIntoView({ block: 'nearest' });
    return null;
  }

  /** A card that asks something: a gap, a choice, or pairs. It can be checked, or simply turned over. */
  function questionCard(e, q) {
    const p = E.personal(e.id);
    const old = view?.q === q ? view.answer() : checked?.a;
    view = Object.assign(questionView(q, { answer: old, clue: s.cfg.clue, onenter: check }), { q });
    const r = shown ? view.settle({ reveal: !checked }) : null;
    return h('div.flash.q-card' + (shown ? '.shown' : ''), { tabIndex: -1, role: 'group', 'aria-label': shown ? 'Card, answer shown' : 'Card' },
      h('div.card-corner', levelBadge(e), q.form === 'match' ? null : stateTag(e)), view.el,
      h('div.q-status', { role: 'status' }, shown ? [checked ? h('p.verdict', { class: r.ok ? 'good' : 'bad' }, icon(r.ok ? 'check' : 'x', 22), h('b', r.ok ? 'Correct' : 'Not correct'), !r.ok && r.rows ? ` ${r.rows.filter(Boolean).length} of ${r.rows.length} pairs are right.` : !r.ok && q.form === 'many' ? ' All right answers and no wrong one are needed.' : '') : null, explanation(q, checked ? r : {}), p.notes && q.form !== 'match' ? h('p.card-note', p.notes) : null] : null));
  }
  function check() {
    const q = s.items[s.i]?.q;
    if (!q || shown || q.form === 'think') return;
    if (!view.ready()) { clear(root.querySelector('.q-status'), h('p.form-error', view.missing)); view.focus(); return; }
    checked = { a: view.answer(), r: view.settle() };
    shown = true;
    draw();
  }

  function wordCard(e) {
    const rev = s.items[s.i].type === 'recall';
    const ipa = feature('ipa') && (dialect() === 'uk' ? e.ipaUk || e.ipaUs : e.ipaUs || e.ipaUk);
    const p = E.personal(e.id);
    const audio = () => feature('audio') && iconButton('voice', 'Hear the word', async (ev) => { ev.stopPropagation(); const d = await getDict(e.id); const r = recordingFor(d, dialect()); if (r) playRecording(r, E.shown(e), dialect()); else speak(E.shown(e), dialect()); });
    const wordSide = [h('p.card-word' + (E.shown(e).length > 26 ? '.long' : ''), headword(e)), ipa ? h('p.ipa', ipa) : null, h('p.pos', e.pos.join(', ')), h('div.row.center', audio())];
    const meanSide = [h('p.card-label', e.label), h('p.card-def', p.def || e.def), p.def ? h('p.muted', e.def) : null];
    const card = h('div.flash' + (shown ? '.shown' : ''), { tabIndex: 0, role: 'group', 'aria-label': shown ? 'Card, answer shown' : 'Card. Press Space to show the answer', onclick: (ev) => { if (!ev.target.closest('a,button')) flip(); } },
      h('div.flash-face', h('div.card-corner', levelBadge(e), stateTag(e)), rev ? meanSide : wordSide),
      shown ? h('div.flash-answer', rev ? wordSide : meanSide, exampleLine(e), p.notes ? h('p.card-note', p.notes) : null, feature('categories') ? h('div.tags.center', C.forEntry(e).map((c) => catTag(c))) : null,
        h('p', h('a', { href: E.href(e) }, 'Open the full entry'))) : h('p.flip-hint', 'Tap the card or press Space to see the answer'));
    return card;
  }
  const stateTag = (e) => (s.mode === 'srs' ? h('span.muted', s.items[s.i].again ? 'Again' : F.stateName(F.card(e.id))) : null);
  function exampleLine(e) {
    const el = h('p.card-example');
    getDict(e.id).then((d) => { const x = E.personal(e.id).examples?.[0] || d?.parts.flatMap((p) => p.senses.flatMap((z) => z.ex || [])).find((q) => q.k === 'example' && q.t.length < 180)?.t; if (x) el.textContent = x; });
    return el;
  }
  function newCard(r) {
    return h('div.flash' + (shown ? '.shown' : ''), { tabIndex: 0, role: 'group', 'aria-label': shown ? 'Card, meaning shown' : 'Card. Press Space to show the meaning', onclick: (ev) => { if (!ev.target.closest('a,button')) flip(); } },
      h('div.flash-face', h('div.card-corner', h('span.level' + (r.estimated ? '.est' : ''), LEVELS[r.level], r.estimated ? h('small', 'est.') : null)), h('p.card-word', r.w), h('p.pos', r.pos), h('p.muted', r.reason)),
      shown ? h('div.flash-answer', h('p.card-def', r.gloss), r.ex ? h('p.card-example', r.ex) : null, h('p', h('a', { href: '#/search' + query({ q: r.w }) }, 'Look it up and open the full entry'))) : h('p.flip-hint', 'Tap the card or press Space to see the meaning'));
  }
  function flip() { if (shown) { checked = null; view = null; } shown = !shown; draw(); }
  function step(d) { const n = s.i + d; if (n < 0 || n >= s.items.length) return; s.i = n; reset(); draw(); }

  function controls(e) {
    const nav = h('div.row.between.card-nav', button('Previous', () => step(-1), { ico: 'left', disabled: s.i === 0 }),
      s.results[s.i - 1] ? button('Undo last answer', undo, { kind: 'quiet' }) : null,
      button(s.mode === 'srs' ? 'Skip' : 'Next', () => (s.i + 1 < s.items.length ? step(1) : finish()), {}));
    if (s.mode === 'new') return h('div', h('div.answers.three', button('Add to my dictionary', async () => {
      if (busy) return; busy = true;
      try { const r = await E.addWord(e.w); s.results[s.i] = { ok: r.status !== 'none' }; toast(r.status === 'none' ? 'No source has this word right now.' : `${e.w} added.`, r.status === 'none' ? 'warn' : 'good'); } catch (x) { toast(x.message, 'error'); return; } finally { busy = false; }
      next();
    }, { kind: 'primary', ico: 'plus' }), button('Not for me', async () => { await exclude(e.w); s.results[s.i] = { ok: false }; next(); }), button('Maybe later', next)), nav);
    const q = s.items[s.i].q;
    if (!shown && q && q.form !== 'think') return h('div', h('div.answers.two', button('Check answer', check, { kind: 'primary' }), button('Show answer', flip)), nav);
    if (!shown) return h('div', h('div.answers', button('Show answer', flip, { kind: 'primary' })), nav);
    if (q?.form === 'match' && checked) return h('div', h('div.answers', button(s.i + 1 < s.items.length ? 'Next card' : 'Finish', () => rate('pairs'), { kind: 'primary' })), h('p.muted.center-text', s.mode === 'srs' ? 'Right pairs count as \u201cGood\u201d, wrong ones as \u201cAgain\u201d.' : 'Every word is recorded with its own result.'), nav);
    if (q?.form === 'match' && s.mode === 'practice') return h('div', h('div.answers.two', button('I did not know them', () => rate(false), { kind: 'bad' }), button('I knew them all', () => rate(true), { kind: 'good' })), nav);
    if (q?.form === 'match') return h('div', h('div.answers.four', F.RATINGS.map(([v, l]) => h('button.btn.rate.r' + v, { type: 'button', onclick: () => rate(v) }, h('b', l)))), nav);
    if (s.mode === 'practice') return h('div', h('div.answers.two', button('I did not know it', () => rate(false), { kind: 'bad' }), button('I knew it', () => rate(true), { kind: 'good' })), hardToggle(e), nav);
    const pv = F.preview(e.id);
    return h('div', h('div.answers.four', F.RATINGS.map(([v, l]) => h('button.btn.rate.r' + v, { type: 'button', onclick: () => rate(v) }, h('b', l), h('small', pv[v])))), hardToggle(e), nav);
  }
  const hardToggle = (e) => h('div.row.center', h('button.btn.quiet', { type: 'button', 'aria-pressed': String(!!E.personal(e.id).hard), onclick: async () => { await E.setPersonal(e.id, { hard: !E.personal(e.id).hard }); draw(); } }, icon('flag', 18), E.personal(e.id).hard ? 'Marked as difficult' : 'Mark as difficult'));
  async function undo() { const r = s.results[s.i - 1]; if (!r) return; await r.undo?.(); if (r.again?.length) s.items = s.items.filter((x) => !r.again.includes(x)); s.results[s.i - 1] = null; s.i--; reset(); draw(); }

  function finish(early) {
    const done = s.results.filter(Boolean);
    const ok = done.filter((r) => r.ok).length;
    const missed = s.mode === 'new' ? [] : [...new Set(done.flatMap((r) => r.missed || []))].map(E.get).filter(Boolean);
    session = null;
    if (early && !done.length) return go('/exercise');
    clear(root, h('h1', 'Session finished'),
      h('p.lead', s.mode === 'new' ? `You added ${plural(ok, 'word')}.` : `${ok} of ${plural(done.length, 'answer')} right.`),
      missed.length ? h('div', h('h2', 'Worth another look'), h('ul.plain.missed', missed.map((e) => h('li', h('a', { href: E.href(e) }, E.titleOf(e)), h('span.muted', ` ${e.def}`))))) : null,
      h('div.row', missed.length ? button('Practice these', () => begin({ source: 'all', mode: 'practice', ids: missed.map((e) => e.id), cards: { ...s.cfg, count: 0 } }), { kind: 'primary' }) : null,
        s.again ? button(s.cfg && 'cats' in s.cfg && s.cfg.name ? 'Same set again' : 'Same deck again', s.again, {}) : null,
        h('a.btn', { href: '#/exercise' }, 'Back to Exercise')));
    return null;
  }

  const keys = (ev) => {
    if (ev.target.closest?.('input[type=text],input[type=search],textarea,select,dialog') || ev.metaKey || ev.ctrlKey || !session) return;
    const onButton = ev.target.closest?.('button,a');
    const asks = !shown && s.items[s.i]?.q && s.items[s.i].q.form !== 'think';
    if (asks) { // number keys choose, Enter checks; Space and the arrows belong to the answers
      const boxes = root.querySelectorAll('.opt input');
      if (+ev.key >= 1 && +ev.key <= boxes.length) { boxes[+ev.key - 1].click(); boxes[+ev.key - 1].focus({ preventScroll: true }); } else if (ev.key === 'Enter' && !onButton) { ev.preventDefault(); check(); } else if (!ev.target.closest?.('input') && ev.key === 'ArrowRight') step(1); else if (!ev.target.closest?.('input') && ev.key === 'ArrowLeft') step(-1);
      return;
    }
    if (ev.target.closest?.('input')) return;
    if ((ev.key === ' ' || ev.key === 'Enter') && !onButton) { ev.preventDefault(); if (!s.items[s.i]?.q || !shown) flip(); }
    else if (ev.key === 'ArrowRight') step(1);
    else if (ev.key === 'ArrowLeft') step(-1);
    else if (shown && checked && s.items[s.i].ids) return;
    else if (shown && s.mode === 'srs' && /^[1-4]$/.test(ev.key)) rate(+ev.key);
    else if (shown && s.mode === 'practice' && /^[12]$/.test(ev.key)) rate(ev.key === '2');
  };
  document.addEventListener('keydown', keys);
  ctx.leave(() => document.removeEventListener('keydown', keys));
  draw();
  return root;
}
