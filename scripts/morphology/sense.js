// Do two short glosses mean the same? Used to tell look-alikes apart: Latin "in-" glossed "not"
// is one prefix, "in-" glossed "into" another. Counts shared words and close synonyms.

const STOP = new Set('a an the of or to and in for with by from as is be being that which one who do does not any some etc used form forms into having also something someone thing person make made very especially'.split(' '));
const GROUPS = 'look see view watch observe examine behold sight eye|say speak tell talk word speech proclaim call|carry bear bring|write draw scratch|lead guide draw|go walk step move come wander travel depart leave pace|hold keep contain have|take seize grasp hold|send let throw|throw cast hurl|pull drag draw|cut sever kill|build pile structure|break burst|turn twist roll bend|hang weigh pay|stand set place put|sit settle|join attach bind fasten tie|law custom rule|rule reign king govern command order|mind soul spirit breath|life live alive living|death die dead kill|god deity divine|people nation race tribe|child boy|earth land ground world|water sea|fire burn heat hot warm|light shine bright glow|great large big|small little tiny less|good well|bad evil ill wretched|new young recent|old ancient former|same equal like similar even|other different another|all every whole entire|many much more|first before beginning|end boundary limit finish|time year age|know knowledge learn|think believe trust faith|love friend like dear|fear dread|feel suffer feeling emotion touch|grow increase swell|flow pour run|hear listen sound|hide secret hidden cover|close shut|give gift|ask seek beg pray|try test prove|fight war strive contend|strong force power strength able|show point appear visible|birth born produce beget kind race origin|flesh meat body|stone rock|work labor act do|empty free|sharp point acid sour|sweet sugar|sacred holy|clear clean pure|wise wisdom clever skill art craft|alone only one single|road way path journey|house home household|city state citizen|money value price worth|shape form figure appearance|image likeness|side edge|part share piece divide|loosen release dissolve untie free|down below under beneath|up above over|across through beyond|together with jointly|away off apart from|again back anew|out outside outward|around about|against opposite opposed|before front forward|after behind|within inside'.split('|').map((x) => x.split(' '));
const near = new Map();
GROUPS.forEach((g, i) => g.forEach((w) => near.set(w, [...(near.get(w) || []), '#' + i])));
const trim = (w) => w.replace(/(ings?|ed|es|s|er|ness|ity|ly)$/, '');
const cache = new Map();
function tokens(t) {
  if (!cache.has(t)) cache.set(t, new Set((t.toLowerCase().match(/[a-z']+/g) || []).filter((w) => !STOP.has(w) && w.length > 1).flatMap((w) => [trim(w), ...(near.get(w) || near.get(w.replace(/s$/, '')) || near.get(w.replace(/ing$/, '')) || near.get(w.replace(/ing$/, 'e')) || [])])));
  return cache.get(t);
}
/** How many ideas two glosses share; 0 when either is empty. */
export function agree(a, b) {
  const x = tokens(a || ''), y = tokens(b || '');
  let n = 0;
  for (const t of x) if (y.has(t)) n++;
  return n;
}
/** A gloss of small words only, such as "to be", cannot be compared. */
export const vague = (t) => !tokens(t || '').size;
const bare = (t) => new Set((t || '').toLowerCase().match(/[a-z]+/g) || []);
const NOT = ['not', 'without', 'non', 'un', 'lacking'];
const LINK = new Set(['a', 'an', 'the', 'of', 'or', 'and', 'be', 'form', 'prefix', 'suffix']);
/** The same for prefixes and suffixes, where the small words are the meaning: "in, into" and "in". */
export function agreeAffix(a, b) {
  const x = bare(a), y = bare(b);
  let n = 0;
  for (const t of x) if (y.has(t) && !LINK.has(t)) n++;
  return n + agree(a, b) + (NOT.some((w) => x.has(w)) && NOT.some((w) => y.has(w)) ? 1 : 0);
}
/** A definition such as "not accurate" or "lack of ..." */
export const isNegative = (def) => /^(?:\([^)]*\)\s*)?(?:(?:a|an|the|very|utterly|so|that|which|who|something) )*(?:not\b|without|lacking|lack of|lacks|impossible|incapable|unable|inability|absence|having no|free(?:dom)? from|(?:quality|state|condition|trait) of (?:not|being (?:un|not|in|im)|lacking)|un(?!cle|der|til|less|i(?![dmn]))\w+|\w{3,}less\b|in(?:capable|ability)|failing|never|can(?:not|'t))/i.test(def || '');
