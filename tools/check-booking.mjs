#!/usr/bin/env node
/*
 * check-booking.mjs -- booking, public (documentation/plans/plan-booking-pages.md, step 4; server/booking.js on the shared
 * link door, server/share-links.js, and free and busy, server/busy-times.js), live against a throwaway server (DATA_DIR
 * under the temp folder, no LiveKit) whose calendar reads go to a local stand-in (tools/fixtures/calendars-net.cjs).
 *   - A booking page's link: its answer's exact fields (no place, no person's key) and headers; no session and a
 *     stranger's session alike; free times shaped by the person's bookings, their ticked other calendar (a busy event, a
 *     "Show as free" one, a default all-day event and a busy all-day day) and their ticked space's timed events (a weekly
 *     repeat; an all-day event and an unticked space's events left free), with no title, calendar or space name in any
 *     answer; in the visitor's zone; across a daylight saving change (a second server whose clock stands ten days before
 *     Lisbon's next one, tools/fixtures/clock-shift.cjs); each refusal.
 *   - Book: the honeypot, a stamp too new, too old, made up or another link's; each field refused with its sentence; a busy
 *     or off-grid time 409; one booked; two visitors at once for one time give one 201 and one 409, on one page and across
 *     two pages of one person; the answers of two bookings alike whatever the email.
 *   - The visitor's link: its fields, the calendar file read back with server/ics-read.js, its own time free for a move,
 *     a move keeping the link, a move to a taken time 409, Cancel; the person's list, their notices, their cancel with a
 *     note shown on the visitor's link.
 *   - Every link that does not open answers the same: unknown, malformed, paused, New address, a page link on a visitor's
 *     route and the other way round, the switch off, the Calendar off; a deleted page's bookings still open.
 *   - Each limit answers 429 with Retry-After: bookings an hour per address, free times a minute per address, bookings a
 *     day per page, changes an hour per visitor's link.
 *   - No token, visitor's name or email in the server log or the server's output.
 *   - After a restart: a booking past its removal day is gone from the disk; one past its change time can't be changed.
 * Not checked here: the public page in a browser (step 5), a real outside calendar, a real proxy's TRUST_PROXY_HOPS.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { startServer, send, setUp, tempBase, sleep, dayFromNow, allText, ENDED, OPEN_PAGE } from './lib/booking-live.mjs';

const require = createRequire(import.meta.url);
const { readCalendar } = require('../server/ics-read.js');
const { makeStamp } = require('../server/booking.js');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const RELOAD = { error: 'That could not be booked. Reload the page and try again.' };
const TAKEN = { error: 'That time was just taken. Pick another.' };
const TOO_MANY = { error: 'Too many tries. Wait a while and try again.' };

// Day D is three days ahead (UTC); the stand-in's calendar and the space's events sit on it and the days after.
const D = dayFromNow(3);
const plus = (day, k) => new Date(Date.parse(`${day}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const t = (day, hm) => `${day}T${hm}:00.000Z`;
const icsTime = (day, hm) => `${day.replace(/-/g, '')}T${hm.replace(':', '')}00Z`;
const CAL = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stand-in//EN',
  'BEGIN:VEVENT', 'UID:dentist', `DTSTART:${icsTime(D, '10:00')}`, `DTEND:${icsTime(D, '11:00')}`, 'SUMMARY:Secret dentist', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:lunch', `DTSTART:${icsTime(D, '12:00')}`, `DTEND:${icsTime(D, '13:00')}`, 'TRANSP:TRANSPARENT', 'SUMMARY:Free lunch', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:maybe', `DTSTART;VALUE=DATE:${plus(D, 1).replace(/-/g, '')}`, `DTEND;VALUE=DATE:${plus(D, 2).replace(/-/g, '')}`, 'SUMMARY:Holiday maybe', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:away', `DTSTART;VALUE=DATE:${plus(D, 2).replace(/-/g, '')}`, `DTEND;VALUE=DATE:${plus(D, 3).replace(/-/g, '')}`, 'TRANSP:OPAQUE', 'SUMMARY:Away all day', 'END:VEVENT',
  'END:VCALENDAR', '',
].join('\r\n');
const stand = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(CAL); });
await new Promise((r) => stand.listen(0, '127.0.0.1', r));

const base = tempBase('check-booking');
let failed = false;
const servers = [];
let ipN = 0;
const nextIp = () => { ipN += 1; return `10.${(ipN >> 16) & 255}.${(ipN >> 8) & 255}.${ipN & 255}`; };
try {
  const ENV = { CHECK_STUB_PORT: String(stand.address().port) };
  let S = await startServer(base, 'b', ENV);
  servers.push(S);
  const call = (method, url, cookie, body) => send(S, method, url, { cookie, body });
  // A public request, from a new address each time unless one is given.
  const pub = (method, url, body, o = {}) => send(S, method, url, { body, ip: o.ip || nextIp(), cookie: o.cookie });
  const { admin, people, space, other: elsewhere } = await setUp(S);
  same((await call('PATCH', '/api/settings', admin, { otherCalendars: true })).status, 200, 'other calendars on');
  const second = (await call('POST', '/api/spaces', admin, { name: 'Second', members: [people.pat.key] })).json.space;
  const added = await call('POST', '/api/me/external-calendars', people.pat.token, { name: 'Work', url: 'https://cal.example.com/pat.ics' });
  same(added.status, 201, `pat's other calendar is read: ${added.text}`);
  const calId = added.json.calendar.id;
  const putEvent = (sp, id, value) => call('PUT', `/api/modules/calendar/data/event:${id}?scope=space&space=${sp}`, people.pat.token, { value: { id, desc: '', remind: null, repeat: null, by: people.pat.key, tz: 'UTC', allDay: false, ...value } });
  for (const [sp, id, value] of [
    [space.id, 'board', { title: 'Secret board meeting', start: t(D, '14:00'), end: t(D, '15:00') }],
    [space.id, 'standup', { title: 'Weekly standup', start: t(plus(D, -7), '16:00'), end: t(plus(D, -7), '16:30'), repeat: { every: 'week', until: null } }],
    [space.id, 'allday', { title: 'Space all day', start: plus(D, 3), end: null, allDay: true }],
    [second.id, 'elsewhere', { title: 'Unticked thing', start: t(D, '18:00'), end: t(D, '19:00') }],
  ]) same((await putEvent(sp, id, value)).status, 200, `the space event ${id}`);

  const PAGES = '/api/modules/calendar/booking-pages';
  const makePage = async (who, fields) => {
    const r = await call('POST', PAGES, people[who].token, fields);
    assert.equal(r.status, 201, r.text);
    return { page: r.json.page, token: r.json.url.slice('/shared/'.length) };
  };
  const A = await makePage('pat', { ...OPEN_PAGE, blocks: { external: [calId], spaces: [space.id] } });
  const B = await makePage('pat', { ...OPEN_PAGE, title: 'Other talk', questions: [], blocks: { external: [], spaces: [] } });
  const slots = async (token, from, to, length = 30, extra = '', o = {}) => pub('GET', `/api/shared/${token}/slots?from=${from}&to=${to}&length=${length}${extra}`, undefined, o);

  // --- the page's answer --------------------------------------------------------------------------------------------
  const first = await pub('GET', `/api/shared/${A.token}`);
  same(first.status, 200, `the page opens with no session: ${first.text}`);
  same(Object.keys(first.json).sort(), ['ahead', 'description', 'kind', 'lengths', 'origins', 'questions', 'showAs', 'stamp', 'step', 'title', 'tz'], 'the answer: exactly these fields (the place only after booking; the origins the embed may be framed by, step 8)');
  same([first.json.kind, first.json.title, first.json.showAs, first.json.lengths, first.json.tz, first.json.questions], ['booking-page', 'Talk', 'Pat', [30, 60], 'UTC', [{ id: 'topic', label: 'What about?', long: false, needed: true }]], 'its fields');
  ok(!first.text.includes(people.pat.key) && !first.text.includes('call.example.com'), 'no person\'s key and no place');
  for (const [h, v] of [['x-robots-tag', 'noindex, nofollow'], ['cache-control', 'private, no-store'], ['referrer-policy', 'no-referrer'], ['x-content-type-options', 'nosniff']]) same(first.headers[h], v, `the answer's ${h}`);
  const asStranger = await pub('GET', `/api/shared/${A.token}`, undefined, { cookie: people.mo.token });
  const { stamp: _s1, ...firstRest } = first.json;
  const { stamp: _s2, ...strangerRest } = asStranger.json;
  same(strangerRest, firstRest, 'a stranger\'s session answers the same as none');
  const shell = await pub('GET', `/shared/${A.token}`);
  same([shell.status, shell.headers['x-frame-options'], shell.headers['x-robots-tag']], [200, 'DENY', 'noindex, nofollow'], 'the page itself: not framed, not indexed');

  // --- free times ---------------------------------------------------------------------------------------------------
  const dayD = await slots(A.token, D, D);
  same(dayD.status, 200, dayD.text);
  const have = new Set(dayD.json.slots);
  for (const [hm, want, why] of [
    ['09:30', true, 'just before the other calendar\'s busy event'], ['10:00', false, 'a busy event in the other calendar'], ['10:30', false, 'still the busy event'],
    ['11:00', true, 'right after it'], ['12:00', true, 'a "Show as free" event blocks nothing'], ['14:00', false, 'the ticked space\'s timed event'],
    ['14:30', false, 'still the space\'s event'], ['16:00', false, 'the space\'s weekly repeat'], ['16:30', true, 'after the repeat'], ['18:00', true, 'an unticked space blocks nothing'],
  ]) same(have.has(t(D, hm)), want, `${hm} on day D: ${want ? 'free' : 'busy'} (${why})`);
  same(dayD.json.slots.length, 48 - 5, 'the rest of the day is free');
  same((await slots(A.token, plus(D, 1), plus(D, 1))).json.slots.length, 48, 'a default all-day event blocks nothing');
  same((await slots(A.token, plus(D, 2), plus(D, 2))).json.slots.length, 0, 'a busy all-day event blocks the whole day');
  same((await slots(A.token, plus(D, 3), plus(D, 3))).json.slots.length, 48, 'a space\'s all-day event blocks nothing');
  same(new Set((await slots(B.token, D, D)).json.slots).has(t(D, '10:00')), true, 'another page that ticks nothing is not blocked by them');
  const sixty = new Set((await slots(A.token, D, D, 60)).json.slots);
  same([sixty.has(t(D, '09:00')), sixty.has(t(D, '09:30')), sixty.has(t(D, '11:00'))], [true, false, true], 'an hour\'s meeting: no start that runs into the busy event');
  const words = JSON.stringify([dayD.json, first.json]);
  ok(!/Secret|dentist|lunch|Holiday|Away|board|standup|Studio|Second|Work/.test(words), 'no title, calendar or space name in any answer');

  // In the visitor's zone: the day D in New York runs from its local midnight.
  const nyOffset = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms; };
  const nyStart = Date.parse(`${D}T00:00:00Z`) - nyOffset(Date.parse(`${D}T12:00:00Z`));
  const ny = await slots(A.token, D, D, 30, '&tz=America/New_York');
  const utcTwo = [...(await slots(A.token, D, plus(D, 1))).json.slots].filter((s) => Date.parse(s) >= nyStart && Date.parse(s) < nyStart + 86400000);
  same(ny.json.slots, utcTwo, 'asked in New York time, the free times of that day in New York');

  // Refusals of an ask for free times.
  for (const [label, q, error] of [
    ['a length not offered', `from=${D}&to=${D}&length=45`, 'That length is not offered here.'],
    ['a day that is not one', `from=${D.slice(0, 8)}32&to=${D}&length=30`, 'from and to are dates, such as 2026-12-01.'],
    ['no days', 'length=30', 'from and to are dates, such as 2026-12-01.'],
    ['to before from', `from=${D}&to=${plus(D, -1)}&length=30`, 'to comes after from.'],
    ['43 days', `from=${D}&to=${plus(D, 42)}&length=30`, 'Ask for at most 42 days at a time.'],
    ['an unknown zone', `from=${D}&to=${D}&length=30&tz=Mars/Base`, 'That time zone is not known.'],
  ]) {
    const r = await pub('GET', `/api/shared/${A.token}/slots?${q}`);
    same([r.status, r.json], [400, { error }], `slots with ${label}: 400`);
  }
  same((await slots(A.token, plus(D, 70), plus(D, 70))).json.slots, [], 'past how far ahead: nothing');

  // --- book --------------------------------------------------------------------------------------------------------
  const appFile = JSON.parse(fs.readFileSync(path.join(S.dataDir, 'app.json'), 'utf8'));
  const secret = appFile.secrets.session;
  const freshStamp = (await pub('GET', `/api/shared/${A.token}`)).json.stamp;
  const bStamp = (await pub('GET', `/api/shared/${B.token}`)).json.stamp;
  const good = (o = {}) => ({ start: t(D, '09:00'), length: 30, name: 'Ana Visitor', email: 'ana.visitor@example.com', answers: { topic: 'Rome trip' }, tz: 'Europe/Lisbon', stamp: freshStamp, website: '', ...o });
  const book = (token, body, o) => pub('POST', `/api/shared/${token}/book`, body, o);
  same([(await book(A.token, good())).status, (await book(A.token, good())).json], [400, RELOAD], 'a stamp under three seconds old is refused');
  await sleep(3200);
  for (const [label, body] of [
    ['the honeypot filled', good({ website: 'http://spam.example' })],
    ['no stamp', good({ stamp: undefined })],
    ['a made-up stamp', good({ stamp: `${Date.now() - 10000}.${'A'.repeat(43)}` })],
    ['a stamp from another link', good({ stamp: makeStamp(secret, '', sha256(B.token), Date.now() - 10000) })],
    ['a stamp over an hour old', good({ stamp: makeStamp(secret, '', sha256(A.token), Date.now() - 61 * 60000) })],
    ['an unknown field', { ...good(), admin: true }],
  ]) {
    const r = await book(A.token, body);
    same([r.status, r.json], [400, RELOAD], `${label}: 400`);
  }
  for (const [label, body, error] of [
    ['no name', good({ name: '  ' }), 'Give your name, up to 100 characters.'],
    ['a long name', good({ name: 'x'.repeat(101) }), 'Give your name, up to 100 characters.'],
    ['no email', good({ email: undefined }), 'Give your email address, such as ana@example.com.'],
    ['a bad email', good({ email: 'ana at example' }), 'Give your email address, such as ana@example.com.'],
    ['a needed answer left out', good({ answers: {} }), 'Answer "What about?", in up to 1000 characters.'],
    ['an answer over 1000', good({ answers: { topic: 'x'.repeat(1001) } }), 'Answer "What about?", in up to 1000 characters.'],
    ['an answer to no question', good({ answers: { topic: 'x', other: 'y' } }), 'That answer is for a question this page does not ask.'],
    ['HTML in an answer', good({ answers: { topic: '<img src=x onerror=alert(1)>' } }), 'Write plain text: a booking page can\'t hold HTML.'],
    ['a length not offered', good({ length: 45 }), 'That length is not offered here.'],
    ['no time', good({ start: 'soon' }), 'Pick a time to book.'],
    ['an unknown zone', good({ tz: 'Mars/Base' }), 'That time zone is not known.'],
  ]) {
    const r = await book(A.token, body);
    same([r.status, r.json], [400, { error }], `${label}: 400`);
  }
  for (const [label, start] of [['a busy time', t(D, '10:00')], ['a time off the grid', t(D, '09:10')], ['a time in the past', new Date(Date.now() - 3600000).toISOString()]]) {
    const r = await book(A.token, good({ start }));
    same([r.status, r.json], [409, TAKEN], `${label}: 409`);
  }
  const booked = await book(A.token, good());
  same(booked.status, 201, `booked: ${booked.text}`);
  same(Object.keys(booked.json).sort(), ['booking', 'calendarFile', 'manage'], 'the answer: the meeting, the private link and the calendar file');
  same(booked.json.booking, { title: 'Talk', showAs: 'Pat', start: t(D, '09:00'), end: t(D, '09:30'), place: OPEN_PAGE.place }, 'the meeting, with the place now');
  const V = booked.json.manage.slice('/shared/'.length);
  ok(/^[A-Za-z0-9_-]{43}$/.test(V) && booked.json.calendarFile === `/api/shared/${V}/calendar.ics`, 'the private link and the calendar file');
  same([(await book(A.token, good())).status, (await book(A.token, good())).json], [409, TAKEN], 'the same time again: 409');
  const afterBooked = new Set((await slots(A.token, D, D)).json.slots);
  same([afterBooked.has(t(D, '09:00')), afterBooked.has(t(D, '08:30'))], [false, true], 'the booked time is gone from the free times');
  same(new Set((await slots(A.token, D, D, 60)).json.slots).has(t(D, '08:30')), false, 'and an hour\'s meeting can\'t run into it');
  same(new Set((await slots(B.token, D, D)).json.slots).has(t(D, '09:00')), false, 'nor is it free on the person\'s other page');
  // The answers of two bookings are alike whatever the email: nothing is matched to an account.
  const other = await book(B.token, good({ start: t(D, '19:00'), email: 'admin@localhost.example', answers: undefined, stamp: bStamp }));
  same([other.status, Object.keys(other.json).sort(), Object.keys(other.json.booking).sort()], [201, Object.keys(booked.json).sort(), Object.keys(booked.json.booking).sort()], 'another email answers the same shape');

  // Two visitors at once for one time.
  const race = await Promise.all([book(A.token, good({ start: t(D, '20:00') })), book(A.token, good({ start: t(D, '20:00'), name: 'Bo' }))]);
  same(race.map((r) => r.status).sort(), [201, 409], 'two at once for one time: one 201 and one 409');
  same(race.find((r) => r.status === 409).json, TAKEN, 'the other is told it was just taken');
  const across = await Promise.all([book(A.token, good({ start: t(D, '21:00') })), book(B.token, good({ start: t(D, '21:00'), answers: undefined, stamp: bStamp }))]);
  same(across.map((r) => r.status).sort(), [201, 409], 'the same across two pages of one person');
  const listed = (await call('GET', '/api/modules/calendar/bookings', people.pat.token)).json.bookings;
  same(listed.filter((b) => b.start === t(D, '20:00') || b.start === t(D, '21:00')).length, 2, 'exactly one booking kept for each');

  // --- the visitor's link -------------------------------------------------------------------------------------------
  const mine = await pub('GET', `/api/shared/${V}`);
  same(Object.keys(mine.json).sort(), ['canChange', 'canMove', 'cancelledBy', 'end', 'kind', 'length', 'name', 'note', 'place', 'showAs', 'stamp', 'start', 'state', 'title'], 'the visitor\'s link: exactly these fields');
  same([mine.json.kind, mine.json.state, mine.json.name, mine.json.canChange, mine.json.canMove, mine.json.start, mine.json.length], ['booking', 'booked', 'Ana Visitor', true, true, t(D, '09:00'), 30], 'its meeting');
  ok(!mine.text.includes('ana.visitor@example.com'), 'not even the visitor\'s own email is answered back');
  const file = await pub('GET', `/api/shared/${V}/calendar.ics`);
  same([file.status, file.headers['content-type'], file.headers['content-disposition'], file.headers['x-robots-tag']], [200, 'text/calendar; charset=utf-8', 'attachment; filename="meeting.ics"', 'noindex, nofollow'], 'the calendar file, as a download');
  const back = readCalendar(file.bytes.toString(), { from: Date.now(), to: Date.now() + 30 * 86400000, tz: 'UTC' });
  same(back.map((e) => [e.title, e.start, e.end]), [['Talk with Pat', t(D, '09:00'), t(D, '09:30')]], 'and it reads back as the one meeting');
  same(new Set((await slots(V, D, D)).json.slots).has(t(D, '09:00')), true, 'its own time is free for a move');
  same(new Set((await slots(V, D, D)).json.slots).has(t(D, '10:00')), false, 'a busy time is not');
  const moveStamp = mine.json.stamp;
  // Wrong routes for each kind answer as ended.
  same((await book(V, good())).json, ENDED, 'a visitor\'s link can\'t book');
  same((await pub('POST', `/api/shared/${A.token}/move`, { start: t(D, '11:00'), stamp: moveStamp })).json, ENDED, 'a page\'s link can\'t move');
  same((await pub('POST', `/api/shared/${A.token}/cancel`)).json, ENDED, 'nor cancel');
  same((await pub('GET', `/api/shared/${A.token}/calendar.ics`)).json, ENDED, 'nor give a calendar file');
  await sleep(3200);
  same((await pub('POST', `/api/shared/${V}/move`, { start: t(D, '20:00'), stamp: moveStamp })).json, TAKEN, 'a move to a taken time: 409');
  same((await pub('POST', `/api/shared/${V}/move`, { start: t(D, '11:30'), stamp: 'x' })).json, RELOAD, 'a move needs its stamp');
  const moved = await pub('POST', `/api/shared/${V}/move`, { start: t(D, '11:30'), stamp: moveStamp });
  same([moved.status, moved.json], [200, { booking: { title: 'Talk', showAs: 'Pat', start: t(D, '11:30'), end: t(D, '12:00'), place: OPEN_PAGE.place } }], 'moved');
  same((await pub('GET', `/api/shared/${V}`)).json.start, t(D, '11:30'), 'the same link shows the new time');
  same(new Set((await slots(A.token, D, D)).json.slots).has(t(D, '09:00')), true, 'and the old time is free again');

  // The person's side.
  const patList = (await call('GET', '/api/modules/calendar/bookings', people.pat.token)).json.bookings;
  const ana = patList.find((b) => b.start === t(D, '11:30'));
  same(Object.keys(ana).sort(), ['answers', 'by', 'email', 'end', 'id', 'name', 'note', 'page', 'pageTitle', 'space', 'start', 'state'], 'the person sees each booking');
  same([ana.name, ana.email, ana.answers, ana.page, ana.pageTitle, ana.state, ana.by], ['Ana Visitor', 'ana.visitor@example.com', [{ label: 'What about?', text: 'Rome trip' }], A.page.id, 'Talk', 'booked', null], 'with the visitor\'s details');
  same((await call('GET', '/api/modules/calendar/bookings', people.mo.token)).json.bookings.length, 0, 'nobody else sees them');
  same([ana.space, patList.every((b) => b.space === null)], [null, true], 'a booking on a page with no space has none');

  // A page of a space (#1389): made with no `blocks.external`, it blocks time by all the person's own other calendars (the
  // server fills them in; a space's frame can't read them), and the booking keeps the page's space.
  const SPACE_PAGE = await makePage('pat', { ...OPEN_PAGE, title: 'Studio talk', space: space.id, questions: [], blocks: { spaces: [] } });
  same([SPACE_PAGE.page.space, SPACE_PAGE.page.blocks], [space.id, { external: [calId], spaces: [] }], 'a page made for a space, blocks.external left out: all their own other calendars');
  const noBlocks = await makePage('pat', { ...OPEN_PAGE, title: 'Plain', questions: [], blocks: { spaces: [] } });
  same(noBlocks.page.blocks, { external: [], spaces: [] }, 'a page with no space and blocks.external left out blocks none (as before)');
  const bareSpace = await makePage('pat', { title: 'Bare studio', space: space.id });
  same(bareSpace.page.blocks, { external: [calId], spaces: [] }, 'a page made for a space with no blocks at all: the same default');
  const askedNone = await makePage('pat', { ...OPEN_PAGE, title: 'Studio none', space: space.id, questions: [], blocks: { external: [], spaces: [] } });
  same(askedNone.page.blocks.external, [], 'blocks.external given empty stays empty');
  const keptBlocks = await call('PUT', `${PAGES}/${SPACE_PAGE.page.id}`, people.pat.token, { blocks: { spaces: [] }, title: 'Studio talk 2' });
  same(keptBlocks.json.page.blocks, { external: [calId], spaces: [] }, 'a change to a space\'s page that leaves blocks.external out keeps it');
  const spaceDay = new Set((await slots(SPACE_PAGE.token, D, D)).json.slots);
  same([spaceDay.has(t(D, '10:00')), spaceDay.has(t(D, '10:30')), spaceDay.has(t(D, '11:00'))], [false, false, true], 'and it is blocked by the other calendar\'s busy event, as a page with no space is');
  const spaceStamp = makeStamp(secret, '', sha256(SPACE_PAGE.token), Date.now() - 10000);
  const spaceBooked = await book(SPACE_PAGE.token, { start: t(D, '13:00'), length: 30, name: 'Sam Visitor', email: 'sam@example.com', answers: {}, tz: 'UTC', stamp: spaceStamp, website: '' });
  same(spaceBooked.status, 201, `a booking on the space's page: ${spaceBooked.text}`);
  const patAll = (await call('GET', '/api/modules/calendar/bookings', people.pat.token)).json.bookings;
  const sam = patAll.find((b) => b.name === 'Sam Visitor');
  same([sam.space, sam.page], [space.id, SPACE_PAGE.page.id], 'the booking keeps the page\'s space');
  const spaceOnly = (await call('GET', `/api/modules/calendar/bookings?space=${space.id}`, people.pat.token)).json.bookings;
  same(spaceOnly.map((b) => b.name), ['Sam Visitor'], 'asked for a space, only the bookings made on its pages');
  same((await call('GET', `/api/modules/calendar/bookings?space=${second.id}`, people.pat.token)).json, { bookings: [] }, 'a space of theirs with no bookings: none');
  ok(patAll.length > spaceOnly.length, 'with no space asked, every booking');
  const inRange = (await call('GET', `/api/modules/calendar/bookings?space=${space.id}&from=${D}&to=${D}`, people.pat.token)).json.bookings;
  same(inRange.map((b) => b.name), ['Sam Visitor'], 'the space filter and the days together');
  same((await call('GET', `/api/modules/calendar/bookings?space=${space.id}&from=${plus(D, 5)}`, people.pat.token)).json.bookings, [], 'the space filter and a later day: none');
  for (const [label, q] of [['one they are not in', elsewhere.id], ['the Lobby', 'lobby'], ['one that does not exist', 'nosuchspace']]) {
    const r = await call('GET', `/api/modules/calendar/bookings?space=${q}`, people.pat.token);
    same([r.status, r.json.bookings], [400, undefined], `bookings of ${label}: 400`);
  }
  same((await call('GET', `/api/modules/calendar/bookings?space=${space.id}`, people.mo.token)).json.bookings.length, 0, 'another person in that space sees none of them');
  same((await call('GET', `${PAGES}`, people.pat.token)).json.pages.find((p) => p.id === A.page.id).coming, 3, 'the page counts the bookings coming');
  const notes = (await call('GET', '/api/notifications', people.pat.token)).json.notifications.map((x) => x.title);
  ok(notes.some((x) => /^New booking: Ana Visitor, /.test(x)) && notes.some((x) => /^Booking moved: Ana Visitor, /.test(x)), `the person is told in the product: ${notes.join(' | ')}`);
  const bo = patList.find((b) => b.start === t(D, '20:00'));
  same((await call('DELETE', `/api/modules/calendar/bookings/${bo.id}`, people.pat.token, { note: 'x'.repeat(301) })).json, { error: 'A note can be at most 300 characters.' }, 'a note over 300 characters is refused');
  same((await call('DELETE', `/api/modules/calendar/bookings/${bo.id}`, people.mo.token, { note: 'mine' })).json, { error: 'There is no such booking.' }, 'another person can\'t cancel it');
  same((await call('DELETE', `/api/modules/calendar/bookings/${bo.id}`, people.pat.token, { note: 'Sorry, I am ill.' })).json, { ok: true }, 'the person cancels with a note');
  same((await call('DELETE', `/api/modules/calendar/bookings/${bo.id}`, people.pat.token)).json, { error: 'This meeting is cancelled.' }, 'twice: 409');
  same(new Set((await slots(A.token, D, D)).json.slots).has(t(D, '20:00')), true, 'its time is free again');

  // The visitor cancels theirs.
  same((await pub('POST', `/api/shared/${V}/cancel`)).json, { ok: true }, 'the visitor cancels');
  const gone = await pub('GET', `/api/shared/${V}`);
  same([gone.json.state, gone.json.cancelledBy, gone.json.canChange, gone.json.canMove], ['cancelled', 'visitor', false, false], 'their link shows it cancelled, by them');
  same([(await pub('POST', `/api/shared/${V}/move`, { start: t(D, '11:00'), stamp: moveStamp })).json, (await pub('POST', `/api/shared/${V}/cancel`)).json, (await pub('GET', `/api/shared/${V}/calendar.ics`)).json], [{ error: 'This meeting is cancelled.' }, { error: 'This meeting is cancelled.' }, { error: 'This meeting is cancelled.' }], 'nothing more to change, and no calendar file');
  ok((await call('GET', '/api/notifications', people.pat.token)).json.notifications.some((x) => /^Booking cancelled: Ana Visitor, /.test(x.title)), 'the person is told');

  // Changes: 10 an hour per visitor's link (the tries above count).
  let limited = null;
  for (let i = 0; i < 12 && !limited; i += 1) {
    const r = await pub('POST', `/api/shared/${V}/cancel`);
    if (r.status === 429) limited = r;
  }
  ok(limited && /^\d+$/.test(limited.headers['retry-after']), 'changes past 10 an hour: 429 with Retry-After');
  same(limited.json, TOO_MANY, 'and the sentence');

  // The person's cancel shows on the visitor's link: book one, the person cancels it.
  const cancelMe = await book(A.token, good({ start: t(D, '22:00') }));
  const CV = cancelMe.json.manage.slice('/shared/'.length);
  const cid = (await call('GET', '/api/modules/calendar/bookings', people.pat.token)).json.bookings.find((b) => b.start === t(D, '22:00')).id;
  await call('DELETE', `/api/modules/calendar/bookings/${cid}`, people.pat.token, { note: 'Something came up.' });
  const shown = (await pub('GET', `/api/shared/${CV}`)).json;
  same([shown.state, shown.cancelledBy, shown.note, shown.showAs], ['cancelled', 'person', 'Something came up.', 'Pat'], 'the visitor sees it was cancelled by the person, and the note');

  // --- every link that does not open answers the same ---------------------------------------------------------------
  const keep = await book(A.token, good({ start: t(D, '23:00') }));
  const KV = keep.json.manage.slice('/shared/'.length);
  const wrong = `${A.token.slice(0, -1)}${A.token.endsWith('A') ? 'B' : 'A'}`;
  for (const [label, token] of [['unknown', crypto.randomBytes(32).toString('base64url')], ['one character wrong', wrong], ['malformed', 'short']]) {
    const r = await pub('GET', `/api/shared/${token}`);
    same([r.status, r.json], [404, ENDED], `${label}: "This link has ended."`);
    same((await pub('GET', `/api/shared/${token}/slots?from=${D}&to=${D}&length=30`)).json, ENDED, `${label}, its free times: ended`);
  }
  await call('PUT', `${PAGES}/${A.page.id}`, people.pat.token, { on: false });
  same([(await pub('GET', `/api/shared/${A.token}`)).json, (await slots(A.token, D, D)).json, (await book(A.token, good())).json], [ENDED, ENDED, ENDED], 'a paused page: ended, everywhere');
  same((await pub('GET', `/api/shared/${KV}`)).json.canMove, false, 'its bookings still open, but can\'t be moved while it is paused');
  await call('PUT', `${PAGES}/${A.page.id}`, people.pat.token, { on: true });
  const rotated = await call('POST', `${PAGES}/${A.page.id}/new-address`, people.pat.token);
  const A2 = rotated.json.url.slice('/shared/'.length);
  same([(await pub('GET', `/api/shared/${A.token}`)).json, (await pub('GET', `/api/shared/${A2}`)).json.kind], [ENDED, 'booking-page'], 'New address: the old one ended');
  same((await pub('GET', `/api/shared/${KV}`)).json.state, 'booked', 'a booking\'s link is untouched by New address');
  same((await call('PATCH', '/api/settings', admin, { bookingPages: false })).status, 200, 'the switch off');
  same([(await pub('GET', `/api/shared/${A2}`)).json, (await pub('GET', `/api/shared/${KV}`)).json], [ENDED, ENDED], 'every booking page and visitor\'s link answers as ended');
  await call('PATCH', '/api/settings', admin, { bookingPages: true });
  same((await call('PATCH', '/api/modules/calendar', admin, { enabled: false })).status, 200, 'the Calendar off');
  same([(await pub('GET', `/api/shared/${A2}`)).json, (await pub('GET', `/api/shared/${KV}`)).json], [ENDED, ENDED], 'so do they with the Calendar off');
  same((await call('PATCH', '/api/modules/calendar', admin, { enabled: true })).status, 200, 'on again');
  same((await pub('GET', `/api/shared/${KV}`)).json.state, 'booked', 'and the records were kept');
  same((await call('DELETE', `${PAGES}/${B.page.id}`, people.pat.token)).json, { ok: true }, 'a page deleted');
  same((await pub('GET', `/api/shared/${B.token}`)).json, ENDED, 'its link has ended');
  const onB = (await call('GET', '/api/modules/calendar/bookings', people.pat.token)).json.bookings.filter((b) => b.page === B.page.id && b.state === 'booked');
  ok(onB.length >= 1, 'its bookings stay');

  // --- the limits ---------------------------------------------------------------------------------------------------
  // Bookings: 5 an hour per address, every try counted.
  const L1 = nextIp();
  const tries = [];
  for (let i = 0; i < 6; i += 1) tries.push(await book(A2, good({ start: 'soon' }), { ip: L1 }));
  same([tries[4].status, tries[5].status, tries[5].json], [400, 429, TOO_MANY], 'the 6th booking try from one address in an hour: 429');
  ok(/^\d+$/.test(tries[5].headers['retry-after']), 'with Retry-After');
  // Free times: 60 a minute per address.
  const L2 = nextIp();
  let last = null;
  for (let i = 0; i < 61; i += 1) last = await slots(A2, D, D, 30, '', { ip: L2 });
  same([last.status, last.json], [429, TOO_MANY], 'the 61st ask for free times in a minute: 429');
  // Bookings: 30 a day per page, from as many addresses.
  const C = await makePage('ola', { ...OPEN_PAGE, showAs: 'Ola', questions: [], step: 15, lengths: [15] });
  const cStamp = (await pub('GET', `/api/shared/${C.token}`)).json.stamp;
  await sleep(3200);
  const cSlots = (await slots(C.token, plus(D, 5), plus(D, 5), 15)).json.slots;
  let made = 0;
  for (const start of cSlots.slice(0, 30)) if ((await book(C.token, good({ start, length: 15, stamp: cStamp, answers: undefined }))).status === 201) made += 1;
  same(made, 30, '30 bookings on one page');
  const thirtyFirst = await book(C.token, good({ start: cSlots[31], length: 15, stamp: cStamp, answers: undefined }));
  same([thirtyFirst.status, thirtyFirst.json], [429, TOO_MANY], 'the 31st in a day: 429');

  // --- what is written down -----------------------------------------------------------------------------------------
  const logDir = path.join(S.dataDir, 'server-log');
  const logged = fs.existsSync(logDir) ? allText(logDir) : '';
  ok(logged.includes('A booking was made.') && logged.includes('A booking was moved by its visitor.') && logged.includes('A booking was cancelled by its visitor.') && logged.includes('A booking was cancelled by its person.'), 'the server log notes bookings made, moved and cancelled');
  for (const [label, secretText] of [['the page\'s token', A.token], ['a visitor\'s token', V], ['the visitor\'s name', 'Ana Visitor'], ['the visitor\'s email', 'ana.visitor@example.com'], ['an answer', 'Rome trip']]) {
    ok(!logged.includes(secretText) && !S.out().includes(secretText), `no ${label} in the server log or the server's output`);
  }
  const bookingsFile = path.join(S.dataDir, 'modules', 'calendar', 'bookings', `person-${people.pat.key}.json`);
  ok(fs.existsSync(bookingsFile) && !fs.readFileSync(bookingsFile, 'utf8').includes(V), 'kept beside the module\'s data, a visitor\'s token only as its hash');
  ok(!fs.existsSync(path.join(S.dataDir, 'modules', 'calendar', 'data', 'environment.json')) || !fs.readFileSync(path.join(S.dataDir, 'modules', 'calendar', 'data', 'environment.json'), 'utf8').includes('Ana Visitor'), 'never in the module\'s data');

  // --- a daylight saving change -------------------------------------------------------------------------------------
  // A second server whose clock stands ten days before Lisbon's next change: the same wall clock, a different hour in UTC.
  {
    const offsetIn = (tz, ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms; };
    const tz = 'Europe/Lisbon';
    const today = Date.parse(`${dayFromNow(0)}T12:00:00Z`);
    let k = 1;
    while (k < 400 && offsetIn(tz, today + k * 86400000) === offsetIn(tz, today + (k + 1) * 86400000)) k += 1;
    ok(k < 400, 'Lisbon changes within the year');
    const shift = (k - 10) * 86400000;
    const dayAt = (j) => new Date(today + shift + j * 86400000).toISOString().slice(0, 10);
    const Z = await startServer(base, 'z', ENV, { clock: shift });
    servers.push(Z);
    const z = await setUp(Z);
    const zMade = await send(Z, 'POST', PAGES, { cookie: z.people.mo.token, body: { ...OPEN_PAGE, title: 'Zone', tz, step: 60, lengths: [30], ahead: 30, questions: [], hours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['09:00', '10:00']]])) } });
    same(zMade.status, 201, zMade.text);
    const zt = zMade.json.url.slice('/shared/'.length);
    const zSlots = async (day) => (await send(Z, 'GET', `/api/shared/${zt}/slots?from=${day}&to=${day}&length=30&tz=${tz}`, { ip: nextIp() })).json.slots;
    const before = await zSlots(dayAt(9));
    const after = await zSlots(dayAt(12));
    const wall = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
    same([before.length, after.length, wall(before[0]), wall(after[0])], [1, 1, '09:00', '09:00'], `${tz}: 09:00 on both sides of its change (${dayAt(9)} and ${dayAt(12)})`);
    same(Math.abs(Date.parse(after[0]) - Date.parse(before[0]) - 3 * 86400000), 3600000, 'an hour apart in UTC');
    const zStamp = (await send(Z, 'GET', `/api/shared/${zt}`, { ip: nextIp() })).json.stamp;
    await sleep(3200);
    const zBooked = await send(Z, 'POST', `/api/shared/${zt}/book`, { ip: nextIp(), body: { start: after[0], length: 30, name: 'Zed', email: 'zed@example.com', stamp: zStamp, website: '' } });
    same([zBooked.status, zBooked.json?.booking?.start], [201, after[0]], 'booked on the far side of the change');
    same(await zSlots(dayAt(12)), [], 'and that day\'s one time is taken');
    await Z.stop();
  }

  // --- after a restart ----------------------------------------------------------------------------------------------
  await S.stop();
  const kept = JSON.parse(fs.readFileSync(bookingsFile, 'utf8'));
  const past = Object.values(kept).find((b) => b.tokenHash === sha256(CV));
  const late = Object.values(kept).find((b) => b.tokenHash === sha256(KV));
  past.ends = new Date(Date.now() - 1000).toISOString();
  late.changeBy = new Date(Date.now() - 1000).toISOString();
  fs.writeFileSync(bookingsFile, JSON.stringify(kept));
  S = await startServer(base, 'b', ENV, { dataDir: S.dataDir });
  servers.push(S);
  ok(!Object.values(JSON.parse(fs.readFileSync(bookingsFile, 'utf8'))).some((b) => b.id === past.id), 'a booking past its removal day is gone from the disk at start');
  same((await pub('GET', `/api/shared/${CV}`)).json, ENDED, 'and its link has ended');
  ok(/Removed 1 booking whose visitor's details were due to go\./.test(S.out()), 'the start says so, with no detail');
  const lateView = (await pub('GET', `/api/shared/${KV}`)).json;
  same([lateView.state, lateView.canChange, lateView.canMove], ['booked', false, false], 'a booking past its change time still shows');
  same([(await pub('POST', `/api/shared/${KV}/cancel`)).json, (await pub('POST', `/api/shared/${KV}/move`, { start: t(D, '08:00'), stamp: lateView.stamp })).json], [{ error: 'This meeting can no longer be changed here.' }, { error: 'This meeting can no longer be changed here.' }], 'but can no longer be changed');
} catch (err) {
  failed = true;
  console.error(err);
  for (const s of servers) console.error(`--- server output (last 3000) ---\n${s.out().slice(-3000)}`);
} finally {
  for (const s of servers) await s.stop();
  stand.close();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`check-booking: ${n} checks passed`);
