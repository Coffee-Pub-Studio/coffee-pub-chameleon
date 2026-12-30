#!/usr/bin/env node
/*
 * check-documents-agent-file.mjs -- the action `documents:addFile`: an agent puts a file of the Vault in a document (plan-agent-vault.md, step 2),
 * as a person's drop does (plan-vault-drop.md): a picture as ![words](object:vault:file:<id>), any other file as the link line
 * [name](object:vault:file:<id>), at the end or at the end of a section, and the document links the file. Run through the server's runner and the
 * SDK's page adapter (tools/module-actions-harness.mjs), expecting the same answer.
 *
 * 1. THE MANIFEST. The action is declared, takes a Vault file pointer, and is a write the chat is not offered; the module consumes `vault:file`.
 * 2. THE TEXT. A picture, a PDF, the same text a drop stores (dlFileMarkdown), at the end and under a heading; a name the Markdown would break.
 * 3. THE LINK. One `links` effect, from the document to the file, so "where it is used" is true; nothing of the file's bytes is written.
 * 4. THE REFUSALS. Another space's file, a person's file, a pointer that is not a Vault file, a file that is gone or hidden, the 250 files a document
 *    holds, a heading that is not there, a locked document, a document too long: each one plain sentence, nothing written.
 * 5. THE CAPS. The words are cut at 200 characters; the 150,000-character document cap and the 8,000-character text cap of appendText still stand.
 * 6. AN OPEN DOCUMENT. It is handed over as an appendText of the same line (the page applies it), and the file is still linked.
 *
 * Usage: node modules/documents/test/check-documents-agent-file.mjs. Exits 1 on any failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { both, onRunner, library } from '../../../tools/module-actions-harness.mjs';
import { loadRich } from './support/rich-corpus.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const NOW = Date.now();
const L = new Function(`${library('documents').js}\nreturn { DL, dlSplit, dlPlanChunks, dlFileIds, dlFilesPlan, dlFileMarkdown, DL_FILES_MOST };`)();
const iso = (ms) => new Date(ms).toISOString();
const SPACE = { id: 's1', name: 'Lisbon 2027' };
const ref = (id) => ({ module: 'documents', kind: 'document', id, scope: 'space', space: 's1' });
const file = (id, space = 's1', scope = 'space') => ({ module: 'vault', kind: 'file', id, scope, ...(scope === 'space' ? { space } : {}) });
const key = (r) => [r.module, r.kind, r.id, r.scope, r.space || ''].join('|');

function stored(id, title, text, extra = {}) {
  const split = L.dlSplit(text);
  assert.ok(split.ok, 'the fixture fits');
  const plan = L.dlPlanChunks([], split.chunks, (() => { let i = 0; return () => `c${String(++i).padStart(7, '0')}`; })());
  const rows = {};
  for (const c of plan) rows[`text:${id}:${c.id}`] = { id: c.id, doc: id, text: c.text };
  rows[`doc:${id}`] = {
    id, type: 'doc', title, rev: 3, chunks: plan.map((c) => c.id), size: text.length, excerpt: 'x', paper: 'light-white', margins: '1 1 1 1', font: 'sans', layout: 'fluid', pageSize: 'letter', pageNumbers: false, textSize: 14,
    by: 'ann', at: iso(NOW - 86400000), editedBy: 'ann', editedByName: 'Ann', editedAt: iso(NOW - 3600000), ...extra,
  };
  return rows;
}
const TEXT = '# Plan\n\nIntro words.\n\n## Day one\n\nWalk to the castle.\n\n## Day two\n\nTake the tram.\n\n# Notes\n\nBring a hat.\n';
const DOC = (text = TEXT, extra = {}) => stored('doc00001', 'Trip plan', text, extra);
// A world where the Vault says what it says about these files: { id: name } seen, or an error for one. A file may be { name, group }, as the
// Vault's fact says it ('image', 'audio', 'video' or 'document'); a bare name is a fact with no group.
const world = (rows, files = {}, errors = {}) => ({
  space: SPACE,
  rows,
  summaries: [
    ...Object.entries(files).map(([id, f]) => ({ ref: file(id), title: typeof f === 'string' ? f : f.name, kind: 'file', ...(typeof f === 'string' || !f.group ? {} : { group: f.group }) })),
    ...Object.entries(errors).map(([id, error]) => ({ ref: file(id), error })),
  ],
});
const run = (input, w, o = {}) => both('documents', 'addFile', { document: ref('doc00001'), ...input }, w, { name: 'Documents', kinds: ['document'], now: NOW, carrier: 'server', ...o });
const textOf = (r, rows) => {
  const rec = r.writes.find((x) => x.key === 'doc:doc00001').value;
  return rec.chunks.map((cid) => { const w = r.writes.find((x) => x.key === `text:doc00001:${cid}`); return (w ? w.value : rows[`text:doc00001:${cid}`]).text; }).join('');
};
// What the runner and the page adapter both hand on: { op, from, to } for each link change.
const linksOf = (r) => (r.effects ? r.effects.links : r.links) || [];
// One refusal, the same both ways, nothing written.
async function refused(input, w, words, o) {
  const r = await run(input, w, o);
  assert.equal(r.runner.refused, words, 'the runner says it');
  assert.equal(r.page.refused, words, 'the page says it');
  assert.ok(!(r.runner.writes || []).length && !(r.page.writes || []).length, 'nothing is written');
}

await test('the manifest: addFile is declared, takes a Vault file and a document, is a write the chat is not offered; the module consumes vault:file', () => {
  const a = manifest.actions.provides.find((x) => x.name === 'addFile');
  assert.ok(a, 'declared');
  assert.equal(a.effect, 'write');
  assert.equal(a.aiChat, false);
  assert.deepEqual(a.input, { document: 'ref:documents:document', file: 'ref:vault:file', after: 'string?', alt: 'string?' });
  assert.match(a.description, /^[^.!?]+\.$/);
  for (const h of Object.values(a.inputHints)) assert.ok(h.length <= 200);
  assert.deepEqual(manifest.refs.consumes, ['vault:file']);
  assert.match(library('documents').js, /\n    addFile\(input, ctx\)/, 'the server runner has the handler');
});

await test('a picture goes in as a picture at the end, exactly the text a person\'s drop stores; the file is linked, nothing is copied', async () => {
  const rows = DOC();
  const r = await run({ file: file('abc_DEF-1') }, world(rows, { 'abc_DEF-1': 'Harbour map.png' }));
  assert.ok(!r.runner.refused && !r.page.refused, r.runner.refused || r.page.refused);
  const want = `${TEXT}\n![Harbour map](object:vault:file:abc_DEF-1)\n`;
  assert.equal(textOf(r.runner, rows), want);
  assert.equal(textOf(r.page, rows), want, 'the page adapter writes the same');
  // The very text the drop stores: dlFilesPlan -> dlFileMarkdown, as the page's insertFiles and the Markdown box write it.
  const take = L.dlFilesPlan([{ pointer: { module: 'vault', kind: 'file', id: 'abc_DEF-1', scope: 'space', space: 's1' }, name: 'Harbour map.png', group: 'image' }], []).take[0];
  assert.equal(L.dlFileMarkdown(take), '![Harbour map](object:vault:file:abc_DEF-1)');
  assert.deepEqual(r.runner.writes.map((w) => w.key).filter((k) => !/^(doc|text):doc00001/.test(k)), [], 'only the document is written: no copy of the file');
  assert.equal(r.runner.writes[r.runner.writes.length - 1].key, 'doc:doc00001', 'the record last');
  assert.deepEqual(linksOf(r.runner), [{ op: 'add', from: ref('doc00001'), to: { module: 'vault', kind: 'file', id: 'abc_DEF-1', scope: 'space', space: 's1' } }]);
  assert.deepEqual(linksOf(r.page), linksOf(r.runner), 'the same link on the page');
  assert.equal(r.runner.data.note, 'Added the picture "Harbour map" at the end of the document.');
  assert.equal(r.runner.ref.id, 'doc00001');
  assert.equal(r.runner.writes.find((w) => w.key === 'doc:doc00001').value.editedByName, 'Claude (agent)');
});

await test('any other file goes in as a link line named by its file name, at the end of a section when `after` says; `alt` names it', async () => {
  const rows = DOC();
  const w = world(rows, { p1: 'Handout [v2].pdf' });
  const end = await run({ file: file('p1') }, w);
  assert.equal(textOf(end.runner, rows), `${TEXT}\n[Handout \\[v2\\].pdf](object:vault:file:p1)\n`);
  assert.deepEqual(L.dlFileIds(textOf(end.runner, rows)), ['vault:file:p1'], 'what the document links is read back from the text');
  assert.equal(end.runner.data.note, 'Added the file "Handout [v2].pdf" at the end of the document.');
  const under = await run({ file: file('p1'), after: 'Day one' }, w);
  assert.equal(textOf(under.runner, rows), TEXT.replace('Walk to the castle.\n', 'Walk to the castle.\n\n[Handout \\[v2\\].pdf](object:vault:file:p1)\n'));
  assert.equal(textOf(under.page, rows), textOf(under.runner, rows));
  assert.equal(under.runner.data.note, 'Added the file "Handout [v2].pdf" at the end of "Day one".');
  const named = await run({ file: file('p1'), alt: '  The   handout ' }, w);
  assert.match(textOf(named.runner, rows), /\n\[The handout\]\(object:vault:file:p1\)\n$/);
  const pic = await run({ file: file('i1'), alt: 'The harbour at dusk' }, world(rows, { i1: 'IMG_0042.JPG' }));
  assert.match(textOf(pic.runner, rows), /\n!\[The harbour at dusk\]\(object:vault:file:i1\)\n$/);
  const noEnding = await run({ file: file('x1') }, world(rows, { x1: 'chart' }));
  assert.match(textOf(noEnding.runner, rows), /\n\[chart\]\(object:vault:file:x1\)\n$/, 'a name with no picture ending is a link line, never a broken picture');
});

await test('the Vault\'s group tells a picture: one with no ending in its name is a picture, a PDF named like a picture is not; no group falls back to the ending', async () => {
  const rows = DOC();
  const noEnding = await run({ file: file('x1') }, world(rows, { x1: { name: 'chart', group: 'image' } }));
  assert.ok(!noEnding.runner.refused && !noEnding.page.refused, noEnding.runner.refused || noEnding.page.refused);
  assert.equal(textOf(noEnding.runner, rows), `${TEXT}\n![chart](object:vault:file:x1)\n`, 'group image: a picture, whatever the name');
  assert.equal(textOf(noEnding.page, rows), textOf(noEnding.runner, rows), 'the page adapter agrees');
  assert.equal(noEnding.runner.data.note, 'Added the picture "chart" at the end of the document.');
  const pdf = await run({ file: file('x2') }, world(rows, { x2: { name: 'scan.png', group: 'document' } }));
  assert.equal(textOf(pdf.runner, rows), `${TEXT}\n[scan.png](object:vault:file:x2)\n`, 'group document: a link line, whatever the name says');
  const audio = await run({ file: file('x3') }, world(rows, { x3: { name: 'song', group: 'audio' } }));
  assert.equal(textOf(audio.runner, rows), `${TEXT}\n[song](object:vault:file:x3)\n`);
  const noGroup = await run({ file: file('x4') }, world(rows, { x4: 'Harbour.webp' }));
  assert.equal(textOf(noGroup.runner, rows), `${TEXT}\n![Harbour](object:vault:file:x4)\n`, 'no group: the name\'s ending, as before');
});

await test('a file already in the text goes in again without counting twice; the same file is linked once', async () => {
  const rows = DOC(`${TEXT}\n![Map](object:vault:file:abc)\n`);
  const r = await run({ file: file('abc') }, world(rows, { abc: 'Map.png' }));
  assert.ok(!r.runner.refused, r.runner.refused);
  assert.equal(L.dlFileIds(textOf(r.runner, rows)).length, 1);
  assert.equal(linksOf(r.runner).length, 1);
});

await test('refused in one plain sentence, nothing written: another space\'s file, a person\'s file, not a Vault file, gone, hidden, no pointer', async () => {
  const rows = DOC();
  const w = world(rows, { f1: 'Map.png' });
  await refused({ file: file('f1', 's2') }, w, "That file is not in this space's Vault.");
  await refused({ file: file('f1', 's1', 'person') }, w, "That file is not in this space's Vault.");
  await refused({ file: file('f1', 'other-space') }, w, "That file is not in this space's Vault.");
  await refused({ file: { module: 'maps', kind: 'place', id: 'f1', scope: 'space', space: 's1' } }, w, 'Point at a file in the Vault.');
  await refused({ file: { module: 'vault', kind: 'folder', id: 'f1', scope: 'space', space: 's1' } }, w, 'Point at a file in the Vault.');
  await refused({ file: 'f1' }, w, 'Point at a file in the Vault.');
  await refused({}, w, 'Point at a file in the Vault.');
  await refused({ file: file('gone1') }, w, 'That file is no longer in the Vault.');
  await refused({ file: file('hid1') }, world(rows, {}, { hid1: 'hidden' }), 'That file is not available to you.');
  await refused({ file: file('f1'), document: ref('nodoc0001') }, w, 'That document is not here.');
  await refused({ file: file('f1'), document: { ...ref('doc00001'), space: 's2' } }, w, 'That document is not here.');
});

await test('refused: a heading that is not there or stands twice, a locked document, a document someone is typing in', async () => {
  const rows = DOC();
  const w = world(rows, { f1: 'Map.png' });
  await refused({ file: file('f1'), after: 'Day three' }, w, 'There is no heading "Day three" in this document.');
  const twice = DOC('# A\n\nx\n\n# A\n\ny\n');
  await refused({ file: file('f1'), after: 'A' }, world(twice, { f1: 'Map.png' }), '2 headings say "A". Use words only one of them has.');
  await refused({ file: file('f1') }, world(DOC(TEXT, { lock: { by: 'ann', name: 'Ann', at: NOW - 1000 } }), { f1: 'Map.png' }), 'That document is locked.');
  const typing = world({ ...DOC(), '_lock:doc00001': { id: 'lock', type: 'lock', doc: 'doc00001', holder: 'bob', name: 'Bob', at: iso(NOW - 2000), seq: 3, by: 'bob' } }, { f1: 'Map.png' });
  await refused({ file: file('f1') }, typing, 'Bob is editing this document now. Try again when they are done.');
});

await test('a document holds at most 250 files from the Vault: the 251st is refused, a 250th is not, and a file already held is not a new one', async () => {
  const held = (k) => Array.from({ length: k }, (_x, i) => `![p${i}](object:vault:file:f${i})`).join('\n\n');
  const most = L.DL_FILES_MOST;
  const nearly = DOC(`${TEXT}\n${held(most - 1)}\n`);
  const ok = await run({ file: file('new1') }, world(nearly, { new1: 'Doc.pdf' }));
  assert.ok(!ok.runner.refused && !ok.page.refused, ok.runner.refused);
  assert.equal(L.dlFileIds(textOf(ok.runner, nearly)).length, 250, 'the 250th goes in');
  const full = DOC(`${TEXT}\n${held(most)}\n`);
  await refused({ file: file('new1') }, world(full, { new1: 'Doc.pdf' }), 'A document can hold 250 files from the Vault.');
  const again = await run({ file: file('f3') }, world(full, { f3: 'p3.png' }));
  assert.ok(!again.runner.refused, 'a file the text already holds is not a 251st');
  assert.equal(L.DL_FILES_MOST, 250);
});

await test('the caps: the words are cut at 200 characters, the document stays under 150,000, and appendText still refuses 8,001 characters', async () => {
  const rows = DOC();
  const long = `${'a'.repeat(300)}.pdf`;
  const w = world(rows, { f1: long });
  const cut = await run({ file: file('f1') }, w);
  const line = textOf(cut.runner, rows).split('\n').filter((l) => l.includes('vault:file:f1'))[0];
  assert.ok(line.length <= 200 + 40, `the line is short (${line.length})`);
  const made = await run({ file: file('f1'), alt: 'b'.repeat(500) }, w);
  assert.equal(textOf(made.runner, rows).split('\n').filter((l) => l.includes('vault:file:f1'))[0], `[${'b'.repeat(200)}](object:vault:file:f1)`);
  const para = `${'word '.repeat(19)}end\n\n`;
  let big = '# Top\n\n';
  while (big.length + para.length < 150000) big += para;
  big += 'x'.repeat(149990 - big.length);
  assert.equal(big.length, 149990);
  await refused({ file: file('f1') }, world(stored('doc00001', 'Long', big), { f1: 'Handout.pdf' }), 'This document would be too long. The most is 150,000 characters.');
  const text = await onRunner('documents', 'appendText', { document: ref('doc00001'), text: 'a'.repeat(8001) }, world(rows), { kinds: ['document'], now: NOW, carrier: 'server' });
  assert.equal(text.refused, 'The text to add is at most 8,000 characters. Send it in parts.');
});

await test('a document someone has open: the line is handed over as an appendText of it, no text is written, and the file is still linked', async () => {
  const rows = { ...DOC(), 'ydoc:doc00001:w:bob': { t: 'tabtoken1', at: iso(NOW - 3000) } };
  const r = await run({ file: file('abc'), after: 'Day two' }, world(rows, { abc: 'Map.png' }));
  assert.ok(!r.runner.refused && !r.page.refused, r.runner.refused || r.page.refused);
  assert.equal(r.runner.writes.length, 1, 'one key');
  const w = r.runner.writes[0];
  assert.match(w.key, /^handover:doc00001:[a-z0-9]{4,}$/);
  assert.equal(w.value.action, 'appendText');
  assert.deepEqual(w.value.input, { text: '![Map](object:vault:file:abc)', after: 'Day two' });
  assert.equal(w.value.state, 'waiting');
  assert.equal(linksOf(r.runner).length, 1);
  assert.equal(linksOf(r.runner)[0].to.id, 'abc');
  const gone = await run({ file: file('abc'), after: 'Day nine' }, world(rows, { abc: 'Map.png' }));
  assert.equal(gone.runner.refused, 'There is no heading "Day nine" in this document.', 'a place that is not there is refused now, not later');
});

await test('what it stores is what the page reads back: the editor keeps the same Markdown, and sees a picture and a chip', async () => {
  const src = path.join(dir, 'src');
  const { PM, L: P, lex } = loadRich(src, ['dlRichSchema', 'dlRichEditor', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS']);
  const N = P.dlRichSchema(PM).nodes;
  const rows = DOC();
  const text = textOf(await run({ file: file('p1'), after: 'Day one' }, world(rows, { p1: 'Handout [v2].pdf' })).then((r) => r.runner), rows);
  const withPicture = textOf(await run({ file: file('i1') }, world({ ...rows }, { i1: 'Harbour map.png' })).then((r) => r.runner), rows);
  for (const md of [text, withPicture]) {
    const ed = P.dlRichEditor(PM, null, lex, null);
    ed.setText(md);
    assert.equal(ed.getText(), md, 'one write, no change on the way back');
  }
  const kinds = [];
  const ed = P.dlRichEditor(PM, null, lex, null);
  ed.setText(`${text}\n${withPicture.slice(TEXT.length)}`);
  ed.state().doc.descendants((n) => { if (n.type === N.picture) kinds.push(`picture:${n.attrs.id}`); if (n.type === N.object) kinds.push(`chip:${n.attrs.id}`); });
  assert.deepEqual(kinds, ['chip:p1', 'picture:vault:file:i1']);
});

if (process.exitCode) process.exit(process.exitCode);
console.log(`documents agent file: ${n} tests passed`);
