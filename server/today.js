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
//   { day, since, next, needs, on, week, changed, notices, spaces, start, counts }
//     day      the person's today, 'YYYY-MM-DD', in `tz` (else the server's zone)
//     since    when they last saw Home (ISO time), or null before the first POST /api/today/seen
//     getStarted  what this person still has to set up, { hidden, left, rows } or null (server/get-started.js)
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
//                since     the mark this space is counted from (ISO): the latest of Home's mark, the space's own entry
//                          and the moment the person last left it (the Dashboard's leave mark)
//                messages  Chat messages by others after it (0 when their role may not read Chat there)
//                lines     one a kind with something new, the most first: `added` objects others made, `changed` objects
//                          others changed (made before); `by` up to three names of who did it, never an object's words
//              A space with no mark yet (neither Home's nor its own) gives no entry: there is nothing to compare with,
//              so before the first mark `changed` is empty.
//     notices  the unread notices, as GET /api/notifications lists them ({ id, module, scope, spaceId, title, body, at,
//              read, by, moduleName, icon, ... }), newest first, none about a space the person may not enter; at
//              most 50
//     mentions the Chat messages that name this person, or answer one of theirs, and that they have not seen yet, newest first, at
//              most 10: [{ id, title, text, at, why: 'mention' | 'reply' | 'everyone', href, space: { id, name, icon } }]. `title`
//              "Lee mentioned you", `text` the message's words now, `href` its place in Chat, `id` the notice's. Opening the bell
//              does not take one off; seeing the message does (POST /api/notifications/read { seen }). Not in the agent read.
//     spaces   where things stand: one a space the person is in and may enter (the same set as `changed`),
//              at most 100. Those with something for me (a need or something new) first, the most needs first, then the
//              most new; then the rest by `visited`, the latest first, never visited last; then by name:
//              [{ id, name, icon, here, inCall, faces, phases, facts, factsAt, needs, changed, finished, finishedBefore, visited }]
//                here, inCall  how many others are there now, and on its call (the live register; never the person)
//                faces     up to five of them, the people on the call first, then the rest, the first come first: [{ key, name, onCall }] (never a guest's)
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
//     counts   { todo?: { open, late } }: the left column's numbers. `todo`, only while the To-do destination is shown to this
//              person: its main module's `today.due` objects not done and theirs by the due rule (the people it names, else
//              everyone who may write there), with or without a day, in the spaces read here and the environment's own list, a
//              copy not counted beside its original; `late` those due before `day`. Not in the agent read.
//     brief    true when Brief me may be drawn: the one AI policy lets this person use AI here (server/ai-policy.js)
//
//   POST /api/today/seen   {} marks Home seen now; { "space": "<id>" } marks that space entered now; { "space": "<id>",
//     "left": true } marks that space left now (plan-project-dashboard.md, "Since you left: the mark"). Answers { seen } (ISO).
//     The page sends {} when the person leaves Home, { space } when they enter a space and { space, left } when they leave
//     it. Home's mark is `since`; a space's own marks only move that space's count on, and the space entered last is rule
//     8's `back`.
//
//   POST /api/today/brief  { tz? }  Phase 5, Brief me: the same answer, said in one short paragraph by the environment's AI
//     service (prompt brief@1). Answers { text }. Only row-level facts are sent (briefFacts), never an object's body or a chat
//     message; the AI policy, its rate limit, the month's allowance, the host's calls cap and the call record are the ones
//     every AI route uses; and one brief a person every 30 seconds.
//   GET /api/agent/today?tz=&since=  Phase 5, read_today: an agent's own Today, read only (see the route).
'use strict';

const { zoneOk, wallOf } = require('./busy-times');
const rules = require('./today-rules');
const { AiError } = require('./ai');
const { MAX_BRIEF_ROWS, BRIEF_TEXT } = require('./prompts/inputs');
const { makeWalk, occurrences, shown } = require('./today-walk');
const { personGate } = require('./person-gate');

const SPACE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CHANGED_MAX = 50; // spaces in `changed`
const NOTICES_MAX = 50;
const MENTIONS_MAX = 10;
const SPACES_MAX = 100; // space rows worked out in full, in one request
const BRIEF_EVERY_MS = 30 * 1000; // one Brief me a person in this time

function mountToday(app, deps) {
  const {
    word, currentUser, serverZone, visits, homeSpacesOf, bellList, spaceEntry, spaceIcon, spaceTone,
    brief = null, agentOf = () => null, getStarted = () => null, destinationModule = () => null,
  } = deps;
  // The walk over the person's objects (server/today-walk.js), shared with the Dashboard (server/space-dashboard.js).
  const { gather, openDue, changesSince, newCount, askRows, phasesOf, factsChips, hereOf } = makeWalk(deps);

  // What is new in each of the person's spaces since their mark there: the latest of Home's mark, the space's own entry and
  // the moment they last left it (the visits record's `left`, plan-project-dashboard.md, open question 2), so a space's New
  // counts from the same leave mark as its Dashboard's `since`. As Today has always answered it: { space, since, messages,
  // lines: [{ module, kind, added, changed, by }] }.
  function whatChanged(user, homes, marks, tz) {
    const cutoffs = new Map();
    for (const r of homes) {
      const c = Math.max(marks.home || 0, marks.spaces[r.id] || 0, (marks.left && marks.left[r.id]) || 0);
      if (c > 0) cutoffs.set(r.id, c);
    }
    return changesSince(user, homes, cutoffs, { tz, finished: false }).map((e) => ({
      space: e.space, since: e.since, messages: e.messages,
      lines: e.lines.map((l) => ({ module: l.module, kind: l.kind, added: l.added, changed: l.changed, by: l.by })),
    }));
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
    const here = hereOf(user.key);
    return ordered.map((r) => {
      const h = here.get(r.id) || { here: 0, inCall: 0, faces: [] };
      const faces = h.faces;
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

  // The person asking, or null after the refusal: signed out and the access key 401, a guest and an agent 403.
  const personOf = personGate(deps, { guest: () => `${word('guest', { many: true, cap: true })} have no Today.`, key: 'The access key has no Today. Sign in to see yours.' });

  // The person's zone from `tz` (a query's or a body's), the server's when none: { tz } or { error }.
  function zoneFrom(raw) {
    if (raw === undefined || raw === '') return { tz: serverZone() };
    const tz = zoneOk(String(raw));
    return tz ? { tz } : { error: 'tz is a time zone, such as Europe/Lisbon.' };
  }

  // Today, worked out once for one person: the answer GET /api/today sends, and what Brief me and read_today read.
  // `agent`: read_today's narrower answer for an agent's account (its own spaces only; no ask rows, no
  // notices, no space rows) whose `changed` counts from `since` (milliseconds, or null: nothing), since an agent has no
  // visits marks and never writes one. Nothing here writes anything.
  function todayOf(user, tz, now, { agent = false, since = null } = {}) {
    const homes = homeSpacesOf(user);
    const got = gather(user, tz, now, agent ? new Set(homes.map((r) => r.id)) : null);
    const marks = agent ? { home: since, spaces: {}, left: {} } : { ...visits.of(user.key), left: visits.leftOf(user.key) };
    const entries = whatChanged(user, homes, marks, tz);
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
    const enterable = new Set(homes.map((r) => r.id));
    const todo = destinationModule(user, 'todo');
    const bell = bellList(user.key).filter((n) => !n.spaceId || enterable.has(n.spaceId));
    const spaceOf = new Map(homes.map((r) => [r.id, { id: r.id, name: r.name, icon: spaceIcon(r) }]));
    return {
      ...answer,
      notices: bell.filter((n) => !n.read).slice(0, NOTICES_MAX),
      mentions: bell.filter((n) => n.about?.kind === 'chat' && !n.seen).slice(0, MENTIONS_MAX)
        .map((n) => ({ id: n.id, title: n.title, text: n.body, at: new Date(n.at).toISOString(), why: n.about.why, href: n.href, space: spaceOf.get(n.spaceId) })),
      week: got.week,
      counts: todo ? { todo: openDue(user, todo, tz, got.today) } : {},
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
    res.json({ ...answer, brief: briefOffered(user), getStarted: getStarted(user) });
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
  // GET /api/agent/today?tz=&since=: an agent's own Today, read only. The spaces it is in and may enter, and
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

  // The visits record's mark: {} for Home, { space } for a space entered, { space, left: true } for a space left (the
  // Dashboard's "since you left", plan-project-dashboard.md). Only a space the person may enter is marked.
  app.post('/api/today/seen', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const body = req.body === undefined ? {} : req.body;
    const shape = `Send {} for Home, or { "space": "<id>" } for the ${word('space')} entered.`;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => k !== 'space' && k !== 'left')) return res.status(400).json({ error: shape });
    if (body.left !== undefined && (body.left !== true || body.space === undefined)) return res.status(400).json({ error: `Send { "space": "<id>", "left": true } for the ${word('space')} left.` });
    let spaceId = null;
    if (body.space !== undefined) {
      if (typeof body.space !== 'string' || !SPACE_ID_RE.test(body.space)) return res.status(400).json({ error: shape });
      const entry = spaceEntry(body.space, user);
      if (!entry.space) return res.status(entry.status).json({ error: entry.error });
      spaceId = entry.space.id;
    }
    const at = body.left === true ? visits.markLeft(user.key, spaceId) : visits.mark(user.key, spaceId);
    res.json({ seen: new Date(at).toISOString() });
  });
}

module.exports = { mountToday, occurrences }; // occurrences lives in server/today-walk.js; tools/check-today.mjs reads it here
