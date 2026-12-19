#!/usr/bin/env node
/*
 * check-booking-pages.mjs -- booking pages, steps 1 and 3 of documentation/plans/plan-booking-pages.md: the person-held link
 * records with a sealed token (server/share-links.js) and the signed-in routes (server/booking.js), live against a throwaway
 * server (DATA_DIR under the temp folder, no LiveKit, no outside service), plus the pieces on their own.
 * The pieces: LinkRecords held by a person (person-<key>.json; found by its hash; the token sealed beside it and opened
 * again for its maker; a sealed copy that does not match its hash is no token; no key, nothing kept; New address ends the
 * old token; erased with the person; ended ones removed); a space's records untouched by a person's erasing; the manifest's
 * `booking` (needs the environment scope, the permission and the hook); the owner's copy leaves both folders out.
 * Live: a single install with nothing set (the switch off, every route refused, the settings answer false); each refusal:
 * signed out, a guest pass, the access key, an agent's token, a member without the permission, a module without
 * `booking`, the switch off, the hook not approved; Roles (off for members and moderators, never a guest's or an agent's);
 * each field's limit refused with its sentence and nothing kept; the defaults; made, listed, its address copied again (its
 * maker's only), changed, paused, New address, deleted; another person's page is 404; at most 10; an owner may always;
 * the bookings list; a person deleted takes theirs; turned off and on again, the records stay; the module's context
 * (host.can('booking'), GitHub #1565) says booking only while the switch is on, the hook approved and the person holds the
 * permission.
 * Not checked here: the public routes (tools/check-booking.mjs), the pages in a browser.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { startServer, send, setUp, tempBase, ENDED, OPEN_PAGE } from './lib/booking-live.mjs';

const require = createRequire(import.meta.url);
// The word for spaces in the sentences: the template these servers start on (tools/lib/booking-live.mjs) says it.
const SPACES = require('../templates/project.json').words.space.many;
const SPACE_ONE = require('../templates/project.json').words.space.one;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// --- the pieces on their own ------------------------------------------------------------------------------------------
const { LinkRecords } = require('../server/share-links.js');
const auth = require('../server/auth.js');
const { cleanManifest } = require('../server/modules.js');
const { fileAllowed } = require('../server/environment-export.js');
{
  const dir = tempBase('check-booking-pages-unit');
  try {
    const key = crypto.randomBytes(32);
    let clock = Date.now();
    const seal = (t) => auth.encryptSecret(t, key);
    const open = (s) => auth.decryptSecret(s, key);
    const pages = new LinkRecords({ modulesDir: dir, folder: 'booking-pages', holder: 'person', never: true, seal, open, now: () => clock });
    const made = pages.add('calendar', 'abcd1234', { name: '', by: 'abcd1234', days: null, fields: { title: 'Talk' } });
    ok(fs.existsSync(path.join(dir, 'calendar', 'booking-pages', 'person-abcd1234.json')), 'kept in person-<key>.json');
    const disk = fs.readFileSync(pages.file('calendar', 'abcd1234'), 'utf8');
    const stored = JSON.parse(disk)[made.link.id];
    ok(!disk.includes(made.token) && stored.tokenHash === sha256(made.token) && /^aesgcm\$/.test(stored.tokenSealed), 'the token only as its hash and sealed, never as it is');
    same(pages.findByToken('calendar', made.token)?.personKey, 'abcd1234', 'found by its token, held by a person');
    same(pages.tokenOf('calendar', 'abcd1234', made.link.id), made.token, 'its maker can copy the address again');
    const other = new LinkRecords({ modulesDir: dir, folder: 'booking-pages', holder: 'person', never: true, seal, open: (s) => auth.decryptSecret(s, crypto.randomBytes(32)) });
    same(other.tokenOf('calendar', 'abcd1234', made.link.id), null, 'another key opens nothing');
    const rotated = pages.rotate('calendar', 'abcd1234', made.link.id);
    ok(rotated.token !== made.token && pages.findByToken('calendar', made.token) === null && pages.findByToken('calendar', rotated.token)?.link.id === made.link.id, 'New address: the old token ends at once, the new one opens the same page');
    same(pages.tokenOf('calendar', 'abcd1234', made.link.id), rotated.token, 'and is the one copied again');
    // A sealed copy that is not this link's token is no token.
    pages.map('calendar', 'abcd1234').get(made.link.id).tokenSealed = seal(made.token);
    same(pages.tokenOf('calendar', 'abcd1234', made.link.id), null, 'a sealed copy that does not match the hash is no token');
    const keyless = new LinkRecords({ modulesDir: dir, folder: 'booking-pages', holder: 'person', never: true, seal: () => null, open: () => null });
    assert.throws(() => keyless.add('calendar', 'efgh5678', { name: '', by: 'efgh5678', days: null }), (err) => err.status === 500);
    n += 1;
    same(fs.existsSync(path.join(dir, 'calendar', 'booking-pages', 'person-efgh5678.json')), false, 'with no key nothing is kept');
    const visits = new LinkRecords({ modulesDir: dir, folder: 'bookings', holder: 'person', never: false, now: () => clock });
    const v = visits.add('calendar', 'abcd1234', { name: '', by: 'abcd1234', ends: clock + 30 * 86400000, fields: { name: 'Ana' } });
    same([v.link.tokenSealed, visits.tokenOf('calendar', 'abcd1234', v.link.id)], [undefined, null], 'a visitor\'s link is never sealed: its token is given once');
    clock += 31 * 86400000;
    same([visits.dropAllEnded(), visits.findByToken('calendar', v.token)], [1, null], 'past its end a visitor\'s details go');
    const spaced = new LinkRecords({ modulesDir: dir, folder: 'shared-pages', never: true });
    spaced.add('travel', 'abcd1234', { name: 'x', by: 'k', days: null });
    same([spaced.forgetPerson('abcd1234'), pages.forgetSpace('abcd1234')], [0, 0], 'a person\'s erasing leaves a space\'s links, and the other way round');
    same(pages.forgetPerson('abcd1234'), 1, 'a person deleted takes their links');
    ok(fs.existsSync(spaced.file('travel', 'abcd1234')), 'the space\'s link is still there');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const manifest = (o) => [{ id: 'cal', name: 'Cal', version: '1.0.0', sdk: 1, scope: ['environment'], surfaces: { page: { entry: 'index.html' } }, permissions: [{ key: 'booking', label: 'Publish', default: { member: true, guest: true } }], hooks: { booking: true }, booking: true, ...o }, new Set(['index.html'])];
  const m = cleanManifest(...manifest({}));
  same([m.booking, m.hooks.booking, m.permissions[0].default.guest], [true, true, false], 'booking: true, its hook, its permission never a guest\'s');
  for (const [label, o, re] of [
    ['no hook', { hooks: {} }, /booking needs the "booking" hook/],
    ['no permission', { permissions: [] }, /booking needs a permission named "booking"/],
    ['no environment scope', { scope: ['space'], surfaces: { canvas: { entry: 'index.html' } } }, /booking needs the "environment" scope/],
    ['not true', { booking: { page: true } }, /booking must be true/],
  ]) {
    assert.throws(() => cleanManifest(...manifest(o)), (err) => re.test(err.message), label);
    n += 1;
  }
  same(cleanManifest(...manifest({ booking: undefined })).booking, false, 'a module without it offers none');
  same([fileAllowed('modules/calendar/booking-pages/person-abcd1234.json'), fileAllowed('modules/calendar/bookings/person-abcd1234.json'), fileAllowed('modules/calendar/data/environment.json')], [false, false, true], 'the owner\'s copy leaves the booking pages and the bookings out');
}

// --- live -------------------------------------------------------------------------------------------------------------
const base = tempBase('check-booking-pages');
let failed = false;
const servers = [];
try {
  let S = await startServer(base, 's', { AGENT_TOKENS: 'true' });
  servers.push(S);
  const call = (method, url, cookie, body, o = {}) => send(S, method, url, { cookie, body, ...o });
  const { admin, people, space, other } = await setUp(S, { switchOn: false, permitMembers: false });
  const PAGES = '/api/modules/calendar/booking-pages';
  // What host.can('booking') reads (the module's context answer, GitHub #1565): true only while the module offers booking pages here.
  const CONTEXT = '/api/modules/calendar/context';
  const canBook = async (cookie) => (await send(S, 'GET', CONTEXT, { cookie })).json?.permissions?.booking;

  // A single install with nothing set: the switch is off and every route says so.
  same((await call('GET', '/api/settings', admin)).json.settings.bookingPages, false, 'settings: bookingPages false at first');
  const OFF = { error: 'Booking pages are off in this environment.' };
  for (const [method, url, body] of [['GET', PAGES], ['POST', PAGES, { title: 'x' }], ['GET', '/api/modules/calendar/bookings']]) {
    const r = await call(method, url, admin, body);
    same([r.status, r.json], [403, OFF], `${method} ${url}, the switch off: 403`);
  }
  const listed = (await call('GET', '/api/modules', admin)).json.modules.find((x) => x.id === 'calendar');
  same([listed.booking, listed.hooks.booking, listed.sharingReasons.bookingPages], [true, true, null], 'the Calendar offers booking pages, its hook approved on install, nothing waiting');
  same((await call('PATCH', '/api/settings', people.ola.token, { bookingPages: 'yes' })).status, 400, 'the switch is true or false');
  same(await canBook(admin), false, 'the switch off: the context says no booking, even to the admin who holds the permission');
  same((await call('PATCH', '/api/settings', people.ola.token, { bookingPages: true })).json.settings?.bookingPages, true, 'an owner turns it on');
  same(await canBook(admin), true, 'the switch on: the context says booking to the admin');

  // Roles: off for members and moderators, never a guest's or an agent's.
  const roles = (await call('GET', '/api/roles', admin)).json;
  same([roles.roles.member['module.calendar.booking'], roles.roles.moderator['module.calendar.booking'], roles.roles.guest['module.calendar.booking']], [false, false, false], 'booking: off for members, moderators and guests');
  ok(roles.never.guest.includes('module.calendar.booking') && roles.never.agent.includes('module.calendar.booking'), 'never a guest\'s or an agent\'s');
  const guestOn = await call('PATCH', '/api/roles/guest', admin, { 'module.calendar.booking': true });
  ok(guestOn.status === 400 && /^Guests can never have ".+"\.$/.test(guestOn.json?.error), `Roles can't give it to guests: ${guestOn.text}`);

  // Who may.
  same((await call('PATCH', '/api/settings', admin, { agents: true })).status, 200, 'Agents on');
  const agent = (await call('POST', '/api/users', admin, { agent: true })).json.user;
  const agentToken = (await call('POST', `/api/users/${agent.key}/token`, admin, {})).json.token;
  const guestToken = (await call('POST', `/api/spaces/${space.id}/guest-link`, admin, {})).json.space.guestToken;
  const streamKey = (await call('GET', '/api/me', admin)).json.streamKey;
  for (const [label, q, cookie, status, error] of [
    ['signed out', '', null, 401, 'Sign in first.'],
    ['a guest pass', `?guest=${guestToken}`, null, 403, 'Guests can\'t publish booking pages.'],
    ['the access key', `?s=${streamKey}`, null, 403, 'The access key can\'t publish booking pages.'],
    ['a member without the permission', '', people.pat.token, 403, 'Your role can\'t publish booking pages in Calendar.'],
  ]) {
    for (const [method, url, body] of [['GET', PAGES], ['POST', PAGES, { title: 'x' }], ['GET', '/api/modules/calendar/bookings'], ['DELETE', `${PAGES}/aaaaaaaaaaaaaaaaaa`]]) {
      const r = await call(method, `${url}${q}`, cookie, body);
      same([r.status, r.json], [status, { error }], `${method} ${url}, ${label}: ${status} "${error}"`);
    }
  }
  for (const method of ['GET', 'POST']) {
    const r = await send(S, method, PAGES, { bearer: agentToken, ...(method === 'POST' ? { body: { title: 'x' } } : {}) });
    ok(r.status >= 400 && r.status < 500 && !r.json?.page && !r.json?.pages, `an agent's token can't ${method === 'GET' ? 'list' : 'make'} one: ${r.status} ${r.text}`);
  }
  const noBooking = await call('GET', '/api/modules/stream/booking-pages', admin);
  same([noBooking.status, noBooking.json], [404, { error: 'There is no such module.' }], 'a module without booking: 404');

  same(await canBook(people.pat.token), false, 'a member without the permission: the context says no booking');

  // Members given the permission in Roles.
  same((await call('PATCH', '/api/roles/member', admin, { 'module.calendar.booking': true })).status, 200, 'Roles gives members the permission');
  const pat = (method, url, body) => call(method, url, people.pat.token, body);
  same(await canBook(people.pat.token), true, 'a member with the permission: the context says booking');

  // Each field's limit.
  const good = { ...OPEN_PAGE };
  for (const [label, body, error] of [
    ['no title', { ...good, title: ' ' }, 'Give the booking page a title, up to 80 characters.'],
    ['a long title', { ...good, title: 'x'.repeat(81) }, 'Give the booking page a title, up to 80 characters.'],
    ['a title over two lines', { ...good, title: 'a\nb' }, 'Give the booking page a title, up to 80 characters.'],
    ['HTML', { ...good, description: 'see <script>x</script>' }, 'Write plain text: a booking page can\'t hold HTML.'],
    ['a long description', { ...good, description: 'x'.repeat(1001) }, 'A description can be at most 1000 characters.'],
    ['a long name', { ...good, showAs: 'x'.repeat(61) }, 'Give the name visitors see, up to 60 characters.'],
    ['a long place', { ...good, place: 'x'.repeat(301) }, 'A place can be at most 300 characters.'],
    ['no lengths', { ...good, lengths: [] }, 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.'],
    ['five lengths', { ...good, lengths: [10, 15, 20, 25, 30] }, 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.'],
    ['a length of 7', { ...good, lengths: [7] }, 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.'],
    ['a length of 245', { ...good, lengths: [245] }, 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.'],
    ['a length not in steps of 5', { ...good, lengths: [32] }, 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.'],
    ['a step of 20', { ...good, step: 20 }, 'Start times are every 15, 30 or 60 minutes.'],
    ['an unknown zone', { ...good, tz: 'Mars/Olympus' }, 'That time zone is not known.'],
    ['hours on a day that is not one', { ...good, hours: { funday: [['09:00', '10:00']] } }, 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.'],
    ['hours ending before they start', { ...good, hours: { mon: [['10:00', '09:00']] } }, 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.'],
    ['overlapping hours', { ...good, hours: { mon: [['09:00', '12:00'], ['11:00', '13:00']] } }, 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.'],
    ['five spans a day', { ...good, hours: { mon: [['01:00', '02:00'], ['03:00', '04:00'], ['05:00', '06:00'], ['07:00', '08:00'], ['09:00', '10:00']] } }, 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.'],
    ['hours as 9am', { ...good, hours: { mon: [['9am', '5pm']] } }, 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.'],
    ['no hours at all', { ...good, hours: {} }, 'Give at least one span of working hours.'],
    ['a gap of 121', { ...good, before: 121 }, 'A gap before or after a meeting is 0 to 120 minutes.'],
    ['a gap of -1', { ...good, after: -1 }, 'A gap before or after a meeting is 0 to 120 minutes.'],
    ['notice of 15 days', { ...good, notice: 15 * 1440 }, 'The least notice is 0 to 14 days, given in minutes.'],
    ['91 days ahead', { ...good, ahead: 91 }, 'How far ahead is 1 to 90 days.'],
    ['0 days ahead', { ...good, ahead: 0 }, 'How far ahead is 1 to 90 days.'],
    ['21 a day', { ...good, perDay: 21 }, 'At most a day is left empty, or 1 to 20.'],
    ['a calendar not theirs', { ...good, blocks: { external: ['nope'] } }, 'Calendars that block time must be your own other calendars.'],
    ['a space they are not in', { ...good, blocks: { spaces: [other.id] } }, `${SPACES[0].toUpperCase()}${SPACES.slice(1)} that block time must be ${SPACES} you are in.`],
    ['six questions', { ...good, questions: Array.from({ length: 6 }, (_, i) => ({ label: `Q${i}` })) }, 'A booking page asks at most 5 questions.'],
    ['a long question', { ...good, questions: [{ label: 'x'.repeat(121) }] }, 'Give each question its words, up to 120 characters.'],
    ['a question twice', { ...good, questions: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }, 'A question\'s id is up to 12 lowercase letters and digits, each once.'],
    ['a website on http', { ...good, origins: ['http://example.com'] }, 'A website is the start of its address, such as https://example.com, at most 5.'],
    ['a website with a path', { ...good, origins: ['https://example.com/page'] }, 'A website is the start of its address, such as https://example.com, at most 5.'],
    ['six websites', { ...good, origins: ['a', 'b', 'c', 'd', 'e', 'f'].map((h) => `https://${h}.example.com`) }, 'A website is the start of its address, such as https://example.com, at most 5.'],
    ['an unknown field', { ...good, password: 'x' }, 'A booking page can\'t take "password".'],
    ['a list', [good], 'Send the booking page as JSON.'],
  ]) {
    const r = await pat('POST', PAGES, body);
    same([r.status, r.json], [400, { error }], `${label}: 400 "${error}"`);
  }
  same((await pat('GET', PAGES)).json, { pages: [] }, 'nothing refused was kept');

  // The defaults.
  const bare = await pat('POST', PAGES, { title: 'Quick chat' });
  same(bare.status, 201, `a page with only a title: ${bare.text}`);
  const d = bare.json.page;
  same(d.space, null, 'a page made with no space belongs to none');
  same([d.showAs, d.on, d.lengths, d.step, d.tz, d.before, d.after, d.notice, d.ahead, d.perDay, d.blocks, d.place, d.questions, d.origins, d.hours.mon, d.hours.sat],
    ['Pat', true, [30], 30, 'UTC', 0, 0, 240, 60, null, { external: [], spaces: [] }, '', [], [], [['09:00', '17:00']], []], 'the defaults: the first name, 30 minutes every 30, weekdays 9 to 5, 4 hours\' notice, 60 days ahead');

  // Made, listed, copied again.
  const made = await pat('POST', PAGES, { ...good, blocks: { spaces: [space.id] }, origins: ['https://Example.com/'] });
  same(made.status, 201, `a page: ${made.text}`);
  same(Object.keys(made.json).sort(), ['embed', 'page', 'url'], 'it answers the page, its address and its embed address');
  same(made.json.embed, `/embed/${made.json.url.slice('/shared/'.length)}`, 'the embed address is /embed/<the same token> (step 8)');
  const P = made.json.page;
  const T = made.json.url.slice('/shared/'.length);
  ok(/^\/shared\/[A-Za-z0-9_-]{43}$/.test(made.json.url), 'the address is /shared/<token>');
  same(Object.keys(P).sort(), ['after', 'ahead', 'at', 'before', 'blocks', 'coming', 'description', 'hours', 'id', 'lengths', 'notice', 'on', 'opened', 'origins', 'perDay', 'place', 'questions', 'showAs', 'space', 'step', 'title', 'tz', 'updated'], 'the page as its maker sees it');
  same([P.blocks, P.origins, P.questions, P.coming, P.opened], [{ external: [], spaces: [space.id] }, ['https://example.com'], [{ id: 'topic', label: 'What about?', long: false, needed: true }], 0, 0], 'its fields as kept');
  const file = path.join(S.dataDir, 'modules', 'calendar', 'booking-pages', `person-${people.pat.key}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'))[P.id];
  ok(stored.tokenHash === sha256(T) && /^aesgcm\$/.test(stored.tokenSealed) && !fs.readFileSync(file, 'utf8').includes(T), 'kept: the hash and the sealed token, never the token');
  ok(!JSON.stringify((await pat('GET', PAGES)).json).includes(T) && !/tokenHash|tokenSealed/.test(JSON.stringify((await pat('GET', PAGES)).json)), 'the list holds neither the token nor its hash');
  same((await pat('GET', `${PAGES}/${P.id}/address`)).json, { url: made.json.url, embed: made.json.embed }, 'its maker copies the address and the embed address again');
  const NO_PAGE = { error: 'There is no such booking page.' };
  for (const [method, url, body] of [['GET', `${PAGES}/${P.id}/address`], ['PUT', `${PAGES}/${P.id}`, { title: 'Mine now' }], ['POST', `${PAGES}/${P.id}/new-address`], ['DELETE', `${PAGES}/${P.id}`]]) {
    const r = await call(method, url, people.mo.token, body);
    same([r.status, r.json], [404, NO_PAGE], `another person's page, ${method}: 404`);
  }
  const asOwner = await call('GET', `${PAGES}/${P.id}/address`, people.ola.token);
  same([asOwner.status, asOwner.json], [404, NO_PAGE], 'not even an owner copies someone else\'s address');
  same((await call('GET', PAGES, people.mo.token)).json, { pages: [] }, 'another person lists only their own');
  same((await send(S, 'GET', `/api/shared/${T}`)).json.kind, 'booking-page', 'the address opens');

  // Changed, paused, New address.
  const changed = await pat('PUT', `${PAGES}/${P.id}`, { title: 'Talk with Pat', lengths: [15, 45] });
  same([changed.status, changed.json.page.title, changed.json.page.lengths, changed.json.page.place], [200, 'Talk with Pat', [15, 45], OPEN_PAGE.place], 'a change sets only the fields sent');
  same((await pat('PUT', `${PAGES}/${P.id}`, { step: 7 })).json, { error: 'Start times are every 15, 30 or 60 minutes.' }, 'a wrong change is refused');
  same((await pat('GET', PAGES)).json.pages.find((p) => p.id === P.id).step, 30, 'and nothing of it kept');
  same((await pat('PUT', `${PAGES}/${P.id}`, { on: false })).json.page.on, false, 'paused');
  same((await send(S, 'GET', `/api/shared/${T}`)).json, ENDED, 'a paused page answers as ended');
  same((await pat('PUT', `${PAGES}/${P.id}`, { on: true })).json.page.on, true, 'on again');
  const fresh = await pat('POST', `${PAGES}/${P.id}/new-address`);
  const T2 = fresh.json.url.slice('/shared/'.length);
  ok(fresh.status === 200 && T2 !== T, 'New address answers a new address');
  same(fresh.json, { url: `/shared/${T2}`, embed: `/embed/${T2}` }, 'and its embed address');
  same([(await send(S, 'GET', `/api/shared/${T}`)).json, (await send(S, 'GET', `/api/shared/${T2}`)).json.kind], [ENDED, 'booking-page'], 'the old address ends at once, the new one opens');
  same((await pat('GET', `${PAGES}/${P.id}/address`)).json.url, fresh.json.url, 'and the new one is copied again');

  const second = (await call('POST', '/api/spaces', admin, { name: 'Second', members: [people.pat.key] })).json.space;
  // A page of a space (#1389): `space` is set when the page is made, a space the person is in, and never changes.
  const SPACE_SAY = `A booking page can belong only to a ${SPACE_ONE} you are in.`;
  const FIXED_SAY = `A booking page's ${SPACE_ONE} is set when it is made and can't be changed.`;
  for (const [label, space] of [['one they are not in', other.id], ['the Lobby', 'lobby'], ['one that does not exist', 'nosuchspace'], ['not a string', 7], ['an empty id', '']]) {
    const r = await pat('POST', PAGES, { ...good, space });
    same([r.status, r.json], [400, { error: SPACE_SAY }], `a page for ${label}: 400 "${SPACE_SAY}"`);
  }
  const sp = await pat('POST', PAGES, { title: 'Studio hours', space: space.id });
  same(sp.status, 201, `a page for a space they are in: ${sp.text}`);
  const SP = sp.json.page;
  same([SP.space, SP.blocks.spaces], [space.id, []], 'it keeps its space on the page (the space is not ticked for it)');
  same((await pat('POST', PAGES, { title: 'No space', space: null })).json.page.space, null, 'space: null is no space');
  const spStored = JSON.parse(fs.readFileSync(path.join(S.dataDir, 'modules', 'calendar', 'booking-pages', `person-${people.pat.key}.json`), 'utf8'))[SP.id];
  same(spStored.space, space.id, 'and keeps it on disk');
  const listAll = (await pat('GET', PAGES)).json.pages;
  const listIn = (await pat('GET', `${PAGES}?space=${space.id}`)).json.pages;
  ok(listAll.length > 1 && listAll.some((x) => x.space === null), 'with no space asked, every page of the person is listed');
  same(listIn.map((x) => x.id), [SP.id], 'asked for a space, only that space\'s pages');
  same((await pat('GET', `${PAGES}?space=${second.id}`)).json, { pages: [] }, 'a space they are in with no pages: none');
  for (const [label, q] of [['one they are not in', other.id], ['the Lobby', 'lobby'], ['one that does not exist', 'nosuchspace']]) {
    const r = await pat('GET', `${PAGES}?space=${q}`);
    same([r.status, r.json], [400, { error: SPACE_SAY }], `pages of ${label}: 400`);
  }
  same((await pat('GET', `${PAGES}?space=${space.id}&space=${second.id}`)).status, 400, 'two spaces at once are refused');
  same((await pat('PUT', `${PAGES}/${SP.id}`, { title: 'Studio hours 2', space: space.id })).json.page.space, space.id, 'a change that names its own space again is fine');
  same((await pat('PUT', `${PAGES}/${SP.id}`, { title: 'Studio hours 3' })).json.page.space, space.id, 'a change that leaves space out keeps it');
  for (const [label, id, body] of [['another space', SP.id, { space: second.id }], ['no space', SP.id, { space: null }], ['an empty space', SP.id, { space: '' }], ['a space on a page with none', d.id, { space: space.id }]]) {
    const r = await pat('PUT', `${PAGES}/${id}`, body);
    same([r.status, r.json], [400, { error: FIXED_SAY }], `a change naming ${label}: 400`);
  }
  same((await pat('GET', PAGES)).json.pages.find((x) => x.id === SP.id).space, space.id, 'and its space is kept');
  same((await pat('PUT', `${PAGES}/${d.id}`, { space: null })).status, 200, 'a page with none may say none again');
  // The page of a space, a person's own: another person lists none of it, even for their own space.
  same((await call('GET', `${PAGES}?space=${space.id}`, people.mo.token)).json, { pages: [] }, 'another person in that space lists none of it');

  // At most 10.
  for (let i = (await pat('GET', PAGES)).json.pages.length; i < 10; i += 1) same((await pat('POST', PAGES, { title: `Page ${i}` })).status, 201, `page ${i + 1}`);
  const eleventh = await pat('POST', PAGES, { title: 'One too many' });
  same([eleventh.status, eleventh.json], [429, { error: 'You already have 10 booking pages. Delete one first.' }], 'the 11th: 429');
  same((await pat('DELETE', `${PAGES}/${d.id}`)).json, { ok: true }, 'Delete');
  same((await pat('GET', PAGES)).json.pages.length, 9, 'one fewer');
  same((await pat('DELETE', `${PAGES}/${d.id}`)).json, NO_PAGE, 'deleted twice: 404');

  // An owner may always, whatever Roles says.
  same((await call('PATCH', '/api/roles/member', admin, { 'module.calendar.booking': false })).status, 200, 'Roles takes it from members');
  same((await pat('GET', PAGES)).json, { error: 'Your role can\'t publish booking pages in Calendar.' }, 'a member without it is refused again');
  same((await send(S, 'GET', `/api/shared/${T2}`)).json, ENDED, 'and their page no longer opens');
  const olaPage = await call('POST', PAGES, people.ola.token, { ...good, showAs: 'Ola' });
  same(olaPage.status, 201, 'an owner may always');
  const OT = olaPage.json.url.slice('/shared/'.length);
  same((await call('PATCH', '/api/roles/member', admin, { 'module.calendar.booking': true })).status, 200, 'and gives it back');
  same((await send(S, 'GET', `/api/shared/${T2}`)).json.kind, 'booking-page', 'their page opens again');

  // The bookings list.
  same((await pat('GET', '/api/modules/calendar/bookings')).json, { bookings: [] }, 'no bookings yet');
  same((await pat('GET', '/api/modules/calendar/bookings?from=2026-02-30')).json, { error: 'from and to are dates, such as 2026-12-01.' }, 'a day that does not exist is refused');
  same((await pat('DELETE', '/api/modules/calendar/bookings/aaaaaaaaaaaaaaaaaa')).json, { error: 'There is no such booking.' }, 'no such booking: 404');

  // The switch off stops everything and keeps it; on again, back.
  same((await call('PATCH', '/api/settings', admin, { bookingPages: false })).status, 200, 'the switch off');
  same([(await send(S, 'GET', `/api/shared/${T2}`)).json, (await pat('GET', PAGES)).json], [ENDED, OFF], 'the address answers as ended, the routes refuse');
  same([await canBook(people.pat.token), await canBook(admin)], [false, false], 'the switch off: the context says no booking to anyone');
  same((await call('PATCH', '/api/settings', admin, { bookingPages: true })).status, 200, 'on again');
  same((await send(S, 'GET', `/api/shared/${T2}`)).json.kind, 'booking-page', 'and the page is back');
  same(await canBook(people.pat.token), true, 'on again: the context says booking');

  // The hook not approved: as an update that newly asks for it leaves it (the registry edited, then a restart).
  await S.stop();
  const regFile = path.join(S.dataDir, 'modules', 'registry.json');
  const reg = JSON.parse(fs.readFileSync(regFile, 'utf8'));
  reg.modules.calendar.approved.hooks = reg.modules.calendar.approved.hooks.filter((h) => h !== 'booking');
  fs.writeFileSync(regFile, JSON.stringify(reg));
  S = await startServer(base, 's', { AGENT_TOKENS: 'true' }, { dataDir: S.dataDir });
  servers.push(S);
  const notApproved = await send(S, 'GET', PAGES, { cookie: people.pat.token });
  same([notApproved.status, notApproved.json], [403, { error: 'this module is not approved for the booking hook yet; an owner approves its update in Manage > Modules' }], 'the hook not approved: 403');
  same((await send(S, 'GET', `/api/shared/${OT}`)).json, ENDED, 'and no page opens');
  same([await canBook(people.pat.token), await canBook(admin)], [false, false], 'the hook not approved: the context says no booking');
  const waits = (await send(S, 'GET', '/api/modules', { cookie: admin })).json.modules.find((x) => x.id === 'calendar').sharingReasons.bookingPages;
  same(waits?.hooks, ['booking'], 'Calendar sharing says the switch waits on the hook');
  same((await send(S, 'PATCH', '/api/modules/calendar', { cookie: admin, body: { enabled: false } })).status, 200, 'the Calendar off');
  same((await send(S, 'GET', PAGES, { cookie: people.pat.token })).status, 404, 'off: no such module');
  same((await send(S, 'PATCH', '/api/modules/calendar', { cookie: admin, body: { enabled: true } })).status, 200, 'and on again, which approves its hooks');
  same([(await send(S, 'GET', PAGES, { cookie: people.pat.token })).json.pages.length, (await send(S, 'GET', `/api/shared/${OT}`)).json.kind], [9, 'booking-page'], 'turned off and on, the records stayed and open again');

  // A person deleted takes theirs.
  same((await send(S, 'DELETE', `/api/users/${people.pat.key}`, { cookie: admin })).status, 200, 'pat deleted');
  ok(!fs.existsSync(file), 'their booking pages are gone from the disk');
  same((await send(S, 'GET', `/api/shared/${T2}`)).json, ENDED, 'and their address answers as ended');
} catch (err) {
  failed = true;
  console.error(err);
  for (const s of servers) console.error(`--- server output (last 3000) ---\n${s.out().slice(-3000)}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`check-booking-pages: ${n} checks passed`);
