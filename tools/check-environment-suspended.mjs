#!/usr/bin/env node
/*
 * check-environment-suspended.mjs -- the console's Suspend locks an environment for everyone, and Resume puts it all back.
 * A hosted server (BASE_DOMAIN=localhost) on a throwaway data folder, with a stand-in call service:
 *   - every way in (a session, signing in, a personal link, a guest link, an agent's token and /mcp, the access key, a
 *     calendar address, a booking page) answers before, is the one 503 notice while suspended, and answers the same after;
 *   - every route the server has (tools/route-table.json) is that 503, whatever the method; the notice's own files are not;
 *   - open streams end at once, with no event that says why, and its calls end with everyone's tokens revoked;
 *   - a private conversation nobody is in any more ends after its wait, never while suspended however long, and its wait starts
 *     again at Resume: its messages and pictures are still there (ASIDE_GRACE_TEST_MS and CHAT_PICTURE_KEEP_MINUTES, short);
 *   - one call the service will not end does not keep the others on;
 *   - a schedule due meanwhile waits, and fires after Resume; nothing in its folder is removed;
 *   - the console still reads and changes it, another environment is untouched, and a payment event never lifts it.
 * Nothing leaves localhost; a real call service is not used.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { waitFor } from './lib/wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { HostRegistry } = createRequire(import.meta.url)('../server/host-registry.js');
const HOST = { login: 'boss', password: 'host-password-1' };
const PASSWORD = 'a-long-password-1';
const SAID = { error: 'This environment is suspended. No one can open it for now. Nothing has been deleted.', suspended: true };
let n = 0;
let failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); } };

// A stand-in call service: `calls` is what is on, `asked` every request that changes a call.
let calls = [];
let asked = [];
let stuck = ''; // a call it fails to end
const standIn = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const what = req.url.split('/').pop();
    const ask = body ? JSON.parse(body) : {};
    if (!what.startsWith('List')) asked.push([what, ask.room, ...(ask.identity ? [ask.identity, Number(ask.revokeTokenTs) > 0] : [])]);
    if (what === 'DeleteRoom' && ask.room === stuck) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ code: 'internal', msg: 'no' })); }
    if (what === 'DeleteRoom') calls = calls.filter((r) => r !== ask.room);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(what === 'ListRooms' ? { rooms: calls.map((name) => ({ name })) } : what === 'ListParticipants' ? { participants: [{ identity: 'ann' }, { identity: 'obs', permission: { hidden: true } }] } : {}));
  });
});
await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve));

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-environment-suspended-'));
let out = '';
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, BASE_DOMAIN: 'localhost', ADMIN_LOGIN: HOST.login, ADMIN_PASSWORD: HOST.password, AGENT_TOKENS: 'true', ASIDE_GRACE_TEST_MS: '3000', CHAT_PICTURE_KEEP_MINUTES: '0.1', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}` },
});
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { out += d; });
const open = [];
try {
  const port = Number(await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${out}`);
    return /listening on :(\d+)/.exec(out)?.[1];
  }, { what: 'the server to listen' }));
  const ask = (host, method, url, { cookie, token, body, png, accept = 'application/json', onData } = {}) => new Promise((resolve, reject) => {
    const payload = png || (body === undefined ? undefined : Buffer.from(JSON.stringify(body)));
    const req = http.request({ host: '127.0.0.1', port, method, path: url, agent: false, headers: { host: `${host}.localhost:${port}`, accept, ...(cookie ? { cookie } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(payload ? { 'content-type': png ? 'image/png' : 'application/json', 'content-length': payload.length } : {}) } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('error', () => {});
      const answer = () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: res.statusCode, type: String(res.headers['content-type'] || ''), json, text, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') }; };
      if (onData && res.statusCode === 200) { const s = { url, text: '', ended: false, close: () => req.destroy() }; res.on('data', (d) => { s.text += d; }); res.on('end', () => { s.ended = true; }); return resolve(s); }
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve(answer()));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
  const ok = async (...args) => { const r = await ask(...args); assert.ok(r.status >= 200 && r.status < 300, `${args[0]} ${args[1]} ${args[2]}: ${r.status} ${r.text.slice(0, 300)}`); return r; };
  const stream = async (host, url, cookie) => { const s = await ask(host, 'GET', url, { cookie, onData: true }); assert.equal(s.ended, false, `${url} did not open: ${s.status}`); open.push(s); return s; };

  const host = (await ok('admin', 'POST', '/api/host/login', { body: HOST })).cookie;
  const setStatus = (status) => ok('admin', 'PATCH', '/api/host/environments/acme', { cookie: host, body: { status } });
  for (const slug of ['acme', 'beta']) await ok('admin', 'POST', '/api/host/environments', { cookie: host, body: { slug, name: slug, template: 'project', owner: { login: 'owner', displayName: 'Olive Hart', password: PASSWORD } } });
  const signIn = (slug) => ok(slug, 'POST', '/api/login', { body: { login: 'owner', password: PASSWORD } });
  const owner = (await signIn('acme')).cookie;
  const beta = (await signIn('beta')).cookie;
  const on = (method, url, body) => ok('acme', method, url, { cookie: owner, body });
  await on('PATCH', '/api/settings', { agents: true, calendarFeeds: true, bookingPages: true });
  for (const id of ['calendar', 'stream']) {
    await ask('acme', 'POST', `/api/modules/bundled/${id}/install`, { cookie: owner });
    await on('PATCH', `/api/modules/${id}`, { enabled: true });
  }
  const space = (await on('POST', '/api/spaces', { name: 'One' })).json.space.id;
  const personal = new URL((await on('POST', '/api/users', { login: 'mia', displayName: 'Mia Reyes', role: 'member', passwordless: true })).json.user.link).pathname;
  const guest = (await on('POST', `/api/spaces/${space}/guest-link`, {})).json.guestUrl.split('/guest/')[1];
  const agent = (await on('POST', '/api/users', { agent: true })).json.user;
  const token = (await on('POST', `/api/users/${agent.key}/token`, {})).json.token;
  const key = (await on('GET', '/api/settings')).json.streamKey;
  const feed = new URL((await on('POST', '/api/me/feed')).json.url).pathname;
  const booking = (await on('POST', '/api/modules/calendar/booking-pages', { title: 'Meet' })).json.url;

  const ways = [
    ['an open session', 'GET', '/api/spaces', { cookie: owner }],
    ['its page', 'GET', '/', { cookie: owner, accept: 'text/html' }],
    ['a write', 'POST', '/api/presence', { cookie: owner }],
    ['the sign-in page', 'GET', '/login', { accept: 'text/html' }],
    ['signing in', 'POST', '/api/login', { body: { login: 'owner', password: PASSWORD } }],
    ['a personal link', 'GET', personal, { accept: 'text/html' }],
    ['a guest link', 'GET', `/api/guest-link/${guest}`, {}],
    ['a guest link\'s page', 'GET', `/guest/${guest}`, { accept: 'text/html' }],
    ['an agent\'s token', 'GET', '/api/agent/me', { token }],
    ['an app on /mcp', 'POST', '/mcp', { token, accept: 'application/json, text/event-stream', body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } } } }],
    ['the access key', 'GET', `/api/status?s=${key}`, {}],
    ['a browser source', 'GET', `/calendar?s=${key}`, { accept: 'text/html' }],
    ['a calendar address', 'GET', feed, { accept: 'text/calendar' }],
    ['a booking page', 'GET', booking, { accept: 'text/html' }],
    ['a booking page\'s data', 'GET', `/api${booking}`, {}],
  ];
  // Two members in a private conversation, by their open pages alone (no heartbeat), each signed in by their own link.
  const member = async (login, displayName) => {
    const { key: id, link } = (await on('POST', '/api/users', { login, displayName, role: 'member', passwordless: true })).json.user;
    const cookie = (await ask('acme', 'GET', new URL(link).pathname, { accept: 'text/html' })).cookie;
    assert.ok(cookie, `${login} is in`);
    await ok('acme', 'POST', '/api/me/birth-date', { cookie, body: { born: '1990-05-01' } });
    return { key: id, cookie };
  };
  const [ann, bob] = [await member('ann', 'Ann Cole'), await member('bob', 'Bob Dean')];
  await on('POST', '/api/spaces', { name: 'Two', members: [ann.key, bob.key] }); // who share one may call each other
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const converse = async () => {
    const pages = [await stream('acme', '/api/live', ann.cookie), await stream('acme', '/api/live', bob.cookie)];
    await waitFor(() => pages.every((p) => p.text.includes('"ready"')), { what: 'both to be here' });
    const { id } = (await ok('acme', 'POST', '/api/asides/invite', { cookie: ann.cookie, body: { to: bob.key } })).json.aside;
    const inside = [await stream('acme', `/api/live?space=${id}`, ann.cookie), await stream('acme', `/api/live?space=${id}`, bob.cookie)];
    await waitFor(() => inside.every((p) => p.text.includes('"ready"')), { what: 'both to be in it' });
    await ok('acme', 'POST', `/api/spaces/${id}/chat`, { cookie: ann.cookie, body: { text: 'KEEP-THIS' } });
    const picture = (await ok('acme', 'POST', `/api/spaces/${id}/chat/pictures?file=a.png`, { cookie: ann.cookie, png: PNG })).json.url;
    await ok('acme', 'GET', '/api/presence', { cookie: ann.cookie }); // as a page does: the sweep goes on by itself from here
    return { id, picture, pages: [...pages, ...inside] };
  };
  const chatOf = (id) => ask('acme', 'GET', `/api/spaces/${id}/chat`, { cookie: bob.cookie });
  const ENDS_MS = 15000 + 3000 + 750; // a closed page's grace, the wait, and a sweep
  const first = await converse();
  for (const p of first.pages) p.close();
  const firstLeft = Date.now();
  await test('open: a conversation everyone dropped out of ends after its wait', async () => {
    await waitFor(async () => (await chatOf(first.id)).status === 404, { what: 'it to end' });
    assert.ok(Date.now() - firstLeft > 15000, 'not before its wait');
  });
  const before = [];
  for (const [what, method, url, o] of ways) {
    const r = await ask('acme', method, url, o);
    assert.ok(r.status < 400, `${what} opens before: ${r.status} ${r.text.slice(0, 200)}`);
    before.push(r.status);
  }
  const streams = [
    await stream('acme', `/api/live?space=${space}`, owner), await stream('acme', `/api/modules/stream?space=${space}&page=1`, owner),
    await stream('acme', '/api/notifications/stream', owner), await stream('acme', '/api/modules/calendar/events?scope=environment', owner),
    await stream('acme', `/api/modules/stream?space=${space}&guest=${guest}`), await stream('acme', `/api/modules/stream/events?s=${key}`),
  ];
  const elsewhere = await stream('beta', '/api/notifications/stream', beta);
  await waitFor(() => streams[0].text.includes('"ready"'), { what: 'the live stream to be ready' });
  const dir = path.join(dataDir, 'environments', 'acme');
  const filesOf = () => fs.readdirSync(dir, { recursive: true }).map(String).sort();
  const held = filesOf();
  calls = [`acme.${space}`, `acme.aside-abcd1234`, 'beta.lobby', `acme-two.${space}`];

  // Ticks are ten seconds apart, so one due in a moment is still waiting when Suspend comes right after it.
  await on('POST', '/api/modules/calendar/schedule?scope=environment', { key: 'remind:check', at: Date.now() + 200, notify: { to: 'environment', title: 'DUE-MEANWHILE' } });
  const schedules = () => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).some((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes('remind:check'));
  const suspendedAt = Date.now();
  const talk = await converse();
  stuck = `acme.${space}`;
  await setStatus('suspended');

  await test('open streams end, and say nothing more', async () => {
    const said = streams.map((s) => s.text.length);
    for (const s of streams) await waitFor(() => s.ended, { what: `${s.url} to end`, timeoutMs: 5000 });
    streams.forEach((s, i) => assert.ok(!s.text.slice(said[i]).includes('removed'), `${s.url} says it was taken off: ${s.text.slice(said[i])}`));
  });
  await test('its calls end and every token for them is revoked; no other environment\'s', async () => {
    await waitFor(() => !calls.includes('acme.aside-abcd1234'), { what: 'the calls to end' });
    assert.deepEqual(calls, [`acme.${space}`, 'beta.lobby', `acme-two.${space}`], 'the one that would not end holds no other up');
    assert.deepEqual(asked.filter(([, , who]) => who), [`acme.${space}`, 'acme.aside-abcd1234'].flatMap((r) => [['RemoveParticipant', r, 'ann', true], ['RemoveParticipant', r, 'obs', true]]));
  });
  await test('every way in is the one notice', async () => {
    for (const [what, method, url, o] of ways) {
      const r = await ask('acme', method, url, o);
      assert.equal(r.status, 503, `${what}: ${r.status}`);
      assert.equal(r.cookie, '', `${what} sets no cookie`);
      if (o.accept === 'text/html') assert.match(r.text, /<h1>This environment is suspended<\/h1><p class="hint">No one can open it for now\. Nothing has been deleted\.<\/p>/, what);
      else assert.deepEqual(r.json, SAID, what);
    }
  });
  await test('every route of the server is refused; the notice\'s own files are not', async () => {
    // Answered ahead of the door on every host, with nothing of an environment in the answer; and the files the notice needs.
    const open_ = new Set(['GET /design-system/module-sources.js', 'POST /api/page-report', 'GET /theme.css', 'GET /img/site/icon', 'GET /favicon.ico']);
    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'route-table.json'), 'utf8')).rows.filter((r) => r.kind === 'route');
    assert.ok(rows.length > 300, `${rows.length} routes`);
    for (const r of rows) {
      const method = r.method === '_all' ? 'POST' : r.method;
      if (typeof r.path !== 'string' || open_.has(`${method} ${r.path}`)) continue;
      const url = r.path.replace(/\/?\{[^}]*\}/g, '').replace(/[:*][A-Za-z_]+/g, 'x') || '/';
      const got = await ask('acme', method, url, { cookie: owner });
      assert.equal(got.status, 503, `${method} ${r.path}: ${got.status}`);
      if (method !== 'HEAD') assert.deepEqual(got.json, SAID, `${method} ${r.path}`);
    }
    for (const url of ['/theme.css', '/style.css', '/sdk/system.css', '/theme-head.js', '/suspended.js', '/img/site/icon', '/favicon.ico', '/fonts/fraunces/latin.woff2']) assert.equal((await ask('acme', 'GET', url)).status, 200, url);
    for (const url of ['/brand.js', '/space.html', '/sdk/host.js', '/fonts/../space.html', '/fonts/%2e%2e/space.woff2', '/fonts/figtree/OFL.txt', '/STYLE.CSS/../space.html']) assert.equal((await ask('acme', 'GET', url, { cookie: owner })).status, 503, url);
  });
  await test('the console still manages it, and no other environment notices', async () => {
    const listed = (await ok('admin', 'GET', '/api/host/environments', { cookie: host })).json.environments.find((e) => e.slug === 'acme');
    assert.equal(listed.status, 'suspended');
    assert.equal((await ok('admin', 'PATCH', '/api/host/environments/acme', { cookie: host, body: { name: 'Acme Works' } })).json.environment.status, 'suspended', 'another change leaves it suspended');
    assert.equal((await ask('beta', 'GET', '/api/spaces', { cookie: beta })).status, 200);
    assert.equal(elsewhere.ended, false);
  });
  await test('a schedule due meanwhile waits', async () => {
    await new Promise((r) => setTimeout(r, Math.max(0, suspendedAt + 12000 - Date.now()))); // past a tick of ten seconds
    assert.ok(schedules(), 'the schedule is still there');
  });
  await test('nothing is removed', async () => {
    const now = new Set(filesOf());
    assert.deepEqual(held.filter((f) => !now.has(f) && !f.endsWith('.tmp')), []);
  });

  await test('a conversation outlives its wait while suspended, and what it held', async () => {
    const other = (await ok('beta', 'POST', '/api/spaces', { cookie: beta, body: { name: 'Two' } })).json.space.id;
    await new Promise((r) => setTimeout(r, Math.max(0, suspendedAt + ENDS_MS + 4000 - Date.now()))); // longer than one that is open would last
    await ok('beta', 'POST', `/api/spaces/${other}/chat/pictures?file=b.png`, { cookie: beta, png: PNG }); // drops every picture past its time
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).asides.some((a) => a.id === talk.id), 'its record is there');
  });

  await setStatus('active');
  const resumedAt = Date.now();
  await test('Resume: the conversation, its message and its picture are there, and its wait starts again', async () => {
    const there = async (when) => {
      const chat = await chatOf(talk.id);
      assert.equal(chat.status, 200, `${when}: ${chat.text}`);
      assert.ok(chat.text.includes('KEEP-THIS'), when);
    };
    assert.equal((await ask('acme', 'GET', talk.picture, { cookie: bob.cookie })).status, 200, 'the picture');
    await there('at once');
    await new Promise((r) => setTimeout(r, 1800)); // past a sweep or two, within the wait
    await there('after a sweep');
    await waitFor(async () => (await chatOf(talk.id)).status === 404, { what: 'it to end, nobody having come back' });
    assert.ok(Date.now() - resumedAt >= 3000, 'not before its wait');
  });
  await test('Resume: every way in answers as before, with the same session, links and tokens', async () => {
    for (const [i, [what, method, url, o]] of ways.entries()) assert.equal((await ask('acme', method, url, o)).status, before[i], what);
    const s = await stream('acme', `/api/live?space=${space}`, owner);
    await waitFor(() => s.text.includes('"ready"'), { what: 'a live stream after Resume' });
    await waitFor(async () => (await on('GET', '/api/notifications')).json.notifications.some((x) => x.title === 'DUE-MEANWHILE'), { what: 'the schedule to fire after Resume' });
  });

  await test('the registry: a payment event never lifts a suspension, and a payment that is due stays due', () => {
    const r = new HostRegistry(fs.mkdtempSync(path.join(dataDir, 'registry-')));
    r.addEnvironment({ slug: 'one', name: 'One' });
    r.updateEnvironment('one', { status: 'suspended' });
    assert.equal(r.applyBillingEvent('one', 'free', 'paid').status, 'suspended');
    const late = r.applyBillingEvent('one', 'free', 'lapsed');
    assert.equal(late.status, 'suspended');
    assert.ok(late.pastDueSince);
    r.degradeStalePastDue(-1);
    assert.equal(r.findEnvironment('one').status, 'suspended', 'nor does the grace running out');
    const back = r.updateEnvironment('one', { status: 'active' });
    assert.deepEqual([back.status, back.pastDueSince], ['pastDue', late.pastDueSince], 'Resume goes back to past due, the clock kept');
    r.updateEnvironment('one', { status: 'suspended' });
    r.applyBillingEvent('one', 'free', 'paid');
    assert.equal(r.updateEnvironment('one', { status: 'active' }).status, 'active', 'paid meanwhile: active');
  });
} catch (err) {
  failed += 1;
  console.error(`${err.stack || err}\n${out.slice(-2000)}`);
} finally {
  for (const s of open) s.close();
  await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  standIn.closeAllConnections();
  standIn.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
if (failed) { console.error(`check-environment-suspended: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-environment-suspended: OK (${n} groups)`);
