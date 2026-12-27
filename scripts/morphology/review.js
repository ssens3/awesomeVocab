// Learning word parts with the same spaced repetition as your words (FSRS). The schedule of a part is
// kept in cards/part_<id>, apart from the cards of your words, and does not change word statistics.

import { h, clear, plural } from '../core/util.js';
import { button, iconButton, progressBar, emptyState, spinner } from '../core/ui.js';
import { go } from '../core/router.js';
import * as F from '../flashcards/scheduler.js';
import * as M from './collection.js';
import { feature } from '../settings/settings.js';
import { kindName, partHref } from './blocks.js';

const FRESH = 10; // unseen parts in one round
/** Parts due for review, then up to ten new ones, those with most of your words first. English base words wait until you open them. */
export function partQueue(all) {
  const list = [...all.values()].filter((c) => c.part.meaning);
  const due = list.filter((c) => F.isDue(M.cardId(c.part.id))).sort((a, b) => F.card(M.cardId(a.part.id)).due - F.card(M.cardId(b.part.id)).due);
  const fresh = list.filter((c) => !F.card(M.cardId(c.part.id)) && !c.part.base && (c.entries.length || c.searched.length)).sort((a, b) => M.isFavorite(b.part.id) - M.isFavorite(a.part.id) || b.entries.length - a.entries.length || a.since - b.since);
  return [...due, ...fresh.slice(0, FRESH)];
}

export function partReviewPage(ctx) {
  if (!feature('flashcards')) return emptyState('Flashcards are turned off', 'Turn them on again in Settings. Your progress is still there.', h('a.btn.primary', { href: '#/settings' }, 'Open Settings'));
  const root = h('div.page.session', spinner('Choosing word parts'));
  let items = [], i = 0, shown = false, busy = false;
  const results = [];

  M.collect().then((all) => {
    if (!ctx.alive()) return;
    const one = ctx.query.part && all.get(ctx.query.part);
    items = one ? [one] : partQueue(all);
    if (!items.length) return void clear(root, emptyState(all.size ? 'No word parts to review right now' : 'Your collection is empty', all.size ? 'New ones join as you add words.' : 'Look up a word, and its parts appear in the collection.', h('a.btn.primary', { href: '#/morphology' }, 'Open Morphology')));
    draw();
  }).catch((e) => ctx.alive() && clear(root, emptyState('The word parts could not be loaded', e.message, h('a.btn', { href: '#/morphology' }, 'Back to Morphology'))));

  const flip = () => { shown = !shown; draw(); };
  async function rate(v) {
    if (busy) return;
    busy = true;
    const c = items[i];
    try {
      const r = await F.grade(M.cardId(c.part.id), v);
      results[i] = { ...r };
      if (!r.ok && !items.slice(i + 1).includes(c)) { items.splice(Math.min(items.length, i + 6), 0, c); results[i].again = true; }
    } finally { busy = false; }
    i++; shown = false; draw();
  }
  async function undo() {
    const r = results[i - 1];
    if (!r) return;
    await r.undo();
    if (r.again) { const at = items.indexOf(items[i - 1], i); if (at > 0) items.splice(at, 1); }
    results[i - 1] = null; i--; shown = false; draw();
  }
  function draw() {
    if (i >= items.length) return finish();
    const { part: p, entries } = items[i];
    const mine = [...new Set(entries.map((x) => x.e.word))].slice(0, 4);
    const examples = mine.length ? mine : p.examples.slice(0, 4);
    clear(root,
      h('div.session-top', h('h1', { dataset: { title: 'Review word parts' } }, 'Word parts'), h('span.muted', `Card ${i + 1} of ${items.length}`), iconButton('x', 'End session', finish)),
      progressBar(i, items.length, 'Session progress'),
      h('div.flash' + (shown ? '.shown' : ''), { tabIndex: 0, role: 'group', 'aria-label': shown ? 'Card, answer shown' : 'Card. Press Space to show the answer', onclick: (ev) => { if (!ev.target.closest('a,button')) flip(); } },
        h('div.flash-face', h('p.card-word.part-big', { class: p.kind }, h('span', p.name)), h('p.pos', kindName(p)), examples.length ? h('p.muted', `As in ${examples.join(', ')}`) : null),
        shown ? h('div.flash-answer', h('p.card-def', p.meaning), h('p.muted', p.base ? 'English base word' : [p.lang, p.origin ? `: ${p.origin.replace(/"([^"]*)"/g, '\u201c$1\u201d')}` : '']), h('p', h('a', { href: partHref(p.id) }, 'Open its page'))) : h('p.flip-hint', 'Say what it means, then tap the card or press Space')),
      shown ? h('div.answers.four', F.RATINGS.map(([v, l]) => h('button.btn.rate.r' + v, { type: 'button', onclick: () => rate(v) }, h('b', l), h('small', F.preview(M.cardId(p.id))[v])))) : h('div.answers', button('Show answer', flip, { kind: 'primary' })),
      h('div.row.between.card-nav', h('span'), results[i - 1] ? button('Undo last answer', undo, { kind: 'quiet' }) : null, button('Skip', () => { i++; shown = false; draw(); })));
    root.querySelector('.flash')?.focus({ preventScroll: true });
    return null;
  }
  function finish() {
    const done = results.filter(Boolean);
    if (!done.length) return go('/morphology');
    const missed = [...new Set(items.filter((_, k) => results[k] && !results[k].ok))];
    i = items.length;
    clear(root, h('h1', 'Session finished'), h('p.lead', `${done.filter((r) => r.ok).length} of ${plural(done.length, 'answer')} right.`),
      missed.length ? h('div', h('h2', 'Worth another look'), h('ul.plain.missed', missed.map((c) => h('li', h('a', { href: partHref(c.part.id) }, c.part.name), h('span.muted', ` ${c.part.meaning}`))))) : null,
      h('div.row', h('a.btn.primary', { href: '#/morphology' }, 'Back to Morphology')));
    return null;
  }
  const keys = (ev) => {
    if (ev.target.closest?.('input,textarea,select,dialog') || ev.metaKey || ev.ctrlKey || i >= items.length || !items.length) return;
    if ((ev.key === ' ' || ev.key === 'Enter') && !ev.target.closest?.('button,a')) { ev.preventDefault(); flip(); }
    else if (shown && /^[1-4]$/.test(ev.key)) rate(+ev.key);
  };
  document.addEventListener('keydown', keys);
  ctx.leave(() => document.removeEventListener('keydown', keys));
  return root;
}
