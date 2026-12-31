// How a space's phases are measured (documentation/plans/plan-templates-redesign.md, "Phases and their measure", decisions 37 and 38).
//
// The measure of the set a space reads (its own `phaseSet.measure`, else its template's `phaseMeasure`) says what a phase is measured by:
//   dates    -- the dates on the space's timeline (public/phases.js). No Done switch, no counts.
//   progress -- the Done switch the owner or a moderator flips per phase (`space.phaseDone`, { <phase id>: true }).
//   goals    -- every object that names the phase (a goal, a planner entry, a task: the `phase` of its refs summary, with a
//               `done` beside it) is done; a phase nothing names uses the same switch.
// That work is counted under every measure (`work: { done, total }`), so a phase with dates and work shows its pace.
//   parallel -- the phases read side by side, each its own bar filling as its work is done (plan-progress-tracks.md): the same
//               count as goals, but a phase is a bar of `work: { done, total }`, never the current one, and no Done switch.
// For progress and goals the first phase that is not done is the current one.
//
// Pure: no store, no module data. server/index.js reads the entries and the switches and calls these.
'use strict';

const PHASE_ID = /^[a-z][a-z0-9-]*$/;
const MAX_SWITCHES = 50; // stale ids are kept (the phase dates rule), so more than the 12 a template has, but not without end

// The switches as stored, cleaned: { <phase id>: true }. Anything else is dropped.
function cleanDone(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw)) {
    if (v === true && PHASE_ID.test(id) && Object.keys(out).length < MAX_SWITCHES) out[id] = true;
  }
  return out;
}

// What the work says for every phase id it names, { <phase id>: { done, total } } (an object with no prototype; read it with
// Object.hasOwn), from object summaries (server/index.js objectSummary): only an object that names a phase and says done or not done
// counts (a goal, a task; a note with no done is not work to finish). Phases a space no longer has are in it too, for Set up's counts.
function tallyAll(summaries) {
  const out = Object.create(null); // no prototype: a phase called `constructor` or `toString` must not land on Object's own members
  for (const s of Array.isArray(summaries) ? summaries : []) {
    if (!s || typeof s.phase !== 'string' || typeof s.done !== 'boolean') continue;
    const t = out[s.phase] || (out[s.phase] = { done: 0, total: 0 });
    t.total += 1;
    if (s.done) t.done += 1;
  }
  return out;
}

// The same, only for `phases`: the work of a phase that is gone counts toward none.
function tallyOf(phases, summaries) {
  const all = tallyAll(summaries);
  const out = Object.create(null);
  for (const p of Array.isArray(phases) ? phases : []) if (Object.hasOwn(all, p.id)) out[p.id] = all[p.id];
  return out;
}

// The template's phases ([{ id, label, main?, icon? }]) with their state under `measure`. Under every measure a phase that work
// names carries `work: { done, total }` (plan-phase-pace.md, decision 2: the page reads its pace from it with public/phases.js
// paceOf; the server sends counts, never pace):
//   dates: the phases as they are, with `work`. progress: each gains `done` (the switch). goals: each gains `done`: it is done when
//   all of its work is, and a phase no work names uses the switch. Under progress and goals the first phase not done and not
//   skipped also carries `current: true`. parallel: each gains `done` and `work` (a bar nothing names is { 0, 0 } and not done; a
//   bar is done when total > 0 and done === total) and none is current. `switches` is the space's { <id>: true }; `tally` is
//   tallyOf's answer (null: nothing counted); `skipped` the ids of the phases skipped on purpose (skippedOf): each carries
//   `skipped: true`, is never done or current and counts no work, so the measure goes on to the next phase.
function statesOf(phases, measure, switches, tally, skipped) {
  const list = Array.isArray(phases) ? phases : [];
  const skips = new Set(Array.isArray(skipped) ? skipped : []);
  const workOf = (id) => {
    const counted = tally && Object.hasOwn(tally, id) ? tally[id] : null;
    return counted && counted.total > 0 ? { done: counted.done, total: counted.total } : null;
  };
  if (measure === 'parallel') {
    return list.map((p) => {
      if (skips.has(p.id)) return { ...p, skipped: true, done: false };
      const work = workOf(p.id) || { done: 0, total: 0 };
      return { ...p, done: work.total > 0 && work.done === work.total, work };
    });
  }
  if (measure !== 'progress' && measure !== 'goals') {
    return list.map((p) => {
      if (skips.has(p.id)) return { ...p, skipped: true };
      const work = workOf(p.id);
      return { ...p, ...(work ? { work } : {}) };
    });
  }
  const on = cleanDone(switches);
  let current = false;
  return list.map((p) => {
    if (skips.has(p.id)) return { ...p, skipped: true, done: false };
    const work = workOf(p.id);
    const done = measure === 'goals' && work ? work.done === work.total : Object.hasOwn(on, p.id) && on[p.id] === true;
    const out = { ...p, done, ...(work ? { work } : {}) };
    if (!done && !current) { out.current = true; current = true; }
    return out;
  });
}

// The ids of the phases a space skipped on purpose, from its stored dates ({ <id>: { skipped: true } }, public/phases.js).
// The first phase is never skipped.
function skippedOf(phases, dates) {
  const list = Array.isArray(phases) ? phases : [];
  const held = dates && typeof dates === 'object' && !Array.isArray(dates) ? dates : {};
  return list.filter((p, i) => i > 0 && Object.hasOwn(held, p.id) && held[p.id] && held[p.id].skipped === true).map((p) => p.id);
}

// How many objects still name a phase skipped on purpose (from tallyOf's answer and skippedOf's ids), so the sheet can say work is
// not lost silently (plan-phase-pace.md, small choice 6). Counts objects, every one that names a skipped phase, done or not.
function skippedWorkOf(tally, skipped) {
  let n = 0;
  for (const id of Array.isArray(skipped) ? skipped : []) if (tally && Object.hasOwn(tally, id)) n += tally[id].total;
  return n;
}

module.exports = { cleanDone, tallyAll, tallyOf, statesOf, skippedOf, skippedWorkOf, PHASE_ID };
