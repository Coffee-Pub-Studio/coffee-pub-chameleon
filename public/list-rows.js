// The editor for a list setting (module.json `settings` of type "list"): rows of a label, an icon and a colour (and, when the list declares
// `fields`, a text, a web address or a tick each), to change, reorder, remove and add; a list with `fields` also has Copy as JSON and
// Paste JSON, to take its rows to another place or bring a list in (checked by the one rule the server saves with, /list-rule.js). Shared by the module settings forms (/module-settings.js) and a template's Modules page (/template-pages.js), so
// a list reads and edits the same wherever it is. Nothing here talks to the server; the page decides what to send.
import { escapeHtml } from '/brand.js';
import { colourFields, newRowColours } from '/colour-field.js';
import { promptDialog } from '/prompt.js';
import { confirmDialog } from '/confirm.js';
import '/list-rule.js'; // the rule the server saves with, as `ListRule` (public/list-rule.js)
const rule = () => globalThis.ListRule;

// A list of things with a label, an icon and a colour each (Planner's marker types): rows to change, reorder, remove and add. The rows the
// module says are fixed (def.fixed: ids) are always there; their label, icon and colour can change but they cannot be removed.
// Icons are picked from a small set of Font Awesome names that suit a plan; the colour is a hex value.
const ICONS = ['flag', 'flag-checkered', 'plane-departure', 'plane-arrival', 'plane', 'train', 'car', 'ship', 'bus', 'bed', 'utensils', 'mug-hot', 'martini-glass', 'camera', 'mountain', 'umbrella-beach', 'person-walking', 'person-hiking', 'ticket', 'bell', 'clock', 'hourglass-half', 'moon', 'sun', 'face-smile', 'heart', 'star', 'users', 'shopping-bag', 'landmark', 'music', 'circle-exclamation', 'triangle-exclamation', 'location-dot', 'suitcase', 'gift', 'wine-glass', 'spa', 'bolt', 'note-sticky', 'city', 'dungeon', 'chess-rook', 'beer-mug-empty', 'skull', 'dragon', 'hat-wizard', 'compass', 'map', 'campground', 'church', 'house', 'store', 'tree', 'water', 'book', 'gem', 'shield-halved', 'fire', 'horse', 'anchor', 'monument', 'building', 'coins', 'scroll', 'khanda', 'tents'];
// A row's colour is data (the `color` field of a row, a value a person picks, not styling), '#rrggbb'. A row without a valid colour
// shows the grey the manifests store for "no colour chosen". A new row starts with the default palette's colours, one after another
// (/colour-field.js), so rows added in a run do not all look alike.
const NO_COLOR = '#888888';
const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEX = /^#[0-9a-f]{6}$/i;
// The extra fields a list declares (def.fields), as the shared form pieces: a labelled box for text and a web address, a tick row for a yes/no.
// The most rows this list may hold (its own `maxRows`, else 20), the number the server saves with.
const cap = (def) => rule().rowCap(def);
// The Add button is off while the list is full, and on again when a row goes.
function syncAdd(el, def) {
  const button = el.querySelector('[data-list="add"]');
  if (button) button.disabled = el.querySelector('.list-rows').children.length >= cap(def);
}
const fieldsOf = (def) => (Array.isArray(def.fields) ? def.fields : []);
function fieldInputs(def, r) {
  const fields = fieldsOf(def);
  if (!fields.length) return '';
  return `<div class="list-fields">${fields.map((f) => {
    const key = escapeHtml(f.key);
    const name = escapeHtml(f.label);
    if (f.type === 'boolean') return `<label class="sdk-choice-row list-field"><input type="checkbox" data-lf="${key}" ${r[f.key] === true ? 'checked' : ''}><span class="sdk-choice-text">${name}</span></label>`;
    const web = f.type === 'url';
    return `<label class="sdk-field list-field"><span class="sdk-label">${name}</span><input type="${web ? 'url' : 'text'}" data-lf="${key}" value="${escapeHtml(typeof r[f.key] === 'string' ? r[f.key] : '')}" maxlength="${Number(f.max) || 200}"${web ? ' placeholder="https://" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false"' : ''}></label>`;
  }).join('')}</div>`;
}
export function listRow(def, r) {
  const fixed = (def.fixed || []).includes(r.id);
  const color = HEX.test(r.color || '') ? r.color : NO_COLOR;
  const icon = ICONS.includes(r.icon) || ICON_RE.test(r.icon || '') ? r.icon : ICONS[0]; // a saved icon outside the picker stays as it is
  return `<li class="sdk-row list-row${fieldsOf(def).length ? ' list-row-fields' : ''}" data-id="${escapeHtml(r.id || '')}" data-icon="${escapeHtml(icon)}">
    <input type="text" data-f="color" data-colour-field value="${escapeHtml(color)}" aria-label="Colour">
    <details class="icon-pick"><summary aria-label="Icon" data-tip="Icon"><i class="fa-solid fa-${escapeHtml(icon)} fa-fw" aria-hidden="true"></i></summary><div class="icon-grid">${ICONS.map((n) => `<button type="button" data-icon-choice="${n}" data-tip="${n.replace(/-/g, ' ')}" aria-label="${n.replace(/-/g, ' ')}"><i class="fa-solid fa-${n} fa-fw" aria-hidden="true"></i></button>`).join('')}</div></details>
    <input type="text" data-f="label" value="${escapeHtml(r.label || '')}" maxlength="${def.maxLength || 30}" placeholder="Label" aria-label="Label">
    <span class="list-tools"><button type="button" class="btn btn-small" data-list="up" data-tip="Move up" aria-label="Move up"><i class="fa-solid fa-arrow-up" aria-hidden="true"></i></button><button type="button" class="btn btn-small" data-list="down" data-tip="Move down" aria-label="Move down"><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button>${fixed ? '<span class="sdk-status">Built in</span>' : '<button type="button" class="btn btn-small btn-danger" data-list="remove" data-tip="Remove" aria-label="Remove"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>'}</span>
    ${fieldInputs(def, r)}
  </li>`;
}
export function listControl(def) {
  const rows = Array.isArray(def.value) ? def.value : [];
  const fields = fieldsOf(def);
  const own = escapeHtml(JSON.stringify({ fixed: def.fixed || [], maxLength: def.maxLength || 30, ...(def.maxRows ? { maxRows: def.maxRows } : {}), ...(fields.length ? { fields, label: def.label } : {}) }));
  const copyPaste = fields.length ? '<button type="button" class="btn btn-small" data-list="copy"><i class="fa-solid fa-copy" aria-hidden="true"></i> Copy as JSON</button><button type="button" class="btn btn-small" data-list="paste"><i class="fa-solid fa-paste" aria-hidden="true"></i> Paste JSON</button><span class="status" data-list-note role="status" aria-live="polite"></span>' : '';
  const add = `<button type="button" class="btn btn-small" data-list="add"${rows.length >= cap(def) ? ' disabled' : ''}><i class="fa-solid fa-plus" aria-hidden="true"></i> Add</button>`;
  return `<div class="list-setting" data-key="${escapeHtml(def.key)}" data-list-setting data-def="${own}"><div class="hint">${escapeHtml(def.label)}</div><ul class="list-rows">${rows.map((r) => listRow(def, r)).join('')}</ul>${fields.length ? `<div class="list-actions">${add}${copyPaste}</div>` : add}</div>`;
}
// What the rows say now: [{ id, label, icon, color, ...one value for each declared field }] (a new row has no id: the server makes one
// from its label).
export function readList(el) {
  let fields = [];
  try { fields = fieldsOf(JSON.parse(el.dataset.def || '{}')); } catch { fields = []; }
  return [...el.querySelectorAll('.list-row')].map((li) => {
    const row = { id: li.dataset.id || '', label: li.querySelector('[data-f="label"]').value.trim(), icon: li.dataset.icon, color: li.querySelector('[data-f="color"]').value };
    for (const f of fields) {
      const input = li.querySelector(`[data-lf="${f.key}"]`);
      if (input) row[f.key] = f.type === 'boolean' ? input.checked : input.value.trim();
    }
    return row;
  });
}

// The rows as the JSON Copy puts on the clipboard: every field a row has, and no id except a fixed row's (the module's own name for it,
// which a list that must keep it needs back); a row without an id gets one from its label when it is saved.
export function listJson(rows, def) {
  const fixed = def.fixed || [];
  return JSON.stringify(rows.map(({ id, ...rest }) => (fixed.includes(id) ? { id, ...rest } : rest)), null, 2);
}
// JSON text a person pasted, checked as a save would check it: { rows } cleaned, or { error } in a plain sentence that names the row and field.
export function parseListJson(text, def) {
  let data;
  try { data = JSON.parse(text); } catch { return { error: 'That is not JSON. Paste the text that Copy as JSON made.' }; }
  if (!Array.isArray(data)) return { error: 'The JSON must be a list of rows, between [ and ].' };
  try {
    return { rows: rule().cleanRows(data, { fixed: def.fixed || [], maxLength: def.maxLength || 30, maxRows: def.maxRows, fields: fieldsOf(def) }) };
  } catch (err) {
    return { error: `${def.label ? `${def.label} ` : ''}${err.message}` };
  }
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
async function copyRows(el, def) {
  const text = listJson(readList(el), def);
  const note = el.querySelector('[data-list-note]');
  try {
    await navigator.clipboard.writeText(text);
    if (note) note.textContent = 'Copied';
    return;
  } catch { /* no clipboard here: the text is shown to copy by hand */ }
  if (note) note.textContent = '';
  await promptDialog({ title: 'Copy the JSON', label: 'Select all of it and copy it', value: text, action: 'Done', multiline: true, maxLength: text.length + 1 });
}
async function pasteRows(el, def, list) {
  const note = el.querySelector('[data-list-note]');
  if (note) note.textContent = '';
  let text = '';
  let error = '';
  let rows = null;
  while (!rows) {
    const typed = await promptDialog({ title: 'Paste JSON', label: 'The rows, as Copy as JSON made them. Ctrl+Enter to check.', value: text, error, action: 'Check', placeholder: '[ { "label": "..." } ]', multiline: true, maxLength: 100000 });
    if (typed === null) return;
    text = typed;
    const got = parseListJson(text, def);
    if (got.error) error = got.error; else rows = got.rows;
  }
  const had = list.children.length;
  const sure = await confirmDialog({ title: `Replace ${plural(had, 'row')} with ${plural(rows.length, 'row')}?`, message: `This list has ${plural(had, 'row')} now. The ${plural(rows.length, 'row')} you pasted take their place.\n\nNothing is saved until you press Save.`, action: 'Replace' });
  if (!sure) return;
  list.innerHTML = rows.map((r) => listRow(def, r)).join('');
  colourFields(list);
  syncAdd(el, def);
  if (note) note.textContent = `${plural(rows.length, 'row')} pasted. Press Save to keep them.`;
}
// One click inside a list: an icon chosen, a row moved or removed, a row added. The list's own rules (`fixed`, `maxLength`, `maxRows`) are in
// its data-def, so one listener on a whole page serves every list on it, drawn again or not.
export function listClick(event) {
  const el = event.target.closest('[data-list-setting]');
  if (!el) return;
  let def = {};
  try { def = JSON.parse(el.dataset.def || '{}'); } catch { def = {}; }
  const choice = event.target.closest('[data-icon-choice]');
  const li = event.target.closest('.list-row');
  if (choice && li) {
    li.dataset.icon = choice.dataset.iconChoice;
    li.querySelector('summary i').className = `fa-solid fa-${choice.dataset.iconChoice} fa-fw`;
    li.querySelector('details').open = false;
    return;
  }
  const b = event.target.closest('[data-list]');
  if (!b) return;
  const list = el.querySelector('.list-rows');
  if (b.dataset.list === 'copy') { copyRows(el, def); return; }
  if (b.dataset.list === 'paste') { pasteRows(el, def, list); return; }
  if (b.dataset.list === 'add') {
    if (list.children.length >= cap(def)) { syncAdd(el, def); return; }
    const colours = newRowColours();
    const note = el.querySelector('[data-list-note]');
    if (note) note.textContent = '';
    list.insertAdjacentHTML('beforeend', listRow(def, { id: '', label: '', icon: 'flag', color: colours.length ? colours[list.children.length % colours.length] : NO_COLOR }));
    colourFields(list.lastElementChild);
    list.lastElementChild.querySelector('[data-f="label"]').focus();
    syncAdd(el, def);
  } else if (li && b.dataset.list === 'remove') { li.remove(); syncAdd(el, def); }
  else if (li && b.dataset.list === 'up' && li.previousElementSibling) li.previousElementSibling.before(li);
  else if (li && b.dataset.list === 'down' && li.nextElementSibling) li.nextElementSibling.after(li);
}
export const wireList = (el) => el.addEventListener('click', listClick);

// A list in a sentence: how many rows and the first few labels ("3 in the list: Travel, Lodging, Food").
export function listWords(v) {
  const rows = Array.isArray(v) ? v : [];
  if (!rows.length) return 'Empty';
  const names = rows.slice(0, 4).map((r) => (r && r.label) || '').filter(Boolean);
  return `${rows.length} in the list: ${names.join(', ')}${rows.length > names.length ? ` and ${rows.length - names.length} more` : ''}`;
}
