// The phase timeline rule (documentation/plans/plan-one-bar.md, decision 7 and step 1). A template's phases
// ([{ id, label, main? }], in order) and a space's dates ({ <id>: { start?, end? } }, days as YYYY-MM-DD) make one
// contiguous timeline: a boundary is the first day of the next phase, and the phase before it ends the day before. The
// first phase starts on the day the space was created when it has no start of its own. Only the main phase has an
// end, and so does the last phase in order (Post-trip may be given an end day, or left open-ended); every other dated
// phase ends where the next dated one starts, and the last dated phase is open-ended unless it has an end of its own.
// A phase with no dates has zero width. A phase can also be skipped on purpose: the stored dates hold `{ skipped: true }` for
// it (and no dates), so a skipped phase and one not scheduled yet are told apart. A skipped phase has no width either, and the
// strip does not draw it or count it. Nothing here touches a document, so the server
// (server/store.js) and tools/check-phases.mjs run it in node, and the pages run it in the browser as `Phases`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Phases = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
  const PHASE_ID = /^[a-z][a-z0-9-]*$/;
  // The one colour a phase has everywhere it is drawn (the sheet's bands and rows, Set up's rows, the status strip's
  // bars, pin and dot, and any module reading host.util.phaseTimeline): its own `color` ('#rrggbb', set on the template's
  // Phases page with the colour picker), else the colour its place in the template's list gives, from this sequence,
  // round again after the eighth (decision 32, 2026-11-23).
  const COLORS = ['#1e5fd0', '#2e9e3e', '#008080', '#7b3fb5', '#f28c28', '#f48fb1', '#ffe135', '#d62828'];
  const HEX = /^#[0-9a-f]{6}$/i;
  const colorOf = (phase, i) => (phase && typeof phase.color === 'string' && HEX.test(phase.color)
    ? phase.color.toLowerCase()
    : COLORS[(((Number(i) || 0) % COLORS.length) + COLORS.length) % COLORS.length]);

  const pad = (n) => String(n).padStart(2, '0');
  // A day, written as YYYY-MM-DD, that is a real calendar day.
  function isDay(s) {
    const m = typeof s === 'string' ? YMD.exec(s) : null;
    if (!m) return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
  }
  const parseDay = (s) => { const m = YMD.exec(s); return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])); };
  const dayAt = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  // The day `n` days after `day` (n may be negative).
  const addDays = (day, n) => dayAt(parseDay(day) + n * DAY_MS);
  // Whole days from `a` to `b` (negative when b is earlier).
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY_MS);
  // A day from a day or a moment (an ISO string or a Date), the moment read in UTC so the server and every viewer get
  // the same day whatever their timezone. Null when it is neither.
  function dayOf(value) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : dayAt(value.getTime());
    if (typeof value !== 'string' || !value) return null;
    if (isDay(value)) return value;
    return dayOf(new Date(value));
  }

  // The template's phases as given, with anything malformed left out, each with its colour (colorOf).
  function cleanPhases(list) {
    return (Array.isArray(list) ? list : []).filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && PHASE_ID.test(p.id))
      .map((p, i) => ({ id: p.id, label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : p.id, main: p.main === true, color: colorOf(p, i), ...(typeof p.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(p.icon) ? { icon: p.icon } : {}) }));
  }
  // The stored dates, leniently: only real days under start and end, only phases with at least one of them, and a phase
  // skipped on purpose as `{ skipped: true }` (only the value true counts; a skipped phase has no dates). This is the shape
  // stored on the space; the rule's refusals are problemOf's.
  function cleanDates(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, span] of Object.entries(raw)) {
      if (!PHASE_ID.test(id) || !span || typeof span !== 'object' || Array.isArray(span)) continue;
      if (span.skipped === true) { out[id] = { skipped: true }; continue; }
      const start = isDay(span.start) ? span.start : null;
      const end = isDay(span.end) ? span.end : null;
      if (!start && !end) continue;
      out[id] = Object.assign({}, start ? { start } : {}, end ? { end } : {});
    }
    return out;
  }

  // Whether the phase at `i` is skipped on purpose: the first phase never is (it starts on the day the space was made).
  const skippedAt = (list, clean, i) => i > 0 && Boolean(list[i]) && Object.hasOwn(clean, list[i].id) && clean[list[i].id].skipped === true;

  // The ids `dates` already holds, except `id` (the one being edited, which must be a phase the template has): what an edit's
  // answer may carry on as stored though the template dropped them (problemOf's `held`).
  const heldOf = (dates, id) => Object.keys(cleanDates(dates)).filter((k) => k !== id);

  // Which phases hold an end of their own: the main phase, and the last phase in order. (Any other phase ends the day
  // before the next dated one starts, so its end is that start moved.)
  const ownEnd = (list, i) => Boolean(list[i]) && (list[i].main || i === list.length - 1);

  // Each phase's own start, with the first phase's falling back to the created day. Null when it has none.
  const startOf = (phases, dates, i, created) => (dates[phases[i].id] && dates[phases[i].id].start) || (i === 0 ? created : null);

  // Why `dates` is refused for `phases`, as one sentence, or null when it is allowed: an unknown phase, a date that is
  // not a day, an end on a phase that is not main, an end before its start, or a start that is not after the previous
  // boundary (or not before the next: the same rule read from `moved`'s side, when the caller names the phase it moved).
  // `held`: the ids the space's record already holds (stale ids are kept: the phase dates rule). One of those the template no
  // longer has is not read and not refused, so the other dates can still be saved; an id the template lacks that is not in
  // `held` is still refused.
  function problemOf(phases, dates, { created, moved, held } = {}) {
    const list = cleanPhases(phases);
    if (!dates || typeof dates !== 'object' || Array.isArray(dates)) return 'Phases must be a set of dates by phase id.';
    const main = list.find((p) => p.main) || null;
    const byId = Object.fromEntries(list.map((p) => [p.id, p]));
    const keep = new Set(Array.isArray(held) ? held : []);
    for (const [id, span] of Object.entries(dates)) {
      const phase = Object.hasOwn(byId, id) ? byId[id] : null;
      if (!phase && keep.has(id)) continue;
      if (!phase) return `There is no phase called "${id}".`;
      if (!span || typeof span !== 'object' || Array.isArray(span)) return `${phase.label}'s dates are start and end.`;
      for (const key of Object.keys(span)) if (key !== 'start' && key !== 'end' && key !== 'skipped') return `${phase.label}'s dates are start and end.`;
      for (const key of ['start', 'end']) {
        const v = span[key];
        if (v !== undefined && v !== null && v !== '' && !isDay(v)) return `${phase.label}'s ${key} must be a day written as YYYY-MM-DD.`;
      }
      if (span.skipped === true) {
        if (list.indexOf(phase) === 0) return `${phase.label} is the first phase and can't be skipped.`;
        if (span.start || span.end) return `${phase.label} is skipped, so it has no dates.`;
      }
      if (isDay(span.end) && !ownEnd(list, list.indexOf(phase))) return main ? `Only ${main.label}, the main phase, and the last phase have an end.` : 'Only the last phase has an end.';
    }
    const clean = cleanDates(dates);
    const createdDay = dayOf(created);
    // The dated phases in order, each with its start and (the main phase) its end.
    const dated = [];
    list.forEach((phase, i) => {
      const start = startOf(list, clean, i, createdDay);
      const end = ownEnd(list, i) && clean[phase.id] && clean[phase.id].end ? clean[phase.id].end : null;
      if (end && !start) return;
      if (start) dated.push({ phase, start, end });
    });
    for (const phase of list) {
      const span = clean[phase.id];
      if (span && span.end && !dated.some((d) => d.phase === phase)) return `Set when ${phase.label} starts before its end.`;
      if (span && span.end && span.start && span.end < span.start) return `${phase.label} can't end before it starts, ${span.start}.`;
      if (span && span.end && !span.start && createdDay && span.end < createdDay) return `${phase.label} can't end before it starts, ${createdDay}.`;
    }
    for (let i = 1; i < dated.length; i += 1) {
      const prev = dated[i - 1];
      const cur = dated[i];
      const after = prev.end || prev.start;
      if (cur.start <= after) {
        if (moved && prev.phase.id === moved) return `${prev.phase.label} must ${prev.end ? 'end' : 'start'} before ${cur.phase.label} starts, ${cur.start}.`;
        return `${cur.phase.label} must start after ${prev.phase.label} ${prev.end ? 'ends' : 'starts'}, ${after}.`;
      }
    }
    return null;
  }

  // The bands, one per phase in order: { id, label, main, color, start, end, dated, current, skipped? }.
  // `color` is the phase's colour, '#rrggbb' (colorOf). `start` and `end` are days (inclusive); `end` is null for an open-ended band; both null and `dated` false for a phase with no dates (zero
  // width). `current` is the one band `today` falls in, when a day is given. `skipped: true` is on a phase skipped on purpose (never
  // on any other): a module can tell it from a phase not scheduled yet, and the strip leaves it out.
  // `measure: 'parallel'` (the template's phaseMeasure): the phases are side by side bars, not a timeline, so every band is undated
  // and none is current (the Calendar wash, the Planner's rails and Budget's bands then draw nothing); `skipped` is still told.
  function timelineOf(phases, dates, { today, created, measure } = {}) {
    const list = cleanPhases(phases);
    const clean = cleanDates(dates);
    if (measure === 'parallel') return list.map((phase, i) => ({ id: phase.id, label: phase.label, main: phase.main, color: phase.color, start: null, end: null, dated: false, current: false, ...(skippedAt(list, clean, i) ? { skipped: true } : {}) }));
    const createdDay = dayOf(created);
    const day = isDay(today) ? today : null;
    const starts = list.map((p, i) => startOf(list, clean, i, createdDay));
    return list.map((phase, i) => {
      const start = starts[i];
      const color = phase.color;
      if (!start) return { id: phase.id, label: phase.label, main: phase.main, color, start: null, end: null, dated: false, current: false, ...(skippedAt(list, clean, i) ? { skipped: true } : {}) };
      let next = null;
      for (let j = i + 1; j < list.length && !next; j += 1) if (starts[j] && starts[j] > start) next = starts[j];
      let end = next ? addDays(next, -1) : null;
      const own = ownEnd(list, i) && clean[phase.id] ? clean[phase.id].end : null;
      if (own && own >= start && (!end || own < end)) end = own;
      const current = Boolean(day) && day >= start && (!end || day <= end);
      return { id: phase.id, label: phase.label, main: phase.main, color, start, end, dated: true, current };
    });
  }

  // One boundary moved: `boundary` is { id } for where that phase starts, or { id, edge: 'end' } for the main phase's
  // end; `day` the new day, or null to clear it. Answers { ok: true, dates } with the new dates, or { ok: false,
  // problem } with the sentence, the dates untouched.
  //
  // The timeline has no gaps (decision 7): when the main phase has an end and a dated phase comes after it, the two are
  // one boundary, and the side that was moved carries the other with it (the main end moved: the next dated phase
  // starts the day after; that phase's start moved: the main phase ends the day before). Anything else that moved
  // (another boundary, a boundary cleared) leaves the main end where it is and brings the next dated start to it. The
  // server holds only the order of boundaries (problemOf); this is the editor's rule, so a sheet that moves through it
  // never stores a gap.
  function moveBoundary(phases, dates, boundary, day, { created } = {}) {
    const id = boundary && typeof boundary === 'object' ? boundary.id : boundary;
    const edge = boundary && typeof boundary === 'object' && boundary.edge === 'end' ? 'end' : 'start';
    const list = cleanPhases(phases);
    const next = cleanDates(dates);
    const span = Object.assign({}, next[id] || {});
    delete span.skipped; // a phase given a date, or cleared, is no longer skipped on purpose
    if (day === null || day === undefined || day === '') delete span[edge];
    else span[edge] = day;
    if (Object.keys(span).length) next[id] = span; else delete next[id];
    const mainAt = list.findIndex((p) => p.main);
    const main = mainAt >= 0 ? list[mainAt] : null;
    if (main && next[main.id] && isDay(next[main.id].end)) {
      const after = list.slice(mainAt + 1).find((p) => next[p.id] && isDay(next[p.id].start)) || null;
      if (after && after.id === id && edge === 'start') {
        next[main.id] = Object.assign({}, next[main.id], { end: addDays(next[after.id].start, -1) });
      } else if (after) {
        next[after.id] = Object.assign({}, next[after.id], { start: addDays(next[main.id].end, 1) });
      }
    }
    const problem = problemOf(phases, next, { created, moved: id, held: heldOf(dates, id) });
    return problem ? { ok: false, problem } : { ok: true, dates: next };
  }

  // --- the sheet's rows (public/phase-sheet.js): one row per phase, a start and an end each ---------------------------
  // The rows read the timeline (timelineOf); these three turn a row's edit into a new set of dates, each answering
  // { ok: true, dates } or { ok: false, problem } with one sentence and the given dates untouched. The timeline stays
  // contiguous: a phase's end is the day before the next dated phase starts, so an end moved moves that start (and an
  // end set on the last dated phase starts the next phase in order the day after); a start moved moves the previous
  // dated phase's end (its own, when it is the main phase); a phase skipped (its dates cleared) joins its neighbours.

  const datedAfter = (bands, from) => { for (let j = from + 1; j < bands.length; j += 1) if (bands[j].dated) return j; return -1; };
  const datedBefore = (bands, from) => { for (let j = from - 1; j >= 0; j -= 1) if (bands[j].dated) return j; return -1; };

  // Phase `id`'s `edge` ('start' or 'end') set to `day`. Refused when the day is not a day, an end comes before its
  // start, a start after its end (the next phase's start, or the main phase's own end), a start not after the previous
  // dated phase's start (it keeps at least one day), or the next phase would start after it ends. `day` null (or '')
  // on an end clears it: the main phase or the last phase in order goes back to open-ended (or to the day before the
  // next phase starts); any other phase's end is the next phase's start, so it can't be cleared on its own.
  function setPhaseDate(phases, dates, id, edge, day, { created } = {}) {
    const list = cleanPhases(phases);
    const i = list.findIndex((p) => p.id === id);
    if (i < 0) return { ok: false, problem: `There is no phase called "${id}".` };
    const which = edge === 'end' ? 'end' : 'start';
    const me0 = list[i];
    if (which === 'end' && (day === null || day === undefined || day === '')) {
      if (!ownEnd(list, i)) return { ok: false, problem: `${me0.label} ends the day before the next phase starts.` };
      return moveBoundary(list, dates, { id, edge: 'end' }, null, { created });
    }
    if (!isDay(day)) return { ok: false, problem: `${me0.label}'s ${which} must be a day written as YYYY-MM-DD.` };
    const bands = timelineOf(list, dates, { created });
    const me = bands[i];
    if (which === 'end') {
      if (!me.dated) return { ok: false, problem: `Set when ${me.label} starts first.` };
      if (day < me.start) return { ok: false, problem: `${me.label} can't end before it starts, ${me.start}.` };
      const j = datedAfter(bands, i);
      if (j < 0) {
        const next = cleanDates(dates);
        if (ownEnd(list, i)) next[id] = Object.assign({}, next[id] || {}, { end: day });
        if (i + 1 < list.length) next[list[i + 1].id] = { start: addDays(day, 1) }; // the next phase in order starts
        const problem = problemOf(list, next, { created, moved: id, held: heldOf(dates, id) });
        return problem ? { ok: false, problem } : { ok: true, dates: next };
      }
      const after = addDays(day, 1);
      if (bands[j].end && after > bands[j].end) return { ok: false, problem: `${bands[j].label} can't start after it ends, ${bands[j].end}.` };
      if (ownEnd(list, i)) return moveBoundary(list, dates, { id, edge: 'end' }, day, { created });
      return moveBoundary(list, dates, { id: bands[j].id }, after, { created });
    }
    if (me.dated && me.end && day > me.end) return { ok: false, problem: `${me.label} can't start after it ends, ${me.end}.` };
    const p = datedBefore(bands, i);
    if (p >= 0 && day <= bands[p].start) return { ok: false, problem: `${me.label} must start after ${bands[p].label} starts, ${bands[p].start}.` };
    return moveBoundary(list, dates, { id }, day, { created });
  }

  // An undated phase given dates, nothing else shifted: after the previous dated phase (the day after the main
  // phase's end; else from `today` when the previous phase has begun, else `days` after its start), or, before a
  // later dated phase, the `days` (at most) just before it, the previous phase keeping at least one day. The main
  // phase gets an end too (`days` long, or the day before the next dated phase). Refused when there are no free days.
  function addDatesFor(phases, dates, id, { created, today, days = 7 } = {}) {
    const list = cleanPhases(phases);
    const i = list.findIndex((p) => p.id === id);
    if (i < 0) return { ok: false, problem: `There is no phase called "${id}".` };
    const bands = timelineOf(list, dates, { created });
    const me = bands[i];
    if (me.dated) return { ok: false, problem: `${me.label} has dates already.` };
    const span = Math.max(1, Math.floor(Number(days)) || 7);
    const day = isDay(today) ? today : null;
    const p = datedBefore(bands, i);
    const q = datedAfter(bands, i);
    let start;
    if (p < 0) {
      if (!day) return { ok: false, problem: `Set when ${me.label} starts.` };
      start = day;
    } else if (q < 0) {
      const prev = bands[p];
      const own = prev.main && cleanDates(dates)[prev.id] ? cleanDates(dates)[prev.id].end : null;
      if (own) start = addDays(own, 1);
      else start = day && day > prev.start ? day : addDays(prev.start, span);
    } else {
      const freeDays = daysBetween(bands[p].start, bands[q].start) - 1;
      if (freeDays < 1) return { ok: false, problem: `There are no free days for ${me.label} between ${bands[p].label} and ${bands[q].label}.` };
      start = addDays(bands[q].start, -Math.min(span, freeDays));
    }
    const moved = moveBoundary(list, dates, { id }, start, { created });
    if (!moved.ok || !me.main) return moved;
    const next = moved.dates;
    next[id] = Object.assign({}, next[id], { end: q >= 0 ? addDays(bands[q].start, -1) : addDays(start, span - 1) });
    const problem = problemOf(list, next, { created, moved: id, held: heldOf(dates, id) });
    return problem ? { ok: false, problem } : { ok: true, dates: next };
  }

  // Phase `id` skipped: its dates cleared (if it had any) and `{ skipped: true }` kept in their place, so it reads as skipped
  // and not as one not scheduled yet. Its neighbours join (the main phase's end stays; the next dated phase starts the day
  // after it). The first phase can't be skipped: it starts on the day the space was made.
  function skipPhase(phases, dates, id, { created } = {}) {
    const list = cleanPhases(phases);
    const i = list.findIndex((p) => p.id === id);
    if (i < 0) return { ok: false, problem: `There is no phase called "${id}".` };
    if (i === 0) return { ok: false, problem: `${list[0].label} is the first phase and can't be skipped.` };
    const without = cleanDates(dates);
    if (without[id] && without[id].end) { delete without[id].end; if (!Object.keys(without[id]).length) delete without[id]; }
    const moved = moveBoundary(list, without, { id }, null, { created });
    if (!moved.ok) return moved;
    return { ok: true, dates: { ...moved.dates, [id]: { skipped: true } } };
  }

  // Phase `id` no longer skipped: it is a phase not scheduled yet (no dates are guessed; Add dates gives it some). Nothing
  // changes for a phase that is not skipped.
  function unskipPhase(phases, dates, id) {
    const list = cleanPhases(phases);
    if (!list.some((p) => p.id === id)) return { ok: false, problem: `There is no phase called "${id}".` };
    const next = cleanDates(dates);
    if (next[id] && next[id].skipped) delete next[id];
    return { ok: true, dates: next };
  }

  // The main phase's end moved later to cover `day`, every later boundary shifted by the same number of days (their
  // lengths kept). Answers { moved: true, dates } with the new dates, or { moved: false, dates } when nothing moves:
  // the day is already covered, is before the main phase, or there is no dated main phase.
  function coverMain(phases, dates, day, { created } = {}) {
    const list = cleanPhases(phases);
    const clean = cleanDates(dates);
    const mainAt = list.findIndex((p) => p.main);
    if (mainAt < 0 || !isDay(day)) return { moved: false, dates: clean };
    const bands = timelineOf(list, clean, { created });
    const main = bands[mainAt];
    if (!main.dated || day <= main.start) return { moved: false, dates: clean };
    const end = main.end || main.start;
    if (day <= end) return { moved: false, dates: clean };
    const delta = daysBetween(end, day);
    const next = Object.assign({}, clean, { [main.id]: Object.assign({}, clean[main.id] || {}, { end: day }) });
    for (let i = mainAt + 1; i < list.length; i += 1) {
      const span = clean[list[i].id];
      if (span && span.start) next[list[i].id] = Object.assign({}, span, { start: addDays(span.start, delta) });
    }
    return { moved: true, dates: next };
  }

  // The chip's words for `today`: "Booking · day 2 of 3" in a band with an end, "Planning · 12 days to go" before the
  // next dated band, else the label (the open-ended band today is in, the last band once everything has passed, the
  // first phase when nothing is dated). '' with no phases.
  function chipWords(bands, today) {
    const list = Array.isArray(bands) ? bands.filter(Boolean) : [];
    if (!list.length) return '';
    const day = isDay(today) ? today : null;
    const current = day ? list.find((b) => b.current || (b.dated && day >= b.start && (!b.end || day <= b.end))) : null;
    if (current) {
      if (current.end) return `${current.label} · day ${daysBetween(current.start, day) + 1} of ${daysBetween(current.start, current.end) + 1}`;
      return current.label;
    }
    const next = day ? list.find((b) => b.dated && b.start > day) : null;
    if (next) {
      const n = daysBetween(day, next.start);
      return `${next.label} · ${n} ${n === 1 ? 'day' : 'days'} to go`;
    }
    const dated = list.filter((b) => b.dated);
    const over = finishedWord(list, day);
    if (over) return over;
    return (dated.length ? dated[dated.length - 1] : list[0]).label;
  }
  // Once the last phase has an end (it isn't the main one) and `day` is past it, everything is over: "Trip finished",
  // the main phase's name (else the last phase's), or '' when it isn't so.
  function finishedWord(list, day) {
    if (!day) return '';
    const dated = list.filter((b) => b.dated);
    const last = dated[dated.length - 1];
    if (!last || last.main || !last.end || day <= last.end) return '';
    const main = dated.find((b) => b.main);
    return `${(main || last).label} finished`;
  }

  // --- the status strip's phase bar (plan-left-nav-layout.md, decision 7, step 2) -----------------------------------------
  // The segmented track: one segment per phase of the template, in order, with the words each part says. Three blocks, left to
  // right: where (the label: "Phase 2 of 3" and the phase's name), when and how far (the track: each segment's name, then its
  // dates, "done" on a phase that is, ", now" on the one we are in, "day 31 of 86" in it, a thin line at today), and what is
  // next (the closing block: "1 of 3 done" under a measure, and "Review in 56 days"). Time and goals are said apart: the
  // segments and the line are time; the tally is the measure's, outside the track.
  //   bands: timelineOf's; today: a day; icons: { <phase id>: a Font Awesome solid name } when the template gives some (a segment's `icon`); measured: the server's phase states (GET /api/spaces/:id/phases: { measure, phases:
  //   [{ id, done?, current?, goals?: { done, total }, work?: { done, total } }] }) while the measure is goals or progress, else null (parallel: no track, see below). Under a measure a
  //   phase is done or now as the measure says; the dates only place the segments and the line.
  //   A phase with no dates is a segment of its own ("no dates"), so "Phase N of M" is its place in the template's list.
  // Answers null with no phases, else:
  //   { total: M, label: { of, name, color }, segments: [{ id, kind: 'phase' | 'gap' | 'off', state: 'past' | 'current' | 'ahead',
  //     color, icon, days, names: [longest first], dates: [longest first], progress: 0 to 1 | null, tip }], close: { tally, rule, next },
  //     next: { label, days, main } | null, said }
  //   `rule` is ruleWords' line for the measure (`measured.measure`; none given is the dates), said beside the tally and in `said`.
  // The label by where today is: in a phase "Phase 2 of 3"; before the first or in a gap "Up next, phase 2 of 3" (the next
  // phase's name); after the last "Phase 3 of 3, done". A phase with no end runs two weeks past today in the segments.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const OPEN_DAYS_PAST_TODAY = 14; // as the sheet's bar (phase-sheet.js bandShares)
  const monthDay = (day) => { const m = YMD.exec(day); return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`; };
  // A span of days in words: "Nov 4 to Jan 28", "Oct 1 to 21" (one month), "Nov 4" (one day).
  function spanWords(a, b) {
    if (!b || a === b) return monthDay(a);
    return a.slice(0, 7) === b.slice(0, 7) ? `${monthDay(a)} to ${Number(b.slice(8))}` : `${monthDay(a)} to ${monthDay(b)}`;
  }
  const inDays = (n) => (n === 1 ? 'tomorrow' : `in ${n} days`);
  // What moves a space's phases, in one plain line by the template's measure (issue 1572): said by the strip, its tooltip and its
  // screen-reader text, the phases sheet and Set up's Done switches, from here once. `words` is { owner, moderator }, the space's own
  // words for the two roles (themed). Anything but goals, progress or parallel is the dates.
  const article = (w) => (/^[aeiou]/i.test(String(w)) ? 'an' : 'a');
  function ruleWords(measure, words) {
    const owner = (words && words.owner) || 'owner';
    const moderator = (words && words.moderator) || 'moderator';
    if (measure === 'progress') return `Set by hand: ${article(owner)} ${owner} or ${moderator} marks each phase done.`;
    if (measure === 'goals') return 'Set by work: a phase is done when every goal and task in it is done.';
    if (measure === 'parallel') return 'Fills as work is done.';
    return 'Set by the dates on the timeline.';
  }
  // What the measure counts, in words, outside the track ('' when it counts nothing): `measured` is the server's phase states
  // ({ measure, phases }). goals: the work done in the phase now ("3 of 5 done"), else the phases done ("1 of 3 phases done");
  // progress: the phases done; parallel: all the work across the bars ("12 of 30 done"), '' while no bar has any. A skipped phase
  // counts nowhere.
  function tallyWords(measured) {
    if (!measured || !Array.isArray(measured.phases) || !measured.phases.length) return '';
    const counted = measured.phases.filter((p) => !p.skipped);
    if (measured.measure === 'parallel') {
      let done = 0;
      let total = 0;
      for (const p of counted) if (p.work && p.work.total > 0) { done += p.work.done; total += p.work.total; }
      return total > 0 ? `${done} of ${total} done` : '';
    }
    const here = counted.find((p) => p.current) || null;
    if (measured.measure === 'goals' && here && here.goals && here.goals.total > 0) return `${here.goals.done} of ${here.goals.total} done`;
    return `${counted.filter((p) => p.done).length} of ${counted.length} phases done`;
  }
  // A phase skipped on purpose (`skipped` on its band) is not drawn and does not count in "Phase N of M" or the tally.
  // Answers null under the parallel measure: its phases are bars side by side, with no current phase and no "Phase N of M", so
  // there is no track to draw (the bars are phaseBars', plan-progress-tracks.md step 3; its words are ruleWords' and tallyWords').
  function phaseTrack(bands, today, measured, icons, words) {
    if (measured && measured.measure === 'parallel') return null;
    const list = Array.isArray(bands) ? bands.filter((b) => b && !b.skipped) : [];
    if (!list.length) return null;
    const day = isDay(today) ? today : null;
    const M = list.length;
    const byId = measured && Array.isArray(measured.phases) && measured.phases.length ? new Map(measured.phases.map((p) => [p.id, p])) : null;
    const holds = (b) => Boolean(b.dated && (b.current || (day && day >= b.start && (!b.end || day <= b.end))));
    const stateOf = (b) => {
      const m = byId && byId.get(b.id);
      if (m) return m.done ? 'past' : m.current ? 'current' : 'ahead';
      if (holds(b)) return 'current';
      return b.dated && day && b.end && day > b.end ? 'past' : 'ahead';
    };
    const states = list.map(stateOf);
    const segments = [];
    list.forEach((b, i) => {
      const state = states[i];
      const now = state === 'current';
      const names = now ? [`${b.label}, now`, b.label] : [b.label];
      if (!b.dated) {
        segments.push({ id: b.id, kind: 'off', state, color: b.color, icon: (icons && icons[b.id]) || '', days: 0, names, dates: [state === 'past' ? 'No dates, done' : 'No dates'], progress: null, tip: `${b.label}, no dates${now ? ', now' : ''}` });
        return;
      }
      const stop = b.end || addDays(day && day > b.start ? day : b.start, OPEN_DAYS_PAST_TODAY);
      const days = daysBetween(b.start, stop) + 1;
      const span = b.end ? spanWords(b.start, b.end) : `from ${monthDay(b.start)}`;
      const inside = holds(b) && day;
      const k = inside ? daysBetween(b.start, day) + 1 : 0;
      const dates = state === 'past' ? [`${span}, done`, span] : now && inside ? [`${span} · day ${k}${b.end ? ` of ${daysBetween(b.start, b.end) + 1}` : ''}`, span] : [span];
      segments.push({ id: b.id, kind: 'phase', state, color: b.color, icon: (icons && icons[b.id]) || '', days, names, dates, progress: inside ? (k - 0.5) / days : null, tip: `${b.label}, ${dates[0]}${now ? ', now' : ''}` });
      // The days no phase covers (the main phase ends before the next dated phase starts): an empty slice.
      const after = b.end ? list.find((c, j) => j > i && c.dated) : null;
      if (after && after.start > addDays(b.end, 1)) {
        const gap = daysBetween(b.end, after.start) - 1;
        const here = day && day > b.end && day < after.start;
        segments.push({ id: `${b.id}-gap`, kind: 'gap', state: 'ahead', color: '', icon: '', days: gap, names: [], dates: [], progress: here ? (daysBetween(b.end, day) - 0.5) / gap : null, tip: '' });
      }
    });
    const at = states.indexOf('current');
    const upNext = day ? list.findIndex((b) => b.dated && b.start > day) : -1;
    const dated = list.map((b, i) => (b.dated ? i : -1)).filter((i) => i >= 0);
    let label;
    if (at >= 0) label = { of: `Phase ${at + 1} of ${M}`, at };
    else if (!byId && upNext >= 0) label = { of: `Up next, phase ${upNext + 1} of ${M}`, at: upNext };
    else if (byId || (day && dated.length)) { const last = dated.length && !byId ? dated[dated.length - 1] : M - 1; label = { of: `Phase ${last + 1} of ${M}, done`, at: last }; }
    else label = { of: `Phase 1 of ${M}`, at: 0 };
    label.name = list[label.at].label;
    label.color = list[label.at].color;
    // What the measure counts, outside the track: the work done in the phase now, else the phases done.
    const tally = byId ? tallyWords(measured) : '';
    const nextBand = upNext >= 0 ? list[upNext] : null;
    const next = nextBand ? { label: nextBand.label, days: daysBetween(day, nextBand.start), main: Boolean(nextBand.main) } : null;
    const nextWords = next ? `${next.label} ${inDays(next.days)}` : finishedWord(list, day);
    const rule = ruleWords(measured && measured.measure, words);
    const said = [`${label.of}, ${label.name}`, tally, rule.replace(/\.$/, ''), nextWords].filter(Boolean).join('. ');
    return { total: M, label, segments, close: { tally, rule, next: nextWords }, next, said };
  }

  // --- the side by side bars (plan-progress-tracks.md, "The strip, wider than a phone" and "The phone", step 3) -------------------
  // Under the parallel measure the strip draws one short bar per phase instead of the track: its icon, its name, the bar in the
  // phase's colour, and its words. `measured` is the server's phase states ({ measure: 'parallel', phases: [{ id, label, icon?, color,
  // done, work: { done, total }, skipped? }] }); `phases` (optional) the template's list, which gives the order, the names, the colours
  // and the icons when the page holds it (else the states' own). A skipped phase is not drawn (it has no work). The words, here once
  // so the server checks and the page read the same: "4 of 9"; "done" for a bar whose work is all done; "No work yet" for a bar
  // nothing names, drawn empty and never done.
  // Answers null unless the measure is parallel, or with no bar to draw, else:
  //   { bars: [{ id, label, color, icon, done, total, fraction: 0 to 1, words, said }],
  //     label: { of, name }  what the strip's label says: "Phases" over all the work ("12 of 30 done", or "No work yet"); with one bar
  //                          (the single indicator), its words over its name, as "Phase 2 of 3" sits over a phase's name
  //     close: { tally, rule }  tallyWords' count of all the work and ruleWords' line ("Fills as work is done.")
  //     said }               the sentence a screen reader hears: each bar with its words, then the count and the rule.
  // A bar's `said` is its own: "Design, 4 of 9 done", "Design, all 9 done", "Design, no work yet".
  function phaseBars(measured, { phases } = {}) {
    if (!measured || measured.measure !== 'parallel') return null;
    const states = Array.isArray(measured.phases) ? measured.phases.filter((p) => p && typeof p.id === 'string') : [];
    const byId = new Map(states.map((p) => [p.id, p]));
    const list = cleanPhases(Array.isArray(phases) && phases.length ? phases : states);
    const whole = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    const bars = [];
    for (const p of list) {
      const s = byId.get(p.id);
      if (s && s.skipped) continue;
      const total = whole(s && s.work && s.work.total);
      const done = Math.min(whole(s && s.work && s.work.done), total);
      const all = total > 0 && done === total;
      const words = total === 0 ? 'No work yet' : all ? 'done' : `${done} of ${total}`;
      const said = total === 0 ? `${p.label}, no work yet` : all ? `${p.label}, all ${total} done` : `${p.label}, ${done} of ${total} done`;
      bars.push({ id: p.id, label: p.label, color: p.color, icon: p.icon || '', done, total, fraction: total ? done / total : 0, words, said });
    }
    if (!bars.length) return null;
    const tally = tallyWords({ measure: 'parallel', phases: bars.map((b) => ({ id: b.id, work: { done: b.done, total: b.total } })) });
    const rule = ruleWords('parallel');
    const label = bars.length === 1 ? { of: bars[0].words, name: bars[0].label } : { of: 'Phases', name: tally || 'No work yet' };
    const said = [bars.map((b) => b.said).join('; '), bars.length > 1 ? tally : '', rule.replace(/\.$/, '')].filter(Boolean).join('. ');
    return { bars, label, close: { tally, rule }, said };
  }

  // The countdown chip at the end of the strip's track: { days, words } before the main phase ("35 days to Trip",
  // "1 day to Trip"), and "Trip starts today" on its first day (days 0). null once it is under way or over (the
  // sentence says "Trip · day 3 of 10"), and with no dated main phase or no day.
  function countdown(bands, today) {
    const list = Array.isArray(bands) ? bands.filter(Boolean) : [];
    const day = isDay(today) ? today : null;
    const main = list.find((b) => b.main && b.dated) || null;
    if (!day || !main) return null;
    if (day === main.start) return { days: 0, words: `${main.label} starts today` };
    if (day < main.start) {
      const n = daysBetween(day, main.start);
      return { days: n, words: `${n} ${n === 1 ? 'day' : 'days'} to ${main.label}` };
    }
    return null;
  }

  // A fact's day (`when`, YYYY-MM-DD; host.facts, plan-space-story-strip.md "The contract") in words against the
  // viewer's own today: "Today", "Tomorrow", the weekday within the week ahead ("Fri"), else the month and day
  // ("Oct 21"). Null when the day has passed or either is not a day. `locale` is the page's (undefined: the browser's).
  function whenWords(when, today, locale) {
    if (!isDay(when) || !isDay(today)) return null;
    const ahead = daysBetween(today, when);
    if (ahead < 0) return null;
    if (ahead === 0) return 'Today';
    if (ahead === 1) return 'Tomorrow';
    const at = new Date(parseDay(when));
    const shape = ahead < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' };
    try {
      return at.toLocaleDateString(locale, { ...shape, timeZone: 'UTC' });
    } catch {
      return at.toLocaleDateString('en', { ...shape, timeZone: 'UTC' });
    }
  }
  // The facts as a viewer reads them today: a fact with a `when` gets its day in words in front of its own ("Tomorrow ·
  // SJC → ONT") and is left out once that day has passed (or when it is not a day); a fact without one is as sent.
  // Pure: the strip's chips, a chip's menu and the phase sheet all read through it.
  function factsToday(facts, today, locale) {
    const out = [];
    for (const f of Array.isArray(facts) ? facts : []) {
      if (!f || typeof f !== 'object') continue;
      if (f.when === undefined || f.when === null) { out.push(f); continue; }
      const day = whenWords(f.when, today, locale);
      if (day) out.push({ ...f, text: `${day} · ${f.text}` });
    }
    return out;
  }

  return { COLORS, colorOf, isDay, addDays, daysBetween, dayOf, cleanPhases, cleanDates, problemOf, timelineOf, moveBoundary, setPhaseDate, addDatesFor, skipPhase, unskipPhase, coverMain, chipWords, spanWords, ruleWords, tallyWords, phaseTrack, phaseBars, countdown, whenWords, factsToday };
}));
