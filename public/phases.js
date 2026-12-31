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
  // `measure: 'parallel'` (the template's phaseMeasure): the phases are bars side by side, each with its own start and end
  // (plan-phase-pace.md, decision 4), so only a real day for each, an end not before its start and no dates on a skipped bar
  // are asked; bars may overlap, and the sequence's rules (one end only on the main and the last phase, each start after the
  // last) do not apply.
  function problemOf(phases, dates, { created, moved, held, measure } = {}) {
    const list = cleanPhases(phases);
    if (!dates || typeof dates !== 'object' || Array.isArray(dates)) return 'Phases must be a set of dates by phase id.';
    if (measure === 'parallel') return barProblemOf(list, dates, held);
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

  // problemOf under the parallel measure: each bar's own dates, checked one bar at a time.
  function barProblemOf(list, dates, held) {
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
      if (isDay(span.start) && isDay(span.end) && span.end < span.start) return `${phase.label} can't end before it starts, ${span.start}.`;
    }
    return null;
  }

  // Each side by side bar's own span (the parallel measure, plan-phase-pace.md decision 4), from the space's stored dates:
  // { <phase id>: { start, end } } with both days, or null for a bar without both (or skipped, or ending before it starts). No
  // contiguity and no fallback to the day the space was made: bars may overlap. Kept apart from timelineOf, so the modules
  // that draw bands keep drawing nothing under parallel.
  function barSpansOf(phases, dates) {
    const list = cleanPhases(phases);
    const clean = cleanDates(dates);
    const out = {};
    list.forEach((phase, i) => {
      const span = clean[phase.id];
      out[phase.id] = !skippedAt(list, clean, i) && span && span.start && span.end && span.end >= span.start ? { start: span.start, end: span.end } : null;
    });
    return out;
  }

  // --- pace: the work against the dates (plan-phase-pace.md, "How on pace is computed") -----------------------------------
  // paceOf(span, work, today): `span` { start, end } (a band, or a bar's span), `work` { done, total }, `today` a day. Null when
  // not judged: no start or no end (an open-ended phase), no work (total 0), no day, or before the start (unless all the work
  // is done). Else { state, days, left, words, said, tone }:
  //   done   every object done, at any time: "Done", tone neutral;
  //   late   past the end with work open: "Late: 4 left", tone danger, `days` the days past the end;
  //   on, behind, ahead   while it runs: the share of the work done set against the share of its days gone, said in whole days.
  //     On day k of D (k 1 on the first day) the expected share is (k - 0.5) / D (where the strip's today line is); the gap is
  //     (expected - done / total) * D, rounded. Within the slack, one day or a twentieth of D when that is more, it is "On pace"
  //     (days 0, tone ok); above it "Behind by N days" (warn); below it "Ahead by N days" (ok).
  // `left` is the work not done; `said` the words for a screen reader, mid-sentence ("behind by 3 days").
  const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
  function paceOf(span, work, today) {
    if (!span || !isDay(span.start) || !isDay(span.end) || span.end < span.start || !isDay(today)) return null;
    const total = work && Number.isFinite(Number(work.total)) && Number(work.total) > 0 ? Math.floor(Number(work.total)) : 0;
    if (!total) return null;
    const done = Math.min(total, Math.max(0, Math.floor(Number(work.done) || 0)));
    const left = total - done;
    const answer = (state, days, words, tone) => ({ state, days, left, words, said: words.charAt(0).toLowerCase() + words.slice(1).replace(':', ','), tone });
    if (!left) return answer('done', 0, 'Done', 'neutral');
    if (today < span.start) return null;
    if (today > span.end) return answer('late', daysBetween(span.end, today), `Late: ${left} left`, 'danger');
    const D = daysBetween(span.start, span.end) + 1;
    const k = daysBetween(span.start, today) + 1;
    const gap = Math.round(((k - 0.5) / D - done / total) * D);
    const slack = Math.max(1, D / 20);
    if (Math.abs(gap) <= slack) return answer('on', 0, 'On pace', 'ok');
    if (gap > 0) return answer('behind', gap, `Behind by ${plural(gap, 'day')}`, 'warn');
    return answer('ahead', -gap, `Ahead by ${plural(-gap, 'day')}`, 'ok');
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

  // The dates of the phases in `phases` only, in their order. A record keeps every date it was given; a phase that was removed, or
  // is hidden, is not shown, and no reader is told its dates.
  function shownDates(phases, dates) {
    const held = dates && typeof dates === 'object' ? dates : {};
    return Object.fromEntries((Array.isArray(phases) ? phases : []).filter((p) => p && Object.hasOwn(held, p.id)).map((p) => [p.id, held[p.id]]));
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

  // --- a space's own set of phases (documentation/plans/plan-space-phases.md) -------------------------------------------------

  // A new phase's id, from its name: lowercase letters, digits and dashes, at most 32, and never one of `taken` (every id the space
  // has, had, its template has or its work names), so a new phase never picks up another's dates or work.
  function newPhaseId(label, taken = []) {
    const used = new Set(taken);
    const base = String(label || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 32).replace(/-+$/, '') || 'phase';
    let id = base;
    while (used.has(id)) id = `${base.slice(0, 28).replace(/-+$/, '')}-${Math.random().toString(36).slice(2, 5).padEnd(3, '0')}`;
    return id;
  }

  // The dates a changed set can hold (a phase added, removed, moved, or another made the main one): a skip on the phase now first
  // is left out, and so is an end on a phase that is no longer the main or the last one (it runs to the next start); under the
  // parallel measure every bar keeps its end. The dates of a phase the set lacks stay as they are.
  function fitDates(phases, dates, { measure } = {}) {
    const list = cleanPhases(phases);
    const next = cleanDates(dates);
    list.forEach((p, i) => {
      if (!Object.hasOwn(next, p.id)) return;
      if (i === 0 && next[p.id].skipped) delete next[p.id];
      else if (measure !== 'parallel' && next[p.id].end && !ownEnd(list, i)) {
        if (next[p.id].start) next[p.id] = { start: next[p.id].start };
        else delete next[p.id];
      }
    });
    return next;
  }

  // Phase `id` moved to place `to` (from 0, held inside the list): { ok: true, phases, dates }, the list in its new order, each phase
  // with the colour it was drawn in, and the dates that go with it; or { ok: false, problem }, one sentence.
  // Side by side (`measure: 'parallel'`) the dates stay. Otherwise each phase keeps its length and the dated ones are laid end to end
  // again from the same first day, in the new order; one with no end that is not the last dated one any more has no length to keep, so it
  // loses its dates. When the dated phases keep their order (only an undated one moved among them) their dates stay. The first phase
  // always has a start, so an undated one moved to the first place takes one day when no day is free before the others.
  function movePhase(phases, dates, id, to, { created, measure } = {}) {
    const raw = (Array.isArray(phases) ? phases : []).filter((p) => cleanPhases([p]).length);
    const list = cleanPhases(raw);
    const from = list.findIndex((p) => p.id === id);
    if (from < 0) return { ok: false, problem: `There is no phase called "${id}".` };
    const at = Math.min(list.length - 1, Math.max(0, Math.trunc(Number(to)) || 0));
    const order = list.map((p, i) => i);
    order.splice(at, 0, order.splice(from, 1)[0]);
    const nextRaw = order.map((i) => ({ ...raw[i], color: list[i].color }));
    const nextList = order.map((i) => list[i]);
    let next = cleanDates(dates);
    if (measure !== 'parallel' && at !== from) {
      const bands = timelineOf(list, dates, { created });
      const datedBefore = bands.filter((b) => b.dated).map((b) => b.id);
      const datedNow = order.filter((i) => bands[i].dated).map((i) => list[i].id);
      const newFirst = nextList[0].id !== list[0].id;
      if (datedBefore.length && (newFirst || datedBefore.join() !== datedNow.join())) next = laidOut(nextList, next, bands, datedNow, dayOf(created));
    }
    next = fitDates(nextList, next, { measure });
    const problem = problemOf(nextList, next, { created, held: Object.keys(next).filter((k) => !list.some((p) => p.id === k)), measure });
    return problem ? { ok: false, problem } : { ok: true, phases: nextRaw, dates: next };
  }
  // movePhase's dates: `bands` the timeline before, `dated` the ids of the dated phases in their new order.
  function laidOut(list, dates, bands, dated, created) {
    const next = { ...dates };
    const byId = new Map(bands.map((b) => [b.id, b]));
    let day = bands.filter((b) => b.dated).map((b) => b.start).sort()[0];
    if (!byId.get(list[0].id).dated) {
      delete next[list[0].id];
      if (created && created >= day) { next[list[0].id] = { start: day }; day = addDays(day, 1); }
    }
    const last = dated[dated.length - 1];
    for (const id of dated) {
      const band = byId.get(id);
      if (!band.end && id !== last) {
        delete next[id];
        // The first phase has a start whatever happens, so it keeps one day.
        if (id === list[0].id) { next[id] = { start: day }; day = addDays(day, 1); }
        continue;
      }
      const end = band.end ? addDays(day, daysBetween(band.start, band.end)) : null;
      const hadEnd = Boolean(dates[id] && dates[id].end);
      next[id] = { start: day, ...(end && (hadEnd || id === last) && ownEnd(list, list.findIndex((p) => p.id === id)) ? { end } : {}) };
      if (end) day = addDays(end, 1);
    }
    return next;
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

  // --- which phase is now: the one rule (the strip, the phases sheet, Configuration, the SDK's bands and the server's) ---------
  // `bands` (timelineOf's) with `current` set as the measure says. `measured` is the server's phase states ({ measure, phases:
  // [{ id, done? }] }) or null. Under goals and progress each band gains `done` and the current one is the first, in order, that
  // is not done and not skipped: the dates do not say. Under dates (and before any state has arrived) the band `today` falls in is
  // current. Under parallel none is.
  function statedBands(bands, today, measured) {
    const list = Array.isArray(bands) ? bands.filter(Boolean) : [];
    const measure = measured && measured.measure;
    if (measure === 'parallel') return list.map((b) => ({ ...b, current: false }));
    const states = (measure === 'goals' || measure === 'progress') && Array.isArray(measured.phases) && measured.phases.length
      ? new Map(measured.phases.filter(Boolean).map((p) => [p.id, p])) : null;
    if (!states) return list.map((b) => ({ ...b, current: Boolean(b.current || holdsDay(b, today)) }));
    let taken = false;
    return list.map((b) => {
      const done = !b.skipped && Boolean(states.get(b.id) && states.get(b.id).done);
      const current = !taken && !done && !b.skipped;
      if (current) taken = true;
      return { ...b, done, current };
    });
  }
  const holdsDay = (b, day) => Boolean(b.dated && isDay(day) && day >= b.start && (!b.end || day <= b.end));
  // A stated band's state: 'current', 'past' or 'ahead' ('past' is done under a measure, over under the dates).
  function bandState(b, today) {
    if (b.current) return 'current';
    const past = typeof b.done === 'boolean' ? b.done : Boolean(b.dated && b.end && isDay(today) && today > b.end);
    return past ? 'past' : 'ahead';
  }

  // The chip's words for `today`: "Booking · day 2 of 3" in a band with an end, "Planning · 12 days to go" before the
  // next dated band, else the label (the open-ended band today is in, the last band once everything has passed, the
  // first phase when nothing is dated). '' with no phases. With `measured` (statedBands), or bands already stated under goals or
  // progress (`done` on them), the measure's current phase is the one named (its day only when today is in its dates), and with
  // every phase done it is "<the main phase, else the last> finished".
  function chipWords(bands, today, measured) {
    const given = Array.isArray(bands) ? bands.filter(Boolean) : [];
    const list = measured ? statedBands(given, today, measured) : given;
    if (!list.length) return '';
    const day = isDay(today) ? today : null;
    const ruled = list.some((b) => typeof b.done === 'boolean');
    const current = ruled ? list.find((b) => b.current) : day ? list.find((b) => b.current || holdsDay(b, day)) : null;
    if (current) {
      if (current.end && holdsDay(current, day)) return `${current.label} · day ${daysBetween(current.start, day) + 1} of ${daysBetween(current.start, current.end) + 1}`;
      return current.label;
    }
    if (ruled) {
      const counted = list.filter((b) => !b.skipped);
      const last = counted.find((b) => b.main) || counted[counted.length - 1];
      return last ? `${last.label} finished` : '';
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
  //   [{ id, done?, current?, work?: { done, total } }] }) under any measure but parallel (no track, see below), else null. Under goals and
  //   progress a phase is done or now as the measure says, and the dates only place the segments and the line; under dates the dates say,
  //   and the states give only the work (each phase with work has `work`, under every measure: plan-phase-pace.md).
  //   A segment's `pace` is paceOf's answer for its phase (its band and its work, with `today`), null when not judged; in the phase now
  //   `fill` is the work's share (null without work: the fill runs to the line, as time) and `progress` stays where today is.
  //   A phase with no dates is a segment of its own ("no dates"), so "Phase N of M" is its place in the template's list.
  // Answers null with no phases, else:
  //   { total: M, label: { of, name, color }, segments: [{ id, kind: 'phase' | 'gap' | 'off', state: 'past' | 'current' | 'ahead',
  //     color, icon, days, names: [longest first], dates: [longest first], progress: 0 to 1 | null, fill: 0 to 1 | null, pace, tip }],
  //     close: { tally, pace, rule, next }  (`pace` the label phase's, or null; its words are said after the count),
  //     next: { label, days, main } | null, said }
  //   `rule` is ruleWords' line for the measure (`measured.measure`; none given is the dates), said beside the tally and in `said`.
  // The label by where today is: in a phase "Phase 2 of 3"; before the first or in a gap "Up next, phase 2 of 3" (the next
  // phase's name); after the last "Phase 3 of 3, done" ("Phase 3 of 3, late" while its work is open). A phase with no end runs two weeks past today in the segments.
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
  // How many objects still name a phase skipped on purpose, in one sentence for the sheet ("2 tasks name a skipped phase."), so that
  // work is not lost silently (plan-phase-pace.md, small choice 6). `n` is the server's `skippedWork`; `words` { object, objects } the
  // space's own words for an object (themed). '' when there is none.
  function skippedWorkWords(n, words) {
    const count = Math.floor(Number(n));
    if (!(count > 0)) return '';
    const one = (words && words.object) || 'object';
    const many = (words && words.objects) || `${one}s`;
    return `${count} ${count === 1 ? one : many} ${count === 1 ? 'names' : 'name'} a skipped phase.`;
  }
  // What the measure counts, in words, outside the track ('' when it counts nothing): `measured` is the server's phase states
  // ({ measure, phases }, each phase with work carrying `work: { done, total }` under every measure). Phases in order: the work in
  // the phase now ("3 of 5 done": the measure's current phase, or under dates the one `current` names, the band today is in),
  // else under goals and progress the phases done ("1 of 3 phases done"), under dates ''. parallel: all the work across the bars
  // ("12 of 30 done"), '' while no bar has any. A skipped phase counts nowhere.
  function tallyWords(measured, current) {
    if (!measured || !Array.isArray(measured.phases) || !measured.phases.length) return '';
    const counted = measured.phases.filter((p) => p && !p.skipped);
    if (measured.measure === 'parallel') {
      let done = 0;
      let total = 0;
      for (const p of counted) if (p.work && p.work.total > 0) { done += p.work.done; total += p.work.total; }
      return total > 0 ? `${done} of ${total} done` : '';
    }
    const ruled = measured.measure === 'goals' || measured.measure === 'progress';
    const here = counted.find((p) => (ruled ? p.current : p.id === current)) || null;
    if (here && here.work && here.work.total > 0) return `${here.work.done} of ${here.work.total} done`;
    return ruled ? `${counted.filter((p) => p.done).length} of ${counted.length} phases done` : '';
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
    const states0 = measured && Array.isArray(measured.phases) && measured.phases.length ? new Map(measured.phases.filter(Boolean).map((p) => [p.id, p])) : null;
    // Under goals and progress the measure says which phase is done and which is now; under dates the dates do, and the states
    // only carry the work (plan-phase-pace.md, decision 2).
    const byId = states0 && (measured.measure === 'goals' || measured.measure === 'progress') ? states0 : null;
    const workOf = (b) => { const m = states0 && states0.get(b.id); return m && m.work && m.work.total > 0 ? m.work : null; };
    const holds = (b) => holdsDay(b, day);
    const states = statedBands(list, day, measured).map((b) => bandState(b, day));
    const segments = [];
    list.forEach((b, i) => {
      const state = states[i];
      const now = state === 'current';
      const names = now ? [`${b.label}, now`, b.label] : [b.label];
      if (!b.dated) {
        segments.push({ id: b.id, kind: 'off', state, color: b.color, icon: (icons && icons[b.id]) || '', days: 0, names, dates: [state === 'past' ? 'No dates, done' : 'No dates'], progress: null, fill: null, pace: null, tip: `${b.label}, no dates${now ? ', now' : ''}` });
        return;
      }
      const stop = b.end || addDays(day && day > b.start ? day : b.start, OPEN_DAYS_PAST_TODAY);
      const days = daysBetween(b.start, stop) + 1;
      const span = b.end ? spanWords(b.start, b.end) : `from ${monthDay(b.start)}`;
      const inside = holds(b) && day;
      const k = inside ? daysBetween(b.start, day) + 1 : 0;
      // `progress` is where today is (the thin line); `fill` the work's share in the phase now when it has work (else null: the
      // fill runs to the line, as time), never both (small choice 3). `pace` is paceOf's answer, or null when not judged.
      const work = workOf(b);
      const pace = work ? paceOf(b, work, day) : null;
      // A past phase says "done" unless its work is not: under the dates one that is over with work open is late, and says only
      // that ("late, 3 left"), never "done, late" in one sentence (issue 1635).
      const over = state === 'past' && !(pace && pace.state === 'late');
      const dates = over ? [`${span}, done`, span] : now && inside ? [`${span} · day ${k}${b.end ? ` of ${daysBetween(b.start, b.end) + 1}` : ''}`, span] : [span];
      segments.push({ id: b.id, kind: 'phase', state, color: b.color, icon: (icons && icons[b.id]) || '', days, names, dates, progress: inside ? (k - 0.5) / days : null, fill: now && work ? work.done / work.total : null, pace, tip: `${b.label}, ${dates[0]}${now ? ', now' : ''}${pace && !(over && pace.state === 'done') ? `, ${pace.said}` : ''}` });
      // The days no phase covers (the main phase ends before the next dated phase starts): an empty slice.
      const after = b.end ? list.find((c, j) => j > i && c.dated) : null;
      if (after && after.start > addDays(b.end, 1)) {
        const gap = daysBetween(b.end, after.start) - 1;
        const here = day && day > b.end && day < after.start;
        segments.push({ id: `${b.id}-gap`, kind: 'gap', state: 'ahead', color: '', icon: '', days: gap, names: [], dates: [], progress: here ? (daysBetween(b.end, day) - 0.5) / gap : null, fill: null, pace: null, tip: '' });
      }
    });
    const at = states.indexOf('current');
    const upNext = day ? list.findIndex((b) => b.dated && b.start > day) : -1;
    const dated = list.map((b, i) => (b.dated ? i : -1)).filter((i) => i >= 0);
    let label;
    if (at >= 0) label = { of: `Phase ${at + 1} of ${M}`, at };
    else if (!byId && upNext >= 0) label = { of: `Up next, phase ${upNext + 1} of ${M}`, at: upNext };
    else if (byId || (day && dated.length)) {
      // After the last phase: "done", unless its work is not (the segment says "late, 3 left"; the label says "late", and the
      // pace beside it says what is left, issue 1740).
      const last = dated.length && !byId ? dated[dated.length - 1] : M - 1;
      const lastSegment = segments.find((g) => g.id === list[last].id);
      const late = Boolean(lastSegment && lastSegment.pace && lastSegment.pace.state === 'late');
      label = { of: `Phase ${last + 1} of ${M}, ${late ? 'late' : 'done'}`, at: last };
    }
    else label = { of: `Phase 1 of ${M}`, at: 0 };
    label.name = list[label.at].label;
    label.color = list[label.at].color;
    // What the measure counts, outside the track: the work done in the phase now, else the phases done.
    const tally = states0 ? tallyWords(measured, at >= 0 ? list[at].id : null) : '';
    // The label phase's pace (paceOf's answer, or null), said after the count.
    const labelSegment = segments.find((g) => g.id === list[label.at].id);
    const pace = (labelSegment && labelSegment.pace) || null;
    const nextBand = upNext >= 0 ? list[upNext] : null;
    const next = nextBand ? { label: nextBand.label, days: daysBetween(day, nextBand.start), main: Boolean(nextBand.main) } : null;
    const nextWords = next ? `${next.label} ${inDays(next.days)}` : finishedWord(list, day);
    const rule = ruleWords(measured && measured.measure, words);
    const said = [`${label.of}, ${label.name}`, tally, pace ? pace.words : '', rule.replace(/\.$/, ''), nextWords].filter(Boolean).join('. ');
    return { total: M, label, segments, close: { tally, pace, rule, next: nextWords }, next, said };
  }

  // --- the side by side bars (plan-progress-tracks.md, "The strip, wider than a phone" and "The phone", step 3) -------------------
  // Under the parallel measure the strip draws one short bar per phase instead of the track: its icon, its name, the bar in the
  // phase's colour, and its words. `measured` is the server's phase states ({ measure: 'parallel', phases: [{ id, label, icon?, color,
  // done, work: { done, total }, skipped? }] }); `phases` (optional) the template's list, which gives the order, the names, the colours
  // and the icons when the page holds it (else the states' own); `dates` (optional) the space's stored dates, which give each bar its
  // own span (barSpansOf), and `today` (a day) where today is, for the pace (plan-phase-pace.md). A skipped phase is not drawn (it has
  // no work). The words, here once so the server checks and the page read the same: the pace's words when the bar is judged and not
  // all done ("Behind by 3 days", "On pace", "Late: 4 left"), else "4 of 9"; "done" for a bar whose work is all done; "No work yet" for
  // a bar nothing names, drawn empty and never done.
  // Answers null unless the measure is parallel, or with no bar to draw, else:
  //   { bars: [{ id, label, color, icon, done, total, fraction: 0 to 1, count, words, said, start, end, today: 0 to 1 | null, pace }],
  //     label: { of, name }  what the strip's label says: "Phases" over all the work ("12 of 30 done", or "No work yet"); with one bar
  //                          (the single indicator), its words over its name, as "Phase 2 of 3" sits over a phase's name
  //     close: { tally, pace, rule }  tallyWords' count of all the work; the worst bar (worstOf: { state, words, tone, id } or null);
  //                          ruleWords' line ("Fills as work is done.")
  //     said }               the sentence a screen reader hears: each bar with its words, then the count, the worst bar and the rule.
  // A bar's `count` is "4 of 9" ("done", "No work yet"); `start` and `end` its span (null without one); `today` where today falls in it
  // ((k - 0.5) / D on day k of D, as the track's line), null without a span or outside it; `pace` paceOf's answer or null. Its `said` is
  // its own: "Design, 4 of 9 done", "Design, 4 of 9 done, behind by 3 days", "Design, all 9 done", "Design, no work yet".
  function phaseBars(measured, { phases, dates, today } = {}) {
    if (!measured || measured.measure !== 'parallel') return null;
    const states = Array.isArray(measured.phases) ? measured.phases.filter((p) => p && typeof p.id === 'string') : [];
    const byId = new Map(states.map((p) => [p.id, p]));
    const list = cleanPhases(Array.isArray(phases) && phases.length ? phases : states);
    const spans = barSpansOf(list, dates);
    const day = isDay(today) ? today : null;
    const whole = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    const bars = [];
    for (const p of list) {
      const s = byId.get(p.id);
      if (s && s.skipped) continue;
      const total = whole(s && s.work && s.work.total);
      const done = Math.min(whole(s && s.work && s.work.done), total);
      const all = total > 0 && done === total;
      const span = spans[p.id] || null;
      const pace = span ? paceOf(span, { done, total }, day) : null;
      const count = total === 0 ? 'No work yet' : all ? 'done' : `${done} of ${total}`;
      const words = pace && pace.state !== 'done' ? pace.words : count;
      const base = total === 0 ? `${p.label}, no work yet` : all ? `${p.label}, all ${total} done` : `${p.label}, ${done} of ${total} done`;
      const said = pace && pace.state !== 'done' ? `${base}, ${pace.said}` : base;
      const inside = span && day && day >= span.start && day <= span.end;
      const at = inside ? (daysBetween(span.start, day) + 0.5) / (daysBetween(span.start, span.end) + 1) : null;
      bars.push({ id: p.id, label: p.label, color: p.color, icon: p.icon || '', done, total, fraction: total ? done / total : 0, count, words, said, start: span ? span.start : null, end: span ? span.end : null, today: at, pace });
    }
    if (!bars.length) return null;
    const tally = tallyWords({ measure: 'parallel', phases: bars.map((b) => ({ id: b.id, work: { done: b.done, total: b.total } })) });
    const rule = ruleWords('parallel');
    const pace = worstOf(bars);
    const label = bars.length === 1 ? { of: bars[0].words, name: bars[0].label } : { of: 'Phases', name: tally || 'No work yet' };
    const said = [bars.map((b) => b.said).join('; '), bars.length > 1 ? tally : '', bars.length > 1 && pace ? pace.words : '', rule.replace(/\.$/, '')].filter(Boolean).join('. ');
    return { bars, label, close: { tally, pace, rule }, said };
  }
  // The worst of the bars' paces, for the strip's closing words (plan-phase-pace.md, small choice 5): the one furthest behind
  // ("Chemistry behind by 3 days"), two or more behind "2 behind"; else late ("Chemistry late, 4 left", "2 late"); else, with any
  // bar judged and running, "On pace". Null when no bar is judged or every judged bar is done. { state, words, tone, id } (`id` the
  // bar named, null for a count).
  function worstOf(bars) {
    const judged = bars.filter((b) => b.pace && b.pace.state !== 'done');
    const pick = (state, word) => {
      const these = judged.filter((b) => b.pace.state === state);
      if (!these.length) return null;
      if (these.length > 1) return { state, words: `${these.length} ${word}`, tone: these[0].pace.tone, id: null };
      return { state, words: `${these[0].label} ${these[0].pace.said}`, tone: these[0].pace.tone, id: these[0].id };
    };
    if (!judged.length) return null;
    return pick('behind', 'behind') || pick('late', 'late') || { state: 'on', words: 'On pace', tone: 'ok', id: null };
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

  return { COLORS, colorOf, isDay, addDays, daysBetween, dayOf, cleanPhases, cleanDates, shownDates, problemOf, timelineOf, moveBoundary, setPhaseDate, addDatesFor, skipPhase, unskipPhase, newPhaseId, fitDates, movePhase, coverMain, chipWords, spanWords, ruleWords, tallyWords, skippedWorkWords, paceOf, barSpansOf, statedBands, bandState, phaseTrack, phaseBars, countdown, whenWords, factsToday };
}));
