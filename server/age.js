// A person's age (documentation/plans/plan-minors.md, step 1): the rule on a birth date, and nothing about a request. Pure.
//
//   Asked        at sign-up, an invite and a guest's form on a hosted server, or with ASK_BIRTH_DATE=true: under 13 is refused and no date is
//                kept. An account an owner makes there holds `askBorn` until its person answers, at their first sign-in: 13 and over
//                comes in and nothing is kept, under 13 holds `ageClosed`. An account with neither is not asked. With
//                PARENT_CONSENT=true (`kept`) everyone is asked, and the date is kept:
//   An account   holds `born`, a day ("2010-04-30"): answered only to the person, in no log, never in an owner's copy. One found
//                to be under 13 holds `ageClosed`, when that was, and no date.
//   A standing   'unknown' (no date yet: asked once), 'closed' (under 13), 'minor' (13 to 17), 'adult'. Worked out from the day it
//                is now each time, so a birthday changes it by itself. Someone born on 29 February has theirs on 1 March in a year without one.
//   Never asked  the host admin's stand-in, agents and demo people: they read as adults. An ordinary agent goes by its person.
'use strict';

const YOUNGEST = 13;
const ADULT = 18;
const OLDEST = 120;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// A real day as "YYYY-MM-DD", or null.
function cleanDay(value) {
  const m = typeof value === 'string' ? DAY_RE.exec(value) : null;
  if (!m) return null;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value ? value : null;
}

// The same day `years` before, as text: a birth date at or before it is at least that old. (It may be a 29 February that never
// was, which still compares as the day it stands for.)
const yearsBefore = (today, years) => `${String(Number(today.slice(0, 4)) - years).padStart(4, '0')}${today.slice(4)}`;

// A birth date as sent: the day when it could be someone's, else null.
function cleanBorn(value, today) {
  const day = cleanDay(value);
  return day && day <= today && day > yearsBefore(today, OLDEST) ? day : null;
}

// The day it is in `tz`, "YYYY-MM-DD".
const formatters = new Map();
function dayIn(tz, now = Date.now()) {
  if (!formatters.has(tz)) formatters.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
  const got = {};
  for (const p of formatters.get(tz).formatToParts(now)) got[p.type] = p.value;
  return `${got.year}-${got.month}-${got.day}`;
}

const standingOf = (born, today) => (born > yearsBefore(today, YOUNGEST) ? 'closed' : born > yearsBefore(today, ADULT) ? 'minor' : 'adult');

const neverAsked = (user) => user.hostAdmin === true || user.agent === true || user.demo === true;

// An account's standing today. `kept`: everyone is asked and dates are kept (PARENT_CONSENT); without, only who is marked (`askBorn`).
function standing(user, today, { kept = true } = {}) {
  if (neverAsked(user)) return 'adult';
  if (user.ageClosed) return 'closed';
  if (!kept) return user.askBorn ? 'unknown' : 'adult';
  return user.born ? standingOf(user.born, today) : 'unknown';
}

// Whether an account is kept out of everything, and out of every list of people: closed, or a minor no parent has agreed for.
// Nothing records a parent's agreement yet (step 3), so every minor is held.
const isHeld = (user, today, opts) => ['closed', 'minor'].includes(standing(user, today, opts));

module.exports = { YOUNGEST, ADULT, cleanDay, cleanBorn, dayIn, standingOf, neverAsked, standing, isHeld };
