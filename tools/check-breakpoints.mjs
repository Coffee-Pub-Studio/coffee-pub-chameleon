#!/usr/bin/env node
// Drift guard: the product answers to three widths (documentation/plans/plan-design-system.md, (e)).
// A media query on width, (max-width: Npx) or (min-width: Npx), must use 640, 641, 900, 901, 1200 or 1201 (the "plus one"
// forms are the other side of the same line). Any other width is an offender. A container query (@container) is
// allowed at any width, because a module answers to its own width, not the window's. A width in em or rem is read as
// pixels at 16px to the em. It reads @media in the CSS files and in the CSS and window.matchMedia(...) strings inside the
// .js files of public and modules/*/src; not public/design-system or MapLibre.
//
// The input and the sideways phone (plan-phone-experience.md, step 3, decisions 1 and 2). Besides the widths a media query may ask
// (pointer: coarse), (hover: none) and (any-pointer: fine), and (orientation: landscape) only together with (max-height: 500px) (or
// (min-height: 501px)), the phone held sideways. Any other pointer or hover form ((pointer: fine), (hover: hover)), an orientation
// without that height, and any other height are offenders too, counted the same way. A feature that is not about the screen's
// size or input (prefers-reduced-motion, display-mode, print) is not read.
//
// No page has a palette of its own: the start page too answers to these widths. @font-face blocks are not read.
// Today's strays are recorded per file and width in tools/check-breakpoints-allow.json. The check passes while no
// count is higher, fails on a higher count or a new file or width, and says when a count has dropped.
//   node tools/check-breakpoints.mjs                 the check
//   node tools/check-breakpoints.mjs --update        lower the allow-list to today's counts (never raises)
//   node tools/check-breakpoints.mjs --update --force-raise   also allow raising (how it was first made)
import { collectFiles, clean, lineOf, Tally, runRatchet, summary } from './lib/drift.mjs';

const OK = new Set([640, 641, 900, 901, 1200, 1201]);
// The input forms allowed, and the one height (a phone held sideways: decision 2) with the orientation it must come with.
const INPUT_OK = new Set(['pointer: coarse', 'hover: none', 'any-pointer: fine']);
const SIDEWAYS_HEIGHTS = new Set(['max-height: 500', 'min-height: 501']);
// The offenders in one query's text (the keys of the tally), read one query of a comma list at a time.
function inputOffenders(query) {
  const out = [];
  for (const one of query.split(',')) {
    const feats = [...one.matchAll(/\(\s*([a-z-]+)\s*:\s*([^)]*?)\s*\)/g)].map((m) => ({ name: m[1], value: m[2].replace(/\s+/g, ' ') }));
    const heights = [];
    for (const m of one.matchAll(/\(\s*((?:max|min)-height)\s*:\s*(\d*\.?\d+)(px|em|rem)\s*\)/g)) heights.push(`${m[1]}: ${Math.round(Number(m[2]) * (m[3] === 'px' ? 1 : 16))}`);
    for (const m of one.matchAll(/(?<![-\w])height\s*[<>]=?\s*(\d*\.?\d+)(px|em|rem)/g)) heights.push(`height ${Math.round(Number(m[1]) * (m[2] === 'px' ? 1 : 16))}`);
    const landscape = feats.some((f) => f.name === 'orientation' && f.value === 'landscape');
    for (const f of feats) {
      if (['pointer', 'hover', 'any-pointer', 'any-hover'].includes(f.name) && !INPUT_OK.has(`${f.name}: ${f.value}`)) out.push(`${f.name}: ${f.value}`);
      if (f.name === 'orientation' && (f.value !== 'landscape' || !heights.some((h) => SIDEWAYS_HEIGHTS.has(h)))) out.push(`orientation: ${f.value} without the sideways height`);
    }
    for (const h of heights) if (!SIDEWAYS_HEIGHTS.has(h) || !landscape) out.push(`${h.replace(/: /, ' ')}px${landscape ? '' : ' without landscape'}`);
  }
  return out;
}
const tally = new Tally();
const files = collectFiles();
for (const file of files) {
  const text = clean(file.text, file.kind);
  // A media query's text: from @media (or matchMedia('...')) to its opening brace or closing quote.
  const queries = [
    ...[...text.matchAll(/@media\b([^{;]*)/g)].map((m) => ({ at: m.index, q: m[1] })),
    ...[...text.matchAll(/matchMedia\(\s*(['"`])([^'"`]*)\1/g)].map((m) => ({ at: m.index, q: m[2] })),
  ];
  for (const { at, q } of queries) {
    for (const m of q.matchAll(/\(\s*(?:max|min)-width\s*:\s*(\d*\.?\d+)(px|em|rem)\s*\)/g)) {
      const width = Math.round(Number(m[1]) * (m[2] === 'px' ? 1 : 16));
      if (!OK.has(width)) tally.add(file.rel, `${width}px`, lineOf(text, at));
    }
    // The range form: (width <= 600px), (width > 900px)
    for (const m of q.matchAll(/(?<![-\w])width\s*[<>]=?\s*(\d*\.?\d+)(px|em|rem)/g)) {
      const width = Math.round(Number(m[1]) * (m[2] === 'px' ? 1 : 16));
      if (!OK.has(width)) tally.add(file.rel, `${width}px`, lineOf(text, at));
    }
    for (const key of inputOffenders(q)) tally.add(file.rel, key, lineOf(text, at));
  }
}

runRatchet({
  name: 'check-breakpoints',
  allowFile: 'check-breakpoints-allow.json',
  about: 'check-breakpoints: today\'s media queries outside the rules, per file: widths other than 640 641 900 901 1200 1201 px, and input or height forms other than (pointer: coarse), (hover: none), (any-pointer: fine) and (orientation: landscape) with (max-height: 500px). Counts may only fall; lower them with: node tools/check-breakpoints.mjs --update',
  tally,
  unit: 'off-list media queries',
  extraReport: [...summary(tally, 'form')],
});
