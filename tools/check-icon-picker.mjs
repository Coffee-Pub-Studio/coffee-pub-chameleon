#!/usr/bin/env node
/*
 * check-icon-picker.mjs -- the page's one icon picker (public/icon-picker.js; plan-space-phases.md, step 3) and the five
 * hand-drawn grids that moved onto it. Static: no browser; it reads the files and runs the pure rules on their own.
 * Fails when:
 *   - the search stops filtering by label or id (every word, any case, hyphens too) or the list stops being cleaned (an id twice,
 *     a name that is not a Font Awesome name, a class that is not an fa- class);
 *   - the picker stops drawing every icon as a named radio (its label is its tooltip and its name), or draws markup instead of text;
 *   - Manage's list rows, the module display names, the home icon, Set up's link icon or the layout's Change icon draw a grid again
 *     (.icon-grid, a details/summary picker, their own arrow keys) instead of the picker;
 *   - the styles lose the chosen fill, the 44px touch size, the phone sheet or the trigger.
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

const src = read('public/icon-picker.js');
const take = (name) => {
  const a = src.indexOf(`export function ${name}(`);
  assert.ok(a >= 0, `${name} is in the picker`);
  const b = src.indexOf('\n}\n', a);
  return src.slice(a, b + 2).replace('export ', '');
};
const rules = new Function(`const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/; const TOKEN = /^fa-[a-z0-9-]+$/;
${take('iconClasses')}\n${take('iconList')}\n${take('filterIcons')}\nreturn { iconClasses, iconList, filterIcons };`)();

test('an icon is drawn with its own fa- classes, else the solid style of its name, and nothing else', () => {
  const c = rules.iconClasses;
  assert.equal(c({ id: 'couch' }), 'fa-solid fa-couch');
  assert.equal(c({ id: 'couch', classes: 'fa-brands fa-github fa-fw' }), 'fa-brands fa-github', 'its own classes, without fa-fw (the picker adds it)');
  assert.equal(c({ id: '', icon: 'couch' }), 'fa-solid fa-couch', 'a choice that stands for none draws another icon');
  assert.equal(c({ id: 'x', classes: 'fa-solid evil" onclick="x' }), 'fa-solid fa-x', 'only fa- tokens are taken from a string');
  assert.equal(c({ id: 'Not<ok>' }), '', 'a name that is not a Font Awesome name draws nothing');
  assert.equal(c({ id: '' }), '', 'no name, no classes: nothing');
  assert.equal(c(null), '');
});
test('the list is cleaned: an id once (the first), a label, something to draw', () => {
  const l = rules.iconList([
    { id: 'couch', label: 'Sofa' }, { id: 'couch', label: 'again' }, { id: 'map-location-dot' }, { id: '', label: 'Its own', icon: 'star', apart: true },
    { id: 'BAD id' }, { id: 7 }, null, { label: 'no id' },
  ]);
  assert.deepEqual(l.map((e) => e.id), ['couch', 'map-location-dot', '']);
  assert.equal(l[0].label, 'Sofa', 'its own label');
  assert.equal(l[1].label, 'map location dot', 'else the id\'s words');
  assert.equal(l[2].apart, true);
  assert.equal(l[0].apart, false);
  assert.deepEqual(rules.iconList(undefined), []);
});
test('the search filters by label or id, every word, any case, in the list order', () => {
  const list = rules.iconList([{ id: 'map-location-dot' }, { id: 'couch', label: 'Sofa' }, { id: 'map' }]);
  const f = (q) => rules.filterIcons(list, q).map((e) => e.id);
  assert.deepEqual(f(''), ['map-location-dot', 'couch', 'map'], 'nothing typed: all');
  assert.deepEqual(f('  '), ['map-location-dot', 'couch', 'map']);
  assert.deepEqual(f('map dot'), ['map-location-dot']);
  assert.deepEqual(f('MAP-loc'), ['map-location-dot'], 'the id with its hyphens too, any case');
  assert.deepEqual(f('sofa'), ['couch'], 'the label');
  assert.deepEqual(f('couch'), ['couch'], 'the id when the label is another word');
  assert.deepEqual(f('map'), ['map-location-dot', 'map'], 'the list\'s order');
  assert.deepEqual(f('nothing'), []);
});
test('the picker draws each icon as a radio named by its label, as text and nodes, with the shared search and one Tab stop', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(src), 'no markup is assigned anywhere');
  assert.ok(src.includes("b.setAttribute('role', 'radio');") && src.includes("grid.setAttribute('role', 'radiogroup');"), 'a radio group of radios');
  assert.ok(src.includes('b.dataset.tip = e.label;') && src.includes("b.setAttribute('aria-label', e.label);"), 'the label is its tooltip and its name');
  assert.ok(src.includes("i.setAttribute('aria-hidden', 'true');"), 'the glyph is hidden from a screen reader');
  assert.ok(src.includes("wrap.className = 'sdk-search';") && src.includes('all.length > SEARCH_FROM'), 'the shared search field, when the list is long');
  assert.ok(src.includes('c.tabIndex = c === stop ? 0 : -1;'), 'one Tab stop');
  assert.ok(src.includes("import { gridStep } from './picker-grid.js';"), 'the arrow keys are the shared grid\'s');
  assert.ok(src.includes('if (follow) choose(next, { focus: true }); else moveTo(next);'), 'a page radio group picks on an arrow; the popover only moves');
  assert.ok(src.includes("(ev.key === 'ArrowDown' || ev.key === 'Enter') && cells.length") && src.includes('ev.preventDefault(); // Enter in the search'), 'Enter in the search goes to the grid and submits nothing');
});
test('the popover is on the shared shell: Escape, Tab, a press outside, a sheet on a phone, one at a time with the emoji picker', () => {
  assert.ok(src.includes("await import('./picker-popover.js')") && src.includes("className: 'sdk-icon-pop'"), 'the shell, loaded when one opens');
  assert.ok(src.includes('follow: false'), 'in the popover the arrows move, Enter picks');
  assert.ok(src.includes("close({ refocus: true }); onPick?.(e);"), 'a pick closes it, gives the focus back, then tells');
  const shell = read('public/picker-popover.js');
  for (const need of ["e.key === 'Escape'", "e.key === 'Tab'", "addEventListener('pointerdown', onOutside, true)", 'closeHostMenu();', 'sheetHistory(view).open']) assert.ok(shell.includes(need), `the shell has ${need}`);
});
test('the five grids use the picker and draw no grid of their own', () => {
  const need = {
    'public/list-rows.js': ['iconTriggerHtml(', 'openIconPicker({'],
    'public/admin.js': ['openIconPicker({', 'mountHomeIcons(box, getIcons())', 'iconTriggerHtml('],
    'public/template-fields.js': ['iconPicker(host, {', 'data-tf-icons'],
    'public/space-setup.js': ["import { iconPicker } from './icon-picker.js';", 'iconPicker(grid, {'],
    'public/space.js': ["import { iconPicker } from '/icon-picker.js';", "iconPicker(dlg.querySelector('#layout-icon-picker')"],
  };
  for (const [file, parts] of Object.entries(need)) {
    const text = read(file);
    for (const part of parts) assert.ok(text.includes(part), `${file} has ${part}`);
    assert.ok(!/(?<![\w-])icon-grid(?![\w-])|class="icon-pick"|data-icon-choice|data-display-icon=|data-tf-icon=|<summary[^>]*aria-label="Icon/.test(text), `${file} draws no grid of its own`);
  }
  const css = read('public/style.css');
  assert.ok(!/(?<![\w-])icon-grid(?![\w-])|\.icon-pick\b|\.layout-icon-grid|\.setup-icon-grid/.test(css), 'no style for a hand-drawn grid is left');
  assert.ok(!read('public/primary-nav.js').includes('export function iconMatches('), 'the search rule is the picker\'s, not a second copy in the navigation');
});
test('the styles: the chosen fill, 44px on touch, a sheet on a phone, the trigger', () => {
  const css = read('public/sdk/system.css');
  for (const sel of ['.sdk-icon-picker {', '.sdk-icon-pop {', '.sdk-icon-grid {', '.sdk-icon-cell {', '.sdk-icon-trigger {', '.sdk-icon-cell-apart {']) assert.ok(css.includes(sel), `${sel} is styled`);
  assert.match(css, /\.sdk-icon-cell\[aria-checked="true"\] \{ background: var\(--fill-chosen\); color: var\(--text-on-chosen\); \}/);
  const from = css.indexOf('/* A touch screen: 44px to press. A phone: a sheet along the bottom, the grid as wide as the screen takes. */\n@media (pointer: coarse) {\n  .sdk-icon-grid');
  assert.ok(from >= 0, 'the icon picker\'s touch block');
  const block = css.slice(from);
  assert.match(block, /@media \(pointer: coarse\) \{\s*\.sdk-icon-grid \{[^}]*44px\);[^}]*\}\s*\.sdk-icon-pop \.sdk-icon-grid \{[^}]*44px\);[^}]*\}\s*\.sdk-icon-cell \{ width: 44px; height: 44px; \}/);
  assert.match(block, /@media \(max-width: 640px\) \{\s*\.sdk-icon-pop \{\s*inset: auto 0 0 0;/);
  assert.match(css, /:is\(\.sdk-popover-dense[^)]*\.sdk-icon-pop[^)]*\) \{ --pop-pad: var\(--pad-popover-dense\); \}/, 'the dense popover\'s padding');
});
test('the Design System and its page carry the picker', () => {
  const ds = read('public/design-system/components-2.js');
  assert.ok(/n: 'Icon picker \.sdk-icon-picker'/.test(ds) && /n: 'Icon picker in a popover \.sdk-icon-pop'/.test(ds), 'the entries');
  const doc = read('documentation/designsystem/design-theme.md');
  assert.ok(doc.includes('**The icon picker** (`.sdk-icon-picker`, `.sdk-icon-pop`, `public/icon-picker.js`'), 'the design theme page');
});

if (failures.length) {
  console.error(`check-icon-picker: ${failures.length} failed\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-icon-picker: ${passed} checks passed`);
