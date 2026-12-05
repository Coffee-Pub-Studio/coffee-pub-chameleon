#!/usr/bin/env node
/*
 * check-share-page.mjs -- shared pages (documentation/plans/plan-share-link.md, steps 1 and 2; server/page-share.js on the
 * shared link piece, server/share-links.js), live against throwaway servers (DATA_DIR under the temp folder, no LiveKit, no
 * outside service), plus the pieces on their own.
 * The pieces: the document check (cleanDocument) keeps only the shape, drops a line whose kind is off and a row left out,
 * and refuses HTML, a file, an unknown field, control characters and what is over a limit; LinkRecords' end (a link with
 * no end only where the kind allows it, an ended link finds nothing); the owner's copy leaves the shared pages out.
 * Server S, one environment, with the Itinerary (`travel`): its `share` permission off for members, on for moderators,
 * never a guest's or an agent's; the signed-in routes refused for signed out, a guest pass, the access key, an agent's
 * token, someone outside the space and a member without `share`, and 404 for a module that shares no page; every refusal
 * of a body its status and sentence; a link made (the token once, only its SHA-256 kept, never in the server log or the
 * activity), listed, opened with no session and with a stranger's session alike (exact fields, the maker's first name
 * only, the headers); an unknown, a wrong, a malformed and a turned-off link answering the same; a link with no end
 * opening, and a files link refused one; the password and its cookie, and the tries limit; Update the shared copy (its
 * maker only, the address the same); Turn off (an owner may); the cap of 20; the maker losing `share` ending the link and
 * getting it back opening it again; the space deleted and the module turned off removing them.
 * Server H, with BASE_DOMAIN: a page link opens only on its own environment's host.
 * Not checked here: the public page in a browser (steps 3 and 4), a real proxy's TRUST_PROXY_HOPS, a chat app's preview.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { waitFor } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const ENDED = { error: 'This link has ended.', ended: true };
const LOCKED = { error: 'This link needs its password.', password: true };
const TOO_MANY = { error: 'Too many tries. Wait a few minutes.' };

// --- the pieces on their own ------------------------------------------------------------------------------------------
const { cleanDocument } = require('../server/page-share.js');
const { LinkRecords } = require('../server/share-links.js');
const { fileAllowed } = require('../server/environment-export.js');

const DOC = {
  title: 'Rome in May',
  when: '3 to 9 May',
  sections: [
    { heading: 'Saturday 3 May', note: 'Arrive', rows: [
      { id: 'plan:1', time: '10:40', icon: 'plane', title: 'Fly to Rome', lines: [{ kind: 'plan', label: 'From', text: 'Oslo' }, { kind: 'confirm', label: 'Booking', text: 'XK3J9' }, { kind: 'costs', text: '€240' }] },
      { id: 'plan:2', title: 'Hotel Roma', lines: [{ kind: 'plan', text: 'Check in' }, { kind: 'notes', text: 'Ask for a quiet floor\nnear the back' }] },
    ] },
    { heading: 'Sunday 4 May', rows: [{ id: 'plan:3', time: '09:00', title: 'Vatican', lines: [] }] },
  ],
};
{
  const kept = cleanDocument(DOC, ['plan'], ['plan:2']);
  same(kept.sections[0].rows.map((r) => r.id), ['plan:1'], 'a row left out is dropped');
  same(kept.sections[0].rows[0].lines, [{ kind: 'plan', label: 'From', text: 'Oslo' }], 'a line whose kind is off is dropped, whatever the module sent');
  same(Object.keys(kept).sort(), ['sections', 'title', 'when'], 'the document keeps only its shape');
  same(kept.sections[1].rows[0], { id: 'plan:3', time: '09:00', title: 'Vatican', lines: [] }, 'a row as it was sent');
  const refused = (doc, msg, label) => { assert.throws(() => cleanDocument(doc, ['plan'], []), (err) => err.status === 400 && msg.test(err.message), label); n += 1; };
  const row = (r) => ({ title: 'T', sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', lines: [], ...r }] }] });
  refused({ ...DOC, title: '<b>Rome</b>' }, /plain text: it can't hold HTML/, 'HTML in the title is refused');
  refused(row({ lines: [{ kind: 'plan', text: 'see <img src=x onerror=alert(1)>' }] }), /can't hold HTML/, 'HTML in a line is refused');
  refused(row({ lines: [{ kind: 'plan', text: 'x <!-- y -->' }] }), /can't hold HTML/, 'an HTML comment is refused');
  refused(row({ src: '/api/modules/vault/library/abc/content' }), /can't take "sections\[0\]\.rows\[0\]\.src"/, 'an unknown field on a row is refused, not ignored');
  refused(row({ lines: [{ kind: 'plan', text: 'x', file: { id: 'f'.repeat(24) } }] }), /can't take/, 'a file on a line is refused');
  refused({ ...DOC, files: [] }, /can't take "document\.files"/, 'an unknown field on the document is refused');
  refused({ ...DOC, title: 'x‮y' }, /characters a shared page can't show/, 'a character that turns text around is refused');
  refused({ ...DOC, title: 'two\nlines' }, /characters a shared page can't show/, 'a title over two lines is refused');
  refused({ ...DOC, title: 'x'.repeat(201) }, /over 200 characters/, 'a title over its limit is refused');
  refused(row({ id: '../x' }), /row's id/, 'a row id that is not one is refused');
  refused(row({ icon: 'x"y' }), /icon's name/, 'an icon that is not a name is refused');
  refused(row({ lines: [{ kind: 'Plan!', text: 'x' }] }), /kind of detail/, 'a line with no good kind is refused');
  refused(row({ title: 42 }), /must be text/, 'a title that is not text is refused');
  refused('<html>', /Send the page as a document/, 'a document that is not one is refused');
  refused({ title: 'T', sections: Array.from({ length: 401 }, () => ({ heading: 'h', rows: [] })) }, /at most 400 sections/, 'over 400 sections is refused');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-share-page-unit-'));
  try {
    const pages = new LinkRecords({ modulesDir: dir, folder: 'shared-pages', never: true });
    const files = new LinkRecords({ modulesDir: dir, folder: 'library', suffix: '.shares.json', never: false });
    const never = pages.add('travel', 'abcd1234', { name: 'x', by: 'k', days: null });
    same([never.link.ends, pages.findByToken('travel', never.token)?.link.id], [null, never.link.id], 'a page link may have no end, and opens');
    assert.throws(() => files.add('vault', 'abcd1234', { name: 'x', by: 'k', days: null }), /needs an end/);
    n += 1;
    const week = pages.add('travel', 'abcd1234', { name: 'y', by: 'k', days: 7 });
    const later = new LinkRecords({ modulesDir: dir, folder: 'shared-pages', never: true, now: () => Date.now() + 8 * 86400000 });
    same([later.findByToken('travel', week.token), later.findByToken('travel', never.token)?.link.id], [null, never.link.id], 'past its end a link finds nothing; one with no end still opens');
    const onDisk = fs.readFileSync(pages.file('travel', 'abcd1234'), 'utf8');
    ok(!onDisk.includes(never.token) && onDisk.includes(sha256(never.token)), 'only the token\'s SHA-256 is kept');
    same(pages.forgetSpace('abcd1234'), 2, 'a deleted space takes its links');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  same([fileAllowed('modules/travel/shared-pages/space-abcd1234.json'), fileAllowed('modules/travel/data/space-abcd1234.json')], [false, true], 'the owner\'s copy leaves the shared pages out');
}

// --- live -------------------------------------------------------------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-share-page-'));
async function startServer(name, env) {
  const dataDir = path.join(base, `${name}-data`);
  if (!env.BASE_DOMAIN) plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, VAULT_DIR: path.join(base, `${name}-vault`), ADMIN_PASSWORD: 'testpass1234', TRUST_PROXY_HOPS: '1', ...env },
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
  return { port, dataDir, stop, out: () => out };
}

function send(server, method, urlPath, { cookie, cookies, headers = {}, body, host, ip, bearer } = {}) {
  return new Promise((resolve) => {
    const h = { accept: 'application/json', ...headers };
    const jar = [cookie ? `app_session=${cookie}` : '', cookies || ''].filter(Boolean).join('; ');
    if (jar) h.cookie = jar;
    if (host) h.host = host;
    if (ip) h['x-forwarded-for'] = ip;
    if (bearer) h.authorization = `Bearer ${bearer}`;
    if (body !== undefined) h['content-length'] = String(body.length);
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString()); } catch { /* bytes */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes, json, text: bytes.toString().slice(0, 400), setCookies: res.headers['set-cookie'] || [] });
      });
    });
    req.on('error', (err) => resolve({ status: 0, error: err.code || err.message, headers: {}, bytes: Buffer.alloc(0), json: null, text: '', setCookies: [] }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const bodyOf = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
const JSONH = { 'content-type': 'application/json' };
// Every file under a folder, its text, to look for a token.
function allText(dir) {
  let out = '';
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out += allText(f);
    else if (e.isFile()) out += fs.readFileSync(f, 'latin1');
  }
  return out;
}

let failed = false;
const servers = [];
try {
  // --- server S ----------------------------------------------------------------------------------------------------
  const S = await startServer('s', { SHARE_UNLOCKS_PER_MINUTE: '100000', AGENT_TOKENS: 'true' });
  servers.push(S);
  const json = (method, urlPath, cookie, value, o = {}) => send(S, method, urlPath, { cookie, ...o, headers: { ...JSONH, ...(o.headers || {}) }, body: bodyOf(value) });
  const login = async (who, password) => { const r = await json('POST', '/api/login', null, { login: who, password }); assert.equal(r.status, 200, `${who} signs in: ${r.text}`); return r.json.token; };
  const admin = await login('admin', 'testpass1234');
  same((await json('PATCH', '/api/settings', admin, { agents: true })).status, 200, 'Agents on');
  const people = {};
  for (const [who, role, name] of [['pat', 'member', 'Pat Lee'], ['mo', 'member', 'Morgan Ray'], ['max', 'member', 'Max Moe'], ['lou', 'member', 'Lou'], ['ola', 'owner', 'Ola Nord']]) {
    const r = await json('POST', '/api/users', admin, { login: who, displayName: name, role, password: 'memberpass1234' });
    assert.equal(r.status, 201, r.text);
    people[who] = { key: r.json.user.key, token: await login(who, 'memberpass1234') };
  }
  const agent = (await json('POST', '/api/users', admin, { agent: true })).json.user;
  const agentToken = (await json('POST', `/api/users/${agent.key}/token`, admin, {})).json.token;
  const members = ['pat', 'mo', 'max'].map((w) => people[w].key);
  const trip = (await json('POST', '/api/spaces', admin, { name: 'Rome Secret Trip', members: [...members, agent.key] })).json.space;
  const other = (await json('POST', '/api/spaces', admin, { name: 'Oslo', members: [people.lou.key, people.mo.key] })).json.space;
  for (const w of ['mo', 'max']) same((await json('PATCH', `/api/users/${people[w].key}/spaces/${trip.id}`, admin, { permissions: { moderator: true } })).status, 200, `${w} moderates the trip`);
  same((await json('POST', '/api/modules/bundled/travel/install', admin, {})).status < 300, true, 'the bundled Itinerary installs');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: true })).status, 200, 'the Itinerary turns on');
  same((await json('POST', '/api/modules/bundled/vault/install', admin, {})).status < 300, true, 'the bundled Vault installs');
  same((await json('PATCH', '/api/modules/vault', admin, { enabled: true })).status, 200, 'the Vault turns on');
  const rolesAnswer = (await send(S, 'GET', '/api/roles', { cookie: admin })).json;
  const { roles } = rolesAnswer;
  same([roles.member['module.travel.share'], roles.moderator['module.travel.share'], roles.guest['module.travel.share']], [false, true, false], 'share: off for members, on for moderators, off for guests (decision 4)');
  ok(rolesAnswer.never.guest.includes('module.travel.share') && rolesAnswer.never.agent.includes('module.travel.share'), 'and never a guest\'s or an agent\'s');
  const roleOn = await json('PATCH', '/api/roles/guest', admin, { 'module.travel.share': true });
  ok(roleOn.status === 400 && /^Guests can never have ".+"\.$/.test(roleOn.json?.error), `Roles can't turn it on for guests: ${roleOn.status} ${roleOn.json?.error}`);

  const pages = (space, lid = '', id = 'travel') => `/api/modules/${id}/shared-pages${lid ? `/${lid}` : ''}?space=${space}`;
  const make = (cookie, value, space = trip.id, o = {}) => json('POST', pages(space), cookie, value, o);
  const good = { name: 'Family', included: ['plan', 'places'], leftOut: ['plan:2'], document: DOC };

  // --- who may -----------------------------------------------------------------------------------------------------
  const guestToken = (await json('POST', `/api/spaces/${trip.id}/guest-link`, admin, {})).json.space.guestToken;
  const streamKey = (await send(S, 'GET', '/api/me', { cookie: admin })).json.streamKey;
  for (const [label, o, status, error] of [
    ['signed out', {}, 401, 'Sign in first.'],
    ['a guest pass', { q: `&guest=${guestToken}` }, 403, 'Guests can\'t share from Planner - Itinerary.'],
    ['the access key', { q: `&s=${streamKey}` }, 403, 'The access key can\'t share from Planner - Itinerary.'],
    ['someone outside the space', { cookie: people.lou.token }, 404, 'There is no such space.'],
    ['a member without share', { cookie: people.pat.token }, 403, 'Your role can\'t do that in Planner - Itinerary.'],
  ]) {
    const q = o.q || '';
    const list = await send(S, 'GET', `${pages(trip.id)}${q}`, { cookie: o.cookie });
    same([list.status, list.json], [status, { error }], `GET, ${label}: ${status} "${error}"`);
    const made = await send(S, 'POST', `${pages(trip.id)}${q}`, { cookie: o.cookie, headers: JSONH, body: bodyOf(good) });
    same([made.status, made.json], [status, { error }], `POST, ${label}: ${status}`);
    const put = await send(S, 'PUT', `${pages(trip.id, 'aaaaaaaaaaaaaaaaaa')}${q}`, { cookie: o.cookie, headers: JSONH, body: bodyOf(good) });
    same([put.status, put.json], [status, { error }], `PUT, ${label}: ${status}`);
    const off = await send(S, 'DELETE', `${pages(trip.id, 'aaaaaaaaaaaaaaaaaa')}${q}`, { cookie: o.cookie });
    same([off.status, off.json], [status, { error }], `DELETE, ${label}: ${status}`);
  }
  for (const method of ['GET', 'POST']) {
    const r = await send(S, method, pages(trip.id), { bearer: agentToken, headers: JSONH, ...(method === 'POST' ? { body: bodyOf(good) } : {}) });
    ok(r.status >= 400 && r.status < 500 && !r.json?.token, `an agent's token can't ${method === 'GET' ? 'list' : 'make'} one: ${r.status} ${r.text}`);
  }
  const noShare = await send(S, 'GET', pages(trip.id, '', 'vault'), { cookie: admin });
  same([noShare.status, noShare.json], [404, { error: 'There is no such module.' }], 'a module that shares no page: 404');

  // --- a bad body --------------------------------------------------------------------------------------------------
  for (const [label, value, status, error] of [
    ['an end that is not 7, 30, 90 or never', { ...good, days: 1 }, 400, 'A link ends after 7, 30 or 90 days, or never.'],
    ['an end as text', { ...good, days: '30' }, 400, 'A link ends after 7, 30 or 90 days, or never.'],
    ['no name', { ...good, name: ' \u0000 ' }, 400, 'Give the link a name.'],
    ['a password under 8 characters', { ...good, password: 'short12' }, 400, 'A password needs at least 8 characters.'],
    ['a password that is not text', { ...good, password: 1234 }, 400, 'A password is text.'],
    ['a password over 200 characters', { ...good, password: 'x'.repeat(201) }, 400, 'That password is too long.'],
    ['an unknown field', { ...good, files: ['x'] }, 400, 'A shared page can\'t take "files".'],
    ['included that is not a list', { ...good, included: 'plan' }, 400, '"included" must list the kinds of detail to share, at most 30.'],
    ['leftOut that is not a list', { ...good, leftOut: 'plan:2' }, 400, '"leftOut" must list the ids of the things to leave out, at most 2000.'],
    ['no document', { ...good, document: undefined }, 400, 'Send the page as a document: a title and its sections.'],
    ['HTML', { ...good, document: { ...DOC, title: '<script>x</script>' } }, 400, 'A shared page is plain text: it can\'t hold HTML.'],
    ['a body that is a list', [good], 400, 'Send the link as JSON.'],
  ]) {
    const r = await make(people.mo.token, value);
    same([r.status, r.json], [status, { error }], `a link with ${label}: ${status} "${error}"`);
  }
  same((await send(S, 'POST', pages(trip.id), { cookie: people.mo.token, headers: JSONH, body: Buffer.from('{"name":') })).json, { error: 'That request is not JSON.' }, 'a body that is not JSON: 400');
  const big = { ...good, document: { title: 'Big', sections: [{ heading: 'h', rows: Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, title: 'x', lines: Array.from({ length: 1 }, () => ({ kind: 'plan', text: 'y'.repeat(1990) })) })) }] } };
  const tooBig = await make(people.mo.token, big);
  same([tooBig.status, tooBig.json], [413, { error: 'A shared page can be at most 256 KB.' }], 'over 256 KB: 413');
  same((await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json, { links: [] }, 'nothing refused was kept');

  // --- made, listed, opened ----------------------------------------------------------------------------------------
  const made = await make(people.mo.token, good);
  same(made.status, 201, `a moderator makes a link: ${made.text}`);
  const T = made.json.token;
  same(Object.keys(made.json).sort(), ['link', 'token', 'url'], 'it answers the link, the token and the address');
  same(made.json.url, `/shared/${T}`, 'the address is /shared/<token>');
  same(Object.keys(made.json.link).sort(), ['at', 'by', 'canTurnOff', 'ends', 'hasPassword', 'id', 'included', 'leftOutCount', 'name', 'opened', 'updated'], 'the link as its maker sees it');
  const L = made.json.link;
  same([L.by, L.hasPassword, L.opened, L.included, L.leftOutCount, L.canTurnOff], [people.mo.key, false, 0, ['plan', 'places'], 1, true], 'its fields');
  ok(Math.abs(Date.parse(L.ends) - Date.now() - 30 * 86400000) < 60000, '30 days when no end is given');
  const stored = JSON.parse(fs.readFileSync(path.join(S.dataDir, 'modules', 'travel', 'shared-pages', `space-${trip.id}.json`), 'utf8'))[L.id];
  same(Object.keys(stored).sort(), ['at', 'by', 'document', 'ends', 'id', 'included', 'leftOut', 'name', 'opened', 'tokenHash', 'updated'], 'kept: the link and its copy, the token only as its hash');
  same(stored.tokenHash, sha256(T), 'the SHA-256 of the token');
  same(stored.document.sections[0].rows.map((r) => r.id), ['plan:1'], 'the row left out is not in the kept copy');
  ok(!JSON.stringify(stored.document).includes('XK3J9') && !JSON.stringify(stored.document).includes('quiet floor') && !JSON.stringify(stored.document).includes('€240'), 'nor a booking reference, a note or a cost the person left off');
  ok(!fs.existsSync(path.join(S.dataDir, 'modules', 'travel', 'data', `space-${trip.id}.json`)) || !fs.readFileSync(path.join(S.dataDir, 'modules', 'travel', 'data', `space-${trip.id}.json`), 'utf8').includes('tokenHash'), 'never in the module\'s data');

  const listed = await send(S, 'GET', pages(trip.id), { cookie: people.max.token });
  same([listed.status, listed.json.links.map((l) => [l.id, l.canTurnOff])], [200, [[L.id, true]]], 'another moderator sees it in the list, and may turn it off');
  ok(!JSON.stringify(listed.json).includes(T) && !/hash/i.test(JSON.stringify(listed.json)), 'the list holds neither the token nor a hash');

  const pub = (token, rest = '', o = {}) => send(S, o.method || 'GET', `/api/shared/${token}${rest}`, o);
  const open = await pub(T, '', { ip: '10.0.0.1' });
  same(open.status, 200, `the link opens with no session: ${open.text}`);
  same(Object.keys(open.json).sort(), ['by', 'document', 'ends', 'kind', 'made', 'name'], 'the answer: kind, name, by, made, ends and the document, nothing else');
  same([open.json.kind, open.json.name, open.json.by, open.json.ends, open.json.made], ['page', 'Family', 'Morgan', L.ends, L.updated], 'a page, the maker\'s first name only, when it was made and when it ends');
  same(open.json.document, stored.document, 'exactly the copy that was kept');
  ok(!open.text.includes('Rome Secret Trip') && !JSON.stringify(open.json).includes(people.mo.key), 'no space name and no person\'s key');
  for (const [h, v] of [['x-robots-tag', 'noindex, nofollow'], ['cache-control', 'private, no-store'], ['referrer-policy', 'no-referrer'], ['x-content-type-options', 'nosniff']]) same(open.headers[h], v, `the answer's ${h}`);
  const asStranger = await pub(T, '', { ip: '10.0.0.2', cookie: people.lou.token });
  const asMember = await pub(T, '', { ip: '10.0.0.3', cookie: people.pat.token });
  same([asStranger.status, asStranger.json, asMember.json], [200, open.json, open.json], 'a stranger\'s session and a member\'s answer the same as none');
  const page = await send(S, 'GET', `/shared/${T}`, { headers: { accept: 'text/html' } });
  const pageOther = await send(S, 'GET', `/shared/${crypto.randomBytes(32).toString('base64url')}`, { headers: { accept: 'text/html' } });
  same([page.status, page.headers['x-robots-tag'], page.headers['x-frame-options'], page.headers['referrer-policy'], page.headers['cache-control']], [200, 'noindex, nofollow', 'DENY', 'no-referrer', 'private, no-store'], 'the page: not indexed, not framed, no referrer, not kept');
  same(page.bytes.equals(pageOther.bytes), true, 'the same page for every token, good or not');
  ok(!page.bytes.toString().includes('Rome in May'), 'the page names nothing of the plan before its script asks');

  // Every link that doesn't open answers the same.
  const wrong = `${T.slice(0, -1)}${T.endsWith('A') ? 'B' : 'A'}`;
  for (const [label, token] of [['unknown', crypto.randomBytes(32).toString('base64url')], ['one character wrong', wrong], ['malformed', 'short'], ['a path', '..%2F..%2Fapp.json']]) {
    const r = await pub(token, '', { ip: '10.0.1.1' });
    same([r.status, r.json, r.headers['x-robots-tag']], [404, ENDED, 'noindex, nofollow'], `${label}: "This link has ended."`);
  }
  same((await pub(T, '/files/abc/content', { ip: '10.0.1.2' })).json, ENDED, 'a files route on a page link answers as ended');
  same((await pub(T, '/anything', { ip: '10.0.1.2' })).json, ENDED, 'and so does anything else under it');

  // The token never written down: not in the server log, the activity, or anywhere in the data folder.
  await waitFor(() => fs.existsSync(path.join(S.dataDir, 'modules', 'activity.json')) && fs.readFileSync(path.join(S.dataDir, 'modules', 'activity.json'), 'utf8').includes('made a share link'), { what: 'the activity to be written', timeoutMs: 15000 });
  ok(!allText(S.dataDir).includes(T), 'the token is nowhere in the data folder (records, server log, activity)');
  ok(!S.out().includes(T), 'nor in the server\'s output');
  ok(fs.readFileSync(path.join(S.dataDir, 'modules', 'activity.json'), 'utf8').includes('made a share link'), 'making it is in the activity');

  // --- update, turn off, never, the cap ----------------------------------------------------------------------------
  const newer = { included: ['plan', 'notes'], leftOut: [], document: { ...DOC, title: 'Rome in June' } };
  same((await json('PUT', pages(trip.id, L.id), people.max.token, newer)).json, { error: 'Only the person who made this link can update it.' }, 'another moderator can\'t update it: 403');
  same((await json('PUT', pages(trip.id, L.id), people.ola.token, newer)).status, 403, 'nor can an owner');
  same((await json('PUT', pages(trip.id, L.id), people.mo.token, { included: ['plan'] })).json, { error: 'Send "leftOut" with the update.' }, 'an update sends the whole copy');
  same((await json('PUT', pages(trip.id, L.id), people.mo.token, { ...newer, days: 90 })).json, { error: 'A shared page can\'t take "days".' }, 'and only what it may change');
  const up = await json('PUT', pages(trip.id, L.id), people.mo.token, newer);
  same([up.status, up.json.link.id, up.json.link.included, up.json.link.leftOutCount], [200, L.id, ['plan', 'notes'], 0], `its maker updates the shared copy: ${up.text}`);
  const after = await pub(T, '', { ip: '10.0.0.4' });
  same([after.json.document.title, after.json.document.sections[0].rows.length, after.json.document.sections[0].rows[1].lines.map((l) => l.kind)], ['Rome in June', 2, ['plan', 'notes']], 'the same address shows the new copy');
  ok(Date.parse(after.json.made) >= Date.parse(L.updated), 'with its new time');
  same((await json('PUT', pages(trip.id, 'bbbbbbbbbbbbbbbbbb'), people.mo.token, newer)).json, { error: 'There is no such share link.' }, 'an unknown link: 404');

  const forever = await make(people.mo.token, { ...good, name: 'Grandma', days: null });
  same([forever.status, forever.json.link.ends], [201, null], 'Never: a link with no end');
  same((await pub(forever.json.token, '', { ip: '10.0.0.5' })).json.ends, null, 'it opens, and says it has no end');
  const filesNever = await json('POST', `/api/modules/vault/library/shares?space=${trip.id}`, admin, { name: 'x', files: ['a'.repeat(24)], days: null });
  same([filesNever.status, filesNever.json], [400, { error: 'A share link ends after 1, 7 or 30 days.' }], 'Never is refused for a files link');

  const offByPat = await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.pat.token });
  same(offByPat.status, 403, 'a member without share can\'t turn it off');
  same((await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.ola.token })).json, { ok: true }, 'an owner turns it off');
  same((await pub(forever.json.token, '', { ip: '10.0.0.6' })).json, ENDED, 'a turned-off link answers as ended');
  same((await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.ola.token })).json, { error: 'There is no such share link.' }, 'and is gone');

  // The password, its cookie and the tries limit.
  const locked = await make(people.mo.token, { ...good, name: 'Locked', password: 'open sesame', days: 7 });
  const LT = locked.json.token;
  same([locked.json.link.hasPassword, (await pub(LT, '', { ip: '10.0.2.1' })).json], [true, LOCKED], 'a link with a password asks for it');
  const unlock = (password, ip, o = {}) => send(S, 'POST', `/api/shared/${LT}/unlock`, { ...o, ip, headers: JSONH, body: bodyOf({ password }) });
  same((await unlock('nope nope', '10.0.2.1')).json, { error: 'That password isn\'t right.' }, 'a wrong one: 401');
  const right = await unlock('open sesame', '10.0.2.1');
  same(right.status, 200, 'the right one opens it');
  const cookie = right.setCookies[0];
  ok(/^share_unlock=/.test(cookie) && /HttpOnly/i.test(cookie) && /SameSite=Strict/i.test(cookie) && cookie.includes(`Path=/api/shared/${LT}`), `its cookie: ${cookie}`);
  same((await pub(LT, '', { ip: '10.0.2.1', cookies: cookie.split(';')[0] })).status, 200, 'and with it the link opens');
  same((await pub(T, '', { ip: '10.0.2.1', cookies: `share_unlock=${cookie.split(';')[0].split('=')[1]}` })).status, 200, 'a link with no password opens whatever cookie comes');
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await unlock('wrong one!', '10.0.2.9')).status);
  same(statuses, [401, 401, 401, 401, 401, 429], `five wrong ones per link and address, then wait (${statuses.join(' ')})`);
  same((await unlock('wrong one!', '10.0.2.9')).json, TOO_MANY, 'with the one sentence');

  // The cap: 20 live links in a space.
  const have = (await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json.links.length;
  for (let i = have; i < 20; i += 1) same((await make(people.mo.token, { ...good, name: `L${i}` })).status, 201, `link ${i + 1} of 20`);
  const over = await make(people.mo.token, { ...good, name: 'one too many' });
  same([over.status, over.json], [429, { error: 'There are already 20 links here. Turn one off first.' }], 'the 21st: 429');
  same((await make(people.mo.token, { ...good, name: 'elsewhere' }, other.id)).status, 403, 'mo has no share in Oslo (a member there)');

  // --- the link is its maker's -------------------------------------------------------------------------------------
  same((await json('PATCH', '/api/roles/moderator', admin, { 'module.travel.share': false })).status, 200, 'Roles takes share from moderators');
  same((await pub(T, '', { ip: '10.0.3.1' })).json, ENDED, 'the maker no longer may share: the link has ended');
  same((await json('PATCH', '/api/roles/moderator', admin, { 'module.travel.share': true })).status, 200, 'and gives it back');
  same((await pub(T, '', { ip: '10.0.3.1' })).status, 200, 'so it opens again before its end');
  same((await json('PATCH', `/api/spaces/${trip.id}`, admin, { members: ['pat', 'max'].map((w) => people[w].key) })).status, 200, 'the maker is taken out of the space');
  same((await pub(T, '', { ip: '10.0.3.2' })).json, ENDED, 'the link has ended');
  same((await json('PATCH', `/api/spaces/${trip.id}`, admin, { members })).status, 200, 'and put back');
  same((await json('PATCH', `/api/users/${people.mo.key}/spaces/${trip.id}`, admin, { permissions: { moderator: true } })).status, 200, 'a moderator again');
  same((await pub(T, '', { ip: '10.0.3.3' })).status, 200, 'it opens again');

  // --- the space deleted, the module turned off ---------------------------------------------------------------------
  const gone = (await json('POST', '/api/spaces', admin, { name: 'Short trip', members: [people.ola.key] })).json.space;
  const goneLink = await make(people.ola.token, { ...good, name: 'Soon gone' }, gone.id);
  same(goneLink.status, 201, `an owner makes one in another space: ${goneLink.text}`);
  same((await send(S, 'DELETE', `/api/spaces/${gone.id}`, { cookie: admin })).status, 200, 'that space is deleted');
  same([(await pub(goneLink.json.token, '', { ip: '10.0.4.1' })).json, fs.existsSync(path.join(S.dataDir, 'modules', 'travel', 'shared-pages', `space-${gone.id}.json`))], [ENDED, false], 'its link has ended and its file is gone');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: false })).status, 200, 'the Itinerary is turned off');
  same((await pub(T, '', { ip: '10.0.4.2' })).json, ENDED, 'its links have ended');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: true })).status, 200, 'and on again');
  same([(await pub(T, '', { ip: '10.0.4.3' })).json, (await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json], [ENDED, { links: [] }], 'no old link comes back');

  // --- server H: environments (BASE_DOMAIN) -------------------------------------------------------------------------
  {
    const BASE = 'share.test';
    const H = await startServer('h', { BASE_DOMAIN: BASE, ADMIN_LOGIN: 'host', ADMIN_PASSWORD: 'hostpass1234' });
    servers.push(H);
    const at = (sub) => `${sub ? `${sub}.` : ''}${BASE}:${H.port}`;
    const hsend = (method, sub, urlPath, o = {}) => send(H, method, urlPath, { ...o, host: at(sub) });
    const hjson = (method, sub, urlPath, value, o = {}) => hsend(method, sub, urlPath, { ...o, headers: { ...(o.headers || {}), ...JSONH }, body: bodyOf(value) });
    const hostLogin = await hjson('POST', 'admin', '/api/host/login', { login: 'host', password: 'hostpass1234' });
    same(hostLogin.status, 200, `the host admin signs in: ${hostLogin.text}`);
    const hostCookie = hostLogin.setCookies.map((c) => c.split(';')[0]).join('; ');
    const envs = {};
    for (const slug of ['aaa', 'bbb']) {
      same((await hjson('POST', 'admin', '/api/host/environments', { slug, name: `Env ${slug}`, template: 'project', owner: { login: `own${slug}`, password: 'ownerpass1234' } }, { cookies: hostCookie })).status, 201, `environment ${slug}`);
      const owner = (await hjson('POST', slug, '/api/login', { login: `own${slug}`, password: 'ownerpass1234' })).json.token;
      const asHost = (await hjson('POST', slug, '/api/login', { login: 'host', password: 'hostpass1234' })).json.token;
      same((await hjson('POST', slug, '/api/modules/bundled/travel/install', {}, { cookie: asHost })).status < 300, true, `the Itinerary installs in ${slug}`);
      same((await hjson('PATCH', slug, '/api/modules/travel', { enabled: true }, { cookie: asHost })).status, 200, `and is on in ${slug}`);
      const space = (await hjson('POST', slug, '/api/spaces', { name: 'Trip' }, { cookie: owner })).json.space;
      const sh = await hjson('POST', slug, `/api/modules/travel/shared-pages?space=${space.id}`, good, { cookie: owner });
      same(sh.status, 201, `a page link in ${slug}: ${sh.text}`);
      envs[slug] = { token: sh.json.token };
    }
    same((await hsend('GET', 'aaa', `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.1' })).json?.kind, 'page', 'a page link opens on its own environment\'s host');
    same((await hsend('GET', 'bbb', `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.1' })).json, ENDED, 'on another environment\'s host it has ended');
    for (const host of ['', 'admin', 'nope']) {
      const r = await hsend('GET', host, `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.4' });
      ok(r.status === 404 && !r.text.includes('Rome'), `the ${host || 'product'} host: 404, nothing about the link`);
    }
  }
  console.log(`check-share-page: ${n} checks passed`);
} catch (err) {
  failed = true;
  console.error(err);
  for (const s of servers) console.error(`--- server output (last 2000) ---\n${s.out().slice(-2000)}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) process.exit(1);
