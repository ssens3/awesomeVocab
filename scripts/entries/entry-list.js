// Entry rows and the "My words" page with its A to Z thumb index.

import { h, clear, plural, fmtDate, debounce } from '../core/util.js';
import { icon, button, catTag, select, toast, confirm, emptyState, dialog, menuButton } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from './entries.js';
import * as C from '../categories/categories.js';
import { categoryVars } from '../categories/color.js';
import { LEVELS } from '../dictionary/lexicon.js';
import { feature, dialect } from '../settings/settings.js';
import { createButton } from './custom-form.js';
import { togglePick, picked, clearPicks, categoryFilter } from '../search/search-bar.js';

export function levelBadge(e) {
  if (!e.lv) return null;
  return h('span.level' + (e.lvEst ? '.est' : ''), { title: e.lvEst ? `About ${LEVELS[e.lv]}, estimated from how common the word is. It is not on a published CEFR list.` : `CEFR level ${LEVELS[e.lv]}` }, LEVELS[e.lv], e.lvEst ? h('small', 'est.') : null);
}
export const customTag = (e) => (E.isCustom(e) ? h('span.custom-tag', { title: 'You wrote this entry yourself' }, 'custom') : null);
export function headword(e, tag = 'span') {
  const n = E.homograph(e);
  return h(tag + '.headword', E.shown(e), n ? h('sup', { 'aria-label': `meaning ${n}` }, String(n)) : null);
}
/** Colored tabs on the edge of an entry, one per category, like the thumb tabs of a dictionary. */
export function edgeTabs(e) {
  const cats = feature('categories') ? C.forEntry(e) : [];
  return h('span.edge', { 'aria-hidden': 'true' }, cats.map((c) => h('i', { style: categoryVars(c) })));
}

export function entryRow(e, { compact = false, selecting = false, selected = false, ontoggle } = {}) {
  const p = E.personal(e.id);
  const ipa = feature('ipa') && (dialect() === 'uk' ? e.ipaUk || e.ipaUs : e.ipaUs || e.ipaUk);
  const many = E.siblings(e).length > 1;
  const body = [edgeTabs(e),
    h('span.entry-main',
      h('span.entry-top', headword(e), ipa ? h('span.ipa', ipa) : null, h('span.pos', e.pos.join(', ')), levelBadge(e), customTag(e),
        p.fav ? h('span.mark.fav', { title: 'Favorite' }, icon('star', 16)) : null, p.hard ? h('span.mark.hard', { title: 'Marked as difficult' }, icon('flag', 16)) : null),
      h('span.entry-def', many ? h('b.label', e.label) : null, e.def),
      !compact && feature('categories') && e.cats?.length ? h('span.entry-tags', C.forEntry(e).map((c) => catTag(c))) : null)];
  if (selecting) return h('label.entry-row', { dataset: { id: e.id } }, h('input', { type: 'checkbox', checked: selected, 'aria-label': E.titleOf(e), onchange: (ev) => ontoggle(ev.target.checked) }), body);
  return h('a.entry-row', { href: E.href(e), dataset: { id: e.id } }, body);
}

/** Draw a long list in slices as it scrolls into view, so thousands of words stay quick. */
export function lazyList(items, render, { size = 50 } = {}) {
  const box = h('div.rows');
  const end = h('div.sentinel');
  let n = 0;
  const grow = (to) => { const upto = Math.min(items.length, Math.max(n + size, to || 0)); const f = document.createDocumentFragment(); for (; n < upto; n++) f.append(render(items[n], n)); end.before(f); if (n >= items.length) { io.disconnect(); end.remove(); } };
  const io = new IntersectionObserver((x) => { if (x.some((i) => i.isIntersecting)) grow(); }, { rootMargin: '800px' });
  box.append(end);
  grow();
  if (n < items.length) io.observe(end);
  box.showIndex = (i) => { if (i >= n) grow(i + size); return box.children[i]; };
  return box;
}

const letterOf = (e) => { const c = E.shown(e).normalize('NFD')[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };

export function wordsPage(ctx) {
  if (ctx.query.cats != null) { clearPicks(); ctx.query.cats.split('.').filter((id) => C.byId(id)).forEach(togglePick); }
  const st = { q: ctx.query.q || '', sort: 'az', flag: ctx.query.flag || '', level: 0, match: 'any' };
  const sel = new Set();
  let selecting = false;
  let rows = [];
  const count = h('p.muted.count-line');
  const listBox = h('div.list-area');
  const thumb = h('nav.thumb-index', { 'aria-label': 'Jump to a letter' });
  const bulk = h('div.bulk', { hidden: true });
  const input = h('input', { type: 'search', placeholder: 'Find in my words', 'aria-label': 'Find in my words', value: st.q, oninput: debounce(() => { st.q = input.value; draw(); }, 120) });

  function draw() {
    const cats = feature('categories') ? [...picked].filter((id) => C.byId(id)) : [];
    rows = E.search({ ...st, cats });
    const total = E.all().length;
    count.textContent = !total ? '' : rows.length === total ? plural(total, 'entry', 'entries') : `${rows.length.toLocaleString('en')} of ${plural(total, 'entry', 'entries')}`;
    if (!total) clear(listBox, emptyState('Your dictionary is empty', 'Look up a word and it is saved here with all its meanings.', h('a.btn.primary', { href: '#/' }, 'Look up a word'), createButton(), h('a.btn', { href: '#/backup' }, 'Import a list')));
    else if (!rows.length) clear(listBox, emptyState('Nothing matches', 'Try fewer filters or a shorter search.', button('Clear filters', () => { st.q = input.value = ''; st.flag = ''; st.level = 0; clearPicks(); drawTools(); draw(); })));
    else clear(listBox, listEl = lazyList(rows, (e) => entryRow(e, { selecting, selected: sel.has(e.id), ontoggle: (on) => { if (on) sel.add(e.id); else sel.delete(e.id); drawBulk(); } })));
    drawThumb();
    drawBulk();
  }
  let listEl = null;
  function drawThumb() {
    const show = ['az', 'za'].includes(st.sort) && !st.q && rows.length > 12;
    thumb.hidden = !show;
    if (!show) return;
    const first = new Map();
    rows.forEach((e, i) => { const l = letterOf(e); if (!first.has(l)) first.set(l, i); });
    clear(thumb, [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => (first.has(l) ? h('button', { type: 'button', 'aria-label': `Words starting with ${l}`, onclick: () => listEl.showIndex(first.get(l))?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, l) : h('span', { 'aria-hidden': 'true' }, l))));
  }
  function drawBulk() {
    bulk.hidden = !selecting;
    if (!selecting) return;
    const pick = () => [...sel].map(E.get).filter(Boolean);
    const need = (fn) => () => (sel.size ? fn(pick()) : toast('Select some words first.'));
    clear(bulk, h('b', `${sel.size} selected`),
      button(rows.every((e) => sel.has(e.id)) && rows.length ? 'Select none' : 'Select all', () => { if (rows.every((e) => sel.has(e.id))) sel.clear(); else rows.forEach((e) => sel.add(e.id)); draw(); }),
      feature('flashcards') && button('Exercise', need((es) => { sessionStorage.setItem('av-pick', JSON.stringify(es.map((e) => e.id))); go('/exercise' + query({ source: 'selected' })); }), { ico: 'cards' }),
      feature('categories') && button('Add to category', need((es) => pickCategory('Add to category', (id) => C.addEntries(es, id).then(() => toast(`Added ${plural(es.length, 'word')} to ${C.byId(id).name}.`, 'good')))), { ico: 'tags' }),
      feature('categories') && button('Remove from category', need((es) => pickCategory('Remove from category', (id) => C.dropEntries(es, id).then(() => toast(`Removed from ${C.byId(id).name}. The words are still in your dictionary.`, 'good')), es))),
      button('Delete', need(async (es) => {
        if (!await confirm(`Delete ${plural(es.length, 'entry', 'entries')}?`, 'Their notes and review progress are deleted too.', 'Delete', { danger: true })) return;
        const undo = await E.snapshot(es.map((e) => e.id));
        await E.removeEntries(es.map((e) => e.id));
        sel.clear();
        selecting = false;
        draw();
        toast(`Deleted ${plural(es.length, 'entry', 'entries')}.`, 'info', { action: 'Undo', onaction: undo, ms: 10000 });
      }), { kind: 'danger-quiet', ico: 'trash' }),
      button('Done', () => { selecting = false; sel.clear(); draw(); }, { kind: 'primary' }));
  }
  const tools = h('div.toolbar');
  function drawTools() {
    clear(tools, h('div.search-inline', icon('search', 18), input),
      select(Object.entries(E.SORTS).map(([k, [l]]) => [k, l]), st.sort, (v) => { st.sort = v; draw(); }, { 'aria-label': 'Sort' }),
      select([['', 'All words'], ['fav', 'Favorites'], ['hard', 'Difficult'], ['custom', 'Custom entries'], ['basic', 'Missing details']], st.flag, (v) => { st.flag = v; draw(); }, { 'aria-label': 'Show' }),
      select([[0, 'Any level'], ...LEVELS.slice(1).map((l, i) => [i + 1, l])], st.level, (v) => { st.level = +v; draw(); }, { 'aria-label': 'CEFR level' }),
      button('Select', () => { selecting = !selecting; sel.clear(); draw(); }, { ico: 'check' }), createButton());
  }
  drawTools();
  const filt = categoryFilter(ctx, () => { draw(); });
  draw();
  ctx.on(['entries', 'personal', 'categories', 'settings'], debounce(() => ctx.alive() && draw(), 60));
  return h('div.page.words', h('h1', 'My words'), tools, filt,
    feature('categories') ? h('label.match', select([['any', 'In any of these'], ['all', 'In all of these']], st.match, (v) => { st.match = v; draw(); }, { 'aria-label': 'How to combine categories' })) : null,
    h('div.list-head', count), bulk, h('div.list-wrap', listBox, thumb));
}

export function pickCategory(title, run, onlyFrom) {
  const cats = onlyFrom ? C.list().filter((c) => onlyFrom.some((e) => e.cats?.includes(c.id))) : C.list();
  return dialog({ title, body: (close) => (cats.length ? h('div.cat-filter', cats.map((c) => catTag(c, { onclick: async () => { await run(c.id); close(true); } }))) : h('p', onlyFrom ? 'None of the selected words has a category.' : 'Create a category first.')) });
}
export { menuButton, fmtDate };
