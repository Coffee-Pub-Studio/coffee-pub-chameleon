#!/usr/bin/env node
/*
 * check-busy-times.mjs -- free and busy (documentation/plans/plan-booking-pages.md, step 2): server/busy-times.js on its
 * own, and the "Show as" reading it needs in server/ics-read.js. No server, no network.
 *   - Working hours across a daylight saving change in the page's zone, both ways: the same wall clock, a moved instant,
 *     a start time that does not exist counted once, a meeting that would run past the span's real end left out.
 *   - The gaps before and after a meeting; the least notice and how far ahead; the grid of start times.
 *   - Busy blocks from two calendars overlapping, merged; a "Show as free" event and a default all-day event make no
 *     block; a busy all-day event blocks its whole day in the page's zone; an event with no end blocks an hour.
 *   - A space's timed events block, repeats included (weekly, and monthly on the 31st falling on the month's last day,
 *     days taken out left free); its all-day events do not.
 *   - At most N a day.
 *   - ics-read: TRANSP read as `show`, 'free' or 'busy', and left out when the file says nothing.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bt = require('../server/busy-times.js');
const { readCalendar } = require('../server/ics-read.js');

let n = 0;
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const ok = (c, msg) => { assert.ok(c, msg); n += 1; };
const iso = (list) => list.map((ms) => new Date(ms).toISOString());
const at = (s) => Date.parse(s);
const MIN = 60000;
const DAY = 86400000;

const base = (o = {}) => ({ tz: 'UTC', hours: {}, step: 30, before: 0, after: 0, notice: 0, ahead: 90, perDay: null, ...o });
const free = (page, from, to, length, { busy = [], now = at('2026-01-01T00:00:00Z'), perDayCount } = {}) => iso(bt.freeStarts({ page, busy: bt.merge(busy), from: at(from), to: at(to), length, now, perDayCount }));

// --- zones -----------------------------------------------------------------------------------------------------------
same(bt.zoneOk('europe/lisbon') === null || bt.zoneOk('europe/lisbon') === 'Europe/Lisbon', true, 'a zone is named as Intl names it');
same([bt.zoneOk('Not/AZone'), bt.zoneOk(''), bt.zoneOk(42)], [null, null, null], 'a zone Intl does not know is none');

// --- daylight saving ----------------------------------------------------------------------------------------------------
{
  // Lisbon leaves summer time on Sunday 25 October 2026: 09:00 there is 08:00Z before and 09:00Z after.
  const page = base({ tz: 'Europe/Lisbon', hours: { sat: [['09:00', '10:00']], mon: [['09:00', '10:00']] } });
  same(free(page, '2026-10-20T00:00:00Z', '2026-10-28T00:00:00Z', 30, { now: at('2026-10-01T00:00:00Z') }), ['2026-10-24T08:00:00.000Z', '2026-10-24T08:30:00.000Z', '2026-10-26T09:00:00.000Z', '2026-10-26T09:30:00.000Z'], 'the same wall clock on both sides of the change, a different instant');
  // New York springs forward on Sunday 8 March 2026: 02:00 to 03:00 does not exist.
  const ny = base({ tz: 'America/New_York', step: 60, hours: { sun: [['01:00', '04:00']] } });
  same(free(ny, '2026-03-08T00:00:00Z', '2026-03-09T00:00:00Z', 60, { now: at('2026-03-01T00:00:00Z') }), ['2026-03-08T06:00:00.000Z', '2026-03-08T07:00:00.000Z'], 'a start time that does not exist is counted once, and the span is its real length');
  // And falls back on Sunday 1 November 2026: 01:00 to 02:00 happens twice, so the span 00:00 to 03:00 is four hours long.
  const back = base({ tz: 'America/New_York', step: 60, hours: { sun: [['00:00', '03:00']] } });
  same(free(back, '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z', 60, { now: at('2026-10-20T00:00:00Z') }), ['2026-11-01T04:00:00.000Z', '2026-11-01T05:00:00.000Z', '2026-11-01T07:00:00.000Z'], 'on the day it falls back, the wall clock\'s starts, each once');
}

// --- the grid, the gaps, notice and ahead ---------------------------------------------------------------------------------
{
  const page = base({ hours: { thu: [['09:00', '11:00']] } });
  same(free(page, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 30), ['2026-01-01T09:00:00.000Z', '2026-01-01T09:30:00.000Z', '2026-01-01T10:00:00.000Z', '2026-01-01T10:30:00.000Z'], 'every 30 minutes, the whole meeting inside the span');
  same(free(page, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 60), ['2026-01-01T09:00:00.000Z', '2026-01-01T09:30:00.000Z', '2026-01-01T10:00:00.000Z'], 'a longer meeting: no start that would run past the span');
  same(free({ ...page, step: 60 }, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 30), ['2026-01-01T09:00:00.000Z', '2026-01-01T10:00:00.000Z'], 'every hour');
  const busy = [[at('2026-01-01T10:00:00Z'), at('2026-01-01T10:30:00Z')]];
  same(free(page, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 30, { busy }), ['2026-01-01T09:00:00.000Z', '2026-01-01T09:30:00.000Z', '2026-01-01T10:30:00.000Z'], 'a busy block takes its start time');
  same(free({ ...page, before: 15, after: 15 }, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 30, { busy }), ['2026-01-01T09:00:00.000Z'], 'the gaps before and after count as busy around each start');
  const now = at('2026-01-01T08:50:00Z');
  same(free({ ...page, notice: 60 }, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 30, { now }), ['2026-01-01T10:00:00.000Z', '2026-01-01T10:30:00.000Z'], 'the least notice');
  const weekly = base({ hours: { thu: [['09:00', '09:30']] }, ahead: 8 });
  same(free(weekly, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z', 30, { now: at('2026-01-01T00:00:00Z') }), ['2026-01-01T09:00:00.000Z', '2026-01-08T09:00:00.000Z'], 'how far ahead');
  ok(bt.isFreeStart({ page, busy: [], start: at('2026-01-01T09:30:00Z'), length: 30, now: at('2026-01-01T00:00:00Z') }), 'a start on the grid is free');
  ok(!bt.isFreeStart({ page, busy: [], start: at('2026-01-01T09:10:00Z'), length: 30, now: at('2026-01-01T00:00:00Z') }), 'a start off the grid is not');
  ok(!bt.isFreeStart({ page, busy, start: at('2026-01-01T10:00:00Z'), length: 30, now: at('2026-01-01T00:00:00Z') }), 'a busy start is not');
  const end = base({ hours: { thu: [['23:00', '24:00']] } });
  same(free(end, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', 60), ['2026-01-01T23:00:00.000Z'], '24:00 ends a day');
}

// --- other calendars ----------------------------------------------------------------------------------------------------
{
  const tz = 'Europe/Lisbon';
  const events = [
    { calendar: 'a', allDay: false, start: '2026-06-01T09:00:00.000Z', end: '2026-06-01T10:00:00.000Z' },
    { calendar: 'b', allDay: false, start: '2026-06-01T09:30:00.000Z', end: '2026-06-01T11:00:00.000Z', show: 'busy' },
    { calendar: 'a', allDay: false, start: '2026-06-01T13:00:00.000Z', end: '2026-06-01T14:00:00.000Z', show: 'free' },
    { calendar: 'a', allDay: true, start: '2026-06-02', end: '2026-06-02' },
    { calendar: 'b', allDay: true, start: '2026-06-03', end: '2026-06-04', show: 'busy' },
    { calendar: 'a', allDay: false, start: '2026-06-05T08:00:00.000Z', end: null },
  ];
  const blocks = bt.merge(bt.otherBlocks(events, tz));
  same(blocks.map(([s, e]) => [new Date(s).toISOString(), new Date(e).toISOString()]), [
    ['2026-06-01T09:00:00.000Z', '2026-06-01T11:00:00.000Z'],
    ['2026-06-02T23:00:00.000Z', '2026-06-04T23:00:00.000Z'],
    ['2026-06-05T08:00:00.000Z', '2026-06-05T09:00:00.000Z'],
  ], 'two calendars overlapping merge into one block; "Show as free" and a default all-day event make none; a busy all-day event blocks its days in the page\'s zone (Lisbon is +1 in June); no end blocks an hour');
  ok(blocks.every((b) => b.length === 2 && b.every(Number.isFinite)), 'a block is two instants and nothing else: no title, no calendar');
  same(bt.merge([[5, 10], [10, 12], [1, 3], [2, 4], [20, 20]]), [[1, 4], [5, 12]], 'touching blocks merge, an empty one goes');
}

// --- a space's events ---------------------------------------------------------------------------------------------------
{
  const from = at('2026-03-01T00:00:00Z');
  const to = at('2026-06-01T00:00:00Z');
  const events = [
    { allDay: false, start: at('2026-03-02T10:00:00Z'), end: at('2026-03-02T11:00:00Z'), repeat: { every: 'week', until: '2026-03-23', skips: ['2026-03-16'] } },
    { allDay: false, start: at('2026-01-31T09:00:00Z'), end: at('2026-01-31T09:30:00Z'), repeat: { every: 'month', until: null } },
    { allDay: true, start: '2026-03-04', end: null, repeat: null },
    { allDay: false, start: at('2026-03-05T15:00:00Z'), end: null, repeat: null },
  ];
  const got = bt.spaceBlocks(events, 'UTC', from, to).map(([s]) => new Date(s).toISOString()).sort();
  same(got, [
    '2026-03-02T10:00:00.000Z', '2026-03-05T15:00:00.000Z', '2026-03-09T10:00:00.000Z', '2026-03-23T10:00:00.000Z',
    '2026-03-31T09:00:00.000Z', '2026-04-30T09:00:00.000Z', '2026-05-31T09:00:00.000Z',
  ].sort(), 'weekly up to its last day with a day taken out; monthly on the 31st on each month\'s last day; all-day left out; no end an hour');
  // A weekly repeat at 09:00 New York time keeps its wall clock across the spring change.
  const ny = bt.spaceBlocks([{ allDay: false, start: at('2026-03-02T14:00:00Z'), end: at('2026-03-02T15:00:00Z'), repeat: { every: 'week' } }], 'America/New_York', at('2026-03-01T00:00:00Z'), at('2026-03-17T00:00:00Z'));
  same(ny.map(([s]) => new Date(s).toISOString()), ['2026-03-02T14:00:00.000Z', '2026-03-09T13:00:00.000Z', '2026-03-16T13:00:00.000Z'], 'a repeat keeps its wall clock across daylight saving');
  const far = bt.spaceBlocks([{ allDay: false, start: at('2020-01-01T10:00:00Z'), end: at('2020-01-01T10:30:00Z'), repeat: { every: 'day' } }], 'UTC', at('2026-03-01T00:00:00Z'), at('2026-03-03T00:00:00Z'));
  same(far.length, 2, 'a daily repeat from years ago jumps to the window rather than walking to it');
}

// --- at most N a day ------------------------------------------------------------------------------------------------------
{
  const page = base({ hours: { thu: [['09:00', '11:00']], fri: [['09:00', '10:00']] }, perDay: 2 });
  const perDayCount = (day) => (day === '2026-01-01' ? 2 : 0);
  same(free(page, '2026-01-01T00:00:00Z', '2026-01-03T00:00:00Z', 30, { perDayCount }), ['2026-01-02T09:00:00.000Z', '2026-01-02T09:30:00.000Z'], 'a day with its most meetings already has no free times');
}

// --- ics-read: Show as -----------------------------------------------------------------------------------------------------
{
  const file = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:a', 'DTSTART:20260601T090000Z', 'DTEND:20260601T100000Z', 'SUMMARY:Busy one', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'DTSTART:20260601T110000Z', 'DTEND:20260601T120000Z', 'TRANSP:TRANSPARENT', 'SUMMARY:Free one', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', 'DTSTART;VALUE=DATE:20260602', 'DTEND;VALUE=DATE:20260603', 'TRANSP:OPAQUE', 'SUMMARY:Away', 'END:VEVENT',
    'END:VCALENDAR', '',
  ].join('\r\n');
  const read = readCalendar(file, { from: at('2026-05-01T00:00:00Z'), to: at('2026-07-01T00:00:00Z'), now: at('2026-05-01T00:00:00Z'), tz: 'UTC' });
  same(read.map((e) => [e.uid, e.show]), [['a', undefined], ['b', 'free'], ['c', 'busy']], 'TRANSP read as show, left out when not said');
  ok(!('show' in read[0]), 'an event that says nothing has no show at all');
}

console.log(`check-busy-times: ${n} checks passed`);
