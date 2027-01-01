#!/usr/bin/env node
/*
 * check-chat-reply.mjs -- answering a message (GitHub #2305) and editing your own (#2306) in Chat. The store on its own clock
 * (server/chat-history.js), then the routes and the live events against a throwaway server: a reply names a public message of
 * its space and its words are read, never kept; nothing of a deleted or private one reaches anybody; who may edit, until when,
 * and what each refusal says. check-chat-reply-page.mjs has the page.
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
import { editOffer, EDIT_MS } from '../public/chat-about.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ChatHistory, CHAT_LIMITS } = createRequire(import.meta.url)('../server/chat-history.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-chat-reply-'));
const MIN = 60000;

// --- the store ----------------------------------------------------------------------------------------------------------
await test('the store: a quote is read each time, and only from what everyone may read', () => {
  const pictures = { picture00001: { who: 'Sam' } };
  const h = new ChatHistory(null, { pictureOf: (space, id) => (space === 's' ? pictures[id] || null : null) });
  const a = h.add('s', { by: 'anna', who: 'Ana', text: 'The first words.' });
  const r = h.add('s', { by: 'anna', who: 'Ana', text: 'Yes.', replyTo: a.id });
  assert.deepEqual(r.quote, { id: a.id, who: 'Ana', text: 'The first words.', by: 'anna' });
  assert.ok(!('replyTo' in r), 'the id is in the quote only');
  assert.ok(!JSON.stringify(h.spaces.s.find((m) => m.id === r.id)).includes('first words'), 'never kept');
  h.edit('s', a.id, 'anna', { text: 'Other words.' });
  const read = (viewer = null) => h.list('s', viewer).find((m) => m.id === r.id).quote;
  assert.equal(read().text, 'Other words.');
  h.setVisibility('s', a.id, 'anna', 'private');
  assert.deepEqual([read(), read('benn'), read('anna')], [null, null, null], 'private: gone for every reader, its author too');
  assert.equal(h.quoteOf('s', a.id), null);
  h.setVisibility('s', a.id, 'anna', 'public');
  assert.equal(read().text, 'Other words.', 'back');
  assert.equal(h.quoteOf('other', a.id), null, 'not from another space');
  h.remove('s', a.id, 'anna');
  assert.equal(read(), null, 'deleted');
  const long = h.add('s', { by: 'anna', who: 'Ana', text: 'x'.repeat(900) });
  assert.equal(h.quoteOf('s', long.id).text.length, 300);
  assert.equal(h.quoteOf('s', long.id).text.at(-1), '\u2026');
  assert.deepEqual(h.quoteOf('s', 'picture00001'), { id: 'picture00001', who: 'Sam', text: 'Sent a picture' });
  const old = h.add('s', { by: 'anna', who: 'Ana', text: 'Old.', at: Date.now() - CHAT_LIMITS.MAX_AGE_MS + 1000 });
  const late = h.add('s', { by: 'benn', who: 'Ben', text: 'Late.', replyTo: old.id });
  h.spaces.s.find((m) => m.id === old.id).at -= 2000;
  assert.equal(h.list('s').find((m) => m.id === late.id).quote, null, 'aged out');
});

await test('the store: 15 minutes, and until someone else answers in public', () => {
  const h = new ChatHistory(null);
  const a = h.add('s', { by: 'anna', who: 'Ana', text: 'One.' });
  const edit = (text, now = a.at, by = 'anna') => h.edit('s', a.id, by, { text, now });
  assert.equal(CHAT_LIMITS.EDIT_MS, 15 * MIN);
  assert.equal(EDIT_MS, CHAT_LIMITS.EDIT_MS, 'the page says the same minutes');
  assert.deepEqual([edit('Two.', a.at + 15 * MIN - 1).changed, edit('Three.', a.at + 15 * MIN).refused], [true, 'time']);
  assert.deepEqual([edit('Two.').changed, h.find('s', a.id).edited], [false, a.at + 15 * MIN - 1], 'the same words change nothing');
  assert.equal(edit('Mine.', a.at, 'benn').refused, 'author');
  h.add('s', { by: 'anna', who: 'Ana', text: 'My own answer.', replyTo: a.id });
  h.add('s', { by: 'benn', who: 'Ben', text: 'The next message, not an answer.' });
  assert.equal(edit('Four.').changed, true, 'neither locks it');
  const r = h.add('s', { by: 'benn', who: 'Ben', text: 'An answer.', replyTo: a.id });
  assert.deepEqual(edit('Five.'), { refused: 'replied', who: 'Ben' });
  h.setVisibility('s', r.id, 'benn', 'private');
  assert.equal(edit('Six.').changed, true, 'a private answer neither locks nor names anyone');
  h.setVisibility('s', r.id, 'benn', 'public');
  assert.equal(edit('Seven.').refused, 'replied');
  h.remove('s', r.id, 'benn');
  assert.equal(edit('Eight.').changed, true, 'nor does a deleted one');
  for (const kind of ['command', 'ai']) {
    const m = h.add('s', { by: 'anna', who: 'AI', text: 'x', kind, command: 'ai', visibility: 'private' });
    assert.equal(h.edit('s', m.id, 'anna', { text: 'y' }).refused, 'kind', kind);
  }
  assert.equal(h.edit('s', a.id, 'anna', { text: ' \n ' }).refused, 'empty');
});

await test('the store: an edit keeps its link\'s preview only while the link is the same', () => {
  const h = new ChatHistory(null);
  const one = 'https://one.example/'; const two = 'https://two.example/';
  const a = h.add('s', { by: 'anna', who: 'Ana', text: `See ${one}`, link: one });
  h.setPreview('s', a.id, 'research', { title: 'One', at: 5 });
  h.setKept('s', a.id, { by: 'benn', who: 'Ben', at: 6 });
  const same = h.edit('s', a.id, 'anna', { text: `Look: ${one}`, link: one }).message;
  assert.deepEqual([same.preview.title, same.kept.who], ['One', 'Ben']);
  const other = h.edit('s', a.id, 'anna', { text: `Look: ${two}`, link: two }).message;
  assert.deepEqual([other.preview, other.kept], [{ url: two }, undefined]);
  assert.equal(h.setPreview('s', a.id, 'research', { title: 'One', at: 7 }, one).changed, false, 'a read of the old link comes too late');
  assert.deepEqual(h.find('s', a.id).preview, { url: two });
  assert.equal(h.setPreview('s', a.id, 'research', { title: 'Two', at: 7 }, two).changed, true);
  assert.equal(h.edit('s', a.id, 'anna', { text: 'No link.', link: '' }).message.preview, undefined);
});

await test('the page: when Edit is offered, and its hint', () => {
  const entry = { by: 'anna', at: new Date(1000), stored: true };
  const ask = (e, o = {}) => editOffer({ ...entry, ...e }, { me: 'anna', now: 1000, ...o });
  assert.deepEqual(ask({}), { can: true, hint: '15 min left' });
  assert.deepEqual(ask({}, { now: 1000 + 14 * MIN + 1 }), { can: true, hint: '1 min left' });
  assert.equal(ask({}, { now: 1000 + 15 * MIN }), null, 'not there after 15 minutes');
  assert.deepEqual(ask({}, { replies: [{ by: 'anna', who: 'Ana' }] }).can, true, 'your own answer');
  assert.deepEqual(ask({}, { replies: [{ by: 'guest', who: 'Gil Grey (Guest)' }] }), { can: false, hint: 'Gil replied' });
  for (const e of [{ by: 'benn' }, { kind: 'ai' }, { kind: 'command' }, { picture: true }, { stored: false }]) assert.equal(ask(e), null, JSON.stringify(e));
  assert.equal(ask({ by: '' }, { me: '' }), null, 'a guest');
});

// --- the server ---------------------------------------------------------------------------------------------------------
let server;
async function startServer(dataDir) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server = { child, out: '', port: 0 };
  const mine = server;
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { mine.out += d; });
  mine.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${mine.out}`);
    mine.port = Number(/listening on :(\d+)/.exec(mine.out)?.[1] || 0);
    return mine.port;
  }, { what: 'the server to listen' });
}
async function call(method, url, { body, raw, type = 'application/json', cookie, token } = {}) {
  const headers = { accept: 'application/json' };
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  const payload = raw || (body === undefined ? undefined : JSON.stringify(body));
  if (payload) headers['content-type'] = type;
  const res = await fetch(`http://127.0.0.1:${server.port}${url}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}
const ok = (r, what, status = 200) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const refused = (r, status, error, what) => assert.deepEqual([r.status, r.json?.error], [status, error], what);
async function signIn(login, password) {
  const r = await call('POST', '/api/login', { body: { login, password } });
  ok(r, `${login} signs in`);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
async function watch(space, cookie) {
  const events = [];
  let req;
  await new Promise((resolve, reject) => {
    req = http.get({ host: '127.0.0.1', port: server.port, path: `/api/live?space=${space}`, headers: { cookie } }, (res) => {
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
  return { events, of: (type) => events.filter((e) => e.type === type), close: () => req.destroy() };
}

try {
  const dataDir = path.join(base, 'server');
  fs.mkdirSync(dataDir);
  await startServer(dataDir);
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'agents on');
  const people = {};
  const cookies = { admin };
  for (const login of ['ana', 'ben', 'mod', 'out']) {
    people[login] = ok(await call('POST', '/api/users', { cookie: admin, body: { login, displayName: `${login[0].toUpperCase() + login.slice(1)} Reed`, password: `${login}-password-1`, role: 'member' } }), login, 201).user;
    cookies[login] = await signIn(login, `${login}-password-1`);
  }
  const agent = ok(await call('POST', '/api/users', { cookie: admin, body: { agent: true } }), 'an agent', 201).user;
  const keys = ['ana', 'ben', 'mod'].map((k) => people[k].key);
  const S = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [...keys, agent.key] } }), 'Camp').space.id;
  const T = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Other', members: [...keys, people.out.key] } }), 'Other').space.id;
  ok(await call('PATCH', `/api/users/${people.mod.key}/spaces/${S}`, { cookie: admin, body: { permissions: { moderator: true } } }), 'Mod is a moderator');
  const token = ok(await call('POST', `/api/users/${agent.key}/token`, { cookie: admin }), 'its token', 201).token;
  ok(await call('PATCH', '/api/roles/agent', { cookie: admin, body: { chat: true, chatRead: true } }), 'an agent that may post');
  const guestToken = ok(await call('POST', `/api/spaces/${S}/guest-link`, { cookie: admin, body: {} }), 'a guest link').space.guestToken;
  const gil = ok(await call('POST', '/api/guest-join', { body: { token: guestToken, name: 'Gil' } }), 'Gil enters').guest;
  const gq = `?guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(gil.pass)}`;
  // The chat routes count 30 writes in ten seconds a person: a refusal for that waits and asks again.
  const patient = async (...args) => { for (;;) { const r = await call(...args); if (r.status !== 429) return r; await new Promise((res) => { setTimeout(res, 1000); }); } };
  const say = (who, body, space = S) => patient('POST', `/api/spaces/${space}/chat`, { cookie: cookies[who], body });
  const post = async (who, text, replyTo, space = S) => ok(await say(who, { text, ...(replyTo ? { replyTo } : {}) }, space), `${who} posts`).message;
  const patch = (who, id, body, space = S) => patient('PATCH', `/api/spaces/${space}/chat/${id}`, { cookie: cookies[who], body });
  const list = async (who, space = S) => ok(await call('GET', `/api/spaces/${space}/chat`, { cookie: cookies[who] }), `${who} reads`).messages;
  const heard = async (s, id) => { await waitFor(() => s.events.some((e) => e.id === id), { what: 'the mark' }); };
  const GONE = 'That message is gone.';
  const YOURS = 'You can only edit a message you sent.';

  await test('a reply carries who and what it answers, in the answer, live and read later; the words are in no reply on disk', async () => {
    const s = await watch(S, cookies.ben);
    const a = await post('ana', 'Is **breakfast** included, heron?');
    const r = await post('ben', 'Until 10:30.', a.id);
    const quote = { id: a.id, who: 'Ana Reed', text: 'Is **breakfast** included, heron?' };
    assert.deepEqual(r.quote, quote);
    await heard(s, r.id);
    assert.deepEqual(s.of('chat').at(-1).quote, quote);
    assert.deepEqual((await list('ana')).find((m) => m.id === r.id).quote, quote);
    assert.ok(!('quote' in (await list('ana')).find((m) => m.id === a.id)), 'an ordinary message has none');
    await waitFor(() => fs.existsSync(path.join(dataDir, 'chat.json')) && fs.readFileSync(path.join(dataDir, 'chat.json'), 'utf8').includes(r.id), { what: 'the file', timeout: 8000 });
    const kept = JSON.parse(fs.readFileSync(path.join(dataDir, 'chat.json'), 'utf8')).spaces[S].find((m) => m.id === r.id);
    assert.deepEqual([kept.replyTo, JSON.stringify(kept).includes('heron')], [a.id, false]);
    s.close();
  });

  await test('what a reply may answer: a public message of its space; every other id is the same refusal', async () => {
    const mine = await post('ana', 'A secret wombat.');
    ok(await patch('ana', mine.id, { visibility: 'private' }), 'private');
    const away = await post('ana', 'In the other space.', null, T);
    for (const [who, id, what] of [['ben', mine.id, 'a private one'], ['ana', mine.id, 'your own private one'], ['mod', mine.id, 'a moderator'], ['ben', away.id, 'another space'], ['ben', 'aaaaaaaaaaaa', 'none']]) {
      refused(await say(who, { text: 'x', replyTo: id }), 404, GONE, what);
    }
    for (const replyTo of ['nope', 5, null, {}, [mine.id]]) refused(await say('ben', { text: 'x', replyTo }), 400, 'replyTo is a message id.', JSON.stringify(replyTo));
    assert.ok(!(await list('ben')).some((m) => m.text === 'x'), 'nothing was posted');
    const claimed = ok(await say('ben', { text: 'Claimed.', quote: { id: 'bbbbbbbbbbbb', who: 'Ana Reed', text: 'I never said it' } }), 'a quote of its own').message;
    assert.ok(!('quote' in claimed), 'the page\'s word for a quote is not taken');
  });

  await test('deleted or made private: the quote is gone for everyone, live and read; public again, it is back', async () => {
    const s = await watch(S, cookies.ben);
    const a = await post('ana', 'The code is 4417.');
    const r = await post('ben', 'Thanks.', a.id);
    const quoteFor = async (who) => (await list(who)).find((m) => m.id === r.id).quote;
    ok(await patch('ana', a.id, { visibility: 'private' }), 'private');
    for (const who of ['ana', 'ben', 'mod', 'admin']) {
      assert.equal(await quoteFor(who), null, who);
      if (who !== 'ana') assert.ok(!JSON.stringify(await list(who)).includes('4417') && !JSON.stringify(await list(who)).includes(a.id), `${who}: no word and no id of it`);
    }
    const guest = ok(await call('GET', `/api/spaces/${S}/chat${gq}`), 'a guest reads');
    assert.ok(!JSON.stringify(guest).includes('4417') && guest.messages.find((m) => m.id === r.id).quote === null);
    ok(await patch('ana', a.id, { visibility: 'public' }), 'public');
    await waitFor(() => s.of('chat-visibility').length >= 2, { what: 'both events' });
    assert.deepEqual(s.of('chat-visibility').map((e) => [e.visibility, e.replies]), [['private', undefined], ['public', [r.id]]]);
    assert.equal((await quoteFor('ben')).text, 'The code is 4417.');
    const shy = await post('ben', 'A private answer.', a.id);
    ok(await patch('ben', shy.id, { visibility: 'private' }), 'its answer private');
    ok(await patch('ana', a.id, { visibility: 'private' }), 'private');
    ok(await patch('ana', a.id, { visibility: 'public' }), 'public');
    await waitFor(() => s.of('chat-visibility').length >= 5, { what: 'the events' });
    assert.deepEqual(s.of('chat-visibility').at(-1).replies, [r.id], 'a private answer is not named');
    ok(await call('DELETE', `/api/spaces/${S}/chat/${a.id}`, { cookie: cookies.ana }), 'deleted');
    for (const who of ['ana', 'ben']) assert.equal(await quoteFor(who), null, who);
    s.close();
  });

  await test('an agent\'s message is quoted with whose it is; an agent reads quotes and sends neither a reply nor an edit', async () => {
    const said = ok(await call('POST', `/api/spaces/${S}/chat`, { token, body: { text: 'On the list.' } }), 'the agent posts').message;
    const r = await post('ben', 'Good.', said.id);
    assert.deepEqual([r.quote.agent, Boolean(r.quote.onBehalfOf?.name), 'by' in r.quote, 'whose' in r.quote], [true, true, false, false]);
    const read = ok(await call('GET', `/api/spaces/${S}/chat`, { token }), 'the agent reads').messages.find((m) => m.id === r.id);
    assert.deepEqual(read.quote, r.quote);
    refused(await call('POST', `/api/spaces/${S}/chat`, { token, body: { text: 'x', replyTo: r.id } }), 400, 'An agent sends { text } and nothing else.');
    refused(await call('PATCH', `/api/spaces/${S}/chat/${said.id}`, { token, body: { text: 'x' } }), 403, "An agent can't do that.");
  });

  await test('a picture can be answered and never edited', async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const pic = ok(await patient('POST', `/api/spaces/${S}/chat/pictures?file=a.png`, { cookie: cookies.ana, raw: png, type: 'image/png' }), 'a picture');
    const r = await post('ben', 'Nice.', pic.id);
    assert.deepEqual(r.quote, { id: pic.id, who: 'Ana Reed', text: 'Sent a picture' });
    refused(await say('ben', { text: 'x', replyTo: pic.id }, T), 404, GONE, 'not from another space');
    const no = await patch('ana', pic.id, { text: 'x' });
    assert.deepEqual([no.status, no.json], [409, { error: 'Only a message you wrote can be edited.', reason: 'kind' }]);
    refused(await patch('ben', pic.id, { text: 'x' }), 403, YOURS);
    ok(await call('DELETE', `/api/spaces/${S}/chat/${pic.id}`, { cookie: cookies.ana }), 'deleted');
    assert.equal((await list('ben')).find((m) => m.id === r.id).quote, null);
  });

  await test('an edit: told live, marked, read later, and in the quotes of it', async () => {
    const s = await watch(S, cookies.ben);
    const a = await post('ana', 'Meet at 8.');
    const own = await post('ana', 'At the gate.', a.id);
    const before = Date.now();
    const { message } = ok(await patch('ana', a.id, { text: '  Meet at 9. https://gate.example/map ' }), 'an edit');
    assert.deepEqual([message.text, message.at, message.by, message.preview], ['Meet at 9. https://gate.example/map', a.at, a.by, { url: 'https://gate.example/map' }]);
    assert.ok(message.edited >= before && message.edited <= Date.now(), 'by the server\'s clock');
    await waitFor(() => s.of('chat-edited').length, { what: 'the event' });
    assert.deepEqual(s.of('chat-edited'), [{ type: 'chat-edited', space: S, id: a.id, text: message.text, edited: message.edited, preview: message.preview }]);
    const now = await list('ben');
    assert.equal(now.find((m) => m.id === a.id).edited, message.edited);
    assert.equal(now.find((m) => m.id === own.id).quote.text, message.text);
    assert.equal(ok(await patch('ana', a.id, { text: message.text }), 'the same words').message.edited, message.edited);
    const mark = await post('ana', 'mark');
    await heard(s, mark.id);
    assert.equal(s.of('chat-edited').length, 1, 'the same words tell nobody');
    s.close();
  });

  await test('who may edit: the author alone, and only ordinary words', async () => {
    const a = await post('ana', 'Mine alone.');
    for (const who of ['ben', 'mod', 'admin']) refused(await patch(who, a.id, { text: 'Changed.' }), 403, YOURS, who);
    assert.ok([403, 404].includes((await patch('out', a.id, { text: 'Changed.' })).status), 'not in the space');
    assert.equal((await call('PATCH', `/api/spaces/${S}/chat/${a.id}`, { body: { text: 'x' } })).status, 401, 'signed out');
    const g = ok(await call('POST', `/api/spaces/${S}/chat${gq}`, { body: { text: 'Hello.' } }), 'Gil posts').message;
    refused(await call('PATCH', `/api/spaces/${S}/chat/${g.id}${gq}`, { body: { text: 'x' } }), 403, "Guests can't edit messages.");
    refused(await patch('ben', g.id, { text: 'x' }), 403, YOURS, 'a guest\'s');
    ok(await patch('ana', a.id, { visibility: 'private' }), 'private');
    for (const who of ['ben', 'mod', 'admin']) refused(await patch(who, a.id, { text: 'x' }), 404, 'no such message', `${who}: a private one is not there`);
    ok(await call('DELETE', `/api/spaces/${S}/chat/${g.id}`, { cookie: cookies.mod }), 'Mod is a moderator: may delete it');
    for (const id of ['aaaaaaaaaaaa', 'nope']) refused(await patch('ana', id, { text: 'x' }), 404, 'no such message');
    refused(await patch('ana', a.id, { text: 'x' }, T), 404, 'no such message', 'another space');
    for (const body of [{ text: 5 }, { text: null }, { text: 'x', visibility: 'public' }]) refused(await patch('ana', a.id, body), 400, 'Send text, the new words, and nothing else.', JSON.stringify(body));
    refused(await patch('ana', a.id, { text: ' ' }), 400, 'The message is empty.');
    refused(await patch('ana', a.id, { text: 'x'.repeat(1001) }), 400, 'A message is at most 1000 characters.');
    assert.equal((await list('ana')).find((m) => m.id === a.id).text, 'Mine alone.');
    const s = await watch(S, cookies.ben);
    ok(await patch('ana', a.id, { text: 'A private change.' }), 'your own private one');
    await heard(s, (await post('ana', 'mark')).id);
    assert.ok(!JSON.stringify(s.events).includes('private change') && !s.of('chat-edited').length, 'nobody is told');
    s.close();
  });

  await test('someone else\'s answer locks it, by name; a role that cannot read is told neither that nor a quote', async () => {
    const a = await post('ana', 'Two beds?');
    const r = await post('ben', 'One.', a.id);
    const no = await patch('ana', a.id, { text: 'Three beds?' });
    assert.deepEqual([no.status, no.json], [409, { error: 'Ben replied.', reason: 'replied' }]);
    assert.equal((await list('ben')).find((m) => m.id === a.id).text, 'Two beds?', 'as it was');
    ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chat: true, chatRead: false } }), 'members post and do not read');
    try {
      refused(await patch('ana', a.id, { text: 'x' }), 403, 'your role cannot do that');
      refused(await say('ben', { text: 'x', replyTo: a.id }), 403, 'your role cannot do that');
      for (const visibility of ['private', 'public']) assert.ok(!('quote' in ok(await patch('ben', r.id, { visibility }), visibility).message), 'nor through another answer');
    } finally {
      ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chatRead: true } }), 'back');
    }
    const b = await post('ana', 'And a guest?');
    ok(await call('POST', `/api/spaces/${S}/chat${gq}`, { body: { text: 'Hi.', replyTo: b.id } }), 'a guest replies');
    refused(await patch('ana', b.id, { text: 'x' }), 409, 'Gil replied.');
  });

  await test('an aside: its own people reply and edit there, and nobody else', async () => {
    const streams = [];
    for (const who of ['ana', 'ben']) {
      const on = await watch(S, cookies[who]);
      ok(await call('PATCH', `/api/spaces/${S}/presence`, { cookie: cookies[who], body: { stream: on.events.find((e) => e.type === 'ready').stream, onCall: true } }), `${who} on the call`);
      streams.push(on);
    }
    const aside = ok(await call('POST', '/api/asides', { cookie: cookies.ana, body: { with: [people.ben.key], private: true } }), 'a private conversation').aside.id;
    const a = await post('ana', 'Just us.', null, aside);
    ok(await patch('ana', a.id, { text: 'Just us two. https://x.example/' }, aside), 'an edit');
    const r = await post('ben', 'Yes.', a.id, aside);
    assert.equal(r.quote.text, 'Just us two. https://x.example/');
    assert.ok(!(await list('ben', aside)).find((m) => m.id === a.id).preview, 'no link preview there');
    refused(await patch('ana', a.id, { text: 'x' }, aside), 409, 'Ben replied.');
    for (const who of ['mod', 'admin']) assert.equal((await patch(who, a.id, { text: 'x' }, aside)).status, 404, who);
    refused(await say('ben', { text: 'x', replyTo: a.id }), 404, GONE, 'not from the space');
    for (const s of streams) s.close();
  });

  await test('after 15 minutes: refused, by when the server has it posted', async () => {
    const a = await post('ana', 'Long ago.');
    await server.stop();
    const file = path.join(dataDir, 'chat.json');
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    disk.spaces[S].find((m) => m.id === a.id).at -= 15 * MIN;
    fs.writeFileSync(file, JSON.stringify(disk));
    await startServer(dataDir);
    const no = await patch('ana', a.id, { text: 'x' });
    assert.deepEqual([no.status, no.json], [409, { error: 'The 15 minutes are over.', reason: 'time' }]);
    const { now } = ok(await call('GET', `/api/spaces/${S}/chat`, { cookie: cookies.ana }), 'the list');
    assert.ok(Math.abs(now - Date.now()) < 5000, 'the list says the server\'s time');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
console.log(`check-chat-reply: ${n} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
