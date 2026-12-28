// Taking a quiz: one question at a time, checked at once, scored at the end.
// A quiz never changes the review schedule. Its answers count in your statistics.

import { h, clear, plural, uniq } from '../core/util.js';
import { icon, button, iconButton, progressBar, emptyState, toast, confirm } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import { feature } from '../settings/settings.js';
import { logAll } from '../stats/history.js';
import { bars } from '../stats/charts.js';
import { build } from './build.js';
import { perWord } from './grading.js';
import { questionView, explanation } from './question-view.js';
import { TYPES, normal } from './types.js';
import * as S from './sets.js';
import { resultChart } from './results.js';
import { offNotice } from './exercise-page.js';

// ---- the quiz under way: kept in this tab, so a reload or a look at a word page does not lose it ----------------
let run = null;
const KEY = 'av-quiz';
const keep = () => { try { if (run) sessionStorage.setItem(KEY, JSON.stringify({ ...run, ns: store.currentNamespace() })); else sessionStorage.removeItem(KEY); } catch { /* it still works until the page is reloaded */ } };
function current() {
  if (run && run.ns !== store.currentNamespace()) run = null;
  if (run) return run;
  try { const r = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (r?.items?.length && r.ns === store.currentNamespace()) run = r; } catch { run = null; }
  return run;
}
export const running = () => { const r = current(); return r && { name: r.name, at: Math.min(r.i + 1, r.items.length), of: r.items.length }; };

/** Make the questions and open the quiz. */
export async function startQuiz(cfg, { set = '', name = 'Quiz' } = {}) {
  cfg = normal(cfg, 'quiz');
  const old = current();
  if (old && old.answers.length && !await confirm('Leave the other quiz?', `You are at question ${old.i + 1} of ${old.items.length} of \u201c${old.name}\u201d. Its answers so far will not be scored.`, 'Start the new one')) return;
  const words = S.entriesOf(cfg);
  if (!words.length) return void toast('There are no words to ask about.');
  const wait = toast('Preparing the questions\u2026', 'info', { ms: 60000 });
  let r;
  try { r = await build(cfg, words); } finally { wait.remove(); }
  if (!r.items.length) return void toast(words.length < 3 ? 'There are too few words with a meaning for these question types. Add words or choose other types.' : 'These words do not have enough information for the chosen question types.', 'warn', { ms: 9000 });
  run = { ns: store.currentNamespace(), set, name, cfg: { ...cfg, name: '' }, items: r.items.map((x) => x.q), notes: r.notes, i: 0, answers: [], ms: 0 };
  keep();
  go('/exercise/run');
}

export function runPage(ctx) {
  if (!feature('flashcards')) return offNotice();
  const s = current();
  if (!s) { go('/exercise/quiz', { replace: true }); return null; }
  const root = h('div.page.session.quiz-run');
  const status = h('div.q-status', { role: 'status' });
  let view = null, saving = false;
  let showActions = null;
  let logged = Promise.resolve(); // the answers on their way into the history

  // only time with the quiz in view counts
  let since = performance.now();
  const tick = () => { if (since) s.ms += performance.now() - since; since = document.visibilityState === 'visible' ? performance.now() : 0; };
  const onVisible = () => { tick(); keep(); };
  document.addEventListener('visibilitychange', onVisible);
  ctx.leave(() => { document.removeEventListener('visibilitychange', onVisible); document.removeEventListener('keydown', keys); if (run === s) { tick(); keep(); } });

  function draw() {
    const q = s.items[s.i];
    const given = s.answers[s.i];                      // set when coming back to a question already checked
    status.replaceChildren();
    view = questionView(q, { answer: given?.a, clue: s.cfg.clue, onenter: () => check() });
    const act = h('div.q-actions');
    clear(root,
      h('div.session-top', h('h1', s.name), h('span.muted', { 'aria-label': `Question ${s.i + 1} of ${s.items.length}` }, `${s.i + 1}/${s.items.length}`), iconButton('x', 'End quiz', end)),
      progressBar(s.i + (given ? 1 : 0), s.items.length, 'Quiz progress'),
      s.i === 0 && !given && s.notes.length ? h('details.notice.q-notes', h('summary', 'About this quiz'), s.notes.map((n) => h('p', n))) : null,
      h('div.sheet', view.el, status), act);
    const actions = (r) => clear(act, r ? button(s.i + 1 < s.items.length ? 'Next question' : 'See the results', next, { kind: 'primary', class: 'next' }) : [button('Check answer', () => check(), { kind: 'primary' }), button('I do not know', () => check(true), {})]);
    if (given) { view.settle({ reveal: given.gave }); feedback(q, given.r); actions(given.r); root.querySelector('.next').focus({ preventScroll: true }); } else { actions(null); if (q.form === 'text') { const f = () => view.focus(); if (root.isConnected) f(); else setTimeout(f); } }
    showActions = actions;
    scrollTo(0, 0);
  }
  function feedback(q, r) {
    const score = r.rows ? ` ${r.rows.filter(Boolean).length} of ${r.rows.length} pairs are right.` : '';
    clear(status, h('div.q-result', { class: r.ok ? 'good' : 'bad' }, h('p.verdict', icon(r.ok ? 'check' : 'x', 22), h('b', r.ok ? 'Correct' : 'Not correct'), !r.ok && q.form === 'many' ? h('span', ' All right answers and no wrong one are needed.') : !r.ok && score ? h('span', score) : null), explanation(q, r)));
  }
  function check(gaveUp = false) {
    if (s.answers[s.i]) return;
    const q = s.items[s.i];
    if (!gaveUp && !view.ready()) { clear(status, h('p.form-error', view.missing)); view.focus(); return; }
    const a = gaveUp ? {} : view.answer();
    const r = view.settle({ reveal: gaveUp }); // giving up drops what was half entered
    s.answers[s.i] = { a, r, gave: gaveUp };
    keep();
    feedback(q, r);
    showActions(r);
    root.querySelector('.progress i').style.width = `${(100 * (s.i + 1)) / s.items.length}%`;
    root.querySelector('.progress').setAttribute('aria-valuenow', s.i + 1);
    const on = root.querySelector('.next');
    on.focus({ preventScroll: true });
    on.parentElement.scrollIntoView({ block: 'nearest' }); // the verdict must not stay below the edge of the screen
    // the history is written behind the scenes, one answer after the other, so nobody has to wait for it
    const t = Date.now();
    const list = perWord(q, r).filter((x) => x.id).map((x, i) => ({ t: t + i, id: x.id, w: E.get(x.id)?.word || x.w, m: 'quiz', ok: x.ok }));
    logged = logged.then(() => logAll(list)).catch((e) => toast(`This answer could not be saved: ${e.message}`, 'error'));
  }
  function next() { if (s.i + 1 >= s.items.length) return void finish(); s.i++; keep(); draw(); root.querySelector('.q-ask')?.scrollIntoView({ block: 'nearest' }); }

  async function end() {
    const n = s.answers.filter(Boolean).length;
    if (!n) { run = null; keep(); return go('/exercise/quiz'); }
    if (n < s.items.length && !await confirm('End the quiz now?', `You have answered ${n} of ${s.items.length}. Only those count toward the score.`, 'End and see the results')) return;
    finish();
  }
  async function finish() {
    if (saving) return;
    saving = true;
    tick();
    await logged;
    const done = s.items.map((q, i) => ({ q, ...s.answers[i] })).filter((x) => x.r);
    const types = {};
    for (const { q, r } of done) { const t = (types[q.type] ||= [0, 0]); t[1]++; if (r.ok) t[0]++; }
    const cfg = { ...s.cfg };
    if (cfg.ids.length > 400) cfg.ids = [];
    try {
      const id = await S.saveResult({ set: s.set, name: s.name, t: Date.now(), ms: Math.round(s.ms), total: done.length, right: done.filter((x) => x.r.ok).length, types, missed: done.filter((x) => !x.r.ok).map(({ q, a, gave }) => ({ q, a, ...(gave ? { gave } : {}) })), cfg });
      run = null; keep();
      go('/exercise/result/' + id, { replace: true });
    } catch (e) { toast(`The result could not be saved: ${e.message}`, 'error'); } finally { saving = false; }
  }
  function keys(ev) {
    // number keys choose; Enter checks, or moves on when the button has the focus
    if (ev.target.closest?.('input[type=text],textarea,select,dialog,a') || ev.metaKey || ev.ctrlKey || ev.altKey || run !== s) return;
    const n = +ev.key;
    const boxes = root.querySelectorAll('.opt input:not(:disabled)');
    if (n >= 1 && n <= boxes.length) { ev.preventDefault(); boxes[n - 1].click(); boxes[n - 1].focus({ preventScroll: true }); } else if (ev.key === 'Enter' && !ev.target.closest?.('button') && !s.answers[s.i]) { ev.preventDefault(); check(); }
  }
  document.addEventListener('keydown', keys);
  draw();
  return root;
}

// ---- the result ------------------------------------------------------------------------------------------------------
export function resultPage(ctx) {
  const r = S.getResult(ctx.params.id);
  if (!r) return emptyState('This result does not exist', 'It may have been deleted, or not synced to this device yet.', h('a.btn.primary', { href: '#/exercise/quiz' }, 'Back to Exercise'));
  const set = r.set && S.getSet(r.set);
  const wrong = uniq(r.missed.flatMap(({ q, a }) => (q.form === 'match' ? q.pairs.filter((_, i) => q.order[a?.pairs?.[i]] !== i).map((p) => ({ id: p.id, w: p.w, d: p.d })) : [{ id: q.about.id, w: q.about.word, d: q.about.def }])), (x) => x.id || x.w);
  const known = wrong.filter((x) => E.get(x.id));
  const cfg = set || (r.cfg && (r.cfg.source !== 'words' || r.cfg.ids?.length) ? normal(r.cfg, 'quiz') : null);
  const same = (r.set ? S.allResults(r.set) : S.allResults().filter((x) => !x.set && x.name === r.name)).filter((x) => x.t <= r.t);
  const before = same.at(-2);
  const cell = (v, l) => h('div', h('dt', l), h('dd', v));
  const review = h('details.review-missed', h('summary', h('b', 'Review incorrect answers')));
  let drawn = false;
  review.addEventListener('toggle', () => {
    if (!review.open || drawn) return;
    drawn = true;
    review.append(...r.missed.map(({ q, a, gave }) => { const v = questionView(q, { answer: a, heading: 'h3' }); const res = v.settle({ reveal: gave }); return h('div.sheet', v.el, h('div.q-result.bad', explanation(q, res))); }));
  });
  const only = known.map((x) => x.id);
  return h('div.page.narrow.quiz-result', h('p.crumb', h('a', { href: '#/exercise/quiz' }, 'Exercise')), h('h1', r.right === r.total ? 'All correct' : `${r.right} of ${r.total} correct`), h('p.lead', r.name, before ? `. Last time you had ${S.percent(before)}%.` : ''),
    h('dl.figures.big', cell(`${S.percent(r)}%`, 'accuracy'), cell(String(r.total), r.total === 1 ? 'question' : 'questions'), cell(String(r.right), 'correct'), cell(String(r.total - r.right), 'incorrect'), cell(S.shortClock(r.ms), 'time taken')),
    h('div.row', cfg ? button('Retry quiz', () => startQuiz(cfg, { set: r.set, name: r.name }), { kind: 'primary', ico: 'refresh' }) : null, r.missed.length ? button('Review incorrect answers', () => { review.open = true; review.scrollIntoView({ block: 'start' }); review.querySelector('summary').focus({ preventScroll: true }); }) : null),
    wrong.length ? h('section', h('h2', 'Words to look at again'), h('ul.plain.missed', wrong.map((x) => h('li', E.get(x.id) ? h('a', { href: E.href(E.get(x.id)) }, x.w) : h('b', x.w), h('span.muted', ` ${x.d.replaceAll('\u0001', '\u2026')}`)))),
      only.length ? h('div.row', button('Quiz me on these words', () => startQuiz({ ...(cfg || normal({ mode: 'quiz' })), source: 'words', ids: only, count: Math.max(3, Math.min(10, only.length * 2)) }, { name: 'Missed words' }), { ico: 'quiz' }), button('Practice them as flashcards', () => { sessionStorage.setItem('av-pick', JSON.stringify(only)); go('/exercise' + query({ source: 'selected' })); }, { ico: 'cards' })) : null) : h('p', 'Nothing was missed.'),
    r.missed.length ? review : null,
    Object.keys(r.types).length > 1 ? h('section.chart', h('h2', 'Correct by question type'), bars(Object.entries(r.types).filter(([t]) => TYPES[t]).map(([t, [ok, all]]) => ({ name: TYPES[t].name, v: Math.round((100 * ok) / all), text: `${ok} of ${all}` })), { max: 100 })) : null,
    same.length > 1 ? resultChart(same, { heading: 'h2' }) : null,
    h('div.row', h('a.btn', { href: '#/exercise/quiz' }, 'Back to Exercise'), h('a.btn.quiet', { href: '#/exercise/results' + query({ set: r.set || '' }) }, 'All results')));
}
