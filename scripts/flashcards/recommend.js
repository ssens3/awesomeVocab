// New-word recommendations, worked out on this device from your own dictionary.
//
// Candidates come from words linked to yours (synonyms, opposites, same root) and from the
// bundled word list in the subjects and levels you study. Each keeps the reason it was picked.

import * as lexicon from '../dictionary/lexicon.js';
import * as E from '../entries/entries.js';
import * as C from '../categories/categories.js';
import { settings, update, dialect } from '../settings/settings.js';
import { events, recentSearches } from '../stats/history.js';
import { DAY } from '../core/util.js';

const FIELDS = { emotions: ['noun.feeling', 'verb.emotion'], objects: ['noun.artifact'], scientific: ['noun.substance', 'noun.process', 'noun.phenomenon', 'noun.body'], personality: ['noun.attribute', 'adj.all'], literature: ['noun.communication'], academic: ['noun.cognition', 'verb.cognition', 'noun.relation'], nature: ['noun.animal', 'noun.plant', 'noun.object'], actions: ['verb.motion', 'verb.contact', 'verb.creation', 'verb.change'], 'descriptive-words': ['adj.all', 'adv.manner'], 'social-interactions': ['verb.social', 'verb.communication', 'noun.group'], 'abstract-concepts': ['noun.state', 'noun.attribute', 'noun.motive'] };

/** Levels to recommend: your choice, or the middle of your dictionary and one step up. */
export function targetLevels() {
  const chosen = settings().rec.levels;
  if (chosen.length) return { levels: new Set(chosen), auto: false };
  const lv = E.all().map((e) => e.lv).filter(Boolean).sort((a, b) => a - b);
  const mid = lv.length >= 5 ? lv[Math.floor(lv.length / 2)] : 4;
  return { levels: new Set([mid, Math.min(6, mid + 1)]), auto: true };
}
export const exclude = (w) => { const r = settings().rec; return update({ rec: { ...r, excluded: [...new Set([...r.excluded, w.toLowerCase()])] } }); };
export const include = (w) => { const r = settings().rec; return update({ rec: { ...r, excluded: r.excluded.filter((x) => x !== w) } }); };

let listing = null;
/** Returns [{ w, level, estimated, reason, gloss, pos }] */
export async function recommend(n = 12, { skip = new Set() } = {}) {
  await lexicon.init();
  const mine = E.all();
  const known = new Set(mine.flatMap((e) => [e.word, e.us, e.uk, e.key]).filter(Boolean).map((w) => w.toLowerCase()));
  const excluded = new Set(settings().rec.excluded);
  const { levels } = targetLevels();
  const pool = new Map();
  const put = (w, score, reason) => {
    const k = lexicon.canonicalKey(w);               // "organise" and "organize" are one suggestion
    const sp = lexicon.spellings(k);
    const shown = dialect() === 'uk' && sp && !sp.note ? sp.uk : k; // American unless you chose British
    const all = [k, shown, w.toLowerCase()];
    if (all.some((x) => known.has(x) || excluded.has(x) || skip.has(x)) || !/^[a-z]{3,}$/.test(k)) return;
    const q = lexicon.quickLevel(k);
    if (!q.level) return;
    const fit = levels.has(q.level) ? 3 : [...levels].some((l) => Math.abs(l - q.level) === 1) ? 0.5 : -4;
    const c = pool.get(k);
    const total = (c?.score || fit + (q.estimated ? 0 : 0.6)) + score;
    pool.set(k, { w: shown, key: k, ...q, score: total, reason: !c || score > c.part ? reason : c.reason, part: Math.max(score, c?.part || 0) });
  };

  // 1. words linked to yours, weighted toward what you added, searched or studied lately
  const now = Date.now();
  const studied = new Map();
  for (const e of events()) studied.set(e.id, e.t);
  const searched = new Set(recentSearches(40).map((s) => s.q.toLowerCase()));
  const heat = (e) => (now - e.added < 7 * DAY ? 1.5 : 0.6) + (now - (studied.get(e.id) || 0) < 7 * DAY ? 0.8 : 0) + (searched.has(e.word.toLowerCase()) ? 0.5 : 0) + (E.personal(e.id).fav ? 0.5 : 0);
  for (const e of [...mine].sort((a, b) => heat(b) - heat(a)).slice(0, 150)) {
    const h = heat(e);
    (e.links || []).forEach((w, i) => put(w, h * (1.6 - i * 0.04), sameRoot(w, e.word) ? `Same family as ${e.word}` : `Related to ${e.word}`));
  }
  // 2. words from the subjects you collect most
  const counts = [...C.counts()].sort((a, b) => b[1] - a[1]).slice(0, 4).filter(([id]) => FIELDS[id]);
  listing ||= lexicon.listing();
  const byDomain = new Map();
  counts.forEach(([id], i) => FIELDS[id].forEach((d) => { if (!byDomain.has(d)) byDomain.set(d, { id, w: 1.2 - i * 0.2 }); }));
  const seed = Math.floor(now / DAY);
  for (const x of listing) {
    if (!levels.has(x.level) || x.estimated) continue;                // only words with a published level
    const jitter = (hash(x.w) + seed * 7919) % 1000 / 1000;             // a different mix every day
    const d = byDomain.get(x.domain);
    if (d) put(x.w, d.w * jitter, `From a subject you collect: ${C.byId(d.id)?.name}`);
    else if (counts.length < 2 && jitter > 0.93) put(x.w, jitter * 0.6, `A useful ${lexicon.LEVELS[x.level]} word`);
  }
  const top = [...pool.values()].sort((a, b) => b.score - a.score);
  // keep some variety: at most two suggestions for the same reason
  const per = new Map();
  const out = [];
  for (const c of top) { const k = per.get(c.reason) || 0; const cap = c.reason.startsWith('From') ? 5 : c.reason.startsWith('A useful') ? n : 2; if (k >= cap) continue; per.set(c.reason, k + 1); out.push(c); if (out.length >= n * 1.5) break; }
  const full = await Promise.all(out.map(async (c) => { const r = await lexicon.record(c.key).catch(() => null); const s = r?.senses[0]; return s ? { ...c, gloss: s.def, pos: s.pos, ex: s.ex[0] || '' } : null; }));
  return full.filter(Boolean).slice(0, n);
}
const hash = (s) => { let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 100000; };
const sameRoot = (a, b) => { const n = Math.min(a.length, b.length, 5); return n >= 4 && a.slice(0, n).toLowerCase() === b.slice(0, n).toLowerCase(); };
