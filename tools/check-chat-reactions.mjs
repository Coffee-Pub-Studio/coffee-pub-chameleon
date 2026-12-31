#!/usr/bin/env node
/*
 * check-chat-reactions.mjs -- reactions on a chat message, the server's part (documentation/plans/plan-chat-reactions.md,
 * step 1, GitHub #2197): the store (server/chat-history.js) in-process, and PUT /api/spaces/:id/chat/:messageId/reaction
 * with its `chat-reactions` live event against a throwaway server. Who may and may not, the list, the three limits (in
 * parallel too), private messages, pictures, what takes reactions away, a restart, guests, and agents.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { waitFor } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ChatHistory, react, CHAT_LIMITS } = require('../server/chat-history.js');
const { AGENT_ROUTES } = require('../server/agent-routes.js');

const ROLE = "Your role can't use reactions.";
const OFF = 'Reactions are turned off here.';
const UNLISTED = 'That reaction is no longer on the list.';
const MINE_FULL = 'You can give a message 5 reactions at most.';
const FULL = "This message can't take any more reactions.";
const FAST = 'Too many reactions. Wait a moment and try again.';
const GONE = 'That message is gone.';
const BODY = 'Send glyph (the emoji) and on (true or false).';
const PASS = 'that guest pass is not valid; enter again';

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-chat-reactions-'));
const dirOf = (name) => { const dir = path.join(base, name); fs.mkdirSync(dir); return dir; };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const person = (key, who = key) => ({ key, who });
const DAY = 24 * 60 * 60 * 1000;

// --- the store ----------------------------------------------------------------------------------------------------------
await test('the stored shape, on and off, twice each', () => {
  const hist = new ChatHistory(dirOf('store'));
  const m = hist.add('s', { by: 'pat1', who: 'Pat', text: 'hello' });
  assert.ok(!('reactions' in m), 'absent when there are none');
  const up = (key, on, who = key) => hist.setReaction('s', m.id, { glyph: '👍', label: 'Thumbs up', key, who, on });
  assert.deepEqual(up('ana1', false), { reactions: [], changed: false }, 'taking off one never given');
  const want = [{ glyph: '👍', label: 'Thumbs up', by: [person('ana1', 'Ana')] }];
  assert.deepEqual(up('ana1', true, 'Ana'), { reactions: want, changed: true });
  assert.deepEqual(up('ana1', true, 'Ana'), { reactions: want, changed: false }, 'twice is once');
  // The first label stays, whatever the list calls it later.
  hist.setReaction('s', m.id, { glyph: '👍', label: 'Yes', key: 'ben1', who: 'Ben', on: true });
  assert.deepEqual(hist.list('s')[0].reactions, [{ ...want[0], by: [person('ana1', 'Ana'), person('ben1', 'Ben')] }]);
  // What is handed out is a copy.
  hist.list('s')[0].reactions[0].by.length = 0;
  up('ben1', true).reactions[0].by.push(person('x'));
  assert.equal(hist.list('s')[0].reactions[0].by.length, 2, 'a reader cannot change the store');
  hist.flush();
  assert.deepEqual(readJson(hist.file).spaces.s[0].reactions, hist.list('s')[0].reactions, 'on disk');
  assert.deepEqual(new ChatHistory(hist.dir).list('s')[0].reactions, hist.list('s')[0].reactions, 'read back');
  up('ana1', false);
  assert.ok(hist.timer, 'a change is to be written, not only kept in memory');
  assert.deepEqual(up('ben1', false), { reactions: [], changed: true });
  assert.ok(!('reactions' in hist.list('s')[0]), 'the last one off leaves no field');
});

await test('the three limits', () => {
  const one = {};
  const set = (holder, glyph, key, on = true) => react(holder, { glyph, label: glyph, key, who: key, on });
  for (let i = 0; i < 5; i += 1) assert.ok(set(one, `g${i}`, 'ana1').changed);
  assert.deepEqual(set(one, 'g5', 'ana1'), { full: 'mine' });
  set(one, 'g0', 'ana1', false);
  assert.ok(set(one, 'g5', 'ana1').changed, 'one off lets another on');
  const kinds = {};
  for (let i = 0; i < 20; i += 1) assert.ok(set(kinds, `g${i}`, `p${i}`).changed);
  assert.deepEqual(set(kinds, 'g20', 'ana1'), { full: 'message' }, 'a 21st kind');
  assert.ok(set(kinds, 'g3', 'ana1').changed, 'another person on one already there');
  const all = {};
  for (let i = 0; i < 200; i += 1) assert.ok(set(all, 'g', `p${i}`).changed);
  assert.deepEqual(set(all, 'g', 'ana1'), { full: 'message' }, 'a 201st');
  assert.ok(set(all, 'g', 'p7', false).changed, 'a full message still lets one off');
});

await test('private, past 30 days, deleted and cleared', () => {
  const hist = new ChatHistory(dirOf('gone'));
  const give = (id, by = 'ana1') => hist.setReaction('s', id, { glyph: '👍', label: 'Up', key: by, who: by, on: true });
  const m = hist.add('s', { by: 'pat1', who: 'Pat', text: 'one' });
  give(m.id);
  assert.ok(!('reactions' in hist.setVisibility('s', m.id, 'pat1', 'private').message), 'not shown while private');
  assert.ok(!('reactions' in hist.list('s', 'pat1')[0]), 'nor in the history');
  assert.equal(give(m.id), null, 'a private message takes none');
  assert.equal(give(m.id, 'pat1'), null, 'nor from its author');
  assert.equal(readJson(hist.privateFile).spaces.s[0].reactions.length, 1, 'kept with it');
  assert.equal(hist.setVisibility('s', m.id, 'pat1', 'public').message.reactions[0].by.length, 1, 'back when shared again');
  hist.remove('s', m.id, 'pat1');
  assert.equal(give(m.id), null, 'gone');
  hist.add('s', { by: 'pat1', who: 'Pat', text: 'today' });
  const old = hist.add('s', { by: 'pat1', who: 'Pat', text: 'old', at: Date.now() - 1000 });
  hist.spaces.s.find((x) => x.id === old.id).at = Date.now() - 31 * DAY;
  assert.equal(give(old.id), null, 'past 30 days');
  // Clear yours: Pat's messages go with everyone's reactions on them; Pat's on Ana's message stays.
  const ana = hist.add('s', { by: 'ana1', who: 'Ana', text: 'hers' });
  give(ana.id, 'pat1');
  hist.clearByType('s', { type: 'all', scope: 'mine', by: 'pat1' });
  assert.deepEqual(hist.list('s').map((x) => [x.id, x.reactions[0].by[0].key]), [[ana.id, 'pat1']]);
  hist.clear('s');
  assert.equal(give(ana.id), null, 'cleared');
});

await test('a hand-made chat.json: only well-formed reactions are read, within the limits', () => {
  const dir = dirOf('hand');
  const at = Date.now();
  const msg = (i, reactions) => ({ id: `${i}`.padStart(12, '0'), at: at + i, by: 'pat1', who: 'Pat', text: `m${i}`, reactions });
  const many = Array.from({ length: 300 }, (_, i) => person(`p${i}`));
  fs.writeFileSync(path.join(dir, 'chat.json'), JSON.stringify({ spaces: { s: [
    msg(1, 'x'), msg(2, { glyph: '👍' }), msg(3, [null, 7, {}, { glyph: '👍' }, { glyph: '👍', by: [null, {}, { key: 5 }] }, { glyph: 'x'.repeat(5000), by: [person('a')] }]),
    msg(4, [{ glyph: '👍', label: { a: 1 }, extra: 1, by: [{ key: 'ana1', who: 'Ana\u0000', admin: true }, person('ana1')] }, { glyph: '👍', label: 'again', by: [person('b')] }]),
    msg(5, [{ glyph: '👍', label: 'Up', by: many }]),
    msg(6, Array.from({ length: 30 }, (_, i) => ({ glyph: `g${i}`, label: 'L', by: [person('a')] }))),
  ] }, cleared: {} }));
  const [a, b, c, d, e, f] = new ChatHistory(dir).list('s');
  for (const m of [a, b, c]) assert.ok(!('reactions' in m), `${m.text}: dropped`);
  assert.deepEqual(d.reactions, [{ glyph: '👍', label: '👍', by: [person('ana1', 'Ana')] }]);
  assert.equal(e.reactions[0].by.length, CHAT_LIMITS.MAX_REACTIONS);
  assert.equal(f.reactions.length, CHAT_LIMITS.MAX_REACTIONS_KINDS);
});

await test('no agent route reaches reactions', () => {
  assert.deepEqual(AGENT_ROUTES.filter((r) => /reaction/.test(r.path)), []);
});

// --- the server ---------------------------------------------------------------------------------------------------------
const servers = [];
async function startServer(dataDir) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENT_SETUP: 'true', GUEST_CHAT_POSTS_PER_MINUTE: '40' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, out: '', port: 0 };
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { server.out += d; });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  servers.push(server);
  await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${server.out}`);
    server.port = Number(/listening on :(\d+)/.exec(server.out)?.[1] || 0);
    return server.port;
  }, { what: 'the server to listen' });
  return server;
}
let server;
function call(method, urlPath, { body, raw, type, cookie, token } = {}) {
  const payload = raw !== undefined ? raw : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { accept: 'application/json' };
  if (payload) { headers['content-type'] = type || 'application/json'; headers['content-length'] = payload.length; }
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
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const ok = (r, what, status = 200) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const refused = (r, status, error, what) => assert.deepEqual([r.status, r.json?.error], [status, error], what);
async function signIn(login, password) {
  const r = await call('POST', '/api/login', { body: { login, password } });
  ok(r, `${login} signs in`);
  return [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
}
async function watch(space, { cookie, query = '' }) {
  const events = [];
  let req;
  await new Promise((resolve, reject) => {
    req = http.get({ host: '127.0.0.1', port: server.port, path: `/api/live?space=${space}${query}`, headers: cookie ? { cookie } : {} }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`the stream answered ${res.statusCode}`));
      let buf = '';
      res.on('data', (c) => {
        buf += c;
        for (let at = buf.indexOf('\n\n'); at >= 0; at = buf.indexOf('\n\n')) {
          const data = buf.slice(0, at).split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          buf = buf.slice(at + 2);
          if (data) events.push(JSON.parse(data));
        }
      });
      res.on('error', () => {});
      resolve();
    });
    req.on('error', reject);
  });
  await waitFor(() => events.some((e) => e.type === 'ready'), { what: 'the stream to open' });
  return { events, reactions: () => events.filter((e) => e.type === 'chat-reactions'), close: () => req.destroy() };
}

try {
  const dataDir = dirOf('server');
  server = await startServer(dataDir);
  let admin = await signIn('admin', 'admin-password-1');
  const LIST = Array.from({ length: 24 }, (_, i) => ({ id: `r${i}`, glyph: String.fromCodePoint(0x1f600 + i), label: `Face ${i}` }));
  const G = LIST.map((r) => r.glyph);
  const settings = async (body) => ok(await call('PATCH', '/api/settings', { cookie: admin, body }), 'settings');
  const role = async (id, body) => ok(await call('PATCH', `/api/roles/${id}`, { cookie: admin, body }), `${id} column`);
  await settings({ agents: true, setupAgents: true, reactions: LIST });
  // A person of their own for each test that gives many, so one test's tries never meet another's limit.
  const people = {};
  const cookies = {};
  for (const login of ['ana', 'ben', 'cat', 'dan', 'eve', 'fay', 'gus', 'hal', 'ida', 'out']) {
    people[login] = ok(await call('POST', '/api/users', { cookie: admin, body: { login, displayName: login[0].toUpperCase() + login.slice(1), password: `${login}-password-1`, role: 'member' } }), login, 201).user;
    cookies[login] = await signIn(login, `${login}-password-1`);
  }
  const agent = ok(await call('POST', '/api/users', { cookie: admin, body: { agent: true } }), 'an agent', 201).user;
  const setup = ok(await call('POST', '/api/users', { cookie: admin, body: { agent: true, kind: 'setup' } }), 'a set-up agent', 201).user;
  const members = ['ana', 'ben', 'cat', 'dan', 'eve', 'fay', 'gus', 'hal', 'ida'].map((k) => people[k].key);
  const S = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [...members, agent.key] } }), 'Camp').space.id;
  const S2 = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Elsewhere', members: [people.out.key, people.ana.key] } }), 'Elsewhere').space.id;
  const token = ok(await call('POST', `/api/users/${agent.key}/token`, { cookie: admin }), 'its token', 201).token;
  const setupToken = ok(await call('POST', `/api/users/${setup.key}/token`, { cookie: admin }), 'the set-up agent\'s token', 201).token;
  const guestToken = ok(await call('POST', `/api/spaces/${S}/guest-link`, { cookie: admin, body: {} }), 'a guest link').space.guestToken;
  const joinAs = async (name) => {
    const g = ok(await call('POST', '/api/guest-join', { body: { token: guestToken, name } }), `${name} enters`).guest;
    return { ...g, query: `guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(g.pass)}` };
  };
  const post = async (who = 'ana', text = 'hello', space = S) => ok(await call('POST', `/api/spaces/${space}/chat`, { cookie: cookies[who], body: { text } }), 'a post').message.id;
  const url = (id, space = S, query = '') => `/api/spaces/${space}/chat/${id}/reaction${query ? `?${query}` : ''}`;
  const give = (who, id, glyph = G[0], on = true) => call('PUT', url(id), { cookie: cookies[who], body: { glyph, on } });
  const stored = async (id, cookie = admin) => ok(await call('GET', `/api/spaces/${S}/chat`, { cookie }), 'the history').messages.find((m) => m.id === id)?.reactions;
  const face = (i, ...by) => ({ glyph: G[i], label: `Face ${i}`, by: by.map((k) => person(people[k].key, people[k].displayName)) });

  await test('add and take off, twice each; two people; told live once a change, whole', async () => {
    const id = await post();
    const s = await watch(S, { cookie: cookies.ben });
    assert.deepEqual(ok(await give('ana', id), 'on'), { reactions: [face(0, 'ana')] });
    assert.deepEqual(ok(await give('ana', id), 'on again'), { reactions: [face(0, 'ana')] });
    assert.deepEqual(ok(await give('ben', id), 'Ben too').reactions, [face(0, 'ana', 'ben')]);
    assert.deepEqual(await stored(id), [face(0, 'ana', 'ben')], 'in the history');
    ok(await give('ana', id, G[0], false), 'off');
    ok(await give('ana', id, G[0], false), 'off again');
    assert.deepEqual(ok(await give('ben', id, G[0], false), 'the last off'), { reactions: [] });
    assert.equal(await stored(id), undefined);
    await waitFor(() => s.reactions().length >= 4, { what: 'the live events' });
    s.close();
    assert.deepEqual(s.reactions(), [[face(0, 'ana')], [face(0, 'ana', 'ben')], [face(0, 'ben')], []].map((reactions) => ({ type: 'chat-reactions', id, reactions, space: S })));
  });

  await test('what the page sends beside the emoji is ignored; odd bodies and ids are refused', async () => {
    const id = await post();
    const r = await call('PUT', url(id), { cookie: cookies.cat, body: { glyph: G[1], on: true, label: 'Evil', key: people.ana.key, who: 'Ana', by: people.ana.key, name: 'Ana' } });
    assert.deepEqual(ok(r, 'extra fields').reactions, [face(1, 'cat')]);
    for (const body of [{}, [], { glyph: G[0] }, { on: true }, { glyph: '', on: true }, { glyph: G[0], on: 'true' }, { glyph: G[0], on: 1 }, { glyph: G[0], on: null }, { glyph: { a: 1 }, on: true }, { glyph: [G[0]], on: true }, { glyph: 5, on: false }]) {
      refused(await call('PUT', url(id), { cookie: cookies.cat, body }), 400, BODY, JSON.stringify(body));
    }
    refused(await call('PUT', url(id), { cookie: cookies.cat }), 400, BODY, 'no body');
    // Not on the list: near misses, markup, a huge one, half an emoji, names an object has.
    for (const glyph of [`${G[0]} `, 'r0', 'Face 0', '<b>x</b>', 'x'.repeat(50000), '\ud83d', '__proto__', 'constructor', '💣']) {
      refused(await give('dan', id, glyph), 400, UNLISTED, glyph.slice(0, 20));
      assert.deepEqual(ok(await give('dan', id, glyph, false), 'taking off one never given').reactions, [face(1, 'cat')]);
    }
    for (const bad of ['ffffffffffff', 'x', '__proto__', '%2e%2e', 'A'.repeat(3000), '%00']) refused(await give('eve', bad), 404, GONE, bad.slice(0, 20));
    assert.deepEqual(await stored(id), [face(1, 'cat')], 'nothing else was stored');
  });

  await test('another space, a person not in it, signed out, an unknown space', async () => {
    const id = await post('ana');
    const own = await post('out', 'elsewhere', S2);
    const r = await call('PUT', url(id), { cookie: cookies.out, body: { glyph: G[0], on: true } });
    assert.ok([403, 404].includes(r.status), `not in the space: ${r.status}`);
    refused(await call('PUT', url(id, S2), { cookie: cookies.out, body: { glyph: G[0], on: true } }), 404, GONE, 'this message through their own space');
    refused(await call('PUT', url(own), { cookie: cookies.ana, body: { glyph: G[0], on: true } }), 404, GONE, 'and the other way round');
    assert.equal((await call('PUT', url(id), { body: { glyph: G[0], on: true } })).status, 401, 'signed out');
    assert.equal((await call('PUT', url(id, 'nowhere'), { cookie: admin, body: { glyph: G[0], on: true } })).status, 404, 'no such space (an aside has no chat either)');
    assert.equal(await stored(id), undefined);
  });

  await test('the role and the switch, checked by the server; reading is enough, posting is not needed', async () => {
    const id = await post('ana');
    await role('member', { react: false });
    refused(await give('ben', id), 403, ROLE, 'Use reactions off');
    refused(await give('ben', id, G[0], false), 403, ROLE, 'nor off');
    await role('member', { react: true, chat: false });
    ok(await give('ben', id), 'may read, may not post');
    await role('member', { chat: true, chatRead: false });
    refused(await give('ben', id, G[1]), 403, 'your role cannot do that', 'may not read');
    await role('member', { chatRead: true });
    await settings({ allowReactions: false });
    refused(await give('ben', id, G[1]), 403, OFF, 'the switch off');
    refused(await call('PUT', url(id), { cookie: admin, body: { glyph: G[1], on: true } }), 403, OFF, 'for an owner too');
    assert.deepEqual(await stored(id), [face(0, 'ben')], 'the ones there stay');
    await settings({ allowReactions: true });
    assert.equal(ok(await call('PUT', url(id), { cookie: admin, body: { glyph: G[1], on: true } }), 'an owner').reactions.length, 2);
  });

  await test('the event reaches readers of this chat only', async () => {
    const id = await post('ana');
    const elsewhere = await watch(S2, { cookie: cookies.ana }); // Ana is in both spaces: her page there is told of there only
    const ben = await watch(S, { cookie: cookies.ben });
    await role('member', { chatRead: false });
    ok(await call('PUT', url(id), { cookie: admin, body: { glyph: G[2], on: true } }), 'while members may not read');
    await role('member', { chatRead: true });
    ok(await call('PUT', url(id), { cookie: admin, body: { glyph: G[3], on: true } }), 'when they may');
    await waitFor(() => ben.reactions().some((e) => e.reactions.length === 2), { what: 'the second event' });
    assert.equal(ben.reactions().length, 1, 'the first never reached one who could not read');
    const mark = await post('out', 'mark', S2);
    await waitFor(() => elsewhere.events.some((e) => e.id === mark), { what: 'the other space\'s own event' });
    assert.deepEqual(elsewhere.reactions(), [], 'nothing in another space');
    ben.close();
    elsewhere.close();
  });

  await test('a private message: 404 for everyone, its reactions back when it is shared again', async () => {
    const id = await post('ana');
    ok(await give('ben', id), 'while public');
    const s = await watch(S, { cookie: cookies.cat });
    const see = async (visibility) => ok(await call('PATCH', `/api/spaces/${S}/chat/${id}`, { cookie: cookies.ana, body: { visibility } }), visibility).message;
    assert.ok(!('reactions' in await see('private')));
    refused(await give('ben', id, G[0], false), 404, GONE, 'another person');
    refused(await give('ana', id), 404, GONE, 'its author');
    refused(await call('PUT', url(id), { cookie: admin, body: { glyph: G[0], on: true } }), 404, GONE, 'an owner');
    assert.equal(await stored(id, cookies.ana), undefined, 'not shown to its author');
    assert.deepEqual((await see('public')).reactions, [face(0, 'ben')]);
    const told = await waitFor(() => s.events.find((e) => e.type === 'chat-visibility' && e.visibility === 'public'), { what: 'the message shared again' });
    assert.deepEqual(told.message.reactions, [face(0, 'ben')], 'with its reactions');
    assert.deepEqual(s.reactions(), [], 'nothing told while it was private');
    s.close();
  });

  await test('5 a person, in parallel too', async () => {
    const id = await post('ana');
    const all = await Promise.all(G.slice(0, 12).map((g) => give('fay', id, g)));
    assert.equal(all.filter((r) => r.status === 200).length, 5);
    for (const r of all.filter((x) => x.status !== 200)) refused(r, 409, MINE_FULL, 'a sixth');
    assert.equal((await stored(id)).length, 5);
    const same = await Promise.all(Array.from({ length: 8 }, () => give('gus', id, G[0])));
    for (const r of same) ok(r, 'the same one, eight times at once');
    assert.equal((await stored(id)).flatMap((x) => x.by).filter((b) => b.key === people.gus.key).length, 1);
  });

  await test('a sender\'s own limit: 30 in 10 seconds, apart from messages', async () => {
    const id = await post('hal');
    const all = await Promise.all(Array.from({ length: 34 }, (_, i) => give('hal', id, G[0], i % 2 === 0)));
    assert.equal(all.filter((r) => r.status === 200).length, 30);
    for (const r of all.filter((x) => x.status !== 200)) refused(r, 429, FAST, 'the 31st');
    await post('hal', 'still posting');
    ok(await give('ida', id), 'someone else');
  });

  await test('pictures: the same route, gone with the picture', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const { id } = ok(await call('POST', `/api/spaces/${S}/chat/pictures?file=a.png`, { cookie: cookies.ana, raw: png, type: 'image/png' }), 'a picture');
    const s = await watch(S, { cookie: cookies.ben });
    assert.deepEqual(ok(await give('eve', id, G[4]), 'on').reactions, [face(4, 'eve')]);
    refused(await call('PUT', url(id, S2), { cookie: cookies.ana, body: { glyph: G[0], on: true } }), 404, GONE, 'through another space');
    await waitFor(() => s.reactions().some((e) => e.id === id), { what: 'the picture\'s event' });
    s.close();
    ok(await call('DELETE', `/api/spaces/${S}/chat/${id}`, { cookie: cookies.ana }), 'deleted');
    refused(await give('eve', id, G[4], false), 404, GONE, 'gone');
  });

  await test('deleted and cleared messages', async () => {
    const id = await post('ana');
    ok(await give('ida', id), 'on');
    ok(await call('DELETE', `/api/spaces/${S}/chat/${id}`, { cookie: cookies.ana }), 'deleted');
    refused(await give('ida', id), 404, GONE, 'a deleted one');
    const cleared = await post('ana', 'to clear');
    ok(await call('DELETE', `/api/spaces/${S}/chat`, { cookie: admin }), 'the chat deleted');
    refused(await give('ida', cleared), 404, GONE, 'a cleared one');
  });

  await test('an emoji taken off the list stays, can be taken off and not added; a new label changes no old one', async () => {
    const id = await post('ana');
    ok(await give('cat', id, G[5]), 'while listed');
    ok(await give('cat', id, G[6]), 'and another');
    await settings({ reactions: LIST.filter((r) => r.glyph !== G[5]).map((r) => (r.glyph === G[6] ? { ...r, label: 'Renamed' } : r)) });
    refused(await give('ida', id, G[5]), 400, UNLISTED, 'nobody adds to it');
    assert.deepEqual(ok(await give('ida', id, G[6]), 'the renamed one').reactions, [face(5, 'cat'), face(6, 'cat', 'ida')]);
    assert.deepEqual(ok(await give('cat', id, G[5], false), 'yours off').reactions, [face(6, 'cat', 'ida')]);
    await settings({ reactions: LIST });
  });

  await test('an agent: refused by the gate, and it reads no reactions', async () => {
    const id = await post('ana', 'for the agent');
    ok(await give('ida', id), 'on');
    for (const [t, what] of [[token, 'an agent'], [setupToken, 'a set-up agent']]) {
      refused(await call('PUT', url(id), { token: t, body: { glyph: G[0], on: true } }), 403, "An agent can't do that.", what);
    }
    const tick = await call('PATCH', '/api/roles/agent', { cookie: admin, body: { react: true } });
    assert.ok(tick.status === 400 || tick.json?.roles?.agent?.react !== true, 'no owner can tick it');
    const read = await call('GET', `/api/spaces/${S}/chat`, { token });
    assert.ok(ok(read, 'an agent reads').messages.some((m) => m.id === id));
    assert.ok(!read.text.includes('reactions'), 'no reactions in what it reads');
    assert.equal((await stored(id)).length, 1);
  });

  await test('guests: by their pass, only while the guest column has Use reactions, with their own limit', async () => {
    const id = await post('ana');
    const [gil, wren] = [await joinAs('Gil'), await joinAs('Wren')];
    const guest = (q, glyph = G[0], on = true, more = {}) => call('PUT', url(id, S, q), { body: { glyph, on, ...more } });
    const by = [{ key: `guest:${gil.id}`, who: 'Gil (Guest)' }, { key: `guest:${wren.id}`, who: 'Wren (Guest)' }];
    assert.deepEqual(ok(await guest(gil.query, G[0], true, { name: 'Ana', key: people.ana.key }), 'Gil').reactions, [{ glyph: G[0], label: 'Face 0', by: [by[0]] }]);
    assert.deepEqual(ok(await guest(wren.query), 'Wren').reactions[0].by, by, 'two guests are two people');
    assert.deepEqual(ok(await guest(gil.query, G[0], false), 'Gil off').reactions[0].by, [by[1]], 'only their own comes off');
    refused(await guest(`guest=${encodeURIComponent(guestToken)}`), 403, PASS, 'no pass');
    refused(await guest(`guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(`${gil.pass}x`)}`), 403, PASS, 'a pass changed by hand');
    const other = await call('PUT', url(id, S2, gil.query), { body: { glyph: G[0], on: true } });
    assert.ok([401, 403, 404].includes(other.status), `another space: ${other.status}`);
    await role('guest', { react: false });
    refused(await guest(gil.query), 403, ROLE, 'the guest column');
    await role('guest', { react: true });
    // 40 a minute a link here, so 20 from one address: 3 are used.
    const all = await Promise.all(Array.from({ length: 22 }, (_, i) => guest(gil.query, G[1], i % 2 === 0)));
    assert.equal(all.filter((r) => r.status === 200).length, 17);
    for (const r of all.filter((x) => x.status !== 200)) refused(r, 429, FAST, 'over the guest limit');
    ok(await call('POST', `/api/spaces/${S}/chat?${gil.query}`, { body: { text: 'still posting' } }), 'a guest\'s messages are counted apart');
    ok(await call('DELETE', `/api/spaces/${S}/guest-link`, { cookie: admin }), 'the link turned off');
    assert.equal((await guest(gil.query)).status, 401, 'a dead link');
  });

  await test('a person taken out of the space, or whose account is gone, can\'t react; theirs stay', async () => {
    const id = await post('ana');
    ok(await give('dan', id, G[7]), 'Dan, in the space');
    ok(await give('eve', id, G[7]), 'and Eve');
    ok(await call('PATCH', `/api/spaces/${S}`, { cookie: admin, body: { members: [...members.filter((k) => k !== people.dan.key), agent.key] } }), 'Dan taken out');
    const r = await give('dan', id, G[7], false);
    assert.ok([403, 404].includes(r.status) && r.json.error !== GONE, `Dan: ${r.status} ${r.text}`);
    ok(await call('DELETE', `/api/users/${people.eve.key}`, { cookie: admin }), 'Eve\'s account deleted');
    assert.equal((await give('eve', id, G[7], false)).status, 401, 'Eve');
    assert.deepEqual(await stored(id), [face(7, 'dan', 'eve')]);
  });

  // --- after a restart: kept, and the message's own two limits with parallel adds ----------------------------------------
  const keep = await post('ana', 'kept');
  ok(await give('ana', keep, G[8]), 'before the restart');
  await server.stop();
  const file = path.join(dataDir, 'chat.json');
  const disk = readJson(file);
  const seeded = (id, reactions) => disk.spaces[S].push({ id, at: Date.now(), by: people.ana.key, who: 'Ana', text: id, reactions });
  seeded('aaaaaaaaaaaa', [{ glyph: G[0], label: 'Face 0', by: Array.from({ length: 198 }, (_, i) => person(`p${i}`)) }]);
  seeded('bbbbbbbbbbbb', LIST.slice(0, 19).map((r) => ({ glyph: r.glyph, label: r.label, by: [person('p1')] })));
  fs.writeFileSync(file, JSON.stringify(disk));
  server = await startServer(dataDir);
  admin = await signIn('admin', 'admin-password-1');
  const four = ['ana', 'ben', 'cat', 'fay'];
  for (const k of four) cookies[k] = await signIn(k, `${k}-password-1`);

  await test('kept after a restart', async () => assert.deepEqual(await stored(keep), [face(8, 'ana')]));
  await test('200 in all and 20 different ones, with parallel adds', async () => {
    const total = await Promise.all(four.map((k) => give(k, 'aaaaaaaaaaaa', G[0])));
    assert.equal(total.filter((r) => r.status === 200).length, 2);
    for (const r of total.filter((x) => x.status !== 200)) refused(r, 409, FULL, 'past 200');
    assert.equal((await stored('aaaaaaaaaaaa'))[0].by.length, 200);
    const kinds = await Promise.all(four.map((k, i) => give(k, 'bbbbbbbbbbbb', G[19 + i])));
    assert.equal(kinds.filter((r) => r.status === 200).length, 1);
    for (const r of kinds.filter((x) => x.status !== 200)) refused(r, 409, FULL, 'a 21st kind');
    ok(await give('ana', 'bbbbbbbbbbbb', G[0]), 'one already there still takes another person');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await Promise.all(servers.map((s) => s.stop()));
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) { console.error(`check-chat-reactions: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-chat-reactions: ${n} tests passed`);
