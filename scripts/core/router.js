// Hash router. Hash addresses (#/words) work on GitHub Pages without any server set-up.

import { h, clear } from './util.js';
import { onChange } from './store.js';
import { emptyState } from './ui.js';

const routes = [];
let outlet = null;
let cleanup = [];
let token = 0;

/** route('/word/:id', async (ctx) => node) */
export function route(pattern, page) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ re, keys, page, pattern });
}
export const go = (path, { replace = false } = {}) => { const u = '#' + path; if (replace) location.replace(u); else if (location.hash === u) render(); else location.hash = u; };
export const query = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) p.set(k, Array.isArray(v) ? v.join('.') : v); const s = p.toString(); return s ? '?' + s : ''; };
export const currentPath = () => (location.hash.slice(1) || '/').split('?')[0] || '/';

export function start(el) {
  outlet = el;
  addEventListener('hashchange', render);
  return render();
}

export async function render() {
  const my = ++token;
  cleanup.forEach((f) => f());
  cleanup = [];
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const mine = [];
  const ctx = {
    path, query: Object.fromEntries(new URLSearchParams(qs || '')), params: {},
    alive: () => my === token,
    /** run fn when one of these collections changes, until the page is left */
    on(cols, fn) { const off = onChange((s) => { if (cols.some((c) => s.has(c))) fn(); }); mine.push(off); },
    leave(fn) { mine.push(fn); },
  };
  let node;
  const r = routes.find((x) => x.re.test(path || '/'));
  try {
    if (!r) node = emptyState('This page does not exist', 'The address may be mistyped, or the page was removed.', h('a.btn.primary', { href: '#/' }, 'Go to Home'));
    else {
      const m = r.re.exec(path || '/');
      r.keys.forEach((k, i) => { ctx.params[k] = decodeURIComponent(m[i + 1]); });
      node = await r.page(ctx);
    }
  } catch (e) {
    console.error(e);
    node = emptyState('This page could not be opened', e.message || 'Something went wrong.', h('button.btn.primary', { type: 'button', onclick: render }, 'Try again'));
  }
  if (my !== token) { mine.forEach((f) => f()); return; }
  cleanup = mine;
  if (!node) return;
  clear(outlet, node);
  document.dispatchEvent(new CustomEvent('routed', { detail: path || '/' }));
  const title = outlet.querySelector('h1')?.dataset.title || outlet.querySelector('h1')?.textContent;
  document.title = title ? `${title} | awesomeVocab` : 'awesomeVocab';
  if (!ctx.query.keep) scrollTo(0, 0);
}
