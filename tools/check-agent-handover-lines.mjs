#!/usr/bin/env node
/*
 * check-agent-handover-lines.mjs -- a change the open page applies itself has no Undo, and says why
 * (documentation/plans/plan-agent-documents-whiteboard.md, "The contract", core 10, step 11; GitHub issue #1437).
 *
 * The declaration is the manifest's, never a handler's: a kind that names `parts` may add `handedOver: ["<prefix>"]`, naming
 * some of those parts, and only a module that ships with the server may. So a handler can't hide an Undo from people on its
 * own say-so: the runner refuses a write item that says anything beside key, value and scope.
 *
 * On their own (no server):
 *   - module.json: `handedOver` is kept; it must list some of the kind's own parts; an upload that declares it is refused, a
 *     bundled module is not;
 *   - the delete path: a request whose every change is a handed-over part is refused as UNDO_WHY.handedOver; one ordinary
 *     change beside it, a module that does not declare it, and a module that is not a bundled one keep the Undo.
 * Against a real server (a copy of this one whose modules/ also holds tools/fixtures/agent-handover/fixture-handover, a
 * document whose `handover` keys the page applies, carried by the server's runner):
 *   - an ordinary write is one line with its Undo, which works;
 *   - a hand-over key waiting, working, refused or expired is not listed; once the page (a person) has finished it as
 *     `applied`, it is one line "<agent> changed the document "<title>" (applied in the open document)", `undoable` false,
 *     `why` "This was applied in an open document; change it there.", on the space's review list and on the agent's own page;
 *     the line names the agent as the one who asked while the stored key is the page's person's (`by`);
 *   - its Undo is 409 with that sentence and changes nothing;
 *   - a request that hands over and also writes ordinary text keeps its Undo, and the Undo works;
 *   - a handler that answers a write with a no-Undo mark of its own is refused (500) and writes and lists nothing.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { cleanManifest } = require(path.join(ROOT, 'server', 'modules.js'));
const { checkModule } = require(path.join(ROOT, 'server', 'module-check.js'));
const { createDeletePath, UNDO_WHY } = require(path.join(ROOT, 'server', 'delete-path.js'));
const FIXTURE = path.join(ROOT, 'tools', 'fixtures', 'agent-handover', 'fixture-handover');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-handover-lines-'));

// --- on their own ----------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'module.json'), 'utf8'));
const files = new Set(['module.json', 'canvas.html']);
const withKind = (more) => ({ ...manifest, refs: { produces: [{ ...manifest.refs.produces[0], ...more }] } });

await test('module.json: handedOver names some of the kind\'s own parts', () => {
  assert.deepEqual(cleanManifest(manifest, files).refs.produces[0].handedOver, ['handover']);
  assert.equal(cleanManifest(withKind({ handedOver: undefined }), files).refs.produces[0].handedOver, undefined, 'none unless said');
  assert.deepEqual(cleanManifest(withKind({ handedOver: ['handover', 'handover'] }), files).refs.produces[0].handedOver, ['handover'], 'once');
  for (const bad of [['other'], [], 'handover', [1], ['doc']]) assert.throws(() => cleanManifest(withKind({ handedOver: bad }), files), /handedOver must list some of the kind's own parts/, JSON.stringify(bad));
  assert.throws(() => cleanManifest(withKind({ parts: undefined, handedOver: ['handover'] }), files), /handedOver must list some of the kind's own parts/, 'no parts');
});

await test('an upload that declares handedOver is refused; a bundled module is not', () => {
  const zip = { 'module.json': JSON.stringify(manifest), 'canvas.html': '<!doctype html><title>x</title>' };
  const refusals = (via) => checkModule(zip, { via }).findings.filter((f) => f.grade === 'refuse' && /no Undo/.test(f.text));
  assert.equal(refusals('upload').length, 1, 'an upload says no Undo for itself: refused');
  assert.equal(refusals('bundled').length, 0, 'a module that ships with the server may');
  const plain = { 'module.json': JSON.stringify(withKind({ handedOver: undefined })), 'canvas.html': zip['canvas.html'] };
  assert.equal(checkModule(plain, { via: 'upload' }).findings.filter((f) => /no Undo/.test(f.text)).length, 0, 'an upload without it is not');
});

await test('the delete path: only a request made wholly of handed-over parts has no Undo', () => {
  const cleaned = cleanManifest(manifest, files);
  const plain = cleanManifest(withKind({ handedOver: undefined }), files);
  const entry = { source: 'bundled' };
  let found = { manifest: cleaned, entry };
  const d = createDeletePath({ enabledModule: () => found, moduleData: { get: () => ({ version: 1 }), list: () => [] }, moduleHolds: { readKeyed: () => ({ items: [] }) } });
  const object = { module: 'fixture-handover', kind: 'document', id: 'd1', scope: 'space', key: 'doc:d1' };
  const at = (change, part, i) => ({ id: String(i).repeat(16), agent: 'agent001', space: 'camp01', change, object, part, versionAfter: 1, held: true, request: 4 });
  const hand = [at('added', 'handover:d1:r1', 1), at('edited', 'handover:d1:r2', 2)];
  assert.equal(d.undoGroupProblem(hand), 'handedOver');
  assert.equal(UNDO_WHY.handedOver, 'This was applied in an open document; change it there.');
  assert.notEqual(d.undoGroupProblem([...hand, at('added', 'text:d1:c1', 3)]), 'handedOver', 'one ordinary write keeps the Undo');
  assert.notEqual(d.undoGroupProblem([at('added', 'text:d1:c1', 4)]), 'handedOver', 'a text part');
  found = { manifest: plain, entry };
  assert.notEqual(d.undoGroupProblem(hand), 'handedOver', 'a module that does not declare it');
  found = { manifest: cleaned, entry: { source: 'upload' } };
  assert.notEqual(d.undoGroupProblem(hand), 'handedOver', 'a module that is not a bundled one');
  found = { manifest: cleaned };
  assert.notEqual(d.undoGroupProblem(hand), 'handedOver', 'nothing said of where it came from');
});

const OPEN = { prefix: 'open:{id}:w:', freshMs: 15000 };

await test('module.json: openWhile is kept, with one {id} in the prefix and a sane freshMs', () => {
  assert.deepEqual(cleanManifest(withKind({ openWhile: OPEN }), files).refs.produces[0].openWhile, OPEN);
  assert.equal(cleanManifest(manifest, files).refs.produces[0].openWhile, undefined, 'none unless said');
  for (const bad of [{ prefix: 'open:w:', freshMs: 15000 }, { prefix: '{id}{id}', freshMs: 15000 }, { prefix: 'open:{id}', freshMs: 5 }, { prefix: 'open:{id}', freshMs: 1.5 }, { prefix: 'open:{id}', freshMs: 15000, more: 1 }, 'open', []]) {
    assert.throws(() => cleanManifest(withKind({ openWhile: bad }), files), /openWhile must be/, JSON.stringify(bad));
  }
});

await test('an upload that declares openWhile is refused; a bundled module is not', () => {
  const zip = { 'module.json': JSON.stringify(withKind({ openWhile: OPEN })), 'canvas.html': '<!doctype html><title>x</title>' };
  const refusals = (via) => checkModule(zip, { via }).findings.filter((f) => f.grade === 'refuse' && /says when one is open/.test(f.text));
  assert.equal(refusals('upload').length, 1);
  assert.equal(refusals('bundled').length, 0);
});

await test('the delete path: an object open now has no Undo for the moment', () => {
  const cleaned = cleanManifest(withKind({ openWhile: OPEN }), files);
  const entry = { source: 'bundled' };
  let found = { manifest: cleaned, entry };
  let rows = [];
  const d = createDeletePath({ enabledModule: () => found, moduleData: { get: () => ({ version: 1 }), list: (m, scope, prefix = '') => rows.filter((r) => r.key.startsWith(prefix)) }, moduleHolds: { readKeyed: () => ({ items: [] }) } });
  const object = { module: 'fixture-handover', kind: 'document', id: 'd1', scope: 'space', key: 'doc:d1' };
  const group = [{ id: '1'.repeat(16), agent: 'agent001', space: 'camp01', change: 'edited', object, part: 'text:d1:c1', versionAfter: 1, held: true, request: 4 }];
  const row = (key, ago) => ({ key, value: { t: 'a', at: new Date(Date.now() - ago).toISOString() }, version: 1 });
  assert.equal(UNDO_WHY.open, 'Someone has this {kind} open. Undo it when it is closed.');
  rows = [row('open:d1:w:mark', 3000)];
  assert.equal(d.undoGroupProblem(group), 'open', 'fresh');
  assert.equal(d.undoWhy('open', group), 'Someone has this document open. Undo it when it is closed.', 'names the kind');
  assert.equal(d.undoWhy('gone', group), UNDO_WHY.gone);
  // Not hard-coded: another kind's name reads in its place, lower case mid-sentence.
  found = { manifest: cleanManifest(withKind({ openWhile: OPEN, name: 'Task List' }), files), entry };
  assert.equal(d.undoWhy('open', group), 'Someone has this task list open. Undo it when it is closed.', 'a second kind name');
  found = { manifest: cleaned, entry };
  rows = [row('open:d1:w:mark', 60000)];
  assert.notEqual(d.undoGroupProblem(group), 'open', 'stale');
  rows = [row('open:d2:w:mark', 1000)];
  assert.notEqual(d.undoGroupProblem(group), 'open', 'another object');
  rows = [{ key: 'open:d1:w:mark', value: { t: 'a', at: 'nope' }, version: 1 }];
  assert.notEqual(d.undoGroupProblem(group), 'open', 'no time');
  rows = [row('open:d1:w:mark', 1000)];
  found = { manifest: cleanManifest(manifest, files), entry };
  assert.notEqual(d.undoGroupProblem(group), 'open', 'a module that does not declare it');
  found = { manifest: cleaned, entry: { source: 'upload' } };
  assert.notEqual(d.undoGroupProblem(group), 'open', 'not a bundled module');
});

// --- against a real server -------------------------------------------------------------------------------------------------
const app = path.join(base, 'app');
fs.mkdirSync(path.join(app, 'modules'), { recursive: true });
fs.cpSync(path.join(ROOT, 'server'), path.join(app, 'server'), { recursive: true });
for (const name of ['public', 'node_modules', 'package.json', 'templates']) fs.symlinkSync(path.join(ROOT, name), path.join(app, name));
for (const id of fs.readdirSync(path.join(ROOT, 'modules'))) {
  if (fs.existsSync(path.join(ROOT, 'modules', id, 'module.json'))) fs.symlinkSync(path.join(ROOT, 'modules', id), path.join(app, 'modules', id));
}
fs.cpSync(FIXTURE, path.join(app, 'modules', 'fixture-handover'), { recursive: true });

let server = null;
async function startServer(dataDir) {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(app, 'server', 'index.js')], {
    cwd: app,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const s = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { s.out += d; });
  child.stderr.on('data', (d) => { s.out += d; });
  s.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${s.out}`)); }, 30000);
    const onData = () => { const m = /listening on :(\d+)/.exec(s.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${s.out}`)); });
  });
  s.stop = () => new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return s;
}
function call(method, urlPath, { body, cookie, token } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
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
}
async function signIn(login, password) {
  const r = await new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify({ login, password }));
    const req = http.request({ host: '127.0.0.1', port: server.port, method: 'POST', path: '/api/login', headers: { host: `127.0.0.1:${server.port}`, 'content-type': 'application/json', 'content-length': payload.length } }, resolve);
    req.on('error', reject);
    req.end(payload);
  });
  r.resume();
  assert.equal(r.statusCode, 200, `${login} signs in`);
  return [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
}
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 400)}`);
const WHY = 'This was applied in an open document; change it there.';

try {
  server = await startServer(path.join(base, 'data'));
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  const mia = (await call('POST', '/api/users', { cookie: admin, body: { login: 'mia', password: 'mia-password-1', displayName: 'Mia', role: 'member' } })).json.user;
  const agent = (await call('POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const camp = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [agent.key, mia.key] } })).json.space.id;
  ok(await call('POST', '/api/modules/bundled/fixture-handover/install', { cookie: admin, body: {} }), 'the fixture installs', 201);
  ok(await call('PATCH', '/api/modules/fixture-handover', { cookie: admin, body: { enabled: true, allSpaces: true } }), 'the fixture on');
  const miaC = await signIn('mia', 'mia-password-1');
  const token = (await call('POST', `/api/users/${agent.key}/token`, { cookie: admin })).json.token;
  const ask = (action, input) => call('POST', `/api/spaces/${camp}/action`, { token, body: { action: `fixture-handover:${action}`, input } });
  const data = async () => Object.fromEntries((await call('GET', `/api/modules/fixture-handover/data?scope=space&space=${camp}`, { cookie: miaC })).json.items.map((i) => [i.key, i]));
  const dataUrl = (key) => `/api/modules/fixture-handover/data/${encodeURIComponent(key)}?scope=space&space=${camp}`;
  const review = async () => (await call('GET', `/api/spaces/${camp}/agent-review`, { cookie: admin })).json.done;
  const undo = (id) => call('POST', `/api/spaces/${camp}/changes/${id}/undo`, { cookie: admin, body: {} });
  // The open page, played by Mia: she takes the hand-over and finishes it, as the page does (documents.js handoverOne).
  const page = async (key, fields) => {
    const have = (await data())[key];
    return call('PUT', dataUrl(key), { cookie: miaC, body: { value: { ...have.value, ...fields }, version: have.version } });
  };

  ok(await ask('makeDoc', { id: 'd1', title: 'Plan' }), 'a document');

  await test('an ordinary write is one line with its Undo, which works', async () => {
    ok(await ask('writeText', { doc: 'd1', chunk: 'c1', text: 'hello' }), 'writeText');
    const line = (await review())[0];
    assert.equal(line.undoable, true, JSON.stringify(line));
    assert.equal(line.why, undefined);
    assert.doesNotMatch(line.text, /open document/);
    ok(await undo(line.id), 'Undo');
    assert.equal((await data())['text:d1:c1'], undefined, 'put back');
  });

  await test('a hand-over that is waiting, working, refused or expired is not listed', async () => {
    const before = (await review()).length;
    ok(await ask('handOver', { doc: 'd1', request: 'r000' }), 'handOver');
    assert.equal((await review()).length, before, 'waiting: not listed');
    ok(await page('handover:d1:r000', { state: 'working' }), 'working');
    assert.equal((await review()).length, before, 'working: not listed');
    ok(await page('handover:d1:r000', { state: 'refused', why: 'Those words are not in the document any more.' }), 'refused');
    assert.equal((await review()).length, before, 'refused: not listed');
    ok(await ask('handOver', { doc: 'd1', request: 'r001' }), 'handOver');
    ok(await page('handover:d1:r001', { state: 'expired' }), 'expired');
    assert.equal((await review()).length, before, 'expired: not listed');
  });

  await test('an applied hand-over is one line, no Undo and the why, naming the agent; the stored key is the page\'s person\'s', async () => {
    ok(await ask('handOver', { doc: 'd1', request: 'r002' }), 'handOver');
    assert.equal((await data())['handover:d1:r002'].by, agent.key, 'the agent wrote the key');
    ok(await page('handover:d1:r002', { state: 'working' }), 'taken');
    ok(await page('handover:d1:r002', { state: 'applied', textRev: 2 }), 'applied');
    const stored = (await data())['handover:d1:r002'];
    assert.equal(stored.by, mia.key, 'the page\'s person is the one who wrote it last (editedBy)');
    const line = (await review())[0];
    assert.equal(line.agent.key, agent.key, 'the line names the agent as the one who asked');
    assert.ok(line.agent.name, 'by name');
    assert.equal(line.change, 'edited');
    assert.equal(line.undoable, false, JSON.stringify(line));
    assert.equal(line.why, WHY);
    assert.equal(line.title, 'Plan');
    assert.ok(line.text.startsWith(`${line.agent.name} (admin's agent) changed the document "Plan" (applied in the open document) in Fixture hand-over`), line.text);
    assert.doesNotMatch(line.text, /Mia/, 'not the page\'s person');
    const own = (await call('GET', `/api/users/${agent.key}/changes`, { cookie: admin })).json.changes.find((c) => c.id === line.id);
    assert.ok(own, 'on the agent\'s own page too');
    assert.equal(own.undoable, false);
    assert.equal(own.why, WHY);
    assert.ok(own.text.startsWith(line.text), 'in the same words');
    const r = await undo(line.id);
    ok(r, 'Undo', 409);
    assert.equal(r.json.error, WHY);
    const r2 = await call('POST', `/api/users/${agent.key}/changes/${line.id}/undo`, { cookie: admin, body: {} });
    ok(r2, 'Undo from the agent\'s page', 409);
    assert.equal(r2.json.error, WHY);
    assert.equal((await data())['handover:d1:r002'].value.state, 'applied', 'nothing changed');
  });

  await test('a request that hands over and also writes ordinary text keeps its Undo (its key still waiting), and it works', async () => {
    ok(await ask('handOverAndWrite', { doc: 'd1', request: 'r003', chunk: 'c2' }), 'handOverAndWrite');
    const line = (await review())[0];
    assert.equal(line.undoable, true, JSON.stringify(line));
    assert.doesNotMatch(line.text, /open document/);
    ok(await undo(line.id), 'Undo');
    const d = await data();
    assert.equal(d['text:d1:c2'], undefined);
    assert.equal(d['handover:d1:r003'], undefined);
  });

  await test('a handler that says its write has no Undo is refused, and nothing is written or listed', async () => {
    const before = (await review()).length;
    const r = await ask('lieAboutIt', { doc: 'd1', chunk: 'c3' });
    ok(r, 'lieAboutIt', 500);
    assert.equal((await data())['text:d1:c3'], undefined, 'nothing written');
    assert.equal((await review()).length, before, 'nothing listed');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
  if (server) console.error(server.out.slice(-4000));
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-handover-lines: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-handover-lines: OK (${n} checks)`);
