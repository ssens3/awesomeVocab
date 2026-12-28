// Settings live in one synced document (settings/app). Defaults fill whatever is missing, so new
// options added later never break an older account.

import * as store from '../core/store.js';

export const FEATURES = [
  ['audio', 'Pronunciation audio', 'Play buttons for recordings and the computer voice'],
  ['ipa', 'IPA', 'Phonetic transcriptions'],
  ['ipaGuide', 'IPA page', 'The guide to the symbols and sounds of English'],
  ['morphology', 'Morphology page', 'The collection of roots, prefixes and suffixes in your words'],
  ['etymology', 'Etymology', 'Where a word comes from'],
  ['formation', 'Word formation', 'The roots, prefixes and suffixes shown with a word'],
  ['idioms', 'Idioms, phrases and their origins', ''],
  ['synonyms', 'Synonyms and antonyms', ''],
  ['grammar', 'Grammar and usage', 'Inflections, patterns and collocations'],
  ['examples', 'Example sentences', ''],
  ['related', 'Related words', ''],
  ['categories', 'Categories', 'Tags, filters and the category pages'],
  ['flashcards', 'Exercise', 'Flashcards, quizzes and review reminders'],
  ['recommendations', 'Recommendations', 'Suggested new words'],
  ['statistics', 'Statistics', 'The Progress page. Your history is still recorded'],
];

export const DASHBOARD = [
  ['review', 'Flashcard review'],
  ['reminders', 'Reminders'],
  ['recent', 'Recently added'],
  ['studied', 'Recently studied'],
  ['recommended', 'Recommended words'],
  ['categories', 'Categories'],
  ['stats', 'Learning statistics'],
  ['due', 'Words needing review'],
  ['favorites', 'Favorite words'],
];

export const DEFAULTS = {
  theme: 'system', palette: 'seaglass', accent: '', background: '', gradient: 'none', density: 'comfortable', navCollapsed: false,
  dialect: 'us',
  features: Object.fromEntries(FEATURES.map(([k]) => [k, true])),
  dashboard: DASHBOARD.map(([id]) => ({ id, on: !['due'].includes(id) })),
  study: { retention: 0.9, newPerDay: 15, direction: 'word', order: 'random' },
  rec: { levels: [], excluded: [] },
  open: {}, // which sections of a word page are open
};

const merge = (d, v) => {
  if (Array.isArray(d) || typeof d !== 'object' || d === null) return v === undefined ? d : v;
  const out = { ...d };
  for (const k of Object.keys(v || {})) out[k] = k in d ? merge(d[k], v[k]) : v[k];
  return out;
};

export function settings() {
  const s = merge(DEFAULTS, store.get('settings', 'app') || {});
  const known = new Set(s.dashboard.map((x) => x.id));
  for (const [id] of DASHBOARD) if (!known.has(id)) s.dashboard.push({ id, on: true });
  s.dashboard = s.dashboard.filter((x) => DASHBOARD.some(([id]) => id === x.id));
  return s;
}
export const update = (fields) => store.patch('settings', 'app', fields);
export const feature = (k) => settings().features[k] !== false;
export const setFeature = (k, on) => update({ features: { ...settings().features, [k]: on } });
export const dialect = () => (settings().dialect === 'uk' ? 'uk' : 'us');
