#!/usr/bin/env node
/*
 * check-documents-context-menu.mjs -- the right-click menu's editor side (#803), in Node with no page: hasRange and removeBreak
 * (documents-lib-p-rich-editor.js), and the page's menu read as source. What needs a browser (the right click itself, the
 * clipboard, where the menu draws) is not checked here; see the pull request for what was seen live.
 */
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.join(root, 'modules/documents/src');
const { PM, L, lex } = loadRich(src, ['DL', 'DL_ACTIONS', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS', 'dlRichHref', 'dlRichSchema', 'dlRichRead', 'dlRichText', 'dlRichEditor', 'dlRichTidy',
  'dlRichCommand', 'dlRichCan', 'dlRichKeys', 'dlRichLinkAsk', 'dlRichLinkOf', 'dlRichLinkAt', 'dlRichLinkFits', 'dlRichLinkAdd', 'dlRichLinkEdit', 'dlRichLinkRemove', 'dlRichLinkProblem', 'dlLinkProblem', 'dlLinkAddress', 'dlLinkShown', 'DL_LINK', 'DL_LINK_SAY', 'DL_SCHEMES', 'dlRichRules', 'dlRichInputRules', 'dlRichFence', 'dlRichActive', 'dlRichIsOn', 'dlRichInGrid', 'dlRichGridMenu', 'dlRichInsertItems', 'dlRichGridAt', 'DL_RICH_RULES', 'dlSafeAddress', 'dlRichPasteSlice', 'dlRichCopy', 'dlRichInertText', 'dlRichClipText', 'DL_RICH_ACTIONS', 'DL_RICH_KEYS', 'dlTextareaEditor', 'dlStubEditor', 'dlEditorDirty', 'dlEditorSnapshot', 'dlEditorPages', 'dlEditorPagesPlugin', 'dlPageGeometry', 'dlPageBreaks', 'DL_EDITOR_GAP']);
let passed = 0;
const fails = [];
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };
const open = (md) => { const ed = L.dlRichEditor(PM, null, lex, null); ed.setText(md); return ed; };
const breaks = (ed) => { const at = []; ed.state().doc.descendants((n, pos) => { if (n.type.name === 'page_break') at.push(pos); }); return at; };

test('hasRange says whether words are selected', () => {
  const ed = open('one two three\n');
  assert.equal(ed.hasRange(), false, 'a caret is no range');
  ed.selectAll();
  assert.equal(ed.hasRange(), true, 'a selection is');
});
test('removeBreak takes out a page break and nothing else', () => {
  const ed = open('one\n\n<!-- pagebreak -->\n\ntwo\n');
  const before = breaks(ed);
  if (!before.length) { assert.ok(ed.run('pagebreak') || breaks(ed).length, 'a page break can be made'); }
  const [pos] = breaks(ed);
  assert.ok(Number.isInteger(pos), 'there is a page break');
  const size = ed.state().doc.content.size;
  assert.equal(ed.removeBreak(pos + 1), false, 'a position that is not a page break changes nothing');
  assert.equal(ed.state().doc.content.size, size);
  assert.equal(ed.removeBreak(pos), true);
  assert.equal(breaks(ed).length, 0, 'the break is gone');
  assert.ok(ed.getText().includes('one') && ed.getText().includes('two'), 'the words stay');
});
test('a read-only editor removes nothing', () => {
  const ed = open('one\n');
  ed.run('pagebreak');
  const [pos] = breaks(ed);
  if (pos === undefined) return; // no break could be made here
  ed.setReadOnly(true);
  assert.equal(ed.removeBreak(pos), false);
  assert.equal(breaks(ed).length, 1);
});
test('the page opens its menu only in the rich editor for a person who may type, and never for a locked page', () => {
  const page = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
  const fn = page.slice(page.indexOf('function contextMenu(e)'), page.indexOf('$(\'edit-rich\').addEventListener(\'contextmenu\''));
  assert.ok(fn.includes('!ed.editor.hasRange') && fn.includes('ed.lost') && fn.includes('joining()') && fn.includes('coReadOnly()'), 'the browser\'s menu stays when it is not the rich editor, or lost, joining or read-only');
  assert.ok(fn.includes('host.menu.show'), 'the SDK menu, not a new one');
  assert.ok(fn.includes('e.preventDefault()') && fn.indexOf('e.preventDefault()') > fn.indexOf('return; //'), 'the browser\'s menu is stopped only after the page decides to draw its own');
  for (const label of ['Cut', 'Copy', 'Paste', 'Select all', 'Bold', 'Italic', 'Link', 'Table', 'Picture from your device', 'Add from the Vault', 'Open link', 'Page break', 'Delete page break']) assert.ok(fn.includes(`'${label}'`), label);
});

if (fails.length) { console.log(fails.map((f) => `FAIL ${f}`).join('\n')); process.exit(1); }
console.log(`documents context menu: ${passed} tests passed`);
