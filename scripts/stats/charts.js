// The two chart forms of the app, in plain HTML. Used on Progress and for quiz results.

import { h, clear, plural } from '../core/util.js';

const niceMax = (n) => { const p = 10 ** Math.floor(Math.log10(Math.max(n, 1))); return [1, 2, 5, 10].map((k) => k * p).find((x) => x >= n) || 5; };

/**
 * Column chart: one series, hover and keyboard tooltips, and a table alternative.
 * data: [{ v, label, full, tip?, href? }]. With `percent` the axis runs from 0 to 100%.
 */
export function columns({ title, note, data, unit, every, percent = false, heading = 'h2' }) {
  const max = percent ? 100 : Math.max(4, niceMax(Math.max(...data.map((d) => d.v))));
  const says = (d) => (percent ? `${d.v}%` : plural(d.v, unit));
  const tip = h('div.tip', { hidden: true });
  const plot = h('div.plot', { role: 'group', 'aria-label': title },
    h('div.grid-lines', [1, 0.5, 0].map((f) => h('span', { style: { bottom: f * 100 + '%' } }, h('i', String(max * f) + (percent ? '%' : ''))))),
    h('div.cols', data.map((d) => {
      const show = () => { tip.hidden = false; clear(tip, h('b', d.tip || says(d)), h('span', d.full)); const r = col.getBoundingClientRect(), p = plot.getBoundingClientRect(); tip.style.left = Math.min(Math.max(r.left - p.left + r.width / 2, 60), p.width - 60) + 'px'; };
      const col = h('div.col', { role: 'img', tabIndex: d.v || percent ? 0 : -1, 'aria-label': `${d.full}: ${says(d)}`, onmouseenter: show, onfocus: show, onmouseleave: () => { tip.hidden = true; }, onblur: () => { tip.hidden = true; } }, h('i', { style: { height: `${(100 * d.v) / max}%`, minHeight: percent ? '2px' : null } }));
      return col;
    })), tip);
  return h('figure.chart', h('figcaption', h(heading, title), note ? h('p.muted', note) : null), plot, h('div.x-axis', data.map((d, i) => h('span', i % every === 0 ? d.label : ''))),
    h('details', h('summary', 'Show as a table'), h('div.table-wrap', h('table.forms', h('tbody', data.filter((d) => d.v || percent).map((d) => h('tr', h('th', { scope: 'row' }, d.full), h('td', percent && d.tip ? d.tip : says(d)))))))));
}
/** Horizontal bars with the name and number written out. `text` replaces the number. */
export function bars(rows, { max = Math.max(1, ...rows.map((r) => r.v)) } = {}) {
  return h('div.bars' + (rows.some((r) => r.text) ? '.wide' : ''), rows.map((r) => h('div.bar-row', h('span.bar-name', r.name), h('span.bar-track', h('i', { style: { width: `${(100 * r.v) / max}%`, ...(r.style || {}) } })), h('span.bar-value', r.text || r.v.toLocaleString('en')))));
}
