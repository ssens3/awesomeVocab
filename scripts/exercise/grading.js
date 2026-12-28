// Is an answer right? No rule here depends on the screen, so the same checks serve both modes and the tests.

/** Capitals, punctuation, accents, spaces and hyphens make no difference when a word is typed. */
export const loose = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const withoutArticle = (s) => String(s || '').trim().replace(/^(?:an?|the|to)\s+(?=\S)/i, '');

/** One letter wrong, missing, extra or swapped. */
export function nearly(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** Has enough been entered to check it? */
export function complete(q, a) {
  if (q.form === 'one') return Number.isInteger(a?.pick);
  if (q.form === 'many') return !!a?.picks?.length;
  if (q.form === 'text') return !!loose(a?.text);
  if (q.form === 'match') return !!a?.pairs && q.pairs.every((_, i) => Number.isInteger(a.pairs[i]));
  return true;
}

/**
 * @returns { ok, ... }
 *   one, many  marks: for each choice 'hit' (right and chosen), 'miss' (right, not chosen), 'wrong' (chosen, not right) or ''
 *   text       how: 'exact' | 'form' (another form of the word) | 'synonym' | 'nearly' | ''
 *   match      rows: for each word true or false
 */
export function grade(q, a) {
  if (q.form === 'one' || q.form === 'many') {
    const picks = new Set(q.form === 'one' ? [a?.pick] : a?.picks || []);
    const marks = q.options.map((o, i) => (o.ok ? (picks.has(i) ? 'hit' : 'miss') : picks.has(i) ? 'wrong' : ''));
    // every right choice and no wrong one: a part of the answer does not count
    return { ok: marks.every((m) => m === 'hit' || m === ''), marks };
  }
  if (q.form === 'text') {
    const typed = [loose(a?.text), loose(withoutArticle(a?.text))];
    const is = (w) => typed.includes(loose(w)) || typed.includes(loose(withoutArticle(w)));
    if (!typed[0]) return { ok: false, how: '' };
    if (is(q.accept.form)) return { ok: true, how: 'exact' };
    if (q.accept.words.some(is)) return { ok: true, how: 'form' };
    if (q.accept.also.some(is)) return { ok: true, how: 'synonym' };
    return { ok: false, how: q.accept.words.some((w) => typed.some((t) => nearly(t, loose(w)))) ? 'nearly' : '' };
  }
  if (q.form === 'match') {
    // pairs[i] is the row of `order` chosen for word i
    const rows = q.pairs.map((_, i) => q.order[a?.pairs?.[i]] === i);
    return { ok: rows.every(Boolean), rows };
  }
  return { ok: null };
}

/** The entries a question tells something about, each with right or wrong. */
export const perWord = (q, r) => (q.form === 'match' ? q.pairs.map((p, i) => ({ id: p.id, w: p.w, ok: r.rows[i] })) : [{ id: q.id, w: q.about?.word || '', ok: r.ok }]);
