#!/usr/bin/env node
/*
 * check-safe-serving.mjs -- what the server takes in, whom it asks and how it answers, on real servers:
 *   - every route that keeps a picture, and the chat's: what rides along in a photo is gone when it is read back, the turn is
 *     kept, the type is read from the bytes, and a file that is not a picture is refused and replaces nothing;
 *   - every kind of answer says nosniff, and every page in public/ has a content policy (its own tag, or its route's header);
 *     the popped-out window's is the space page's, whose call moves into it;
 *   - X-Forwarded-Host: with one of the host's own names in Host it changes no name; with any other it is read only when
 *     TRUST_PROXY_HOPS says there is a proxy; an install of one environment reads it as before, and not with TRUST_PROXY_HOPS=0;
 *   - a compressed body that can't be unpacked is a 400, not a fault of the server's;
 *   - a place search: a hosted install asks no inside address, an install of one environment may.
 * Not checked here: a real proxy, a real call, a real search service.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';
import { exifTiff, jpeg, plainPng, png, webp } from './lib/photo-makers.mjs';

const require = createRequire(import.meta.url);
const { readTiff } = require('../server/image-clean.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'example.test';
let n = 0;
const ok = (cond, what) => { assert.ok(cond, what); n += 1; };
const is = (got, want, what) => { assert.deepEqual(got, want, what); n += 1; };

async function withServer(env, fn) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-safe-serving-'));
  if (!env.BASE_DOMAIN) plainData(dataDir);
  let out = '';
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_LOGIN: 'admin', ADMIN_PASSWORD: 'testpass1234', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the server did not start in time:\n${out}`)), 25000);
      const look = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
      child.stdout.on('data', look);
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
    });
    // One request: { status, json, bytes, headers, cookie }. `host` is the Host header (and the origin of a write).
    const call = (method, url, { host = `127.0.0.1:${port}`, cookie, body, type, headers = {} } = {}) => new Promise((resolve, reject) => {
      const payload = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { host, ...(cookie ? { cookie } : {}), ...(payload ? { 'content-type': type || 'application/json', 'content-length': payload.length } : {}), ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          const bytes = Buffer.concat(chunks);
          let json = null;
          try { json = JSON.parse(bytes.toString('utf8')); } catch { /* not JSON */ }
          resolve({ status: res.statusCode, json, bytes, headers: res.headers, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') });
        });
      });
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
    await fn(call, port, dataDir);
  } finally {
    await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

// A stand-in for a search service, on this machine.
const asked = [];
const search = http.createServer((req, res) => {
  asked.push(req.url);
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ features: [{ geometry: { type: 'Point', coordinates: [-8, 37] }, properties: { name: 'Faro', osm_type: 'N', osm_id: 7 } }] }));
});
await new Promise((resolve) => search.listen(0, '127.0.0.1', resolve));
const searchAt = `http://127.0.0.1:${search.address().port}/api`;
async function mapsOn(call, o) {
  const made = await call('POST', '/api/modules/bundled/maps/install', o);
  assert.ok(made.status < 300 || /already installed/.test(made.bytes.toString()), `Maps installs: ${made.bytes}`);
  assert.equal((await call('PATCH', '/api/modules/maps', { ...o, body: { enabled: true } })).status, 200);
  const set = await call('PUT', '/api/modules/maps/settings/environment', { ...o, body: { values: { searchProvider: 'custom', search: searchAt } } });
  assert.equal(set.status, 200, set.bytes.toString());
}

try {
  await withServer({}, async (call, _port, dataDir) => {
    const cookie = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).cookie;
    const me = (await call('GET', '/api/me', { cookie })).json.key || (await call('GET', '/api/me', { cookie })).json.user?.key;
    ok(me, 'signed in');
    const space = (await call('POST', '/api/spaces', { cookie, body: { name: 'Camp' } })).json.space.id;

    // --- pictures
    const photos = [['image/jpeg', jpeg()], ['image/png', png(1, 1, exifTiff())], ['image/webp', webp(exifTiff())]];
    const clean = (bytes, what) => {
      const text = bytes.toString('latin1');
      for (const gone of ['Acme', '2026:09', 'secret comment', 'Photoshop', 'hidden', '<x']) ok(!text.includes(gone), `${what}: ${gone} is gone`);
      const at = bytes.indexOf(Buffer.from('MM\0*'));
      ok(at > 0, `${what}: the turn is kept`);
      is({ ...readTiff(bytes.subarray(at)) }, { orientation: 6 }, `${what}: and only the turn`);
    };
    // A picture for one space is read from the folder it is kept in.
    const kept = (slot) => { const dir = path.join(dataDir, 'images', me, 'spaces', space); return fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(`${slot}-`)))); };
    const places = [
      [`/api/me/images/profile`, `/img/${me}/profile`],
      [`/api/me/images/background`, `/img/${me}/background`],
      [`/api/me/spaces/${space}/images/player`, null, 'player'],
      [`/api/users/${me}/images/character`, `/img/${me}/character`],
      [`/api/users/${me}/spaces/${space}/images/talking`, null, 'talking'],
      [`/api/spaces/${space}/image`, `/img/space/${space}`],
      ['/api/settings/icon', '/img/site/icon'],
      ['/api/settings/background', '/img/site/background'],
      ['/api/settings/guest-images/player', '/img/guest/player'],
      ['/api/settings/default-images/player', '/img/default/player'],
    ];
    for (const [put, get, slot] of places) {
      for (const [type, bytes] of photos) {
        const r = await call('PUT', put, { cookie, body: bytes, type });
        is(r.status, 200, `${put} ${type}: ${r.bytes.toString().slice(0, 120)}`);
        if (!get) { clean(kept(slot), `${put} ${type}`); continue; }
        const back = await call('GET', get, { cookie });
        is([back.status, back.headers['content-type'], back.headers['x-content-type-options']], [200, type, 'nosniff'], `${get} ${type}`);
        clean(back.bytes, `${put} ${type}`);
      }
      // The type is the bytes' own, whatever was said; a page, a cut-off picture and a clip are refused, and replace nothing.
      is((await call('PUT', put, { cookie, body: jpeg(), type: 'image/png' })).status, 200, `${put}: a JPEG sent as a PNG`);
      for (const bad of [Buffer.from('<!doctype html><script>alert(1)</script>'.repeat(3)), jpeg().subarray(0, 40), Buffer.from('\0\0\0\x18ftypmp42'.repeat(4))]) {
        const r = await call('PUT', put, { cookie, body: bad, type: 'image/png' });
        is(r.status, 400, `${put}: not a picture`);
        ok(typeof r.json?.error === 'string' && r.json.error.length > 10, `${put}: says why`);
      }
      if (get) is([(await call('GET', get, { cookie })).status, (await call('GET', get, { cookie })).headers['content-type']], [200, 'image/jpeg'], `${get}: the one before is still there, as what it is`);
      is((await call('PUT', put, { cookie, body: Buffer.from('x'), type: 'text/html' })).status, 400, `${put}: another type`);
    }
    for (const [type, bytes] of photos) {
      const sent = await call('POST', `/api/spaces/${space}/chat/pictures?file=a`, { cookie, body: bytes, type });
      is(sent.status, 200, `chat ${type}: ${sent.bytes}`);
      const back = await call('GET', sent.json.url, { cookie });
      is([back.status, back.headers['content-type']], [200, type], `chat ${type}`);
      clean(back.bytes, `chat ${type}`);
    }
    is((await call('POST', `/api/spaces/${space}/chat/pictures?file=a`, { cookie, body: jpeg().subarray(0, 60), type: 'image/jpeg' })).status, 415, 'chat: not a whole picture');

    // One person's pictures wait four at a time; the rest are told to try again, and the line is free after.
    const heavy = plainPng(8 * 1024 * 1024);
    const many = await Promise.all(Array.from({ length: 12 }, () => call('PUT', '/api/me/images/profile', { cookie, body: heavy, type: 'image/png' })));
    const told = many.map((r) => r.status);
    ok(told.filter((s) => s === 200).length >= 4 && told.includes(429) && told.every((s) => s === 200 || s === 429), `twelve at once: ${told}`);
    is(many.find((r) => r.status === 429).json, { error: 'You sent too many pictures at once; try again in a moment.' }, 'and why');
    is((await call('PUT', '/api/me/images/profile', { cookie, body: heavy, type: 'image/png' })).status, 200, 'one after them is taken');

    // --- headers
    for (const url of ['/login', '/space.html', '/popout.html', '/diag.html', '/brand.js', '/style.css', '/sdk/host.js', '/theme.css', '/fa/css/all.min.css', '/healthz', '/api/branding', '/api/nothing-here', '/nothing-here', '/manifest.webmanifest', '/favicon.ico', '/lib/livekit-client.esm.mjs']) {
      const r = await call('GET', url, { cookie });
      is(r.headers['x-content-type-options'], 'nosniff', url);
    }

    // --- a compressed body that can't be read is the sender's fault, signed in or not
    const whole = zlib.gzipSync('{"login":"a","password":"b"}');
    for (const [what, body] of [['bytes after it', Buffer.concat([whole, Buffer.from('more')])], ['cut short', whole.subarray(0, 12)], ['not compressed', Buffer.from('nope')]]) {
      const r = await call('POST', '/api/login', { body, type: 'application/json', headers: { 'content-encoding': 'gzip' } });
      is([r.status, r.json], [400, { error: 'that request could not be unpacked' }], `a compressed body, ${what}`);
    }

    // --- X-Forwarded-Host on an install of one environment: read as before.
    const invite = async (c, xfh) => (await c('POST', '/api/spaces', { cookie, body: { name: 'x' }, headers: { origin: `http://${xfh}`, 'x-forwarded-host': xfh } })).status;
    is(await invite(call, 'pub.example.com'), 200, 'a proxy in front names the address');

    // --- the place search may be on this network
    await mapsOn(call, { cookie });
    const found = await call('GET', '/api/modules/maps/geocode?scope=environment&q=faro', { cookie });
    is([found.status, found.json.results?.[0]?.title, asked.length], [200, 'Faro', 1], `its own search answers: ${found.bytes}`);
  });

  // With no proxy, the header is a stranger's.
  await withServer({ TRUST_PROXY_HOPS: '0' }, async (call, port) => {
    const cookie = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).cookie;
    const r = await call('POST', '/api/spaces', { cookie, body: { name: 'x' }, headers: { origin: 'http://pub.example.com', 'x-forwarded-host': 'pub.example.com' } });
    is(r.status, 403, 'no proxy: the header names nothing');
    is((await call('POST', '/api/spaces', { cookie, body: { name: 'x' }, headers: { origin: `http://127.0.0.1:${port}` } })).status, 200, 'the address itself does');
  });

  // --- a hosted install, as set up, and with its proxies counted
  for (const hops of ['', '1', '0']) {
    await withServer({ BASE_DOMAIN: BASE, TRUST_PROXY_HOPS: hops }, async (call, port) => {
      const at = (sub) => `${sub}.${BASE}:${port}`;
      const said = `hosted, TRUST_PROXY_HOPS=${hops || 'unset'}`;
      const admin = (await call('POST', '/api/host/login', { host: at('admin'), body: { login: 'admin', password: 'testpass1234' } })).cookie;
      for (const slug of ['one', 'two']) is((await call('POST', '/api/host/environments', { host: at('admin'), cookie: admin, body: { slug, name: slug, template: 'project', owner: { login: `own${slug}`, password: 'ownerpass1234' } } })).status, 201, `${said}: ${slug}`);
      const forged = (name) => ({ 'x-forwarded-host': name });
      for (const host of [at('one'), `one.${BASE}`, `ONE.${BASE.toUpperCase()}:${port}`]) {
        is((await call('GET', '/api/host/environments', { host, cookie: admin, headers: forged(`admin.${BASE}`) })).status, 404, `${said}: the console is not reached through ${host}`);
        is((await call('POST', '/api/host/login', { host, body: { login: 'admin', password: 'testpass1234' }, headers: forged(`admin.${BASE}`) })).status, 404, `${said}: nor its sign-in`);
        is((await call('GET', '/api/branding', { host, headers: forged(`two.${BASE}`) })).json.environmentName, 'one', `${said}: nor another environment`);
      }
      // The same name with another port (a proxy on 443 before a server on 3000) is the address people use.
      const named = await call('POST', '/api/login', { host: at('one'), body: { login: 'ownone', password: 'ownerpass1234' }, headers: { cookie: 'x=1', origin: `http://one.${BASE}`, ...forged(`one.${BASE}`) } });
      is(named.status, hops === '0' ? 403 : 200, `${said}: the same name with another port`);
      ok((await call('GET', '/api/host/environments', { host: `one.${BASE}.`, cookie: admin, headers: forged(`admin.${BASE}`) })).status !== 200, `${said}: nor with a dot after the name`);
      is((await call('GET', '/api/host/environments', { host: at('admin'), cookie: admin })).status, 200, `${said}: the console at its own address`);
      // A proxy that replaces Host is believed only when the setting says there is one.
      is((await call('GET', '/api/host/environments', { host: 'app:3000', cookie: admin, headers: forged(`admin.${BASE}`) })).status, hops === '1' ? 200 : 404, `${said}: a Host that is none of ours`);
      if (hops) return;
      const owner = (await call('POST', '/api/login', { host: at('one'), body: { login: 'ownone', password: 'ownerpass1234' } })).cookie;
      const o = { host: at('one'), cookie: owner };
      await mapsOn(call, o);
      const before = asked.length;
      const r = await call('GET', '/api/modules/maps/geocode?scope=environment&q=faro', o);
      is([r.status, asked.length], [502, before], `hosted: an inside address is never asked (${r.bytes})`);
    });
  }
} finally {
  search.close();
}

// --- every page's content policy
const read = (f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
const policyOf = (html) => /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1] || '';
const BY_ROUTE = ['embed.html', 'shared.html']; // sent only with the policy in server/share-links.js
for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((name) => name.endsWith('.html'))) {
  if (BY_ROUTE.includes(f)) continue;
  ok(/default-src 'self'/.test(policyOf(read(f))), `public/${f} has a content policy`);
}
is(policyOf(read('popout.html')), policyOf(read('space.html')), 'the popped-out window has the space page\'s policy');
console.log(`check-safe-serving: OK (${n} checks)`);
