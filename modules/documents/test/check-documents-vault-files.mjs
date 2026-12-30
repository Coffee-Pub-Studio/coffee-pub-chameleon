#!/usr/bin/env node
/*
 * check-documents-vault-files.mjs -- a file of the Vault in a document, one way for the button and the drop (plan-vault-drop.md, step 3;
 * plan-documents-pictures.md). In Node with no page; what the page does with the browser is read as source.
 *
 * 1. THE PLAN. What host.files.take answers becomes what goes in: a picture as a picture, any other file as a link line named by its file name,
 *    once each; files already in the text count once; the cap counts pictures and link lines together and says how many were left out.
 * 2. THE LINK LINE. [name](object:<module>:file:<id>) is read as an object chip and written back as it was; the editors put link lines in beside
 *    pictures as one change (a space between two in a row, a paragraph after a code block); the Markdown box writes them as text.
 * 3. THE LINKS. dlFileIds holds the files a text holds as pictures or as link lines, once each (what syncFileLinks links).
 * 4. THE WORDS. A removed, missing or hidden file reads as the shared file chip reads it and is not a link.
 * 5. THE PAGE (source read). The button and the drop both call host.files.take and nothing of Documents' own picks, resolves or filters a file;
 *    a drop that is not a file, or lands where nothing may be typed, is left alone.
 *
 * Usage: node modules/documents/test/check-documents-vault-files.mjs [path to the src folder]. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(root, 'modules/documents/src'));
const { PM, L, lex } = loadRich(src, ['DL', 'DL_FILES_MOST', 'dlFileIds', 'dlFilesPlan', 'dlFileLineWords', 'dlPictureText', 'dlRichSchema', 'dlRichEditor', 'dlRichRead', 'dlDescribe', 'dlBuild', 'dlExportMarkdown', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS']);
const N = L.dlRichSchema(PM).nodes;

let passed = 0;
const fails = [];
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };
const open = (md) => { const ed = L.dlRichEditor(PM, null, lex, null); ed.setText(md); return ed; };
const put = (ed, pos) => { const st = ed.state(); ed.dispatch(st.tr.setSelection(PM.Selection.near(st.doc.resolve(pos)))); };
const file = (id, name, group = 'document') => ({ pointer: { module: 'vault', kind: 'file', id, scope: 'space', space: 's' }, name, group, type: 'x', size: 1 });
const ids = (n) => Array.from({ length: n }, (_, i) => `vault:file:f${i}`);

// ---- 1. the plan ----
test('a picture goes in as a picture (its name without the ending), any other file as a link line (its whole name)', () => {
  const { take, over } = L.dlFilesPlan([file('a', 'Harbour map.png', 'image'), file('b', 'Handout.pdf'), file('c', 'notes')], []);
  assert.deepEqual(take.map((x) => [x.id, x.link, x.alt]), [['vault:file:a', false, 'Harbour map'], ['vault:file:b', true, 'Handout.pdf'], ['vault:file:c', true, 'notes']]);
  assert.equal(over, 0);
  assert.deepEqual(take[1].pointer, { module: 'vault', kind: 'file', id: 'b', scope: 'space', space: 's' }, 'the pointer is kept for the link');
});
test('the same file twice is one; nothing answered is nothing to add', () => {
  assert.equal(L.dlFilesPlan([file('a', 'a.pdf'), file('a', 'a.pdf')], []).take.length, 1);
  assert.deepEqual(L.dlFilesPlan([], []), { take: [], over: 0 });
  assert.deepEqual(L.dlFilesPlan(null, null), { take: [], over: 0 });
});
test('the cap counts the files the text holds, pictures and link lines together; a file already in the text costs nothing', () => {
  assert.equal(L.DL_FILES_MOST, 250);
  const most = L.DL_FILES_MOST;
  const got = [file('n1', 'a.pdf'), file('n2', 'b.pdf'), file('n3', 'c.pdf')];
  const full = L.dlFilesPlan(got, ids(most - 1));
  assert.deepEqual([full.take.length, full.over], [1, 2]);
  assert.deepEqual(L.dlFilesPlan(got, ids(most)), { take: [], over: 3 });
  const again = L.dlFilesPlan([file('f3', 'x.pdf')], ids(most));
  assert.deepEqual([again.take.length, again.over], [1, 0], 'a file already held is not a new one');
});

// ---- 3. the links ----
test('dlFileIds: pictures and link lines, once each, in order; an upload and a plain link are not files', () => {
  const text = `![a](object:vault:file:p1) and [the pdf](object:vault:file:l1) ![b](upload:${'a'.repeat(24)}) [site](https://example.com) [the pdf again](object:vault:file:l1) [map](object:maps:place:x) ![p](object:vault:file:p1 "50%")\n`;
  assert.deepEqual(L.dlFileIds(text), ['vault:file:p1', 'vault:file:l1']);
  assert.deepEqual(L.dlFileIds(''), []);
  assert.deepEqual(L.dlFileIds(null), []);
});

// ---- 2. the link line ----
test('a link line is read as an object chip and written back as it was', () => {
  const md = 'See [Handout \\[v2\\].pdf](object:vault:file:abc_DEF-1) now.\n';
  const doc = L.dlRichRead(PM, md, lex).doc;
  let chip = null;
  doc.descendants((n) => { if (n.type === N.object) chip = n; });
  assert.ok(chip, 'a chip');
  assert.deepEqual([chip.attrs.module, chip.attrs.kind, chip.attrs.id, chip.attrs.label], ['vault', 'file', 'abc_DEF-1', 'Handout [v2].pdf']);
  assert.equal(open(md).getText(), md);
});
test('insertFiles: a link line at the caret, one change, exact text, one undo', () => {
  const ed = open('Hello world\n');
  put(ed, 7);
  const before = ed.state().doc;
  assert.equal(ed.insertFiles([{ id: 'vault:file:b', alt: 'Handout.pdf', link: true }]), true);
  assert.equal(ed.getText(), 'Hello [Handout.pdf](object:vault:file:b) world\n', 'a space after it where the words run on');
  if (PM.undo) { PM.undo(ed.state(), ed.dispatch); assert.ok(ed.state().doc.eq(before), 'one undo takes it out'); }
});
test('insertFiles: a picture and link lines together, a space between two link lines, all as one change', () => {
  const ed = open('Hello\n');
  put(ed, 6);
  const before = ed.state().doc;
  assert.equal(ed.insertFiles([{ id: 'vault:file:a', alt: 'Map' }, { id: 'vault:file:b', alt: 'One.pdf', link: true }, { id: 'vault:file:c', alt: 'Two.pdf', link: true }]), true);
  assert.equal(ed.getText(), 'Hello![Map](object:vault:file:a) [One.pdf](object:vault:file:b) [Two.pdf](object:vault:file:c)\n', 'a space between two link lines, and after the picture when a line follows it');
  if (PM.undo) { PM.undo(ed.state(), ed.dispatch); assert.ok(ed.state().doc.eq(before), 'one undo takes all out'); }
});
test('insertFiles: at a place given (where it was dropped), in a list row, after a code block', () => {
  const ed = open('one two\n');
  assert.equal(ed.insertFiles([{ id: 'vault:file:b', alt: 'X.pdf', link: true }], 4), true);
  assert.equal(ed.getText(), 'one [X.pdf](object:vault:file:b) two\n');
  const list = open('- one\n- two\n');
  let at = -1;
  list.state().doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text.includes('one')) at = pos + 3; });
  assert.equal(list.insertFiles([{ id: 'vault:file:b', alt: 'X.pdf', link: true }], at), true);
  assert.equal(list.getText(), '- one [X.pdf](object:vault:file:b)\n- two\n');
  const code = open('```\ncode\n```\n');
  assert.equal(code.insertFiles([{ id: 'vault:file:b', alt: 'X.pdf', link: true }], 3), true);
  assert.equal(code.getText(), '```\ncode\n```\n\n[X.pdf](object:vault:file:b)\n');
});
test('insertFiles: a read-only editor, an empty list and a text over the cap take nothing', () => {
  const ed = open('x\n');
  ed.setReadOnly(true);
  assert.equal(ed.insertFiles([{ id: 'vault:file:b', alt: 'X.pdf', link: true }]), false);
  ed.setReadOnly(false);
  assert.equal(ed.insertFiles([]), false);
  let told = 0;
  const small = L.dlRichEditor(PM, null, lex, null, { sizeMax: 12, onTooBig: () => { told += 1; } });
  small.setText('Hello world\n');
  assert.equal(small.insertFiles([{ id: 'vault:file:b', alt: 'X.pdf', link: true }]), false);
  assert.equal(told, 1);
  assert.equal(small.getText(), 'Hello world\n');
});
test('insertFiles: a label with brackets or a pipe reads back the same', () => {
  const ed = open('a\n');
  put(ed, 2);
  ed.insertFiles([{ id: 'vault:file:b', alt: 'Plan [final] | v2.pdf', link: true }]);
  const again = open(ed.getText());
  assert.equal(again.getText(), ed.getText());
  let label = '';
  again.state().doc.descendants((n) => { if (n.type === N.object) label = n.attrs.label; });
  assert.equal(label, 'Plan [final] | v2.pdf');
});
test('the Markdown box: a link line is set apart as a picture is, with no bang', () => {
  assert.equal(L.dlPictureText([{ id: 'vault:file:b', alt: 'X.pdf', link: true }], '', ''), '[X.pdf](object:vault:file:b)');
  assert.equal(L.dlPictureText([{ id: 'vault:file:a', alt: 'Map' }, { id: 'vault:file:b', alt: 'X.pdf', link: true }], 'words', ''), '\n\n![Map](object:vault:file:a)\n\n[X.pdf](object:vault:file:b)');
});
test('the reading view hands a link line to the page (to name it and open it); the download keeps its name only', () => {
  const seen = [];
  const el = () => { const n = { attrs: {}, kids: [], className: '', _t: '', setAttribute: (k, v) => { n.attrs[k] = String(v); }, appendChild: (c) => { n.kids.push(c); return c; }, classList: { add() {} } }; Object.defineProperty(n, 'textContent', { get: () => n._t, set: (v) => { n._t = String(v); } }); return n; };
  const d = { createElement: el, createTextNode: (v) => ({ textContent: v, kids: [] }) };
  L.dlBuild(L.dlDescribe('A [Handout.pdf](object:vault:file:b) b\n', lex), d, { object: (e, ref) => seen.push(ref) });
  assert.deepEqual(seen, [{ module: 'vault', kind: 'file', id: 'b', label: 'Handout.pdf' }]);
  assert.equal(L.dlExportMarkdown('A [Handout.pdf](object:vault:file:b) b\n'), 'A Handout.pdf b\n');
});

// ---- 4. the words ----
test('a removed, missing or hidden file reads as the shared chip reads it; a file that is there shows its name', () => {
  assert.deepEqual(L.dlFileLineWords({ state: 'removed' }, 'Old.pdf'), { state: 'removed', text: 'File removed' });
  assert.deepEqual(L.dlFileLineWords({ state: 'missing', name: 'Old.pdf' }, 'Old.pdf'), { state: 'missing', text: 'File missing' });
  assert.deepEqual(L.dlFileLineWords({ state: 'hidden' }, 'Old.pdf'), { state: 'hidden', text: 'Not available to you' });
  assert.deepEqual(L.dlFileLineWords({ state: 'whatever' }, 'x'), { state: 'hidden', text: 'Not available to you' });
  assert.deepEqual(L.dlFileLineWords(null, 'x'), { state: 'hidden', text: 'Not available to you' }, 'no answer is not available');
  assert.deepEqual(L.dlFileLineWords({ name: 'Renamed.pdf', size: 3 }, 'Old.pdf'), { state: 'ok', text: 'Renamed.pdf' }, 'a rename follows');
  assert.deepEqual(L.dlFileLineWords({ size: 3 }, 'Kept.pdf'), { state: 'ok', text: 'Kept.pdf' });
});

// ---- 5. the page (source read) ----
const page = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
const between = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a)));
test('the button and the drop are one call: host.files.take; Documents picks, resolves and filters nothing of its own', () => {
  const add = between('async function addFromVault', '// A link line draws as');
  assert.ok(/host\.files\.take\(null, dropped \? \{ dropped \} : \{ multiple: true, title: 'Add from the Vault' \}\)/.test(add), 'take with the drop, or with nothing to open the picker');
  assert.ok(!/host\.files\.(pick|resolve)\b/.test(add) && !add.includes('.group ===') && !page.includes('pickVaultPictures'), 'no copy of pick, resolve or the kind filter');
  assert.ok(page.includes("label: 'Add from the Vault'") && page.includes('onClick: () => addFromVault()'), 'the Insert menu entry calls it with nothing dropped');
  assert.ok(add.includes('host.files.link(host.objects.make(\'document\', mine.id)'), 'the files are linked to the document before they go in');
});
test('the drop: only a file, only over the text, only for a person who may type', () => {
  const drop = between('if (host.objects && host.objects.dropTarget && host.files && host.files.take) {', '  let pictureInput = null;');
  assert.ok(drop.includes('host.files.isFile(ref)'), 'a pointer that is not a file is left alone');
  assert.ok(drop.includes('canEdit && ed && !ed.lost && !joining()') && drop.includes('coReadOnly()'), 'not when it is read only, locked or joining');
  assert.ok(drop.includes("closest('#edit-rich, #edit-text')"), 'only over the editor');
  assert.ok(/if \(!ref \|\| !host\.files\.isFile\(ref\) \|\| !editing\(\) \|\| !boxAt\(pt\)\) return;/.test(drop), 'every refusal returns before anything is asked');
  assert.ok(drop.includes('addFromVault(dragged,'), 'the same function as the button, with what was dropped');
  assert.ok(drop.includes('host.rootElement.getBoundingClientRect()'), 'the point is the module\'s own, as the other drop targets use it');
});
test('syncFileLinks counts link lines too, and the cap is the one constant', () => {
  const fn = between('async function syncFileLinks', 'let fileLinkTimer');
  assert.ok(fn.includes('dlFileIds(text).slice(0, DL_FILES_MOST)'));
  assert.ok(!page.includes('dlFilePictureIds') && !page.includes('DL_FILE_PICTURES_MOST'));
});
test('a link line is drawn in the reading view, the printout and the editor, and opens only when it is there', () => {
  assert.equal((page.match(/\{ picture: drawPicture, object: drawFileLineRead \}/g) || []).length, 2, 'the reading view and the printout');
  assert.ok(page.includes('fileLine: drawFileLineEdit'), 'the editor');
  assert.ok(page.includes("if (!e || e.getAttribute('data-state') !== 'ok') return;"), 'a gone file is not opened');
  assert.ok(page.includes('host.files.open(filePointer('), 'the shared window opens it');
  assert.ok(page.includes("host.on('library', repaintFileLines)"), 'a rename or a removal is drawn again');
});

if (fails.length) {
  console.error(`documents vault files: ${fails.length} failed, ${passed} passed`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`documents vault files: ${passed} tests passed`);
