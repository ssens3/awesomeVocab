// The Morphology page: the roots, prefixes and suffixes in your words, each with its meaning,
// origin and sources. Laid out like the IPA page.

import { h, clear, uniq, debounce, plural, cap, collator, fmtDate } from '../core/util.js';
import { icon, button, segmented, select, dialog, emptyState, spinner } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as F from '../flashcards/scheduler.js';
import * as lexicon from '../dictionary/lexicon.js';
import { wordLink } from '../search/search-bar.js';
import { feature } from '../settings/settings.js';
import { plain } from './stems.js';
import * as R from './reference.js';
import * as M from './collection.js';
import { blocks, formula, kindName } from './blocks.js';
import { partQueue } from './review.js';

const wide = matchMedia('(min-width: 1000px)');
const TABS = [['r', 'Root words'], ['p', 'Prefixes'], ['s', 'Suffixes']];
const MANY = { r: 'root words', p: 'prefixes', s: 'suffixes' };
const INTRO = {
  r: 'A root carries the main meaning of a word. Most English roots come from Latin and Greek; others are English words themselves.',
  p: 'A prefix stands at the beginning of a word and changes its meaning.',
  s: 'A suffix stands at the end of a word. It often decides whether the word is a noun, verb, adjective, or adverb.',
};
// where a part comes from, as a heading
const GROUPS = ['Latin', 'Greek', 'Old English', 'French', 'English words', 'Other languages'];
const groupOf = (p) => (p.base ? 'English words' : /Latin/.test(p.lang) ? 'Latin' : /Greek/.test(p.lang) ? 'Greek' : /French|Norman/.test(p.lang) ? 'French' : /English/.test(p.lang) ? 'Old English' : 'Other languages');
const heading = (g) => (g === 'English words' ? 'English words that others are built on' : g === 'Old English' ? 'From older English' : g === 'Other languages' ? g : `From ${g}`);
const count = (c) => c.entries.length + c.searched.length;
const words = (c) => uniq(c.entries.map((x) => x.e.word.toLowerCase())).length;
const foreign = (p, t) => h('i.original', { lang: /Latin and Greek/.test(p.lang) ? null : /Greek/.test(p.lang) ? 'grc' : /Latin/.test(p.lang) ? 'la' : null }, t);

// ---- one part ------------------------------------------------------------------------------------------
function explain(p) {
  const says = p.meaning ? `\u201c${p.meaning}\u201d` : '';
  if (p.base) return 'A complete English word that other words are built on.';
  if (p.kind === 'r') return `The part of a word that carries its main meaning, here ${says}. Prefixes and suffixes around it make that meaning more precise.`;
  if (p.kind === 'p') return `It stands at the beginning of a word and adds the meaning ${says}.`;
  const makes = p.makes.length ? `Added to ${uniq(p.makes.map((m) => m[0])).join(' or ')}, it usually makes ${uniq(p.makes.map((m) => m[1])).join(' or ')}. ` : '';
  return `${makes}Its meaning: ${says}.`;
}

function detail(c, redraw) {
  const p = c.part;
  const inCollection = c.since != null;
  const star = h('button.icon-btn.flag-star', { type: 'button', 'aria-pressed': String(M.isFavorite(p.id)), title: 'Favorite', 'aria-label': 'Favorite', onclick: async () => { await M.setFavorite(p.id, !M.isFavorite(p.id)); star.setAttribute('aria-pressed', String(M.isFavorite(p.id))); } }, icon('star'));
  const src = (s) => h('a.src', { href: s.url, target: '_blank', rel: 'noopener' }, s.name);

  // meaning; for an English base word it comes from the bundled dictionary
  const meaning = h('p.part-meaning', p.meaning || h('span.muted', 'Looking it up'));
  const meaningNote = h('p.muted', p.special ? 'The meaning named in the etymology. It can be older than today\u2019s use of the word.' : null);
  if (p.base && !p.meaning) lexicon.record(p.name).catch(() => null).then((r) => { const s = r?.senses.find((x) => x.def); clear(meaning, s ? cap(s.def) : h('span.muted', 'No definition is available in the bundled dictionary.')); if (s) clear(meaningNote, 'As ', /^[aeiou]/.test(s.pos) ? 'an ' : 'a ', s.pos, ', from Open English WordNet.'); });

  // origin and original form
  const origin = [];
  if (p.base) origin.push(['Origin', p.lang === 'English' ? h('span.muted', 'not recorded in the sources used here') : p.lang], ...(p.origin ? [['Original form', [foreign(p, p.origin), p.says ? ` \u201c${p.says}\u201d` : '']]] : []));
  else {
    origin.push(['Origin', p.lang || h('span.muted', 'uncertain')]);
    if (p.origin) origin.push(['Original form', [foreign(p, p.origin.replace(/"([^"]*)"/g, '\u201c$1\u201d')), p.kind !== 'r' && p.says ? ` \u201c${p.says}\u201d` : '']]);
    if (p.kind === 'r' && p.from && p.says) origin.push(['Wiktionary says', [foreign(p, p.from), ` \u201c${p.says}\u201d`]]);
    if (p.path.length) origin.push(['On the way', `${[...p.path].reverse().join(', then ')}`]);
    if (p.via) origin.push(['Note', cap(p.via) + '.']);
    if (p.forms.length > 1) origin.push(['Also written', p.forms.slice(1).join(', ')]);
  }

  // your words
  const mine = uniq([...c.entries].sort((a, b) => collator.compare(a.e.word, b.e.word) || (a.e.order ?? 0) - (b.e.order ?? 0)), (x) => x.e.id);
  const list = h('ul.plain.part-words');
  const row = ({ e, a }) => {
    const x = a.items.find((y) => y.part?.id === p.id);
    return h('li', h('a', { href: E.href(e) }, E.titleOf(e)), a.items.length > 1 ? blocks(a.items, { small: true }) : h('span'), x?.u || a.many ? h('small.unsure', a.many ? 'several words are spelled this way' : 'uncertain') : null);
  };
  const draw = (n) => clear(list, mine.slice(0, n).map(row), mine.length > n ? h('li.more-item', button(`Show ${mine.length - n} more`, () => draw(mine.length), { kind: 'quiet' })) : null);
  draw(8);

  // how the meaning comes together, in up to three of your words where every part is known
  const clean = mine.filter(({ a }) => a.items.length > 1 && a.items.every((x) => x.part && !x.u) && !a.many);
  const worked = uniq(clean.filter(({ a }) => a.items.every((x) => x.part.meaning)).concat(clean), (x) => x.e.word.toLowerCase()).slice(0, 3);

  // more words with the same part, from the index
  const have = new Set(mine.map((x) => x.e.word.toLowerCase()));
  const more = R.examplesOf(p).filter((w) => !have.has(w.toLowerCase()) && !E.findByWord(w).length).slice(0, 8);
  const alike = R.lookalikes(p);
  const card = F.cardStatus(M.cardId(p.id));

  return h('div.ipa-detail.part-detail',
    h('div.ipa-top', h('div', h('h2.part-big', { class: p.kind }, h('span', p.name)), h('p.muted', cap(kindName(p)))), star),
    h('section', h('h3.sub', 'Meaning'), meaning, meaningNote.childNodes.length || p.base ? meaningNote : null),
    h('section', h('h3.sub', 'Where it comes from'), h('dl.facts', origin.map(([k, v]) => h('div', h('dt', k), h('dd', v)))),
      p.differs ? h('p.uncertain', icon('flag', 16), h('span', 'The word list and Wiktionary describe the source word differently. Both are shown so that you can compare.')) : null),
    h('section', h('h3.sub', 'What it does'), h('p', explain(p)),
      worked.length ? h('ul.plain.worked', worked.map(({ e, a }) => h('li', h('p', h('b.headword', E.shown(e)), ': ', formula(a.items)), h('p.muted', e.def)))) : null),
    h('section', h('h3.sub', mine.length ? `In your dictionary (${words(c)})` : 'In your dictionary'), mine.length ? list : h('p.muted', inCollection ? 'None of your words has this part right now.' : 'Not in your collection yet. It joins when you save a word that contains it.'),
      c.searched.length ? h('p.muted', 'Looked up but not saved: ', c.searched.map((w, i) => [i ? ', ' : '', wordLink(w)])) : null),
    more.length ? h('section', h('h3.sub', 'More words with it'), h('p.part-more', more.map((w, i) => [i ? ', ' : '', wordLink(w)])), h('p.muted', 'Their etymologies name the same part. Choose one to look it up.')) : null,
    alike.length ? h('section', h('h3.sub', 'Easy to confuse with'), h('ul.plain', alike.map((x) => h('li', h('button.link', { type: 'button', onclick: () => redraw(x.id) }, x.name), ` \u201c${x.meaning}\u201d`, x.lang ? h('small', ` ${x.lang}`) : null)))) : null,
    feature('flashcards') && inCollection ? h('section', h('h3.sub', 'Review'), h('p', card.text), card.detail ? h('p.muted', card.detail) : null, button('Review this part', () => go('/morphology/review' + query({ part: p.id })), { ico: 'cards' })) : null,
    h('section', h('h3.sub', 'Sources'), h('ul.plain.part-sources', p.sources.map((s) => h('li', src(s), h('small', ` ${s.license}`))), p.base && !p.special ? h('li', h('a.src', { href: 'https://en-word.net/', target: '_blank', rel: 'noopener' }, 'Open English WordNet'), h('small', ' CC BY 4.0')) : null),
      p.sources.filter((s) => !/deck/.test(s.name)).length < 2 && !p.base ? h('p.muted', 'Only one independent source was found for this part.') : null),
    inCollection && c.since ? h('p.muted', `In your collection since ${fmtDate(c.since)}.`) : null);
}

// ---- the page ------------------------------------------------------------------------------------------
export function morphologyPage(ctx) {
  const st = { tab: TABS.some(([k]) => k === ctx.query.tab) ? ctx.query.tab : 'r', id: ctx.query.part || '', show: 'all', sort: 'words', find: '' };
  let all = null; // the collection
  const chart = h('div.ipa-chart', spinner('Collecting the parts of your words'));
  const side = h('aside.panel.ipa-side', { 'aria-live': 'polite', 'aria-label': 'About this word part', tabIndex: -1, hidden: true });
  const tabs = h('div');
  const actions = h('div.part-actions');
  const open1 = new Set(); // groups shown in full
  let closeSheet = null;
  ctx.leave(() => closeSheet?.());

  /** Replace the list, keeping the keyboard focus on the part it was on. */
  const swap = (...nodes) => {
    const at = chart.contains(document.activeElement) ? document.activeElement.dataset.id : '';
    clear(chart, ...nodes);
    if (at) chart.querySelector(`[data-id="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
  };
  const remember = () => { if (ctx.alive()) history.replaceState(null, '', '#/morphology' + query({ part: st.id, tab: st.id || st.tab === 'r' ? '' : st.tab })); };
  const of = (id) => all.get(id) || (R.part(id) ? { part: R.part(id), entries: [], searched: [], since: null } : null);
  const inTab = (k = st.tab) => [...all.values()].filter((c) => c.part.kind === k);

  /** Show a part: beside the list on a wide screen, in a dialog on a narrow one. */
  function open(id, { user = true } = {}) {
    const c = of(id);
    if (!c) return;
    st.id = id;
    if (!st.find && c.part.kind !== st.tab) { st.tab = c.part.kind; drawTabs(); }
    remember();
    drawChart();
    const jump = (x) => open(x);
    if (wide.matches) {
      const inside = side.contains(document.activeElement); // a link in the panel leads to another part
      side.hidden = false; root.classList.remove('no-side'); clear(side, detail(c, jump));
      if (user) side.scrollTop = 0;
      if (inside) side.focus({ preventScroll: true });
      return;
    }
    if (closeSheet) { closeSheet.body.replaceChildren(detail(c, jump)); closeSheet.body.parentElement.scrollTop = 0; return; }
    const body = h('div');
    body.append(detail(c, jump));
    dialog({ title: 'About this word part', body: (close) => { closeSheet = () => close(); closeSheet.body = body; return body; } }).then(() => {
      closeSheet = null;
      if (!ctx.alive()) return;
      const last = st.id;
      st.id = '';
      remember();
      drawChart();
      (chart.querySelector(`[data-id="${CSS.escape(last)}"]`) || chart).focus?.();
    });
  }

  function tile(c) {
    const p = c.part, n = words(c);
    return h('button.part-tile.' + p.kind + (c.since == null ? '.only' : ''), { type: 'button', dataset: { id: p.id }, 'aria-pressed': String(st.id === p.id), onclick: () => open(p.id) },
      h('b', p.name), h('span.part-says', p.meaning || (p.origin ? `${p.lang} ${p.origin}` : 'English word')),
      h('small', c.since == null ? 'not collected yet' : n ? plural(n, 'word') : c.searched.length ? 'looked up' : 'no words now', M.isFavorite(p.id) ? h('span.fav', icon('star', 13), h('span.sr', ', favorite')) : null));
  }
  const ORDER = {
    words: (a, b) => count(b) - count(a) || collator.compare(plain(a.part.name), plain(b.part.name)),
    az: (a, b) => collator.compare(plain(a.part.name), plain(b.part.name)),
    new: (a, b) => (b.since || 0) - (a.since || 0),
  };
  function group(title, list, key = title) {
    if (!list.length) return null;
    const cap1 = 48;
    const shown = open1.has(key) ? list : list.slice(0, cap1);
    return h('section.ipa-group', h('h2', title, h('span.count', ` ${list.length}`)), h('div.part-tiles', shown.map(tile)),
      list.length > shown.length ? h('p', button(`Show ${list.length - shown.length} more`, () => { open1.add(key); drawChart(); }, { kind: 'quiet' })) : null);
  }

  // ---- finding a part by its form, meaning, origin, or a word that contains it
  function matches(q) {
    const t = plain(q).trim();
    if (!t) return [];
    const whole = new RegExp(`(?:^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
    const rank = (c) => {
      const p = c.part, f = p.forms.map(plain);
      if (f.includes(t)) return 0;
      if (f.some((x) => x.startsWith(t))) return 1;
      if (t.length > 2 && (whole.test(plain(p.meaning)) || whole.test(plain(p.origin + ' ' + p.says)))) return 2;
      if (t.length > 3 && plain(p.lang).includes(t)) return 3;
      if (t.length > 2 && [...c.entries.map((x) => x.e.word), ...c.searched].some((w) => plain(w).startsWith(t))) return 4;
      return 9;
    };
    return inTab().map((c) => [rank(c), c]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || ORDER.words(a[1], b[1])).map(([, c]) => c);
  }
  let ticket = 0;
  async function drawFound() {
    const q = st.find, mine = ++ticket;
    const list = matches(q);
    let word = null;
    if (/^[\p{L}'\u2019-]{3,}$/u.test(q) && !/^-|-$/.test(q)) {
      const saved = E.findByWord(q)[0];
      const a = saved ? await M.analyze(saved) : await M.analyzeWord(q);
      const cs = M.partsIn(a).map((p) => of(p.id));
      if (cs.length) word = h('section.ipa-group', h('h2', `Parts of \u201c${saved?.word || q}\u201d`), blocks(a.items, { small: true }), h('div.part-tiles', cs.map(tile)));
    }
    if (mine !== ticket || !ctx.alive()) return;
    if (!word && !list.length) return void swap(emptyState(`No ${MANY[st.tab]} match`, 'Try a form (spect, un-), a meaning (look, not), a language, or a whole word.', button('Clear', () => { find.value = st.find = ''; drawChart(); find.focus(); })));
    swap(word, list.length ? group(`${cap(MANY[st.tab])} for \u201c${q}\u201d`, list, 'found') : null);
  }
  function drawChart() {
    if (st.find) { drawFound(); return; }
    ticket++;
    const here = inTab();
    if (!all.size) {
      side.hidden = true; root.classList.add('no-side');
      return void swap(emptyState('Your collection is empty', 'Look up a word, and its root, prefixes, and suffixes appear here by themselves. These three show how it works:',
        ...['inspect', 'unhappiness', 'photograph'].map((w) => h('a.btn', { href: '#/search' + query({ q: w, t: Date.now().toString(36) + w[0] }) }, w))));
    }
    const list = (st.show === 'fav' ? here.filter((c) => M.isFavorite(c.part.id)) : here).sort(ORDER[st.sort]);
    swap(h('p.ipa-intro', INTRO[st.tab]),
      here.length ? h('div.toolbar.part-filter', segmented('Show', [['all', 'All'], ['fav', 'Favorites']], st.show, (v) => { st.show = v; drawChart(); chart.querySelector('.segmented input:checked')?.focus(); }),
        select([['words', 'Most of your words first'], ['az', 'A to Z'], ['new', 'Newest first']], st.sort, (v) => { st.sort = v; drawChart(); chart.querySelector('.part-filter select')?.focus(); }, { 'aria-label': 'Order' })) : null,
      list.length ? (st.sort === 'words' ? GROUPS.map((g) => group(heading(g), list.filter((c) => groupOf(c.part) === g), st.tab + g)) : group(st.sort === 'az' ? 'A to Z' : 'Newest first', list, st.tab + st.sort))
        : st.show === 'fav' ? emptyState('No favorites here yet', `Open one of your ${MANY[st.tab]} and tap the star.`) : emptyState(`No ${MANY[st.tab]} yet`, 'None of your words has one that the sources confirm. Look up a few more words.'));
  }
  function drawTabs() {
    clear(tabs, segmented('Collection', TABS.map(([k, l]) => [k, all ? `${l} (${inTab(k).length})` : l]), st.tab, (v) => { st.tab = v; st.find = find.value = ''; st.id = ''; settle(); tabs.querySelector('input:checked')?.focus(); }));
  }
  function drawActions() {
    const n = feature('flashcards') && all?.size ? partQueue(all) : null;
    clear(actions, n && n.length ? h('a.btn.primary', { href: '#/morphology/review' }, icon('cards', 18), `Review ${plural(n.length, 'part')}`) : null);
  }
  /** After a change of tab: keep the open part, or start with the first one of the tab. */
  function settle() {
    drawTabs();
    drawActions();
    if (wide.matches) {
      const first = st.id && of(st.id) ? st.id : inTab().sort(ORDER.words).sort((a, b) => GROUPS.indexOf(groupOf(a.part)) - GROUPS.indexOf(groupOf(b.part)))[0]?.part.id;
      side.hidden = !first;
      root.classList.toggle('no-side', !first);
      if (first) open(first, { user: false }); else { remember(); drawChart(); }
    } else { side.hidden = true; remember(); drawChart(); }
  }
  const find = h('input', { type: 'search', placeholder: 'Form, meaning, or word', 'aria-label': 'Find by form, meaning, or word', oninput: debounce(() => { if (!all) return; st.find = find.value.trim(); drawChart(); }, 150) });

  const root = h('div.page.ipa-page.morphology-page.no-side',
    h('div.ipa-head', h('div', h('h1', { dataset: { title: 'Morphology' } }, 'The parts of words'), h('p.lead', 'Roots, prefixes, and suffixes found in the words you look up. Choose one to see what it means, where it comes from, and which of your words share it.')), actions),
    h('div.toolbar.ipa-tools', tabs, h('div.search-inline', icon('search', 18), find)),
    h('div.ipa-body', chart, side),
    h('details.credits.ipa-foot', h('summary', 'How these parts are found'), h('p.muted', 'A word is never cut up by its letters. A part appears only when the etymology of the word on Wiktionary, or MorphyNet for some regular endings, names it, and when it matches one entry of a reference list. Meanings and origins come from Wikipedia\u2019s lists of Greek and Latin roots and of medical roots, and from Wiktionary; each part links to its sources.'),
      h('p.muted', '\u201cHistorical\u201d means that the parts were joined in Latin or Greek before the word came into English. \u201cUncertain\u201d means that the source itself expresses doubt. Words without a clear answer stay without one.')));
  drawTabs();

  const asked = st.id;
  async function build(first) {
    try { all = await M.collect(); } catch (e) { if (ctx.alive()) clear(chart, emptyState('The word parts could not be loaded', e.message, button('Try again', () => { clear(chart, spinner('Collecting the parts of your words')); build(first); }))); return; }
    if (!ctx.alive()) return;
    if (first) {
      if (asked) { const c = of(asked); if (c) st.tab = c.part.kind; else st.id = ''; }
      settle();
      if (asked && st.id && !wide.matches) open(asked);
    } else {
      drawTabs(); drawActions(); drawChart();
      if (wide.matches && st.id && !side.contains(document.activeElement)) clear(side, detail(of(st.id), open));
      if (!st.id && wide.matches && all.size) settle();
    }
  }
  build(true);
  const flip = () => { if (ctx.alive() && all) { closeSheet?.(); settle(); } };
  wide.addEventListener('change', flip);
  ctx.leave(() => wide.removeEventListener('change', flip));
  ctx.on(['entries', 'searchHistory', 'personal', 'cards'], debounce(() => { if (ctx.alive() && all) build(false); }, 200));
  return root;
}
