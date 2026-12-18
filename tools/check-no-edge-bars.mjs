#!/usr/bin/env node
// check-no-edge-bars.mjs -- no coloured edge bars (documentation/designsystem/design-theme.md, rule 8 and "Selected states"; Thomas,
// 2026-12-18: "I have BANNED the edge borders"). A state, a status or a "this one" is a fill or a tint, never a stripe down or along
// the edge of a card. No browser: it reads public/style.css and public/sdk/system.css rule by rule and fails on
//   - a one-sided border (border-left, -right, -top, -bottom, -inline-start/-end, -block-start/-end) 2px or wider, or of a width
//     given as a token, in a colour that is not a neutral hairline;
//   - an inset box-shadow that draws one edge (inset 0 3px 0 ..., inset 4px 0 0 ...: one offset, no blur), not a full ring;
//   - a ::before or ::after placed against an edge (absolute, with inset or two opposite sides at 0) that is a thin bar (a width or a
//     height of 6px or less, or a small spacing token) filled with a colour that is not neutral.
// What stays (focus indicators, drop lines, a chart's own marks) is in ALLOW below, one entry per file and selector with its reason.
// The list only shrinks: an entry that no longer matches anything fails, and the list may not grow past MAX_ALLOW. A new edge bar is
// not added to it; Thomas decides any exception.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['public/style.css', 'public/sdk/system.css'];

// file + exact selector (as written, whitespace collapsed) + why. Shrink only.
const ALLOW = [
  { file: 'public/style.css', selector: '.option-help', why: 'TO FIX (Settings, not Home): the help note under an option, a 3px accent rule down its left. Listed so the check can start; remove it when the note becomes a tint.' },
  { file: 'public/sdk/system.css', selector: '.sdk-burndown-swatch', why: 'the burndown chart key: a short line drawn in the line\'s own colour, the legend of a chart line, not an edge of a box' },
  { file: 'public/sdk/system.css', selector: '.sdk-burndown-key.is-dashed .sdk-burndown-swatch', why: 'the burndown chart key for the dashed target line, as above' },
  { file: 'public/sdk/system.css', selector: '.sdk-outline-row.drop-before', why: 'a drag target: the insertion line where a dragged row will land (design-theme, Selected states: drag targets stay)' },
  { file: 'public/sdk/system.css', selector: '.sdk-outline-row.drop-after', why: 'a drag target: the insertion line under the row, as above' },
];
const MAX_ALLOW = 5; // never raise

const NEUTRAL = /^(transparent|currentcolor|inherit|initial|unset|none|0)$|var\(--(edge|border|hairline|text-|bg|surface|shade|icon|mf-surface)/i;

function strip(css) { return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')); }

// Every style rule: { selector, body, line }, through @media and @supports.
function rules(css) {
  const out = [];
  const walk = (text, offset) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1; let j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      const at = offset + i + (text.slice(i, open).length - text.slice(i, open).trimStart().length);
      if (head.startsWith('@')) {
        if (/^@(media|supports|layer|container)/.test(head)) walk(body, offset + open + 1);
      } else {
        out.push({ selector: head.replace(/\s+/g, ' '), body, at });
      }
      i = j;
    }
  };
  walk(css, 0);
  return out;
}
const decls = (body) => {
  const m = new Map();
  for (const part of body.split(';')) {
    const k = part.indexOf(':');
    if (k < 0) continue;
    m.set(part.slice(0, k).trim().toLowerCase(), part.slice(k + 1).replace(/!important/, '').trim());
  }
  return m;
};
const px = (v) => { const m = /^(-?[0-9.]+)(px)?$/.exec(v); return m ? Number(m[1]) : null; };
const THIN_TOKEN = /^var\(--(space-0|space-1|cal-bar|bar-w|edge-w|rail-w)[),]/;
const isThin = (v) => { if (!v) return false; const n = px(v.trim()); return n !== null ? n > 0 && n <= 6 : THIN_TOKEN.test(v.trim()); };
const colourOf = (v) => {
  const parts = v.match(/(var\([^()]*(\([^()]*\))*[^()]*\)|color-mix\([^()]*(\([^()]*\))*[^()]*\)|#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z-]+)/gi) || [];
  return parts.filter((p) => !/^(solid|dashed|dotted|double|none)$/i.test(p) && !/^var\(--(space|bar|edge-w|cal-bar)/.test(p)).pop() || '';
};
const neutral = (c) => !c || NEUTRAL.test(c.trim()) || /^color-mix\(in srgb, var\(--(edge|border|text-|surface)/.test(c.trim());

export function scan(file, text) {
  const found = [];
  const css = strip(text);
  for (const r of rules(css)) {
    const d = decls(r.body);
    const line = css.slice(0, r.at).split('\n').length;
    const hit = (what) => found.push({ file, selector: r.selector, line, what });
    for (const [k, v] of d) {
      const side = /^border-(left|right|top|bottom|inline-start|inline-end|block-start|block-end)$/.exec(k);
      if (side) {
        const w = (v.split(/\s+/)[0] || '');
        const n = px(w);
        const wide = n !== null ? n >= 2 : /^var\(/.test(w);
        if (wide && !/^0/.test(w) && !neutral(colourOf(v))) hit(`${k}: ${v}`);
      }
      if (k === 'box-shadow' && /inset/.test(v)) {
        for (const sh of v.split(/,(?![^(]*\))/)) {
          if (!/inset/.test(sh)) continue;
          const nums = sh.replace(/inset/, '').trim().split(/\s+/).slice(0, 4).map(px);
          const [x, y, blur, spread] = nums;
          if (x === null || y === null) continue;
          const oneEdge = (x === 0) !== (y === 0) && !(blur > 0) && !(spread > 0);
          if (oneEdge && !neutral(colourOf(sh))) hit(`box-shadow: ${sh.trim()}`);
        }
      }
    }
    if (/::?(before|after)\b/.test(r.selector) && /absolute|fixed/.test(d.get('position') || '')) {
      const bg = d.get('background') || d.get('background-color') || '';
      const inset = (d.get('inset') || '').split(/\s+/);
      const zero = (s) => d.get(s) === '0' || d.get(s) === '0px';
      // Against an edge: both ends at 0 along it, and one side at 0 across it (a spine 11px in is a line, not an edge).
      const at = (i, s) => (inset.length >= 4 && inset[i] === '0') || zero(s);
      const vertical = at(0, 'top') && at(2, 'bottom') && (at(1, 'right') || at(3, 'left'));
      const horizontal = at(1, 'right') && at(3, 'left') && (at(0, 'top') || at(2, 'bottom'));
      const bar = (vertical && isThin(d.get('width'))) || (horizontal && isThin(d.get('height')));
      if (bar && bg && !neutral(colourOf(bg))) hit(`${r.selector} is a ${vertical ? 'bar down an edge' : 'bar along an edge'} (${bg})`);
    }
  }
  return found;
}

function main() {
  const found = FILES.flatMap((f) => scan(f, fs.readFileSync(path.join(root, f), 'utf8')));
  const bad = found.filter((h) => !ALLOW.some((a) => a.file === h.file && a.selector === h.selector));
  const stale = ALLOW.filter((a) => !found.some((h) => h.file === a.file && h.selector === a.selector));
  const fail = [];
  if (bad.length) fail.push(`a coloured edge bar (use a fill or a tint: design-theme.md, rule 8):\n  ${bad.map((h) => `${h.file}:${h.line}  ${h.selector}  ${h.what}`).join('\n  ')}`);
  if (stale.length) fail.push(`an allow-list entry that no longer matches (remove it; the list only shrinks):\n  ${stale.map((a) => `${a.file}  ${a.selector}`).join('\n  ')}`);
  if (ALLOW.length > MAX_ALLOW) fail.push(`the allow-list has ${ALLOW.length} entries; it may not grow past ${MAX_ALLOW}`);
  // The scanner itself: each pattern it must catch.
  const probe = scan('probe', `.a { border-left: 3px solid var(--accent-fill); }
.b { box-shadow: inset 0 3px 0 var(--accent-fill); }
.c::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--space-1); background: var(--k-fill); }
.d { border-top: 1px solid var(--accent); border-left: 2px solid var(--edge-hairline); box-shadow: inset 0 0 0 2px var(--accent); }`);
  const caught = probe.map((h) => h.selector).join(',');
  if (caught !== '.a,.b,.c::before') fail.push(`the scanner is wrong: it caught "${caught}", not ".a,.b,.c::before"`);
  if (fail.length) { console.error(`check-no-edge-bars: FAIL\n${fail.join('\n')}`); process.exit(1); }
  console.log(`check-no-edge-bars: ${FILES.length} stylesheets, no coloured edge bar (${ALLOW.length} allowed, each with its reason)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--list') {
    for (const f of process.argv.slice(3)) for (const h of scan(f, fs.readFileSync(path.join(root, f), 'utf8'))) console.log(`${h.file}:${h.line}  ${h.selector}  ${h.what}`);
  } else main();
}
