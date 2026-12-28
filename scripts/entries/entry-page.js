// The page for one meaning of one word.

import { h, clear, debounce, cap, uniq, fmtDate, dayKey, plural, cleanWord } from '../core/util.js';
import { icon, iconButton, button, menuButton, catTag, toast, confirm, dialog, field, emptyState } from '../core/ui.js';
import { go, query } from '../core/router.js';
import * as store from '../core/store.js';
import * as E from './entries.js';
import * as C from '../categories/categories.js';
import * as S from './sections.js';
import { headword, levelBadge, edgeTabs, customTag } from './entry-list.js';
import { customForm } from './custom-form.js';
import { moreMeanings, formOf } from '../search/search-page.js';
import { LEVELS, POS_CODE } from '../dictionary/lexicon.js';
import { settings, update, feature, dialect } from '../settings/settings.js';
import { cardStatus } from '../flashcards/scheduler.js';

export async function entryPage(ctx) {
  const id = ctx.params.id;
  let e = E.get(id);
  if (!e) return emptyState('This entry is not in your dictionary', 'It may have been deleted or merged into another meaning.', h('a.btn.primary', { href: '#/words' }, 'Open my words'));
  let d = await store.getDict(id);
  if (!d) d = { v: 1, word: e.word, parts: [{ pos: e.pos[0], senses: [{ def: e.def }] }], src: [], at: e.added };
  const root = h('article.page.entry');

  async function refresh(quiet = false) {
    try {
      const r = await E.refresh(e);
      if (!ctx.alive()) return;
      if (!E.get(id)) return go(E.href(r.entry).slice(1), { replace: true });
      e = E.get(id);
      d = await store.getDict(id);
      draw();
      if (!quiet) toast('Dictionary data updated. Your notes were not touched.', 'good');
      if (r.extra.length) extraBox.replaceChildren(moreMeanings(r.extra));
    } catch (err) { if (!quiet) toast(err.message, 'error'); }
  }

  // ---- header
  function header() {
    const p = E.personal(id);
    const sib = E.siblings(e);
    const other = e.us && e.uk && !e.spellNote ? (dialect() === 'uk' ? ['American spelling', e.us] : ['British spelling', e.uk]) : null;
    const ipa = feature('ipa') && (dialect() === 'uk' ? e.ipaUk || e.ipaUs : e.ipaUs || e.ipaUk);
    return h('header.entry-head', edgeTabs(e),
      sib.length > 1 ? h('nav.homographs', { 'aria-label': `Meanings of ${e.word}` }, sib.map((x) => h('a', { href: E.href(x), 'aria-current': x.id === id ? 'page' : null }, headword(x), h('span', x.label)))) : null,
      h('div.title-row',
        h('h1' + (E.shown(e).length > 26 ? '.long' : ''), { dataset: { title: E.titleOf(e) } }, headword(e)),
        h('div.title-actions',
          h('button.icon-btn.flag-fav', { type: 'button', 'aria-pressed': String(!!p.fav), title: 'Favorite', 'aria-label': 'Favorite', onclick: () => E.setPersonal(id, { fav: !E.personal(id).fav }) }, icon('star')),
          h('button.icon-btn.flag-hard', { type: 'button', 'aria-pressed': String(!!p.hard), title: 'Mark as difficult', 'aria-label': 'Mark as difficult', onclick: () => E.setPersonal(id, { hard: !E.personal(id).hard }) }, icon('flag')),
          menuButton('More actions', () => [
            E.isCustom(e) ? { label: 'Edit entry', ico: 'edit', run: edit } : { label: 'Update dictionary data', ico: 'refresh', run: () => { toast('Fetching the latest data.'); refresh(); } },
            !E.isCustom(e) && { label: 'Rename this meaning', ico: 'edit', run: rename },
            { label: 'Split into two meanings', ico: 'split', run: splitDialog },
            E.siblings(e).length > 1 && { label: 'Merge with another meaning', ico: 'merge', run: mergeDialog },
            { label: E.isCustom(e) ? 'Look for dictionary meanings' : 'Find other meanings', ico: 'search', run: findOthers },
            { label: 'Delete', ico: 'trash', danger: true, run: del },
          ]))),
      h('p.head-line', ipa ? h('span.ipa', ipa) : null, h('span.pos', e.pos.join(', ')), levelBadge(e), customTag(e), other ? h('span.other-spelling', `${other[0]}: `, h('b', other[1])) : null),
      h('p.meaning-label', e.label, E.isCustom(e) ? null : iconButton('edit', 'Rename this meaning', rename)),
      d.via?.kind === 'listed' ? h('p.muted', `You searched for \u201c${d.via.from}\u201d. Dictionaries list it as \u201c${e.word}\u201d.`) : d.via?.from && d.via.from.toLowerCase() !== e.word.toLowerCase() ? h('p.muted', `You searched for \u201c${d.via.from}\u201d, ${formOf(d.via.kind)} of ${e.word}.`) : null,
      S.audioRow(d, E.shown(e)),
      E.isCustom(e) ? h('div.row.own-actions', button('Edit entry', edit, { ico: 'edit' }), h('span.muted', 'You wrote this entry yourself. '), h('button.link', { type: 'button', onclick: findOthers }, 'Look for dictionary meanings')) : null,
      e.status === 'basic' ? h('p.notice', icon('cloud', 18), 'These details come from the bundled dictionary because Wiktionary could not be reached. ', h('button.link', { type: 'button', onclick: () => refresh() }, 'Fetch full details')) : null);
  }

  // ---- actions
  async function edit() {
    if (!await customForm({ entry: E.get(id) })) return;
    e = E.get(id);
    d = await store.getDict(id);
    draw();
    document.title = `${E.titleOf(e)} | awesomeVocab`;
  }
  async function rename() {
    const i = h('input', { type: 'text', value: e.label, maxLength: 60 });
    await dialog({ title: 'Rename this meaning', body: h('div.form', field('Label', i, 'Shown in parentheses after the word, for example bank (financial institution).')), actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'primary', run: async () => {
      const v = i.value.trim();
      if (!v) throw new Error('A label cannot be empty.');
      if (E.siblings(e).some((x) => x.id !== id && x.label.toLowerCase() === v.toLowerCase())) throw new Error('Another meaning already has that label.');
      await store.put('entries', id, { ...E.get(id), label: v, labelEdited: true });
      return true;
    } }] });
  }
  async function splitDialog() {
    const total = d.parts.reduce((n, p) => n + p.senses.length, 0);
    if (total < 2) return toast('This entry has only one meaning, so there is nothing to split.');
    const picks = new Set();
    const label = h('input', { type: 'text', placeholder: 'Made from the first meaning if left empty' });
    const newId = await dialog({ title: 'Split into two meanings', wide: true, body: h('div.form', h('p', 'Select the meanings that should move to a new entry.'), d.parts.map((p, i) => h('fieldset.pick', h('legend', p.pos), p.senses.map((s, j) => h('label', h('input', { type: 'checkbox', onchange: (ev) => { const k = `${i}.${j}`; if (ev.target.checked) picks.add(k); else picks.delete(k); } }), h('span', s.def || s.sub?.[0]?.def))))), field('Label for the new entry (optional)', label)),
      actions: [{ label: 'Cancel' }, { label: 'Split', kind: 'primary', run: async () => (await E.split(E.get(id), [...picks].map((k) => k.split('.').map(Number)), label.value)).id }] });
    if (newId) { toast('Split into two entries.', 'good'); go(`/word/${encodeURIComponent(newId)}`); }
    return null;
  }
  async function mergeDialog() {
    const others = E.siblings(e).filter((x) => x.id !== id);
    const other = await dialog({ title: `Merge into \u201c${e.label}\u201d`, body: (close) => h('div.form', h('p', 'Choose the entry to fold into this one. Notes from both are kept.'), others.map((x) => h('button.pick-row', { type: 'button', onclick: () => close(x) }, h('b', x.label), h('span', x.def)))) });
    if (!other) return;
    await E.merge(E.get(id), other);
    e = E.get(id); d = await store.getDict(id); draw();
    toast('Merged.', 'good');
  }
  async function findOthers() {
    toast('Checking the sources.');
    try {
      const r = await E.otherMeanings(e);
      if (!ctx.alive()) return;
      if (r.list.length) { extraBox.replaceChildren(moreMeanings(r.list)); extraBox.scrollIntoView({ block: 'center' }); } else toast(r.note || (r.known ? 'You already have every meaning the sources list.' : 'No dictionary source has this expression.'));
    } catch (err) { toast(err.message, 'error'); }
  }
  async function del() {
    if (!await confirm(`Delete ${E.titleOf(e)}?`, 'Its notes and review progress are deleted too.', 'Delete', { danger: true })) return;
    const undo = await E.snapshot([id]);
    const name = E.titleOf(e);
    const next = E.siblings(e).find((x) => x.id !== id);
    await E.removeEntries([id]);
    go(next ? E.href(next).slice(1) : '/words', { replace: true });
    toast(`${name} deleted.`, 'info', { action: 'Undo', onaction: async () => { await undo(); go(`/word/${encodeURIComponent(id)}`); }, ms: 10000 });
  }

  // ---- body: only sections with content, each remembered as open or closed
  const extraBox = h('div');
  function sections() {
    const p = E.personal(id);
    const word = E.shown(e);
    const list = [
      ['meanings', 'Meanings', true, () => S.meanings(d, e)],
      ['examples', 'Examples', true, () => S.examples(d, p.examples || []), 'examples'],
      ['pronunciation', 'Pronunciation', false, () => S.pronunciation(d, word), 'audio'],
      ['ipa', 'IPA', true, () => S.ipa(d), 'ipa'],
      ['dialects', 'American and British English', true, () => S.dialects(d)],
      ['synonyms', 'Synonyms and antonyms', false, () => S.synonyms(d), 'synonyms'],
      ['grammar', 'Grammar and usage', false, () => S.grammar(d), 'grammar'],
      ['idioms', 'Idioms and phrases', false, () => S.idioms(d), 'idioms'],
      ['formation', 'Word formation', true, () => S.formation(d, e), 'formation'],
      ['etymology', 'Etymology', false, () => S.etymology(d), 'etymology'],
      ['related', 'Related words', false, () => S.related(d), 'related'],
      ['sources', 'Sources', false, () => S.sources(d)],
    ];
    const open = settings().open;
    return list.map(([k, title, def, make, feat]) => {
      if (feat && !feature(feat)) return null;
      const isOpen = open[k] ?? def;
      // Synonyms load extra data files, so that section is built only when it is opened
      let node = k === 'synonyms' && !isOpen ? (d.syn?.length || d.ant?.length ? 'later' : null) : make();
      if (!node) return null;
      const body = h('div.section-body', node === 'later' ? null : node);
      const det = h('details.section', { open: isOpen, dataset: { section: k } }, h('summary', h('h2', title), icon('down', 20)), body);
      det.addEventListener('toggle', () => {
        if (det.open && node === 'later') { node = make(); clear(body, node); }
        const cur = settings().open;
        if ((cur[k] ?? def) !== det.open) update({ open: { ...cur, [k]: det.open } });
      });
      return det;
    });
  }

  function side() {
    return h('aside.entry-side', feature('categories') ? categoriesBox() : null, difficultyBox(), feature('flashcards') ? studyBox() : null, notesBox());
  }
  function difficultyBox() {
    const rows = d.parts.filter((p) => p.lv).map((p) => h('li', h('b', LEVELS[p.lv.l]), ` as ${/^[aeiou]/.test(p.pos) ? 'an' : 'a'} ${p.pos}`, h('small', p.lv.s)));
    return h('section.panel', h('h2', 'Difficulty (CEFR)'),
      rows.length ? h('ul.plain.levels', rows) : d.est ? [h('p', 'About ', h('b', LEVELS[d.est]), ', estimated'), h('p.muted', 'This word is on no published CEFR list. The estimate comes from how common it is, and can be a level off.')] : h('p.muted', 'No CEFR level is available for this word.'),
      rows.length && E.siblings(e).length > 1 ? h('p.muted', 'The lists give one level per part of speech, not per meaning.') : null);
  }
  function categoriesBox() {
    const mine = C.forEntry(e);
    const setCats = (ids) => C.setEntry(E.get(id), ids);
    return h('section.panel', h('h2', 'Categories'),
      h('div.tags', mine.map((c) => catTag(c, { onremove: () => setCats(E.get(id).cats.filter((x) => x !== c.id)) })), mine.length ? null : h('p.muted', 'None yet.')),
      e.auto && mine.length ? h('p.muted', 'Suggested automatically. Change them as you like.') : null,
      button('Edit categories', () => dialog({ title: 'Categories', body: () => {
        const box = h('div.cat-filter');
        const draw2 = () => clear(box, C.list().map((c) => catTag(c, { pressed: E.get(id).cats?.includes(c.id) || false, onclick: async () => { const cur = E.get(id).cats || []; await setCats(cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]); draw2(); } })));
        draw2();
        return h('div', h('p', `Choose any number for ${E.titleOf(e)}.`), box, h('p', h('a', { href: '#/categories' }, 'Manage categories')));
      }, actions: [{ label: 'Done', kind: 'primary', value: true }] }), { ico: 'tags' }));
  }
  function studyBox() {
    const c = cardStatus(id);
    return h('section.panel', h('h2', 'Review'), h('p', c.text), c.detail ? h('p.muted', c.detail) : null,
      button('Study this word', () => { sessionStorage.setItem('av-pick', JSON.stringify([id])); go('/exercise' + query({ source: 'selected' })); }, { ico: 'cards' }));
  }
  function notesBox() {
    const p = E.personal(id);
    const saved = h('small.saved', { role: 'status' });
    const save = async (f) => { await E.setPersonal(id, f); saved.textContent = 'Saved'; setTimeout(() => { saved.textContent = ''; }, 1500); };
    // each field has its own timer and reads its value when the timer fires, so quick edits in two fields cannot overwrite each other
    const area = (label, key, ph, rows) => { const later = debounce(() => save({ [key]: t.value }), 500); const t = h('textarea', { rows, placeholder: ph, value: p[key] || '', oninput: later, onblur: () => { if ((E.personal(id)[key] || '') !== t.value) save({ [key]: t.value }); } }); return field(label, t); };
    const exList = h('ul.plain.own-list');
    const drawEx = () => clear(exList, (E.personal(id).examples || []).map((t, i) => h('li', t, iconButton('x', 'Remove this example', async () => { const l = [...E.personal(id).examples]; l.splice(i, 1); await save({ examples: l }); drawEx(); }))));
    drawEx();
    const ex = h('input', { type: 'text', 'aria-label': 'New example sentence', placeholder: `Write a sentence with ${E.shown(e)}` });
    const rd = p.remind || {};
    const saveRemind = () => save({ remind: rt.value || rdt.value ? { text: rt.value, date: rdt.value } : null });
    const rt = h('input', { type: 'text', value: rd.text || '', placeholder: 'What to remember', 'aria-label': 'Reminder text', oninput: debounce(saveRemind, 500) });
    const rdt = h('input', { type: 'date', 'aria-label': 'Reminder date', value: rd.date || '', min: dayKey(), onchange: saveRemind });
    return h('section.panel.notes', h('h2', 'My notes', saved),
      area('Notes', 'notes', 'Anything that helps you remember', 4), area('My own definition', 'def', 'In your own words', 2),
      h('div.field', h('span.label', 'My examples'), exList, h('form.inline', { onsubmit: async (ev) => { ev.preventDefault(); const v = ex.value.trim(); if (!v) return; await save({ examples: uniq([...(E.personal(id).examples || []), v]) }); ex.value = ''; drawEx(); } }, ex, h('button.btn', { type: 'submit' }, 'Add')), feature('flashcards') ? h('small.hint', 'Exercise uses your sentences first. A conversation works too: \u201cAnna: \u2026 Ben: \u2026\u201d') : null),
      h('div.field', h('span.label', 'Reminder'), rt, rdt, h('small.hint', 'Shown on Home from that day on.')));
  }

  let sideEl, headEl;
  function draw() {
    const known = E.siblings(e).length;
    clear(root, headEl = header(), h('div.entry-body', h('div.entry-sections', sections(), extraBox, h('p.muted.entry-foot', `Added ${fmtDate(e.added)}. `, known > 1 ? `${plural(known, 'meaning')} of this spelling saved.` : '')), sideEl = side()));
  }
  draw();
  const typing = () => root.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement.tagName);
  ctx.on(['entries', 'personal', 'categories', 'cards'], debounce(() => {
    if (!ctx.alive()) return;
    if (!E.get(id)) return;
    e = E.get(id);
    const nh = header(); headEl.replaceWith(nh); headEl = nh;
    if (!typing()) { const ns = side(); sideEl.replaceWith(ns); sideEl = ns; }
  }, 50));
  if (e.status === 'basic' && navigator.onLine) refresh(true); // fill in the rest when possible
  return root;
}
export { cap, cleanWord, POS_CODE };
