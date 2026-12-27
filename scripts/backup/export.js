// Text export and full JSON backup.

import * as store from '../core/store.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { collator, dayKey } from '../core/util.js';

export const FORMAT = 'awesomevocab-backup';
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const sorted = (list) => [...list].sort((a, b) => collator.compare(E.shown(a), E.shown(b)) || (a.order ?? 0) - (b.order ?? 0));

/** "bank (financial institution) : a business ..." one entry per line, A to Z. */
export function basicText(entries) {
  return sorted(entries).map((e) => `${E.titleOf(e)} : ${oneLine(e.def)}`).join('\n') + '\n';
}

/** The same lines, followed by indented details. Example sentences from dictionaries are left out. */
export async function extendedText(entries, { pos = true, notes = true, cats = true, senses = false, spelling = true } = {}) {
  const out = [];
  for (const e of sorted(entries)) {
    const p = E.personal(e.id);
    out.push(`${E.titleOf(e)} : ${oneLine(e.def)}`);
    if (pos) out.push(`    Part of speech: ${e.pos.join(', ')}`);
    if (E.isCustom(e)) out.push('    Type: custom entry');
    if (spelling && e.us && e.uk) out.push(`    Spelling: ${e.us} (US), ${e.uk} (UK)${e.spellNote ? `, ${e.spellNote}` : ''}`);
    if (cats && e.cats?.length) out.push(`    Categories: ${C.forEntry(e).map((c) => c.name).join(', ')}`);
    if (senses) {
      const d = await store.getDict(e.id);
      const all = (d?.parts || []).flatMap((x) => x.senses.filter((s) => s.def).map((s) => `${x.pos}: ${oneLine(s.def)}`));
      if (all.length > 1) out.push('    Meanings:', ...all.map((x, i) => `      ${i + 1}. ${x}`));
    }
    if (notes) {
      if (p.def) out.push(`    My definition: ${oneLine(p.def)}`);
      if (p.notes) out.push(`    My notes: ${oneLine(p.notes)}`);
      for (const x of p.examples || []) out.push(`    My example: ${oneLine(x)}`);
    }
    out.push('');
  }
  return out.join('\n');
}

/** Everything in the account, in one object. */
export async function fullBackup() {
  const entries = [];
  for (const e of sorted(E.all())) entries.push({ ...e, dict: await store.getDict(e.id) });
  return {
    format: FORMAT, version: 1, exportedAt: new Date().toISOString(),
    counts: { entries: entries.length, categories: C.list().length },
    entries, personal: store.all('personal'), cards: store.all('cards'), categories: store.all('categories'), categoryImages: store.all('categoryImages'),
    settings: store.get('settings', 'app') || {}, studyHistory: store.all('studyHistory'), searchHistory: store.all('searchHistory'),
    attribution: 'Dictionary text comes from Wiktionary (CC BY-SA 4.0), Open English WordNet (CC BY 4.0) and the other sources listed per entry.',
  };
}
export const fileName = (what, ext) => `awesomeVocab-${what}-${dayKey()}.${ext}`;
