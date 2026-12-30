#!/usr/bin/env node
/*
 * check-documents-live-editors.mjs -- who is editing a document now, shown as pictures (Thomas, 2026-12-01). The page's code, read as source (the picture, the
 * ring and the stack are drawn by the browser; they are checked live, not here):
 *   - the people come from the edit window's own key (ydoc:<doc>:w:<person>), heard on the change feed, never from a read of every stored key;
 *   - one that is not heard for 20 s, or is deleted, is gone; the list draws again only when the set of people changes;
 *   - the stack is the SDK's, at most three pictures and a count; it shows on the tile, on the row, in the reading view and as the chips of a shared document;
 *   - the picture of the person who last edited is no longer drawn (the "Edited by" words still say it).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const page = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
const html = fs.readFileSync(path.join(src, 'documents.html'), 'utf8');
const css = fs.readFileSync(path.join(src, 'documents.css'), 'utf8');
let passed = 0;
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { console.log(`FAIL ${name}\n  ${err.message}`); process.exitCode = 1; } };

test('the people editing come from the edit window\'s own key, on the change feed', () => {
  assert.ok(page.includes("const LEASE_KEY = /^ydoc:([a-z0-9]+):w:([a-z0-9]+)$/;"), 'the key is the lease\'s');
  assert.ok(page.includes("if (LEASE_KEY.test(key)) return hearLease(key, Boolean(e.deleted)) ? 'editors' : false;"), 'a single change is heard');
  assert.ok(page.includes('|| LEASE_KEY.test(String(c.key))') && page.includes('&& !LEASE_KEY.test(String(c.key))'), 'a batch too, and a lease with no value does not reload the list');
});
test('the start reads one small prefix for each document, not every stored key', () => {
  assert.ok(page.includes("host.storage.list(`ydoc:${id}:w:`)"), 'the lease prefix of one document');
  assert.ok(!/host\.storage\.list\('ydoc:'\)/.test(page), 'never the whole ydoc: space (its chunks are large)');
  assert.ok(page.includes('.slice(0, 60)'), 'bounded');
});
test('a person not heard for 20 s is gone; the list draws again only on a change of the set', () => {
  assert.ok(page.includes('const EDITING_FRESH = 20000;') && page.includes('setInterval(sweepEditors, 5000)') && page.includes('clearInterval(sweepTimer)'), 'swept every 5 s');
  assert.ok(page.includes('const had = s.has(who);') && page.includes('return !had;'), 'a renewal of a known person is no change');
});
test('the stack: the SDK\'s, three pictures and a count; on the tile, the row, the reading view and the chips of a shared document', () => {
  assert.ok(page.includes('sdk-avatar-stack doc-live') && page.includes('keys.slice(0, 3)') && page.includes("el('span', 'sdk-badge-micro', `+${keys.length - 3}`)"), 'the stack and its count');
  assert.ok(page.includes("liveStack(rec.id, 'thumb-portrait')") && page.includes('const live = liveStack(rec.id); if (live) at.end.append(live);'), 'tile and row');
  assert.ok(html.includes('id="read-live"') && page.includes('function paintLive()'), 'the reading view');
  assert.ok(page.includes("li.append(portrait(x.key, x.name, 'co-portrait'));"), 'the chips of a shared document are pictures');
  assert.ok(css.includes('.doc-portrait[data-tint="blue"]') && css.includes('.doc-live'), 'each ringed in the person\'s own colour');
});
test('the picture of the last editor is no longer drawn', () => {
  assert.ok(!page.includes('portrait(rec.editedBy'), 'only the people editing now');
});

console.log(`documents live editors: ${passed} tests passed`);
