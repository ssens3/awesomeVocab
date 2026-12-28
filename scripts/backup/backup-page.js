// Import and export screens.

import { h, clear, plural, download, slug, uniq } from '../core/util.js';
import { button, toast, dialog, progressBar, select, field, confirm, segmented } from '../core/ui.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { basicText, extendedText, fullBackup, fileName } from './export.js';
import { parseFile, parseText, compareBackup, restore, importItem } from './import.js';
import * as lexicon from '../dictionary/lexicon.js';
import * as quota from '../quota/quota.js';
import { meter, limitNotice } from '../quota/meter.js';

export async function exportCategory(cat) {
  const entries = C.entriesIn(cat.id);
  if (!entries.length) return toast('This category has no words to export.');
  return dialog({ title: `Export ${cat.name}`, body: h('p', plural(entries.length, 'entry', 'entries') + ', sorted A to Z.'), actions: [{ label: 'With details', run: async () => { download(fileName(slug(cat.name), 'txt'), await extendedText(entries)); return true; } }, { label: 'Basic text', kind: 'primary', run: async () => { download(fileName(slug(cat.name), 'txt'), basicText(entries)); return true; } }] });
}

export function backupPage(ctx) {
  return h('div.page.narrow', h('h1', 'Import and export'), exportBox(), importBox(ctx));
}

function exportBox() {
  const o = { what: 'all', kind: 'basic', pos: true, notes: true, cats: true, senses: false };
  const extra = h('div.checks');
  const drawExtra = () => clear(extra, o.kind === 'extended' ? [['pos', 'Parts of speech'], ['notes', 'My notes and definitions'], ['cats', 'Categories'], ['senses', 'Every meaning, not only the first']].map(([k, l]) => h('label.check', h('input', { type: 'checkbox', checked: o[k], onchange: (e) => { o[k] = e.target.checked; } }), l)) : h('p.muted', 'One line per meaning: ', h('code', 'bank (financial institution) : a business that\u2026')));
  drawExtra();
  const pick = () => (o.what === 'all' ? E.all() : C.entriesIn(o.what));
  return h('div', h('section.panel', h('h2', 'Full backup'), h('p', 'One JSON file with everything: words, meanings, notes, favorites, categories with their colors and covers, exercise sets, flashcard progress, quiz results, history and settings.'),
    button('Download backup', async () => { const b = await fullBackup(); download(fileName('backup', 'json'), JSON.stringify(b), 'application/json'); toast(`Backup of ${plural(b.entries.length, 'entry', 'entries')} downloaded.`, 'good'); }, { kind: 'primary', ico: 'archive' })),
  h('section.panel', h('h2', 'Export as text'), h('div.form', field('Words', select([['all', 'My whole dictionary'], ...C.list().map((c) => [c.id, c.name])], 'all', (v) => { o.what = v; })), segmented('Format', [['basic', 'Basic'], ['extended', 'With details']], 'basic', (v) => { o.kind = v; drawExtra(); }), extra,
    h('div.row', button('Download text file', async () => { const l = pick(); if (!l.length) return toast('There is nothing to export there yet.'); download(fileName(o.what === 'all' ? 'dictionary' : slug(C.byId(o.what).name), 'txt'), o.kind === 'basic' ? basicText(l) : await extendedText(l, o)); return null; }, { ico: 'archive' }),
      button('Copy', async () => { const l = pick(); if (!l.length) return toast('There is nothing to copy there yet.'); await navigator.clipboard.writeText(o.kind === 'basic' ? basicText(l) : await extendedText(l, o)); return toast('Copied.', 'good'); })))));
}

function importBox(ctx) {
  const area = h('textarea', { rows: 5, placeholder: 'poignant, ephemeral, ubiquitous\nbank (side of a river) : the land alongside a river', 'aria-label': 'Words to import' });
  const out = h('div');
  const read = async (f) => { try { const r = parseFile(await f.text(), f.name); if (r.kind === 'backup') previewBackup(r.data, out); else previewWords(r.items, out, ctx); } catch (e) { toast(e.message, 'error'); } };
  const drop = h('label.dropzone', { ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); } },
    h('b', 'Choose a file'), h('span', 'or drop it here. JSON backup, or a .txt list.'), h('input.sr', { type: 'file', accept: '.json,.txt,.csv,application/json,text/plain,text/csv', onchange: (e) => { if (e.target.files[0]) read(e.target.files[0]); e.target.value = ''; } }));
  return h('section.panel', h('h2', 'Import'), meter(), drop, h('p.or', 'or paste a list'), area, h('p.muted', 'Separate words with commas or new lines. Lines with a definition keep your wording. Put a phrase that contains a comma in "double quotes".'),
    h('div.row', button('Check this list', () => { const items = parseText(area.value); if (!items.length) return toast('Paste some words first.'); return previewWords(items, out, ctx); }, { kind: 'primary' })), out);
}

function previewBackup(b, out) {
  const c = compareBackup(b);
  const o = { policy: 'keep', settings: false };
  const bar = h('div');
  const q = quota.info();
  const over = q.counted && c.newWords > q.left;
  clear(out, h('div.preview', h('h3', 'This backup'), h('ul', h('li', plural(c.total, 'entry', 'entries'), b.exportedAt ? `, saved ${new Date(b.exportedAt).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''), h('li', `${c.fresh} new, ${c.dup} already in your dictionary`), h('li', plural(c.categories, 'new category', 'new categories')), b.dropped ? h('li', `${plural(b.dropped, 'damaged entry', 'damaged entries')} will be skipped`) : null),
    c.dup ? h('fieldset.policy', h('legend', 'For entries you already have'), [['keep', 'Leave mine as they are'], ['fill', 'Keep mine, and fill in notes or progress I am missing'], ['replace', 'Replace mine with the backup']].map(([v, l]) => h('label.check', h('input', { type: 'radio', name: 'policy', value: v, checked: v === 'keep', onchange: () => { o.policy = v; } }), l))) : null,
    b.settings ? h('label.check', h('input', { type: 'checkbox', onchange: (e) => { o.settings = e.target.checked; } }), 'Also restore the settings in this backup') : null,
    over ? limitNotice(q.left ? `This backup has ${plural(c.newWords, 'new word')}, and you can add ${q.left} more today. The first ${q.left} will be imported and the rest will be left out. Import the same file again ${quota.resetText(q)} for the next ones.` : `This backup has ${plural(c.newWords, 'new word')}. ${quota.limitText()} Only categories, notes and progress for words you already have can be imported now.`, { hint: false }) : null,
    bar, h('div.row', button('Import backup', async (ev) => {
      if (o.policy === 'replace' && !await confirm('Replace your entries?', `${plural(c.dup, 'entry', 'entries')} in your dictionary, with their notes and progress, will be overwritten by the backup.`, 'Replace', { danger: true })) return;
      ev.target.disabled = true;
      try {
        const r = await restore(b, o, (n, t) => clear(bar, progressBar(n, t, 'Entries imported')));
        clear(out, h('div.preview', h('h3', 'Import finished'), h('ul', h('li', `${r.added} added`), r.replaced ? h('li', `${r.replaced} replaced`) : null, r.kept ? h('li', `${r.kept} of yours kept${r.filled ? `, ${r.filled} filled in with missing notes` : ''}`) : null, r.over.length ? h('li', `${plural(uniq(r.over).length, 'word')} left out because of the daily limit`) : null, r.failed.length ? h('li', `${r.failed.length} failed: ${r.failed.slice(0, 5).map((f) => `${f.word} (${f.why})`).join(', ')}`) : null), r.over.length ? limitNotice(`${quota.limitText()} Import the same file again then: what you already have is skipped.`, { hint: false }) : null, h('a.btn', { href: '#/words' }, 'Open my words')));
      } catch (e) { toast(e.message, 'error'); ev.target.disabled = false; }
    }, { kind: 'primary' }), button('Cancel', () => clear(out)))));
  out.scrollIntoView({ block: 'nearest' });
}

/** Lines that would add a new word, as far as can be told before looking them up. */
const freshIn = (items) => items.filter((i) => !E.findByWord(i.word).length);
const wordsIn = (items) => uniq(items.map((i) => lexicon.canonicalKey(i.word)));

async function previewWords(items, out, ctx) {
  await lexicon.init();
  await quota.counts().catch(() => false);
  const known = items.filter((i) => !i.label && !i.def && E.findByWord(i.word).length).length;
  const fresh = wordsIn(freshIn(items)).length;
  const q = quota.info();
  const over = q.counted && fresh > q.left ? fresh - q.left : 0;
  let offline = false;
  const secs = Math.ceil((items.length - known - over) * 1.5);
  const nothing = over && !q.left && freshIn(items).length === items.length;
  clear(out, h('div.preview', h('h3', plural(items.length, 'word') + ' found'), h('p.sample', items.slice(0, 12).map((i) => (i.label ? `${i.word} (${i.label})` : i.word)).join(', '), items.length > 12 ? ` and ${items.length - 12} more` : ''),
    known ? h('p', `${known} already in your dictionary will be left alone${q.counted ? ' and do not count' : ''}.`) : null,
    over ? limitNotice(q.left ? `This list has ${plural(fresh, 'new word')}, and you can add ${q.left} more today. The first ${q.left} will be imported. The other ${over} will not be added. Import the same list again ${quota.resetText(q)}: words you already have are skipped.` : `This list has ${plural(fresh, 'new word')}. ${quota.limitText()}`, { hint: false }) : null,
    nothing ? null : h('label.check', h('input', { type: 'checkbox', onchange: (e) => { offline = e.target.checked; } }), 'Quick import: use only the bundled dictionary now, and fetch full details when I open each word'),
    nothing ? null : h('p.muted', `Full import takes about ${secs < 90 ? `${Math.max(secs, 5)} seconds` : `${Math.ceil(secs / 60)} minutes`}, because Wiktionary limits how fast an app may ask.`),
    h('div.row', nothing ? null : button(over && q.left ? `Import ${plural(q.left, 'word')}` : 'Import', () => runWords(items, out, ctx, offline), { kind: 'primary' }), button(nothing ? 'Close' : 'Cancel', () => clear(out)))));
  out.scrollIntoView({ block: 'nearest' });
}

async function runWords(items, out, ctx, offline) {
  const n = { added: 0, exists: 0 };
  const bad = [];
  const over = []; // new words the daily limit has no room for
  let i = 0; let stop = false;
  const bar = h('div'); const line = h('p', { role: 'status' }); const list = h('ul.plain.failed');
  const stopBtn = button('Stop', () => { stop = true; stopBtn.disabled = true; });
  clear(out, h('div.preview', bar, line, stopBtn, list));
  for (const item of items) {
    if (stop) break;
    clear(bar, progressBar(i, items.length, 'Words imported'));
    line.textContent = `${i + 1} of ${items.length}: ${item.word}`;
    i++;
    if (quota.isFull() && !E.findByWord(item.word).length) { over.push(item); continue; } // no need to look it up
    try {
      const r = await importItem(item, { gap: 1200, offline });
      if (r.state in n) n[r.state]++;
      else { bad.push({ item, why: r.note || 'not found in any source' }); list.append(h('li', h('b', item.word), h('span.muted', ` ${r.note || 'not found in any source'}`))); }
    } catch (e) { if (quota.isLimit(e)) over.push(item); else { bad.push({ item, why: e.message }); list.append(h('li', h('b', item.word), h('span.muted', ` ${e.message}`))); } }
  }
  const rest = items.slice(i);
  const again = [...bad.map((b) => b.item), ...rest];
  const summary = `${n.added} imported, ${n.exists} already there${bad.length ? `, ${bad.length} not imported` : ''}${over.length ? `, ${over.length} over the daily limit` : ''}${rest.length ? `, ${rest.length} not tried` : ''}.`;
  if (!ctx.alive()) toast(`Import finished. ${summary}`, bad.length || over.length ? 'warn' : 'good', { ms: 9000 });
  clear(out, h('div.preview', h('h3', stop ? 'Import stopped' : 'Import finished'), h('p', { role: 'status' }, summary),
    over.length ? limitNotice(`${plural(over.length, 'word was', 'words were')} not added. ${quota.limitText()}`, { hint: false }) : null,
    over.length ? h('details.over', h('summary', 'Words that were not added'), h('p.sample', over.map((x) => x.word).join(', '))) : null,
    bad.length ? h('div', h('h4', 'Not imported'), list) : null,
    h('div.row', h('a.btn', { href: '#/words' }, 'Open my words'), over.length ? button('Copy the words that were not added', async () => { await navigator.clipboard.writeText(over.map((x) => (x.def ? `${x.word}${x.label ? ` (${x.label})` : ''} : ${x.def}` : /[,;]/.test(x.word) ? `"${x.word}"` : x.word)).join('\n')); toast('Copied. Paste them here again after the daily reset.', 'good'); }) : null,
      again.length ? button(`Try ${again.length === 1 ? 'it' : `these ${again.length}`} again`, () => runWords(again, out, ctx, offline)) : null)));
}
