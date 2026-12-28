// The rest of a template's pages (plan-templates-redesign.md, step 11b), beside Environment Basics and Experience Labels
// (/template-fields.js): the Default Workspace, Phases, Additional Reactions and Icons, and Modules. Like those, each part is
// drawn into a box as markup, read back as template fields, and wired once; a template that is not editable draws plain
// lines instead of fields. Nothing here talks to the server: the page decides where the fields go.
import { escapeHtml } from '/brand.js';
import { moreHtml } from '/settings-place.js';
import { listControl, readList, listClick, listWords } from '/list-rows.js';
import { colourFields } from '/colour-field.js';
import { layoutLine } from '/opens-with.js';
import { tabListHtml, tabListClick, readTabList, sharedCards, opensOnHtml, readOpensOn } from '/tab-list.js';
import { workspacesOf } from './layout-ids.js';

const e = escapeHtml;
const cap = (s) => (s ? s[0].toLocaleUpperCase('en') + s.slice(1) : s);
const iconTag = (name) => `<i class="fa-solid fa-${e(name)} fa-fw" aria-hidden="true"></i>`;
const line = (label, value) => `<div class="tf-line"><dt>${e(label)}</dt><dd>${value}</dd></div>`;
const slug = (text) => String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// The planners sit together under "Plans" (decision 46): they are alternatives.
export const PLANNER_IDS = ['travel', 'schedule', 'goals'];
// `parallel` (plan-progress-tracks.md, step 4): the phases are bars side by side, so the Main choice is hidden under it (a saved
// main stays), and Set up has no dates or Done switches.
// Under dates, goals and progress the phases have dates too, and work that names one shows its pace (plan-phase-pace.md, decision 2).
const PACE = 'Work that names a phase shows whether it is on pace for its dates.';
const MEASURES = [['dates', 'Dates', `Each phase has dates, set in Set up. ${PACE}`], ['goals', 'Goals', `A phase is done when every planner entry and task that names it is done. One nothing names has a Done switch in Set up. ${PACE}`], ['progress', 'Progress', `Each phase has a Done switch in Set up. ${PACE}`], ['parallel', 'Side by side', 'Each phase is its own bar. Tasks and planner entries that name it fill it.']];
export const measureName = (m) => (MEASURES.find(([v]) => v === m) || MEASURES[0])[1];

// The modules a template can offer, { id, name, icon }: what `catalog` holds (the installed and the built-in ones), in order.
// Whether the template offers one: it is listed.
export const offers = (t, id) => !t || (isObject(t.modules) && Object.hasOwn(t.modules, id));
const entryOf = (t, id) => (t && isObject(t.modules) && isObject(t.modules[id]) ? t.modules[id] : {});

// --- Default Workspace ----------------------------------------------------------------------------------------------------
// The template's first version of its shared workspaces (plan-shared-workspaces.md, decision 13 and step 6): `workspace.shared`,
// each a name, a shape and its modules, which a new space gets as tabs for everyone; and the tab list: which workspaces a new
// space shows and in what order (/tab-list.js), its shared ones among the modules' own, and what the space opens on above it.
// A workspace shown here is shown for everyone: nobody can hide it (decision 9). The shared workspaces are drawn here in plain
// words as a place (`data-tw-shared`, the list as JSON) for the page to mount the cards with the layout picker in
// (template-layout.js mountTemplateWorkspaces), which keep their own markup: a save reads what they hold (readWorkspace).
const sharedOf = (w) => (w && Array.isArray(w.shared) ? w.shared.filter((s) => isObject(s) && typeof s.name === 'string' && typeof s.shape === 'string' && Array.isArray(s.areas)) : []);
// A shared workspace in plain words: its name, then its shape and the modules in it, by the names `nameOf` gives.
export function layoutWords(layout, { nameOf = (id) => id, word }) {
  if (!layout) return `None: a new ${word('space')} has only the ${word('module', { many: true })}' own workspaces.`;
  return layoutLine({ layout, nameOf, space: word('space') });
}
export function workspaceHtml(t, { editable, catalog, word }) {
  const w = (t && t.workspace) || {};
  const shared = sharedOf(w);
  // The template's own name for a module, as the Modules page shows it, else the catalog's.
  const nameOf = (id) => entryOf(t, id).name || (catalog.find((x) => x.id === id) || { name: id }).name;
  const words = shared.length ? shared.map((s) => `<p><strong>${e(s.name)}</strong>: ${e(layoutWords(s, { nameOf, word }))}</p>`).join('') : `<p>${e(layoutWords(null, { nameOf, word }))}</p>`;
  // Each helper one short line (plan-settings-cleanup.md, decision 6), the rest behind More.
  const sharedMore = moreHtml(`<p>They are the same for everyone. A ${e(word('moderator'))} can change them in the ${e(word('space'))} later. Each person's own arrangement of one is kept once they change it.</p>`);
  const sharedBox = `<div class="tp-shared-box" data-tw-shared="${e(JSON.stringify(shared))}">${words}</div>`;
  const tabsMore = moreHtml(`<p>${e(word('guest', { many: true, cap: true }))} open on the first shared one. A pinned workspace is shown for everyone; nobody can hide it.</p>`);
  const list = { editable, workspaces: workspacesOf(catalog), shared: sharedCards(shared), listed: t && t.modules };
  const opens = `<section class="sdk-section"><h4 class="sdk-section-title">Entering</h4>${opensOnHtml(t && t.opensOn, w.tabs, list)}</section>`;
  const tabs = `<section class="sdk-section"><h4 class="sdk-section-title">Tabs</h4><span class="sdk-hint">The tabs of a new ${e(word('space'))}, first to last.</span>${tabsMore}<div data-tw-tabs>${tabListHtml(w.tabs, list)}</div></section>`;
  return `<section class="sdk-section"><h4 class="sdk-section-title">Shared workspaces</h4><span class="sdk-hint">The workspaces a new ${e(word('space'))} starts with.</span>${sharedMore}${sharedBox}</section>${opens}${tabs}`;
}
// The Default Workspace's fields: the shared workspaces the cards hold (each with a name and a whole shape; template-layout.js
// draws them), the tab list and what a space opens on (`opensOn`; the server takes one that names a row of the list, so the list then goes whole).
export function readWorkspace(root, { editing = true } = {}) {
  const shared = [...root.querySelectorAll('[data-tw-key]')].map((card) => {
    let record = null;
    try { const held = card.querySelector('[data-tw-layout]')?.dataset.twLayout; record = held ? JSON.parse(held) : null; } catch { record = null; }
    const name = (card.querySelector('[data-tw-name]')?.value || '').trim();
    const icon = card.dataset.twIcon || '';
    return record && typeof record.shape === 'string' && Array.isArray(record.areas) && name ? { name, ...(icon ? { icon } : {}), shape: record.shape, areas: record.areas } : null;
  }).filter(Boolean);
  const opensOn = readOpensOn(root);
  const tabs = readTabList(root, { whole: Boolean(opensOn) });
  const workspace = { ...(shared.length || root.querySelector('[data-tw-key], [data-tw-add]') ? { shared } : {}), ...(tabs ? { tabs } : {}) };
  return { workspace: Object.keys(workspace).length ? workspace : (editing ? null : {}), ...(opensOn === undefined ? {} : { opensOn }) };
}

// --- Where a template's problems are shown (the host console's editor) ------------------------------------------------------
// The server answers `problems` (sentences) and beside them `parts`: parts[i] is the template field problems[i] is about
// (`workspace` for the layout, `phases`, `call` ...), or null. A problem the server marks goes under that field; one it does
// not (null, or no `parts` at all) is placed by its first word where that names a field ('"call" takes only ...',
// 'phases[1].id ...'). `fields` lists the fields the page has a list for; any other problem has part null (the list at the
// top). The same sentence is shown once. Answers [{ text, part }], in the server's order.
export function problemPlaces(problems, fields = [], marks = []) {
  const out = [];
  (Array.isArray(problems) ? problems : []).forEach((p, i) => {
    const text = typeof p === 'string' ? p : '';
    if (!text || out.some((o) => o.text === text)) return;
    const mark = Array.isArray(marks) && typeof marks[i] === 'string' && marks[i] ? marks[i] : null;
    const named = mark || (text.match(/^"?([A-Za-z]+)/) || [])[1] || '';
    out.push({ text, part: fields.includes(named) ? named : null });
  });
  return out;
}

// --- Phases -----------------------------------------------------------------------------------------------------------------
// A phase's colour (decision 32): its own, else its place's default (Phases.colorOf), so a new row starts on its default and a save stores it.
const phaseColour = (p, i) => (globalThis.Phases ? globalThis.Phases.colorOf(p, i) : (/^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color.toLowerCase() : ''));
const phaseRow = (p, i, measure) => `<div class="tp-phase" data-tp-phase="${e(p.id || '')}">`
  + `<label class="sdk-field sdk-field-wide"><span class="sdk-label">Name</span><input type="text" data-tp-label maxlength="40" autocomplete="off" value="${e(p.label || '')}"></label>`
  + `<div class="sdk-field sdk-field-wide tp-phase-colour"><span class="sdk-label">Colour</span><input type="text" data-colour-field data-tp-color aria-label="Colour" value="${e(phaseColour(p, i))}"></div>`
  + `<label class="sdk-field sdk-field-wide"><span class="sdk-label">Icon</span><input type="text" data-tp-icon maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" value="${e(p.icon || '')}" placeholder="Font Awesome name"></label>`
  + `<label class="sdk-choice-row tp-main"${measure === 'parallel' ? ' hidden' : ''}><input type="checkbox" data-tp-main${p.main ? ' checked' : ''}><span class="sdk-choice-text">Main</span></label>`
  + `<span class="tp-actions"><button class="btn btn-small" type="button" data-tp-up aria-label="Move earlier" data-tip="Move earlier">&uarr;</button><button class="btn btn-small" type="button" data-tp-down aria-label="Move later" data-tip="Move later">&darr;</button><button class="btn btn-small btn-danger" type="button" data-tp-remove>Remove</button></span></div>`;
export function phasesHtml(t, { editable, word }) {
  const phases = Array.isArray(t && t.phases) ? t.phases : [];
  const measure = (t && t.phaseMeasure) || 'dates';
  const about = (MEASURES.find(([v]) => v === measure) || MEASURES[0])[2];
  if (!editable) {
    const list = phases.length ? `<ol class="tp-phase-list">${phases.map((p, i) => `<li><span class="tp-phase-swatch" style="--tint: ${e(phaseColour(p, i))}" aria-hidden="true"></span>${p.icon ? `${iconTag(p.icon)} ` : ''}${e(p.label)}${p.main && measure !== 'parallel' ? ' <span class="sdk-status" data-tone="neutral">Main</span>' : ''}</li>`).join('')}</ol>` : '<p class="sdk-card-sub">No phases.</p>';
    // With no phases there is nothing to measure, so the page says only that (the saved measure stays).
    return `${phases.length ? `<dl class="tf-read">${line('Measured by', `${e(measureName(measure))}. <span class="sdk-card-sub">${e(about)}</span>`)}</dl>` : ''}<section class="sdk-section"><h4 class="sdk-section-title">Phases</h4>${list}</section>`;
  }
  const options = MEASURES.map(([v, l]) => `<option value="${v}"${v === measure ? ' selected' : ''}>${e(l)}</option>`).join('');
  // What the chosen measure means is long help, behind More beside the choice; the list's helper is one line, and the main
  // phase's sentence (hidden side by side) is its own line under it.
  return `<section class="sdk-section" data-tp-measure-box${phases.length ? '' : ' hidden'}><h4 class="sdk-section-title">Measured by</h4><div class="sdk-field"><span class="sdk-label" aria-hidden="true">What tells a phase is done</span><select data-tp-measure aria-label="What tells a phase is done">${options}</select>`
    + `${moreHtml(`<p data-tp-measure-about>${e(about)}</p>`)}</div></section>`
    + `<section class="sdk-section"><h4 class="sdk-section-title">Phases</h4><span class="sdk-hint">In order, up to 12 phases.</span><span class="sdk-hint" data-tp-main-hint${measure === 'parallel' ? ' hidden' : ''}>The main one is what the ${e(word('space'))} is about.</span><div class="tp-phases" data-tp-list>${phases.map((p, i) => phaseRow(p, i, measure)).join('')}</div>`
    + `<span class="sdk-hint" data-tp-none${phases.length ? ' hidden' : ''}>No phases, so ${e(word('space', { a: true }))} of this template has no phase strip.</span>`
    + `<div class="row"><button class="btn btn-small" type="button" data-tp-add>Add a phase</button></div></section>`;
}
// With no phase rows there is no strip to measure, so the measure is hidden (its saved value stays) and a plain line says so.
// The same line and rule as the host console's template editor (host-templates.js, showMeasure).
// Side by side (`parallel`) hides the Main choice and its sentence, following the select as it changes (a saved main stays checked).
function showMeasure(root) {
  const none = root.querySelector('[data-tp-list]').childElementCount === 0;
  root.querySelector('[data-tp-none]').hidden = !none;
  root.querySelector('[data-tp-measure-box]').hidden = none;
  const measure = root.querySelector('[data-tp-measure]')?.value || 'dates';
  const about = root.querySelector('[data-tp-measure-about]');
  if (about) about.textContent = (MEASURES.find(([v]) => v === measure) || MEASURES[0])[2];
  const side = measure === 'parallel';
  for (const main of root.querySelectorAll('.tp-main')) main.hidden = side;
  const hint = root.querySelector('[data-tp-main-hint]');
  if (hint) hint.hidden = side;
}
export function readPhases(root, { editing = true } = {}) {
  const seen = new Set();
  const phases = [...root.querySelectorAll('[data-tp-phase]')].map((row) => {
    const label = row.querySelector('[data-tp-label]').value.trim();
    const icon = row.querySelector('[data-tp-icon]').value.trim().replace(/^fa-/, '');
    let id = row.dataset.tpPhase || slug(label).replace(/^[^a-z]+/, '') || 'phase';
    while (seen.has(id)) id = `${id.slice(0, 28)}-${Math.random().toString(36).slice(2, 5)}`;
    seen.add(id);
    const color = (row.querySelector('[data-tp-color]')?.value || '').trim().toLowerCase();
    return { id, label, ...(row.querySelector('[data-tp-main]').checked ? { main: true } : {}), ...(icon ? { icon } : {}), ...(/^#[0-9a-f]{6}$/.test(color) ? { color } : {}) };
  }).filter((p) => p.label);
  const measure = root.querySelector('[data-tp-measure]')?.value || 'dates';
  return { phases: phases.length ? phases : (editing ? null : []), phaseMeasure: measure };
}

// --- Additional Reactions and Icons -----------------------------------------------------------------------------------------
// `set`: { reactions: [{ glyph, label }], icons: [{ id, classes, label }] }, the environment's set, shown read only and folded
// (on the host console, the built-in lists an environment's set starts as). `whose`: who the set is, said by the page in its own
// words ("the Trip group"; on the console, which has no environment, "an environment").
// The note for an addition the environment's set already has lives inside its row, so Remove takes it away, and a screen reader
// hears which row it is (the hidden name in front). It is shown or hidden as the row is typed (markDup, from the list's data).
const dupSlot = '<p class="sdk-hint tp-dropped" data-tp-dropped hidden></p>';
const reactionRow = (r) => `<div class="reaction-row tp-reaction" data-tr-id="${e(r.id || '')}"><input class="reaction-glyph" type="text" maxlength="8" value="${e(r.glyph || '')}" placeholder="🙂" aria-label="Emoji"><input class="reaction-label" type="text" maxlength="40" value="${e(r.label && r.label !== r.glyph ? r.label : '')}" placeholder="Label" aria-label="Label"><button class="btn btn-small btn-danger" type="button" data-tr-remove>Remove</button>${dupSlot}</div>`;
const iconRow = (name) => `<div class="reaction-row tp-icon" data-ti-row><span class="icon-preview" aria-hidden="true">${name ? iconTag(name) : ''}</span><input class="reaction-label" type="text" data-ti-name maxlength="40" value="${e(name || '')}" placeholder="Font Awesome name, such as dice" aria-label="Icon, a Font Awesome name" autocapitalize="off" spellcheck="false"><button class="btn btn-small btn-danger" type="button" data-ti-remove>Remove</button>${dupSlot}</div>`;
const chipsOf = (list, draw) => `<div class="tp-chips">${list.length ? list.map(draw).join('') : '<span class="sdk-card-sub">None</span>'}</div>`;
export const setReactionChips = (list) => chipsOf(list, (r) => `<span class="tp-chip" data-tip="${e(r.label || '')}">${e(r.glyph)}</span>`);
export const setIconChips = (list) => chipsOf(list, (i) => `<span class="tp-chip" data-tip="${e(i.label || i.id)}"><i class="${e(i.classes)} fa-fw" aria-hidden="true"></i></span>`);
// What the sentence under each list says, and the fold's heading.
export const addedOnTop = (whose) => `Added on top of ${whose}'s set.`;
// `starts`: the built-in lists an environment's set starts as (the console), not a set that is read now.
// On the shared More disclosure (.sdk-more), worded with the set's name and count.
export const setFoldHtml = (whose, n, chips, { starts = false } = {}) => moreHtml(chips, { label: starts ? `${cap(whose)}'s set starts as these (${n})` : `${cap(whose)}'s set (${n})` });
export function additionsHtml(t, { editable, set, whose }) {
  const reactions = Array.isArray(t && t.reactions) ? t.reactions : [];
  const icons = Array.isArray(t && t.iconSet) ? t.iconSet : [];
  const setReactions = (set && set.reactions) || [];
  const setIcons = (set && set.icons) || [];
  const fold = (list, chips) => (set ? setFoldHtml(whose, list.length, chips) : '');
  // An addition the environment's set already has is dropped when the lists are joined; say so beside it (nothing saved changes).
  const dupNote = `Already in ${whose}'s set, not added again.`;
  const hasR = (r) => Boolean(set) && setReactions.some((x) => x.id === r.id || x.glyph === r.glyph);
  const hasI = (name) => Boolean(set) && setIcons.some((x) => x.id === name);
  const dupData = (pairs) => (set ? ` data-dup="${e(JSON.stringify(pairs))}" data-dup-note="${e(dupNote)}"` : '');
  const noteLine = (text) => `<p class="sdk-card-sub tp-dropped">${text ? `${e(text)} ` : ''}${e(dupNote)}</p>`;
  const said = `<span class="sdk-hint">${e(addedOnTop(whose))}</span>${editable ? '<span class="sdk-hint">Up to 40 reactions and 60 icons.</span>' : ''}`;
  const reactionSet = fold(setReactions, setReactionChips(setReactions));
  const iconSet = fold(setIcons, setIconChips(setIcons));
  if (!editable) {
    return `<section class="sdk-section"><h4 class="sdk-section-title">Reactions this template adds</h4>${said}${chipsOf(reactions, (r) => `<span class="tp-chip" data-tip="${e(r.label || '')}">${e(r.glyph)}</span>`)}${reactions.filter(hasR).map((r) => noteLine(r.glyph)).join('')}${reactionSet}</section>`
      + `<section class="sdk-section"><h4 class="sdk-section-title">Icons this template adds</h4><span class="sdk-hint">${e(addedOnTop(whose))}</span>${chipsOf(icons, (n) => `<span class="tp-chip" data-tip="${e(n)}">${iconTag(n)}</span>`)}${icons.filter(hasI).map((n) => noteLine(n)).join('')}${iconSet}</section>`;
  }
  return `<section class="sdk-section"><h4 class="sdk-section-title">Reactions this template adds</h4>${said}<div class="reactions-list" data-tr-list${dupData(setReactions.map((x) => [x.id, x.glyph]))}>${reactions.map(reactionRow).join('')}</div><div class="row"><button class="btn btn-small" type="button" data-tr-add>Add a reaction</button></div>${reactionSet}</section>`
    + `<section class="sdk-section"><h4 class="sdk-section-title">Icons this template adds</h4><span class="sdk-hint">${e(addedOnTop(whose))}</span><div class="reactions-list" data-ti-list${dupData(setIcons.map((x) => [x.id]))}>${icons.map(iconRow).join('')}</div><div class="row"><button class="btn btn-small" type="button" data-ti-add>Add an icon</button></div>${iconSet}</section>`;
}
// Show or hide a row's note, and name the row in it. A reaction repeats the set's by id or by emoji; an icon by name.
export function markDup(row) {
  const list = row.closest('[data-dup]');
  const note = row.querySelector('[data-tp-dropped]');
  if (!list || !note) return;
  const pairs = JSON.parse(list.dataset.dup);
  const isReaction = row.classList.contains('tp-reaction');
  let name;
  let dup;
  if (isReaction) {
    const glyph = row.querySelector('.reaction-glyph').value.trim();
    const id = row.dataset.trId || '';
    name = row.querySelector('.reaction-label').value.trim() || glyph;
    dup = Boolean(glyph) && pairs.some(([i, g]) => g === glyph || (id && i === id));
  } else {
    name = row.querySelector('[data-ti-name]').value.trim().replace(/^fa-/, '');
    dup = Boolean(name) && pairs.some(([i]) => i === name);
  }
  note.hidden = !dup;
  note.innerHTML = dup ? `<span class="visually-hidden">${e(name)}: </span>${e(list.dataset.dupNote)}` : '';
}
export function markAllDups(root) { for (const row of root.querySelectorAll('.tp-reaction, [data-ti-row]')) markDup(row); }
export function readAdditions(root, { editing = true } = {}) {
  const used = new Set();
  const reactions = [...root.querySelectorAll('.tp-reaction')].map((row) => {
    const glyph = row.querySelector('.reaction-glyph').value.trim();
    const label = row.querySelector('.reaction-label').value.trim();
    let id = row.dataset.trId || slug(label) || slug(glyph);
    if (!id || used.has(id)) id = `r${Math.random().toString(36).slice(2, 8)}`;
    used.add(id);
    return { id, glyph, ...(label ? { label } : {}) };
  }).filter((r) => r.glyph);
  const icons = [...new Set([...root.querySelectorAll('[data-ti-name]')].map((i) => i.value.trim().replace(/^fa-/, '')).filter(Boolean))];
  return { reactions: reactions.length ? reactions : (editing ? null : []), iconSet: icons.length ? icons : (editing ? null : []) };
}

// --- Modules ----------------------------------------------------------------------------------------------------------------
// One row per catalog module: whether the template offers it, its name and icon, the settings it
// marks (driven: set here and nobody changes them; default: seeded here, the owner may change them) and its starter content.
// `catalog`: [{ id, name, icon, settings: [{ key, label, type, scope, template, options?, min?, max? }], labels: { key: { one, many } },
// starter }]. `word(key, opts)` is the page's words.
const markName = (m) => (m === 'driven' ? 'Driven' : 'Default');
const markAbout = (m, word) => (m === 'driven' ? `Set here. Nobody changes it in a ${word('space')}.` : `Starts like this. The ${word('owner')} may change it.`);
const scopeName = (scope, word) => (scope === 'space' ? `In each ${word('space')}` : scope === 'person' ? 'For each person' : `For the whole ${word('environment')}`);
const settingsOf = (m) => (Array.isArray(m.settings) ? m.settings.filter((d) => d && (d.template === 'driven' || d.template === 'default')) : []);
const optionLabel = (def, v) => ((def.options || []).find((o) => o.value === v) || {}).label || String(v);
function valueText(def, v) {
  if (v === undefined) return '<span class="sdk-card-sub">Its own</span>';
  if (def.type === 'boolean') return v ? 'On' : 'Off';
  if (def.type === 'choice') return e(optionLabel(def, v));
  if (def.type === 'list') return e(listWords(v));
  return e(String(v));
}
function settingControl(def, v, set) {
  const key = e(def.key);
  const off = set ? '' : ' disabled';
  if (def.type === 'boolean') return `<label class="tp-switch"><input type="checkbox" class="sdk-switch" role="switch" data-ts-value="${key}" aria-label="${e(def.label)}"${v === true || (v === undefined && def.default === true) ? ' checked' : ''}${off}></label>`;
  if (def.type === 'choice') return `<select data-ts-value="${key}" aria-label="${e(def.label)}"${off}>${(def.options || []).map((o) => `<option value="${e(o.value)}"${(v === undefined ? def.default : v) === o.value ? ' selected' : ''}>${e(o.label)}</option>`).join('')}</select>`;
  if (def.type === 'number') return `<input type="number" data-ts-value="${key}" aria-label="${e(def.label)}" value="${e(v === undefined ? (def.default ?? '') : v)}"${def.min !== undefined ? ` min="${def.min}"` : ''}${def.max !== undefined ? ` max="${def.max}"` : ''} step="any"${off}>`;
  if (def.type === 'color') return `<input type="text" data-colour-field data-ts-value="${key}" aria-label="${e(def.label)}" value="${e(/^#[0-9a-f]{6}$/i.test(v === undefined ? def.default : v) ? (v === undefined ? def.default : v) : '#000000')}"${off}>`;
  if (def.type === 'list') return `<div class="tp-list"${set ? '' : ' inert'}>${listControl({ ...def, value: Array.isArray(v) ? v : (Array.isArray(def.default) ? def.default : []) })}</div>`;
  return `<input type="text" data-ts-value="${key}" aria-label="${e(def.label)}" maxlength="${def.maxLength || 100}" value="${e(v === undefined ? (def.default ?? '') : v)}"${off}>`;
}
// The modules a template's shared workspaces put in an area.
const layoutUses = (t) => sharedOf(t && t.workspace).flatMap((l) => l.areas.filter((id) => typeof id === 'string' && id));
// Beside an offered module a shared workspace uses: unticking it says so at once, before saving (the server refuses it).
export const LAYOUT_USES_NOTE = 'A shared workspace on the Default Workspace page uses this. Take it out of that workspace first, or this page won\'t save.';
function moduleRow(t, m, { editable, word }) {
  const entry = entryOf(t, m.id);
  const used = editable && layoutUses(t).includes(m.id);
  const noteId = `tm-uses-${e(m.id)}`;
  const on = offers(t, m.id);
  const settings = settingsOf(m);
  const starterCount = isObject(entry.starter) ? Object.keys(entry.starter).length : 0;
  const shown = entry.name || m.name;
  const pieces = [];
  if (settings.length) pieces.push(`${settings.length} setting${settings.length === 1 ? '' : 's'}`);
  if (starterCount) pieces.push('starter content');
  const head = editable
    ? `<label class="tp-offer sdk-choice-row"><input type="checkbox" data-tm-offer${on ? ' checked' : ''}${m.id === 'chat' ? ' disabled' : ''} aria-label="${e(`Offer ${m.name}`)}"${used ? ` aria-describedby="${noteId}"` : ''}><span class="sdk-choice-text"><strong>${iconTag(entry.icon || m.icon || 'puzzle-piece')} ${e(shown)}</strong></span></label>`
    : `<span class="tp-offer"><strong>${iconTag(entry.icon || m.icon || 'puzzle-piece')} ${e(shown)}</strong> <span class="sdk-status" data-tone="${on ? 'ok' : 'neutral'}">${on ? 'Offered' : 'Not offered'}</span></span>`;
  const nameFields = editable
    ? `<div class="sdk-section"><label class="sdk-field"><span class="sdk-label">Shown as</span><input type="text" data-tm-name maxlength="40" autocomplete="off" value="${e(entry.name || '')}" placeholder="${e(m.name)}"></label>`
      + `<label class="sdk-field"><span class="sdk-label">Icon</span><span class="icon-field"><i class="fa-solid fa-${e(entry.icon || m.icon || 'puzzle-piece')} fa-fw" data-tm-preview aria-hidden="true"></i><input type="text" data-tm-icon maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" value="${e(entry.icon || '')}" placeholder="${e(m.icon || 'puzzle-piece')}" aria-label="${e(`${m.name}: icon, a Font Awesome name`)}"></span></label></div>`
    : `<dl class="tf-read">${line('Shown as', e(shown))}${line('Icon', `${iconTag(entry.icon || m.icon || 'puzzle-piece')} ${entry.icon ? e(entry.icon) : '<span class="sdk-card-sub">Its own</span>'}`)}</dl>`;
  const settingBlock = settings.length ? `<h4>Settings</h4><div class="tp-settings">${settings.map((def) => {
    const given = entry.settings && Object.hasOwn(entry.settings, def.key);
    const v = given ? entry.settings[def.key] : undefined;
    const tail = `<span class="sdk-status" data-tone="${def.template === 'driven' ? 'warn' : 'neutral'}">${markName(def.template)}</span>`;
    const about = `${markAbout(def.template, word)} ${scopeName(def.scope, word)}.`;
    if (!editable) return `<div class="tp-setting" data-mark="${def.template}"><span class="tp-setting-name">${e(def.label)} ${tail}</span><span class="tp-setting-value">${valueText(def, v)}</span><span class="sdk-card-sub tp-setting-about">${e(about)}</span></div>`;
    return `<div class="tp-setting${def.type === 'list' ? ' tp-setting-list' : ''}" data-mark="${def.template}" data-ts="${e(def.key)}"><label class="sdk-choice-row tp-setting-set"><input type="checkbox" data-ts-set aria-label="${e(`This template sets ${def.label}`)}"${given ? ' checked' : ''}><span class="sdk-choice-text">${e(def.label)} ${tail}</span></label><span class="tp-setting-value">${settingControl(def, v, given)}</span><span class="sdk-card-sub tp-setting-about">${e(about)}</span></div>`;
  }).join('')}</div>` : '';
  const starterBlock = starterCount ? `<h4>Starter content</h4>${editable
    ? `<label class="sdk-choice-row"><input type="checkbox" data-tm-starter checked><span class="sdk-choice-text">Keep the starter content (${starterCount} ${starterCount === 1 ? 'object' : 'objects'}, made once when a ${e(word('space'))} is made)</span></label>`
    : `<p class="sdk-card-sub">${starterCount} ${starterCount === 1 ? 'object' : 'objects'}, made once when a ${e(word('space'))} is made.</p>`}` : '';
  const more = nameFields + settingBlock + starterBlock;
  return `<details class="tp-module" data-tm="${e(m.id)}"><summary class="tp-module-head">${head}<span class="sdk-card-sub tp-module-sum">${e(pieces.join(', '))}</span>${used ? `<span class="tp-layout-missing tp-uses" id="${noteId}" data-tm-uses role="status"></span>` : ''}</summary><div class="tp-module-body">${more}</div></details>`;
}
export function modulesHtml(t, { editable, catalog, word }) {
  const plain = catalog.filter((m) => !PLANNER_IDS.includes(m.id));
  const plans = catalog.filter((m) => PLANNER_IDS.includes(m.id));
  const group = (title, hint, more, list) => (list.length ? `<section class="sdk-section"><h4 class="sdk-section-title">${e(title)}</h4>${hint ? `<span class="sdk-hint">${hint}</span>` : ''}${more ? moreHtml(`<p>${more}</p>`) : ''}<div class="tp-modules">${list.map((m) => moduleRow(t, m, { editable, word })).join('')}</div></section>` : '');
  return group(word('module', { many: true, cap: true }), editable ? `Tick the ${e(word('module', { many: true }))} this template sets up.` : '', editable ? `Which ${e(word('module', { many: true }))} are on is set for the ${e(word('environment'))}, not by the template.` : '', plain)
    + group('Plans', 'Alternatives: a template offers the planner that fits.', '', plans);
}
export function readModules(root, t, { editing = true } = {}) {
  const modules = {};
  for (const row of root.querySelectorAll('[data-tm]')) {
    const id = row.dataset.tm;
    if (!row.querySelector('[data-tm-offer]').checked) continue;
    const old = entryOf(t, id);
    const out = {};
    const name = row.querySelector('[data-tm-name]').value.trim();
    const icon = row.querySelector('[data-tm-icon]').value.trim().replace(/^fa-/, '');
    if (name) out.name = name;
    if (icon) out.icon = icon;
    const settings = {};
    for (const s of row.querySelectorAll('[data-ts]')) {
      if (!s.querySelector('[data-ts-set]').checked) continue;
      const listBox = s.querySelector('[data-list-setting]');
      if (listBox) { settings[s.dataset.ts] = readList(listBox); continue; }
      const input = s.querySelector('[data-ts-value]');
      if (!input) continue;
      settings[s.dataset.ts] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
    }
    if (Object.keys(settings).length) out.settings = settings;
    if (isObject(old.labels) && Object.keys(old.labels).length) out.labels = old.labels; // the words are on Experience Labels
    const keep = row.querySelector('[data-tm-starter]');
    if (keep && keep.checked && isObject(old.starter)) out.starter = old.starter;
    modules[id] = out;
  }
  if (!Object.hasOwn(modules, 'chat')) modules.chat = {};
  return { modules };
}

// --- Experience Labels: the words each module lets a template rename ---------------------------------------------------------
// Under each offered module's name, one row per word the module declares (its manifest `labels`). A word left blank reads the
// module's own. Saved with the template's `modules` (the module's other parts are kept as they are), by `readModuleLabels`.
function labelRows(m, entry, editable) {
  return Object.entries(m.labels).map(([key, own]) => {
    const w = (entry.labels && entry.labels[key]) || null;
    const name = cap(key);
    if (!editable) return line(name, w ? `${e(w.one)} / ${e(w.many)}` : `<span class="sdk-card-sub">${e(own.one)} / ${e(own.many)}, the usual</span>`);
    return `<div class="tf-word" data-tm-label="${e(key)}" role="group" aria-label="${e(`${m.name}: ${name}`)}"><strong class="tf-word-name">${e(name)}</strong>`
      + `<label><span class="sdk-label">Singular</span><input type="text" data-tm-part="one" maxlength="30" autocomplete="off" spellcheck="false" value="${e(w ? w.one : '')}" placeholder="${e(own.one)}" aria-label="${e(`${m.name}: ${name}, singular`)}"></label>`
      + `<label><span class="sdk-label">Plural</span><input type="text" data-tm-part="many" maxlength="30" autocomplete="off" spellcheck="false" value="${e(w ? w.many : '')}" placeholder="${e(own.many)}" aria-label="${e(`${m.name}: ${name}, plural`)}"></label><span></span></div>`;
  }).join('');
}
export function moduleLabelsHtml(t, { editable, catalog, word }) {
  const mods = catalog.filter((m) => isObject(m.labels) && Object.keys(m.labels).length && offers(t, m.id));
  if (!mods.length) return '';
  const groups = mods.map((m) => {
    const entry = entryOf(t, m.id);
    const rows = labelRows(m, entry, editable);
    return `<section class="tp-label-group" data-tml="${e(m.id)}" aria-label="${e(entry.name || m.name)}"><h4>${iconTag(entry.icon || m.icon || 'puzzle-piece')} ${e(entry.name || m.name)}</h4>${editable ? `<div class="tf-words">${rows}</div>` : `<dl class="tf-read">${rows}</dl>`}</section>`;
  }).join('');
  return `<section class="sdk-section tp-module-labels"><h4 class="sdk-section-title">${e(word('module', { cap: true }))} words</h4><span class="sdk-hint">What each ${e(word('module'))} calls the things it holds.</span>${moreHtml(`<p>Such as an event or a task.${editable ? ' Leave a word blank for the usual one. Give both the singular and the plural.' : ''}</p>`)}${groups}</section>`;
}
// The template's `modules` with each module's words as the fields say: `{ modules }`, or {} when the page drew none of them (no module
// the template lists has words). A module the page did not draw is kept as it is.
export function readModuleLabels(root, t) {
  const groups = [...root.querySelectorAll('[data-tml]')];
  if (!groups.length || !isObject(t && t.modules)) return {};
  const modules = {};
  for (const [id, entry] of Object.entries(t.modules)) modules[id] = isObject(entry) ? { ...entry } : {};
  for (const g of groups) {
    const id = g.dataset.tml;
    if (!Object.hasOwn(modules, id)) continue;
    const labels = {};
    for (const l of g.querySelectorAll('[data-tm-label]')) {
      const one = l.querySelector('[data-tm-part="one"]').value.trim();
      const many = l.querySelector('[data-tm-part="many"]').value.trim();
      if (one || many) labels[l.dataset.tmLabel] = { one, many };
    }
    if (Object.keys(labels).length) modules[id].labels = labels; else delete modules[id].labels;
  }
  return { modules };
}
// After a page that holds colour settings or list settings is drawn: the colour picker on each colour field.
export const upgradeLists = (root) => colourFields(root);

// Behaviour of the pages' fields in `root` (call once; the fields can be drawn again inside it).
export function wirePages(root) {
  root.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.closest('[data-list-setting]')) { listClick(ev); return; }
    if (tabListClick(ev)) return;
    const phase = t.closest('[data-tp-phase]');
    if (phase && t.closest('[data-tp-remove]')) { phase.remove(); showMeasure(root); }
    else if (phase && t.closest('[data-tp-up]') && phase.previousElementSibling) phase.parentElement.insertBefore(phase, phase.previousElementSibling);
    else if (phase && t.closest('[data-tp-down]') && phase.nextElementSibling) phase.parentElement.insertBefore(phase.nextElementSibling, phase);
    else if (t.closest('[data-tp-add]')) {
      const list = root.querySelector('[data-tp-list]');
      if (list.children.length >= 12) return;
      list.insertAdjacentHTML('beforeend', phaseRow({}, list.children.length, root.querySelector('[data-tp-measure]')?.value));
      colourFields(list.lastElementChild);
      showMeasure(root);
      list.lastElementChild.querySelector('[data-tp-label]').focus();
    } else if (t.closest('[data-tr-remove]')) t.closest('.tp-reaction').remove();
    else if (t.closest('[data-tr-add]')) { root.querySelector('[data-tr-list]').insertAdjacentHTML('beforeend', reactionRow({})); root.querySelector('[data-tr-list]').lastElementChild.querySelector('.reaction-glyph').focus(); }
    else if (t.closest('[data-ti-remove]')) t.closest('[data-ti-row]').remove();
    else if (t.closest('[data-ti-add]')) { root.querySelector('[data-ti-list]').insertAdjacentHTML('beforeend', iconRow('')); root.querySelector('[data-ti-list]').lastElementChild.querySelector('[data-ti-name]').focus(); }
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.matches('[data-tm-offer]')) {
      const uses = ev.target.closest('[data-tm]')?.querySelector('[data-tm-uses]');
      if (uses) uses.textContent = ev.target.checked ? '' : LAYOUT_USES_NOTE;
    }
    const set = ev.target.closest('[data-ts-set]');
    if (set) {
      for (const input of set.closest('[data-ts]').querySelectorAll('[data-ts-value]')) input.disabled = !set.checked;
      for (const list of set.closest('[data-ts]').querySelectorAll('.tp-list')) list.inert = !set.checked; // a list is not one field: all of it goes off
    }
    if (ev.target.matches('[data-tp-main]') && ev.target.checked) for (const other of root.querySelectorAll('[data-tp-main]')) if (other !== ev.target) other.checked = false; // one main phase
    if (ev.target.matches('[data-tp-measure]')) showMeasure(root);
  });
  root.addEventListener('input', (ev) => {
    const addRow = ev.target.closest('.tp-reaction, [data-ti-row]');
    if (addRow) markDup(addRow);
    if (ev.target.matches('[data-ti-name]')) {
      const preview = ev.target.closest('[data-ti-row]').querySelector('.icon-preview');
      const n = ev.target.value.trim().replace(/^fa-/, '');
      preview.innerHTML = /^[a-z0-9-]+$/.test(n) ? iconTag(n) : '';
    }
    if (ev.target.matches('[data-tm-icon]')) {
      const p = ev.target.closest('.icon-field').querySelector('[data-tm-preview]');
      const n = ev.target.value.trim().replace(/^fa-/, '') || ev.target.placeholder;
      if (/^[a-z0-9-]+$/.test(n)) p.className = `fa-solid fa-${n} fa-fw`;
    }
  });
}
