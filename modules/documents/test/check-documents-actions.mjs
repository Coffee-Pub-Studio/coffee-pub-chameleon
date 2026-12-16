#!/usr/bin/env node
/*
 * check-documents-actions.mjs -- Documents' actions library (src/documents-lib-actions.js, ACTION_HANDLERS), run the two ways it is carried
 * out (plan-agent-documents-whiteboard.md, "Documents"): through the server's runner (its worker process and vm, with the library as the
 * runner loads it: the files only the page needs left out) and through the SDK's page adapter on a stand-in host, both from
 * tools/module-actions-harness.mjs, expecting the same answer. Then each action, each refusal with its sentence, and the rules of the
 * write: the changed chunks first and the record last, the 150,000 cap, a locked document, a document someone has open.
 * What needs two live pages (the hand-over, a person typing while an agent asks) is checked live, not here. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { both, onRunner, onPage, library } from '../../../tools/module-actions-harness.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
// The page adapter reads its own clock, so the runner is given the clock of the moment too (a test about times sets it afresh).
let NOW = Date.now();
// The library's own functions, to build a stored document the way a save does and to read one back.
const L = new Function(`${library('documents').js}\nreturn { DL, dlSplit, dlPlanChunks, dlCleanDoc, dlCleanChunk, dlExcerpt, dlPreview, dlNewId, dlJoin, dlCmtIndex, dlCmtLocate, dlCmtOk };`)();
const SPACE = { id: 's1', name: 'Lisbon 2027' };
const iso = (ms) => new Date(ms).toISOString();

// A stored document: its record and chunks as a save leaves them (rows for the world).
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
const ref = (id) => ({ module: 'documents', kind: 'document', id, scope: 'space', space: 's1' });
const world = (rows = {}) => ({ space: SPACE, rows });
const TEXT = '# Plan\n\nIntro words.\n\n## Day one\n\nWalk to the castle.\nEat lunch.\n\n## Day two\n\nTake the tram.\nEat lunch.\n\n# Notes\n\nBring a hat.\n';
const DOC = () => stored('doc00001', 'Trip plan', TEXT);

// The writes with what differs by run made alike: new chunk ids by their place, and the clock.
function flat(r) {
  const names = new Map();
  const name = (id) => { if (!names.has(id)) names.set(id, `n${names.size + 1}`); return names.get(id); };
  const key = (k) => k.replace(/^(text:[a-z0-9]+:)([a-z0-9]{8})$/, (_m, head, id) => head + name(id));
  // The page's stand-in store lists a key it already had before a new one, whatever order they were written in; the runner's order is checked on its own.
  return [...r.writes].sort((a, b) => (a.key < b.key ? -1 : 1)).map((w) => {
    const v = JSON.parse(JSON.stringify(w.value));
    if (v.chunks) v.chunks = v.chunks.map(name);
    if (v.state === 'waiting' && typeof v.at === 'number') { v.expires -= v.at; v.at = 'ms'; } // the page's clock and the runner's differ by a few milliseconds
    if (v.type === 'doc') { v.at = v.at && typeof v.at; v.editedAt = typeof v.editedAt; if (/^[a-z0-9]{12}$/.test(v.id) && !v.id.startsWith('doc0')) v.id = 'NEW'; }
    if (v.doc && /^[a-z0-9]{12}$/.test(v.doc) && !v.doc.startsWith('doc0')) v.doc = 'NEW';
    if (v.id && /^[a-z0-9]{8}$/.test(v.id)) v.id = name(v.id);
    return { key: key(w.key).replace(/^(doc|text):[a-z0-9]{12}(:|$)/, (_m, p, s) => `${p}:NEW${s}`), value: v };
  });
}
// Both ways; the same writes, pointer and note (or the same refusal). -> the page's answer.
async function same(action, input, w, o = {}) {
  const r = await both('documents', action, input, w, { name: 'Documents', kinds: ['document'], now: NOW, carrier: 'server', ...o });
  assert.ok(!r.runner.fault, `${action}: the runner faulted (${r.runner.fault})`);
  assert.ok(!r.page.fault, `${action}: the page faulted (${r.page.fault})`);
  if (r.page.refused !== undefined || r.runner.refused !== undefined) {
    assert.equal(r.runner.refused, r.page.refused, `${action}: the same refusal`);
    return r.page;
  }
  assert.deepEqual(flat(r.runner), flat(r.page), `${action}: the same writes`);
  assert.deepEqual(r.runner.data, r.page.data, `${action}: the same note`);
  assert.equal(r.runner.ref && r.runner.ref.kind, r.page.ref && r.page.ref.kind, `${action}: the same pointer kind`);
  return r.runner;
}
const refuses = async (action, input, w, words, o) => assert.equal((await same(action, input, w, o)).refused, words);
// The text a result leaves: the new chunks over the old, in the record's order.
function textAfter(r, id, rows) {
  const rec = r.writes.find((x) => x.key === `doc:${id}`).value;
  const chunk = (cid) => { const w = r.writes.find((x) => x.key === `text:${id}:${cid}`); return (w ? w.value : rows[`text:${id}:${cid}`]).text; };
  return rec.chunks.map(chunk).join('');
}
const recOf = (r, id) => r.writes.find((x) => x.key === `doc:${id}`).value;

await test('the manifest: the server carries it, what an agent may ask, the parts of a document', () => {
  assert.equal(manifest.actions.server, 'src/documents-lib-actions.js');
  assert.ok(fs.existsSync(path.join(dir, manifest.actions.server)));
  assert.ok(manifest.actions.pageOnly.length <= 12);
  for (const f of manifest.actions.pageOnly) assert.ok(fs.existsSync(path.join(dir, f)), `${f} exists`);
  assert.ok(!manifest.actions.pageOnly.includes(manifest.actions.server));
  assert.ok(manifest.actions.provides.length <= 10);
  assert.deepEqual(manifest.actions.provides.map((a) => a.name), ['createDocument', 'renameDocument', 'setTags', 'appendText', 'addFile', 'replaceText', 'replaceSection', 'setPage', 'comment', 'deleteDocument']);
  for (const a of manifest.actions.provides) {
    assert.match(a.description, /^[^.!?]+\.$/, `${a.name}: one sentence`);
    assert.equal(a.aiChat, a.effect === 'write' ? false : undefined, `${a.name}: not offered to the chat`);
    for (const h of Object.values(a.inputHints || {})) assert.ok(h.length <= 200, `${a.name}: a hint of at most 200`);
  }
  const del = manifest.actions.provides.find((a) => a.name === 'deleteDocument');
  assert.equal(del.effect, 'delete');
  assert.deepEqual(manifest.refs.produces[0].parts, ['text', 'handover']);
  assert.deepEqual(manifest.refs.produces[0].handedOver, ['handover'], 'core lists a hand-over as applied in the open document, with no Undo');
  assert.equal(manifest.refs.produces[0].key, 'doc:{id}');
  assert.equal(manifest.comments, true);
});
await test('the library has a handler for every action but the delete, and nothing writes a bookkeeping key', async () => {
  const lib = library('documents').js;
  for (const a of manifest.actions.provides.filter((x) => x.effect === 'write')) assert.match(lib, new RegExp(`\\n    ${a.name}\\(input, ctx\\)`), `${a.name} has a handler`);
  assert.doesNotMatch(lib, /\n    deleteDocument\(/);
  const files = library('documents').files;
  assert.ok(files.includes('src/documents-lib-actions.js') && files.includes('src/documents-lib-a-records.js') && !files.includes('src/documents-lib-0-prosemirror.js') && !files.includes('src/documents-lib-0-marked.js'), 'the runner loads the records and leaves the editor and the Markdown reader out');
  for (const [action, input] of [['appendText', { document: ref('doc00001'), text: 'More.' }], ['renameDocument', { document: ref('doc00001'), title: 'New' }], ['setPage', { document: ref('doc00001'), layout: 'paper' }]]) {
    const r = await onRunner('documents', action, input, world(DOC()), { kinds: ['document'], now: NOW, carrier: 'server' });
    for (const w of r.writes) assert.match(w.key, /^(doc|text):/, `${action} writes only the record and its text`);
    assert.ok(r.writes.length <= 7, `${action}: at most a record and six chunks`);
    assert.equal(r.writes[r.writes.length - 1].key, 'doc:doc00001', `${action}: the record last`);
  }
});

await test('createDocument: a record and its text as a save leaves them, credited to the agent', async () => {
  const r = await same('createDocument', { title: '  Packing   list ', text: '# Packing\n\n- socks\n- hat\n' }, world());
  assert.ok(!r.refused, r.refused);
  assert.equal(r.writes.length, 2);
  const doc = r.writes[1].value;
  assert.equal(r.writes[1].key, `doc:${doc.id}`);
  assert.ok(L.dlCleanDoc(doc), 'a record the library accepts');
  assert.equal(doc.title, 'Packing list');
  assert.equal(doc.by, 'agent1');
  assert.equal(doc.editedBy, 'agent1');
  assert.equal(doc.editedByName, 'Claude (agent)');
  assert.equal(doc.size, 25);
  assert.equal(doc.rev, 1);
  assert.equal(doc.excerpt, 'Packing socks hat');
  const chunk = r.writes[0].value;
  assert.ok(L.dlCleanChunk(chunk));
  assert.equal(r.writes[0].key, `text:${doc.id}:${chunk.id}`);
  assert.equal(chunk.text, '# Packing\n\n- socks\n- hat\n');
  assert.deepEqual(r.ref, { module: 'documents', kind: 'document', id: doc.id, scope: 'space', space: 's1' });
  assert.equal(r.data.document, 'Packing list');
});
await test('createDocument: an empty one, the page choices, and what it refuses', async () => {
  const empty = await same('createDocument', { title: 'Blank' }, world());
  assert.equal(empty.writes[0].value.text, '');
  const paper = await same('createDocument', { title: 'Letter', layout: 'paper', pageSize: 'a4' }, world());
  assert.equal(paper.writes[1].value.layout, 'paper');
  assert.equal(paper.writes[1].value.pageSize, 'a4');
  await refuses('createDocument', { title: '   ' }, world(), 'Give the document a title.');
  await refuses('createDocument', { title: 'X', layout: 'wide' }, world(), 'The layout is "fluid" or "paper".');
  await refuses('createDocument', { title: 'X', pageSize: 'legal' }, world(), 'The page size is "letter" or "a4".');
  await refuses('createDocument', { title: 'X', text: 'a'.repeat(8001) }, world(), 'The text is at most 8,000 characters. Send it in parts.');
});

await test('setTags: the space\'s own tags on and off, in the tags record only; a name it does not have, a locked document, the page without tags', async () => {
  const tags = [{ id: 'aaaaaaaa1', name: 'food' }, { id: 'bbbbbbbb2', name: 'must-see' }, { id: 'cccccccc3', name: 'rain-plan' }];
  const rows = DOC();
  const run = (input, w, o = {}) => onRunner('documents', 'setTags', input, { ...w, tags }, { kinds: ['document'], now: NOW, carrier: 'server', ...o });
  const on = await run({ document: ref('doc00001'), add: ' Must See, food ' }, world(rows));
  assert.ok(!on.refused && !on.fault, on.refused || on.fault);
  assert.deepEqual(on.writes.map((w) => w.key), ['tags:doc00001'], 'only the tags record');
  assert.deepEqual(on.writes[0].value.tags, ['bbbbbbbb2', 'aaaaaaaa1']); assert.equal(on.writes[0].value.type, 'tags'); assert.equal(on.writes[0].value.id, 'doc00001');
  assert.match(on.data.note, /^Its tags are now: must-see, food\.$/);
  const had = { ...rows, 'tags:doc00001': { id: 'doc00001', type: 'tags', tags: ['aaaaaaaa1', 'bbbbbbbb2'], by: 'ann', at: iso(NOW - 1000) } };
  const off = await run({ document: ref('doc00001'), add: 'rain-plan', remove: 'food' }, world(had));
  assert.deepEqual(off.writes[0].value.tags, ['bbbbbbbb2', 'cccccccc3'], 'the stored list is changed, not replaced');
  const none = await run({ document: ref('doc00001'), remove: 'food, must-see' }, world(had));
  assert.deepEqual(none.writes[0].value.tags, []); assert.match(none.data.note, /Took all its tags off/);
  const again = await run({ document: ref('doc00001'), add: 'food' }, world(had));
  assert.equal(again.writes.length, 0); assert.match(again.data.note, /nothing changed/);
  assert.equal((await run({ document: ref('doc00001'), add: 'beach' }, world(rows))).refused, "That tag isn't in this space. Tags here: food, must-see, rain-plan.", 'an agent never makes a tag, and is told which the space has');
  assert.equal((await onRunner('documents', 'setTags', { document: ref('doc00001'), add: 'beach' }, { ...world(rows), tags: [] }, { kinds: ['document'], now: NOW, carrier: 'server' })).refused, "That tag isn't in this space. There are no tags here.", 'a space with no tags says so');
  assert.match((await run({ document: ref('doc00001') }, world(rows))).refused, /at least one tag/);
  assert.equal((await run({ document: ref('doc00001'), add: 'food' }, world(stored('doc00001', 'Trip plan', TEXT, { lock: { by: 'ann', name: 'Ann', at: NOW - 1000 } })))).refused, 'That document is locked.');
  const nine = Array.from({ length: 9 }, (_x, i) => ({ id: `tagid${String(i).padStart(4, '0')}`, name: `t${i}` }));
  { const r9 = await onRunner('documents', 'setTags', { document: ref('doc00001'), add: nine.map((t) => t.name).join(',') }, { ...world(rows), tags: nine }, { kinds: ['document'], now: NOW, carrier: 'server' }); assert.match(r9.refused, /at most 8 tags/); }
  const page = await onPage('documents', 'setTags', { document: ref('doc00001'), add: 'food' }, world(rows), { kinds: ['document'], now: NOW, carrier: 'server' });
  assert.equal(page.refused, 'Tags are not available here.', 'the page path gives no tag list');
  assert.match(manifest.actions.provides.find((a) => a.name === 'setTags').description, /^[^.!?]+\.$/);
});
await test('comment: a thread on words that stand once, as the page\'s own anchor; every refusal in plain words; no write of the document', async () => {
  const rows = DOC();
  const run = (input, w = world(rows), o = {}) => onRunner('documents', 'comment', input, w, { kinds: ['document'], now: NOW, carrier: 'server', comments: true, ...o });
  const ok = await run({ document: ref('doc00001'), text: ' Is the castle open on Monday? ', quote: 'Walk to the  CASTLE.' });
  assert.ok(!ok.refused && !ok.fault, ok.refused || ok.fault);
  const c = ok.effects ? ok.effects.comment : ok.comment;
  assert.ok(c, 'the effect is handed on');
  assert.deepEqual(Object.keys(c).sort(), ['anchor', 'object', 'quote', 'text', 'where']);
  assert.equal(c.object, 'doc:doc00001'); assert.equal(c.text, 'Is the castle open on Monday?'); assert.equal(c.where, 'Trip plan');
  assert.ok(L.dlCmtOk(c.anchor), 'the anchor is the page\'s own shape');
  assert.ok(Buffer.byteLength(JSON.stringify(c.anchor)) <= 900, 'it fits the host\'s 1 KB');
  const idx = L.dlCmtIndex(TEXT.split('\n'));
  const at = L.dlCmtLocate(idx, c.anchor, null);
  assert.ok(at && idx.norm.slice(at.k0, at.k1) === 'walktothecastle', 'the page finds the same words');
  assert.equal(ok.writes && ok.writes.length ? ok.writes.length : 0, 0, 'the document is not written');
  const bad = async (input, words, w) => assert.equal((await run({ document: ref('doc00001'), ...input }, w)).refused, words);
  await bad({ text: '', quote: 'castle' }, 'Say what the comment says.');
  await bad({ text: 'x'.repeat(2001), quote: 'castle' }, 'A comment is at most 2,000 characters.');
  await bad({ text: 'x', quote: 'no' }, 'Quote the words the comment is about, at least three letters.');
  await bad({ text: 'x', quote: 'the moon' }, 'Those words are not in the document. Quote them exactly as they stand.');
  await bad({ text: 'x', quote: 'Eat lunch' }, 'Those words stand more than once. Quote more of them, so they stand once.');
  assert.equal((await run({ document: ref('nodoc0001'), text: 'x', quote: 'castle' })).refused, 'That document is not here.');
  const locked = world(stored('doc00001', 'Trip plan', TEXT, { lock: { by: 'ann', name: 'Ann', at: NOW - 1000 } }));
  assert.ok(!(await run({ document: ref('doc00001'), text: 'x', quote: 'castle' }, locked)).refused, 'a locked document takes a comment');
  assert.ok(!(await run({ document: ref('doc00001'), text: 'x', quote: 'castle' }, world({ ...rows, 'ydoc:doc00001:w:ann': { t: 'a', at: iso(NOW - 1000) } }))).refused, 'and one someone has open');
});
await test('renameDocument: the record only, a bumped revision, the agent as the editor', async () => {
  const rows = DOC();
  const r = await same('renameDocument', { document: ref('doc00001'), title: 'Lisbon plan' }, world(rows));
  assert.equal(r.writes.length, 1, 'no chunk is written for a new title');
  const rec = recOf(r, 'doc00001');
  assert.equal(rec.title, 'Lisbon plan');
  assert.equal(rec.rev, rows['doc:doc00001'].rev + 1);
  assert.equal(rec.editedBy, 'agent1');
  assert.deepEqual(rec.chunks, rows['doc:doc00001'].chunks);
  assert.equal(rec.excerpt, rows['doc:doc00001'].excerpt, 'the excerpt stays');
  assert.ok(L.dlCleanDoc(rec));
  const noop = await same('renameDocument', { document: ref('doc00001'), title: 'Trip plan' }, world(rows));
  assert.deepEqual(noop.writes || [], []);
  await refuses('renameDocument', { document: ref('doc00001'), title: ' ' }, world(rows), 'Give the document a title.');
  await refuses('renameDocument', { document: ref('nothere1'), title: 'X' }, world(rows), 'That document is not here.');
  await refuses('renameDocument', { document: { module: 'todo', kind: 'task', id: 'doc00001' }, title: 'X' }, world(rows), 'That document is not here.');
});

await test('appendText: at the end, with a blank line between, and the rest of the text kept', async () => {
  const rows = DOC();
  const r = await same('appendText', { document: ref('doc00001'), text: '## Day three\n\nSleep in.' }, world(rows));
  assert.equal(textAfter(r, 'doc00001', rows), `${TEXT}\n## Day three\n\nSleep in.\n`);
  const rec = recOf(r, 'doc00001');
  assert.equal(rec.size, textAfter(r, 'doc00001', rows).length);
  assert.equal(rec.textRev, 1, 'the count of text saves starts');
  assert.equal(rec.excerpt, 'Plan Intro words. Day one Walk to the castle. Eat lunch. Day two Take the tram. Eat lunch. Notes Bring a hat. Day three Sleep in.', 'the excerpt is the words, without the marks');
  assert.equal(recOf(await same('appendText', { document: ref('doc00002'), text: 'x' }, world(stored('doc00002', 'T', 'a', { textRev: 4 }))), 'doc00002').textRev, 5, 'the count goes up by one');
  const empty = stored('doc00003', 'Empty', '');
  assert.equal(textAfter(await same('appendText', { document: ref('doc00003'), text: 'First.' }, world(empty)), 'doc00003', empty), 'First.\n');
});
await test('appendText: at the end of a section, before the next heading of its level', async () => {
  const rows = DOC();
  const r = await same('appendText', { document: ref('doc00001'), text: 'Visit the market.', after: 'Day one' }, world(rows));
  assert.equal(textAfter(r, 'doc00001', rows), '# Plan\n\nIntro words.\n\n## Day one\n\nWalk to the castle.\nEat lunch.\n\nVisit the market.\n\n## Day two\n\nTake the tram.\nEat lunch.\n\n# Notes\n\nBring a hat.\n');
  const top = await same('appendText', { document: ref('doc00001'), text: 'Last words.', after: '# Plan' }, world(rows));
  assert.match(textAfter(top, 'doc00001', rows), /Eat lunch\.\n\nLast words\.\n\n# Notes/, 'a section of the top level holds its sub-sections');
  const lastSec = await same('appendText', { document: ref('doc00001'), text: 'Pack light.', after: 'notes' }, world(rows));
  assert.ok(textAfter(lastSec, 'doc00001', rows).endsWith('Bring a hat.\n\nPack light.\n'), 'the last section ends at the end of the text');
  await refuses('appendText', { document: ref('doc00001'), text: 'x', after: 'Day nine' }, world(rows), 'There is no heading "Day nine" in this document.');
  await refuses('appendText', { document: ref('doc00001'), text: '  \n ' }, world(rows), 'Give the text to add.');
  await refuses('appendText', { document: ref('doc00001'), text: 'a'.repeat(8001) }, world(rows), 'The text to add is at most 8,000 characters. Send it in parts.');
});
await test('a heading inside a fenced block is no heading, and two with the same words are refused', async () => {
  const text = '# One\n\n```\n## Inside\n```\n\n## Twin\n\nA.\n\n## Twin\n\nB.\n';
  const rows = stored('doc00004', 'Fenced', text);
  await refuses('appendText', { document: ref('doc00004'), text: 'x', after: 'Inside' }, world(rows), 'There is no heading "Inside" in this document.');
  await refuses('appendText', { document: ref('doc00004'), text: 'x', after: 'Twin' }, world(rows), '2 headings say "Twin". Use words only one of them has.');
  await refuses('replaceSection', { document: ref('doc00004'), heading: 'twin', text: 'x' }, world(rows), '2 headings say "twin". Use words only one of them has.');
});

await test('replaceText: words that stand once are replaced; twice or never is refused with how many', async () => {
  const rows = DOC();
  const once = await same('replaceText', { document: ref('doc00001'), find: 'castle', with: 'palace' }, world(rows));
  assert.equal(textAfter(once, 'doc00001', rows), TEXT.replace('castle', 'palace'));
  assert.equal(once.writes.length, 2, 'the one changed chunk and the record');
  await refuses('replaceText', { document: ref('doc00001'), find: 'Eat lunch.', with: 'Eat dinner.' }, world(rows), 'Those words are in the document 2 times. Add the words just before or after them to say which.');
  await refuses('replaceText', { document: ref('doc00001'), find: 'museum', with: 'x' }, world(rows), "Those words aren't in the document.");
  await refuses('replaceText', { document: ref('doc00001'), find: '' , with: 'x' }, world(rows), 'Say which words to replace.');
  await refuses('replaceText', { document: ref('doc00001'), find: 'a'.repeat(201), with: 'x' }, world(rows), 'The words to find are at most 200 characters.');
});
await test('replaceText: the words before or after tell two places apart; "" takes the words out', async () => {
  const rows = DOC();
  const tram = await same('replaceText', { document: ref('doc00001'), find: 'Eat lunch.', with: 'Eat dinner.', before: 'tram.\n' }, world(rows));
  assert.equal(textAfter(tram, 'doc00001', rows), TEXT.replace('tram.\nEat lunch.', 'tram.\nEat dinner.'));
  const castle = await same('replaceText', { document: ref('doc00001'), find: 'Eat lunch.', with: 'Eat dinner.', after: '\n\n## Day two' }, world(rows));
  assert.equal(textAfter(castle, 'doc00001', rows), TEXT.replace('castle.\nEat lunch.', 'castle.\nEat dinner.'));
  const gone = await same('replaceText', { document: ref('doc00001'), find: ' hat', with: '' }, world(rows));
  assert.equal(textAfter(gone, 'doc00001', rows), TEXT.replace(' hat', ''));
  const gone2 = await same('replaceText', { document: ref('doc00001'), find: ' hat' }, world(rows));
  assert.equal(textAfter(gone2, 'doc00001', rows), TEXT.replace(' hat', ''));
  await refuses('replaceText', { document: ref('doc00001'), find: 'Eat lunch.', with: 'x', before: 'Walk' }, world(rows), "Those words aren't in the document.");
});

await test('replaceSection: what is under a heading, up to the next heading of its level; the heading stays', async () => {
  const rows = DOC();
  const r = await same('replaceSection', { document: ref('doc00001'), heading: 'Day two', text: 'Rest at the hotel.' }, world(rows));
  assert.equal(textAfter(r, 'doc00001', rows), '# Plan\n\nIntro words.\n\n## Day one\n\nWalk to the castle.\nEat lunch.\n\n## Day two\n\nRest at the hotel.\n\n# Notes\n\nBring a hat.\n');
  const top = await same('replaceSection', { document: ref('doc00001'), heading: 'Plan', text: 'Nothing planned.' }, world(rows));
  assert.equal(textAfter(top, 'doc00001', rows), '# Plan\n\nNothing planned.\n\n# Notes\n\nBring a hat.\n', 'the sub-sections go with it');
  const last = await same('replaceSection', { document: ref('doc00001'), heading: 'Notes', text: 'Pack light.' }, world(rows));
  assert.equal(textAfter(last, 'doc00001', rows), `${TEXT.slice(0, TEXT.indexOf('Bring a hat.'))}Pack light.\n`);
  const emptied = await same('replaceSection', { document: ref('doc00001'), heading: 'Day one', text: '' }, world(rows));
  assert.equal(textAfter(emptied, 'doc00001', rows), '# Plan\n\nIntro words.\n\n## Day one\n\n## Day two\n\nTake the tram.\nEat lunch.\n\n# Notes\n\nBring a hat.\n');
  await refuses('replaceSection', { document: ref('doc00001'), heading: 'Day nine', text: 'x' }, world(rows), 'There is no heading "Day nine" in this document.');
  await refuses('replaceSection', { document: ref('doc00001'), heading: '', text: 'x' }, world(rows), 'Say which heading, in its words.');
});

await test('setPage: only what is given, checked; a record write and no text', async () => {
  const rows = DOC();
  const r = await same('setPage', { document: ref('doc00001'), layout: 'paper', pageSize: 'a4', pageNumbers: true, paper: 'light-creme' }, world(rows));
  assert.equal(r.writes.length, 1);
  const rec = recOf(r, 'doc00001');
  assert.deepEqual([rec.layout, rec.pageSize, rec.pageNumbers, rec.paper], ['paper', 'a4', true, 'light-creme']);
  assert.equal(rec.margins, '1 1 1 1');
  assert.ok(!rec.textRev, 'the text did not change');
  const hex = await same('setPage', { document: ref('doc00001'), paper: '#fdf6e3' }, world(rows));
  assert.equal(recOf(hex, 'doc00001').paper, '#fdf6e3');
  assert.equal(recOf(hex, 'doc00001').layout, 'fluid');
  await refuses('setPage', { document: ref('doc00001') }, world(rows), 'Say at least one of layout, pageSize, pageNumbers or paper.');
  await refuses('setPage', { document: ref('doc00001'), layout: 'wide' }, world(rows), 'The layout is "fluid" or "paper".');
  await refuses('setPage', { document: ref('doc00001'), pageNumbers: 'yes' }, world(rows), 'Say whether to number the pages with true or false.');
  await refuses('setPage', { document: ref('doc00001'), paper: 'green' }, world(rows), 'The paper is one of light-white, light-creme, light-grey, light-blue, dark-slate, dark-blue, dark-black, or a colour like #fdf6e3.');
});

await test('a locked document refuses every change', async () => {
  const rows = stored('doc00005', 'Locked', TEXT, { lock: { by: 'ann', name: 'Ann', at: NOW - 1000 } });
  const w = world(rows);
  for (const [action, input] of [['appendText', { text: 'x' }], ['replaceText', { find: 'castle', with: 'x' }], ['replaceSection', { heading: 'Notes', text: 'x' }], ['renameDocument', { title: 'x' }], ['setPage', { layout: 'paper' }]]) {
    await refuses(action, { document: ref('doc00005'), ...input }, w, 'That document is locked.');
  }
});
await test('a document someone has open: a text edit writes one hand-over key and no text; a stale lease or none writes the text', async () => {
  NOW = Date.now();
  const lease = (ms) => ({ [`ydoc:doc00001:w:bob`]: { t: 'tabtoken1', at: iso(ms) } });
  const open = world({ ...DOC(), ...lease(NOW - 4000) });
  const cases = [
    ['appendText', { text: 'More words.', after: 'Day one' }, { text: 'More words.', after: 'Day one' }],
    ['replaceText', { find: 'castle', with: 'palace', before: 'the ' }, { find: 'castle', with: 'palace', before: 'the ' }],
    ['replaceSection', { heading: 'Notes', text: 'Pack light.' }, { heading: 'Notes', text: 'Pack light.' }],
  ];
  for (const [action, input, kept] of cases) {
    const r = await same(action, { document: ref('doc00001'), ...input }, open);
    assert.ok(!r.refused, `${action}: ${r.refused}`);
    assert.equal(r.writes.length, 1, `${action}: one key`);
    const w = r.writes[0];
    assert.match(w.key, /^handover:doc00001:[a-z0-9]{4,}$/, `${action}: the hand-over key of the document`);
    assert.equal(w.value.state, 'waiting');
    assert.equal(w.value.action, action);
    assert.deepEqual(w.value.input, kept, `${action}: what it carries`);
    assert.equal(w.value.by, 'agent1');
    assert.equal(w.value.byName, 'Claude (agent)');
    assert.equal(w.value.expires - w.value.at, 30000);
    assert.equal(r.data.handover, w.key);
    assert.equal(r.data.state, 'waiting');
    assert.equal(r.data.note, 'Handed to the open document. It is applied in a few seconds.');
    assert.deepEqual(r.ref, { module: 'documents', kind: 'document', id: 'doc00001', scope: 'space', space: 's1' });
  }
  const stale = world({ ...DOC(), ...lease(NOW - 20000) });
  const direct = await same('appendText', { document: ref('doc00001'), text: 'x' }, stale);
  assert.ok(!direct.refused && direct.writes.some((w) => w.key === 'doc:doc00001'), 'a lease older than 15 seconds is no one: the text is written');
  const edge = world({ ...DOC(), ...lease(NOW - 14000) });
  assert.match((await same('appendText', { document: ref('doc00001'), text: 'x' }, edge)).writes[0].key, /^handover:/);
  // What the page could not use is refused at once, as a direct write would be.
  await refuses('appendText', { document: ref('doc00001'), text: '  ' }, open, 'Give the text to add.');
  await refuses('replaceText', { document: ref('doc00001'), find: '' }, open, 'Say which words to replace.');
  await refuses('appendText', { document: ref('doc00001'), text: 'a'.repeat(8001) }, open, 'The text to add is at most 8,000 characters. Send it in parts.');
  // A title or a page setting is the record only (co-editing merges it with its own state), so an open document takes it.
  assert.ok(!(await same('renameDocument', { document: ref('doc00001'), title: 'Renamed' }, open)).refused);
  assert.ok(!(await same('setPage', { document: ref('doc00001'), layout: 'paper' }, open)).refused);
});
await test('hand-overs: at most five wait on a document; one that ran out is written as expired; a done one does not count', async () => {
  NOW = Date.now();
  const lease = { 'ydoc:doc00001:w:bob': { t: 'tabtoken1', at: iso(NOW - 2000) } };
  const h = (req, state, expires) => ({ [`handover:doc00001:${req}`]: { action: 'appendText', input: { text: 'x' }, by: 'agent1', byName: 'Claude (agent)', at: NOW - 10000, expires, state } });
  const waiting = (n) => Object.assign({}, ...Array.from({ length: n }, (_v, i) => h(`req${i}aaaa`, 'waiting', NOW + 20000)));
  const four = world({ ...DOC(), ...lease, ...waiting(4), ...h('doneaaaa', 'applied', NOW + 20000) });
  assert.ok(!(await same('appendText', { document: ref('doc00001'), text: 'x' }, four)).refused, 'a fifth may wait; an applied one does not count');
  const five = world({ ...DOC(), ...lease, ...waiting(5) });
  await refuses('appendText', { document: ref('doc00001'), text: 'x' }, five, 'This document has 5 changes waiting. Try again in a moment.');
  const old = world({ ...DOC(), ...lease, ...waiting(4), ...h('gone0aaa', 'waiting', NOW - 1000), ...h('gone1aaa', 'working', NOW - 5000) });
  const r = await same('appendText', { document: ref('doc00001'), text: 'x' }, old);
  assert.ok(!r.refused, r.refused);
  assert.deepEqual(r.writes.filter((w) => w.value.state === 'expired').map((w) => w.key).sort(), ['handover:doc00001:gone0aaa', 'handover:doc00001:gone1aaa']);
  assert.equal(r.writes.filter((w) => w.value.state === 'waiting').length, 1);
  assert.ok(r.writes.length <= 5);
});
await test('the one-at-a-time editor: a lock still beating refuses every change, naming who; a stale one does not', async () => {
  NOW = Date.now();
  const held = (ms) => ({ '_lock:doc00001': { id: 'lock', type: 'lock', doc: 'doc00001', holder: 'bob', name: 'Bob', at: iso(ms), seq: 3, by: 'bob' } });
  const live = world({ ...DOC(), ...held(NOW - 9000) });
  const sentence = 'Bob is editing this document now. Try again when they are done.';
  for (const [action, input] of [['appendText', { text: 'x' }], ['replaceText', { find: 'castle', with: 'x' }], ['replaceSection', { heading: 'Notes', text: 'x' }], ['renameDocument', { title: 'x' }], ['setPage', { layout: 'paper' }]]) {
    await refuses(action, { document: ref('doc00001'), ...input }, live, sentence);
  }
  assert.ok(!(await same('appendText', { document: ref('doc00001'), text: 'x' }, world({ ...DOC(), ...held(NOW - 60000) }))).refused);
});

await test('the cap: 150,000 characters, as a save has it', async () => {
  const para = `${'word '.repeat(19)}end\n\n`;
  let big = '';
  while (big.length + para.length <= 149000) big += para;
  const rows = stored('doc00006', 'Big', big);
  assert.ok(Object.keys(rows).length > 4, 'several chunks');
  const room = await same('appendText', { document: ref('doc00006'), text: 'tail words' }, world(rows));
  assert.ok(!room.refused, room.refused);
  assert.ok(recOf(room, 'doc00006').size <= L.DL.sizeMax);
  assert.ok(room.writes.length <= 7, 'a record and at most six chunks');
  const filler = 'z'.repeat(1000);
  await refuses('appendText', { document: ref('doc00007'), text: `${filler}\n\n${'y'.repeat(6000)}` }, world(stored('doc00007', 'Full', `${big}${'q'.repeat(149900 - big.length)}`)), 'This document would be too long. The most is 150,000 characters.');
});
await test('a long document: only the chunks that changed are written, the record last', async () => {
  const para = `${'word '.repeat(19)}end\n\n`;
  let big = '# Top\n\n';
  while (big.length + para.length <= 120000) big += para;
  big += '## Bottom\n\nlast line\n';
  const rows = stored('doc00008', 'Long', big);
  const chunkCount = rows['doc:doc00008'].chunks.length;
  assert.ok(chunkCount >= 3, `${chunkCount} chunks`);
  const r = await same('replaceText', { document: ref('doc00008'), find: 'last line', with: 'final line' }, world(rows));
  assert.equal(r.writes.length, 2, 'the last chunk and the record');
  assert.equal(r.writes[1].key, 'doc:doc00008');
  assert.equal(recOf(r, 'doc00008').chunks.slice(0, chunkCount - 1).join(), rows['doc:doc00008'].chunks.slice(0, chunkCount - 1).join(), 'the chunks before it keep their ids');
});

await test('a request that names a document that is gone, damaged or another space\'s is refused', async () => {
  const rows = DOC();
  await refuses('appendText', { document: { ...ref('doc00001'), space: 's2' }, text: 'x' }, world(rows), 'That document is not here.');
  const broken = { ...rows };
  delete broken[`text:doc00001:${rows['doc:doc00001'].chunks[0]}`];
  await refuses('appendText', { document: ref('doc00001'), text: 'x' }, world(broken), 'That document could not be read. Try again in a moment.');
});

// The page's side of the hand-over without a browser: the rich editor as the page has it (every library file, the ProseMirror bundle, the Markdown reader).
const src = path.join(dir, 'src');
const page = (() => {
  const files = fs.readdirSync(src).filter((f) => /^documents-lib-.*\.js$/.test(f)).sort();
  const code = files.map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
  const PM = new Function(`${fs.readFileSync(path.join(src, 'documents-lib-0-prosemirror.js'), 'utf8')}\nreturn DlPM;`)();
  const P = new Function(`${code}\nreturn { DL_MARKED_MATH, DL_MARKED_HOOKS, dlRichEditor, dlaEditOf, dlaEditText, DL_HANDOVER };`)();
  const marked = createRequire(import.meta.url)(path.join(src, 'documents-lib-0-marked.js'));
  const reader = new marked.Marked({ gfm: true, extensions: [P.DL_MARKED_MATH], hooks: P.DL_MARKED_HOOKS });
  return { PM, P, lex: (md) => reader.lexer(md) };
})();
const openRich = (md) => { const e = page.P.dlRichEditor(page.PM, null, page.lex, null); e.setText(md); return e; };

await test('hand-over, on the page: the edit is the library\'s own, applied to the live text as one change; others\' words stay', () => {
  const e = openRich(TEXT);
  let changes = 0;
  e.onChange(() => { changes += 1; });
  const by = (action, input) => e.handOver((cur) => page.P.dlaEditText(action, page.P.dlaEditOf(action, input), cur));
  assert.deepEqual(by('replaceText', { find: 'Intro', with: 'Opening' }), { changed: true });
  assert.equal(changes, 1, 'one change');
  assert.equal(e.getText(), TEXT.replace('Intro', 'Opening'), 'every other block is written as it stood');
  by('appendText', { text: 'Tail words.', after: 'Day two' });
  assert.equal(changes, 2);
  assert.match(e.getText(), /Take the tram\.\nEat lunch\.\n\nTail words\.\n\n# Notes/);
  by('replaceSection', { heading: 'Notes', text: 'Pack light.' });
  assert.ok(e.getText().endsWith('# Notes\n\nPack light.\n'));
  assert.equal(by('replaceText', { find: 'Opening', with: 'Opening' }).changed, false, 'the same words: nothing changes');
  assert.equal(changes, 3);
});
await test('hand-over, on the page: the sentences a person would read, and nothing changes on a refusal', () => {
  const e = openRich(TEXT);
  let changes = 0;
  e.onChange(() => { changes += 1; });
  const bad = (action, input, words) => assert.throws(() => e.handOver((cur) => page.P.dlaEditText(action, page.P.dlaEditOf(action, input), cur)), (err) => err.message === words);
  bad('replaceText', { find: 'museum' }, "Those words aren't in the document.");
  bad('replaceText', { find: 'Eat lunch.' }, 'Those words are in the document 2 times. Add the words just before or after them to say which.');
  bad('appendText', { text: 'x', after: 'Day nine' }, 'There is no heading "Day nine" in this document.');
  bad('replaceSection', { heading: 'Nowhere', text: 'x' }, 'There is no heading "Nowhere" in this document.');
  assert.equal(changes, 0);
  assert.equal(e.getText(), TEXT);
  e.setReadOnly(true);
  assert.throws(() => e.handOver((cur) => `${cur}x`), /cannot be changed now/);
});
await test('a hand-over key is the one the page looks for', () => {
  assert.match('handover:doc00001:req1aaaa', page.P.DL_HANDOVER);
  assert.doesNotMatch('handover:doc00001', page.P.DL_HANDOVER);
  assert.doesNotMatch('handover:doc00001:../x', page.P.DL_HANDOVER);
  assert.throws(() => page.P.dlaEditOf('appendText', { text: 7 }), /Give the text to add/);
});

console.log(`documents actions: ${n} passed`);
