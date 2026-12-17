// Today, the read (documentation/plans/plan-today.md, phases 1a and 2): GET /api/today, the page a signed-in person lands on,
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
// records a request; Chat's count walks back from the newest message only as far as the mark.
//
// The answer, for the page (public/today.js):
//
//   GET /api/today?tz=<IANA zone>
//   { day, since, next, needs, on, changed, notices, start }
//     day      the person's today, 'YYYY-MM-DD', in `tz` (else the server's zone)
//     since    when they last saw Home (ISO time), or null before the first POST /api/today/seen
//     next     { why, text, row } or null (server/today-rules.js); `row` is a row, or { space } to enter a space
//     needs    rows that need me: overdue, due today, answers; at most 50
//     on       rows on today, by time; at most 50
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
//     start    null, or { reason: 'no-spaces' | 'nothing' } when there is no next step
//
//   POST /api/today/seen   {} marks Home seen now; { "space": "<id>" } marks that space entered now. Answers { seen } (ISO).
//     The page sends {} when the person leaves Home, and { space } when they enter a space. Home's mark is `since`; a
//     space's own mark only moves that space's count on, and the space marked last is rule 8's `back`.
'use strict';

const ics = require('./ics');
const { zoneOk, wallOf, addDays, dayStart, repeatStarts } = require('./busy-times');
const rules = require('./today-rules');

const DAY = 24 * 60 * 60 * 1000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const AHEAD_DAYS = 92; // how far rule 7 (the next thing on) looks
const KEEP_MS = 10 * 60 * 1000; // a space's kept rows, at most this long even when nothing is written
const REF_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SPACE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SCAN_MAX = 50000; // stored records looked at for what changed, in one request; past it the rest is not counted
const CHANGED_MAX = 50; // spaces in `changed`
const NOTICES_MAX = 50;
const NAMES_MAX = 3; // names a line of `changed` carries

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
  function gather(user, tz, now) {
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
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      const kinds = manifest.refs.produces.filter((p) => p.today);
      if (!kinds.length) continue;
      for (const space of readableSpacesOf(found, who)) {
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
            // on: what is on today, and the next thing on after today (rule 7).
            if (t.on && produce.dated && !done) {
              const d = ics.readDated(value, produce.dated, tz);
              if (d) {
                const own = !d.allDay && produce.dated.tz && zoneOk(value[produce.dated.tz]) ? zoneOk(value[produce.dated.tz]) : tz;
                const from = d.allDay ? ymdMs(today) : dayFrom;
                const to = d.allDay ? ymdMs(tomorrow) : dayTo;
                for (const o of occurrences(d, own, from, to)) pool.push({ summary, row: onRow(base, o, today, tz, 'on') });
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
              if (day && day <= today && forMe) {
                pool.push({ summary, row: { ...base, why: day < today ? 'overdue' : 'due', when: isDay ? raw : new Date(ms).toISOString(), end: null, allDay: isDay, days: daysBetween(today, day), at: isDay ? dayStart(day, tz) : ms } });
              }
            }
            // answer: not done, and this person, who may write there, has not answered.
            if (t.answer && !done && mayWrite && !moduleData.get(manifest.id, at.scopeKey, t.answer.replace('{id}', id).replace('{person}', user.key))) {
              const closes = typeof doneAt === 'number' && Number.isFinite(doneAt) ? doneAt : msOf(summary.when);
              const has = Number.isFinite(closes);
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
    // Others on a call in one of my spaces now, from the live register (their pages' word; the call service is not asked).
    const calls = new Map();
    for (const [key, place] of livePlaces()) {
      if (key === user.key || !place || !place.onCall || !place.space) continue;
      const space = mine.get(place.space) || spaceOf(place.space, user);
      if (!space) continue;
      mine.set(space.id, space);
      calls.set(space.id, { space, people: (calls.get(space.id)?.people || 0) + 1 });
    }
    return { today, needs: kept.filter((r) => r.why !== 'on'), on: kept.filter((r) => r.why === 'on'), upcoming: upcoming ? upcoming.row : null, calls: [...calls.values()], spaces: mine };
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
    const things = (e) => e.lines.reduce((n, l) => n + l.added + l.changed, 0);
    return [...entries.values()]
      .map((e) => ({ ...e, lines: [...e.lines.values()].sort((a, b) => (b.added + b.changed) - (a.added + a.changed) || a.module.name.localeCompare(b.module.name) || a.kind.localeCompare(b.kind)) }))
      .filter((e) => e.messages > 0 || e.lines.length)
      .sort((a, b) => (b.messages + things(b)) - (a.messages + things(a)) || a.space.name.localeCompare(b.space.name))
      .slice(0, CHANGED_MAX);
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
  const shown = (r) => (r ? { title: r.title, why: r.why, when: r.when ?? null, end: r.end ?? null, allDay: Boolean(r.allDay), days: r.days ?? null, space: r.space, module: r.module, kind: r.kind, ref: r.ref } : r);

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

  app.get('/api/today', (req, res) => {
    const user = personOf(req, res);
    if (!user) return;
    let tz = serverZone();
    if (req.query.tz !== undefined && req.query.tz !== '') {
      tz = zoneOk(String(req.query.tz));
      if (!tz) return res.status(400).json({ error: 'tz is a time zone, such as Europe/Lisbon.' });
    }
    const now = Date.now();
    const got = gather(user, tz, now);
    const homes = homeSpacesOf(user);
    const marks = visits.of(user.key);
    const changed = whatChanged(user, homes, marks);
    const next = rules.pickNext({
      now, tz, calls: got.calls, needs: got.needs, on: got.on, upcoming: got.upcoming,
      changed: changed.map((e) => ({ space: e.space, count: e.messages + e.lines.reduce((n, l) => n + l.added + l.changed, 0), text: rules.changedText(e) })),
      back: backOf(homes, marks),
    });
    const enterable = new Set([...homes.map((r) => r.id), lobby]); // Home's own (the Lobby's) notices stay
    const notices = bellList(user.key).filter((n) => !n.read && (!n.spaceId || enterable.has(n.spaceId))).slice(0, NOTICES_MAX);
    res.set('Cache-Control', 'no-store');
    res.json({
      day: got.today,
      since: marks.home ? new Date(marks.home).toISOString() : null,
      next: next ? { why: next.why, text: next.text, row: next.row.ref ? shown(next.row) : { space: next.row.space } } : null,
      needs: rules.orderNeeds(got.needs).map(shown),
      on: rules.orderOn(got.on).map(shown),
      changed,
      notices,
      start: next ? null : { reason: homes.length ? 'nothing' : 'no-spaces' },
    });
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
