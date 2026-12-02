#!/usr/bin/env node
/*
 * check-documents-comments.mjs -- Documents' side of the comment column (plan-comments, host.ui.comments).
 *   - the place a comment points at (documents-lib-z-comments.js): found again by its words in any view, after edits, among repeats; at most 1 KB;
 *   - the rich editor's text model and marks (loadRich, no browser);
 *   - the page's wiring, read as source: the manifest, the adapter, the three views, the title bar toggle.
 * What needs a browser (how it looks, the column beside the page, a click on a mark) is checked live, not here.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
const page = read('documents.js');
const lib = new Function(`${read('documents-lib-z-comments.js')}\nreturn { DL_CMT, dlCmtIndex, dlCmtRangeOf, dlCmtMake, dlCmtLocate, dlCmtSegments, dlCmtPlace, dlCmtFlat, dlCmtOk };`)();
const { dlCmtIndex, dlCmtRangeOf, dlCmtMake, dlCmtLocate, dlCmtSegments, dlCmtPlace, dlCmtFlat, dlCmtOk } = lib;
let passed = 0;
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { console.log(`FAIL ${name}\n  ${err.message}`); process.exitCode = 1; } };
const bytes = (a) => new TextEncoder().encode(JSON.stringify(a)).length;
const anchorOf = (blocks, b0, i0, b1, i1, words) => { const ix = dlCmtIndex(blocks); return dlCmtMake(ix, dlCmtRangeOf(ix, b0, i0, b1, i1), words); };
const where = (blocks, a) => { const ix = dlCmtIndex(blocks); const r = dlCmtLocate(ix, a); return r && dlCmtSegments(ix, r).map((g) => blocks[g.b].slice(g.from, g.to)); };

test('a quote is found by its letters and digits, whatever marks the view has', () => {
  const read1 = ['The *quick* brown fox.', 'It jumps.'];
  const a = anchorOf(read1, 0, 4, 0, 17, 'quick brown');
  assert.ok(dlCmtOk(a) && a.h === 'quickbrown' && a.l === 10);
  assert.deepEqual(where(['The quick brown fox.', 'It jumps.'], a), ['quick brown']); // the rich editor: no stars
  assert.deepEqual(where(['The **quick** brown fox.'], a), ['quick** brown']); // the Markdown box: stars inside, the pieces are still the words
  assert.deepEqual(where(['THE QUICK, BROWN FOX'], a), ['QUICK, BROWN']);
});
test('a quote across blocks comes back as one piece for each block', () => {
  const blocks = ['First line here', 'Second line there', 'Third'];
  const a = anchorOf(blocks, 0, 6, 1, 6, 'line here Second');
  assert.deepEqual(where(blocks, a), ['line here', 'Second']);
});
test('repeats: the words around it pick the place', () => {
  const blocks = ['alpha beta gamma', 'delta beta epsilon', 'zeta beta eta'];
  const a = anchorOf(blocks, 1, 6, 1, 10, 'beta');
  const ix = dlCmtIndex(blocks);
  const r = dlCmtLocate(ix, a);
  assert.equal(dlCmtSegments(ix, r)[0].b, 1, 'the second block\'s beta');
  const moved = ['intro', ...blocks];
  const ix2 = dlCmtIndex(moved);
  assert.equal(dlCmtSegments(ix2, dlCmtLocate(ix2, a))[0].b, 2, 'still the one before delta, after an addition above');
});
test('an edit elsewhere keeps it; an edit of the quote loses it', () => {
  const blocks = ['one two three four', 'five six'];
  const a = anchorOf(blocks, 0, 4, 0, 13, 'two three');
  assert.ok(where(['ONE two three four and more', 'five six seven'], a));
  assert.equal(dlCmtLocate(dlCmtIndex(['one two tree four', 'five six']), a), null);
  assert.equal(dlCmtLocate(dlCmtIndex(['']), a), null);
});
test('a long quote is kept as its first and last words, and stays under 1 KB with its context', () => {
  const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
  const blocks = ['before the part', words, 'after the part'];
  const a = anchorOf(blocks, 1, 0, 1, words.length, words);
  assert.ok(a.t && a.l > 120 && a.q.length <= 200 && bytes(a) <= 900, `${bytes(a)} bytes`);
  const ix = dlCmtIndex(blocks);
  assert.deepEqual(dlCmtLocate(ix, a), { k0: dlCmtLocate(ix, a).k0, k1: dlCmtLocate(ix, a).k0 + a.l });
  assert.equal(dlCmtLocate(dlCmtIndex(['x', words.replace('word79', 'wordXX')]), a), null, 'the end of it changed');
});
test('a quote of any language and a huge one still fit', () => {
  const big = 'éè中文'.repeat(300);
  const a = anchorOf([big], 0, 0, 0, big.length, big);
  assert.ok(a && bytes(a) <= 900, `${a && bytes(a)} bytes`);
  assert.ok(dlCmtLocate(dlCmtIndex([big]), a));
});
test('nothing selected, or only marks, is no place', () => {
  const ix = dlCmtIndex(['a **', '  ']);
  assert.equal(dlCmtRangeOf(ix, 0, 2, 0, 4), null);
  assert.equal(dlCmtMake(ix, null, 'x'), null);
  assert.equal(dlCmtLocate(ix, { h: '' }), null);
  assert.equal(dlCmtLocate(ix, null), null);
});
test('place: the threads there, the ones gone, one that overlaps another left out where a view cannot draw both', () => {
  const blocks = ['alpha beta gamma delta'];
  const ix = dlCmtIndex(blocks);
  const mk = (i, j, w) => dlCmtMake(ix, dlCmtRangeOf(ix, 0, i, 0, j), w);
  const threads = [{ id: 't1', anchor: mk(0, 10, 'alpha beta'), count: 2 }, { id: 't2', anchor: mk(6, 16, 'beta gamma'), resolved: true }, { id: 't3', anchor: { h: 'nothere', l: 7, p: '', s: '' } }];
  const placed = dlCmtPlace(ix, threads, 't2');
  assert.deepEqual(placed.alive.map((t) => t.id), ['t1', 't2']);
  assert.deepEqual(placed.gone, ['t3']);
  assert.equal(placed.alive[1].current, true);
  assert.deepEqual(dlCmtFlat(placed.alive).map((t) => t.id), ['t1']);
});

test('the Yjs positions: kept when they fit, used first when the same words stand there, ignored when they do not', () => {
  const blocks = ['the same words here', 'the same words here', 'the same words here'];
  const ix = dlCmtIndex(blocks);
  const y = { a: { t: null, n: 'default', i: [1234567, 89], s: 0 }, h: { t: null, n: 'default', i: [1234567, 99], s: -1 } };
  const r2 = dlCmtRangeOf(ix, 1, 4, 1, 14);
  const a = dlCmtMake(ix, r2, 'same words', y);
  assert.deepEqual(a.y, y);
  assert.ok(bytes(a) <= 900);
  const where2 = dlCmtLocate(ix, a, r2);
  assert.deepEqual(where2, r2, 'the hint is the place');
  const first = dlCmtRangeOf(ix, 0, 4, 0, 14);
  assert.deepEqual(dlCmtLocate(ix, a, first), first, 'the same words stand there too, so the positions decide among identical places');
  assert.notDeepEqual(dlCmtLocate(ix, a, null), null, 'without a hint the words and what is around them still find a place');
  const wrong = dlCmtRangeOf(ix, 0, 0, 0, 3);
  assert.deepEqual(dlCmtLocate(ix, a, wrong), dlCmtLocate(ix, a, null), 'other words at the hint: ignored');
  assert.deepEqual(dlCmtLocate(ix, a, { k0: 9999, k1: 10009 }), dlCmtLocate(ix, a, null), 'outside the text: ignored');
});
test('a long quote with positions stays under 1 KB; a huge pair is dropped, never the words', () => {
  const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
  const ix = dlCmtIndex([words]);
  const r = dlCmtRangeOf(ix, 0, 0, 0, words.length);
  const y = { a: { t: null, n: 'default', i: [1, 2], s: 0 }, h: { t: null, n: 'default', i: [3, 4], s: -1 } };
  const a = dlCmtMake(ix, r, words, y);
  assert.ok(a.y && bytes(a) <= 900, `${bytes(a)} bytes`);
  const huge = { a: { n: 'x'.repeat(2000) }, h: { n: 'y' } };
  const b = dlCmtMake(ix, r, words, huge);
  assert.ok(b && !b.y && dlCmtOk(b) && bytes(b) <= 900, 'the words are kept');
  assert.deepEqual(dlCmtPlace(ix, [{ id: 't', anchor: a }], null, () => r).alive[0].range, r);
});
test('the editor and the page: positions made from the selection, resolved first, only in a shared rich editor', () => {
  const e = fs.readFileSync(path.join(src, 'documents-lib-p-rich-editor.js'), 'utf8');
  assert.ok(e.includes('commentY: (from, to)') && e.includes('commentYAt: (y)') && e.includes('const ys = shared && PM.ySyncPluginKey'), 'the editor gives and takes them, only when shared');
  assert.ok(page.includes('dlCmtMake(index, range, words, v.y ? v.y() : null)') && page.includes('commentHint(v, commentIndex(v))'), 'the page makes and uses them');
  assert.ok(page.includes("if (v.kind !== 'rich' || !a || !a.y"), 'other views ignore them');
});
// the rich editor's side: read as source (its model needs a ProseMirror view; checked live)
test('the rich editor: a model of its text, positions both ways, marks as decorations', () => {
  const e = fs.readFileSync(path.join(src, 'documents-lib-p-rich-editor.js'), 'utf8');
  for (const w of ['commentModel:', 'commentSel:', 'commentMark:', 'commentReveal:', "'data-thread'", 'dl-cmt']) assert.ok(e.includes(w), w);
});

test('the manifest asks for comments, and the page is the adapter', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'module.json'), 'utf8'));
  assert.equal(m.comments, true);
  assert.ok(m.scope.includes('space'));
  for (const w of ['host.ui.comments({', 'anchorAt: commentAnchorAt', 'mark: commentMarks', 'clear: commentUnmark', 'scrollTo: commentScrollTo', 'isAlive:']) assert.ok(page.includes(w), w);
  assert.ok(!/refind/.test(page.slice(page.indexOf('function commentsStart'), page.indexOf('function commentSoon'))), 'the words are found again by themselves; nothing is saved back');
});
test('all three views: the reading view, the rich editor and the Markdown box, and a locked document is not refused', () => {
  const v = page.slice(page.indexOf('function commentView'), page.indexOf('function commentAnchorAt'));
  for (const w of ["k === 'rich'", "k === 'text'", 'readBlocks()', 'ed.editor.commentModel()', 'selectionStart']) assert.ok(v.includes(w), w);
  const all = page.slice(page.indexOf('// ---- comments (plan-comments)'), page.indexOf('commentsStart();\n'));
  assert.ok(!/coReadOnly|locked|readOnly/.test(all.replace(/A comment is not an edit[^\n]*/, '')), 'no check of the lock or the write right: a comment is not an edit');
});
test('the title bar has a Comments toggle, pressed while the column is open', () => {
  assert.ok(page.includes("{ id: 'comments', title: 'Comments', icon: 'comments', on: commenter.isOpen() }"));
  assert.ok(page.includes("e.id === 'comments'") && page.includes('commenter.toggle(commentObject())'));
  assert.ok(page.includes("commenter.onToggle(() => { headerKey = ''; paintHeader(); })"));
});
test('the right-click menu has Comment: in the rich editor (off with nothing selected) and in the reading view with words selected', () => {
  assert.ok(page.includes("{ id: 'comment', label: 'Comment', icon: 'comments', ...(range ? {} : { disabled: true }), onClick: () => { if (live()) commentHere(); } }"), 'the editor\'s menu');
  const r = page.slice(page.indexOf("$('page').addEventListener('contextmenu'"), page.indexOf("$('page').addEventListener('contextmenu'") + 900);
  assert.ok(r.includes('!commenter || !commentsOk || ed || !openId') && r.includes('!v.sel()') && r.includes("id: 'comment'") && r.includes("id: 'copy'"), 'the reading view\'s menu, only with words selected; else the browser\'s');
  assert.ok(page.includes('commenter.open(commentObject());') && page.includes('commenter.add()'), 'the entry opens the column and starts a thread on the selection');
});
test('the marks are drawn only when what they come from changed (the reading view\'s selection is not lost)', () => {
  assert.ok(page.includes('if (sig && sig === commentDrawn) return;'));
});
test('colours come from the theme', () => {
  const css = read('documents.css');
  const block = css.slice(css.indexOf('/* comments (plan-comments)'), css.indexOf('.dl-cmt-under .dl-cmt'));
  assert.ok(block.includes('var(--accent)') && block.includes('var(--text-muted)') && !/#[0-9a-f]{3,6}\b|rgb\(/i.test(block));
});
console.log(`documents comments: ${passed} tests passed`);
