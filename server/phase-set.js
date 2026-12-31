'use strict';

// One set of phases and its measure, { measure, phases: [{ id, label, main?, icon?, color? }] }: the one rule for a template's
// (server/templates.js) and for a space's own (server/store.js `phaseSet`; documentation/plans/plan-space-phases.md). The dates
// that go with a set are public/phases.js's; what a phase's work counts is server/phase-measure.js's.

const phaseRule = require('../public/phases.js');
const { isSolidIcon } = require('./fa-solid');
const { plainText } = require('./plain-text');

const MAX_PHASES = 12;
const MAX_LABEL = 40;
// How many phases that left a space's set it remembers by name (`phasesGone`), the newest first.
const MAX_GONE = 50;
const ID_RE = /^[a-z][a-z0-9-]{0,31}$/;
const PHASE_KEYS = ['id', 'label', 'main', 'icon', 'color'];
// A phase's own colour, '#rrggbb' (decision 32): kept lowercased. A template may leave it out (the pages give it its default) and a
// malformed one there is dropped; a space's own set is refused with one.
const COLOR_RE = /^#[0-9a-f]{6}$/i;
// `parallel`: the phases read side by side, each its own bar filled by its work (plan-progress-tracks.md); `main` is kept but ignored under it.
const PHASE_MEASURES = ['dates', 'goals', 'progress', 'parallel'];

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const shown = (key) => String(key).slice(0, 40);

// What is wrong with a list of phases, each thing once as { template, space }: the sentence a template's editor or file check
// reads (by place in the file) and the one Set up shows (by place in the list, from 1). [] when it is good.
// `drawable(icon)`: whether an icon can be drawn. `colors`: whether a colour that is not '#rrggbb' is wrong too.
function phaseProblems(phases, { drawable = isSolidIcon, colors = false } = {}) {
  if (!Array.isArray(phases) || phases.length > MAX_PHASES) return [{ template: `"phases" must be a list of at most ${MAX_PHASES} phases.`, space: `Send at most ${MAX_PHASES} phases, as a list.` }];
  const out = [];
  const seen = new Set();
  let main = false;
  phases.forEach((phase, i) => {
    const say = (template, space) => out.push({ template, space });
    const at = `Phase ${i + 1}`;
    if (!isObject(phase)) { say(`phases[${i}] must be an object with an id and a label.`, `${at} must have an id and a label.`); return; }
    for (const key of Object.keys(phase)) if (!PHASE_KEYS.includes(key)) say(`phases[${i}]: "${shown(key)}" is not a phase field; a phase takes id, label, main, icon and color.`, `${at}: "${shown(key)}" is not a phase field.`);
    if (typeof phase.id !== 'string' || !ID_RE.test(phase.id)) say(`phases[${i}]: an id is lowercase letters, digits and dashes, starting with a letter.`, `${at} needs an id of at most 32 lowercase letters, digits and dashes, starting with a letter.`);
    else if (seen.has(phase.id)) say(`phases: "${phase.id}" is listed twice.`, `The phase id "${phase.id}" is listed twice.`);
    else seen.add(phase.id);
    if (!plainText(phase.label, MAX_LABEL)) say(`phases[${i}]: a label is plain text of 1 to ${MAX_LABEL} characters.`, `${at} needs a name of 1 to ${MAX_LABEL} plain characters.`);
    if (phase.icon !== undefined && !drawable(phase.icon)) say(`phases[${i}]: icon "${shown(phase.icon)}" is not a Font Awesome Free solid icon.`, `${at}: there is no icon called "${shown(phase.icon)}".`);
    if (colors && phase.color !== undefined && (typeof phase.color !== 'string' || !COLOR_RE.test(phase.color))) say(`phases[${i}]: a color is #rrggbb.`, `${at}: pick a colour, such as #00796b.`);
    if (phase.main !== undefined && phase.main !== true) say(`phases[${i}]: "main" is true or left out.`, `${at}: "main" is true or left out.`);
    else if (phase.main === true) {
      if (main) say('phases: only one phase can be the main one.', 'Only one phase can be the main one.');
      main = true;
    }
  });
  return out;
}

// A list of phases with nothing wrong, as it is stored.
function cleanPhases(phases) {
  if (!Array.isArray(phases)) return [];
  return phases.map((phase) => ({ id: phase.id, label: String(phase.label).trim(), ...(phase.main === true ? { main: true } : {}), ...(phase.icon ? { icon: phase.icon } : {}), ...(typeof phase.color === 'string' && COLOR_RE.test(phase.color) ? { color: phase.color.toLowerCase() } : {}) }));
}

// The same phases with the colour each is drawn in written on it: a phase with none takes the colour of its place, which would
// change when it is moved.
const drawnPhases = (phases) => phases.map((p, i) => ({ ...p, color: phaseRule.colorOf(p, i) }));

// Why a space's own set, as sent, is refused: one sentence, or null.
function setProblem(raw) {
  if (!isObject(raw) || Object.keys(raw).some((k) => k !== 'measure' && k !== 'phases')) return 'A set of phases is { measure, phases }, or null for the template\'s.';
  if (!PHASE_MEASURES.includes(raw.measure)) return `Phases are measured by one of ${PHASE_MEASURES.join(', ')}.`;
  const wrong = phaseProblems(raw.phases, { colors: true });
  return wrong.length ? wrong[0].space : null;
}

// A sent set with nothing wrong, as a space stores it. `before`: the phases in force until now; a phase sent with no colour keeps the
// one it is drawn in there, and a new one takes the colour of its place.
function cleanSet(raw, before = []) {
  const had = new Map(drawnPhases(before).map((p) => [p.id, p.color]));
  return { measure: raw.measure, phases: drawnPhases(cleanPhases(raw.phases).map((p) => (p.color || !had.has(p.id) ? p : { ...p, color: had.get(p.id) }))) };
}

// A stored set, read leniently (a restored copy, a hand-edited file): what is not a phase is left out, and a second main phase or a
// malformed icon or colour is dropped. Null when it is not a set at all: the space then follows its template.
function readSet(raw) {
  if (!isObject(raw) || !Array.isArray(raw.phases)) return null;
  const seen = new Set();
  let main = false;
  const phases = [];
  for (const p of raw.phases) {
    if (phases.length >= MAX_PHASES) break;
    if (!isObject(p) || typeof p.id !== 'string' || !ID_RE.test(p.id) || seen.has(p.id) || !plainText(p.label, MAX_LABEL)) continue;
    seen.add(p.id);
    phases.push({ id: p.id, label: p.label, ...(p.main === true && !main ? { main: true } : {}), ...(typeof p.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(p.icon) ? { icon: p.icon } : {}), color: p.color });
    if (p.main === true) main = true;
  }
  return { measure: PHASE_MEASURES.includes(raw.measure) ? raw.measure : 'dates', phases: drawnPhases(cleanPhases(phases)) };
}

// The remembered phases, [{ id, label }], as stored: each id once, at most MAX_GONE.
function readGone(raw) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (out.length >= MAX_GONE) break;
    if (isObject(p) && typeof p.id === 'string' && ID_RE.test(p.id) && plainText(p.label, MAX_LABEL) && !out.some((g) => g.id === p.id)) out.push({ id: p.id, label: p.label.trim() });
  }
  return out;
}

// Whether two sets are the same to everyone: ids, names, order, main, icons, drawn colours and the measure.
function sameSet(a, b) {
  const flat = (s) => JSON.stringify([s.measure, drawnPhases(s.phases).map((p) => [p.id, p.label, p.main === true, p.icon || '', p.color])]);
  return flat(a) === flat(b);
}

module.exports = { MAX_PHASES, MAX_GONE, PHASE_MEASURES, phaseProblems, cleanPhases, drawnPhases, setProblem, cleanSet, readSet, readGone, sameSet };
