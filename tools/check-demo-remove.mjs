#!/usr/bin/env node
/*
 * check-demo-remove.mjs -- Remove demo and Reset demo in the host console (#1821):
 *   DELETE /api/host/environments/:slug/demo         { demo } in the body or ?demo=
 *   POST   /api/host/environments/:slug/demo/reset   { demo, modules }
 *   GET    /api/host/demos?environment=<slug>        each demo's `present`
 * Boots a throwaway hosted server (BASE_DOMAIN=localhost) and asserts: anonymous and an environment's owner are refused, and a
 * cross-site request; an unknown environment is 404, a suspended one 409, a demo that is not there 404, each with a sentence.
 * Remove takes only the marked space and the demo people no other space uses: a real space, its data, a real account, the
 * owner, an account named like the host admin and another demo (its space, its chat and the cast it shares) are left alone; a
 * demo person in a real space or ticked as a real space's moderator is kept and named; a space with the demo's name but no
 * marker refuses the whole removal and nothing changes. The host-demo stand-in goes with the last demo. Reset builds the demo
 * again with a new space, the dates from today and new one-time passwords (the old ones no longer sign in). No LiveKit, no
 * browser.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = { login: 'boss', password: 'check-demo-remove-1' };
const OWNER_PASSWORD = 'owner-password-1234';
const travel = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'demo', 'travel.json'), 'utf8'));
const gamesName = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'demo', 'games.json'), 'utf8')).name;
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-demo-remove-'));
let log = '';
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), DATA_DIR: dataDir, BASE_DOMAIN: 'localhost', ADMIN_LOGIN: HOST.login, ADMIN_PASSWORD: HOST.password, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
});
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
let ip = 0;
const call = (method, host, urlPath, body, headers = {}) => new Promise((resolve, reject) => {
  const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  ip += 1;
  const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { host: `${host}.localhost:${port}`, accept: 'application/json', 'x-forwarded-for': `198.51.100.${ip}`, ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}), ...headers } }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (d) => { text += d; });
    res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, json, text, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') }); });
  });
  req.on('error', reject);
  if (payload) req.write(payload);
  req.end();
});
const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
const dayPlus = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let failed = 0;
try {
  for (let i = 0; i < 100; i += 1) {
    if (/listening on/.test(log)) break;
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const login = await call('POST', 'admin', '/api/host/login', HOST);
  assert.equal(login.status, 200, login.text);
  const admin = { cookie: login.cookie };
  for (const slug of ['alpha', 'beta', 'gamma', 'delta']) {
    const made = await call('POST', 'admin', '/api/host/environments', { slug, name: slug, template: 'travel', owner: { login: `own${slug}`, displayName: slug, password: OWNER_PASSWORD } }, admin);
    assert.equal(made.status, 201, made.text);
  }
  const ownerOf = async (slug) => {
    const r = await call('POST', slug, '/api/login', { login: `own${slug}`, password: OWNER_PASSWORD });
    assert.equal(r.status, 200, r.text);
    return { cookie: r.cookie };
  };
  const url = (slug) => `/api/host/environments/${slug}/demo`;
  const spacesOf = async (slug) => (await call('GET', slug, '/api/spaces', undefined, await ownerOf(slug))).json.spaces;
  const loginsOf = async (slug) => (await call('GET', slug, '/api/users', undefined, await ownerOf(slug))).json.users.map((u) => u.login).sort();
  const present = async (slug) => Object.fromEntries((await call('GET', 'admin', `/api/host/demos?environment=${slug}`, undefined, admin)).json.demos.map((d) => [d.id, d.present]));

  // --- who may ask, and the refusals before anything is read ---
  for (const [method, p] of [['DELETE', url('alpha')], ['POST', `${url('alpha')}/reset`]]) {
    assert.equal((await call(method, 'admin', p, { demo: 'travel' })).status, 401, `anonymous ${method} ${p}`);
    assert.equal((await call(method, 'admin', p, { demo: 'travel' }, await ownerOf('alpha'))).status, 401, `an owner ${method} ${p}`);
    assert.equal((await call(method, 'admin', p, { demo: 'travel' }, { ...admin, 'sec-fetch-site': 'cross-site' })).status, 403, `cross-site ${method} ${p}`);
    assert.equal((await call(method, 'admin', p.replace('alpha', 'nope'), { demo: 'travel' }, admin)).status, 404, `unknown environment ${method}`);
  }
  const notThere = await call('DELETE', 'admin', url('alpha'), { demo: 'travel' }, admin);
  assert.equal(notThere.status, 404);
  assert.equal(notThere.json.error, 'The Travel demo is not in this environment, so there is nothing to remove.');
  const notThereReset = await call('POST', 'admin', `${url('alpha')}/reset`, { demo: 'travel' }, admin);
  assert.equal(notThereReset.status, 404);
  assert.equal(notThereReset.json.error, 'The Travel demo is not in this environment, so there is nothing to reset. Add it instead.');
  const nope = await call('DELETE', 'admin', url('alpha'), { demo: 'nope' }, admin);
  assert.equal(nope.status, 400);
  assert.equal(nope.json.error, 'There is no demo called nope.');
  assert.deepEqual(await present('alpha'), { games: false, learning: false, mentoring: false, project: false, school: false, social: false, travel: false });

  // --- alpha: a real space, real accounts, and two demos side by side; remove one, then the other ---
  const alphaOwner = await ownerOf('alpha');
  const realfan = (await call('POST', 'alpha', '/api/users', { login: 'realfan', displayName: 'Real Fan', role: 'member', password: OWNER_PASSWORD }, alphaOwner)).json.user;
  assert.ok(realfan && realfan.key, 'a real member');
  assert.ok((await call('POST', 'alpha', '/api/users', { login: HOST.login, displayName: 'Real boss', role: 'member', password: OWNER_PASSWORD }, alphaOwner)).status < 300, 'an account named like the host admin');
  const realSpace = (await call('POST', 'alpha', '/api/spaces', { name: 'Real trip', description: 'Ours.', members: [realfan.key] }, alphaOwner)).json.space;
  assert.ok(realSpace && realSpace.id, 'a real space');
  assert.equal((await call('POST', 'alpha', `/api/spaces/${realSpace.id}/chat`, { text: 'A real message.' }, alphaOwner)).status < 300, true, 'with a message');
  const addTravel = await call('POST', 'admin', url('alpha'), { demo: 'travel' }, admin);
  assert.equal(addTravel.status, 200, addTravel.text);
  const addGames = await call('POST', 'admin', url('alpha'), { demo: 'games' }, admin);
  assert.equal(addGames.status, 200, addGames.text);
  const p1 = await present('alpha');
  assert.ok(p1.travel === true && p1.games === true && p1.project === false, JSON.stringify(p1));
  const gamesChatBefore = (await call('GET', 'alpha', `/api/spaces/${addGames.json.space.id}/chat`, undefined, alphaOwner)).json.messages.length;
  const again = await call('POST', 'admin', url('alpha'), { demo: 'travel' }, admin);
  assert.equal(again.status, 409);
  assert.equal(again.json.error, 'The Travel demo is already there. Reset it, or remove it and add it again.');

  const gone = await call('DELETE', 'admin', url('alpha'), { demo: 'travel' }, admin);
  assert.equal(gone.status, 200, gone.text);
  assert.equal(gone.json.removed, true);
  assert.deepEqual(gone.json.spaces.map((s) => s.name), [travel.name]);
  // The travel demo's cast is mia, lee and sam; mia and lee are also in the games demo, so only sam goes.
  assert.deepEqual(gone.json.people.map((p) => p.login), ['sam'], JSON.stringify(gone.json));
  assert.deepEqual(gone.json.kept.map((k) => k.login).sort(), ['lee', 'mia']);
  assert.ok(gone.json.kept.every((k) => k.why === `The demo person "${k.login}" is in "${gamesName}", another demo, so they were left alone.`), JSON.stringify(gone.json.kept));
  let names = (await spacesOf('alpha')).map((s) => s.name);
  assert.ok(!names.includes(travel.name) && names.includes(gamesName) && names.includes('Real trip'), `only the travel demo went: ${names}`);
  assert.equal((await call('GET', 'alpha', `/api/spaces/${addGames.json.space.id}/chat`, undefined, alphaOwner)).json.messages.length, gamesChatBefore, 'the other demo\'s chat is untouched');
  assert.ok((await call('GET', 'alpha', `/api/spaces/${realSpace.id}/chat`, undefined, alphaOwner)).json.messages.some((m) => m.text === 'A real message.'), 'the real space\'s chat is untouched');
  let logins = await loginsOf('alpha');
  for (const l of ['boss', 'host-demo', 'lee', 'mia', 'omar', 'ownalpha', 'realfan', 'rosa']) assert.ok(logins.includes(l), `${l} stays (${logins})`);
  assert.ok(!logins.includes('sam'), 'sam went');
  assert.equal((await call('POST', 'alpha', '/api/login', { login: 'realfan', password: OWNER_PASSWORD })).status, 200, 'the real member still signs in');
  assert.equal((await present('alpha')).travel, false, 'present follows');

  const gone2 = await call('DELETE', 'admin', `${url('alpha')}?demo=games`, undefined, admin);
  assert.equal(gone2.status, 200, gone2.text);
  assert.deepEqual(gone2.json.people.map((p) => p.login).sort(), ['lee', 'mia', 'omar', 'rosa']);
  assert.deepEqual(gone2.json.kept, []);
  names = (await spacesOf('alpha')).map((s) => s.name);
  assert.deepEqual(names.filter((n) => n !== 'Lobby').sort(), ['Real trip'], `only the real space is left: ${names}`);
  logins = await loginsOf('alpha');
  assert.deepEqual(logins, ['boss', 'ownalpha', 'realfan'], 'the stand-in went with the last demo; every real account stays');
  assert.equal((await call('POST', 'admin', '/api/host/login', HOST)).status, 200, 'the host admin still signs in to the console');

  // --- beta: the fences. A demo person in a real space, one ticked as a real space's moderator, and a same-named space ---
  const betaOwner = await ownerOf('beta');
  const addB = await call('POST', 'admin', url('beta'), { demo: 'travel' }, admin);
  assert.equal(addB.status, 200, addB.text);
  const keyOf = Object.fromEntries(addB.json.people.map((p) => [p.login, p.key]));
  const realB = (await call('POST', 'beta', '/api/spaces', { name: 'Real B', description: 'Ours.', members: [keyOf.sam, keyOf.lee] }, betaOwner)).json.space;
  assert.ok(realB && realB.id, realB);
  assert.equal((await call('PATCH', 'beta', `/api/users/${keyOf.lee}/spaces/${realB.id}`, { permissions: { moderator: true } }, betaOwner)).status, 200, 'lee is a real space\'s moderator');
  const clash = (await call('POST', 'beta', '/api/spaces', { name: travel.name, description: 'Mine, not a demo.' }, betaOwner)).json.space;
  const refused = await call('DELETE', 'admin', url('beta'), { demo: 'travel' }, admin);
  assert.equal(refused.status, 409, refused.text);
  assert.equal(refused.json.error, `A trip called "${travel.name}" exists but is not the demo (its description lacks the marker), so it is left alone.`);
  assert.equal((await spacesOf('beta')).filter((s) => s.name === travel.name).length, 2, 'nothing was removed');
  const betaLogins = await loginsOf('beta');
  assert.ok(['lee', 'mia', 'sam'].every((l) => betaLogins.includes(l)), `nor any person (${betaLogins})`);
  assert.equal((await call('DELETE', 'beta', `/api/spaces/${clash.id}`, undefined, betaOwner)).status, 200);
  const goneB = await call('DELETE', 'admin', url('beta'), { demo: 'travel' }, admin);
  assert.equal(goneB.status, 200, goneB.text);
  assert.deepEqual(goneB.json.people.map((p) => p.login), ['mia']);
  const why = Object.fromEntries(goneB.json.kept.map((k) => [k.login, k.why]));
  assert.equal(why.lee, 'The demo person "lee" is a moderator of "Real B", a real trip, so they were left alone.');
  assert.equal(why.sam, 'The demo person "sam" is in "Real B", a real trip, so they were left alone.');
  assert.ok((await spacesOf('beta')).some((s) => s.name === 'Real B'), 'the real space stays');
  // Only an unmarked space with the demo's name: the demo is not there.
  assert.ok((await call('POST', 'beta', '/api/spaces', { name: travel.name, description: 'Mine again.' }, betaOwner)).status < 300);
  const onlyPlain = await call('DELETE', 'admin', url('beta'), { demo: 'travel' }, admin);
  assert.equal(onlyPlain.status, 404, onlyPlain.text);
  assert.equal((await spacesOf('beta')).filter((s) => s.name === travel.name).length, 1, 'and it is left alone');

  // --- gamma: reset gives a new space, dates from today and new passwords ---
  const addG = await call('POST', 'admin', url('gamma'), { demo: 'travel' }, admin);
  assert.equal(addG.status, 200, addG.text);
  // Open the demo to guests and let others ask, as a host does before the nightly reset; the reset keeps both.
  assert.equal((await call('PATCH', 'gamma', `/api/spaces/${addG.json.space.id}`, { entry: 'guests', requestAccess: true }, await ownerOf('gamma'))).status, 200);
  const reset = await call('POST', 'admin', `${url('gamma')}/reset`, { demo: 'travel', modules: [] }, admin);
  assert.equal(reset.status, 200, reset.text);
  assert.equal(reset.json.reset, true);
  assert.equal(reset.json.demo, true);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(reset.json.start, dayPlus(today, travel.anchor), 'the story starts from today');
  assert.notEqual(reset.json.space.id, addG.json.space.id, 'a new space');
  const kept = (await call('GET', 'gamma', `/api/spaces/${reset.json.space.id}`, undefined, await ownerOf('gamma'))).json.space;
  assert.equal(kept.entry, 'guests', 'the reset keeps Visiting guests');
  assert.equal(kept.requestAccess, true, 'and Request access');
  assert.ok(!(reset.json.skipped || []).some((x) => x.module === 'guests'), 'with nothing said to be lost');
  const gammaSpaces = await spacesOf('gamma');
  assert.equal(gammaSpaces.filter((s) => s.name === travel.name).length, 1, 'the old one is gone');
  assert.ok(!gammaSpaces.some((s) => s.id === addG.json.space.id), 'by its id too');
  for (const p of addG.json.people) {
    const fresh = reset.json.people.find((x) => x.login === p.login);
    assert.ok(fresh && fresh.password && fresh.password !== p.password, `${p.login} has a new password`);
    assert.notEqual((await call('POST', 'gamma', '/api/login', { login: p.login, password: p.password })).status, 200, `${p.login}'s old password no longer signs in`);
    assert.equal((await call('POST', 'gamma', '/api/login', { login: p.login, password: fresh.password })).status, 200, `${p.login}'s new one does`);
  }
  const badTick = await call('POST', 'admin', `${url('gamma')}/reset`, { demo: 'travel', modules: ['chat'] }, admin);
  assert.equal(badTick.status, 400);
  assert.equal(badTick.json.error, 'Chat is always on, so it is not turned on here.');

  // --- delta: suspended ---
  assert.equal((await call('POST', 'admin', url('delta'), { demo: 'travel' }, admin)).status, 200);
  assert.equal((await call('PATCH', 'admin', '/api/host/environments/delta', { status: 'suspended' }, admin)).status, 200);
  const susRemove = await call('DELETE', 'admin', url('delta'), { demo: 'travel' }, admin);
  assert.equal(susRemove.status, 409);
  assert.equal(susRemove.json.error, 'This environment is suspended. Turn it on first, then remove the demo.');
  const susReset = await call('POST', 'admin', `${url('delta')}/reset`, { demo: 'travel' }, admin);
  assert.equal(susReset.status, 409);
  assert.equal(susReset.json.error, 'This environment is suspended. Turn it on first, then reset the demo.');

  await stop();
  const keep = [...addTravel.json.people, ...addGames.json.people, ...addB.json.people, ...addG.json.people, ...reset.json.people].map((p) => p.password);
  for (const pw of keep) assert.ok(!log.includes(pw), 'a demo password is in the log');
  console.log('check-demo-remove: ok');
} catch (err) {
  failed = 1;
  console.error(`check-demo-remove: ${err.stack || err.message}`);
} finally {
  await stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(failed);
