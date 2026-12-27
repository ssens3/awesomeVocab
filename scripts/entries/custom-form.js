// The form for entries you write yourself: any word, idiom, phrase or expression, whether or not
// a dictionary knows it. The same form creates and edits.

import { h, clear, wordProblem, cleanWord, uniq, debounce } from '../core/util.js';
import { dialog, field, catTag, toast, button } from '../core/ui.js';
import { go } from '../core/router.js';
import * as store from '../core/store.js';
import * as E from './entries.js';
import * as C from '../categories/categories.js';
import { guessType, isPhrase } from '../dictionary/phrases.js';
import { feature } from '../settings/settings.js';
import * as quota from '../quota/quota.js';
import { limitNotice } from '../quota/meter.js';

/** Open the form. Pass `word` to start a new entry, or `entry` to edit one. Resolves with the saved id. */
export async function customForm({ word = '', entry = null } = {}) {
  const p = entry ? E.personal(entry.id) : {};
  const d = entry ? await store.getDict(entry.id) : null;
  const w = h('input', { type: 'text', value: entry ? entry.word : cleanWord(word), autocapitalize: 'none', required: true, 'aria-required': 'true', placeholder: 'the penny drops' });
  const def = h('textarea', { rows: 3, value: entry ? d?.parts?.[0]?.senses?.[0]?.def || entry.def : '', required: true, 'aria-required': 'true' });
  const ex = h('textarea', { rows: 2, value: (p.examples || []).join('\n') });
  const notes = h('textarea', { rows: 2, value: p.notes || '' });
  const label = h('input', { type: 'text', value: entry ? E.typedLabel(entry, def.value) : '', maxLength: 60 });
  let touched = !!entry; // once you choose a type yourself, the guess stops following the text
  const type = h('select', { onchange: () => { touched = true; } });
  const current = entry ? entry.pos[0] : guessType(w.value || 'x');
  const groups = Object.entries(E.TYPES);
  const known = groups.some(([, l]) => l.includes(current));
  if (!known) type.append(h('option', { value: current }, current));
  for (const [g, list] of groups) type.append(h('optgroup', { label: g }, list.map((x) => h('option', { value: x }, x))));
  type.value = current;

  const cats = new Set(entry?.cats || []);
  const catBox = h('div.cat-filter', { role: 'group' });
  const drawCats = () => clear(catBox, C.list().map((c) => catTag(c, { pressed: cats.has(c.id), onclick: () => { if (cats.has(c.id)) cats.delete(c.id); else cats.add(c.id); drawCats(); } })));
  drawCats();

  const already = h('p.notice.already', { role: 'status', hidden: true });
  const count = h('div', { hidden: true });
  let close = () => {};
  const check = () => {
    const v = w.value;
    if (!touched) type.value = guessType(v || 'x');
    const list = cleanWord(v).length > 1 ? uniq([...E.findByWord(v), ...E.closeMatches(v)], (e) => e.id).filter((e) => e.id !== entry?.id) : [];
    already.hidden = !list.length;
    // does saving use one of today's new words?
    const uses = quota.info().counted && cleanWord(v) && !E.findByWord(v).some((e) => e.id !== entry?.id) && (!entry || cleanWord(v).toLowerCase() !== entry.word.toLowerCase());
    count.hidden = !uses || (!entry && !quota.isFull());
    if (!count.hidden) clear(count, quota.isFull() ? limitNotice() : h('p.muted', 'A changed word counts as one of today\u2019s new words.'));
    if (list.length) clear(already, h('span', 'Already in your dictionary: ', list.slice(0, 4).map((e, i) => [i ? ', ' : '', h('a', { href: E.href(e), onclick: () => close() }, `${E.shown(e)} (${e.label})`)]), '. Saving adds another meaning.'));
  };
  w.addEventListener('input', debounce(check, 150));
  check();

  const read = () => ({ word: w.value, label: label.value, pos: type.value, def: def.value, examples: ex.value.split('\n'), notes: notes.value, cats: [...cats] });
  const save = async () => {
    const bad = wordProblem(w.value);
    if (bad) { w.focus(); throw new Error(bad); }
    if (!def.value.trim()) { def.focus(); throw new Error('Write a meaning first. It is the answer side of the flashcard.'); }
    if (entry) { await E.updateCustom(entry.id, read()); toast('Changes saved.', 'good'); return entry.id; }
    const used = quota.info().used;
    const r = await E.addCustom(read());
    toast(r.status === 'exists' ? 'You already have that meaning, so nothing was added.' : `Entry created.${quota.info().used !== used ? quota.usedNote() : ''}`, r.status === 'exists' ? 'info' : 'good');
    return r.entries[0].id;
  };
  return dialog({
    title: entry ? 'Edit entry' : 'Create custom entry', wide: true,
    body: (c) => {
      close = c;
      return h('div.form.custom-form',
        entry ? null : h('p.muted', 'For anything you want to learn, whether or not a dictionary has it.'),
        h('div.form-pair', field('Word or phrase', w), field('Part of speech or type', type)), already, count,
        field('Meaning', def),
        field('Example sentences (optional)', ex, 'One per line.'),
        field('Personal notes (optional)', notes),
        feature('categories') ? h('div.field', h('span.label', { id: 'cf-cats' }, 'Categories (optional)'), catBox, h('small.hint', entry ? 'Choose any number.' : 'Leave them all off to have categories suggested.')) : null,
        field('Short label (optional)', label, 'Tells this meaning apart from others with the same spelling. Made from the meaning if left empty.'));
    },
    actions: [{ label: 'Cancel' }, { label: entry ? 'Save changes' : 'Create entry', kind: 'primary', run: save }],
  });
}

/** Create an entry, then open it. */
export async function createCustom(word = '') {
  const id = await customForm({ word });
  if (id) go(`/word/${encodeURIComponent(id)}`);
}
export const createButton = (word = '', props = {}) => button('Create custom entry', () => createCustom(word), { ico: 'edit', ...props });
export { isPhrase };
