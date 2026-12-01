#!/usr/bin/env node
/*
 * check-wait-helper.mjs -- the shared ways a live check waits, and the rule that a check does not carry its own copy:
 *   tools/lib/wait.mjs (issue #1344), for a server line, a file or any condition read here:
 *   - waitFor: resolves as soon as the condition is truthy and returns its value; takes an async condition; stops with the
 *     condition's own error when it throws; on timeout throws "waited <n> s for <what>"; the default ceiling is 30 s;
 *   - waitForOutput: waits for a server handle's output() to include a text, and its timeout names the text and shows the output;
 *   tools/lib/page-wait.mjs (issue #1350), for the state of a page in a browser tab:
 *   - waitForPage: the same poll with a page on the other end (a function (expr) => value, a tab with eval(expr), or a page
 *     with evaluate(expr)); takes a page expression or a function; a read that fails counts as "not yet"; `test` decides which
 *     value is the one; on timeout throws "waited <n> s for <what>" with the page's address and the start of what it shows;
 *     `soft` returns the last value instead, `onTimeout` is handed the error; the default ceiling is 30 s;
 *   - pageWaiter: the (expr, what, ms) helper bound to one page;
 *   the rule:
 *   - no tools/check-*.mjs file defines a wait helper of its own (waitFor, until, waitText, waitDialog, waitCall and the like:
 *     any `waitFor...`, `until...` or `wait<Word>`) whose body loops and pauses by hand, nor polls the server's output or its
 *     log lines in a hand-rolled sleep loop, except the ones in ALLOWED, each with its reason. A helper of that name that only
 *     hands on to the shared ones is fine.
 * Usage: node tools/check-wait-helper.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { waitFor, waitForOutput, DEFAULT_TIMEOUT_MS } from './lib/wait.mjs';
import { waitForPage, pageWaiter, PAGE_INTERVAL_MS } from './lib/page-wait.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));

// Files that keep a wait helper of their own on purpose, each with its reason. A new one is not added here to get a check
// through: it uses tools/lib/wait.mjs or tools/lib/page-wait.mjs.
export const ALLOWED = {
  'check-chat-attach.mjs': 'waitPosts counts the posts its own stand-in service has seen (not page state), and goes on either way when time runs out',
  'check-colour-picker.mjs': 'waitOpen and three until helpers count tries on a page or a frame; left as they are while the check is red for another reason, so the move could not be run green (issue #1350)',
  'check-external-calendars.mjs': 'until reads a server answer or an event stream (not page state) and hands back the last value for the check to assert on',
  'check-undo-page.mjs': 'until measures how long the rows take to change and returns that time; its ceiling is 30 s already',
};

// A wait helper a check defines for itself: waitFor, until, waitText, waitDialog, waitCall and the like.
const NAMED_WAIT = /(?:\b(?:const|let|var)\s+((?:waitFor|until)\w*|wait[A-Z]\w*)\s*=|\bfunction\s+((?:waitFor|until)\w*|wait[A-Z]\w*)\s*\()/;
const LOOP = /\b(?:for|while)\s*\(/;
const PAUSE = /setTimeout|\bsleep\(|\bwait\(|Date\.now\(\)/;
const LOOP_ON_SERVER = /\b(?:for|while)\s*\(.*(?:\boutput\(\)|\blogLines\(|\blines\(\))/;
const SLEEP = /setTimeout|\bsleep\(/;

// The text of the definition that starts on line i: that line and the ones after it until its brackets close (12 lines at most).
function definitionAt(lines, i) {
  let depth = 0;
  const out = [];
  for (let j = i; j < lines.length && j < i + 12; j += 1) {
    out.push(lines[j]);
    for (const ch of lines[j]) { if ('({['.includes(ch)) depth += 1; else if (')}]'.includes(ch)) depth -= 1; }
    if (depth <= 0 && j > i) break;
    if (depth <= 0 && /;\s*(?:\/\/.*)?$/.test(lines[j])) break;
  }
  return out.join('\n');
}

// The lines of a check that poll by hand: a named wait helper whose own body loops and pauses (one that only hands on to
// tools/lib/wait.mjs or tools/lib/page-wait.mjs is fine), or a sleep-loop on the server's output or log lines.
export function ownWaitLines(src) {
  const lines = src.split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (NAMED_WAIT.test(line)) { const body = definitionAt(lines, i); if (LOOP.test(body) && PAUSE.test(body)) hits.push(i + 1); }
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
await test('waitForPage reads a page expression through each shape of page and returns its value', async () => {
  const seen = [];
  const read = async (expr) => { seen.push(expr); return expr === 'window.ready' ? 'yes' : null; };
  assert.equal(await waitForPage(read, 'window.ready', { what: 'ready' }), 'yes');
  assert.equal(await waitForPage({ eval: read }, 'window.ready'), 'yes');
  assert.equal(await waitForPage({ evaluate: read }, 'window.ready'), 'yes');
  assert.deepEqual(seen, ['window.ready', 'window.ready', 'window.ready']);
  const error = await rejection(waitForPage({}, 'window.ready'));
  assert.match(error.message, /^waitForPage needs a page/);
});
await test('waitForPage counts a failed read as "not yet", takes a function, and `test` picks the value', async () => {
  let n = 0;
  const flaky = async () => { n += 1; if (n < 3) throw new Error('no page yet'); return n; };
  assert.equal(await waitForPage(flaky, 'x', { intervalMs: 5, timeoutMs: 5000 }), 3);
  let rows = 0;
  assert.equal(await waitForPage(flaky, () => (rows += 1), { test: (v) => v === 4, intervalMs: 5, timeoutMs: 5000 }), 4);
  assert.equal(await waitForPage(flaky, () => 0, { test: (v) => v === 0 }), 0, 'a falsy value the test accepts is returned');
  const boom = await rejection(waitForPage(flaky, () => { throw new Error('boom'); }, { timeoutMs: 5000 }));
  assert.equal(boom.message, 'boom', 'a function that throws stops the wait');
});
await test('waitForPage times out saying what, how long, where the page is and what it shows', async () => {
  assert.equal(PAGE_INTERVAL_MS, 100);
  const page = async (expr) => (expr === 'location.href' ? 'http://x.localhost:3152/login' : expr.includes('innerText') ? 'Sign in' : false);
  const error = await rejection(waitForPage(page, 'window.ready', { what: 'the page to be ready', timeoutMs: 60, intervalMs: 10 }));
  assert.equal(error.message, 'waited 0.06 s for the page to be ready\n  at http://x.localhost:3152/login\n  the page shows: Sign in');
  const unnamed = await rejection(waitForPage(page, 'window.ready', { timeoutMs: 20, intervalMs: 5 }));
  assert.match(unnamed.message, /^waited 0\.02 s for window\.ready\n/, 'an unnamed wait names its expression');
  const dead = await rejection(waitForPage(async () => { throw new Error('Target closed\nmore'); }, 'window.ready', { what: 'x', timeoutMs: 20, intervalMs: 5 }));
  assert.equal(dead.message, 'waited 0.02 s for x\n  the last read failed: Target closed', 'a page that cannot be read: no address, the read error');
});
await test('waitForPage: `soft` returns the last value, `onTimeout` is handed the error and the last value', async () => {
  assert.equal(await waitForPage(async () => 'half', 'x', { test: (v) => v === 'whole', soft: true, timeoutMs: 20, intervalMs: 5 }), 'half');
  const got = await waitForPage(async () => 'half', () => 'half', { what: 'the whole', test: (v) => v === 'whole', timeoutMs: 20, intervalMs: 5, onTimeout: (error, last) => [error.message.split('\n')[0], last] });
  assert.deepEqual(got, ['waited 0.02 s for the whole', 'half']);
});
await test('pageWaiter is (expr, what, ms) on one page, with the default ceiling unless a call gives one', async () => {
  const waitPage = pageWaiter(async (expr) => expr === 'yes');
  assert.equal(await waitPage('yes', 'yes'), true);
  const error = await rejection(waitPage('no', 'the no', 30));
  assert.match(error.message, /^waited 0\.03 s for the no$/);
});
await test('the detector finds a hand-rolled wait helper and a hand-rolled loop on the output, and passes the shared helpers', () => {
  assert.deepEqual(ownWaitLines('const waitFor = async (expr, what, ms = 15000) => {\n  const end = Date.now() + ms;\n  while (!(await evaluate(expr))) {\n    await sleep(80);\n  }\n};'), [1]);
  assert.deepEqual(ownWaitLines('const until = async (tab, expr, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await tab.eval(expr)) return true; await sleep(100); } return false; };'), [1]);
  assert.deepEqual(ownWaitLines('x\nasync function waitText(tab, sel, want) {\n  for (let i = 0; i < 40; i += 1) { if (await text(tab, sel) === want) return true; await sleep(100); }\n  return false;\n}'), [2]);
  assert.deepEqual(ownWaitLines('const waitDialog = async (tab, on) => { for (;;) { if (await open(tab) === on) return; await new Promise((r) => setTimeout(r, 50)); } };'), [1]);
  assert.deepEqual(ownWaitLines('x\nfor (let i = 0; i < 100 && !server.output().includes(t); i += 1) await new Promise((r) => setTimeout(r, 50));'), [2]);
  assert.deepEqual(ownWaitLines('while (lines().length < n) await sleep(20);'), [1]);
  assert.deepEqual(ownWaitLines("import { waitFor } from './lib/wait.mjs';\nawait waitForOutput(server, 'x');\nconst o = server.output().includes('y');"), []);
  assert.deepEqual(ownWaitLines('const waitFor = pageWaiter(evaluate);\nconst until = (tab, expr, ms) => waitForPage(tab, expr, { timeoutMs: ms, soft: true }).then(Boolean);\nfor (const x of list) await sleep(10);'), [], 'a helper that only hands on is fine, and a loop after it is not its body');
  assert.deepEqual(ownWaitLines('const waitCall = async (on) => { await waitForPage(tab, expr, { soft: true }); await sleep(700); };\nconst waited = Date.now() - t0;'), []);
});

const files = fs.readdirSync(TOOLS).filter((f) => /^check-.*\.mjs$/.test(f) && f !== 'check-wait-helper.mjs').sort();
const found = new Map(files.map((f) => [f, ownWaitLines(fs.readFileSync(path.join(TOOLS, f), 'utf8'))]).filter(([, hits]) => hits.length));
await test('no check carries its own wait helper or a sleep loop on the server output (use tools/lib/wait.mjs or tools/lib/page-wait.mjs)', () => {
  const bad = [...found].filter(([f]) => !ALLOWED[f]).map(([f, hits]) => `${f}:${hits.join(',')}`);
  assert.deepEqual(bad, [], `use waitFor or waitForOutput from './lib/wait.mjs', or waitForPage from './lib/page-wait.mjs' for a page, instead of waiting by hand: ${bad.join('; ')}`);
});
await test('every allowed file still has what it is allowed for', () => {
  const stale = Object.keys(ALLOWED).filter((f) => !found.has(f));
  assert.deepEqual(stale, [], `remove from ALLOWED: ${stale.join(', ')}`);
});

if (fails.length) { console.error(`check-wait-helper: ${fails.length} failed\n  ${fails.join('\n  ')}`); process.exit(1); }
console.log(`check-wait-helper: ${passed} checks passed (${files.length} checks scanned, ${found.size} keep a wait of their own, each with its reason)`);
