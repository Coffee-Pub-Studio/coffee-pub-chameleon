#!/usr/bin/env node
/*
 * check-emoji-picker.mjs -- the page's shared emoji picker (public/emoji-picker.js; plan-module-emoji.md, contract 1, and
 * plan-chat-reactions.md, step 2) and the pressed tag chip a reaction is drawn with. Static: no browser; it reads the files.
 * Fails when:
 *   - the search stops filtering by label (every word, in the list's order) or the arrow keys give the wrong cell;
 *   - the picker stops putting its words in as text, names an emoji by its label, or stops handling Escape, Tab and an outside press;
 *   - Chat's Emoji button draws its own grid again (#chat-emoji-popup, .chat-emoji-btn) instead of the picker;
 *   - the picker or the pressed tag lose their style (44px on a touch screen, a sheet on a phone, the selected fill).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
const failures = [];
function test(name, fn) { try { fn(); passed += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } }

const src = read('public/emoji-picker.js');
const shell = read('public/picker-popover.js'); // the popover's shell, shared with the icon picker
const gridSrc = read('public/picker-grid.js');
// The two pure rules, run on their own (the file imports absolute paths a node check cannot).
const take = (name, from = src) => {
  const a = from.indexOf(`export function ${name}(`);
  const b = from.indexOf('\n}\n', a);
  return from.slice(a, b + 2).replace('export ', '');
};
const rules = new Function(`const SEARCH_FROM = 30; ${take('filterEmoji')}\n${take('gridStep', gridSrc)}\nreturn { filterEmoji, gridStep };`)();

const LIST = [
  { id: 'up', glyph: 'A', label: 'Thumbs up' }, { id: 'down', glyph: 'B', label: 'Thumbs down' },
  { id: 'heart', glyph: 'C', label: 'Red heart' }, { id: 'laugh', glyph: 'D', label: 'Laugh' },
];
test('the search filters by label, every word, in the list order', () => {
  const f = (q) => rules.filterEmoji(LIST, q).map((e) => e.id);
  assert.deepEqual(f(''), ['up', 'down', 'heart', 'laugh'], 'nothing typed: all');
  assert.deepEqual(f('  '), ['up', 'down', 'heart', 'laugh']);
  assert.deepEqual(f('thumbs'), ['up', 'down']);
  assert.deepEqual(f('THUMBS up'), ['up'], 'every word, any case');
  assert.deepEqual(f('heart red'), ['heart'], 'any order');
  assert.deepEqual(f('nothing'), []);
});
test('the arrow keys move in the grid', () => {
  const g = rules.gridStep;
  assert.equal(g(10, 0, 'ArrowRight', 4), 1);
  assert.equal(g(10, 9, 'ArrowRight', 4), 9, 'stops at the end');
  assert.equal(g(10, 0, 'ArrowLeft', 4), 0, 'stops at the start');
  assert.equal(g(10, 5, 'ArrowDown', 4), 9);
  assert.equal(g(10, 7, 'ArrowDown', 4), 9, 'a short last row: its last cell');
  assert.equal(g(10, 9, 'ArrowDown', 4), 9);
  assert.equal(g(10, 6, 'ArrowUp', 4), 2);
  assert.equal(g(10, 2, 'ArrowUp', 4), -1, 'up from the first row: the search');
  assert.equal(g(10, 4, 'Home', 4), 0);
  assert.equal(g(10, 4, 'End', 4), 9);
  assert.equal(g(0, 0, 'ArrowDown', 4), -1, 'nothing to move in');
});
test('the picker draws text, names each emoji by its label and closes on Escape, Tab and a press outside', () => {
  assert.ok(src.includes('b.textContent = e.glyph;'), 'the emoji as text');
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(src), 'no markup anywhere');
  assert.ok(src.includes("b.dataset.tip = name; b.setAttribute('aria-label', name);"), 'the label is its tooltip and its name');
  assert.ok(shell.includes("e.key === 'Escape'") && shell.includes('close({ refocus: true })'), 'Escape closes and gives the focus back');
  assert.ok(shell.includes("e.key === 'Tab'"), 'Tab closes');
  assert.ok(shell.includes("addEventListener('pointerdown', onOutside, true)"), 'a press outside closes');
  assert.ok(shell.includes('closeHostMenu();'), 'opening it closes an open menu');
  assert.ok(shell.includes('sheetHistory(view).open'), 'on a phone Back closes it');
  assert.ok(src.includes("import { openPickerPopover, closePickerPopover } from '/picker-popover.js';") && src.includes('openPickerPopover({'), 'the emoji picker is on the shared shell');
  assert.ok(src.includes("className = 'sdk-search'") && src.includes('all.length > SEARCH_FROM'), 'the shared search field, when the list is long');
});
test('Chat\'s Emoji button uses the picker, not a grid of its own', () => {
  const space = read('public/space.js');
  assert.ok(space.includes("import { openEmojiPicker, closeEmojiPicker } from '/emoji-picker.js';"));
  assert.ok(space.includes('openEmojiPicker({\n    anchor: visibleAnchor($(\'chat-emoji\')),'), 'the button opens it');
  for (const f of ['public/space.js', 'public/space.html', 'public/chat-input.js', 'public/style.css', 'public/canvas.js']) {
    assert.ok(!/chat-emoji-popup|chat-emoji-btn/.test(read(f)), `${f} draws no hand-made emoji grid`);
  }
});
test('the styles: the picker (44px on touch, a sheet on a phone) and the pressed tag (the selected fill)', () => {
  const css = read('public/sdk/system.css');
  assert.ok(css.includes('.sdk-emoji-picker {') && css.includes('.sdk-emoji-cell {'));
  const touch = css.slice(css.indexOf('/* A touch screen: 44px to press.'));
  assert.match(touch, /@media \(pointer: coarse\) \{\s*\.sdk-emoji-grid \{ grid-template-columns: repeat\(6, 44px\); \}\s*\.sdk-emoji-cell \{ width: 44px; height: 44px; \}/);
  assert.match(touch, /@media \(max-width: 640px\) \{\s*\.sdk-emoji-picker \{\s*inset: auto 0 0 0;/);
  assert.match(css, /\.sdk-chip-tag:is\(button, \[role="button"\]\)\[aria-pressed="true"\] \{\s*background: var\(--fill-selected\);\s*color: var\(--text-selected\);/);
  assert.ok(css.includes('.sdk-chip-glyph {'));
  assert.ok(/\.sdk-chip-tag:is\(button, a\)\) \{ overflow: visible; \}/.test(css), 'a tag button\'s or link\'s 44px hit area is not cut');
});

if (failures.length) {
  console.error(`check-emoji-picker: ${failures.length} failed\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-emoji-picker: ${passed} checks passed`);
