// Exercise: two modes side by side. Flashcards are for learning, quizzes for testing. Both have sets.

import { h, clear, plural, debounce, ago, uniq } from '../core/util.js';
import { icon, button, toast, emptyState, catTag, menuButton } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { reviewHero, resumeNotice, builtInDecks, beginSet } from '../flashcards/study-page.js';
import { feature } from '../settings/settings.js';
import * as S from './sets.js';
import { TYPES, defaults } from './types.js';
import { startQuiz, running } from './quiz-page.js';
import { resultFigures, resultChart } from './results.js';

export const offNotice = () => emptyState('Exercise is turned off', 'Turn it on again in Settings. Your sets and your progress are still there.', h('a.btn.primary', { href: '#/settings' }, 'Open Settings'));

/** The two modes as large tabs. Each has its own color, used again in its sessions. */
export function modeTabs(mode) {
  const tab = (m, href, ic, name, text) => h('a.mode-tab.for-' + m, { href, 'aria-current': m === mode ? 'page' : null }, icon(ic, 26), h('span', h('b', name), h('small', text)));
  return h('nav.mode-tabs', { 'aria-label': 'Exercise modes' },
    tab('flash', '#/exercise', 'cards', 'Flashcards', 'Learn: look, recall, check yourself'),
    tab('quiz', '#/exercise/quiz', 'quiz', 'Quiz', 'Test yourself: every answer is scored'));
}

export function wordsLine(s) {
  const n = S.entriesOf(s).length;
  if (s.source === 'cat' && feature('categories')) { const cats = s.cats.map(C.byId).filter(Boolean); return h('div.tags', cats.slice(0, 3).map((c) => catTag(c)), cats.length > 3 ? h('span.muted', `and ${cats.length - 3} more`) : null, cats.length ? null : h('span.muted', 'Its category was deleted'), h('span.muted', plural(n, 'word'))); }
  return h('p.muted', `${S.sourceName(s)}, ${plural(n, 'word')}`);
}
const typesLine = (s) => { const names = s.types.map((t) => TYPES[t].name); return names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', '); };

function setCard(s) {
  const quiz = s.mode === 'quiz';
  const n = S.entriesOf(s).length;
  const results = quiz ? S.allResults(s.id) : [];
  const last = results.at(-1);
  const start = () => (n ? (quiz ? startQuiz(s, { set: s.id, name: s.name }) : beginSet(s)) : toast('This set has no words yet. Edit it to add some.'));
  return h('article.set-card.for-' + s.mode, { dataset: { id: s.id } },
    h('div.set-head', h('h3', s.name), menuButton(`More for ${s.name}`, () => [
      { label: 'Edit', ico: 'edit', run: () => go('/exercise/edit/' + s.id) },
      { label: 'Duplicate', ico: 'copy', run: async () => { await S.duplicateSet(s.id); toast(`\u201c${s.name}\u201d duplicated.`, 'good'); } },
      quiz && results.length && { label: 'Results', ico: 'chart', run: () => go('/exercise/results' + query({ set: s.id })) },
      { label: quiz ? 'Copy to Flashcards' : 'Copy to Quiz', ico: quiz ? 'cards' : 'quiz', run: async () => { const mode = quiz ? 'flash' : 'quiz'; const id = await S.saveSet({ ...S.converted(s, mode), id: '', created: 0 }); go('/exercise/edit/' + id); toast(`Copied. Check the question types and save.`, 'good'); } },
      { label: 'Delete', ico: 'trash', danger: true, run: () => remove(s) },
    ])),
    wordsLine(s), h('p.set-types', `${s.count ? plural(s.count, quiz ? 'question' : 'card') : 'One card for each word'}: ${typesLine(s)}`),
    quiz ? h('p.muted', last ? [`Last score ${S.percent(last)}%, ${ago(last.t)}. `, results.length > 1 ? `Best ${Math.max(...results.map(S.percent))}%.` : ''] : 'Not taken yet') : null,
    button(quiz ? 'Start quiz' : 'Start', start, { ico: quiz ? 'quiz' : 'cards', 'aria-label': `${quiz ? 'Start quiz' : 'Start'}: ${s.name}` }));
}
function remove(s) {
  // no question first: the message that follows can bring the set back
  S.removeSet(s.id);
  toast(`\u201c${s.name}\u201d deleted.${s.mode === 'quiz' && S.allResults(s.id).length ? ' Its results are kept.' : ''}`, 'info', { action: 'Undo', ms: 10000, onaction: () => S.saveSet(s) });
}

function setsSection(mode) {
  const sets = S.allSets(mode);
  const quiz = mode === 'quiz';
  const create = (kind = '') => h('a.btn' + kind, { href: '#/exercise/new' + query({ mode }) }, icon('plus', 18), quiz ? 'New quiz' : 'New set');
  return h('section', h('div.dash-head', h('h2', quiz ? 'My quizzes' : 'My sets'), sets.length ? create('.primary') : null),
    sets.length ? h('div.set-grid', sets.map(setCard)) : h('div.empty', h('h3', quiz ? 'No quizzes yet' : 'No sets yet'), h('p', quiz ? 'Choose a category or particular words, decide what is asked, and take the quiz as often as you like.' : 'A set keeps its words and card types together, so you can start it with one tap.'), h('div.row', create('.primary'))));
}

export function exercisePage(ctx) {
  if (!feature('flashcards')) return offNotice();
  const root = h('div.page.exercise');
  const draw = () => clear(root, h('h1', 'Exercise'), modeTabs('flash'), resumeNotice(), reviewHero(), setsSection('flash'), builtInDecks());
  draw();
  ctx.on(['entries', 'cards', 'categories', 'personal', 'settings'], debounce(() => ctx.alive() && !document.querySelector('.menu:popover-open') && draw(), 60));
  return root;
}

export function quizHomePage(ctx) {
  if (!feature('flashcards')) return offNotice();
  const root = h('div.page.exercise');
  const draw = () => {
    const all = E.all();
    const words = uniq(all, (e) => e.key).length;
    const results = S.allResults();
    const now = running();
    clear(root, h('h1', { dataset: { title: 'Quiz' } }, 'Exercise'), modeTabs('quiz'),
      now ? h('p.notice', `You are at question ${now.at} of ${now.of} of \u201c${now.name}\u201d. `, h('a', { href: '#/exercise/run' }, 'Continue')) : null,
      all.length ? h('section.review-hero.for-quiz', h('div', h('h2', 'Quick quiz'), h('p', `Ten mixed questions from your ${plural(words, 'word')}. Nothing to set up.`)),
        button('Start quick quiz', () => startQuiz({ ...defaults('quiz'), source: 'all', types: ['meaning', 'word', 'blank', 'multi', 'use'], mix: 'random' }, { name: 'Quick quiz' }), { kind: 'primary', ico: 'quiz' }))
        : h('section.review-hero.for-quiz', h('div', h('h2', 'No words to ask about yet'), h('p', 'Look up a few words first. Questions are made from the meanings you have saved.'))),
      setsSection('quiz'),
      results.length ? h('section', h('div.dash-head', h('h2', 'Results'), h('a', { href: '#/exercise/results' }, 'All results')), resultFigures(results), results.length > 1 ? resultChart(results) : null) : null);
  };
  draw();
  ctx.on(['entries', 'studyHistory', 'categories', 'personal', 'settings'], debounce(() => ctx.alive() && !document.querySelector('.menu:popover-open') && draw(), 60));
  return root;
}
