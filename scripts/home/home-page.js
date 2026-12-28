// Home: the search box first, then whichever panels you keep switched on.

import { h, clear, plural, debounce, dayKey, ago } from '../core/util.js';
import { icon, button, iconButton, spinner, dialog, toast } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { createCustom } from '../entries/custom-form.js';
import { searchBar, categoryFilter } from '../search/search-bar.js';
import { entryRow, levelBadge } from '../entries/entry-list.js';
import { categoryCard } from '../categories/category-pages.js';
import * as F from '../flashcards/scheduler.js';
import { begin } from '../flashcards/study-page.js';
import { recommend, exclude } from '../flashcards/recommend.js';
import { byDay, streaks, latest, events } from '../stats/history.js';
import { settings, update, feature, DASHBOARD } from '../settings/settings.js';
import { meter } from '../quota/meter.js';
import * as auth from '../firebase/auth.js';
import { isConfigured } from '../firebase/config.js';
import { signInFlow } from '../firebase/account.js';

const NEEDS = { review: 'flashcards', due: 'flashcards', studied: 'flashcards', recommended: 'recommendations', categories: 'categories', stats: 'statistics' };
const panel = (title, link, ...kids) => h('section.dash', h('div.dash-head', h('h2', title), link ? h('a', { href: link[1] }, link[0]) : null), kids);

const PANELS = {
  review() {
    const due = F.dueEntries().length, fresh = Math.min(F.newEntries().length, F.newAllowance());
    if (!due && !fresh) return E.all().length ? panel('Flashcard review', null, h('p', 'You are up to date. Reviews appear here when words are due.')) : null;
    return h('section.dash.review-card', h('div', h('h2', due ? `${plural(due, 'word')} to review` : `${plural(fresh, 'new word')} to learn`), h('p', due && fresh ? `And ${plural(fresh, 'new word')} for today.` : due ? 'Reviewing now is easier than relearning later.' : 'Start with a short session.')), button('Start review', () => begin({ source: 'due', mode: 'srs' }), { kind: 'primary', ico: 'cards' }));
  },
  reminders() {
    const today = dayKey();
    const list = E.all().map((e) => ({ e, r: E.personal(e.id).remind })).filter((x) => x.r?.date && x.r.date <= today);
    return list.length ? panel('Reminders', null, h('ul.plain.reminders', list.map(({ e, r }) => h('li', h('a', { href: E.href(e) }, E.titleOf(e)), h('span', r.text || 'Look at this word again'), button('Done', () => E.setPersonal(e.id, { remind: null }), { kind: 'quiet' }))))) : null;
  },
  recent() { const l = E.search({ sort: 'new' }).slice(0, 6); return l.length ? panel('Recently added', ['All words', '#/words'], h('div.rows', l.map((e) => entryRow(e, { compact: true })))) : null; },
  studied() {
    const m = [...latest()].sort((a, b) => b[1].t - a[1].t).map(([id, ev]) => [E.get(id), ev]).filter(([e]) => e).slice(0, 6);
    return m.length ? panel('Recently studied', null, h('ul.plain.studied', m.map(([e, ev]) => h('li', icon(ev.ok ? 'check' : 'x', 16), h('a', { href: E.href(e) }, E.titleOf(e)), h('span.muted', `${ev.m === 'quiz' ? (ev.ok ? 'right in a quiz' : 'wrong in a quiz') : ev.ok ? 'remembered' : 'forgotten'} ${ago(ev.t)}`))))) : null;
  },
  due() { const l = F.dueEntries().slice(0, 8); return l.length ? panel('Words needing review', null, h('div.rows', l.map((e) => entryRow(e, { compact: true })))) : null; },
  favorites() { const l = E.search({ flag: 'fav', sort: 'new' }).slice(0, 6); return l.length ? panel('Favorite words', ['All favorites', '#/words?flag=fav'], h('div.rows', l.map((e) => entryRow(e, { compact: true })))) : null; },
  categories() { const n = C.counts(); const l = C.list().filter((c) => n.get(c.id)).sort((a, b) => n.get(b.id) - n.get(a.id)).slice(0, 4); return l.length ? panel('Categories', ['All categories', '#/categories'], h('div.cat-grid.small', l.map((c) => categoryCard(c, n.get(c.id), 'h3')))) : null; },
  stats() {
    if (!E.all().length) return null;
    const days = byDay(), s = streaks(days), t = days.get(dayKey());
    const ev = events().slice(-200);
    const cell = (v, l) => h('div', h('dt', l), h('dd', v));
    return panel('Learning statistics', ['Progress', '#/progress'], h('dl.figures', cell(E.all().length.toLocaleString('en'), 'entries'), cell(String(t?.total || 0), 'answers today'), cell(plural(s.current, 'day'), 'current streak'), cell(ev.length ? `${Math.round((100 * ev.filter((e) => e.ok).length) / ev.length)}%` : 'none yet', ev.length ? `right, last ${ev.length} answers` : 'answers')));
  },
  recommended(ctx) {
    const box = h('div', spinner('Choosing words'));
    const later = new Set();
    const load = async () => {
      const l = await recommend(6, { skip: later });
      if (!ctx.alive()) return;
      clear(box, l.length ? h('ul.plain.recs', l.map((r) => h('li', h('div', h('p', h('b', r.w), levelBadge({ lv: r.level, lvEst: r.estimated }), h('span.pos', r.pos)), h('p', r.gloss), h('small.muted', r.reason)),
        h('div.rec-actions', iconButton('plus', `Add ${r.w}`, () => go('/search' + query({ q: r.w, t: Date.now().toString(36) }))), iconButton('x', `Do not suggest ${r.w} again`, async () => { await exclude(r.w); toast(`${r.w} will not be suggested again.`); load(); })))) ) : h('p.muted', 'Look up a few words and suggestions will appear here.'));
    };
    load().catch(() => clear(box, h('p.muted', 'Suggestions could not be loaded.')));
    return panel('Recommended words', ['Study them', '#/exercise?source=recommended'], box);
  },
};

export function homePage(ctx) {
  const box = h('div.dashboard');
  let recNode = null; // kept between redraws so it does not flicker
  const draw = () => {
    clear(box, settings().dashboard.filter((x) => x.on && (!NEEDS[x.id] || feature(NEEDS[x.id]))).map(({ id }) => {
      const n = id === 'recommended' ? (recNode ||= PANELS.recommended(ctx)) : PANELS[id](ctx);
      if (n) n.dataset.panel = id;
      return n;
    }));
  };
  draw();
  ctx.on(['entries', 'personal', 'cards', 'categories', 'categoryImages', 'studyHistory', 'settings'], debounce(() => ctx.alive() && draw(), 80));
  return h('div.page.home', h('section.hero', h('h1', { dataset: { title: 'Home' } }, 'What word did you meet?'), searchBar(ctx, { big: true }), h('p.muted.under-search', 'Words, phrases and idioms all work. Not in any dictionary? ', h('button.link', { type: 'button', onclick: () => createCustom() }, 'Create custom entry')), categoryFilter(ctx), meter()),
    signInCard(ctx),
    E.all().length ? null : h('p.welcome', 'Every word you look up is saved with its meanings, and turns into a flashcard. Separate several words with commas.'),
    box, h('div.row.center', button('Arrange this page', arrange, { kind: 'quiet', ico: 'panel' })));
}

/** For visitors: what an account is good for. Gone once signed in. */
function signInCard(ctx) {
  const box = h('div');
  const draw = () => {
    box.hidden = !isConfigured() || !auth.known || !!auth.user;
    if (box.hidden) clear(box);
    else clear(box, h('section.review-card.sign-in-card', h('div', h('h2', 'Keep a dictionary of your own'), h('p', 'Sign in with Google to save your words in your own private account and find them on every device. It is free. ', h('a', { href: '#/privacy' }, 'What is stored'))), button('Sign in with Google', signInFlow, { kind: 'primary', ico: 'person' })));
  };
  draw();
  ctx.leave(auth.onUser(draw));
  return box;
}

export function arrange() {
  return dialog({ title: 'Arrange Home', body: () => dashboardEditor(), actions: [{ label: 'Done', kind: 'primary', value: true }] });
}
export function dashboardEditor() {
  const list = h('ul.plain.arrange');
  const save = (d) => update({ dashboard: d }).then(draw);
  const draw = () => {
    const d = settings().dashboard;
    clear(list, d.map((x, i) => { const name = DASHBOARD.find(([id]) => id === x.id)[1]; return h('li', h('label.check', h('input', { type: 'checkbox', checked: x.on, onchange: (ev) => save(d.map((y) => (y === x ? { ...y, on: ev.target.checked } : y))) }), name),
      h('span', iconButton('up', `Move ${name} up`, () => { const n = [...d]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; save(n); }, { disabled: i === 0 }), iconButton('down', `Move ${name} down`, () => { const n = [...d]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; save(n); }, { disabled: i === d.length - 1 }))); }));
  };
  draw();
  return list;
}
