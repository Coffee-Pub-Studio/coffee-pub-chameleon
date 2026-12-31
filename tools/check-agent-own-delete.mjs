#!/usr/bin/env node
/*
 * check-agent-own-delete.mjs -- an agent removes the parts it added itself (documentation/plans/
 * plan-agent-documents-whiteboard.md, decision 2: blocks it added itself go directly, with Undo; anyone else's by ask).
 *
 * On their own (no server):
 *   - module.json: an action's `ownParts` is true or false, only on a `write` that is not local, only in a module whose kinds
 *     name parts; kept on the cleaned action;
 *   - the runner's answer (server/module-actions.js outcomeOf): `{ key, delete: true }` only from an action that says
 *     `ownParts`, only in the space, nothing else beside it, once a key, and it counts toward the request's writes;
 *   - the agents' records: a removed part (`deleted` with `part` and `request`) is in its request's group; a delete without a
 *     part (an approved ask) stands alone.
 * Against a real server (a copy of this one whose modules/ also holds tools/fixtures/agent-own-delete/fixture-parts, a board
 * whose blocks are its parts, carried by the server's runner):
 *   - the agent's own block, added by it, goes; its earlier value is held; the request is one line in the space's review list,
 *     and its Undo puts the block back as it was; a request that removes several and one that adds and removes are each one
 *     line, undone whole; a block the agent changed itself since it added it goes too;
 *   - refused, 403 with one sentence, nothing removed: a block a person wrote; one the agent added that a person or
 *     another agent changed since; one another agent added; one a person deleted and wrote again as it was; one whose removal was undone; the
 *     board's own record; a key that is no part (a person's other key, a key with no part id, one that is not there); a request
 *     with one of those beside the agent's own (refused whole);
 *   - an action without `ownParts` that answers a delete: 500, "... it tried to delete something, which needs a person's
 *     approval."; odd shapes (another scope, `delete` not true, a value beside it, a key twice) are refused the same way or as
 *     an answer the server can't use; eleven removals are more than a request's ten writes;
 *   - an Undo after a person wrote the removed key again is 409 "Something new is there now." and the person's value stays.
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
const { outcomeOf, MODULE_ACTION_LIMITS } = require(path.join(ROOT, 'server', 'module-actions.js'));
const { AgentRecords } = require(path.join(ROOT, 'server', 'agent-records.js'));
const FIXTURE = path.join(ROOT, 'tools', 'fixtures', 'agent-own-delete', 'fixture-parts');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const quiet = () => {};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-own-delete-'));

// --- on their own ----------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'module.json'), 'utf8'));
const files = new Set(['module.json', 'canvas.html']);
const install = (m) => cleanManifest(m, files);
const withAction = (more, refs = manifest.refs) => ({ ...manifest, refs, actions: { ...manifest.actions, provides: [{ name: 'go', label: 'Go', effect: 'write', input: { keys: 'string' }, ...more }] } });

await test('module.json: ownParts is true or false, on a write that is not local, in a module whose kinds name parts', () => {
  const kept = install(manifest).actions.provides;
  assert.equal(kept.find((a) => a.name === 'removeBlocks').ownParts, true, 'kept on the action');
  assert.equal(kept.find((a) => a.name === 'removeAny').ownParts, undefined, 'not on one that does not say it');
  assert.equal(install(withAction({ ownParts: false })).actions.provides[0].ownParts, undefined, 'false is the same as none');
  assert.throws(() => install(withAction({ ownParts: 'yes' })), /ownParts must be true or false/);
  assert.throws(() => install(withAction({ ownParts: true, effect: 'destructive' })), /only as a write that is not local/);
  assert.throws(() => install(withAction({ ownParts: true, local: true, effect: undefined })), /(only as a write that is not local|is local)/);
  const noParts = { produces: [{ kind: 'board', name: 'Board', key: 'board:{id}', summary: { title: 'name' } }] };
  assert.throws(() => install(withAction({ ownParts: true }, noParts)), /one of the module's refs kinds must name its parts/);
});

const own = (ref) => ref && ref.module === 'fixture-parts';
const answerOf = (result) => ({ text: JSON.stringify({ result }) });
await test('the runner: a delete only from an action that says ownParts, only { key, delete: true } in the space, counted as a write', () => {
  const del = { writes: [{ key: 'block:b:1', delete: true }, { key: 'block:b:2', value: { text: '2' } }] };
  assert.deepEqual(outcomeOf(answerOf(del), { own }), { fault: 'delete' }, 'no ownParts: the old refusal');
  const out = outcomeOf(answerOf(del), { own, ownParts: true });
  assert.deepEqual(out.writes, [{ key: 'block:b:1', delete: true }, { key: 'block:b:2', value: { text: '2' } }]);
  for (const odd of [{ key: 'k:a:1', delete: true, scope: 'environment' }, { key: 'k:a:1', delete: true, scope: 'person' }, { key: 'k:a:1', delete: 'yes' }, { key: 'k:a:1', delete: false }, { key: 'k:a:1', delete: true, value: 1 }]) {
    assert.deepEqual(outcomeOf(answerOf({ writes: [odd] }), { own, ownParts: true }), { fault: 'delete' }, JSON.stringify(odd));
  }
  assert.deepEqual(outcomeOf(answerOf({ writes: [{ key: 'k:a:1', delete: true }, { key: 'k:a:1', delete: true }] }), { own, ownParts: true }), { fault: 'result' }, 'a key twice');
  assert.deepEqual(outcomeOf(answerOf({ writes: [{ key: 'k:a:1', value: 1 }, { key: 'k:a:1', delete: true }] }), { own, ownParts: true }), { fault: 'result' }, 'a key written and removed');
  assert.deepEqual(outcomeOf(answerOf({ writes: [{ key: '', delete: true }] }), { own, ownParts: true }), { fault: 'result' });
  const many = Array.from({ length: MODULE_ACTION_LIMITS.writes + 1 }, (_, i) => ({ key: `block:b:${i}`, delete: true }));
  assert.deepEqual(outcomeOf(answerOf({ writes: many }), { own, ownParts: true }), { fault: 'writes' }, 'a removal counts as a write');
});

await test('the harness: a delete answer is accepted from an ownParts action and a fault (delete) from one without it', async () => {
  const { onRunner, useModuleDir } = await import('./module-actions-harness.mjs');
  useModuleDir('fixture-parts', FIXTURE);
  const world = { space: { id: 's1', name: 'Camp' }, rows: { 'block:b:1': { text: '1' } } };
  const asked = { keys: 'block:b:1' };
  assert.deepEqual((await onRunner('fixture-parts', 'removeBlocks', asked, world)).writes, [{ key: 'block:b:1', delete: true }], 'ownParts: the delete is carried');
  assert.deepEqual(await onRunner('fixture-parts', 'removeAny', asked, world), { fault: 'delete' }, 'no ownParts: refused');
});

await test('the records: a removed part is in its request\'s group; a delete without a part stands alone', () => {
  const r = new AgentRecords(path.join(base, 'records'), { log: quiet });
  const object = { module: 'fixture-parts', kind: 'board', id: 'b', scope: 'space', key: 'board:b' };
  const added = r.noteObject({ agent: 'agent001', space: 'camp01', change: 'added', object, part: 'block:b:1', versionAfter: 1, held: false, request: 5 });
  const removed = r.noteObject({ agent: 'agent001', space: 'camp01', change: 'deleted', object, part: 'block:b:2', versionAfter: 4, held: true, request: 5 });
  const approved = r.noteObject({ agent: 'agent001', space: 'camp01', change: 'deleted', object, versionAfter: 7, held: true, request: 5, ask: 'a'.repeat(16) });
  assert.equal(removed.part, 'block:b:2', 'the part is kept on a delete');
  assert.deepEqual(r.groupOf(removed.id).map((c) => c.id), [added.id, removed.id], 'one group');
  assert.deepEqual(r.groupOf(approved.id).map((c) => c.id), [approved.id], 'an approved delete stands alone');
  const again = new AgentRecords(path.join(base, 'records'), { log: quiet });
  assert.equal(again.change(removed.id).part, 'block:b:2', 'and read back');
});

// --- against a real server -------------------------------------------------------------------------------------------------
const app = path.join(base, 'app');
fs.mkdirSync(path.join(app, 'modules'), { recursive: true });
fs.cpSync(path.join(ROOT, 'server'), path.join(app, 'server'), { recursive: true });
for (const name of ['public', 'node_modules', 'package.json', 'templates']) fs.symlinkSync(path.join(ROOT, name), path.join(app, name));
for (const id of fs.readdirSync(path.join(ROOT, 'modules'))) {
  if (fs.existsSync(path.join(ROOT, 'modules', id, 'module.json'))) fs.symlinkSync(path.join(ROOT, 'modules', id), path.join(app, 'modules', id));
}
fs.cpSync(FIXTURE, path.join(app, 'modules', 'fixture-parts'), { recursive: true });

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
const ONLY_OWN = "An agent may remove only what it added itself and nobody changed since; anything else needs a person's approval.";

try {
  server = await startServer(path.join(base, 'data'));
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  const mia = (await call('POST', '/api/users', { cookie: admin, body: { login: 'mia', password: 'mia-password-1', displayName: 'Mia', role: 'member' } })).json.user;
  // Each agent is one person's: a person's agents share their limits.
  const agentOf = async (login) => {
    const of = (await call('POST', '/api/users', { cookie: admin, body: { login, password: `${login}-password-1`, role: 'member' } })).json.user.key;
    const cookie = await signIn(login, `${login}-password-1`);
    const { key } = (await call('POST', '/api/users', { cookie, body: { agent: true } })).json.user;
    return { key, of, cookie, token: (await call('POST', `/api/users/${key}/token`, { cookie })).json.token };
  };
  const agentA = await agentOf('ann');
  const agentB = await agentOf('ben');
  // A third, for the last checks: each agent may ask for 20 changes a minute (server/agent-log.js AGENT_LIMITS).
  const agentC = await agentOf('cat');
  const camp = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [...[agentA, agentB, agentC].flatMap((a) => [a.of, a.key]), mia.key] } })).json.space.id;
  // An agent is put in a space by its own person (a members list adds nobody's).
  for (const a of [agentA, agentB, agentC]) ok(await call('PATCH', `/api/users/${a.key}/spaces/${camp}`, { cookie: a.cookie, body: { member: true } }), 'its person adds it');
  ok(await call('POST', '/api/modules/bundled/fixture-parts/install', { cookie: admin, body: {} }), 'the fixture installs', 201);
  ok(await call('PATCH', '/api/modules/fixture-parts', { cookie: admin, body: { enabled: true, allSpaces: true } }), 'the fixture on');
  const miaC = await signIn('mia', 'mia-password-1');
  const tokenA = agentA.token;
  const tokenB = agentB.token;
  const tokenC = agentC.token;
  const ask = (action, input, token = tokenA) => call('POST', `/api/spaces/${camp}/action`, { token, body: { action: `fixture-parts:${action}`, input } });
  const data = async () => Object.fromEntries((await call('GET', `/api/modules/fixture-parts/data?scope=space&space=${camp}`, { cookie: miaC })).json.items.map((i) => [i.key, i]));
  const dataUrl = (key) => `/api/modules/fixture-parts/data/${encodeURIComponent(key)}?scope=space&space=${camp}`;
  const put = (key, value, cookie = miaC) => call('PUT', dataUrl(key), { cookie, body: { value } });
  const review = async () => (await call('GET', `/api/spaces/${camp}/agent-review`, { cookie: admin })).json.done;
  const undo = (id) => call('POST', `/api/spaces/${camp}/changes/${id}/undo`, { cookie: admin, body: {} });
  const removed = async (keys, token = tokenA) => ask('removeBlocks', { keys: keys.join(',') }, token);
  const refusedOwn = (r, what) => {
    ok(r, what, 403);
    assert.equal(r.json.ok, false, what);
    assert.equal(r.json.error, ONLY_OWN, what);
  };

  ok(await ask('makeBoard', { id: 'b', name: 'Plan' }), 'a board');
  ok(await ask('addBlocks', { board: 'b', ids: 'k1,k2,k3,k4,k5,k6,k7,k8,k10' }), 'the agent adds blocks');
  ok(await ask('addBlocks', { board: 'b', ids: 'x1' }, tokenB), 'another agent adds one');
  ok(await ask('addBlocks', { board: 'b', ids: 'c8,c9' }, tokenC), 'and a third two');

  await test('the agent\'s own block goes, as one line with Undo, and Undo puts it back as it was', async () => {
    const before = (await data())['block:b:k1'];
    assert.equal(before.by, agentA.key, 'the agent wrote it');
    const r = await removed(['block:b:k1']);
    ok(r, 'removeBlocks');
    assert.equal(r.json.ok, true);
    assert.equal(r.json.note, 'Removed.');
    assert.equal((await data())['block:b:k1'], undefined, 'gone');
    const line = (await review())[0];
    assert.equal(line.object.kind, 'board');
    assert.equal(line.object.id, 'b');
    assert.equal(line.change, 'edited', 'a removed block changed the board');
    assert.match(line.text, /changed the board "Plan" in Fixture parts/);
    assert.equal(line.undoable, true, JSON.stringify(line));
    ok(await undo(line.id), 'Undo');
    const back = (await data())['block:b:k1'];
    assert.deepEqual(back.value, before.value, 'the value it had');
    assert.equal(back.by, agentA.key, 'and its writer');
    ok(await undo(line.id), 'a second Undo', 409);
    refusedOwn(await removed(['block:b:k1']), 'a block whose removal a person undid is no longer the agent\'s to remove');
  });

  await test('several at once are one line, undone whole', async () => {
    const r = await removed(['block:b:k2', 'block:b:k3']);
    ok(r, 'two removed');
    const d = await data();
    assert.equal(d['block:b:k2'], undefined);
    assert.equal(d['block:b:k3'], undefined);
    const lines = await review();
    assert.equal(lines[0].change, 'edited');
    ok(await undo(lines[0].id), 'Undo');
    const after = await data();
    assert.ok(after['block:b:k2'] && after['block:b:k3'], 'both back');
  });

  await test('adding and removing in one request is one line; its Undo removes what it added and puts back what it removed', async () => {
    const r = await ask('addAndRemove', { board: 'b', ids: 'n1', keys: 'block:b:k4' });
    ok(r, 'addAndRemove');
    let d = await data();
    assert.ok(d['block:b:n1'], 'added');
    assert.equal(d['block:b:k4'], undefined, 'removed');
    const line = (await review())[0];
    assert.equal(line.change, 'edited');
    ok(await undo(line.id), 'Undo');
    d = await data();
    assert.equal(d['block:b:n1'], undefined, 'the added one went');
    assert.ok(d['block:b:k4'], 'the removed one came back');
  });

  await test('a block the agent changed itself since it added it goes too', async () => {
    ok(await ask('editBlock', { key: 'block:b:k5', text: 'changed by the agent' }), 'the agent changes its block');
    ok(await removed(['block:b:k5']), 'removed');
    assert.equal((await data())['block:b:k5'], undefined);
  });

  await test('refused: a person\'s block, one a person or another agent changed since, another agent\'s, one a person wrote again as it was', async () => {
    ok(await put('block:b:p1', { text: 'Mia' }), 'Mia adds a block');
    refusedOwn(await removed(['block:b:p1']), 'a person\'s block');
    const k6 = (await data())['block:b:k6'];
    ok(await put('block:b:k6', { ...k6.value, text: 'Mia was here' }), 'Mia changes the agent\'s block');
    refusedOwn(await removed(['block:b:k6']), 'changed since by a person');
    refusedOwn(await removed(['block:b:x1']), 'another agent\'s block');
    ok(await ask('editBlock', { key: 'block:b:k10', text: 'changed by another agent' }, tokenB), 'another agent changes the agent\'s block');
    refusedOwn(await removed(['block:b:k10']), 'changed since by another agent');
    ok(await removed(['block:b:x1'], tokenB), 'that agent may remove it');
    const k7 = (await data())['block:b:k7'];
    ok(await call('DELETE', dataUrl('block:b:k7'), { cookie: miaC }), 'Mia deletes the agent\'s block');
    ok(await put('block:b:k7', k7.value), 'and writes it again as it was');
    refusedOwn(await removed(['block:b:k7']), 'written again by a person');
    const d = await data();
    assert.ok(d['block:b:p1'] && d['block:b:k6'] && d['block:b:k7'] && d['block:b:k10'], 'nothing removed');
  });

  await test('refused: the board\'s own record, a key that is no part, one that is not there, and a mix (whole)', async () => {
    refusedOwn(await removed(['board:b']), 'the object\'s own record');
    ok(await put('other:1', { text: 'loose' }), 'a key that is no part');
    refusedOwn(await removed(['other:1']), 'an unrelated key');
    refusedOwn(await removed(['block:b']), 'a key with no part id');
    refusedOwn(await removed(['block:b:nothing']), 'a block that is not there');
    refusedOwn(await removed(['block:b:k8', 'block:b:p1']), 'the agent\'s own beside a person\'s');
    const d = await data();
    assert.ok(d['board:b'] && d['other:1'] && d['block:b:k8'] && d['block:b:p1'], 'nothing removed');
  });

  await test('an action without ownParts, odd shapes and more than ten: refused as before', async () => {
    const sentence = "Fixture parts could not carry that out: it tried to delete something, which needs a person's approval.";
    let r = await ask('removeAny', { keys: 'block:b:c8' }, tokenC);
    ok(r, 'removeAny', 500);
    assert.equal(r.json.error, sentence);
    for (const what of ['environment', 'person', 'word', 'value']) {
      r = await ask('oddRemove', { key: 'block:b:c8', what }, tokenC);
      ok(r, what, 500);
      assert.equal(r.json.error, sentence, what);
    }
    r = await ask('oddRemove', { key: 'block:b:c8', what: 'twice' }, tokenC);
    ok(r, 'twice', 500);
    assert.equal(r.json.error, "Fixture parts could not carry that out: it answered something the server can't use.");
    r = await removed(Array.from({ length: 11 }, (_, i) => `block:b:k${i}`), tokenC);
    ok(r, 'eleven', 500);
    assert.equal(r.json.error, 'Fixture parts could not carry that out: it tried to change more than 10 things at once.');
    assert.ok((await data())['block:b:c8'], 'still there');
  });

  await test('a person\'s write after the removal blocks its Undo, and their value stays', async () => {
    ok(await removed(['block:b:c9'], tokenC), 'removed');
    const line = (await review())[0];
    ok(await put('block:b:c9', { text: 'Mia\'s now' }), 'Mia writes the key again');
    const listed = (await review()).find((l) => l.id === line.id);
    assert.equal(listed.undoable, false);
    assert.equal(listed.why, 'Something new is there now.');
    const r = await undo(line.id);
    ok(r, 'Undo', 409);
    assert.equal(r.json.error, 'Something new is there now.');
    assert.deepEqual((await data())['block:b:c9'].value, { text: 'Mia\'s now' });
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
  console.error(`check-agent-own-delete: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-own-delete: OK (${n} checks)`);
