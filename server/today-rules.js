// Today's rules (documentation/plans/plan-today.md, "The next step: rules, first match wins"). Pure: rows in, the order of
// Needs you and Today and the one next step out. No store, no clock of its own (`now` is handed in), no AI: the same rows
// give the same answer every time, so tools/check-today.mjs checks it case by case.
//
// A row is { title, why, when, end, allDay, days, space: { id, name, icon }, module: { id, name, icon }, kind, ref } plus the
// fields only the rules read, which the route strips before answering: `at` (the moment it starts or is due, in
// milliseconds, for sorting), `closes` (an answer's closing moment, or null) and `made` (when it was stored).
//   why      now, overdue, due, answer, ask, on, catch-up, next or back
//   when     'YYYY-MM-DD' for a whole day, else an ISO time
//   days     whole days from the person's today to the row's day: -2 is two days ago, 0 today, 3 in three days
// The rules, in order; the first that matches is the next step:
//   1. now       a call is running in one of my spaces, or something on starts within the hour (or is on right now)
//   2. overdue   the oldest overdue thing that needs me
//   3. due       the first thing due today
//   4. answer    the vote or answer that closes soonest, else the oldest
//   5. ask       an ask only I can settle (a request to enter a space, for an owner or the admin)
//   6. catch-up  the space with the most new since my last visit
//   7. next      the next thing on, any day
//   8. back      the space I entered last
//   9. none      next is null (the route's `start` says why)
'use strict';

const HOUR = 60 * 60 * 1000;
const CAP = 50;
const WHYS = ['now', 'overdue', 'due', 'answer', 'ask', 'on', 'catch-up', 'next', 'back'];

const byText = (a, b) => String(a.title).localeCompare(String(b.title));
const atOf = (r) => (Number.isFinite(r.at) ? r.at : Infinity);

// Needs you: overdue first (oldest first), then due today, then answers (closing soonest, else oldest), then asks. At most 50.
function orderNeeds(rows) {
  const rank = { overdue: 0, due: 1, answer: 2, ask: 3 };
  const answerKey = (r) => (Number.isFinite(r.closes) ? r.closes : Infinity);
  return rows.filter((r) => r && r.why in rank).slice().sort((a, b) => rank[a.why] - rank[b.why]
    || (a.why === 'answer' ? answerKey(a) - answerKey(b) || (a.made || 0) - (b.made || 0) : atOf(a) - atOf(b))
    || byText(a, b)).slice(0, CAP);
}

// Today: the day's things by time, a whole day before the timed ones (it starts at midnight). At most 50.
function orderOn(rows) {
  return rows.filter((r) => r && r.why === 'on').slice().sort((a, b) => (b.allDay === true) - (a.allDay === true) || atOf(a) - atOf(b) || byText(a, b)).slice(0, CAP);
}

// Words for a moment or a day in the person's zone.
function timeWords(ms, tz) {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
}
function dayWords(row, tz) {
  if (row.days === 0) return 'today';
  if (row.days === 1) return 'tomorrow';
  const ms = row.allDay ? Date.parse(`${row.when}T12:00:00Z`) : Date.parse(row.when);
  const zone = row.allDay ? 'UTC' : tz;
  if (row.days > 1 && row.days < 7) return new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long' }).format(new Date(ms));
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(ms));
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const inSpace = (row) => (row.space && row.space.name ? ` in ${row.space.name}` : '');
// A title as the next step's sentence says it. A title that names its area and then starts with that same word again
// ("Research: Research from any AI", an issue's area then its words) drops the first, so the sentence never says it twice
// (Thomas, 2026-12-18). The match ignores case and stops at a whole word ("Research: Researchers met" is kept). Any other
// title is said whole: a label that adds something ("Core: Profile photo won't save") stays.
function leadTitle(title) {
  const t = String(title ?? '');
  const m = /^([^:\n]{1,60}):\s+([\s\S]+)$/.exec(t);
  if (!m) return t;
  const label = m[1].trim();
  const rest = m[2];
  if (!label || !rest.toLowerCase().startsWith(label.toLowerCase())) return t;
  return /^[\p{L}\p{N}]/u.test(rest.slice(label.length)) ? t : rest;
}

// The sentence for one space's entry in `changed` (server/today.js), for rule 6: "12 new messages and 3 changes in
// Portugal." A change is an object others made or changed; '' when there is nothing.
function changedText({ space, messages = 0, lines = [] }) {
  const things = lines.reduce((n, l) => n + (l.added || 0) + (l.changed || 0), 0);
  const parts = [];
  if (messages) parts.push(plural(messages, 'new message', 'new messages'));
  if (things) parts.push(plural(things, 'change', 'changes'));
  return parts.length && space ? `${parts.join(' and ')} in ${space.name}.` : '';
}

// The one next step: { why, text, row } or null. `input`:
//   now      the moment, in milliseconds
//   tz       the person's zone, for the words
//   calls    [{ space, people }]: others on a call in one of my spaces now
//   needs    rows (overdue, due, answer, ask), in any order
//   on       rows on today, in any order
//   upcoming the next thing on after today, or null (rule 7)
//   changed  [{ space, count, text }]: what is new since my last visit (rule 6; from the visits record, server/visits.js)
//   back     { space } the space I entered last, or null (rule 8; from the visits record)
// A rule with nothing to go on is passed over. The sentence always says why; `row` is what the button opens (a row with
// `ref`, or { space } to enter a space).
function pickNext({ now, tz = 'UTC', calls = [], needs = [], on = [], upcoming = null, changed = [], back = null } = {}) {
  // 1. now: a call running in one of my spaces (the most people first), else something on that starts within the hour or is
  // on right now (the soonest).
  const call = calls.filter((c) => c && c.space && c.people > 0).sort((a, b) => b.people - a.people || String(a.space.name).localeCompare(String(b.space.name)))[0];
  if (call) {
    return { why: 'now', text: `${call.people === 1 ? '1 person is' : `${call.people} people are`} in a call in ${call.space.name} now.`, row: { space: call.space } };
  }
  const soon = on.filter((r) => !r.allDay && Number.isFinite(r.at) && (
    (r.at >= now && r.at - now <= HOUR) || (r.at < now && Number.isFinite(r.endAt) && r.endAt > now)
  )).sort((a, b) => a.at - b.at || byText(a, b))[0];
  if (soon) {
    const text = soon.at <= now ? `${leadTitle(soon.title)} is on now${inSpace(soon)}.` : `${leadTitle(soon.title)} starts at ${timeWords(soon.at, tz)}${inSpace(soon)}.`;
    return { why: 'now', text, row: soon };
  }
  const ordered = orderNeeds(needs);
  // 2. overdue: the oldest.
  const overdue = ordered.find((r) => r.why === 'overdue');
  if (overdue) {
    const late = Math.max(1, -overdue.days || 1);
    return { why: 'overdue', text: `${leadTitle(overdue.title)} is overdue by ${plural(late, 'day', 'days')}${inSpace(overdue)}.`, row: overdue };
  }
  // 3. due: the first due today.
  const due = ordered.find((r) => r.why === 'due');
  if (due) return { why: 'due', text: `${leadTitle(due.title)} is due today${inSpace(due)}.`, row: due };
  // 4. answer: closing soonest, else the oldest.
  const answer = ordered.find((r) => r.why === 'answer');
  if (answer) {
    const closes = Number.isFinite(answer.closes) && answer.closes > now ? ` It closes ${answer.closes - now < 24 * HOUR ? `at ${timeWords(answer.closes, tz)}` : dayWords({ ...answer, when: new Date(answer.closes).toISOString(), allDay: false }, tz)}.` : '';
    return { why: 'answer', text: `Answer "${leadTitle(answer.title)}"${inSpace(answer)}.${closes}`, row: answer };
  }
  // 5. ask: one only I can settle.
  const ask = ordered.find((r) => r.why === 'ask');
  // An ask's title reads before its space's name: "Mia asks to enter" and "The Salt Crown".
  if (ask) return { why: 'ask', text: `${ask.title}${ask.space && ask.space.name ? ` ${ask.space.name}` : ''}.`, row: ask };
  // 6. catch-up: the space with the most new.
  const most = changed.filter((c) => c && c.space && c.count > 0).sort((a, b) => b.count - a.count || String(a.space.name).localeCompare(String(b.space.name)))[0];
  if (most) return { why: 'catch-up', text: most.text || `${plural(most.count, 'new thing', 'new things')} in ${most.space.name}.`, row: { space: most.space } };
  // 7. next: the next thing on, any day.
  if (upcoming) return { why: 'next', text: `${leadTitle(upcoming.title)}, ${dayWords(upcoming, tz)}${inSpace(upcoming)}.`, row: upcoming };
  // 8. back: the space I entered last.
  if (back && back.space) return { why: 'back', text: `Back to ${back.space.name}.`, row: { space: back.space } };
  // 9. none.
  return null;
}

module.exports = { orderNeeds, orderOn, pickNext, changedText, leadTitle, WHYS, CAP };
