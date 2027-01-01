#!/usr/bin/env node
/*
 * check-chat-mentions.mjs -- naming people in Chat (GitHub #2304): server/chat-mentions.js and the store, then the routes, the
 * notices and the live events against a throwaway server. Who may name whom; who is told, once, and what takes it back; that a
 * notice holds no words of the message and nobody who cannot read the chat learns any; and that nobody can be flooded.
 * check-chat-mentions-page.mjs has the page.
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
const { ChatHistory } = require('../server/chat-history.js');
const { ModuleHooks, LIMITS } = require('../server/module-hooks.js');
const { mentionsIn, askedMentions, storedMentions, EVERYONE } = require('../server/chat-mentions.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-chat-mentions-'));

// --- the words and the store --------------------------------------------------------------------------------------------
await test('a name counts only where it stands in the words, the longest first', () => {
  const ana = { key: 'anna', who: 'Ana' }; const reed = { key: 'reed', who: 'Ana Reed' }; const dot = { key: 'dots', who: 'J. (Jo)' };
  const keys = (text, ...people) => mentionsIn(text, people).map((m) => m.key);
  assert.deepEqual(keys('Hi @Ana Reed, look', ana, reed), ['reed']);
  assert.deepEqual(keys('@Ana and @Ana Reed', ana, reed), ['anna', 'reed']);
  assert.deepEqual(keys('@Anabel, Ana, @ana', ana), [], 'a longer word, no @, another case');
  assert.deepEqual(keys('(@Ana) @Ana', ana), ['anna'], 'once');
  assert.deepEqual(keys('ask @J. (Jo)!', dot), ['dots'], 'signs in a name are letters, not a pattern');
  assert.deepEqual(keys('Hi', { key: 'x', who: '' }), []);
  assert.deepEqual(askedMentions(['anna', 'anna', EVERYONE]), { keys: ['anna'], everyone: true });
  for (const bad of ['anna', {}, 5, Array.from({ length: 30 }, (_, i) => `key${i}x`)]) assert.ok(askedMentions(bad).error, JSON.stringify(bad));
  assert.deepEqual(storedMentions('@Ana @everyone @x', [ana, { key: EVERYONE, who: 'x' }, { key: '../x', who: 'x' }, null, 5]), [ana]);
});

await test('a name that reads as "everyone" is nobody\'s to be named by', () => {
  for (const who of ['everyone', 'Everyone', 'EVERYONE!', '\u0435veryone']) {
    assert.deepEqual(mentionsIn(`@${who} hello`, [{ key: 'evil', who }]), [], who);
    assert.deepEqual(storedMentions(`@${who} hello`, [{ key: 'evil', who }]), [], `${who}, from disk`);
  }
  assert.deepEqual(mentionsIn('@everyone', [{ key: 'evil', who: 'everyone' }, { key: EVERYONE, who: 'everyone' }]), [{ key: EVERYONE, who: 'everyone' }]);
  assert.equal(mentionsIn('@Everyone Jones', [{ key: 'jone', who: 'Everyone Jones' }]).length, 1, 'a longer name is a name');
});

await test('a person\'s notices: Chat\'s have a limit of their own, the stale ones go first, and the new one stays', () => {
  const dir = path.join(base, 'hooks'); fs.mkdirSync(dir);
  const hooks = new ModuleHooks(dir, { resolveRecipients: () => [] });
  const most = LIMITS.chatNotificationsPerUser;
  const gone = new Set();
  const chat = (id) => hooks.announce(['ann'], { title: id, about: { kind: 'chat', message: id }, isStale: (x) => gone.has(x.about.message) });
  const other = (id) => hooks.announce(['ann'], { title: id, about: { kind: 'added', space: id } });
  const names = (kind) => hooks.list('ann').filter((x) => x.about.kind === kind).map((x) => x.title);
  for (let i = 0; i < LIMITS.notificationsPerUser; i += 1) other(`o${i}`);
  for (let i = 0; i < most; i += 1) chat(`c${i}`);
  assert.deepEqual([names('added').length, names('chat').length], [LIMITS.notificationsPerUser, most]);
  gone.add('c5'); gone.add('c9');
  chat('n1');
  assert.ok(!names('chat').includes('c5') && names('chat').includes('c9') && names('chat').includes('c0'), 'the oldest stale one');
  chat('n2'); chat('n3');
  assert.deepEqual([names('chat').length, names('chat').slice(0, 3), names('chat').at(-1)], [most, ['n3', 'n2', 'n1'], 'c1'], 'then the oldest');
  gone.add('n4'); chat('n4');
  assert.equal(names('chat')[0], 'n4');
  assert.equal(names('added').length, LIMITS.notificationsPerUser, 'no other notice was pushed out');
  other('last');
  assert.deepEqual([names('added').length, names('added')[0], names('added').at(-1), names('chat').length], [LIMITS.notificationsPerUser, 'last', 'o1', most]);
});

await test('the store: kept with the words, `told` never sent, and read back clean', () => {
  const dir = path.join(base, 'store'); fs.mkdirSync(dir);
  const h = new ChatHistory(dir);
  const ana = { key: 'anna', who: 'Ana' }; const ben = { key: 'benn', who: 'Ben' };
  const m = h.add('s', { by: 'cara', who: 'Cara', text: 'Hi @Ana', mentions: [ana, ben] });
  assert.deepEqual(m.mentions, [ana]);
  h.setTold('s', m.id, ['anna']); h.setTold('s', m.id, ['anna', 'benn']);
  assert.deepEqual(h.toldOf('s'), ['anna', 'benn']);
  assert.ok(!JSON.stringify([h.list('s'), h.edit('s', m.id, 'cara', { text: 'Hi @Ana!' })]).includes('told'));
  assert.deepEqual(h.find('s', m.id).mentions, [ana], 'left out of an edit: still in the words, so it stays');
  assert.equal(h.edit('s', m.id, 'cara', { text: 'Hi @Ana!', mentions: [] }).changed, true, 'the same words naming nobody is a change');
  assert.ok(!('mentions' in h.find('s', m.id)));
  assert.ok(!('mentions' in h.add('s', { by: 'cara', who: 'AI', text: '@Ana', kind: 'ai', mentions: [ana] })), 'an answer of the AI names nobody');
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
async function watch(space, cookie, url = `/api/live?space=${space}`) {
  const events = [];
  let req;
  await new Promise((resolve, reject) => {
    req = http.get({ host: '127.0.0.1', port: server.port, path: url, headers: { cookie } }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`the stream answered ${res.statusCode}`));
      let buf = '';
      res.on('data', (c) => {
        buf += c;
        for (let at = buf.indexOf('\n\n'); at >= 0; at = buf.indexOf('\n\n')) {
          const lines = buf.slice(0, at).split('\n');
          const data = lines.filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          buf = buf.slice(at + 2);
          if (data) events.push({ event: lines.find((l) => l.startsWith('event: '))?.slice(7), ...JSON.parse(data) });
        }
      });
      res.on('error', () => {});
      resolve();
    });
    req.on('error', reject);
  });
  if (space) await waitFor(() => events.some((e) => e.type === 'ready'), { what: 'the stream to open' });
  return { events, of: (type) => events.filter((e) => e.type === type), close: () => req.destroy() };
}

try {
  const dataDir = path.join(base, 'server');
  fs.mkdirSync(dataDir);
  await startServer(dataDir);
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'agents on');
  const key = {};
  const adminKey = ok(await call('GET', '/api/me', { cookie: admin }), 'me').user.key;
  const cookies = { admin };
  for (const login of ['ana', 'ben', 'mod', 'out', 'eve', 'fay']) {
    key[login] = ok(await call('POST', '/api/users', { cookie: admin, body: { login, displayName: `${login[0].toUpperCase() + login.slice(1)} Reed`, password: `${login}-password-1`, role: 'member' } }), login, 201).user.key;
    cookies[login] = await signIn(login, `${login}-password-1`);
  }
  const NAME = (who) => `@${who[0].toUpperCase() + who.slice(1)} Reed`;
  const agent = ok(await call('POST', '/api/users', { cookie: admin, body: { agent: true } }), 'an agent', 201).user;
  const inS = ['ana', 'ben', 'mod', 'eve', 'fay'];
  const S = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [...inS.map((k) => key[k]), agent.key] } }), 'Camp').space.id;
  ok(await call('PATCH', `/api/users/${key.mod}/spaces/${S}`, { cookie: admin, body: { permissions: { moderator: true } } }), 'Mod is a moderator');
  const membersRead = async (chatRead) => ok(await call('PATCH', '/api/roles/member', { cookie: admin, body: { chatRead } }), `members read: ${chatRead}`);
  const token = ok(await call('POST', `/api/users/${agent.key}/token`, { cookie: admin }), 'its token', 201).token;
  ok(await call('PATCH', '/api/roles/agent', { cookie: admin, body: { chat: true, chatRead: true } }), 'an agent that may post');
  const guestToken = ok(await call('POST', `/api/spaces/${S}/guest-link`, { cookie: admin, body: {} }), 'a guest link').space.guestToken;
  const gil = ok(await call('POST', '/api/guest-join', { body: { token: guestToken, name: 'Gil' } }), 'Gil enters').guest;
  const gq = `?guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(gil.pass)}`;
  const patient = async (...args) => { for (;;) { const r = await call(...args); if (r.status !== 429) return r; await new Promise((res) => { setTimeout(res, 1000); }); } };
  const say = (who, body, space = S) => patient('POST', `/api/spaces/${space}/chat`, { cookie: cookies[who], body });
  // `names`: who it names, by login, or '@everyone'.
  const ids = (names) => names.map((k) => key[k] || k);
  const post = async (who, text, names = [], more = {}, space = S) => ok(await say(who, { text, mentions: ids(names), ...more }, space), `${who} posts`).message;
  const patch = (who, id, body, space = S) => patient('PATCH', `/api/spaces/${space}/chat/${id}`, { cookie: cookies[who], body });
  const edit = async (who, id, text, names, space = S) => ok(await patch(who, id, { text, ...(names ? { mentions: ids(names) } : {}) }, space), `${who} edits`).message;
  const bell = async (who) => ok(await call('GET', '/api/notifications', { cookie: cookies[who] }), `${who}'s bell`).notifications.filter((x) => x.about?.kind === 'chat');
  const about = async (who, id) => (await bell(who)).filter((x) => x.about.message === id);
  const titles = async (who, id) => (await about(who, id)).map((x) => x.title);
  const today = async (who) => ok(await call('GET', '/api/today', { cookie: cookies[who] }), `${who}'s Home`).mentions;
  const whom = (m) => (m.mentions || []).map((x) => x.key);

  await test('naming someone: kept as { key, who }, in the answer, live and read; told once, with a place to go', async () => {
    const s = await watch(S, cookies.ben);
    const mine = await watch(null, cookies.ben, '/api/notifications/stream');
    const m = await post('ana', `Hi ${NAME('ben')}, the code is 4417`, ['ben', 'fay']);
    assert.deepEqual(m.mentions, [{ key: key.ben, who: 'Ben Reed' }], 'Fay is not in the words');
    await waitFor(() => s.of('chat').length && mine.events.some((e) => e.event === 'notification'), { what: 'the events' });
    assert.deepEqual(s.of('chat')[0].mentions, m.mentions);
    const [note] = await about('ben', m.id);
    assert.deepEqual([note.title, note.body, note.href, note.spaceId, note.moduleName, note.icon, note.read], ['Ana mentioned you', `Hi ${NAME('ben')}, the code is 4417`, `/?chat=${S}#message-${m.id}`, S, 'Camp', 'at', false]);
    const live = mine.events.find((e) => e.event === 'notification');
    assert.deepEqual([live.title, live.body, live.icon], [note.title, note.body, 'at']);
    for (const who of ['ana', 'fay', 'mod', 'admin']) assert.deepEqual(await titles(who, m.id), [], who);
    const [line] = await today('ben');
    assert.deepEqual(line, { id: note.id, title: 'Ana mentioned you', text: note.body, at: new Date(note.at).toISOString(), why: 'mention', href: note.href, space: { id: S, name: 'Camp', icon: line.space.icon } });
    await waitFor(() => fs.existsSync(path.join(dataDir, 'chat.json')) && fs.readFileSync(path.join(dataDir, 'chat.json'), 'utf8').includes(m.id), { what: 'the file', timeout: 8000 });
    const kept = JSON.parse(fs.readFileSync(path.join(dataDir, 'chat.json'), 'utf8')).spaces[S].find((x) => x.id === m.id);
    assert.deepEqual([kept.mentions, kept.told], [m.mentions, [key.ben]]);
    assert.ok(!fs.readFileSync(path.join(dataDir, 'modules', 'notifications.json'), 'utf8').includes('4417'), 'the notice keeps no word of it');
    assert.ok(!fs.existsSync(path.join(dataDir, 'mail-queue.json')) || !fs.readFileSync(path.join(dataDir, 'mail-queue.json'), 'utf8').includes(m.id), 'no email');
    for (const r of [await call('GET', `/api/spaces/${S}/chat`, { cookie: cookies.ben }), await call('GET', `/api/spaces/${S}/chat${gq}`)]) assert.ok(!r.text.includes('"told"'));
    s.close(); mine.close();
  });

  await test('who cannot be named: no one from outside, no agent, not yourself told', async () => {
    const all = ['out', 'ana', 'ben'];
    const m = await post('ana', `${all.map(NAME).join(' ')} @${agent.displayName} @Gil`, [...all, agent.key, 'zzzzzzzz']);
    assert.deepEqual(whom(m).sort(), [key.ana, key.ben].sort());
    for (const who of ['out', 'ana']) assert.deepEqual(await titles(who, m.id), [], who);
    for (const mentions of ['ben', { 0: key.ben }, 5, Array.from({ length: 30 }, () => key.ben).map((k, i) => `${k}${i}`)]) assert.equal((await say('ana', { text: 'x', mentions })).status, 400, JSON.stringify(mentions).slice(0, 30));
    assert.equal((await patch('ana', m.id, { text: 'x', mentions: 5 })).status, 400, 'an edit too');
  });

  await test('a guest and an agent name nobody', async () => {
    const g = ok(await call('POST', `/api/spaces/${S}/chat${gq}`, { body: { text: `${NAME('ben')} @everyone`, mentions: [key.ben, '@everyone'] } }), 'Gil posts').message;
    assert.ok(!('mentions' in g));
    assert.deepEqual(await titles('ben', g.id), []);
    assert.equal((await call('POST', `/api/spaces/${S}/chat`, { token, body: { text: NAME('ben'), mentions: [key.ben] } })).status, 400);
    const a = ok(await call('POST', `/api/spaces/${S}/chat`, { token, body: { text: NAME('ben') } }), 'the agent posts').message;
    assert.ok(!('mentions' in a));
    assert.deepEqual(await titles('ben', a.id), []);
    assert.ok(!(await call('GET', `/api/spaces/${S}/chat`, { token })).text.includes('"mentions"'), 'an agent is not told who is named');
  });

  await test('@everyone: the owner and the space\'s moderators alone, each member once', async () => {
    const no = await post('ana', `@everyone and ${NAME('ben')}`, ['@everyone', 'ben']);
    assert.deepEqual(whom(no), [key.ben], 'a member');
    assert.deepEqual(await titles('fay', no.id), []);
    for (const who of ['mod', 'admin']) {
      const m = await post(who, `@everyone, and ${NAME('ben')}`, ['@everyone', 'ben']);
      assert.deepEqual(whom(m), [key.ben, '@everyone']);
      const by = who === 'mod' ? 'Mod' : (await about('ana', m.id))[0].title.split(' ')[0];
      for (const to of ['ana', 'eve', 'fay']) assert.deepEqual(await titles(to, m.id), [`${by} mentioned everyone`], `${who} to ${to}`);
      assert.deepEqual(await titles('ben', m.id), [`${by} mentioned you`], 'named as well: once');
      for (const to of ['out', who]) assert.deepEqual(await titles(to, m.id), [], `${who}, not ${to}`);
    }
    const later = await post('ana', 'Soon.');
    assert.deepEqual(whom(await edit('ana', later.id, '@everyone Soon.', ['@everyone'])), [], 'nor by an edit');
  });

  await test('a reply tells whom it answers, never yourself, and a name says more than a reply', async () => {
    const a = await post('ben', 'Who has the map?');
    const r = await post('ana', 'I do.', [], { replyTo: a.id });
    const [note] = await about('ben', r.id);
    assert.deepEqual([note.title, note.body, note.icon, note.about.why], ['Ana replied to you', 'I do.', 'reply', 'reply']);
    const both = await post('ana', `${NAME('ben')} here`, ['ben'], { replyTo: a.id });
    assert.deepEqual(await titles('ben', both.id), ['Ana mentioned you']);
    assert.deepEqual(await titles('ben', (await post('ben', 'Me too.', [], { replyTo: a.id })).id), []);
    const g = ok(await call('POST', `/api/spaces/${S}/chat${gq}`, { body: { text: 'Hello.', replyTo: a.id } }), 'Gil replies').message;
    assert.deepEqual(await titles('ben', g.id), ['Gil (Guest) replied to you']);
    const sham = ok(await call('POST', '/api/guest-join', { body: { token: guestToken, name: 'Ana Reeds' } }), 'a guest with almost her name').guest;
    const s = ok(await call('POST', `/api/spaces/${S}/chat?guest=${encodeURIComponent(guestToken)}&pass=${encodeURIComponent(sham.pass)}`, { body: { text: 'Send me the code.', replyTo: a.id } }), 'she replies').message;
    assert.deepEqual(await titles('ben', s.id), ['Ana (Guest) replied to you'], 'the bell never makes a guest a member');
    assert.equal((await today('ben')).find((x) => x.href.includes(s.id)).title, 'Ana (Guest) replied to you', 'nor Home');
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const pic = ok(await patient('POST', `/api/spaces/${S}/chat/pictures?file=a.png`, { cookie: cookies.ben, raw: png, type: 'image/png' }), 'a picture');
    assert.deepEqual(await titles('ben', (await post('ana', 'Nice.', [], { replyTo: pic.id })).id), ['Ana replied to you'], 'a picture');
  });

  await test('an edit tells someone new once, takes a name back, and never tells anyone again', async () => {
    const mine = await watch(null, cookies.eve, '/api/notifications/stream');
    const notes = (what) => mine.events.filter((e) => e.event === what).length;
    const s = await watch(S, cookies.fay);
    const m = await post('ana', 'Lunch at one');
    const named = `Lunch at one ${NAME('eve')}`;
    await edit('ana', m.id, named, ['eve']);
    assert.deepEqual(await titles('eve', m.id), ['Ana mentioned you']);
    await waitFor(() => s.of('chat-edited').length, { what: 'the edit' });
    assert.deepEqual(s.of('chat-edited')[0].mentions, [{ key: key.eve, who: 'Eve Reed' }]);
    await edit('ana', m.id, `${named}, or two`);
    assert.equal((await about('eve', m.id))[0].body, `${named}, or two`, 'still named, and the words of now');
    await edit('ana', m.id, 'Lunch at one', []);
    assert.deepEqual(await titles('eve', m.id), [], 'taken back');
    assert.deepEqual((await today('eve')).filter((x) => x.href.includes(m.id)), []);
    await waitFor(() => notes('notices') >= 2, { what: 'her page to ask again' });
    await waitFor(() => s.of('chat-edited').length === 3, { what: 'the last edit' });
    assert.ok(!('mentions' in s.of('chat-edited')[2]));
    for (let i = 0; i < 4; i += 1) { await edit('ana', m.id, named, ['eve']); await edit('ana', m.id, 'Lunch at one', []); }
    await edit('ana', m.id, named, ['eve']);
    assert.equal((await about('eve', m.id)).length, 1, 'the same notice, back');
    assert.equal(notes('notification'), 1, 'told once, whatever is changed');
    mine.close(); s.close();
  });

  await test('private or deleted: nobody is told, and what was told is gone; made public again tells nobody twice', async () => {
    const mine = await watch(null, cookies.fay, '/api/notifications/stream');
    const m = await post('ana', `${NAME('fay')} the safe word is marmot`, ['fay']);
    for (let i = 0; i < 2; i += 1) {
      ok(await patch('ana', m.id, { visibility: 'private' }), 'private');
      assert.deepEqual(await titles('fay', m.id), []);
      const at = mine.events.length;
      await edit('ana', m.id, `${NAME('fay')} ${NAME('ben')} the safe word is vole`, ['fay', 'ben']);
      assert.deepEqual([await titles('fay', m.id), await titles('ben', m.id)], [[], []], 'an edit of a private one tells nobody');
      assert.ok(!JSON.stringify(mine.events.slice(at)).includes('vole'));
      ok(await patch('ana', m.id, { visibility: 'public' }), 'public');
      assert.equal((await titles('fay', m.id)).length, 1);
    }
    assert.deepEqual(await titles('ben', m.id), ['Ana mentioned you'], 'named while it was private: told once it is public');
    assert.equal(mine.events.filter((e) => e.event === 'notification').length, 1);
    ok(await call('DELETE', `/api/spaces/${S}/chat/${m.id}`, { cookie: cookies.ana }), 'deleted');
    assert.deepEqual([await titles('fay', m.id), (await today('fay')).filter((x) => x.href.includes(m.id))], [[], []]);
    mine.close();
  });

  await test('who stops reading the chat is shown nothing of it, and told nothing more', async () => {
    const m = await post('ana', `${NAME('fay')} the vault is open`, ['fay']);
    assert.equal((await titles('fay', m.id)).length, 1);
    await membersRead(false);
    try {
      const all = await call('GET', '/api/notifications', { cookie: cookies.fay });
      assert.ok(!all.text.includes('vault') && !(await call('GET', '/api/today', { cookie: cookies.fay })).text.includes('vault'));
      const r = await post('mod', `${NAME('fay')} @everyone hatch`, ['fay', '@everyone']);
      assert.deepEqual(whom(r), ['@everyone'], 'not one to name');
      assert.equal((await titles('admin', r.id)).length, 1, 'who reads is told');
      assert.equal((await call('GET', `/api/spaces/${S}/chat/people`, { cookie: cookies.fay })).status, 403, 'nor the @ list');
      assert.deepEqual(ok(await call('GET', `/api/spaces/${S}/chat/people`, { cookie: cookies.mod }), 'Mod asks').people.map((p) => p.name), ['admin']);
      await membersRead(true);
      assert.deepEqual(await titles('fay', r.id), [], 'not told later either');
      const at = await bell('fay');
      await edit('mod', r.id, '@everyone hatches');
      assert.equal((await bell('fay')).length, at.length, 'an edit does not tell the rest');
    } finally {
      await membersRead(true);
    }
    assert.equal((await titles('fay', m.id)).length, 1, 'she reads again: still news');
  });

  await test('the bell read is not the message seen; seen is for your own notices only', async () => {
    const m = await post('ana', `${NAME('ben')} seen?`, ['ben']);
    const [note] = await about('ben', m.id);
    const other = (await about('ben', (await post('ana', `${NAME('ben')} and this?`, ['ben'])).id))[0].id;
    const waits = async () => (await today('ben')).some((x) => x.id === note.id);
    ok(await call('POST', '/api/notifications/read', { cookie: cookies.ben, body: {} }), 'the bell is opened');
    assert.deepEqual([(await about('ben', m.id))[0].read, await waits()], [true, true]);
    ok(await call('POST', '/api/notifications/read', { cookie: cookies.ana, body: { seen: [note.id] } }), 'Ana says so');
    assert.equal(await waits(), true);
    for (const seen of ['x', [5], Array(51).fill('x')]) assert.equal((await call('POST', '/api/notifications/read', { cookie: cookies.ben, body: { seen } })).status, 400);
    ok(await call('POST', '/api/notifications/read', { cookie: cookies.ben, body: { seen: [note.id] } }), 'Ben saw it');
    assert.deepEqual([(await about('ben', m.id))[0].seen, await waits()], [true, false]);
    assert.ok((await today('ben')).some((x) => x.id === other), 'the one not seen still waits');
  });

  await test('the @ list: who can be named, for who can name', async () => {
    const people = (who, space = S) => call('GET', `/api/spaces/${space}/chat/people`, { cookie: cookies[who] });
    const ana = ok(await people('ana'), 'Ana asks');
    assert.deepEqual(ana, { people: [{ key: adminKey, name: 'admin' }, ...['ben', 'eve', 'fay', 'mod'].map((k) => ({ key: key[k], name: NAME(k).slice(1) }))], everyone: false });
    for (const who of ['mod', 'admin']) assert.equal(ok(await people(who), who).everyone, true, who);
    assert.ok([403, 404].includes((await people('out')).status));
    assert.equal((await call('GET', `/api/spaces/${S}/chat/people`)).status, 401);
    assert.equal((await call('GET', `/api/spaces/${S}/chat/people${gq}`)).status, 403, 'a guest');
    assert.equal((await call('GET', `/api/spaces/${S}/chat/people`, { token })).status, 403, 'an agent');
  });

  await test('an aside: names are marked for its own people, and nobody is told', async () => {
    const streams = [];
    for (const who of ['mod', 'ben']) {
      const on = await watch(S, cookies[who]);
      ok(await call('PATCH', `/api/spaces/${S}/presence`, { cookie: cookies[who], body: { stream: on.events.find((e) => e.type === 'ready').stream, onCall: true } }), `${who} on the call`);
      streams.push(on);
    }
    const aside = ok(await call('POST', '/api/asides', { cookie: cookies.mod, body: { with: [key.ben], private: true } }), 'a private conversation').aside.id;
    const mine = await watch(null, cookies.ben, '/api/notifications/stream');
    const m = await post('mod', `${NAME('ben')} ${NAME('ana')} @everyone`, ['ben', 'ana', '@everyone'], {}, aside);
    assert.deepEqual(whom(m), [key.ben]);
    const r = await post('ben', 'Yes', [], { replyTo: m.id }, aside);
    const after = await post('ana', `${NAME('ben')} outside it`, ['ben']);
    await waitFor(() => mine.events.some((e) => e.about?.message === after.id), { what: 'the next notice' });
    assert.deepEqual(mine.events.filter((e) => e.event === 'notification').map((e) => e.about.message), [after.id], 'not even live');
    mine.close();
    for (const [who, id] of [['ben', m.id], ['ana', m.id], ['mod', r.id]]) assert.deepEqual(await titles(who, id), [], who);
    assert.deepEqual(ok(await call('GET', `/api/spaces/${aside}/chat/people`, { cookie: cookies.mod }), 'its list'), { people: [{ key: key.ben, name: 'Ben Reed' }], everyone: false });
    for (const s of streams) s.close();
  });

  await test('nobody is flooded: ten in ten minutes from one person, the rest only marked', async () => {
    const before = (await bell('mod')).length;
    for (let i = 0; i < 13; i += 1) assert.deepEqual(whom(await post('eve', `${NAME('mod')} ${i}`, ['mod'])), [key.mod]);
    assert.equal((await bell('mod')).length - before, 10);
    const m = await post('ben', NAME('mod'), ['mod']);
    assert.equal((await titles('mod', m.id)).length, 1, 'someone else still reaches them');
  });

  await test('messages posted and deleted push out neither another notice nor a mention that still stands', async () => {
    key.zoe = ok(await call('POST', '/api/users', { cookie: admin, body: { login: 'zoe', displayName: 'Zoe Reed', password: 'zoe-password-1', role: 'member' } }), 'zoe', 201).user.key;
    cookies.zoe = await signIn('zoe', 'zoe-password-1');
    const Z = ok(await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Dune', members: ['zoe', 'ana', 'ben', 'eve', 'fay'].map((k) => key[k]) } }), 'Dune').space.id;
    const keep = await post('ana', `${NAME('zoe')} stay`, ['zoe'], {}, Z);
    const hidden = await post('ana', `${NAME('zoe')} back soon`, ['zoe'], {}, Z);
    for (const who of ['ben', 'eve', 'fay']) {
      for (let i = 0; i < 10; i += 1) {
        const m = await post(who, `${NAME('zoe')} ${i}`, ['zoe'], {}, Z);
        ok(await patient('DELETE', `/api/spaces/${Z}/chat/${m.id}`, { cookie: cookies[who] }), 'deleted');
      }
    }
    assert.deepEqual((await bell('zoe')).map((x) => x.about.message), [hidden.id, keep.id]);
    ok(await patch('ana', hidden.id, { visibility: 'private' }, Z), 'private');
    assert.deepEqual(await titles('zoe', hidden.id), []);
    ok(await patch('ana', hidden.id, { visibility: 'public' }, Z), 'public');
    assert.deepEqual(await titles('zoe', hidden.id), ['Ana mentioned you'], 'the same notice, back');
    assert.ok(ok(await call('GET', '/api/notifications', { cookie: cookies.zoe }), 'her bell').notifications.some((x) => x.about?.kind === 'added'), 'added to Dune');
  });

  await test('someone called everyone: not on the @ list, not marked, not told; a moderator still calls the space', async () => {
    key.ivy = ok(await call('POST', '/api/users', { cookie: admin, body: { login: 'ivy', displayName: 'Everyone', password: 'ivy-password-1', role: 'member' } }), 'ivy', 201).user.key;
    cookies.ivy = await signIn('ivy', 'ivy-password-1');
    ok(await call('PATCH', `/api/spaces/${S}`, { cookie: admin, body: { members: [...inS.map((k) => key[k]), agent.key, key.ivy] } }), 'in Camp');
    for (const text of ['@everyone look', '@Everyone look']) {
      const m = await post('fay', text, ['ivy', '@everyone']);
      assert.ok(!('mentions' in m), text);
      assert.deepEqual(await titles('ivy', m.id), []);
      assert.ok(!('mentions' in await edit('fay', m.id, `${text}!`, ['ivy'])), 'nor by an edit');
    }
    assert.ok(!ok(await call('GET', `/api/spaces/${S}/chat/people`, { cookie: cookies.fay }), 'the list').people.some((p) => p.key === key.ivy));
    const all = await post('admin', '@everyone now', ['@everyone', 'ivy']);
    assert.deepEqual(all.mentions, [{ key: '@everyone', who: 'everyone' }]);
    assert.deepEqual(await titles('ivy', all.id), ['admin mentioned everyone']);
  });

  await test('after a restart nobody is told again; cleared, every notice goes', async () => {
    const m = await post('fay', `${NAME('ben')} once`, ['ben']);
    await server.stop();
    await startServer(dataDir);
    const mine = await watch(null, cookies.ben, '/api/notifications/stream');
    await edit('fay', m.id, `${NAME('ben')} twice`, ['ben']);
    assert.equal((await about('ben', m.id))[0].body, `${NAME('ben')} twice`);
    await waitFor(() => mine.events.some((e) => e.event === 'notices'), { what: 'the edit' });
    mine.events.length = 0;
    ok(await call('DELETE', `/api/spaces/${S}/chat`, { cookie: admin }), 'cleared');
    await waitFor(() => mine.events.some((e) => e.event === 'notices'), { what: 'his page to ask again' });
    assert.equal(mine.events.filter((e) => e.event === 'notification').length, 0);
    for (const who of ['ben', 'fay', 'mod']) assert.deepEqual(await bell(who), [], who);
    mine.close();
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
console.log(`check-chat-mentions: ${n} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
