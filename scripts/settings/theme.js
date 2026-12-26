// Turns the appearance settings into CSS variables on <html>.

import { settings } from './settings.js';
import { mix, inkOn, readable, isHex, contrast } from '../categories/color.js';

// page, surface, ink, accent and two pastel companions, for light and for dark
export const PALETTES = {
  seaglass: { name: 'Sea glass', light: ['#e4efea', '#fafdfb', '#1c322c', '#8a3c62', '#cfe3ee', '#f0dbe4'], dark: ['#121d1a', '#1a2824', '#e2eeea', '#e8a3c1', '#23404a', '#47303c'] },
  hydrangea: { name: 'Hydrangea', light: ['#e6eaf6', '#fbfcff', '#22284a', '#4658a5', '#d5dcf6', '#efd9ea'], dark: ['#131627', '#1c2036', '#e5e8f7', '#a9b8f2', '#2b3560', '#48304a'] },
  rosewater: { name: 'Rosewater', light: ['#f6e6ea', '#fffafb', '#3b222b', '#97405a', '#f8d6d3', '#dfe6d2'], dark: ['#211519', '#2d1e23', '#f5e6ea', '#f0a6b8', '#4d2c36', '#36402c'] },
  buttermilk: { name: 'Buttermilk', light: ['#f4eecf', '#fffdf4', '#33311b', '#5c6a22', '#f0dfa0', '#d6e4c4'], dark: ['#1c1b11', '#28271a', '#f1eeda', '#cfd98a', '#463f1f', '#31402a'] },
  wisteria: { name: 'Wisteria', light: ['#ece7f4', '#fdfbff', '#2d2541', '#6b4a98', '#dccff0', '#cfe6e4'], dark: ['#19152a', '#241e38', '#ece6f8', '#c9b0f0', '#3c3060', '#24423f'] },
  pebble: { name: 'Pebble', light: ['#e9ebec', '#fcfdfd', '#23292c', '#2f6a6c', '#d6dde0', '#e8ddd0'], dark: ['#15181a', '#1f2326', '#e6eaec', '#93cfcf', '#2d383c', '#40382e'] },
};
export const GRADIENTS = {
  none: { name: 'None' },
  dawn: { name: 'Dawn', stops: ['#f9d9d2', '#f7e7c1'] },
  meadow: { name: 'Meadow', stops: ['#d5ecc8', '#c6e6e4'] },
  lagoon: { name: 'Lagoon', stops: ['#c4e2ee', '#d3d6f3'] },
  dusk: { name: 'Dusk', stops: ['#dccdf0', '#f3d0de'] },
  linen: { name: 'Linen', stops: ['#ece3d5', '#dfe7e2'] },
};

const media = matchMedia('(prefers-color-scheme: dark)');
export const isDark = (s = settings()) => (s.theme === 'system' ? media.matches : s.theme === 'dark');

export function applyTheme() {
  const s = settings();
  const dark = isDark(s);
  const p = PALETTES[s.palette] || PALETTES.seaglass;
  let [page, surface, ink, accent, tintA, tintB] = dark ? p.dark : p.light;
  if (isHex(s.background)) {
    // keep a custom background gentle enough for the text to stay readable
    page = dark ? mix(s.background, '#0d1112', 0.86) : s.background;
    for (let i = 0; i < 20 && contrast(page, ink) < 9; i++) page = mix(page, dark ? '#000000' : '#ffffff', 0.15);
    surface = mix(page, '#ffffff', dark ? 0.05 : 0.78);
  }
  if (isHex(s.accent)) accent = s.accent;
  const accentText = readable(accent, surface);
  const fill = contrast(accent, surface) < 1.6 ? readable(accent, surface, 1.6) : accent;
  const root = document.documentElement;
  const v = {
    '--page': page, '--surface': surface, '--sunken': mix(surface, page, 0.6), '--ink': ink,
    '--ink-2': readable(mix(ink, surface, 0.32), page, 4.6), '--line': mix(surface, ink, dark ? 0.17 : 0.13), '--line-2': mix(surface, ink, dark ? 0.42 : 0.42),
    '--accent': fill, '--on-accent': inkOn(fill), '--accent-text': readable(accentText, page), '--accent-soft': mix(surface, accent, dark ? 0.2 : 0.12),
    '--tint-a': tintA, '--tint-b': tintB, '--good': dark ? '#8fd0a4' : '#2b6b45', '--bad': dark ? '#f0a59b' : '#9c3328', '--warn': dark ? '#e6c67e' : '#7a5a10',
    '--shadow': dark ? '0 1px 2px rgb(0 0 0 / .35), 0 8px 24px rgb(0 0 0 / .22)' : `0 1px 2px ${ink}12, 0 10px 28px ${ink}12`,
  };
  for (const [k, val] of Object.entries(v)) root.style.setProperty(k, val);
  const g = GRADIENTS[s.gradient];
  root.style.setProperty('--page-gradient', g?.stops ? `linear-gradient(165deg, ${g.stops.map((c) => (dark ? mix(page, c, 0.13) : mix(page, c, 0.6))).join(', ')}, ${page} 85%)` : 'none');
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.density = s.density;
  root.dataset.nav = s.navCollapsed ? 'collapsed' : 'open';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
  // remembered so the next visit paints the right background before the app has loaded
  try { localStorage.setItem('av-boot', JSON.stringify({ page, ink, theme: root.dataset.theme })); } catch { /* private mode */ }
}
media.addEventListener('change', applyTheme);
