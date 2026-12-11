#!/usr/bin/env node
/*
 * check-calendar-booking.mjs -- the Calendar's booking pages (plan-booking-pages.md, step 7): src/calendar-lib-booking.js run on its own
 * (the server's defaults, weekly hours editing and their checking, lengths, the plain words, the field a server sentence is about, the
 * days asked for and a booking drawn as an event), then the page's wiring read from calendar.js: the entry only for a person who may
 * publish, no colour of its own, no HTML from a visitor, the SDK's pieces used. Exits 1 on any failure.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = new URL('../src/', import.meta.url);
const read = (n) => fs.readFileSync(new URL(n, src), 'utf8');
const names = 'BK_DAYS, BK_LENGTHS, BK_GAPS, BK_NOTICES, bkDefaultPage, bkAddSpan, bkCheckHours, bkCopyDay, bkEndFromField, bkEndToField, bkHoursLine, bkPromise, bkLengths, bkSpan, bkChoices, bkCheckPage, bkFieldFor, bkRefusal, bkRangeDays, bkItem, bkCanCancel, bkOrigin, bkOrigins, bkOriginsText, bkEmbedTag, BK_ORIGINS_SAY';
const lib = new Function(`${read('calendar-lib-booking.js')}\nreturn { ${names} };`)();
const L = lib;
let failures = 0;
const test = (name, fn) => { try { fn(); console.log(`ok - ${name}`); } catch (err) { failures += 1; console.log(`not ok - ${name}\n  ${err.message}`); } };

test('a new page starts from the server defaults', () => {
  const p = L.bkDefaultPage({ showAs: 'Ana', tz: 'Europe/Lisbon', external: ['a', 'b'] });
  assert.deepEqual(p.lengths, [30]);
  assert.equal(p.step, 30); assert.equal(p.notice, 240); assert.equal(p.ahead, 60); assert.equal(p.perDay, null);
  assert.deepEqual(p.hours.mon, [['09:00', '17:00']]); assert.deepEqual(p.hours.sat, []);
  assert.deepEqual(p.blocks, { external: ['a', 'b'], spaces: [] });
  assert.equal(L.bkCheckHours(p.hours), '');
  assert.deepEqual(L.bkCheckPage({ ...p, title: 'Talk' }), {});
});

test('hours: adding a span, the end of the day, checking', () => {
  assert.deepEqual(L.bkAddSpan([]), ['09:00', '17:00']);
  assert.deepEqual(L.bkAddSpan([['09:00', '12:00']]), ['13:00', '15:00']);
  assert.deepEqual(L.bkAddSpan([['09:00', '21:30']]), ['22:30', '24:00']);
  assert.equal(L.bkAddSpan([['09:00', '23:00']]), null);
  assert.equal(L.bkAddSpan([['01:00', '02:00'], ['03:00', '04:00'], ['05:00', '06:00'], ['07:00', '08:00']]), null);
  assert.equal(L.bkEndFromField('18:00', '00:00'), '24:00');
  assert.equal(L.bkEndFromField('00:00', '00:00'), '00:00');
  assert.equal(L.bkEndToField('24:00'), '00:00');
  const say = 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.';
  assert.equal(L.bkCheckHours({ mon: [['10:00', '09:00']] }), say);
  assert.equal(L.bkCheckHours({ mon: [['09:00', '12:00'], ['11:00', '13:00']] }), say);
  assert.equal(L.bkCheckHours({ mon: [['09:00', '12:00'], ['12:00', '13:00']] }), '');
  assert.equal(L.bkCheckHours({ mon: [['09:00', '24:00']] }), '');
  assert.equal(L.bkCheckHours({ mon: [['24:00', '24:00']] }), say);
  assert.equal(L.bkCheckHours({ mon: [], tue: [] }), 'Give at least one span of working hours.');
});

test('hours: one day copied to the weekdays, the others kept', () => {
  const h = { mon: [['08:00', '12:00'], ['13:00', '16:00']], tue: [], wed: [['10:00', '11:00']], thu: [], fri: [], sat: [['10:00', '12:00']], sun: [] };
  const out = L.bkCopyDay(h, 'mon', ['mon', 'tue', 'wed', 'thu', 'fri']);
  assert.deepEqual(out.fri, h.mon); assert.deepEqual(out.sat, h.sat); assert.deepEqual(out.sun, []);
  out.tue[0][0] = '01:00';
  assert.equal(out.mon[0][0], '08:00', 'a copy, not the same list');
});

test('the plain line about what strangers see', () => {
  const p = L.bkDefaultPage({ showAs: 'Ana', tz: 'Europe/Lisbon' });
  assert.equal(L.bkHoursLine(p.hours, false), 'Mon to Fri 09:00 to 17:00');
  assert.equal(L.bkHoursLine(p.hours, true), 'Mon to Fri 9:00 AM to 5:00 PM');
  assert.equal(L.bkHoursLine({ ...p.hours, sat: [['10:00', '12:00']] }, false), 'Mon to Fri 09:00 to 17:00; Sat 10:00 to 12:00');
  assert.equal(L.bkPromise(p, false), 'Anyone with the link sees your free times: Mon to Fri 09:00 to 17:00 (Lisbon time), up to 60 days ahead. They never see what you are doing.');
});

test('lengths, notice and gaps in words', () => {
  assert.deepEqual(L.bkLengths(['60', '30'], '45'), [30, 45, 60]);
  assert.deepEqual(L.bkLengths(['30'], ''), [30]);
  assert.deepEqual(L.bkLengths(['30'], '30'), [30]);
  assert.equal(L.bkSpan(0), 'None'); assert.equal(L.bkSpan(15), '15 minutes'); assert.equal(L.bkSpan(60), '1 hour'); assert.equal(L.bkSpan(90), '1 hour 30 minutes');
  assert.equal(L.bkSpan(240), '4 hours'); assert.equal(L.bkSpan(1440), '1 day'); assert.equal(L.bkSpan(20160), '14 days');
  assert.deepEqual(L.bkChoices([0, 60], 30), [0, 30, 60]); assert.deepEqual(L.bkChoices([0, 60], 60), [0, 60]);
});

test('what can be said before asking, and at which field', () => {
  const p = L.bkDefaultPage({ showAs: 'Ana', tz: 'UTC' });
  assert.match(L.bkCheckPage({ ...p, title: ' ' }).title, /title/);
  assert.match(L.bkCheckPage({ ...p, title: 'a', showAs: '' }).showAs, /name visitors see/);
  assert.match(L.bkCheckPage({ ...p, title: 'a', lengths: [] }).lengths, /at least one/);
  assert.match(L.bkCheckPage({ ...p, title: 'a', lengths: [33] }).lengths, /steps of 5/);
  assert.match(L.bkCheckPage({ ...p, title: 'a', questions: [{ label: '' }] }).questions, /each question/);
  assert.equal(Object.keys(L.bkCheckPage({ ...p, title: 'x'.repeat(81) })).join(), 'title');
  const at = {
    'Give the booking page a title, up to 80 characters.': 'title', 'Give the name visitors see, up to 60 characters.': 'showAs', 'A description can be at most 1000 characters.': 'description',
    'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.': 'lengths', 'Start times are every 15, 30 or 60 minutes.': 'step', 'That time zone is not known.': 'tz',
    'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.': 'hours', 'Give at least one span of working hours.': 'hours',
    'A gap before or after a meeting is 0 to 120 minutes.': 'gaps', 'The least notice is 0 to 14 days, given in minutes.': 'notice', 'How far ahead is 1 to 90 days.': 'ahead',
    'At most a day is left empty, or 1 to 20.': 'perDay', 'Calendars that block time must be your own other calendars.': 'blocks',
    'A place can be at most 300 characters.': 'place', 'A booking page asks at most 5 questions.': 'questions', 'Give each question its words, up to 120 characters.': 'questions',
    'You already have 10 booking pages. Delete one first.': '', 'Write plain text: a booking page can\'t hold HTML.': '',
  };
  for (const [sentence, field] of Object.entries(at)) assert.equal(L.bkFieldFor(sentence), field, sentence);
});

test('a refusal of the whole feature says where to turn it on', () => {
  assert.match(L.bkRefusal('Booking pages are off in this environment.', 'an owner'), /off in this environment\. An owner turns them on in the Calendar's settings, under Calendar sharing\.$/);
  assert.match(L.bkRefusal('this module is not approved for the booking hook yet; an owner approves its update in Manage > Modules', 'an owner'), /^This module is not approved for the booking hook yet; an owner approves its update in Manage > Modules\.$/);
  assert.equal(L.bkRefusal('Your role can\'t publish booking pages in Calendar.'), 'Your role can\'t publish booking pages in Calendar.');
});

test('websites: the shape the server keeps, one per line, a refusal at the field', () => {
  assert.equal(L.bkOrigin(' HTTPS://Example.com/ '), 'https://example.com');
  assert.equal(L.bkOrigin('https://example.com:8443'), 'https://example.com:8443');
  for (const bad of ['http://example.com', 'https://example.com/path', 'https://*.example.com', 'example.com', 'https://', 'https://example.com:99999', 'https://example.com:0', '', null]) assert.equal(L.bkOrigin(bad), null, String(bad));
  assert.deepEqual(L.bkOrigins('https://a.com\nhttps://A.com/\n\n https://b.com , https://c.com'), { list: ['https://a.com', 'https://b.com', 'https://c.com'], bad: [] });
  assert.deepEqual(L.bkOrigins('https://a.com\nnope').bad, ['nope']);
  assert.deepEqual(L.bkOrigins(''), { list: [], bad: [] });
  assert.equal(L.bkOriginsText(['https://a.com', 'https://b.com']), 'https://a.com\nhttps://b.com');
  assert.deepEqual(L.bkDefaultPage({ showAs: 'a', tz: 'UTC' }).origins, []);
  assert.deepEqual(L.bkDefaultPage({ showAs: 'a', tz: 'UTC', spaces: ['s1'] }).blocks, { external: [], spaces: ['s1'] }, 'a page made in a space ticks it');
  const p = { ...L.bkDefaultPage({ showAs: 'Ana', tz: 'UTC' }), title: 'Talk' };
  assert.deepEqual(L.bkCheckPage(p), {});
  assert.equal(L.bkCheckPage({ ...p, origins: ['nope'] }).origins, 'A website is the start of its address, such as https://example.com, at most 5.');
  assert.equal(L.bkCheckPage({ ...p, origins: Array.from({ length: 6 }, (_, i) => `https://s${i}.com`) }).origins, L.BK_ORIGINS_SAY);
  assert.equal(L.bkFieldFor(L.BK_ORIGINS_SAY), 'origins');
  assert.equal(L.bkEmbedTag([]), ''); assert.equal(L.bkEmbedTag(['https://a.com']), 'Embedded on 1 site'); assert.equal(L.bkEmbedTag(['https://a.com', 'https://b.com']), 'Embedded on 2 sites');
});

test('the list: Copy embed code is disabled with its plain line when no website is listed, and copies the embedCode it is given', () => {
  const js = read('calendar.js');
  assert.match(js, /Add your website first: it is required to embed/); assert.match(js, /Embed code copied\./); assert.match(js, /\.embedCode/);
  assert.match(js, /host\.booking\.remember\(p\.id\)\)\.embedCode/);
  assert.match(js, /Required to put this page on a website you already have/); assert.match(js, /Leave it empty to share only the link\./); assert.match(js, /\(required to embed\)/);
});

test('the days asked for are whole days, the last one included', () => {
  assert.deepEqual(L.bkRangeDays(new Date(2026, 11, 1), new Date(2026, 11, 8)), { from: '2026-12-01', to: '2026-12-07' });
  assert.deepEqual(L.bkRangeDays(new Date(2026, 11, 1), new Date(2026, 11, 1)), { from: '2026-12-01', to: '2026-12-01' });
});

test('a booking is drawn as an event; a bad one is left out', () => {
  const b = { id: 'b1', page: 'p1', pageTitle: 'Talk', start: '2026-12-03T10:00:00.000Z', end: '2026-12-03T10:30:00.000Z', name: 'Ana', email: 'ana@example.com', answers: [{ label: 'About?', text: 'Plans' }], state: 'booked', by: null, note: '' };
  const it = L.bkItem(b);
  assert.equal(it.key, 'booking:b1'); assert.equal(it.scope, 'booking');
  assert.deepEqual(it.ev, { title: 'Ana', allDay: false, start: b.start, end: b.end, desc: '', remind: null, repeat: null });
  assert.equal(it.booking.pageTitle, 'Talk'); assert.deepEqual(it.booking.answers, [{ label: 'About?', text: 'Plans' }]);
  assert.equal(L.bkItem({ id: 'x', start: 'nope' }), null); assert.equal(L.bkItem(null), null);
  const t = Date.parse(b.start);
  assert.equal(L.bkCanCancel(it, t - 1000), true); assert.equal(L.bkCanCancel(it, t + 3600000), false);
  assert.equal(L.bkCanCancel(L.bkItem({ ...b, state: 'cancelled', by: 'person' }), t - 1000), false);
});

test('the page: the entry is for a person who may publish, the SDK pieces are used, no colour or HTML of its own', () => {
  const js = read('calendar.js');
  const css = read('calendar.css');
  assert.match(js, /host\.can\('booking'\)/);
  // The Calendar page's parts are 'main' and 'panel' (never an empty part there), so the entry is offered in everything but the Agenda panel.
  assert.match(js, /canSetUpBooking = showsBookings && part !== 'panel'/);
  assert.match(js, /BOOKING_ENTRY = \{ id: 'booking-pages', label: 'Booking pages'/);
  assert.match(js, /canSetUpBooking \? \[BOOKING_ENTRY\]/); // an item of the Calendar's own row, after the date group
  assert.match(js, /BOOKING_BACK/); // and in the list a way back
  assert.match(js, /bookingView && st\.view !== view\) bookingView = false/); // the page's Month, Week and Day leave the list
  for (const call of ['host.booking.pages', 'host.booking.create', 'host.booking.update', 'host.booking.remember', 'host.booking.newAddress', 'host.booking.remove', 'host.booking.bookings', 'host.booking.cancel', 'host.ui.editor($(\'bk-editor\')', 'host.ui.confirm']) assert.ok(js.includes(call), `calendar.js lacks ${call}`);
  // Booking pages belong to a space (plan-booking-pages.md, decision 5): offered in a space's Calendar only, never on the environment page.
  assert.match(js, /bookingSpace = inSpace \? String\(info\.context\.spaceId \|\| ''\) : ''/);
  assert.match(js, /showsBookings = Boolean\(bookingSpace\) &&/);
  assert.ok(!/info\.context\.scope === 'environment'[^;]*host\.booking/.test(js), 'not on the environment page');
  // the pages and the bookings asked for are that space's; a page is made in it; the form never sends other calendars (the server keeps them)
  assert.match(js, /host\.booking\.pages\(\{ space: bookingSpace \}\)/);
  assert.match(js, /host\.booking\.bookings\(\{ \.\.\.bkRangeDays\(want\.from, want\.to\), space: bookingSpace \}\)/);
  assert.match(js, /host\.booking\.create\(\{ \.\.\.page, space: bookingSpace \}\)/);
  assert.match(js, /blocks: \{ spaces: ticked\('sp'\) \}/);
  assert.ok(!/name="ext"|checkRow\('ext'/.test(js), 'other calendars are not listed in a space');
  const bookingCss = css.slice(css.indexOf('/* Bookings (plan-booking-pages.md)'));
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(bookingCss), 'the booking styles use theme tokens only');
  // what a visitor wrote goes through esc() wherever it is put into the page
  for (const field of ['b.name', 'b.email', 'a.label', 'a.text', 'b.note', 'x.ev.title', 'x.booking.pageTitle']) assert.ok(new RegExp(`esc\\(${field.replace('.', '\\.')}\\)`).test(js), `${field} is not escaped`);
});

if (failures) { console.log(`check-calendar-booking: ${failures} failed`); process.exit(1); }
console.log('check-calendar-booking: OK');
