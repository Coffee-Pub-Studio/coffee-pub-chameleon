#!/usr/bin/env node
/*
 * check-pinned-spaces.mjs -- each person's pinned projects (plan-left-nav-cards.md, "Pinning a project"), on a real server with a
 * throwaway DATA_DIR:
 *   - GET /api/me/pinned-spaces answers { pinnedSpaces: [] } at first; PUT /api/me/spaces/:id/pin adds the space last and
 *     answers the list; pinning again changes nothing; DELETE takes it off and answers the list (also when it was not pinned);
 *   - the fourth pin is 409; a space the person is not in, the Lobby, an aside and an id that is nothing are 403;
 *   - no session is 401, a guest 403, and an agent's token can't reach any of the three;
 *   - nobody else's answer carries it (the person's own view, another person's view, the owner's view, the listing of people);
 *   - a space the person has left is not answered and its place is free for the next pin;
 *   - kept across a restart, a bad stored list is cleaned on load, and a deleted space leaves the list (check-space-erase and
 *     check-environment-export carry the erase of every list and the owner's copy leaving it out).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const require = createRequire(import.meta.url);
process.env.PRODUCT_NAME = 'Testname';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { Store } = require('../server/store.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-pinned-spaces-'));
let child = null;
let port = 0;
async function startServer() {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, PRODUCT_NAME: 'Testname', ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
const stopServer = () => new Promise((resolve) => {
  if (!child || child.exitCode !== null) return resolve();
  child.removeAllListeners('exit');
  child.once('exit', () => resolve());
  child.kill('SIGTERM');
});
async function call(method, urlPath, { body, token, bearer, raw } = {}) {
  const headers = { accept: 'application/json', ...(token ? { cookie: `app_session=${token}` } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) };
  const payload = raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body);
  if (payload !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}
const signIn = async (login, password) => {
  const r = await call('POST', '/api/login', { body: { login, password } });
  assert.equal(r.status, 200, r.text);
  return r.json.token;
};
const storedUser = (login) => JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8')).users.find((u) => u.login === login);

const FOURTH = 'You can pin 3 spaces. Unpin one first.';
let annToken = null;
let ids = [];
let annKey = null;
try {
  await startServer();
  const admin = await signIn('admin', 'testpass1234');
  for (const login of ['ann', 'ben']) {
    const r = await call('POST', '/api/users', { token: admin, body: { login, displayName: login, role: 'member', password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
  }
  const ann = await signIn('ann', 'memberpass1234');
  annToken = ann;
  const ben = await signIn('ben', 'memberpass1234');
  const userKey = async (login) => (await call('GET', '/api/users', { token: admin })).json.users.find((u) => u.login === login).key;
  annKey = await userKey('ann');
  const benKey = await userKey('ben');
  const make = async (name, members) => {
    const r = await call('POST', '/api/spaces', { token: admin, body: { name, members } });
    assert.equal(r.status, 200, r.text);
    return r.json.space.id;
  };
  const [a, b, c, d] = [await make('Alpha', [annKey]), await make('Bravo', [annKey]), await make('Charlie', [annKey]), await make('Delta', [annKey])];
  const other = await make('Echo', [benKey]);
  ids = [a, b, c, d];
  const pins = async (token) => (await call('GET', '/api/me/pinned-spaces', { token })).json.pinnedSpaces;
  const put = (token, id) => call('PUT', `/api/me/spaces/${id}/pin`, { token });
  const del = (token, id) => call('DELETE', `/api/me/spaces/${id}/pin`, { token });

  await test('at first: an empty list, not stored, and not cached', async () => {
    const r = await call('GET', '/api/me/pinned-spaces', { token: ann });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { pinnedSpaces: [] });
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal('pinnedSpaces' in storedUser('ann'), false, 'the key is left off the account');
  });

  await test('a pin goes last, in the order made; again changes nothing; the answers are the same list', async () => {
    let r = await put(ann, b);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { pinnedSpaces: [b] });
    assert.equal(r.headers.get('cache-control'), 'no-store');
    r = await put(ann, a);
    assert.deepEqual(r.json, { pinnedSpaces: [b, a] });
    r = await put(ann, b);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { pinnedSpaces: [b, a] }, 'a repeat changes nothing');
    assert.deepEqual(await pins(ann), [b, a]);
    assert.deepEqual(storedUser('ann').pinnedSpaces, [b, a]);
  });

  await test('the fourth is 409 with one sentence and changes nothing; three fit', async () => {
    assert.deepEqual((await put(ann, c)).json.pinnedSpaces, [b, a, c]);
    const r = await put(ann, d);
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json.error, FOURTH);
    assert.deepEqual(await pins(ann), [b, a, c]);
    assert.equal((await put(ann, a)).status, 200, 'an already pinned one is not a fourth');
  });

  await test('DELETE takes one off; one that is not pinned is 200 and changes nothing; the freed place is usable', async () => {
    let r = await del(ann, a);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { pinnedSpaces: [b, c] });
    assert.equal(r.headers.get('cache-control'), 'no-store');
    r = await del(ann, a);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { pinnedSpaces: [b, c] });
    assert.deepEqual((await put(ann, d)).json.pinnedSpaces, [b, c, d]);
    assert.equal((await del(ann, 'nosuchid')).status, 200, 'an id that is nothing is just not pinned');
    assert.deepEqual((await del(ann, b)).json.pinnedSpaces, [c, d]);
    assert.deepEqual((await put(ann, b)).json.pinnedSpaces, [c, d, b], 'pinned again goes last');
  });

  await test('PUT is only for a space the person is in: another\'s, the Lobby and nothing are 403', async () => {
    for (const id of [other, 'lobby', 'nosuchid', 'x'.repeat(200)]) {
      const r = await put(ann, id);
      assert.equal(r.status, 403, `${id.slice(0, 12)}: ${r.text}`);
      assert.equal(r.json.error, 'You can only pin spaces you are in.');
    }
    assert.deepEqual(await pins(ann), [c, d, b]);
    assert.deepEqual(await pins(ben), [], 'and nothing landed on anyone else');
    assert.equal((await put(ben, other)).status, 200, 'a person is in their own');
    assert.deepEqual(await pins(ben), [other]);
    assert.deepEqual(await pins(ann), [c, d, b], 'one person\'s pins are not another\'s');
  });

  await test('nobody else\'s answer carries it', async () => {
    for (const [where, token] of [['/api/me', ann], ['/api/me', ben], ['/api/users', admin], [`/api/users/${annKey}`, admin], ['/api/users', ben]]) {
      const got = await call('GET', where, { token });
      if (got.status !== 200) continue;
      assert.equal(/pinnedSpaces/.test(got.text), false, `${where} leaks the pins`);
    }
  });

  await test('no session gets 401 and a guest 403, and nothing changes', async () => {
    for (const [method, where] of [['GET', '/api/me/pinned-spaces'], ['PUT', `/api/me/spaces/${a}/pin`], ['DELETE', `/api/me/spaces/${a}/pin`]]) {
      const r = await call(method, where);
      assert.equal(r.status, 401, `${method}: ${r.text}`);
      assert.equal(r.json.error, 'sign in first');
    }
    const link = (await call('POST', `/api/spaces/${a}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    for (const [method, where] of [['GET', '/api/me/pinned-spaces'], ['PUT', `/api/me/spaces/${a}/pin`], ['DELETE', `/api/me/spaces/${a}/pin`]]) {
      const r = await call(method, `${where}?guest=${link}`);
      assert.equal(r.status, 403, `${method}: ${r.text}`);
      assert.equal(r.json.error, 'Guests can\'t pin spaces.');
    }
    assert.deepEqual(await pins(ann), [c, d, b]);
  });

  await test('an agent\'s token can\'t reach it', async () => {
    assert.equal((await call('PATCH', '/api/settings', { token: admin, body: { agents: true } })).status, 200);
    const made = await call('POST', '/api/users', { token: admin, body: { agent: true } });
    assert.equal(made.status, 201, made.text);
    const tok = await call('POST', `/api/users/${made.json.user.key}/token`, { token: admin });
    assert.equal(tok.status, 201, tok.text);
    assert.equal((await call('GET', '/api/agent/me', { bearer: tok.json.token })).status, 200, 'the token works where an agent may go');
    for (const [method, where] of [['GET', '/api/me/pinned-spaces'], ['PUT', `/api/me/spaces/${a}/pin`], ['DELETE', `/api/me/spaces/${a}/pin`]]) {
      const r = await call(method, where, { bearer: tok.json.token });
      assert.equal(r.status, 403, `${method} ${where}: ${r.text}`);
      assert.equal(r.json.error, 'An agent can\'t do that.');
    }
    assert.equal('pinnedSpaces' in storedUser(made.json.user.login), false);
  });

  await test('a space the person left is not answered, and its place is free for the next pin', async () => {
    assert.deepEqual(await pins(ann), [c, d, b]);
    const left = await call('DELETE', `/api/spaces/${d}/members/${annKey}`, { token: admin });
    assert.equal(left.status, 200, left.text);
    assert.deepEqual(await pins(ann), [c, b], 'not answered');
    assert.deepEqual(storedUser('ann').pinnedSpaces, [c, d, b], 'still stored until the next change');
    assert.deepEqual((await put(ann, a)).json.pinnedSpaces, [c, b, a], 'three places, none used by the one they left');
    assert.deepEqual(storedUser('ann').pinnedSpaces, [c, b, a], 'and the next PUT dropped it');
  });

  await test('a deleted space leaves everyone\'s list', async () => {
    assert.equal((await call('DELETE', `/api/spaces/${c}`, { token: admin })).status, 200);
    assert.deepEqual(await pins(ann), [b, a]);
    assert.deepEqual(storedUser('ann').pinnedSpaces, [b, a]);
    assert.equal((await del(ann, a)).status, 200);
    assert.equal((await del(ann, b)).status, 200);
    assert.equal('pinnedSpaces' in storedUser('ann'), false, 'an empty list leaves the key off');
    assert.deepEqual((await put(ann, a)).json.pinnedSpaces, [a]);
    assert.deepEqual((await put(ann, b)).json.pinnedSpaces, [a, b]);
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await stopServer();
}

// Seed an aside that Ann is in and a stored list gone bad, then restart: the pins survive and the bad list is cleaned.
await test('a restarted server keeps it; an aside is 403; a bad stored list is cleaned on load', async () => {
  const file = path.join(dataDir, 'app.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.asides = [{ id: 'aside0001', members: [annKey], origin: ids[0], private: false, createdAt: new Date().toISOString() }];
  assert.deepEqual(data.users.find((u) => u.login === 'ann').pinnedSpaces, [ids[0], ids[1]]);
  data.users.find((u) => u.login === 'ben').pinnedSpaces = [ids[0], ids[0], 'bad id!', 7, 'lobby', 'aaaa', 'bbbb', 'cccc'];
  fs.writeFileSync(file, JSON.stringify(data));
  await startServer();
  try {
    const r = await call('GET', '/api/me/pinned-spaces', { token: annToken });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.pinnedSpaces, [ids[0], ids[1]]);
    const aside = await call('PUT', '/api/me/spaces/aside0001/pin', { token: annToken });
    assert.equal(aside.status, 403, aside.text);
    assert.equal(aside.json.error, 'You can only pin spaces you are in.');
  } finally {
    await stopServer();
  }
  const store = new Store(dataDir);
  assert.deepEqual(store.users.find((u) => u.login === 'ben').pinnedSpaces, [ids[0], 'aaaa', 'bbbb'], 'a repeat, a bad id, a number, the Lobby and anything past three are dropped');
  assert.equal('pinnedSpaces' in store.sanitizeUser({ key: 'key1abc', login: 'x', pinnedSpaces: [] }), false);
  assert.equal('pinnedSpaces' in store.sanitizeUser({ key: 'key1abc', login: 'x', pinnedSpaces: 'abc' }), false);
  assert.equal('pinnedSpaces' in store.sanitizeUser({ key: 'key1abc', login: 'x', agent: true, pinnedSpaces: ['aaaa'] }), false, 'never on an agent');
  assert.throws(() => store.setPinnedSpaces('nope', []), /no such user/);
});

fs.rmSync(dataDir, { recursive: true, force: true });
if (failed) {
  console.error(`check-pinned-spaces: ${failed} failed`);
  process.exit(1);
}
console.log(`check-pinned-spaces: ${n} groups ok`);
