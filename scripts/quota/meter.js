// "35/50 words used today": the counter, and the message when the day is full.
// Owners never see either.

import * as quota from './quota.js';
import { h, clear } from '../core/util.js';
import { icon, progressBar } from '../core/ui.js';

const drawn = new Set();
/** A counter that keeps itself up to date for as long as it is on the page. */
export function meter({ small = false } = {}) {
  const el = h('div.allowance' + (small ? '.small' : ''), { role: 'group', 'aria-label': 'Daily allowance' });
  el.small = small;
  paint(el, quota.info());
  drawn.add(new WeakRef(el));
  return el;
}
quota.onChange((i) => { for (const r of drawn) { const el = r.deref(); if (el) paint(el, i); else drawn.delete(r); } });

function paint(el, i) {
  el.hidden = !i.counted;
  if (!i.counted) return clear(el);
  el.classList.toggle('full', !i.left);
  return clear(el, h('p.allowance-line', h('b', quota.usedText(i)), h('span', i.left ? `${i.left} left` : 'Limit reached')),
    progressBar(i.used, i.limit, 'New words used today'),
    el.small ? null : h('p.muted', i.left ? `The count starts again ${quota.resetText(i)}.` : quota.limitText()));
}

/** What to do now that the day is full. */
export function limitNotice(text = quota.limitText(), { hint = true } = {}) {
  return h('div.notice.limit', { role: 'status' }, icon('clock', 20), h('div', h('p', text),
    hint && h('p.muted', 'Words you already have do not count, and you can study, edit and add meanings to them as much as you like.')));
}
