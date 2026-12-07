// What the booking checks (tools/check-booking-pages.mjs, tools/check-booking.mjs) share: a throwaway server (DATA_DIR under
// the temp folder, no LiveKit, its calendar reads pointed at a local stand-in by tools/fixtures/calendars-net.cjs, its clock
// moved when asked by tools/fixtures/clock-shift.cjs), a
// request helper that can stand in for any address (TRUST_PROXY_HOPS=1 and X-Forwarded-For), and the set-up every booking
// check starts from: people, the Calendar installed and on, and the switch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitFor } from './wait.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENDED = { error: 'This link has ended.', ended: true };
// The template these servers are made from (its words are the ones the checks' sentences use).
export const TEMPLATE = 'project';

// Starts a server; `dataDir` reused when given (a restart). Answers { port, dataDir, stop, out }.
// `clock`: a shift of the server's Date.now() in milliseconds (tools/fixtures/clock-shift.cjs).
export async function startServer(base, name, env = {}, { dataDir = path.join(base, `${name}-data`), clock = 0 } = {}) {
  const fixtures = ['calendars-net.cjs', ...(clock ? ['clock-shift.cjs'] : [])].flatMap((f) => ['--require', path.join(ROOT, 'tools', 'fixtures', f)]);
  const child = spawn(process.execPath, [...fixtures, path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TEMPLATE, PORT: '0', DATA_DIR: dataDir, VAULT_DIR: path.join(base, `${name}-vault`), ADMIN_PASSWORD: 'testpass1234', TRUST_PROXY_HOPS: '1', TZ: 'UTC', ...(clock ? { CHECK_CLOCK_SHIFT_MS: String(clock) } : {}), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let exited = null;
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.once('exit', (code) => { exited = code; });
  const port = await waitFor(() => {
    if (exited !== null) throw new Error(`the server stopped (${exited}):\n${out}`);
    const m = /listening on :(\d+)/.exec(out);
    return m ? Number(m[1]) : null;
  }, { what: `server ${name} to start`, timeoutMs: 25000 });
  const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return { port, dataDir, template: env.TEMPLATE || TEMPLATE, stop, out: () => out };
}

// One request: { status, headers, json, text, bytes }.
export function send(server, method, urlPath, { cookie, headers = {}, body, ip, bearer } = {}) {
  return new Promise((resolve) => {
    const h = { accept: 'application/json', ...headers };
    if (cookie) h.cookie = `app_session=${cookie}`;
    if (ip) h['x-forwarded-for'] = ip;
    if (bearer) h.authorization = `Bearer ${bearer}`;
    const data = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    if (data) { h['content-type'] = 'application/json'; h['content-length'] = String(data.length); }
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString()); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes, json, text: bytes.toString().slice(0, 600) });
      });
    });
    req.on('error', (err) => resolve({ status: 0, error: err.code || err.message, headers: {}, bytes: Buffer.alloc(0), json: null, text: '' }));
    if (data) req.write(data);
    req.end();
  });
}

// Every file under a folder, its text.
export function allText(dir) {
  let out = '';
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out += allText(f);
    else if (e.isFile()) out += fs.readFileSync(f, 'latin1');
  }
  return out;
}

export const tempBase = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A day `n` days from now, as YYYY-MM-DD (UTC).
export const dayFromNow = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// The people and the Calendar: admin, an owner (ola), members pat, mo and lou, a space with pat and mo and one with lou;
// the switch on and members given the Calendar's `booking` permission unless asked not to. Answers { admin, people: { who: { key, token } }, space, other }.
export async function setUp(S, { switchOn = true, permitMembers = true } = {}) {
  // The environment's template installs and turns on its modules in the background at the first start, and records itself
  // applied only when that is done. A server stopped before then applies it again on the next start, which turns every
  // module on once more and approves again what an edit of the registry had taken away. So the check waits first.
  await waitFor(() => S.out().includes(`Applied the "${S.template}" template`), { what: `the "${S.template}" template to be applied` });
  const login = async (who, password) => {
    const r = await send(S, 'POST', '/api/login', { body: { login: who, password } });
    if (r.status !== 200) throw new Error(`${who} could not sign in: ${r.text}`);
    return r.json.token;
  };
  const admin = await login('admin', 'testpass1234');
  const people = {};
  for (const [who, role, name] of [['pat', 'member', 'Pat Lee'], ['mo', 'member', 'Morgan Ray'], ['lou', 'member', 'Lou Field'], ['ola', 'owner', 'Ola Nord']]) {
    const r = await send(S, 'POST', '/api/users', { cookie: admin, body: { login: who, displayName: name, role, password: 'memberpass1234' } });
    if (r.status !== 201) throw new Error(r.text);
    people[who] = { key: r.json.user.key, token: await login(who, 'memberpass1234') };
  }
  const space = (await send(S, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Studio', members: [people.pat.key, people.mo.key] } })).json.space;
  const other = (await send(S, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Elsewhere', members: [people.lou.key] } })).json.space;
  const inst = await send(S, 'POST', '/api/modules/bundled/calendar/install', { cookie: admin, body: {} });
  // The template, applied by now, installed the Calendar already; an install of it answers that it is there.
  if (inst.status >= 300 && !/already installed/.test(inst.json?.error || '')) throw new Error(`the Calendar did not install: ${inst.text}`);
  const on = await send(S, 'PATCH', '/api/modules/calendar', { cookie: admin, body: { enabled: true } });
  if (on.status !== 200) throw new Error(`the Calendar did not turn on: ${on.text}`);
  if (switchOn) await send(S, 'PATCH', '/api/settings', { cookie: admin, body: { bookingPages: true } });
  // Members may publish only when Roles gives them the Calendar's `booking` permission; lou is given it per test.
  if (permitMembers) await send(S, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.calendar.booking': true } });
  return { admin, people, space, other };
}

// A page every day, all day, in UTC, every 30 minutes, 30 or 60 minutes, no notice: plenty of free times to book.
export const OPEN_PAGE = {
  title: 'Talk', description: 'A short call.', showAs: 'Pat', lengths: [30, 60], step: 30, tz: 'UTC',
  hours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '24:00']]])),
  notice: 0, ahead: 60, place: 'https://call.example.com/pat', questions: [{ id: 'topic', label: 'What about?', long: false, needed: true }],
};
