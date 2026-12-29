#!/usr/bin/env node
/*
 * check-module-data.mjs -- how big one value of a module's data may be (server/module-data.js LIMITS; the body limit of
 * PUT /api/modules/:id/data/:key in server/index.js).
 *   - The store: a value of exactly 400 KB is kept and one byte more is a 413; the module's 5 MB in all still holds.
 *   - One write's 'change' event holds its value whatever its size; a Clear's Undo of one value over the batch size is a
 *     reload hint without it.
 *   - Live, on a throwaway server with a test module: 399 KB is saved and read back whole, 401 KB is refused with the
 *     store's sentence and changes nothing, a body past 450 KB is refused; signed out (401) and a member without the module's
 *     write permission (403) are refused before a large body is read; the 241st save of a minute is a 429 before it too;
 *     bad JSON is still 400; every other route still refuses a body over 64 KB, the module's own routes included.
 * No network beyond localhost, no LiveKit.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ModuleData, LIMITS } = require('../server/module-data.js');
const { MODULE_LIMITS } = require('../server/module-limits.js');
const { zipFiles } = require('../server/module-build.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-module-data-'));
const KB = 1024;
const text = (kb) => 'x'.repeat(kb * KB);

await test('the store: 400 KB a value, 5 MB a module', () => {
  assert.deepEqual(LIMITS, { valueBytes: 400 * KB, moduleBytes: 5 * KB * KB, batchBytes: 256 * KB });
  const d = new ModuleData(path.join(tmp, 'store'));
  const exact = 'x'.repeat(LIMITS.valueBytes - 2); // and its two quotes
  assert.equal(d.put('m', 'environment', 'a', exact).value, exact);
  assert.throws(() => d.put('m', 'environment', 'b', `${exact}x`), (e) => e.status === 413 && e.message === 'a value can be at most 400 KB');
  assert.equal(d.get('m', 'environment', 'b'), null);
  let kept = 1;
  assert.throws(() => { for (let i = 0; i < 20; i += 1) { d.put('m', i % 2 ? 'environment' : 'space:abcd1234', `c${i}`, exact); kept += 1; } }, (e) => e.status === 413 && /storage is full \(5 MB\)/.test(e.message));
  assert.equal(kept, 12, 'twelve of the largest values fill a module, all its places together');
});

await test('events: one write tells its value; the Undo of a large one is a reload hint', () => {
  const d = new ModuleData(path.join(tmp, 'events'));
  const one = [];
  const many = [];
  d.on('change', (c) => one.push(c));
  d.on('changes', (b) => many.push(b));
  d.put('m', 'environment', 'a', text(399));
  assert.equal(one[0].value.length, 399 * KB);
  d.restoreMany('m', 'environment', d.removeAll('m', 'environment'));
  assert.equal(many[1].reload, true);
  assert.ok(many[1].changes.length === 1 && !('value' in many[1].changes[0]));
});

// --- live ----------------------------------------------------------------------------------------------------------------
function startServer(dataDir) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TEMPLATE: 'project', PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', PRODUCT_NAME: 'Testname', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'admin-password-1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = (d) => {
      out += d;
      const m = /listening on :(\d+)/.exec(out);
      if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }) }); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
// `promise`: only the headers are sent, with a content length and never a byte of the body, so an answer shows that the
// server decided without reading it.
function call(server, method, urlPath, { body, raw, cookie, zip, promise } = {}) {
  const payload = zip || (raw !== undefined ? Buffer.from(raw) : body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const name = `127.0.0.1:${server.port}`;
  const headers = { host: name, accept: 'application/json', origin: `http://${name}` };
  if (payload || promise) { headers['content-type'] = zip ? 'application/zip' : 'application/json'; headers['content-length'] = promise || payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers, agent: false, timeout: 10000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const said = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(said); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text: said.slice(0, 300), headers: res.headers });
        if (promise) req.destroy();
      });
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 10 seconds')));
    req.on('error', reject);
    if (promise) return void req.flushHeaders();
    if (payload) req.write(payload);
    req.end();
  });
}
const page = Buffer.from('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
const MODULE = {
  id: 'bigdata', name: 'Bigdata', version: '1.0.0', scope: ['environment'], surfaces: { page: { entry: 'page.html' } },
  permissions: [
    { key: 'view', label: 'See them', default: { member: true, guest: false, moderator: true } },
    { key: 'edit', label: 'Write them', default: { member: false, guest: false, moderator: true } },
  ],
  access: { read: 'view', write: 'edit' },
};
const DATA = '/api/modules/bigdata/data';

let server = null;
try {
  plainData(path.join(tmp, 'live'));
  server = await startServer(path.join(tmp, 'live'));
  const login = async (who, password) => {
    const r = await call(server, 'POST', '/api/login', { body: { login: who, password } });
    assert.equal(r.status, 200, r.text);
    return [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  };
  const admin = await login('admin', 'admin-password-1');
  const up = await call(server, 'POST', '/api/modules', { cookie: admin, zip: zipFiles([['module.json', Buffer.from(JSON.stringify(MODULE))], ['page.html', page]]) });
  assert.equal(up.status, 201, up.text);
  if (up.json.module?.needsApproval) await call(server, 'POST', '/api/modules/bigdata/approve', { cookie: admin, body: {} });
  assert.equal((await call(server, 'PATCH', '/api/modules/bigdata', { cookie: admin, body: { enabled: true } })).status, 200);
  assert.equal((await call(server, 'POST', '/api/users', { cookie: admin, body: { login: 'mia', displayName: 'Mia', role: 'member', password: 'mia-password-1' } })).status, 201);
  const mia = await login('mia', 'mia-password-1');
  const put = (value, o = {}) => call(server, 'PUT', `${DATA}/big`, { cookie: admin, body: { value }, ...o });

  await test('live: 399 KB is saved and read back whole', async () => {
    const r = await put(text(399));
    assert.equal(r.status, 200, r.text);
    assert.equal((await call(server, 'GET', `${DATA}/big`, { cookie: admin })).json.item.value, text(399));
    assert.equal((await call(server, 'PUT', '/API/Modules/bigdata/Data/big/', { cookie: admin, body: { value: text(399) } })).status, 200, 'however the address is written');
  });
  await test('live: 401 KB and a body past 450 KB are refused, and change nothing', async () => {
    const over = await put(text(401));
    assert.deepEqual([over.status, over.json], [413, { error: 'a value can be at most 400 KB' }]);
    const huge = await put(text(460));
    assert.deepEqual([huge.status, huge.json], [413, { error: 'that request is over 450 KB' }]);
    assert.equal((await call(server, 'GET', `${DATA}/big`, { cookie: admin })).json.item.value.length, 399 * KB);
  });
  await test('live: bad JSON is a 400, no value a 400', async () => {
    assert.deepEqual([(await put(null, { raw: '{"value":' })).status, (await put(undefined)).status], [400, 400]);
  });
  await test('live: who may not write is refused before the body is read', async () => {
    const out = await call(server, 'PUT', `${DATA}/big`, { promise: 440 * KB });
    assert.equal(out.status, 401, out.text);
    const member = await call(server, 'PUT', `${DATA}/big`, { cookie: mia, promise: 440 * KB });
    assert.equal(member.status, 403, member.text);
  });
  await test('live: every other route still stops at 64 KB', async () => {
    const big = { name: text(70), value: text(70) };
    for (const [method, url] of [['POST', '/api/spaces'], ['PUT', '/api/modules/bigdata/settings'], ['POST', `${DATA}/restore`], ['POST', `${DATA}/big`], ['PATCH', `${DATA}/big`], ['DELETE', `${DATA}/big`], ['PUT', DATA], ['PUT', `${DATA}/big/more`], ['PATCH', '/api/modules/bigdata']]) {
      const r = await call(server, method, url, { cookie: admin, body: big });
      assert.deepEqual([r.status, r.json], [413, { error: 'that request is over 64 KB' }], `${method} ${url}`);
    }
  });
  await test('live: past the save limit the body is not read either', async () => {
    let r;
    for (let i = 0; i <= MODULE_LIMITS.write; i += 1) { r = await put(1); if (r.status !== 200) break; }
    assert.equal(r.status, 429, r.text);
    const held = await call(server, 'PUT', `${DATA}/big`, { cookie: admin, promise: 440 * KB });
    assert.equal(held.status, 429, held.text);
    assert.ok(Number(held.headers['retry-after']) > 0);
  });
} catch (err) {
  failed += 1;
  console.error(`FAIL live\n${err.stack || err}`);
} finally {
  if (server) await server.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-module-data: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-module-data: OK (${n} checks)`);
