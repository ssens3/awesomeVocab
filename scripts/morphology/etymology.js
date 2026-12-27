// Reads the etymology text of a dictionary and takes out only what it states:
//
//   readEtymology('From Middle English unhappy; equivalent to un- + happy.')
//     sets   groups joined by a plus sign: [{ lang: 'English', items: [{ f: 'un-' }, { f: 'happy' }] }]
//            (`of`: the older form named just before, which the group explains)
//     chain  older forms the word comes from, oldest last: [{ lang: 'Latin', f: 'speciō', g: 'look at' }]
//
// Sentences about relatives ("cognate with", "compare", "doublet of") are not origins and are left out.
// Whatever follows "perhaps", "probably" and the like is marked `unc`.
// No letters are ever cut off a word here. If the text does not say it, it is not in the result.

const LANGS = ('English|Middle English|Old English|Anglo-Norman|Old French|Middle French|French|Old Northern French|Norman|Anglo-Latin|'
  + 'Latin|Late Latin|Medieval Latin|New Latin|Vulgar Latin|Ecclesiastical Latin|Old Latin|Classical Latin|Renaissance Latin|Contemporary Latin|Translingual|'
  + 'Ancient Greek|Koine Greek|Byzantine Greek|Medieval Greek|Greek|Hellenistic Greek|Old Norse|Icelandic|Danish|Swedish|Norwegian|Norwegian Bokmål|Norwegian Nynorsk|'
  + 'German|Old High German|Middle High German|Middle Low German|Low German|German Low German|Dutch|Middle Dutch|Old Dutch|Afrikaans|Old Saxon|Old Frisian|West Frisian|Saterland Frisian|North Frisian|Scots|Yiddish|'
  + 'Italian|Old Italian|Spanish|Old Spanish|Portuguese|Old Portuguese|Occitan|Old Occitan|Provençal|Catalan|Romanian|'
  + 'Irish|Old Irish|Scottish Gaelic|Welsh|Breton|Cornish|Gaulish|Russian|Polish|Czech|Hungarian|Finnish|Turkish|Ottoman Turkish|'
  + 'Arabic|Andalusian Arabic|Persian|Classical Persian|Hebrew|Biblical Hebrew|Aramaic|Sanskrit|Hindi|Urdu|Hindustani|Bengali|Tamil|Malay|Indonesian|Tagalog|Chinese|Mandarin|Cantonese|Hokkien|Japanese|Korean|Thai|Hawaiian|Maori|Nahuatl|Classical Nahuatl|Quechua|Taino|Tupi|Old Tupi|'
  + 'Proto-Germanic|Proto-West Germanic|Proto-Indo-European|Proto-Italic|Proto-Hellenic|Proto-Celtic|Proto-Slavic|Frankish|Gothic|Etruscan|Egyptian|Akkadian|Sumerian|Phoenician|Swahili|Basque|Slovene|Serbo-Croatian|Ukrainian|Bulgarian|Old Church Slavonic|Vietnamese|Mongolian|Armenian|Middle Armenian|Georgian').split('|');
const LANG_RE = new RegExp(`^(?:${LANGS.sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}-])`, 'u');

/** Latin of every period counts as Latin, Greek as Greek, and so on. */
export function family(lang) {
  if (/Latin/.test(lang)) return 'Latin';
  if (/Greek/.test(lang)) return 'Greek';
  if (/^(English)$/.test(lang)) return 'English';
  return lang;
}

// "cognate with ..." and the like, up to the end of the sentence
const ASIDE = /^(?:cognates?|compare|cf|akin|doublets?|piecewise|displac(?:ed|ing|es)|supplant(?:ed|ing)|replac(?:ed|ing)|see(?: also)?|more at|whence|related(?: to)?|relatives?|also (?:related|cognate|compare|the source|via)|unrelated|not (?:related|from|to be|derived|a )|contrast|source of|the source of|similar(?:ly)? to|parallel|influenced|influence|by analogy|analogous|modell?ed|after|calque of|see further|superseded|compared|distantly|ultimately cognate|merged with|conflated|reinforced|altered|under the influence|by association|associated|corresponding with|compounds?:|found in|first (?:attested|recorded|used)|the (?:modern|term|word|insertion|spelling)|introduced|surface(?=\s+similar)|surface(?=\s+resembl))(?![\p{L}])/iu;
const DOUBT = /^(?:roughly|loosely|as if|perhaps|possibly|probably|maybe|presumably|uncertain|unknown|unclear|obscure|disputed|may|might|conjectur\w*|speculat\w*|likely|apparently|either|alternatively|supposed(?:ly)?|suggested|proposed|theor\w*|of unknown|allegedly|seemingly|not certain|debated|hypothe\w*)(?![\p{L}])/iu;
// from here on the text describes how the word is built in English
const SURFACE = /^(?:(?:by |a )?surface(?:[- ]| )analys(?:is|ed|able)(?: as)?|surface analysis|(?:morphologically|synchronically)(?: (?:analy[sz]able as|equivalent to|from))?|(?:is |are )?equivalent to|equal to|analy[sz](?:able|ed) as|corresponding to|effectively|modern english|equivalent in structure to|by synchronic analysis)(?![\p{L}])/iu;
// "+ action noun suffix -iō": the words between the plus sign and the element itself
const FILLER = /^(?:(?:the|an?|action|agent|noun|nominal|verbal|verb|adjectival|adjective|adverbial|abstract|diminutive|frequentative|feminine|masculine|neuter|perfect|present|past|future|agentive|relative|privative|inchoative|desiderative|comparative|superlative|intensive|genitive|plural|singular|passive|participle|participial|denominative|instrumental|collective|inceptive|combining|variant|compound|reduced|weakened|form|stem|of|forming|formative)\s+)+(?:(?:suffix|prefix|ending|interfix|particle|element|root|stem|of|form)\s+)*(?=\*?[-\p{L}])/iu;
const WORD = /^\*?[-\u2010\u2011]?[\p{L}\p{M}\p{N}ʷʰʲ₁₂₃₄ₓ][\p{L}\p{M}\p{N}'\u2019·ʷʰʲ₁₂₃₄ₓ]*(?:[-\u2010\u2011][\p{L}\p{M}\p{N}'\u2019·]+)*[-\u2010\u2011]?/u;
const SMALL = new Set('a an the and or of from in to by with for as is was it its this that which via also itself both etc combining form stem past present perfect passive active participle singular plural feminine masculine neuter genitive accusative dative ablative nominative noun verb adjective adverb prefix suffix word words term sense meaning first second third person future supine frequentative diminutive comparative superlative variant alteration contraction compound root phrase borrowing borrowed learned inherited ultimately earlier late early later back-formation formed derived derivative corruption shortening clipping abbreviation extended form forms element elements plus being having'.split(' '));

const QUOTE = /[\u201c\u2018]([^\u201c\u201d\u2018]*?)[\u201d\u2019](?![\p{L}])/u;
/** The gloss and the Latin-letter spelling inside "(têle, “far away”)". */
function bracket(t) {
  const q = QUOTE.exec(t);
  const before = (q ? t.slice(0, q.index) : t).trim().replace(/[,;]\s*$/, '').trim();
  return { g: q ? q[1].replace(/[,;.\s]+$/, '').trim() : '', tr: /^[\p{Script=Latin}\p{M}'\u02bc\u2019 -]{2,40}$/u.test(before) && !/^(prefix|suffix|noun|verb|adjective|literally|dated|obsolete|also|see|compare|from|in|of|perfect|past|present|genitive|stem|plural)\b/i.test(before) ? before : '' };
}
// "of unknown origin", "further etymology uncertain", "origin unknown"
const NOT_KNOWN = '(?:unknown|uncertain|obscure|unclear|disputed|not known)';
const DARK = new RegExp(`^(?:of (?:an? )?(?:\\w+ ){0,2}?${NOT_KNOWN}(?: \\w+){0,2}? (?:origin|etymology)|(?:further |ultimate |its |the )*(?:origin|etymology) (?:is |remains )?(?:\\w+ )?${NOT_KNOWN}|(?:Unknown|Uncertain)(?=[.,;]))`, 'i');
/** The text inside the bracket that opens at i. */
function inside(s, i) { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && !--d) return s.slice(i + 1, j); } return s.slice(i + 1); }

export function readEtymology(text, start = 'English', deep = 0) {
  const sets = [], chain = [];
  // some extracts end with a drawn family tree; the words in it have no order
  const s = (text || '').replace(/\s*Etymology tree\b[\s\S]*$/, '').replace(/^PIE (?:word|root)s?\s+(?:\*\S+\s+)+(?=\p{Lu})/u, '').replace(/[\u200e\u200f\u2060]/g, '').replace(/\u2010|\u2011/g, '-')
    .replace(/(\p{L})\((\p{L}{1,3})\)/gu, '$1$2')
    .replace(/[^.]*\bfalse cognates?\b[^.]*\./g, '')
    // a list of relatives in other languages, up to the next statement about English
    .replace(/(?:^|(?<=[.)]\s))(?:[A-Z][\p{L}-]*(?: \p{L}[\p{L}-]*){0,3} )?[Cc]ognates (?=[A-Z(*]|include|are)[\s\S]*?(?=\b(?:By surface analysis|Equivalent to|Morphologically|Displaced|The sense|Doublet)\b|$)/gu, '');
  let m0, dark = false, guess = false; // guess: what follows are proposals
  let i = 0, lang = start, named = false, aside = false, doubt = false, last = null, held = null, joining = false, cur = null, after = '';
  const end = () => { cur = null; joining = false; last = null; };
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if ((m0 = DARK.exec(s.slice(i, i + 90)))) { // the source stops here, so nothing may be concluded from what lies further back
      if (chain.length || sets.length) { if (!aside && chain.length) { chain[chain.length - 1].dark = true; guess = true; } } else dark = true;
      i += m0[0].length; continue;
    }
    if (c === '(') {
      const t = inside(s, i);
      i += t.length + 2;
      if (last) { const b = bracket(t); if (!last.g && b.g) last.g = b.g; if (!last.tr && b.tr && b.tr !== last.f) last.tr = b.tr; }
      if (!aside && deep < 2 && / \+ /.test(t.replace(/^[^\u201c]*\u201c[^\u201d]*\u201d/, ''))) { const r = readEtymology(t, lang, deep + 1); for (const x of r.sets) sets.push({ ...x, inner: true, ...(doubt ? { unc: true } : {}) }); }
      continue;
    }
    if (c === '+') { last = last || held; held = null; if (last) { joining = true; if (!cur) { cur = { lang, items: [last] }; if (last.unc || doubt) cur.unc = true; if (aside) cur.aside = true; else sets.push(cur); if (chain[chain.length - 1] === last) chain.pop(); if (chain.length) cur.of = chain[chain.length - 1]; } } i++; continue; }
    const rest = s.slice(i);
    const prev = after; // the word or sign before this one
    if (/^[.!?](?=\s+[\p{Lu}\u201c(*]|\s*$)/u.test(rest) || /^\*\s/.test(rest)) { end(); if (!/\b(?:c|ca|e\.g|i\.e|cf|St|vol|no|esp|etc)$/.test(s.slice(Math.max(0, i - 5), i))) { aside = false; doubt = false; lang = start; named = false; } after = '.'; i++; continue; }
    if (/^[;:]/.test(rest)) { end(); if (c === ';' && (!aside || /^;\s*(?:from|ultimately|borrowed|derived|itself|equivalent)\b/.test(rest))) { aside = false; doubt = false; } after = c; i++; continue; }
    if (/^[,\u2014/]/.test(rest)) { if (!joining) { held = /^,\s*\+/.test(rest) ? last : null; if (!held) cur = null; last = null; } after = c; i++; continue; }
    let m;
    if ((m = SURFACE.exec(rest))) { const rough = prev === 'rough'; end(); lang = 'English'; named = false; aside = false; doubt = rough; after = 'from'; i += m[0].length; continue; }
    if ((m = ASIDE.exec(rest)) && !(joining || /^after-/.test(rest)) && !/^see\s*\+/.test(rest)) { end(); aside = true; after = ''; i += m[0].length; continue; }
    if ((m = DOUBT.exec(rest)) && !joining && !/^\S+ \+/.test(rest)) { end(); doubt = true; after = /^(?:roughly|loosely)/i.test(m[0]) ? 'rough' : ''; i += m[0].length; continue; }
    if (joining && ((m = LANG_RE.exec(rest)) || (m = FILLER.exec(rest)))) { if (LANG_RE.test(rest)) lang = m[0]; i += m[0].length; continue; }
    if ((m = LANG_RE.exec(rest)) && !/^\s*\+/.test(rest.slice(m[0].length)) && !joining) { end(); lang = m[0]; const old = chain.some((x) => /^Old (?:English|Norse)$/.test(x.lang)); named = /^(?:from|of|or|and|via|lang|rough)$/.test(prev) || !chain.length || (!old && (!prev || /^[.;:,]$/.test(prev))); after = 'lang'; i += m[0].length; continue; }
    if ((m = WORD.exec(rest))) {
      const f = m[0].replace(/['\u2019]$/, '');
      i += m[0].length;
      const next = s.slice(i, i + 3);
      const small = SMALL.has(f.toLowerCase());
      const item = { f, g: '', ...(doubt || guess ? { unc: true } : {}) };
      if (joining) { cur.items.push(item); last = item; joining = false; after = 'w'; if (doubt) cur.unc = true; continue; }
      cur = null;
      last = item;
      const plus = /^\s*(?:\((?:[^()]|\([^()]*\))*\)\s*)*\+/.test(s.slice(i));
      const marked = /^\s*\((?:[^()\u201c]*,\s*)?[\u201c\u2018]/.test(s.slice(i)) || /[^\x00-\x7f]/.test(f);
      if (!aside && !plus && !f.startsWith('*') && named && family(lang) !== 'English' && !small && (prev === 'lang' || (prev === 'from' || prev === 'of' || prev === ',' || prev === 'or') && marked)) { item.lang = lang; chain.push(item); }
      after = /^(from|of|or|and|via|through|either|both|reborrowed|borrowed)$/i.test(f) ? (/^(?:from|of|or)$/i.test(f) ? f.toLowerCase() : 'and') : small && /^(?:lang|from|of|and)$/.test(prev) ? prev : 'w';
      continue;
    }
    i++;
  }
  return { sets: sets.filter((x) => x.items.length > 1).slice(0, 12), chain: chain.slice(0, 24), ...(dark ? { dark } : {}) };
}
