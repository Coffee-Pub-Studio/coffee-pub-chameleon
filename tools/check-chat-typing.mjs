#!/usr/bin/env node
/*
 * check-chat-typing.mjs -- who is typing in Chat (GitHub #2307): the page's side (public/chat-typing.js) with its own
 * timers, and POST /api/spaces/:id/chat/typing with its `chat-typing` live event against a throwaway server. When the
 * page says it, what the others show and for how long; who may send and who hears; the limit; nothing stored or logged.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitFor } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';
import { writingMessage, createTypingSender, createTypingList, typingWords, TYPING_EVERY, TYPING_IDLE, TYPING_DROP } from '../public/chat-typing.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-chat-who-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- the page -----------------------------------------------------------------------------------------------------------
// A clock of our own: timers run when `pass` reaches them.
function clock() {
  let t = 1000;
  let timers = [];
  return {
    now: () => t,
    setTimer: (fn, ms) => { const timer = { fn, at: t + ms }; timers.push(timer); return timer; },
    clearTimer: (timer) => { timers = timers.filter((x) => x !== timer); },
    pass(ms) {
      const end = t + ms;
      for (;;) {
        const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        t = next.at;
        timers = timers.filter((x) => x !== next);
        next.fn();
      }
      t = end;
    },
  };
}
const sender = () => {
  const c = clock();
  const sent = [];
  return { c, sent, s: createTypingSender({ post: (target, on) => sent.push([target, on]), ...c }) };
};

await test('what counts as writing a message', () => {
  assert.equal(writingMessage({ text: 'hi' }), true);
  assert.equal(writingMessage({ text: ' \n ' }), false, 'a cleared box');
  assert.equal(writingMessage({ text: '/t buy milk' }), false, 'a command');
  assert.equal(writingMessage({ text: '  /ai' }), false, 'a command after spaces');
  assert.equal(writingMessage({ text: 'which train', view: 'assistant' }), false, 'the Assistant');
  assert.equal(writingMessage({ text: '/me', aside: true }), true, 'an aside has no commands');
  assert.deepEqual([TYPING_EVERY, TYPING_IDLE, TYPING_DROP], [3000, 5000, 6000]);
});

await test('said at once, then at most every 3 s, and off after 5 s with no key', () => {
  const { c, sent, s } = sender();
  for (let i = 0; i < 29; i += 1) { s.typed('A'); c.pass(100); }
  assert.deepEqual(sent, [['A', true]], 'one in the first 3 s');
  c.pass(100);
  s.typed('A');
  assert.deepEqual(sent, [['A', true], ['A', true]], 'again at 3 s');
  c.pass(4999);
  assert.equal(sent.length, 2, 'still on');
  c.pass(1);
  assert.deepEqual(sent[2], ['A', false], 'off after 5 s idle');
  c.pass(20000);
  assert.equal(sent.length, 3, 'once');
});

await test('off on send, a cleared box, a command or the other view; never on by itself', () => {
  const { c, sent, s } = sender();
  s.check('A');
  s.stop();
  s.typed(null);
  assert.deepEqual(sent, [], 'nothing to say');
  s.typed('A');
  s.check('A');
  assert.deepEqual(sent, [['A', true]], 'the words are still there');
  s.check(null);
  s.check(null);
  assert.deepEqual(sent, [['A', true], ['A', false]]);
  c.pass(20000);
  s.typed('A');
  s.typed(null); // the key that emptied the box, or made it a command
  assert.deepEqual(sent.slice(2), [['A', true], ['A', false]]);
  c.pass(1000);
  s.typed('A');
  assert.equal(sent.length, 4, 'not within 3 s of the last on');
  c.pass(20000);
  assert.equal(sent.length, 4, 'and nothing to take back');
});

await test('another chat: off where I was, on where I am', () => {
  const { sent, s } = sender();
  s.typed('A');
  s.typed('B');
  assert.deepEqual(sent, [['A', true], ['A', false], ['B', true]]);
});

await test('the others: in order, refreshed, dropped after 6 s, off at once', () => {
  const c = clock();
  const seen = [];
  const list = createTypingList({ onChange: (p) => seen.push(p.map((x) => x.name)), ...c });
  list.note({ by: 'sam', who: 'Sam', on: true });
  c.pass(1000);
  list.note({ by: 'lee', who: 'Lee', on: true });
  c.pass(3000);
  list.note({ by: 'sam', who: 'Sam', on: true });
  assert.deepEqual(seen, [['Sam'], ['Sam', 'Lee']], 'a repeat draws nothing');
  c.pass(2999);
  assert.equal(seen.length, 2, 'Lee is still there');
  c.pass(1);
  assert.deepEqual(seen.at(-1), ['Sam'], 'Lee gone 6 s after the last word');
  c.pass(3000);
  assert.deepEqual(seen.at(-1), [], 'Sam gone 6 s after the repeat');
  list.note({ by: 'sam', who: 'Sam', on: true });
  list.note({ by: 'sam', who: 'Sam', on: false });
  assert.deepEqual(seen.at(-1), []);
  const before = seen.length;
  list.note({ by: 'nobody', on: false });
  list.note({ on: true });
  list.drop('nobody');
  list.clear();
  assert.equal(seen.length, before, 'nothing changed, nothing drawn');
  list.note({ by: 'sam', who: 'Sam', on: true });
  list.clear();
  c.pass(20000);
  assert.deepEqual(seen.slice(before), [['Sam'], []]);
});

await test('the words a screen reader hears', () => {
  assert.equal(typingWords([]), '');
  assert.equal(typingWords(['Sam Reed']), 'Sam is typing');
  assert.equal(typingWords(['Sam', 'Lee Ng']), 'Sam and Lee are typing');
  assert.equal(typingWords(['A', 'B', 'C', 'D']), 'A, B, C and D are typing');
});

// --- the server ---------------------------------------------------------------------------------------------------------
const servers = [];
async function startServer(dataDir) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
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
  return { events, typing: () => events.filter((e) => e.type === 'chat-typing'), close: () => req.destroy() };
}

try {
  const dataDir = path.join(base, 'server');
  fs.mkdirSync(dataDir);
  server = await startServer(dataDir);
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'agents on');
  const people = {};
  const cookies = {};
  for (const login of ['ana', 'ben', 'cat', 'dan', 'eve', 'out']) {
    people[login] = ok(await call('POST', '/api/users', { cookie: admin, body: { login, displayName: login[0].toUpperCase() + login.slice(1), password: `${login}-password-1`, role: 'member' } }), login, 201).user;
    cookies[login] = await signIn(login, `${login}-password-1`);
  }
  const agent = ok(await call('POST', '/api/users', { cookie: admin, body: { agent: true } }), 'an agent', 201).user;
  const S = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [...['ana', 'ben', 'cat', 'dan', 'eve'].map((k) => people[k].key), agent.key] } }), 'Camp').space.id;
  const token = ok(await call('POST', `/api/users/${agent.key}/token`, { cookie: admin }), 'its token', 201).token;
  ok(await call('PATCH', '/api/roles/agent', { cookie: admin, body: { chat: true, chatRead: true } }), 'an agent that may post');
  const guestToken = ok(await call('POST', `/api/spaces/${S}/guest-link`, { cookie: admin, body: {} }), 'a guest link').space.guestToken;
  const joinAs = async (name) => {
    const g = ok(await call('POST', '/api/guest-join', { body: { token: guestToken, name } }), `${name} enters`).guest;
    return { ...g, query: `guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(g.pass)}` };
  };
  const url = (space = S, query = '') => `/api/spaces/${space}/chat/typing${query ? `?${query}` : ''}`;
  const type = (who, on = true, space = S) => call('POST', url(space), { cookie: cookies[who], body: { on } });
  const event = (who, on, space = S) => ({ type: 'chat-typing', by: people[who].key, who: people[who].displayName, on, space });
  // A mark every stream hears after what came before it, so "nothing arrived" is not a guess.
  const marked = async (stream, space = S, by = 'out') => {
    const cookie = by === 'out' ? admin : cookies[by];
    const id = ok(await call('POST', `/api/spaces/${space}/chat`, { cookie, body: { text: 'mark' } }), 'a mark').message.id;
    await waitFor(() => stream.events.some((e) => e.id === id), { what: 'the mark' });
  };

  await test('told live to the chat, with who and on; nothing kept', async () => {
    const s = await watch(S, { cookie: cookies.ben });
    assert.deepEqual(ok(await type('ana'), 'on'), { ok: true });
    ok(await type('ana', false), 'off');
    await waitFor(() => s.typing().length >= 2, { what: 'both events' });
    assert.deepEqual(s.typing(), [event('ana', true), event('ana', false)]);
    const history = await call('GET', `/api/spaces/${S}/chat`, { cookie: admin });
    assert.deepEqual(ok(history, 'history').messages, []);
    const files = fs.readdirSync(dataDir, { recursive: true }).filter((f) => fs.statSync(path.join(dataDir, f)).isFile());
    assert.ok(!files.some((f) => /typing/i.test(fs.readFileSync(path.join(dataDir, f), 'utf8'))), 'not in any file');
    assert.ok(!/typing/i.test(server.out), 'not in the log');
    s.close();
  });

  await test('one on in 2 s a person, the rest ignored; an off only where an on stands', async () => {
    const s = await watch(S, { cookie: cookies.ben });
    for (let i = 0; i < 4; i += 1) ok(await type('cat'), 'on');
    ok(await type('dan'), 'another person has their own limit');
    ok(await type('cat', false), 'off passes within the 2 s');
    ok(await type('cat', false), 'off again');
    ok(await type('cat'), 'on again at once: ignored');
    ok(await type('eve', false), 'off with no on');
    await marked(s);
    assert.deepEqual(s.typing(), [event('cat', true), event('dan', true), event('cat', false)]);
    await sleep(2100);
    ok(await type('cat'), 'after 2 s');
    await marked(s);
    assert.deepEqual(s.typing().at(-1), event('cat', true));
    assert.equal(s.typing().length, 4);
    s.close();
  });

  await test('a body without on, someone outside, signed out, no such space, a role that cannot post', async () => {
    const s = await watch(S, { cookie: cookies.ben });
    for (const body of [{}, { on: 'true' }, { on: 1 }, [], undefined]) refused(await call('POST', url(), { cookie: cookies.ana, body }), 400, 'Send on (true or false).', JSON.stringify(body));
    assert.ok([403, 404].includes((await type('out')).status), 'not in the space');
    assert.equal((await call('POST', url(), { body: { on: true } })).status, 401, 'signed out');
    assert.equal((await type('ana', true, 'nowhere')).status, 404);
    ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chat: false } }), 'members may not post');
    refused(await type('ana'), 403, 'your role cannot do that', 'needs chat');
    ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chat: true, chatRead: false } }), 'nor read');
    ok(await call('POST', url(), { cookie: admin, body: { on: true } }), 'the admin types');
    ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chatRead: true } }), 'back');
    await marked(s);
    assert.deepEqual(s.typing(), [], 'one who cannot read the chat hears nothing');
    s.close();
  });

  await test('an agent: never', async () => {
    const s = await watch(S, { cookie: cookies.ben });
    refused(await call('POST', url(), { token, body: { on: true } }), 403, "An agent can't do that.", 'an agent');
    await marked(s);
    assert.deepEqual(s.typing(), []);
    s.close();
  });

  await test('a guest: under the name on their pass, each pass with its own limit', async () => {
    const s = await watch(S, { cookie: cookies.ben });
    const gil = await joinAs('Gil');
    const hana = await joinAs('Hana');
    for (const g of [gil, gil, hana]) ok(await call('POST', url(S, g.query), { body: { on: true } }), 'a guest types');
    refused(await call('POST', url(S, `guest=${encodeURIComponent(guestToken)}`), { body: { on: true } }), 403, 'that guest pass is not valid; enter again', 'no pass');
    await marked(s);
    assert.deepEqual(s.typing().map((e) => [e.who, e.on]), [['Gil (Guest)', true], ['Hana (Guest)', true]]);
    assert.ok(s.typing()[0].by && s.typing()[0].by !== s.typing()[1].by, 'told apart');
    s.close();
  });

  await test('an aside: only its own people send and hear', async () => {
    const calls = [];
    // Ana and Ben on the call of the space, then a private conversation from it.
    for (const who of ['ana', 'ben']) {
      const on = await watch(S, { cookie: cookies[who] });
      const stream = on.events.find((e) => e.type === 'ready').stream;
      ok(await call('PATCH', `/api/spaces/${S}/presence`, { cookie: cookies[who], body: { stream, onCall: true } }), `${who} on the call`);
      calls.push(on);
    }
    const aside = ok(await call('POST', '/api/asides', { cookie: cookies.ana, body: { with: [people.ben.key], private: true } }), 'a private conversation').aside.id;
    const ben = await watch(aside, { cookie: cookies.ben });
    const inSpace = await watch(S, { cookie: cookies.cat });
    await sleep(2100);
    ok(await type('ana', true, aside), 'ana types in the aside');
    assert.equal((await type('cat', true, aside)).status, 404, 'cat is not in it');
    assert.equal((await call('POST', url(aside), { cookie: admin, body: { on: true } })).status, 404, 'nor the admin');
    await waitFor(() => ben.typing().length >= 1, { what: 'the aside\'s event' });
    assert.deepEqual(ben.typing(), [event('ana', true, aside)]);
    await marked(inSpace);
    assert.deepEqual(inSpace.typing(), [], 'nothing outside it');
    for (const stream of [ben, inSpace, ...calls]) stream.close();
  });
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
console.log(`check-chat-typing: ${n} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
