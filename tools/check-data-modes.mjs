#!/usr/bin/env node
/*
 * check-data-modes.mjs -- private data on disk (documentation/plans/plan-storage-scheme.md, step 1; release plan, Track 2,
 * "Secure at rest"): every file the server writes under DATA_DIR and VAULT_DIR is 0600, and every folder it makes is
 * 0700, so no other account on the machine can read them.
 *
 * Part 1, the helper on its own (server/private-files.js): a written file is 0600, also over an old temp file left with
 * another mode; a folder it makes is 0700, a folder already there keeps its mode; an appended log and a write stream are
 * 0600; a failed write leaves no temp file and throws.
 * Part 2, a throwaway single install (PORT=0, DATA_DIR and VAULT_DIR in the temp folder, no LiveKit, no outside service).
 * The data this check seeds itself (tools/lib/plain-data.mjs) is set private first, so any loose mode found after is the
 * server's. Then, through the real routes: sign in (a session), people and spaces, three bundled modules installed and on
 * (module code), an object in To-do, a picture and its thumbnail in Research, a file in the Vault and its thumbnail, a
 * picture map file in the Maps' shared files folder, a space picture and a chat message. Every file under DATA_DIR and
 * VAULT_DIR is then 0600 and every folder 0700, and each kind above is there to be looked at.
 * Skipped on Windows, which has no such modes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

if (process.platform === 'win32') {
  console.log('check-data-modes: skipped (Windows has no file modes)');
  process.exit(0);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { writePrivate, appendPrivate, privateStream, makePrivateDir, copyPrivate, FILE_MODE, DIR_MODE } = require('../server/private-files.js');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-data-modes-'));
let n = 0;
const test = async (name, fn) => { await fn(); n += 1; };
const modeOf = (p) => fs.statSync(p).mode & 0o777;
const octal = (m) => `0${m.toString(8)}`;

// Every file and folder under `root` (the root included) whose mode is not the private one: [{ path, mode, want }].
function loose(root) {
  const out = [];
  const walk = (p) => {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return;
    const want = st.isDirectory() ? DIR_MODE : FILE_MODE;
    if ((st.mode & 0o777) !== want) out.push({ path: path.relative(base, p), mode: octal(st.mode & 0o777), want: octal(want) });
    if (st.isDirectory()) for (const name of fs.readdirSync(p)) walk(path.join(p, name));
  };
  if (fs.existsSync(root)) walk(root);
  return out;
}
// Sets what this check wrote itself private, so the walk after finds only the server's own writes.
function tighten(root) {
  const walk = (p) => {
    const st = fs.lstatSync(p);
    fs.chmodSync(p, st.isDirectory() ? DIR_MODE : FILE_MODE);
    if (st.isDirectory()) for (const name of fs.readdirSync(p)) walk(path.join(p, name));
  };
  walk(root);
}

// --- part 1: the helper ------------------------------------------------------------------------------------------------
await test('the helper writes 0600 files and makes 0700 folders', async () => {
  const old = process.umask(0o022); // the usual umask: without the helper, a file would be 0644 and a folder 0755
  try {
    const dir = path.join(base, 'helper');
    fs.mkdirSync(dir, { mode: 0o755 });
    fs.chmodSync(dir, 0o755);
    const file = path.join(dir, 'a', 'b', 'x.json');
    writePrivate(file, '{"a":1}');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"a":1}', 'what was written is there');
    assert.equal(modeOf(file), 0o600, 'the file is 0600');
    assert.equal(modeOf(path.join(dir, 'a')), 0o700, 'a folder it made is 0700');
    assert.equal(modeOf(path.join(dir, 'a', 'b')), 0o700, 'and so is the one inside it');
    assert.equal(modeOf(dir), 0o755, 'a folder already there keeps its mode');
    assert.ok(!fs.existsSync(`${file}.tmp`), 'written by rename, no temp file left');
    // An old temp file a crash left with an open mode: the new write is still 0600.
    fs.writeFileSync(`${file}.tmp`, 'old', { mode: 0o644 });
    fs.chmodSync(`${file}.tmp`, 0o644);
    writePrivate(file, '{"a":2}');
    assert.equal(modeOf(file), 0o600, 'a write over an old temp file is 0600');
    // An existing file with an open mode, written again: 0600 from then on.
    const other = path.join(dir, 'open.json');
    fs.writeFileSync(other, 'x', { mode: 0o644 });
    fs.chmodSync(other, 0o644);
    writePrivate(other, 'y');
    assert.equal(modeOf(other), 0o600, 'a file written before is 0600 once it is written again');
    // In place (a picture found by its name): 0600, also over an open file.
    fs.chmodSync(other, 0o644);
    writePrivate(other, 'z', { inPlace: true });
    assert.equal(modeOf(other), 0o600, 'in place: 0600');
    // A log line, a stream, a copy.
    const log = path.join(dir, 'log', 'day.jsonl');
    appendPrivate(log, 'one\n');
    appendPrivate(log, 'two\n');
    assert.equal(fs.readFileSync(log, 'utf8'), 'one\ntwo\n');
    assert.equal(modeOf(log), 0o600, 'an appended log is 0600');
    assert.equal(modeOf(path.dirname(log)), 0o700);
    const streamed = path.join(dir, 'up', 'file.part');
    await new Promise((resolve, reject) => { const s = privateStream(streamed); s.on('error', reject); s.end('bytes', resolve); });
    assert.equal(modeOf(streamed), 0o600, 'a write stream is 0600');
    const copied = path.join(dir, 'copy', 'x.json');
    copyPrivate(other, copied);
    assert.equal(modeOf(copied), 0o600, 'a copy is 0600');
    makePrivateDir(path.join(dir, 'empty'));
    assert.equal(modeOf(path.join(dir, 'empty')), 0o700);
    // A write that cannot happen (a folder where the temp file goes): it throws, and the file is as it was.
    const blocked = path.join(dir, 'blocked.json');
    fs.writeFileSync(blocked, 'kept', { mode: 0o600 });
    fs.mkdirSync(`${blocked}.tmp`);
    assert.throws(() => writePrivate(blocked, 'new'));
    assert.equal(fs.readFileSync(blocked, 'utf8'), 'kept', 'a failed write leaves the file as it was');
    assert.ok(fs.statSync(`${blocked}.tmp`).isDirectory(), 'and what was in the way is left alone');
  } finally {
    process.umask(old);
  }
});

// --- part 2: a real server ---------------------------------------------------------------------------------------------
function pmtiles() {
  const dir = zlib.gzipSync(Buffer.from([1, 0, 1, 4, 1]));
  const tile = Buffer.from([1, 2, 3, 4]);
  const head = Buffer.alloc(127);
  head.write('PMTiles', 0, 'ascii');
  head.writeUInt8(3, 7);
  head.writeBigUInt64LE(127n, 8);
  head.writeBigUInt64LE(BigInt(dir.length), 16);
  head.writeBigUInt64LE(BigInt(127 + dir.length), 56);
  head.writeBigUInt64LE(BigInt(tile.length), 64);
  head.writeUInt8(1, 97); head.writeUInt8(2, 98);
  head.writeUInt8(2, 99); // a raster picture
  head.writeUInt8(0, 100);
  head.writeUInt8(4, 101);
  [-180, -85, 180, 85].forEach((d, i) => head.writeInt32LE(Math.round(d * 1e7), 102 + i * 4));
  return Buffer.concat([head, dir, tile]);
}
const pngOf = (w, h) => {
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0))]);
};

let child = null;
async function startServer(dataDir, vaultDir) {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, VAULT_DIR: vaultDir, ADMIN_PASSWORD: 'testpass1234', TRUST_PROXY_HOPS: '0', TZ: 'UTC' },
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
  return { port, out: () => out };
}
const stopServer = () => new Promise((resolve) => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
  child.once('exit', resolve);
  child.kill('SIGTERM');
});
function send(server, method, urlPath, { json, raw, cookie, type = 'application/octet-stream' } = {}) {
  const payload = raw !== undefined ? raw : json === undefined ? null : Buffer.from(JSON.stringify(json));
  const headers = { host: `localhost:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = raw !== undefined ? type : 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, text: text.slice(0, 400), json: body, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const expect = (r, status, what) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text}`);
const findUnder = (root, re) => (fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map(String).filter((p) => re.test(p.split(path.sep).join('/'))) : []);

try {
  const dataDir = path.join(base, 'data');
  const vaultDir = path.join(base, 'vault');
  plainData(dataDir);
  tighten(dataDir); // the seed is this check's own write, not the server's
  const server = await startServer(dataDir, vaultDir);

  await test('data made through the routes is private on disk', async () => {
    const admin = cookieOf(await send(server, 'POST', '/api/login', { json: { login: 'admin', password: 'testpass1234' } }));
    assert.ok(admin, 'the admin signs in (a session)');
    expect(await send(server, 'POST', '/api/users', { cookie: admin, json: { login: 'pat', displayName: 'Pat', role: 'member', password: 'memberpass1234' } }), 201, 'make a member');
    const pat = cookieOf(await send(server, 'POST', '/api/login', { json: { login: 'pat', password: 'memberpass1234' } }));
    assert.ok(pat, 'the member signs in');
    const made = await send(server, 'POST', '/api/spaces', { cookie: admin, json: { name: 'Rome' } });
    expect(made, 200, 'make a space');
    const S = made.json.space.id;
    for (const id of ['todo', 'research', 'vault', 'maps']) {
      expect(await send(server, 'POST', `/api/modules/bundled/${id}/install`, { cookie: admin, json: {} }), 201, `install ${id}`);
      expect(await send(server, 'PATCH', `/api/modules/${id}`, { cookie: admin, json: { enabled: true, allSpaces: true } }), 200, `turn ${id} on`);
    }
    // An object in a module.
    const put = await send(server, 'PUT', `/api/modules/todo/data/task-check1?scope=space&space=${S}`, { cookie: admin, json: { value: { title: 'Pack the bags', done: false } } });
    assert.ok(put.status === 200 || put.status === 201, `an object in To-do: ${put.status} ${put.text}`);
    // A picture in a module, and its thumbnail.
    const pic = await send(server, 'POST', `/api/modules/research/uploads?scope=space&space=${S}&name=photo.png`, { cookie: admin, raw: pngOf(4, 4), type: 'image/png' });
    expect(pic, 201, 'a picture in Research');
    expect(await send(server, 'PUT', `/api/modules/research/uploads/${pic.json.file.id}/thumb?scope=space&space=${S}`, { cookie: admin, raw: pngOf(2, 2), type: 'image/png' }), 200, 'its thumbnail');
    // A file in the Vault, and its thumbnail.
    const kept = await send(server, 'POST', `/api/modules/vault/library?space=${S}&name=plan.png`, { cookie: admin, raw: pngOf(4, 4), type: 'image/png' });
    expect(kept, 201, 'a file in the Vault');
    expect(await send(server, 'PUT', `/api/modules/vault/library/${kept.json.file.id}/thumb?space=${S}`, { cookie: admin, raw: pngOf(2, 2), type: 'image/png' }), 200, 'its thumbnail');
    // A file in a module's shared files folder (the Maps' picture map).
    expect(await send(server, 'PUT', '/api/modules/maps/files/image-map?name=world.pmtiles', { cookie: admin, raw: pmtiles() }), 200, 'a picture map file');
    // A space picture and a chat message.
    expect(await send(server, 'PUT', `/api/spaces/${S}/image`, { cookie: admin, raw: pngOf(4, 4), type: 'image/png' }), 200, 'a space picture');
    const said = await send(server, 'POST', `/api/spaces/${S}/chat`, { cookie: admin, json: { text: 'hello' } });
    assert.ok(said.status === 200 || said.status === 201, `a chat message: ${said.status} ${said.text}`);
    await new Promise((r) => setTimeout(r, 1500)); // stores that write a moment later (activity, usage) have written

    // Each kind is there, so the walk below looks at it.
    assert.ok(fs.existsSync(path.join(dataDir, 'app.json')), 'app.json');
    assert.ok(findUnder(path.join(dataDir, 'modules', 'todo', 'data'), /\.json$/).length, 'a To-do data file');
    assert.ok(findUnder(path.join(dataDir, 'modules', 'research', 'uploads'), /\.bin$/).length, 'a Research picture');
    assert.ok(findUnder(path.join(dataDir, 'modules', 'research', 'uploads'), /\.thumb$/).length, 'its thumbnail');
    assert.ok(findUnder(dataDir, /^modules\/vault\/library\/.+\.json$/).length, 'the Vault record');
    assert.ok(findUnder(vaultDir, /\.bin$/).length, 'the Vault bytes');
    assert.ok(findUnder(vaultDir, /\.thumb$/).length, 'the Vault thumbnail');
    assert.ok(findUnder(dataDir, /image-map\/world\.pmtiles$/).length, 'the picture map file');
    assert.ok(findUnder(dataDir, /^modules\/todo\/versions\/[^/]+\/module\.json$/).length, 'module code');
    assert.ok(findUnder(dataDir, /^images\/spaces\//).length, 'the space picture');
  });

  await stopServer();

  await test('every file is 0600 and every folder 0700, under DATA_DIR and VAULT_DIR', () => {
    const found = [...loose(dataDir), ...loose(vaultDir)];
    assert.deepEqual(found, [], `not private:\n${found.map((f) => `  ${f.path}: ${f.mode} (want ${f.want})`).join('\n')}`);
  });
} finally {
  await stopServer();
  fs.rmSync(base, { recursive: true, force: true });
}

console.log(`check-data-modes: ${n} groups OK`);
