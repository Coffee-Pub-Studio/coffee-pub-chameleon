// Today, the read (documentation/plans/plan-today.md, phases 1a, 2 and 3): GET /api/today, the page a signed-in person lands on,
// in one request, and POST /api/today/seen, the visits record's mark. A mounted part (the shape of mountComments in
// server/comments.js): server/index.js hands in the helpers it already has, and this file names no module. A kind takes part
// in needs and on by its manifest's `today` block (cleanToday in server/modules.js); the server reads its stored objects, so
// no module code runs and a space nobody opened today still counts. What changed needs no manifest line: every kind a module
// produces is counted.
//
// Privacy is the point. Only the spaces the person is in and may enter are read (readableSpacesOf: a member, the space not
// closed to them, the module on there and readable by their role there), each through refScope, the one check every
// cross-space read makes (hidden fields, a module shut from guests, a library's file sight). A space they cannot enter gives
// no row, no count and no name, and none of its notices. A copy whose original they may not see is left out (copySight).
// Signed out and the access key are 401, a guest 403; an agent's token never gets here (the agent gate answers "An agent
// can't do that.") and an agent's account is refused here too.
//
// Cost: each space's rows of each `today` kind are kept (moduleData.memo) until that module's data there is written, so a
// person with 30 spaces costs one pass over kept rows; what is theirs (needs me, voted or not) is a filter over those per
// request. What changed is a pass over the stored records' `updatedAt` and `by` (already in memory), at most SCAN_MAX
// records a request; Chat's count walks back from the newest message only as far as the mark. The space rows are ordered
// first (from the needs, the new counts and the visits, already in hand) and only the first SPACES_MAX are worked out: each
// space's phases read its measure's count, kept per space (phaseTallyOf's memo), and its facts from memory.
//
// The answer, for the page (public/today.js):
//
//   GET /api/today?tz=<IANA zone>
//   { day, since, next, needs, on, week, changed, notices, spaces, start }
//     day      the person's today, 'YYYY-MM-DD', in `tz` (else the server's zone)
//     since    when they last saw Home (ISO time), or null before the first POST /api/today/seen
//     next     { why, text, row } or null (server/today-rules.js); `row` is a row (an object's, or an ask's), or { space } to
//              enter a space
//     needs    rows that need me: overdue, due today, answers, then asks; at most 50. An ask row (an owner's or the admin's
//              only: a request to enter a space, oldest first) is a row with `module: null`, `ref: null`, `kind: 'access'`,
//              `title` "Mia asks to enter" (read before the space's name), `when` the moment asked, and
//              `ask: { kind: 'access', id, href }`, `href` where it is answered (Set up's People, as the bell links it)
//     on       rows on today, by time; at most 50
//     week     the next seven days (today first), always seven entries by day, for the week strip (plan-home-vision.md, phase 7):
//              [{ day, entries: [{ space: { id, name, icon }, module, title, kind, time, allDay, ref }], more }]
//                kind     'event' (a dated object on that day), 'due' (not done, due that day, for me) or 'decision' (a poll of mine
//                         still to answer, closing that day); `time` ISO or null for a whole-day one. Late rows stay in `needs`.
//                         All-day first, then by time; at most 5 a day, `more` the count left out. Same spaces and permissions as `on`.
//     changed  the New group, one entry a space with something new, the most first; at most 50:
//              [{ space: { id, name, icon }, since, messages, lines: [{ module: { id, name, icon }, kind, added, changed, by }] }]
//                since     the mark this space is counted from (ISO): the later of Home's mark and the space's own
//                messages  Chat messages by others after it (0 when their role may not read Chat there)
//                lines     one a kind with something new, the most first: `added` objects others made, `changed` objects
//                          others changed (made before); `by` up to three names of who did it, never an object's words
//              A space with no mark yet (neither Home's nor its own) gives no entry: there is nothing to compare with,
//              so before the first mark `changed` is empty.
//     notices  the unread notices, as GET /api/notifications lists them ({ id, module, scope, spaceId, title, body, at,
//              read, by, moduleName, icon, ... }), newest first, none about a space the person may not enter (Home's own,
//              the Lobby's, stay); at most 50
//     spaces   where things stand: one a space the person is in and may enter (the same set as `changed`; the Lobby never),
//              at most 100. Those with something for me (a need or something new) first, the most needs first, then the
//              most new; then the rest by `visited`, the latest first, never visited last; then by name:
//              [{ id, name, icon, here, inCall, faces, phases, facts, factsAt, needs, changed, finished, finishedBefore, visited }]
//                here, inCall  how many others are there now, and on its call (the live register; never the person)
//                faces     up to three of them, the first come first: [{ key, name }] (never a guest's)
//                phases    null with no phases, else what the status strip says (public/phases.js, the same rule, on the
//                          person's today, with the measure's states as GET /api/spaces/:id/phases gives them):
//                          { measure, words, label: { of, name, color }, tally, pace, next, countdown, said, segments }
//                            words      chipWords: "Booking · day 2 of 3", "Trip · 12 days to go"
//                            label      "Phase 2 of 5" and the phase's name and colour; tally "3 of 9 done" or ''
//                            pace       paceOf's { state, days, left, words, said, tone } for the label's phase, or null
//                            next       "Trip in 3 days" (or "Trip finished"), or ''; countdown { days, words } or null
//                            nextPhase  that next phase as data, { name, days } (days until it starts), or null: Home's Why
//                                       now says "Next phase, Test, starts in 2 days" from it
//                            said       the whole line, for a screen reader; segments phaseTrack's, for the thin track
//                          under the parallel measure: { measure: 'parallel', words, label, tally, pace, said, bars }
//                          (phaseBars': bars [{ id, label, color, icon, done, total, fraction, count, words, ... }])
//                facts     up to two chips its modules last reported (the status strip's, host.facts), only from modules the
//                          person may read there, a fact's day put in words, a past one left out: [{ module, icon, text,
//                          value?, progress? }]; factsAt the oldest report's time among them (ISO), or null. A fact is
//                          as fresh as that module's last report, so the page may say its age
//                doors     the modules on in this space that the person may read, in module order: [{ module, name, needs }],
//                          `needs` the count of that module's rows in `needs` here
//                needs     how many of `needs` (before the cap of 50) are in this space; changed how many new things
//                          (messages and objects, as `changed` counts them; 0 with no mark yet)
//                finished  how many objects anyone finished there today or in the six days before, in `tz`: a kind's
//                          `today.finished` field (a time or a day the module wrote) on an object whose summary says done; none
//                          with no such field, a hidden one, or one after now. A copy counts once, as its original. Not in the
//                          agent read.
//                finishedBefore  the same count for the seven days before those (8 to 14 days ago), by the same rule, so
//                          the page can say how this week compares; 0 when none. A pair counts once, in its original's week.
//                          Not in the agent read.
//                visited   when the person last entered it (the visits record, ISO), or null
//     start    null, or { reason: 'no-spaces' | 'nothing' } when there is no next step
//     brief    true when Brief me may be drawn: the one AI policy lets this person use AI here (server/ai-policy.js)
//
//   POST /api/today/seen   {} marks Home seen now; { "space": "<id>" } marks that space entered now. Answers { seen } (ISO).
//     The page sends {} when the person leaves Home, and { space } when they enter a space. Home's mark is `since`; a
//     space's own mark only moves that space's count on, and the space marked last is rule 8's `back`.
//
//   POST /api/today/brief  { tz? }  Phase 5, Brief me: the same answer, said in one short paragraph by the environment's AI
//     service (prompt brief@1). Answers { text }. Only row-level facts are sent (briefFacts), never an object's body or a chat
//     message; the AI policy, its rate limit, the month's allowance, the host's calls cap and the call record are the ones
//     every AI route uses; and one brief a person every 30 seconds.
//   GET /api/agent/today?tz=&since=  Phase 5, read_today: an agent's own Today, read only (see the route).
'use strict';

const ics = require('./ics');
const { zoneOk, wallOf, addDays, dayStart, repeatStarts } = require('./busy-times');
const rules = require('./today-rules');
const { spaceTone } = require('./tints');
const { AiError } = require('./ai');
const { MAX_BRIEF_ROWS, BRIEF_TEXT } = require('./prompts/inputs');

const DAY = 24 * 60 * 60 * 1000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_DAYS = 7; // the week strip: today and the six days after
const FINISHED_DAYS = 7; // `finished` on a space row: today and the six days before
const WEEK_PER_DAY = 5; // entries a day of `week` carries; the rest are counted in `more`
const AHEAD_DAYS = 92; // how far rule 7 (the next thing on) looks
const KEEP_MS = 10 * 60 * 1000; // a space's kept rows, at most this long even when nothing is written
const REF_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SPACE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SCAN_MAX = 50000; // stored records looked at for what changed, in one request; past it the rest is not counted
const CHANGED_MAX = 50; // spaces in `changed`
const NOTICES_MAX = 50;
const NAMES_MAX = 3; // names a line of `changed` carries
const SPACES_MAX = 100; // space rows worked out in full, in one request
const FACT_CHIPS = 2; // fact chips a space row carries
const FACES_MAX = 3; // faces a space row carries
const BRIEF_EVERY_MS = 30 * 1000; // one Brief me a person in this time

const ymdMs = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
const ymdOfUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((ymdMs(to) - ymdMs(from)) / DAY);
const msOf = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' ? Date.parse(x) : NaN);

// The moments a dated object is on between `from` and `to` (milliseconds): [{ at, endAt }] for a timed one, its repeat in its
// own zone (the event's `tz`, else the person's, as the Calendar draws it); [{ day, last }] for a whole-day one, repeats
// counted in whole days.
function occurrences(d, zone, from, to) {
  if (d.allDay) {
    const length = d.end && d.end >= d.start ? daysBetween(d.start, d.end) + 1 : 1;
    const span = length * DAY;
    const start = ymdMs(d.start);
    const starts = d.repeat ? repeatStarts(start, d.repeat, 'UTC', from, to, span) : [start];
    return starts.filter((s) => s < to && s + span > from).map((s) => ({ day: ymdOfUtc(s), last: length > 1 ? ymdOfUtc(s + span - DAY) : null }));
  }
  const length = d.end && d.end > d.start ? d.end - d.start : 0;
  const starts = d.repeat ? repeatStarts(d.start, d.repeat, zone, from, to, Math.max(length, 1)) : [d.start];
  return starts.filter((s) => s < to && s + Math.max(length, 1) > from).map((s) => ({ at: s, endAt: length ? s + length : null }));
}

function mountToday(app, deps) {
  const {
    word, modules, moduleData, currentUser, guestOf, hasStreamKey, readableSpacesOf, refScope, objectRows, isFileKind,
    objectSummary, markPair, pairIndex, copySight, moduleCan, modulePerms, spaceIcon, shownModule, livePlaces, serverZone,
    visits, chatHistory, homeSpacesOf, mayReadChat, nameOf, bellList, spaceEntry, lobby,
    phaseRule, phasesHere, roleWords, factsOf, accessAsksFor, brief = null, agentOf = () => null,
  } = deps;

  // A kind's rows in one space as kept: [{ id, value, summary, made }], read once until that module's data there is written.
  // A library's files are never kept (which of them a person may see is theirs alone).
  function keptRows(at, space) {
    const prefix = at.produce.key.replace('{id}', '');
    const read = () => objectRows(at, prefix).flatMap((item) => {
      const id = item.key.slice(prefix.length);
      if (!REF_ID_RE.test(id) || !item.value || typeof item.value !== 'object') return [];
      const made = Number.isFinite(item.value.createdAt) ? item.value.createdAt : Date.parse(item.updatedAt || '') || 0;
      return [{ id, value: item.value, summary: objectSummary(at, id, item.value), made }];
    });
    if (isFileKind(at.manifest, at.produce)) return read();
    const sig = JSON.stringify([at.manifest.version, at.produce.key, at.produce.today, moduleData.stampOf(at.manifest.id, at.scopeKey), at.hide]);
    return moduleData.memo(`today:${at.manifest.id}:${at.produce.kind}:${space.id}`, sig, KEEP_MS, read);
  }

  // Everything the person's Today holds, before the rules: { needs, on, upcoming, calls, spaces }.
  // `only`: a set of space ids to read (an agent's own spaces), else every space readableSpacesOf gives.
  function gather(user, tz, now, only = null) {
    const who = { user, guestSpace: null };
    const today = wallOf(now, tz).ymd;
    const tomorrow = addDays(today, 1);
    const dayFrom = dayStart(today, tz);
    const dayTo = dayStart(tomorrow, tz);
    const aheadTo = dayStart(addDays(today, 1 + AHEAD_DAYS), tz);
    const pairs = pairIndex();
    const sight = copySight(who);
    const pool = []; // { row, summary }: a pair is offered once, below
    let upcoming = null;
    const mine = new Map(); // space id -> { id, name, icon }: every space read, for the calls and for `start`
    const weekEnd = addDays(today, WEEK_DAYS);
    const weekToMs = dayStart(weekEnd, tz);
    const weekPool = []; // { summary, item }: what the week strip marks, one pair offered once as in `pool`
    const doorsBy = new Map(); // space id -> [{ module, name }]: the modules on there the person may read, in module order
    const inWeek = (day) => day >= today && day < weekEnd;
    const finishedFrom = addDays(today, 1 - FINISHED_DAYS);
    const beforeFrom = addDays(finishedFrom, -FINISHED_DAYS); // `finishedBefore`: the seven days before those
    const finishedPool = []; // { summary, space, before }: objects finished in the last 2 x FINISHED_DAYS days, one pair counted once
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      const kinds = manifest.refs.produces.filter((p) => p.today);
      const readable = readableSpacesOf(found, who);
      for (const space of readable) {
        if (only && !only.has(space.id)) continue;
        if (!doorsBy.has(space.id)) doorsBy.set(space.id, []);
        doorsBy.get(space.id).push({ module: manifest.id, name: shownModule(manifest, space.id).name });
      }
      if (!kinds.length) continue;
      for (const space of readable) {
        if (only && !only.has(space.id)) continue;
        const spaceView = { id: space.id, name: space.name, icon: spaceIcon(space) };
        mine.set(space.id, spaceView);
        const perms = modulePerms(who, space.id);
        const mayWrite = moduleCan(manifest, perms, 'write');
        const shown = shownModule(manifest, space.id);
        const moduleView = { id: manifest.id, name: shown.name, icon: shown.icon };
        for (const produce of kinds) {
          let at;
          try {
            at = refScope(who, { provider: manifest.id, kind: produce.kind, scope: 'space', space: space.id, skipConsumer: true });
          } catch (err) {
            if (!err.status) throw err;
            continue; // not on there, or not for this person: nothing of it is said
          }
          const t = produce.today;
          for (const { id, value, summary: kept, made } of keptRows(at, space)) {
            const summary = markPair(kept, pairs);
            if (produce.mirror === 'in' && sight.hides(summary.ref)) continue; // a copy of something they may not see
            const doneAt = produce.summary.doneAt ? value[produce.summary.doneAt] : undefined;
            const done = summary.done === true || (typeof doneAt === 'number' && Number.isFinite(doneAt) && now >= doneAt);
            const base = { title: summary.title, space: spaceView, module: moduleView, kind: produce.kind, ref: summary.ref };
            // finished: done by the module's own flag, with the finished date the module wrote; none, or a field hidden from
            // the person (the done field's is already gone from the summary), and it is not counted.
            if (t.finished && summary.done === true && !(at.hide || []).includes(t.finished)) {
              const day = finishedDay(value[t.finished], now, tz);
              if (day && day >= beforeFrom && day <= today) finishedPool.push({ summary, space: space.id, before: day < finishedFrom });
            }
            // on: what is on today, and the next thing on after today (rule 7).
            if (t.on && produce.dated && !done) {
              const d = ics.readDated(value, produce.dated, tz);
              if (d) {
                const own = !d.allDay && produce.dated.tz && zoneOk(value[produce.dated.tz]) ? zoneOk(value[produce.dated.tz]) : tz;
                const from = d.allDay ? ymdMs(today) : dayFrom;
                const to = d.allDay ? ymdMs(tomorrow) : dayTo;
                for (const o of occurrences(d, own, from, to)) pool.push({ summary, row: onRow(base, o, today, tz, 'on') });
                // The week strip: every occurrence in the next seven days (one that began before today is marked on today).
                for (const o of occurrences(d, own, d.allDay ? ymdMs(today) : dayFrom, d.allDay ? ymdMs(weekEnd) : weekToMs)) {
                  const day = o.day ? (o.day < today ? today : o.day) : wallOf(o.at, tz).ymd;
                  weekPool.push({ summary, item: weekItem(base, 'event', day, o.day ? null : new Date(o.at).toISOString()) });
                }
                const later = occurrences(d, own, d.allDay ? ymdMs(tomorrow) : dayTo, d.allDay ? ymdMs(addDays(tomorrow, AHEAD_DAYS)) : aheadTo)[0];
                if (later) {
                  const row = onRow(base, later, today, tz, 'next');
                  if (!upcoming || row.at < upcoming.row.at || (row.at === upcoming.row.at && row.title < upcoming.row.title)) upcoming = { summary, row };
                }
              }
            }
            // due: not done and its day has come; for the people it names, else for everyone who may write there.
            if (t.due && !done) {
              const raw = summary.end !== undefined ? summary.end : summary.when;
              const isDay = typeof raw === 'string' && YMD.test(raw);
              const ms = isDay ? NaN : msOf(raw);
              const day = isDay ? raw : Number.isFinite(ms) ? wallOf(ms, tz).ymd : null;
              const forMe = t.people ? [].concat(value[t.people] ?? []).includes(user.key) : mayWrite;
              // Late rows are `needs`' (overdue first); the week holds the day itself and the six after.
              if (day && inWeek(day) && forMe) weekPool.push({ summary, item: weekItem(base, 'due', day, isDay ? null : new Date(ms).toISOString()) });
              if (day && day <= today && forMe) {
                pool.push({ summary, row: { ...base, why: day < today ? 'overdue' : 'due', when: isDay ? raw : new Date(ms).toISOString(), end: null, allDay: isDay, days: daysBetween(today, day), at: isDay ? dayStart(day, tz) : ms } });
              }
            }
            // answer: not done, and this person, who may write there, has not answered.
            if (t.answer && !done && mayWrite && !moduleData.get(manifest.id, at.scopeKey, t.answer.replace('{id}', id).replace('{person}', user.key))) {
              const closes = typeof doneAt === 'number' && Number.isFinite(doneAt) ? doneAt : msOf(summary.when);
              const has = Number.isFinite(closes);
              if (has && inWeek(wallOf(closes, tz).ymd)) weekPool.push({ summary, item: weekItem(base, 'decision', wallOf(closes, tz).ymd, new Date(closes).toISOString()) });
              pool.push({ summary, row: { ...base, why: 'answer', when: has ? new Date(closes).toISOString() : null, end: null, allDay: false, days: has ? daysBetween(today, wallOf(closes, tz).ymd) : null, at: has ? closes : null, closes: has ? closes : null, made } });
            }
          }
        }
      }
    }
    // A pair is offered once: a copy is left out when its original is among the rows.
    const seen = new Set(pool.map((p) => keyOf(p.summary.ref)));
    const kept = pool.filter((p) => !(p.summary.copy && seen.has(keyOf(p.summary.twinOf)))).map((p) => p.row);
    if (upcoming && upcoming.summary.copy && seen.has(keyOf(upcoming.summary.twinOf))) upcoming = null;
    const weekSeen = new Set(weekPool.map((p) => keyOf(p.summary.ref)));
    const week = weekOf(today, weekPool.filter((p) => !(p.summary.copy && weekSeen.has(keyOf(p.summary.twinOf)))).map((p) => p.item));
    const finishedSeen = new Set(finishedPool.map((p) => keyOf(p.summary.ref)));
    const finished = new Map(); // space id -> how many finished in the last seven days
    const finishedBefore = new Map(); // space id -> how many finished in the seven days before those
    for (const p of finishedPool) {
      if (p.summary.copy && finishedSeen.has(keyOf(p.summary.twinOf))) continue;
      const by = p.before ? finishedBefore : finished;
      by.set(p.space, (by.get(p.space) || 0) + 1);
    }
    // Others on a call in one of my spaces now, from the live register (their pages' word; the call service is not asked).
    const calls = new Map();
    for (const [key, place] of livePlaces()) {
      if (key === user.key || !place || !place.onCall || !place.space) continue;
      const space = mine.get(place.space) || spaceOf(place.space, user);
      if (!space || (only && !only.has(space.id))) continue;
      mine.set(space.id, space);
      calls.set(space.id, { space, people: (calls.get(space.id)?.people || 0) + 1 });
    }
    return { today, needs: kept.filter((r) => r.why !== 'on'), on: kept.filter((r) => r.why === 'on'), upcoming: upcoming ? upcoming.row : null, calls: [...calls.values()], spaces: mine, week, doors: doorsBy, finished, finishedBefore };
  }
  // The day an object was finished, in `tz`: a time in milliseconds put on its day there, a day ('YYYY-MM-DD') taken as it
  // is. Null when it is neither, or after now (a clock that is wrong). Never another field instead.
  function finishedDay(raw, now, tz) {
    if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 && raw <= now ? wallOf(raw, tz).ymd : null;
    if (typeof raw === 'string' && YMD.test(raw) && Number.isFinite(ymdMs(raw)) && ymdOfUtc(ymdMs(raw)) === raw) return raw;
    return null;
  }
  // One entry of the week strip: its day, and what the page draws (no ref or title beyond the row's own).
  const weekItem = (base, kind, day, time) => ({ day, entry: { space: base.space, module: base.module, title: base.title, kind, time, allDay: time === null, ref: base.ref } });
  // The week, grouped by day: all seven days in order, each with its entries (all-day first, then by time, then title), at
  // most WEEK_PER_DAY, and `more` the ones left out.
  function weekOf(today, items) {
    const by = new Map();
    for (const { day, entry } of items) {
      if (!by.has(day)) by.set(day, []);
      by.get(day).push(entry);
    }
    const order = (a, b) => (a.allDay === b.allDay ? 0 : a.allDay ? -1 : 1) || (a.time || '').localeCompare(b.time || '') || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
    return Array.from({ length: WEEK_DAYS }, (_, i) => {
      const day = addDays(today, i);
      const list = (by.get(day) || []).sort(order);
      return { day, entries: list.slice(0, WEEK_PER_DAY), more: Math.max(0, list.length - WEEK_PER_DAY) };
    });
  }
  // A space with no Today kind on it, for a call: one the person is in and may enter (deps.enterableSpace), never the Lobby.
  function spaceOf(id, user) {
    const space = deps.enterableSpace(id, user);
    return space ? { id: space.id, name: space.name, icon: spaceIcon(space) } : null;
  }

  // What is new in each of the person's spaces since their mark there (the later of Home's and the space's own): Chat
  // messages and the objects others made or changed, per kind, from the stored records' `updatedAt` and `by`. Only the
  // spaces they may enter (`homes`), and in each only the modules on there that their role may read (readableSpacesOf and
  // refScope, as needs and on). Their own changes are not counted; a copy is counted once, as its original (pairIndex).
  function whatChanged(user, homes, marks) {
    const who = { user, guestSpace: null };
    const cutoffs = new Map();
    for (const r of homes) {
      const c = Math.max(marks.home || 0, marks.spaces[r.id] || 0);
      if (c > 0) cutoffs.set(r.id, c);
    }
    if (!cutoffs.size) return [];
    const entries = new Map(); // space id -> { space, since, messages, lines: Map(module|kind -> line) }
    const entryOf = (space) => {
      let e = entries.get(space.id);
      if (!e) {
        e = { space: { id: space.id, name: space.name, icon: spaceIcon(space) }, since: new Date(cutoffs.get(space.id)).toISOString(), messages: 0, lines: new Map() };
        entries.set(space.id, e);
      }
      return e;
    };
    for (const r of homes) {
      if (!cutoffs.has(r.id) || !mayReadChat(user, r)) continue;
      const n = chatHistory.countSince(r.id, cutoffs.get(r.id), user.key);
      if (n) entryOf(r).messages = n;
    }
    const pairs = pairIndex();
    let scanned = 0;
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      if (!manifest.refs.produces.length) continue;
      for (const space of readableSpacesOf(found, who)) {
        const cutoff = cutoffs.get(space.id);
        if (!cutoff) continue;
        // refScope's checks do not depend on the kind, except a library's file sight: asked once per module and space, and
        // again only for a library's files.
        let first = null;
        for (const produce of manifest.refs.produces) {
          if (scanned >= SCAN_MAX) break;
          let at;
          try {
            if (!first || isFileKind(manifest, produce)) {
              at = refScope(who, { provider: manifest.id, kind: produce.kind, scope: 'space', space: space.id, skipConsumer: true });
              first ||= at;
            } else {
              at = { ...first, produce, ref: { ...first.ref, kind: produce.kind } };
            }
          } catch (err) {
            if (!err.status) throw err;
            break; // not on there, or not for this person: nothing of it is counted
          }
          const cut = produce.key.indexOf('{id}');
          if (cut < 0) continue;
          const prefix = produce.key.slice(0, cut);
          const file = isFileKind(manifest, produce);
          let added = 0;
          let changed = 0;
          const people = [];
          for (const item of objectRows(at, prefix)) {
            scanned += 1;
            if (scanned > SCAN_MAX) break;
            const id = item.key.slice(prefix.length);
            if (!REF_ID_RE.test(id)) continue;
            const when = msOf(file ? item.value?.at : item.updatedAt);
            if (!(when > cutoff)) continue;
            const by = String((file ? item.value?.by : item.by) || '');
            if (by === user.key) continue;
            if (produce.mirror === 'in' && pairs.copyOf({ module: manifest.id, kind: produce.kind, scope: 'space', space: space.id, id })) continue;
            const made = file ? when : msOf(item.value?.createdAt);
            if (file || (Number.isFinite(made) ? made > cutoff : item.version === 1)) added += 1;
            else changed += 1;
            if (by && people.length < NAMES_MAX && !people.includes(by)) people.push(by);
          }
          if (!added && !changed) continue;
          const shown = shownModule(manifest, space.id);
          entryOf(space).lines.set(`${manifest.id}|${produce.kind}`, {
            module: { id: manifest.id, name: shown.name, icon: shown.icon }, kind: produce.kind, added, changed,
            by: people.map(nameOf).filter(Boolean),
          });
        }
      }
    }
    // Every space with something new, the most first; the route keeps CHANGED_MAX of them for `changed` and counts all of
    // them on the space rows.
    return [...entries.values()]
      .map((e) => ({ ...e, lines: [...e.lines.values()].sort((a, b) => (b.added + b.changed) - (a.added + a.changed) || a.module.name.localeCompare(b.module.name) || a.kind.localeCompare(b.kind)) }))
      .filter((e) => e.messages > 0 || e.lines.length)
      .sort((a, b) => newCount(b) - newCount(a) || a.space.name.localeCompare(b.space.name));
  }
  const newCount = (e) => e.messages + e.lines.reduce((n, l) => n + l.added + l.changed, 0);

  // Rule 5's rows: the requests to enter a space that wait for this person's answer (an owner's or the admin's; nobody else
  // settles them). A row has no module and no ref; `ask` says what it is and where it is answered (the bell's own link).
  function askRows(user, tz, today) {
    return accessAsksFor(user).map((q) => ({
      title: `${q.name || 'Someone'} asks to enter`, why: 'ask', when: new Date(q.at).toISOString(), end: null, allDay: false,
      days: daysBetween(today, wallOf(q.at, tz).ymd), space: { id: q.space.id, name: q.space.name, icon: spaceIcon(q.space) },
      module: null, kind: 'access', ref: null, ask: { kind: 'access', id: q.id, href: `/?setup=${encodeURIComponent(q.space.id)}#members` }, at: q.at, made: q.at,
    }));
  }

  // Where one space stands, as its status strip says it (public/phases.js, the one rule, read here as the page reads it): the
  // template's phases on the space's dates, on the person's today, with the measure's states. Null with no phases.
  //   timeline measures: { measure, words, label, tally, pace, next, nextPhase, countdown, said, segments }  (Phases.phaseTrack, chipWords, countdown)
  //   nextPhase: the next dated phase that has not started, { name, days } (days until it starts, 1 or more), or null
  //   parallel:          { measure, words, label, tally, pace, said, bars }                       (Phases.phaseBars)
  function phasesOf(space, today) {
    const { phases, measure, states: measured } = phasesHere(space);
    const list = phaseRule.cleanPhases(phases);
    if (!list.length || !measured) return null;
    if (measure === 'parallel') {
      const spec = phaseRule.phaseBars(measured, { phases: list, dates: space.phases || {}, today });
      if (!spec) return null;
      return { measure, words: spec.close.tally || spec.label.name, label: spec.label, tally: spec.close.tally, pace: spec.close.pace, said: spec.said, bars: spec.bars };
    }
    const icons = Object.fromEntries(list.filter((p) => p.icon).map((p) => [p.id, p.icon]));
    const bands = phaseRule.timelineOf(list, space.phases || {}, { today, created: space.createdAt });
    const track = phaseRule.phaseTrack(bands, today, measured, icons, roleWords());
    if (!track) return null;
    return {
      measure, words: phaseRule.chipWords(bands.filter((b) => !b.skipped), today), label: track.label, tally: track.close.tally, pace: track.close.pace,
      next: track.close.next, nextPhase: track.next ? { name: track.next.label, days: track.next.days } : null,
      countdown: phaseRule.countdown(bands, today), said: track.said, segments: track.segments,
    };
  }

  // The facts a space's modules last reported (the status strip's chips), as this person reads them today: a fact's day put in
  // words and one whose day has passed left out (Phases.factsToday), each module's by its order, at most FACT_CHIPS. Never an
  // object's words: only what a module reported for the strip.
  function factsChips(user, space, today) {
    const all = [];
    factsOf(user, space).forEach((m, mi) => phaseRule.factsToday(m.facts, today, 'en-US').forEach((f, fi) => all.push({ f, module: m.module, at: m.at, rank: [Number.isInteger(f.order) ? f.order : 50, mi, fi] })));
    all.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]);
    const shownFacts = all.slice(0, FACT_CHIPS);
    return {
      facts: shownFacts.map(({ f, module }) => ({ module, icon: f.icon, text: f.text, ...(f.value ? { value: f.value } : {}), ...(typeof f.progress === 'number' ? { progress: f.progress } : {}) })),
      factsAt: shownFacts.length ? new Date(Math.min(...shownFacts.map((x) => x.at))).toISOString() : null,
    };
  }

  // The space rows: one a space the person is in and may enter (`homes`, the same set as `changed`). Those with something for
  // them (a need, something new) first, the most needs first, then the most new; then the rest by their last visit, the latest
  // first, never visited last; then by name. Only the first SPACES_MAX are kept, and only they are worked out in full.
  function spaceRows(user, homes, { needs, entries, marks, today, doors, finished, finishedBefore }) {
    const needsBy = new Map();
    const needsIn = new Map(); // space id|module id -> count
    for (const r of needs) {
      if (!r.space) continue;
      needsBy.set(r.space.id, (needsBy.get(r.space.id) || 0) + 1);
      if (r.module) needsIn.set(`${r.space.id}|${r.module.id}`, (needsIn.get(`${r.space.id}|${r.module.id}`) || 0) + 1);
    }
    const newBy = new Map(entries.map((e) => [e.space.id, newCount(e)]));
    const seenAt = (r) => marks.spaces[r.id] || 0;
    const forMe = (r) => (needsBy.get(r.id) || 0) > 0 || (newBy.get(r.id) || 0) > 0;
    const ordered = homes.slice().sort((a, b) => (forMe(b) - forMe(a))
      || (forMe(a) ? (needsBy.get(b.id) || 0) - (needsBy.get(a.id) || 0) || (newBy.get(b.id) || 0) - (newBy.get(a.id) || 0) : 0)
      || seenAt(b) - seenAt(a) || a.name.localeCompare(b.name)).slice(0, SPACES_MAX);
    // Who is there now, from the live register (their pages' word), once for every row: never the person, never a guest's face.
    const here = new Map();
    for (const [key, place] of livePlaces()) {
      if (key === user.key || !place || !place.space) continue;
      let h = here.get(place.space);
      if (!h) here.set(place.space, (h = { here: 0, inCall: 0, people: [] }));
      h.here += 1;
      if (place.onCall) h.inCall += 1;
      if (!place.guest) h.people.push({ key, since: place.since || 0 });
    }
    return ordered.map((r) => {
      const h = here.get(r.id) || { here: 0, inCall: 0, people: [] };
      const faces = h.people.sort((a, b) => a.since - b.since).slice(0, FACES_MAX)
        .map((p) => ({ key: p.key, name: nameOf(p.key) })).filter((p) => p.name);
      return {
        id: r.id, name: r.name, icon: spaceIcon(r), tone: spaceTone(r),
        here: h.here, inCall: h.inCall, faces,
        phases: phasesOf(r, today),
        ...factsChips(user, r, today),
        needs: needsBy.get(r.id) || 0,
        doors: (doors.get(r.id) || []).map((d) => ({ module: d.module, name: d.name, needs: needsIn.get(`${r.id}|${d.module}`) || 0 })),
        changed: newBy.get(r.id) || 0,
        finished: finished.get(r.id) || 0,
        finishedBefore: finishedBefore.get(r.id) || 0,
        visited: marks.spaces[r.id] ? new Date(marks.spaces[r.id]).toISOString() : null,
      };
    });
  }

  // The space the person entered last, among those they may enter now (rule 8), or null.
  function backOf(homes, marks) {
    let best = null;
    for (const r of homes) {
      const at = marks.spaces[r.id];
      if (at && (!best || at > best.at)) best = { at, space: { id: r.id, name: r.name, icon: spaceIcon(r) } };
    }
    return best ? { space: best.space } : null;
  }

  const keyOf = (ref) => (ref ? `${ref.module}|${ref.kind}|${ref.scope}|${ref.space || ''}|${ref.id}` : '');
  const onRow = (base, o, today, tz, why) => (o.day
    ? { ...base, why, when: o.day, end: o.last, allDay: true, days: daysBetween(today, o.day), at: dayStart(o.day, tz) }
    : { ...base, why, when: new Date(o.at).toISOString(), end: o.endAt ? new Date(o.endAt).toISOString() : null, allDay: false, days: daysBetween(today, wallOf(o.at, tz).ymd), at: o.at, endAt: o.endAt });
  // A row as the page gets it: the rules' own fields (at, endAt, closes, made) left out.
  const shown = (r) => (r ? { title: r.title, why: r.why, when: r.when ?? null, end: r.end ?? null, allDay: Boolean(r.allDay), days: r.days ?? null, space: r.space, module: r.module, kind: r.kind, ref: r.ref, ...(r.ask ? { ask: r.ask } : {}) } : r);

  // The person asking, or null after the refusal: signed out and the access key 401, a guest and an agent 403.
  function personOf(req, res) {
    const user = currentUser(req);
    if (!user) {
      if (guestOf(req)) return void res.status(403).json({ error: `${word('guest', { many: true, cap: true })} have no Today.` });
      if (hasStreamKey(req)) return void res.status(401).json({ error: 'The access key has no Today. Sign in to see yours.' });
      return void res.status(401).json({ error: 'sign in first' });
    }
    if (user.agent) return void res.status(403).json({ error: "An agent can't do that." });
    return user;
  }

  // The person's zone from `tz` (a query's or a body's), the server's when none: { tz } or { error }.
  function zoneFrom(raw) {
    if (raw === undefined || raw === '') return { tz: serverZone() };
    const tz = zoneOk(String(raw));
    return tz ? { tz } : { error: 'tz is a time zone, such as Europe/Lisbon.' };
  }

  // Today, worked out once for one person: the answer GET /api/today sends, and what Brief me and read_today read.
  // `agent`: read_today's narrower answer for an agent's account (its own spaces only, never the Lobby; no ask rows, no
  // notices, no space rows) whose `changed` counts from `since` (milliseconds, or null: nothing), since an agent has no
  // visits marks and never writes one. Nothing here writes anything.
  function todayOf(user, tz, now, { agent = false, since = null } = {}) {
    const homes = homeSpacesOf(user);
    const got = gather(user, tz, now, agent ? new Set(homes.map((r) => r.id)) : null);
    const marks = agent ? { home: since, spaces: {} } : visits.of(user.key);
    const entries = whatChanged(user, homes, marks);
    const changed = entries.slice(0, CHANGED_MAX);
    const needs = agent ? got.needs : [...got.needs, ...askRows(user, tz, got.today)];
    const next = rules.pickNext({
      now, tz, calls: got.calls, needs, on: got.on, upcoming: got.upcoming,
      changed: changed.map((e) => ({ space: e.space, count: newCount(e), text: rules.changedText(e) })),
      back: backOf(homes, marks),
    });
    const answer = {
      day: got.today,
      since: marks.home ? new Date(marks.home).toISOString() : null,
      next: next ? { why: next.why, text: next.text, row: next.row.ref || next.row.ask ? shown(next.row) : { space: next.row.space } } : null,
      needs: rules.orderNeeds(needs).map(shown),
      on: rules.orderOn(got.on).map(shown),
      changed,
    };
    if (agent) return answer;
    const enterable = new Set([...homes.map((r) => r.id), lobby]); // Home's own (the Lobby's) notices stay
    return {
      ...answer,
      notices: bellList(user.key).filter((n) => !n.read && (!n.spaceId || enterable.has(n.spaceId))).slice(0, NOTICES_MAX),
      week: got.week,
      spaces: spaceRows(user, homes, { needs, entries, marks, today: got.today, doors: got.doors, finished: got.finished, finishedBefore: got.finishedBefore }),
      start: next ? null : { reason: homes.length ? 'nothing' : 'no-spaces' },
    };
  }

  // Whether Brief me is drawn for this person: the one AI policy says yes (the AI Assistant on, a service set up, within the
  // allowance, the role's Use AI). Never a button that leads to a refusal of that kind.
  const briefOffered = (user) => Boolean(brief && brief.check(user).ok);

  app.get('/api/today', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const zone = zoneFrom(req.query.tz);
    if (zone.error) return res.status(400).json({ error: zone.error });
    const answer = todayOf(user, zone.tz, Date.now());
    res.set('Cache-Control', 'no-store');
    res.json({ ...answer, brief: briefOffered(user) });
  });

  // --- Brief me (phase 5) ----------------------------------------------------------------------------------------------
  // The facts a brief is written from: only what the person's Today rows already carry (a title, the space's and the
  // module's names, when in words) and the counts of what is new, never an object's body, a chat message or a person's name
  // (an ask row says only that someone asks). Only rows of a space where the AI may see them (brief.sees: the space's AI
  // switch, the person's Use AI there, What AI may see), every text redacted. At most MAX_BRIEF_ROWS a list; `counts` are
  // the totals of what was sent.
  function briefFacts(user, answer, tz) {
    const say = (t) => brief.redact(String(t || '')).replace(/\s+/g, ' ').trim().slice(0, BRIEF_TEXT);
    const may = (space, module) => Boolean(space && space.id) && brief.sees(user, space.id, module ? module.id : null);
    const timeOf = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
    const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const whenOf = (r) => {
      if (r.why === 'overdue') return `overdue by ${plural(Math.max(1, -(r.days || 0)), 'day')}`;
      if (r.why === 'due') return 'due today';
      if (r.why === 'ask') return 'waiting for your answer';
      if (r.why === 'answer') return r.days === null ? 'needs your answer' : r.days <= 0 ? 'needs your answer; closes today' : r.days === 1 ? 'needs your answer; closes tomorrow' : `needs your answer; closes in ${r.days} days`;
      if (r.allDay) return 'all day';
      return r.end ? `${timeOf(r.when)} to ${timeOf(r.end)}` : timeOf(r.when);
    };
    const rowOf = (r) => ({ title: say(r.why === 'ask' ? 'Someone asks to enter' : r.title || 'Untitled'), when: whenOf(r), space: say(r.space.name), ...(r.module ? { module: say(r.module.name) } : {}) });
    const needs = answer.needs.filter((r) => may(r.space, r.module)).map(rowOf);
    const on = answer.on.filter((r) => may(r.space, r.module)).map(rowOf);
    const changed = answer.changed.filter((e) => may(e.space, null)).map((e) => {
      const lines = e.lines.filter((l) => may(e.space, l.module));
      return { space: say(e.space.name), messages: e.messages, added: lines.reduce((n, l) => n + l.added, 0), changed: lines.reduce((n, l) => n + l.changed, 0) };
    }).filter((e) => e.messages + e.added + e.changed > 0);
    const n = answer.next;
    const nextSpace = n && n.row ? n.row.space : null;
    const next = n && n.text && may(nextSpace, n.row.module || null) && !(n.row.ask) ? say(n.text) : null;
    return {
      next,
      needs: needs.slice(0, MAX_BRIEF_ROWS),
      on: on.slice(0, MAX_BRIEF_ROWS),
      changed: changed.slice(0, MAX_BRIEF_ROWS),
      counts: { needs: needs.length, on: on.length, changed: changed.length },
    };
  }

  // One brief a person every BRIEF_EVERY_MS: the moment each person's last one was taken, by environment and person.
  const briefTaken = new Map();
  function briefWait(key, now) {
    for (const [k, at] of briefTaken) if (now - at >= BRIEF_EVERY_MS) briefTaken.delete(k); // a short map: only the last 30 s
    const at = briefTaken.get(key);
    return at ? Math.ceil((at + BRIEF_EVERY_MS - now) / 1000) : 0;
  }

  // POST /api/today/brief { tz? }: Today, as GET /api/today answers it for this person, said in one short paragraph by the
  // environment's AI service. Answers { text }. Nothing is kept but the AI's call record (counts, never the words).
  app.post('/api/today/brief', async (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const body = req.body === undefined ? {} : req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => k !== 'tz')) return res.status(400).json({ error: 'Send {}, or { "tz": "<time zone>" }.' });
    const zone = zoneFrom(body.tz);
    if (zone.error) return res.status(400).json({ error: zone.error });
    if (!brief) return res.status(503).json({ error: 'AI is not set up here.' });
    const allowed = brief.check(user);
    if (!allowed.ok) return brief.refuse(res, allowed, user);
    const now = Date.now();
    const facts = briefFacts(user, todayOf(user, zone.tz, now), zone.tz);
    // Nothing to say: said without the AI, and nothing counted.
    if (!facts.next && !facts.needs.length && !facts.on.length && !facts.changed.length) return res.json({ text: 'Nothing needs you today.' });
    const key = brief.turnKey(user);
    const wait = briefWait(key, now);
    if (wait) return res.status(429).set('Retry-After', String(wait)).json({ error: `One brief every 30 seconds. Try again in ${wait} second${wait === 1 ? '' : 's'}.` });
    const turn = brief.takeTurn(user);
    if (!turn.ok) return brief.refuse(res, turn, user);
    briefTaken.set(key, now);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: zone.tz, weekday: 'long' }).format(new Date(now));
    try {
      const out = await brief.run(user, { today: { date: wallOf(now, zone.tz).ymd, weekday, timeZone: zone.tz }, brief: facts, words: { object: word('object'), objects: word('object', { many: true }), space: word('space') } }, facts.counts);
      brief.counted();
      res.json({ text: out.text });
    } catch (err) {
      // Failed before the service did any work, or on this server's side: the turns are given back. A billed failure counts.
      if (!(err instanceof AiError) || err.refund) { brief.giveBack(user); briefTaken.delete(key); } else if (err.paid) brief.counted();
      if (err instanceof AiError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  });

  // --- read_today, for an agent (phase 5) ------------------------------------------------------------------------------
  // GET /api/agent/today?tz=&since=: an agent's own Today, read only. The spaces it is in and may enter (never the Lobby), and
  // in each only the modules its Agent column may read there (readableSpacesOf and refScope read its column, as for any
  // read). Answers { day, since, next, needs, on, changed }: no ask rows, no notices, no space rows, and no visits mark is read
  // or written, the owner's or its own. `changed` counts what others did after `since` (an ISO time the agent keeps, such as
  // when it last asked), else it is empty. On the agent gate's list (server/agent-routes.js): a read, in the owner's log.
  app.get('/api/agent/today', (req, res) => {
    const agent = agentOf(req);
    if (!agent) return currentUser(req) ? res.status(403).json({ error: "This is for an agent's token only." }) : res.status(401).json({ error: 'sign in first' });
    if (agent.kind === 'setup') return res.status(403).json({ error: "An agent can't do that." });
    const zone = zoneFrom(req.query.tz);
    if (zone.error) return res.status(400).json({ error: zone.error });
    const now = Date.now();
    let since = null;
    if (req.query.since !== undefined && req.query.since !== '') {
      since = Date.parse(String(req.query.since));
      if (!Number.isFinite(since) || since > now) return res.status(400).json({ error: 'since is a time that has passed, such as 2026-12-16T09:00:00Z.' });
    }
    res.set('Cache-Control', 'no-store');
    res.json(todayOf(agent, zone.tz, now, { agent: true, since }));
  });

  // The visits record's mark: {} for Home, { space } for a space entered. Only a space the person may enter is marked.
  app.post('/api/today/seen', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const body = req.body === undefined ? {} : req.body;
    const shape = `Send {} for Home, or { "space": "<id>" } for the ${word('space')} entered.`;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => k !== 'space')) return res.status(400).json({ error: shape });
    let spaceId = null;
    if (body.space !== undefined) {
      if (typeof body.space !== 'string' || !SPACE_ID_RE.test(body.space)) return res.status(400).json({ error: shape });
      const entry = spaceEntry(body.space, user);
      if (!entry.space) return res.status(entry.status).json({ error: entry.error });
      spaceId = entry.space.id;
    }
    const at = visits.mark(user.key, spaceId);
    res.json({ seen: new Date(at).toISOString() });
  });
}

module.exports = { mountToday, occurrences };
