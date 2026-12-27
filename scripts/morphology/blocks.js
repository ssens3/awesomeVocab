// How word parts are drawn: joined blocks, prefix on the left, root in the middle, suffix on the right.
// Shared by the word page, the Morphology page and the page shown when the daily limit is reached.

import { h } from '../core/util.js';
import { icon, button, spinner } from '../core/ui.js';
import { query } from '../core/router.js';
import { feature } from '../settings/settings.js';
import * as R from './reference.js';

/** Address of a part, for links from the word pages. */
export const partHref = (id) => '#/morphology' + query({ part: id });
export const kindName = (p) => (p.base ? 'base word' : R.KINDS[p.kind]);
const quoted = (t) => (t ? `\u201c${t}\u201d` : '');

/** The written form of an element, whatever is known about it. */
const nameOf = (x) => x.part?.name || (x.either ? [...new Set(x.either.map((p) => p.name))].join(' or ') : x.gap);

/** One block. A link where the part has a page of its own. */
function block(x, { small }) {
  const kind = x.part?.kind || x.either?.[0].kind || x.kind || 'r';
  if (x.either) {
    const several = new Set(x.either.map((p) => p.name)).size > 1; // different roots, not one form with two meanings
    return h('span.block.' + kind, h('b', nameOf(x)),
      small ? null : h('small', several ? 'several candidates' : 'one of these; the sources do not say which'),
      small ? null : h('span.block-means', x.either.map((p, i) => [i ? ' or ' : '', feature('morphology') ? h('a', { href: partHref(p.id) }, quoted(p.meaning)) : quoted(p.meaning)])));
  }
  if (!x.part) return h('span.block.other.' + kind, h('b', x.gap), small ? null : h('small', 'not in the reference list'), small || !x.g ? null : h('span.block-means', quoted(x.g)));
  const p = x.part;
  const inner = [h('b', p.name), small ? null : h('small', kindName(p) + (x.h ? ', historical' : '')), small ? null : p.meaning ? h('span.block-means', quoted(p.meaning)) : p.base ? h('span.block-means', 'English word') : null];
  const cls = 'span.block.' + kind;
  return feature('morphology') && !small ? h(cls.replace('span', 'a'), { href: partHref(p.id), title: `About ${p.name}`, dataset: { part: p.id } }, inner) : h(cls, inner);
}
/** The parts of a word in a row. `small` leaves out everything but the forms. */
export const blocks = (items, { small = false } = {}) => h('div.blocks' + (small ? '.small' : ''), items.map((x) => block(x, { small })));

/** "in- “in, into, on” + spec “look”" */
export const formula = (items) => items.map((x, i) => [i ? ' + ' : '', h('b', nameOf(x)), ' ', x.either ? 'with one of several meanings' : quoted(x.part ? x.part.meaning : x.g)]);

/** What the reader has to know to judge an analysis: how the word was put together and how sure that is. */
export function notes(a) {
  const out = [];
  const names = (list) => list.map(nameOf).join(', ');
  const old = a.items.filter((x) => x.h && x.part);
  if (a.many) out.push(['flag', `More than one word is spelled \u201c${a.word}\u201d, each with its own origin. These parts belong to one of them, and it may not be the meaning on this page.`]);
  if (a.items.some((x) => x.u)) out.push(['flag', `Uncertain: the source itself says \u201cperhaps\u201d, \u201cprobably\u201d or similar, or names several roots without saying which one it is${a.items.every((x) => x.u) ? '' : ` (${names(a.items.filter((x) => x.u))})`}.`]);
  if (old.length === a.items.filter((x) => x.part).length && old.length) out.push(['', a.items.length > 1 ? `Historical: these parts were joined in ${tongues(old)}, before the word came into English. In modern English it works as one piece.` : `Historical: the word goes back to this ${kindName(old[0].part)} in ${tongues(old)}.`]);
  else if (old.length) out.push(['', `Marked historical: ${names(old)}. ${old.length === 1 ? 'That part goes' : 'Those parts go'} back to ${tongues(old)}; the rest was added in English.`]);
  const hidden = old.filter((x) => x.part.kind === 'r' && !R.visible(x.part, a.word));
  if (hidden.length) out.push(['', `The spelling has changed so much that the root ${names(hidden)} can no longer be seen in the word.`]);
  return out;
}
const tongues = (list) => [...new Set(list.map((x) => (/Latin and Greek/.test(x.part.lang) ? 'Latin or Greek' : /Greek/.test(x.part.lang) ? 'Greek' : /Latin/.test(x.part.lang) ? 'Latin' : 'an older language')))].join(' or ');

/** Where an analysis comes from. */
export function basis(a) {
  const w = R.wiktionary(a.word);
  const link = (s) => h('a.src', { href: s.url, target: '_blank', rel: 'noopener' }, s.name);
  const used = new Set(a.items.map((x) => x.from));
  const list = a.items.find((x) => x.from === 'list')?.part.sources.find((x) => /^Wikipedia/.test(x.name));
  const all = [used.has('etymology') ? w : null, used.has('morphynet') ? R.MORPHYNET : null, list].filter(Boolean);
  return h('p.muted', 'Based on: ', all.map((x, i) => [i ? '; ' : '', link(x)]), '. The page of each part lists its own sources.');
}

/** The analysis of one word, loaded when it is shown. `get` returns the analysis. */
export function wordParts(get, { empty = true } = {}) {
  const box = h('div.stack.word-parts', spinner('Looking for word parts'));
  const load = async () => {
    try {
      const a = await get();
      if (a.state === 'parts') box.replaceChildren(blocks(a.items), ...notes(a).map(([ic, t]) => h('p' + (ic ? '.uncertain' : '.muted'), ic ? icon(ic, 16) : null, h('span', t))), basis(a));
      else if (!empty || a.state === 'phrase') box.remove();
      else box.replaceChildren(h('p.no-parts', a.state === 'whole' ? `The sources do not divide \u201c${a.word}\u201d into a prefix, root, or suffix.${a.unsure ? ' Its origin is uncertain.' : ' Many everyday words are a single piece.'}` : `No analysis is available. None of the sources used here explains how \u201c${a.word}\u201d is built.`));
    } catch (e) { box.replaceChildren(h('p.muted', e.message), h('div', button('Try again', () => { box.replaceChildren(spinner('Looking for word parts')); load(); }))); }
  };
  load();
  return box;
}

