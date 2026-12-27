// Study: choose a deck, then go through the cards.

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

const picked = () => { try { return JSON.parse(sessionStorage.getItem('av-pick') || '[]'); } catch { return []; } };
let session = null; // survives going to a word page and back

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

export function studyPage(ctx) {
  if (!feature('flashcards')) return emptyState('Flashcards are turned off', 'Turn them on again in Settings. Your progress is still there.', h('a.btn.primary', { href: '#/settings' }, 'Open Settings'));
  const pre = ctx.query.source;
  if (pre && deckOf(pre)) return setup(ctx, pre);
  const root = h('div.page');
  const draw = () => {
    const due = F.dueEntries().length;
    const fresh = Math.min(F.newEntries().length, F.newAllowance());
    const d = decks();
    const counts = C.counts();
    clear(root, h('h1', 'Study'),
      session && session.i < session.items.length ? h('p.notice', `You are ${session.i} of ${session.items.length} cards into \u201c${session.name}\u201d. `, h('a', { href: '#/study/session' }, 'Continue')) : null,
      h('section.review-hero', h('div', h('h2', due || fresh ? `${plural(due, 'word')} to review` : E.all().length ? 'Nothing to review right now' : 'No words to study yet'),
        h('p', due || fresh ? `${fresh ? `Plus ${plural(fresh, 'new word')} for today. ` : ''}Answer honestly and each word comes back just before you would forget it.` : E.all().length ? `Next up: ${nextUp()}` : 'Look up a few words first. They turn into cards by themselves.')),
        due || fresh ? button('Start review', () => begin({ source: 'due', mode: 'srs' }), { kind: 'primary', ico: 'cards' }) : null),
      h('h2', 'Decks'),
      h('div.decks', ['all', 'favorites', 'difficult', ...(picked().length ? ['selected'] : [])].map((k) => deckLink(k, d[k].name, d[k].get().length)), feature('recommendations') ? h('a.deck', { href: '#/study?source=recommended' }, h('b', 'Recommended'), h('span', 'New words picked for you')) : null),
      feature('categories') ? [h('h2', 'By category'), h('div.decks', C.list().map((c) => h('a.deck.cat-deck', { href: '#/study' + query({ source: 'cat:' + c.id }) }, catTag(c), h('span', plural(counts.get(c.id) || 0, 'card')))))] : null);
  };
  draw();
  ctx.on(['entries', 'cards', 'categories', 'personal', 'settings'], () => ctx.alive() && draw());
  return root;
}
const deckLink = (k, name, n) => h('a.deck', { href: '#/study' + query({ source: k }) }, h('b', name), h('span', plural(n, 'card')));
function nextUp() { const c = E.all().map((e) => F.card(e.id)).filter(Boolean).sort((a, b) => a.due - b.due)[0]; return c ? F.cardStatus(c.id).text.replace('Next review in ', 'the first card is due in ') : `you have reached today\u2019s limit of ${plural(settings().study.newPerDay, 'new word')}. Change it below a deck or in Settings.`; }

function setup(ctx, source) {
  const deck = deckOf(source);
  const st = settings().study;
  const o = { mode: source === 'due' ? 'srs' : 'practice', order: st.order, direction: st.direction, limit: 0 };
  if (source === 'recommended') return recommendedSetup(ctx);
  const items = () => deck.get();
  const root = h('div.page.narrow');
  const chosen = new Set(items().map((e) => e.id));
  const start = h('div.row');
  const drawStart = () => clear(start, button(`Start with ${plural(o.limit ? Math.min(o.limit, chosen.size) : chosen.size, 'card')}`, () => {
    if (!chosen.size) return toast('Pick at least one word.');
    begin({ source, ...o, ids: [...chosen] });
  }, { kind: 'primary', ico: 'cards', disabled: !chosen.size }));
  drawStart();
  const list = items();
  clear(root, h('p.crumb', h('a', { href: '#/study' }, 'Study')), h('h1', deck.name), deck.cat ? h('p', catTag(deck.cat, { href: `#/category/${deck.cat.id}` })) : null,
    !list.length ? emptyState('This deck is empty', deck.cat ? 'Add words to this category first.' : source === 'favorites' ? 'Tap the star on a word to add it here.' : source === 'difficult' ? 'Tap the flag on a word to add it here.' : 'Look up some words first.', h('a.btn.primary', { href: '#/words' }, 'Open my words')) : [
      h('div.form.options',
        h('div.field', h('span.label', 'How to study'), segmented('How to study', [['srs', 'Spaced repetition'], ['practice', 'Free practice']], o.mode, (v) => { o.mode = v; hint.textContent = modeHint(v); })),
        h('div.field', h('span.label', 'Show first'), segmented('Show first', [['word', 'The word'], ['meaning', 'The meaning']], o.direction, (v) => { o.direction = v; update({ study: { ...settings().study, direction: v } }); })),
        field('Order', select([['random', 'Random'], ['az', 'A to Z'], ['new', 'Newest first'], ['weak', 'Weakest first']], o.order, (v) => { o.order = v; update({ study: { ...settings().study, order: v } }); })),
        field('Number of cards', select([[0, 'All'], [10, '10'], [20, '20'], [50, '50']], 0, (v) => { o.limit = +v; drawStart(); }))),
      h('p.muted', { id: 'mode-hint' }, modeHint(o.mode)), start,
      h('details.pick-cards', h('summary', 'Choose particular words'), h('div.row', button('All', () => { root.querySelectorAll('.pick-cards input').forEach((i) => { i.checked = true; }); list.forEach((e) => chosen.add(e.id)); drawStart(); }), button('None', () => { root.querySelectorAll('.pick-cards input').forEach((i) => { i.checked = false; }); chosen.clear(); drawStart(); })),
        h('div.pick-list', [...list].sort((a, b) => collator.compare(E.titleOf(a), E.titleOf(b))).map((e) => h('label', h('input', { type: 'checkbox', checked: true, onchange: (ev) => { if (ev.target.checked) chosen.add(e.id); else chosen.delete(e.id); drawStart(); } }), E.titleOf(e))))),
    ]);
  const hint = root.querySelector('#mode-hint') || h('p');
  return root;
}
const modeHint = (m) => (m === 'srs' ? 'You grade each answer, and FSRS decides when the word comes back.' : 'Flip through as often as you like. Results count in your statistics but do not change the review schedule.');

function recommendedSetup(ctx) {
  const root = h('div.page.narrow', h('p.crumb', h('a', { href: '#/study' }, 'Study')), h('h1', 'Recommended new words'));
  const body = h('div', spinner('Choosing words'));
  root.append(levelPicker(() => load()), body);
  async function load() {
    clear(body, spinner('Choosing words'));
    const list = await recommend(15);
    if (!ctx.alive()) return;
    clear(body, list.length ? [button(`Start with ${plural(list.length, 'card')}`, () => { session = { source: 'recommended', name: 'Recommended new words', mode: 'new', items: list, i: 0, results: [], direction: 'word' }; go('/study/session'); }, { kind: 'primary', ico: 'cards' }), h('ul.plain.rec-list', list.map((r) => h('li', h('b', r.w), h('span.muted', r.reason))))] : emptyState('No suggestions at these levels', 'Allow more levels, or look up a few more words so there is something to go on.'));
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

export function begin({ source, mode = 'srs', order = 'random', direction = settings().study.direction, limit = 0, ids }) {
  const deck = deckOf(source);
  let items = ids ? ids.map(E.get).filter(Boolean) : deck.get();
  if (!items.length) return toast('This deck is empty.');
  if (source !== 'due') {
    if (order === 'random') items = shuffle(items);
    else if (order === 'az') items = [...items].sort((a, b) => collator.compare(E.shown(a), E.shown(b)));
    else if (order === 'new') items = [...items].sort((a, b) => b.added - a.added);
    else if (order === 'weak') items = [...items].sort((a, b) => (F.card(a.id)?.stability ?? -1) - (F.card(b.id)?.stability ?? -1));
  }
  if (limit) items = items.slice(0, limit);
  session = { source, name: deck.name, mode, direction, items: items.map((e) => ({ id: e.id })), i: 0, results: [] };
  go('/study/session');
}

// ---- the session ------------------------------------------------------------------------------------------
export function sessionPage(ctx) {
  if (!session) { go('/study', { replace: true }); return null; }
  const s = session;
  const root = h('div.page.session');
  let shown = false;
  let busy = false;

  const entryAt = (i) => (s.mode === 'new' ? s.items[i] : E.get(s.items[i]?.id));
  function next() { s.i++; shown = false; draw(); }

  async function rate(value) {
    if (busy) return;
    const e = entryAt(s.i);
    busy = true;
    try {
      const undo = s.mode === 'srs' ? await F.answer(e, value) : await F.practice(e, value);
      const ok = s.mode === 'srs' ? value > 1 : value;
      s.results[s.i] = { ok, undo };
      // a forgotten card comes round again before the session ends
      if (!ok && s.mode === 'srs' && !s.items.slice(s.i + 1).some((x) => x.id === e.id)) {
        const again = { id: e.id, again: true };
        s.items.splice(Math.min(s.items.length, s.i + 6), 0, again);
        s.results[s.i].again = again;
      }
    } finally { busy = false; }
    next();
  }

  function draw() {
    while (s.mode !== 'new' && s.i < s.items.length && !entryAt(s.i)) s.items.splice(s.i, 1); // deleted meanwhile
    if (s.i >= s.items.length) return finish();
    const e = entryAt(s.i);
    const face = s.mode === 'new' ? newCard(e) : wordCard(e);
    clear(root,
      h('div.session-top', h('h1', s.name), h('span.muted', `Card ${s.i + 1} of ${s.items.length}`), iconButton('x', 'End session', () => finish(true))),
      progressBar(s.i, s.items.length, 'Session progress'),
      face, controls(e));
    root.querySelector('.flash')?.focus({ preventScroll: true });
    return null;
  }

  function wordCard(e) {
    const rev = s.direction === 'meaning';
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
  function flip() { shown = !shown; draw(); }
  function step(d) { const n = s.i + d; if (n < 0 || n >= s.items.length) return; s.i = n; shown = false; draw(); }

  function controls(e) {
    const nav = h('div.row.between.card-nav', button('Previous', () => step(-1), { ico: 'left', disabled: s.i === 0 }),
      s.results[s.i - 1] ? button('Undo last answer', undo, { kind: 'quiet' }) : null,
      button(s.mode === 'srs' ? 'Skip' : 'Next', () => (s.i + 1 < s.items.length ? step(1) : finish()), {}));
    if (s.mode === 'new') return h('div', h('div.answers.three', button('Add to my dictionary', async () => {
      if (busy) return; busy = true;
      try { const r = await E.addWord(e.w); s.results[s.i] = { ok: r.status !== 'none' }; toast(r.status === 'none' ? 'No source has this word right now.' : `${e.w} added.`, r.status === 'none' ? 'warn' : 'good'); } catch (x) { toast(x.message, 'error'); return; } finally { busy = false; }
      next();
    }, { kind: 'primary', ico: 'plus' }), button('Not for me', async () => { await exclude(e.w); s.results[s.i] = { ok: false }; next(); }), button('Maybe later', next)), nav);
    if (!shown) return h('div', h('div.answers', button('Show answer', flip, { kind: 'primary' })), nav);
    if (s.mode === 'practice') return h('div', h('div.answers.two', button('I did not know it', () => rate(false), { kind: 'bad' }), button('I knew it', () => rate(true), { kind: 'good' })), hardToggle(e), nav);
    const pv = F.preview(e.id);
    return h('div', h('div.answers.four', F.RATINGS.map(([v, l]) => h('button.btn.rate.r' + v, { type: 'button', onclick: () => rate(v) }, h('b', l), h('small', pv[v])))), hardToggle(e), nav);
  }
  const hardToggle = (e) => h('div.row.center', h('button.btn.quiet', { type: 'button', 'aria-pressed': String(!!E.personal(e.id).hard), onclick: async () => { await E.setPersonal(e.id, { hard: !E.personal(e.id).hard }); draw(); } }, icon('flag', 18), E.personal(e.id).hard ? 'Marked as difficult' : 'Mark as difficult'));
  async function undo() { const r = s.results[s.i - 1]; if (!r) return; await r.undo?.(); if (r.again) s.items = s.items.filter((x) => x !== r.again); s.results[s.i - 1] = null; s.i--; shown = false; draw(); }

  function finish(early) {
    const done = s.results.filter(Boolean);
    const ok = done.filter((r) => r.ok).length;
    const missed = s.mode === 'new' ? [] : [...new Set(s.items.filter((x, i) => s.results[i] && !s.results[i].ok).map((x) => x.id))].map(E.get).filter(Boolean);
    const { source, mode, direction } = s;
    session = null;
    if (early && !done.length) return go('/study');
    clear(root, h('h1', 'Session finished'),
      h('p.lead', s.mode === 'new' ? `You added ${plural(ok, 'word')}.` : `${ok} of ${plural(done.length, 'answer')} right.`),
      missed.length ? h('div', h('h2', 'Worth another look'), h('ul.plain.missed', missed.map((e) => h('li', h('a', { href: E.href(e) }, E.titleOf(e)), h('span.muted', ` ${e.def}`))))) : null,
      h('div.row', missed.length ? button('Practice these', () => begin({ source: 'all', mode: 'practice', ids: missed.map((e) => e.id), direction }), { kind: 'primary' }) : null,
        mode !== 'new' ? button('Same deck again', () => (source === 'due' && !F.queue().length ? toast('Nothing else is due today.') : begin({ source, mode, direction })), {}) : null,
        h('a.btn', { href: '#/study' }, 'Back to Study')));
    return null;
  }

  const keys = (ev) => {
    if (ev.target.closest?.('input,textarea,select,dialog') || ev.metaKey || ev.ctrlKey || !session) return;
    const onButton = ev.target.closest?.('button,a');
    if ((ev.key === ' ' || ev.key === 'Enter') && !onButton) { ev.preventDefault(); flip(); }
    else if (ev.key === 'ArrowRight') step(1);
    else if (ev.key === 'ArrowLeft') step(-1);
    else if (shown && s.mode === 'srs' && /^[1-4]$/.test(ev.key)) rate(+ev.key);
    else if (shown && s.mode === 'practice' && /^[12]$/.test(ev.key)) rate(ev.key === '2');
  };
  document.addEventListener('keydown', keys);
  ctx.leave(() => document.removeEventListener('keydown', keys));
  draw();
  return root;
}
