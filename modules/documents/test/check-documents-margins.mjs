#!/usr/bin/env node
/*
 * check-documents-margins.mjs -- the margins of a Paper page and the ruler that sets them (#688). The data and the page maths are tested in
 * check-documents-lib (dlCleanMargins, dlPageGeometry), -coedit-meta (the shared key), -rich-editor (the editor's pages with a top and a bottom
 * margin of their own) and -output (print). Here, read as source: every place that drew the one-inch margin now reads the four, and the
 * ruler's wiring. What needs a browser (the drag, the scale at a zoom, how it looks) is checked live, not here.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
const page = read('documents.js');
const css = read('documents.css');
let passed = 0;
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { console.log(`FAIL ${name}\n  ${err.message}`); process.exitCode = 1; } };

test('no place draws a margin of one inch any more', () => {
  assert.ok(!css.includes('doc-page-m'), 'no --doc-page-m in the style sheet');
  assert.ok(!page.includes('doc-page-m') && !page.includes('--thumb-m'), 'nor in the page');
  for (const f of fs.readdirSync(src).filter((n) => /^documents-lib-[a-z]-/.test(n) && !n.includes('0-'))) assert.ok(!/\bDL_PAGE_MARGIN_IN\b|g\.margin\b/.test(read(f)), `${f} reads the four margins`);
  for (const v of ['--doc-mt', '--doc-mr', '--doc-mb', '--doc-ml']) assert.ok(css.includes(v) && page.includes(v.slice(2)) || page.includes('`--doc-${k}`'), v);
  assert.ok(css.includes('padding: var(--doc-mt) var(--doc-mr) var(--doc-mb) var(--doc-ml)'), 'the sheet and the reading pages pad with the four');
});
test('the page, the editor and the thumbnails are told the margins', () => {
  assert.ok(page.includes('dlPageGeometry(sheet.dataset.size, sheet.dataset.margins)'), 'the reading pages');
  assert.ok(page.includes('ed.editor.setPaged(on, sheet.dataset.size, sheet.dataset.margins)'), 'the editor\'s pages');
  assert.ok(page.includes('dlPageGeometry(pg.pageSize, pg.margins)') && page.includes('--thumb-pad'), 'the thumbnails');
  assert.ok(page.includes('margins: ed.page.margins'), 'the shared document\'s settings');
});
test('the Page menu offers the presets; any other is the ruler\'s', () => {
  const view = read('documents-lib-h-view.js');
  for (const m of ['Normal', 'Narrow', 'Moderate', 'Wide']) assert.ok(view.includes(`label: '${m}'`), m);
  assert.ok(page.includes("m.kind === 'margins'") && page.includes('chooseMargins(m.margins)'), 'a preset sets the margins');
});
test('the ruler: both axes, handles you can drag or move with the arrows, saved when let go, hidden by a switch', () => {
  assert.ok(page.includes('function makeRuler()') && page.includes("el('div', 'dl-ruler dl-ruler-h')") && page.includes("el('div', 'dl-ruler dl-ruler-v')"), 'a horizontal and a vertical ruler');
  assert.ok(page.includes("m.setAttribute('role', 'slider')") && page.includes("m.tabIndex = 0"), 'a handle is a slider with the keyboard');
  assert.ok(page.includes("'pointerdown'") && page.includes('setPointerCapture') && page.includes('chooseMargins(text)'), 'a drag is saved when it is let go');
  assert.ok(page.includes("e.shiftKey ? 0.25 : 0.05"), 'the arrows move 0.05 inch, Shift 0.25');
  assert.ok(page.includes("sheet.dataset.layout === 'paper' && !sheet.hasAttribute('data-narrow')"), 'only where there is a page');
  assert.ok(page.includes("id: 'ruler'") && page.includes('toggleRuler'), 'the Page menu\'s Ruler switch');
  assert.ok(/total - 2 - opposite/.test(page), 'a page always keeps two inches of text');
  assert.ok(page.includes('view.prepend(r.h); view.append(r.v);') && !/sheet\.append\(r\./.test(page), 'the strips are in the view, outside the sheet: tools, not document');
  assert.ok(page.includes('rulerPage(sheet)') && page.includes('const step = ppi >= 120 ? 1 / 8 : ppi >= 60 ? 1 / 4 : ppi >= 30 ? 1 / 2 : 1;'), 'positions follow the page\'s scale and the ticks thin out as it gets small; the strips never scale');
  assert.ok(page.includes('new ResizeObserver') && page.includes("view.classList.add('has-ruler')"), 'follows the page when its size changes, and keeps its gutter');
  assert.ok(css.includes('#editor.has-ruler') && css.includes('.dl-ruler-h { position: sticky;') && css.includes('clip-path: polygon'), 'a sticky strip above, a gutter strip beside, small grips');
});

console.log(`documents margins: ${passed} tests passed`);
