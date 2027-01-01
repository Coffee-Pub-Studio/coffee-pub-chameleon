#!/usr/bin/env node
/*
 * check-viewer-passes.mjs -- an OBS viewer's pass for a call, and the access key it was made with.
 *   - server/viewer-passes.js on its own: which viewers are earlier than a replaced key, and how long the calls are looked at;
 *   - a real server with a stand-in call service: a viewer's pass is a short one; each way to replace the key (Regenerate, an
 *     owner made a member, an owner deleted) takes the earlier viewers off every call of a space and nobody else, ends the
 *     old key's live stream at once, and a viewer on the new key stays; a removal without a replace takes nobody off; an
 *     earlier viewer that is there again is taken off again; a call service that does not answer is asked again;
 *   - a hosted server: restoring an environment does the same for its calls, and for no other environment's;
 *   - the viewer page (watchMedia, public/module-host.js) asks for a new pass for every connect: run with a stand-in client.
 * No LiveKit: that a token is refused, renewed or revoked there is not checked here. Nothing leaves localhost.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, startServer, client, quiet } from './presence-harness.mjs';
import { waitFor } from './lib/wait.mjs';

const require = createRequire(import.meta.url);
const { ReplacedKey, viewerName, PASS_LIFE_MS, LOOK_EVERY_MS } = require('../server/viewer-passes.js');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

await test('earlier viewers: made up to the replace; never a person, a guest or a newer one', () => {
  const k = new ReplacedKey();
  const now = Date.now();
  assert.equal(k.looking(now), false, 'nothing replaced: nothing looked at');
  k.replaced(now);
  assert.deepEqual([now - 1000, now, now + 1].map((t) => k.isEarlier(viewerName('abcd', t))), [true, true, false]);
  assert.deepEqual(['obs-', 'obs-?', 'k1', 'guest-x', undefined].map((x) => k.isEarlier(x)), [true, true, false, false, false]);
});
await test('looked at for a whole pass\'s life after the last earlier one', () => {
  const k = new ReplacedKey();
  k.replaced(1000);
  assert.deepEqual([k.looking(1000 + PASS_LIFE_MS - 1), k.looking(1000 + PASS_LIFE_MS)], [true, false]);
  k.again(5000);
  assert.deepEqual([k.looking(5000 + PASS_LIFE_MS - 1), k.looking(5000 + PASS_LIFE_MS)], [true, false]);
});

await test('the viewer page asks for a new pass for every connect, and comes back by itself', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'module-host.js'), 'utf8');
  const from = src.indexOf('async function watchMedia(');
  const body = src.slice(from, src.indexOf('\n}\n', from) + 2);
  const clients = [];
  class Room {
    constructor() { this.on_ = {}; this.tokens = []; this.remoteParticipants = new Map(); clients.push(this); }
    on(name, fn) { this.on_[name] = fn; return this; }
    async connect(_url, token) { this.tokens.push(token); }
    async disconnect() { this.on_.Disconnected?.(); }
  }
  const livekit = { Room, RoomEvent: new Proxy({}, { get: (_t, k) => k }), Track: { Source: {}, Kind: {} } };
  let made = 0;
  let refuse = false;
  const api = async () => { if (refuse) throw new Error('stream key required'); made += 1; return { token: `t${made}`, livekitUrl: 'ws://x' }; };
  const waits = [];
  const timer = (fn, ms) => { waits.push({ fn, ms }); return waits.length; };
  const watch = new Function('livekit', 'brandingOnce', 'api', 'callAddressProblem', 'callConnectProblem', 'location', 'setTimeout', 'clearTimeout', 'MEDIA_UNAVAILABLE', `${body}; return watchMedia;`)(
    livekit, async () => ({ callService: true }), api, () => null, () => ({}), { protocol: 'http:' }, timer, () => {}, '');
  const said = [];
  await watch({ key: 'k1', space: 's1', handlers: { connection: (c) => said.push(c.error || c.connected) } });
  await quiet(20);
  clients[0].on_.Disconnected();
  assert.equal(waits.at(-1).ms, 3000);
  await waits.at(-1).fn();
  assert.deepEqual([clients.length, clients[0].tokens, said], [1, ['t1', 't2'], [true, false, true]]);
  refuse = true; // the key was replaced: it says so and keeps asking, so nothing is left half connected
  clients[0].on_.Disconnected();
  await waits.at(-1).fn();
  assert.deepEqual([said.at(-1), waits.at(-1).ms, clients[0].tokens.length], ['stream key required', 5000, 2]);
});

// The stand-in call service: `calls` is who is on which call, `removed` the viewers the server took off (an owner deleted is taken
// off their calls too, which is not counted here).
let calls = {};
let removed = [];
let down = false;
const standIn = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const what = req.url.split('/').pop();
    const ask = body ? JSON.parse(body) : {};
    const answer = (status, json) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)); };
    if (down) return answer(500, { code: 'internal', msg: 'down' });
    if (what === 'ListRooms') return answer(200, { rooms: Object.keys(calls).map((name) => ({ name, sid: name, numParticipants: 1 })) });
    if (what === 'ListParticipants') return answer(200, { participants: (calls[ask.room] || []).map((identity) => ({ identity, sid: identity, permission: { hidden: identity.startsWith('obs-') } })) });
    if (what === 'RemoveParticipant') {
      if (ask.identity.startsWith('obs-')) removed.push([ask.room, ask.identity, Number(ask.revokeTokenTs) > 0]);
      calls[ask.room] = (calls[ask.room] || []).filter((i) => i !== ask.identity);
    }
    return answer(200, {});
  });
});
await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve));
const taken = (want) => waitFor(() => removed.length >= want.length, { what: 'the earlier viewers taken off' }).then(() => assert.deepEqual([...removed].sort(), want));

const server = await startServer('check-viewer-passes', { LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}`, PORT: process.env.CHECK_PORT || '0' });
try {
  const { call } = client(server.port);
  const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]} answered ${r.status} ${r.text}`); return r.json; };
  const admin = (await ok('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).token;
  const one = (await ok('POST', '/api/spaces', { who: admin, body: { name: 'One' } })).space.id;
  const two = (await ok('POST', '/api/spaces', { who: admin, body: { name: 'Two' } })).space.id;
  let made = 0;
  const owner = async () => { made += 1; return (await ok('POST', '/api/users', { who: admin, body: { login: `o${made}`, displayName: `O ${made}`, role: 'owner', password: 'memberpass1234' } })).user.key; };
  const keyNow = async () => (await ok('GET', '/api/settings', { who: admin })).streamKey;
  const pass = (key, space) => call('POST', `/api/token?s=${encodeURIComponent(key)}`, { body: { role: 'viewer', space } });
  // Viewers on both calls with the key of now, a person and a guest beside them, and a call that is none of this environment's.
  const fill = async () => {
    const key = await keyNow();
    const a = (await pass(key, one)).json;
    const b = (await pass(key, two)).json;
    calls = { [a.call]: ['person-1', 'guest-1', a.identity], [b.call]: [b.identity], 'other.place': ['obs-1-zz'] };
    removed = [];
    return { key, a, b, gone: [[a.call, a.identity, true], [b.call, b.identity, true]].sort() };
  };

  await test('a viewer\'s pass is a hidden, read-only one of 2 minutes', async () => {
    const r = await pass(await keyNow(), one);
    const claims = JSON.parse(Buffer.from(r.json.token.split('.')[1], 'base64url').toString());
    assert.deepEqual([claims.video.hidden, claims.video.canPublish, claims.sub], [true, false, r.json.identity]);
    const life = claims.exp - Math.floor(Date.now() / 1000);
    assert.ok(life > 110 && life <= 121, `${life} s`);
  });

  const ways = {
    Regenerate: () => ok('POST', '/api/stream-key/regenerate', { who: admin, body: {} }),
    'an owner made a member': async () => ok('PATCH', `/api/users/${await owner()}`, { who: admin, body: { role: 'member', replaceKey: true } }),
    'an owner deleted': async () => ok('DELETE', `/api/users/${await owner()}?replaceKey=1`, { who: admin }),
  };
  for (const [way, replace] of Object.entries(ways)) {
    await test(`${way}: the earlier viewers go, the people stay, the new key works`, async () => {
      const { key, a, gone } = await fill();
      const stream = await fetch(`http://127.0.0.1:${server.port}/api/modules/stream/events?s=${encodeURIComponent(key)}`);
      assert.equal(stream.status, 200);
      const reader = stream.body.getReader();
      let ended = 0;
      const reading = (async () => { try { while (!(await reader.read()).done); } catch { /* cut */ } ended = Date.now(); })();
      await quiet(100);
      await replace();
      const answered = Date.now();
      await taken(gone);
      await reading;
      assert.ok(ended - answered < 1000, `the old key's stream ended ${ended - answered} ms after the answer`);
      assert.deepEqual(calls[a.call], ['person-1', 'guest-1']);
      assert.equal((await pass(key, one)).status, 403, 'the old key');
      const fresh = await pass(await keyNow(), one);
      assert.equal(fresh.status, 200);
    });
  }

  await test('looked at again: an earlier viewer that is back goes, one on the new key stays', async () => {
    const { a, gone } = await fill();
    await ways.Regenerate();
    await taken(gone);
    const fresh = (await pass(await keyNow(), one)).json;
    removed = [];
    calls[a.call] = ['person-1', a.identity, fresh.identity];
    await waitFor(() => removed.length, { timeoutMs: LOOK_EVERY_MS + 5000, what: 'the earlier viewer taken off again' });
    await quiet(200);
    assert.deepEqual([removed, calls[a.call]], [[[a.call, a.identity, true]], ['person-1', fresh.identity]]);
  });
  await test('a call service that does not answer is asked again', async () => {
    const { gone } = await fill();
    down = true;
    await ways.Regenerate();
    await quiet(300);
    assert.deepEqual(removed, []);
    down = false;
    await waitFor(() => removed.length >= 2, { timeoutMs: LOOK_EVERY_MS + 5000, what: 'the viewers taken off once it answers' });
    assert.deepEqual([...removed].sort(), gone);
  });
  await test('an owner removed with the key kept: every viewer stays', async () => {
    await fill();
    await ok('DELETE', `/api/users/${await owner()}`, { who: admin });
    await quiet(LOOK_EVERY_MS + 1000);
    assert.deepEqual(removed, []);
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await server.stop();
}

// A hosted server: a restored environment has a new access key, made as it is built.
const hosted = await startServer('check-viewer-passes-hosted', { LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}`, PORT: process.env.CHECK_PORT || '0', BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'host', AGENT_TOKENS: '' });
try {
  // fetch sets no Host header, and the environment is named by it.
  const at = (sub, method, url, { body, cookie, zip } = {}) => new Promise((resolve, reject) => {
    const payload = zip || (body ? Buffer.from(JSON.stringify(body)) : null);
    const req = http.request({ host: '127.0.0.1', port: hosted.port, method, path: url, headers: { host: `${sub}.localhost:${hosted.port}`, accept: 'application/json', ...(payload ? { 'content-type': zip ? 'application/zip' : 'application/json', 'content-length': payload.length } : {}), ...(cookie ? { cookie } : {}) } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(raw.toString('utf8')); } catch { /* a zip */ }
        resolve({ status: res.statusCode, raw, json, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
  const good = async (...a) => { const r = await at(...a); assert.ok(r.status < 300, `${a.slice(0, 3).join(' ')} answered ${r.status} ${r.raw.toString('utf8').slice(0, 300)}`); return r; };
  const host = (await good('admin', 'POST', '/api/host/login', { body: { login: 'host', password: 'testpass1234' } })).cookie;
  const keyOf = (slug) => JSON.parse(fs.readFileSync(path.join(hosted.dir, 'environments', slug, 'app.json'), 'utf8')).secrets.stream;
  const signIn = async (slug) => (await good(slug, 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } })).cookie;
  const space = async (slug, cookie, name) => (await good(slug, 'POST', '/api/spaces', { cookie, body: { name } })).json.space.id;
  const watch = async (slug, key, id) => (await good(slug, 'POST', `/api/token?s=${encodeURIComponent(key)}`, { body: { role: 'viewer', space: id } })).json;
  const places = {};
  for (const slug of ['acme', 'acme-two']) {
    await good('admin', 'POST', '/api/host/environments', { cookie: host, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } });
    places[slug] = await space(slug, await signIn(slug), 'Kept');
  }
  const zip = (await good('admin', 'POST', '/api/host/environments/acme/backup', { cookie: host })).raw;
  const restore = () => good('admin', 'POST', '/api/host/environments/acme/restore?backup=1', { cookie: host, zip });

  await test('a restore: the earlier viewers of that environment go, in a space it no longer has too; the watch goes on', async () => {
    const later = await space('acme', await signIn('acme'), 'Made after the backup');
    await waitFor(() => { try { return keyOf('acme') && keyOf('acme-two'); } catch { return false; } }, { what: 'the keys on disk' });
    const key = keyOf('acme');
    const a = await watch('acme', key, places.acme);
    const b = await watch('acme', key, later);
    const other = await watch('acme-two', keyOf('acme-two'), places['acme-two']);
    assert.ok(a.call.startsWith('acme.') && other.call.startsWith('acme-two.'), `${a.call} ${other.call}`);
    calls = { [a.call]: ['person-1', a.identity], [b.call]: [b.identity], [other.call]: [other.identity] };
    removed = [];
    await restore();
    await taken([[a.call, a.identity, true], [b.call, b.identity, true]].sort());
    assert.deepEqual([calls[a.call], calls[other.call]], [['person-1'], [other.identity]]);
    await waitFor(() => keyOf('acme') !== key, { what: 'the new key' });
    assert.equal((await at('acme', 'POST', `/api/token?s=${encodeURIComponent(key)}`, { body: { role: 'viewer', space: places.acme } })).status, 403, 'the old key');
    const made = keyOf('acme');
    const fresh = await watch('acme', made, places.acme);
    removed = [];
    calls[a.call] = ['person-1', a.identity, fresh.identity];
    await waitFor(() => removed.length, { timeoutMs: LOOK_EVERY_MS + 5000, what: 'the earlier viewer taken off again' });
    await quiet(200);
    assert.deepEqual([removed, calls[a.call], keyOf('acme')], [[[a.call, a.identity, true]], ['person-1', fresh.identity], made], 'and no second key');
  });
  await test('a restore does not end the watch a Regenerate began', async () => {
    const cookie = await signIn('acme');
    const old = await watch('acme', keyOf('acme'), places.acme);
    calls = {};
    await good('acme', 'POST', '/api/stream-key/regenerate', { cookie, body: {} });
    await restore();
    removed = [];
    calls = { [old.call]: [old.identity] };
    await waitFor(() => removed.length, { timeoutMs: LOOK_EVERY_MS + 5000, what: 'the earlier viewer taken off' });
    assert.deepEqual(removed, [[old.call, old.identity, true]]);
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await hosted.stop();
  standIn.close();
  standIn.closeAllConnections();
}
console.log(failed ? `check-viewer-passes: ${failed} failed, ${n} passed` : `check-viewer-passes: ${n} checks passed`);
process.exit(failed ? 1 : 0);
