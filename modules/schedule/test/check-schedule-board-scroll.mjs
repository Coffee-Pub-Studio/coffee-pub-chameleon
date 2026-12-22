#!/usr/bin/env node
/*
 * check-schedule-board-scroll.mjs -- the Board with rows has one scrollbar (#1981). Read as code: the piece caps its rows body at 80vh of the
 * window, taller than the room the module body gives it, so the body scrolled too (two bars side by side). The module lifts the cap and
 * lets the rows body fill the room it has, so the rows body is the one scroller and its column headings stay held; with no rows, and on a
 * phone's stacked board, nothing changes (the module body scrolls). The look itself was seen live in a headless browser, not here.
 * Usage: node modules/schedule/test/check-schedule-board-scroll.mjs. Exits 1 on failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(dir, 'src', 'schedule.css'), 'utf8');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

test('the board lifts the rows body\'s 80vh cap', () => {
  assert.match(css, /#board \{[^}]*--board-max-height: none;/);
});
test('with rows the board fills the room it has, so the rows body is the one scroller', () => {
  assert.match(css, /#board:not\(\.is-stacked\):has\(> \.sdk-board-body\.has-rows\) \{ display: flex; flex-direction: column; \}/);
  assert.match(css, /#board:not\(\.is-stacked\) > \.sdk-board-body\.has-rows \{ flex: 1 1 auto; min-height: 0; \}/);
});
test('without rows, or stacked on a phone, the board is not made a flex box (the module body scrolls as before)', () => {
  assert.doesNotMatch(css, /(^|\n)#board \{[^}]*display: flex/);
  assert.doesNotMatch(css, /\.sdk-board-body \{[^}]*max-height/);
});

if (!process.exitCode) console.log(`check-schedule-board-scroll: ${n} tests pass`);
