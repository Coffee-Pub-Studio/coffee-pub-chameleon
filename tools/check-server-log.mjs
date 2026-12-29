#!/usr/bin/env node
/*
 * check-server-log.mjs -- the server log (documentation/plans/plan-server-log.md, steps 1, 3, 5, 6 and 7).
 *
 * In this process (server/server-log.js):
 *   - scrub() takes out every token shape (gh[pousr]_, github_pat_, Bearer and Basic values, a JWT, runs of 32 or more hex or
 *     base64 characters), a query, code=, state=, password, an e-mail address and a URL's userinfo, and cuts to 200 characters;
 *   - a line keeps only its named fields, each cleaned; its ref is 6 characters of the alphabet; times only go forward;
 *   - repeats within a minute are one line (the same ref answered), and the next line after the minute carries `count`;
 *   - a GitHub link's step lines (`fold: false`) are each written, three attempts in a minute as three full sets, up to
 *     UNFOLDED_MAX (20) a minute for one person, then they fold; refusals, other github lines and other areas still fold;
 *   - with a fake clock, a day's file older than 30 days is deleted whole and a younger one kept;
 *   - a day's file stops at 2 MB with exactly one "full" line, and later lines are not written (but still said on the console);
 *   - the address tag: the same for one address all day, another the next day, never the address, none without a key;
 *   - the page: newest first, 100 at a time with `more`, `before`, and the area, level and search filters;
 *   - the agents' log still keeps and pages its day files through the shared piece.
 * Live, on a single install with the GitHub app and the test stand-in (tools/lib/github-link-fake.mjs for the sign-in half):
 *   - a person's link: begun, back from GitHub, sent on, linked, each a line of the person's key and role; pressed three times
 *     in a minute, three full sets of those lines; a Link pressed 25 times in a minute, 20 lines; refused on GitHub,
 *     GET /user failing, an unknown state and a return with nobody signed in each leave a line, and the reference on the page
 *     is that line's;
 *   - a space's link: begun, back, the repositories read, followed; the installations list failing leaves a line and the
 *     page's reference is its;
 *   - the pull failing (GitHub's status) and working again, a change GitHub did not accept (never its message nor the text
 *     sent), and GitHub's rate limit (until when);
 *   - no code, state, completion secret, link id, user or refresh token, verifier, client secret, installation token,
 *     password, session, agent or guest token, GitHub login or id, or text sent is in any file under server-log/, any answer
 *     of the log's routes, any refusal page or the server's output;
 *   - who reads GET /api/server-log: the admin (200, `Cache-Control: no-store`, no `env`); a member, a guest and an agent get
 *     403, nobody 401; a bad area, level, q or before is 400.
 *   - step 3, the sign-in lines: a wrong password is one `signin` line of the account's key and role (repeats within the
 *     minute folded), never the password or the username typed; an unknown account is a line naming nobody, and its answer
 *     (status, body, headers) is the wrong password's; a second step that ended, a wrong guest link (page and join), a gone
 *     invite, the sign-in server's authorize page for an unknown app (its reference is its line) and a refused token request
 *     each leave a line; the limiter's line is written once when it starts refusing (six refusals, one line, said once), and
 *     after the minute the next refusal is a line with the count of those folded (this waits out the minute);
 * Live, on the host below (step 3): the console's wrong password (the host admin's key) and unknown account (nobody) are the
 *   host's lines and answered alike; an environment's wrong password and first-password link are its owner's only, never
 *   another owner's or a member's; the host admin reads all four; no typed value is in any file, answer or the output.
 *   - step 5: a body in a charset the parser can't read reaches the last-resort handler: 500 'server error' with a ref that is
 *     a `server` line (the route's shape, the account, never what was sent); a write from another site is one `refused` line
 *     for three (403, the answer as it was); a body over 64 KB is a `refused` 413 line; a module's value over 400 KB is a
 *     `modules` line with the module's id, and a 409 conflict writes nothing; none of what was typed or sent is anywhere.
 * Live, on a host with environments (BASE_DOMAIN=localhost) and no GitHub app:
 *   - a refused link in two environments and an unknown back address on the product host: each environment's owner reads only
 *     their own lines; the host admin reads all of them (log=all), the host's own (log=host) and one environment's
 *     (log=<slug>), every line with its `env`; an unknown slug is 404, the console signed out 401, a member 403.
 *   - step 5: another site's write in an environment is that environment's line (its owner's role), never another's; on the
 *     console it is the host's line, of the host admin.
 *
 * Step 6, in this process: a start's lines are held until the log is opened, and a start that stops writes them only into a log
 *   folder that is there already; a log folder that can't be written never throws (said once, lines to the console only), nor
 *   does a console that throws; storageLine() hands on the file, the reason and the error's code only; the module data, the
 *   weather (over its cap) and the access requests (set aside) say so, never what the file holds.
 * Step 6, live: a normal start is one `startup` info line with the version and the on/off flags (LiveKit, the GitHub app,
 *   BASE_DOMAIN, agents, set-up agents, agreements), and its configuration warnings are fixed sentences; on a host, an
 *   environment's app.json full of garbage is one `storage` line in its own log naming `app.json`, an access.json set aside is
 *   its owner's line, the GitHub app's key file that can't be read is a host line, and a restore of a copy is a line in the
 *   host's log and the environment's, whose own log is kept through it (lines from before and after the backup), through a
 *   restore that fails half way, never replaced by an older log the host's backup carries, and through an owner's copy's restore; no planted LiveKit secret, GitHub client secret, key (inline or its file's contents and
 *   path), password, session, garbage or absolute path is in any server-log file or log answer (nor the secrets on the output);
 *   a server-log that is a file does not stop the server (said once); a port in use is a `startup` error line; a start that
 *   stops on its configuration in a new data folder writes nothing.
 * Step 7, live (POST /api/page-report, server/page-report.js): a csp-report and a reports+json report are each a `page` warn line
 *   with the fixed reason, our route's shape and the directive (with what was blocked as one word), nobody's, with the address's
 *   tag; a report about another host's page and a report of another type make none; ten identical reports in a minute are one
 *   line, and the next after the minute carries the count of the nine; a body over 8 KB is 413, an unreadable one 400, another
 *   Content-Type 415, none with a line; from 30 a minute an address gets 429 with one `refused` line; the sign-in page, the
 *   shell and a refusal page carry the framing policy that names the route (report-uri); nobody signed in gets 401 on the log,
 *   a member 403; the planted token, secret, query, hash, referrer, script sample and other site are in no line, answer or the
 *   output. On the host: a report is a line in the log of the environment its address names, the console's is the host's, an
 *   address that is no environment and a report about another environment's page make none.
 * Not checked here: a real GitHub round trip, and whether a real browser sends a report for a given block (they need a real
 *   host and GitHub; a frame block was tried by hand in headless Chromium, see server/page-report.js).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { linkFake, linkThrough, followFrom, doneOf } from './lib/github-link-fake.mjs';
import { waitFor } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = require(path.join(ROOT, 'server', 'server-log.js'));
const { AgentLog } = require(path.join(ROOT, 'server', 'agent-log.js'));
const { zipFiles } = require(path.join(ROOT, 'server', 'module-build.js'));
const yauzl = require(path.join(ROOT, 'node_modules', 'yauzl'));

let n = 0;
const say = (...a) => console.log('check-server-log:', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const test = async (name, fn) => { try { await fn(); n += 1; } catch (err) { console.error(`check-server-log: ${name}: ${err.stack || err.message}`); process.exit(1); } };
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `check-server-log-${name}-`));
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);
const quiet = { log() {}, warn() {}, error() {} };
const DAY = 86400000;

// --- in this process -----------------------------------------------------------------------------------------------------------

await test('scrub() takes out every shape of a secret', () => {
  const hex = crypto.randomBytes(20).toString('hex');
  const b64 = crypto.randomBytes(32).toString('base64url');
  const shapes = {
    'a personal token': 'ghp_abcDEF0123456789abcDEF0123456789ab',
    'an OAuth token': 'gho_Zx9yW8vU7tS6rQ5pO4nM3lK2',
    'a user token': 'ghu_0011aabbccddeeff',
    'an installation token': 'ghs_X1Y2Z3',
    'a refresh token': 'ghr_refreshMe42',
    'a fine-grained token': 'github_pat_11ABCDEFG0123456789_abcdefghijklmnop',
    'a bearer value': 'Bearer opensesame42',
    'a basic value': 'Basic dXNlcjpwYXNz',
    'a JWT': 'eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiJ4In0.c2lnbmF0dXJl',
    '40 hex characters': hex,
    '43 base64 characters': b64,
  };
  for (const [what, secret] of Object.entries(shapes)) {
    const out = LOG.scrub(`failed with ${secret} at the end`);
    assert.ok(!out.includes(secret) && out.includes('[removed]'), `${what}: ${out}`);
    assert.ok(out.startsWith('failed with') && out.endsWith('at the end'), `${what}: the rest kept: ${out}`);
  }
  const cases = [
    ['https://api.github.com/user?code=abc123&state=xyz789', ['abc123', 'xyz789']],
    ['the exchange code=c0de42 was refused', ['c0de42']],
    ['state=st4te99, and more', ['st4te99']],
    ['password: hunter2 was wrong', ['hunter2', 'password']],
    ['client_secret=sh-h-h', ['sh-h-h']],
    ['sent to someone@example.test today', ['someone@example.test']],
    ['https://user:pa55@github.example/x', ['user:pa55', 'pa55']],
    ['done=d0n3 link=x', ['d0n3']],
  ];
  for (const [text, gone] of cases) {
    const out = LOG.scrub(text);
    for (const g of gone) assert.ok(!out.includes(g), `${text} -> ${out} still has ${g}`);
  }
  assert.equal(LOG.scrub('x'.repeat(10) + ' '.repeat(5) + 'word '.repeat(100)).length, 200, 'cut to 200');
  assert.equal(LOG.scrub('GitHub did not answer.'), 'GitHub did not answer.', 'a plain sentence is kept');
  assert.equal(LOG.scrub(null), '');
  assert.equal(LOG.scrub({ token: 'ghp_x' }), '');
});

await test('errorDetail() keeps an error\'s kind, code and words, never what it quotes', () => {
  let parsed = null;
  try { JSON.parse('{"text": "typed words here"'); } catch (err) { parsed = err; }
  const json = LOG.errorDetail(parsed);
  assert.ok(json.startsWith('SyntaxError: ') && !json.includes('typed words'), json);
  const file = Object.assign(new Error("ENOENT: no such file or directory, open '/data/people/Ann Marker.json'"), { code: 'ENOENT' });
  assert.equal(LOG.errorDetail(file), 'ENOENT: no such file or directory, open [removed]');
  let prop = null;
  try { null.secretName; } catch (err) { prop = err; }
  assert.ok(!LOG.errorDetail(prop).includes('secretName') && LOG.errorDetail(prop).startsWith('TypeError: '), LOG.errorDetail(prop));
  assert.equal(LOG.errorDetail(new Error("The module's data can't be read.")), "The module's data can't be read.", 'an apostrophe is not a quote');
  assert.equal(LOG.errorDetail('a plain failure'), 'a plain failure');
  assert.equal(LOG.errorDetail(null), '');
  assert.equal(LOG.errorDetail(42), '');
});

await test('a line keeps only its named fields, cleaned; refs from the alphabet; times go forward', () => {
  const dir = tmp('fields');
  const said = [];
  const out = { log: (t) => said.push(t), warn: (t) => said.push(t), error: (t) => said.push(t) };
  let clock = Date.parse('2026-11-29T10:00:00Z');
  const log = new LOG.ServerLog(dir, { now: () => clock, env: 'acme', out });
  const ref = log.write({ area: 'github', level: 'warn', who: 'abcd1234', role: 'owner', method: 'GET', route: '/api/issues-link/back', status: 400, reason: 'A fixed sentence.', detail: 'boom ghu_secretsecret ?code=1', space: 'S1', module: 'schedule', token: 'ghp_planted', body: 'planted body', login: 'octo', ip: '203.0.113.9' });
  assert.match(ref, LOG.REF_RE);
  const ref2 = log.write({ area: 'github', level: 'info', who: 'Not A Key!', role: 'king', method: 'get /x', route: '/api/x?token=1', status: 9999, space: 'no spaces here', module: 'Bad Id', reason: 'Another.' });
  assert.notEqual(ref, ref2);
  assert.equal(log.write({ area: 'nowhere', level: 'warn', reason: 'x' }), null, 'an unknown area writes nothing');
  assert.equal(log.write({ area: 'github', level: 'loud', reason: 'x' }), null, 'an unknown level writes nothing');
  const lines = fs.readFileSync(path.join(dir, 'server-log', '2026-11-29.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  const keys = ['at', 'ref', 'area', 'level', 'env', 'who', 'role', 'method', 'route', 'status', 'reason', 'detail', 'space', 'module', 'addr', 'count'];
  for (const l of lines) assert.deepEqual(Object.keys(l), keys, 'exactly the record\'s fields, in order');
  assert.deepEqual([lines[0].env, lines[0].who, lines[0].role, lines[0].method, lines[0].route, lines[0].status, lines[0].space, lines[0].module, lines[0].addr], ['acme', 'abcd1234', 'owner', 'GET', '/api/issues-link/back', 400, 'S1', 'schedule', null], 'no key, no addr');
  assert.ok(!lines[0].detail.includes('ghu_') && !lines[0].detail.includes('code=1'), lines[0].detail);
  assert.deepEqual([lines[1].who, lines[1].role, lines[1].method, lines[1].route, lines[1].status, lines[1].space, lines[1].module], [null, null, null, null, null, null, null], 'every bad value dropped');
  assert.ok(lines[1].at > lines[0].at, 'a later time for the second line of the same millisecond');
  const text = fs.readFileSync(path.join(dir, 'server-log', '2026-11-29.jsonl'), 'utf8');
  for (const planted of ['ghp_planted', 'planted body', 'octo', '203.0.113.9', 'ghu_secret']) assert.ok(!text.includes(planted), `${planted} in the file`);
  assert.equal(said.length, 2, 'each line said on the console');
  assert.match(said[0], new RegExp(`^\\[acme\\] github warn ${ref}: A fixed sentence\\.`));
  for (const planted of ['ghp_planted', 'planted body', 'octo', '203.0.113.9', 'ghu_secret']) assert.ok(!said.join('\n').includes(planted), `${planted} on the console`);
  const mode = fs.statSync(path.join(dir, 'server-log', '2026-11-29.jsonl')).mode & 0o777;
  assert.equal(mode, 0o600, 'the file is 0600');
  clock += 1;
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('repeats within a minute are one line; the next after the minute carries count', () => {
  const dir = tmp('repeats');
  let clock = Date.parse('2026-11-29T10:00:00Z');
  const log = new LOG.ServerLog(dir, { now: () => clock, out: quiet });
  const one = { area: 'github', level: 'warn', reason: 'The same.', route: '/api/me/github', who: 'abcd1234', status: 409 };
  const first = log.write(one);
  for (let i = 0; i < 5; i += 1) { clock += 1000; assert.equal(log.write(one), first, 'a repeat answers the first line\'s ref'); }
  clock += 1000;
  const other = log.write({ ...one, who: 'efgh5678' });
  assert.notEqual(other, first, 'another person is another line');
  clock += 60 * 1000;
  const after = log.write(one);
  assert.notEqual(after, first);
  const lines = log.entries().entries;
  assert.equal(lines.length, 3);
  assert.deepEqual([lines[0].ref, lines[0].count], [after, 5], 'the line after the minute says how many were left out');
  assert.deepEqual([lines[2].ref, lines[2].count], [first, null]);
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('a GitHub link\'s steps (fold: false) are each a line, up to the cap a minute for one person; then they fold, and other lines fold as before', () => {
  const dir = tmp('unfolded');
  let clock = Date.parse('2026-11-29T10:00:00Z');
  const log = new LOG.ServerLog(dir, { now: () => clock, out: quiet });
  const step = (reason, who = 'abcd1234') => ({ area: 'github', level: 'info', fold: false, reason, route: '/api/me/github', who, role: 'member' });
  const steps = ['Begun.', 'Back.', 'Sent on.', 'Linked.'];
  const refs = [];
  for (let attempt = 0; attempt < 3; attempt += 1) for (const s of steps) { clock += 500; refs.push(log.write(step(s))); }
  assert.equal(new Set(refs).size, 12, 'three attempts in a minute: twelve lines, each its own ref');
  assert.deepEqual(log.entries().entries.reverse().map((l) => l.reason), [...steps, ...steps, ...steps], 'each attempt reads start to finish');
  // A flood: the cap counts every step line of the person in the minute; past it they fold into the last line like it.
  const flood = [];
  for (let i = 0; i < 30; i += 1) { clock += 100; flood.push(log.write(step('Begun.'))); }
  const written = LOG.UNFOLDED_MAX - 12;
  assert.equal(new Set(flood.slice(0, written)).size, written, `up to the cap (${LOG.UNFOLDED_MAX}) each is a line`);
  assert.ok(flood.slice(written).every((r) => r === flood[written - 1]), 'past the cap they fold into the last');
  assert.equal(log.entries().entries.length, LOG.UNFOLDED_MAX, 'the log holds the cap\'s lines and no more');
  // Another person has their own cap; a line without fold: false still folds, in github as in any area.
  clock += 100;
  const other = log.write(step('Begun.', 'efgh5678'));
  assert.notEqual(other, flood[0]);
  const warn = { area: 'github', level: 'warn', reason: 'Refused.', route: '/api/me/github', who: 'efgh5678', status: 403 };
  const w1 = log.write(warn);
  clock += 100;
  assert.equal(log.write(warn), w1, 'a refusal folds');
  const signin = { area: 'signin', level: 'info', reason: 'Signed in.', route: '/api/login', who: 'efgh5678' };
  const s1 = log.write(signin);
  assert.equal(log.write(signin), s1, 'another area\'s info line folds');
  const plain = { area: 'github', level: 'info', reason: 'A pull works again.', who: 'efgh5678' };
  const p1 = log.write(plain);
  assert.equal(log.write(plain), p1, 'a github info line without fold: false folds');
  // After the minute the cap begins again, and the first line carries the count of those folded.
  clock += 60 * 1000;
  const next = log.write(step('Begun.'));
  const top = log.entries().entries[0];
  assert.deepEqual([top.ref, top.count], [next, 30 - written], 'the next after the minute counts the folded steps');
  assert.notEqual(log.write(step('Begun.')), next, 'and the cap is open again');
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('a day past 30 is deleted whole; a younger one kept', () => {
  const dir = tmp('days');
  let clock = Date.parse('2026-10-01T12:00:00Z');
  const log = new LOG.ServerLog(dir, { now: () => clock, out: quiet });
  log.write({ area: 'github', level: 'warn', reason: 'Old.' });
  clock = Date.parse('2026-10-10T12:00:00Z');
  log.write({ area: 'github', level: 'warn', reason: 'Younger.' });
  const files = () => fs.readdirSync(path.join(dir, 'server-log')).sort();
  assert.deepEqual(files(), ['2026-10-01.jsonl', '2026-10-10.jsonl']);
  clock = Date.parse('2026-11-01T12:00:00Z'); // 31 days after the first
  log.write({ area: 'github', level: 'warn', reason: 'Now.' });
  assert.deepEqual(files(), ['2026-10-10.jsonl', '2026-11-01.jsonl'], 'the 31-day-old file went at the day\'s first line');
  // A server started later prunes at start too.
  new LOG.ServerLog(dir, { now: () => Date.parse('2026-11-12T00:00:00Z'), out: quiet });
  assert.deepEqual(files(), ['2026-11-01.jsonl']);
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('a day\'s file stops at 2 MB with one "full" line; later lines are said but not written', () => {
  const dir = tmp('full');
  let clock = Date.parse('2026-11-29T00:00:00Z');
  const said = [];
  const log = new LOG.ServerLog(dir, { now: () => clock, out: { log() {}, warn: (t) => said.push(t), error() {} } });
  const file = path.join(dir, 'server-log', '2026-11-29.jsonl');
  let i = 0;
  let refused = 0;
  while (refused < 3 && i < 20000) {
    clock += 1;
    i += 1;
    const ref = log.write({ area: 'github', level: 'warn', reason: `Line ${i} ${'x'.repeat(250)}`, who: `k${String(i).padStart(7, '0')}` });
    if (ref === null) refused += 1;
  }
  const size = fs.statSync(file).size;
  assert.ok(size <= LOG.DAY_MAX_BYTES + 400, `the file stopped near 2 MB (${size})`);
  assert.ok(size > LOG.DAY_MAX_BYTES - 1000, `and used it (${size})`);
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const full = lines.filter((l) => l.reason === LOG.FULL);
  assert.equal(full.length, 1, 'exactly one full line');
  assert.deepEqual([full[0].area, full[0].level], ['storage', 'warn']);
  assert.equal(lines[lines.length - 1].reason, LOG.FULL, 'the full line is the last');
  assert.ok(said.some((t) => t.includes(`Line ${i} `)), 'a dropped line is still said on the console');
  // The next day starts again; a server started later reads the size back and stays full.
  const again = new LOG.ServerLog(dir, { now: () => clock, out: quiet });
  assert.equal(again.write({ area: 'github', level: 'warn', reason: 'One more.' }), null, 'a restarted server sees the day is full');
  assert.equal(fs.readFileSync(file, 'utf8').trim().split('\n').filter((l) => l.includes(LOG.FULL)).length, 2, 'and says so once itself');
  clock += DAY;
  assert.match(log.write({ area: 'github', level: 'warn', reason: 'A new day.' }), LOG.REF_RE, 'a new day is written');
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('the address tag: the same all day, another the next, never the address, none without a key', () => {
  const dir = tmp('addr');
  let clock = Date.parse('2026-11-29T01:00:00Z');
  const key = crypto.randomBytes(32).toString('hex');
  const log = new LOG.ServerLog(dir, { now: () => clock, addrKey: () => key, out: quiet });
  const a = log.tag('198.51.100.7', '2026-11-29');
  assert.match(a, /^[23456789A-HJ-NP-Z]{8}$/);
  assert.equal(log.tag('198.51.100.7', '2026-11-29'), a, 'the same address, the same day');
  assert.notEqual(log.tag('198.51.100.8', '2026-11-29'), a, 'another address');
  assert.notEqual(log.tag('198.51.100.7', '2026-11-30'), a, 'the next day');
  assert.equal(log.tag('not an address', '2026-11-29'), null);
  assert.equal(new LOG.ServerLog(dir, { addrKey: null, out: quiet, prune: false }).tag('198.51.100.7', '2026-11-29'), null, 'no key, no tag');
  log.write({ area: 'github', level: 'warn', reason: 'From an address.', ip: '198.51.100.7' });
  clock += 3600000;
  log.write({ area: 'github', level: 'warn', reason: 'From an address again.', ip: '198.51.100.7' });
  const lines = log.entries().entries;
  assert.equal(lines[0].addr, lines[1].addr);
  assert.ok(!fs.readFileSync(path.join(dir, 'server-log', '2026-11-29.jsonl'), 'utf8').includes('198.51.100'), 'never the address');
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('the page: newest first, 100 with more, before, and the filters', () => {
  const dir = tmp('page');
  let clock = Date.parse('2026-11-27T00:00:00Z');
  const log = new LOG.ServerLog(dir, { now: () => clock, out: quiet });
  const refs = [];
  for (let i = 0; i < 150; i += 1) {
    clock += 20 * 60 * 1000; // across three days
    refs.push(log.write({ area: i % 3 ? 'github' : 'storage', level: ['info', 'warn', 'error'][i % 3], reason: `Line ${i}.`, who: `key${String(i).padStart(4, '0')}`, route: i === 7 ? '/api/me/github' : null }));
  }
  const first = log.entries();
  assert.equal(first.entries.length, 100);
  assert.equal(first.more, true);
  assert.equal(first.entries[0].ref, refs[149], 'newest first');
  const next = log.entries({ before: Date.parse(first.entries[99].at) });
  assert.deepEqual([next.entries.length, next.more], [50, false]);
  assert.equal(next.entries[49].ref, refs[0]);
  assert.ok(log.entries({ area: 'storage' }).entries.every((l) => l.area === 'storage'));
  assert.equal(log.entries({ area: 'storage' }).entries.length, 50);
  const problems = log.entries({ levels: ['warn', 'error'] }).entries;
  assert.equal(problems.length, 100);
  assert.ok(problems.every((l) => l.level !== 'info'));
  assert.deepEqual(log.entries({ q: refs[42].toLowerCase() }).entries.map((l) => l.ref), [refs[42]], 'by ref, any case');
  assert.deepEqual(log.entries({ q: 'key0042' }).entries.map((l) => l.ref), [refs[42]], 'by account key');
  assert.deepEqual(log.entries({ q: 'me/github' }).entries.map((l) => l.ref), [refs[7]], 'by route');
  assert.deepEqual(log.entries({ q: 'Line 13.' }).entries.map((l) => l.ref), [refs[13]], 'by reason');
  const merged = LOG.mergePages([log.entries({ area: 'storage' }), log.entries({ area: 'github' })]);
  assert.deepEqual([merged.entries.length, merged.more], [100, true]);
  assert.ok(merged.entries.every((l, i) => i === 0 || merged.entries[i - 1].at > l.at), 'merged newest first');
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('the agents\' log keeps and pages its day files through the shared piece', () => {
  const dir = tmp('agentlog');
  let clock = Date.parse('2026-10-01T00:00:00Z');
  const log = new AgentLog(dir, { now: () => clock });
  log.write({ agent: 'abcd1234', method: 'GET', route: '/api/agent/me', status: 200, kind: 'read' });
  clock = Date.parse('2026-11-01T00:00:00Z');
  for (let i = 0; i < 120; i += 1) { clock += 1000; log.write({ agent: 'abcd1234', method: 'GET', route: '/api/agent/me', status: 200, kind: 'read' }); }
  const page = log.entriesOf('abcd1234');
  assert.deepEqual([page.entries.length, page.more], [100, true]);
  assert.equal('agent' in page.entries[0], false);
  assert.equal(new AgentLog(dir, { now: () => clock }).usedToday('abcd1234').read, 120, 'the day\'s reads read back from its file');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'agent-log', 'abcd1234')), ['2026-11-01.jsonl'], 'the 31-day-old file was pruned on the new day');
  assert.equal((fs.statSync(path.join(dir, 'agent-log', 'abcd1234', '2026-11-01.jsonl')).mode & 0o777), 0o600);
  assert.deepEqual(log.entriesOf('../x'), { entries: [], more: false }, 'no folder for a key that is none');
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- step 6, in this process: the start's held lines, a log that can't be written, storage lines --------------------------------

await test('step 6: a start\'s lines are held until open(), and close() writes them only where a log folder already is', () => {
  const said = [];
  const out = { log: (t) => said.push(t), warn: (t) => said.push(t), error: (t) => said.push(t) };
  const fresh = path.join(tmp('hold'), 'data');
  const held = new LOG.ServerLog(fresh, { env: 'host', hold: true, out });
  const ref = held.write({ area: 'startup', level: 'warn', reason: 'A warning at start.' });
  assert.ok(LOG.REF_RE.test(ref) && said.some((t) => t.includes(ref)), 'said at once, with its ref');
  assert.ok(!fs.existsSync(fresh), 'nothing written while held: not even the data folder');
  held.close();
  assert.ok(!fs.existsSync(fresh), 'a start that stops makes no folder');
  const there = tmp('hold-there');
  fs.mkdirSync(path.join(there, 'server-log'));
  const stopping = new LOG.ServerLog(there, { hold: true, out: null });
  stopping.write({ area: 'startup', level: 'error', reason: 'The port is already in use, so the server did not start.' });
  stopping.close();
  assert.deepEqual(stopping.entries().entries.map((l) => l.reason), ['The port is already in use, so the server did not start.'], 'into a log folder that is there already');
  const going = new LOG.ServerLog(fresh, { hold: true, out: null });
  const first = going.write({ area: 'startup', level: 'warn', reason: 'Before the folder.' });
  assert.equal(going.open(), true);
  going.write({ area: 'startup', level: 'info', reason: 'The server started.' });
  assert.deepEqual(going.entries().entries.map((l) => [l.reason, l.ref === first]), [['The server started.', false], ['Before the folder.', true]], 'the held line written by open(), in order');
  for (const d of [path.dirname(fresh), there]) fs.rmSync(d, { recursive: true, force: true });
});

await test('step 6: a log folder that can\'t be written never throws: said once, the lines to the console only', () => {
  const dir = tmp('unwritable');
  fs.writeFileSync(path.join(dir, 'server-log'), 'a file where the folder goes');
  const said = [];
  const out = { log: (t) => said.push(t), warn: (t) => said.push(t), error: (t) => said.push(t) };
  const log = new LOG.ServerLog(dir, { hold: true, out });
  log.write({ area: 'startup', level: 'warn', reason: 'Held.' });
  assert.equal(log.open(), false, 'open() says it can\'t be written');
  for (let i = 0; i < 5; i += 1) assert.doesNotThrow(() => log.write({ area: 'storage', level: 'error', reason: `Line ${i}.` }));
  assert.equal(said.filter((t) => /cannot be written|could not be written/.test(t)).length, 1, `said once: ${said.join(' | ')}`);
  assert.ok(said.some((t) => t.includes('Line 4.')), 'every line still said on the console');
  assert.ok(!said.some((t) => t.includes(dir)), 'never the folder\'s path');
  const unopened = new LOG.ServerLog(dir, { out });
  assert.doesNotThrow(() => unopened.write({ area: 'storage', level: 'warn', reason: 'Not held.' }), 'a log that is not held fails quietly too');
  const loud = new LOG.ServerLog(tmp('loud'), { out: { log() { throw new Error('console gone'); }, warn() { throw new Error('console gone'); }, error() { throw new Error('console gone'); } } });
  assert.doesNotThrow(() => loud.write({ area: 'startup', level: 'info', reason: 'A console that throws.' }), 'nor when the console throws');
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('step 6: storageLine() hands its sink the file, the reason and the error\'s code only; a sink that throws is nothing', () => {
  const got = [];
  LOG.setStorageSink((line) => got.push(line));
  const err = Object.assign(new Error("ENOSPC: no space left on device, write '/home/someone/data/app.json' contents-marker-5150"), { code: 'ENOSPC', syscall: 'write' });
  LOG.storageLine({ file: '/data/app.json', reason: LOG.writeReason(err), err, level: 'error', module: 'todo' });
  assert.deepEqual(got, [{ file: '/data/app.json', aside: null, reason: LOG.STORAGE_SAY.diskFull, code: 'ENOSPC', level: 'error', module: 'todo', space: null, who: null }]);
  assert.ok(LOG.diskError(err) && !LOG.diskError(new Error('x')) && LOG.writeReason({ code: 'EROFS' }) === LOG.STORAGE_SAY.locked && LOG.writeReason({}) === LOG.STORAGE_SAY.writeFailed);
  LOG.setStorageSink(() => { throw new Error('sink gone'); });
  assert.doesNotThrow(() => LOG.storageLine({ file: '/data/x.json', reason: 'r' }));
  LOG.setStorageSink(null);
  assert.doesNotThrow(() => LOG.storageLine({ file: '/data/x.json', reason: 'r' }), 'and none set: nothing');
});

await test('step 6: the stores tell storageLine of a file they could not read, over its cap, or set aside; never its contents', () => {
  const got = [];
  LOG.setStorageSink((line) => got.push(line));
  const dir = tmp('stores');
  const GARBAGE6 = 'garbage-module-data-marker-4471 {';
  const { ModuleData } = require(path.join(ROOT, 'server', 'module-data.js'));
  fs.mkdirSync(path.join(dir, 'modules', 'todo', 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'modules', 'todo', 'data', 'space-sone1.json'), GARBAGE6);
  const data = new ModuleData(path.join(dir, 'modules'));
  assert.equal(data.load('todo', 'space:sone1').size, 0, 'it reads as empty, as before');
  data.load('todo', 'space:stwo2'); // no file: nothing to say
  data.load('todo', 'space:Not A Space'); // not a scope at all: nothing to say either
  assert.deepEqual(got.map((l) => [l.file, l.reason, l.module, l.space, l.code]), [[path.join(dir, 'modules', 'todo', 'data'), LOG.STORAGE_SAY.readsEmpty, 'todo', 'sone1', '']], 'its folder, the module and the space');
  got.length = 0;
  const { WeatherCache } = require(path.join(ROOT, 'server', 'weather.js'));
  fs.writeFileSync(path.join(dir, 'weather.json'), Buffer.alloc(8 * 1048576 + 1, 32));
  const quietErr = console.error;
  console.error = () => {};
  try { new WeatherCache(dir).all(); } finally { console.error = quietErr; }
  assert.deepEqual(got.map((l) => [path.basename(l.file), l.reason]), [['weather.json', LOG.STORAGE_SAY.tooBig]]);
  got.length = 0;
  const { AccessRequests } = require(path.join(ROOT, 'server', 'access-requests.js'));
  fs.writeFileSync(path.join(dir, 'access.json'), GARBAGE6);
  new AccessRequests(dir, { log: () => {} });
  assert.equal(got.length, 1);
  assert.equal(got[0].reason, LOG.STORAGE_SAY.setAside);
  assert.match(path.basename(got[0].aside), /^access\.unreadable-\d+\.json$/);
  assert.ok(!JSON.stringify(got).includes(GARBAGE6), 'never the contents');
  LOG.setStorageSink(null);
  fs.rmSync(dir, { recursive: true, force: true });
});

await test('step 6: two storage lines about two files in a minute are two lines; the same file again is folded', () => {
  const dir = tmp('storage-fold');
  const log = new LOG.ServerLog(dir, { out: null });
  const a = log.write({ area: 'storage', level: 'warn', reason: LOG.STORAGE_SAY.setAside, detail: 'access.json.' });
  const b = log.write({ area: 'storage', level: 'warn', reason: LOG.STORAGE_SAY.setAside, detail: 'agreements.json.' });
  assert.notEqual(a, b);
  assert.equal(log.write({ area: 'storage', level: 'warn', reason: LOG.STORAGE_SAY.setAside, detail: 'access.json.' }), a, 'folded');
  assert.equal(log.entries().entries.length, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- live: a single install with the GitHub app and the stand-in --------------------------------------------------------------
const CLIENT_ID = 'Iv1.checkserverlog';
const CLIENT_SECRET = 'checkserverlogclientsecret0123456789abcdef';
const PEM = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const INSTALLATION_TOKEN = 'ghs_checkserverloginstallation0123456789';
const REPO = 'o/linked';
const MIA_ID = 918273645;
const MIA_LOGIN = 'octo-mia-logcheck';
const COMMENT_TEXT = 'Comment text marker 5521';
const GITHUB_MESSAGE = 'Refused for marker 7781';
const PASSWORDS = { admin: 'testpass1234', mia: 'memberpass1234' };

const links = linkFake({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
links.state.person.account = { id: MIA_ID, login: MIA_LOGIN };
links.state.person.installations = [{ id: 7, repositories: [{ id: 777, full_name: REPO, private: false, permissions: { push: true, pull: true }, created_at: '2026-01-01T00:00:00Z' }] }];
const gh = { issuesFail: false, limit: false, refuseComments: false };
const issues = [{ number: 1, title: 'Server: one', state: 'open', labels: [], html_url: `https://github.com/${REPO}/issues/1`, created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z', closed_at: null, milestone: null, body: '', user: { id: 1, login: 'someone' }, assignees: [], comments: 0 }];
const fake = http.createServer((req, res) => {
  if (links.handle(req, res)) return;
  req.resume();
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const json = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
    if (u.pathname === '/app') return json(200, { id: 1, slug: 'log-check', name: 'Log check' });
    if (/^\/app\/installations\/\d+\/access_tokens$/.test(u.pathname)) return json(201, { token: INSTALLATION_TOKEN, expires_at: new Date(Date.now() + 3600000).toISOString(), repositories: [{ id: 777, full_name: REPO }] });
    if (/^\/app\/installations\/\d+$/.test(u.pathname)) return json(200, { id: 7, suspended_at: null });
    if (u.pathname === `/repos/${REPO}/milestones`) return json(200, []);
    if (u.pathname === `/repos/${REPO}/issues`) {
      if (gh.limit) return json(403, { message: 'API rate limit exceeded' }, { 'retry-after': '2', 'x-ratelimit-remaining': '0' });
      if (gh.issuesFail) return json(500, { message: 'Server Error' });
      return json(200, issues);
    }
    if (u.pathname === `/repos/${REPO}/issues/1` && req.method === 'GET') return json(200, issues[0]);
    if (u.pathname === `/repos/${REPO}/issues/1/comments` && req.method === 'POST') return json(422, { message: GITHUB_MESSAGE });
    return json(404, { message: 'Not Found' });
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${fake.address().port}`;
const lk = http.createServer((req, res) => { req.resume(); req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"participants":[]}'); }); });
await new Promise((r) => lk.listen(0, '127.0.0.1', r));

const children = [];
let serverOut = '';
async function startServer(dataDir, extra) {
  if (!(extra || {}).BASE_DOMAIN && !(extra || {}).PRODUCT_SITE_URL) plainData(dataDir); // (not when the start must stop on its settings with nothing written) // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret',
      LIVEKIT_API_URL: `http://127.0.0.1:${lk.address().port}`, ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  let out = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the server did not start in time:\n${out}`)), 20000);
    const onData = (d) => { out += d; serverOut += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return port;
}
const stopAll = () => Promise.all(children.map((c) => new Promise((resolve) => { if (c.exitCode !== null) return resolve(); c.once('exit', resolve); c.kill('SIGTERM'); })));
const fail = async (name, err) => { console.error(`check-server-log: ${name}: ${err.stack || err.message}\n--- server ---\n${serverOut.slice(-3000)}`); await stopAll(); process.exit(1); };
const live = async (name, fn) => { try { await fn(); n += 1; } catch (err) { await fail(name, err); } };

const dataDir = tmp('single');
let base = '';
try {
  base = `http://127.0.0.1:${await startServer(dataDir, {
    ADMIN_PASSWORD: PASSWORDS.admin, AGENT_TOKENS: 'true', ISSUES_TEST_STANDIN: ORIGIN, ISSUES_TEST_GAP_MS: '200', ISSUES_TEST_POLL_MS: String(3600 * 1000), ISSUES_TEST_FULL_MS: '0',
    ISSUES_GITHUB_APP_CLIENT_ID: CLIENT_ID, ISSUES_GITHUB_APP_CLIENT_SECRET: CLIENT_SECRET, ISSUES_GITHUB_APP_KEY: PEM.replace(/\n/g, '\\n'),
  })}`;
} catch (err) { await fail('the server starts', err); }

const logAnswers = []; // every answer of the log's routes, and every refusal page
const call = async (method, urlPath, { body, token, at = base, headers: more = {} } = {}) => {
  const headers = { accept: 'application/json', ...more };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(at + urlPath, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await res.text();
  if (/server-log/.test(urlPath)) logAnswers.push(text);
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
};
const ok = (r, what, status = 200) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r; };
const S = {};
const planted = {}; // what may never be found in a line, a log answer, a refusal page or the server's output
const logOf = async (token = S.admin, query = '') => ok(await call('GET', `/api/server-log${query}`, { token }), 'the log').json.entries;
const refOf = (text) => (/<p>Reference: ([23456789A-HJ-NP-Z]{6})<\/p>/.exec(text) || [])[1] || null;
// The line a refusal page names, by its ref: of the right status and reason.
async function lineOfPage(text, status, reason) {
  logAnswers.push(text);
  const ref = refOf(text);
  assert.ok(ref, `the page shows a reference: ${text.slice(0, 300)}`);
  const line = (await logOf(S.admin, `?q=${ref}`)).find((l) => l.ref === ref);
  assert.ok(line, `a line has the page's reference ${ref}`);
  assert.equal(line.status, status, `the line's status: ${JSON.stringify(line)}`);
  if (reason) assert.match(line.reason, reason);
  return line;
}
// The person's sign-in: Link, GitHub's authorize page, the back address. { start, back, backText, to, state }.
async function signIn(token) {
  const out = { start: await call('POST', '/api/me/github', { token, body: {} }) };
  if (out.start.status !== 200) return out;
  out.state = new URL(out.start.json.url).searchParams.get('state');
  const authorize = await fetch(out.start.json.url, { redirect: 'manual' });
  await authorize.arrayBuffer();
  out.back = await fetch(authorize.headers.get('location'), { redirect: 'manual' });
  out.backText = await out.back.text();
  const loc = out.back.headers.get('location');
  out.to = loc ? new URL(loc, base) : null;
  return out;
}
const finish = async (to, token) => {
  const r = await fetch(to.href, { redirect: 'manual', headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.status, text: await r.text(), location: r.headers.get('location') };
};
const plant = (what, value) => { if (value) planted[`${what} (${Object.keys(planted).length})`] = String(value); };
const since = async (before, token = S.admin) => (await logOf(token)).filter((l) => !before.has(l.ref)).reverse(); // oldest first
const refsNow = async () => new Set((await logOf()).map((l) => l.ref));

await live('set up: Projects, a member, an agent, a guest link, a space, the terms', async () => {
  S.admin = ok(await call('POST', '/api/login', { body: { login: 'admin', password: PASSWORDS.admin } }), 'the admin signs in').json.token;
  S.adminKey = ok(await call('GET', '/api/me', { token: S.admin }), 'me').json.user.key;
  ok(await call('POST', '/api/modules/bundled/schedule/install', { token: S.admin, body: {} }), 'Projects installs', 201);
  ok(await call('PATCH', '/api/modules/schedule', { token: S.admin, body: { enabled: true, allSpaces: true } }), 'Projects turns on');
  ok(await call('PATCH', '/api/settings', { token: S.admin, body: { agents: true } }), 'agents on');
  S.miaKey = ok(await call('POST', '/api/users', { token: S.admin, body: { login: 'mia', displayName: 'Mia Logcheck', role: 'member', password: PASSWORDS.mia } }), 'mia', 201).json.user.key;
  const agent = ok(await call('POST', '/api/users', { token: S.admin, body: { agent: true } }), 'an agent', 201).json.user;
  S.agent = ok(await call('POST', `/api/users/${agent.key}/token`, { token: S.admin }), 'its token', 201).json.token;
  S.space = ok(await call('POST', '/api/spaces', { token: S.admin, body: { name: 'Bug Squash', members: [S.miaKey, agent.key] } }), 'a space').json.space.id;
  ok(await call('PATCH', `/api/spaces/${S.space}`, { token: S.admin, body: { members: [S.miaKey, agent.key], entry: 'guests' } }), 'its members');
  S.guest = ok(await call('POST', `/api/spaces/${S.space}/guest-link`, { token: S.admin, body: {} }), 'a guest link').json.space.guestToken;
  S.mia = ok(await call('POST', '/api/login', { body: { login: 'mia', password: PASSWORDS.mia } }), 'mia signs in').json.token;
  // Flo presses a link over and over (below); signed in here, before the sign-in limiter's check fills this address's tries.
  S.floKey = ok(await call('POST', '/api/users', { token: S.admin, body: { login: 'flo', displayName: 'Flo Flood', role: 'member', password: 'flo-password-7781' } }), 'flo', 201).json.user.key;
  S.flo = ok(await call('POST', '/api/login', { body: { login: 'flo', password: 'flo-password-7781' } }), 'flo signs in').json.token;
  for (const [w, v] of Object.entries({ 'flo\'s password': 'flo-password-7781', 'flo\'s name': 'Flo Flood', 'flo\'s session': S.flo })) plant(w, v);
  ok(await call('PUT', '/api/weather/terms/issues-standin', { token: S.admin, body: { accept: true } }), 'the admin accepts the terms');
  for (const [w, v] of Object.entries({ 'the admin\'s session': S.admin, 'mia\'s session': S.mia, 'the agent\'s token': S.agent, 'the guest token': S.guest, 'the admin\'s password': PASSWORDS.admin, 'mia\'s password': PASSWORDS.mia, 'mia\'s name': 'Mia Logcheck' })) plant(w, v);
});

await live('who reads the log: the admin; never a member, a guest, an agent or nobody; bad filters are 400', async () => {
  const r = ok(await call('GET', '/api/server-log', { token: S.admin }), 'the admin');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Object.keys(r.json).sort(), ['entries', 'more']);
  const member = await call('GET', '/api/server-log', { token: S.mia });
  assert.deepEqual([member.status, member.json.error], [403, 'Only owners can read the server log.']);
  const guest = await call('GET', `/api/server-log?guest=${encodeURIComponent(S.guest)}`);
  assert.equal(guest.status, 403, `a guest: ${guest.text}`);
  const agent = await call('GET', '/api/server-log', { token: S.agent });
  assert.equal(agent.status, 403, `an agent: ${agent.text}`);
  const nobody = await call('GET', '/api/server-log');
  assert.deepEqual([nobody.status, nobody.json.error], [401, 'sign in first']);
  for (const [q, error] of [
    ['?area=nowhere', 'area is one of github, signin, refused, server, modules, storage, startup, page.'],
    ['?area=github&area=page', 'area is one of github, signin, refused, server, modules, storage, startup, page.'],
    ['?level=loud', 'level is one of error, warn, info and problems.'],
    [`?q=${'x'.repeat(101)}`, 'q is at most 100 characters.'],
    ['?before=soon', 'before is a time, like 2026-11-16T10:00:00Z.'],
  ]) {
    const bad = await call('GET', `/api/server-log${q}`, { token: S.admin });
    assert.deepEqual([bad.status, bad.json.error], [400, error], q);
  }
});

// --- step 3: the sign-in lines ---------------------------------------------------------------------------------------------------
const signinOf = async (query = '') => logOf(S.admin, `?area=signin${query}`);
const SAY_SIGNIN = {
  wrongPassword: 'A sign-in with a wrong password.',
  unknownAccount: 'A sign-in named an account that does not exist here.',
  stepEnded: 'The second step of a sign-in had ended or was not valid, so the person has to sign in again.',
  guestLink: 'A guest link that is off or wrong was used.',
  inviteGone: 'An invite link that is gone or expired was used.',
  limit: 'An address went over the sign-in limit (10 failed tries in 15 minutes): its sign-ins are refused for a while.',
};
const ZED = { login: 'zed-login-marker-6620', password: 'zedpass-real-1234' };
const TYPED = { password: 'Wr0ng-planted-pass-5512', unknown: 'ghost-login-marker-8842', unknownPassword: 'ghost-planted-pass-9931' };
await live('sign-in: a wrong password is one line of the account, with no password and no typed username', async () => {
  S.zedKey = ok(await call('POST', '/api/users', { token: S.admin, body: { login: ZED.login, displayName: 'Zed Marker', role: 'member', password: ZED.password } }), 'zed', 201).json.user.key;
  plant('a typed username', ZED.login);
  plant('zed\'s password', ZED.password);
  plant('a typed password', TYPED.password);
  plant('zed\'s name', 'Zed Marker');
  const before = await refsNow();
  for (let i = 0; i < 3; i += 1) {
    const r = await call('POST', '/api/login', { body: { login: ZED.login, password: TYPED.password } });
    assert.deepEqual([r.status, r.json], [401, { error: 'wrong username or password' }]);
  }
  const lines = (await since(before)).filter((l) => l.area === 'signin');
  assert.equal(lines.length, 1, `three wrong tries within the minute are one line: ${JSON.stringify(lines)}`);
  const [l] = lines;
  assert.deepEqual([l.level, l.reason, l.who, l.role, l.status, l.method, l.route], ['warn', SAY_SIGNIN.wrongPassword, S.zedKey, 'member', 401, 'POST', '/api/login']);
  assert.match(l.addr, /^[23456789A-HJ-NP-Z]{8}$/, 'the address\'s day tag');
  assert.equal(l.detail, null);
});

await live('sign-in: an unknown account is a line that names nobody, and the answer is the same as a wrong password', async () => {
  plant('a typed unknown username', TYPED.unknown);
  plant('a typed password for nobody', TYPED.unknownPassword);
  const before = await refsNow();
  const known = await call('POST', '/api/login', { body: { login: ZED.login, password: TYPED.unknownPassword } });
  const unknown = await call('POST', '/api/login', { body: { login: TYPED.unknown, password: TYPED.unknownPassword } });
  assert.deepEqual([unknown.status, unknown.text], [known.status, known.text], 'the same status and body');
  for (const h of ['set-cookie', 'cache-control', 'content-type', 'content-length']) assert.equal(unknown.headers.get(h), known.headers.get(h), `the same ${h}`);
  const lines = (await since(before)).filter((l) => l.area === 'signin' && l.reason === SAY_SIGNIN.unknownAccount);
  assert.equal(lines.length, 1);
  assert.deepEqual([lines[0].who, lines[0].role, lines[0].status, lines[0].detail], [null, null, 401, null], 'nobody named, nothing typed');
  // A member, a guest and an agent still read nothing; nobody 401 (who reads is unchanged).
  assert.equal((await call('GET', '/api/server-log?area=signin', { token: S.mia })).status, 403, 'a member');
  assert.equal((await call('GET', '/api/server-log?area=signin', { token: S.agent })).status, 403, 'an agent');
  assert.equal((await call('GET', `/api/server-log?area=signin&guest=${encodeURIComponent(S.guest)}`)).status, 403, 'a guest');
  assert.equal((await call('GET', '/api/server-log?area=signin')).status, 401, 'nobody');
});

await live('sign-in: a second step that ended, a wrong guest link, a gone invite and the sign-in server\'s refusals', async () => {
  const pending = `planted-pending-${crypto.randomBytes(12).toString('hex')}`;
  const guestToken = `plantedguest${crypto.randomBytes(10).toString('hex')}`;
  const invite = `plantedinvite${crypto.randomBytes(10).toString('hex')}`;
  const clientId = `planted-client-${crypto.randomBytes(6).toString('hex')}`;
  const code = crypto.randomBytes(32).toString('base64url').slice(0, 43);
  for (const [w, v] of Object.entries({ 'a pending token': pending, 'a wrong guest token': guestToken, 'a gone invite': invite, 'an unknown client id': clientId, 'an OAuth code': code, 'a code typed': '739153' })) plant(w, v);
  const before = await refsNow();
  const step = await call('POST', '/api/login/verify', { body: { pending, code: '739153' } });
  assert.deepEqual([step.status, step.json], [401, { error: 'sign in again' }]);
  assert.equal((await call('GET', `/api/guest-link/${guestToken}`)).status, 404);
  const join = await call('POST', '/api/guest-join', { body: { token: guestToken, name: 'Planted Guest' } });
  assert.equal(join.status, 404);
  assert.equal((await call('GET', `/api/invites/${invite}`)).status, 404);
  const page = await fetch(`${base}/oauth/authorize?response_type=code&client_id=${clientId}&code_challenge=${'c'.repeat(43)}&code_challenge_method=S256&state=plantedstate77`, { redirect: 'manual' });
  const pageText = await page.text();
  logAnswers.push(pageText);
  plant('an OAuth state', 'plantedstate77');
  assert.equal(page.status, 400);
  const pageRef = (/\n\nReference: ([23456789A-HJ-NP-Z]{6})$/.exec(pageText) || [])[1];
  assert.ok(pageRef && pageText.startsWith('This app is not registered here'), `the page ends with its reference: ${pageText}`);
  const tok = await fetch(`${base}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code, code_verifier: 'v'.repeat(43) }) });
  const tokText = await tok.text();
  assert.equal(tok.status, 401, tokText);
  const lines = (await since(before)).filter((l) => l.area === 'signin');
  const by = (reason) => lines.filter((l) => l.reason === reason);
  assert.deepEqual(by(SAY_SIGNIN.stepEnded).map((l) => [l.status, l.route, l.who]), [[401, '/api/login/verify', null]]);
  assert.deepEqual(by(SAY_SIGNIN.guestLink).map((l) => [l.status, l.route]), [[404, '/api/guest-link/:token'], [404, '/api/guest-join']]);
  assert.deepEqual(by(SAY_SIGNIN.inviteGone).map((l) => [l.status, l.route]), [[404, '/api/invites/:token']]);
  const oauthPage = lines.find((l) => l.ref === pageRef);
  assert.ok(oauthPage, 'the authorize page\'s reference is its line');
  assert.deepEqual([oauthPage.status, oauthPage.route, oauthPage.reason], [400, '/oauth/authorize', 'An app\'s sign-in named an app that is not registered here.']);
  assert.deepEqual(lines.filter((l) => l.route === '/oauth/token').map((l) => [l.status, l.reason]), [[401, 'The sign-in server for apps refused a token request: This app is not registered here.']]);
});

S.limitAt = 0;
await live('sign-in: the limiter\'s line is written once when it starts refusing, never one a refused request', async () => {
  const before = await refsNow();
  // The tries so far from this address (three wrong passwords, a wrong one and an unknown one, a second step) count; the
  // tenth failed try fills the limit, and every one after is refused.
  let refused = 0;
  for (let i = 0; i < 20 && refused < 6; i += 1) {
    const r = await call('POST', '/api/login', { body: { login: TYPED.unknown, password: TYPED.unknownPassword } });
    if (r.status === 429) { refused += 1; if (!S.limitAt) S.limitAt = Date.now(); } else assert.equal(r.status, 401);
  }
  assert.equal(refused, 6, 'the limiter refuses');
  const lines = (await since(before)).filter((l) => l.area === 'signin');
  const limits = lines.filter((l) => l.reason === SAY_SIGNIN.limit);
  assert.equal(limits.length, 1, `one line for six refusals: ${JSON.stringify(limits)}`);
  assert.deepEqual([limits[0].level, limits[0].status, limits[0].route, limits[0].who, limits[0].count], ['warn', 429, '/api/login', null, null]);
  assert.match(limits[0].addr, /^[23456789A-HJ-NP-Z]{8}$/);
  S.limitRef = limits[0].ref;
  assert.equal(serverOut.split(SAY_SIGNIN.limit).length - 1, 1, 'and said once on the server\'s output');
  assert.equal(lines.filter((l) => l.reason === SAY_SIGNIN.unknownAccount).length, 0, 'the unknown-account tries within the minute fold into the earlier line');
});

await live('a person\'s link: begun, back, sent on, linked, each a line of the person', async () => {
  const before = await refsNow();
  const t = await signIn(S.mia);
  ok(t.start, 'Link');
  plant('a state', t.state);
  assert.equal(t.back.status, 302, t.backText);
  plant('a link id', t.to.searchParams.get('link'));
  plant('a completion secret', t.to.searchParams.get('done'));
  const done = await finish(t.to, S.mia);
  assert.equal(done.status, 302);
  const lines = await since(before);
  assert.deepEqual(lines.map((l) => l.reason), [
    'A link of a person\'s own GitHub account began: the person was sent to GitHub to sign in.',
    'Back from GitHub\'s sign-in for a person\'s link.',
    'GitHub\'s sign-in worked: the person was sent on to finish the link.',
    'A person\'s GitHub account was linked.',
  ]);
  for (const l of lines) assert.deepEqual([l.area, l.level, l.who, l.role, 'env' in l], ['github', 'info', S.miaKey, 'member', false], JSON.stringify(l));
  assert.deepEqual(lines.map((l) => l.route), ['/api/me/github', '/api/issues-link/back', '/api/issues-link/back', '/api/me/github/back']);
  assert.ok(lines.every((l) => /^[23456789A-HJ-NP-Z]{8}$/.test(l.addr)), 'each with the address\'s tag');
  assert.equal(new Set(lines.map((l) => l.addr)).size, 1, 'one address, one tag');
  ok(await call('DELETE', '/api/me/github', { token: S.mia }), 'mia unlinks');
});

await live('a person\'s link pressed three times in a minute: three full sets of steps, each line its own ref', async () => {
  const before = await refsNow();
  for (let i = 0; i < 3; i += 1) {
    const t = await signIn(S.mia);
    ok(t.start, `Link (${i + 1})`);
    plant('a state', t.state);
    assert.equal(t.back.status, 302, t.backText);
    plant('a link id', t.to.searchParams.get('link'));
    plant('a completion secret', t.to.searchParams.get('done'));
    assert.equal((await finish(t.to, S.mia)).status, 302);
    ok(await call('DELETE', '/api/me/github', { token: S.mia }), 'mia unlinks');
  }
  const lines = (await since(before)).filter((l) => l.area === 'github' && l.level === 'info');
  const set = [
    'A link of a person\'s own GitHub account began: the person was sent to GitHub to sign in.',
    'Back from GitHub\'s sign-in for a person\'s link.',
    'GitHub\'s sign-in worked: the person was sent on to finish the link.',
    'A person\'s GitHub account was linked.',
  ];
  assert.deepEqual(lines.map((l) => l.reason), [...set, ...set, ...set], 'each attempt reads start to finish');
  assert.equal(new Set(lines.map((l) => l.ref)).size, 12, 'each line its own ref');
  assert.ok(lines.every((l) => l.who === S.miaKey && l.count === null), 'the person\'s, nothing folded');
});

await live('a link route pressed over and over: at most 20 step lines a minute for the person, then they fold', async () => {
  const { flo, floKey: floodKey } = S;
  const before = await refsNow();
  for (let i = 0; i < 25; i += 1) {
    const r = ok(await call('POST', '/api/me/github', { token: flo, body: {} }), `Link (${i + 1})`);
    plant('a state', new URL(r.json.url).searchParams.get('state'));
  }
  const lines = (await since(before)).filter((l) => l.who === floodKey);
  assert.equal(lines.length, 20, `twenty lines for twenty-five presses: ${lines.length}`);
  assert.ok(lines.every((l) => l.reason === 'A link of a person\'s own GitHub account began: the person was sent to GitHub to sign in.'));
});

await live('a person\'s link refused: each refusal page\'s reference is its line', async () => {
  links.state.deny = true;
  const denied = await signIn(S.mia);
  links.state.deny = false;
  plant('a state', denied.state);
  assert.equal(denied.back.status, 400);
  await lineOfPage(denied.backText, 400, /^GitHub sent the person back without access/);
  links.state.breakUser = true;
  const broken = await signIn(S.mia);
  links.state.breakUser = false;
  plant('a state', broken.state);
  assert.equal(broken.back.status, 502);
  const line = await lineOfPage(broken.backText, 502, /^GitHub did not answer with the person's account\.$/);
  assert.deepEqual([line.who, line.role, line.detail], [S.miaKey, 'member', 'GitHub answered 500.']);
  // A code GitHub will not exchange (as when the app's secret or its callback address is wrong): GitHub's own error word is kept.
  const begun = ok(await call('POST', '/api/me/github', { token: S.mia, body: {} }), 'Link');
  const bogusState = new URL(begun.json.url).searchParams.get('state');
  plant('a state', bogusState);
  const bogus = await fetch(`${base}/api/issues-link/back?code=b0guscode77&state=${encodeURIComponent(bogusState)}`, { redirect: 'manual' });
  assert.equal(bogus.status, 502);
  const ex = await lineOfPage(await bogus.text(), 502, /^GitHub refused to exchange the sign-in code\./);
  assert.equal(ex.detail, 'GitHub answered 200: bad_verification_code.');
  plant('a code', 'b0guscode77');
  const unknown = await fetch(`${base}/api/issues-link/back?code=c0dec0dec0de&state=${'s'.repeat(43)}`, { redirect: 'manual' });
  assert.equal(unknown.status, 400);
  const u = await lineOfPage(await unknown.text(), 400, /^Back from GitHub with a link this server does not know/);
  assert.equal(u.who, null, 'nobody named');
  plant('a code', 'c0dec0dec0de');
  // A good sign-in, then the return with nobody signed in, then a wrong completion secret.
  const t = await signIn(S.mia);
  plant('a state', t.state);
  plant('a link id', t.to.searchParams.get('link'));
  plant('a completion secret', t.to.searchParams.get('done'));
  const nobody = await finish(t.to, null);
  assert.equal(nobody.status, 401);
  await lineOfPage(nobody.text, 401, /^The person came back from GitHub not signed in here/);
  const wrong = new URL(t.to.href);
  wrong.searchParams.set('done', 'w'.repeat(43));
  const w = await finish(wrong, S.mia);
  assert.equal(w.status, 400);
  const wl = await lineOfPage(w.text, 400, /^The person's link could not be finished here/);
  assert.equal(wl.who, S.miaKey);
  // Not on a 409 with no app either: on this server the app is there, so its line is checked on the host below.
});

const status = async () => ok(await call('GET', `/api/spaces/${S.space}/issues-pull`, { token: S.admin }), 'the status').json;
const until = (what, fn, ms) => waitFor(fn, { what, timeoutMs: ms, intervalMs: 100 });
// Pull now answers once the pull is done (200, or 502 when it failed); asked a moment after another it is refused (429) until the
// gap has passed, and asked again then.
const pullNow = async () => {
  let got = null;
  await until('pull now', async () => { const r = await call('POST', `/api/spaces/${S.space}/issues-pull/now`, { token: S.admin, body: {} }); got = r; return r.status !== 429; });
  await until('the pull', async () => !(await status()).pulling);
  return got;
};

await live('a space\'s link: begun, back, the repositories read, followed; the lists failing has its line', async () => {
  const via = (method, p, body) => call(method, p, { token: S.admin, body });
  const before = await refsNow();
  const t = await linkThrough({ call: via, space: S.space });
  assert.equal(t.list && t.list.status, 200, 'the list');
  plant('a state', new URL(t.authorizeUrl).searchParams.get('state'));
  plant('a link id', t.link);
  plant('a completion secret', doneOf.get(t.link));
  ok(await followFrom({ call: via, space: S.space, link: t.link, repositoryId: 777 }), 'follow');
  const lines = await since(before);
  assert.deepEqual(lines.map((l) => l.reason), [
    'A repository link to GitHub began: the person was sent to GitHub to sign in.',
    'Back from GitHub\'s sign-in for a repository link.',
    'GitHub\'s sign-in worked and the repositories were read: the person picks one.',
    'A repository was followed through the GitHub link.',
  ]);
  for (const l of lines) assert.deepEqual([l.area, l.level, l.who, l.role, l.space], ['github', 'info', S.adminKey, 'admin', S.space]);
  assert.equal(lines[2].detail, '1 repository');
  // The same link again is refused.
  const again = await followFrom({ call: via, space: S.space, link: t.link, repositoryId: 777 });
  assert.equal(again.status, 404);
  const gone = (await logOf()).find((l) => l.status === 404 && l.route === '/api/spaces/:id/issues-pull');
  assert.ok(gone && gone.level === 'warn', 'the follow of a link that ran out has its line');
  await until('the first pull', async () => (await status()).last);
  // Again within the minute, with GitHub's lists failing: the begun and back steps are repeats (one line each, counted at the
  // next after the minute), and the failure is its own line, the page's reference.
  links.state.breakLists = true;
  const failed = await linkThrough({ call: via, space: S.space });
  links.state.breakLists = false;
  assert.equal(failed.back.status, 502);
  plant('a state', new URL(failed.authorizeUrl).searchParams.get('state'));
  const fl = await lineOfPage(failed.backText, 502, /^GitHub did not list the app's installations for the person\.$/);
  assert.deepEqual([fl.who, fl.role, fl.space, fl.detail], [S.adminKey, 'admin', S.space, 'GitHub answered 500.']);
});

await live('the pull failing (GitHub\'s status) and working again', async () => {
  gh.issuesFail = true;
  await pullNow();
  gh.issuesFail = false;
  const failedLine = (await logOf(S.admin, '?q=pull from GitHub failed')).find((l) => l.space === S.space);
  assert.ok(failedLine, 'the failed pull has a line');
  assert.deepEqual([failedLine.level, failedLine.status, failedLine.detail], ['warn', 500, 'Test stand-in (not an issue service) did not answer.']);
  await pullNow();
  const again = (await logOf(S.admin, '?q=works again')).find((l) => l.space === S.space);
  assert.ok(again && again.level === 'info', 'the first good pull after it has a line');
  const count = (await logOf(S.admin, '?q=works again')).length;
  await pullNow();
  assert.equal((await logOf(S.admin, '?q=works again')).length, count, 'an ordinary good pull writes nothing');
});

await live('a change GitHub did not accept: its status, never its message nor the text sent', async () => {
  ok(await call('PUT', `/api/spaces/${S.space}/issues-pull`, { token: S.admin, body: { write: true } }), 'writing on');
  const r = await call('POST', `/api/spaces/${S.space}/issues/1/comments`, { token: S.admin, body: { text: COMMENT_TEXT } });
  assert.equal(r.status, 502, r.text);
  const line = (await logOf(S.admin, '?q=did not accept a change')).find((l) => l.space === S.space);
  assert.ok(line, 'the refused change has a line');
  assert.deepEqual([line.level, line.status, line.detail], ['warn', 422, null]);
  plant('the text sent', COMMENT_TEXT);
  plant('GitHub\'s message', GITHUB_MESSAGE);
});

await live('GitHub\'s rate limit: a line with until when', async () => {
  gh.limit = true;
  await pullNow();
  gh.limit = false;
  const line = (await logOf(S.admin, '?q=rate limit')).find((l) => l.space === S.space);
  assert.ok(line, 'the rate limit has a line');
  assert.equal(line.status, 403);
  assert.match(line.detail, /^Until \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\.$/);
  assert.ok(Date.parse(line.detail.slice(6, -1)) > Date.parse(line.at), 'a time after the line');
});

// --- step 7: what a browser reports about one of our pages it blocked (server/page-report.js) ----------------------------------
// These reports are sent from this process's one address, so the page-report limiter (30 a minute) counts every one of them:
// `sent7` keeps the count until the limiter's group.
const SAY7 = {
  framed: 'A page was blocked from loading in a frame.',
  resource: 'A page could not load a resource its policy blocked.',
  limit: 'An address went over the limit of page reports (30 a minute): more are refused for a while.',
  tooMany: 'Too many page reports came from this address; try again in a minute.',
  tooLarge: 'A page report may be at most 8 KB.',
  unreadable: 'A page report could not be read.',
  type: 'A page report must be sent as application/csp-report or application/reports+json.',
};
const PAGE_CSP = { none: "frame-ancestors 'none'; report-uri /api/page-report", self: "frame-ancestors 'self'; report-uri /api/page-report" };
const PAGE_TOKEN = `ghp_${crypto.randomBytes(18).toString('hex')}`;
const PAGE_SECRET = `pagesecret${crypto.randomBytes(12).toString('hex')}`;
const PAGE_MARKERS = { sample: 'script-sample-marker-5521', referrer: 'referrer-marker-3307.example', other: 'other-site-marker-8812.example' };
// One report as a browser posts it from a page of another origin (a frame block: Origin "null", no cookie), exactly this
// Content-Type and body; `headers` for one sent from the page's own origin.
const pageReportTo = (at, type, body, headers = {}) => new Promise((resolve, reject) => {
  const u = new URL(`${at}/api/page-report`);
  const payload = Buffer.from(body);
  const req = http.request({ host: '127.0.0.1', port: u.port, method: 'POST', path: u.pathname, headers: { host: u.host, 'content-type': type, 'content-length': payload.length, origin: 'null', 'sec-fetch-site': 'cross-site', ...headers } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      resolve({ status: res.statusCode, json, text });
    });
  });
  req.on('error', reject);
  req.end(payload);
});
const cspReport = (fields) => JSON.stringify({ 'csp-report': fields });
let sent7 = 0;
const report7 = async (type, body, headers) => { sent7 += 1; const r = await pageReportTo(base, type, body, headers); logAnswers.push(r.text); return r; };
const pageLinesSince = async (before) => (await since(before)).filter((l) => l.area === 'page');

await live('step 7: a csp-report and a reports+json report are each a page line: the fixed reason, our route\'s shape, the directive', async () => {
  for (const [w, v] of Object.entries({ 'a token in a page path': PAGE_TOKEN, 'a secret in a query': PAGE_SECRET, ...PAGE_MARKERS })) plant(w, v);
  const before = await refsNow();
  S.page0 = Date.now();
  const framed = await report7('application/csp-report', cspReport({
    'document-uri': `${base}/invite/${PAGE_TOKEN}?code=${PAGE_SECRET}#frag-${PAGE_SECRET}`, referrer: `https://${PAGE_MARKERS.referrer}/?q=${PAGE_SECRET}`,
    'violated-directive': 'frame-ancestors', 'effective-directive': 'frame-ancestors', 'original-policy': PAGE_CSP.self,
    'blocked-uri': `${base}/invite/${PAGE_TOKEN}`, 'script-sample': PAGE_MARKERS.sample, 'status-code': 200,
  }));
  assert.deepEqual([framed.status, framed.text], [204, ''], 'a report that can be read is 204, with nothing in it');
  const resource = await report7('application/reports+json; charset=utf-8', JSON.stringify([
    { type: 'csp-violation', age: 3, url: `${base}/profile?token=${PAGE_SECRET}`, user_agent: 'x', body: { documentURL: `${base}/profile?token=${PAGE_SECRET}`, effectiveDirective: 'img-src', blockedURL: `https://u:${PAGE_SECRET}@${PAGE_MARKERS.other}/a.png?token=${PAGE_SECRET}`, referrer: `https://${PAGE_MARKERS.referrer}/`, sample: PAGE_MARKERS.sample, sourceFile: `${base}/profile.js?k=${PAGE_SECRET}`, disposition: 'enforce' } },
    { type: 'csp-violation', age: 3, url: `${base}/profile`, user_agent: 'x', body: { documentURL: `${base}/profile`, effectiveDirective: 'script-src-elem', blockedURL: 'inline', sample: PAGE_MARKERS.sample } },
    { type: 'deprecation', age: 3, url: `${base}/`, user_agent: 'x', body: { id: 'x', message: PAGE_MARKERS.sample } },
  ]), { cookie: `app_session=${S.mia}`, origin: base, 'sec-fetch-site': 'same-origin' }); // as Chromium sends a report from the page's own origin: with its cookie
  assert.deepEqual([resource.status, resource.text], [204, '']);
  // A report about a page on another host is read (204) and makes no line.
  const elsewhere = await report7('application/csp-report', cspReport({ 'document-uri': `https://${PAGE_MARKERS.other}/x`, 'effective-directive': 'img-src', 'blocked-uri': 'inline' }));
  assert.equal(elsewhere.status, 204);
  const lines = await pageLinesSince(before);
  assert.deepEqual(lines.map((l) => [l.area, l.level, l.reason, l.route, l.detail, l.who, l.role, l.method, l.status, l.count]), [
    ['page', 'warn', SAY7.framed, '/invite/:x', 'frame-ancestors', null, null, null, null, null],
    ['page', 'warn', SAY7.resource, '/profile', 'img-src, blocked: other', null, null, null, null, null],
    ['page', 'warn', SAY7.resource, '/profile', 'script-src-elem, blocked: inline', null, null, null, null, null],
  ], JSON.stringify(lines));
  assert.ok(lines.every((l) => /^[23456789A-HJ-NP-Z]{8}$/.test(l.addr)), 'each with the address\'s day tag');
  assert.ok(!/127\.0\.0\.1|https?:|frag|code=|token=/.test(JSON.stringify(lines)), `no host, address, query or hash: ${JSON.stringify(lines)}`);
  assert.equal((await since(before)).filter((l) => l.area !== 'page').length, 0, 'and no other line');
  assert.ok(/page warn [23456789A-HJ-NP-Z]{6}: A page was blocked from loading in a frame\. frame-ancestors \/invite\/:x/.test(serverOut), 'said on the server\'s output');
});

await live('step 7: ten identical reports in a minute are one page line', async () => {
  const before = await refsNow();
  const body = cspReport({ 'document-uri': `${base}/login?next=%2F`, 'violated-directive': "style-src-elem 'self'", 'blocked-uri': 'data' });
  for (let i = 0; i < 10; i += 1) assert.equal((await report7('application/csp-report', body)).status, 204);
  const lines = await pageLinesSince(before);
  assert.deepEqual(lines.map((l) => [l.reason, l.route, l.detail, l.count]), [[SAY7.resource, '/login', 'style-src-elem, blocked: data', null]], JSON.stringify(lines));
  S.pageRef = lines[0].ref;
  S.pageBody = body;
  S.pageAt = Date.now();
});

await live('step 7: a body over 8 KB is 413, an unreadable one 400, another type 415; none writes a line', async () => {
  const before = await refsNow();
  const big = await report7('application/csp-report', cspReport({ 'document-uri': `${base}/login`, 'effective-directive': 'img-src', 'script-sample': 'x'.repeat(9000) }));
  assert.deepEqual([big.status, big.json], [413, { error: SAY7.tooLarge }]);
  for (const [type, body] of [
    ['application/csp-report', 'not a report'], ['application/csp-report', '{"csp-report":"x"}'], ['application/csp-report', '{"csp-report":{"effective-directive":"img-src"}}'],
    ['application/reports+json', '{}'], ['application/reports+json', '[]'], ['application/reports+json', '[{"type":"csp-violation"}]'], ['application/reports+json', '[1]'],
  ]) {
    const r = await report7(type, body);
    assert.deepEqual([r.status, r.json], [400, { error: SAY7.unreadable }], `${type} ${body}`);
  }
  for (const type of ['text/plain', 'application/json']) {
    const r = await report7(type, cspReport({ 'document-uri': `${base}/login`, 'effective-directive': 'img-src' }));
    assert.deepEqual([r.status, r.json], [415, { error: SAY7.type }], type);
  }
  assert.deepEqual(await since(before), [], 'no line of any area');
});

await live('step 7: from 30 a minute an address is refused (429), with one refused line however many follow', async () => {
  const before = await refsNow();
  const body = cspReport({ 'document-uri': `https://${PAGE_MARKERS.other}/`, 'effective-directive': 'img-src' }); // read, no line
  assert.ok(sent7 < 30, `reports left under the limit (${sent7} sent)`);
  while (sent7 < 30) assert.equal((await report7('application/csp-report', body)).status, 204, `report ${sent7}`);
  for (let i = 0; i < 6; i += 1) {
    const r = await report7('application/csp-report', body);
    assert.deepEqual([r.status, r.json], [429, { error: SAY7.tooMany }]);
  }
  const lines = await since(before);
  assert.deepEqual(lines.map((l) => [l.area, l.level, l.status, l.reason, l.method, l.route, l.who]), [['refused', 'warn', 429, SAY7.limit, 'POST', '/api/page-report', null]], JSON.stringify(lines));
  assert.equal(serverOut.split(SAY7.limit).length - 1, 1, 'said once on the output');
});

await live('step 7: the pages carry the framing policy that names the report route, a refusal page too; nobody reads the log', async () => {
  const login = await fetch(`${base}/login`, { redirect: 'manual' });
  await login.arrayBuffer();
  assert.equal(login.headers.get('content-security-policy'), PAGE_CSP.self, 'the sign-in page');
  const guest = await fetch(`${base}/guest/not-a-link`, { redirect: 'manual' });
  await guest.arrayBuffer();
  assert.equal(guest.headers.get('content-security-policy'), PAGE_CSP.none, 'the shell');
  const refusal = await fetch(`${base}/api/issues-link/back?code=abc&state=${'q'.repeat(43)}`, { redirect: 'manual' });
  const text = await refusal.text();
  logAnswers.push(text);
  assert.ok(refusal.status >= 400 && /text\/html/.test(refusal.headers.get('content-type') || ''), `a refusal page (${refusal.status})`);
  assert.equal(refusal.headers.get('content-security-policy'), PAGE_CSP.none, 'the refusal page');
  assert.equal((await call('GET', '/api/server-log?area=page')).status, 401, 'nobody signed in');
  assert.equal((await call('GET', '/api/server-log?area=page', { token: S.mia })).status, 403, 'a member');
});

await live('sign-in: after the minute, the next refusal is a line with the count of those folded', async () => {
  const wait = S.limitAt + 61 * 1000 - Date.now();
  if (wait > 0) { say(`waiting ${Math.ceil(wait / 1000)} s for the minute of repeats to pass`); await sleep(wait); }
  const r = await call('POST', '/api/login', { body: { login: TYPED.unknown, password: TYPED.unknownPassword } });
  assert.equal(r.status, 429);
  const limits = await signinOf(`&q=${encodeURIComponent('over the sign-in limit')}`);
  assert.equal(limits.length, 2, JSON.stringify(limits));
  assert.deepEqual([limits[1].ref, limits[1].count], [S.limitRef, null], 'the start line');
  assert.equal(limits[0].count, 5, 'the five refusals folded into it');
  assert.equal(limits[0].addr, limits[1].addr);
  assert.equal(serverOut.split(SAY_SIGNIN.limit).length - 1, 2);
  assert.ok(serverOut.includes('(5 more like it before)'), 'the count said on the output');
});

await live('step 7: after the minute, the next identical report is a line with the count of the nine folded, and reports are let in again', async () => {
  const wait = Math.max(S.pageAt, S.page0) + 61 * 1000 - Date.now();
  if (wait > 0) { say(`waiting ${Math.ceil(wait / 1000)} s for the page reports' minute to pass`); await sleep(wait); }
  const before = await refsNow();
  assert.equal((await pageReportTo(base, 'application/csp-report', S.pageBody)).status, 204, 'the limiter lets reports in again');
  const lines = await pageLinesSince(before);
  assert.deepEqual(lines.map((l) => [l.reason, l.route, l.detail, l.count]), [[SAY7.resource, '/login', 'style-src-elem, blocked: data', 9]], JSON.stringify(lines));
  assert.notEqual(lines[0].ref, S.pageRef);
  assert.ok(serverOut.includes('(9 more like it before)'), 'the count said on the output');
});

// --- step 5: the server, refused and modules lines -------------------------------------------------------------------------------
const SAY5 = {
  unexpected: 'A request stopped on an error the server did not expect.',
  otherSite: 'A write came from another site, so it was refused.',
  tooLarge: 'A request was over its size limit, so it was refused.',
};
const MESSAGE_TEXT = 'Chat message body marker 3318';
const TYPED_VALUE = 'Typed value marker 6642';
// One request with exactly these headers and this body (fetch would add an Origin and a charset of its own).
const raw = (method, urlPath, { headers = {}, body = null } = {}) => new Promise((resolve, reject) => {
  const u = new URL(base + urlPath);
  const payload = body === null ? null : Buffer.from(body);
  const req = http.request({ host: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: { accept: 'application/json', ...(payload ? { 'content-length': payload.length } : {}), ...headers } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      resolve({ status: res.statusCode, json, text });
    });
  });
  req.on('error', reject);
  if (payload) req.write(payload);
  req.end();
});
const lineByRef = async (ref) => (await logOf(S.admin, `?q=${ref}`)).find((l) => l.ref === ref);

await live('step 5: an error the server did not expect is a 500 whose ref is a server line', async () => {
  // A body in a charset the parser cannot read is an error no route answers itself: it reaches the last-resort handler, which
  // answers 500 as it always did, now with the ref of its line.
  plant('a message body', MESSAGE_TEXT);
  const r = await raw('POST', `/api/spaces/${S.space}/chat`, { headers: { authorization: `Bearer ${S.mia}`, 'content-type': 'application/json; charset=planted-charset-x' }, body: JSON.stringify({ text: MESSAGE_TEXT }) });
  assert.equal(r.status, 500, r.text);
  assert.deepEqual(Object.keys(r.json).sort(), ['error', 'ref']);
  assert.equal(r.json.error, 'server error', 'the sentence is as it was');
  assert.match(r.json.ref, /^[23456789A-HJ-NP-Z]{6}$/);
  logAnswers.push(r.text);
  const line = await lineByRef(r.json.ref);
  assert.ok(line, `a line has the answer's ref ${r.json.ref}`);
  assert.deepEqual([line.area, line.level, line.status, line.reason, line.method, line.route, line.who, line.role], ['server', 'error', 500, SAY5.unexpected, 'POST', '/api/spaces/:x/chat', S.miaKey, 'member']);
  assert.match(line.addr, /^[23456789A-HJ-NP-Z]{8}$/);
  assert.ok(line.detail && !line.detail.includes('planted-charset-x'), `the detail quotes nothing it was sent: ${line.detail}`);
  assert.ok(serverOut.includes(`server error ${r.json.ref}: ${SAY5.unexpected}`), 'said on the server\'s output with the same ref');
  // A member still reads nothing of it.
  assert.equal((await call('GET', '/api/server-log?area=server', { token: S.mia })).status, 403, 'a member');
  assert.equal((await call('GET', '/api/server-log?area=server')).status, 401, 'nobody');
});

await live('step 5: a write from another site is a refused line of the account, and the answer is as it was', async () => {
  const before = await refsNow();
  for (let i = 0; i < 3; i += 1) {
    const r = await raw('POST', `/api/spaces/${S.space}/chat`, { headers: { cookie: `app_session=${S.mia}`, origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }, body: JSON.stringify({ text: MESSAGE_TEXT }) });
    assert.deepEqual([r.status, r.json], [403, { error: 'This request came from another site, so it was refused.' }]);
  }
  const lines = (await since(before)).filter((l) => l.area === 'refused');
  assert.equal(lines.length, 1, `three within the minute are one line: ${JSON.stringify(lines)}`);
  assert.deepEqual([lines[0].level, lines[0].status, lines[0].reason, lines[0].method, lines[0].route, lines[0].who, lines[0].role, lines[0].detail], ['warn', 403, SAY5.otherSite, 'POST', '/api/spaces/:x/chat', S.miaKey, 'member', null]);
  assert.ok(!JSON.stringify(lines[0]).includes('elsewhere'), 'never the other site');
});

await live('step 5: a body over its limit is a refused 413 line, never the body', async () => {
  const before = await refsNow();
  const big = JSON.stringify({ text: `${MESSAGE_TEXT} ${'y'.repeat(70 * 1024)}` });
  const r = await call('POST', `/api/spaces/${S.space}/chat`, { token: S.mia, body: JSON.parse(big) });
  assert.deepEqual([r.status, r.json], [413, { error: 'that request is over 64 KB' }], 'the answer is as it was');
  const lines = (await since(before)).filter((l) => l.area === 'refused');
  assert.equal(lines.length, 1, JSON.stringify(lines));
  assert.deepEqual([lines[0].level, lines[0].status, lines[0].reason, lines[0].route, lines[0].who, lines[0].detail], ['warn', 413, SAY5.tooLarge, '/api/spaces/:x/chat', S.miaKey, 'Its limit is 65536 bytes.']);
});

await live('step 5: a module\'s data write refused for its size is a modules line with the module\'s id', async () => {
  plant('a typed value', TYPED_VALUE);
  const before = await refsNow();
  const r = await call('PUT', '/api/modules/schedule/data/log-check-big', { token: S.admin, body: { value: `${TYPED_VALUE} ${'z'.repeat(401 * 1024)}` } });
  assert.deepEqual([r.status, r.json], [413, { error: 'a value can be at most 400 KB' }], 'the answer is as it was');
  const lines = (await since(before)).filter((l) => l.area === 'modules');
  assert.equal(lines.length, 1, JSON.stringify(lines));
  assert.deepEqual([lines[0].level, lines[0].status, lines[0].module, lines[0].route, lines[0].who, lines[0].role], ['warn', 413, 'schedule', '/api/modules/:id/data/:key', S.adminKey, 'admin']);
  assert.equal(lines[0].reason, 'A module\'s data write was refused: a value can be at most 400 KB.');
  // A conflict (someone else's change) is not a fault and writes nothing.
  ok(await call('PUT', '/api/modules/schedule/data/log-check-small', { token: S.admin, body: { value: { n: 1 } } }), 'a write');
  const conflict = await call('PUT', '/api/modules/schedule/data/log-check-small', { token: S.admin, body: { value: { n: 2 }, version: 99 } });
  assert.equal(conflict.status, 409, conflict.text);
  assert.equal((await since(before)).filter((l) => l.area === 'modules').length, 1, 'no line for a 409');
});

await live('nothing secret in any line, log answer, refusal page or the server\'s output', async () => {
  for (const level of ['', '?level=problems', '?area=github', '?area=server', '?area=refused', '?area=modules']) await logOf(S.admin, level);
  for (const [w, v] of Object.entries(links.secrets())) plant(w, v);
  plant('the installation token', INSTALLATION_TOKEN);
  plant('the GitHub id', String(MIA_ID));
  plant('the GitHub login', MIA_LOGIN);
  const files = walk(path.join(dataDir, 'server-log'));
  assert.ok(files.length >= 1, 'the log has its file');
  const texts = { ...Object.fromEntries(files.map((f) => [path.relative(dataDir, f), fs.readFileSync(f, 'utf8')])), 'the log\'s answers and the refusal pages': logAnswers.join('\n'), 'the server\'s output': serverOut };
  assert.ok(Object.keys(planted).length > 25, `enough planted values (${Object.keys(planted).length})`);
  for (const [where, text] of Object.entries(texts)) {
    for (const [what, value] of Object.entries(planted)) assert.ok(!text.includes(value), `${what} in ${where}`);
  }
  for (const f of files) assert.equal(fs.statSync(f).mode & 0o777, 0o600, `${f} is 0600`);
  assert.ok(/github (info|warn) [23456789A-HJ-NP-Z]{6}: /.test(serverOut), 'the lines are said on the server\'s output');
});

await stopAll();
children.length = 0;

// --- live: a host with environments ---------------------------------------------------------------------------------------------
const hostDir = tmp('hosted');
let port = 0;
try {
  port = await startServer(hostDir, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1', ISSUES_TEST_STANDIN: ORIGIN });
} catch (err) { await fail('the host starts', err); }
function hcall(host, method, urlPath, { body, cookie } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `${host ? `${host}.` : ''}localhost:${port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, cookie: [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; '), headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const H = {};
await live('a host: each owner reads only their environment\'s lines; the host admin reads them all', async () => {
  H.host = (await hcall('admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-1' } })).cookie;
  assert.ok(H.host, 'the host admin signs in');
  for (const slug of ['acme', 'beta']) {
    const made = await hcall('admin', 'POST', '/api/host/environments', { cookie: H.host, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } });
    assert.equal(made.status, 201, made.text);
    H[slug] = (await hcall(slug, 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } })).cookie;
    const r = await hcall(slug, 'POST', '/api/me/github', { cookie: H[slug], body: {} });
    assert.deepEqual([r.status, r.json.error], [409, 'This server has no GitHub app.']);
  }
  const member = await hcall('acme', 'POST', '/api/users', { cookie: H.acme, body: { login: 'pat', displayName: 'Pat', role: 'member', password: 'memberpass1234' } });
  assert.equal(member.status, 201, member.text);
  H.pat = (await hcall('acme', 'POST', '/api/login', { body: { login: 'pat', password: 'memberpass1234' } })).cookie;
  const back = await hcall('', 'GET', `/api/issues-link/back?code=abc&state=${'q'.repeat(43)}`);
  assert.equal(back.status, 400, back.text);
  const hostRef = refOf(back.text);
  assert.ok(hostRef, 'the product host\'s page has a reference');

  const acme = await hcall('acme', 'GET', '/api/server-log', { cookie: H.acme });
  const beta = await hcall('beta', 'GET', '/api/server-log', { cookie: H.beta });
  assert.equal(acme.status, 200, acme.text);
  assert.equal(acme.headers['cache-control'], 'no-store');
  const acmeRefs = acme.json.entries.map((l) => l.ref);
  const betaRefs = beta.json.entries.map((l) => l.ref);
  assert.equal(acmeRefs.length, 1, `acme has its one line: ${acme.text}`);
  assert.equal(betaRefs.length, 1);
  assert.ok(acme.json.entries.every((l) => !('env' in l)), 'an owner\'s answer has no env');
  assert.ok(!acmeRefs.includes(betaRefs[0]) && !acmeRefs.includes(hostRef), 'never another environment\'s line, nor the host\'s');
  assert.equal((await hcall('acme', 'GET', '/api/server-log', { cookie: H.pat })).status, 403, 'a member');
  assert.equal((await hcall('acme', 'GET', '/api/server-log')).status, 401, 'nobody');

  const all = await hcall('admin', 'GET', '/api/host/server-log', { cookie: H.host });
  assert.equal(all.status, 200, all.text);
  assert.equal(all.headers['cache-control'], 'no-store');
  const byRef = Object.fromEntries(all.json.entries.map((l) => [l.ref, l.env]));
  assert.deepEqual([byRef[acmeRefs[0]], byRef[betaRefs[0]], byRef[hostRef]], ['acme', 'beta', 'host'], 'all: every log, each line with its env');
  const ownerKeyOf = all.json.entries.find((l) => l.ref === acmeRefs[0]);
  assert.deepEqual([typeof ownerKeyOf.who, ownerKeyOf.role], ['string', 'owner'], 'a key and a role');
  assert.ok(!all.text.includes('"owner-password-1"') && !/"(displayName|name|login)"/.test(all.text), 'never a name or a login');
  const one = await hcall('admin', 'GET', '/api/host/server-log?log=beta', { cookie: H.host });
  assert.deepEqual(one.json.entries.map((l) => l.ref), betaRefs);
  const own = await hcall('admin', 'GET', '/api/host/server-log?log=host', { cookie: H.host });
  // The host's own: the back address's line, and the start's (step 6), with whether email is on (plan-added-notices.md, step 5).
  assert.deepEqual(own.json.entries.map((l) => [l.ref, l.env, l.area]).filter((l) => l[2] !== 'startup'), [[hostRef, 'host', 'github']]);
  assert.deepEqual(own.json.entries.filter((l) => l.area === 'startup').map((l) => l.reason), ['The server started.', 'Email is off.'], 'and the start lines');
  const problems = await hcall('admin', 'GET', '/api/host/server-log?log=all&level=problems&area=github', { cookie: H.host });
  assert.equal(problems.json.entries.length, 3);
  const nowhere = await hcall('admin', 'GET', '/api/host/server-log?log=nowhere', { cookie: H.host });
  assert.deepEqual([nowhere.status, nowhere.json.error], [404, 'no such environment']);
  assert.equal((await hcall('admin', 'GET', '/api/host/server-log?level=loud', { cookie: H.host })).status, 400);
  assert.equal((await hcall('admin', 'GET', '/api/host/server-log')).status, 401, 'the console signed out');
  // Where the files are: each environment's own folder, and the host's.
  assert.ok(fs.existsSync(path.join(hostDir, 'environments', 'acme', 'server-log')), 'acme\'s folder');
  assert.ok(fs.existsSync(path.join(hostDir, 'server-log')), 'the host\'s folder');
});

await live('a host: the console\'s refused sign-ins are the host\'s lines; an environment\'s are its owner\'s only', async () => {
  const hostPlanted = { typed: 'console-typed-marker-4410', password: 'console-planted-pass-7731', token: `plantedfirst${crypto.randomBytes(16).toString('hex')}`, envPassword: 'acme-planted-pass-2207' };
  const wrong = await hcall('admin', 'POST', '/api/host/login', { body: { login: 'boss', password: hostPlanted.password } });
  const unknown = await hcall('admin', 'POST', '/api/host/login', { body: { login: hostPlanted.typed, password: hostPlanted.password } });
  assert.deepEqual([wrong.status, wrong.text], [401, '{"error":"wrong username or password"}']);
  assert.deepEqual([unknown.status, unknown.text], [wrong.status, wrong.text], 'an unknown account is answered as a wrong password');
  const envWrong = await hcall('acme', 'POST', '/api/login', { body: { login: 'pat', password: hostPlanted.envPassword } });
  assert.equal(envWrong.status, 401);
  const first = await hcall('acme', 'POST', '/api/login/first-password', { body: { token: hostPlanted.token } });
  assert.equal(first.status, 401, first.text);
  const own = (await hcall('admin', 'GET', '/api/host/server-log?log=host&area=signin', { cookie: H.host })).json.entries;
  assert.deepEqual([...own].reverse().map((l) => [l.env, l.reason, l.role, l.status, l.route]), [
    ['host', 'A host console sign-in with a wrong password.', 'admin', 401, '/api/host/login'],
    ['host', 'A host console sign-in named an account that does not exist.', null, 401, '/api/host/login'],
  ]);
  assert.ok(own[1].who && own[0].who === null, 'the host admin\'s key for a wrong password, nobody for an unknown account');
  const acme = (await hcall('acme', 'GET', '/api/server-log?area=signin', { cookie: H.acme })).json.entries;
  assert.deepEqual([...acme].reverse().map((l) => l.reason), ['A sign-in with a wrong password.', 'A first-password link that had expired, was used already or is not known.']);
  assert.deepEqual([acme[1].role, acme[1].route, typeof acme[1].who], ['member', '/api/login', 'string']);
  assert.equal(acme[0].route, '/api/login/first-password');
  assert.equal((await hcall('beta', 'GET', '/api/server-log?area=signin', { cookie: H.beta })).json.entries.length, 0, 'beta\'s owner reads none of it');
  assert.equal((await hcall('acme', 'GET', '/api/server-log?area=signin', { cookie: H.pat })).status, 403, 'a member reads nothing');
  const all = await hcall('admin', 'GET', '/api/host/server-log?log=all&area=signin', { cookie: H.host });
  assert.equal(all.json.entries.length, 4, 'the host admin reads them all');
  const texts = [...walk(path.join(hostDir, 'server-log')), ...walk(path.join(hostDir, 'environments'))].filter((f) => f.includes(`${path.sep}server-log${path.sep}`)).map((f) => fs.readFileSync(f, 'utf8'));
  texts.push(all.text, wrong.text, first.text, serverOut);
  for (const [w, v] of Object.entries(hostPlanted)) for (const t of texts) assert.ok(!t.includes(v), `${w} found`);
});

await live('a host: another site\'s write is the environment\'s line (its owner\'s, never another\'s), the console\'s the host\'s', async () => {
  const cross = (host, cookie) => new Promise((resolve, reject) => {
    const payload = Buffer.from('{}');
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/spaces', headers: { host: `${host}.localhost:${port}`, cookie, origin: 'https://elsewhere.example', 'content-type': 'application/json', 'content-length': payload.length } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(payload);
  });
  assert.equal(await cross('acme', H.acme), 403);
  assert.equal(await cross('admin', H.host), 403);
  const acme = (await hcall('acme', 'GET', '/api/server-log?area=refused', { cookie: H.acme })).json.entries;
  assert.deepEqual(acme.map((l) => [l.reason, l.status, l.role, l.route]), [['A write came from another site, so it was refused.', 403, 'owner', '/api/spaces']]);
  assert.equal((await hcall('beta', 'GET', '/api/server-log?area=refused', { cookie: H.beta })).json.entries.length, 0, 'beta\'s owner reads none of it');
  const own = (await hcall('admin', 'GET', '/api/host/server-log?log=host&area=refused', { cookie: H.host })).json.entries;
  assert.deepEqual(own.map((l) => [l.env, l.status, l.role]), [['host', 403, 'admin']], 'the console\'s refusal is the host\'s line, of the host admin');
});

await live('a host, step 7: a page report is a line in the log of the environment its address names; the console\'s the host\'s; none for no environment', async () => {
  const at = (host) => `http://${host}.localhost:${port}`;
  const body = (host, p, directive) => cspReport({ 'document-uri': `${at(host)}${p}`, 'effective-directive': directive, 'blocked-uri': `${at(host)}${p}` });
  for (const [host, p, directive] of [['acme', '/login', 'frame-ancestors'], ['admin', '/', 'frame-ancestors'], ['nowhere', '/login', 'frame-ancestors'], ['acme', '/x', 'img-src']]) {
    assert.equal((await pageReportTo(at(host), 'application/csp-report', body(host, p, directive))).status, 204, `${host}${p}`);
  }
  // A report sent to acme about beta's page is read and makes no line anywhere.
  assert.equal((await pageReportTo(at('acme'), 'application/csp-report', body('beta', '/login', 'frame-ancestors'))).status, 204);
  const acme = (await hcall('acme', 'GET', '/api/server-log?area=page', { cookie: H.acme })).json.entries;
  assert.deepEqual([...acme].reverse().map((l) => [l.reason, l.route, l.detail, l.who]), [[SAY7.framed, '/login', 'frame-ancestors', null], [SAY7.resource, '/:x', 'img-src, blocked: self', null]], JSON.stringify(acme));
  assert.equal((await hcall('beta', 'GET', '/api/server-log?area=page', { cookie: H.beta })).json.entries.length, 0, 'beta\'s owner reads none of it');
  const all = (await hcall('admin', 'GET', '/api/host/server-log?log=all&area=page', { cookie: H.host })).json.entries;
  assert.deepEqual(all.map((l) => l.env).sort(), ['acme', 'acme', 'host'], `the console's report is the host's; the unknown address's is nobody's: ${JSON.stringify(all)}`);
  assert.equal(all.find((l) => l.env === 'host').route, '/');
  assert.equal((await hcall('acme', 'GET', '/api/server-log?area=page', { cookie: H.pat })).status, 403, 'a member reads nothing');
});

await stopAll();
children.length = 0;

// --- step 6, live: the start's lines and the storage lines -----------------------------------------------------------------------
const VERSION_NOW = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const STARTED = 'The server started.';
// What may never be in a line or a log answer: planted variable values and file contents. `console` too: also never on the output.
const planted6 = { console: {}, files: {} };
const plant6 = (what, value, { onConsole = true } = {}) => { planted6.files[what] = String(value); if (onConsole) planted6.console[what] = String(value); };
const answers6 = [];
// Every server-log file under `dir`, by its path inside it.
const logFilesOf = (dir) => Object.fromEntries(walk(dir).filter((f) => f.split(path.sep).includes('server-log')).map((f) => [path.relative(dir, f), fs.readFileSync(f, 'utf8')]));
const scan6 = (dir, extra = []) => {
  const texts = { ...logFilesOf(dir), 'the log\'s answers': [...answers6, ...extra].join('\n') };
  assert.ok(Object.keys(texts).length >= 2, 'there are log files to read');
  for (const [where, text] of Object.entries(texts)) {
    for (const [what, value] of Object.entries(planted6.files)) assert.ok(!text.includes(value), `${what} in ${where}`);
    assert.ok(!text.includes(dir) && !text.includes(os.tmpdir()) && !(process.env.HOME && text.includes(process.env.HOME)), `an absolute path in ${where}`);
  }
};

const startDir = tmp('start');
const LK_SECRET = `plantedlivekitsecret${crypto.randomBytes(12).toString('hex')}`;
const GH_SECRET6 = `plantedghsecret${crypto.randomBytes(12).toString('hex')}`;
const PEM6 = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const ADMIN6 = 'planted-admin-pass-6061';
let at6 = '';
await live('step 6: a normal start is one startup info line with the version and the on/off flags, never a value', async () => {
  plant6('the LiveKit secret', LK_SECRET);
  plant6('the GitHub app\'s client secret', GH_SECRET6);
  for (const part of PEM6.split('\n').filter((l) => l.length > 40)) plant6('a line of the GitHub app\'s key', part);
  plant6('the admin\'s password', ADMIN6, { onConsole: false }); // the admin's password is not on the output either, but this is about the log
  plant6('AGENT_TOKENS\'s value', 'planted-agent-value-3390', { onConsole: false }); // the console says it, as it always has
  plant6('TRUST_PROXY_HOPS\'s value', 'planted-hops-4471', { onConsole: false });
  const port6 = await startServer(startDir, {
    ADMIN_PASSWORD: ADMIN6, LIVEKIT_API_SECRET: LK_SECRET, AGENT_TOKENS: 'planted-agent-value-3390', TRUST_PROXY_HOPS: 'planted-hops-4471',
    ISSUES_GITHUB_APP_CLIENT_ID: 'Iv1.checkstartup', ISSUES_GITHUB_APP_CLIENT_SECRET: GH_SECRET6, ISSUES_GITHUB_APP_KEY: PEM6.replace(/\n/g, '\\n'),
  });
  at6 = `http://127.0.0.1:${port6}`;
  const admin = ok(await call('POST', '/api/login', { at: at6, body: { login: 'admin', password: ADMIN6 } }), 'the admin signs in').json.token;
  plant6('the admin\'s session', admin);
  const got = ok(await call('GET', '/api/server-log?area=startup', { at: at6, token: admin }), 'the start\'s lines');
  answers6.push(got.text);
  const started = got.json.entries.filter((l) => l.reason === STARTED);
  assert.equal(started.length, 1, `one start line: ${got.text}`);
  assert.equal(started[0].level, 'info');
  assert.equal(started[0].detail, `v${VERSION_NOW} (dev). LiveKit: on. GitHub app: on. BASE_DOMAIN: not set. Agents: off. Set-up agents: off. Agreements: off.`);
  assert.deepEqual(got.json.entries.filter((l) => l.level === 'warn').map((l) => l.reason).sort(), [
    'AGENT_TOKENS is not true or false: agents stay off.',
    'TRUST_PROXY_HOPS is not a whole number of 0 or more: 1 is used.',
  ], 'the configuration warnings, each a fixed sentence');
  assert.ok(/startup info [23456789A-HJ-NP-Z]{6}: The server started\. v/.test(serverOut), 'said on the server\'s output too');
  scan6(startDir);
  for (const [what, value] of Object.entries(planted6.console)) assert.ok(!serverOut.includes(value), `${what} on the server's output`);
});
await stopAll();
children.length = 0;

const host6 = tmp('hosted6');
const GARBAGE = { app: 'garbage-app-contents-marker-7713 {{{', access: 'garbage-access-contents-marker-2290 [' };
const KEY_FILE_TEXT = 'planted-key-file-contents-8124';
const keyFile = path.join(tmp('keyfile'), 'app-key.pem');
fs.writeFileSync(keyFile, KEY_FILE_TEXT);
// A request to the host with a raw body (a zip).
const rawTo = (host, method, urlPath, { cookie, body, type }) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { host: `${host}.localhost:${port}`, cookie, 'content-type': type, 'content-length': body.length } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
  });
  req.on('error', reject);
  req.end(body);
});
const getBinary = (host, urlPath, cookie) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: urlPath, headers: { host: `${host}.localhost:${port}`, cookie } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
  });
  req.on('error', reject);
  req.end();
});
// A zip's files, [name, bytes], in order.
const unzipAll = (buffer) => new Promise((resolve, reject) => {
  yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zip) => {
    if (err) return reject(err);
    const files = [];
    zip.on('error', reject);
    zip.on('end', () => resolve(files));
    zip.on('entry', (entry) => {
      if (entry.fileName.endsWith('/')) return zip.readEntry();
      zip.openReadStream(entry, (e, stream) => {
        if (e) return reject(e);
        const chunks = [];
        stream.on('data', (c) => chunks.push(c));
        stream.on('end', () => { files.push([entry.fileName, Buffer.concat(chunks)]); zip.readEntry(); });
      });
    });
    zip.readEntry();
  });
});
const binary = (host, urlPath, cookie) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: urlPath, headers: { host: `${host}.localhost:${port}`, cookie, 'content-length': 0 } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
  });
  req.on('error', reject);
  req.end();
});
await live('step 6: a data file that can\'t be read is a storage line naming only its file, never its contents or the path', async () => {
  port = await startServer(host6, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-6' });
  let hostCookie = (await hcall('admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-6' } })).cookie;
  for (const slug of ['acme', 'beta']) {
    const made = await hcall('admin', 'POST', '/api/host/environments', { cookie: hostCookie, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-6' } } });
    assert.equal(made.status, 201, made.text);
  }
  await stopAll();
  children.length = 0;
  fs.writeFileSync(path.join(host6, 'environments', 'acme', 'app.json'), GARBAGE.app);
  fs.writeFileSync(path.join(host6, 'environments', 'beta', 'access.json'), GARBAGE.access);
  for (const [w, v] of Object.entries(GARBAGE)) plant6(`the garbage in ${w}`, v);
  plant6('the key file\'s contents', KEY_FILE_TEXT);
  plant6('the key file\'s path', keyFile);
  plant6('the GitHub app\'s client secret (host)', GH_SECRET6);
  port = await startServer(host6, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-6', LIVEKIT_API_SECRET: LK_SECRET, ISSUES_GITHUB_APP_CLIENT_ID: 'Iv1.checkstartup', ISSUES_GITHUB_APP_CLIENT_SECRET: GH_SECRET6, ISSUES_GITHUB_APP_KEY_FILE: keyFile });
  hostCookie = (await hcall('admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-6' } })).cookie;
  const read = async (query) => { const r = await hcall('admin', 'GET', `/api/host/server-log?${query}`, { cookie: hostCookie }); assert.equal(r.status, 200, r.text); answers6.push(r.text); return r.json.entries; };
  const acme = await read('log=acme');
  assert.deepEqual(acme.map((l) => [l.area, l.level, l.env, l.reason, l.detail]), [['storage', 'error', 'acme', 'A data file could not be read, so this environment is not opened.', 'app.json']], 'acme: one line, its file by name');
  const beta = await read('log=beta&area=storage');
  assert.equal(beta.length, 1, JSON.stringify(beta));
  assert.equal(beta[0].reason, 'A data file could not be read, so it was moved out of the way and a new one begun.');
  assert.match(beta[0].detail, /^access\.json, kept as access\.unreadable-\d+\.json\.$/);
  const betaOwner = (await hcall('beta', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-6' } })).cookie;
  const own = await hcall('beta', 'GET', '/api/server-log?area=storage', { cookie: betaOwner });
  answers6.push(own.text);
  assert.deepEqual(own.json.entries.map((l) => l.ref), [beta[0].ref], 'beta\'s owner reads it');
  const start = await read('log=host&area=startup');
  const started = start.filter((l) => l.reason === STARTED);
  assert.equal(started.length, 2, `one start line a start (two starts): ${JSON.stringify(start)}`);
  assert.equal(started[0].detail, `v${VERSION_NOW} (dev). LiveKit: on. GitHub app: off. BASE_DOMAIN: set. Agents: off. Set-up agents: off. Agreements: off.`);
  assert.ok(start.some((l) => l.level === 'warn' && l.reason === 'The GitHub app\'s private key could not be read. The GitHub app is off.'), 'the key file that could not be read');
  // A restore of a copy: a line in the host's log and in the environment's own, of the host admin, written in beta's own log,
  // which is kept through the restore (lines from before the backup and after it), never replaced by the backup's older one.
  const backup = await binary('admin', '/api/host/environments/beta/backup', hostCookie);
  assert.equal(backup.status, 200);
  const backupFiles = await unzipAll(backup.body);
  assert.ok(backupFiles.some(([name]) => name.startsWith('server-log/')), 'the host\'s backup carries beta\'s log');
  // A later line, after the backup: a wrong password in beta.
  plant6('a wrong password typed in beta', 'wrong-pass-restore-6', { onConsole: false });
  assert.equal((await hcall('beta', 'POST', '/api/login', { body: { login: 'owner', password: 'wrong-pass-restore-6' } })).status, 401);
  const later = (await read('log=beta&area=signin'))[0];
  assert.ok(later && later.reason === 'A sign-in with a wrong password.', 'the later line');
  const betaLog = path.join(host6, 'environments', 'beta', 'server-log');
  const logRefs = () => new Set(Object.values(logFilesOf(betaLog)).join('').split('\n').filter(Boolean).map((l) => JSON.parse(l).ref));
  // A restore that fails half way (a file, then a folder of the same name): the log is still there, whole.
  const broken = zipFiles([...backupFiles, ['zz-half.json', Buffer.from('{}')], ['zz-half.json/inside.json', Buffer.from('{}')]]);
  const half = await rawTo('admin', 'POST', '/api/host/environments/beta/restore?backup=1', { cookie: hostCookie, body: broken, type: 'application/zip' });
  assert.equal(half.status, 400, half.text);
  assert.ok(logRefs().has(beta[0].ref) && logRefs().has(later.ref), 'a restore that failed half way leaves the log as it was');
  // The backup again, carrying an older log of beta's and a day file the live log does not have: neither is written.
  const OLD_MARK = 'planted-old-log-line-5531';
  const older = zipFiles([...backupFiles, ['server-log/2020-01-01.jsonl', Buffer.from(`${JSON.stringify({ at: '2020-01-01T00:00:00.000Z', ref: 'ZZZZZZ', area: 'startup', level: 'info', reason: OLD_MARK })}\n`)]]);
  const restored = await rawTo('admin', 'POST', '/api/host/environments/beta/restore?backup=1', { cookie: hostCookie, body: older, type: 'application/zip' });
  assert.equal(restored.status, 200, restored.text);
  const hostRestore = (await read('log=host&area=startup')).filter((l) => l.reason === 'A copy of an environment was restored.');
  assert.deepEqual(hostRestore.map((l) => [l.env, l.role, typeof l.who, l.detail]), [['host', 'admin', 'string', 'beta: the host\'s backup.']]);
  const betaRestore = (await read('log=beta&area=startup')).filter((l) => l.reason === 'A copy of this environment was restored.');
  assert.deepEqual(betaRestore.map((l) => [l.env, l.role, l.who]), [['beta', 'admin', hostRestore[0].who]]);
  assert.ok((await read('log=beta&area=storage')).some((l) => l.ref === beta[0].ref), 'the line from before the backup is kept');
  assert.ok((await read('log=beta&area=signin')).some((l) => l.ref === later.ref), 'the line from after the backup is kept: the live log, not the backup\'s');
  assert.ok(!fs.existsSync(path.join(betaLog, '2020-01-01.jsonl')), 'the backup\'s own day file is not written');
  assert.ok(!Object.values(logFilesOf(betaLog)).join('').includes(OLD_MARK), 'nothing of the backup\'s log is');
  assert.ok(!fs.existsSync(path.join(host6, 'environments', 'beta', 'zz-half.json')), 'the half-restored files are gone');
  // An owner's copy carries no log; its restore keeps the live one too, with its own restore line.
  const ownerCookie = (await hcall('beta', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-6' } })).cookie;
  const copy = await getBinary('beta', '/api/environment/export', ownerCookie);
  assert.equal(copy.status, 200);
  assert.ok(!(await unzipAll(copy.body)).some(([name]) => name.startsWith('server-log/')), 'an owner\'s copy carries no log');
  const fromCopy = await rawTo('admin', 'POST', '/api/host/environments/beta/restore', { cookie: hostCookie, body: copy.body, type: 'application/zip' });
  assert.equal(fromCopy.status, 200, fromCopy.text);
  const kept = await read('log=beta');
  for (const ref of [beta[0].ref, later.ref, betaRestore[0].ref]) assert.ok(kept.some((l) => l.ref === ref), `the line ${ref} is kept through the owner's copy's restore`);
  assert.equal(kept.filter((l) => l.reason === 'A copy of this environment was restored.').length, 2, 'and the second restore is its own line');
  scan6(host6);
  for (const [what, value] of Object.entries(planted6.console)) assert.ok(!serverOut.includes(value), `${what} on the server's output`);
});
await stopAll();
children.length = 0;

const blocked = tmp('blocked');
fs.writeFileSync(path.join(blocked, 'server-log'), 'a file where the log folder goes');
await live('step 6: a server-log folder that can\'t be written does not stop the server: its lines go to the console, said once', async () => {
  const before = serverOut.length;
  const port6 = await startServer(blocked, { ADMIN_PASSWORD: 'testpass1234' });
  const at = `http://127.0.0.1:${port6}`;
  const admin = ok(await call('POST', '/api/login', { at, body: { login: 'admin', password: 'testpass1234' } }), 'the admin signs in').json.token;
  for (let i = 0; i < 3; i += 1) assert.equal((await call('POST', '/api/login', { at, body: { login: 'admin', password: 'wrong-pass-6' } })).status, 401, 'a refusal that writes a line');
  const got = ok(await call('GET', '/api/server-log', { at, token: admin }), 'the log reads');
  assert.deepEqual(got.json.entries, [], 'nothing written, nothing read');
  const out = serverOut.slice(before);
  assert.equal((out.match(/The server log cannot be written \(server-log in the data folder, E[A-Z]+\), so its lines go to the console only\./g) || []).length, 1, out);
  assert.ok(!/The server log could not be written/.test(out), 'and not said again on every line');
  assert.ok(/startup info [23456789A-HJ-NP-Z]{6}: The server started\./.test(out) && /signin warn [23456789A-HJ-NP-Z]{6}: /.test(out), 'the lines are on the console');
  assert.equal(children[children.length - 1].exitCode, null, 'still running');
  assert.equal(fs.statSync(path.join(blocked, 'server-log')).isFile(), true, 'the file is left as it is');
});
await stopAll();
children.length = 0;

const portDir = tmp('port');
await live('step 6: a port in use stops the start with a startup error line, written to the log', async () => {
  const taken = net.createServer();
  await new Promise((r) => taken.listen(0, r));
  let stopped = null;
  try { await startServer(portDir, { PORT: String(taken.address().port), ADMIN_PASSWORD: 'testpass1234' }); } catch (err) { stopped = err; }
  await new Promise((r) => taken.close(r));
  assert.ok(stopped && /the server stopped \(1\)/.test(stopped.message), stopped && stopped.message);
  assert.ok(/startup error [23456789A-HJ-NP-Z]{6}: The port is already in use, so the server did not start\. EADDRINUSE/.test(stopped.message), stopped.message);
  const lines = Object.values(logFilesOf(portDir)).join('').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.deepEqual(lines.filter((l) => l.level === 'error').map((l) => [l.area, l.reason, l.detail]), [['startup', 'The port is already in use, so the server did not start.', 'EADDRINUSE']]);
  assert.ok(!lines.some((l) => l.reason === STARTED), 'no start line');
});

await live('step 6: a start that stops on its configuration writes nothing into a data folder with no log yet', async () => {
  const never = path.join(tmp('never'), 'data');
  let stopped = null;
  try { await startServer(never, { PRODUCT_SITE_URL: 'not an address', TEMPLATE: 'project', ADMIN_PASSWORD: 'testpass1234' }); } catch (err) { stopped = err; }
  assert.ok(stopped && /startup error [23456789A-HJ-NP-Z]{6}: PRODUCT_SITE_URL is not a web address, so the server did not start\./.test(stopped.message), stopped && stopped.message);
  assert.ok(!fs.existsSync(never), 'nothing written: not even the data folder');
});

await stopAll();
await new Promise((r) => fake.close(r));
await new Promise((r) => lk.close(r));
for (const d of [dataDir, hostDir, startDir, host6, blocked, portDir, path.dirname(keyFile)]) fs.rmSync(d, { recursive: true, force: true });
say(`OK (${n} groups)`);
process.exit(0);
