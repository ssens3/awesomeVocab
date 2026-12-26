// Colour maths shared by categories and themes.

export const isHex = (s) => /^#[0-9a-f]{6}$/i.test(s || '');
export function toHex(s) {
  let t = String(s || '').trim().replace(/^#?/, '#');
  if (/^#[0-9a-f]{3}$/i.test(t)) t = '#' + [...t.slice(1)].map((c) => c + c).join('');
  return isHex(t) ? t.toLowerCase() : null;
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio, 1 to 21. */
export function contrast(a, b) { const x = lum(a) + 0.05, y = lum(b) + 0.05; return x > y ? x / y : y / x; }
export function mix(a, b, t) { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); }

/** Text colour that is always readable (at least 4.5:1) on the given fill. */
export function inkOn(fill) {
  for (const c of ['#1c1b22', '#ffffff', '#000000']) if (contrast(fill, c) >= 4.5) return c;
  return contrast(fill, '#000000') > contrast(fill, '#ffffff') ? '#000000' : '#ffffff';
}
/** Move a colour towards black or white until it reads on `bg`. */
export function readable(color, bg, ratio = 4.5) {
  const to = lum(bg) > 0.35 ? '#000000' : '#ffffff';
  let c = color;
  for (let i = 0; i < 20 && contrast(c, bg) < ratio; i++) c = mix(c, to, 0.12);
  return c;
}

/**
 * The only place a category's colour becomes CSS. Tags, filters, cards, pages and charts all use
 * these variables, so a category cannot look different in different places.
 */
export function categoryVars(cat) {
  const c = isHex(cat?.color) ? cat.color : '#cbd5d1';
  return { '--cat': c, '--cat-ink': inkOn(c), '--cat-2': isHex(cat?.color2) ? cat.color2 : c };
}

export const CATEGORY_PRESETS = ['#f6b8c4', '#f4c6a0', '#f2dc8f', '#cfe0a0', '#a9d9b8', '#a5d8d8', '#a9cdec', '#bcc0f0', '#d6bdea', '#e9b9dc', '#d8c6b0', '#c3cdd2', '#c0567a', '#b8672f', '#4f8a5b', '#2f7f8c', '#4a6bb5', '#7a5bb0'];
