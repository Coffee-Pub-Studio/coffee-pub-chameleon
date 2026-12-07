// How a space's phases are measured (documentation/plans/plan-templates-redesign.md, "Phases and their measure", decisions 37 and 38).
//
// A template's `phaseMeasure` says what a phase is measured by:
//   dates    -- the dates on the space's timeline (public/phases.js). No Done switch, no counts.
//   progress -- the Done switch the owner or a moderator flips per phase (`space.phaseDone`, { <phase id>: true }).
//   goals    -- every object that names the phase (a goal, a planner entry, a task: the `phase` of its refs summary, with a
//               `done` beside it) is done; a phase nothing names uses the same switch.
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

// What the work says, { <phase id>: { done, total } } (an object with no prototype; read it with Object.hasOwn), from object summaries (server/index.js objectSummary): only an
// object that names one of `phases` and says done or not done counts (a goal, a task; a note with no done is not work to finish).
function tallyOf(phases, summaries) {
  const known = new Set((Array.isArray(phases) ? phases : []).map((p) => p.id));
  const out = Object.create(null); // no prototype: a phase called `constructor` or `toString` must not land on Object's own members
  for (const s of Array.isArray(summaries) ? summaries : []) {
    if (!s || typeof s.phase !== 'string' || !known.has(s.phase) || typeof s.done !== 'boolean') continue;
    const t = out[s.phase] || (out[s.phase] = { done: 0, total: 0 });
    t.total += 1;
    if (s.done) t.done += 1;
  }
  return out;
}

// The template's phases ([{ id, label, main?, icon? }]) with their state under `measure`:
//   dates: the phases as they are. progress: each gains `done`. goals: each gains `done`, and `goals: { done, total }`
//   while work names it (it is done when all of it is). Under progress and goals the first phase not done and not skipped
//   also carries `current: true`. parallel: each gains `done` and `work: { done, total }` (a bar nothing names is { 0, 0 } and
//   not done; a bar is done when total > 0 and done === total) and none is current. `switches` is the space's { <id>: true };
//   `tally` is tallyOf's answer (goals and parallel); `skipped` the ids of the phases skipped on purpose (skippedOf): each
//   carries `skipped: true`, is never done or current and counts no work, so the measure goes on to the next phase.
function statesOf(phases, measure, switches, tally, skipped) {
  const list = Array.isArray(phases) ? phases : [];
  const skips = new Set(Array.isArray(skipped) ? skipped : []);
  if (measure === 'parallel') {
    return list.map((p) => {
      if (skips.has(p.id)) return { ...p, skipped: true, done: false };
      const counted = tally && Object.hasOwn(tally, p.id) ? tally[p.id] : null;
      const work = counted && counted.total > 0 ? { done: counted.done, total: counted.total } : { done: 0, total: 0 };
      return { ...p, done: work.total > 0 && work.done === work.total, work };
    });
  }
  if (measure !== 'progress' && measure !== 'goals') return list.map((p) => ({ ...p, ...(skips.has(p.id) ? { skipped: true } : {}) }));
  const on = cleanDone(switches);
  let current = false;
  return list.map((p) => {
    if (skips.has(p.id)) return { ...p, skipped: true, done: false };
    const counted = measure === 'goals' && tally && Object.hasOwn(tally, p.id) ? tally[p.id] : null;
    const t = counted && counted.total > 0 ? counted : null;
    const done = t ? t.done === t.total : Object.hasOwn(on, p.id) && on[p.id] === true;
    const out = { ...p, done, ...(t ? { goals: { done: t.done, total: t.total } } : {}) };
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

module.exports = { cleanDone, tallyOf, statesOf, skippedOf, PHASE_ID };
