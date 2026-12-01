#!/usr/bin/env node
/*
 * check-documents-find.mjs -- the module's side of core's find bar (#1355), in Node with no page: the matches in a rich document
 * (dlRichFindIn, the editor's findAll), in a list of strings (dlFindInStrings), the replace in the rich editor, and the page's adapter read
 * as source. `ranges` here is a stand-in for host.util.text.ranges (the words together as typed, any case, any white space between). What needs a
 * browser (the marks, the scroll, the bar, the Markdown box's selection) is checked live, not here.
 */
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.join(root, 'modules/documents/src');
const names = ['DL', 'DL_ACTIONS', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS', 'dlRichHref', 'dlRichSchema', 'dlRichRead', 'dlRichText', 'dlRichEditor', 'dlRichTidy',
  'dlRichCommand', 'dlRichCan', 'dlRichKeys', 'dlRichLinkAsk', 'dlRichLinkOf', 'dlRichLinkAt', 'dlRichLinkFits', 'dlRichLinkAdd', 'dlRichLinkEdit', 'dlRichLinkRemove', 'dlRichLinkProblem', 'dlLinkProblem', 'dlLinkAddress', 'dlLinkShown', 'DL_LINK', 'DL_LINK_SAY', 'DL_SCHEMES', 'dlRichRules', 'dlRichInputRules', 'dlRichFence', 'dlRichActive', 'dlRichIsOn', 'dlRichInGrid', 'dlRichGridMenu', 'dlRichInsertItems', 'dlRichGridAt', 'DL_RICH_RULES', 'dlSafeAddress', 'dlRichPasteSlice', 'dlRichCopy', 'dlRichInertText', 'dlRichClipText', 'DL_RICH_ACTIONS', 'DL_RICH_KEYS', 'dlTextareaEditor', 'dlStubEditor', 'dlEditorDirty', 'dlEditorSnapshot', 'dlEditorPages', 'dlEditorPagesPlugin', 'dlPageGeometry', 'dlPageBreaks', 'DL_EDITOR_GAP'].concat(['dlFindInStrings', 'dlRichFindIn', 'dlRichFindText']);
const { PM, L, lex } = loadRich(src, names);
let passed = 0;
const fails = [];
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ranges = (query, text, o) => {
  const words = String(query).trim().split(/\s+/).filter(Boolean).map(esc);
  if (!words.length) return [];
  const re = new RegExp(words.join('\\s+'), 'gi');
  const out = [];
  for (const m of text.matchAll(re)) { out.push({ start: m.index, end: m.index + m[0].length }); if (out.length >= ((o && o.limit) || 1e9)) break; }
  return out;
};
const open = (md) => { const ed = L.dlRichEditor(PM, null, lex, null); ed.setText(md); return ed; };

test('a phrase is found in each block, in order, as document positions', () => {
  const ed = open('Red fish and blue fish\n\nOne fish\n');
  const list = ed.findAll('fish', ranges, 100);
  assert.equal(list.length, 3);
  const text = (m) => ed.state().doc.textBetween(m.from, m.to);
  assert.deepEqual(list.map(text), ['fish', 'fish', 'fish']);
  assert.ok(list[0].from < list[1].from && list[1].from < list[2].from, 'reading order');
});
test('a match runs through bold and italic in one block', () => {
  const ed = open('A **bold** word and *more* here\n');
  const [m] = ed.findAll('bold word', ranges, 10);
  assert.ok(m, 'found across the bold');
  assert.equal(ed.state().doc.textBetween(m.from, m.to), 'bold word');
});
test('an empty or blank query finds nothing, and the limit holds', () => {
  const ed = open('a a a a a\n');
  assert.deepEqual(ed.findAll('', ranges, 10), []);
  assert.deepEqual(ed.findAll('   ', ranges, 10), []);
  assert.equal(ed.findAll('a', ranges, 3).length, 3);
});
test('replace puts the words in place of one match and leaves the rest', () => {
  const ed = open('one two one\n');
  const list = ed.findAll('one', ranges, 10);
  assert.equal(ed.findReplace(list[0], 'ONE'), true);
  assert.ok(ed.getText().startsWith('ONE two one'), ed.getText());
});
test('replace all changes every match, the last first, and says how many', () => {
  const ed = open('cat dog cat\n\nCat bird\n');
  const list = ed.findAll('cat', ranges, 10);
  assert.equal(list.length, 3);
  assert.equal(ed.findReplaceAll(list, 'fox'), 3);
  assert.ok(!/cat/i.test(ed.getText()), ed.getText());
  assert.equal((ed.getText().match(/fox/g) || []).length, 3);
});
test('a replacement is one line with no control characters; an empty one deletes', () => {
  assert.equal(L.dlRichFindText('a\nb\u0000c'), 'a b c');
  const ed = open('keep drop keep\n');
  const [m] = ed.findAll('drop', ranges, 10);
  assert.equal(ed.findReplace(m, ''), true);
  assert.ok(!ed.getText().includes('drop'));
});
test('a read-only editor replaces nothing', () => {
  const ed = open('one two\n');
  const list = ed.findAll('one', ranges, 10);
  ed.setReadOnly(true);
  assert.equal(ed.findReplace(list[0], 'x'), false);
  assert.equal(ed.findReplaceAll(list, 'x'), 0);
  assert.ok(ed.getText().startsWith('one two'));
});
test('findNear is the first match at or after the caret', () => {
  const ed = open('x one\n\ny one\n');
  const list = ed.findAll('one', ranges, 10);
  assert.equal(ed.findNear(list), 0, 'the caret is at the start');
});
test('strings: each block on its own, with its index, bounded', () => {
  const r = L.dlFindInStrings(['alpha beta', 'beta', 'gamma'], 'beta', ranges, 10);
  assert.deepEqual(r, [{ b: 0, start: 6, end: 10 }, { b: 1, start: 0, end: 4 }]);
  assert.equal(L.dlFindInStrings(['aaaa', 'aa'], 'a', ranges, 3).length, 3);
  assert.deepEqual(L.dlFindInStrings(['x'], '  ', ranges, 3), []);
});
test('the page: one adapter for the reading view, the rich editor and the Markdown box, a Find icon in the title bar, core\'s matcher', () => {
  const page = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
  assert.ok(page.includes('host.ui.findBar(findAdapter)'), 'core\'s find bar, not a bar of our own');
  assert.ok((page.match(/host\.util\.text\.ranges/g) || []).length >= 3, 'matching through host.util.text.ranges in each view');
  for (const k of ["k === 'rich'", "k === 'text'", "k === 'read'"]) assert.ok(page.includes(k), k);
  assert.ok(page.includes("{ id: 'find', title: 'Find in this document', icon: 'magnifying-glass', on: finder.isOpen() }") && page.includes("e.id === 'find'") && page.includes('finder.toggle()') && page.includes('finder.onToggle(() => paintHeader())'), 'the title bar icon is a toggle: pressed while the bar is open, a click opens or closes it');
  assert.ok(page.includes('canReplace: () => findCan()'), 'no Replace in the reading view');
  assert.ok(/function findCan|const findCan/.test(page) && page.includes("(k === 'rich' && !(ed.co && coReadOnly()))"), 'nor on a locked shared page');
});

if (fails.length) { console.log(fails.map((f) => `FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`documents find: ${passed} tests passed`);
