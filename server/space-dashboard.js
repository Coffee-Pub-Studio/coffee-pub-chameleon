// The Dashboard's read (documentation/plans/plan-project-dashboard.md, step 2, "The read and the mark"): GET
// /api/spaces/:id/dashboard, one space as the signed-in person may read it, for the page that lands them in it. A mounted part
// beside mountToday (server/today.js), handed the same helpers by server/index.js. It walks the space's objects through
// Today's walk (server/today-walk.js) twice: once as Today does, for the person (the You card, by Today's rules in
// server/today-rules.js), and once for everyone's objects there (the project's state, who is on what, what needs
// attention). No module code runs, and nothing on it is written by an AI (decision 13): every count and sentence is a rule.
//
// Privacy: only a space the person may enter (spaceAccess.mayEnter: a member, or an owner or the admin, who enter any space;
// a guest is 403, any other space 404 with no name); in it only the modules on there that their role there may read
// (readableSpacesOf's rule and refScope), so a module they cannot read gives no row, count,
// area or door. A stored field kept from them (hiddenFor) is never read: who an object is on, when it finished. Others' work
// shows by title, state and who it is on, never its contents.
//
//   GET /api/spaces/:id/dashboard?tz=<IANA zone>
//   { day, since, head, insights, you, project, wide, tail }
//     day       the person's today, 'YYYY-MM-DD', in `tz` (else the server's zone)
//     since     "since you left" (ISO) or null on a first visit: the visits record's leave mark for this space
//               (server/visits.js sinceOf; decision 14). Reading it moves no mark, so it is the same for the whole visit.
//     head      { here, inCall, faces: [{ key, name }], last: { workspace } | null }: others here now and on the call (the live
//               register, never the person, never a guest's face), and the person's last workspace here (only while they
//               remember it and it can still be opened, as GET .../layouts answers `last`)
//     insights  { stands, changed, next }
//       stands  { phases, work: { open, inFlight, done }, finished }: the status strip's phases (Today's `phases`), the work
//               split and how many objects anyone finished today or in the six days before
//       changed { total, people, messages, lines: [{ module: { id, name, icon }, kind, added, changed, finished, by }] }: what
//               others did after `since` (never the person's own): `total` objects made or changed, `people` how many
//               people did it, `messages` Chat messages, a line a kind (most first) with `finished` those now done whose
//               finished field is after `since` and `by` up to three names. All 0 and [] when `since` is null.
//       next    { ready: [], dated: row | null, phase: { name, starts } | null }: `ready` is [{ module: { id, name, icon }, kind,
//               label, count, rows: [row] }]: a group for each kind that gives a `today.ready` line, with the objects not done whose
//               field holds one of its values (never one whose field is kept from the person), its label (the manifest's, with
//               {name} the module's shown name), `count` all of them and up to five `rows`; [] when no kind gives one; `dated` the next dated object for anyone (an event on, or work due, today or later);
//               `phase` the next phase and the day it starts
//     you       { next: { why, text, row } | null, needs: [row], more, week: [{ day, finished }] }: Today's rules on this
//               space only (pickNext without catch-up or back): the next step, then up to three rows that wait on the person
//               (overdue, due today, answers, and for owners and the admin asks to enter), `more` the rest; `week` the seven
//               days to today, oldest first, with how many objects the person finished each day
//     project   { phases, pace, work, areas }
//       pace    { from, to, planned: [[day, n]], done: [[day, n]], bands } or null with fewer than three dated objects:
//               `planned` counts the work kinds' objects (a `today.due` kind) due on or before each day (weekly from `from`,
//               and `to`); `done` those finished by then, up to today; `bands` the phases ({ label, color, start, end,
//               dated }, host.ui.burndown's shape)
//       areas   up to four [{ module, kind, name, done, total }]: each a module's kind with a summary.done, the most objects first
//     wide      { coming, working, facts, factsAt, attention, story }
//       coming    seven days from today, by day, as Today's `week`: everyone's events and work due, the person's own left out
//       working   [{ person: { key, name } | 'anyone', open, titles }]: open work by who it is on (the kind's `today.people`),
//                 'anyone' for work on nobody; the most first, 'anyone' last; up to two titles each. Never the person.
//       facts, factsAt  the facts chips, as Today's space rows
//       attention everyone's late and due-this-week work, the person's own left out, overdue first: rows with
//                 `who` ([name] or 'anyone'); at most 50
//       story     [{ day, text }], newest first, at most 10, by three rules: a phase started ("Build started 12 December"),
//                 a phase's work finished early, on time or late against its end ("Design finished 3 days late"), and the
//                 space's first and latest finished object ("First finished: Menu draft")
//     tail      { doors: [{ module, name, icon, needs, late }] }: the modules on here that the person may read, in module
//               order; `needs` their rows in `you`, `late` everyone's overdue work there
//   tail.files  [{ title, module, kind, ref, by, mine, at, what, icon, subtitle }]: the space's five newest files (a library's, the
//               Vault's) this person may see, newest first
//   A row is Today's ({ title, why, when, end, allDay, days, space, module, kind, ref, ask? }).
//   "The person's own": a row in the You card, or work that names them. It is in `you` and never in `coming`, `working` or
//   `attention` (decision 7).
//
//   GET /api/spaces/:id/dashboard/activity?before=<cursor>   (step 6, zone 3's Activity)
//   { rows, next }  the space's changes, newest first, 20 a page: rows [{ title, module: { id, name, icon }, kind, ref, by (a name or
//               ''), mine, at (ISO), what: 'added' | 'changed' }]; `next` the cursor for the following page, null at the end. The
//               same gate, the same reading rules (a module the role cannot read gives no row; a hidden field is never a title).
//               A bad cursor is 400. Chat messages are not rows.
//
// 401 signed out or the access key; 403 a guest or an agent; 404 a space the person may not enter (one sentence, no name);
// 400 a bad tz.
'use strict';

const ics = require('./ics');
const { zoneOk, wallOf, addDays, dayStart } = require('./busy-times');
const rules = require('./today-rules');
const { makeWalk, occurrences, finishedDay, dueOf, keyOf, onRow, shown, weekItem, weekOf, onePerPair, daysBetween, ymdMs } = require('./today-walk');

const SPACE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const YOU_ROWS = 3; // rows the You card shows under the next step; the rest are `more`
const AREAS_MAX = 4;
const TITLES_MAX = 2; // titles a person's line in Who is on what carries
const ATTENTION_MAX = 50;
const READY_ROWS = 5; // rows a ready group carries; its `count` is all of them
const STORY_MAX = 10;
const FILES_MAX = 5; // recent files the tail carries
const ACTIVITY_PAGE = 20; // changes in one page of Activity
const PACE_MIN = 3; // dated objects the pace chart needs
const AHEAD_DAYS = 92; // how far the next dated object is looked for
const WEEK = 7;

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dayText = (ymd) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(ymdMs(ymd)));
const byTitle = (a, b) => String(a.title).localeCompare(String(b.title));

function mountSpaceDashboard(app, deps) {
  const {
    word, currentUser, guestOf, hasStreamKey, visits, serverZone, nameOf, shownModule, lastWorkspaceOf, mayEnterSpace, inSpace,
    modules, moduleCan, modulePerms,
  } = deps;
  const { walk, gather, changesSince, recent, askRows, phasesOf, bandsOf, factsChips, hereOf } = makeWalk(deps);

  // The person asking, or null after the refusal: signed out and the access key 401, a guest and an agent 403.
  function personOf(req, res) {
    const user = currentUser(req);
    if (!user) {
      if (guestOf(req)) return void res.status(403).json({ error: `${word('guest', { many: true, cap: true })} have no Dashboard.` });
      if (hasStreamKey(req)) return void res.status(401).json({ error: 'The access key has no Dashboard. Sign in to see one.' });
      return void res.status(401).json({ error: 'sign in first' });
    }
    if (user.agent) return void res.status(403).json({ error: "An agent can't do that." });
    return user;
  }

  // The modules on a space that the person's role there reads (readableSpacesOf's rule, with the gate's "may enter" in place of
  // "is a member", so an owner or the admin outside the member list reads what their role reads). Someone who may enter without
  // being in the space (a space open to every account) reads no module there, as the module routes answer them.
  const spacesFor = (user, space) => (found, who) => (found.manifest.scope.includes('space') && inSpace(user, space) && modules.isOnIn(found.entry.id, space.id)
    && moduleCan(found.manifest, modulePerms(who, space.id), 'read') ? [space] : []);

  // The answer for one person in one space they may enter (see the top of this file). Nothing here writes anything.
  function dashboardOf(user, space, tz, now) {
    const today = wallOf(now, tz).ymd;
    const weekEnd = addDays(today, WEEK);
    const only = new Set([space.id]);
    // The modules on here that the person's role here reads (readableSpacesOf's rule, with the gate's "may enter" in place of
    // "is a member", so an owner or the admin outside the member list reads what their role reads). Someone who may enter
    // without being in the space (a space open to every account) reads no module here, as the module routes answer them.
    const spacesOf = spacesFor(user, space);
    const spaceView = { id: space.id, name: space.name, icon: deps.spaceIcon(space) };

    // --- the person's own: Today's walk and rules, on this space only ---
    const mine = gather(user, tz, now, only, spacesOf);
    const asks = askRows(user, tz, today).filter((r) => r.space.id === space.id);
    const needsAll = rules.orderNeeds([...mine.needs, ...asks]);
    const next = rules.pickNext({ now, tz, calls: mine.calls, needs: needsAll, on: mine.on, upcoming: mine.upcoming, changed: [], back: null });
    const rowKey = (r) => (r.ref ? keyOf(r.ref) : r.ask ? `ask|${r.ask.id}` : '');
    const nextKey = next && (next.row.ref || next.row.ask) ? rowKey(next.row) : null;
    const youRows = needsAll.filter((r) => rowKey(r) !== nextKey);
    const own = new Set(needsAll.filter((r) => r.ref).map((r) => keyOf(r.ref)));

    // --- everyone's objects here, as this person may read them ---
    const found = [];
    const doors = [];
    walk(user, { only, now, spacesOf, kinds: (p) => Boolean(p.today) || Boolean(p.summary && p.summary.done) }, {
      door(sp, manifest) {
        const shownAs = shownModule(manifest, sp.id);
        doors.push({ module: manifest.id, name: shownAs.name, icon: shownAs.icon });
      },
      row(o) { found.push(o); },
    });
    const objects = onePerPair(found, (o) => o.summary).map((o) => {
      const t = o.produce.today || {};
      // Who it is on: the kind's `today.people` field, unless that field is kept from this person; null when it names nobody.
      const people = t.people && !o.hidden(t.people) ? [].concat(o.value[t.people] ?? []).filter((k) => typeof k === 'string' && k) : null;
      const fin = t.finished && o.summary.done === true && !o.hidden(t.finished) ? finishedDay(o.value[t.finished], now, tz) : null;
      const due = dueOf(o.summary, tz);
      const base = { title: o.summary.title, space: spaceView, module: o.moduleView, kind: o.produce.kind, ref: o.summary.ref };
      const key = keyOf(o.summary.ref);
      const isReady = Boolean(t.ready && !o.done && !o.hidden(t.ready.field) && t.ready.is.includes(o.value[t.ready.field]));
      const onMe = Boolean(people && people.includes(user.key));
      return { ...o, t, people, fin, due, base, key, isReady, mineToo: own.has(key) || onMe, onMe, work: Boolean(t.due) };
    });
    const work = objects.filter((o) => o.work);
    const whoOf = (o) => {
      const names = (o.people || []).filter((k) => k !== user.key).map(nameOf).filter(Boolean);
      return names.length ? names : 'anyone';
    };

    // Insight 1 and the Project card: the work split. In flight: open work with progress, or whose span (its `when` to its
    // `end`) holds today. Nothing else is guessed.
    const split = { open: 0, inFlight: 0, done: 0 };
    for (const o of work) {
      if (o.done) { split.done += 1; continue; }
      const start = o.summary.end !== undefined ? dueOf({ when: o.summary.when }, tz) : null;
      const going = (typeof o.summary.progress === 'number' && o.summary.progress > 0) || Boolean(start && o.due && start.day <= today && o.due.day >= today);
      if (going) split.inFlight += 1; else split.open += 1;
    }
    const phases = phasesOf(space, today);

    // Insight 2: what others did since the person last left (decision 14).
    const since = visits.sinceOf(user.key, space.id);
    let changed = { total: 0, people: 0, messages: 0, lines: [] };
    if (since) {
      const e = changesSince(user, [space], new Map([[space.id, since]]), { tz, spacesOf })[0];
      if (e) changed = { total: e.lines.reduce((n, l) => n + l.added + l.changed, 0), people: e.people.size, messages: e.messages, lines: e.lines };
    }

    // Insight 3: the next dated object for anyone (an event on, or work due, from today), and the next phase.
    let dated = null;
    const offer = (row) => { if (!dated || row.at < dated.at || (row.at === dated.at && row.title < dated.title)) dated = row; };
    for (const o of objects) {
      if (o.done) continue;
      if (o.t.on && o.produce.dated) {
        const d = ics.readDated(o.value, o.produce.dated, tz);
        if (d) {
          const zone = !d.allDay && o.produce.dated.tz && zoneOk(o.value[o.produce.dated.tz]) ? zoneOk(o.value[o.produce.dated.tz]) : tz;
          const first = occurrences(d, zone, d.allDay ? ymdMs(today) : now, d.allDay ? ymdMs(addDays(today, AHEAD_DAYS)) : dayStart(addDays(today, AHEAD_DAYS), tz))[0];
          if (first) offer(onRow(o.base, first, today, tz, 'next'));
        }
      }
      if (o.work && o.due && o.due.day >= today) offer(dueRow(o, today, tz, 'next'));
    }
    const ready = readyOf(objects);
    const nextPhase = phases && phases.nextPhase ? { name: phases.nextPhase.name, starts: addDays(today, phases.nextPhase.days) } : null;

    // You: the person's week, what they finished each of the seven days to today (work on them, else work they last wrote).
    const weekFrom = addDays(today, 1 - WEEK);
    const finishedOn = new Map();
    for (const o of objects) {
      if (!o.fin || o.fin < weekFrom || o.fin > today) continue;
      if (o.people ? !o.onMe : o.by !== user.key) continue;
      finishedOn.set(o.fin, (finishedOn.get(o.fin) || 0) + 1);
    }

    // Pace: planned against done, by week (only the work kinds, only objects with a due day).
    const pace = paceOf(work.filter((o) => o.due), today, bandsOf(space, today));

    // Areas: a module's kind with a summary.done, the four with the most objects.
    const areaBy = new Map();
    for (const o of objects) {
      if (!o.produce.summary.done) continue;
      const k = `${o.manifest.id}|${o.produce.kind}`;
      const a = areaBy.get(k) || { module: o.manifest.id, kind: o.produce.kind, name: o.moduleView.name, done: 0, total: 0 };
      a.total += 1;
      if (o.done) a.done += 1;
      areaBy.set(k, a);
    }
    const areas = [...areaBy.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind)).slice(0, AREAS_MAX);

    // Zone 2. Coming up: everyone's events and work due in the next seven days, the person's own left out.
    const weekPool = [];
    const weekTo = dayStart(weekEnd, tz);
    for (const o of objects) {
      if (o.done || o.mineToo) continue;
      if (o.t.on && o.produce.dated) {
        const d = ics.readDated(o.value, o.produce.dated, tz);
        if (d) {
          const zone = !d.allDay && o.produce.dated.tz && zoneOk(o.value[o.produce.dated.tz]) ? zoneOk(o.value[o.produce.dated.tz]) : tz;
          for (const occ of occurrences(d, zone, d.allDay ? ymdMs(today) : dayStart(today, tz), d.allDay ? ymdMs(weekEnd) : weekTo)) {
            const day = occ.day ? (occ.day < today ? today : occ.day) : wallOf(occ.at, tz).ymd;
            weekPool.push(weekItem(o.base, 'event', day, occ.day ? null : new Date(occ.at).toISOString()));
          }
        }
      }
      if (o.work && o.due && o.due.day >= today && o.due.day < weekEnd) weekPool.push(weekItem(o.base, 'due', o.due.day, o.due.isDay ? null : new Date(o.due.ms).toISOString()));
    }

    // Who is on what: open work by who it is on, never the person's own.
    const working = new Map();
    for (const o of work) {
      if (o.done || o.mineToo) continue;
      const who = whoOf(o);
      const keys = who === 'anyone' ? ['anyone'] : (o.people || []).filter((k) => k !== user.key && nameOf(k));
      for (const k of keys) {
        const w = working.get(k) || { person: k === 'anyone' ? 'anyone' : { key: k, name: nameOf(k) }, list: [] };
        w.list.push(o);
        working.set(k, w);
      }
    }
    const atOf = (o) => (o.due ? (o.due.isDay ? dayStart(o.due.day, tz) : o.due.ms) : Infinity);
    const workingList = [...working.values()].map((w) => ({
      person: w.person, open: w.list.length,
      titles: w.list.slice().sort((a, b) => atOf(a) - atOf(b) || byTitle(a.base, b.base)).slice(0, TITLES_MAX).map((o) => o.base.title),
    })).sort((a, b) => (a.person === 'anyone') - (b.person === 'anyone') || b.open - a.open || String(a.person.name || '').localeCompare(String(b.person.name || '')));

    // Needs attention: everyone's late and due-this-week work, the person's own left out.
    const attention = work.filter((o) => !o.done && !o.mineToo && o.due && o.due.day < weekEnd)
      .map((o) => ({ ...dueRow(o, today, tz, o.due.day < today ? 'overdue' : 'due'), who: whoOf(o) }))
      .sort((a, b) => (a.why === 'overdue' ? 0 : 1) - (b.why === 'overdue' ? 0 : 1) || a.at - b.at || byTitle(a, b))
      .slice(0, ATTENTION_MAX)
      .map((r) => ({ ...shown(r), who: r.who }));

    // The doors, with the person's rows and everyone's late work in each.
    const needsIn = new Map();
    for (const r of needsAll) if (r.module) needsIn.set(r.module.id, (needsIn.get(r.module.id) || 0) + 1);
    const lateIn = new Map();
    for (const o of work) if (!o.done && o.due && o.due.day < today) lateIn.set(o.manifest.id, (lateIn.get(o.manifest.id) || 0) + 1);

    const h = hereOf(user.key).get(space.id) || { here: 0, inCall: 0, faces: [] };
    return {
      day: today,
      since: since ? new Date(since).toISOString() : null,
      head: { here: h.here, inCall: h.inCall, faces: h.faces, last: lastWorkspaceOf(user, space) },
      insights: {
        stands: { phases, work: split, finished: mine.finished.get(space.id) || 0 },
        changed,
        next: { ready, dated: dated ? shown(dated) : null, phase: nextPhase },
      },
      you: {
        next: next ? { why: next.why, text: next.text, row: next.row.ref || next.row.ask ? shown(next.row) : { space: next.row.space } } : null,
        needs: youRows.slice(0, YOU_ROWS).map(shown),
        more: Math.max(0, youRows.length - YOU_ROWS),
        week: Array.from({ length: WEEK }, (_, i) => { const day = addDays(weekFrom, i); return { day, finished: finishedOn.get(day) || 0 }; }),
      },
      project: { phases, pace, work: split, areas },
      wide: {
        coming: weekOf(today, weekPool),
        working: workingList,
        ...factsChips(user, space, today),
        attention,
        story: storyOf(objects, bandsOf(space, today), today),
      },
      tail: { doors: doors.map((d) => ({ ...d, needs: needsIn.get(d.module) || 0, late: lateIn.get(d.module) || 0 })), files: recent(user, space, { spacesOf, files: true, limit: FILES_MAX }).rows },
    };
  }


  // The gate both reads share: the person, and the space they may enter, else the refusal is sent and null comes back.
  function gateOf(req, res) {
    const user = personOf(req, res);
    if (!user) return null;
    const id = String(req.params.id || '');
    const space = SPACE_ID_RE.test(id) ? mayEnterSpace(id, user) : null;
    if (!space) return void res.status(404).json({ error: `There is no such ${word('space')}.` });
    return { user, space };
  }

  // Activity: the space's changes, newest first, a page at a time (see the top of this file).
  app.get('/api/spaces/:id/dashboard/activity', (req, res) => {
    const gate = gateOf(req, res);
    if (!gate) return;
    let before = null;
    if (req.query.before !== undefined && req.query.before !== '') {
      before = cursorOf(String(req.query.before));
      if (!before) return res.status(400).json({ error: 'before is the cursor an earlier page gave.' });
    }
    const { rows, next } = recent(gate.user, gate.space, { spacesOf: spacesFor(gate.user, gate.space), before, limit: ACTIVITY_PAGE });
    res.set('Cache-Control', 'no-store');
    res.json({ rows, next: next ? Buffer.from(JSON.stringify(next)).toString('base64url') : null });
  });

  app.get('/api/spaces/:id/dashboard', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    const id = String(req.params.id || '');
    const space = SPACE_ID_RE.test(id) ? mayEnterSpace(id, user) : null;
    if (!space) return res.status(404).json({ error: `There is no such ${word('space')}.` });
    let tz = serverZone();
    if (req.query.tz !== undefined && req.query.tz !== '') {
      tz = zoneOk(String(req.query.tz));
      if (!tz) return res.status(400).json({ error: 'tz is a time zone, such as Europe/Lisbon.' });
    }
    res.set('Cache-Control', 'no-store');
    res.json(dashboardOf(user, space, tz, Date.now()));
  });
}

// The cursor an Activity page gave, [at, key], or null when it is not one.
function cursorOf(text) {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(text)) return null;
  try {
    const v = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    return Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && typeof v[1] === 'string' && v[1].length <= 200 ? v : null;
  } catch { return null; }
}

// A work object as a row due on its day (`why` overdue, due or next), with the rules' `at` for sorting.
// Insight 3's ready groups (decisions 15 and 16): the objects not done whose kind's `today.ready` field holds one of its values,
// grouped by module and kind under the kind's label ({name} is the module's shown name; level words were filled with the
// manifest). Rows are the project's (anyone's), at most READY_ROWS a group, `count` all of them; the biggest group first.
function readyOf(objects) {
  const groups = new Map();
  for (const o of objects) {
    if (!o.isReady) continue;
    const k = `${o.manifest.id}|${o.produce.kind}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { module: o.moduleView, kind: o.produce.kind, label: o.t.ready.label.replace(/\{name\}/g, () => o.moduleView.name), count: 0, rows: [] }));
    g.count += 1;
    g.rows.push({ ...o.base, why: 'ready', when: null, end: null, allDay: false, days: null });
  }
  return [...groups.values()].map((g) => ({ ...g, rows: g.rows.sort(byTitle).slice(0, READY_ROWS).map(shown) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function dueRow(o, today, tz, why) {
  const { due } = o;
  return { ...o.base, why, when: due.isDay ? due.raw : new Date(due.ms).toISOString(), end: null, allDay: due.isDay, days: daysBetween(today, due.day), at: due.isDay ? dayStart(due.day, tz) : due.ms };
}

// Pace against plan: { from, to, planned, done, bands } or null with fewer than PACE_MIN dated objects. Points weekly from
// the first day (the earliest due or finished day), and the last day (the latest due day, or today when later); `done` only
// up to today, today's own point included.
function paceOf(dated, today, bands) {
  if (dated.length < PACE_MIN) return null;
  const days = dated.flatMap((o) => [o.due.day, o.fin].filter(Boolean));
  const from = days.reduce((a, b) => (b < a ? b : a));
  const to = [today, ...dated.map((o) => o.due.day)].reduce((a, b) => (b > a ? b : a));
  const points = [];
  for (let d = from; d < to; d = addDays(d, WEEK)) points.push(d);
  points.push(to);
  const planned = points.map((d) => [d, dated.filter((o) => o.due.day <= d).length]);
  const doneDays = [...new Set([...points.filter((d) => d <= today), ...(from <= today ? [today] : [])])].sort();
  const done = doneDays.map((d) => [d, dated.filter((o) => o.fin && o.fin <= d).length]);
  return {
    from, to, planned, done,
    bands: bands.filter((b) => b.dated && !b.skipped).map((b) => ({ label: b.label, color: b.color, start: b.start, end: b.end, dated: true })),
  };
}

// The story (open question 6, three rules only), newest first: each dated phase that has started; each phase whose work (the
// work kinds' objects that name it, all done, each with a finished day) finished, against the phase's end; and the space's first
// and latest finished object.
function storyOf(objects, bands, today) {
  const out = [];
  for (const b of bands) {
    if (!b.dated || b.skipped || !b.start || b.start > today) continue;
    out.push({ day: b.start, text: `${b.label} started ${dayText(b.start)}` });
    if (!b.end) continue;
    const its = objects.filter((o) => o.work && o.summary.phase === b.id);
    if (!its.length || !its.every((o) => o.done && o.fin)) continue;
    const finish = its.map((o) => o.fin).reduce((a, c) => (c > a ? c : a));
    const late = daysBetween(b.end, finish);
    out.push({ day: finish, text: late > 0 ? `${b.label} finished ${plural(late, 'day')} late` : late < 0 ? `${b.label} finished ${plural(-late, 'day')} early` : `${b.label} finished on time` });
  }
  const finished = objects.filter((o) => o.fin).sort((a, b) => (a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : byTitle(a.base, b.base)));
  if (finished.length) {
    const first = finished[0];
    out.push({ day: first.fin, text: `First finished: ${first.base.title}` });
    const latest = finished[finished.length - 1];
    if (latest !== first) out.push({ day: latest.fin, text: `Latest finished: ${latest.base.title}` });
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)).slice(0, STORY_MAX);
}

module.exports = { mountSpaceDashboard, paceOf, storyOf, readyOf };
