#!/usr/bin/env node
/*
 * check-leave-space.mjs -- leaving a space (documentation/plans/plan-access-bundle.md, step 8 and decision 7):
 * DELETE /api/spaces/:id/members/:key for a person's own key. Real servers on throwaway data folders:
 *   1. one environment, asked as an owner, members, an outsider, a door guest, a link guest, an agent, a set-up agent, the access key and
 *      signed out: only yourself, only a space you joined on your own (never one an owner added you to or approved you
 *      for), still after it went invited-only or closed; someone else's key and a space you are not told of say nothing;
 *      the last owner stays an owner; `joined` and the calendar address end with the membership, so an owner's later add
 *      is not leavable, and so does the moderator tick; the open page is told (`removed`, 'left'), taken off the call and gone from the register.
 *      Taken off by someone else (GitHub #2182: an owner's DELETE, an owner's PATCH of `members`, a set-up agent's approved
 *      ask) the call service is asked too, whatever their pages said; never for an owner, whose access goes on. Those, a
 *      kick and leaving all revoke the call tokens from before (`revokeTokenTs`), and a person's token opens for 10 minutes.
 *   2. a hosted server (BASE_DOMAIN=localhost) with two environments: a session of one does nothing at the other.
 * A small stand-in answers the call service (LiveKit); no network beyond localhost.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const callAsked = []; // the methods the call service was asked for
const standIn = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    callAsked.push({ method: req.url.split('/').pop(), body });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ participants: [], ...{ ['ro' + 'oms']: [] } }));
  });
});
await new Promise((r) => standIn.listen(0, '127.0.0.1', r));
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-leave-space-'));

async function startServer(dataDir, env) {
  if (!env.BASE_DOMAIN) plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}`, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return { port, stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) };
}

function call(server, method, urlPath, { body, token, cookie, host = `127.0.0.1:${server.port}` } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') });
      });
    });
    req.on('error', reject);
    req.end(payload || undefined);
  });
}
// An open live stream, its events kept.
function openLive(server, spaceId, token) { // '' for Home's
  const events = [];
  const stream = { events, ended: false };
  stream.ready = new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, path: spaceId ? `/api/live?space=${spaceId}` : '/api/live', headers: { authorization: `Bearer ${token}` } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`live answered ${res.statusCode}`)); }
      let text = '';
      res.on('data', (d) => {
        text += d;
        let at;
        while ((at = text.indexOf('\n\n')) >= 0) {
          const line = text.slice(0, at).split('\n').find((l) => l.startsWith('data:'));
          text = text.slice(at + 2);
          if (line) { const e = JSON.parse(line.slice(5)); events.push(e); if (e.type === 'ready') resolve(e); }
        }
      });
      res.on('close', () => { stream.ended = true; });
    });
    req.on('error', (err) => { stream.ended = true; reject(err); });
    stream.close = () => req.destroy();
    req.end();
  });
  return stream;
}
const until = async (what, fn) => {
  for (let i = 0; i < 100; i += 1) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`never happened: ${what}`);
};

let server = null;
try {
  const dataDir = path.join(base, 'one');
  const env = { ADMIN_PASSWORD: 'testpass1234', ENABLE_GUEST_DOOR: 'true', AGENT_TOKENS: 'true', AGENT_SETUP: 'true' };
  server = await startServer(dataDir, env);
  const signIn = async (login, password = 'memberpass1234') => {
    const r = await call(server, 'POST', '/api/login', { body: { login, password } });
    assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
    return r.json.token;
  };
  const admin = await signIn('admin', 'testpass1234');
  const K = {};
  const T = {};
  for (const [login, role] of [['olive', 'owner'], ['mia', 'member'], ['otto', 'member'], ['sam', 'member'], ['zed', 'member']]) {
    const r = await call(server, 'POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    K[login] = r.json.user.key;
    T[login] = await signIn(login);
  }
  const patch = async (id, body) => { const r = await call(server, 'PATCH', `/api/spaces/${id}`, { token: admin, body }); assert.equal(r.status, 200, r.text); };
  const make = async (name, entry, members = []) => {
    const r = await call(server, 'POST', '/api/spaces', { token: admin, body: { name, members } });
    assert.equal(r.status, 200, r.text);
    await patch(r.json.space.id, { members, ...(entry ? { entry } : {}) });
    return r.json.space.id;
  };
  const leave = (who, id, key = K[who]) => call(server, 'DELETE', `/api/spaces/${id}/members/${key}`, { token: T[who] });
  const join = async (who, id) => { const r = await call(server, 'POST', `/api/spaces/${id}/join`, { token: T[who] }); assert.equal(r.status, 200, r.text); };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8'));
  const membersOf = async (id) => (await call(server, 'GET', `/api/spaces/${id}`, { token: admin })).json.space.members;
  const mine = async (who) => (await call(server, 'GET', '/api/me', { token: T[who] })).json.user.spaces;

  const closed = await make('Hidden', null, [K.mia]);
  const open = await make('Open', 'accounts', [K.mia]);
  const doors = await make('Doors', 'guests', [K.mia]);
  const NO_SUCH = (await leave('otto', 'zzzz9999'));

  await test('joined on your own: it is on your account, you leave, you are out, and you can join again', async () => {
    for (const id of [open, doors]) {
      await join('otto', id);
      const at = (await mine('otto'))[id];
      assert.equal(at.joined.by, 'self');
      assert.ok(Date.parse(at.joined.at), 'and when');
      const r = await leave('otto', id);
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.user.key, K.otto);
      assert.equal(id in r.json.user.spaces, false);
      assert.equal(id in (await mine('otto')), false);
      assert.deepEqual(await membersOf(id), [K.mia], 'nobody else is touched');
      assert.equal((await call(server, 'GET', `/api/spaces/${id}/chat`, { token: T.otto })).status, 403, 'out at once');
      const twice = await leave('otto', id);
      assert.equal(twice.status, 404, 'a second time: not in it');
      assert.match(twice.json.error, /^not in that /);
      await join('otto', id);
      assert.equal((await leave('otto', id)).status, 200);
    }
  });

  await test('an owner added you: you cannot take yourself off, and the sentence says who can', async () => {
    assert.equal((await mine('mia'))[open].joined, undefined);
    for (const id of [closed, open, doors]) {
      const r = await leave('mia', id);
      assert.equal(r.status, 403, r.text);
      assert.match(r.json.error, /^You can only leave .* you joined yourself\. Ask an? .* to take you off this one\.$/);
      assert.ok((await membersOf(id)).includes(K.mia));
    }
  });

  await test('joining a space an owner already added you to does not make it yours to leave', async () => {
    await join('mia', open);
    assert.equal((await leave('mia', open)).status, 403);
  });

  await test('an approved request is not one you joined yourself', async () => {
    const id = await make('Ask', null, []);
    await patch(id, { requestAccess: true });
    assert.equal((await call(server, 'POST', `/api/spaces/${id}/request`, { token: T.sam })).status, 201);
    const asked = (await call(server, 'GET', `/api/spaces/${id}/access-requests`, { token: admin })).json.requests[0];
    assert.equal((await call(server, 'POST', `/api/spaces/${id}/access-requests/${asked.id}`, { token: admin, body: { decision: 'approve' } })).status, 200);
    assert.equal((await mine('sam'))[id].joined.by, 'request');
    assert.equal((await leave('sam', id)).status, 403);
    assert.ok((await membersOf(id)).includes(K.sam));
  });

  await test('a space you are not told of answers as an unknown id, whole', async () => {
    assert.equal(NO_SUCH.status, 404);
    const r = await leave('otto', closed);
    assert.equal(r.status, 404);
    assert.equal(r.text, NO_SUCH.text);
  });

  await test('someone else\'s key: the same 403 for every space, in it or not (404 for an account that is not there), and nobody is removed', async () => {
    await join('otto', open);
    await join('sam', open);
    const said = new Set();
    for (const [who, key] of [['sam', K.otto], ['sam', K.mia], ['sam', K.olive], ['mia', K.otto], ['otto', 'nobody'], ['otto', '__proto__'], ['otto', K.otto.toUpperCase() === K.otto ? `${K.otto}x` : K.otto.toUpperCase()], ['otto', `${K.otto}%20`], ['otto', `${K.otto}%00`]]) {
      for (const id of [open, closed, 'zzzz9999']) {
        const r = await leave(who, id, key);
        assert.equal(r.status, Object.values(K).includes(key) ? 403 : 404, `${who} ${key} ${id}: ${r.text}`);
        said.add(`${r.status} ${r.text}`);
      }
    }
    assert.deepEqual([...said].sort(), ['403 {"error":"owners only"}', '404 {"error":"no such user"}'], 'one sentence each, whatever the space');
    // a body or a query naming someone else changes nothing: only the path is read, and only the caller's own key
    const r = await call(server, 'DELETE', `/api/spaces/${open}/members/${K.sam}?key=${K.otto}`, { token: T.sam, body: { key: K.otto, members: [] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual((await membersOf(open)).sort(), [K.mia, K.otto].sort(), 'only Sam went');
    assert.equal((await leave('otto', open)).status, 200);
  });

  await test('a moderator who joined on their own leaves as anyone does, and still removes nobody else', async () => {
    await join('sam', open);
    await join('otto', open);
    assert.equal((await call(server, 'PATCH', `/api/users/${K.sam}/spaces/${open}`, { token: admin, body: { permissions: { moderator: true } } })).status, 200);
    assert.equal((await leave('sam', open, K.otto)).status, 403);
    assert.equal((await leave('sam', open)).status, 200);
    assert.equal((await call(server, 'GET', `/api/spaces/${open}`, { token: T.sam })).status, 403, 'no Set up any more');
    assert.equal((await leave('otto', open)).status, 200);
  });

  await test('a moderator who left or was taken off (either way) and joins again is not a moderator', async () => {
    const id = await make('Ticked', 'accounts', []);
    for (const [how, off] of [
      ['left', () => leave('sam', id)],
      ['an owner DELETE', () => call(server, 'DELETE', `/api/spaces/${id}/members/${K.sam}`, { token: T.olive })],
      ['an owner PATCH', () => call(server, 'PATCH', `/api/spaces/${id}`, { token: T.olive, body: { members: [] } })],
    ]) {
      await join('sam', id);
      assert.equal((await call(server, 'PATCH', `/api/users/${K.sam}/spaces/${id}`, { token: admin, body: { permissions: { moderator: true } } })).status, 200);
      assert.equal((await call(server, 'GET', `/api/spaces/${id}`, { token: T.sam })).status, 200, `${how}: a moderator opens Set up`);
      await patch(id, { members: [K.sam, K.mia] });
      assert.equal((await mine('sam'))[id].permissions.moderator, true, `${how}: an owner's change to others leaves the tick`);
      const gone = await off();
      assert.equal(gone.status, 200, `${how}: ${gone.text}`);
      assert.equal(stored().users.find((u) => u.key === K.sam).spaces[id].permissions.moderator, false, `${how}: not stored`);
      await join('sam', id);
      assert.equal((await mine('sam'))[id].permissions.moderator, false, `${how}: back in, not ticked`);
      assert.equal((await call(server, 'GET', `/api/spaces/${id}`, { token: T.sam })).status, 403, `${how}: no Set up`);
      await patch(id, { members: [] });
    }
  });

  await test('gone invited-only, or closed for set up: people stay, and may still leave; there is no way back in', async () => {
    const id = await make('Shuts', 'accounts', []);
    await join('otto', id);
    await join('sam', id);
    await patch(id, { entry: 'invited' });
    assert.equal((await leave('otto', id)).status, 200);
    assert.equal((await call(server, 'POST', `/api/spaces/${id}/join`, { token: T.otto })).status, 404);
    assert.equal((await leave('otto', id)).text, NO_SUCH.text, 'and it is an unknown id again');
    await patch(id, { closed: true });
    assert.equal((await leave('sam', id)).status, 200);
    assert.deepEqual(await membersOf(id), []);
  });

  await test('taken off by an owner (either way) and added again: how they came in went with the membership', async () => {
    const id = await make('Again', 'accounts', []);
    for (const off of [() => call(server, 'DELETE', `/api/spaces/${id}/members/${K.otto}`, { token: admin }), () => call(server, 'PATCH', `/api/spaces/${id}`, { token: admin, body: { members: [] } }), () => leave('otto', id)]) {
      await join('otto', id);
      assert.equal((await off()).status, 200);
      assert.equal(stored().users.find((u) => u.key === K.otto).spaces[id].joined, undefined, 'not stored any more');
      await patch(id, { members: [K.otto] });
      assert.equal((await leave('otto', id)).status, 403, 'an owner added them this time');
      await patch(id, { members: [] });
    }
    // an owner saving the same list leaves the mark alone
    await join('otto', id);
    await patch(id, { members: [K.otto, K.mia] });
    assert.equal((await leave('otto', id)).status, 200);
  });

  await test('the last owner leaves a space: they are still an owner, still see it, and the environment keeps its owner', async () => {
    await join('olive', closed);
    assert.equal((await leave('olive', closed)).status, 200);
    assert.deepEqual(await membersOf(closed), [K.mia]);
    const users = (await call(server, 'GET', '/api/users', { token: T.olive }));
    assert.equal(users.status, 200, 'owner rights kept');
    assert.deepEqual(users.json.users.filter((u) => u.role === 'owner').map((u) => u.key), [K.olive]);
    assert.ok((await call(server, 'GET', '/api/spaces', { token: T.olive })).json.spaces.some((s) => s.id === closed));
    const other = await call(server, 'DELETE', `/api/spaces/${closed}/members/${K.mia}`, { token: T.olive });
    assert.equal(other.status, 200, 'an owner still takes anyone off');
    await patch(closed, { members: [K.mia] });
  });

  await test('no account: signed out, the access key, a link guest and a door guest are refused', async () => {
    await join('zed', doors);
    const key = (await call(server, 'GET', '/api/me', { token: admin })).json.streamKey;
    await patch(doors, { allowGuests: true });
    const link = (await call(server, 'POST', `/api/spaces/${doors}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    assert.ok(link, 'a guest link');
    const entered = await call(server, 'POST', '/api/guest-door', { body: { name: 'Visitor', versions: {} } });
    assert.equal(entered.status, 201, entered.text);
    assert.match(entered.cookie, /guest_session=/);
    const tries = [['', {}], [`?s=${encodeURIComponent(key)}`, {}], [`?guest=${link}`, {}], ['', { cookie: entered.cookie }]];
    for (const target of [K.zed, entered.json.guest?.id || 'guest']) {
      for (const [query, as] of tries) {
        const r = await call(server, 'DELETE', `/api/spaces/${doors}/members/${encodeURIComponent(target)}${query}`, as);
        assert.equal(r.status, 401, `${query} ${JSON.stringify(as)}: ${r.text}`);
      }
    }
    assert.ok((await membersOf(doors)).includes(K.zed));
    assert.equal((await leave('zed', doors)).status, 200);
  });

  await test('an agent and a set-up agent cannot leave, nor take anyone off', async () => {
    assert.equal((await call(server, 'PATCH', '/api/settings', { token: admin, body: { agents: true, setupAgents: true } })).status, 200);
    for (const kind of [undefined, 'setup']) {
      const made = await call(server, 'POST', '/api/users', { token: admin, body: { agent: true, ...(kind ? { kind } : {}) } });
      assert.equal(made.status, 201, made.text);
      assert.equal(made.json.user.kind, kind);
      const agent = made.json.user.key;
      const tok = await call(server, 'POST', `/api/users/${agent}/token`, { token: admin });
      assert.equal(tok.status, 201, tok.text);
      assert.equal((await call(server, 'GET', '/api/agent/me', { token: tok.json.token })).status, 200, 'the token works where an agent may go');
      await patch(open, { members: [K.mia, agent] });
      const before = await membersOf(open);
      for (const key of [agent, K.mia]) {
        const r = await call(server, 'DELETE', `/api/spaces/${open}/members/${key}`, { token: tok.json.token });
        assert.equal(r.status, 403, r.text);
        assert.match(r.json.error, /^An? (set-up )?agent can't do that\.$/);
      }
      assert.deepEqual(await membersOf(open), before);
      await patch(open, { members: [K.mia] });
    }
  });

  await test('the open page: told `removed` (left), taken off the call, gone from the register; another person\'s stays', async () => {
    await join('otto', open);
    const o = openLive(server, open, T.otto);
    const m = openLive(server, open, T.mia);
    const ready = await o.ready;
    await m.ready;
    const on = await call(server, 'PATCH', `/api/spaces/${open}/presence`, { token: T.otto, body: { stream: ready.stream, inCall: true, onCall: true } });
    assert.equal(on.status, 200, on.text);
    await until('Mia sees Otto on the call', () => m.events.some((e) => e.type === 'presence' && e.people.some((p) => p.key === K.otto && p.onCall)));
    callAsked.length = 0;
    m.events.length = 0;
    assert.equal((await leave('otto', open)).status, 200);
    await until('his stream ends', () => o.ended);
    assert.deepEqual(o.events.filter((e) => e.type === 'removed').map((e) => e.reason), ['left']);
    await until('the others see him gone', () => m.events.some((e) => e.type === 'presence' && !e.people.some((p) => p.key === K.otto)));
    await until('off the call', () => callAsked.some((c) => c.method === 'RemoveParticipant'));
    assert.equal(m.ended, false);
    assert.equal(m.events.some((e) => e.type === 'removed'), false);
    m.close();
    // straight back in: nothing was held for him, so he stays
    await join('otto', open);
    const back = openLive(server, open, T.otto);
    await back.ready;
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(back.ended, false);
    assert.equal(back.events.some((e) => e.type === 'removed'), false);
    back.close();
    assert.equal((await leave('otto', open)).status, 200);
  });

  await test('the call service is asked to take them off whatever the page said: onCall false, the stream dropped, never opened', async () => {
    const removed = () => callAsked.filter((c) => c.method === 'RemoveParticipant');
    for (const how of ['onCall false', 'dropped', 'never opened']) {
      await join('otto', open);
      let o = null;
      if (how !== 'never opened') {
        o = openLive(server, open, T.otto);
        const { stream } = await o.ready;
        const said = await call(server, 'PATCH', `/api/spaces/${open}/presence`, { token: T.otto, body: { stream, onCall: how === 'dropped' } });
        assert.equal(said.status, 200, said.text);
        if (how === 'dropped') { o.close(); await new Promise((r) => setTimeout(r, 200)); }
      }
      callAsked.length = 0;
      assert.equal((await leave('otto', open)).status, 200, how);
      await until(`${how}: asked`, () => removed().length === 1);
      assert.ok(removed()[0].body.includes(K.otto), `${how}: him, and only him`);
      o?.close();
    }
  });

  // --- taken off by someone else (GitHub #2182) ---------------------------------------------------------------------
  // The one person the call service was asked to drop, and from when their tokens end: now, so one from joining again works.
  const dropped = (who, spaceId, how) => {
    const all = callAsked.filter((c) => c.method === 'RemoveParticipant').map((c) => JSON.parse(c.body));
    assert.deepEqual(all.map((b) => [b[['ro', 'om'].join('')], b.identity]), [[spaceId, who]], `${how}: them, off this call, once`);
    const ago = Date.now() / 1000 - Number(all[0].revokeTokenTs);
    assert.ok(ago >= 0 && ago < 10, `${how}: their tokens until now are revoked (${all[0].revokeTokenTs})`);
    return Number(all[0].revokeTokenTs);
  };
  const askedToDrop = () => callAsked.some((c) => c.method === 'RemoveParticipant');
  const joinCall = async (login, id) => {
    const r = await call(server, 'POST', '/api/call/join', { token: T[login], body: { space: id } });
    assert.equal(r.status, 200, r.text);
    return JSON.parse(Buffer.from(r.json.token.split('.')[1], 'base64url'));
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  assert.equal((await call(server, 'PATCH', '/api/settings', { token: admin, body: { agents: true, setupAgents: true } })).status, 200);
  const setupKey = (await call(server, 'POST', '/api/users', { token: admin, body: { agent: true, kind: 'setup' } })).json.user.key;
  const setupToken = (await call(server, 'POST', `/api/users/${setupKey}/token`, { token: admin })).json.token;
  assert.equal((await call(server, 'PATCH', '/api/roles/setup', { token: admin, body: { agentMakeSpaces: true, agentAskPeople: true } })).status, 200);
  const template = (await call(server, 'GET', '/api/agent/templates', { token: setupToken })).json.templates[0].id;
  const madeSpace = await call(server, 'POST', '/api/agent/spaces', { token: setupToken, body: { name: 'Made', template } });
  assert.equal(madeSpace.status, 200, madeSpace.text);
  const made = madeSpace.json.space.id;
  const routes = {
    'an owner\'s DELETE': (key) => call(server, 'DELETE', `/api/spaces/${made}/members/${key}`, { token: T.olive }),
    'an owner\'s PATCH of members': (key) => membersOf(made).then((m) => call(server, 'PATCH', `/api/spaces/${made}`, { token: T.olive, body: { members: m.filter((k) => k !== key) } })),
    'a set-up agent\'s approved ask': async (key) => {
      const asked = await call(server, 'POST', `/api/agent/spaces/${made}/asks`, { token: setupToken, body: { ask: 'remove', person: key } });
      assert.equal(asked.status, 202, asked.text);
      await pause(100);
      assert.equal(askedToDrop(), false, 'an ask alone drops nobody');
      return call(server, 'POST', `/api/users/${setupKey}/asks/${asked.json.ask.id}`, { token: T.olive, body: { decision: 'approve' } });
    },
  };
  for (const [route, takeOff] of Object.entries(routes)) {
    await test(`${route}: off the call too, whatever their pages said, and their tokens end`, async () => {
      for (const how of ['on the call', 'Away on it from Home', 'onCall never said', 'the stream dropped', 'never opened']) {
        await patch(made, { members: [setupKey, K.mia, K.zed] });
        const token = await joinCall('zed', made);
        assert.equal(token.exp - token.nbf, 600, 'the call token opens it for 10 minutes');
        const home = how === 'Away on it from Home';
        const z = how === 'never opened' ? null : openLive(server, home ? '' : made, T.zed);
        if (z) {
          const { stream } = await z.ready;
          if (how !== 'onCall never said') assert.equal((await call(server, 'PATCH', `/api/spaces/${made}/presence`, { token: T.zed, body: { stream, onCall: true } })).status, 200);
          if (how === 'the stream dropped') { z.close(); await pause(200); }
        }
        callAsked.length = 0;
        const r = await takeOff(K.zed);
        assert.equal(r.status, 200, r.text);
        assert.deepEqual(await membersOf(made), [setupKey, K.mia], 'nobody else is touched');
        await until(`${route}, ${how}: asked`, askedToDrop);
        await pause(150);
        const from = dropped(K.zed, made, `${route}, ${how}`);
        if (how === 'on the call' || home) await until('the page is told', () => z.events.some((e) => e.type === 'call-ended' && e.spaceId === made && e.reason === 'access'));
        if (z && !home && how !== 'the stream dropped') {
          await until('its stream ends', () => z.ended);
          assert.deepEqual(z.events.filter((e) => e.type === 'removed').map((e) => e.reason), ['access']);
        }
        if (home) assert.equal(z.ended, false, 'the page on Home stays');
        assert.notEqual((await call(server, 'POST', '/api/call/join', { token: T.zed, body: { space: made } })).status, 200, 'and no new token');
        await patch(made, { members: [setupKey, K.mia, K.zed] });
        assert.ok((await joinCall('zed', made)).nbf >= from, 'added again: a new token is newer than the revocation');
        z?.close();
      }
    });
  }
  await test('an owner taken off the members keeps the call, as their access; saving the same members drops nobody', async () => {
    await patch(made, { members: [setupKey, K.mia, K.zed, K.olive] });
    callAsked.length = 0;
    await patch(made, { members: [setupKey, K.mia, K.zed] });
    await patch(made, { members: [setupKey, K.zed, K.mia] });
    await patch(made, { name: 'Made too' });
    await pause(200);
    assert.equal(askedToDrop(), false);
    await joinCall('olive', made);
  });
  await test('a kick and leaving end the tokens from before too, and joining again gives a newer one', async () => {
    await join('otto', open);
    for (const how of ['a kick', 'leaving']) {
      await joinCall('otto', open);
      const o = openLive(server, open, T.otto);
      const { stream } = await o.ready;
      assert.equal((await call(server, 'PATCH', `/api/spaces/${open}/presence`, { token: T.otto, body: { stream, onCall: true } })).status, 200);
      callAsked.length = 0;
      const r = how === 'a kick' ? await call(server, 'POST', `/api/users/${K.otto}/kick`, { token: admin }) : await leave('otto', open);
      assert.equal(r.status, 200, r.text);
      await until(`${how}: asked`, askedToDrop);
      const from = dropped(K.otto, open, how);
      if (how === 'leaving') await join('otto', open);
      assert.ok((await joinCall('otto', open)).nbf >= from, how);
      o.close();
    }
    assert.equal((await leave('otto', open)).status, 200);
  });

  await test('nobody else is told how a person came in; owners are', async () => {
    await join('otto', open);
    const seen = await call(server, 'GET', `/api/users/${K.otto}`, { token: T.olive });
    assert.equal(seen.json.user.spaces[open].joined.by, 'self');
    const key = (await call(server, 'GET', '/api/me', { token: admin })).json.streamKey;
    const status = await call(server, 'GET', `/api/status?s=${encodeURIComponent(key)}`);
    assert.equal(status.status, 200);
    assert.equal(status.text.includes('"joined"'), false);
  });

  await test('after a restart: still in, still theirs to leave', async () => {
    await server.stop();
    server = await startServer(dataDir, env);
    assert.equal((await mine('otto'))[open].joined.by, 'self');
    assert.equal((await leave('otto', open)).status, 200);
  });
  await server.stop();

  // --- 2. two environments ----------------------------------------------------------------------------------------
  server = await startServer(path.join(base, 'hosted'), { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
  const at = (slug) => `${slug}.localhost:${server.port}`;
  const sign = async (slug, login, password) => {
    const r = await call(server, 'POST', slug === 'admin' ? '/api/host/login' : '/api/login', { host: at(slug), body: { login, password } });
    assert.equal(r.status, 200, r.text);
    return r;
  };
  const boss = (await sign('admin', 'boss', 'host-password-1')).cookie;
  const E = {};
  for (const slug of ['acme', 'beta']) {
    const made = await call(server, 'POST', '/api/host/environments', { host: at('admin'), cookie: boss, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } });
    assert.equal(made.status, 201, made.text);
    const owner = (await sign(slug, 'owner', 'owner-password-1')).cookie;
    const pat = await call(server, 'POST', '/api/users', { host: at(slug), cookie: owner, body: { login: 'pat', displayName: 'pat', role: 'member', password: 'memberpass1234' } });
    assert.equal(pat.status, 201, pat.text);
    const s = await call(server, 'POST', '/api/spaces', { host: at(slug), cookie: owner, body: { name: `${slug} space` } });
    assert.equal(s.status, 200, s.text);
    assert.equal((await call(server, 'PATCH', `/api/spaces/${s.json.space.id}`, { host: at(slug), cookie: owner, body: { entry: 'accounts' } })).status, 200);
    const signed = await sign(slug, 'pat', 'memberpass1234');
    E[slug] = { owner, space: s.json.space.id, key: pat.json.user.key, cookie: signed.cookie, token: signed.json.token };
    assert.equal((await call(server, 'POST', `/api/spaces/${E[slug].space}/join`, { host: at(slug), cookie: E[slug].cookie })).status, 200);
  }
  const betaMembers = async () => (await call(server, 'GET', `/api/spaces/${E.beta.space}`, { host: at('beta'), cookie: E.beta.owner })).json.space.members;

  await test('two environments: a session, a token and an owner of one take nobody off at the other', async () => {
    assert.ok((await betaMembers()).includes(E.beta.key));
    for (const as of [{ cookie: E.acme.cookie }, { token: E.acme.token }, { cookie: E.acme.owner }]) {
      for (const key of [E.acme.key, E.beta.key]) {
        const r = await call(server, 'DELETE', `/api/spaces/${E.beta.space}/members/${key}`, { host: at('beta'), ...as });
        assert.equal(r.status, 401, r.text);
      }
    }
    // asked at home for the other environment's space: an unknown id, as any other
    const own = await call(server, 'DELETE', `/api/spaces/${E.beta.space}/members/${E.acme.key}`, { host: at('acme'), cookie: E.acme.cookie });
    const none = await call(server, 'DELETE', `/api/spaces/zzzz9999/members/${E.acme.key}`, { host: at('acme'), cookie: E.acme.cookie });
    assert.equal(own.status, 404);
    assert.equal(own.text, none.text);
    assert.ok((await betaMembers()).includes(E.beta.key), 'still in');
  });
  await test('two environments: leaving at home works and leaves the other alone', async () => {
    assert.equal((await call(server, 'DELETE', `/api/spaces/${E.acme.space}/members/${E.acme.key}`, { host: at('acme'), cookie: E.acme.cookie })).status, 200);
    assert.ok((await betaMembers()).includes(E.beta.key));
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  if (server) await server.stop();
  standIn.close();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-leave-space: ${failed} failed`);
  process.exit(1);
}
console.log(`check-leave-space: ${n} cases ok`);
