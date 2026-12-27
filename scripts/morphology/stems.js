// Brings the different ways of citing one Latin or Greek word together, so that "speciō" in one
// etymology and "specere" in another are seen as the same source.

const strip = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/ς/g, 'σ').replace(/[*\u2010\u2011-]/g, '');

const LATIN_END = /(?:issimus|ationis|ionis|itatis|atis|itis|inis|oris|eris|udinis|antis|entis|ere|are|ire|eri|ari|iri|isse|ium|ius|iae|ia|io|eo|ior|eor|um|us|ur|or|er|is|es|as|ae|am|em|a|e|i|o|u|s|x)$/;
/** speciō, specere > spec; portō, portāre > port; corpus > corp */
export function latinStem(w) {
  const s = strip(w).replace(/j/g, 'i').replace(/v/g, 'u').replace(/ae/g, 'e').replace(/oe/g, 'e').replace(/[^a-z]/g, '');
  const t = s.replace(LATIN_END, '');
  return t.length >= 2 ? t : s;
}
const GREEK_END = /(?:ειν|εειν|αειν|οειν|εσθαι|ασθαι|ουσθαι|εισθαι|ματοσ|οντοσ|ατοσ|εωσ|ουσ|ων|ον|οσ|ησ|ασ|ισ|υσ|ευσ|αι|οι|ια|ιη|εω|αω|οω|ω|ομαι|εομαι|αομαι|μι|η|α|υ|ι|ο|σ)$/;
export function greekStem(w) {
  const s = strip(w).replace(/[^α-ω]/g, '');
  const t = s.replace(GREEK_END, '');
  return t.length >= 2 ? t : s;
}
export const plain = strip;
export const stemOf = (family, w) => (family === 'Greek' ? greekStem(w) : latinStem(w));
