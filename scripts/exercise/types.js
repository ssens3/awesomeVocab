// The question types of both modes, with the names people see.

export const TYPES = {
  show: { name: 'Show meaning', hint: 'See a word, recall what it means', icon: 'book' },
  recall: { name: 'Recall word', hint: 'See a meaning, recall the word', icon: 'recall' },
  meaning: { name: 'Word to meaning', hint: 'Choose what a word means', icon: 'book' },
  word: { name: 'Meaning to word', hint: 'Choose the word for a meaning', icon: 'recall' },
  blank: { name: 'Fill in the blank: sentence', hint: 'A sentence with the word missing', icon: 'gap' },
  talk: { name: 'Fill in the blank: conversation', hint: 'A short conversation with the word missing', icon: 'talk' },
  match: { name: 'Match words and meanings', hint: 'Several words, each with one meaning', icon: 'match' },
  use: { name: 'Word in context', hint: 'A situation, and which word suits it best', icon: 'context' },
  multi: { name: 'Several correct answers', hint: 'Select every meaning or synonym that is right', icon: 'multi' },
};
export const MODES = {
  flash: ['show', 'recall', 'blank', 'talk', 'match', 'multi'],
  quiz: ['meaning', 'word', 'blank', 'talk', 'match', 'use', 'multi'],
};
export const MIXES = { equal: 'Equal', percent: 'Percentages', random: 'Random' };
export const CHOICES = [2, 3, 4, 5, 6];
export const PAIRS = [3, 4, 5, 6];
export const MAX_QUESTIONS = 100;
export const MAX_BUILT = 200; // cards of the built kinds in one flashcard session

/** What a set asks when nothing else has been chosen. */
export const defaults = (mode) => ({
  mode, name: '', source: 'cat', cats: [], ids: [], count: mode === 'quiz' ? 10 : 0,
  types: mode === 'quiz' ? ['meaning', 'word', 'blank', 'multi'] : ['show'],
  mix: 'equal', pct: {}, choices: 4, pairs: 4, blank: mode === 'quiz' ? 'choose' : 'think', clue: 'show', order: 'random', plan: 'practice',
});
const one = (v, list, d) => (list.includes(v) ? v : d);
/** Whatever is read from storage or a backup is brought into this shape, so an odd value cannot break a set. */
export function normal(s, mode = s?.mode) {
  mode = one(mode, ['flash', 'quiz'], 'flash');
  const d = defaults(mode);
  const strings = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string'))] : []);
  const types = MODES[mode].filter((t) => strings(s.types).includes(t));
  const n = Math.round(+s.count);
  return {
    ...d, mode, name: String(s.name || '').slice(0, 80), source: one(s.source, ['cat', 'words', 'all', 'favorites', 'difficult'], 'words'), cats: strings(s.cats), ids: strings(s.ids),
    count: Number.isFinite(n) ? Math.min(MAX_QUESTIONS, Math.max(mode === 'quiz' ? 1 : 0, n)) : d.count,
    types: types.length ? types : d.types, mix: one(s.mix, Object.keys(MIXES), 'equal'),
    pct: Object.fromEntries(Object.entries(s.pct || {}).filter(([t, p]) => MODES[mode].includes(t) && Number.isFinite(+p)).map(([t, p]) => [t, Math.min(100, Math.max(0, Math.round(+p)))])),
    choices: one(+s.choices, CHOICES, 4), pairs: one(+s.pairs, PAIRS, 4),
    blank: one(s.blank, mode === 'quiz' ? ['choose', 'type'] : ['think', 'choose', 'type'], d.blank), clue: one(s.clue, ['show', 'ask'], 'show'),
    order: one(s.order, ['random', 'az', 'new', 'weak'], 'random'), plan: one(s.plan, ['practice', 'srs'], 'practice'),
  };
}
