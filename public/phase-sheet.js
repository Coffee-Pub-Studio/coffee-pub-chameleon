// The timeline sheet behind the phase chip (documentation/plans/plan-one-bar.md, decisions 7, 8 and 9, step 3; redrawn
// to Thomas's sketch: a bar, then one row per phase): a <dialog> in the editor window's look (public/sdk/host.css
// .sdk-editor; the rules here are style.css's .phase-sheet). At the top the bar: the phases as bands laid end to end,
// each as wide as it is long (a least width keeps a short one readable), in a tint of its own with its name, the
// "today" line in the band today falls in and that band marked "now"; a phase with no dates is a small dashed stub, and a
// skipped phase is not drawn.
// Under it one row per phase in the template's order, every phase at once: its name, a start and an end (native date
// inputs, so a phone's picker and the arrow keys both work) and its length in days; an undated row reads "Not
// scheduled" with Add dates and Skip beside it, and a skipped one reads "Skipped" with Unskip (the first phase has no Skip).
// Every edit goes through the rule in public/phases.js (setPhaseDate, addDatesFor,
// skipPhase, unskipPhase), which keeps the timeline contiguous: an end moved moves the next start, a start moved moves the previous
// end, a refusal is one sentence by the row and in the live region, and the input snaps back. Nothing dated yet: one
// first step, "Start the first phase on", then the ends down the list (an end set starts the next phase and puts the
// keyboard on its end). Whoever may not PATCH the space reads the same rows with the inputs disabled.
//
// Nothing saves as you go (the action bar's rule, public/action-bar.js): the edits are held in the sheet, a Save and a
// Cancel sit in a bar locked to its bottom, Save sends ONE PATCH with the whole phases object and, once it is kept, closes
// the sheet (a failed save stays open with the sentence), a click outside the
// sheet does nothing, and Escape or Cancel close it, asking "Discard changes?" first when dates were edited. A reader
// without the right to PATCH sees Close alone.
//
// The pure parts (bandShares, todayPercent, rowsOf, plainDays, dayWords) touch no document, so tools/check-nav.mjs
// runs them in node. bandShares and todayPercent also draw the status strip's track (space.js, drawStatusTrack).
// `rule` is the Phases object (window.Phases on a page).

import { actionBar } from './action-bar.js';
import { sheetHistory } from './sheet-history.js';

export const BAND_MIN = 56; // the least width of a dated band, in px (a one-day phase keeps it; 12 phases scroll sideways)
const OPEN_DAYS_PAST_TODAY = 14; // how far an open-ended band is drawn past today
// Each band and row is drawn in its phase's own colour: `color` ('#rrggbb') on the phase, which Phases.cleanPhases always
// fills (its own, else its place's default; Phases.colorOf), set as --tint so the Journey bar family's rules read it.

// How much of the bar each band takes: { id, days, grow }. A dated band's days are its length (an open-ended one runs
// to two weeks past `today`, or its start); `grow` is its share of the bar (flex-grow), the days themselves. An
// undated band has none.
export function bandShares(bands, { today, rule } = {}) {
  const R = rule || globalThis.Phases;
  return bands.map((b) => {
    if (!b.dated) return { id: b.id, days: 0, grow: 0 };
    let days;
    if (b.end) days = R.daysBetween(b.start, b.end) + 1;
    else {
      const far = today && today > b.start ? today : b.start;
      days = R.daysBetween(b.start, far) + 1 + OPEN_DAYS_PAST_TODAY;
    }
    return { id: b.id, days, grow: days };
  });
}

// Where the "today" line goes across a band, as a percent of its width, or null when today is not in it.
export function todayPercent(band, days, today, { rule } = {}) {
  const R = rule || globalThis.Phases;
  if (!today || !band || !band.dated || today < band.start || (band.end && today > band.end)) return null;
  return ((R.daysBetween(band.start, today) + 0.5) / Math.max(1, days)) * 100;
}

// A phase's icon before its name in a row: small, fixed width, hidden from a screen reader (the name says it); nothing
// when the template gives the phase none. Also used by the Set up Phases tab.
export function rowIconHtml(p) {
  const icon = p && typeof p.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(p.icon) ? p.icon : '';
  return icon ? `<i class="fa-solid fa-${icon} fa-fw phase-row-icon" aria-hidden="true"></i>` : '';
}

// The rows, one per band in order: { id, label, main, current, dated, skipped, start, end, days, open, endEditable, canSkip,
// minStart, maxStart, minEnd }. `days` is the length (null when open-ended); `endEditable` is true for any dated phase (an end on a phase that has a
// phase after it moves that phase's start; the last phase's, and the main phase's, are their own); every phase but the first can be skipped, dated or not, until it is (`canSkip`); the
// bounds are what the date pickers grey out: a start after the previous dated phase's start and not after its own
// end, an end not before its start.
export function rowsOf(bands, { rule } = {}) {
  const R = rule || globalThis.Phases;
  const list = Array.isArray(bands) ? bands.filter(Boolean) : [];
  return list.map((b, i) => {
    const prev = list.slice(0, i).reverse().find((x) => x.dated) || null;
    const dated = Boolean(b.dated);
    return {
      id: b.id,
      label: b.label,
      main: Boolean(b.main),
      current: Boolean(b.current),
      dated,
      skipped: Boolean(b.skipped),
      start: dated ? b.start : null,
      end: dated ? b.end || null : null,
      days: dated && b.end ? R.daysBetween(b.start, b.end) + 1 : null,
      open: dated && !b.end,
      endEditable: dated,
      canSkip: i > 0 && !b.skipped,
      minStart: prev ? R.addDays(prev.start, 1) : null,
      maxStart: dated && b.end ? b.end : null,
      minEnd: dated ? b.start : null,
    };
  });
}

// The rule's sentences name days as YYYY-MM-DD; a person reads them as "Oct 4".
export function plainDays(sentence, fmt) {
  return String(sentence || '').replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmt(d));
}

// A day as a person reads it: "Oct 4", with the year when it is not this year's.
export function dayWords(day, { today } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const sameYear = today ? today.slice(0, 4) === m[1] : true;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

const daysWord = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

// --- the sheet ----------------------------------------------------------------------------------------------------

// Two sets of dates are the same when every phase has the same start and end (the order of the keys does not count).
export function sameDates(a, b) {
  const one = (d) => JSON.stringify(Object.keys(d || {}).sort().map((id) => [id, d[id] && d[id].start || '', d[id] && d[id].end || '', d[id] && d[id].skipped === true]));
  return one(a) === one(b);
}

// The widest window at which the strip's fact chips are hidden (style.css: `@media (max-width: 760px)` hides
// .status-facts, and the phone's slim line has none). At that width and below, the facts are reached through the phase
// sheet instead, so they head it. One number for both: tools/check-nav.mjs holds the stylesheet's rule to it.
export const FACT_CHIPS_HIDDEN_AT = 760;
// Whether the phase sheet lists the facts in a window `width` px wide: whenever the chips are hidden.
export const factsInSheet = (width) => Number(width) <= FACT_CHIPS_HIDDEN_AT;

// Opens the sheet over the page. `phases` is the template's list, `dates` the space's dates, `created` the space's
// createdAt, `today` a day, `canEdit` whether this person may PATCH, `save(dates)` the save (resolving to the dates the
// server kept), `onChange(dates)` told after each kept save, `rule` the Phases object, `doc` the document to draw in.
// `measureWords` is what moves the phases, one line ("3 of 5 done. Set by work: ..."; Phases.tallyWords, then Phases.ruleWords), at the body's top.
// `bars` (the parallel measure, plan-progress-tracks.md step 3) is Phases.phaseBars' answer: the sheet then lists each bar, its
// name, its bar in the phase's colour (host.ui.progress, window.hostProgress) and its words, under the count and the rule; no
// timeline, no dates and no Done switches, read only for everyone (Close alone).
// `states` (the server's phase states, GET /api/spaces/:id/phases: { measure, phases: [{ id, work?: { done, total } }], skippedWork? }) gives each
// phase's work (and `skippedWork`, the objects that name a skipped phase, said under the rows; `words` then carries `object` and `objects`): a row whose phase has dates and work says its pace beside its name (Phases.paceOf against the dates shown, so an edit
// moves it at once; plan-phase-pace.md, "The sheet"); a phase not judged says nothing more. Side by side, a bar says its count and,
// when judged, its pace after it, its own dates beside its name.
// `facts` (where the strip shows no chips, factsInSheet, or cannot fit them all) is the space's facts, [{ icon, text,
// value?, progress?, name, open() }], listed at its head; pressing one closes the sheet and opens its module (with dates edited, it asks first).
// Returns { el, close, cancel, bar }: `close` closes it at once, `cancel` as Escape does (asking when dirty).
export function openPhaseSheet({ phases, dates, created, today, canEdit = false, save, onChange, rule, doc = document, opener = null, words = {}, facts = [], measureWords = '', bars = null, states = null } = {}) {
  const R = rule || globalThis.Phases;
  const side = Boolean(bars && Array.isArray(bars.bars));
  if (side) canEdit = false; // the bars fill from their work: nothing here to change
  const ownerWord = words.owner || 'owner';
  const moderatorWord = words.moderator || 'moderator';
  const list = R.cleanPhases(phases);
  let kept = R.cleanDates(dates); // the dates the server has
  let draft = R.cleanDates(dates); // the dates shown, ahead of a save
  const fmt = (d) => dayWords(d, { today });
  // Each phase's work ({ done, total }, total above 0), from the states; skipped phases count none.
  const workById = new Map((states && Array.isArray(states.phases) ? states.phases : []).filter((p) => p && !p.skipped && p.work && p.work.total > 0).map((p) => [p.id, p.work]));
  // A pace's status label (.sdk-status in its tone, the words beside it), or null when there is none.
  const paceEl = (pace) => {
    if (!pace) return null;
    const el = doc.createElement('span');
    el.className = 'sdk-status phase-pace';
    el.dataset.tone = pace.tone;
    el.textContent = pace.words;
    return el;
  };

  const dlg = doc.createElement('dialog');
  dlg.className = 'phase-sheet';
  dlg.setAttribute('aria-labelledby', 'phase-sheet-title');
  dlg.innerHTML = `
    <div class="phase-sheet-head">
      <h2 id="phase-sheet-title">Phases</h2>
      <p class="phase-sheet-now"></p>
      <button type="button" class="sdk-icon-btn btn-quiet btn-small phase-sheet-close" aria-label="Close"><i class="fa-solid fa-xmark fa-fw" aria-hidden="true"></i></button>
    </div>
    <div class="phase-sheet-body action-content">
    <p class="phase-sheet-measure" id="phase-sheet-measure" hidden></p>
    <ul class="phase-sheet-facts" aria-label="Facts" hidden></ul>
    <div class="sdk-phase-strip">
      <ol class="sdk-phase-bands" aria-label="The phases in order"></ol>
    </div>
    <div class="phase-first" hidden>
      <label class="phase-first-label" for="phase-first-day">Start the first phase on</label>
      <input type="date" class="phase-date" id="phase-first-day">
      <button type="button" class="btn btn-small phase-first-go">Start</button>
    </div>
    <div class="phase-rows" role="group" aria-label="Each phase's start and end">
      <div class="phase-rows-head" aria-hidden="true"><span>Phase</span><span>Start</span><span>End</span><span>Length</span><span></span></div>
      <ol class="phase-list"></ol>
    </div>
    <p class="phase-sheet-skipped hint" id="phase-sheet-skipped" hidden></p>
    <p class="phase-sheet-hint hint" id="phase-sheet-hint"></p>
    <p class="phase-sheet-status" role="status" aria-live="polite"></p>
    </div>
  `;
  const bandsEl = dlg.querySelector('.sdk-phase-bands');
  const listEl = dlg.querySelector('.phase-list');
  const firstEl = dlg.querySelector('.phase-first');
  const firstInput = dlg.querySelector('#phase-first-day');
  const nowEl = dlg.querySelector('.phase-sheet-now');
  const measureEl = dlg.querySelector('.phase-sheet-measure');
  measureEl.textContent = measureWords;
  measureEl.hidden = !measureWords;
  // The work that still names a skipped phase (the server's `skippedWork`), so it is not lost silently (plan-phase-pace.md, small choice 6).
  const skippedEl = dlg.querySelector('.phase-sheet-skipped');
  skippedEl.textContent = R.skippedWorkWords(states && states.skippedWork, words);
  skippedEl.hidden = !skippedEl.textContent;
  const hintEl = dlg.querySelector('.phase-sheet-hint');
  const statusEl = dlg.querySelector('.phase-sheet-status');
  dlg.classList.toggle('read-only', !canEdit);
  hintEl.textContent = side ? 'Each phase is its own bar. Tasks and planner entries that name it fill it.'
    : canEdit
    ? 'Each phase starts the day after the one before ends. Skip a phase to leave it out of the bar.'
    : `Only ${ownerWord === 'owner' ? 'an' : 'a'} ${ownerWord} or a ${moderatorWord} can change these dates.`;
  if (side) {
    // The bars in place of the timeline and its rows: one row each, in the template's order, a skipped phase left out.
    dlg.classList.add('side-by-side');
    for (const sel of ['.sdk-phase-strip', '.phase-first', '.phase-rows']) dlg.querySelector(sel).remove();
    const listOfBars = doc.createElement('ul');
    listOfBars.className = 'phase-bars';
    listOfBars.setAttribute('aria-label', 'Each phase and its work');
    const progress = (doc.defaultView && doc.defaultView.hostProgress) || globalThis.hostProgress;
    for (const b of bars.bars) {
      const li = doc.createElement('li');
      li.className = 'phase-bar';
      li.dataset.id = b.id;
      li.style.setProperty('--tint', b.color);
      li.innerHTML = `<span class="phase-bar-name"><span class="phase-swatch" aria-hidden="true"></span>${rowIconHtml(b)}<span class="phase-row-label"></span><span class="phase-bar-dates"></span></span><span class="phase-bar-line"></span>`;
      li.querySelector('.phase-row-label').textContent = b.label;
      const span = li.querySelector('.phase-bar-dates');
      if (b.start && b.end) span.textContent = b.start === b.end ? fmt(b.start) : `${fmt(b.start)} to ${fmt(b.end)}`;
      else span.remove();
      const line = li.querySelector('.phase-bar-line');
      // The count here ("4 of 9", "done"), its pace after it: the strip's bar says the pace in the count's place.
      if (typeof progress === 'function') progress(line, { done: b.done, total: b.total, label: `${b.label}${b.pace && b.pace.state !== 'done' ? `, ${b.pace.said}` : ''}`, words: () => b.count, today: b.today });
      else line.textContent = b.count;
      const pace = b.pace && b.pace.state !== 'done' ? paceEl(b.pace) : null;
      if (pace) line.appendChild(pace);
      listOfBars.appendChild(li);
    }
    hintEl.before(listOfBars);
  }

  const say = (text) => { statusEl.textContent = ''; statusEl.textContent = text; };

  // The bar: Save sends the whole phases object once; Cancel, Escape and the X ask first when dates were edited.
  const bar = actionBar({
    readOnly: !canEdit,
    label: 'Save the phases',
    doc,
    dirty: () => canEdit && !sameDates(draft, kept),
    onCancel: () => close(),
    onSave: async () => {
      const sending = draft;
      let result;
      try {
        result = await save(sending);
      } catch (err) {
        throw new Error(plainDays((err && err.message) || 'The dates were not saved.', fmt)); // the bar says it
      }
      kept = R.cleanDates(result && typeof result === 'object' ? result : sending);
      draft = kept;
      problemOn('', '');
      if (typeof onChange === 'function') onChange(kept);
      update();
      close(); // a kept save closes the sheet; focus goes back to its opener (the close event below)
      return true;
    },
  });
  dlg.appendChild(bar.el);
  const timeline = () => R.timelineOf(list, draft, { today, created });

  // One band and one row per phase, built once; update() fills them, so the keyboard stays where it is.
  const bandEls = new Map();
  const rowEls = new Map();
  (side ? [] : list).forEach((p, i) => {
    const band = doc.createElement('li');
    band.className = 'sdk-phase-band'; // the Journey bar family's Set up band (system.css)
    band.dataset.id = p.id;
    band.style.setProperty('--tint', p.color);
    band.innerHTML = '<span class="sdk-phase-band-label"></span><span class="sdk-phase-band-span"></span><span class="sdk-phase-band-now" hidden>Now</span><span class="sdk-phase-today" hidden><span class="sdk-phase-today-word">Today</span></span>';
    band.addEventListener('click', () => focusRow(p.id));
    band.addEventListener('mouseenter', () => lit(p.id, true));
    band.addEventListener('mouseleave', () => lit(p.id, false));
    bandsEl.appendChild(band);
    bandEls.set(p.id, band);

    const row = doc.createElement('li');
    row.className = 'phase-row';
    row.dataset.id = p.id;
    row.style.setProperty('--tint', p.color);
    row.innerHTML = `
      <div class="phase-row-name">
        <span class="phase-swatch" aria-hidden="true"></span>
        ${rowIconHtml(p)}<span class="phase-row-label"></span>
        <span class="sdk-chip-tag" data-phase-tag="now" data-tone="info" hidden>now</span>
        <span class="sdk-chip-tag" data-phase-tag="main" hidden>main</span>
        <span class="sdk-status phase-pace" hidden></span>
      </div>
      <label class="phase-row-field phase-row-start"><span class="phase-row-word">Start</span><input type="date" class="phase-date" data-edge="start"></label>
      <label class="phase-row-field phase-row-end"><span class="phase-row-word">End</span><input type="date" class="phase-date" data-edge="end"></label>
      <span class="phase-row-days"></span>
      <div class="phase-row-tools"><button type="button" class="btn btn-small phase-skip">Skip</button></div>
      <div class="phase-row-off" hidden><span class="phase-row-off-word">Not scheduled</span><button type="button" class="btn btn-small phase-add"><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i> Add dates</button><button type="button" class="btn btn-small phase-skip" data-in="off">Skip</button><button type="button" class="btn btn-small phase-unskip">Unskip</button></div>
      <p class="phase-row-problem" hidden></p>
    `;
    row.querySelector('.phase-row-label').textContent = p.label;
    row.querySelectorAll('input').forEach((input) => {
      input.setAttribute('aria-label', `${p.label} ${input.dataset.edge === 'end' ? 'ends' : 'starts'}`);
      input.dataset.id = p.id;
    });
    row.querySelector('.phase-row-tools .phase-skip').setAttribute('aria-label', `Skip ${p.label}: clear its dates`);
    row.querySelector('.phase-row-off .phase-skip').setAttribute('aria-label', `Skip ${p.label}`);
    row.querySelector('.phase-unskip').setAttribute('aria-label', `Unskip ${p.label}`);
    row.querySelector('.phase-add').setAttribute('aria-label', `Add dates for ${p.label}`);
    row.addEventListener('mouseenter', () => lit(p.id, true));
    row.addEventListener('mouseleave', () => lit(p.id, false));
    row.addEventListener('focusin', () => lit(p.id, true));
    row.addEventListener('focusout', (event) => { if (!row.contains(event.relatedTarget)) lit(p.id, false); });
    listEl.appendChild(row);
    rowEls.set(p.id, row);
  });

  function lit(id, on) {
    const band = bandEls.get(id);
    const row = rowEls.get(id);
    if (band) band.classList.toggle('lit', on);
    if (row) row.classList.toggle('lit', on);
  }

  // The keyboard onto a row: its start, its Add dates, or (read-only) the row itself, scrolled into view.
  function focusRow(id, edge = 'start') {
    const row = rowEls.get(id);
    if (!row) return;
    const target = row.classList.contains('off') ? row.querySelector('.phase-add:not([hidden])') || row.querySelector('.phase-unskip:not([hidden])') : row.querySelector(`input[data-edge="${edge}"]`) || row.querySelector('input');
    if (target && !target.disabled && !target.hidden && target.offsetParent !== null) target.focus();
    else { row.tabIndex = -1; row.focus(); }
    row.scrollIntoView({ block: 'nearest' });
  }

  // A refusal's sentence by its row; any edit kept clears every row's (the dates are right again).
  function problemOn(id, text) {
    for (const [rid, row] of rowEls) {
      const p = row.querySelector('.phase-row-problem');
      const mine = rid === id ? text || '' : '';
      p.textContent = mine;
      p.hidden = !mine;
      row.classList.toggle('has-problem', Boolean(mine));
      for (const d of row.querySelectorAll('.phase-date')) { if (mine) d.setAttribute('aria-invalid', 'true'); else d.removeAttribute('aria-invalid'); }
    }
  }

  const nothingDated = () => !Object.values(R.cleanDates(draft)).some((span) => !span.skipped);

  function update() {
    if (side) return; // the bars are drawn once, above
    const bands = timeline();
    const shares = bandShares(bands, { today, rule: R });
    const rows = rowsOf(bands, { rule: R });
    nowEl.textContent = today ? `Today, ${fmt(today)}: ${R.chipWords(bands, today)}` : R.chipWords(bands, today);
    bands.forEach((b, i) => {
      const band = bandEls.get(b.id);
      const share = shares[i];
      // Its state is a fill (system.css): past, current, ahead, or off for a phase with no dates.
      band.hidden = Boolean(b.skipped); // a skipped phase is not drawn
      band.dataset.state = !b.dated ? 'off' : b.current ? 'current' : b.end && today && today > b.end ? 'past' : 'ahead';
      if (b.main) band.dataset.main = '1'; else delete band.dataset.main;
      band.style.flexGrow = b.dated ? String(share.grow) : '0';
      const span = !b.dated ? 'not scheduled' : b.end ? `${fmt(b.start)} to ${fmt(b.end)}, ${daysWord(share.days)}` : `from ${fmt(b.start)}`;
      band.querySelector('.sdk-phase-band-label').textContent = b.label;
      band.querySelector('.sdk-phase-band-span').textContent = span;
      band.querySelector('.sdk-phase-band-now').hidden = !b.current;
      band.title = `${b.label}: ${span}${b.current ? ', now' : ''}`;
      const at = todayPercent(b, share.days, today, { rule: R });
      const line = band.querySelector('.sdk-phase-today');
      line.hidden = at === null;
      if (at !== null) line.style.setProperty('--at', `${at}%`);
      line.classList.toggle('at-start', at !== null && at < 20);
      line.classList.toggle('at-end', at !== null && at > 80);
    });
    rows.forEach((r) => {
      const row = rowEls.get(r.id);
      row.classList.toggle('off', !r.dated);
      row.classList.toggle('skipped', r.skipped);
      row.classList.toggle('current', r.current);
      row.classList.toggle('main', r.main);
      row.querySelector('[data-phase-tag="now"]').hidden = !r.current;
      row.querySelector('[data-phase-tag="main"]').hidden = !r.main;
      const start = row.querySelector('input[data-edge="start"]');
      const end = row.querySelector('input[data-edge="end"]');
      start.value = r.start || '';
      end.value = r.end || '';
      start.disabled = !canEdit || !r.dated;
      end.disabled = !canEdit || !r.endEditable;
      if (r.minStart) start.min = r.minStart; else start.removeAttribute('min');
      if (r.maxStart) start.max = r.maxStart; else start.removeAttribute('max');
      if (r.minEnd) end.min = r.minEnd; else end.removeAttribute('min');
      end.placeholder = r.open ? 'no end yet' : '';
      row.querySelector('.phase-row-days').textContent = !r.dated ? '' : r.days !== null ? daysWord(r.days) : 'no end yet';
      // Its pace against the dates shown (an edit moves it), in the name's cell so the date columns keep their place; nothing when it is
      // not judged.
      const band = bands.find((b) => b.id === r.id);
      const work = workById.get(r.id);
      const pace = band && band.dated && !band.skipped && work ? R.paceOf(band, work, today) : null;
      const chip = row.querySelector('.phase-pace');
      chip.hidden = !pace;
      chip.textContent = pace ? pace.words : '';
      if (pace) chip.dataset.tone = pace.tone; else delete chip.dataset.tone;
      row.querySelector('.phase-row-tools').hidden = !canEdit || !r.canSkip || !r.dated;
      row.querySelector('.phase-row-off').hidden = r.dated;
      row.querySelector('.phase-add').hidden = !canEdit || r.skipped;
      row.querySelector('.phase-row-off .phase-skip').hidden = !canEdit || !r.canSkip;
      row.querySelector('.phase-unskip').hidden = !canEdit || !r.skipped;
      row.querySelector('.phase-row-off-word').textContent = r.skipped ? 'Skipped' : 'Not scheduled';
    });
    const first = canEdit && nothingDated();
    firstEl.hidden = !first;
    if (first && !firstInput.value) firstInput.value = today || (bands[0] && bands[0].start) || '';
  }

  // One edit through the rule: kept and drawn when allowed, the sentence by the row and read out when not (the input
  // snaps back in update()). An end set that dates the next phase puts the keyboard on that phase's end.
  function commit(id, edge, day) {
    const before = timeline();
    const answer = R.setPhaseDate(list, draft, id, edge, day, { created });
    if (!answer.ok) {
      const text = plainDays(answer.problem, fmt);
      problemOn(id, text);
      say(text);
      update();
      return false;
    }
    draft = answer.dates;
    problemOn(id, '');
    const after = timeline();
    const i = list.findIndex((p) => p.id === id);
    const me = after[i];
    const last = !after.some((b, k) => k > i && b.dated);
    const parts = [edge === 'end' && !me.end ? `${me.label} has no end now.`
      : edge === 'end' && last ? `${me.label} runs ${fmt(me.start)} to ${fmt(me.end)}.`
        : `${me.label} ${edge === 'end' ? 'ends' : 'starts'} ${fmt(edge === 'end' ? me.end : me.start)}.`];
    let focusNext = null;
    if (edge === 'end') {
      const j = after.findIndex((b, k) => k > i && b.dated);
      if (j >= 0 && (!before[j].dated || before[j].start !== after[j].start)) parts.push(`${after[j].label} starts ${fmt(after[j].start)}.`);
      if (j >= 0 && !before[j].dated) focusNext = after[j].id;
    } else if (i > 0) {
      const p = after.slice(0, i).reverse().find((b) => b.dated);
      const was = p ? before.find((b) => b.id === p.id) : null;
      if (p && was && was.end !== p.end) parts.push(`${p.label} ends ${fmt(p.end)}.`);
    }
    say(parts.join(' '));
    update();
    if (focusNext) {
      const row = rowEls.get(focusNext);
      const input = row && row.querySelector('input[data-edge="end"]');
      if (input && !input.disabled) input.focus(); else focusRow(focusNext);
    }
    bar.refresh();
    return true;
  }

  function applyAnswer(id, answer, said) {
    if (!answer.ok) {
      const text = plainDays(answer.problem, fmt);
      problemOn(id, text);
      say(text);
      update();
      return false;
    }
    draft = answer.dates;
    problemOn(id, '');
    say(said(timeline()));
    update();
    bar.refresh();
    return true;
  }

  function skip(id) {
    const wasDated = Boolean(timeline().find((b) => b.id === id && b.dated));
    const ok = applyAnswer(id, R.skipPhase(list, draft, id, { created }), (bands) => {
      const i = list.findIndex((p) => p.id === id);
      const prev = wasDated ? bands.slice(0, i).reverse().find((b) => b.dated) : null; // the neighbours only joined if it had dates
      return `${list[i].label} is skipped.${prev ? ` ${prev.label} ${prev.end ? `runs to ${fmt(prev.end)}` : `runs on from ${fmt(prev.start)}`}.` : ''}`;
    });
    if (ok) focusRow(id);
  }

  function unskip(id) {
    const ok = applyAnswer(id, R.unskipPhase(list, draft, id), () => `${list.find((p) => p.id === id).label} is back, not scheduled.`);
    if (ok) focusRow(id);
  }

  function addDates(id) {
    const ok = applyAnswer(id, R.addDatesFor(list, draft, id, { created, today }), (bands) => {
      const me = bands.find((b) => b.id === id);
      return `${me.label} ${me.end ? `is ${fmt(me.start)} to ${fmt(me.end)}` : `starts ${fmt(me.start)}`}.`;
    });
    if (ok) focusRow(id, 'end');
  }

  // A date input commits when its value is a whole day that differs from the row's (Chromium fires change on every
  // keystroke in the year, with years like 0002 on the way: those wait for the fourth digit, Enter or leaving).
  const yearOf = (v) => Number(String(v).slice(0, 4));
  function wire(input) {
    const current = () => {
      const bands = timeline();
      const me = bands.find((b) => b.id === input.dataset.id);
      return me && me.dated ? (input.dataset.edge === 'end' ? me.end || '' : me.start) : '';
    };
    const tryCommit = ({ typing = false } = {}) => {
      const v = input.value;
      if (!R.isDay(v)) {
        // An emptied end gives the end up (open-ended again); on leaving or Enter only, as a half-typed day reads empty too.
        if (!typing && v === '' && input.dataset.edge === 'end' && current() !== '') commit(input.dataset.id, 'end', '');
        else if (!typing) update();
        return;
      }
      if (typing && yearOf(v) < 1000) return;
      if (v === current()) return;
      commit(input.dataset.id, input.dataset.edge, v);
    };
    input.addEventListener('change', () => tryCommit({ typing: true }));
    input.addEventListener('blur', () => tryCommit());
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); tryCommit(); }
    });
  }
  listEl.querySelectorAll('input.phase-date').forEach(wire);
  listEl.addEventListener('click', (event) => {
    const skipBtn = event.target.closest('.phase-skip');
    if (skipBtn) { skip(skipBtn.closest('.phase-row').dataset.id); return; }
    const unskipBtn = event.target.closest('.phase-unskip');
    if (unskipBtn) { unskip(unskipBtn.closest('.phase-row').dataset.id); return; }
    const addBtn = event.target.closest('.phase-add');
    if (addBtn) addDates(addBtn.closest('.phase-row').dataset.id);
  });

  // The first step when nothing is dated: the first phase's own start, then the keyboard on its end.
  function startFirst() {
    if (!list.length || !R.isDay(firstInput.value)) { say('Pick a day to start on.'); return; }
    if (commit(list[0].id, 'start', firstInput.value)) focusRow(list[0].id, 'end');
  }
  firstEl.querySelector('.phase-first-go').addEventListener('click', startFirst);
  firstInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); startFirst(); } });

  let entry = null; // its history entry while open (sheet-history.js)
  function close() {
    if (entry) { entry.close(); entry = null; } // its history entry now, not when the close event comes a task later
    if (dlg.open) dlg.close();
  }
  dlg.querySelector('.phase-sheet-close').addEventListener('click', () => bar.requestCancel());
  // No click on the backdrop closes it: the person leaves by Cancel, Escape or Close, and edits are never lost by a stray click.
  bar.bindEscape(dlg);
  dlg.addEventListener('cancel', (event) => { event.preventDefault(); bar.requestCancel(); }); // a browser's own close request
  dlg.addEventListener('close', () => {
    if (entry) { entry.close(); entry = null; }
    dlg.remove();
    if (opener && typeof opener.focus === 'function' && opener.isConnected) opener.focus();
  });
  // The facts at the head (a phone's): each a button with its icon, words and value, a progress fill as in the strip.
  const factsEl = dlg.querySelector('.phase-sheet-facts');
  for (const f of Array.isArray(facts) ? facts : []) {
    if (!f || !f.text) continue;
    const li = doc.createElement('li');
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'phase-sheet-fact';
    b.dataset.tip = f.title || `Open ${f.name || ''}`.trim();
    if (typeof f.progress === 'number') {
      b.classList.add('has-progress');
      b.style.setProperty('--fact-progress', `${Math.round(Math.min(1, Math.max(0, f.progress)) * 100)}%`);
    }
    const icon = doc.createElement('i');
    icon.className = `fa-solid fa-${/^[a-z0-9-]+$/.test(f.icon || '') ? f.icon : 'circle-info'} fa-fw`;
    icon.setAttribute('aria-hidden', 'true');
    const words = doc.createElement('span');
    words.className = 'phase-sheet-fact-text';
    words.textContent = f.value ? `${f.text} · ${f.value}` : f.text;
    const from = doc.createElement('span');
    from.className = 'phase-sheet-fact-from';
    from.textContent = f.name || '';
    b.append(icon, words, from);
    b.addEventListener('click', () => {
      if (canEdit && !sameDates(draft, kept)) { bar.requestCancel(); return; } // edited dates: the question first
      close();
      if (typeof f.open === 'function') f.open();
    });
    li.appendChild(b);
    factsEl.appendChild(li);
  }
  factsEl.hidden = !factsEl.children.length;
  doc.body.appendChild(dlg);
  update();
  dlg.showModal();
  // One history entry while it is open: Back on a phone does what Cancel does (asking first when dates were edited).
  entry = sheetHistory(doc.defaultView || window).open({ back: () => bar.requestCancel() });
  const first = !firstEl.hidden ? firstInput : dlg.querySelector('.phase-list input:not(:disabled), .phase-list button:not([hidden])') || dlg.querySelector('.phase-sheet-close');
  if (first) first.focus();
  return { el: dlg, close, cancel: () => bar.requestCancel(), bar };
}
