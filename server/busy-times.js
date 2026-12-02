// Free and busy (documentation/plans/plan-booking-pages.md, step 2; plan-space-calendars.md, step 6 builds on it). Pure: no
// routes, no files, no clock of its own. It turns calendars into busy blocks (merged, never with a title or a calendar's
// name), and busy blocks plus working hours into free start times. Wall-clock times are read in a named zone with the
// helpers in server/ics.js, so a change to or from daylight saving time moves nothing a person set.
//
// The rules:
//   - A person's other calendars (server/external-calendars.js, eventsFor): a timed event blocks unless it is shown as free
//     (TRANSP:TRANSPARENT, `show: 'free'`); an all-day event blocks its days only when it is shown as busy (`show:
//     'busy'`), since an all-day event is free by default in the calendar apps people use.
//   - A space's events (as server/index.js readFeed reads them): timed events block, repeats included; all-day events do
//     not.
//   - An event with no end blocks NO_END_MINUTES from its start.
//   - The gaps before and after a meeting count as busy around each start time asked about.
//   - A start time is on the page's grid: every `step` minutes from the start of a span of working hours, the whole
//     meeting inside the span, no sooner than `notice` minutes from now and less than `ahead` days from now.
'use strict';

const { offsetAt, instantOfWall } = require('./ics');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NO_END_MINUTES = 60;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPEAT_STEPS = { day: 1, week: 7, '2weeks': 14 };
const MOST_REPEATS = 1500; // occurrences looked at per repeating event, whatever its rule

// A zone Intl accepts, as Intl names it, or null.
function zoneOk(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

// The wall clock at `ms` in `tz`: { y, m, d, hh, mi, ymd, weekday }.
function wallOf(ms, tz) {
  const w = new Date(ms + offsetAt(ms, tz) * MINUTE);
  const y = w.getUTCFullYear();
  const m = w.getUTCMonth() + 1;
  const d = w.getUTCDate();
  return { y, m, d, hh: w.getUTCHours(), mi: w.getUTCMinutes(), ymd: ymdOf(y, m, d), weekday: WEEKDAYS[w.getUTCDay()] };
}
const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const partsOfYmd = (ymd) => ymd.split('-').map(Number);
// The day after (or `n` days after) a 'YYYY-MM-DD', as one.
function addDays(ymd, n) {
  const [y, m, d] = partsOfYmd(ymd);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymdOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
// The instant a day starts in `tz`.
function dayStart(ymd, tz) {
  const [y, m, d] = partsOfYmd(ymd);
  return instantOfWall(y, m, d, 0, 0, tz);
}
const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Blocks [start, end) in milliseconds, sorted and merged: overlapping and touching blocks become one.
function merge(blocks) {
  const sorted = blocks.filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

// A person's other calendars' events (eventsFor's shape) as busy blocks, all-day ones in the page's zone `tz`.
function otherBlocks(events, tz) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== 'object') continue;
    if (e.allDay) {
      if (e.show !== 'busy' || !YMD_RE.test(String(e.start))) continue;
      const last = YMD_RE.test(String(e.end)) && e.end >= e.start ? e.end : e.start;
      out.push([dayStart(e.start, tz), dayStart(addDays(last, 1), tz)]);
      continue;
    }
    if (e.show === 'free') continue;
    const s = Date.parse(e.start);
    const end = e.end ? Date.parse(e.end) : NaN;
    if (!Number.isFinite(s)) continue;
    out.push([s, Number.isFinite(end) && end > s ? end : s + NO_END_MINUTES * MINUTE]);
  }
  return out;
}

// The starts of a repeating timed event between `from` and `to`, on its wall clock in `tz` (the zone the feed reads it in):
// every day, week or two weeks, or monthly and yearly on the same day (the 29th to 31st, and February 29, falling on the
// month's last day, as the Calendar does). Days taken out (`skips`) and days after `until` are left out.
function repeatStarts(start, repeat, tz, from, to, span) {
  const w = wallOf(start, tz);
  const skips = new Set(Array.isArray(repeat.skips) ? repeat.skips : []);
  const until = YMD_RE.test(String(repeat.until)) ? repeat.until : null;
  const out = [];
  const stepDays = REPEAT_STEPS[repeat.every];
  const months = repeat.every === 'month' ? 1 : repeat.every === 'year' ? 12 : 0;
  if (!stepDays && !months) return [start];
  // Jump close to `from` rather than walking from the first occurrence.
  let k = 0;
  if (stepDays) k = Math.max(0, Math.floor((from - span - start) / (stepDays * DAY)) - 1);
  else {
    const f = wallOf(Math.max(start, from - span), tz);
    k = Math.max(0, Math.floor(((f.y - w.y) * 12 + (f.m - w.m)) / months) - 1);
  }
  for (let n = 0; n < MOST_REPEATS; n += 1, k += 1) {
    let y; let m; let d;
    if (stepDays) [y, m, d] = partsOfYmd(addDays(w.ymd, k * stepDays));
    else {
      const total = (w.m - 1) + k * months;
      y = w.y + Math.floor(total / 12);
      m = (total % 12) + 1;
      d = Math.min(w.d, lastDayOf(y, m));
    }
    const ymd = ymdOf(y, m, d);
    if (until && ymd > until) break;
    const at = instantOfWall(y, m, d, w.hh, w.mi, tz);
    if (at >= to) break;
    if (!skips.has(ymd) && at + span > from) out.push(at);
  }
  return out;
}

// A space's events (readFeed's shape: start and end in milliseconds, `repeat` in the Calendar's shape) as busy blocks
// between `from` and `to`: timed ones only. `tz`: the zone the feed read them in (its repeats keep that wall clock).
function spaceBlocks(events, tz, from, to) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== 'object' || e.allDay || !Number.isFinite(e.start)) continue;
    const length = Number.isFinite(e.end) && e.end > e.start ? e.end - e.start : NO_END_MINUTES * MINUTE;
    const starts = e.repeat ? repeatStarts(e.start, e.repeat, tz, from, to, length) : [e.start];
    for (const s of starts) if (s < to && s + length > from) out.push([s, s + length]);
  }
  return out;
}

// "HH:MM" as minutes from midnight; "24:00" is the end of the day.
const minutesOf = (hm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hm));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

// The free start times (milliseconds, ascending) of `page` from `from` to `to` (milliseconds) for a meeting of `length`
// minutes. `page`: { tz, hours: { mon: [["09:00", "17:00"]], ... }, step, before, after, notice (minutes), ahead (days),
// perDay (null or a number) }. `busy`: merged blocks. `perDayCount(ymd)`: the meetings already on that day of the page's
// zone (for `perDay`). `now`: milliseconds.
function freeStarts({ page, busy, from, to, length, now, perDayCount = () => 0 }) {
  const tz = page.tz;
  const lengthMs = length * MINUTE;
  const earliest = Math.max(from, now + (Number(page.notice) || 0) * MINUTE);
  const latest = Math.min(to, now + (Number(page.ahead) || 0) * DAY);
  if (!(latest > earliest)) return [];
  const before = (Number(page.before) || 0) * MINUTE;
  const after = (Number(page.after) || 0) * MINUTE;
  const blocks = busy || [];
  const taken = (s) => {
    const a = s - before;
    const b = s + lengthMs + after;
    // Blocks are sorted: a binary search finds the first that ends after `a`.
    let lo = 0;
    let hi = blocks.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (blocks[mid][1] <= a) lo = mid + 1; else hi = mid; }
    return lo < blocks.length && blocks[lo][0] < b;
  };
  const seen = new Set();
  const out = [];
  // Each day of the page's zone that the window touches (a day before, for a span that runs past midnight's change).
  let day = addDays(wallOf(earliest, tz).ymd, -1);
  const lastDay = wallOf(latest, tz).ymd;
  for (let guard = 0; day <= lastDay && guard < 400; guard += 1, day = addDays(day, 1)) {
    const [y, m, d] = partsOfYmd(day);
    const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    const spans = Array.isArray(page.hours?.[weekday]) ? page.hours[weekday] : [];
    if (page.perDay && perDayCount(day) >= page.perDay) continue;
    for (const [a, b] of spans) {
      const startMin = minutesOf(a);
      const endMin = minutesOf(b);
      if (!(endMin > startMin)) continue;
      const closesAt = instantOfWall(y, m, d, Math.floor(endMin / 60), endMin % 60, tz);
      for (let t = startMin; t + length <= endMin; t += page.step) {
        const s = instantOfWall(y, m, d, Math.floor(t / 60), t % 60, tz);
        if (seen.has(s) || s < earliest || s >= latest || s + lengthMs > closesAt) continue;
        seen.add(s);
        if (!taken(s)) out.push(s);
      }
    }
  }
  return out.sort((p, q) => p - q);
}

// Whether `start` is one of the free start times (the same rules exactly), for the check made just before a booking is
// written.
function isFreeStart({ page, busy, start, length, now, perDayCount }) {
  return freeStarts({ page, busy, from: start, to: start + 1, length, now, perDayCount }).includes(start);
}

module.exports = { zoneOk, wallOf, addDays, dayStart, merge, otherBlocks, spaceBlocks, repeatStarts, freeStarts, isFreeStart, WEEKDAYS, NO_END_MINUTES };
