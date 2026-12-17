// A template's typed inputs (plan-ai-integration.md, "The prompt registry"), checked before anything is rendered. A wrong
// input is a server error (InputError, a plain Error with status 500), never a prompt: the routes refuse a person's bad
// question themselves, with a sentence, before an input is made.
'use strict';

const { KINDS } = require('../object-format');

const MIN_QUESTION = 3;
const MAX_QUESTION = 1000;
const MAX_MATERIAL = 12;
const MAX_TURNS = 6;
// Words a module attached to the question (host.chat.attach): their own part, as long as an attached object's text, and the
// label that names where they came from (plan-ai-pictures.md, decision 10).
const MAX_ATTACHED = 8000;
const MAX_ATTACHED_LABEL = 60;
// Pasted text read for bookings (extract@1, plan-assistant-reboot.md): the ask's question limit does not apply to it.
const MAX_PASTED = 30000;
// The trip's fields an extraction is told (each optional but the name), and the repair's limits.
const TRIP_KEYS = ['name', 'first', 'last', 'timeZone', 'currency'];
const MAX_REPAIR_ANSWER = 20000;
const MAX_REPAIR_PROBLEMS = 20;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// The template's words a prompt uses (server/words.js's, for this environment).
const WORD_KEYS = ['object', 'objects', 'space'];
// Today's brief (brief@1): its parts, the rows each list may hold and the longest text a row's field may be.
const BRIEF_KEYS = ['next', 'needs', 'on', 'changed', 'counts'];
const MAX_BRIEF_ROWS = 15;
const BRIEF_TEXT = 300;

class InputError extends Error {
  constructor(message) {
    super(`prompt input: ${message}`);
    this.status = 500;
  }
}

const isText = (v) => typeof v === 'string';
const optionalText = (v) => v === undefined || typeof v === 'string';

// The question as a person typed it: line breaks kept, other control characters taken out, trimmed. Not cut: a question
// over MAX_QUESTION is refused at the route (ai-22).
const cleanQuestion = (q) => String(q == null ? '' : q).replace(/\r\n?/g, '\n').replace(/(?![\n\t])\p{Cc}/gu, '').trim();

// Attached words as a person's page may send them: line breaks kept, every other control character, the line and paragraph
// separators and the characters that turn text around (direction marks, embeddings, overrides, isolates) taken out. Plain
// text only: nothing here reads HTML, and the page draws it with textContent.
const DIRECTION = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
const cleanAttachedText = (t) => String(t == null ? '' : t).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/(?![\n\t])\p{Cc}/gu, '').replace(DIRECTION, '').trim();
// The label: one short line, cleaned the same way, cut at MAX_ATTACHED_LABEL.
const cleanAttachedLabel = (t) => [...cleanAttachedText(t).replace(/\s+/g, ' ')].slice(0, MAX_ATTACHED_LABEL).join('').trim();

const CHECKS = {
  question(v) {
    if (!isText(v)) throw new InputError('question must be a string');
    const n = [...v].length;
    if (n < MIN_QUESTION || n > MAX_QUESTION) throw new InputError(`question must be ${MIN_QUESTION} to ${MAX_QUESTION} characters`);
  },
  material(v) {
    if (!Array.isArray(v) || v.length > MAX_MATERIAL) throw new InputError(`material must be a list of up to ${MAX_MATERIAL}`);
    for (const m of v) {
      if (!m || typeof m !== 'object' || !Number.isInteger(m.n) || m.n < 1 || !isText(m.title) || !isText(m.text) || !optionalText(m.kind) || !optionalText(m.when) || !optionalText(m.place)) {
        throw new InputError('each material entry is { n, kind?, title, when?, place?, text }');
      }
    }
  },
  context(v) {
    if (v !== null && (typeof v !== 'object' || Array.isArray(v))) throw new InputError('context must be {} or null');
  },
  history(v) {
    if (!Array.isArray(v) || v.length > MAX_TURNS) throw new InputError(`history must be a list of up to ${MAX_TURNS} turns`);
    for (const t of v) if (!t || !isText(t.question) || !isText(t.answer)) throw new InputError('each turn is { question, answer }');
  },
  attached(v) {
    if (v === null) return;
    if (!v || typeof v !== 'object' || !isText(v.label) || !v.label || !isText(v.text) || !v.text) throw new InputError('attached must be null or { label, text }');
    if ([...v.label].length > MAX_ATTACHED_LABEL || [...v.text].length > MAX_ATTACHED) throw new InputError(`attached is at most ${MAX_ATTACHED} characters, its label ${MAX_ATTACHED_LABEL}`);
  },
  text(v) {
    if (!isText(v) || !v.trim()) throw new InputError('text must be a non-empty string');
    if ([...v].length > MAX_PASTED) throw new InputError(`text is at most ${MAX_PASTED} characters`);
  },
  trip(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new InputError('trip must be {}');
    for (const k of Object.keys(v)) if (!TRIP_KEYS.includes(k)) throw new InputError(`trip has no ${k}`);
    if (!isText(v.name) || !v.name) throw new InputError('trip needs a name');
    for (const k of ['first', 'last']) if (v[k] !== undefined && !(isText(v[k]) && DAY.test(v[k]))) throw new InputError(`trip.${k} is YYYY-MM-DD`);
    for (const k of ['timeZone', 'currency']) if (!optionalText(v[k])) throw new InputError(`trip.${k} must be a string`);
  },
  today(v) {
    if (!v || typeof v !== 'object' || !isText(v.date) || !DAY.test(v.date) || !optionalText(v.weekday) || !optionalText(v.timeZone)) throw new InputError('today is { date, weekday?, timeZone? }');
  },
  repair(v) {
    if (!v || typeof v !== 'object' || !isText(v.answer) || [...v.answer].length > MAX_REPAIR_ANSWER) throw new InputError(`repair.answer is a string of up to ${MAX_REPAIR_ANSWER} characters`);
    if (!Array.isArray(v.problems) || !v.problems.length || v.problems.length > MAX_REPAIR_PROBLEMS || v.problems.some((p) => !isText(p) || !p)) throw new InputError(`repair.problems is a list of 1 to ${MAX_REPAIR_PROBLEMS} sentences`);
  },
  // Today's facts for brief@1: { next, needs, on, changed, counts }, only short words and counts (server/today.js briefFacts).
  brief(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new InputError('brief must be {}');
    for (const k of Object.keys(v)) if (!BRIEF_KEYS.includes(k)) throw new InputError(`brief has no ${k}`);
    if (v.next !== null && !(isText(v.next) && v.next.length <= BRIEF_TEXT)) throw new InputError('brief.next is a sentence or null');
    const rows = (list, name, keys) => {
      if (!Array.isArray(list) || list.length > MAX_BRIEF_ROWS) throw new InputError(`brief.${name} is a list of up to ${MAX_BRIEF_ROWS}`);
      for (const r of list) {
        if (!r || typeof r !== 'object' || Object.keys(r).some((k) => !keys.includes(k))) throw new InputError(`each of brief.${name} is { ${keys.join(', ')} }`);
        for (const [k, x] of Object.entries(r)) if (!(isText(x) ? x.length <= BRIEF_TEXT : Number.isInteger(x) && x >= 0)) throw new InputError(`brief.${name}.${k} is short text or a count`);
      }
    };
    rows(v.needs, 'needs', ['title', 'when', 'space', 'module']);
    rows(v.on, 'on', ['title', 'when', 'space', 'module']);
    rows(v.changed, 'changed', ['space', 'messages', 'added', 'changed']);
    if (!v.counts || typeof v.counts !== 'object' || !['needs', 'on', 'changed'].every((k) => Number.isInteger(v.counts[k]) && v.counts[k] >= 0)) throw new InputError('brief.counts is { needs, on, changed }');
  },
  kinds(v) {
    if (!Array.isArray(v) || v.some((k) => !KINDS.includes(k))) throw new InputError('kinds must be a list of known kinds');
  },
  words(v) {
    if (!v || typeof v !== 'object' || !WORD_KEYS.every((k) => isText(v[k]) && v[k])) throw new InputError(`words must name ${WORD_KEYS.join(', ')}`);
  },
};

// Throws InputError unless `inputs` holds exactly what the template takes, each of its type.
function checkInputs(template, inputs) {
  if (!inputs || typeof inputs !== 'object') throw new InputError('inputs must be {}');
  for (const name of Object.keys(inputs)) if (!template.inputs.includes(name)) throw new InputError(`${template.id} does not take ${name}`);
  for (const name of template.inputs) {
    // An optional input (a template's `optional`) may be left out; one given is checked all the same.
    if (inputs[name] === undefined && (template.optional || []).includes(name)) continue;
    if (inputs[name] === undefined) throw new InputError(`${template.id} needs ${name}`);
    CHECKS[name](inputs[name]);
  }
}

// Every string in a data document with NUL taken out and a run of backticks written as quotes: the document is JSON (so no
// text can close a marker), and this keeps a model that reads it as Markdown from seeing a fence in it either.
function cleanData(v) {
  if (typeof v === 'string') return v.replace(/\u0000/g, '').replace(/`{3,}/g, "'''");
  if (Array.isArray(v)) return v.map(cleanData);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, cleanData(x)]));
  return v;
}

module.exports = { MAX_BRIEF_ROWS, BRIEF_TEXT, InputError, checkInputs, cleanQuestion, cleanData, cleanAttachedText, cleanAttachedLabel, MIN_QUESTION, MAX_QUESTION, MAX_MATERIAL, MAX_TURNS, MAX_ATTACHED, MAX_ATTACHED_LABEL, MAX_PASTED, MAX_REPAIR_ANSWER, MAX_REPAIR_PROBLEMS };
