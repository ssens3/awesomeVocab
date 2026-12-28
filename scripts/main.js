// Start-up: open the storage, draw the frame, register the pages, then connect the account.

import { h, clear } from './core/util.js';
import * as store from './core/store.js';
import { route, start, currentPath, go, query } from './core/router.js';
import { icon, iconButton, toast } from './core/ui.js';
import { applyTheme } from './settings/theme.js';
import { settings, update, feature } from './settings/settings.js';
import * as lexicon from './dictionary/lexicon.js';
import * as C from './categories/categories.js';
import * as F from './flashcards/scheduler.js';
import * as auth from './firebase/auth.js';
import * as sync from './firebase/sync.js';
import * as quota from './quota/quota.js';
import { meter } from './quota/meter.js';
import { isConfigured } from './firebase/config.js';
import { enter, signInFlow } from './firebase/account.js';
import { searchBar } from './search/search-bar.js';
import { homePage } from './home/home-page.js';
import { searchPage } from './search/search-page.js';
import { wordsPage } from './entries/entry-list.js';
import { entryPage } from './entries/entry-page.js';
import { categoriesPage, categoryPage } from './categories/category-pages.js';
import { deckPage, isDeck, sessionPage } from './flashcards/study-page.js';
import { exercisePage, quizHomePage } from './exercise/exercise-page.js';
import { setEditorPage } from './exercise/set-editor.js';
import { runPage, resultPage } from './exercise/quiz-page.js';
import { resultsPage } from './exercise/results.js';
import { statsPage } from './stats/stats-page.js';
import { ipaPage } from './ipa/ipa-page.js';
import { morphologyPage } from './morphology/morphology-page.js';
import { partReviewPage } from './morphology/review.js';
import { backupPage } from './backup/backup-page.js';
import { settingsPage } from './settings/settings-page.js';
import { privacyPage } from './settings/privacy-page.js';
import { render } from './core/router.js';

route('/', homePage);
route('/search', searchPage);
route('/words', wordsPage);
route('/word/:id', entryPage);
route('/categories', categoriesPage);
route('/category/:id', categoryPage);
route('/exercise', (ctx) => (isDeck(ctx.query.source) ? deckPage(ctx) : exercisePage(ctx)));
route('/exercise/session', sessionPage);
route('/exercise/quiz', quizHomePage);
route('/exercise/run', runPage);
route('/exercise/result/:id', resultPage);
route('/exercise/results', resultsPage);
route('/exercise/new', setEditorPage);
route('/exercise/edit/:id', setEditorPage);
// the page was called Study until version 5: bookmarks and links from open tabs still work
route('/study', (ctx) => { go('/exercise' + query(ctx.query), { replace: true }); });
route('/study/session', () => { go('/exercise/session', { replace: true }); });
route('/ipa', ipaPage);
route('/morphology', morphologyPage);
route('/morphology/review', partReviewPage);
route('/progress', statsPage);
route('/backup', backupPage);
route('/settings', settingsPage);
route('/privacy', privacyPage);

const NAV = [
  ['/', 'Home', 'home'], ['/words', 'My words', 'book'], ['/exercise', 'Exercise', 'cards', 'flashcards'], ['/categories', 'Categories', 'tags', 'categories'],
  ['/ipa', 'IPA', 'ipa', 'ipaGuide'], ['/morphology', 'Morphology', 'blocks', 'morphology'], ['/progress', 'Progress', 'chart', 'statistics'], ['/backup', 'Import and export', 'archive'], ['/settings', 'Settings', 'gear'],
];
const TABS = ['/', '/words', '/exercise', '/categories', '/ipa']; // shown in the bar at the bottom of a phone; the rest sit under More
const section = (p) => (p.startsWith('/word') ? '/words' : p.startsWith('/categor') ? '/categories' : p.startsWith('/exercise') ? '/exercise' : p.startsWith('/morphology') ? '/morphology' : p);

function frame() {
  const nav = h('nav.side-nav', { 'aria-label': 'Main' });
  const tabs = h('nav.tab-bar', { 'aria-label': 'Main' });
  const foot = h('div.side-foot');
  const topAccount = h('div.top-account');
  const main = h('main', { id: 'main', tabIndex: -1 });
  const topSearch = h('div.top-search', searchBar(null));

  const link = ([p, label, ic], count) => h('a', { href: '#' + p, 'aria-current': section(currentPath()) === p ? 'page' : null, title: label }, icon(ic, 22), h('span', label), count ? h('b.badge', { 'aria-label': `${count} due` }, String(count)) : null);
  const draw = () => {
    const items = NAV.filter((n) => !n[3] || feature(n[3]));
    const due = feature('flashcards') ? F.dueEntries().length : 0;
    clear(nav, items.map((n) => link(n, n[0] === '/exercise' ? due : 0)));
    const extra = items.filter((n) => !TABS.includes(n[0]));
    clear(tabs, items.filter((n) => TABS.includes(n[0])).map((n) => link(n, n[0] === '/exercise' ? due : 0)),
      h('details.more-tab', h('summary', { 'aria-current': extra.some((n) => section(currentPath()) === n[0]) ? 'page' : null }, icon('more', 22), h('span', 'More')), h('div.more-sheet', extra.map((n) => link(n)))));
    topSearch.hidden = ['/', '/exercise/session', '/exercise/run', '/morphology/review'].includes(currentPath());
  };
  const drawAccount = () => {
    const u = auth.user;
    const st = sync.status;
    const label = u ? u.displayName || u.email : isConfigured() ? 'Sign in' : 'This device only';
    clear(foot, h('button.account', { type: 'button', onclick: () => (u || !isConfigured() ? go('/settings') : signInFlow()), title: u ? `${u.email}. ${st.message}` : st.message },
      u?.photoURL ? h('img', { src: u.photoURL, alt: '', width: 28, height: 28, referrerPolicy: 'no-referrer' }) : icon(u ? 'person' : isConfigured() ? 'person' : 'device', 22),
      h('span', h('b', label), h('small', { class: 'sync-' + st.state }, u ? st.message : isConfigured() ? 'to sync across devices' : 'not synced'))),
    iconButton('panel', 'Collapse or expand the menu', () => update({ navCollapsed: !settings().navCollapsed }).then(applyTheme), { class: 'collapse' }));
    clear(topAccount, u ? h('a', { href: '#/settings', 'aria-label': `Account. ${st.message}`, class: 'sync-dot sync-' + st.state }, u.photoURL ? h('img', { src: u.photoURL, alt: '', width: 30, height: 30, referrerPolicy: 'no-referrer' }) : icon('person', 24))
      : isConfigured() ? h('button.btn', { type: 'button', onclick: signInFlow }, 'Sign in') : null);
  };
  draw(); drawAccount();
  document.addEventListener('routed', () => { draw(); tabs.querySelector('details')?.removeAttribute('open'); });
  store.onChange((s) => { if (['settings', 'cards', 'entries'].some((c) => s.has(c))) draw(); if (s.has('settings')) applyTheme(); });
  auth.onUser(drawAccount);
  sync.onStatus(drawAccount);
  clear(document.getElementById('app'),
    h('aside.side', h('a.brand', { href: '#/' }, h('img', { src: 'assets/icon.svg', alt: '', width: 30, height: 30 }), h('span', 'awesomeVocab')), nav, h('div.side-end', meter({ small: true }), foot)),
    h('div.column', h('header.top', h('a.brand', { href: '#/' }, h('img', { src: 'assets/icon.svg', alt: '', width: 28, height: 28 }), h('span', 'awesomeVocab')), topSearch, topAccount), main), tabs);
  return main;
}

const remember = (id) => { try { if (id) localStorage.setItem('av-uid', id); else localStorage.removeItem('av-uid'); } catch { /* private mode */ } };
const remembered = () => { try { return localStorage.getItem('av-uid'); } catch { return null; } };

async function boot() {
  // Show the last account's local copy straight away; Firebase confirms the sign-in afterward.
  const last = isConfigured() && remembered();
  if (isConfigured()) quota.wait(); // until it is known who is signed in
  await store.open(last || 'guest');
  if (!last) await C.seed();
  applyTheme();
  const main = frame();
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  lexicon.init().catch((e) => toast(e.message, 'error', { ms: 15000 }));
  await start(main);

  if (isConfigured()) {
    let first = true;
    auth.onUser(async (u) => {
      const same = store.currentNamespace() === (u ? u.uid : 'guest');
      remember(u?.uid);
      try { await enter(u); } catch (e) { toast(e.message, 'error'); }
      if (!same || !first) render();
      first = false;
    });
    auth.init().catch((e) => { console.error(e); quota.assume(store.currentNamespace()); toast(navigator.onLine ? `Sign-in could not start: ${e.message}` : 'You are offline. Your saved words are still here.', 'warn', { ms: 9000 }); });
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').then(async () => {
      // hand the files this page used to the worker, so the next start works offline too
      const reg = await navigator.serviceWorker.ready;
      reg.active.postMessage({ keep: [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin))] });
    }).catch(() => {});
  }
}

boot().catch((e) => {
  console.error(e);
  clear(document.getElementById('app'), h('div.boot-error', h('h1', 'awesomeVocab could not start'), h('p', e.message), h('p', 'Private windows in some browsers block storage. Try a normal window, or close other awesomeVocab tabs and reload.'), h('button.btn.primary', { type: 'button', onclick: () => location.reload() }, 'Reload')));
});
