// Progress: every number here is counted from saved entries and recorded answers.

import { h, clear, plural, addDays, dayKey, debounce, fmtDate } from '../core/util.js';
import { emptyState, catTag } from '../core/ui.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import * as F from '../flashcards/scheduler.js';
import * as store from '../core/store.js';
import { categoryVars } from '../categories/color.js';
import { LEVELS } from '../dictionary/lexicon.js';
import { events, byDay, streaks, latest } from './history.js';
import { feature } from '../settings/settings.js';

const niceMax = (n) => { const p = 10 ** Math.floor(Math.log10(Math.max(n, 1))); return [1, 2, 5, 10].map((k) => k * p).find((x) => x >= n) || 5; };

/** Column chart in plain HTML: one series, hover and keyboard tooltips, and a table alternative. */
function columns({ title, note, data, unit, every }) {
  const max = Math.max(4, niceMax(Math.max(...data.map((d) => d.v))));
  const tip = h('div.tip', { hidden: true });
  const plot = h('div.plot', { role: 'group', 'aria-label': title },
    h('div.grid-lines', [1, 0.5, 0].map((f) => h('span', { style: { bottom: f * 100 + '%' } }, h('i', String(max * f))))),
    h('div.cols', data.map((d) => {
      const show = () => { tip.hidden = false; clear(tip, h('b', d.tip || plural(d.v, unit)), h('span', d.full)); const r = col.getBoundingClientRect(), p = plot.getBoundingClientRect(); tip.style.left = Math.min(Math.max(r.left - p.left + r.width / 2, 60), p.width - 60) + 'px'; };
      const col = h('div.col', { role: 'img', tabIndex: d.v ? 0 : -1, 'aria-label': `${d.full}: ${plural(d.v, unit)}`, onmouseenter: show, onfocus: show, onmouseleave: () => { tip.hidden = true; }, onblur: () => { tip.hidden = true; } }, h('i', { style: { height: `${(100 * d.v) / max}%` } }));
      return col;
    })), tip);
  return h('figure.chart', h('figcaption', h('h2', title), note ? h('p.muted', note) : null), plot, h('div.x-axis', data.map((d, i) => h('span', i % every === 0 ? d.label : ''))),
    h('details', h('summary', 'Show as a table'), h('div.table-wrap', h('table.forms', h('tbody', data.filter((d) => d.v).map((d) => h('tr', h('th', { scope: 'row' }, d.full), h('td', plural(d.v, unit)))))))));
}
/** Horizontal bars with the name and number written out. */
function bars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return h('div.bars', rows.map((r) => h('div.bar-row', h('span.bar-name', r.name), h('span.bar-track', h('i', { style: { width: `${(100 * r.v) / max}%`, ...(r.style || {}) } })), h('span.bar-value', r.v.toLocaleString('en')))));
}

export function statsPage(ctx) {
  if (!feature('statistics')) return emptyState('Statistics are turned off', 'Your history is still being recorded. Turn the page on again in Settings.', h('a.btn.primary', { href: '#/settings' }, 'Open Settings'));
  const root = h('div.page');
  function draw() {
    const all = E.all();
    const ev = events();
    const days = byDay(ev);
    const st = streaks(days);
    const last = latest(ev);
    const here = [...last].filter(([id]) => E.get(id));
    const remembered = here.filter(([, e]) => e.ok).length;
    const mature = store.all('cards').filter((c) => E.get(c.id) && F.isMature(c)).length;
    const cell = (v, l, t) => h('div', { title: t }, h('dt', l), h('dd', v));
    const spell = new Set(all.map((e) => e.key)).size;
    if (!all.length) return clear(root, h('h1', 'Progress'), emptyState('Nothing to count yet', 'Look up some words and review them. This page fills in as you go.', h('a.btn.primary', { href: '#/' }, 'Look up a word')));

    const today = dayKey();
    const daily = Array.from({ length: 30 }, (_, i) => { const k = addDays(today, i - 29); const d = days.get(k); const t = new Date(k + 'T12:00'); return { v: d?.total || 0, label: t.toLocaleDateString('en', { day: 'numeric', month: 'short' }), full: t.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }), tip: d ? `${plural(d.total, 'answer')}, ${d.ok} right` : 'No study' }; });
    const dow = (new Date().getDay() + 6) % 7;
    const weekly = Array.from({ length: 12 }, (_, i) => { const start = addDays(today, -dow - 7 * (11 - i)); let v = 0, ok = 0; for (let j = 0; j < 7; j++) { const d = days.get(addDays(start, j)); if (d) { v += d.total; ok += d.ok; } } const t = new Date(start + 'T12:00'); const l = t.toLocaleDateString('en', { day: 'numeric', month: 'short' }); return { v, label: l, full: `Week of ${l}`, tip: v ? `${plural(v, 'answer')}, ${ok} right` : 'No study' }; });

    const counts = C.counts();
    const byCat = C.list().map((c) => ({ name: catTag(c, { href: `#/category/${c.id}` }), v: counts.get(c.id) || 0, style: { background: categoryVars(c)['--cat'] } })).filter((r) => r.v).sort((a, b) => b.v - a.v);
    const lv = LEVELS.slice(1).map((l, i) => { const e = all.filter((x) => x.lv === i + 1); const est = e.filter((x) => x.lvEst).length; return { name: h('span', l, est ? h('small', ` ${est} est.`) : null), v: e.length }; });
    const none = all.filter((e) => !e.lv).length;
    if (none) lv.push({ name: 'No level', v: none });

    const srs = ev.filter((e) => e.m === 'srs');
    const recent = ev.filter((e) => e.t > Date.now() - 30 * 86400000);
    const rate = (l) => (l.length ? `${Math.round((100 * l.filter((e) => e.ok).length) / l.length)}%` : 'no answers yet');
    const trouble = Object.entries(ev.reduce((m, e) => { if (E.get(e.id)) { (m[e.id] ||= [0, 0])[e.ok ? 0 : 1]++; } return m; }, {})).filter(([, [, bad]]) => bad >= 2).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8);

    clear(root, h('h1', 'Progress'),
      h('dl.figures.big', cell(all.length.toLocaleString('en'), all.length === spell ? 'entries' : `entries for ${plural(spell, 'word')}`), cell(String(here.length), 'studied', 'Entries you have answered at least once'), cell(String(remembered), 'remembered', 'Your latest answer was right'), cell(String(mature), 'well learned', 'The memory should last three weeks or longer'), cell(String(F.dueEntries().length), 'need review'), cell(plural(st.current, 'day'), 'current streak'), cell(plural(st.longest, 'day'), 'longest streak')),
      columns({ title: 'Daily activity', note: 'Flashcard answers per day, last 30 days', data: daily, unit: 'answer', every: 6 }),
      columns({ title: 'Weekly activity', note: 'Flashcard answers per week, last 12 weeks', data: weekly, unit: 'answer', every: 2 }),
      h('div.two', h('section.chart', h('h2', 'Words by category'), h('p.muted', 'A word can be in several.'), byCat.length ? bars(byCat) : h('p.muted', 'No categories in use.')),
        h('section.chart', h('h2', 'Words by CEFR level'), h('p.muted', '\u201cest.\u201d marks levels estimated from word frequency.'), bars(lv))),
      h('div.two', h('section.chart', h('h2', 'Flashcard performance'),
        h('dl.figures', cell(rate(recent), 'right, last 30 days'), cell(rate(ev), 'right, all time'), cell(ev.length.toLocaleString('en'), 'answers in total')),
        srs.length ? [h('h3.sub', 'Grades in spaced repetition'), bars(F.RATINGS.map(([v, l]) => ({ name: l, v: srs.filter((e) => e.r === v).length })))] : null),
      h('section.chart', h('h2', 'Words that keep slipping'), trouble.length ? h('ul.plain', trouble.map(([id, [ok, bad]]) => h('li', h('a', { href: E.href(E.get(id)) }, E.titleOf(E.get(id))), h('span.muted', ` forgotten ${bad} of ${ok + bad} times`)))) : h('p.muted', 'None yet. Words you forget twice or more show up here.'))),
      h('section.chart', h('h2', 'Learning history'), days.size ? h('div.table-wrap', h('table.forms.history', h('thead', h('tr', ['Day', 'Answers', 'Right', 'Words'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', [...days].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 60).map(([k, d]) => h('tr', h('th', { scope: 'row' }, fmtDate(new Date(k + 'T12:00'))), h('td', d.total), h('td', d.ok), h('td', d.ids.size)))))) : h('p.muted', 'No study sessions recorded yet.')));
    return null;
  }
  draw();
  ctx.on(['entries', 'cards', 'studyHistory', 'categories'], debounce(() => ctx.alive() && draw(), 100));
  return root;
}
