// The IPA page: every vowel, diphthong and consonant of English, with American and British side by side.

import { h, clear, uniq, debounce, plural } from '../core/util.js';
import { icon, iconButton, button, segmented, dialog, toast, emptyState } from '../core/ui.js';
import { query } from '../core/router.js';
import * as E from '../entries/entries.js';
import * as lexicon from '../dictionary/lexicon.js';
import { wordLink } from '../search/search-bar.js';
import { speak, playFirst, commonsAudio, commonsPage } from '../dictionary/audio.js';
import { dialect } from '../settings/settings.js';
import { SOUNDS, TABS, GROUPS, MARKS, VARIANTS, soundById, pick, symbol, hasSound, wordsFor, other, soundsIn } from './sounds.js';
import { US, UK, DEMO } from './words.js';

const NAME = { us: 'American', uk: 'British' };
const WORDS = { us: US, uk: UK };
const wide = matchMedia('(min-width: 1000px)');

/** Address of a sound, for links from the word pages. */
export const soundHref = (id, acc) => '#/ipa' + query({ sound: id, accent: acc });

// ---- small pieces ------------------------------------------------------------------------------------
/** Text with /transcriptions/ and [narrow ones] set in the phonetic type. */
const rich = (t) => t.split(/(\/[^/\s][^/]*\/|\[[^\]]+\])/).map((x) => (/^[/[]./.test(x) ? h('span.ipa', x) : x));
const keyWord = (k) => k.split(/(\[[^\]]+\])/).filter(Boolean).map((x) => (x[0] === '[' ? h('b', x.slice(1, -1)) : x));
const plainKey = (k) => k.replace(/[[\]]/g, '');
const recorded = (w, acc) => WORDS[acc][w]?.[1];

async function playWord(w, acc) {
  const path = recorded(w, acc);
  if (path && await playFirst(commonsAudio(path))) return;
  if (path) toast('The recording could not be loaded, so you are hearing the computer voice.', 'warn');
  speak(w, acc);
}
// A computer voice cannot say a single consonant, so when the recording fails there is no stand-in.
async function playDemo(id) {
  if (!await playFirst(commonsAudio(DEMO[id]))) toast('The recording could not be loaded. Check your connection, or listen to the example words.', 'warn');
}

const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.append(...kids); return el; };
/** Where the tongue sits, on the usual vowel chart: front of the mouth on the left, open jaw at the bottom. */
function vowelChart(points, label) {
  const X = (x) => 14 + x * 142, Y = (y) => 20 + y * 86;
  const at = ([x, y]) => [X(x), Y(y)];
  const [a, b] = points;
  const line = (p, q) => s('line', { x1: X(p[0]), y1: Y(p[1]), x2: X(q[0]), y2: Y(q[1]), class: 'grid' });
  const text = (x, y, t, anchor = 'middle') => s('text', { x, y, 'text-anchor': anchor }, t);
  const svg = s('svg', { viewBox: '0 0 170 124', class: 'vowel-chart', role: 'img', 'aria-label': label },
    s('path', { d: `M${X(0)} ${Y(0)}H${X(1)}V${Y(1)}H${X(0.28)}Z`, class: 'frame' }),
    line([0.093, 0.333], [1, 0.333]), line([0.187, 0.667], [1, 0.667]), line([0.5, 0], [0.64, 1]),
    text(X(0) + 2, 13, 'front', 'start'), text(X(1), 13, 'back', 'end'), text(X(0.64), 121, 'jaw open'));
  if (b) {
    const [x1, y1] = at(a), [x2, y2] = at(b), len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    svg.append(s('line', { x1, y1, x2: x2 - ux * 5, y2: y2 - uy * 5, class: 'glide' }), s('path', { d: `M${x2} ${y2}L${x2 - ux * 9 - uy * 4.5} ${y2 - uy * 9 + ux * 4.5}L${x2 - ux * 9 + uy * 4.5} ${y2 - uy * 9 - ux * 4.5}Z`, class: 'tip-arrow' }));
  }
  const [cx, cy] = at(a);
  svg.append(s('circle', { cx, cy, r: 5.5, class: 'spot' }));
  return svg;
}

// ---- one sound ------------------------------------------------------------------------------------------
function detail(snd, chosen, onpick) {
  const acc = hasSound(snd, chosen) ? chosen : snd.in;
  const o = other(acc);
  const sym = symbol(snd, acc);
  const words = wordsFor(snd, acc);
  const vowel = snd.kind !== 'consonant';
  const twin = snd.twin && soundById(snd.twin);
  const pair = snd.pair && soundById(snd.pair);
  const jump = (x, a) => h('button.link.ipa', { type: 'button', onclick: () => onpick(x) }, `/${symbol(x, a)}/`);
  const facts = vowel
    ? [['Tongue', pick(snd.tongue, acc)], ['Lips', pick(snd.lips, acc)], ['Voice', 'voiced, like every vowel']]
    : [['Voice', snd.voiced ? 'voiced: a hand on the throat feels it buzz' : 'voiceless: only air, no buzz in the throat'], ['Where', snd.place], ['Type', { stop: 'stop (plosive)', affricate: 'affricate', fricative: 'fricative', nasal: 'nasal', approximant: 'approximant' }[snd.group]]];
  const differ = pick(snd.sym, 'us') !== pick(snd.sym, 'uk');

  const mine = uniq(E.all().filter((e) => { const t = acc === 'uk' ? e.ipaUk : e.ipaUs; return t && soundsIn(t, acc).includes(snd.id); }), (e) => e.word.toLowerCase()).sort((a, b) => a.word.localeCompare(b.word));
  const mineBox = h('p.ipa-mine');
  const drawMine = (n) => clear(mineBox, mine.slice(0, n).map((e, i) => [i ? ', ' : '', wordLink(e.word)]), mine.length > n ? [', ', h('button.link', { type: 'button', onclick: () => drawMine(mine.length) }, `and ${mine.length - n} more`)] : null);
  drawMine(12);

  const files = uniq([...(vowel ? [] : [DEMO[snd.id]]), ...words.map((w) => recorded(w, acc)).filter(Boolean)]).map((p) => p.split('/').pop());
  return h('div.ipa-detail',
    h('div.ipa-top',
      h('div',
        h('h2.ipa-big', { 'aria-label': `${sym}, as in ${plainKey(snd.key)}` }, h('span.ipa', `/${sym}/`)),
        h('p', 'as in ', h('span.key', keyWord(snd.key))),
        snd.in ? h('p.accent-note', `Only in ${NAME[snd.in]} English`) : differ ? h('p.accent-note', h('span', 'American ', h('span.ipa', `/${snd.sym.us}/`)), h('span', 'British ', h('span.ipa', `/${snd.sym.uk}/`))) : null),
      vowel ? vowelChart(pick(snd.at, acc), `Tongue position: ${pick(snd.tongue, acc)}`) : null),
    h('div.audio-row',
      vowel ? h('span.audio', button(`Hear it in \u201c${words[0]}\u201d`, () => playWord(words[0], acc), { ico: recorded(words[0], acc) ? 'play' : 'voice' }), h('small', recorded(words[0], acc) ? 'recording' : 'computer voice'))
        : h('span.audio', button('Hear the sound', () => playDemo(snd.id), { ico: 'play' }), h('small', 'recording, with \u201cah\u201d'))),
    h('section', h('h3.sub', 'How to make it'), h('p', rich(pick(snd.how, acc))),
      h('dl.facts', facts.map(([k, v]) => h('div', h('dt', k), h('dd', rich(v))))),
      pair ? h('p.muted', `Its ${pair.voiced ? 'voiced' : 'voiceless'} partner is `, jump(pair, acc), '.') : null,
      snd.note ? h('p.muted', rich(snd.note)) : null),
    h('section', h('h3.sub', 'Example words'), h('ul.plain.ipa-words', words.map((w) => {
      const [mineIpa] = WORDS[acc][w], [theirs] = WORDS[o][w];
      const rec = recorded(w, acc);
      return h('li', iconButton(rec ? 'play' : 'voice', `Play ${w}, ${rec ? 'recording' : 'computer voice'}`, () => playWord(w, acc)),
        wordLink(w), h('span.ipa', `/${mineIpa}/`), theirs !== mineIpa ? h('small', `${NAME[o]} `, h('span.ipa', `/${theirs}/`)) : h('small'), h('small.kind', rec ? '' : 'computer voice'));
    })), h('p.muted', h('b', 'Common spellings: '), pick(snd.spell, acc))),
    h('section', h('h3.sub', 'American and British English'),
      snd.differs ? h('p', rich(snd.differs)) : h('p', 'The same in both.'),
      twin ? h('p.muted', `${NAME[o]} English uses `, jump(twin, o), ' instead.') : null),
    mine.length ? h('section', h('h3.sub', `In your dictionary (${mine.length})`), mineBox, h('p.muted', `Found in the ${NAME[acc]} transcriptions saved with your words.`)) : null,
    h('details.credits', h('summary', 'Recording credits'), h('p.muted', 'From Wikimedia Commons. Each page names the speaker and the license.'), h('ul.plain', files.map((f) => h('li', h('a.src', { href: commonsPage(f), target: '_blank', rel: 'noopener' }, f.replace(/_/g, ' ')))))));
}

// ---- the page ---------------------------------------------------------------------------------------------
export function ipaPage(ctx) {
  const st = { acc: ['us', 'uk'].includes(ctx.query.accent) ? ctx.query.accent : dialect(), tab: 'vowels', voice: 'all', find: '', id: '' };
  const asked = soundById(ctx.query.sound);
  const tabOf = (x) => pick(x.tab, hasSound(x, st.acc) ? st.acc : x.in);
  const groupOf = (x) => pick(x.group, hasSound(x, st.acc) ? st.acc : x.in);
  if (asked) { st.id = asked.id; st.tab = tabOf(asked); } else if (TABS.some(([k]) => k === ctx.query.tab)) st.tab = ctx.query.tab;

  const chart = h('div.ipa-chart');
  const side = h('aside.panel.ipa-side', { 'aria-live': 'polite', 'aria-label': 'About this sound' });
  const tabs = h('div');
  const accents = h('div');
  let closeSheet = null;
  ctx.leave(() => closeSheet?.());

  const remember = () => { if (ctx.alive()) history.replaceState(null, '', '#/ipa' + query({ sound: st.id, tab: st.id ? '' : st.tab === 'vowels' ? '' : st.tab, accent: st.acc === dialect() ? '' : st.acc })); };
  const inTab = () => SOUNDS.filter((x) => tabOf(x) === st.tab && hasSound(x, st.acc));

  /** Replace the chart, keeping the keyboard focus on the sound it was on. */
  const swap = (...nodes) => {
    const at = chart.contains(document.activeElement) ? document.activeElement.dataset.id : '';
    clear(chart, ...nodes);
    if (at) chart.querySelector(`[data-id="${at}"]`)?.focus({ preventScroll: true });
  };
  /** Show a sound: beside the chart on a wide screen, in a dialog on a narrow one. */
  function open(x, { user = true } = {}) {
    st.id = x.id;
    if (!st.find && tabOf(x) !== st.tab) { st.tab = tabOf(x); drawTabs(); }
    remember();
    drawChart();
    if (wide.matches) { clear(side, detail(x, st.acc, open)); if (user) side.scrollTop = 0; return; }
    if (closeSheet) { closeSheet.body.replaceChildren(detail(x, st.acc, open)); closeSheet.body.parentElement.scrollTop = 0; return; }
    const body = h('div');
    body.append(detail(x, st.acc, open));
    dialog({ title: 'About this sound', body: (close) => { closeSheet = () => close(); closeSheet.body = body; return body; } }).then(() => {
      closeSheet = null;
      if (!ctx.alive()) return;
      st.id = '';
      remember();
      const back = chart.querySelector(`[data-id="${x.id}"]`);
      drawChart();
      (chart.querySelector(`[data-id="${back?.dataset.id}"]`) || chart).focus?.();
    });
  }

  function tile(x) {
    const acc = hasSound(x, st.acc) ? st.acc : x.in;
    const only = x.in && x.in !== st.acc;
    const voice = x.kind === 'consonant' ? (x.voiced ? 'voiced' : 'voiceless') : '';
    return h('button.ipa-tile' + (voice ? '.' + voice : '') + (only ? '.only' : ''), { type: 'button', dataset: { id: x.id }, 'aria-pressed': String(st.id === x.id), onclick: () => open(x) },
      h('span.ipa', symbol(x, acc)), h('span.key', keyWord(x.key)), only ? h('small', NAME[x.in]) : voice ? h('small', voice) : null);
  }
  function group(k, list, intro = GROUPS[k][1]) {
    if (!list.length) return null;
    const cells = [];
    for (const x of list) {
      if (x.pair && !x.voiced && list.some((y) => y.id === x.pair)) cells.push(h('div.ipa-pair', tile(x), tile(soundById(x.pair))));
      else if (!(x.pair && x.voiced && list.some((y) => y.id === x.pair))) cells.push(tile(x));
    }
    return h('section.ipa-group', h('h2', GROUPS[k][0]), intro ? h('p.muted', rich(intro)) : null, h('div.ipa-tiles', cells));
  }
  const byGroup = (list, order) => order.map((k) => group(k, list.filter((x) => groupOf(x) === k)));

  const VIEWS = {
    vowels: () => [h('p.ipa-intro', 'Each vowel plays inside a word. The free recordings of single vowels are reference sounds that do not match the English ones.'),
      byGroup(inTab(), ['short', 'long', 'weak', 'r']), elsewhere()],
    diphthongs: () => [h('p.ipa-intro', 'A diphthong is one vowel that moves: the mouth starts in one position and ends in another.'),
      byGroup(inTab(), ['closing', 'centering']),
      st.acc === 'us' ? h('p.ipa-intro', rich('British English has three more, /ɪə/, /eə/ and /ʊə/. American English uses a vowel plus r there: '), ['near', 'square', 'cure'].map((id, i) => [i ? ', ' : '', h('button.link.ipa', { type: 'button', onclick: () => open(soundById(id)) }, `/${symbol(soundById(id), 'us')}/`)]), '.') : null],
    consonants: () => {
      const list = inTab().filter((x) => st.voice === 'all' || x.voiced === (st.voice === 'voiced'));
      return [h('p.ipa-intro', 'Joined pairs share one mouth position. The left sound is voiceless (air only), the right one voiced (the throat buzzes).'),
        segmented('Voice', [['all', 'All'], ['voiceless', 'Voiceless'], ['voiced', 'Voiced']], st.voice, (v) => { st.voice = v; drawChart(); chart.querySelector('.segmented input:checked')?.focus(); }),
        byGroup(list, ['stop', 'affricate', 'fricative', 'nasal', 'approximant'])];
    },
    marks,
  };
  /** Sounds of this tab that only the other accent has. */
  function elsewhere() {
    const list = SOUNDS.filter((x) => x.in && x.in !== st.acc && tabOf(x) === st.tab);
    return list.length ? h('section.ipa-group', h('h2', `Only in ${NAME[other(st.acc)]} English`), h('div.ipa-tiles', list.map(tile))) : null;
  }
  function marks() {
    return [h('section.ipa-group', h('h2', 'Marks'), h('div.table-wrap', h('table.ipa-table', h('thead', h('tr', ['Mark', 'Name', 'Meaning', 'Example'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', MARKS.map(([m, n, t, w, i]) => h('tr', h('th', { scope: 'row' }, h('span.ipa', m)), h('td', n), h('td', t), h('td', w ? [w, ' ', h('span.ipa', `/${i}/`)] : ''))))))),
    h('section.ipa-group', h('h2', 'Other ways to write the same sounds'), h('p.muted', 'Dictionaries do not all use the same symbols. You may meet these in your saved words.'),
      h('div.table-wrap', h('table.ipa-table', h('thead', h('tr', ['Symbol', 'Meaning', 'On this page'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', VARIANTS.map(([v, t, id]) => { const x = soundById(id); return h('tr', h('th', { scope: 'row' }, h('span.ipa', v)), h('td', t), h('td', x ? h('button.link.ipa', { type: 'button', onclick: () => open(x) }, `/${symbol(x, st.acc)}/`) : '')); })))))];
  }

  // ---- finding a sound by symbol, spelling, type, or through a word
  function matches(q) {
    const t = q.toLowerCase().replace(/[/[\]\s]+/g, ' ').trim();
    const alias = VARIANTS.find(([v]) => v.split(', ').includes(t))?.[2];
    const spelled = (x) => pick(x.spell, hasSound(x, st.acc) ? st.acc : x.in).split(', ').map((y) => y.split(' ')[0]);
    return SOUNDS.filter((x) => {
      const names = [pick(x.sym, 'us'), pick(x.sym, 'uk')].filter(Boolean);
      if (names.includes(t) || names.includes(t.replace('g', 'ɡ')) || x.id === alias) return true;
      if (/^[a-z_]{1,4}$/.test(t) && spelled(x).includes(t)) return true;
      if (t.length < 3) return false;
      const facts = [x.kind === 'consonant' ? (x.voiced ? 'voiced' : 'voiceless') : '', pick(x.kind, st.acc), GROUPS[groupOf(x)][0].toLowerCase()];
      return facts.some((f) => f === t || f.replace(/s$/, '') === t.replace(/s$/, '')) || plainKey(x.key) === t || wordsFor(x, hasSound(x, st.acc) ? st.acc : x.in).includes(t);
    }).sort((a, b) => (symbol(b, st.acc) === t) - (symbol(a, st.acc) === t));
  }
  let ticket = 0;
  async function drawFound() {
    const q = st.find;
    const mine = ++ticket;
    const list = matches(q);
    const label = (n) => `${plural(n, 'sound')} for \u201c${q}\u201d`;
    swap(list.length ? h('section.ipa-group', h('h2', label(list.length)), h('div.ipa-tiles', list.map(tile))) : null);
    // a whole word: show the sounds in it, from your entry or from the bundled lists
    let word = null;
    if (/^[\p{L}'\- ]{2,}$/u.test(q)) {
      const k = st.acc === 'uk' ? 'ipaUk' : 'ipaUs';
      const saved = E.findByWord(q).find((e) => e[k]);
      const rec = saved ? null : await lexicon.record(q).catch(() => null);
      const t = saved?.[k] || rec?.[k]?.[0]?.ipa;
      const ids = t ? uniq(soundsIn(t, st.acc)) : [];
      if (ids.length) word = h('section.ipa-group', h('h2', `Sounds in \u201c${saved?.word || rec.word}\u201d`), h('p', `${NAME[st.acc]}: `, h('span.ipa', /^[/[]/.test(t) ? t : `/${t}/`)), h('div.ipa-tiles', ids.map((id) => tile(soundById(id)))));
    }
    if (mine !== ticket || !ctx.alive()) return;
    if (word) chart.prepend(word);
    if (!word && !list.length) swap(emptyState('No sound matches', 'Try a symbol (\u0283), a spelling (sh), a type (voiced, nasal), or a whole word.', button('Clear', () => { find.value = st.find = ''; drawChart(); find.focus(); })));
  }
  function drawChart() {
    if (st.find) { drawFound(); return; }
    ticket++;
    swap(VIEWS[st.tab]());
  }
  function drawTabs() {
    clear(tabs, segmented('Sounds', TABS, st.tab, (v) => { st.tab = v; st.find = find.value = ''; st.id = ''; settle(); tabs.querySelector('input:checked')?.focus(); }));
  }
  /** After a change of tab or accent: keep the open sound, or start with the first one of the tab. */
  function settle() {
    drawTabs();
    const list = inTab();
    if (wide.matches) {
      const x = soundById(st.id) || list[0];
      side.hidden = !x;
      root.classList.toggle('no-side', !x);
      if (x) open(x, { user: false }); else { remember(); drawChart(); }
    } else { side.hidden = true; remember(); drawChart(); }
  }
  const find = h('input', { type: 'search', placeholder: 'Symbol, spelling, or word', 'aria-label': 'Find a sound by symbol, spelling, or word', oninput: debounce(() => { st.find = find.value.trim(); drawChart(); }, 150) });
  const drawAccents = () => clear(accents, segmented('Accent', [['us', 'American'], ['uk', 'British']], st.acc, (v) => { st.acc = v; const x = soundById(st.id); if (x) st.tab = tabOf(x); settle(); accents.querySelector('input:checked')?.focus(); }));

  const root = h('div.page.ipa-page',
    h('div.ipa-head', h('div', h('h1', { dataset: { title: 'IPA' } }, 'The sounds of English'), h('p.lead', 'The International Phonetic Alphabet writes every sound with its own symbol. Choose one to hear it and see how it is made.')), accents),
    h('div.toolbar.ipa-tools', tabs, h('div.search-inline', icon('search', 18), find)),
    h('div.ipa-body', chart, side),
    h('p.muted.ipa-foot', 'Symbols: the set used by the Oxford and Longman learner\u2019s dictionaries. Transcriptions: CMU Pronouncing Dictionary (American) and Britfone (British). American is General American, British is Southern British English; other accents differ.'));
  drawAccents();
  const first = asked;
  settle();
  if (first && !wide.matches) queueMicrotask(() => ctx.alive() && open(first));
  const flip = () => { if (ctx.alive()) { closeSheet?.(); settle(); } };
  wide.addEventListener('change', flip);
  ctx.leave(() => wide.removeEventListener('change', flip));
  ctx.on(['entries'], debounce(() => { if (ctx.alive() && wide.matches && st.id) clear(side, detail(soundById(st.id), st.acc, open)); }, 200));
  return root;
}
