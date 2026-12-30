#!/usr/bin/env node
/*
 * check-whiteboard-open-object.mjs -- a search result (or a link) that points at a board opens that board (plan-global-search step 4).
 * Source read: this is not the page running. The manifest says the board kind opens (`open: true`), and the page answers
 * host.objects.onOpen for its own module and kind, only for a board it holds (a pointer it cannot read opens nothing, quietly),
 * and does so after it has started (a pointer that arrived while it loaded is delivered by the host once onOpen is set).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
const page = fs.readFileSync(path.join(dir, 'src', 'whiteboard.js'), 'utf8');
let passed = 0;
const test = (name, fn) => { try { fn(); passed += 1; } catch (err) { console.log(`FAIL ${name}\n  ${err.message}`); process.exitCode = 1; } };

test('the manifest says a board can be opened', () => {
  const k = manifest.refs.produces.find((p) => p.kind === 'board');
  assert.ok(k && k.open === true, 'board has open: true');
});
test('the page opens its own board on host.objects.onOpen, only one it holds', () => {
  const at = page.indexOf('host.objects.onOpen(');
  assert.ok(at > 0, 'onOpen is used');
  const body = page.slice(at, at + 400);
  assert.ok(body.includes('ref.module !== info.module.id') && body.includes("ref.kind !== 'board'"), 'own module and kind only');
  assert.ok(body.includes('session.visible') && body.includes('showBoard(ref.id)'), 'a board not held opens nothing; one held is shown');
  assert.ok(!/toast|note\(|showMsg/.test(body), 'no message when it cannot open');
});
test('onOpen is set after the page has started', () => {
  assert.ok(page.indexOf('host.objects.onOpen(') > page.indexOf("$('app').hidden = false"), 'after the app is shown');
});
if (!process.exitCode) console.log(`check-whiteboard-open-object: ${passed} passed`);
