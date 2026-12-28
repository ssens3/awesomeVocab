// The choices a set or a session offers: question types, how many of each, and how they are answered.
// Used by the set editor and by the page that opens before a deck is studied.

import { h, clear, plural } from '../core/util.js';
import { icon, button, segmented, select } from '../core/ui.js';
import { TYPES, MODES, MIXES, CHOICES, PAIRS } from './types.js';
import { byPercent, evenPercent, total } from './plan.js';
import { capacity } from './build.js';

const nums = (list) => list.map((n) => [n, String(n)]);
/** Checkbox list of question types. `words()` gives the entries, to show how many of them suit a type. */
export function typePicker(o, words, onchange) {
  const counts = Object.fromEntries(MODES[o.mode].map((t) => [t, h('small.type-count')]));
  const el = h('fieldset.type-list', h('legend', o.mode === 'quiz' ? 'Question types' : 'Card types'), MODES[o.mode].map((t) => h('label.type-row', h('input', { type: 'checkbox', value: t, checked: o.types.includes(t), onchange: (ev) => {
    o.types = MODES[o.mode].filter((x) => (x === t ? ev.target.checked : o.types.includes(x)));
    onchange();
  } }), icon(TYPES[t].icon, 20), h('span', h('b', TYPES[t].name), h('small', TYPES[t].hint)), counts[t])));
  let turn = 0;
  const refresh = async () => {
    const my = ++turn;
    const list = words();
    const c = await capacity(list, MODES[o.mode]).catch(() => null);
    if (my !== turn || !c) return;
    for (const [t, box] of Object.entries(counts)) {
      const { good, some } = c.by[t];
      const n = c.looked < c.total ? `about ${Math.round((good / c.looked) * c.total).toLocaleString('en')}` : String(good);
      box.textContent = !c.total ? '' : good === c.looked ? 'all words' : some ? `${n} with an example` : `${n} of ${plural(c.total, 'word')}`;
      box.title = some ? 'The other words get a sentence built from their saved meaning.' : '';
      box.closest('label').classList.toggle('none', !!c.total && !good && !some);
    }
  };
  refresh();
  return { el, refresh };
}

/** Everything a set can do beyond name, words and types, folded away. */
export function moreOptions(o, { size, onchange, open = false, order = true, flash = o.mode === 'flash' }) {
  const says = h('span.muted');
  const box = h('div.form.more-form');
  const el = h('details.more-options', { open }, h('summary', h('b', 'More options'), says), box);
  const totals = h('p.pct-total', { role: 'status' });
  const has = (...t) => t.some((x) => o.types.includes(x));

  function sum() {
    const parts = [{ equal: 'Equal shares', percent: 'By percentage', random: 'Random mix' }[o.mix]];
    if (has('meaning', 'word', 'use', 'multi') || (has('blank', 'talk') && o.blank === 'choose')) parts.push(`${o.choices} choices`);
    says.textContent = parts.join(', ');
  }
  function drawTotal() {
    const t = total(o.pct, o.types);
    totals.className = 'pct-total' + (t === 100 ? '' : ' form-error');
    totals.textContent = t === 100 ? 'Total 100%' : t < 100 ? `The percentages add up to ${t}%. Give out ${100 - t}% more.` : `The percentages add up to ${t}%. Take away ${t - 100}%.`;
    const n = size();
    const count = t === 100 && n ? byPercent(n, Object.fromEntries(o.types.map((x) => [x, o.pct[x] || 0]))) : {};
    box.querySelectorAll('.pct-row output').forEach((x) => { x.textContent = t === 100 && n ? plural(count[x.dataset.type] || 0, o.mode === 'quiz' ? 'question' : 'card') : ''; });
  }
  function percents() {
    if (o.mix !== 'percent') return null;
    const rows = o.types.map((t) => h('label.pct-row', h('span', TYPES[t].name), h('output', { dataset: { type: t } }), h('span.pct-in', h('input', { type: 'number', min: 0, max: 100, step: 5, inputMode: 'numeric', value: o.pct[t] ?? 0, oninput: (ev) => { o.pct[t] = Math.min(100, Math.max(0, Math.round(+ev.target.value) || 0)); drawTotal(); onchange(); } }), '%')));
    return h('div.pcts', rows, h('div.row.between', totals, button('Split evenly', () => { o.pct = evenPercent(o.types); draw(); onchange(); }, { kind: 'quiet' })));
  }
  const HINT = { equal: 'Every type comes up equally often.', percent: 'You decide the share of each type.', random: 'Types come up by chance, without long runs of the same one.' };
  const line = (label, ...kids) => h('div.field', h('span.label', label), kids);
  function draw() {
    // a type that was just added starts with nothing, so percentages set by hand stay as they are
    if (o.mix === 'percent' && !Object.keys(o.pct).some((t) => o.types.includes(t) && o.pct[t])) o.pct = evenPercent(o.types);
    for (const t of Object.keys(o.pct)) if (!o.types.includes(t)) delete o.pct[t];
    const change = () => { sum(); onchange(); };
    clear(box,
      line('Distribution of types', segmented('Distribution of types', Object.entries(MIXES), o.mix, (v) => { o.mix = v; draw(); box.querySelector(`input[value="${v}"]`)?.focus(); change(); }), h('small.hint', HINT[o.mix]), percents()),
      has('meaning', 'word', 'use', 'multi') || (has('blank', 'talk') && o.blank === 'choose') ? line('Answer choices', segmented('Answer choices', nums(CHOICES), o.choices, (v) => { o.choices = v; change(); }), has('multi') ? h('small.hint', 'Questions with several correct answers always have at least 3 choices: two right, one wrong.') : null) : null,
      has('match') ? line('Pairs in a matching question', segmented('Pairs in a matching question', nums(PAIRS), o.pairs, (v) => { o.pairs = v; change(); })) : null,
      has('blank', 'talk') ? line('How to fill a blank', segmented('How to fill a blank', [...(flash ? [['think', 'Think, then look']] : []), ['choose', 'Choose a word'], ['type', 'Type it']], o.blank, (v) => { o.blank = v; draw(); box.querySelector(`input[value="${v}"]`)?.focus(); change(); })) : null,
      has('blank', 'talk') ? line('Meaning of the missing word', segmented('Meaning of the missing word', [['show', 'Always shown'], ['ask', 'Only when I ask']], o.clue, (v) => { o.clue = v; change(); }), h('small.hint', 'It makes clear which word is wanted when several could fit the sentence.')) : null,
      !order ? null : line('Order', select([['random', 'Random'], ['az', 'A to Z'], ['new', 'Newest words first'], ['weak', 'Weakest words first']], o.order, (v) => { o.order = v; change(); }, { 'aria-label': 'Order' })));
    sum(); drawTotal();
  }
  draw();
  return { el, refresh: draw, retotal: drawTotal };
}
/** What is wrong with the options, or ''. */
export function problem(o) {
  if (!o.types.length) return `Choose at least one ${o.mode === 'quiz' ? 'question' : 'card'} type.`;
  if (o.mix === 'percent' && total(o.pct, o.types) !== 100) return `The percentages add up to ${total(o.pct, o.types)}%. They must add up to 100%.`;
  return '';
}
