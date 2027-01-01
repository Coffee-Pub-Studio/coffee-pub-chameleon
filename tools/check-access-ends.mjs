#!/usr/bin/env node
/*
 * check-access-ends.mjs -- what a person, a guest or the access key may reach is asked of who they are now, and nothing is
 * told to someone it is not for. Three parts:
 *   1. server/same-bytes.js on its own, and the sign-in pieces that compare with it: a value of any kind or length is the
 *      same or not, and never throws;
 *   2. read as code: every route that sends server-sent events has the one shared recheck (keepStreamChecked), and no file
 *      but server/same-bytes.js compares secrets itself;
 *   3. a real single install on a throwaway data folder: each event stream ends, and sends nothing more, when the access it
 *      was opened with ends (taken off a space, a guest link off, a new password, two-step turned on, an account deleted, a role
 *      or a module changed, a new access key), while the streams of people who still have access stay open and hear
 *      everything; a request for a module's action, and how it went, are told only to those they are for; pictures and
 *      notices of a space keep to the people in it; an object's spaces are only those its reader may enter.
 * No call service runs here; nothing leaves localhost.
 */
import fs from 'node:fs';
import { png } from './lib/photo-makers.mjs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';
import { waitFor } from './lib/wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { sameBytes } = require('../server/same-bytes.js');
const auth = require('../server/auth.js');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const wide = (length) => '\u00e9'.repeat(length); // as many characters, twice the bytes

// --- 1. the compare -------------------------------------------------------------------------------------------------
await test('sameBytes: the same or not, for any kind and length, never a throw', () => {
  assert.equal(sameBytes('abc', 'abc'), true);
  assert.equal(sameBytes('abc', Buffer.from('abc')), true);
  assert.equal(sameBytes(wide(3), wide(3)), true);
  for (const [a, b] of [['abc', 'abd'], ['abc', 'ab'], ['abc', wide(3)], [wide(3), 'abc'], ['', 'a'], [null, 'a'], ['a', undefined], [undefined, undefined], [['a'], 'a'], [7, 7], [Buffer.alloc(2), Buffer.alloc(3)]]) assert.equal(sameBytes(a, b), false, `${a} ${b}`);
});
await test('a session and a pending step with a signature of other characters are nobody', () => {
  const user = { key: 'k1', passwordHash: 'x' };
  const good = auth.issueSession('s', user);
  assert.equal(auth.readSession('s', good, () => user), user);
  assert.equal(auth.readSession('s', `${good.split('.')[0]}.${wide(43)}`, () => user), null);
  const step = auth.issuePending('s', { userKey: 'k1', env: '', purpose: 'verify' });
  assert.equal(auth.readPending('s', step).u, 'k1');
  assert.equal(auth.readPending('s', `${step.split('.')[0]}.${wide(43)}`), null);
});

// --- 2. read as code --------------------------------------------------------------------------------------------------
const serverFiles = fs.readdirSync(path.join(ROOT, 'server')).filter((f) => f.endsWith('.js'));
await test('every route that sends events has the shared recheck', () => {
  let found = 0;
  for (const file of serverFiles) {
    const src = fs.readFileSync(path.join(ROOT, 'server', file), 'utf8');
    for (const m of src.matchAll(/'Content-Type': ?'text\/event-stream'|type\('text\/event-stream'\)/g)) {
      found += 1;
      const ends = [src.indexOf('\n});\n', m.index), src.indexOf('\n}\n', m.index)].filter((i) => i > 0);
      const rest = src.slice(m.index, Math.min(...ends));
      assert.match(rest, /\bkeepStreamChecked\(req, res, /, `server/${file}:${src.slice(0, m.index).split('\n').length} opens an event stream without keepStreamChecked`);
    }
    const named = src.split('text/event-stream').length - 1;
    const comments = src.split('\n').filter((l) => /^\s*(\/\/|\*)/.test(l) && l.includes('text/event-stream')).length;
    const typed = [...src.matchAll(/'Content-Type': ?'text\/event-stream'|type\('text\/event-stream'\)/g)].length;
    assert.equal(named - comments, typed, `server/${file} names text/event-stream in a way this check does not read`);
  }
  assert.ok(found >= 6, `found ${found}`);
});
await test('only server/same-bytes.js compares secrets', () => {
  assert.deepEqual(serverFiles.filter((f) => fs.readFileSync(path.join(ROOT, 'server', f), 'utf8').includes('timingSafeEqual')), ['same-bytes.js']);
});

// --- 3. a real server ------------------------------------------------------------------------------------------------
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-access-ends-'));
plainData(dataDir);
let out = '';
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'testpass1234' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { out += d; });
const open = [];
try {
  const port = Number(await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${out}`);
    return /listening on :(\d+)/.exec(out)?.[1];
  }, { what: 'the server to listen' }));
  const base = `http://127.0.0.1:${port}`;
  const call = async (cookie, method, url, body) => {
    const headers = { accept: 'application/json', ...(cookie ? { cookie: `app_session=${cookie}` } : {}) };
    if (body !== undefined) headers['content-type'] = Buffer.isBuffer(body) ? 'image/png' : 'application/json';
    const r = await fetch(base + url, { method, headers, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    const bytes = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(bytes.toString()); } catch { /* not JSON */ }
    return { status: r.status, json, bytes, cookie: /app_session=([^;]+)/.exec(r.headers.getSetCookie().join('\n'))?.[1] };
  };
  const ok = async (...args) => {
    const r = await call(...args);
    assert.ok(r.status >= 200 && r.status < 300, `${args[1]} ${args[2]}: ${r.status} ${r.bytes.toString().slice(0, 300)}`);
    return r;
  };
  const signIn = async (login, password) => (await ok(null, 'POST', '/api/login', { login, password })).cookie;
  const PASSWORD = 'a-long-password-1';
  // A stream: `text` is all it was sent; `ended` whether the server ended it.
  const stream = async (cookie, url) => {
    const ctl = new AbortController();
    const r = await fetch(base + url, { headers: cookie ? { cookie: `app_session=${cookie}` } : {}, signal: ctl.signal });
    assert.equal(r.status, 200, url);
    const s = { url, text: '', ended: false, close: () => ctl.abort() };
    (async () => {
      try { for await (const chunk of r.body) s.text += Buffer.from(chunk).toString(); } catch { return; /* closed here */ }
      s.ended = true;
    })();
    open.push(s);
    return s;
  };
  const ends = (s, what) => waitFor(() => s.ended, { what: `${s.url} to end (${what})`, timeoutMs: 8000 });
  const hears = (s, text) => waitFor(() => s.text.includes(text), { what: `${s.url} to hear ${text}`, timeoutMs: 8000 });

  const admin = await signIn('admin', 'testpass1234');
  const person = async (name) => {
    const key = (await ok(admin, 'POST', '/api/users', { login: name, displayName: name, password: PASSWORD, role: 'member' })).json.user.key;
    return { name, key, cookie: await signIn(name, PASSWORD) };
  };
  const [ann, bob, cat, dan, eve] = [await person('ann'), await person('bob'), await person('cat'), await person('dan'), await person('eve')];
  for (const id of ['todo', 'calendar', 'maps', 'stream']) {
    await call(admin, 'POST', `/api/modules/bundled/${id}/install`);
    await ok(admin, 'PATCH', `/api/modules/${id}`, { enabled: true });
  }
  const space = async (name, people) => (await ok(admin, 'POST', '/api/spaces', { name, members: people.map((p) => p.key) })).json.space.id;
  const one = await space('One', [ann, cat, dan, eve]);
  const two = await space('Two', [ann, bob, cat]);
  const eventsOf = (s) => `/api/modules/todo/events?scope=space&space=${s}`;
  let count = 0;
  // A task written by ann: its title is what a stream would have heard.
  const write = async (s) => {
    count += 1;
    const title = `TASK-${count}-END`;
    await ok(ann.cookie, 'PUT', `/api/modules/todo/data/task:t${count}?${s ? `scope=space&space=${s}` : 'scope=environment'}`, { value: { id: `t${count}`, title } });
    return title;
  };
  // ann keeps her access the whole time: her streams must never end, and hear every change.
  const kept = {
    space: await stream(ann.cookie, eventsOf(one)),
    spaces: await stream(ann.cookie, '/api/modules/todo/events?scope=spaces'),
    page: await stream(ann.cookie, '/api/modules/stream'),
    both: await stream(ann.cookie, `/api/modules/stream?space=${one}&page=1`),
    bell: await stream(ann.cookie, '/api/notifications/stream'),
  };

  await test('taken off a space: its streams end or go quiet at once; the person\'s other spaces go on', async () => {
    const inSpace = await stream(cat.cookie, eventsOf(one));
    const spaces = await stream(cat.cookie, '/api/modules/todo/events?scope=spaces');
    const before = await write(one);
    await hears(inSpace, before);
    await hears(spaces, before);
    await ok(admin, 'DELETE', `/api/spaces/${one}/members/${cat.key}`);
    const after = await write(one);
    await ends(inSpace, 'taken off the space');
    const elsewhere = await write(two);
    await hears(spaces, elsewhere);
    assert.ok(!inSpace.text.includes(after), 'the space\'s stream sent nothing more');
    assert.ok(!spaces.text.includes(after), 'nor the one over all spaces');
    assert.equal(spaces.ended, false);
    await hears(kept.space, after);
    await hears(kept.spaces, after);
  });

  await test('a guest link turned off ends the guest\'s streams', async () => {
    const token = (await ok(admin, 'POST', `/api/spaces/${one}/guest-link`, {})).json.guestUrl.split('/guest/')[1];
    const events = await stream(null, `${eventsOf(one)}&guest=${token}`);
    const page = await stream(null, `/api/modules/stream?space=${one}&guest=${token}`);
    const before = await write(one);
    await hears(events, before);
    await hears(page, before);
    await ok(admin, 'DELETE', `/api/spaces/${one}/guest-link`);
    const after = await write(one);
    await ends(events, 'the link off');
    await ends(page, 'the link off');
    assert.ok(!events.text.includes(after) && !page.text.includes(after));
  });

  // Every kind of stream a signed-in person holds.
  const allOf = async (p) => Promise.all([eventsOf(one), '/api/modules/todo/events?scope=spaces', '/api/modules/todo/events?scope=environment', '/api/modules/stream', `/api/modules/stream?space=${one}&page=1`, '/api/notifications/stream', `/api/live?space=${one}`].map((url) => stream(p.cookie, url)));
  const noneHears = async (streams, what) => {
    const titles = [await write(one), await write(null)];
    for (const s of streams) await ends(s, what);
    for (const s of streams) for (const t of titles) assert.ok(!s.text.includes(t), `${s.url} sent ${t} after ${what}`);
  };
  await test('a new password ends every stream of the sessions it signs out', async () => {
    const streams = await allOf(dan);
    await ok(admin, 'PATCH', `/api/users/${dan.key}`, { password: 'another-password-2' });
    await noneHears(streams, 'a new password');
    await ok(admin, 'POST', `/api/modules/todo/notify?scope=space&space=${one}`, { to: dan.key, title: 'NOTICE-TO-DAN' });
    assert.ok(!streams.some((s) => s.text.includes('NOTICE-TO-DAN')));
  });
  await test('two-step sign-in turned on ends the streams of the sessions it signs out, and not the new session\'s', async () => {
    const streams = await allOf(eve);
    const secret = (await ok(eve.cookie, 'POST', '/api/me/mfa/start')).json.secret;
    const now = (await ok(eve.cookie, 'POST', '/api/me/mfa/enable', { code: auth.totpCode(secret) })).cookie;
    for (const s of streams) await ends(s, 'two-step turned on');
    const again = await stream(now, eventsOf(one));
    await hears(again, await write(one));
    eve.cookie = now;
  });
  await test('an account deleted ends its streams', async () => {
    const streams = await allOf(eve);
    await ok(admin, 'DELETE', `/api/users/${eve.key}`);
    await noneHears(streams, 'the account deleted');
  });
  await test('the access key: a wrong one is refused whatever its characters, and a new one ends the old one\'s stream', async () => {
    const key = (await ok(admin, 'GET', '/api/settings')).json.streamKey;
    assert.equal((await call(null, 'GET', `/api/status?s=${key}`)).status, 200);
    assert.equal((await call(null, 'GET', `/api/status?s=${encodeURIComponent(wide(key.length))}`)).status, 403);
    assert.equal((await call(`${Buffer.from('{}').toString('base64url')}.${encodeURIComponent(wide(43))}`, 'GET', '/api/me')).status, 401);
    const keyed = await stream(null, `/api/modules/stream/events?s=${key}`);
    await ok(admin, 'POST', '/api/stream-key/regenerate');
    await ends(keyed, 'a new access key');
  });

  await test('a request for an action goes only to those who may take it, and how it went only to who asked', async () => {
    const token = (await ok(admin, 'POST', `/api/spaces/${one}/guest-link`, {})).json.guestUrl.split('/guest/')[1];
    const guest = await stream(null, `/api/modules/stream?space=${one}&guest=${token}`);
    const taker = await stream(admin, `/api/modules/stream?space=${one}`);
    const place = { scope: 'space', space: one };
    const { id } = (await ok(ann.cookie, 'POST', '/api/bus/actions/request', { from: 'calendar', action: 'todo:createTask', input: { title: 'ASKED-BY-ANN' }, ...place })).json;
    await hears(taker, 'ASKED-BY-ANN');
    await hears(kept.both, 'ASKED-BY-ANN');
    await hears(guest, await write(one)); // sent after the request, so the request would be here by now
    assert.ok(!guest.text.includes('ASKED-BY-ANN'));
    await ok(ann.cookie, 'POST', '/api/bus/actions/claim', { module: 'todo', id, ...place });
    await ok(ann.cookie, 'POST', '/api/bus/actions/complete', { module: 'todo', id, result: { ok: true, data: { kept: 'yes' } }, ...place });
    const status = (cookie, more = '') => call(cookie, 'GET', `/api/bus/actions/status?from=calendar&id=${id}&scope=space&space=${one}${more}`);
    const mine = await status(ann.cookie);
    assert.deepEqual([mine.status, mine.json.status, mine.json.result.data], [200, 'done', { kept: 'yes' }]);
    for (const other of [await status(admin), await status(null, `&guest=${token}`)]) assert.deepEqual([other.status, other.json], [404, { error: 'no such request' }]);
  });

  await test('a notice from a space goes to one person only when they are in it', async () => {
    const notify = (to) => call(ann.cookie, 'POST', `/api/modules/todo/notify?scope=space&space=${one}`, { to, title: 'FROM-ONE' });
    const refused = { error: "that person can't see this module in this space" };
    const out1 = await notify(bob.key);
    assert.deepEqual([out1.status, out1.json], [400, refused]);
    const later = await call(ann.cookie, 'POST', `/api/modules/todo/schedule?scope=space&space=${one}`, { key: 'k1', at: Date.now() + 60000, notify: { to: bob.key, title: 'FROM-ONE' } });
    assert.deepEqual([later.status, later.json], [400, refused]);
    assert.ok(!JSON.stringify((await ok(bob.cookie, 'GET', '/api/notifications')).json).includes('FROM-ONE'));
    const adminKey = (await ok(admin, 'GET', '/api/me')).json.user.key;
    for (const to of [ann.key, adminKey]) assert.equal((await notify(to)).json.delivered, 1, to);
    await hears(kept.bell, 'FROM-ONE');
    assert.equal((await ok(ann.cookie, 'POST', `/api/modules/todo/notify?scope=space&space=${one}`, { title: 'TO-ALL' })).json.delivered >= 1, true);
    assert.equal((await ok(ann.cookie, 'POST', '/api/modules/todo/notify?scope=environment', { to: bob.key, title: 'FROM-ALL' })).json.delivered, 1);
  });
  await test('a scheduled notice to someone taken off the space since is not sent', async () => {
    await ok(admin, 'PATCH', `/api/spaces/${one}`, { members: [ann.key, dan.key, bob.key] });
    await ok(ann.cookie, 'POST', `/api/modules/todo/schedule?scope=space&space=${one}`, { key: 'k2', at: Date.now() + 1500, payload: { mark: 'FIRED-K2' }, notify: { to: bob.key, title: 'LATER-FROM-ONE' } });
    await ok(admin, 'DELETE', `/api/spaces/${one}/members/${bob.key}`);
    await waitFor(() => kept.space.text.includes('FIRED-K2'), { what: 'the schedule to fire' });
    assert.ok(!JSON.stringify((await ok(bob.cookie, 'GET', '/api/notifications')).json).includes('LATER-FROM-ONE'));
  });

  await test('a picture kept for a space is shown to those who may enter it; anyone else gets the person\'s usual one', async () => {
    // Two real pictures, told apart by their width: anything added after a picture's end is not kept.
    const widthOf = (b) => b.readUInt32BE(16);
    await ok(admin, 'PUT', `/api/users/${ann.key}/images/character`, png(1));
    await ok(admin, 'PUT', `/api/users/${ann.key}/spaces/${one}/images/character`, png(2));
    await ok(admin, 'PATCH', `/api/users/${ann.key}/spaces/${one}`, { useDefaultImages: false });
    const key = (await ok(admin, 'GET', '/api/settings')).json.streamKey;
    const at = (more) => `/img/${ann.key}/character?space=${one}${more}`;
    for (const [cookie, more] of [[ann.cookie, ''], [admin, ''], [null, `&s=${key}`], [bob.cookie, `&s=${key}`]]) {
      for (const only of ['', '&spaceOnly=1']) {
        const r = await call(cookie, 'GET', at(only + more));
        assert.deepEqual([r.status, widthOf(r.bytes)], [200, 2], `${only}${more}`);
      }
    }
    const usual = await call(bob.cookie, 'GET', at(''));
    assert.deepEqual([usual.status, widthOf(usual.bytes)], [200, 1], 'the usual one');
    assert.equal((await call(bob.cookie, 'GET', at('&spaceOnly=1'))).status, 404);
  });

  await test('an object marked for spaces names only those its reader may enter', async () => {
    const put = (id, spaces) => ok(admin, 'PUT', `/api/modules/maps/data/place:${id}?scope=environment`, { value: { id, title: `Place ${id}`, point: { lat: 1, lng: 2 }, spaces } });
    await put('p1', [one, two]);
    await put('p2', [one]);
    const ref = (id) => ({ module: 'maps', kind: 'place', id, scope: 'environment' });
    const seen = async (cookie) => {
      const list = (await ok(cookie, 'GET', '/api/objects/search?from=calendar&scope=environment&has=place')).json.summaries;
      const got = Object.fromEntries(list.map((s) => [s.ref.id, s.spaces]));
      const resolved = JSON.stringify((await ok(cookie, 'POST', '/api/objects/resolve', { from: 'calendar', refs: [ref('p1'), ref('p2')] })).json);
      return { got, resolved };
    };
    const annSees = await seen(ann.cookie);
    assert.deepEqual(annSees.got, { p1: [one, two], p2: [one] });
    assert.ok(annSees.resolved.includes(one) && annSees.resolved.includes(two));
    const bobSees = await seen(bob.cookie);
    assert.deepEqual(bobSees.got, { p1: [two], p2: undefined });
    assert.ok(!bobSees.resolved.includes(one) && bobSees.resolved.includes(two));
    const marked = (await ok(bob.cookie, 'GET', `/api/objects/search?from=calendar&scope=environment&has=place&in=${two}`)).json.summaries;
    assert.deepEqual(marked.map((s) => s.ref.id), ['p1'], 'the places marked for a space are still found in it');
  });

  await test('the streams of someone who kept their access never ended, and heard the last change', async () => {
    const last = await write(one);
    for (const s of [kept.space, kept.spaces, kept.page, kept.both]) await hears(s, last);
    for (const s of Object.values(kept)) assert.equal(s.ended, false, s.url);
  });
  await test('a role that loses a module\'s read, and a module turned off, end the module\'s streams', async () => {
    const view = (on) => ok(admin, 'PATCH', '/api/roles/member', { 'module.todo.view': on });
    await view(false);
    await ends(kept.space, 'the role lost it');
    await ends(kept.spaces, 'the role lost it');
    await view(true);
    const again = await stream(ann.cookie, eventsOf(one));
    await ok(admin, 'PATCH', '/api/modules/todo', { enabled: false, force: true });
    await ends(again, 'the module off');
    assert.equal(kept.bell.ended, false);
  });
  await test('the server logged no failure of its own', () => assert.doesNotMatch(out, /access check failed|listener failed|TypeError|RangeError|ERR_CRYPTO/));
} finally {
  for (const s of open) s.close();
  if (child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; }
  fs.rmSync(dataDir, { recursive: true, force: true });
}
if (failed) { console.error(`check-access-ends: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-access-ends: OK (${n} groups)`);
