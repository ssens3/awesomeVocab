// The search box: looks words up, completes from your dictionary, and filters by category.

import { h, clear, readQuery, wordProblem, cleanWord, uid } from '../core/util.js';
import { icon, catTag, toast } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import * as lexicon from '../dictionary/lexicon.js';
import { createCustom } from '../entries/custom-form.js';
import { feature } from '../settings/settings.js';

// Shared by every search box, so the filter you set on Home still applies in the top bar.
export const picked = new Set();
const redraws = new Set();
export function togglePick(id) { if (picked.has(id)) picked.delete(id); else picked.add(id); redraws.forEach((f) => f()); }
export function clearPicks() { picked.clear(); redraws.forEach((f) => f()); }
export const activePicks = () => (feature('categories') ? [...picked].filter((id) => C.byId(id)) : []);

/** The row of category tags. Colors come from the category itself through catTag(). */
export function categoryFilter(ctx, onchange) {
  const box = h('div.cat-filter', { role: 'group', 'aria-label': 'Filter by category' });
  const draw = () => {
    if (!feature('categories')) return clear(box);
    const on = activePicks();
    clear(box, C.list().map((c) => catTag(c, { pressed: picked.has(c.id), onclick: () => { togglePick(c.id); onchange?.(); } })),
      on.length ? h('button.link', { type: 'button', onclick: () => { clearPicks(); onchange?.(); } }, 'Clear filter') : null);
    box.classList.toggle('has-picks', on.length > 0);
  };
  draw();
  redraws.add(draw);
  ctx?.leave(() => redraws.delete(draw));
  ctx?.on(['categories', 'settings'], draw);
  return box;
}

export function searchBar(ctx, { big = false } = {}) {
  const lid = 'l' + uid();
  const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: true, enterKeyHint: 'search', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': lid, 'aria-autocomplete': 'list', 'aria-label': 'Look up a word or phrase', placeholder: big ? 'poignant, or bite the bullet' : 'Look up a word or phrase' });
  const drop = h('div.suggest', { id: lid, role: 'listbox', hidden: true });
  const err = h('p.form-error', { role: 'alert' });
  const badge = h('button.filter-on', { type: 'button', hidden: true, onclick: () => clearPicks() });
  let rows = [];
  let at = -1;

  const close = () => { drop.hidden = true; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = (i) => {
    at = (i + rows.length) % rows.length;
    [...drop.querySelectorAll('[role=option]')].forEach((el, k) => { el.setAttribute('aria-selected', k === at); if (k === at) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); } });
  };
  const option = (run, ...kids) => { rows.push(run); return h('div', { role: 'option', id: lid + '-' + rows.length, 'aria-selected': 'false', onmousedown: (e) => { e.preventDefault(); run(); } }, kids); };

  function suggest() {
    err.textContent = '';
    const typed = input.value;
    const last = cleanWord(typed.split(/[,;]/).pop());
    rows = [];
    if (last.length < 2) return close();
    const many = /[,;]/.test(typed);
    const cats = activePicks();
    // with commas, still offer a saved phrase that contains them ("when in Rome, do as the Romans do")
    const mine = many ? E.search({ q: cleanWord(typed), cats }).slice(0, 3) : E.search({ q: last, cats }).slice(0, 6);
    const saved = new Set(E.all().map((e) => e.word.toLowerCase()));
    const more = lexicon.complete(last, 12).filter((w) => !saved.has(w)).slice(0, many ? 5 : 4);
    const set = (w) => { input.value = many ? typed.replace(/[^,;]*$/, ' ' + w).trim() : w; close(); if (!many) submit(); else input.focus(); };
    const whole = many ? '' : last;
    clear(drop,
      mine.length ? h('div.suggest-group', { role: 'group', 'aria-label': 'In your dictionary' }, h('div.suggest-head', cats.length ? 'In your dictionary, filtered' : 'In your dictionary'), mine.map((e) => option(() => { close(); input.value = ''; go(E.href(e).slice(1)); }, h('b', E.shown(e)), h('span', e.label)))) : null,
      more.length ? h('div.suggest-group', { role: 'group', 'aria-label': 'Look up' }, h('div.suggest-head', many ? 'Complete' : 'New words'), more.map((w) => option(() => set(w), h('b', w)))) : null,
      whole ? h('div.suggest-group.create', { role: 'group', 'aria-label': 'Your own' }, option(() => { close(); input.value = ''; createCustom(whole); }, icon('edit', 18), h('span', 'Create custom entry for ', h('b', whole)))) : null);
    if (!rows.length) return close();
    drop.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function submit() {
    const { words } = readQuery(input.value);
    const cats = activePicks();
    if (!words.length) {
      if (cats.length) return go('/words' + query({ cats }));
      err.textContent = 'Type a word or phrase first.';
      return input.focus();
    }
    const bad = words.length === 1 && wordProblem(words[0]);
    if (bad) { err.textContent = bad; return input.focus(); }
    if (words.length > 50) { err.textContent = 'That is more than 50 words. Use Import for long lists.'; return; }
    close();
    input.blur();
    const q = input.value.trim(); // sent as typed, so the results page can tell a phrase with commas from a list
    input.value = '';
    go('/search' + query({ q, cats, t: Date.now().toString(36) }));
  }

  input.addEventListener('input', suggest);
  input.addEventListener('paste', (e) => { // a one-line box would glue pasted lines together
    const t = e.clipboardData?.getData('text') || '';
    if (!/[\r\n]/.test(t.trim())) return;
    e.preventDefault();
    input.setRangeText(t.trim().replace(/\s*[\r\n]+\s*/g, '; '), input.selectionStart, input.selectionEnd, 'end');
    suggest();
  });
  input.addEventListener('focus', () => { if (input.value) suggest(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (drop.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(at + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); mark(at < 0 ? rows.length - 1 : at - 1); }
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); rows[at](); }
  });
  const drawBadge = () => { const n = activePicks().length; badge.hidden = big || !n; badge.textContent = n ? `${n} ${n === 1 ? 'category' : 'categories'}` : ''; badge.title = 'Clear the category filter'; };
  drawBadge();
  redraws.add(drawBadge);
  ctx?.leave(() => redraws.delete(drawBadge));

  return h('form.search' + (big ? '.big' : ''), { role: 'search', onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('div.search-box', icon('search', big ? 24 : 20), input, badge, h('button.btn.primary', { type: 'submit' }, 'Look up')),
    drop, err);
}

export function wordLink(w, { cls = '' } = {}) {
  const have = E.findByWord(w);
  return h('a.word-link' + (have.length ? '.saved' : ''), { class: cls, href: have.length === 1 ? E.href(have[0]) : '#/search' + query({ q: w }), title: have.length ? `${w} is in your dictionary` : `Look up ${w} and add it` }, w);
}
export { toast };
