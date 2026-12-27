// From an etymology to word parts. Nothing is cut by its letters: a part counts only when a source
// names it, and then only if it can be matched to exactly one entry of the reference table.
//
//   modern      how the word is built in English:   inspector = inspect + -or
//   historical  how it was built in Latin or Greek, before English had it: in + specere
//
// The same code builds the bundled index (data/morphology.json) and reads the etymologies of
// your own entries in the browser.

import { readEtymology, family } from './etymology.js';
import { plain, stemOf } from './stems.js';
import { agree, agreeAffix, isNegative, vague } from './sense.js';

// migrō and migrāre are one verb: different forms of the same word
const VERB = /(?:o|or|are|ere|ire|ari|eri|iri|ω|ω|μι|ειν|αν|ουν|ομαι|εσθαι|ασθαι)$/;
const verbal = (w) => VERB.test(plain(w));
// verbs in -iō and verbs in -ō with the same stem are different: operiō "cover", operor "work"
const theme = (w) => (/i(?:o|or|re|ri)$/.test(plain(w)) ? 'i' : '');
const themes = (w) => (/(?:ere|i)$/.test(plain(w)) ? ['', 'i'] : [theme(w)]); // capere belongs to capiō, ducere to ducō
const bare = (f) => f.toLowerCase().replace(/[-\u2010\u2011'\u2019]/g, '');
const INWARD = /\b(?:into|inwards?|inside|within|indoors|incoming|internal|interior|enter\w*)\b/i;
const LEARNED = /(?:[ai]bl[ey]|[ai]bility|ous(?:ly)?|al(?:ly)?|ant|ent|ic|ive|ary|ate|ty|c[ey]|tude|ion|ness)$/; // endings of Latin adjectives and abstract nouns
const ABLE = /[ai]bl[ey]$|bility$/;
const PARTICIPLE = /(?:beat|bidd|bitt|bought|brok|chos|do|driv|drunk|eat|fall|forgott|forsak|froz|giv|gott|grav|hidd|molt|prov|ridd|ris|rott|shak|shap|shav|spok|stol|strick|sunk|swoll|tak|wok|wov|writt)(?:en|ne)(?:ly|ness)?$/;
const isNot = (g) => /\b(?:not|un|non|without|lacking|negati\w+|privative|opposite)\b/i.test(g);
const PREPOSITION = /^(?:in|ad|ab|ex|de|con|cum|sub|per|ob|trans|inter|super|contra|ante|post|pro|prae)$/;
const letters = (w) => plain(w).replace(/[^\p{L}]/gu, '');
const kindOf = (f) => (/^-.*-$/.test(f) ? 'link' : f.endsWith('-') ? 'p' : f.startsWith('-') ? 's' : '');

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; }
  return row[b.length];
}
/** Do these elements really spell the word, give or take the usual changes (happy + ness = happiness)? */
export function spells(word, forms) {
  const w = letters(word), t = letters(forms.map(bare).join(''));
  if (w.length < 2 || w[0] !== t[0] && !/^(in|im|il|ir|en|em)/.test(w.slice(0, 2) + t.slice(0, 2))) return false;
  return distance(w, t) <= Math.max(2, Math.round(w.length * 0.3));
}

/**
 * @param db.parts   the reference table: { i, k: 'p'|'r'|'s', f: forms, m: meaning, sf: forms used in English analyses,
 *                   a: { L: [...], G: [...] } source forms, r: rules, neg }
 * @param db.comb    combining forms that belong to a root: { '-scope': 12 }
 * @param db.double  endings that are two suffixes: { '-ization': ['-ize', '-ation'] }
 * @param opts.base  (word) => earlier result for a word, or null
 * @param opts.pos   (word) => parts of speech, most usual first ('n', 'v', 'a', 'r', 'm')
 * @param opts.def   (word) => definitions
 * @param opts.climb (family, form) => older forms of a Latin or Greek word (only while building the index)
 * @param opts.gloss (family, form) => what that word means (only while building the index)
 */
export function analyzer(db, opts = {}) {
  const english = new Map(), exact = new Map(), stems = new Map(), verbs = new Set();
  const add = (m, k, i) => { if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(i)) m.get(k).push(i); };
  db.parts.forEach((p, i) => {
    if (p.k !== 'r') for (const f of p.sf || p.f) add(english, f.toLowerCase(), i);
    for (const [fam, list] of [['Latin', p.a?.L], ['Greek', p.a?.G]]) for (const w of list || []) {
      add(exact, `${fam}:${plain(w)}`, i);
      if (p.k === 'r') { const k = `${fam}:${stemOf(fam, w)}`; add(stems, k, i); if (verbal(w)) { verbs.add(`${k}:${i}`); for (const t of themes(w)) verbs.add(`${k}:${t}:${i}`); if (/(?:i|or)$/.test(plain(w))) verbs.add(`${k}:dep:${i}`); } }
    }
  });
  // forms in -or are verbs only for the few verbs that have no others (loquor); color is a noun
  const sameVerb = (fam, f, i) => verbs.has(`${fam}:${stemOf(fam, f)}:${/or$/.test(plain(f)) ? 'dep:' : ''}${i}`);
  const P = db.parts;
  const doer = P.findIndex((p) => p.k === 's' && p.f.includes('-tor'));
  const body = P.findIndex((p) => p.k === 'r' && p.f.includes('-some'));
  const inPrefix = ['p.in-not-un', 'p.in-on'].map((id) => P.findIndex((p) => p.i === id)).every((i) => i >= 0) ? ['p.in-not-un', 'p.in-on'].map((id) => P.findIndex((p) => p.i === id)) : null;
  const isRoot = (x) => x.i != null && P[x.i].k === 'r';
  const shows = (i, word) => { const w = letters(word); const p = P[i]; return p.f.some((f) => { const x = letters(bare(f)); return p.k === 'p' ? w.startsWith(x) : p.k === 's' ? w.endsWith(x) || w.endsWith(x.replace(/e$/, '')) : w.includes(x); }); };
  // is anything of this suffix left in the word? -ion is gone from permissive, but -y is the i of happiness
  const CHANGES = [[/e$/, ''], [/y$/, 'i'], [/y$/, ''], [/ble$/, 'bil'], [/ize$/, 'is'], [/ous$/, 'os'], [/fy$/, 'fic'], [/nt$/, 'nc'], [/ate$/, 'ac'], [/ion$/, 'io'], [/ia$/, 'i'], [/osis$/, 'ot'], [/^er$/, 'or'], [/^[eo]r$/, 'res'], [/^[eo]r$/, 'rix'], [/eer$/, 'er']];
  const trace = (i, word) => { const w = letters(word); return P[i].f.some((f) => { const x = letters(bare(f)); return w.includes(x) || CHANGES.some(([p, t]) => p.test(x) && x.replace(p, t) && w.includes(x.replace(p, t))); }); };
  const posOf = (w) => opts.pos?.(w) || [];

  /**
   * Can this affix make this kind of word (`wp`, its parts of speech) from this kind of base? The rules in the
   * table: w and b, the parts of speech it makes and joins; "!m" anything but a number; s, no exceptions.
   */
  function fitsRule(i, wp, base, loose = false) {
    const r = P[i].r || {}, bp = posOf(base), easy = loose && !r.s;
    return (r.w ? (wp.length ? r.w.includes(wp[0]) || (easy && wp.some((x) => r.w.includes(x))) : !r.k) : true)
      && (!r.b || (r.b === 'm' ? bp.includes('m') : !bp.length || (r.b[0] === '!' ? !bp.includes(r.b[1]) : r.b.includes(bp[0]) || (easy && bp.some((x) => r.b.includes(x))))));
  }

  /**
   * The two prefixes in-. The definition tells ("not accurate", "situated inside"), then the grammar: English
   * joins "not" to adjectives and abstract nouns from Latin (inarguable, inaction), and "into" to verbs
   * and to its own words (input, inland). Where none of that applies, both stay.
   */
  function notOrInto(list, word, wp, base, learned) {
    const no = list.find((i) => P[i].neg), into = list.find((i) => P[i].neg === false);
    const defs = (opts.def?.(word) || []).slice(0, 3), bp = posOf(base);
    if (defs.slice(0, 2).some(isNegative) || opts.opposite?.(word, base)) return { i: no };
    if (defs.some((d) => INWARD.test(d))) return { i: into };
    if ((base.length > 5 && LEARNED.test(base) && wp[0] !== 'v') || ABLE.test(word)) return { i: no };
    if (wp.includes('v') || !learned || /(?:ed|ing)$/.test(base)) return { i: into };
    if (bp[0] === 'a') return { i: no };
    return { either: list };
  }

  /** Which entry is this English affix? Returns { i }, { either: [...] } when several fit, or null. */
  function affix(item, word, base, hist, learned, next = '') {
    const f = item.f.toLowerCase();
    // in "darkened" the ending -en made the verb darken, not the adjective darkened
    const wp = !next ? posOf(word) : /^-(?:ed|ing|ment|able|ation|ance)$/.test(next) ? ['v'] : /^-(?:ness|ity|ly)$/.test(next) ? ['a'] : [];
    if (f === '-some' && !base && body >= 0) return { i: body }; // chromo- + -some: Greek soma, "body"
    if (f === '-en' && PARTICIPLE.test(word)) return null;
    let list = english.get(f) || (db.comb[f] == null ? null : [].concat(db.comb[f]));
    const named = P.map((_, i) => i).filter((i) => P[i].f.includes(f)); // every entry with this spelling
    if (list?.length > 1) { const c = list.filter((i) => !P[i].r?.s || fitsRule(i, wp, base)); if (c.length) list = c; }
    if (list && item.g) {
      if (P[list[0]].k !== 'r' && list.some((i) => P[i].neg)) return { i: list.find((i) => !!P[i].neg === isNot(item.g)) ?? list[0] };
      const rate = (c) => { const s = c.map((i) => [agreeAffix(item.g, P[i].m) * 2 + agreeAffix(item.g, P[i].g || ''), i]).sort((a, b) => b[0] - a[0]); return s[0]?.[0] > (s[1]?.[0] || 0) ? { i: s[0][1] } : null; };
      const ok = list.filter((i) => fitsRule(i, wp, base, true));
      const r = list.length > 1 ? rate(ok.length ? ok : list) : null;
      if (r) return r;
      // the source calls it "to" or "up": then it is ad- or ana-, although it is written a- or an-
      if (P[list[0]].k !== 'r' && !list.some((i) => agreeAffix(item.g, `${P[i].m} ${P[i].g || ''}`))) { const o = rate(named); if (o && (f !== 'a-' || learned)) return o; }
    }
    // the older form of the word has already decided
    const h = [...new Set([...named.filter((i) => P[i].k !== 'r' || !list), ...(list || [])])].filter((i) => hist.includes(i));
    if (h.length === 1) return { i: h[0] };
    if (!list) { // af- + -fect: a root as it looks inside words, confirmed by the older form
      const r = hist.filter((i) => P[i].k === 'r' && P[i].f.some((x) => bare(x) === bare(f)));
      if (r.length === 1) return { i: r[0], h: true };
    }
    if (!list) return named.length === 1 && P[named[0]].k === 'r' && f.length > 4 ? { i: named[0] } : null;
    if (f === '-ing' && base.length > 4) return { i: list[0] };
    if (list.length === 1) return !fitsRule(list[0], wp, base, true) || (P[list[0]].r?.n && learned) ? null : { i: list[0] };
    if (list.some((i) => P[i].neg === true) && list.some((i) => P[i].neg === false)) return notOrInto(list, word, wp, base, learned);
    const is = (tag) => list.find((i) => P[i].r?.t === tag);
    const pick = (tag) => (is(tag) == null ? { either: list } : { i: is(tag) });
    if (f === 'ex-') return /^ex-/.test(word) ? pick('former') : { i: list.find((i) => i !== is('former')) };
    if (f === 'a-') {
      // a- "not" is Greek and joins learned words; a- "on" and "up, away" are English
      const greek = (opts.base?.(base) || []).some((y) => y.i != null && P[y.i].k !== 's' && P[y.i].a?.G?.length);
      const defs = opts.def?.(word) || [];
      const no = greek || !opts.def?.(base)?.length || /...(?:ia|osis|asis|esis|sis|ics?|al|ality|ism|ous|ity|in|ate)$/.test(base) || (posOf(base)[0] === 'a' && defs.slice(0, 2).some(isNegative));
      if (no) return pick('not');
      list = list.filter((i) => i !== is('not'));
    }
    if (f === '-le') return !wp.some((x) => /[nv]/.test(x)) ? null : pick(wp.includes('v') && !opts.sense?.(word, f, P[is('small')] || {}) ? 'repeat' : 'small');
    if (f === '-ly' && !wp.length) return pick(posOf(base)[0] === 'n' ? 'adj' : 'adv');
    if (f === '-al' && wp[0] === 'n' && !wp.includes('a') && posOf(base).includes('v')) return pick('act');
    if (f === '-er' && /[ar]/.test(wp[0] || '') && posOf(base).some((x) => /[ar]/.test(x))) return pick('more');
    if (f === 'un-' && !wp.length) return pick('not');
    if (f === '-y' && wp[0] === 'n') { if (learned || posOf(base)[0] === 'v' || /..(?:cy|phy|[lru]gy|xy|[aeo]ry)$/.test(word)) return pick('noun'); if (/^\p{Lu}/u.test(word)) return pick('dim'); }
    let fits = list.filter((i) => fitsRule(i, wp, base));
    if (!fits.length) fits = list.filter((i) => fitsRule(i, wp, base, true));
    if (!fits.length) return null;
    const by = fits.filter((i) => P[i].r?.b && P[i].r.b[0] !== '!' && posOf(base).length);
    list = by.length === 1 ? by : fits;
    if (list.length > 1 && opts.sense) { const l = list.filter((i) => opts.sense(word, f, P[i])); if (l.length === 1) list = l; }
    return list.length === 1 ? { i: list[0] } : { either: list };
  }

  /** Match a Latin or Greek form to the table. Prefers the same written form, then the same stem with a matching meaning. */
  function source(fam, item, role = '', word = '') {
    if (fam !== 'Latin' && fam !== 'Greek') return null;
    const k = kindOf(item.f);
    if (k === 'link') return null;
    if (doer >= 0 && item.f === '-or' && /[ts]or(?!r)/.test(word) && !/etor/.test(word)) return doer; // cursor, narrator; not terror, tumor, fetor
    const g = item.g || '';
    // an ending such as -ius is not the word ius; a combining form such as -γραφία does belong to a root
    const whole = plain(item.f).length > (fam === 'Greek' ? 3 : 4);
    const want = (i) => (k ? P[i].k === k || (P[i].k === 'r' && (whole || (P[i].a?.L || []).includes(item.f))) : role === 'last' ? P[i].k === 'r' : true);
    const known = opts.gloss?.(fam, item.f) || [];
    const means = (i) => { const same = P[i].k === 'r' ? agree : agreeAffix; return Math.max(same(g, P[i].m), same(g, P[i].g || ''), g || P[i].neg != null ? 0 : Math.max(0, ...known.map((x) => same(x, P[i].m)))); };
    for (const [list, sure] of [[exact.get(`${fam}:${plain(item.f)}`), true], [stems.get(`${fam}:${stemOf(fam, item.f)}`), false]]) {
      let c = (list || []).filter(want);
      if (!c.length) continue;
      if (c.length > 1 && verbal(item.f)) {
        const st = `${fam}:${stemOf(fam, item.f)}`;
        const v = c.filter((i) => verbs.has(`${st}:${theme(item.f)}:${i}`) && sameVerb(fam, item.f, i)), other = c.filter((i) => !verbs.has(`${st}:${i}`));
        if (v.length) c = v; else if (other.length) c = other;
      }
      if (c.length > 1 && word && c.every((i) => P[i].k !== 'r')) { const seen = c.filter((i) => shows(i, word)); if (seen.length) c = seen; }
      // long vowels tell legō "gather" from lēgō "send"
      if (c.length > 1) { const v = c.filter((i) => [...(P[i].a?.L || []), ...(P[i].a?.G || [])].some((w) => w.normalize('NFC') === item.f.normalize('NFC'))); if (v.length === 1 && /[āēīōūȳ]/.test(item.f)) c = v; }
      if (item.one && c.length > 1) continue; // the meaning did not decide between them
      const s = c.map((i) => [means(i), i]).sort((a, b) => b[0] - a[0]);
      if (s[0][0] > 0 && (s.length === 1 || s[0][0] > s[1][0])) return s[0][1];
      if (s.length === 1 && sure && (P[s[0][1]].k !== 'r' || vague(g) || vague(P[s[0][1]].m) || plain(item.f).length > 4)) return s[0][1];
      if (s.length === 1 && !sure && !k && verbal(item.f) && sameVerb(fam, item.f, s[0][1])) return s[0][1];
      if (s.length === 1 && !sure && !g && !known.length && stemOf(fam, item.f).length > 3 && (!verbal(item.f) || sameVerb(fam, item.f, s[0][1]))) return s[0][1];
    }
    return null;
  }
  /** Follow a Latin or Greek word back to words the table knows: conductor, conducere, con- + ducere. */
  function back(fam, f, depth = 0, seen = new Set(), word = '', g = '') {
    if (opts.lemma) return opts.lemma(fam, f);
    if (!opts.climb || depth > 3 || seen.has(f)) return [];
    seen.add(f);
    const out = [];
    for (const u of opts.climb(fam, f, g)) {
      if (u.fam !== 'Latin' && u.fam !== 'Greek') continue;
      const i = u.only ? null : (u.g ? source(u.fam, { f: u.f, g: u.g }, '', word) : null) ?? source(u.fam, { f: u.f, one: !!u.g }, '', word);
      const deep = kindOf(u.f) || u.only ? [] : known(back(u.fam, u.f, depth + 1, seen, word, u.g));
      if (i != null && !(deep.length > 1 && deep.some((x) => x.i === i))) out.push({ i, f: u.f }); else if (deep.length) out.push(...deep); else if (!depth && !kindOf(u.f)) out.push({ gap: u.f.replace(/^\*/, ''), ...(opts.gloss?.(u.fam, u.f)?.[0] ? { g: opts.gloss(u.fam, u.f)[0].slice(0, 60) } : {}), n: 'r' });
    }
    return out;
  }

  const known = (list) => (list.some((x) => x.i != null || x.either) ? list : []);
  const famOf = (it, fam) => (/\p{Script=Greek}/u.test(it.f) ? 'Greek' : fam);
  // One Latin or Greek word that leads back to a prefix and two roots, or to three roots: the sources
  // name several, and nothing says how they fit together. Kept as one element with several candidates.
  const settle = (list) => {
    const r = list.filter(isRoot);
    if (r.length < 2 || (r.length < 3 && !list.some((x) => x.i != null && P[x.i].k === 'p'))) return list;
    return [...list.filter((x) => !isRoot(x) && !x.gap && P[x.i].k === 'p'), { either: r.map((x) => x.i), u: true }, ...list.filter((x) => !isRoot(x) && !x.gap && P[x.i].k !== 'p')];
  };

  /** What was put together in Latin or Greek. */
  function history(r, word) {
    let best = [];
    const negated = ABLE.test(word) || r.chain.some((c) => isNegative(c.g)) || (opts.def?.(word) || []).slice(0, 2).some(isNegative);
    const made = r.chain.some((c) => /Latin/.test(c.lang) && /^i[nlmr]/.test(plain(c.f)) && /(?:o|or|[aei]re)$/.test(plain(c.f))); // a Latin verb is on the way
    for (const s of r.sets) {
      const fam = family(s.lang);
      if (fam === 'English' || s.inner && best.length) continue;
      const got = s.items.flatMap((it0, n) => {
        const kf = /\p{Script=Greek}/u.test(it0.f) ? 'Greek' : fam;
        // "in + gignere": the preposition as the first of several elements is the prefix
        const it = !n && s.items.length > 1 && kf === 'Latin' && PREPOSITION.test(plain(it0.f)) ? { ...it0, f: it0.f + '-' } : it0;
        // Latin joins the "not" prefix to adjectives; before a verb in- is "in, on"
        const bare = kf === 'Latin' && kindOf(it.f) !== 's' && /^i[nlmr]$/.test(plain(it.f).replace(/-/g, ''));
        const which = !bare ? '' : it.g ? (isNot(it.g) ? 'not' : 'in, on') : negated ? 'not' : verbal(s.items[n + 1]?.f || '') || s.items.at(-1).f === '-ō' || made || posOf(word)[0] === 'v' ? 'in, on' : '';
        const i = bare && !which ? null : source(kf, which ? { ...it, g: which } : it, n && n === s.items.length - 1 ? 'last' : '', word);
        // "crēdibilis" is itself crēdō + -bilis
        const deep = kindOf(it.f) ? [] : known(back(kf, it.f, 0, new Set(), word, it.g));
        const list = i != null && !(deep.length > 1 && deep.some((x) => x.i === i)) ? [{ i }] : settle(deep);
        if (!list.length) {
          if (inPrefix && bare) return [{ either: inPrefix, h: true }];
          // named by the source, but not in the table: kept with what the source says about it
          return kindOf(it.f) === 'link' || /^(?:uncertain|unknown|obscure|unclear|element|le|la)$/i.test(it.f) ? [] : [{ gap: it.f.replace(/^\*/, ''), ...(it.g ? { g: it.g } : {}), n: kindOf(it.f) || 'r' }];
        }
        return list.map((x) => (x.gap ? x : { ...x, h: true, ...(s.unc || it.unc ? { u: true } : {}) }));
      });
      if (got.filter((x) => x.i != null).length > best.filter((x) => x.i != null).length || !best.length) best = got;
    }
    if (!best.some((x) => isRoot(x))) {
      const lead = best.filter((x) => x.i != null && P[x.i].k === 'p');
      // first the forms the text itself names, then what their own entries say about them,
      // unless the text says that nothing more is known
      const direct = r.chain.map((c) => [c, source(family(c.lang), c, '', word)]).filter(([, i]) => i != null && P[i].k === 'r').map(([c, i]) => [c, [{ i }]]);
      const deeper = (r.chain.some((c) => c.dark) ? [] : r.chain).map((c) => [c, back(family(c.lang), c.f, 0, new Set(), word, c.g)]).filter(([, got]) => got.some((x) => isRoot(x)));
      const use = !direct.length ? deeper : deeper.filter(([, got]) => got.length > 1 && got.some((x) => x.i === direct[0][1][0].i)).concat(direct);
      // nothing reaches a root of the table: a known prefix with a root the table lacks still says something
      if (!use.length && !r.chain.some((c) => c.dark) && !best.some((x) => x.gap && x.n === 'r')) {
        const look = (y) => back(family(y.lang), y.f, 0, new Set(), word, y.g);
        const c = r.chain.find((y) => { const g = look(y); const seen = g.filter((x) => x.gap || (x.i != null && shows(x.i, word))); return seen.length > 1 && seen.some((x) => x.i != null && P[x.i].k === 'p'); });
        if (c) best = look(c).map((x) => (x.gap ? x : { i: x.i, h: true, ...(c.unc ? { u: true } : {}) }));
      }
      for (const [c, got] of use) {
        if (got.some((x) => isRoot(x))) { best = [...lead.filter((x) => !got.some((y) => y.i === x.i)), ...settle(got).map((x) => (x.gap ? x : { ...x, f: undefined, h: true, ...(c.unc ? { u: true } : {}) }))]; break; }
      }
    }
    // an affix that cannot be seen in the word any more teaches nothing; a root may be worth knowing all the same
    const seen = new Set();
    const list = best.filter((x) => { if (x.gap) return x.n === 'r'; if (x.either) return true; if (seen.has(x.i) || (P[x.i].k !== 'r' && !shows(x.i, word))) return false; seen.add(x.i); return true; });
    const rank = { p: 0, r: 1, s: 2 };
    if (!list.some((x) => !x.gap)) return [];
    const at = (x) => rank[x.gap ? x.n : P[x.i ?? x.either[0]].k];
    const gaps = list.filter((x) => x.gap);
    return list.filter((x) => !x.gap || (list.length > 1 && gaps.indexOf(x) < 2)).sort((a, b) => at(a) - at(b));
  }

  /** Does this extra analysis lead to the same root as the etymology of the word? */
  function kin(extra, hist) {
    const mine = hist.filter((x) => isRoot(x)).map((x) => x.i);
    return extra.items.some((x) => !kindOf(x.f) && (opts.base?.(x.f) || []).some((y) => mine.includes(y.i)));
  }

  /** Is the breakdown from another source needed, and does it agree with the etymology? */
  function worth(extra, own, r, word) {
    if (!fitsHistory(extra, r)) return false;
    if (!own.some(isRoot)) return true;
    if (extra.items.some((x) => kindOf(x.f) && !english.has(x.f) && !db.double[x.f] && db.comb[x.f] == null)) return false;
    const listed = (f) => own.some((x) => P[x.i].k === kindOf(f) && P[x.i].f.some((g) => bare(g) === bare(f)));
    // the etymology already gives this affix, or the base leads to another root
    return kin(extra, own) && !extra.items.some((x) => kindOf(x.f) && listed(x.f));
  }

  /** An English formation cannot explain a word that came whole from Latin, Greek or French. */
  function fitsHistory(extra, r) {
    const whole = r.chain.some((c) => /Latin|Greek|French|Italian|Spanish/.test(c.lang));
    if (!whole) return true;
    if (r.chain.some((c) => /Latin|Greek/.test(c.lang))) return kin(extra, history(r, ''));
    return extra.items.some((x) => !kindOf(x.f) && (opts.base?.(x.f) || []).some((y) => isRoot(y)));
  }

  /**
   * The parts of one word, first to last. Each is one of
   *   { i }        entry of the table     { w: 'king' }  an English base word
   *                with g when the source means an older or different sense (hap: "luck")
   *   { either }   one of several look-alikes; the sources do not say which
   * with h (put together in Latin or Greek), u (the source calls it uncertain).
   *   { gap: 'δείκνυμι', g: 'show' }  the source names this element too, but the table does not have it.
   */
  function read(word, text, extra) {
    const r = typeof text === 'string' ? readEtymology(text) : text;
    const hist = r.dark ? history(r, word).map((x) => ({ ...x, u: true })) : history(r, word);
    const sets = r.sets.filter((s) => s.lang === 'English' && s.items.every((x) => kindOf(x.f) !== 'link' || true));
    const good = sets.filter((s) => spells(word, s.items.map((x) => x.f)));
    let set = good.find((s) => !s.unc && !s.inner) || good.find((s) => !s.unc) || good[0];
    let via = '';
    const own = hist.filter((x) => x.i != null);
    if (!set && extra && worth(extra, own, r, word)) { set = extra; via = extra.s || ''; }
    if (!set) return hist;
    const items = set.items.map((x) => (/^(?:ly|ness|ment|ful|less)$/.test(x.f) ? { ...x, f: '-' + x.f } : x.f === '-n' && /a$/.test(set.items[0].f) ? { ...x, f: '-an' } : /[\u2080-\u2089]/.test(x.f) ? { ...x, f: x.f.replace(/[\u2080-\u2089]/g, '') } : x)).filter((x) => !/^-(?:s|es|e?s-)$/.test(x.f)).flatMap((x) => (db.double[x.f] ? db.double[x.f].map((f) => ({ f })) : [x])).filter((x) => kindOf(x.f) !== 'link');
    const bases = items.filter((x) => !kindOf(x.f));
    const base = bases.length ? bases[0].f : '';
    const hi = hist.filter((x) => x.i != null).map((x) => x.i);
    // is the base a Greek or Latin word?
    const learned = bases.length ? (opts.base?.(base) || []).some((y) => y.i != null && P[y.i].k !== 's' && (P[y.i].a?.L?.length || P[y.i].a?.G?.length)) : null;
    const out = [];
    const flag = { ...(set.unc ? { u: true } : {}), ...(via ? { v: via } : {}) };
    for (const x of items) {
      if (kindOf(x.f)) {
        const a = affix(x, word, base, hi, learned, kindOf(x.f) === 's' ? items[items.indexOf(x) + 1]?.f : '');
        const own = bare(x.f);
        if (a) out.push({ ...a, ...flag }); else if (!english.has(x.f.toLowerCase()) && own.length > 3 && !/^(?:ness|ment|ship)$/.test(own) && opts.def?.(own)?.length) out.push({ w: own, ...flag }); else out.push({ gap: x.f, n: kindOf(x.f), ...(x.g ? { g: x.g } : {}) });
        continue;
      }
      let sub = x.f.toLowerCase() === word.toLowerCase() ? [] : opts.base?.(x.f) || [];
      // take a base apart only where that leads to a prefix, a suffix or a Latin or Greek root
      if (!sub.some((y) => y.i != null) || (bases.length > 1 && !sub.some((y) => isRoot(y)))) sub = [];
      // "king" is kin + -ing of a kind no longer used; then king itself is the useful base
      if (sub.some((y) => y.gap && y.n !== 'r') && !sub.some((y) => isRoot(y))) sub = [];
      if (!sub.length && kindOf(items[0].f) === 'p' && db.comb['-' + x.f] != null && !Array.isArray(db.comb['-' + x.f])) sub = [{ i: db.comb['-' + x.f] }];
      if (!sub.length && opts.def && !opts.def(x.f)?.length && /[^a-z]/i.test(x.f)) { const i = source(/\p{Script=Greek}/u.test(x.f) ? 'Greek' : 'Latin', x, 'last', word); if (i != null) sub = [{ i, h: true }]; }
      const root = hist.filter((y) => isRoot(y) && (shows(y.i, x.f) || items.length === 2) && bases.length === 1);
      if (sub.some((y) => isRoot(y) || y.w)) {
        // the etymology of this very word knows better than that of a look-alike ("port" in transport is not a harbor)
        if (root.length && !root.some((y) => sub.some((z) => z.i === y.i)) && !sub.some((y) => isRoot(y) && shows(y.i, word) && !y.h)) out.push(...root);
        else out.push(...sub.filter((y) => !y.gap));
        out.push(...sub.filter((y) => y.gap));
      } else if (x.g && opts.def && !(opts.def(x.f) || []).slice(0, 3).some((d) => agree(x.g, d) || agree(x.g, x.f))) {
        // "leave" in believe is an old word for allowing, not the verb of today
        // but "port" in transport is the root the table knows
        const old = P.map((_, i) => i).filter((i) => P[i].k === 'r' && P[i].f.some((f) => bare(f) === x.f.toLowerCase()) && agree(x.g, P[i].m));
        out.push(...(root.length ? root : old.length === 1 ? [{ i: old[0] }] : [{ w: x.f, g: x.g, ...flag }]));
      } else if (root.length) out.push(...root.map((y) => ({ ...y })));
      else if (opts.def && /[^\x00-\x7f]/.test(x.f) && !opts.def(x.f)?.length) out.push({ gap: x.f, n: 'r', ...(x.g ? { g: x.g } : {}) }); // a Latin or Greek word, not an English one
      else if (opts.def && /(?:tia|us|um|are|ere|ire)$/.test(x.f) && !opts.def(x.f)?.length) out.push({ gap: x.f, n: 'r', ...(x.g ? { g: x.g } : {}) });
      else out.push({ w: x.f, ...flag });
    }
    if (!out.some((x) => x.i != null || x.either) && (out.length < 2 || out.some((x) => x.gap && x.n !== 'r'))) return hist;
    const seen = new Set();
    const list = out.filter((x) => { const k = x.gap ? '+' + x.gap : x.w ? `=${x.w}:${x.g || ''}` : x.i ?? String(x.either); if (seen.has(k)) return false; seen.add(k); return true; });
    // -ence already contains -ent (patient, patience)
    const ends = (x, f) => x?.i != null && P[x.i].k === 's' && P[x.i].f.includes(f);
    const once = list.filter((x, n) => !(ends(x, '-ant') && ends(list[n + 1], '-ance')) && !(x.i != null && P[x.i].k === 's' && !trace(x.i, word)));
    const gaps = once.filter((x) => x.gap);
    return once.filter((x) => !x.gap || gaps.indexOf(x) < 3);
  }
  return { read, shows, history, back };
}
