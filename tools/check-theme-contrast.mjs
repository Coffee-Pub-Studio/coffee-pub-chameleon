#!/usr/bin/env node
// Drift guard: the shipped themes stay readable (documentation/plans/plan-design-system.md, (e), and step 8).
// For each shipped theme (Strong Coffee, the built-in default in server/store.js DEFAULT_THEME, and the built-ins
// Calming Teal and Burnt Orange from BUILTIN_THEMES) and each mode (light, dark) it works out the WCAG 2 contrast
// ratio of the pairs people read, from the theme's own colours and the colours the server picks for it at render
// (public/theme-colour.js, the same code /theme.css and the theme editor use), and prints them all:
//   text-primary, text-muted      on the page, a panel, a card, a field and a menu (the derived surfaces are system.css's formulas)
//   the accent as text            the picked text-accent, on the page and a panel
//   text on the accent            the colour /theme.css writes (the theme's own while it reaches 4.5, else the pick)
//   text on each status fill      white or near-black, picked
//   each status colour as text    on the page and a panel
//   selected text                 text-selected (accent 55% mixed into text) on the selected fill (accent at 28%) over a panel and the page
//   marks (need 3)                the accent on the page (bars, focus ring), each status fill on the page (the OK green by its
//                                 picked mark), the scrollbar thumb (muted text) on its track
//   the accent as typed text      the accent itself (--accent, which 50-odd rules use as a text colour) on each bar and fill a theme sets
//                                 (the brand and right zones, the module title bar, a chosen or hovered row): #1503
//   the tones as text             each tone the theme sets (tone-gold ... tone-pink) on the page and a panel: #1503
//   muted text on a tint          text-muted on a phase's tint (a tone at 24% over a panel, as a phase's chip in the Itinerary and the
//                                 Calendar) and on a poll's voted bar (the accent at 24% over a field): #1532
//   a space's header              for any colour a person may pick (216 over the whole range, and the theme's own): the name, the label and
//                                 line, the name over the faint icon, the icon's step off its header, and the initial on a solid mark. The
//                                 shares are read from system.css (plan-left-nav-cards.md, "Any colour for a project"). --worst prints which colour
//   border on the page            no minimum, reported only
// Every text pair must reach 4.5 and every mark 3. The ones that do not today are recorded in
// tools/check-theme-contrast-allow.json as the ratio they have now (a floor). The check fails when a pair below its minimum is
// not recorded, or is worse than its recorded ratio, and says when a pair has got better and the record can be tightened.
// It reads the themes; it changes none.
//
//   node tools/check-theme-contrast.mjs                  the check (prints the table)
//   node tools/check-theme-contrast.mjs --update         raise the recorded floors and drop pairs that now pass (never lowers)
//   node tools/check-theme-contrast.mjs --update --force-raise   also record a new or worse pair (how it was first made)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseHex, toHex, mix, mixOklab, over, contrast } from './lib/contrast.mjs';

process.env.PRODUCT_NAME ||= 'Testname';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOW = path.join(ROOT, 'tools', 'check-theme-contrast-allow.json');

// BUILTIN_THEMES is not exported by the store, so its source is read and the list evaluated as it stands.
const require = createRequire(import.meta.url);
const { DEFAULT_THEME } = require('../server/store.js');
const TC = require('../public/theme-colour.js');
const src = fs.readFileSync(path.join(ROOT, 'server', 'store.js'), 'utf8');
const block = /const BUILTIN_THEMES = (\[[\s\S]*?\n\]);/.exec(src);
if (!block) throw new Error('check-theme-contrast: BUILTIN_THEMES not found in server/store.js');
const BUILTIN = vm.runInNewContext(block[1]);
const THEMES = [DEFAULT_THEME, ...BUILTIN];
// The eight tints a theme that sets no tone-* gets: public/style.css (the dark values first, then the light set under the light mode).
const TINT_NAMES = ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'];
const styleCss = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
const TINT_DEFAULT = { dark: {}, light: {} };
for (const t of TINT_NAMES) {
  const found = [...styleCss.matchAll(new RegExp(`--tint-${t}: var\\(--tone-${t}, (#[0-9a-fA-F]{6})\\)`, 'g'))].map((m) => m[1]);
  if (found.length < 2) throw new Error(`check-theme-contrast: the dark and light --tint-${t} defaults are not in public/style.css`);
  TINT_DEFAULT.dark[t] = parseHex(found[0]);
  TINT_DEFAULT.light[t] = parseHex(found[1]);
}

// A space's header recipe: the shares as public/sdk/system.css has them, so a changed share is measured.
const systemCss = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'system.css'), 'utf8');
const share = (what, re, n = 1) => {
  const found = [...systemCss.matchAll(re)].map((m) => Number(m[1]));
  if (found.length !== n) throw new Error(`check-theme-contrast: ${what} is in public/sdk/system.css ${found.length} times, not ${n}`);
  return found;
};
const [ghostDark, ghostLight] = share('--space-ghost-share', /--space-ghost-share: (\d+)%;/g, 2);
share('--space-ghost', /--space-ghost: color-mix\(in oklab, var\(--space-cover\) var\(--space-ghost-share\), var\(--text-primary\)\);()/g);
const SPACE = {
  cover: share('--space-cover', /--space-cover: color-mix\(in srgb, var\(--space-tone, var\(--text-muted\)\) (\d+)%, var\(--surface-card\)\);/g)[0],
  muted: share('--space-muted', /--space-muted: color-mix\(in srgb, var\(--text-muted\) (\d+)%, var\(--text-primary\)\);/g)[0],
  ghost: { dark: ghostDark, light: ghostLight },
};
const STEPS = [0, 51, 102, 153, 204, 255];
const GRID = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => [r, g, b]))); // 216 colours

const rows = []; // { id, theme, mode, pair, ratio, need }
for (const theme of THEMES) {
  for (const mode of ['light', 'dark']) {
    const set = theme[mode];
    if (!set) continue;
    const got = TC.resolve(set, mode);
    const c = Object.fromEntries(Object.entries(set).map(([k, v]) => [k, parseHex(v)]));
    const page = c['surface-page'];
    const panel = c['surface-panel'];
    const text = c['text-primary'];
    const add = (pair, fg, bg, need) => rows.push({ id: `${theme.name} / ${mode} / ${pair}`, theme: theme.name, mode, pair, ratio: contrast(fg, bg), need });
    // The derived surfaces, by system.css's formulas.
    const surfaces = [
      ['page', page],
      ['panel', panel],
      ['card', mix(panel, 92, text)],
      ['field', mix(page, 85, c['edge-hairline'])],
      ['menu', mix(panel, 96, text)],
    ];
    for (const [name, bg] of surfaces) {
      add(`text on ${name}`, text, bg, 4.5);
      add(`muted text on ${name}`, c['text-muted'], bg, 4.5);
    }
    // The brand's coral (ink-brand) is for large text only (24px and up), so it needs the 3 to 1 of large text, on the page and on the panel.
    if (c['ink-brand']) for (const [name, bg] of [['page', page], ['panel', panel]]) add(`brand name ink on ${name} (large text, 24px and up)`, c['ink-brand'], bg, 3);
    // What the server picks and the theme editor shows.
    for (const r of got.report) {
      if (r.id === 'text-on-page' || r.id === 'text-on-panel' || r.id === 'muted-on-page' || r.id === 'muted-on-panel') continue; // above
      add(r.label, parseHex(r.fg), parseHex(r.bg), r.kind === 'info' ? 0 : r.min);
    }
    // The selected fill is the accent at 28%; a theme that sets the chosen roles has the wash (wash-ink) at 30% instead, and the text on it is
    // the chosen ink (ink-chosen) mixed 55% into the text colour. (A theme with a wash-ink but no chosen roles is measured as it always was.)
    const own = Boolean(c['fill-chosen']);
    const wash = own ? c['wash-ink'] || c['fill-chosen'] : c['accent-fill'];
    const washPct = own ? 0.3 : 0.28;
    const selInk = mix(c['ink-chosen'] || c['accent-fill'], 55, text);
    add('selected text on selected fill (page)', selInk, over(wash, washPct, page), 4.5);
    add('selected text on selected fill (panel)', selInk, over(wash, washPct, panel), 4.5);
    if (c['fill-chosen']) add('text on the chosen fill', c['text-on-chosen'] || c['text-on-accent'], c['fill-chosen'], 4.5);
    // The accent as typed text (color: var(--accent)) on the bars and fills a theme sets for itself; the picked text-accent above only covers the page and a panel.
    const accentOn = [['surface-bar-brand', 'the brand zone'], ['surface-bar-right', 'the right zone'], ['surface-bar-top', 'the top bar'], ['surface-bar-nav', 'the nav bar'], ['mf-surface-title', 'a module title bar'],
      ['mf-surface-toolbar', 'a module toolbar'], ['mf-surface-row', 'a module row'], ['mf-surface-row-hover', 'a hovered row'], ['fill-chosen', 'the chosen fill'], ['fill-secondary-hover', 'a hovered secondary button']];
    const seenBg = new Set();
    if (mode === 'light') for (const [role, name] of accentOn) {
      const bg = c[role];
      if (!bg || seenBg.has(bg.join())) continue;
      seenBg.add(bg.join());
      add(`accent as typed text on ${name}`, c['accent-fill'], bg, 4.5);
    }
    // (Light mode only: these are #1503 and #1532, the light theme's pairs.) Each tone a theme sets, as text on the page and a panel; and text-muted on its tint (a phase's chip: the tone at 24% over a panel).
    if (mode === 'light') for (const tone of ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink']) {
      const t = c[`tone-${tone}`];
      if (!t) continue;
      add(`tone ${tone} as text on the page`, t, page, 4.5);
      add(`tone ${tone} as text on a panel`, t, panel, 4.5);
      add(`muted text on a ${tone} phase tint`, c['text-muted'], mix(t, 24, panel), 4.5);
    }
    // A space's header (plan-left-nav-cards.md, "Any colour for a project"), both modes: any colour a person may pick, so each pair is
    // measured for 216 colours spread over the whole range (black, white and the pure hues among them), the eight tones and the accent (the
    // You card), and the worst is the row. The card is the colour the theme really sets, else system.css's formula.
    {
      const card = c['surface-card'] || mix(panel, 92, text);
      const muted = mix(c['text-muted'], SPACE.muted, text); // --space-muted
      const picks = [...GRID, ...TINT_NAMES.map((t) => c[`tone-${t}`] || TINT_DEFAULT[mode][t]), c['accent-fill']];
      const worst = (pair, need, pairOf) => {
        const all = picks.map((t) => { const [fg, bg] = pairOf(t); return { fg, bg, at: toHex(t), ratio: contrast(fg, bg) }; }).sort((a, b) => a.ratio - b.ratio);
        add(pair, all[0].fg, all[0].bg, need);
        if (process.argv.includes('--worst')) console.log(`${theme.name} / ${mode} / ${pair}: ${all[0].ratio.toFixed(2)} at ${all[0].at}`);
      };
      const cover = (t) => mix(t, SPACE.cover, card);
      const ghost = (t) => mixOklab(cover(t), SPACE.ghost[mode], text);
      worst('the name on a space header, any colour', 4.5, (t) => [text, cover(t)]);
      worst('the label and the line on a space header, any colour', 4.5, (t) => [muted, cover(t)]);
      worst('the name over the faint icon, any colour', 4.5, (t) => [text, ghost(t)]);
      worst('the faint icon on its header, any colour (a least step, decoration)', 1.2, (t) => [ghost(t), cover(t)]);
      // The initial is white or near-black (readableOn, the same sums as pickOn): 1 colour in 100 is a hair under 4.5, accepted (the
      // letter is hidden from a screen reader and the name is its tooltip).
      worst('the initial on a space mark, any colour', 4.45, (t) => [parseHex(TC.pickOn(toHex(t)).hex), t]);
    }
    // A poll's voted bar: the accent at 24% behind the row, the count in text-muted on it (.sdk-progress-behind, system.css).
    if (mode === 'light') add('muted text on a poll voted bar', c['text-muted'], mix(c['accent-fill'], 24, c['surface-field'] || panel), 4.5);
    add('scrollbar thumb (muted text) on its track', c['text-muted'], mix(panel, 88, text), 3);
  }
}

const floor = (r) => Math.floor(r * 100) / 100;
const reportOnly = (r) => r.need === 0;
const allowed = fs.existsSync(ALLOW) ? JSON.parse(fs.readFileSync(ALLOW, 'utf8')).floors || {} : {};
const update = process.argv.includes('--update');
const forceRaise = process.argv.includes('--force-raise');

const failing = rows.filter((r) => !reportOnly(r) && r.ratio < r.need);
const fresh = failing.filter((r) => !(r.id in allowed));
const worse = failing.filter((r) => r.id in allowed && r.ratio < allowed[r.id] - 0.005);
const better = Object.keys(allowed).filter((id) => {
  const r = rows.find((x) => x.id === id);
  return !r || r.ratio >= r.need || r.ratio > allowed[id] + 0.01;
});

if (update) {
  if ((fresh.length || worse.length) && !forceRaise) {
    console.error('check-theme-contrast: refusing to update, a pair is new or worse than recorded (a ratchet only improves). Fix the theme, or pass --force-raise to record it on purpose:');
    for (const r of [...fresh, ...worse]) console.error(`  ${r.id}: ${r.ratio.toFixed(2)}`);
    process.exitCode = 1;
  } else {
    const next = Object.fromEntries(failing.sort((a, b) => a.id.localeCompare(b.id)).map((r) => [r.id, floor(r.ratio)]));
    fs.writeFileSync(ALLOW, `${JSON.stringify({ about: 'check-theme-contrast: the pairs of the shipped themes that read below their minimum (4.5 for text, 3 for a mark) today, each with the ratio it has (a floor). A pair may get better, never worse, and no new pair may fall below its minimum. Tighten with: node tools/check-theme-contrast.mjs --update', floors: next }, null, 2)}\n`);
    console.log(`check-theme-contrast: allow-list written, ${Object.keys(next).length} pair(s) recorded`);
  }
} else {
  const w = Math.max(...rows.map((r) => r.id.length));
  console.log(`${'pair'.padEnd(w)}  ratio  need  state`);
  for (const r of rows) {
    const state = reportOnly(r) ? 'report only'
      : r.ratio >= r.need ? 'ok'
        : fresh.includes(r) ? 'FAIL new' : worse.includes(r) ? `FAIL worse than ${allowed[r.id].toFixed(2)}` : `known (${allowed[r.id].toFixed(2)})`;
    console.log(`${r.id.padEnd(w)}  ${r.ratio.toFixed(2).padStart(5)}  ${String(r.need).padStart(4)}  ${state}`);
  }
  if (fresh.length || worse.length) {
    console.error(`check-theme-contrast: FAIL, ${fresh.length} pair(s) fall below their minimum that tools/check-theme-contrast-allow.json does not record, ${worse.length} are worse than recorded. Change the colours (or the formula) so they read better.`);
    process.exitCode = 1;
  } else {
    console.log(`check-theme-contrast: ${rows.length} pairs in ${THEMES.length} themes, ${failing.length} below their minimum and all recorded, none worse`);
    for (const id of better) console.log(`  can tighten: ${id} is now ${rows.find((x) => x.id === id)?.ratio.toFixed(2) ?? 'gone'}, recorded ${allowed[id].toFixed(2)}`);
    if (better.length) console.log('  run: node tools/check-theme-contrast.mjs --update');
  }
}
