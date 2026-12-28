// How many questions of each type, and in what order.

import { shuffle } from '../core/util.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Percentages as whole numbers of questions that add up exactly (largest remainders get the leftovers). */
export function byPercent(n, pct) {
  const rows = Object.entries(pct).filter(([, p]) => p > 0).map(([t, p]) => { const x = (n * p) / 100; return { t, n: Math.floor(x + 1e-9), rest: x - Math.floor(x + 1e-9), r: Math.random() }; });
  let left = n - rows.reduce((a, r) => a + r.n, 0);
  for (const r of [...rows].sort((a, b) => b.rest - a.rest || a.r - b.r)) { if (left <= 0) break; r.n++; left--; }
  return Object.fromEntries(rows.map((r) => [r.t, r.n]));
}
/** The same number of each. When it does not divide evenly, chance decides who gets one more, so no type is favored for good. */
export function evenly(n, types) {
  const each = Math.floor(n / types.length);
  const more = new Set(shuffle(types).slice(0, n % types.length));
  return Object.fromEntries(types.map((t) => [t, each + (more.has(t) ? 1 : 0)]));
}
/** By chance, but a type that has come up often becomes less likely and never comes three times in a row if there is another. */
export function randomly(n, types) {
  const count = Object.fromEntries(types.map((t) => [t, 0]));
  const seq = [];
  for (let i = 0; i < n; i++) {
    const may = types.filter((t) => types.length < 2 || !(seq.at(-1) === t && (seq.at(-2) === t || Math.random() < 0.7)));
    const w = may.map((t) => 1 / (1 + count[t]));
    let x = Math.random() * w.reduce((a, b) => a + b, 0);
    let k = 0;
    while (k < may.length - 1 && (x -= w[k]) > 0) k++;
    seq.push(may[k]); count[may[k]]++;
  }
  return { count, seq };
}
/** Spread the types so that the same one rarely comes twice in a row. */
export function spread(count) {
  const left = { ...count };
  const total = Object.values(left).reduce((a, b) => a + b, 0);
  const seq = [];
  for (let i = 0; i < total; i++) {
    const open = Object.keys(left).filter((t) => left[t] > 0);
    const rest = total - i;
    const must = open.find((t) => t !== seq.at(-1) && left[t] > rest / 2);
    const may = open.filter((t) => t !== seq.at(-1));
    // among the others, likelier when more of them are still to come
    const bag = (may.length ? may : open).flatMap((t) => Array(left[t]).fill(t));
    const t = must || pick(bag);
    seq.push(t); left[t]--;
  }
  return seq;
}
export const total = (pct, types) => types.reduce((a, t) => a + (Number(pct?.[t]) || 0), 0);

/** The planned order of types for n questions. mix: 'equal' | 'percent' | 'random' */
export function plan(n, { types, mix = 'equal', pct = {} }) {
  if (!types.length || n < 1) return [];
  if (mix === 'random') return randomly(n, types).seq;
  if (mix === 'percent' && total(pct, types) === 100) return spread(byPercent(n, Object.fromEntries(types.map((t) => [t, pct[t] || 0]))));
  return spread(evenly(n, types));
}
/** Percentages that start even and add up to 100. */
export function evenPercent(types) { const r = byPercent(100, Object.fromEntries(types.map((t) => [t, 100 / types.length]))); return Object.fromEntries(types.map((t) => [t, r[t]])); }
