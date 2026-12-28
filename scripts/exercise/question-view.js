// Draws one question and reads the answer. Flashcards and quizzes use the same view.
//
//   radio buttons   exactly one answer is right
//   checkboxes      several answers are right, and the instruction says so
//   word chips      matching: choose a word, then its meaning

import { h, clear, uid } from '../core/util.js';
import { icon, button } from '../core/ui.js';
import * as E from '../entries/entries.js';
import { TYPES } from './types.js';
import { GAP } from './material.js';
import { complete, grade } from './grading.js';

/** Text with a visible gap, or with the answer written into it. */
export function gapText(text, answer) {
  const parts = String(text).split(GAP);
  return parts.flatMap((t, i) => (i ? [answer ? h('b.gap.filled', answer) : h('span.gap', { role: 'img', 'aria-label': 'missing word' }), t] : [t]));
}
export const typeTag = (type) => h('p.q-kind', { dataset: { type } }, icon(TYPES[type].icon, 18), TYPES[type].name);
const link = (id, word) => (id && E.get(id) ? h('a', { href: E.href(E.get(id)) }, word) : word);

const MARK = {
  one: { hit: ['check', 'Correct'], miss: ['check', 'Correct answer'], wrong: ['x', 'Your answer'] },
  many: { hit: ['check', 'Correct'], miss: ['check', 'Correct, but you left it out'], wrong: ['x', 'Not correct'] },
};

/**
 * @param q        a question from questions.js
 * @param answer   start with this answer (a review of an earlier one)
 * @param clue     'show' or 'ask': whether the meaning of a missing word is visible at once
 * @returns { el, answer(), ready(), settle({ reveal }), missing, focus() }
 */
export function questionView(q, { answer = {}, clue = 'show', heading = 'h2', onenter } = {}) {
  let a = { ...answer, picks: [...(answer.picks || [])], pairs: { ...(answer.pairs || {}) } };
  const id = 'q' + uid();
  const solved = q.answer || q.accept?.form || '';
  const body = h('div.q-body');
  const topic = h('div.q-topic');
  let settled = null; // the result, once the answer has been checked
  let shownOnly = false; // the answer was looked at instead of given

  function drawTopic() {
    const fill = settled ? solved : '';
    clear(topic,
      q.quote ? h('blockquote.q-quote', gapText(q.quote, settled ? q.about?.word : '')) : null,
      q.scene ? h('p.q-scene', gapText(q.scene, settled ? q.about?.word : '')) : null,
      q.text ? h('p.q-text', gapText(q.text, fill)) : null,
      q.lines ? h('div.q-talk', q.lines.map((l, i) => h('p.line' + (l.who === q.lines[0].who ? '' : '.other'), h('b', l.who), h('span', gapText(l.t, fill))))) : null,
      q.clue && !settled ? clueLine() : null);
  }
  let open = clue === 'show';
  function clueLine() {
    const says = () => h('p.q-clue', h('b', 'Meaning: '), gapText(q.clue));
    if (open) return says();
    const b = button('Show the meaning', () => { open = true; const c = says(); c.tabIndex = -1; b.replaceWith(c); c.focus(); }, { kind: 'quiet' });
    return b;
  }

  // ---- choices ----
  function choices() {
    const many = q.form === 'many';
    return h('fieldset.opts', { 'aria-describedby': q.note ? id + 'n' : null }, h('legend', { class: 'sr' }, q.ask), q.options.map((o, i) => {
      const m = settled?.marks?.[i] || '';
      const on = many ? a.picks.includes(i) : a.pick === i;
      const [ic, says] = (m && MARK[shownOnly ? 'one' : q.form][m]) || [];
      const why = settled && (o.why || (o.w ? ['Meaning of \u201c', link(o.id, o.w), '\u201d'] : o.d ? [link(o.id, o.t), ` means \u201c${o.d}\u201d`] : null));
      return h('label.opt' + (m ? '.' + m : ''), h('input', { type: many ? 'checkbox' : 'radio', name: id, checked: on, disabled: !!settled, onchange: (ev) => { if (many) a.picks = ev.target.checked ? [...a.picks, i] : a.picks.filter((x) => x !== i); else a.pick = i; } }),
        h('span.opt-text', h('span', gapText(o.t, settled ? o.w || q.about?.word : '')), says ? h('span.opt-mark', icon(ic, 16), says) : null, why ? h('small', why) : null));
    }));
  }
  // ---- typing ----
  function typing() {
    const i = h('input.q-type', { type: 'text', value: a.text || '', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, 'aria-label': 'The missing word', placeholder: 'Type the missing word', disabled: !!settled, oninput: () => { a.text = i.value; }, onkeydown: (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); ev.stopPropagation(); onenter?.(); } } });
    return settled ? (a.text ? h('p.q-typed', { class: settled.ok ? 'hit' : 'wrong' }, icon(settled.ok ? 'check' : 'x', 16), h('span', `You typed \u201c${a.text.trim()}\u201d`)) : null) : i;
  }
  // ---- matching ----
  let active = q.form === 'match' ? 0 : -1;
  const rowOf = (w) => a.pairs[w];
  const wordAt = (row) => q.pairs.findIndex((_, w) => rowOf(w) === row);
  const nextFree = () => q.pairs.findIndex((_, w) => rowOf(w) == null);
  function matching() {
    const redraw = (sel) => { clear(body, matching()); body.querySelector(sel)?.focus(); };
    const bank = settled ? null : h('div.m-words', { role: 'group', 'aria-label': 'Words' }, q.pairs.map((p, w) => h('button.m-word', { type: 'button', dataset: { w }, class: rowOf(w) != null ? 'used' : '', 'aria-pressed': String(active === w), onclick: () => { active = active === w ? -1 : w; redraw(`[data-w="${w}"]`); } }, p.w)));
    return [bank, h('ol.m-rows', q.order.map((pair, row) => {
      const w = wordAt(row);
      const p = q.pairs[pair];
      if (settled) {
        const right = w === pair;
        return h('li', { class: right ? 'hit' : 'wrong' }, h('span.m-slot', w >= 0 ? q.pairs[w].w : 'none'), h('span.opt-text', h('span', gapText(p.d, p.w)), shownOnly ? null : h('span.opt-mark', icon(right ? 'check' : 'x', 16), right ? 'Correct' : ['This is ', h('b', link(p.id, p.w))])));
      }
      return h('li', h('button.m-row', { type: 'button', dataset: { row }, onclick: () => {
        if (active < 0) { if (w < 0) return; delete a.pairs[w]; active = w; return void redraw(`[data-row="${row}"]`); } // take the word back
        if (w >= 0) delete a.pairs[w];
        a.pairs[active] = row;
        active = nextFree();
        redraw(`[data-row="${row}"]`);
      } }, h('span.m-slot' + (w >= 0 ? '.full' : ''), w >= 0 ? q.pairs[w].w : h('span', { class: 'sr' }, 'No word yet: ')), h('span.m-def', gapText(p.d))));
    }))];
  }

  const draw = () => { drawTopic(); clear(body, q.form === 'one' || q.form === 'many' ? choices() : q.form === 'text' ? typing() : q.form === 'match' ? matching() : null); };
  draw();
  const el = h('div.q', { dataset: { type: q.type, form: q.form } }, typeTag(q.type), h(heading + '.q-ask', q.ask, q.pos ? h('span.pos', ` ${q.pos}`) : null), topic,
    q.note ? h('p.q-note' + (q.form === 'many' ? '.all' : ''), { id: id + 'n' }, q.form === 'many' ? icon('multi', 18) : null, q.note) : null, body);
  return {
    el,
    answer: () => (q.form === 'one' ? { pick: a.pick } : q.form === 'many' ? { picks: [...a.picks].sort((x, y) => x - y) } : q.form === 'text' ? { text: a.text || '' } : q.form === 'match' ? { pairs: { ...a.pairs } } : {}),
    ready: () => complete(q, a),
    missing: { one: 'Choose an answer first.', many: 'Select at least one answer first.', text: 'Type the missing word first.', match: 'Give every meaning a word first.' }[q.form] || '',
    /** Check the answer and show what was right. With `reveal` the answer is only shown. Returns the result. */
    settle({ reveal = false } = {}) {
      if (reveal) a = { picks: [], pairs: q.form === 'match' ? Object.fromEntries(q.order.map((pair, row) => [pair, row])) : {} };
      shownOnly = reveal;
      settled = reveal && q.form !== 'match' ? { ...grade(q, {}), ok: false } : grade(q, a);
      draw(); el.classList.add('settled');
      return reveal ? { ...settled, ok: false, ...(settled.rows ? { rows: settled.rows.map(() => false) } : {}) } : settled;
    },
    focus() { (el.querySelector('input:not(:disabled), .m-word') || el).focus({ preventScroll: true }); },
  };
}

/** What the right answer is and why, shown once an answer was checked or revealed. */
export function explanation(q, r = {}) {
  if (q.form === 'match') return null; // the rows say it all
  const p = q.about;
  const e = E.get(p.id);
  const mine = e && E.personal(e.id).def;
  const extra = r.how === 'synonym' ? `Accepted, because it is listed as a synonym. The word asked for is \u201c${q.accept.form}\u201d.`
    : r.how === 'form' && q.text ? `In this sentence it is written \u201c${q.accept.form}\u201d.` : r.how === 'nearly' ? `Almost right. Check the spelling: \u201c${q.accept.form}\u201d.` : '';
  return h('div.q-about', extra ? h('p', extra) : null, h('p', h('b.q-word', link(p.id, p.word)), ' ', h('span.pos', p.pos), p.def ? h('span.q-def', ` ${p.def}`) : null),
    p.ex && !(q.text && !q.made) ? h('p.card-example', p.ex) : null, mine ? h('p.muted', `Your own definition: ${mine}`) : null,
    q.made ? h('p.muted', p.ex ? 'The conversation is built around an example sentence and the meaning saved for this word.' : 'Built from the saved meaning, because this word has no example sentence yet. You can add one on its page.') : null);
}
