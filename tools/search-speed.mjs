#!/usr/bin/env node
/*
 * search-speed.mjs -- a measurement of Search (GET /api/search, server/search.js; the walk is server/today-walk.js). NOT a check:
 * it is not in `npm run check` and it asserts nothing about speed. It makes a throwaway data folder of made-up objects, starts the
 * server on it, and times the search for the words a person might type.
 *
 *   node tools/search-speed.mjs [--size small|medium|large] [--keep] [--port N]
 *     small   20 spaces x   200 objects =   4,000
 *     medium  20 spaces x 1,000 objects =  20,000
 *     large   20 spaces x 4,000 objects =  80,000 (past the walk's 50,000 limit, so Keep searching is used)
 *
 * The data is SYNTHETIC: random words, five stored shapes (To-do tasks, Research notes, Documents, Travel trips, Project entries)
 * written straight into DATA_DIR/modules/<id>/data/space-<id>.json as the server writes them. It is not a real data folder, and
 * real objects (longer texts, other modules, a cold disk) will differ. The folder is made under the system temp directory and
 * removed at the end unless `--keep`. The server is stopped by its process id.
 *
 * Cases: a common word (in about a third of the objects), a rare word (a handful in all), a word only in the objects' own text,
 * a word nothing has; each as the first page, and as the whole Keep searching chain (`next` followed to the end).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = { small: 200, medium: 1000, large: 4000 };
const SPACES = 20;
const REPS = 5;

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const size = flag('size') || 'small';
if (!SIZES[size]) { console.error(`--size is one of ${Object.keys(SIZES).join(', ')}`); process.exit(2); }
const perSpace = SIZES[size];
const keep = flag('keep') === true;
const port = Number(flag('port')) || 3900 + Math.floor(Math.random() * 90);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `search-speed-${size}-`));

// --- made-up words, the same every run -------------------------------------------------------------------------------
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const VOCAB = [];
for (let i = 0; i < 3000; i += 1) { let w = ''; const n = 3 + Math.floor(rnd() * 7); for (let k = 0; k < n; k += 1) w += 'abcdefghijklmnoprstuvwy'[Math.floor(rnd() * 23)]; VOCAB.push(w); }
const COMMON = 'planning';   // in about a third of the objects (title or text)
const RARE = 'quokkaroo';     // in a handful of objects in all
const TEXT_ONLY = 'marmalade'; // only inside the objects' own text, in about one in fifty
const NONE = 'xyzzyplugh';    // nowhere
const sentence = (n) => Array.from({ length: n }, () => pick(VOCAB)).join(' ');
let rareLeft = 5;
const words = (n, titleSide) => {
  let s = sentence(n);
  if (rnd() < 0.33) s += ` ${COMMON}`;
  if (!titleSide && rnd() < 0.02) s += ` ${TEXT_ONLY}`;
  if (titleSide && rareLeft > 0 && rnd() < 5 / (SPACES * perSpace)) { s += ` ${RARE}`; rareLeft -= 1; }
  return s;
};
const stamp = () => ({ version: 1, updatedAt: new Date().toISOString(), by: 'seed' });
const SHAPES = {
  todo: (i) => [`task:t${i}`, { id: `t${i}`, title: words(4, true), notes: words(8, false), due: '', done: rnd() < 0.3 }],
  research: (i) => [`note:n${i}`, { id: `n${i}`, title: words(4, true), sub: '', kind: 'note', text: words(120, false) }],
  documents: (i) => [`doc:d${i}`, { id: `d${i}`, title: words(4, true), excerpt: '', text: words(200, false) }],
  travel: (i) => [`trip:x${i}`, { id: `x${i}`, title: words(3, true), destination: pick(VOCAB), confirm: '' }],
  schedule: (i) => [`plan:w${i}`, { id: `w${i}`, kind: 'work', title: words(5, true), done: rnd() < 0.3, order: String(i), by: 'seed' }],
};
const MODULES = Object.keys(SHAPES);

// --- a server, and a way to ask it -----------------------------------------------------------------------------------
const start = async () => {
  plainData(dir); // a bare environment, as the checks start one (it leaves data that exists as it is)
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), DATA_DIR: dir, TZ: 'UTC', ADMIN_PASSWORD: 'testpass1234', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
  });
  let out = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the server did not start:\n${out}`)), 60000);
    const on = (d) => { out += d; if (/listening on :\d+/.test(out)) { clearTimeout(timer); resolve(); } };
    child.stdout.on('data', on); child.stderr.on('data', on);
    child.once('exit', (c) => { clearTimeout(timer); reject(new Error(`the server stopped (${c}):\n${out}`)); });
  });
  return child;
};
const stop = (child) => new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); });
const call = async (method, p, { token, body } = {}) => {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};
const must = async (method, p, opts) => { const r = await call(method, p, opts); if (r.status >= 300) throw new Error(`${method} ${p}: ${r.status} ${r.text}`); return r.json; };
const memory = (pid) => {
  const s = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
  const kb = (k) => Number((new RegExp(`${k}:\\s+(\\d+)`).exec(s) || [0, 0])[1]);
  return { rss: kb('VmRSS') / 1024, peak: kb('VmHWM') / 1024 };
};
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const ms = (n) => `${n.toFixed(0)}`.padStart(6);

let child = null;
try {
  // 1. The shape of the environment, made through the API: modules, a member, the spaces.
  child = await start();
  const admin = { token: (await must('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).token };
  for (const m of MODULES) {
    await must('POST', `/api/modules/bundled/${m}/install`, { ...admin, body: {} });
    await must('PATCH', `/api/modules/${m}`, { ...admin, body: { enabled: true, allSpaces: true } });
  }
  const { user } = await must('POST', '/api/users', { ...admin, body: { login: 'mia', displayName: 'mia', role: 'member', password: 'memberpass1234' } });
  const spaces = [];
  for (let s = 0; s < SPACES; s += 1) {
    const { space } = await must('POST', '/api/spaces', { ...admin, body: { name: `Space ${s + 1}`, members: [user.key] } });
    await must('PATCH', `/api/spaces/${space.id}`, { ...admin, body: { members: [user.key] } });
    spaces.push(space.id);
  }
  await stop(child); child = null;

  // 2. The objects, written as the server writes them.
  const each = Math.ceil(perSpace / MODULES.length);
  let total = 0;
  for (const sp of spaces) {
    for (const m of MODULES) {
      const file = path.join(dir, 'modules', m, 'data', `space-${sp}.json`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const map = {};
      for (let i = 0; i < each; i += 1) { const [k, v] = SHAPES[m](`${sp.slice(0, 6)}${i}`); map[k] = { value: v, ...stamp() }; total += 1; }
      fs.writeFileSync(file, JSON.stringify(map), { mode: 0o600 });
    }
  }
  const bytes = MODULES.reduce((sum, m) => sum + fs.readdirSync(path.join(dir, 'modules', m, 'data')).reduce((a, f) => a + fs.statSync(path.join(dir, 'modules', m, 'data', f)).size, 0), 0);

  // 3. Measure.
  child = await start();
  const pid = child.pid;
  const mia = { token: (await must('POST', '/api/login', { body: { login: 'mia', password: 'memberpass1234' } })).token };
  const idle = memory(pid);
  const search = (q, more = '') => call('GET', `/api/search?q=${encodeURIComponent(q)}${more}`, mia);
  const first = await (async () => { const t = performance.now(); const r = await search(COMMON); return { r, ms: performance.now() - t }; })();
  if (first.r.status !== 200) throw new Error(`search answered ${first.r.status} ${first.r.text}`);
  const coldMs = first.ms;
  const rows = [];
  const cases = [['common', COMMON], ['rare', RARE], ['text only', TEXT_ONLY], ['no match', NONE]];
  for (const [label, q] of cases) {
    const page = []; const chain = []; let info = null;
    for (let rep = 0; rep < REPS; rep += 1) {
      let t = performance.now();
      const r = await search(q);
      page.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${q}: ${r.status} ${r.text}`);
      const j = r.json;
      info = { read: j.read, homes: j.homesTotal, cut: j.cut, groups: j.groups.length, bytes: r.text.length, blocks: 1, matches: j.groups.reduce((a, g) => a + g.rows.length + g.more, 0) + (j.yours ? j.yours.rows.length + j.yours.more : 0) };
      // Keep searching: the first page again, then each `next` to the end.
      t = performance.now();
      let next = j.next; let blocks = 1; let read = j.read;
      while (next) { const b = await search(q, `&after=${encodeURIComponent(next)}`); if (b.status !== 200) throw new Error(`${q} after ${next}: ${b.status} ${b.text}`); next = b.json.next; read += b.json.read; blocks += 1; }
      chain.push(performance.now() - t + page[page.length - 1]);
      info.blocks = blocks; info.readAll = read;
    }
    rows.push({ label, q, page: median(page), pageMin: Math.min(...page), chain: median(chain), ...info });
  }
  const after = memory(pid);

  console.log(`Search speed, ${size}: ${SPACES} spaces x ${perSpace} objects = ${total.toLocaleString('en')} objects, ${(bytes / 1048576).toFixed(1)} MB of module data. SYNTHETIC data, not a real data folder.`);
  console.log(`Node ${process.version}, ${os.cpus().length} cores. Median of ${REPS}, milliseconds. The first search after the server started (cold): ${coldMs.toFixed(0)} ms.`);
  console.log(`${'case'.padEnd(10)}${'page 1'.padStart(8)}${'min'.padStart(8)}${'all blocks'.padStart(12)}${'blocks'.padStart(8)}${'read'.padStart(8)}${'matches'.padStart(9)}${'KB'.padStart(7)}`);
  for (const r of rows) console.log(`${r.label.padEnd(10)}${ms(r.page).padStart(8)}${ms(r.pageMin).padStart(8)}${ms(r.chain).padStart(12)}${String(r.blocks).padStart(8)}${String(r.read).padStart(8)}${String(r.matches).padStart(9)}${(r.bytes / 1024).toFixed(1).padStart(7)}`);
  console.log(`Server memory (RSS): ${idle.rss.toFixed(0)} MB after start and one sign-in, ${after.rss.toFixed(0)} MB after the searches, peak ${after.peak.toFixed(0)} MB.`);
} finally {
  if (child) await stop(child);
  if (keep) console.log(`Data kept in ${dir}`); else fs.rmSync(dir, { recursive: true, force: true });
}
