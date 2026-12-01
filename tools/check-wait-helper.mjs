#!/usr/bin/env node
/*
 * check-wait-helper.mjs -- the one shared way a live check waits (tools/lib/wait.mjs; issue #1344), and the rule that a check
 * does not carry its own copy:
 *   - waitFor: resolves as soon as the condition is truthy and returns its value; takes an async condition; stops with the
 *     condition's own error when it throws; on timeout throws "waited <n> s for <what>"; the default ceiling is 30 s;
 *   - waitForOutput: waits for a server handle's output() to include a text, and its timeout names the text and shows the output;
 *   - no tools/check-*.mjs file defines its own `waitFor`, nor polls the server's output or its log lines in a hand-rolled
 *     sleep loop, except the ones in ALLOWED, each with its reason.
 * Usage: node tools/check-wait-helper.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { waitFor, waitForOutput, DEFAULT_TIMEOUT_MS } from './lib/wait.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));

// Files that keep their own `waitFor` on purpose. Every one waits on the state of a page in a browser tab (a selector or an
// expression read over the browser's debugging protocol, with its own ceiling per step), not on a server line or an HTTP answer.
const PAGE = 'waits on page state in a browser tab (an expression or selector over the debugging protocol), not on a server line';
export const ALLOWED = {
  'check-first-password-console.mjs': PAGE,
  'check-first-password-page.mjs': PAGE,
  'check-github-follow.mjs': PAGE,
  'check-host-console-requests.mjs': PAGE,
  'check-host-console.mjs': PAGE,
  'check-schedule-board-editor.mjs': PAGE,
  'check-schedule-board-rows.mjs': PAGE,
  'check-schedule-board.mjs': PAGE,
  'check-schedule-fields.mjs': PAGE,
  'check-sdk-pick.mjs': PAGE,
  'check-server-log-manage.mjs': PAGE,
  'check-server-log-page.mjs': PAGE,
  'check-stacking.mjs': 'widens the browser tab\'s own waitFor to 45 s; page state, not a server line',
  'check-start-page.mjs': PAGE,
  'check-starter-offer-pages.mjs': PAGE,
};

const OWN_HELPER = /(?:\b(?:const|let|var)\s+waitFor\s*=|\bfunction\s+waitFor\b)/;
const LOOP_ON_SERVER = /\b(?:for|while)\s*\(.*(?:\boutput\(\)|\blogLines\(|\blines\(\))/;
const SLEEP = /setTimeout|\bsleep\(/;

// The lines of a check that define their own waitFor or sleep-loop on the server's output or log lines.
export function ownWaitLines(src) {
  const lines = src.split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (OWN_HELPER.test(line)) hits.push(i + 1);
    else if (LOOP_ON_SERVER.test(line) && lines.slice(i, i + 3).some((l) => SLEEP.test(l))) hits.push(i + 1);
  });
  return hits;
}

let passed = 0;
const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } }
const rejection = async (promise) => { try { await promise; } catch (error) { return error; } throw new Error('it did not throw'); };

await test('resolves at once for a true condition, with its value', async () => {
  const started = Date.now();
  assert.equal(await waitFor(() => 'ready', { what: 'x' }), 'ready');
  assert.ok(Date.now() - started < 40, 'no sleep first');
});
await test('resolves as soon as the condition turns true, long before the ceiling', async () => {
  let n = 0;
  const started = Date.now();
  assert.equal(await waitFor(() => (n += 1) >= 3 && n, { what: 'three tries', intervalMs: 5, timeoutMs: 5000 }), 3);
  assert.ok(Date.now() - started < 1000);
});
await test('takes an async condition', async () => {
  let n = 0;
  assert.deepEqual(await waitFor(async () => { n += 1; return n > 2 ? { n } : null; }, { what: 'an answer', intervalMs: 5 }), { n: 3 });
});
await test('times out saying what it waited for and how long', async () => {
  const error = await rejection(waitFor(() => false, { what: 'the server to print "Applied"', timeoutMs: 100, intervalMs: 10 }));
  assert.equal(error.message, 'waited 0.1 s for the server to print "Applied"');
});
await test('the default ceiling is 30 s and the wait names the condition when none is given', async () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 30000);
  const error = await rejection(waitFor(() => 0, { timeoutMs: 20, intervalMs: 5 }));
  assert.match(error.message, /^waited 0\.02 s for the condition$/);
});
await test('a condition that throws stops the wait with its own error', async () => {
  const error = await rejection(waitFor(() => { throw new Error('boom'); }, { what: 'x', timeoutMs: 5000 }));
  assert.equal(error.message, 'boom');
  const asyncError = await rejection(waitFor(async () => { throw new Error('async boom'); }, { what: 'x', timeoutMs: 5000 }));
  assert.equal(asyncError.message, 'async boom');
});
await test('waitForOutput sees text that arrives later and returns', async () => {
  let out = 'starting';
  setTimeout(() => { out += '\n[dice] Applied the "games" template'; }, 30);
  await waitForOutput({ output: () => out }, '[dice] Applied the "games" template', { timeoutMs: 5000, intervalMs: 5 });
});
await test('waitForOutput times out naming the text and showing what the server did print', async () => {
  const error = await rejection(waitForOutput({ output: () => 'only this' }, 'the line', { timeoutMs: 50, intervalMs: 5 }));
  assert.match(error.message, /^waited 0\.05 s for the server to print "the line"\nonly this$/);
});
await test('the detector finds an own waitFor and a hand-rolled loop on the output, and passes the shared helper', () => {
  assert.deepEqual(ownWaitLines('const waitFor = async (text) => {\n};'), [1]);
  assert.deepEqual(ownWaitLines('x\nfor (let i = 0; i < 100 && !server.output().includes(t); i += 1) await new Promise((r) => setTimeout(r, 50));'), [2]);
  assert.deepEqual(ownWaitLines('while (lines().length < n) await sleep(20);'), [1]);
  assert.deepEqual(ownWaitLines("import { waitFor } from './lib/wait.mjs';\nawait waitForOutput(server, 'x');\nconst o = server.output().includes('y');"), []);
});

const files = fs.readdirSync(TOOLS).filter((f) => /^check-.*\.mjs$/.test(f) && f !== 'check-wait-helper.mjs').sort();
const found = new Map(files.map((f) => [f, ownWaitLines(fs.readFileSync(path.join(TOOLS, f), 'utf8'))]).filter(([, hits]) => hits.length));
await test('no check carries its own waitFor or a sleep loop on the server output (use tools/lib/wait.mjs)', () => {
  const bad = [...found].filter(([f]) => !ALLOWED[f]).map(([f, hits]) => `${f}:${hits.join(',')}`);
  assert.deepEqual(bad, [], `import { waitFor, waitForOutput } from './lib/wait.mjs' instead of waiting by hand: ${bad.join('; ')}`);
});
await test('every allowed file still has what it is allowed for', () => {
  const stale = Object.keys(ALLOWED).filter((f) => !found.has(f));
  assert.deepEqual(stale, [], `remove from ALLOWED: ${stale.join(', ')}`);
});

if (fails.length) { console.error(`check-wait-helper: ${fails.length} failed\n  ${fails.join('\n  ')}`); process.exit(1); }
console.log(`check-wait-helper: ${passed} checks passed (${files.length} checks scanned, ${found.size} keep their own page-state wait)`);
