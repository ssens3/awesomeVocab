// The category gallery, one category's own page, and the editor.

import { h, clear, plural, debounce } from '../core/util.js';
import { icon, button, catTag, dialog, field, toast, confirm, emptyState, select, menuButton, iconButton } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as store from '../core/store.js';
import * as C from './categories.js';
import * as E from '../entries/entries.js';
import { categoryVars, CATEGORY_PRESETS, toHex, mix } from './color.js';
import { readImage, draw as drawImage, encode, isSafeDataUrl, W, H } from './image.js';
import { lazyList, entryRow } from '../entries/entry-list.js';
import { feature } from '../settings/settings.js';
import { exportCategory } from '../backup/backup-page.js';

/** 16:9 cover: your image, or a plate with the category's colour and initial. */
export function cover(cat, { title = false } = {}) {
  const img = store.get('categoryImages', cat.id)?.data;
  const style = categoryVars(cat);
  const el = h('div.cover', { style });
  if (isSafeDataUrl(img)) el.append(h('img', { src: img, alt: '', width: W, height: H, loading: 'lazy' }));
  else el.append(h('span.cover-letter', { 'aria-hidden': 'true' }, [...cat.name][0].toUpperCase()), h('span.cover-letter.small', { 'aria-hidden': 'true' }, [...cat.name][0].toLowerCase()));
  if (title) el.append(h('span.cover-title', cat.name));
  return el;
}
export function categoryCard(cat, count, heading = 'h2') {
  return h('a.cat-card', { href: `#/category/${encodeURIComponent(cat.id)}`, style: categoryVars(cat), dataset: { cat: cat.id } }, cover(cat),
    h('div.cat-card-body', h(heading, catTag(cat)), h('p.muted', cat.description || ''), h('p.count', plural(count, 'word'))));
}
const off = () => emptyState('Categories are turned off', 'Turn them on again in Settings. Nothing was deleted.', h('a.btn.primary', { href: '#/settings' }, 'Open Settings'));

export function categoriesPage(ctx) {
  if (!feature('categories')) return off();
  const grid = h('div.cat-grid');
  const draw = () => { const n = C.counts(); clear(grid, C.list().map((c) => categoryCard(c, n.get(c.id) || 0)), C.list().length ? null : emptyState('No categories', 'Create one to start grouping your words.')); };
  draw();
  ctx.on(['categories', 'categoryImages', 'entries'], debounce(() => ctx.alive() && draw(), 50));
  return h('div.page', h('div.title-row', h('h1', 'Categories'), button('New category', async () => { const id = await editCategory(); if (id) go(`/category/${encodeURIComponent(id)}`); }, { kind: 'primary', ico: 'plus' })), grid);
}

export function categoryPage(ctx) {
  if (!feature('categories')) return off();
  const id = ctx.params.id;
  const st = { q: '', sort: 'az' };
  const root = h('div.page');
  const listBox = h('div');
  const head = h('div');
  const input = h('input', { type: 'search', placeholder: 'Find in this category', 'aria-label': 'Find in this category', oninput: debounce(() => { st.q = input.value; drawList(); }, 120) });
  function drawHead() {
    const c = C.byId(id);
    if (!c) return;
    const n = C.entriesIn(id).length;
    clear(head, h('div.cat-hero', { style: categoryVars(c) }, cover(c), h('div.cat-hero-text', h('h1', { dataset: { title: c.name } }, catTag(c)), c.description ? h('p', c.description) : null, h('p.muted', plural(n, 'word')),
      h('div.row', feature('flashcards') ? button('Study this category', () => go('/study' + query({ source: 'cat:' + id })), { kind: 'primary', ico: 'cards', disabled: !n }) : null, button('Add words', () => addWords(id), { ico: 'plus' }), button('Edit', () => editCategory(id), { ico: 'edit' }),
        menuButton('More', () => [{ label: 'Export as text', ico: 'archive', run: () => exportCategory(c) }, { label: 'Delete category', ico: 'trash', danger: true, run: () => del(c) }])))));
  }
  function drawList() {
    const rows = E.search({ q: st.q, sort: st.sort, cats: [id] });
    clear(listBox, rows.length ? lazyList(rows, (e) => h('div.row-with-action', entryRow(e), iconButton('x', `Remove ${E.titleOf(e)} from this category`, async () => {
      await C.dropEntries([e], id);
      toast(`${E.titleOf(e)} removed from this category. It is still in your dictionary.`, 'info', { action: 'Undo', onaction: () => C.addEntries([E.get(e.id)], id) });
    }))) : st.q ? emptyState('Nothing matches', 'Try a shorter search.') : emptyState('No words here yet', 'Add words you have saved, or let new words be sorted here automatically.', button('Add words', () => addWords(id), { kind: 'primary', ico: 'plus' })));
  }
  async function del(c) {
    const n = C.entriesIn(id).length;
    if (!await confirm(`Delete \u201c${c.name}\u201d?`, n ? `${plural(n, 'word')} will lose this tag. The words themselves stay in your dictionary.` : 'It has no words in it.', 'Delete category', { danger: true })) return;
    await C.removeCategory(id);
    toast('Category deleted. Your words are still there.', 'good');
    go('/categories', { replace: true });
  }
  if (!C.byId(id)) return emptyState('This category does not exist', 'It may have been deleted on another device.', h('a.btn.primary', { href: '#/categories' }, 'All categories'));
  drawHead(); drawList();
  ctx.on(['categories', 'categoryImages', 'entries'], debounce(() => { if (ctx.alive() && C.byId(id)) { drawHead(); drawList(); } }, 50));
  add(root, h('p.crumb', h('a', { href: '#/categories' }, 'Categories')), head, h('div.toolbar', h('div.search-inline', icon('search', 18), input), select(Object.entries(E.SORTS).map(([k, [l]]) => [k, l]), st.sort, (v) => { st.sort = v; drawList(); }, { 'aria-label': 'Sort' })), listBox);
  return root;
}
const add = (el, ...k) => el.append(...k);

function addWords(id) {
  const chosen = new Set();
  const box = h('div.pick-list');
  const q = h('input', { type: 'search', placeholder: 'Find a word', 'aria-label': 'Find a word', oninput: () => draw() });
  const draw = () => {
    const rows = E.search({ q: q.value }).filter((e) => !e.cats?.includes(id)).slice(0, 200);
    clear(box, rows.length ? rows.map((e) => h('label', h('input', { type: 'checkbox', checked: chosen.has(e.id), onchange: (ev) => { if (ev.target.checked) chosen.add(e.id); else chosen.delete(e.id); } }), h('span', h('b', E.titleOf(e)), h('small.muted', ` ${e.def}`)))) : h('p.muted', E.all().length ? 'Every matching word is already here.' : 'Your dictionary is empty.'));
  };
  draw();
  return dialog({ title: `Add words to ${C.byId(id).name}`, wide: true, body: h('div.form', q, box), actions: [{ label: 'Cancel' }, { label: 'Add', kind: 'primary', run: async () => { if (!chosen.size) throw new Error('Tick at least one word.'); await C.addEntries([...chosen].map(E.get), id); toast(`${plural(chosen.size, 'word')} added.`, 'good'); return true; } }] });
}

/** Create or edit. Resolves with the category id when saved. */
export function editCategory(id) {
  const c = id ? C.byId(id) : { name: '', color: CATEGORY_PRESETS[Math.floor(Math.random() * 12)], description: '', keywords: '' };
  const f = { name: c.name, color: c.color, color2: c.color2 || '', description: c.description || '', keywords: c.keywords || '' };
  let image = id ? store.get('categoryImages', id)?.data || null : null;
  let src = null; let fx = 0.5; let fy = 0.5; let imageTouched = false;
  const preview = h('div.edit-preview');
  const sample = h('div.tags');
  const canvas = h('canvas.cover-canvas', { 'aria-label': 'Cover preview. Drag to choose the visible part.' });
  const name = h('input', { type: 'text', value: f.name, maxLength: 40, oninput: () => { f.name = name.value; draw(); } });
  const hexIn = h('input', { type: 'text', value: f.color, maxLength: 7, spellcheck: false, oninput: () => { const v = toHex(hexIn.value); hexIn.setAttribute('aria-invalid', String(!v)); if (v) setColor(v, hexIn); } });
  const wheel = h('input', { type: 'color', value: f.color, 'aria-label': 'Pick a colour', oninput: () => setColor(wheel.value, wheel) });
  const wheel2 = h('input', { type: 'color', value: f.color2 || mix(f.color, '#ffffff', 0.5), 'aria-label': 'Second colour', oninput: () => { f.color2 = wheel2.value; draw(); } });
  const presets = h('div.swatches');
  function setColor(v, from) { f.color = v; if (from !== hexIn) hexIn.value = v; if (from !== wheel) wheel.value = v; hexIn.setAttribute('aria-invalid', 'false'); draw(); }
  function draw() {
    const shownCat = { id: id || 'new', name: f.name.trim() || 'New category', color: f.color, color2: f.color2 };
    const v = categoryVars(shownCat);
    clear(presets, CATEGORY_PRESETS.map((p) => h('button.swatch', { type: 'button', style: { background: p }, 'aria-label': p, 'aria-pressed': String(p === f.color), onclick: () => setColor(p) })));
    clear(sample, catTag(shownCat), catTag(shownCat, { pressed: true, onclick: () => {} }));
    if (src) { drawImage(canvas, src, fx, fy); clear(preview, h('div.cover', { style: v }, canvas)); } else if (image) clear(preview, h('div.cover', { style: v }, h('img', { src: image, alt: 'Current cover' })));
    else { const L = [...shownCat.name][0]; clear(preview, h('div.cover', { style: v }, h('span.cover-letter', L.toUpperCase()), h('span.cover-letter.small', L.toLowerCase()))); }
    tools.hidden = false;
    clear(tools, h('label.btn', icon('image', 18), image || src ? 'Replace image' : 'Upload image', h('input.sr', { type: 'file', accept: 'image/*', onchange: async (ev) => {
      const file = ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      try { src = await readImage(file); fx = fy = 0.5; imageTouched = true; draw(); } catch (e) { toast(e.message, 'error'); }
    } })), image || src ? button('Remove image', () => { src = null; image = null; imageTouched = true; draw(); }) : null, src ? h('small.muted', 'Drag the picture to choose what shows.') : null);
  }
  const tools = h('div.row');
  // drag to reposition the crop
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY, fx, fy }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!from || !src) return;
    const box = canvas.getBoundingClientRect();
    const k = Math.max(W / src.naturalWidth, H / src.naturalHeight);
    const ox = src.naturalWidth * k - W, oy = src.naturalHeight * k - H, s = W / box.width;
    if (ox > 1) fx = Math.min(1, Math.max(0, from.fx - ((e.clientX - from.x) * s) / ox));
    if (oy > 1) fy = Math.min(1, Math.max(0, from.fy - ((e.clientY - from.y) * s) / oy));
    drawImage(canvas, src, fx, fy);
  });
  canvas.addEventListener('pointerup', () => { from = null; });
  const grad = h('input', { type: 'checkbox', checked: !!f.color2, onchange: () => { f.color2 = grad.checked ? wheel2.value : ''; wheel2.disabled = !grad.checked; draw(); } });
  wheel2.disabled = !f.color2;
  draw();
  return dialog({
    title: id ? 'Edit category' : 'New category', wide: true,
    body: h('div.edit-cat', h('div', preview, tools, h('p.muted', 'How the tag looks:'), sample),
      h('div.form', field('Name', name), h('div.field', h('span.label', 'Colour'), presets, h('div.inline', wheel, hexIn)),
        h('label.check', grad, 'Blend the cover into a second colour', wheel2), h('small.hint', 'The blend is only for the cover. Tags and filters always use the main colour.'),
        field('Description', h('input', { type: 'text', value: f.description, maxLength: 120, oninput: (e) => { f.description = e.target.value; } })),
        field('Suggest for new words that mention', h('input', { type: 'text', value: f.keywords, maxLength: 200, placeholder: 'cook, kitchen, flavour', oninput: (e) => { f.keywords = e.target.value; } }), 'Optional, separated by commas. New words whose definition contains one of these get this category.'))),
    actions: [{ label: 'Cancel' }, { label: id ? 'Save changes' : 'Create category', kind: 'primary', run: async () => {
      const n = f.name.trim();
      if (!n) throw new Error('Give the category a name.');
      if (C.nameTaken(n, id)) throw new Error('You already have a category with that name.');
      const data = src ? encode(canvas) : null;
      const saved = await C.save(id, { ...f, name: n });
      if (data) await store.put('categoryImages', saved, { data, w: W, h: H });
      else if (imageTouched && !image && store.get('categoryImages', saved)) await store.remove('categoryImages', saved);
      return saved;
    } }],
  });
}
