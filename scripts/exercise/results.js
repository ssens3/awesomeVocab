// How quizzes went, over time: figures, a chart, and the list of all results.

import { h, clear, plural, fmtDate, debounce } from '../core/util.js';
import { emptyState, toast, iconButton } from '../core/ui.js';
import { columns } from '../stats/charts.js';
import * as S from './sets.js';

const mean = (l) => Math.round((100 * l.reduce((a, r) => a + r.right, 0)) / Math.max(1, l.reduce((a, r) => a + r.total, 0)));
const cell = (v, l) => h('div', h('dt', l), h('dd', v));

export function resultFigures(results) {
  const recent = results.slice(-5);
  return h('dl.figures', cell(results.length.toLocaleString('en'), results.length === 1 ? 'quiz taken' : 'quizzes taken'), cell(results.reduce((a, r) => a + r.total, 0).toLocaleString('en'), 'questions answered'),
    cell(`${mean(results)}%`, 'right, all quizzes'), results.length > 5 ? cell(`${mean(recent)}%`, 'right, last 5') : null, cell(`${Math.max(...results.map(S.percent))}%`, 'best score'));
}
/** One column for each quiz, oldest on the left. */
export function resultChart(results, { heading = 'h3', most = 20 } = {}) {
  const list = results.slice(-most);
  const day = (t) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short' });
  return columns({ title: 'Scores over time', note: results.length > most ? `Your last ${most} quizzes` : 'Every quiz, oldest first', unit: 'quiz', percent: true, heading, every: Math.max(1, Math.ceil(list.length / 5)),
    data: list.map((r) => ({ v: S.percent(r), label: day(r.t), full: `${r.name}, ${day(r.t)}`, tip: `${S.percent(r)}%: ${r.right} of ${r.total}` })) });
}

export function resultsPage(ctx) {
  const root = h('div.page.narrow');
  const id = ctx.query.set || '';
  const draw = () => {
    const list = S.allResults(id);
    const set = id && S.getSet(id);
    const name = set?.name || list.at(-1)?.name;
    clear(root, h('p.crumb', h('a', { href: '#/exercise/quiz' }, 'Exercise')), h('h1', id && name ? `Results: ${name}` : 'Quiz results'),
      !list.length ? emptyState('No results yet', 'Finish a quiz and its score appears here.', h('a.btn.primary', { href: '#/exercise/quiz' }, 'Choose a quiz')) : [
        resultFigures(list), list.length > 1 ? resultChart(list, { heading: 'h2' }) : null, h('h2', 'All attempts'),
        h('ul.plain.attempts', [...list].reverse().map((r) => h('li', h('a.attempt', { href: `#/exercise/result/${r.id}` }, h('b', `${S.percent(r)}%`), h('span', h('span', r.name), h('small', `${r.right} of ${plural(r.total, 'question')} right, ${S.clock(r.ms)}, ${fmtDate(r.t)}`))),
          iconButton('trash', `Delete the result of ${r.name} on ${fmtDate(r.t)}`, async () => { const { id: rid, ...data } = r; await S.removeResult(rid); toast('Result deleted.', 'info', { action: 'Undo', onaction: () => S.saveResult(data) }); })))),
        h('div.row', set ? h('a.btn', { href: '#/exercise/edit/' + id }, 'Edit this quiz') : null, id ? h('a.btn', { href: '#/exercise/results' }, 'Results of all quizzes') : null)]);
  };
  draw();
  ctx.on(['studyHistory', 'personal'], debounce(() => ctx.alive() && draw(), 60));
  return root;
}
