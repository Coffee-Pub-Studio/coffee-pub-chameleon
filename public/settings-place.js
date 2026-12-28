// The settings place (documentation/plans/plan-settings-cleanup.md, decisions 3 to 7, step 1): the one skeleton every settings
// surface is drawn on, at every level (the Space's Configuration panel first; Manage, the host console, Profile and the module
// and template settings pages in the later steps). Its look is the Settings place block of public/sdk/system.css
// (settings:start ... settings:end); the field pieces are the form standard's (.sdk-field, .sdk-label, .sdk-hint, .sdk-section,
// .sdk-choice-row, .sdk-switch, .mf-switch). The locked bar is public/action-bar.js, with its Delete slot.
//
// What it draws:
//   - a side list of sections in headed groups (the thing's own sections; "Lists"; "Modules"; "You"), one section shown at
//     a time. The list is a vertical tab list: the arrows, Home and End move and show; a section with unsaved changes has a
//     dot, said to a screen reader. When the place is narrow (a phone, under 400 px of its own width) the list is a
//     selector at the top instead (a native <select> with the groups), so it never scrolls sideways.
//   - each section's skeleton: its title, one short line (the lede), then what the page gives it (`html`): .sdk-section
//     groups of .sdk-field rows. Wide (from 560 px of the body's width) a field's label sits to the left of its control.
//   - the bar: the page appends its actionBar to the surface; `setBar(bar)` lets the place hide it on a section marked
//     `instant` (only actions that happen at once) while nothing anywhere waits for Save.
//
//   const place = createSettingsPlace({ doc, idPrefix: 'setup', label: 'Configuration', groups: [
//     { heading: 'Bug Squash', items: [{ id: 'details', label: 'Basics', icon: 'circle-info', lede: 'What this space is.', html }] },
//   ], onSelect: (id) => {}, page: false });   // page: true when the place IS the page (Manage, Profile, the host console)
//   surface.append(place.el, bar.el); place.setBar(bar); place.select('details');
//   place.paint({ dirty: new Set(['details']), anyDirty: true });   // the dots, and the bar on an instant section
//
// Ids, for a page and its checks: the list `${idPrefix}-tabs`, each row `${idPrefix}-tab-<id>`, each section
// `${idPrefix}-content-<id>`, the phone selector `${idPrefix}-pick`. Each row and section carries data-tab="<id>".
// Returns { el, select(id, { focus }), current(), ids(), shownIds(), section(id), setShown(id, on), setLabel(id, words),
// setHeading(groupId, words), add(groupId, item, { before }), setBar(bar), setFoot(words), paint({ dirty, anyDirty }) }.
// `foot: true` puts one muted line at the bottom of the list (the build number, from data-brand="version" or setFoot); a phone's
// selector has no bottom, so it is left out there.
// `links: [{ id, label, href }]` draws quiet rows above the foot that open another page in a new tab, with the "opens in a new
// tab" icon on the right (id `${idPrefix}-link-<id>`, name "<label>, opens in a new tab"). They are not sections. A phone has
// them beside the selector.
//
// A group may have an `id`, so a page can add a section to it later with add(groupId, item, { before }): a section whose
// existence is known only once an answer comes (a module's place in the Modules group, once the module's settings are read).
// The row goes before the row `before` names (else last in its group); add answers the new section, or the one already there
// under that id. A group with no row shown is hidden, heading and all.
//
// The pieces a section's html uses, as strings (every word in them is escaped by the caller or here):
//   moreHtml(inner)              the "More" disclosure (.sdk-more): long help, opened by a tap or the keyboard (a <details>)
//   segmentedHtml({ ... })       a segmented switch (.mf-switch, a radio group of .mf-switch-btn) for two to four short choices
//   pickSegment(group, value)    show which part is chosen (aria-checked, one Tab stop)
//   instantNoteHtml(words)       the one line a control that acts the moment it is pressed carries ("Applies at once, not with Save.");
//                                a section that mixes such controls with drafts puts it on them, so Save is never expected for them
//   writePreview(field, opts)    a Preview button on a text area whose text renders (the welcome note), or Write | Preview

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICON = /^[a-z0-9-]{1,40}$/;

export function createSettingsPlace({ doc = document, idPrefix = 'place', label = 'Settings', groups = [], onSelect = null, page = false, foot = false, links = [] } = {}) {
  const p = idPrefix;
  // `links`: [{ id, label, href }], quiet rows at the foot of the list that open another page in a new tab (not sections: they
  // do not change the address or the section shown). A phone's selector gets the same links beside it.
  const linkHtml = (l, cls) => `<a class="${cls}" id="${p}-link-${esc(l.id)}" href="${esc(l.href)}" target="_blank" rel="noopener" aria-label="${esc(l.label)}, opens in a new tab"><span class="sdk-place-label">${esc(l.label)}</span><i class="fa-solid fa-arrow-up-right-from-square fa-fw" aria-hidden="true"></i></a>`;
  const items = [];
  for (const g of groups) for (const it of g.items || []) items.push({ ...it, group: g });
  const el = doc.createElement('div');
  el.className = page ? 'sdk-place sdk-place-page' : 'sdk-place';
  const rowHtml = (it) => `<button type="button" role="tab" class="sdk-place-item" id="${p}-tab-${esc(it.id)}" data-tab="${esc(it.id)}" aria-controls="${p}-content-${esc(it.id)}" aria-selected="false" tabindex="-1"${it.hidden ? ' hidden' : ''}>${ICON.test(it.icon || '') ? `<i class="fa-solid fa-${it.icon} fa-fw" aria-hidden="true"></i>` : ''}<span class="sdk-place-label">${esc(it.label)}</span><span class="sdk-place-dot" aria-hidden="true" hidden></span><span class="visually-hidden sdk-place-unsaved"></span></button>`;
  const groupHtml = (g) => `<div class="sdk-place-group" role="none"${g.id ? ` data-group="${esc(g.id)}"` : ''}>${g.heading ? `<p class="sdk-place-group-head" aria-hidden="true">${esc(g.heading)}</p>` : ''}${(g.items || []).map(rowHtml).join('')}</div>`;
  const sectionHtml = (it) => `<section role="tabpanel" class="sdk-place-section" id="${p}-content-${esc(it.id)}" data-tab="${esc(it.id)}" aria-labelledby="${p}-title-${esc(it.id)}" tabindex="-1" hidden>
      <header class="sdk-place-head"><h3 class="sdk-place-title" id="${p}-title-${esc(it.id)}">${esc(it.title || it.label)}</h3>${it.lede ? `<p class="sdk-place-lede">${esc(it.lede)}</p>` : ''}</header>
      ${it.html || ''}</section>`;
  el.innerHTML = `<div class="sdk-place-frame">
      <div class="sdk-place-pick"><label class="visually-hidden" for="${p}-pick">${esc(label)}</label><select id="${p}-pick" class="sdk-place-select"></select>${links.map((l) => linkHtml(l, 'sdk-place-link sdk-place-link-pick')).join('')}</div>
      <nav class="sdk-place-nav" aria-label="${esc(label)}"><div class="sdk-place-list" id="${p}-tabs" role="tablist" aria-orientation="vertical" aria-label="${esc(label)}">${groups.map(groupHtml).join('')}</div>${links.length ? `<div class="sdk-place-links">${links.map((l) => linkHtml(l, 'sdk-place-link')).join('')}</div>` : ''}${foot ? '<p class="sdk-place-foot" data-brand="version" data-tip="The build running here"></p>' : ''}</nav>
      <div class="sdk-place-body action-content">${items.map(sectionHtml).join('')}</div>
    </div>`;
  const q = (sel) => el.querySelector(sel);
  const list = q('.sdk-place-list');
  const pick = q('.sdk-place-select');
  const body = q('.sdk-place-body');
  const rowOf = (id) => [...list.querySelectorAll('.sdk-place-item')].find((b) => b.dataset.tab === id) || null;
  const sectionOf = (id) => [...body.querySelectorAll(':scope > .sdk-place-section')].find((s) => s.dataset.tab === id) || null;
  const shownIds = () => [...list.querySelectorAll('.sdk-place-item')].filter((b) => !b.hidden).map((b) => b.dataset.tab);
  const fromHtml = (html) => { const box = doc.createElement('div'); box.innerHTML = html; return box.firstElementChild; };
  // A group with no row shown is hidden, its heading too.
  function paintGroups() {
    for (const g of list.querySelectorAll('.sdk-place-group')) g.hidden = ![...g.querySelectorAll('.sdk-place-item')].some((b) => !b.hidden);
  }
  let now = null;
  let bar = null;
  let last = { dirty: new Set(), anyDirty: false };

  // The phone's selector: the groups as <optgroup>s, the rows shown, "(unsaved)" after a section with changes.
  function fillPick() {
    const dirty = last.dirty;
    pick.replaceChildren();
    for (const g of groups) {
      const shown = (g.items || []).filter((it) => rowOf(it.id) && !rowOf(it.id).hidden);
      if (!shown.length) continue;
      const box = g.heading ? doc.createElement('optgroup') : pick;
      if (g.heading) { box.label = g.heading; pick.appendChild(box); }
      for (const it of shown) {
        const o = doc.createElement('option');
        o.value = it.id;
        o.textContent = `${rowOf(it.id).querySelector('.sdk-place-label').textContent}${dirty.has(it.id) ? ' (unsaved)' : ''}`;
        box.appendChild(o);
      }
    }
    if (now) pick.value = now;
  }

  function select(id, { focus = false } = {}) {
    const row = rowOf(id);
    if (!row || row.hidden) return false;
    now = id;
    for (const b of list.querySelectorAll('.sdk-place-item')) {
      const on = b.dataset.tab === id;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const s of body.querySelectorAll(':scope > .sdk-place-section')) s.hidden = s.dataset.tab !== id;
    pick.value = id;
    body.scrollTop = 0;
    if (focus) (row.getClientRects().length ? row : pick).focus();
    paintBar();
    if (typeof onSelect === 'function') onSelect(id);
    return true;
  }

  function paintBar() {
    if (!bar || typeof bar.setShown !== 'function') return;
    const it = items.find((x) => x.id === now);
    bar.setShown(!(it && it.instant) || last.anyDirty);
  }

  // The dots, the selector's words and the bar. `dirty`: the ids of sections with unsaved changes; `anyDirty`: anything at all
  // waits for Save (the bar stays then, even on a section of actions that happen at once).
  function paint({ dirty = new Set(), anyDirty = dirty.size > 0 } = {}) {
    last = { dirty, anyDirty };
    for (const b of list.querySelectorAll('.sdk-place-item')) {
      const on = dirty.has(b.dataset.tab);
      b.querySelector('.sdk-place-dot').hidden = !on;
      b.querySelector('.sdk-place-unsaved').textContent = on ? ', unsaved changes' : '';
      b.classList.toggle('dirty', on);
    }
    fillPick();
    paintBar();
  }

  // A section that comes and goes once the page knows more (AI, when it is set up): its row and its option. The one shown
  // never goes; the first other one is shown instead.
  function setShown(id, on) {
    const row = rowOf(id);
    if (!row || row.hidden === !on) return;
    row.hidden = !on;
    paintGroups();
    if (!on && now === id) select(shownIds()[0]);
    fillPick();
  }
  // A section added once the page knows it is wanted, to the group `groupId` names, before the row `before` names.
  function add(groupId, item, { before = null } = {}) {
    const g = groups.find((x) => x.id === groupId);
    const box = g ? [...list.querySelectorAll('.sdk-place-group')].find((x) => x.dataset.group === groupId) : null;
    if (!g || !box || !item || !item.id) return null;
    if (rowOf(item.id)) return sectionOf(item.id);
    const it = { ...item, group: g };
    const at = before ? (g.items || []).findIndex((x) => x.id === before) : -1;
    if (!g.items) g.items = [];
    if (at < 0) g.items.push(item); else g.items.splice(at, 0, item);
    items.push(it);
    const row = fromHtml(rowHtml(it));
    const next = at < 0 ? null : rowOf(before);
    if (next) box.insertBefore(row, next); else box.appendChild(row);
    const section = fromHtml(sectionHtml(it));
    body.appendChild(section);
    if (last.dirty.has(item.id)) paint(last);
    paintGroups();
    fillPick();
    return section;
  }
  // A group's heading, once the page knows its words (the environment's name, a template's word for modules).
  function setHeading(groupId, words) {
    const g = groups.find((x) => x.id === groupId);
    const box = g ? [...list.querySelectorAll('.sdk-place-group')].find((x) => x.dataset.group === groupId) : null;
    if (!g || !box) return;
    g.heading = String(words || '');
    const head = box.querySelector('.sdk-place-group-head');
    if (head) head.textContent = g.heading;
    fillPick();
  }
  function setLabel(id, words) {
    const row = rowOf(id);
    if (!row) return;
    row.querySelector('.sdk-place-label').textContent = words;
    fillPick();
  }

  list.addEventListener('click', (event) => {
    const b = event.target.closest('.sdk-place-item');
    if (b) select(b.dataset.tab, { focus: true });
  });
  list.addEventListener('keydown', (event) => {
    const all = [...list.querySelectorAll('.sdk-place-item')].filter((b) => !b.hidden);
    const at = all.indexOf(event.target.closest('.sdk-place-item'));
    if (at < 0) return;
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    select(all[(to + all.length) % all.length].dataset.tab, { focus: true });
  });
  pick.addEventListener('change', () => select(pick.value));
  paintGroups();
  fillPick();

  return {
    el,
    select,
    current: () => now,
    ids: () => items.map((it) => it.id),
    shownIds,
    section: sectionOf,
    setShown,
    setLabel,
    setHeading,
    add,
    setBar: (b) => { bar = b; paintBar(); },
    // The line at the foot of the list (`foot: true`): the build running here, as the server words it. A page that loads the
    // branding gets it by data-brand="version"; the host console, which has none, sets it.
    setFoot: (words) => { const f = q('.sdk-place-foot'); if (f) f.textContent = words || ''; },
    paint,
  };
}

// The "More" disclosure (decision 5): long help behind one word, opened by a tap, a click or the keyboard (Enter or Space
// on its summary), read by a screen reader as a disclosure. `inner` is HTML the caller has escaped.
export const moreHtml = (inner, { label = 'More', id = '' } = {}) => `<details class="sdk-more"${id ? ` id="${esc(id)}"` : ''}><summary>${esc(label)}</summary><div class="sdk-more-body">${inner}</div></details>`;

// The note for a control that applies at once (plan-settings-cleanup.md, the planner's lean: "an action that happens at once says so on itself").
// One short sentence, drawn as a helper (.sdk-hint) under the control's name; `role="note"` so a screen reader reads it with it.
export const INSTANT_WORDS = 'Applies at once, not with Save.';
export const instantNoteHtml = (words = INSTANT_WORDS) => `<p class="sdk-hint sdk-instant-note" role="note">${esc(words)}</p>`;

// A segmented switch (decision 7; the Tabs block's .mf-switch): a radio group of buttons, one Tab stop, the arrows move and
// choose (public/sdk/host.js, hostSwitch, on every page that loads the SDK). `choices`: [[value, words]]. The page listens for
// clicks on [data-value] and calls pickSegment.
export function segmentedHtml({ id, label = '', labelledBy = '', choices = [], value = '' }) {
  const name = labelledBy ? ` aria-labelledby="${esc(labelledBy)}"` : ` aria-label="${esc(label)}"`;
  return `<div class="mf-switch sdk-segmented" id="${esc(id)}" role="radiogroup"${name}>${choices.map(([v, words]) => `<button type="button" class="mf-switch-btn" role="radio" data-value="${esc(v)}" data-key="${esc(v)}" aria-checked="${v === value}" tabindex="${v === value ? 0 : -1}">${esc(words)}</button>`).join('')}</div>`;
}
export function pickSegment(group, value) {
  if (!group) return;
  const parts = [...group.querySelectorAll('.mf-switch-btn')];
  const chosen = parts.find((b) => b.dataset.value === value) || parts[0];
  for (const b of parts) {
    const on = b === chosen;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
}

// Preview on a text area whose text renders (the welcome note): `field` is the .sdk-field holding the text area.
//   launch(text)  a Preview button goes in the label row; pressing it calls launch with the text as it stands now, saved or not
//                 (the welcome note opens the real dialog, previewWelcome in public/welcome-note.js). launch answers false when
//                 nothing opened (no text): `empty` is said beside the button, until the next edit. Returns { button, say(words) }.
//   no launch     (the older way) Write | Preview, a switch in the label row, and the preview takes the text area's place,
//                 rendered by `render(text)` (HTML the renderer has made safe, such as window.hostText.markdown). `empty` is said
//                 when there is nothing to show. Returns { show(which), now(), group, view }.
export function writePreview(field, { textarea, render, launch = null, empty = 'Nothing to preview yet.', idPrefix = 'wp' } = {}) {
  const doc = field.ownerDocument;
  const head = field.querySelector('.sdk-field-head') || field;
  if (typeof launch === 'function') {
    head.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn-small sdk-preview-button" id="${esc(idPrefix)}-preview"><i class="fa-solid fa-eye fa-fw" aria-hidden="true"></i> Preview</button>`);
    const button = head.querySelector(`#${esc(idPrefix)}-preview`);
    const note = doc.createElement('p');
    note.className = 'sdk-hint sdk-write-empty';
    note.id = `${idPrefix}-preview-note`;
    note.setAttribute('role', 'status');
    note.hidden = true;
    textarea.after(note);
    const say = (words) => { note.textContent = words || ''; note.hidden = !words; };
    button.addEventListener('click', async () => {
      say('');
      const text = textarea.value.trim();
      if (!text) { say(empty); return; }
      let opened = true;
      try { opened = await launch(textarea.value); } catch { opened = false; }
      if (opened === false) say(empty);
    });
    textarea.addEventListener('input', () => say(''));
    return { button, say, note, show: () => {}, now: () => 'write', group: null, view: null };
  }
  head.insertAdjacentHTML('beforeend', segmentedHtml({ id: `${idPrefix}-mode`, label: 'Write or preview', choices: [['write', 'Write'], ['preview', 'Preview']], value: 'write' }));
  const group = head.querySelector(`#${idPrefix}-mode`);
  const view = doc.createElement('div');
  view.className = 'sdk-write-preview';
  view.id = `${idPrefix}-preview`;
  view.hidden = true;
  view.setAttribute('aria-live', 'polite');
  textarea.after(view);
  let mode = 'write';
  function show(which) {
    mode = which === 'preview' ? 'preview' : 'write';
    pickSegment(group, mode);
    if (mode === 'preview') {
      const text = textarea.value.trim();
      const html = text && typeof render === 'function' ? render(text) : '';
      if (html) view.innerHTML = html; else { view.textContent = ''; const p = doc.createElement('p'); p.className = 'sdk-write-empty'; p.textContent = empty; view.appendChild(p); }
    }
    textarea.hidden = mode === 'preview';
    view.hidden = mode !== 'preview';
  }
  group.addEventListener('click', (event) => {
    const b = event.target.closest('[data-value]');
    if (b) show(b.dataset.value);
  });
  return { show, now: () => mode, group, view };
}
