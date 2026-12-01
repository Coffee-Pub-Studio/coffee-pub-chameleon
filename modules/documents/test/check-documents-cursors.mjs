#!/usr/bin/env node
/*
 * check-documents-cursors.mjs -- other people's cursors in a shared document (Thomas, 2026-12-01). In Node, with no page: the cursor message the sync library takes
 * (dlSyncClean: two compact Yjs relative positions, or none; nothing else), and the page's wiring read as source. What needs a browser (the caret, the flag, the
 * selection drawn, the jump) is checked live, not here.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const { L } = loadRich(src, ['DL', 'DL_ACTIONS', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS', 'dlRichHref', 'dlRichSchema', 'dlRichRead', 'dlRichText', 'dlRichEditor', 'dlRichTidy',
  'dlRichCommand', 'dlRichCan', 'dlRichKeys', 'dlRichLinkAsk', 'dlRichLinkOf', 'dlRichLinkAt', 'dlRichLinkFits', 'dlRichLinkAdd', 'dlRichLinkEdit', 'dlRichLinkRemove', 'dlRichLinkProblem', 'dlLinkProblem', 'dlLinkAddress', 'dlLinkShown', 'DL_LINK', 'DL_LINK_SAY', 'DL_SCHEMES', 'dlRichRules', 'dlRichInputRules', 'dlRichFence', 'dlRichActive', 'dlRichIsOn', 'dlRichInGrid', 'dlRichGridMenu', 'dlRichInsertItems', 'dlRichGridAt', 'DL_RICH_RULES', 'dlSafeAddress', 'dlRichPasteSlice', 'dlRichCopy', 'dlRichInertText', 'dlRichClipText', 'DL_RICH_ACTIONS', 'DL_RICH_KEYS', 'dlTextareaEditor', 'dlStubEditor', 'dlEditorDirty', 'dlEditorSnapshot', 'dlEditorPages', 'dlEditorPagesPlugin', 'dlPageGeometry', 'dlPageBreaks', 'DL_EDITOR_GAP'].concat(['dlSyncClean', 'DL_SYNC']));
let passed = 0;
const fails = [];
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };
const pos = (n = 1) => ({ t: [12345, n], n: null, i: [678, 9], s: 0 });
const clean = (d) => L.dlSyncClean(d, L.DL_SYNC);

test('a cursor message: two positions, read as one', () => {
  const m = clean({ c: 1, a: pos(), h: pos(2) });
  assert.equal(m.t, 'c');
  assert.deepEqual(m.a, { t: [12345, 1], n: null, i: [678, 9], s: 0 });
  assert.deepEqual(m.h, { t: [12345, 2], n: null, i: [678, 9], s: 0 });
});
test('a cursor at the end of the text: the type, no item, a name', () => {
  const m = clean({ c: 1, a: { t: null, n: 'prosemirror', i: null, s: -1 }, h: { t: null, n: 'prosemirror', i: null, s: -1 } });
  assert.ok(m && m.t === 'c' && m.a.n === 'prosemirror' && m.a.s === -1);
});
test('"no cursor here": c alone, or null ends', () => {
  assert.deepEqual(clean({ c: 1 }), { t: 'c', a: null, h: null });
  assert.deepEqual(clean({ c: 1, a: null, h: null }), { t: 'c', a: null, h: null });
});
test('anything else is no cursor message', () => {
  const bad = [
    { c: 2, a: pos(), h: pos() }, { c: 1, a: pos() }, { c: 1, h: pos() }, { c: 1, a: pos(), h: null },
    { c: 1, a: pos(), h: pos(), x: 1 }, { c: 1, a: 'x', h: 'y' }, { c: 1, a: [1, 2], h: [1, 2] },
    { c: 1, a: { t: [1.5, 2], n: null, i: null, s: 0 }, h: pos() }, { c: 1, a: { t: [-1, 2], n: null, i: null, s: 0 }, h: pos() },
    { c: 1, a: { t: [1, 2, 3], n: null, i: null, s: 0 }, h: pos() }, { c: 1, a: { t: [Number.MAX_SAFE_INTEGER + 2, 1], n: null, i: null, s: 0 }, h: pos() },
    { c: 1, a: { t: null, n: 'x'.repeat(41), i: null, s: 0 }, h: pos() }, { c: 1, a: { t: null, n: 5, i: null, s: 0 }, h: pos() },
    { c: 1, a: { t: null, n: null, i: null, s: 7 }, h: pos() }, { c: 1, a: { t: null, n: null, i: null, s: 0, extra: 1 }, h: pos() },
    { c: 1, a: { t: ['a', 'b'], n: null, i: null, s: 0 }, h: pos() },
  ];
  for (const b of bad) assert.equal(clean(b), null, JSON.stringify(b).slice(0, 80));
});
test('it does not pass for any other message, and no other message passes for it', () => {
  assert.equal(clean({ x: 1 }).t, 'x');
  assert.equal(clean({ u: 'AAAA' }).t, 'u');
  assert.equal(clean({ c: 1, u: 'AAAA' }), null);
  assert.equal(clean({ c: 1, a: pos(), h: pos(), l: 3 }), null, 'it carries no lineage: it points into the document as it is');
});
test('the page: sent at most 8 a second and on a beat, drawn in each person\'s colour, gone after 20 s, a switch, a jump', () => {
  const page = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
  const css = fs.readFileSync(path.join(src, 'documents.css'), 'utf8');
  const rich = fs.readFileSync(path.join(src, 'documents-lib-p-rich-editor.js'), 'utf8');
  assert.ok(page.includes('}, 125); }') && page.includes('const curBeat = setInterval') && page.includes('clearInterval(c.curTimer)'), '8 a second, a beat, and the timer cleared');
  assert.ok(page.includes('const CURSOR_FRESH = 20000;') && page.includes("c.cursors.delete(key)"), 'gone after 20 s or on leaving');
  assert.ok(page.includes('dlCoTintOf(key)') && !/host\.live\.tint/.test(page.slice(page.indexOf('function coCursorPaint'), page.indexOf('function coCursorPaintSoon'))), 'each person\'s own colour, by the page\'s own rule');
  assert.ok(page.includes("id: 'cursors', label: 'Show cursors'") && page.includes('CURSORS_KEY'), 'the Page menu\'s switch, this browser\'s choice');
  assert.ok(page.includes('coCursorGo(c, x.key)') && rich.includes('cursorReveal'), 'a click on a picture goes to the cursor');
  assert.ok(rich.includes('dlCursorUnpack(c.a)') && rich.includes('stopEvent: () => true') && rich.includes("'dl-cursor"), 'drawn as decorations, never as text of the document');
  assert.ok(css.includes('.dl-cursor-flag') && css.includes('.dl-cur-sel') && css.includes('.dl-tint-blue'), 'the caret, the name and the selection, from the theme tints');
});

if (fails.length) { console.log(fails.map((f) => `FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`documents cursors: ${passed} tests passed`);
