// The page's one editor of a set of phases, { measure, phases: [{ id, label, main?, icon?, color }] } (plan-space-phases.md, step 4):
// how the phases are measured, one row each (icon, colour, name, Move up, Move down and a menu with Make this the main phase and
// Remove), Add a phase, and Removed with Bring back. Set up's Phases tab draws a space's own set with it (space-setup.js, which adds
// each row's dates and what is done); both template editors draw a template's set with it (template-pages.js mountPhases).
//
//   const editor = phaseSetEditor(root, { set, rule, icons, openMenu, word, onChange, ... });  -> { set(next), get(), focus(id, part), row(id), repaint() }
//     set         the set drawn; every edit answers a new one, never changes the one given
//     rule        the Phases object (public/phases.js)
//     icons       () => [{ id, label?, classes? }], what the icon picker offers (phaseIcons below)
//     openMenu    (button, items) => the page's own menu (host-menu.js)
//     word        the page's word helper
//     taken       () => ids a new phase must not take
//     apply       optional, async (step) => the set to keep, or null to refuse. step: { kind, id, to?, set } where kind is 'label',
//                 'icon', 'color', 'main', 'measure', 'add', 'move', 'remove' or 'back', and `set` what the edit made. Set up moves the
//                 dates and asks its questions here; with none the set is kept as made
//     onChange    (set, { kind, id }) => told once an edit is kept, before it is painted
//     gone        optional, (set) => [{ id, label, ... }]: the phases that left, for Removed; none: no Removed
//     body        optional, (phase, index) => markup under a row's own line. An element there with data-named="% starts" gets that as
//                 its accessible name, with the phase's name in place of %
//     menu        optional, (phase, index) => more menu entries, before Remove
//     none        optional, the line said while there are no phases
//     listId, rowClass      the list's id and a class for each row
//     onRows, onPaint       called after the rows are drawn afresh, and after every paint (an edit kept, a new set)
//
// The pure rules (sameSet to templateSetOver) touch no document: tools/check-phase-set.mjs runs them in node. The dates that go with a
// set are public/phases.js's. The server checks what is sent again (server/phase-set.js). Styles: .sdk-phase-set in public/sdk/system.css.
import { iconTriggerHtml, setIconTrigger, openIconPicker } from './icon-picker.js';
import { moveButtonsHtml } from './tab-row.js';
import { moreHtml } from './settings-place.js';

export const PHASE_MAX = 12; // server/phase-set.js MAX_PHASES
const LABEL_MAX = 40;
// How the phases are measured, in the words of the template page: [value, name, what it means].
const PACE = 'Work that names a phase shows whether it is on pace for its dates.';
export const MEASURES = Object.freeze([
  ['dates', 'Dates', `Each phase has dates, set in Configuration. ${PACE}`],
  ['goals', 'Goals', `A phase is done when every planner entry and task that names it is done. One nothing names has a Done switch in Configuration. ${PACE}`],
  ['progress', 'Progress', `Each phase has a Done switch in Configuration. ${PACE}`],
  ['parallel', 'Side by side', 'Each phase is its own bar. Tasks and planner entries that name it fill it.'],
]);

// --- the rules --------------------------------------------------------------------------------------------------------------

const clean = (p) => ({ id: p.id, label: String(p.label || '').trim(), ...(p.main === true ? { main: true } : {}), ...(p.icon ? { icon: p.icon } : {}), color: String(p.color || '').toLowerCase() });
// A set as it is held and sent: the measure and each phase's own fields, nothing else a read added (`named`).
export const copySet = (set) => ({ measure: (set && set.measure) || 'dates', phases: ((set && set.phases) || []).map(clean) });
// Whether two sets are the same to everyone: ids, names, order, main, icons, colours and the measure (server/phase-set.js sameSet).
export function sameSet(a, b) {
  const flat = (s) => JSON.stringify([s.measure, s.phases.map((p) => [p.id, p.label, p.main === true, p.icon || '', p.color])]);
  return flat(copySet(a)) === flat(copySet(b));
}
// What a save sends for a set changed from `before` to `now`: undefined for no change, null when it is the template's (the space goes
// on following it), else the whole set.
export function setToSend(before, now, template = null) {
  if (!before || !now || sameSet(before, now)) return undefined;
  return template && sameSet(now, template) ? null : copySet(now);
}
const withPhases = (set, phases) => ({ ...set, phases });
// One phase's fields changed; its id never is. An icon of '' is none.
export function withPhase(set, id, change) {
  return withPhases(set, set.phases.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p, ...change, id };
    if (!next.icon) delete next.icon;
    return next;
  }));
}
export const withMain = (set, id) => withPhases(set, set.phases.map(({ main, ...p }) => (p.id === id ? { ...p, main: true } : p)));
// A new phase's colour: the first of the phases' eight that no phase here wears, else the one its place gives.
export function nextColour(set, rule) {
  const worn = new Set(set.phases.map((p) => String(p.color || '').toLowerCase()));
  return rule.COLORS.find((c) => !worn.has(c)) || rule.colorOf(null, set.phases.length);
}
// A phase added last, its id made from its name and never one of `taken` or the set's. The same set when it is full or has no name.
export function withAdded(set, label, { rule, taken = [] }) {
  const name = String(label || '').trim().slice(0, LABEL_MAX).trim();
  if (!name || set.phases.length >= PHASE_MAX) return set;
  const id = rule.newPhaseId(name, [...taken, ...set.phases.map((p) => p.id)]);
  return withPhases(set, [...set.phases, { id, label: name, color: nextColour(set, rule) }]);
}
export const withoutPhase = (set, id) => withPhases(set, set.phases.filter((p) => p.id !== id));
export function withMoved(set, id, to) {
  const list = set.phases.slice();
  const from = list.findIndex((p) => p.id === id);
  if (from < 0) return set;
  list.splice(Math.min(list.length - 1, Math.max(0, to)), 0, list.splice(from, 1)[0]);
  return withPhases(set, list);
}
// The phases that left, newest first, each once and none that is in `now`: first the ones of the saved set the edit took out, then the
// ones that left before.
export function goneOf(saved = [], gone = [], now = { phases: [] }) {
  const has = new Set(now.phases.map((p) => p.id));
  const out = new Map();
  for (const p of [...saved, ...gone]) if (!has.has(p.id) && !out.has(p.id)) out.set(p.id, p);
  return [...out.values()];
}
// A phase that left put back with its id, so its dates, its Done switch and its work are its own again: { set, dates, lost }. It goes
// where its dates put it, else after the phase its template has before it, else last. `lost` is true when its dates no longer fit
// between the others': it is then not scheduled. It is the main phase again only while no other is.
export function withBack(set, dates, phase, { rule, created, template = null } = {}) {
  if (set.phases.length >= PHASE_MAX || set.phases.some((p) => p.id === phase.id)) return { set, dates, lost: false };
  // One that left before is remembered by its name alone: its icon and colour are the template's, when the template has it.
  const was = { ...((template && template.phases.find((p) => p.id === phase.id)) || {}), ...phase };
  const back = clean({ ...was, color: was.color || nextColour(set, rule), main: was.main === true && !set.phases.some((p) => p.main) });
  const side = set.measure === 'parallel';
  const held = rule.cleanDates(dates);
  const start = held[phase.id] && held[phase.id].start;
  let at = -1;
  if (start && !side) at = rule.timelineOf(set.phases, held, { created }).findIndex((b) => b.dated && b.start > start);
  else if (template) {
    const theirs = template.phases.map((p) => p.id);
    const i = theirs.indexOf(phase.id);
    const before = i < 0 ? null : theirs.slice(0, i).reverse().find((id) => set.phases.some((p) => p.id === id));
    if (before) at = set.phases.findIndex((p) => p.id === before) + 1;
    else if (i >= 0) at = 0;
  }
  const list = set.phases.slice();
  list.splice(at < 0 ? list.length : at, 0, back);
  const next = withPhases(set, list);
  const fitted = rule.fitDates(list, held, { measure: set.measure });
  if (!brokenBy(next, fitted, { rule, created })) return { set: next, dates: fitted, lost: false };
  const { [phase.id]: _left, ...rest } = fitted;
  return { set: next, dates: rule.fitDates(list, rest, { measure: set.measure }), lost: true };
}
// Why these dates can't be saved with this set, as the rule's own sentence, or null. Dates of a phase the set lacks are not read.
export function brokenBy(set, dates, { rule, created } = {}) {
  const held = Object.keys(dates || {}).filter((id) => !set.phases.some((p) => p.id === id));
  return rule.problemOf(set.phases, dates || {}, { created, held, measure: set.measure });
}
// Another whole set taken in place of this one (the template's): { set, dates }. The dates stay on the phases both have, laid out
// again when the order differs.
export function templateSetOver(set, dates, template, { rule, created } = {}) {
  const next = copySet(template);
  const want = next.phases.map((p) => p.id);
  let list = withPhases(set, set.phases.filter((p) => want.includes(p.id)));
  let held = rule.fitDates(list.phases, dates, { measure: set.measure });
  for (const p of next.phases) if (!list.phases.some((x) => x.id === p.id)) ({ set: list, dates: held } = withBack(list, held, p, { rule, created, template: next }));
  want.forEach((id, i) => {
    if (list.phases[i] && list.phases[i].id === id) return;
    const moved = rule.movePhase(list.phases, held, id, i, { created, measure: set.measure });
    list = moved.ok ? withPhases(list, moved.phases) : withMoved(list, id, i);
    if (moved.ok) held = moved.dates;
  });
  return { set: next, dates: rule.fitDates(next.phases, held, { measure: next.measure }) };
}
// The question before a phase goes, or null when nothing needs saying: work names it (`named`), or it is the main phase.
export function removeQuestion(phase, { named = 0, main = false } = {}) {
  const lines = [];
  if (named > 0) lines.push(named === 1 ? '1 goal or task names it. It keeps it, and counts again if you bring it back.' : `${named} goals and tasks name it. They keep it, and count again if you bring it back.`);
  if (main) lines.push('It is the main phase. Choose another so the plan knows its days.');
  return lines.length ? { title: `Remove ${phase.label}?`, message: lines.join('\n\n'), action: 'Remove', kind: 'destructive' } : null;
}
// What the icon picker offers for a phase: none, then the icons already on these phases, then the environment's list; only Font Awesome's
// solid ones, which a phase stores by name.
export function phaseIcons(list = [], sets = []) {
  const out = new Map([['', { id: '', label: 'No icon', icon: 'ban', apart: true }]]);
  for (const s of sets) for (const p of (s && s.phases) || []) if (p.icon && !out.has(p.icon)) out.set(p.icon, { id: p.icon });
  for (const i of list) {
    const m = /^fa-solid fa-([a-z0-9][a-z0-9-]{0,39})$/.exec(String((i && i.classes) || '').trim());
    if (m && !out.has(m[1])) out.set(m[1], { id: m[1], ...(i.label ? { label: i.label } : {}) });
  }
  return [...out.values()];
}

// --- the editor -------------------------------------------------------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NO_ICON = { id: 'icons' }; // what the icon button shows while the phase has none
let made = 0;

export function phaseSetEditor(root, { set: first, rule, icons, openMenu, word, taken = () => [], apply = null, onChange = () => {}, gone = null, body = () => '', menu = () => [], none = 'No phases yet.', listId = '', rowClass = '', onRows = () => {}, onPaint = () => {} }) {
  const doc = root.ownerDocument;
  const key = `phase-set-${++made}`;
  let set = copySet(first);
  let colours = [];
  let busy = false;

  root.classList.add('sdk-phase-set');
  root.innerHTML = `
    <div class="sdk-field" data-measure-box><label class="sdk-label" for="${key}-measure">Measured by</label><select id="${key}-measure" data-measure>${MEASURES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>${moreHtml('<p data-measure-about></p>')}</div>
    <p class="sdk-phase-set-none" data-none>${esc(none)}</p>
    <ol class="sdk-phase-set-list"${listId ? ` id="${esc(listId)}"` : ''} aria-label="Phases, in order"></ol>
    <div class="sdk-field"><label class="sdk-label" for="${key}-new">New phase</label>
      <div class="sdk-phase-set-add"><input type="text" id="${key}-new" data-new maxlength="${LABEL_MAX}" autocomplete="off"><button type="button" class="btn" data-add><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i> Add a phase</button></div>
      <span class="sdk-hint" data-full hidden></span></div>
    ${gone ? '<details class="sdk-more sdk-phase-set-gone" data-gone hidden><summary></summary><div class="sdk-more-body"><ul class="sdk-phase-set-gone-list"></ul></div></details>' : ''}
    <p class="visually-hidden" role="status" aria-live="polite" data-said></p>`;
  const q = (sel) => root.querySelector(sel);
  const list = q('.sdk-phase-set-list');
  const say = (words) => { q('[data-said]').textContent = ''; q('[data-said]').textContent = words; };
  const row = (id) => [...list.children].find((li) => li.dataset.id === id) || null;
  const phase = (id) => set.phases.find((p) => p.id === id) || null;
  const nameOf = (id) => (phase(id) || {}).label || 'This phase';
  const iconOf = (p) => (p.icon ? { id: p.icon } : NO_ICON);

  const rowHtml = (p, i) => `<li class="sdk-phase-set-row${rowClass ? ` ${esc(rowClass)}` : ''}" data-id="${esc(p.id)}" style="--tint: ${esc(p.color)}">
      <div class="sdk-phase-set-head">
        ${iconTriggerHtml(iconOf(p), { label: `${p.label}: icon`, data: 'data-icon' })}
        <span class="sdk-phase-set-colour"><input type="text" data-colour value="${esc(p.color)}"></span>
        <input type="text" class="sdk-phase-set-label" data-label maxlength="${LABEL_MAX}" autocomplete="off" value="${esc(p.label)}" aria-label="Name of phase ${i + 1}">
        <span class="sdk-phase-set-tags"><span class="sdk-chip-tag" data-phase-tag="now" data-tone="info" hidden>now</span><span class="sdk-chip-tag" data-phase-tag="main"${p.main && set.measure !== 'parallel' ? '' : ' hidden'}>main</span></span>
        <span class="sdk-phase-set-tools">${moveButtonsHtml({ name: esc(p.label), top: i === 0, bottom: i === set.phases.length - 1 })}<button type="button" class="btn sdk-icon-btn btn-small" data-menu aria-haspopup="menu" aria-expanded="false" aria-label="More for ${esc(p.label)}" data-tip="More"><i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i></button></span>
      </div>${body(p, i)}</li>`;
  // The names said to a screen reader, after a phase is renamed (its row is not drawn afresh, so the keyboard stays where it is).
  function nameRow(li) {
    const name = nameOf(li.dataset.id);
    setIconTrigger(li.querySelector('[data-icon]'), iconOf(phase(li.dataset.id)), `${name}: icon`);
    li.querySelector('[data-menu]').setAttribute('aria-label', `More for ${name}`);
    for (const b of li.querySelectorAll('[data-move]')) b.setAttribute('aria-label', `Move ${name} ${b.dataset.move}`);
    for (const e of li.querySelectorAll('[data-named]')) e.setAttribute('aria-label', e.dataset.named.replace('%', () => name));
    const colour = li.querySelector('.sdk-phase-set-colour > button'); // the picker says the colour after its label; only the name is ours
    if (colour) colour.setAttribute('aria-label', colour.getAttribute('aria-label').replace(/^.*: colour/, () => `${name}: colour`));
  }
  function drawRows() {
    for (const c of colours) c.destroy();
    list.innerHTML = set.phases.map(rowHtml).join('');
    const page = doc.defaultView.hostColour; // the shared colour picker (/sdk/host.js); without it the hex is typed
    colours = !page ? [] : [...list.children].map((li) => page.field(li.querySelector('[data-colour]'), { opacity: false, label: `${nameOf(li.dataset.id)}: colour`, onChange: async ({ color }) => { if (await edit({ kind: 'color', id: li.dataset.id, set: withPhase(set, li.dataset.id, { color }) })) nameRow(li); } }));
    for (const li of list.children) nameRow(li);
    onRows(list);
  }
  function paint() { paintSet(); onPaint(); }
  function paintSet() {
    const n = set.phases.length;
    q('[data-measure-box]').hidden = !n; // with no phases there is nothing to measure
    q('[data-measure]').value = set.measure;
    q('[data-measure-about]').textContent = (MEASURES.find(([v]) => v === set.measure) || MEASURES[0])[2];
    q('[data-none]').hidden = n > 0;
    list.hidden = !n;
    const full = n >= PHASE_MAX;
    q('[data-new]').disabled = full;
    q('[data-add]').disabled = full;
    q('[data-full]').hidden = !full;
    q('[data-full]').textContent = full ? `${word('space', { a: true, cap: true })} can have ${PHASE_MAX} phases.` : '';
    for (const li of list.children) {
      const p = phase(li.dataset.id);
      if (!p) continue;
      li.style.setProperty('--tint', p.color);
      li.querySelector('[data-phase-tag="main"]').hidden = !p.main || set.measure === 'parallel';
      if (p.label.trim()) li.querySelector('[data-label]').removeAttribute('aria-invalid'); else li.querySelector('[data-label]').setAttribute('aria-invalid', 'true');
    }
    if (!gone) return;
    const left = gone(set);
    const box = q('[data-gone]');
    box.hidden = !left.length;
    box.querySelector('summary').textContent = `Removed (${left.length})`;
    box.querySelector('ul').innerHTML = left.map((p) => `<li><span class="sdk-phase-set-gone-name">${esc(p.label)}</span><button type="button" class="btn btn-small" data-back="${esc(p.id)}" aria-label="Bring back ${esc(p.label)}"${full ? ' disabled' : ''}>Bring back</button></li>`).join('');
  }
  // The keyboard after the rows were drawn afresh: `part` of the phase's row, else its name, else the new phase's name.
  function focus(id, part = 'label') {
    const li = id ? row(id) : null;
    const wanted = li && li.querySelector(part === 'up' || part === 'down' ? `[data-move="${part}"]` : `[data-${part}]`);
    const other = li && (part === 'up' ? li.querySelector('[data-move="down"]') : part === 'down' ? li.querySelector('[data-move="up"]') : null);
    const to = [wanted, other, li && li.querySelector('[data-label]'), q('[data-new]'), list.querySelector('[data-label]')].find((e) => e && !e.disabled);
    if (to) to.focus();
    return Boolean(to);
  }
  const SAID = { add: (n) => `${n} is added.`, remove: (n) => `${n} is removed.`, back: (n) => `${n} is back.`, main: (n) => `${n} is the main phase.`, move: (n, id) => `${n} moved to position ${set.phases.findIndex((p) => p.id === id) + 1}.` };
  // One edit: made, given to the page (`apply`), kept. Rows are drawn afresh only when the list itself changed. True when it was kept.
  async function edit(step, { part = 'label' } = {}) {
    if (busy) { repaint(); return false; }
    const name = nameOf(step.id);
    let next = step.set;
    if (apply) {
      busy = true;
      try { next = await apply(step); } finally { busy = false; }
    }
    if (!root.isConnected) return false;
    if (!next) { paint(); return false; }
    const order = (s) => s.phases.map((p) => p.id).join();
    const redraw = order(next) !== order(set);
    const at = set.phases.findIndex((p) => p.id === step.id);
    set = next;
    onChange(set, { kind: step.kind, id: step.id });
    if (redraw) drawRows();
    paint();
    if (redraw) focus(step.kind === 'remove' ? (set.phases[at] || set.phases[at - 1] || {}).id : step.id, step.kind === 'remove' ? 'menu' : part);
    if (SAID[step.kind]) say(SAID[step.kind](step.kind === 'remove' ? name : nameOf(step.id), step.id));
    return true;
  }
  function repaint() { drawRows(); paint(); }

  const add = async () => {
    const field = q('[data-new]');
    const next = withAdded(set, field.value, { rule, taken: taken() });
    if (next === set) { field.focus(); return; }
    if (await edit({ kind: 'add', id: next.phases.at(-1).id, set: next })) { field.value = ''; (field.disabled ? list.lastElementChild.querySelector('[data-label]') : field).focus(); } // ready for the next one
  };
  function menuFor(button, id) {
    const i = set.phases.findIndex((p) => p.id === id);
    const p = set.phases[i];
    openMenu(button, [
      ...(set.measure !== 'parallel' && !p.main ? [{ label: 'Make this the main phase', icon: 'star', onPick: () => edit({ kind: 'main', id, set: withMain(set, id) }) }] : []),
      ...menu(p, i),
      { label: 'Remove', icon: 'trash-can', danger: true, onPick: () => edit({ kind: 'remove', id, set: withoutPhase(set, id) }) },
    ]);
  }
  root.addEventListener('click', (event) => {
    const t = event.target.closest('button');
    if (!t || !root.contains(t)) return;
    if (t.matches('[data-add]')) { add(); return; }
    if (t.dataset.back) {
      const back = gone(set).find((p) => p.id === t.dataset.back);
      if (back) edit({ kind: 'back', id: back.id, phase: back, set: withPhases(set, [...set.phases, clean({ ...back, color: back.color || nextColour(set, rule) })]) });
      return;
    }
    const li = t.closest('.sdk-phase-set-row');
    if (!li) return;
    const { id } = li.dataset;
    const i = set.phases.findIndex((p) => p.id === id);
    if (t.dataset.move) { const to = i + (t.dataset.move === 'up' ? -1 : 1); edit({ kind: 'move', id, to, set: withMoved(set, id, to) }, { part: t.dataset.move }); } else if (t.matches('[data-menu]')) menuFor(t, id);
    else if (t.matches('[data-icon]')) openIconPicker({ anchor: t, icons: icons(), value: (phase(id) || {}).icon || '', label: `${nameOf(id)}: icon`, onPick: async (e) => { if (await edit({ kind: 'icon', id, set: withPhase(set, id, { icon: e.id }) })) nameRow(li); } });
  });
  root.addEventListener('input', (event) => {
    if (!event.target.matches('[data-label]')) return;
    const { id } = event.target.closest('.sdk-phase-set-row').dataset;
    edit({ kind: 'label', id, set: withPhase(set, id, { label: event.target.value }) });
  });
  root.addEventListener('change', (event) => {
    if (event.target.matches('[data-label]')) { nameRow(event.target.closest('.sdk-phase-set-row')); return; }
    if (event.target.matches('[data-measure]')) edit({ kind: 'measure', set: { ...set, measure: event.target.value } });
  });
  root.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('[data-new]')) { event.preventDefault(); add(); } });

  repaint();
  return { set: (next) => { set = copySet(next); repaint(); }, get: () => set, focus, row, repaint, say };
}
