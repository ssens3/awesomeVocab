// Reusable interface pieces: icons, toasts, dialogs, switches, chips.

import { h, clear, uid } from './util.js';
import { categoryVars } from '../categories/color.js';

// ---- icons (24px grid, drawn as strokes) ----------------------------------------
const P = {
  home: 'M4 11.5 12 5l8 6.5M6 10v9h12v-9M10 19v-5h4v5',
  book: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5v-15ZM5 20.5A2.5 2.5 0 0 0 7.5 21H19M9 7h6',
  cards: 'M7 7h12v13H7zM4 16V4h11',
  // exercise: a sheet with ticks, a line with a gap, two speech bubbles, a joined pair, ticked squares ...
  quiz: 'M5 3h14v18H5zM8.500 8l1.200 1.200L12 7M8.500 14.500l1.200 1.200 2.300-2.200M14.500 8.500H16M14.500 15H16',
  gap: 'M3 9h5M16 9h5M3 15h11M10 11.500h4',
  talk: 'M4 4h11v8H9l-3 3v-3H4zM18 9h2v8h-2v3l-3-3h-4',
  match: 'M4 7h5M15 7h5M4 17h5M15 17h5M9 7l6 10M9 17l6-10',
  multi: 'M4 4h6v6H4zM4 14h6v6H4zM5.500 7l1.200 1.200L9 5.800M14 7h6M14 17h6M5.500 17l1.200 1.200L9 15.800',
  context: 'M12 21s6-6.200 6-11a6 6 0 1 0-12 0c0 4.800 6 11 6 11ZM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  recall: 'M9 18h6M10 21h4M8.500 15a6 6 0 1 1 7 0v.500h-7z',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  tags: 'M4 4h7l9 9-7 7-9-9V4ZM8 8h.01',
  chart: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  archive: 'M4 7h16v13H4zM3 4h18v3H3zM9 12h6',
  // a mouth in profile with a sound wave
  ipa: 'M4 6c4-2 8-1 9 2 .5 1.700 0 2.500-1.500 3.500 1.500 1 2 2 1.500 3.500-1 3-5 4-9 2M8 11.500h3.500M16.500 8.500a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 11',
  // three joined pieces of a word
  blocks: 'M3 8h5v8H3zM8 6h8v12H8zM16 8h5v8h-5z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l5 5',
  x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', check: 'M5 12.5 10 17l9-10',
  star: 'M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 4Z',
  flag: 'M6 21V4M6 5h11l-2.5 4L17 13H6',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 21h4',
  play: 'M7 5v14l12-7L7 5Z', voice: 'M5 10v4h3l5 4V6l-5 4H5ZM16.5 9a4 4 0 0 1 0 6',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20c.8-3.6 3.6-5 7-5s6.200 1.400 7 5',
  edit: 'M5 19h3L19 8l-3-3L5 16v3ZM14 7l3 3', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
  refresh: 'M19 8a7.500 7.500 0 1 0 .7 6M19 4v4h-4', more: 'M5.500 12h.01M12 12h.01M18.500 12h.01', down: 'M6 9l6 6 6-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
  split: 'M12 21v-7M12 14 6 8M12 14l6-6M6 13V8h5M18 13V8h-5', merge: 'M12 3v7M12 10l-6 6M12 10l6 6M6 20v-4M18 20v-4',
  cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.500 4.300 4.300 0 0 1 17.500 18H7Z', device: 'M5 5h14v10H5zM3 19h18', shuffle: 'M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 5l2 2-2 2M18 15l2 2-2 2',
  link: 'M10 14 20 4M14 4h6v6M18 13v7H4V6h7', filter: 'M4 6h16M7 12h10M10 18h4', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', panel: 'M4 5h16v14H4zM9 5v14', up: 'M6 15l6-6 6 6', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.500 2',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('class', 'icon icon-' + name); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', P[name] || P.more);
  s.append(p);
  return s;
}

/** Button with an icon and, when `label` is hidden, an accessible name and tooltip. */
export function iconButton(name, label, onclick, props = {}) {
  return h('button.icon-btn', { type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(name));
}
export const button = (label, onclick, { kind = '', ico, ...props } = {}) => h('button.btn' + (kind ? '.' + kind : ''), { type: 'button', onclick, ...props }, ico && icon(ico, 18), label);

// ---- toasts --------------------------------------------------------------------------
let tray;
export function toast(message, kind = 'info', { action, onaction, ms = 5000 } = {}) {
  tray ||= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast.' + kind, h('span', message),
    action && h('button.link', { type: 'button', onclick: () => { t.remove(); onaction(); } }, action),
    iconButton('x', 'Dismiss', () => t.remove()));
  tray.append(t);
  while (tray.children.length > 3) tray.firstChild.remove();
  setTimeout(() => t.remove(), ms);
  return t;
}

// ---- dialogs ---------------------------------------------------------------------------
/** Opens a modal. `body` may be a node or a function that receives close(). Resolves with close()'s value. */
export function dialog({ title, body, actions = [], wide = false }) {
  return new Promise((resolve) => {
    let result;
    const close = (v) => { result = v; d.close(); };
    const id = 't' + uid();
    const content = typeof body === 'function' ? body(close) : body;
    const d = h('dialog.modal' + (wide ? '.wide' : ''), { 'aria-labelledby': id },
      h('header', h('h2', { id }, title), iconButton('x', 'Close', () => close())),
      h('div.modal-body', content),
      actions.length ? h('footer', actions.map((a) => button(a.label, async (ev) => {
        const b = ev.currentTarget;
        if (!a.run) return close(a.value);
        b.disabled = true;
        try { const v = await a.run(close); if (v !== false) close(v); } catch (e) { toast(e.message, 'error'); } finally { b.disabled = false; }
      }, { kind: a.kind || '' }))) : null);
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    d.addEventListener('click', (e) => { if (e.target === d) close(); });
    document.body.append(d);
    d.showModal();
  });
}
export const confirm = (title, message, yes, { danger = false } = {}) => dialog({ title, body: h('p', message), actions: [{ label: 'Cancel', value: false }, { label: yes, value: true, kind: danger ? 'danger' : 'primary' }] }).then(Boolean);

// ---- form pieces --------------------------------------------------------------------------
export function toggle(label, checked, onchange, hint) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked, onchange: () => onchange(input.checked) });
  return h('label.switch', h('span.switch-text', label, hint && h('small', hint)), input, h('span.track'));
}
export function field(label, input, hint) {
  const id = input.id || (input.id = 'f' + uid());
  return h('div.field', h('label', { htmlFor: id }, label), input, hint && h('small.hint', hint));
}
export const select = (options, value, onchange, props = {}) => h('select', { onchange: (e) => onchange(e.target.value), ...props }, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
export function segmented(label, options, value, onchange) {
  const name = 's' + uid();
  return h('fieldset.segmented', h('legend', { class: 'sr' }, label), options.map(([v, l]) => h('label', h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), h('span', l))));
}

// ---- category tags --------------------------------------------------------------------------
/** The one component that draws a category tag, so its color is identical everywhere. */
export function catTag(cat, { onclick, onremove, pressed, count, href } = {}) {
  const style = categoryVars(cat);
  const inner = [pressed ? icon('check', 14) : null, h('span', cat.name), count != null && h('span.count', String(count))];
  if (onclick) return h('button.tag', { type: 'button', style, 'aria-pressed': pressed == null ? null : String(!!pressed), onclick, dataset: { cat: cat.id } }, inner);
  if (onremove) return h('span.tag', { style, dataset: { cat: cat.id } }, inner, h('button', { type: 'button', 'aria-label': `Remove ${cat.name}`, onclick: onremove }, icon('x', 14)));
  return h(href ? 'a.tag' : 'span.tag', { style, href, dataset: { cat: cat.id } }, inner);
}

export function emptyState(title, text, ...actions) {
  return h('div.empty', h('h3', title), h('p', text), actions.length ? h('div.row', actions) : null);
}
export const spinner = (text = 'Loading') => h('div.loading', { role: 'status' }, h('span.dots', h('i'), h('i'), h('i')), h('span', text));
export function progressBar(value, max, label) { return h('div.progress', { role: 'progressbar', 'aria-valuenow': value, 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-label': label }, h('i', { style: { width: `${max ? (100 * value) / max : 0}%` } })); }

/** Small pop-up menu attached to a button. */
export function menuButton(label, items, { ico = 'more', text } = {}) {
  const pop = h('div.menu', { popover: 'auto' });
  const btn = h('button.' + (text ? 'btn' : 'icon-btn'), { type: 'button', title: label, 'aria-label': text ? null : label, 'aria-haspopup': 'menu', onclick: () => {
    clear(pop, items().filter(Boolean).map((i) => h('button.menu-item' + (i.danger ? '.danger' : ''), { type: 'button', onclick: () => { pop.hidePopover(); i.run(); } }, i.ico && icon(i.ico, 18), i.label)));
    const r = btn.getBoundingClientRect();
    pop.showPopover();
    const w = pop.offsetWidth, ht = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + ht + 8 > innerHeight ? Math.max(8, r.top - ht - 4) : r.bottom + 4) + 'px';
  } }, icon(ico), text);
  return h('span.menu-wrap', btn, pop);
}
