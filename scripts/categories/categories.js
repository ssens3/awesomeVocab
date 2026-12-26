// Category data: defaults, automatic suggestions, and every change to a category.

import * as store from '../core/store.js';
import { uid, collator, slug } from '../core/util.js';

export const DEFAULTS = [
  ['emotions', 'Emotions', '#f6b8c4', 'Feelings, moods and how they show'],
  ['objects', 'Objects', '#f4c6a0', 'Things you can see and touch'],
  ['scientific', 'Scientific', '#a5d8d8', 'Science, medicine and technology'],
  ['personality', 'Personality', '#e9b9dc', 'Character and temperament'],
  ['literature', 'Literature', '#d6bdea', 'Literary, poetic and rhetorical words'],
  ['academic', 'Academic', '#a9cdec', 'Words for essays, research and argument'],
  ['nature', 'Nature', '#a9d9b8', 'Animals, plants, weather and landscape'],
  ['actions', 'Actions', '#f2dc8f', 'Things people and things do'],
  ['descriptive-words', 'Descriptive words', '#cfe0a0', 'Adjectives and adverbs'],
  ['social-interactions', 'Social interactions', '#bcc0f0', 'Talking, dealing and living with others'],
  ['abstract-concepts', 'Abstract concepts', '#c3cdd2', 'Ideas you cannot touch'],
  ['idioms-and-expressions', 'Idioms and expressions', '#d8c6b0', 'Set phrases with a meaning of their own'],
];

export const list = () => store.all('categories').sort((a, b) => collator.compare(a.name, b.name));
export const byId = (id) => store.get('categories', id);
export const forEntry = (e) => (e.cats || []).map(byId).filter(Boolean).sort((a, b) => collator.compare(a.name, b.name));
export const entriesIn = (id) => store.all('entries').filter((e) => e.cats?.includes(id));
export function counts() {
  const m = new Map();
  for (const e of store.all('entries')) for (const c of e.cats || []) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

/** Create the starter categories once per account. mtime 1 lets any synced version win. */
export async function seed() {
  const s = store.get('settings', 'app') || {};
  if (s.seeded) return;
  await store.putMany(DEFAULTS.filter(([id]) => !store.get('categories', id)).map(([id, name, color, description]) => ({ col: 'categories', id, mtime: 1, data: { name, color, description, auto: true, created: Date.now() } })));
  await store.put('settings', 'app', { ...s, seeded: true });
}

/** Give categories to words that were saved before any category existed. */
export async function suggestMissing() {
  const items = [];
  for (const e of store.all('entries')) if (e.auto && !e.cats?.length) { const d = await store.getDict(e.id); if (d) items.push({ col: 'entries', id: e.id, data: { ...e, cats: suggest(e, d) } }); }
  await store.putMany(items);
}

export function nameTaken(name, exceptId) {
  const n = name.trim().toLowerCase();
  return list().some((c) => c.id !== exceptId && c.name.toLowerCase() === n);
}
/** Create or update. Returns the id. */
export async function save(id, fields) {
  if (!id) { id = slug(fields.name); if (store.get('categories', id)) id += '-' + uid().slice(0, 4); fields = { created: Date.now(), ...fields }; }
  await store.patch('categories', id, { ...fields, auto: false }); // no longer an untouched starter
  return id;
}
/** Deleting a category only removes the tag. The words stay in the dictionary. */
export async function removeCategory(id) {
  await store.putMany(entriesIn(id).map((e) => ({ col: 'entries', id: e.id, data: { ...e, cats: e.cats.filter((c) => c !== id) } })));
  if (store.get('categoryImages', id)) await store.remove('categoryImages', id);
  await store.remove('categories', id);
}
/** Set the categories of one entry by hand; automatic suggestions leave it alone afterwards. */
export const setEntry = (e, cats) => store.put('entries', e.id, { ...e, cats: [...new Set(cats)], auto: false });
export function addEntries(entries, catId) {
  return store.putMany(entries.filter((e) => !e.cats?.includes(catId)).map((e) => ({ col: 'entries', id: e.id, data: { ...e, cats: [...(e.cats || []), catId], auto: false } })));
}
export function dropEntries(entries, catId) {
  return store.putMany(entries.filter((e) => e.cats?.includes(catId)).map((e) => ({ col: 'entries', id: e.id, data: { ...e, cats: e.cats.filter((c) => c !== catId), auto: false } })));
}

// ---- automatic suggestions --------------------------------------------------------------------
// Three kinds of evidence, strongest first: WordNet's semantic field for the meaning, the subject
// and register labels printed by Wiktionary, and wording that recurs in definitions.

const FIELD = {
  'noun.feeling': [['emotions', 3]], 'verb.emotion': [['emotions', 3]],
  'noun.artifact': [['objects', 3]], 'noun.food': [['objects', 2]], 'noun.substance': [['scientific', 1.5], ['objects', 1]],
  'noun.animal': [['nature', 3]], 'noun.plant': [['nature', 3]], 'noun.phenomenon': [['nature', 1], ['scientific', 0.9], ['abstract-concepts', 1.1]], 'noun.object': [['nature', 2.5]], 'verb.weather': [['nature', 3]], 'noun.location': [['nature', 1]],
  'noun.body': [['scientific', 2.5]], 'noun.process': [['scientific', 2]], 'noun.quantity': [['scientific', 1.5], ['abstract-concepts', 1]],
  'noun.act': [['actions', 1.5]], 'noun.cognition': [['abstract-concepts', 2.5], ['academic', 1.2]], 'noun.attribute': [['abstract-concepts', 2]], 'noun.state': [['abstract-concepts', 2]], 'noun.relation': [['abstract-concepts', 2]], 'noun.time': [['abstract-concepts', 1.5]], 'noun.motive': [['emotions', 1], ['abstract-concepts', 2]], 'noun.event': [['abstract-concepts', 1.5]],
  'noun.communication': [['social-interactions', 1.6], ['literature', 0.8]], 'verb.communication': [['social-interactions', 2.4], ['actions', 1]], 'verb.social': [['social-interactions', 2.6], ['actions', 1]], 'noun.group': [['abstract-concepts', 1], ['social-interactions', 0.9]], 'noun.possession': [['abstract-concepts', 1.4], ['objects', 0.8]], 'noun.shape': [['abstract-concepts', 1], ['descriptive-words', 0.8]], 'noun.person': [['social-interactions', 1.4], ['personality', 1]],
  'verb.motion': [['actions', 3]], 'verb.contact': [['actions', 3]], 'verb.creation': [['actions', 2.5]], 'verb.change': [['actions', 2]], 'verb.competition': [['actions', 2.5]], 'verb.consumption': [['actions', 2.5]], 'verb.body': [['actions', 2.5]], 'verb.possession': [['actions', 2]], 'verb.perception': [['actions', 2]], 'verb.cognition': [['actions', 1.5], ['academic', 1.4]], 'verb.stative': [['actions', 1]],
};
const LABELS = [
  [/\b(biology|chemistry|physics|medicine|anatomy|physiology|pathology|botany|zoology|genetics|geology|astronomy|mathematics|computing|engineering|biochemistry|neuroscience|psychology|statistics|ecology|pharmacology|electronics|virology|meteorology|sciences?|technology|aviation)\b/i, 'scientific', 3],
  [/\b(literary|poetic|poetry|literature|rhetoric|prosody|narratology|mythology|drama|theater|theatre)\b/i, 'literature', 3],
  [/\b(formal|academic|philosophy|logic|linguistics|law|economics|sociology|grammar)\b/i, 'academic', 2.2],
  [/\b(idiomatic|idiom)\b/i, 'idioms-and-expressions', 2.5],
];
const WORDING = [
  [/\b(feeling|emotion|emotional|sadness|grief|joy|anger|fear|love|affection|distress|happiness|sorrow|longing|anxiety|mood|passion|pity|delight|regret|shame|desire|melanchol\w+)\b/gi, 'emotions', 1.3],
  [/\b(disposition|temperament|personality|character|inclined to|tending to|disposed to|person who|showing (?:a )?(?:great |much )?(?:care|courage|kindness|patience|intelligence|pride)|friendly|stubborn|generous|cheerful|talkative|obstinate|brave|modest|arrogant|honest)\b/gi, 'personality', 1.3],
  [/\b(poem|poetry|novel|literary|verse|narrative|story|metaphor|prose|rhetorical|fiction|allegory|satire)\b/gi, 'literature', 1.2],
  [/\b(theory|concept|evidence|argument|analysis|research|principle|hypothesis|reasoning|study of|logical|knowledge|academic|evaluate|interpret\w*)\b/gi, 'academic', 1.1],
  [/\b(organism|cell|disease|chemical|species|electr\w+|molecule|atom|gene\w*|medical|bacteria|scientific|physical|energy|mathematical|device that)\b/gi, 'scientific', 1.1],
  [/\b(plant|animal|tree|flower|river|sea|ocean|weather|wind|rain|forest|bird|mountain|season|insect|land)\b/gi, 'nature', 0.8],
  [/\b(society|social|friendship|conversation|polite|greeting|agreement|negotiat\w+|community|relationship|together|others|another person)\b/gi, 'social-interactions', 0.9],
];

/** Suggest one to three categories for a freshly looked-up entry. */
export function suggest(summary, dict) {
  const score = new Map();
  const add = (id, n) => score.set(id, (score.get(id) || 0) + n);
  const senses = dict.parts.flatMap((p) => p.senses.filter((s) => !s.old).slice(0, 6));
  // fields of the main part of speech count in full, those of its other uses only a little
  const lead = { noun: 'noun', verb: 'verb', adjective: 'adj', adverb: 'adv' }[summary.pos[0]] || '';
  let k = 0;
  for (const d of (dict.dom || []).slice(0, 6)) { const own = d.startsWith(lead); (FIELD[d] || []).forEach(([id, n]) => add(id, own ? n / (1 + k * 0.5) : n * 0.25)); if (own) k++; }
  senses.forEach((s, i) => (s.labels || []).forEach((l) => LABELS.forEach(([re, id, n]) => { if (re.test(l)) add(id, n / (1 + i * 0.6)); })));
  const text = senses.slice(0, 4).map((s) => s.def || '').join(' ');
  for (const [re, id, n] of WORDING) { const hits = new Set((text.match(re) || []).map((x) => x.toLowerCase())).size; if (hits) add(id, n * Math.min(hits, 3)); }
  const main = summary.pos[0];
  if (main === 'adjective' || main === 'adverb') add('descriptive-words', 2);
  if (main === 'verb') add('actions', 1);
  if (['idiom', 'proverb', 'phrase'].includes(main) || summary.word.includes(' ')) add('idioms-and-expressions', 3);
  if (summary.lv >= 5 && score.has('academic')) add('academic', 0.8);
  // your own categories can carry keywords
  for (const c of store.all('categories')) {
    const keys = String(c.keywords || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
    const hay = `${summary.word} ${text} ${senses.flatMap((s) => s.labels || []).join(' ')}`.toLowerCase();
    if (keys.some((k) => new RegExp(`(^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(hay))) add(c.id, 4);
  }
  // every word gets at least one category, even on thin evidence
  add({ verb: 'actions', adjective: 'descriptive-words', adverb: 'descriptive-words' }[main] || 'abstract-concepts', 0.1);
  const ranked = [...score].filter(([id]) => byId(id)).sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[1] || 0;
  const good = ranked.filter(([, n]) => n >= Math.max(1, top * 0.45)).slice(0, 3);
  return (good.length ? good : ranked.slice(0, 1)).map(([id]) => id);
}
