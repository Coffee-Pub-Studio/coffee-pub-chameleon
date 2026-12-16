#!/usr/bin/env node
/*
 * check-agent-actions-bell.mjs -- the bell line when agents gain actions in a module
 * (documentation/plans/plan-agent-documents-whiteboard.md, "The contract", 5; the rule is planAgentActions in
 * server/module-notices.js, the sending is announceAgentActions in server/index.js).
 *
 * The rule on its own:
 *   - the first look records every module and tells nothing; a later version with an action an agent may ask for that the
 *     version looked at before did not have is told once, naming the added actions, only while `row` is true;
 *   - the same version, an older one (a rollback) and a newer one with the same actions are not told; a version that adds
 *     one more is told for that one;
 *   - a module that is not on is not looked at, and the record moves even when nobody is told.
 * Live, on a throwaway server (AGENT_TOKENS on), with Polls uploaded in versions of its own:
 *   - a version with no agent action, then one with two (Agents on, the Agent column's write row ticked at its member
 *     default): the admin and an owner get exactly one notice each, with the module's name, the host's own name and icon,
 *     an address that opens Manage at Roles; a member gets none and no agent is written one;
 *   - the same version again, a newer version with the same actions and a restart add nothing;
 *   - a version that adds an action is told again, once;
 *   - Agents off: no notice for a version that adds an action, and the notices already there leave the bell; with Agents on
 *     again the earlier ones return and the silent version is not among them;
 *   - the Agent column's row unticked: no notice, and the earlier ones leave the bell until it is ticked again;
 *   - a module turned off is not told; turned on, it is told (what it gained while off).
 * No network beyond localhost, no LiveKit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { planAgentActions, agentActionNames, agentNoticeText } = require('../server/module-notices.js');
const { compareVersions } = require('../server/modules.js');
const { agentMayAsk, isDeleteAction } = require('../server/agent-routes.js');
const { buildModule } = require('../server/module-build.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- the rule on its own -------------------------------------------------------------------------------------------
const mod = (version, actions, extra = {}) => ({ id: 'docs', name: 'Documents', version, actions, row: true, ...extra });
const look = (mods, record) => planAgentActions({ mods, record, compare: compareVersions });

await test('rule: the first look records every module and tells nothing', () => {
  const out = look([mod('1.0.0', ['makeDoc'])], undefined);
  assert.deepEqual(out.notices, []);
  assert.deepEqual(out.record, { docs: { version: '1.0.0', actions: ['makeDoc'] } });
});
await test('rule: a version with an action the last one did not have is told once, naming what was added', () => {
  const first = look([mod('1.0.0', ['makeDoc'])], undefined).record;
  const out = look([mod('1.1.0', ['makeDoc', 'editDoc', 'moveDoc'])], first);
  assert.equal(out.notices.length, 1);
  assert.deepEqual([out.notices[0].kind, out.notices[0].id, out.notices[0].version, out.notices[0].actions], ['agents', 'docs', '1.1.0', ['editDoc', 'moveDoc']]);
  assert.deepEqual(look([mod('1.1.0', ['makeDoc', 'editDoc', 'moveDoc'])], out.record).notices, [], 'the same version is not told again');
});
await test('rule: a module that was not there before is told with every action it offers', () => {
  const out = look([mod('1.0.0', ['a', 'b'])], {});
  assert.deepEqual(out.notices.map((x) => x.actions), [['a', 'b']]);
});
await test('rule: nothing added, nothing told; a newer version with the same actions says nothing', () => {
  const first = look([mod('1.0.0', ['a'])], undefined).record;
  assert.deepEqual(look([mod('1.0.1', ['a'])], first).notices, []);
  assert.deepEqual(look([mod('1.0.1', [])], first).notices, []);
});
await test('rule: an older version (a rollback) says nothing and does not move the record back', () => {
  const first = look([mod('1.1.0', ['a'])], undefined).record;
  const out = look([mod('1.0.0', ['a', 'b'])], first);
  assert.deepEqual(out.notices, []);
  assert.equal(out.record.docs.version, '1.1.0');
});
await test('rule: with Agents off or the row unticked nobody is told, and the record still moves', () => {
  const first = look([mod('1.0.0', ['a'])], undefined).record;
  const out = look([mod('1.1.0', ['a', 'b'], { row: false })], first);
  assert.deepEqual(out.notices, []);
  assert.deepEqual(out.record.docs, { version: '1.1.0', actions: ['a', 'b'] });
  assert.deepEqual(look([mod('1.1.0', ['a', 'b'])], out.record).notices, [], 'ticking the row later is not news');
});
await test('rule: a module that is not on is not looked at, so turning it on tells what it gained', () => {
  const first = look([mod('1.0.0', ['a'])], undefined).record;
  const away = look([], first);
  assert.deepEqual(away.record, first);
  assert.equal(look([mod('2.0.0', ['a', 'b'])], away.record).notices.length, 1);
});
await test('rule: the actions an agent may ask for are the writes it can reach and the deletes', () => {
  const manifest = { actions: { provides: [
    { name: 'w', effect: 'write' }, { name: 'view', effect: 'write', local: true }, { name: 'mine', effect: 'write', askerOnly: true },
    { name: 'hidden', effect: 'write', ai: false }, { name: 'read', effect: 'read' }, { name: 'kill', effect: 'delete' },
  ] } };
  assert.deepEqual(agentActionNames(manifest, { mayAsk: agentMayAsk, isDelete: isDeleteAction }), ['kill', 'w']);
});
await test('rule: the words are plain, name the module and the Agent column, and fit the bell', () => {
  const text = agentNoticeText({}, 'Documents', 'trips');
  assert.equal(text.title, 'Agents can now use new actions in Documents');
  assert.equal(text.body, 'Agents can now change Documents in the trips they are in. To stop it, untick Documents in the Agent column on the Roles tab.');
  assert.ok(text.title.length <= 100 && text.body.length <= 400);
});

// --- a real server -------------------------------------------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-actions-bell-'));
async function startServer(dataDir) {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return { port, output: () => out, stop: () => new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) };
}
function call(server, method, urlPath, { body, cookie, zip } = {}) {
  const payload = zip || (body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const headers = { host: `localhost:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = zip ? 'application/zip' : 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const login = async (server, who, password) => {
  const r = await call(server, 'POST', '/api/login', { body: { login: who, password } });
  assert.equal(r.status, 200, `${who} signs in: ${r.text}`);
  return cookieOf(r);
};
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
const pause = () => new Promise((r) => setTimeout(r, 300));
const settled = async (dir) => {
  for (let i = 0; i < 100; i += 1) {
    if (fs.existsSync(path.join(dir, 'modules', 'announced.json'))) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the record of announced modules was never written');
};

// Polls, uploaded as a module of its own (no server library, as tools/check-agent-asker.mjs does for the Planner), in a
// version that offers only the given actions. Of its own, an agent may ask for createPoll, updatePoll and deletePoll (an ask
// to delete); `draftPoll` and `addPoll` are local, so they never count.
const CU = ['createPoll', 'updatePoll'];
const CUD = ['createPoll', 'updatePoll', 'deletePoll'];
const pollsUpload = (version, names) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'polls-'));
  fs.cpSync(path.join(ROOT, 'modules', 'polls'), dir, { recursive: true });
  fs.rmSync(path.join(dir, 'test'), { recursive: true, force: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
  delete manifest.actions.server;
  manifest.actions.provides = manifest.actions.provides.filter((a) => a.local === true || names.includes(a.name));
  manifest.version = version;
  fs.writeFileSync(path.join(dir, 'module.json'), JSON.stringify(manifest, null, 2));
  return buildModule(dir).zip;
};
const agentNotices = (res) => (res.json?.notifications || []).filter((x) => x.module === '$modules' && x.about?.kind === 'agents');

const dir = path.join(tmp, 'data');
let server;
try {
  let admin; let olga; let maria;
  const upload = async (version, names) => ok(await call(server, 'POST', '/api/modules', { cookie: admin, zip: pollsUpload(version, names) }), `polls ${version} uploads`, 201);
  const bellOf = (cookie) => call(server, 'GET', '/api/notifications', { cookie });
  // The versions the bell holds an agent-actions notice for, oldest first.
  const versions = async (cookie) => agentNotices(await bellOf(cookie)).map((x) => x.about.version).sort(compareVersions);

  await test('live: an owner, a member and an agent; Polls on in a version with no agent action tells nobody', async () => {
    server = await startServer(dir);
    await settled(dir);
    admin = await login(server, 'admin', 'testpass1234');
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
    ok(await call(server, 'POST', '/api/users', { cookie: admin, body: { login: 'olga', displayName: 'Olga', role: 'owner', password: 'olga-password-1' } }), 'an owner', 201);
    ok(await call(server, 'POST', '/api/users', { cookie: admin, body: { login: 'maria', displayName: 'Maria', role: 'member', password: 'maria-password-1' } }), 'a member', 201);
    ok(await call(server, 'POST', '/api/users', { cookie: admin, body: { agent: true } }), 'an agent', 201);
    olga = await login(server, 'olga', 'olga-password-1');
    maria = await login(server, 'maria', 'maria-password-1');
    await upload('0.0.1', []);
    ok(await call(server, 'PATCH', '/api/modules/polls', { cookie: admin, body: { enabled: true } }), 'Polls on');
    await pause();
    const roles = (await call(server, 'GET', '/api/roles', { cookie: admin })).json;
    assert.equal(roles.roles.agent['module.polls.vote'], true, 'the Agent column has the write row ticked at its member default');
    assert.deepEqual(await versions(admin), []);
  });

  await test('live: a version that adds agent actions gives the admin and an owner one notice each, a member and an agent none', async () => {
    await upload('0.0.2', CU);
    await pause();
    for (const [who, cookie] of [['admin', admin], ['olga', olga]]) {
      const list = await bellOf(cookie);
      const notes = agentNotices(list);
      assert.equal(notes.length, 1, `${who} has one`);
      const [note] = notes;
      assert.equal(note.title, 'Agents can now use new actions in Polls');
      assert.equal(note.body, 'Agents can now change Polls in the spaces they are in. To stop it, untick Polls in the Agent column on the Roles tab.');
      assert.equal(note.href, '/admin#roles');
      assert.equal(note.moduleName, 'Modules');
      assert.equal(note.icon, 'puzzle-piece');
      assert.equal(note.read, false);
      assert.deepEqual([note.about.id, note.about.version, note.about.actions], ['polls', '0.0.2', CU]);
      // The start already told of every bundled module not installed ("X is available"): plainData's environment is not fresh
      // (it has an app.json), so those lines are in the bell too and count as unread. This notice is one unread of them.
      assert.equal(notes.filter((x) => !x.read).length, 1, `${who}: one unread agent-actions notice`);
      assert.equal(list.json.unread, list.json.notifications.filter((x) => !x.read).length, `${who}: the unread count is the unread lines`);
    }
    assert.deepEqual((await bellOf(maria)).json.notifications, [], 'a member sees none');
    // The stored notices belong to the admin and the owner only (the agent and the member hold none).
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'modules', 'notifications.json'), 'utf8'));
    const holders = Object.entries(stored).filter(([, list]) => list.some((x) => x.about?.kind === 'agents'));
    assert.equal(holders.length, 2, `two people hold it: ${holders.map(([key]) => key)}`);
    assert.ok(holders.every(([, list]) => list.filter((x) => x.about?.kind === 'agents').length === 1));
  });

  await test('live: the same version again, a newer one with the same actions and a restart add nothing', async () => {
    await call(server, 'POST', '/api/modules', { cookie: admin, zip: pollsUpload('0.0.2', CU) }); // refused or kept: either way no second
    await upload('0.0.3', CU);
    await pause();
    assert.deepEqual(await versions(admin), ['0.0.2']);
    await server.stop();
    server = await startServer(dir);
    await settled(dir);
    await pause();
    admin = await login(server, 'admin', 'testpass1234');
    olga = await login(server, 'olga', 'olga-password-1');
    maria = await login(server, 'maria', 'maria-password-1');
    assert.deepEqual(await versions(admin), ['0.0.2'], 'a restart does not repeat it');
    assert.deepEqual(await versions(olga), ['0.0.2']);
  });

  await test('live: a version that adds one more action is told again, once, for that one', async () => {
    await upload('0.0.4', CUD);
    await pause();
    assert.deepEqual(await versions(admin), ['0.0.2', '0.0.4']);
    assert.deepEqual(agentNotices(await bellOf(admin)).find((x) => x.about.version === '0.0.4').about.actions, ['deletePoll']);
    assert.deepEqual(await versions(maria), []);
  });

  await test('live: Agents off tells nobody and clears the bell of them; back on, the earlier two return and the quiet versions are not told', async () => {
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: false } }), 'Agents off');
    assert.deepEqual(await versions(admin), [], 'with Agents off the notices no longer apply');
    await upload('0.0.5', ['createPoll']); // loses two actions
    await upload('0.0.6', CUD); // gains them back, while Agents is off
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
    await pause();
    assert.deepEqual(await versions(admin), ['0.0.2', '0.0.4'], 'none was made for 0.0.5 or 0.0.6');
  });

  await test('live: with the Agent column\'s write row unticked nobody is told, and the notices leave the bell until it is ticked', async () => {
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { 'module.polls.vote': false } }), 'row unticked');
    assert.deepEqual(await versions(admin), []);
    await upload('0.0.7', ['createPoll']);
    await upload('0.0.8', CUD);
    await pause();
    assert.deepEqual(await versions(admin), []);
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { 'module.polls.vote': true } }), 'row ticked');
    assert.deepEqual(await versions(admin), ['0.0.2', '0.0.4'], 'ticked again: the earlier two are back, none made for 0.0.7 or 0.0.8');
  });

  await test('live: a module turned off is not told; turned on, it is told what it gained, once', async () => {
    await upload('0.0.9', ['createPoll']); // on: recorded, nothing gained
    ok(await call(server, 'PATCH', '/api/modules/polls', { cookie: admin, body: { enabled: false } }), 'Polls off');
    await upload('0.1.0', CUD); // gained while off
    await pause();
    assert.deepEqual(await versions(admin), [], 'off: nothing in the bell');
    ok(await call(server, 'PATCH', '/api/modules/polls', { cookie: admin, body: { enabled: true } }), 'Polls on');
    await pause();
    assert.deepEqual(await versions(admin), ['0.0.2', '0.0.4', '0.1.0']);
    assert.deepEqual(agentNotices(await bellOf(admin)).find((x) => x.about.version === '0.1.0').about.actions, ['updatePoll', 'deletePoll'].sort());
    ok(await call(server, 'PATCH', '/api/modules/polls', { cookie: admin, body: { enabled: true } }), 'on again');
    await pause();
    assert.deepEqual(await versions(admin), ['0.0.2', '0.0.4', '0.1.0'], 'turning it on again adds nothing');
    assert.deepEqual(await versions(olga), ['0.0.2', '0.0.4', '0.1.0']);
  });
} finally {
  if (server) await server.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failed) {
  console.error(`${failed} of ${n + failed} agent actions bell checks failed`);
  process.exit(1);
}
console.log(`agent actions bell: ${n} checks passed`);
