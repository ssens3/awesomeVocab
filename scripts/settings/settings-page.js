// Settings: appearance, English variety, features, study, recommendations, account and data.

import { h, clear, plural, ago } from '../core/util.js';
import { button, toggle, field, segmented, select, toast, confirm, dialog, iconButton } from '../core/ui.js';
import { settings, update, FEATURES, setFeature, DEFAULTS } from './settings.js';
import { PALETTES, GRADIENTS, applyTheme, isDark } from './theme.js';
import { toHex } from '../categories/color.js';
import { dashboardEditor } from '../home/home-page.js';
import { levelPicker } from '../flashcards/study-page.js';
import { include } from '../flashcards/recommend.js';
import * as store from '../core/store.js';
import * as sync from '../firebase/sync.js';
import * as auth from '../firebase/auth.js';
import { isConfigured } from '../firebase/config.js';
import { SOURCES } from '../dictionary/lookup.js';
import { signInFlow, signOutFlow, guestWords, offerGuestData } from '../firebase/account.js';
import * as quota from '../quota/quota.js';
import { meter } from '../quota/meter.js';

export function settingsPage(ctx) {
  const set = (f) => update(f).then(applyTheme);
  const s = settings();
  const colorRow = (key, label, hint) => {
    const hex = h('input', { type: 'text', value: settings()[key], maxLength: 7, placeholder: 'palette color', spellcheck: false, 'aria-label': `${label}, hex value` });
    const wheel = h('input', { type: 'color', value: settings()[key] || '#a9cdec', 'aria-label': label });
    const save = (v) => { hex.value = v; if (v) wheel.value = v; set({ [key]: v }); };
    wheel.onchange = () => save(wheel.value);
    hex.onchange = () => { const v = hex.value.trim() ? toHex(hex.value) : ''; if (v === null) { toast('Use a hex color such as #a9cdec.'); hex.value = settings()[key]; } else save(v); };
    return h('div.field', h('span.label', label), h('div.inline', wheel, hex, button('Reset', () => save(''), { kind: 'quiet' })), h('small.hint', hint));
  };
  const palettes = h('div.palettes', { role: 'group', 'aria-label': 'Palette' });
  const grads = h('div.palettes', { role: 'group', 'aria-label': 'Background gradient' });
  const drawPal = () => {
    const cur = settings();
    clear(palettes, Object.entries(PALETTES).map(([k, p]) => { const c = isDark() ? p.dark : p.light; return h('button.palette', { type: 'button', 'aria-pressed': String(cur.palette === k), onclick: () => set({ palette: k }).then(drawPal) }, h('span.chips-row', { 'aria-hidden': 'true' }, [c[0], c[4], c[5], c[3]].map((x) => h('i', { style: { background: x } }))), p.name); }));
    clear(grads, Object.entries(GRADIENTS).map(([k, g]) => h('button.palette', { type: 'button', 'aria-pressed': String(cur.gradient === k), onclick: () => set({ gradient: k }).then(drawPal) }, h('span.grad', { 'aria-hidden': 'true', style: { background: g.stops ? `linear-gradient(135deg, ${g.stops.join(', ')})` : 'var(--page)' } }), g.name)));
  };
  drawPal();

  const accountBox = h('div');
  let waiting = 0; // words this browser saved while signed out
  guestWords().then((l) => { waiting = l.length; if (waiting && auth.user) drawAccount(); }).catch(() => {});
  const allowance = meter();
  const drawAccount = () => {
    const u = auth.user;
    clear(accountBox, u ? [h('p', 'Signed in as ', h('b', u.email || u.displayName)), h('p.muted', sync.status.message, sync.status.last ? `. Last synced ${ago(sync.status.last)}.` : '.'),
      quota.isOwner() ? h('p', 'This is the owner account.') : null, allowance,
      quota.info().mode === 'unknown' && quota.info().problem ? h('p.notice', quota.info().problem.message) : null,
      waiting ? h('p.notice', h('span', `This browser has ${plural(waiting, 'entry', 'entries')} saved while signed out.`), h('button.link', { type: 'button', onclick: async () => { await offerGuestData(auth.user); waiting = (await guestWords()).length; drawAccount(); } }, 'Move them into this account')) : null,
      h('div.row', button('Sync now', async () => { await quota.refresh(true); if (await sync.sync({ force: true })) toast('Synced.', 'good'); else toast(sync.status.message, 'warn'); drawAccount(); }, { ico: 'refresh' }), button('Read everything again', async () => { if (await sync.resync()) toast('Everything was read again from your account.', 'good'); else toast(sync.status.message, 'warn'); }), button('Sign out', signOutFlow)),
      h('details.account-about', h('summary', 'Account ID'), h('p.muted', 'The owner of this website uses it to recognize an account. It is not a password.'), h('div.inline', h('code.account-id', u.uid), button('Copy', async () => { await navigator.clipboard.writeText(u.uid); toast('Account ID copied.', 'good'); })))]
      : [h('p', isConfigured() ? 'You are using this device only. Sign in to keep your words in your account and see them everywhere.' : 'Sign-in is not set up yet. Your words are saved on this device. SETUP.md explains how to connect Firebase.'), isConfigured() ? button('Sign in with Google', signInFlow, { kind: 'primary', ico: 'person' }) : null, allowance]);
  };
  drawAccount();
  ctx.leave(auth.onUser(drawAccount));
  ctx.leave(quota.onChange(() => ctx.alive() && drawAccount()));
  ctx.leave(sync.onStatus(() => ctx.alive() && drawAccount()));

  const excluded = h('div');
  const drawEx = () => { const l = settings().rec.excluded; clear(excluded, l.length ? h('details', h('summary', `${plural(l.length, 'word')} you turned down`), h('div.chips', l.map((w) => h('span.chip', w, iconButton('x', `Allow ${w} again`, async () => { await include(w); drawEx(); }))))) : null); };
  drawEx();

  const study = (f) => update({ study: { ...settings().study, ...f } });
  return h('div.page.narrow.settings', h('h1', 'Settings'),
    h('section.panel', h('h2', 'Account and sync'), accountBox),
    h('section.panel', h('h2', 'English'), segmented('Which English comes first', [['us', 'American'], ['uk', 'British']], s.dialect, (v) => update({ dialect: v })), h('p.muted', 'Decides the spelling, IPA and voice shown first. Both are always kept.')),
    h('section.panel', h('h2', 'Appearance'), h('div.form',
      h('div.field', h('span.label', 'Mode'), segmented('Mode', [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as device']], s.theme, (v) => set({ theme: v }).then(drawPal))),
      h('div.field', h('span.label', 'Palette'), palettes), colorRow('accent', 'Accent color', 'Buttons, links and highlights.'), colorRow('background', 'Background color', 'Softened if text would be hard to read on it.'),
      h('div.field', h('span.label', 'Background gradient'), grads),
      h('div.field', h('span.label', 'Spacing'), segmented('Spacing', [['comfortable', 'Comfortable'], ['compact', 'Compact']], s.density, (v) => set({ density: v }))),
      toggle('Collapse the side menu to icons', s.navCollapsed, (v) => set({ navCollapsed: v })))),
    h('section.panel', h('h2', 'Features'), h('p.muted', 'Switching something off hides it. Nothing is deleted.'), FEATURES.map(([k, l, hint]) => toggle(l, s.features[k] !== false, (v) => setFeature(k, v), hint))),
    h('section.panel', h('h2', 'Home page'), dashboardEditor()),
    h('section.panel', h('h2', 'Flashcards'), h('div.form',
      field('New words per day', h('input', { type: 'number', min: 0, max: 200, value: s.study.newPerDay, onchange: (e) => { const v = Math.max(0, Math.min(200, Math.round(+e.target.value) || 0)); e.target.value = v; study({ newPerDay: v }); } }), 'How many unseen words a review session may introduce.'),
      field('Target memory', select([[0.8, '80%: fewer reviews'], [0.85, '85%'], [0.9, '90%: recommended'], [0.95, '95%: many more reviews']], s.study.retention, (v) => study({ retention: +v })), 'The chance of remembering a word on the day it comes back.'))),
    h('section.panel', h('h2', 'Recommendations'), levelPicker(), excluded),
    h('section.panel', h('h2', 'Data on this device'), h('p', 'Looked-up pages are cached for 30 days so repeated searches cost nothing.'), h('div.row',
      button('Clear the lookup cache', async () => { await store.cacheClear(); toast('Cache cleared. Your words are not affected.', 'good'); }),
      button('Reset settings', async () => { if (await confirm('Reset settings?', 'Appearance, features and study options return to their defaults. Words and progress stay.', 'Reset')) { const { seeded } = store.get('settings', 'app') || {}; await store.put('settings', 'app', { ...DEFAULTS, seeded }); applyTheme(); ctx.alive() && location.reload(); } }),
      button('Delete all my data', () => wipe(), { kind: 'danger-quiet', ico: 'trash' }))),
    h('section.panel', h('h2', 'Where the information comes from'), h('ul.sources', Object.values(SOURCES).map((x) => h('li', x.url ? h('a.src', { href: x.url, target: '_blank', rel: 'noopener' }, x.name) : h('a.src', { href: 'https://en.wiktionary.org/', target: '_blank', rel: 'noopener' }, x.name), h('small', ` ${x.license}`)))), h('p.muted', 'Full notices are in LICENSES.md. Scheduling uses FSRS through ts-fsrs (MIT).')),
    h('section.panel', h('h2', 'Privacy'), h('p', 'What this website stores about you, who can read it, and how to delete it.'), h('a.btn', { href: '#/privacy' }, 'Read about privacy')));
}

async function wipe() {
  const signed = !!auth.user;
  const i = h('input', { type: 'text', 'aria-label': 'Type DELETE to confirm' });
  const ok = await dialog({ title: 'Delete all my data?', body: h('div.form', h('p', `This permanently deletes your words, notes, categories, progress and settings ${signed ? 'from this device and from your account' : 'from this device'}. Download a backup first if you might want them back.${quota.info().counted ? ' Today\u2019s count of new words stays, so words you add again today still count.' : ''}`), field('Type DELETE to confirm', i)),
    actions: [{ label: 'Cancel' }, { label: 'Delete everything', kind: 'danger', run: async () => { if (i.value.trim() !== 'DELETE') throw new Error('Type DELETE in capitals to confirm.'); if (signed) { const id = auth.user.uid; await sync.wipeCloud(); sync.stop(); await store.destroy(id); } else await store.destroy('guest'); return true; } }] });
  if (ok) { location.hash = '#/'; location.reload(); }
}
