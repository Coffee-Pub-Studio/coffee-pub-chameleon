// The walk over a person's stored objects, shared by Today (server/today.js, one person across every space they may enter),
// Search (server/search.js, the same spaces, every kind) and the Dashboard (server/space-dashboard.js, one space, everyone's
// objects there as this person may read them):
// documentation/plans/plan-project-dashboard.md, "Where its data comes from" ("The walk is Today's"). It names no module and
// runs no module code: a kind takes part by its manifest (`today` block, `summary.done`), and only the spaces and modules the
// person may read are walked (readableSpacesOf, refScope, copySight), so a space they cannot enter or a module their role
// cannot read gives nothing to any of them.
//
// makeWalk(deps) answers the pieces they draw from:
//   walk(user, { only, kinds }, visit)   every readable object of the wanted kinds, one visit.row(ctx) each (a copy whose
//                                        original the person may not see left out); visit.door(space, manifest) once for each
//                                        module the person may read in a space; visit.space(space, view) for each space read
//   openDue(user, moduleId, tz, today)    how many of one module's `today.due` objects are the person's and not done
//   changesSince(user, homes, cutoffs, { tz })  what others made, changed and finished after each space's cutoff (ms), and
//                                        their Chat messages; never the person's own
//   phasesOf, factsChips, hereOf, askRows, finishedDay, weekOf, weekItem, onRow, shown, keyOf: as Today has always read them
'use strict';

const ics = require('./ics');
const { zoneOk, wallOf, addDays, dayStart, repeatStarts } = require('./busy-times');

const DAY = 24 * 60 * 60 * 1000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_DAYS = 7; // the week strip: today and the six days after
const FINISHED_DAYS = 7; // Today's `finished` on a space row: today and the six days before
const AHEAD_DAYS = 92; // how far rule 7 (the next thing on) looks
const WEEK_PER_DAY = 5; // entries a day of `week` carries; the rest are counted in `more`
const KEEP_MS = 10 * 60 * 1000; // a space's kept rows, at most this long even when nothing is written
const REF_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SCAN_MAX = 50000; // stored records looked at for what changed, or by a search, in one request; past it the rest is not read
const NAMES_MAX = 3; // names a line of what changed carries
const FACT_CHIPS = 2; // fact chips a space carries
const FACES_MAX = 5; // faces a space carries (the card head draws up to five)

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

// The day an object was finished, in `tz`: a time in milliseconds put on its day there, a day ('YYYY-MM-DD') taken as it
// is. Null when it is neither, or after now (a clock that is wrong). Never another field instead.
function finishedDay(raw, now, tz) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 && raw <= now ? wallOf(raw, tz).ymd : null;
  if (typeof raw === 'string' && YMD.test(raw) && Number.isFinite(ymdMs(raw)) && ymdOfUtc(ymdMs(raw)) === raw) return raw;
  return null;
}

// A summary's due day in `tz` (its `end`, else its `when`): { day, isDay, ms } or null.
function dueOf(summary, tz) {
  const raw = summary.end !== undefined ? summary.end : summary.when;
  const isDay = typeof raw === 'string' && YMD.test(raw);
  const ms = isDay ? NaN : msOf(raw);
  const day = isDay ? raw : Number.isFinite(ms) ? wallOf(ms, tz).ymd : null;
  return day ? { day, isDay, ms, raw } : null;
}

const keyOf = (ref) => (ref ? `${ref.module}|${ref.kind}|${ref.scope}|${ref.space || ''}|${ref.id}` : '');
const onRow = (base, o, today, tz, why) => (o.day
  ? { ...base, why, when: o.day, end: o.last, allDay: true, days: daysBetween(today, o.day), at: dayStart(o.day, tz) }
  : { ...base, why, when: new Date(o.at).toISOString(), end: o.endAt ? new Date(o.endAt).toISOString() : null, allDay: false, days: daysBetween(today, wallOf(o.at, tz).ymd), at: o.at, endAt: o.endAt });
// A row as the page gets it: the rules' own fields (at, endAt, closes, made) left out.
const shown = (r) => (r ? { title: r.title, why: r.why, when: r.when ?? null, end: r.end ?? null, allDay: Boolean(r.allDay), days: r.days ?? null, space: r.space, module: r.module, kind: r.kind, ref: r.ref, ...(r.ask ? { ask: r.ask } : {}) } : r);
// One entry of a week strip: its day, and what the page draws (no ref or title beyond the row's own).
const weekItem = (base, kind, day, time) => ({ day, entry: { space: base.space, module: base.module, title: base.title, kind, time, allDay: time === null, ref: base.ref } });
// A week, grouped by day: all seven days in order, each with its entries (all-day first, then by time, then title), at most
// WEEK_PER_DAY, and `more` the ones left out.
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
// Today's rule for whom a `today.due` object is: the people its `people` field names, else everyone who may write there.
const dueIsFor = (t, value, userKey, mayWrite) => (t.people ? [].concat(value[t.people] ?? []).includes(userKey) : mayWrite);
// A list with a copy left out when its original is in it too (one pair offered once). `summaryOf(x)` gives each one's summary.
function onePerPair(list, summaryOf) {
  const seen = new Set(list.map((x) => keyOf(summaryOf(x).ref)));
  return list.filter((x) => !(summaryOf(x).copy && seen.has(keyOf(summaryOf(x).twinOf))));
}

function makeWalk(deps) {
  const {
    modules, moduleData, readableSpacesOf, refScope, objectRows, isFileKind, objectSummary, markPair, pairIndex, copySight,
    moduleCan, modulePerms, spaceIcon, shownModule, livePlaces, chatHistory, mayReadChat, nameOf, phaseRule, phasesHere,
    roleWords, factsOf, accessAsksFor,
  } = deps;

  // A kind's rows in one place (`at`: a space, the environment or the person's own) as kept: [{ id, value, summary, made, by }],
  // read once until that module's data there is written. A library's files are never kept (which of them a person may see is
  // theirs alone). `withText`: the summaries carry the object's own words, for a kind whose summary names a `text`; those rows
  // are kept apart (`walk-text:`), so Today and the Dashboard never hold them. A kind with no text has one set of rows for all.
  function keptRows(at, withText = false) {
    const text = withText && Boolean(at.produce.summary.text);
    const prefix = at.produce.key.replace('{id}', '');
    const read = () => objectRows(at, prefix).flatMap((item) => {
      const id = item.key.slice(prefix.length);
      if (!REF_ID_RE.test(id) || !item.value || typeof item.value !== 'object') return [];
      const made = Number.isFinite(item.value.createdAt) ? item.value.createdAt : Date.parse(item.updatedAt || '') || 0;
      return [{ id, value: item.value, summary: objectSummary(at, id, item.value, text), made, by: String(item.by || '') }];
    });
    if (isFileKind(at.manifest, at.produce)) return read();
    const sig = JSON.stringify([at.manifest.version, at.produce.key, at.produce.today, moduleData.stampOf(at.manifest.id, at.scopeKey), at.hide]);
    return moduleData.memo(`${text ? 'walk-text' : 'walk'}:${at.manifest.id}:${at.produce.kind}:${at.scopeKey}`, sig, KEEP_MS, read);
  }

  // Every object of the wanted kinds (`kinds(produce)`, a `today` block by default) the person may read, in the spaces they
  // are in and may enter (`only`: a set of space ids, else every one). `visit.row` gets { manifest, produce, at, space,
  // spaceView, moduleView, mayWrite, id, value, summary, made, by, done, doneAt, hidden }; `hidden(field)` says whether a
  // stored field is kept from this person (hiddenFor), so a visitor never reads one. `spacesOf(found, who)`: the spaces where
  // this module is on and readable by the person, readableSpacesOf by default (the spaces they are a member of); the Dashboard
  // hands its own for the one space it reads (server/space-dashboard.js).
  // `own`: read what is in no space instead, the environment's objects and the person's own (refScope's `environment` and
  // `person`); a row's `space` and `spaceView` are then null. `withText`: summaries with the object's own words (keptRows).
  // `module`: only this module's objects. `limit`: at most this many rows looked at. `visit.kind` gets { manifest, produce } once for each place a kind is read in.
  // Answers { scanned, cut }: how many rows were looked at, and whether it stopped at `limit` with more to read.
  function walk(user, { only = null, kinds = (p) => p.today, now = Date.now(), spacesOf = readableSpacesOf, own = false, withText = false, limit = Infinity, module = null } = {}, visit = {}) {
    const who = { user, guestSpace: null };
    const pairs = pairIndex();
    const sight = copySight(who);
    let scanned = 0;
    const permsBy = new Map(); // space id (null: outside every space) -> this person's permissions there, worked out once a walk
    const permsAt = (id) => { if (!permsBy.has(id)) permsBy.set(id, modulePerms(who, id)); return permsBy.get(id); };
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      if (module && manifest.id !== module) continue;
      const wanted = manifest.refs.produces.filter(kinds);
      const readable = own ? [] : spacesOf(found, who).filter((space) => !only || only.has(space.id));
      if (visit.door) for (const space of readable) visit.door(space, manifest);
      if (!wanted.length) continue;
      const places = own
        ? ['environment', 'person'].filter((scope) => manifest.scope.includes(scope)).map((scope) => ({ scope, space: null }))
        : readable.map((space) => ({ scope: 'space', space }));
      for (const { scope, space } of places) {
        const spaceId = space ? space.id : null;
        const spaceView = space ? { id: space.id, name: space.name, icon: spaceIcon(space) } : null;
        if (space && visit.space) visit.space(space, spaceView);
        const mayWrite = moduleCan(manifest, permsAt(spaceId), 'write');
        const shownAs = shownModule(manifest, spaceId);
        const moduleView = { id: manifest.id, name: shownAs.name, icon: shownAs.icon };
        // refScope's checks do not depend on the kind, except a library's file sight: asked once per module and place, and
        // again only for a library's files (as changesSince asks it).
        let first = null;
        for (const produce of wanted) {
          let at;
          try {
            if (!first || isFileKind(manifest, produce)) {
              at = refScope(who, { provider: manifest.id, kind: produce.kind, scope, ...(space ? { space: spaceId } : {}), skipConsumer: true });
              first ||= at;
            } else {
              at = { ...first, produce, ref: { ...first.ref, kind: produce.kind } };
            }
          } catch (err) {
            if (!err.status) throw err;
            break; // not on there, or not for this person: nothing of it is said
          }
          if (visit.kind) visit.kind({ manifest, produce });
          const hide = at.hide || [];
          const hidden = (field) => hide.includes(field);
          for (const { id, value, summary: kept, made, by } of keptRows(at, withText)) {
            if (scanned >= limit) return { scanned, cut: true };
            scanned += 1;
            const summary = markPair(kept, pairs);
            if (produce.mirror === 'in' && sight.hides(summary.ref)) continue; // a copy of something they may not see
            const doneAt = produce.summary.doneAt ? value[produce.summary.doneAt] : undefined;
            const done = summary.done === true || (typeof doneAt === 'number' && Number.isFinite(doneAt) && now >= doneAt);
            visit.row({ manifest, produce, at, space, spaceView, moduleView, mayWrite, id, value, summary, made, by, done, doneAt, hidden });
          }
        }
      }
    }
    return { scanned, cut: false };
  }

  // One module's open to-dos, as the person may read them: its `today.due` objects not done and theirs (dueIsFor, with or
  // without a day), in the spaces Today walks and in no space (the environment's list, their own), a pair counted once.
  // `late`: of those, the ones whose due day in `tz` is before `today`. Answers { open, late }.
  function openDue(user, moduleId, tz, today) {
    const found = [];
    const visit = {
      row({ produce, mayWrite, value, summary, done }) {
        if (!done && dueIsFor(produce.today, value, user.key, mayWrite)) found.push(summary);
      },
    };
    const opts = { module: moduleId, kinds: (p) => p.today?.due };
    walk(user, opts, visit);
    walk(user, { ...opts, own: true }, visit);
    const counted = onePerPair(found, (s) => s);
    return { open: counted.length, late: counted.filter((s) => dueOf(s, tz)?.day < today).length };
  }

  // What is new in each space since its cutoff (`cutoffs`: space id -> ms): Chat messages and the objects others made or
  // changed, per kind, from the stored records' `updatedAt` and `by`. Only the spaces given (`homes`, those the person may
  // enter), and in each only the modules on there that their role may read (readableSpacesOf and refScope). Their own changes
  // are not counted; a copy is counted once, as its original (pairIndex). Each line also counts `finished`: of those, the ones
  // now done (summary.done) whose kind's `today.finished` field, not hidden from the person, is after the cutoff. Each entry
  // carries `people`, the keys of everyone counted (uncapped; `by` on a line is at most three names). `finished: false` skips
  // that count (Today does not say it). `spacesOf` as for walk.
  function changesSince(user, homes, cutoffs, { tz = 'UTC', finished: countFinished = true, spacesOf = readableSpacesOf } = {}) {
    const who = { user, guestSpace: null };
    if (!cutoffs.size) return [];
    const entries = new Map(); // space id -> { space, since, messages, people, lines: Map(module|kind -> line) }
    const entryOf = (space) => {
      let e = entries.get(space.id);
      if (!e) {
        e = { space: { id: space.id, name: space.name, icon: spaceIcon(space) }, since: new Date(cutoffs.get(space.id)).toISOString(), messages: 0, people: new Set(), lines: new Map() };
        entries.set(space.id, e);
      }
      return e;
    };
    for (const r of homes) {
      if (!cutoffs.has(r.id) || !mayReadChat(user, r)) continue;
      const n = chatHistory.countSince(r.id, cutoffs.get(r.id), user.key);
      if (n) entryOf(r).messages = n;
    }
    const home = new Set(homes.map((r) => r.id));
    const pairs = pairIndex();
    let scanned = 0;
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      if (!manifest.refs.produces.length) continue;
      for (const space of spacesOf(found, who)) {
        const cutoff = cutoffs.get(space.id);
        if (!cutoff || !home.has(space.id)) continue;
        const cutDay = wallOf(cutoff, tz).ymd;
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
          const finishedField = countFinished && produce.today && produce.today.finished && !(at.hide || []).includes(produce.today.finished) ? produce.today.finished : null;
          let added = 0;
          let changed = 0;
          let finished = 0;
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
            if (finishedField && item.value && typeof item.value === 'object' && objectSummary(at, id, item.value).done === true) {
              const raw = item.value[finishedField];
              if (typeof raw === 'number' ? raw > cutoff && raw <= Date.now() : (finishedDay(raw, Date.now(), tz) || '') >= cutDay) finished += 1;
            }
            if (by) entryOf(space).people.add(by);
            if (by && people.length < NAMES_MAX && !people.includes(by)) people.push(by);
          }
          if (!added && !changed) continue;
          const shownAs = shownModule(manifest, space.id);
          entryOf(space).lines.set(`${manifest.id}|${produce.kind}`, {
            module: { id: manifest.id, name: shownAs.name, icon: shownAs.icon }, kind: produce.kind, added, changed, finished,
            by: people.map(nameOf).filter(Boolean),
          });
        }
      }
    }
    // Every space with something new, the most first.
    return [...entries.values()]
      .map((e) => ({ ...e, lines: [...e.lines.values()].sort((a, b) => (b.added + b.changed) - (a.added + a.changed) || a.module.name.localeCompare(b.module.name) || a.kind.localeCompare(b.kind)) }))
      .filter((e) => e.messages > 0 || e.lines.length)
      .sort((a, b) => newCount(b) - newCount(a) || a.space.name.localeCompare(b.space.name));
  }
  const newCount = (e) => e.messages + e.lines.reduce((n, l) => n + l.added + l.changed, 0);

  // A space's recent changes for the Dashboard's Activity and Files (zone 3), newest first, as this person may read them: every
  // object (or, with `files`, only a library's files) the space's modules hold, from the stored records' `updatedAt` and `by`
  // (a file's `at` and `by`). Only the modules on there that their role may read (`spacesOf`, refScope), a copy left out when
  // its original is there, a field kept from the person (at.hide) never in a title. Paged by a stable cursor, [at, key] of the
  // last row given: `before` is that pair or null; the answer is { rows, next } with `next` the cursor for the following page
  // or null. Rows: { title, module, kind, ref, by, mine, at, what, icon?, subtitle? }. Reads the records' times first and builds
  // a summary only for the rows it gives.
  function recent(user, space, { spacesOf = readableSpacesOf, before = null, limit = 20, files = false } = {}) {
    const who = { user, guestSpace: null };
    const pairs = pairIndex();
    const pool = [];
    let scanned = 0;
    for (const found of modules.enabledAll()) {
      const { manifest } = found;
      if (!manifest.refs.produces.length || !spacesOf(found, who).some((s) => s.id === space.id)) continue;
      for (const produce of manifest.refs.produces) {
        const file = isFileKind(manifest, produce);
        if (files && !file) continue;
        const cut = produce.key.indexOf('{id}');
        if (cut < 0 || scanned >= SCAN_MAX) continue;
        let at;
        try {
          at = refScope(who, { provider: manifest.id, kind: produce.kind, scope: 'space', space: space.id, skipConsumer: true });
        } catch (err) {
          if (!err.status) throw err;
          continue; // not on there, or not for this person: nothing of it is said
        }
        const prefix = produce.key.slice(0, cut);
        for (const item of objectRows(at, prefix)) {
          scanned += 1;
          if (scanned > SCAN_MAX) break;
          const id = item.key.slice(prefix.length);
          if (!REF_ID_RE.test(id) || !item.value || typeof item.value !== 'object') continue;
          const when = msOf(file ? item.value.at : item.updatedAt);
          if (!Number.isFinite(when)) continue;
          if (produce.mirror === 'in' && pairs.copyOf({ module: manifest.id, kind: produce.kind, scope: 'space', space: space.id, id })) continue;
          const key = `${manifest.id}|${produce.kind}|${id}`;
          if (before && !(when < before[0] || (when === before[0] && key < before[1]))) continue;
          pool.push({ when, key, at, manifest, produce, id, value: item.value, by: String((file ? item.value.by : item.by) || ''), added: file || item.version === 1 || (Number.isFinite(item.value.createdAt) && Math.abs(when - item.value.createdAt) < 2000) });
        }
      }
    }
    pool.sort((a, b) => b.when - a.when || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
    const page = pool.slice(0, limit);
    const rows = page.map((p) => {
      const summary = objectSummary(p.at, p.id, p.value);
      const shownAs = shownModule(p.manifest, space.id);
      return {
        title: summary.title, module: { id: p.manifest.id, name: shownAs.name, icon: shownAs.icon }, kind: p.produce.kind, ref: summary.ref,
        by: p.by ? nameOf(p.by) || '' : '', mine: p.by === user.key, at: new Date(p.when).toISOString(), what: p.added ? 'added' : 'changed',
        ...(isFileKind(p.manifest, p.produce) ? { icon: summary.icon, subtitle: summary.subtitle || '' } : {}),
      };
    });
    const last = page[page.length - 1];
    return { rows, next: pool.length > limit && last ? [last.when, last.key] : null };
  }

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
    const track = phaseRule.phaseTrack(bands, today, measured, icons, roleWords(space.id));
    if (!track) return null;
    return {
      measure, words: phaseRule.chipWords(bands.filter((b) => !b.skipped), today, measured), label: track.label, tally: track.close.tally, pace: track.close.pace,
      next: track.close.next, nextPhase: track.next ? { name: track.next.label, days: track.next.days } : null,
      countdown: phaseRule.countdown(bands, today), said: track.said, segments: track.segments,
    };
  }

  // A space's phase bands on its dates (public/phases.js timelineOf), for a dates measure: [{ id, label, color, start, end,
  // dated, current, skipped? }], [] with no phases or a parallel measure.
  function bandsOf(space, today) {
    const { phases, measure } = phasesHere(space);
    const list = phaseRule.cleanPhases(phases);
    if (!list.length || measure === 'parallel') return [];
    return phaseRule.timelineOf(list, space.phases || {}, { today, created: space.createdAt });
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

  // Who is in each space now, or Away on its call from elsewhere (as the space's own list has them), from the live register
  // (their pages' word): space id -> { here, inCall, faces }. Never the
  // person; never a guest's face; up to FACES_MAX faces: the people on the call first, then the rest, each the first come first; a face says `onCall`.
  function hereOf(userKey) {
    const by = new Map();
    for (const [key, place] of livePlaces()) {
      if (key === userKey || !place) continue;
      for (const id of new Set([place.space, place.callSpace])) {
        if (!id) continue;
        const onCall = place.callSpace === id;
        let h = by.get(id);
        if (!h) by.set(id, (h = { here: 0, inCall: 0, people: [] }));
        h.here += 1;
        if (onCall) h.inCall += 1;
        if (!place.guest) h.people.push({ key, since: place.since || 0, onCall });
      }
    }
    const out = new Map();
    for (const [id, h] of by) {
      const faces = h.people.sort((a, b) => Number(b.onCall) - Number(a.onCall) || a.since - b.since).slice(0, FACES_MAX).map((p) => ({ key: p.key, name: nameOf(p.key), onCall: p.onCall })).filter((p) => p.name);
      out.set(id, { here: h.here, inCall: h.inCall, faces });
    }
    return out;
  }

  // Everything the person's Today holds, before the rules: { needs, on, upcoming, calls, spaces }.
  // `only`: a set of space ids to read (an agent's own spaces), else every space readableSpacesOf gives; `spacesOf` as for walk.
  function gather(user, tz, now, only = null, spacesOf = readableSpacesOf) {
    const today = wallOf(now, tz).ymd;
    const tomorrow = addDays(today, 1);
    const dayFrom = dayStart(today, tz);
    const dayTo = dayStart(tomorrow, tz);
    const aheadTo = dayStart(addDays(today, 1 + AHEAD_DAYS), tz);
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
    walk(user, { only, now, spacesOf }, {
      door(space, manifest) {
        if (!doorsBy.has(space.id)) doorsBy.set(space.id, []);
        doorsBy.get(space.id).push({ module: manifest.id, name: shownModule(manifest, space.id).name });
      },
      space(space, spaceView) { mine.set(space.id, spaceView); },
      row({ manifest, produce, at, space, spaceView, moduleView, mayWrite, id, value, summary, made, done, doneAt, hidden }) {
        const t = produce.today;
        const base = { title: summary.title, space: spaceView, module: moduleView, kind: produce.kind, ref: summary.ref };
        // finished: done by the module's own flag, with the finished date the module wrote; none, or a field hidden from
        // the person (the done field's is already gone from the summary), and it is not counted.
        if (t.finished && summary.done === true && !hidden(t.finished)) {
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
          const due = dueOf(summary, tz);
          const forMe = dueIsFor(t, value, user.key, mayWrite);
          // Late rows are `needs`' (overdue first); the week holds the day itself and the six after.
          if (due && inWeek(due.day) && forMe) weekPool.push({ summary, item: weekItem(base, 'due', due.day, due.isDay ? null : new Date(due.ms).toISOString()) });
          if (due && due.day <= today && forMe) {
            pool.push({ summary, row: { ...base, why: due.day < today ? 'overdue' : 'due', when: due.isDay ? due.raw : new Date(due.ms).toISOString(), end: null, allDay: due.isDay, days: daysBetween(today, due.day), at: due.isDay ? dayStart(due.day, tz) : due.ms } });
          }
        }
        // answer: not done, and this person, who may write there, has not answered.
        if (t.answer && !done && mayWrite && !moduleData.get(manifest.id, at.scopeKey, t.answer.replace('{id}', id).replace('{person}', user.key))) {
          const closes = typeof doneAt === 'number' && Number.isFinite(doneAt) ? doneAt : msOf(summary.when);
          const has = Number.isFinite(closes);
          if (has && inWeek(wallOf(closes, tz).ymd)) weekPool.push({ summary, item: weekItem(base, 'decision', wallOf(closes, tz).ymd, new Date(closes).toISOString()) });
          pool.push({ summary, row: { ...base, why: 'answer', when: has ? new Date(closes).toISOString() : null, end: null, allDay: false, days: has ? daysBetween(today, wallOf(closes, tz).ymd) : null, at: has ? closes : null, closes: has ? closes : null, made } });
        }
      },
    });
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
      if (key === user.key || !place || !place.callSpace) continue;
      const space = mine.get(place.callSpace) || spaceOf(place.callSpace, user);
      if (!space || (only && !only.has(space.id))) continue;
      mine.set(space.id, space);
      calls.set(space.id, { space, people: (calls.get(space.id)?.people || 0) + 1 });
    }
    return { today, needs: kept.filter((r) => r.why !== 'on'), on: kept.filter((r) => r.why === 'on'), upcoming: upcoming ? upcoming.row : null, calls: [...calls.values()], spaces: mine, week, doors: doorsBy, finished, finishedBefore };
  }
  // A space with no Today kind on it, for a call: one the person is in and may enter (deps.enterableSpace).
  function spaceOf(id, user) {
    const space = deps.enterableSpace(id, user);
    return space ? { id: space.id, name: space.name, icon: spaceIcon(space) } : null;
  }

  return { walk, gather, openDue, changesSince, recent, newCount, askRows, phasesOf, bandsOf, factsChips, hereOf };
}

module.exports = {
  makeWalk, occurrences, finishedDay, dueOf, keyOf, onRow, shown, weekItem, weekOf, onePerPair, daysBetween, ymdMs, msOf,
  WEEK_DAYS, YMD, SCAN_MAX,
};
