// Project (the Schedule outline, documentation/plans/plan-templates-redesign.md, "The planners"): a space's plan of
// milestones, the work with its owners and dates, notes, and what waits on what. Two views: the Timeline (weeks across, work as
// bars, milestones as marks, the "waits on" lines, what has no day in "Not scheduled" below) and the List (the shared outline,
// host.ui.outline). Its entries are the `plan` kind (the planners' convention), so the Calendar shows the dated ones, To-do's
// tasks link under them, and a phase measured by goals counts the ones that name it. The rules are in schedule-lib.js. Nothing
// here names another module.
(async () => {
  'use strict';

  const host = (document.currentScript && document.currentScript.host) || window.host;
  const root = host.root;
  const word = host.util.word;
  const searchText = host.util.text;
  const $ = (id) => root.getElementById(id);
  function showMsg(title, text, retry) {
    $('loading').hidden = true;
    const m = $('msg');
    const icon = document.createElement('span');
    icon.className = 'ic';
    host.ui.icon(retry ? 'triangle-exclamation' : 'circle-info').then((svg) => { icon.innerHTML = svg; }).catch(() => {});
    const head = document.createElement('h2');
    head.className = 'sdk-empty-title';
    head.textContent = title;
    const parts = [icon, head];
    if (text) {
      const line = document.createElement('p');
      line.className = 'sdk-empty-text';
      line.textContent = text;
      parts.push(line);
    }
    if (retry) {
      const actions = document.createElement('div');
      actions.className = 'sdk-empty-actions';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn';
      again.textContent = 'Retry';
      again.addEventListener('click', () => { m.hidden = true; $('loading').hidden = false; retry(); });
      actions.append(again);
      parts.push(actions);
    }
    m.replaceChildren(...parts);
    if (retry) m.dataset.kind = 'error'; else delete m.dataset.kind;
    m.hidden = false;
  }

  let info;
  try {
    info = await host.ready();
  } catch (err) {
    showMsg('The plan could not start', err.message, () => location.reload());
    return;
  }
  if (info.context.scope !== 'space') {
    showMsg(`${info.module.name} works inside ${word('space', { a: true })}.`, `Open ${word('space', { a: true })}, then ${info.module.name} there.`);
    return;
  }
  /*__LIB__*/

  const canEdit = host.can('edit');
  // While a pull is on, work that came from it is the service's (plan-github-pull.md): read-only here, and nobody adds by hand.
  const pullOn = () => Boolean(state.pull.on);
  // In a space where changes go back to GitHub (the owner's switch), someone allowed to (write_out) can move, tick, rename and
  // tag the issues that were pulled; the rest of them (the body, comments, who it is for, deleting) stays GitHub's.
  const writeOn = () => Boolean(state.pull.on && state.pull.write);
  const through = () => canEdit && writeOn() && host.can('write_out');
  const isIssue = (e) => Boolean(e && e.kind === 'work' && e.source && e.source.number);
  const pulled = (e) => Boolean(e && e.source && pullOn());
  const locked = (e) => pulled(e) && !(through() && isIssue(e));
  const canAdd = () => canEdit && !pullOn();
  // Pulled work has one day while a space only follows the service, so it is never "late". Where changes go back the days are the space's
  // own, but the pull starts and ends an issue on the day it was opened: Late shows only once the end is after the start, which is
  // a target someone set (the roadmap import, the editor, an agent). A one-day target is not marked.
  const pageLate = (e) => !(e.source && (!writeOn() || !(e.end > e.start))) && scLate(e, today());
  const canChange = (e) => canEdit && !locked(e);
  // The fields are the space's own and never go to the service, so someone who may edit sets them on pulled issues too while changes go
  // back (the server takes a change of the space's own fields without the right to change GitHub). Defining one needs `columns`.
  const canSetFields = (e) => canEdit && (!pulled(e) || (writeOn() && isIssue(e)));
  const canFields = () => host.can('columns');
  const sayLocked = () => say(SC_PULLED_SAY, 'danger');
  const label = (key, o) => host.util.label(key, o);
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const KIND_ICON = { milestone: 'flag', work: 'bars-progress', note: 'note-sticky' };

  // --- state ---------------------------------------------------------------------------------------------------------
  const state = {
    entries: new Map(), // id -> { e, version }
    boardRaw: null, // the stored `board:main` (null: the template's default columns), and its version
    boardVersion: undefined,
    search: '', // the words typed in the toolbar's search: a find, not kept
    fields: [], // the plan's fields (scFieldsFrom), in order, with the Area made from titles when none is stored
    stored: [], areaField: null, areaSaid: false,
    fieldRows: new Map(), // key -> { value, version }: what is stored under `field:`
    thread: null, // the open issue's comments: { id, number, comments, older } once GitHub's thread has been read
    desc: null, // the open issue's description: { id, number, base, opened } once GitHub's whole text has been read
    people: [],
    settings: { datesRequired: true, dependencies: true, progressBy: 'milestones', defaultView: 'timeline', boardColumns: 'stages', sizing: 'off', tags: [] },
    phases: [],
    links: new Map(), // id -> [summary] (what links to each entry: To-do's tasks and the rest)
    view: '',
    filter: scFilterEmpty(), // this person's Board filters (kept in this browser)
    rows: '', // where changes can't be stored in the board (a followed plan), this person's own rows for the Board (kept in this browser)
    loaded: false,
    pull: { on: false, name: 'GitHub', last: '', next: '', error: '', write: false, keep: null }, // the space's issue pull (host.issues.status)
    sent: '', // the last refused change to GitHub, as the server said it (shown in the status line for a while)
    canFollow: false, // an owner may set the pull up (host.setup.can): the empty plan offers the way
    editing: null,
    openWanted: null,
  };
  const list = () => [...state.entries.values()].map((x) => x.e);
  const entry = (id) => (state.entries.get(id) || {}).e || null;
  const nameOf = (key) => (state.people.find((p) => p.key === key) || {}).name || '';
  const today = () => host.util.ymd(new Date());
  const tagOf = (id) => state.settings.tags.find((t) => t.id === id) || null;
  const phaseWord = (id) => { const p = (host.util.phaseChoices(id) || []).find((c) => c.id === id); return p ? p.label : ''; };
  const fieldOf = (id) => state.fields.find((f) => f.id === id) || null;
  const kindWord = (kind, o) => label(kind, o);

  // --- small helpers ---------------------------------------------------------------------------------------------------
  const clone = (id) => $(id).content.firstElementChild.cloneNode(true);
  const hide = (node, yes) => { if (node) node.hidden = Boolean(yes); };
  const slot = (el, name) => (el.dataset.slot === name ? el : el.querySelector(`[data-slot="${name}"]`));
  function fill(el, values) {
    for (const [name, value] of Object.entries(values)) {
      const s = slot(el, name);
      if (!s) continue;
      s.textContent = value == null ? '' : String(value);
      s.hidden = value === '' || value == null;
    }
  }
  const iconSvg = new Map();
  const iconWait = new Map();
  function wantIcon(name) {
    if (iconSvg.has(name)) return Promise.resolve(iconSvg.get(name));
    if (!iconWait.has(name)) iconWait.set(name, host.ui.icon(name).then((svg) => { iconSvg.set(name, svg); return svg; }).catch(() => { iconSvg.set(name, ''); return ''; }));
    return iconWait.get(name);
  }
  function hydrate(scope) {
    const pending = new Set();
    for (const el of scope.querySelectorAll('[data-icon]')) {
      const name = el.dataset.icon;
      if (!name || el.dataset.shown === name) continue;
      if (iconSvg.has(name)) { el.innerHTML = iconSvg.get(name); el.dataset.shown = name; } else pending.add(name);
    }
    if (pending.size) Promise.all([...pending].map(wantIcon)).then(() => hydrate(scope));
  }
  const setIcon = (node, name) => { if (node) { node.dataset.icon = name || ''; delete node.dataset.shown; node.textContent = ''; } };
  const icon = (name) => { const s = document.createElement('span'); s.className = 'ic'; s.dataset.icon = name; return s; };
  const say = (text, kind) => { if (text && host.ui && host.ui.toast) host.ui.toast(String(text), kind ? { kind } : undefined).catch(() => {}); };
  const dayDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
  const thisYear = new Date().getFullYear();
  const dayShort = (d) => { const x = dayDate(d); return x.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(x.getFullYear() !== thisYear ? { year: 'numeric' } : {}) }); };
  const span = (e) => (e.kind === 'work' && e.end && e.end !== e.start ? `${dayShort(e.start)} to ${dayShort(e.end)}` : e.start ? dayShort(e.start) : '');

  // --- the store -----------------------------------------------------------------------------------------------------
  const remember = (id, value, version) => {
    if (!value || typeof value !== 'object') { state.entries.delete(id); return; }
    const e = scClean(id, value);
    if (!e.title) e.title = 'Untitled'; // stored without a title (written some other way): never an empty row or chip
    state.entries.set(id, { e: scAreaApply(e, state.areaField), base: e, version });
    if (state.loaded && state.entries.get(id).e === e && scAreaOf(e, 'area') && scAreaPrefix(e.title)) deriveArea(); // a prefix with no choice yet
  };
  // Area from the title (schedule-lib.js, scAreaApply): worked out from the stored work each time, never written.
  function deriveArea() {
    const r = scAreaFields(state.stored, [...state.entries.values()].map((x) => x.base));
    state.fields = r.fields.filter((f) => !f.size);
    state.areaField = r.field;
    for (const x of state.entries.values()) x.e = scAreaApply(x.base, r.field);
    if (r.capped && !state.areaSaid) { state.areaSaid = true; say('Some areas from the titles have no choice: the plan is at its limit of fields or choices.'); }
  }
  async function loadEntries() {
    state.entries.clear();
    state.boardRaw = null;
    state.boardVersion = undefined;
    state.fieldRows.clear();
    const [rows, boards, fields] = await Promise.all([host.storage.list(SC_PREFIX), host.storage.list(SC_BOARD_PREFIX), host.storage.list(SC_FIELD_PREFIX)]);
    for (const it of rows) remember(it.key.slice(SC_PREFIX.length), it.value, it.version);
    for (const it of boards) takeBoard(it.key, it.value, it.version, false);
    for (const it of fields) takeField(it.key, it.value, it.version, false);
    deriveArea();
  }
  const BOARD_KEY = `${SC_BOARD_PREFIX}main`;
  // The board the space has: the stored one when it reads, else the template's default columns in the template's words (the
  // same answer the server's setColumn reads, scBoardOf).
  const currentBoard = () => scBoardFrom(state.boardRaw, state.settings.boardColumns, (k) => label(k));
  function takeBoard(key, value, version, deleted) {
    if (key !== BOARD_KEY) return false;
    state.boardRaw = deleted ? null : value;
    state.boardVersion = deleted ? undefined : version;
    return true;
  }
  // The fields the page shows and edits. A size field is never shown: nothing counts sizes yet (the Burndown, sizing
  // step 4), so a size would be a field that changes nothing. Its stored record and each piece of work's choice are left as they are.
  function setFields(all) {
    state.stored = all.filter((f) => !f.size);
    deriveArea();
  }
  // A `field:<id>` record, as stored; false when the key is not one.
  function takeField(key, value, version, deleted) {
    if (!String(key).startsWith(SC_FIELD_PREFIX)) return false;
    if (deleted) state.fieldRows.delete(key); else state.fieldRows.set(key, { value, version });
    setFields(scFieldsFrom([...state.fieldRows].map(([k, x]) => ({ key: k, value: x.value }))));
    return true;
  }
  let drawSoon = 0;
  const redraw = () => { if (!state.loaded || drawSoon) return; drawSoon = requestAnimationFrame(() => { drawSoon = 0; render(); }); };
  host.on('change', (e) => {
    if (e.scope !== 'spaces' && e.scope !== 'person' && e.scope !== 'environment' && (takeBoard(String(e.key), e.value, e.version, e.deleted) || takeField(String(e.key), e.value, e.version, e.deleted))) { redraw(); return; }
    if (!String(e.key).startsWith(SC_PREFIX) || e.scope === 'spaces' || e.scope === 'person' || e.scope === 'environment') return;
    remember(String(e.key).slice(SC_PREFIX.length), e.deleted ? null : e.value, e.version);
    redraw();
  });
  host.on('changes', (e) => {
    if (e.scope === 'spaces' || e.scope === 'person' || e.scope === 'environment') return;
    const all = Array.isArray(e.changes) ? e.changes : [];
    const boardChange = all.find((c) => String(c.key) === BOARD_KEY);
    if (boardChange) { if (!boardChange.deleted && boardChange.value === undefined) { if (state.loaded) loadEntries().then(render).catch(() => {}); return; } takeBoard(BOARD_KEY, boardChange.value, boardChange.version, boardChange.deleted); }
    const fieldChanges = all.filter((c) => String(c.key).startsWith(SC_FIELD_PREFIX));
    if (fieldChanges.some((c) => !c.deleted && c.value === undefined)) { if (state.loaded) loadEntries().then(render).catch(() => {}); return; }
    for (const c of fieldChanges) takeField(String(c.key), c.value, c.version, c.deleted);
    const changes = all.filter((c) => String(c.key).startsWith(SC_PREFIX));
    if (!changes.length) { if (boardChange || fieldChanges.length) redraw(); return; }
    if (changes.some((c) => !c.deleted && c.value === undefined)) { if (state.loaded) loadEntries().then(render).catch(() => {}); return; }
    for (const c of changes) remember(String(c.key).slice(SC_PREFIX.length), c.deleted ? null : c.value, c.version);
    redraw();
  });
  const pointer = (id) => host.objects.make('plan', id);

  async function write(e, version) {
    const saved = await host.storage.set(SC_PREFIX + e.id, scValue(e), version === undefined ? {} : { version });
    remember(e.id, scValue(e), saved && saved.version);
    return saved;
  }
  // A milestone is done when it is ticked or when everything under it is; its progress is how much of that is done. Kept in
  // what is stored (the refs summary's `done` and `progress`), so the Calendar, To-do and the phase measure read it as shown.
  // Written after a change by the person who made it; two people writing the same answer at once is harmless.
  async function settleMilestones() {
    if (!canEdit || pullOn()) return; // pulled milestones are GitHub's: the pull settles them
    const work = list().filter((e) => e.kind !== 'note');
    const changes = scMilestoneChanges(list(), host.util.rollup(work));
    for (const c of changes) {
      const had = state.entries.get(c.id);
      if (!had) continue;
      try { await write({ ...had.e, done: c.done, progress: c.progress }, had.version); } catch (err) { /* someone else wrote it: theirs is read next */ }
    }
  }
  async function saveEntry(e, version) {
    await write(e, version);
    host.objects.setLinks(pointer(e.id), e.ref ? [e.ref] : []).catch(() => {});
    await settleMilestones();
    render();
    return e;
  }
  async function removeEntry(id) {
    const had = state.entries.get(id);
    await host.storage.delete(SC_PREFIX + id, had ? { version: had.version } : {});
    state.entries.delete(id);
    host.objects.setLinks(pointer(id), []).catch(() => {});
    // What waited on it waits on it no more; what sat under it moves up to where it was.
    for (const e of list()) {
      const next = { ...e };
      let changed = false;
      if (e.waitsOn.includes(id)) { next.waitsOn = e.waitsOn.filter((w) => w !== id); changed = true; }
      if (e.parent === id) { next.parent = had ? had.e.parent : null; changed = true; }
      if (changed) { try { await write(next, state.entries.get(e.id).version); } catch (err) { /* read again on its change */ } }
    }
    await settleMilestones();
    render();
  }
  // The order key after the last entry under `parent`.
  function orderAtEnd(parent) {
    return scOrderAtEnd(list(), parent, (x, y) => host.util.order(x, y));
  }

  // --- what links to the entries -------------------------------------------------------------------------------------
  let linksAsked = 0;
  async function loadLinks() {
    if (!host.objects || !host.objects.linksToAll) return;
    const ids = list().map((e) => e.id);
    const ask = ++linksAsked;
    const next = new Map();
    for (let i = 0; i < ids.length; i += 200) {
      let answer = [];
      try { answer = await host.objects.linksToAll(ids.slice(i, i + 200).map(pointer)); } catch (err) { return; }
      for (const row of Array.isArray(answer) ? answer : []) if (row && row.ref && Array.isArray(row.summaries)) next.set(row.ref.id, row.summaries);
    }
    if (ask !== linksAsked) return;
    state.links = next;
    if (state.loaded) render();
  }
  if (host.on) host.on('links', () => { loadLinks().catch(() => {}); });

  // --- the window around it: views, add, status ------------------------------------------------------------------------
  const VIEW_OPTIONS = () => [
    { id: 'timeline', label: 'Timeline', icon: 'chart-gantt' },
    { id: 'list', label: 'List', icon: 'list' },
    { id: 'board', label: 'Board', icon: 'table-columns' },
  ];
  let viewSwitch = null;
  const VIEW_KEY = `schedule-view:${info.context.spaceId || ''}`;
  function showView(next) {
    state.view = next === 'list' || next === 'board' ? next : 'timeline';
    try { localStorage.setItem(VIEW_KEY, state.view); } catch (err) { /* not remembered */ }
    host.menu.close();
    render();
  }
  // The Board's own tools, in the toolbar: Rows (a switch), the field the rows are by (a second switch, only when Field is picked), Add a column
  // and Edit fields. Rows is for someone who may change the columns, or in a followed plan for anyone who may edit (their own view).
  const rowsAsk = () => canColumns() || (pullOn() && canEdit);
  const ROWS_FIELD_OPTIONS = () => state.fields.map((f) => ({ id: `field:${f.id}`, label: f.label }));
  function boardBarItems() {
    const rowsBy = rowsNow(currentBoard());
    const byField = SC_ROWS_FIELD.test(rowsBy);
    const items = [];
    if (rowsAsk()) {
      items.push({ type: 'tabs', id: 'board-rows', label: 'Rows', value: byField ? 'field' : rowsBy || 'none', options: [
        { id: 'none', label: 'No rows' },
        { id: 'milestone', label: `By ${kindWord('milestone')}` },
        { id: 'owners', label: 'By person' },
        ...(state.settings.tags.length ? [{ id: 'tags', label: `By ${label('tag')}` }] : []),
        ...(state.fields.length ? [{ id: 'field', label: 'By field' }] : []),
      ] });
      if (byField) items.push({ type: 'tabs', id: 'board-field', label: 'Field', value: rowsBy, options: ROWS_FIELD_OPTIONS() });
    }
    if (canColumns()) items.push({ type: 'button', id: 'col-add', icon: 'plus', label: 'Add a column' });
    if (canFields()) items.push({ type: 'button', id: 'fields-edit', icon: 'sliders', label: 'Edit fields' });
    if (canFields() && state.fields.length) items.push({ type: 'button', id: 'fields-set', icon: 'pen', label: 'Set a field' });
    return items;
  }
  // The toolbar's search (what the person types, 80 characters at most): the Board, the List and the Timeline show what matches, as the Filters do
  // (the Filters stay the Board's own). Typing waits a moment before the views are drawn again.
  const searchCtx = () => ({ nameOf: (k) => nameOf(k), tagLabel: (t) => (tagOf(t) || {}).label || '', fieldWords: (e) => scFieldWords(e, state.fields).map((w) => w.label) });
  const searching = () => scSearchOn(state.search);
  // What the List and the Timeline draw: the plan narrowed by the Filters (the person's own, the Board's too), then by the search.
  function narrowed() {
    const all = list();
    const byId = new Map(all.map((e) => [e.id, e]));
    const filtered = scFilterView(all, currentFilter(), byId);
    const found = scSearchView(filtered.shown, state.search, searchCtx());
    return { shown: found.shown, hits: found.hits, filtering: filtered.on, searching: found.on, total: all.filter((e) => e.kind === 'work').length };
  }
  const searchHits = (e) => scSearchHit(e, state.search, searchCtx());
  let searchTimer = 0;
  function setSearch(value) {
    state.search = String(value == null ? '' : value).slice(0, 80);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 180);
  }
  // ---- adding work (begin) ----
  // The bar's + : by hand in a plan that is the space's own; in a space where changes go back to GitHub, only the kind GitHub has (work,
  // no milestone), made as an issue through the same newIssue as a column's +. A space that only follows offers nothing.
  const canIssue = () => through() && Boolean(host.issues && host.issues.create);
  const addItem = (k) => ({ id: k, label: cap(`Add ${kindWord(k, { a: true })}`), icon: KIND_ICON[k] });
  const ADDS = () => (canAdd() ? SC_KINDS.map(addItem) : canIssue() ? [{ ...addItem('work'), label: 'Add an issue' }, { id: 'quick', label: 'Quick add an issue (title only)', icon: KIND_ICON.work }] : []);
  function addFrom(e) {
    if (canAdd() && SC_KINDS.includes(e.id)) openEditor(null, { kind: e.id });
    else if (canIssue() && e.id === 'work') newIssue('inbox');
    else if (canIssue() && e.id === 'quick') quickIssue('inbox');
  }
  // A new issue in a column (or the inbox, from the bar): the issue window, empty. Saving it makes the issue.
  function newIssue(columnId) {
    if (!through() || !host.issues || !host.issues.create) return;
    openEditor(null, { newIssue: true, column: columnId });
  }
  // Quick add, from the bar's menu: only the title is asked for, GitHub makes it, and it is drawn as GitHub answered.
  async function quickIssue(columnId) {
    if (!through() || !host.issues || !host.issues.create) return;
    const text = await host.ui.prompt({ title: `Add an issue to ${state.pull.name}`, label: 'Title', placeholder: 'Area: what is wrong', action: 'Add', maxLength: SC_TITLE_MAX, validate: (v) => (scLine(v, 10000) ? '' : 'Give it a title.') });
    if (text === null || !scLine(text, 10000)) return;
    try {
      const made = await host.issues.create({ title: scLine(text, SC_TITLE_MAX), column: columnId });
      if (made && made.key && made.value) remember(String(made.key).slice(SC_PREFIX.length), made.value, made.version);
      render();
    } catch (err) { sayWhy((err && err.message) || `${state.pull.name} did not answer. Nothing was changed; try again.`); }
  }
  // Where changes go back, the one button pulls what GitHub changed (what was done here went out at once), so the two sides match: "Sync now".
  const pullWord = () => (writeOn() ? 'Sync now' : 'Pull now');
  // ---- adding work (end) ----
  function chrome() {
    host.add.set(ADDS()).catch(() => {});
    const onBoard = state.view === 'board' && state.entries.size > 0;
    host.toolbar.set([
      ...(state.entries.size ? [{ type: 'search', id: 'plan-search', value: state.search, placeholder: `Find in the ${label('plan')}`, label: `Find in the ${label('plan')}` }] : []),
      ...(pullOn() && canEdit ? [{ type: 'button', id: 'plan-pull', icon: 'rotate', label: pulling ? (writeOn() ? 'Syncing' : 'Pulling') : pullWord(), zone: 'end' }] : []),
      { type: 'button', id: 'plan-more', icon: 'right-left', label: 'Export and import', zone: 'end' },
      ...(onBoard ? boardBarItems() : []),
      ...(state.entries.size ? filterItems() : []),
    ]).catch(() => {});
    const p = scProgress(list(), state.settings.progressBy);
    const what = state.settings.progressBy === 'work' ? kindWord('work', { many: true }) : kindWord('milestone', { many: true });
    const status = p.total ? [{ text: `${p.done} of ${p.total} ${what} done`, icon: 'diagram-project' }] : [];
    const v = onBoard ? boardWork() : null;
    if (!onBoard && state.entries.size) { const n = narrowed(); if (n.filtering || n.searching) status.push({ text: `${n.filtering ? 'Showing' : 'Found'} ${n.hits} of ${n.total} ${kindWord('work', { many: true })}`, icon: 'filter' }); }
    if (v && v.on) status.push({ text: `Showing ${v.shown.length} of ${v.works.length} ${kindWord('work', { many: v.works.length !== 1 })}`, icon: 'filter' });
    // What the rows are made from, as words: on a phone the toolbar folds, and the switch shows only the choice that is on.
    if (onBoard && rowsNow(currentBoard())) status.push({ text: rowsStatus(rowsNow(currentBoard())), icon: 'table-columns' });
    // A status item holds 60 characters: the line that says changes go back is its own item; a refusal shows as a short item with the sentence as its hover text.
    if (writeOn()) status.unshift({ text: `Changes go to ${state.pull.name || 'GitHub'}`, icon: 'arrow-up-right-from-square' });
    if (pullOn()) status.unshift(...[pullStatus(), keepStatus()].filter(Boolean));
    if (state.sent) status.unshift({ text: `Not changed on ${state.pull.name || 'GitHub'}`, title: state.sent, icon: 'triangle-exclamation' });
    host.status.set(status).catch(() => {});
  }
  // --- the pull from GitHub (host.issues): the status line, Pull now, and keeping the page in step with a pull ---------------------
  let pulling = false;
  function ago(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'} ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
    return `${Math.round(h / 24)} days ago`;
  }
  function pullStatus() {
    const p = state.pull;
    const name = p.name || 'GitHub';
    if (p.error) {
      const at = Date.parse(p.next);
      const when = Number.isFinite(at) ? ` Trying again at ${new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.` : '';
      return { text: `${p.error}${when}`, icon: 'triangle-exclamation' };
    }
    const c = p.counts && p.counts.total ? `, ${p.counts.open} open of ${p.counts.total}` : '';
    return { text: p.last ? `From ${name}, pulled ${ago(p.last)}${c}` : `From ${name}, not pulled yet`, icon: 'rotate' };
  }
  // How far back a followed plan keeps closed issues (the pull view's `keep`: { days, from, url }): the day, and the service's own list of
  // what was closed before it. Nothing is drawn without a web address (http or https, never a script) (`keep` is null while the pull is off or has no list).
  const keepOf = (k) => (k && typeof k === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(k.from || '')) && /^https?:\/\//.test(String(k.url || '')) ? { days: Number(k.days) || 0, from: k.from, url: String(k.url) } : null);
  const keepDay = (d) => { const x = dayDate(d); return x.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(x.getFullYear() !== thisYear ? { year: 'numeric' } : {}) }); };
  function keepStatus() {
    const k = state.pull.keep;
    if (!k) return null;
    return { text: `Issues closed before ${keepDay(k.from)} are on ${state.pull.name || 'GitHub'}.`, title: `The closed issues are in the Done column's menu: Closed issues on ${state.pull.name || 'GitHub'}.`, icon: 'box-archive' };
  }
  // Takes a status from the server. A change of whether the pull is on redraws the controls that depend on it.
  function takePull(v) {
    const was = pullOn();
    const had = state.pull.last;
    const hadKeep = JSON.stringify(state.pull.keep);
    const wrote = writeOn();
    state.pull = v && typeof v === 'object' ? { on: Boolean(v.on), name: v.name || 'GitHub', last: v.last || '', next: v.next || '', error: v.error || '', counts: v.counts || null, write: Boolean(v.on && v.write), keep: v.on ? keepOf(v.keep) : null } : { on: false, name: 'GitHub', last: '', next: '', error: '', write: false, keep: null };
    if (was !== pullOn() || wrote !== writeOn()) {
      if (outline) { outline.destroy(); outline = null; $('outline').replaceChildren(); }
      if (board) { board.destroy(); board = null; $('board').replaceChildren(); }
    }
    return was !== pullOn() || wrote !== writeOn() || had !== state.pull.last || hadKeep !== JSON.stringify(state.pull.keep);
  }
  async function refreshPull(reload) {
    if (!host.issues || !host.issues.status) return;
    let v;
    try { v = await host.issues.status(); } catch (err) { return; }
    const changed = takePull(v);
    if (changed && state.loaded) { if (reload) { try { await loadEntries(); } catch (err) { /* kept as it was */ } } render(); } else if (state.loaded) chrome();
  }
  async function pullNow() {
    if (pulling || !canEdit || !pullOn() || !host.issues) return;
    pulling = true;
    chrome();
    try {
      takePull(await host.issues.pullNow());
      await loadEntries();
    } catch (err) {
      say(err && err.message ? err.message : 'It could not be pulled.', 'danger');
      await refreshPull(false);
    } finally { pulling = false; render(); }
  }
  // The number and the link a pulled entry carries: "#12" and "Open on GitHub" (a new tab, no referrer).
  const sourceNumber = (e) => (e.source && e.source.number ? `#${e.source.number}` : '');
  function sourceLink(e) {
    if (!e.source || !e.source.url) return null;
    const a = document.createElement('a');
    a.className = 'src-link';
    a.href = e.source.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.referrerPolicy = 'no-referrer';
    a.setAttribute('aria-label', `Open ${sourceNumber(e) || 'it'} on ${e.source.from === 'github' ? 'GitHub' : state.pull.name}`);
    a.dataset.tip = `Open on ${e.source.from === 'github' ? 'GitHub' : state.pull.name}`;
    a.append(icon('arrow-up-right-from-square'));
    a.addEventListener('click', (ev) => ev.stopPropagation());
    return a;
  }
  const sourceMenu = (e) => (e.source && e.source.url ? [{ id: 'github', label: `Open on ${e.source.from === 'github' ? 'GitHub' : state.pull.name}`, icon: 'arrow-up-right-from-square', href: e.source.url }] : []);
  host.on('add', addFrom);

  // --- render ----------------------------------------------------------------------------------------------------------
  function render() {
    if (!state.loaded) return;
    viewSwitch.set(state.view, VIEW_OPTIONS());
    const empty = state.entries.size === 0;
    // A search that finds nothing, on the List or the Timeline: a line says so (the Board says it in its own empty columns).
    const nothing = !empty && state.view !== 'board' && (() => { const n = narrowed(); return (n.filtering || n.searching) && !n.hits; })();
    hide($('body'), empty || nothing); // the notice sits at the top, with no empty block above it
    hide($('view-timeline'), empty || nothing || state.view !== 'timeline');
    hide($('view-list'), empty || nothing || state.view !== 'list');
    hide($('view-board'), empty || state.view !== 'board');
    if (nothing) renderNoMatch();
    else if (empty) renderEmpty(); else { $('msg').hidden = true; if (state.view === 'timeline') renderTimeline(); else if (state.view === 'board') renderBoard(); else renderList(); }
    hydrate(root);
    chrome();
  }
  function renderNoMatch() {
    const el = clone('tpl-state');
    fill(el, { title: 'Nothing matches', text: searching() ? `Nothing in the ${label('plan')} that passes your Filters has all of "${state.search.trim()}" in its title, number, people, ${label('tag', { many: true })} or fields.` : `Nothing in the ${label('plan')} passes your Filters. Open Filters and choose Clear filters.` });
    slot(el, 'actions-wrap').hidden = true;
    $('msg').replaceChildren(...el.childNodes);
    delete $('msg').dataset.kind;
    $('msg').hidden = false;
  }
  function renderEmpty() {
    const el = clone('tpl-state');
    fill(el, { title: `No ${label('plan')} yet`, text: pullOn() ? `Nothing has been pulled from ${state.pull.name} yet.` : canEdit ? `Add ${kindWord('milestone', { a: true })} or ${kindWord('work', { a: true })} to start the ${label('plan')}. Each can have dates, ${label('owner', { many: true })} and what it waits on.` : `Nothing is on the ${label('plan')} yet.` });
    const actions = slot(el, 'actions-wrap');
    if (canAdd()) {
      const b = document.createElement('button'); // one clear action; the + in the bar adds the other kinds
      b.type = 'button';
      b.className = 'btn btn-primary';
      b.append(icon('plus'), ' ', cap(`Add ${kindWord('milestone', { a: true })}`));
      b.addEventListener('click', () => openEditor(null, { kind: 'milestone' }));
      actions.append(b);
    }
    if (!pullOn() && state.canFollow && host.setup && host.setup.open) { // an owner: the way to the setting, in Set up (not a dialog of ours)
      const f = document.createElement('button');
      f.type = 'button';
      f.className = canAdd() ? 'btn' : 'btn btn-primary';
      f.append(icon('link'), ' Follow a GitHub repository');
      f.addEventListener('click', () => { host.setup.open('modules').catch((err) => say(err && err.message ? err.message : 'Configuration could not be opened.', 'danger')); });
      actions.append(f);
    }
    if (!actions.childNodes.length) actions.hidden = true;
    $('msg').replaceChildren(...el.childNodes);
    delete $('msg').dataset.kind;
    $('msg').hidden = false;
  }

  // The name of the board column work is in, when it is not the board's first column (so the List and the Timeline agree with the Board).
  function columnName(e) {
    if (e.kind !== 'work') return '';
    const b = currentBoard();
    const at = scColumnOf(e, b);
    return at && b.columns[0] && at.id !== b.columns[0].id ? at.label : '';
  }
  // The words under an entry's title: its dates, owners, phase and what it waits on.
  function subWords(e) {
    const parts = [];
    const when = span(e);
    if (when) parts.push(when);
    else if (e.kind !== 'note') parts.push('No date');
    const col = columnName(e);
    if (col) parts.push(col);
    if (e.owners.length) parts.push(e.owners.map((k) => nameOf(k) || 'Someone who left').join(', '));
    const ph = e.phase && phaseWord(e.phase);
    if (ph) parts.push(ph); // the held phase keeps its row label: "Booking (skipped)", "Booking (removed)"; none when the space hides phases
    if (narrow) for (const w of scFieldWords(e, state.fields)) parts.push(w.label); // the List's field columns are for a wide window
    if (state.settings.dependencies && e.waitsOn.length) {
      const names = e.waitsOn.map(entry).filter(Boolean).map((w) => w.title);
      if (names.length) parts.push(`Waits on ${names.join(', ')}`);
    }
    if (pageLate(e)) parts.push('Late');
    return parts.join(' · ');
  }
  function tagChips(e, into) {
    into.replaceChildren();
    for (const id of e.tags) {
      const t = tagOf(id);
      if (!t) continue;
      const c = document.createElement('span');
      c.className = 'tag';
      if (t.color) c.style.setProperty('--tone', t.color);
      if (t.icon) c.append(icon(t.icon));
      c.append(document.createTextNode(t.label));
      into.append(c);
    }
    into.hidden = !into.childNodes.length;
  }
  // The List's columns for the fields: one cell for each field, empty when the work has no choice (so the columns line up).
  function fieldCells(e, into) {
    into.replaceChildren();
    into.hidden = !state.fields.length;
    if (!state.fields.length) return;
    for (const f of state.fields) {
      const c = document.createElement('span');
      c.className = 'fcell';
      const w = e.kind === 'work' ? scFieldWords(e, [f])[0] : null;
      if (w) {
        c.textContent = w.label;
        c.dataset.tip = f.label;
        c.setAttribute('aria-label', `${f.label}: ${w.label}`);
      } else c.setAttribute('aria-hidden', 'true');
      into.append(c);
    }
  }
  function linkChips(e, into, max) {
    into.replaceChildren();
    const got = state.links.get(e.id) || [];
    for (const s of got.slice(0, max)) {
      const b = document.createElement(s.open ? 'button' : 'span');
      b.className = 'link-chip';
      if (s.done) b.classList.add('done');
      if (s.open) { b.type = 'button'; b.addEventListener('click', (ev) => { ev.stopPropagation(); host.objects.open(s.ref).catch((err) => say(err && err.message)); }); }
      b.append(icon(s.done ? 'circle-check' : 'link'), document.createTextNode(s.title || s.kindName || ''));
      into.append(b);
    }
    if (got.length > max) { const more = document.createElement('span'); more.className = 'hint'; more.textContent = `and ${got.length - max} more`; into.append(more); }
    into.hidden = !got.length;
  }

  // --- the List ----------------------------------------------------------------------------------------------------------
  let outline = null;
  let progressBar = null;
  function renderList() {
    const all = list();
    const p = scProgress(all, state.settings.progressBy);
    const what = state.settings.progressBy === 'work' ? kindWord('work', { many: true }) : kindWord('milestone', { many: true });
    if (!progressBar) progressBar = host.ui.progress($('list-progress'), { done: p.done, total: p.total, label: `The ${label('plan')}'s progress`, words: (d, t) => `${d} of ${t} ${what} done` });
    else progressBar.set(p);
    hide($('list-progress'), !p.total);
    lastRolled = host.util.rollup(all.filter((e) => e.kind !== 'note'));
    const view = narrowed();
    const opts = {
      entries: view.shown,
      depth: 2,
      name: cap(label('plan')),
      canEdit: canAdd(),
      labels: { empty: `Nothing on the ${label('plan')} yet.` },
      title: (e) => e.title,
      row: (e, content) => drawLine(e, content),
      onOpen: (e) => openEditor(e.id),
      menu: (e) => rowMenu(e),
      onMove: (m) => moveEntry(m),
    };
    if (!outline) outline = host.ui.outline($('outline'), opts);
    else outline.set(view.shown);
  }
  let lastRolled = {};
  function drawLine(e, content) {
    const r = lastRolled[e.id];
    const el = clone('tpl-line');
    el.dataset.kind = e.kind;
    if (e.done) el.classList.add('done');
    if (pageLate(e)) el.classList.add('late');
    const tick = el.querySelector('[data-action="tick"]');
    if (e.kind !== 'note' && canChange(e)) {
      tick.hidden = false;
      const mark = tick.querySelector('.ic');
      setIcon(mark, e.done ? 'circle-check' : '');
      mark.classList.toggle('ring', !e.done); // not done: an empty ring
      tick.setAttribute('aria-pressed', e.done ? 'true' : 'false');
      tick.setAttribute('aria-label', e.done ? `Mark "${e.title}" not done` : `Mark "${e.title}" done`);
      tick.dataset.tip = e.done ? 'Not done' : 'Done';
      tick.addEventListener('click', () => toggleDone(e.id));
    }
    setIcon(slot(el, 'mark-wrap').querySelector('.ic'), KIND_ICON[e.kind]);
    slot(el, 'mark-wrap').title = cap(kindWord(e.kind));
    fill(el, { title: e.title, sub: subWords(e) });
    if (e.source) {
      const num = sourceNumber(e);
      const titleEl = slot(el, 'title');
      if (num) { const n = document.createElement('span'); n.className = 'src-num'; n.textContent = num; titleEl.before(n); }
      const link = sourceLink(e);
      if (link) slot(el, 'linked-wrap').after(link);
    }
    el.querySelector('[data-action="open"]').setAttribute('aria-label', `${cap(kindWord(e.kind))}: ${e.title}`);
    el.querySelector('[data-action="open"]').addEventListener('click', () => openEditor(e.id));
    tagChips(e, slot(el, 'chips-wrap'));
    linkChips(e, slot(el, 'linked-wrap'), 3);
    fieldCells(e, slot(el, 'fields-wrap'));
    const rollWrap = slot(el, 'roll-wrap');
    if (e.kind === 'milestone' && r && r.total) host.ui.progress(rollWrap, { done: r.done, total: r.total, label: `${e.title}: progress` });
    else rollWrap.hidden = true;
    content.append(el);
    hydrate(el);
  }
  const editItem = (id) => ({ id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(id) });
  function rowMenu(e) {
    if (locked(e)) return [...(canSetFields(e) && state.fields.length ? [editItem(e.id)] : []), ...sourceMenu(e)];
    if (pulled(e)) return [{ id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(e.id) }, closeItem(e), ...sourceMenu(e)];
    if (!canEdit) return [];
    const items = [{ id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(e.id) }];
    if (e.kind !== 'note') items.push({ id: 'done', label: e.done ? 'Mark not done' : 'Mark done', icon: e.done ? 'rotate-left' : 'circle-check', onClick: () => toggleDone(e.id) });
    if (e.kind === 'milestone') items.push({ id: 'add-under', label: cap(`Add ${kindWord('work')} under it`), icon: 'plus', onClick: () => openEditor(null, { kind: 'work', parent: e.id }) });
    items.push({ id: 'delete', label: 'Delete', icon: 'trash', danger: true, onClick: () => confirmDelete(e.id) });
    return items;
  }
  async function confirmDelete(id) {
    const e = entry(id);
    if (!e) return;
    if (pulled(e)) { say(SC_NO_DELETE_SAY, 'danger'); return; }
    let ok = true;
    if (host.ui.confirm) {
      try { ok = await host.ui.confirm({ title: `Delete "${e.title}"?`, message: `It comes off the ${label('plan')} for everyone.`, action: 'Delete', kind: 'destructive' }); } catch (err) { ok = false; }
    }
    if (!ok) return;
    try { await removeEntry(id); } catch (err) { say(err && err.message ? err.message : 'It could not be deleted.'); }
  }
  // --- changes to pulled work: sent to GitHub first -----------------------------------------------------------------------------
  // The server sends the change to GitHub and stores what GitHub answers. Nothing here changes unless GitHub took it: a refusal
  // leaves the card where it was and says why in one line (the server's own sentence, also in the status line for a while).
  // A conflict (409) brings GitHub's version, which is drawn instead. Changes go one at a time, each from the work as stored then.
  let sentTimer = 0;
  let lane = Promise.resolve();
  function sayWhy(text) {
    state.sent = text;
    clearTimeout(sentTimer);
    sentTimer = setTimeout(() => { state.sent = ''; chrome(); }, 12000);
    say(text, 'danger');
  }
  // `make(entry)` gives the entry as it should be (or null for nothing to send). Resolves { ok, error }. `quiet` skips the redraw after a
  // write that went through, for a write that is one of several (the caller draws once at the end); a refusal is always drawn.
  function sendPulled(id, make, quiet) {
    const run = async () => {
      const had = state.entries.get(id);
      if (!had) return { ok: false, error: 'That is not on the plan any more.' };
      const next = make(had.e);
      if (!next) return { ok: true, error: '' };
      try {
        const saved = await host.storage.set(SC_PREFIX + id, scValue(next), { version: had.version });
        if (saved && saved.value) remember(id, saved.value, saved.version);
        if (state.sent) { state.sent = ''; clearTimeout(sentTimer); }
        if (!quiet) render();
        return { ok: true, error: '' };
      } catch (err) {
        if (err && err.current && err.current.value) remember(id, err.current.value, err.current.version);
        const error = (err && err.message) || `${state.pull.name} did not answer. Nothing was changed; try again.`;
        sayWhy(error);
        render();
        return { ok: false, error, conflict: Boolean(err && err.status === 409) };
      }
    };
    const out = lane.then(run, run);
    lane = out.catch(() => {});
    return out;
  }
  // Close, for pulled work: the issue is closed on GitHub (it moves to the done column); Reopen is the tick taken off.
  const closeItem = (e) => ({ id: 'done', label: e.done ? 'Reopen' : 'Close', icon: e.done ? 'rotate-left' : 'circle-check', onClick: () => toggleDone(e.id) });

  async function toggleDone(id) {
    const had = state.entries.get(id);
    if (had && pulled(had.e) && through() && isIssue(had.e)) {
      await sendPulled(id, (e) => { const r = scSetDone(e, !e.done, { label: (k) => kindWord(k), board: currentBoard(), today: today() }); return r.entry; });
      return;
    }
    if (!had || !canChange(had.e) || had.e.kind === 'note') return;
    // The tick is the rule's (scSetDone): a milestone's `ticked`, and work moving to the board's done or open column with it.
    const r = scSetDone(had.e, !had.e.done, { label: (k) => kindWord(k), board: currentBoard(), today: today() });
    if (r.problem) { say(r.problem); return; }
    try { await saveEntry(r.entry, had.version); } catch (err) { say(err && err.status === 409 ? 'Someone else changed it just now. Try again.' : (err && err.message) || 'It could not be saved.'); }
  }
  async function moveEntry(m) {
    const had = state.entries.get(m.id);
    if (!had || !canChange(had.e)) return;
    try { await saveEntry({ ...had.e, parent: m.parent || null, order: m.order }, had.version); } catch (err) { say(err && err.status === 409 ? 'Someone else changed it just now. Try again.' : (err && err.message) || 'It could not be moved.'); render(); }
  }

  // --- the Board ----------------------------------------------------------------------------------------------------------------
  // The work as cards in the board's columns (host.ui.board; plan-projects-kanban.md). A card is work only. Inside a column the
  // order is the work's `rank`, else the end day (none last), then the place in the outline (scCardOrder, schedule-lib.js, where how
  // ranks are made and kept is written). A move, with where it landed (`before`), runs the setColumn handler of the actions library
  // in the page (carried below), the same one the server runs for an agent, so both give the same writes and refusals. On the phone's
  // stacked layout a card moves by its menu (Move up, Move down, Move to top, Move to bottom) and the keys, as on a wide one.
  let board = null;
  let boardOpts = null;
  let boardRowsBy = '';
  let boardAsk = 0;
  const BOARD_FOLD_KEY = `schedule-board-folds:${info.context.spaceId || ''}`;
  // --- the filters: this person's own view of the Board, kept in this browser (schedule-filter:<space>) ---
  const FILTER_KEY = `schedule-filter:${info.context.spaceId || ''}`;
  function loadFilter() {
    try { state.filter = scFilterClean(JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'), null); } catch (err) { state.filter = scFilterEmpty(); }
  }
  function keepFilter() { try { localStorage.setItem(FILTER_KEY, JSON.stringify(state.filter)); } catch (err) { /* not kept */ } }
  // The kept filter with what is gone dropped (a person who has no work now, a removed tag, phase or milestone).
  function currentFilter() {
    const work = list().filter((e) => e.kind === 'work');
    return scFilterClean(state.filter, {
      who: new Set(work.flatMap((e) => e.owners)),
      tags: new Set(state.settings.tags.map((t) => t.id)),
      phases: new Set(state.phases.map((p) => p.id)),
      milestones: new Set(list().filter((e) => e.kind === 'milestone').map((e) => e.id)),
      fields: new Map(state.fields.map((f) => [f.id, new Set(f.options.map((o) => o.id))])),
    });
  }
  // All the work, the work that passes the filter, and whether a filter is on.
  function boardWork() {
    const f = currentFilter();
    const byId = new Map(list().map((e) => [e.id, e]));
    const works = list().filter((e) => e.kind === 'work');
    const find = searching();
    return { f, byId, works, shown: works.filter((e) => scFilterMatch(e, f, byId) && (!find || searchHits(e))), on: scFilterOn(f) || find };
  }
  function filterItems() {
    const { f, byId, works } = boardWork();
    const count = (fn) => works.filter(fn).length;
    const items = [];
    const keys = [...new Set(works.flatMap((e) => e.owners))];
    const people = keys.map((k) => ({ k, name: nameOf(k) || 'Someone who left' })).sort((x, y) => x.name.localeCompare(y.name));
    if (works.length) {
      items.push({ type: 'chips', id: 'f-done', label: 'Status', single: true, value: f.done || 'all', options: [
        { id: 'all', label: 'Any status', count: works.length },
        { id: 'open', label: 'Open', count: count((e) => !e.done) },
        { id: 'done', label: 'Done', count: count((e) => e.done) },
      ] });
      items.push({ type: 'chips', id: 'f-who', label: 'Who', options: [
        ...people.map((p) => ({ id: p.k, label: p.name, count: count((e) => e.owners.includes(p.k)), on: f.who.includes(p.k), default: false })),
        { id: SC_NONE, label: 'No one', count: count((e) => !e.owners.length), on: f.who.includes(SC_NONE), default: false },
      ] });
    }
    // The plan's own tags (its `tags` setting), not the host's tag list: the ids here are the plan's.
    const tags = byWords(state.settings.tags, (t) => t.label); // in alphabetical order, as everywhere a list of tags or people is drawn
    if (tags.length) {
      items.push({ type: 'chips', id: 'f-tags', label: cap(label('tag', { many: true })), options: tags.map((t) => ({ id: t.id, label: t.label, count: count((e) => e.tags.includes(t.id)), on: f.tags.includes(t.id), default: false, ...(/^#[0-9a-f]{6}$/.test(t.color || '') ? { tint: t.color } : {}) })) });
    }
    const phaseChoices = host.util.phaseChoices(f.phase); // the space's own set (null: none, or hidden: no filter); a skipped phase only while chosen
    if (phaseChoices) {
      items.push({ type: 'chips', id: 'f-phase', label: 'Phase', single: true, value: f.phase || 'all', options: [
        { id: 'all', label: 'Every phase', count: works.length },
        ...phaseChoices.map((p) => ({ id: p.id, label: p.label, count: count((e) => e.phase === p.id) })),
        { id: SC_NONE, label: 'No phase', count: count((e) => !e.phase) },
      ] });
    }
    const milestones = scOrdered(list()).map((x) => x.entry).filter((e) => e.kind === 'milestone');
    if (milestones.length) {
      items.push({ type: 'chips', id: 'f-milestone', label: cap(kindWord('milestone')), single: true, value: f.milestone || 'all', options: [
        { id: 'all', label: `Every ${kindWord('milestone')}`, count: works.length },
        ...milestones.map((m) => ({ id: m.id, label: m.title, count: count((e) => scMilestoneOf(e, byId) === m.id) })),
        { id: SC_NONE, label: `No ${kindWord('milestone')}`, count: count((e) => !scMilestoneOf(e, byId)) },
      ] });
    }
    // One choice list for each field of the plan (the person's own view, like the rest).
    state.fields.forEach((fd, i) => {
      items.push({ type: 'chips', id: `f-field-${i}`, label: fd.label, single: true, value: f.fields[fd.id] || 'all', options: [
        { id: 'all', label: `Every ${fd.label.toLowerCase()}`, count: works.length },
        ...fd.options.map((o) => ({ id: o.id, label: o.label, count: count((e) => (e.fields || {})[fd.id] === o.id) })),
        { id: SC_NONE, label: `No ${fd.label.toLowerCase()}`, count: count((e) => !(e.fields || {})[fd.id]) },
      ] });
    });
    return items;
  }
  function takeFilter(e) {
    const f = currentFilter();
    const id = String(e.id);
    const value = String(e.value == null ? '' : e.value);
    const flip = (arr) => (e.on ? [...new Set([...arr, value])] : arr.filter((x) => x !== value));
    if (id === 'f-who') f.who = flip(f.who);
    else if (id === 'f-tags') f.tags = flip(f.tags);
    else if (id === 'f-phase') f.phase = value === 'all' ? '' : value;
    else if (id === 'f-milestone') f.milestone = value === 'all' ? '' : value;
    else if (id === 'f-done') f.done = value === 'open' || value === 'done' ? value : '';
    else if (/^f-field-\d+$/.test(id) && state.fields[Number(id.slice(8))]) {
      const fid = state.fields[Number(id.slice(8))].id;
      const next = { ...f.fields };
      if (value === 'all') delete next[fid]; else next[fid] = value;
      f.fields = next;
    } else return false;
    state.filter = f;
    keepFilter();
    redraw();
    return true;
  }
  function boardCards(b, shown, rowOf) {
    // `rev` is what the card says inside (what drawCard writes, read before it is on the page), so the Board draws again only a card
    // whose words changed; what a card shows comes from other entries, people, tags and settings too, not from these fields alone.
    return shown.slice().sort(scCardOrder(list())).map((e) => {
      const card = { id: e.id, column: scColumnOf(e, b).id, title: e.title, row: rowOf.get(e.id) || '' };
      const probe = document.createElement('div');
      drawCard(card, probe);
      card.rev = probe.innerHTML;
      return card;
    });
  }
  // What a card says inside, as plain text and spans: the title, the end day with "Late" and who is doing it, up to two tags, the
  // milestone it is under, and a "Waits on" mark when something it waits on is not done.
  function drawCard(card, el) {
    const e = entry(card.id);
    if (!e) return;
    const wrap = document.createElement('div');
    wrap.className = `bd${e.done ? ' done' : ''}`;
    const title = document.createElement('span');
    title.className = 'bd-title';
    if (e.source) { const num = sourceNumber(e); if (num) { const n = document.createElement('span'); n.className = 'src-num'; n.textContent = `${num} `; title.append(n); } }
    title.append(document.createTextNode(e.title));
    wrap.append(title);
    const meta = document.createElement('div');
    meta.className = 'bd-meta';
    const add = (cls, text) => { const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = text; meta.append(s); };
    const endDay = e.end || e.start;
    add('', endDay ? dayShort(endDay) : 'No date');
    const srcLink = sourceLink(e);
    if (srcLink) meta.append(srcLink);
    if (pageLate(e)) add('bd-late', 'Late');
    if (e.owners.length) add('', e.owners.map((k) => nameOf(k) || 'Someone who left').join(', '));
    if (state.settings.dependencies) {
      const waiting = e.waitsOn.map(entry).filter((w) => w && !w.done);
      if (waiting.length) add('bd-wait', `Waits on ${waiting[0].title}${waiting.length > 1 ? ` and ${waiting.length - 1} more` : ''}`);
    }
    wrap.append(meta);
    const words = scFieldWords(e, state.fields);
    if (words.length) {
      const row = document.createElement('div');
      row.className = 'bd-fields';
      for (const w of words) { const c = document.createElement('span'); c.className = 'bd-field'; c.textContent = w.label; c.title = w.field; row.append(c); }
      wrap.append(row);
    }
    const tags = e.tags.map(tagOf).filter(Boolean);
    if (tags.length) {
      const row = document.createElement('div');
      row.className = 'bd-tags';
      for (const t of tags.slice(0, 2)) {
        const c = document.createElement('span');
        c.className = 'tag';
        if (t.color) c.style.setProperty('--tone', t.color);
        c.textContent = t.label;
        row.append(c);
      }
      if (tags.length > 2) { const more = document.createElement('span'); more.className = 'hint'; more.textContent = `and ${tags.length - 2} more`; row.append(more); }
      wrap.append(row);
    }
    const under = e.parent ? entry(e.parent) : null;
    if (under && under.kind === 'milestone') {
      const u = document.createElement('span');
      u.className = 'bd-under';
      u.textContent = under.title;
      wrap.append(u);
    }
    el.append(wrap);
  }
  function cardMenu(card) {
    const e = entry(card.id);
    if (locked(e)) return [...(canSetFields(e) && state.fields.length ? [editItem(card.id)] : []), ...sourceMenu(e)];
    if (pulled(e)) return [{ id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(card.id) }, closeItem(e), ...sourceMenu(e)];
    if (!canEdit) return [];
    return [
      { id: 'edit', label: 'Edit', icon: 'pen', onClick: () => openEditor(card.id) },
      { id: 'delete', label: 'Delete', icon: 'trash', danger: true, onClick: () => confirmDelete(card.id) },
    ];
  }
  // The rows the Board draws: the board's own (`rowsBy`), or in a space that follows a service, where the board is the service's and
  // can't be changed, this person's own choice kept in this browser. A field's rows need the field to be there.
  const ROWS_KEY = `schedule-rows:${info.context.spaceId || ''}`;
  function rowsNow(b) {
    const raw = pullOn() ? state.rows : (b.rowsBy || '');
    return SC_ROWS_FIELD.test(raw) && !fieldOf(raw.slice(6)) ? '' : raw;
  }
  function rowsStatus(rowsBy) {
    const f = SC_ROWS_FIELD.test(rowsBy) ? fieldOf(rowsBy.slice(6)) : null;
    const what = f ? f.label : rowsBy === 'owners' ? 'person' : rowsBy === 'tags' ? label('tag') : kindWord('milestone');
    return `Rows by ${what}`.slice(0, 60);
  }
  function rowsLabels(rowsBy) {
    const f = SC_ROWS_FIELD.test(rowsBy) ? fieldOf(rowsBy.slice(6)) : null;
    if (f) return { noRow: `No ${f.label.toLowerCase()}`, otherRow: `Change the ${f.label.toLowerCase()} in Edit.` };
    if (rowsBy === 'tags') return { noRow: `No ${label('tag')}`, otherRow: `Change the ${label('tag', { many: true })} in Edit.` };
    return rowsBy === 'owners'
      ? { noRow: 'No one', otherRow: 'Change who is doing it in Edit.' }
      : { noRow: `No ${kindWord('milestone')}`, otherRow: `Change the ${kindWord('milestone')} in Edit.` };
  }
  function renderBoard() {
    const b = currentBoard();
    const rowsBy = rowsNow(b);
    const rowsKey = `${rowsBy}|${SC_ROWS_FIELD.test(rowsBy) ? fieldOf(rowsBy.slice(6)).label : ''}`;
    const v = boardWork();
    const { rows, of } = scBoardRows(v.shown, rowsBy, list(), nameOf, 'Someone who left', state.fields, state.settings.tags);
    const cards = boardCards(b, v.shown, of);
    const columns = b.columns.map((c) => ({ id: c.id, label: c.label, done: Boolean(c.done), ...(c.color ? { color: c.color } : {}) }));
    // The rows' own words (the no-row row, the line for a drop on another row) are given when the board is made, so a change of rows draws it again.
    if (board && boardRowsBy !== rowsKey) { board.destroy(); board = null; }
    if (!board) {
      boardRowsBy = rowsKey;
      boardOpts = {
        name: cap(label('plan')),
        columns,
        cards,
        rows,
        foldKey: BOARD_FOLD_KEY,
        labels: rowsLabels(rowsBy),
        canMove: (c) => canChange(entry(c.id)),
        canAdd: (columnId) => (pullOn() ? through() && !(currentBoard().columns.find((c) => c.id === columnId) || {}).done : canAdd()),
        card: drawCard,
        menu: cardMenu,
        columnMenu,
        onOpen: (c) => openEditor(c.id),
        onAdd: (columnId) => { if (pullOn()) newIssue(columnId); else openEditor(null, { kind: 'work', column: columnId, ...scFilterSeed(currentFilter()) }); },
        onMove: (m) => moveCard(m),
      };
      if (v.on) boardOpts.empty = 'Nothing matches.';
      board = host.ui.board($('board'), boardOpts);
    } else {
      if (v.on) boardOpts.empty = 'Nothing matches.'; else delete boardOpts.empty;
      board.set(cards, columns, rows);
    }
  }
  // The Rows switch (the `columns` right; the server refuses anyone else): one board:main write with Undo, as a column change.
  async function setRows(value) {
    const b = currentBoard();
    const next = value === 'milestone' || value === 'owners' || (value === 'tags' && state.settings.tags.length) || (SC_ROWS_FIELD.test(String(value)) && fieldOf(value.slice(6))) ? value : '';
    if (pullOn()) { // the board is the service's: the rows are this person's own view
      if (!canEdit || next === state.rows) return;
      state.rows = next;
      try { if (next) localStorage.setItem(ROWS_KEY, next); else localStorage.removeItem(ROWS_KEY); } catch (err) { /* not kept */ }
      render();
      return;
    }
    if (!canColumns() || next === (b.rowsBy || '')) return;
    const board2 = { ...b };
    if (next) board2.rowsBy = next; else delete board2.rowsBy;
    const what = next === 'owners' ? 'person' : next === 'tags' ? label('tag') : next === 'milestone' ? kindWord('milestone') : next ? fieldOf(next.slice(6)).label.toLowerCase() : '';
    await changeColumns(board2, [], next ? `The board has rows by ${what}.` : 'The board has no rows.');
  }
  async function moveCard(m) {
    if (!canEdit || !carried) return;
    if (locked(entry(m.id))) { sayLocked(); render(); return; }
    if (pulled(entry(m.id))) {
      // Column and done go together (scSetColumn); GitHub takes the move first, and the card stays where it was if it does not. The
      // rank is the space's own and goes with it; a move inside a column changes nothing on GitHub (the server sends only what GitHub holds).
      const b = currentBoard();
      const here = entry(m.id);
      const moved = scSetColumn(here, m.column, b, { label: (k) => kindWord(k), today: today() });
      if (!moved.entry) return;
      const placed = scPlace(list(), moved.entry, moved.entry.column, b, m.before || '');
      // The work above it that needs a rank goes first (the rank alone, so the column never shows the card half way), then the card.
      // The ranks are written one after another without a redraw between them (the first move in a column of unranked cards writes one
      // for every card above the drop), and the board is drawn once, with the card's own write. The first refusal stops the move.
      for (const o of placed.others) {
        const r = await sendPulled(o.id, (e) => (e.rank === o.rank ? null : { ...e, rank: o.rank }), true);
        if (!r.ok) return;
      }
      await sendPulled(m.id, (e) => { const r = scSetColumn(e, m.column, b, { label: (k) => kindWord(k), today: today() }); return r.entry ? { ...r.entry, rank: placed.entry.rank } : null; });
      return;
    }
    const ask = ++boardAsk;
    try { await carried.setColumn({ ref: pointer(m.id), column: m.column, ...(m.before ? { before: m.before } : {}) }, {}); } catch (err) {
      say(err && err.message ? err.message : 'It could not be moved.', 'danger');
      if (ask === boardAsk) render();
    }
  }

  // --- the columns: rename, move, "Counts as done", add, delete (the `columns` right; the server refuses anyone else) -----------------
  // Each change is the rules' answer (scRenameColumn, scMoveColumn, scSetColumnFlag, scAddColumn, scDeleteColumn) written as ONE
  // board:main write, then the work it rewrites; Undo (the bar the import uses) puts the board and the work back. A board still on
  // the template's columns becomes a stored board on the first change, and Undo takes that record away again.
  const canColumns = () => host.can('columns') && !pullOn(); // the board follows the pull while it is on
  // A column's colour is the one thing of a followed board that is the space's own (the server lets a colour-only change through), so it
  // is offered to someone with the columns right even while the plan follows a repository.
  const canColour = () => host.can('columns');
  let columnsBusy = false;
  // `value` (optional) is the board record to store in place of scBoardValue(next): a change that must leave the stored record as it is.
  async function changeColumns(next, rewritten, text, value) {
    if (columnsBusy) return false;
    columnsBusy = true;
    const plan = { created: [], was: rewritten.map((e) => storedNow(e.id)).filter(Boolean), board: { was: state.boardRaw } };
    try {
      try { await writeBoard(value || scBoardValue(next)); } catch (err) { say(err && err.status === 409 ? 'Someone else changed the columns just now. Try again.' : (err && err.message) || 'The columns could not be changed.', 'danger'); render(); return false; }
      try {
        for (const e of rewritten) { const had = state.entries.get(e.id); await write(e, had ? had.version : undefined); }
      } catch (err) {
        try { await putBack(plan); } catch (again) { /* read on the next load */ }
        say((err && err.message) || 'The columns could not be changed.', 'danger');
        return false;
      }
      render();
      offerUndo(plan, text);
      return true;
    } finally { columnsBusy = false; }
  }
  const rollup = (entries) => host.util.rollup(entries);
  async function renameColumn(c) {
    const b = currentBoard();
    const text = await host.ui.prompt({ title: 'Rename the column', label: 'Name', value: c.label, action: 'Rename', validate: (v) => scRenameColumn(b, c.id, v).problem || '' });
    if (text === null || scLine(text, 10000) === c.label) return;
    const r = scRenameColumn(currentBoard(), c.id, text);
    if (r.problem) { say(r.problem, 'danger'); return; }
    await changeColumns(r.board, [], `Renamed the column ${scLine(text, 10000)}.`);
  }
  async function addColumn() {
    if (!canColumns()) return;
    const b = currentBoard();
    const text = await host.ui.prompt({ title: 'Add a column', label: 'Name', action: 'Add', validate: (v) => scAddColumn(b, v).problem || '' });
    if (text === null) return;
    const r = scAddColumn(currentBoard(), text);
    if (r.problem) { say(r.problem, 'danger'); return; }
    await changeColumns(r.board, [], `Added the column ${r.column.label}.`);
  }
  async function moveColumn(c, by) {
    const r = scMoveColumn(currentBoard(), c.id, by);
    if (r.problem) { say(r.problem, 'danger'); return; }
    await changeColumns(r.board, [], `Moved the column ${c.label} ${by < 0 ? 'left' : 'right'}.`);
  }
  // The column's colour: the picker (no opacity) opens at the menu's place; a pick is one board write with Undo. The colour is the space's own.
  async function setColumnColour(c, color) {
    const r = scSetColumnColor(currentBoard(), c.id, color);
    if (r.problem) { say(r.problem, 'danger'); return; }
    // A stored board is patched where it stands (only this column's colour differs); the template's default board is stored whole, as a rename does.
    const patched = scColourBoardValue(state.boardRaw, c.id, color);
    // A followed plan's board is the pull's: the colour goes onto the stored board where it stands, and nothing is stored before the first pull.
    if (pullOn() && !patched) { say(`The board has not come from ${state.pull.name || 'GitHub'} yet. ${pullWord()} first.`, 'danger'); return; }
    await changeColumns(r.board, [], color ? `Coloured the column ${c.label}.` : `Took the colour off the column ${c.label}.`, patched || undefined);
  }
  // The menu hands the column without its colour, so it is read from the board; the picker opens where the menu's row was (the row goes
  // when the menu closes, so its place is taken first).
  const colourOf = (id) => (currentBoard().columns.find((x) => x.id === id) || {}).color || '';
  async function colourColumn(c, el) {
    const was = colourOf(c.id);
    const r = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const at = r ? { x: Math.round(r.left), y: Math.round(r.bottom) } : { x: 8, y: 4 };
    const pick = await host.ui.colorPicker({ at, value: was || undefined, opacity: false, label: 'Column colour' });
    if (pick && pick.color && pick.color !== was) await setColumnColour(c, pick.color);
  }
  async function flagColumn(c) {
    const r = scSetColumnFlag(currentBoard(), list(), c.id, !c.done, { rollup, today: today() });
    if (r.problem) { say(r.problem, 'danger'); return; }
    await changeColumns(r.board, r.entries, `${c.label} ${c.done ? 'no longer counts' : 'now counts'} as done.`);
  }
  const deleteEditor = host.ui.editor($('col-delete'), { size: 'small' });
  let deleting = null; // the column being deleted
  function deleteColumn(c) {
    const b = currentBoard();
    const others = b.columns.filter((x) => x.id !== c.id);
    // The refusals that do not depend on where the work goes are said at once, in the rules' own sentences.
    const probe = scDeleteColumn(b, c.id, others[0] ? others[0].id : '', list(), { rollup, today: today() });
    if (probe.problem) { say(probe.problem, 'danger'); return; }
    const n = list().filter((e) => e.kind === 'work' && scColumnOf(e, b).id === c.id).length;
    deleting = c;
    $('col-delete-title').textContent = `Delete the column ${c.label}`;
    const sel = $('col-to');
    sel.replaceChildren(...others.map((x) => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.label; return o; }));
    $('col-to-hint').textContent = n ? `${n} ${kindWord('work', { many: n !== 1 })} will move there.` : 'There is no work in it.';
    $('col-error').hidden = true;
    deleteEditor.open({ focus: sel });
  }
  $('col-cancel').addEventListener('click', () => deleteEditor.close());
  $('col-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const c = deleting;
    if (!c) return;
    const r = scDeleteColumn(currentBoard(), c.id, $('col-to').value, list(), { rollup, today: today() });
    if (r.problem) { $('col-error').textContent = r.problem; $('col-error').hidden = false; return; }
    deleteEditor.close();
    deleting = null;
    await changeColumns(r.board, r.entries, `Deleted the column ${c.label}.`);
  });
  // The Done column's menu on a followed plan also says where the older closed issues are (anyone who can see it); the rest is for someone who
  // may change the columns, and a followed board's columns are not changed here.
  const keepItem = (c) => (c.done && state.pull.keep ? [{ id: 'closed', label: `Closed issues on ${state.pull.name || 'GitHub'}`, icon: 'arrow-up-right-from-square', href: state.pull.keep.url }] : []);
  // Colour and No colour: the column's own colour, for someone with the columns right (a followed plan too).
  const colourItems = (c) => [
    { id: 'colour', label: 'Colour', icon: 'palette', onClick: (item, el) => colourColumn(c, el) },
    ...(colourOf(c.id) ? [{ id: 'nocolour', label: 'No colour', icon: 'xmark', onClick: () => setColumnColour(c, '') }] : []),
  ];
  function columnMenu(c) {
    if (!canColumns()) return [...keepItem(c), ...(canColour() && pullOn() ? colourItems(c) : [])];
    const b = currentBoard();
    const at = b.columns.findIndex((x) => x.id === c.id);
    return [
      { id: 'rename', label: 'Rename', icon: 'pen', onClick: () => renameColumn(c) },
      { id: 'left', label: 'Move left', icon: 'arrow-left', disabled: at <= 0, onClick: () => moveColumn(c, -1) },
      { id: 'right', label: 'Move right', icon: 'arrow-right', disabled: at < 0 || at >= b.columns.length - 1, onClick: () => moveColumn(c, 1) },
      { id: 'done', label: 'Counts as done', icon: c.done ? 'square-check' : 'square', regular: !c.done, current: Boolean(c.done), onClick: () => flagColumn(c) },
      ...colourItems(c),
      { id: 'delete', label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteColumn(c) },
    ];
  }

  // --- the Timeline --------------------------------------------------------------------------------------------------------
  const ns = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const el = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v)); return el; };
  let narrow = false;
  function renderTimeline() {
    const all = narrowed().shown;
    const dayWidth = narrow ? 10 : 16;
    const t = scTimeline(all, { dayWidth, today: today() });
    const grid = $('tl-grid');
    grid.style.setProperty('--tl-width', `${t.width}px`);
    grid.style.setProperty('--tl-day', `${dayWidth}px`);
    // the weeks
    const weeks = $('tl-weeks');
    weeks.replaceChildren();
    for (const w of t.weeks) {
      const c = document.createElement('span');
      c.className = 'tl-week';
      c.style.setProperty('--x', `${w.x}px`);
      c.textContent = dayShort(w.day);
      weeks.append(c);
    }
    // the rows
    const rows = t.rows.map((r) => {
      const e = entry(r.id);
      const el = clone('tpl-tl-row');
      el.dataset.kind = e.kind;
      if (e.done) el.classList.add('done');
      if (pageLate(e)) el.classList.add('late');
      setIcon(el.querySelector('.tl-label .ic'), KIND_ICON[e.kind]);
      fill(el, { name: `${e.source && e.source.number ? `#${e.source.number} ` : ''}${e.title}`, bar: e.kind === 'work' ? e.title : '' });
      const bar = el.querySelector('.tl-bar');
      bar.style.setProperty('--x', `${r.x}px`);
      bar.style.setProperty('--w', `${r.w}px`);
      const cutWords = r.cut === 'both' ? ', runs past both ends of the Timeline' : r.cut === 'start' ? ', starts before the Timeline' : r.cut === 'end' ? ', runs past the end of the Timeline' : '';
      if (r.cut) bar.classList.add(`cut-${r.cut}`);
      const colName = columnName(e);
      const what = `${cap(kindWord(e.kind))}: ${e.title}, ${span(e)}${colName ? `, ${colName}` : ''}${e.done ? ', done' : ''}${cutWords}`;
      bar.setAttribute('aria-label', what);
      bar.dataset.tip = `${e.title} · ${span(e)}${colName ? ` · ${colName}` : ''}`;
      el.querySelector('.tl-label').setAttribute('aria-label', what);
      for (const b of el.querySelectorAll('[data-action="open"]')) b.addEventListener('click', () => openEditor(e.id));
      return el;
    });
    const rowsBox = $('tl-rows');
    rowsBox.replaceChildren();
    for (const r of rows) rowsBox.append(r);
    const hasRows = t.rows.length > 0;
    hide($('tl-frame'), !hasRows);
    $('tl-none').textContent = hasRows ? '' : `Nothing on the ${label('plan')} has a date yet.`;
    hide($('tl-none'), hasRows);
    grid.style.setProperty('--tl-rows', String(t.rows.length));
    // today, and the lines between what waits and what it waits on
    const lines = $('tl-lines');
    lines.replaceChildren();
    const rowH = narrow ? 48 : 40;
    lines.setAttribute('width', String(t.width));
    lines.setAttribute('height', String(t.rows.length * rowH));
    if (t.today !== null && hasRows) lines.append(svgEl('line', { class: 'tl-today', x1: t.today + dayWidth / 2, x2: t.today + dayWidth / 2, y1: 0, y2: t.rows.length * rowH }));
    if (state.settings.dependencies) {
      const at = new Map(t.rows.map((r) => [r.id, r]));
      const defs = svgEl('defs');
      const marker = svgEl('marker', { id: 'tl-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
      marker.append(svgEl('path', { d: 'M0,0 L8,4 L0,8 z', class: 'tl-arrow' }));
      defs.append(marker);
      lines.append(defs);
      for (const l of t.lines) {
        const a = at.get(l.from);
        const b = at.get(l.to);
        const x1 = a.kind === 'milestone' ? a.x + dayWidth / 2 : a.x + a.w;
        const y1 = a.row * rowH + rowH / 2;
        const x2 = b.kind === 'milestone' ? b.x + dayWidth / 2 - 7 : b.x;
        const y2 = b.row * rowH + rowH / 2;
        const bend = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 12));
        const late = x2 < x1; // it starts before what it waits on ends
        lines.append(svgEl('path', { d: `M${x1},${y1} H${bend} V${y2} H${x2}`, class: late ? 'tl-line clash' : 'tl-line', 'marker-end': 'url(#tl-arrow)' }));
      }
    }
    // what has no day, and what is dated outside the weeks drawn
    const undated = [...t.undated, ...t.outside].map(entry).filter(Boolean);
    hide($('tl-undated'), !undated.length);
    $('tl-undated-title').textContent = t.outside.length ? 'Not on the Timeline' : 'Not scheduled';
    const strip = $('tl-undated-list');
    strip.replaceChildren();
    for (const e of undated) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link-chip undated';
      if (e.done) b.classList.add('done');
      const when = span(e);
      b.append(icon(KIND_ICON[e.kind]), document.createTextNode(when ? `${e.title} (${when})` : e.title));
      b.setAttribute('aria-label', `${cap(kindWord(e.kind))}: ${e.title}, ${when || 'no date'}`);
      b.addEventListener('click', () => openEditor(e.id));
      strip.append(b);
    }
    // bring today into sight once, the first time it is drawn
    if (!timelineScrolled && hasRows && t.today !== null) {
      timelineScrolled = true;
      requestAnimationFrame(() => { const f = $('tl-frame'); f.scrollLeft = Math.max(0, t.today - f.clientWidth / 3); });
    }
  }
  let timelineScrolled = false;

  // --- the entry, in the editor window ---------------------------------------------------------------------------------------
  const editorError = (text) => { $('f-error').textContent = text; $('f-error').hidden = !text; };
  // The choices on the editor's field selects: { fieldId: optionId } for those with one.
  const fieldPicks = () => Object.fromEntries([...$('f-fields').querySelectorAll('select[data-field]')].filter((x) => x.value).map((x) => [x.dataset.field, x.value]));
  // What the work holds after the editor: the choices of fields the plan no longer has stay as they were, the rest are the selects'.
  const fieldsFromForm = (was) => ({ ...Object.fromEntries(Object.entries(was || {}).filter(([k]) => !fieldOf(k))), ...fieldPicks() });
  const checked = (box) => [...box.querySelectorAll('input:checked')].map((i) => i.value);
  let ownersPick = null;
  const dates = { start: null, end: null, target: null };
  const formSnapshot = () => JSON.stringify([$('f-kind').value, $('f-title').value, $('f-start').value, $('f-end').value, $('f-target').value, ownersPick ? ownersPick.get() : [], $('f-parent').value, checked($('f-waits')), $('f-phase').value, checked($('f-tags')), Boolean(state.editing && state.editing.done), $('f-notes').value, fieldPicks()]);
  const formDirty = () => Boolean(state.editing && !state.editing.readOnly && ((state.editing.opened !== undefined && state.editing.opened !== formSnapshot()) || descDirty()));
  const editor = host.ui.editor($('editor'), {
    size: 'medium',
    isDirty: formDirty,
    onClose: () => {
      state.editing = null;
      descReset();
      for (const k of ['start', 'end', 'target']) if (dates[k]) { dates[k].destroy(); dates[k] = null; }
      if (ownersPick) { ownersPick.destroy(); ownersPick = null; }
    },
  });
  // Show the fields the chosen kind has.
  function fitKind() {
    const kind = $('f-kind').value;
    hide($('f-dates'), kind === 'note');
    hide($('f-end-field'), kind !== 'work');
    $('f-start-label').textContent = kind === 'milestone' ? 'Day' : 'Starts';
    $('f-owners-label').textContent = cap(label('owner', { many: true }));
    hide($('f-owners-field'), kind !== 'work');
    hide($('f-waits-field'), kind === 'note' || !state.settings.dependencies || !Number($('f-waits').dataset.count));
    hide($('f-fields'), kind !== 'work' || !state.fields.length);
    drawDone();
    $('f-start').required = Boolean(state.settings.datesRequired) && kind !== 'note';
    $('f-end').required = Boolean(state.settings.datesRequired) && kind === 'work';
  }
  $('f-kind').addEventListener('change', fitKind);
  // Done is a button in the foot, on the left (Thomas, 2026-11-28): it says what it does, Mark done, or Reopen once it is done, and saves at
  // once with the rest of the window, the same save (and Undo) as ticking the old Done box and pressing Save. The window's Done is
  // `state.editing.done` (a milestone's `ticked`, a piece of work's `done`). Not on a note, new work (the column it is added in decides), or
  // where it can't be changed; there the line at the foot says "Done" instead.
  function drawDone() {
    const ed = state.editing;
    const kind = $('f-kind').value;
    const b = $('f-done');
    const on = Boolean(ed && ed.done);
    const can = Boolean(ed && ed.id && !ed.readOnly && !ed.fieldsOnly && kind !== 'note');
    const under = ed && ed.id ? list().filter((x) => x.kind === 'work' && x.parent === ed.id).length : 0;
    b.textContent = on ? 'Reopen' : 'Mark done';
    b.dataset.tip = on ? 'Mark it not done' : kind === 'milestone' && under ? 'Done, whatever is under it' : 'Mark it done';
    hide(b, !can);
    const by = ed && ed.byName ? `Added by ${ed.byName}` : '';
    $('f-by').textContent = [on && !can && ed && ed.id && kind !== 'note' ? 'Done' : '', by].filter(Boolean).join(' · ');
  }
  $('f-done').addEventListener('click', async () => {
    const ed = state.editing;
    if (!ed || ed.readOnly || $('f-done').disabled) return;
    ed.done = !ed.done;
    $('f-done').disabled = true;
    try { await saveForm(); } finally { $('f-done').disabled = false; }
    // Not saved (a refusal, a problem with the form): the window stays open and its Done is what is stored again.
    if (state.editing === ed && editor.isOpen) {
      const e = entry(ed.id);
      if (e) ed.done = e.kind === 'milestone' ? Boolean(e.ticked) : Boolean(e.done);
      drawDone();
    }
  });
  // A start after the end moves the end with it, so a span is never backwards.
  $('f-start').addEventListener('change', () => { if ($('f-end').value && $('f-start').value && $('f-end').value < $('f-start').value) { $('f-end').value = $('f-start').value; if (dates.end) dates.end.refresh(); } });

  // Waits on, as a short control: only the work already chosen is listed, with a search that lists up to 8 matches to add. A chosen one is
  // a ticked box, taken off by unticking it; the rest are found by typing. `checked($('f-waits'))` still reads the choice.
  const WAITS_FOUND_MAX = 8;
  const WAITS_NOTE = 'It can start once these are done.';
  const waitLabel = (x) => `${x.title}${x.start ? ` (${span(x)})` : ''}`;
  function setupWaits(others, chosen) {
    const box = $('f-waits-chosen');
    const found = $('f-waits-found');
    const search = $('f-waits-search');
    const row = (x, on) => {
      const el = choice(x.id, waitLabel(x), on);
      el.querySelector('input').addEventListener('change', (ev) => {
        if (ev.target.checked) box.append(el); else if (box.contains(el)) el.remove();
        drawFound();
      });
      return el;
    };
    function drawFound() {
      const q = search.value.trim().toLowerCase();
      const have = new Set([...box.querySelectorAll('input')].map((i) => i.value));
      const hits = q ? others.filter((x) => !have.has(x.id) && waitLabel(x).toLowerCase().includes(q)) : [];
      found.replaceChildren(...hits.slice(0, WAITS_FOUND_MAX).map((x) => row(x, false)));
      $('f-waits-note').textContent = !q ? WAITS_NOTE : !hits.length ? 'Nothing matches.' : hits.length > WAITS_FOUND_MAX ? `${hits.length} matches: type more to narrow them.` : WAITS_NOTE;
    }
    const chosenIds = new Set(chosen);
    box.replaceChildren(...others.filter((x) => chosenIds.has(x.id)).map((x) => row(x, true)));
    search.value = '';
    search.oninput = drawFound;
    $('f-waits').dataset.count = String(others.length);
    drawFound();
  }
  // The pulled issue's view (see openEditor): the link, the description (`description`) as plain text (never markup), and only what an issue has.
  const targetOf = (e) => (e.end && e.start && e.end > e.start ? e.end : '');
  // ---- the issue's description (begin) ----
  // Read when the issue view opens (`host.issues.open(number)`: the whole text and `base`, a hash of what GitHub held), edited as plain text by
  // someone with `write_out` in a space that writes back, saved with `host.issues.describe(number, { text, base })`. If GitHub changed the
  // text since it was read, nothing is sent: the box shows GitHub's version and the person's own text stays in a read-only box below it
  // until the window closes (never stored, never sent). Until the host has those two calls the stored copy stays read only.
  let descToken = 0;
  const descCan = () => Boolean(host.issues && typeof host.issues.open === 'function');
  const descEditable = () => Boolean(through() && host.issues && typeof host.issues.describe === 'function');
  const descDirty = () => Boolean((state.desc && !$('f-desc-edit').hidden && $('f-desc-edit').value !== state.desc.opened) || (state.editing && state.editing.newIssue && $('f-desc-edit').value));
  function descReset() {
    descToken += 1;
    state.desc = null;
    $('f-desc-edit').hidden = true;
    $('f-desc-edit').value = '';
    $('f-desc-note').textContent = '';
    $('f-desc-kept-field').hidden = true;
    $('f-desc-kept').value = '';
    $('f-desc').hidden = false;
    cmtReset();
  }
  // Shows `text` as GitHub holds it: in the box when it can be changed, else as text.
  function descShowText(text) {
    if (descEditable()) {
      $('f-desc-edit').value = text;
      $('f-desc-edit').hidden = false;
      $('f-desc').hidden = true;
    } else {
      $('f-desc').textContent = text;
    }
    hide($('f-desc-field'), !descEditable() && !text);
  }
  async function descLoad(shown) {
    if (!descCan() || !shown.source || !shown.source.number) return;
    const mine = descToken;
    const name = state.pull.name || 'GitHub';
    let got;
    try { got = await host.issues.open(shown.source.number); } catch (err) {
      if (mine !== descToken) return;
      $('f-desc-note').textContent = `${name} did not answer, so this can't be changed now. Try again.`;
      return;
    }
    if (mine !== descToken || !state.editing || state.editing.id !== shown.id || !got || typeof got.description !== 'string') return;
    state.desc = { id: shown.id, number: shown.source.number, base: typeof got.base === 'string' ? got.base : '', opened: got.description };
    descShowText(got.description);
    cmtDraw(shown, got);
  }
  // Saves the description if it changed. Answers { ok, error }: ok when nothing changed or GitHub took it.
  async function descSave() {
    const d = state.desc;
    if (!d || $('f-desc-edit').hidden) return { ok: true, error: '' };
    const text = $('f-desc-edit').value;
    if (text === d.opened) return { ok: true, error: '' };
    const name = state.pull.name || 'GitHub';
    $('f-desc-note').textContent = 'Saving the description.';
    try {
      const r = await host.issues.describe(d.number, { text, base: d.base });
      const item = r && (r.item || (r.key && r.value ? r : null)); // the work as stored now: { key, value, version }
      if (item && item.key && item.value) remember(String(item.key).slice(SC_PREFIX.length), item.value, item.version);
      const now = r && typeof r.description === 'string' ? r.description : text; // as the service holds it (line ends and the like may be tidied)
      d.opened = now;
      if (now !== text) $('f-desc-edit').value = now;
      $('f-desc-note').textContent = `The description is saved on ${name}.`;
      if (r && typeof r.base === 'string') d.base = r.base; else descLoad({ id: d.id, source: { number: d.number } }); // the new `base`, for the next change
      render();
      return { ok: true, error: '' };
    } catch (err) {
      const c = scConflictOf(err);
      let error = (err && err.message) || `${name} did not answer. Nothing was changed; try again.`;
      if (c) {
        // GitHub changed it meanwhile: its version in the box, the person's own text kept below to copy from.
        error = `This changed on ${name} a moment ago. It now shows ${name}'s version. Your text is kept below; copy what you need.`;
        $('f-desc-kept').value = text;
        $('f-desc-kept-field').hidden = false;
        if (c.description !== null) { d.base = c.base; d.opened = c.description; $('f-desc-edit').value = c.description; } else descLoad({ id: d.id, source: { number: d.number } });
      }
      $('f-desc-note').textContent = error;
      return { ok: false, error };
    }
  }
  // ---- the issue's description (end) ----
  // ---- the issue's comments (begin) ----
  // The issue's conversation, read with the description (`host.issues.open`): the newest 100, oldest first, each as plain text with who wrote it
  // and when. Someone with `write_out` in a space that writes back adds a comment, and edits or deletes one made here (the host says which:
  // `mine`, `canDelete`); a comment written on GitHub changes only there. Nothing is stored here: it is read when the window opens.
  const cmtAdd = () => Boolean(through() && host.issues && typeof host.issues.comment === 'function');
  const cmtWhen = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const cmtNote = (text) => { $('f-comments-note').textContent = text; };
  const cmtFail = (err) => cmtNote((err && err.message) || `${state.pull.name || 'GitHub'} did not answer. Nothing was changed; try again.`);
  function cmtReset() {
    state.thread = null;
    $('f-comments').replaceChildren();
    $('f-comments-older').textContent = '';
    $('f-comment-add').hidden = true;
    $('f-comment-text').value = '';
    $('f-comment-send').disabled = false;
    cmtNote('');
    $('f-comments-field').hidden = true;
  }
  function cmtDraw(shown, got) {
    if (!Array.isArray(got.comments)) return;
    state.thread = { id: shown.id, number: shown.source.number, comments: got.comments.map((c) => scCommentView(c, nameOf)), older: Math.max(0, Number(got.older) || 0) };
    cmtRender();
  }
  function cmtRender() {
    const t = state.thread;
    if (!t) return;
    $('f-comments').replaceChildren(...t.comments.map(cmtItem));
    $('f-comments-older').textContent = t.older ? `${t.older} older ${t.older === 1 ? 'comment is' : 'comments are'} on ${state.pull.name || 'GitHub'}.` : '';
    $('f-comment-add').hidden = !cmtAdd();
    $('f-comments-field').hidden = !t.comments.length && !t.older && !cmtAdd();
  }
  function cmtButton(text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-small btn-quiet';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }
  function cmtItem(c) {
    const li = document.createElement('li');
    const head = document.createElement('div');
    head.className = 'comment-head';
    const name = document.createElement('span');
    name.className = 'comment-name';
    name.textContent = c.name;
    head.append(name);
    if (c.via) { const via = document.createElement('span'); via.className = 'comment-via'; via.textContent = `via ${c.via}`; head.append(via); }
    if (c.at) { const when = document.createElement('span'); when.textContent = cmtWhen(c.at); head.append(when); }
    if (c.edited) { const ed = document.createElement('span'); ed.textContent = 'edited'; head.append(ed); }
    const text = document.createElement('div');
    text.className = 'comment-text';
    text.textContent = c.text;
    li.append(head, text);
    const acts = [];
    if (c.mine && typeof host.issues.editComment === 'function') acts.push(cmtButton('Edit', () => cmtEdit(c, li)));
    if (c.canDelete && typeof host.issues.deleteComment === 'function') acts.push(cmtButton('Delete', () => cmtDelete(c)));
    if (acts.length) { const row = document.createElement('div'); row.className = 'comment-actions'; row.append(...acts); li.append(row); }
    return li;
  }
  async function cmtSend() {
    const t = state.thread;
    const text = $('f-comment-text').value;
    if (!t) return;
    if (!text.trim()) { cmtNote('Write the comment first.'); return; }
    $('f-comment-send').disabled = true;
    cmtNote('Adding the comment.');
    try {
      const made = await host.issues.comment(t.number, text);
      t.comments.push(scCommentView(made, nameOf));
      $('f-comment-text').value = '';
      cmtNote('');
      cmtRender();
    } catch (err) { cmtFail(err); } finally { $('f-comment-send').disabled = false; }
  }
  // A comment made here is edited in place: its text becomes a box with Save and Cancel.
  function cmtEdit(c, li) {
    const t = state.thread;
    const box = document.createElement('textarea');
    box.className = 'desc-edit';
    box.rows = 4;
    box.maxLength = 65536;
    box.value = c.text;
    box.setAttribute('aria-label', 'Edit the comment');
    const save = cmtButton('Save', async () => {
      if (!box.value.trim()) { cmtNote('A comment cannot be empty. Delete it instead.'); return; }
      save.disabled = true;
      try {
        const r = await host.issues.editComment(t.number, c.id, box.value + c.footer); // the signature goes back on, as it was
        t.comments = t.comments.map((x) => (x.id === c.id ? scCommentView(r, nameOf) : x));
        cmtNote('');
        cmtRender();
      } catch (err) { save.disabled = false; cmtFail(err); }
    });
    const row = document.createElement('div');
    row.className = 'comment-actions';
    row.append(save, cmtButton('Cancel', () => { cmtNote(''); cmtRender(); }));
    li.replaceChildren(box, row);
    box.focus();
  }
  async function cmtDelete(c) {
    const t = state.thread;
    let ok = false;
    try { ok = await host.ui.confirm({ title: 'Delete this comment?', message: `It is deleted on ${state.pull.name || 'GitHub'} too.`, action: 'Delete', kind: 'destructive' }); } catch (err) { ok = false; }
    if (!ok || !t) return;
    try {
      await host.issues.deleteComment(t.number, c.id);
      t.comments = t.comments.filter((x) => x.id !== c.id);
      cmtNote('');
      cmtRender();
    } catch (err) { cmtFail(err); }
  }
  $('f-comment-send').addEventListener('click', () => { cmtSend(); });
  // ---- the issue's comments (end) ----
  function setEditorHead(titleText, info) {
    $('editor-title-text').textContent = titleText;
    $('editor').setAttribute('aria-label', titleText); // the dialog's name is the title alone, not the icons in its heading
    const b = $('editor-info');
    b.hidden = !info;
    b.replaceChildren();
    // The sentence is the icon's tooltip, and also a line the icon opens and closes (a tooltip needs a long press on a phone).
    $('editor-info-text').textContent = info || '';
    hide($('editor-info-text'), true);
    b.setAttribute('aria-expanded', 'false');
    if (info) {
      b.dataset.tip = info;
      b.setAttribute('aria-label', info);
      b.setAttribute('aria-controls', 'editor-info-text');
      b.append(icon('circle-info'));
      hydrate(b);
    } else { delete b.dataset.tip; b.removeAttribute('aria-label'); b.removeAttribute('aria-controls'); }
  }
  $('editor-info').addEventListener('click', () => {
    const open = $('editor-info-text').hidden;
    hide($('editor-info-text'), !open);
    $('editor-info').setAttribute('aria-expanded', String(open));
  });
  function showIssueView(shown, on, fresh) {
    for (const el of [$('f-kind').closest('label'), $('f-notes-field')]) hide(el, on);
    if (on) for (const id of ['f-dates', 'f-waits-field', 'f-phase-field']) hide($(id), true);
    // Owners and the milestone are an issue's too (GitHub's assignees and milestone) once the host can write them (plan-github-full-sync.md,
    // sections 3 and 5); before that they stay hidden, as "not an issue's". Owners are the people picker, with the logins no member has
    // linked beside it, read only; Part of lists the plan's milestones from GitHub and the no-milestone choice.
    const sync = on && descCan();
    $('f-assignees').textContent = sync && shown.assignees && shown.assignees.length ? `Also assigned on ${state.pull.name || 'GitHub'}: ${shown.assignees.join(', ')}.` : '';
    if (on) hide($('f-owners-field'), !sync);
    if (on) {
      const ms = sync ? list().filter((x) => x.kind === 'milestone' && x.source && x.source.milestone) : [];
      if (sync) {
        $('f-parent').replaceChildren(...[{ id: '', title: `No ${kindWord('milestone')}` }, ...ms].map((x) => Object.assign(document.createElement('option'), { value: x.id, textContent: x.title })));
        $('f-parent').value = ms.some((x) => x.id === shown.parent) ? shown.parent : '';
        $('f-parent-label').textContent = cap(kindWord('milestone'));
      }
      hide($('f-parent-field'), !sync || (!ms.length && !shown.parent));
    }
    // The link to the issue is an icon beside the number in the heading (its tooltip says where it goes).
    const open = $('editor-open');
    open.replaceChildren();
    const link = on && !fresh ? sourceLink(shown) : null;
    if (link) { open.append(link); hydrate(open); }
    // The issue's text: the stored copy (cut at 2000 characters) first, drawn as text; then the whole text from GitHub, which someone who may
    // change GitHub edits here (plan-github-full-sync.md, section 1).
    descReset();
    $('f-desc').textContent = on ? shown.description : '';
    hide($('f-desc-field'), !on || !shown.description);
    if (fresh) descShowText(''); // nothing on GitHub yet: the box starts empty and is sent once the issue exists
    else if (on) descLoad(shown);
    // The one day an issue has here: a target. It is the work's `end` (its `start` stays the day the issue was opened and is not shown), the
    // plan's own and never sent to GitHub; empty, or the day it was opened, means none.
    $('f-target').value = on && targetOf(shown);
    $('f-target-note').textContent = on ? `Kept here, not on ${state.pull.name}. Empty means no target.` : '';
    hide($('f-target-field'), !on);
  }
  // A list the person picks from is in alphabetical order unless it has an order of its own (the columns, a field's choices, the outline).
  const byWords = (items, word) => items.slice().sort((a, b) => String(word(a)).localeCompare(String(word(b)), undefined, { sensitivity: 'base' }));
  // A tag as a toggle chip, the same as an owner (host.ui.peoplePicker draws them: a tick box in a label, styled by .sdk-people).
  function tagChip(value, text, on) {
    const el = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = value;
    input.checked = on;
    el.append(input, document.createTextNode(text));
    return el;
  }
  function choice(value, text, on) {
    const el = clone('tpl-check');
    el.querySelector('input').value = value;
    el.querySelector('input').checked = on;
    fill(el, { name: text });
    return el;
  }
  async function showLinks(id) {
    $('f-links-field').hidden = true;
    if (!id || !host.objects || !host.objects.linksTo) return;
    let summaries = [];
    try { summaries = await host.objects.linksTo(pointer(id)); } catch (err) { summaries = []; }
    if (!state.editing || state.editing.id !== id) return;
    const box = $('f-links');
    box.replaceChildren(...summaries.map((s) => {
      const b = document.createElement(s.open ? 'button' : 'span');
      b.className = 'link-chip';
      if (s.done) b.classList.add('done');
      if (s.open) { b.type = 'button'; b.addEventListener('click', () => host.objects.open(s.ref).catch((err) => editorError(err.message))); }
      const kind = document.createElement('b');
      kind.textContent = s.kindName || (s.module && s.module.name) || '';
      b.append(kind, document.createTextNode(` ${s.title || ''}`));
      return b;
    }));
    $('f-links-field').hidden = !summaries.length;
  }

  // What a pulled issue's window sends to the service when the space writes back, in the window's words: the title, tags and Done always;
  // the description and comments where they can be changed here; Owners and the milestone once the host writes them.
  const goesOut = () => ['title', label('tag', { many: true }), 'Done', ...(descEditable() ? ['description'] : []), ...(cmtAdd() ? ['comments'] : []), ...(descCan() ? [label('owner', { many: true }), kindWord('milestone')] : [])];
  function openEditor(id, seed) {
    const found = id ? state.entries.get(id) : null;
    if (id && !found) return;
    if (!id && !canEdit) return;
    const s = seed || {};
    // A new issue in a followed plan that writes back: the same window as an existing issue, empty; Save makes the issue, then sends the rest.
    const fresh = Boolean(!id && s.newIssue && through() && host.issues && host.issues.create);
    // A "+" in a board column opens new work in that column (its done flag with it, so the Done box starts as the column says).
    const seedCol = s.column ? currentBoard().columns.find((c) => c.id === s.column) : null;
    const shown = found ? found.e : scClean('new', { kind: s.kind || 'work', title: s.title || '', start: s.start || '', end: s.end || '', notes: s.notes || '', parent: s.parent || null, ref: s.ref || null, owners: s.owners || [], phase: s.phase || '', tags: s.tags || [], ...(seedCol ? { column: seedCol.id, done: Boolean(seedCol.done) } : {}), fields: s.fields || {} });
    // A pulled issue is read-only unless changes go back and the person may change it, or may at least set its fields (the space's own).
    const readOnly = !canEdit || (locked(shown) && !canSetFields(shown));
    const partly = !readOnly && !fresh && pulled(shown); // a pulled issue: the title, tags and Done change on GitHub (with the right to), and the fields here
    const fieldsOnly = partly && locked(shown);
    // A pulled issue gets its own view, not the whole form greyed: its number and a link, the title, the description (read only), Done, tags
    // and the plan's fields. Kind, days, who is doing it, Part of, Waits on and Phase are not an issue's and are not shown.
    const issueView = fresh || (pulled(shown) && isIssue(shown));
    state.editing = { partly, fieldsOnly, id: id || null, version: found ? found.version : undefined, readOnly, ref: shown.ref, by: shown.by, byName: shown.by ? nameOf(shown.by) : '', order: shown.order, phase: shown.phase, parent: shown.parent, column: shown.column, wasDone: shown.done, done: shown.kind === 'milestone' ? Boolean(shown.ticked) : Boolean(shown.done), newIssue: fresh };
    const titleText = fresh ? 'New issue' : issueView ? `Issue ${sourceNumber(shown)}` : id ? (readOnly ? shown.title : `Change this ${kindWord(shown.kind)}`) : cap(`Add ${kindWord(shown.kind, { a: true })}`);
    // The heading: the title, and the sentence that used to sit on the form (what changes on GitHub, what stays here) as the tooltip of an information icon
    // beside the close button.
    // The line that says the update waits for approval (core's wording and who may approve), only when what is waiting is `write_out`, the right that is
    // missing here; the host answers '' when anything else, or nothing, is pending.
    const approval = host.util.approvalLine({ permission: 'write_out' });
    setEditorHead(titleText, fresh ? `Saving makes the issue on ${state.pull.name}, with the ${goesOut().filter((w) => w !== 'Done').join(', ').replace(/, ([^,]*)$/, ' and $1')} you set here.${state.fields.length ? ' The fields stay here.' : ''}` : readOnly ? (locked(shown) ? SC_PULLED_SAY : `You can look at the ${label('plan')} but not change it.`) : fieldsOnly ? `Only the fields change here. The title, ${label('tag', { many: true })} and Done come from ${state.pull.name}.${approval ? ` ${approval}` : ''}` : partly ? `The ${goesOut().join(', ').replace(/, ([^,]*)$/, ' and $1')} change on ${state.pull.name}.${state.fields.length ? ' The fields stay here.' : ''}` : '');
    $('f-kind').replaceChildren(...SC_KINDS.map((k) => Object.assign(document.createElement('option'), { value: k, textContent: cap(kindWord(k)) })));
    $('f-kind').value = shown.kind;
    $('f-title').value = shown.title;
    $('f-start').value = shown.start;
    $('f-end').value = shown.end;
    // owners
    if (ownersPick) ownersPick.destroy();
    ownersPick = host.ui.peoplePicker($('f-owners'), { people: byWords(state.people, (p) => p.name), value: shown.owners, name: cap(label('owner', { many: true })) });
    // part of: the milestones (never itself, never something under it)
    const below = new Set(); // everything under this entry, however deep: never a place to put it
    if (id) {
      const kids = new Map();
      for (const x of list()) if (x.parent) { if (!kids.has(x.parent)) kids.set(x.parent, []); kids.get(x.parent).push(x.id); }
      const stack = [id];
      while (stack.length) for (const k of kids.get(stack.pop()) || []) if (!below.has(k)) { below.add(k); stack.push(k); }
    }
    const milestones = list().filter((x) => x.kind === 'milestone' && x.id !== id && !below.has(x.id));
    $('f-parent').replaceChildren(...[{ id: '', title: 'Nothing: at the top' }, ...milestones].map((x) => Object.assign(document.createElement('option'), { value: x.id, textContent: x.title })));
    $('f-parent').value = shown.parent && milestones.some((x) => x.id === shown.parent) ? shown.parent : '';
    hide($('f-parent-field'), !milestones.length && !shown.parent);
    $('f-parent-label').textContent = `Part of ${kindWord('milestone', { a: true })}`;
    // waits on: every milestone and work but itself and what already waits on it
    const others = scOrdered(list()).map((x) => x.entry).filter((x) => x.kind !== 'note' && x.id !== id && x.id !== shown.parent && (!id || !scMakesLoop(list(), id, x.id)));
    setupWaits(others, shown.waitsOn);
    // phase
    // The space's own set, and the phase this work holds always stays in it ("(skipped)", "(removed)"), so a save keeps it. null (no phases, or
    // hidden): no field, and a save keeps the phase the work had.
    const phases = host.util.phaseChoices(shown.phase);
    state.editing.phaseField = Boolean(phases);
    $('f-phase').replaceChildren(...[{ id: '', label: 'No phase' }, ...(phases || [])].map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: p.label })));
    $('f-phase').value = shown.phase && (phases || []).some((p) => p.id === shown.phase) ? shown.phase : '';
    hide($('f-phase-field'), !phases);
    // fields: one choice each
    $('f-fields').replaceChildren(...state.fields.map((fd) => {
      const wrap = document.createElement('label');
      wrap.className = 'sdk-field';
      const text = document.createElement('span');
      text.className = 'sdk-label';
      text.textContent = fd.label;
      const sel = document.createElement('select');
      sel.dataset.field = fd.id;
      const cur = (shown.fields || {})[fd.id] || '';
      const known = fd.options.some((o) => o.id === cur);
      // A choice the title gives (an Area from "Server: ...") cannot be taken off here, the title would give it back: only another choice is offered.
      const given = Boolean(shown.auto && shown.auto.includes(fd.id));
      sel.replaceChildren(...[...(given ? [] : [{ id: '', label: `No ${fd.label.toLowerCase()}` }]), ...fd.options].map((o) => Object.assign(document.createElement('option'), { value: o.id, textContent: o.label })));
      sel.value = known ? cur : '';
      wrap.append(text, sel);
      return wrap;
    }));
    // tags
    $('f-tags-label').textContent = cap(label('tag', { many: true }));
    $('f-tags').replaceChildren(...byWords(state.settings.tags, (t) => t.label).map((t) => tagChip(t.id, t.label, shown.tags.includes(t.id))));
    hide($('f-tags-field'), !state.settings.tags.length);
    $('f-notes').value = shown.notes;
    editorError('');
    for (const el of $('form').querySelectorAll('input, select, textarea')) el.disabled = readOnly || (partly && !($('f-fields').contains(el) || $('f-target-field').contains(el) || (descCan() && ($('f-owners-field').contains(el) || (!fieldsOnly && $('f-parent-field').contains(el)))) || (descEditable() && $('f-desc-field').contains(el)) || (cmtAdd() && $('f-comments-field').contains(el)) || (!fieldsOnly && (el.id === 'f-title' || $('f-tags').contains(el)))));
    hide($('f-save'), readOnly);
    hide($('f-cancel'), readOnly);
    hide($('f-delete'), readOnly || partly || !id);
    hide($('f-actions'), readOnly);
    $('f-delete').textContent = 'Delete';
    state.editing.armed = false;
    fitKind();
    showIssueView(shown, issueView, fresh);
    dates.start = host.ui.datePicker($('f-start'), { clearable: true });
    dates.end = host.ui.datePicker($('f-end'), { clearable: true });
    dates.target = host.ui.datePicker($('f-target'), { clearable: true });
    state.editing.opened = formSnapshot();
    editor.open({ focus: readOnly ? editor.element : $('f-title') });
    dates.start.refresh();
    dates.end.refresh();
    dates.target.refresh();
    showLinks(id);
  }
  $('f-cancel').addEventListener('click', () => editor.cancel());
  $('form').addEventListener('submit', (ev) => { ev.preventDefault(); saveForm(); });
  // Save, and Mark done or Reopen (which change the window's Done first): the window closes once it is saved.
  async function saveForm() {
    const ed = state.editing;
    if (!ed || ed.readOnly) return;
    if (ed.newIssue) { await createIssue(ed); return; }
    if (ed.partly) { await savePulled(ed); return; }
    const kind = $('f-kind').value;
    const parent = $('f-parent').value || null;
    const moved = (parent || null) !== (ed.parent || null);
    const draft = scClean(ed.id || host.util.id(), {
      kind,
      title: $('f-title').value,
      start: $('f-start').value,
      end: $('f-end').value,
      owners: ownersPick ? ownersPick.get() : [],
      waitsOn: checked($('f-waits')),
      ticked: kind === 'milestone' && Boolean(ed.done),
      column: kind === 'work' ? ed.column : undefined,
      done: kind === 'work' ? Boolean(ed.wasDone) : kind === 'milestone' ? (ed.id ? (entry(ed.id) || {}).done : false) : undefined,
      progress: ed.id ? (entry(ed.id) || {}).progress : null,
      phase: ed.phaseField ? $('f-phase').value : (ed.phase || ''), // no Phase field (none, or hidden): the work keeps its phase
      tags: checked($('f-tags')),
      fields: kind === 'work' ? fieldsFromForm(ed.id ? (entry(ed.id) || {}).fields : {}) : {},
      notes: $('f-notes').value,
      parent,
      order: ed.order && !moved ? ed.order : orderAtEnd(parent),
      by: ed.by || info.user.key,
      ref: ed.ref,
    });
    // what the person typed, checked before it is cleaned away
    if ($('f-start').value && !scIsDay($('f-start').value)) { editorError('The start is a day from 1900 to 2200, such as 2026-10-14.'); return; }
    if (kind === 'work' && $('f-end').value && !scIsDay($('f-end').value)) { editorError('The end is a day from 1900 to 2200, such as 2026-10-14.'); return; }
    if (kind === 'work' && $('f-start').value && $('f-end').value && $('f-end').value < $('f-start').value) { editorError('The end is before the start.'); return; }
    // Done is the tick (scSetDone): work moves to the board's done column when done, and out of it when not.
    let toSave = draft;
    if (kind === 'work' && Boolean(ed.done) !== Boolean(draft.done)) {
      const r = scSetDone(draft, Boolean(ed.done), { label: (k) => kindWord(k), board: currentBoard(), today: today() });
      if (r.entry) toSave = r.entry;
    }
    const problem = scProblem(draft, { datesRequired: state.settings.datesRequired, label: (k) => kindWord(k) });
    if (problem) { editorError(problem); (draft.title ? $('f-start') : $('f-title')).focus(); return; }
    $('f-save').disabled = true;
    try {
      await saveEntry(toSave, ed.version);
      editor.close();
      if (!ed.id && kind === 'work' && state.view === 'board') {
        const v = boardWork();
        if (v.on && !scFilterMatch(toSave, v.f, v.byId)) say('Added. The filter hides it.');
      }
    } catch (err) {
      if (err && err.status === 409) {
        if (err.current && state.editing) state.editing.version = err.current.version;
        editorError('Someone else changed this while you had it open. Save again to keep your changes.');
      } else editorError(err && err.message ? err.message : 'It could not be saved.');
    } finally {
      $('f-save').disabled = false;
    }
  }
  // The title, tags and Done of a pulled issue: sent to GitHub, and the editor stays open with the reason if GitHub does not take it.
  // A new issue: GitHub makes it from the title and the column; then the window becomes that issue's, and what else was set (description, tags,
  // Owners, the milestone, the fields, the target) goes the way a change to an existing issue does. If that second step is refused the issue
  // already exists, and the window says so and stays open on it.
  async function createIssue(ed) {
    const title = scLine($('f-title').value, 10000);
    if (!title) { editorError('Give it a title.'); $('f-title').focus(); return; }
    if (title.length > SC_TITLE_MAX) { editorError(`Give it a title of at most ${SC_TITLE_MAX} characters.`); $('f-title').focus(); return; }
    const name = state.pull.name || 'GitHub';
    $('f-save').disabled = true;
    let made;
    try {
      made = await host.issues.create({ title, column: ed.column || 'inbox' });
    } catch (err) {
      editorError((err && err.message) || `${name} did not answer. Nothing was made; try again.`);
      $('f-save').disabled = false;
      return;
    }
    if (!made || !made.key || !made.value) { editorError(`${name} did not answer. Nothing was made; try again.`); $('f-save').disabled = false; return; }
    const id = String(made.key).slice(SC_PREFIX.length);
    remember(id, made.value, made.version);
    render();
    // The window is now that issue's: its number, its link and its description state (the base the description is changed against).
    const e = entry(id);
    ed.id = id;
    ed.newIssue = false;
    ed.partly = true;
    ed.version = made.version;
    if (e) {
      const open = $('editor-open');
      open.replaceChildren();
      const link = sourceLink(e);
      if (link) { open.append(link); hydrate(open); }
      $('editor-title-text').textContent = `Issue ${sourceNumber(e)}`;
      $('editor').setAttribute('aria-label', `Issue ${sourceNumber(e)}`);
      const text = $('f-desc-edit').value;
      state.desc = { id, number: e.source.number, base: '', opened: '' };
      try {
        const got = await host.issues.open(e.source.number);
        if (got && typeof got.base === 'string') state.desc.base = got.base;
      } catch (err) { if (text) { editorError(`The issue is made as ${sourceNumber(e)}, but its description could not be sent: ${name} did not answer. Save again to send it.`); $('f-save').disabled = false; return; } }
    }
    $('f-save').disabled = false;
    await savePulled(ed);
    if (state.editing && state.editing.id === id && $('f-error') && !$('f-error').hidden) {
      const was = $('f-error').textContent;
      if (e && was && !was.includes('is made as')) editorError(`The issue is made as ${sourceNumber(e)}. ${was}`);
    }
  }
  async function savePulled(ed) {
    const title = scLine($('f-title').value, 10000);
    if (!title && !ed.fieldsOnly) { editorError('Give it a title.'); $('f-title').focus(); return; }
    if (title.length > SC_TITLE_MAX && !ed.fieldsOnly) { editorError(`Give it a title of at most ${SC_TITLE_MAX} characters.`); $('f-title').focus(); return; }
    const done = Boolean(ed.done);
    const picked = checked($('f-tags'));
    // The target date is the work's `end` (the space's own, never sent): empty, or the day the issue was opened, is no target.
    const target = $('f-target').value;
    const was = entry(ed.id);
    if (target && was && was.start && target < was.start) { editorError(`The target date is before the day it was opened (${dayShort(was.start)}).`); $('f-target').focus(); return; }
    const endOf = (e) => (target ? target : e.start || e.end);
    // Owners and the milestone go with the rest once the host can write them and the window shows them: a change to a linked Owner or the
    // milestone is sent to GitHub by the server, any other Owner is the plan's own; what GitHub refuses is said in the window.
    const ownersShown = descCan() && !$('f-owners-field').hidden && ownersPick;
    const parentShown = descCan() && !$('f-parent-field').hidden && !ed.fieldsOnly;
    const ownersNow = ownersShown ? ownersPick.get() : null;
    const parentNow = parentShown ? ($('f-parent').value || null) : undefined;
    const sameSet = (a, b) => a.length === b.length && a.every((k) => b.includes(k));
    $('f-save').disabled = true;
    try {
      // A changed description goes first, on its own: if GitHub refuses it, the window stays open with the reason and nothing else is saved.
      const d = await descSave();
      if (!d.ok) { editorError(d.error); return; }
      const r = await sendPulled(ed.id, (e) => {
        const owned = ownersNow && !sameSet(ownersNow, e.owners || []) ? { owners: ownersNow } : {};
        const placed = parentNow !== undefined && (parentNow || null) !== (e.parent || null) ? { parent: parentNow } : {};
        if (ed.fieldsOnly) return { ...e, fields: fieldsFromForm(e.fields), auto: scKeepAuto(e, fieldPicks()), end: endOf(e), ...owned };
        let next = { ...e, title, tags: [...e.tags.filter((t) => !tagOf(t)), ...picked], fields: fieldsFromForm(e.fields), auto: scKeepAuto(e, fieldPicks()), end: endOf(e), ...owned, ...placed }; // a tag the plan no longer lists stays as it is
        if (done !== Boolean(e.done)) { const d = scSetDone(next, done, { label: (k) => kindWord(k), board: currentBoard(), today: today() }); if (d.entry) next = d.entry; }
        return next;
      });
      if (r.ok) editor.close();
      else if (r.conflict && !ed.fieldsOnly) conflictForm(ed, title);
      else editorError(r.error);
    } finally { $('f-save').disabled = false; drawDone(); }
  }
  // GitHub changed the issue since the window was opened, and the page now holds GitHub's version. The window shows it too, so a second
  // Save cannot send the person's older text over a change they never saw; what they typed is said in the line, to copy from.
  function conflictForm(ed, typed) {
    const e = entry(ed.id);
    if (!e) return;
    const asked = typed !== e.title ? ` Your title was "${typed}".` : '';
    $('f-title').value = e.title;
    for (const box of $('f-tags').querySelectorAll('input')) box.checked = e.tags.includes(box.value);
    if (state.editing) { state.editing.done = Boolean(e.done); state.editing.opened = formSnapshot(); }
    editorError(`This changed on ${state.pull.name || 'GitHub'} a moment ago. It now shows ${state.pull.name || 'GitHub'}'s version.${asked}`);
  }
  $('f-delete').addEventListener('click', async () => {
    const ed = state.editing;
    if (!ed || !ed.id || ed.readOnly) return;
    if (!ed.armed) { ed.armed = true; $('f-delete').textContent = 'Really delete?'; return; }
    try {
      await removeEntry(ed.id);
      editor.close();
    } catch (err) {
      editorError(err && err.message ? err.message : 'It could not be deleted.');
    }
  });

  // --- the fields: Edit fields (the `columns` right; the server refuses anyone else) --------------------------------------------------
  // A draft of the plan's fields is changed in the window (scAddField, scRenameField, scAddOption, ... in schedule-lib.js), and Save writes
  // the records that changed, then the work that lost a choice (scFieldsRewrite), as one change with Undo. The fields are the space's own: in a
  // space that follows a service nothing here is sent to it.
  const fieldsEditor = host.ui.editor($('fields-editor'), { size: 'medium' });
  let draft = null; // the fields being edited
  let fieldsBusy = false;
  const fieldsError = (text) => { $('fields-error').textContent = text || ''; $('fields-error').hidden = !text; };
  function fieldButton(name, text, iconName, onClick, o) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-quiet btn-small sdk-icon-btn';
    b.setAttribute('aria-label', text);
    b.dataset.tip = text;
    if (o && o.disabled) b.disabled = true;
    if (o && o.danger) b.classList.add('btn-danger');
    b.append(icon(iconName));
    b.addEventListener('click', onClick);
    return b;
  }
  function changeDraft(r, focus) {
    if (r.problem) { fieldsError(r.problem); return false; }
    fieldsError('');
    draft = r.fields;
    drawFields(focus);
    return true;
  }
  // One field is shown at a time, chosen from a selector (nobody types the name of a field that exists); New field asks for a name.
  let pickedField = '';
  function drawFields(focus) {
    const box = $('fields-list');
    box.replaceChildren();
    if (!draft.some((f) => f.id === pickedField)) pickedField = draft.length ? draft[0].id : '';
    const pick = $('fields-pick');
    pick.replaceChildren(...draft.map((f) => Object.assign(document.createElement('option'), { value: f.id, textContent: f.label })));
    pick.value = pickedField;
    pick.hidden = !draft.length;
    draft.forEach((f, i) => {
      if (f.id !== pickedField) return;
      const block = document.createElement('div');
      block.className = 'fe-field';
      block.setAttribute('role', 'group');
      block.setAttribute('aria-label', f.label);
      const head = document.createElement('div');
      head.className = 'fe-row';
      const name = document.createElement('input');
      name.type = 'text';
      name.className = 'fe-name';
      name.value = f.label;
      name.maxLength = SC_FIELD_LABEL_MAX;
      name.setAttribute('aria-label', `Name of the field ${f.label}`);
      name.dataset.focus = `f:${f.id}`;
      name.addEventListener('change', () => { if (!changeDraft(scRenameField(draft, f.id, name.value))) name.value = f.label; });
      head.append(name,
        fieldButton('up', `Move ${f.label} up`, 'arrow-up', () => changeDraft(scMoveField(draft, f.id, -1), `f:${f.id}`), { disabled: i === 0 }),
        fieldButton('down', `Move ${f.label} down`, 'arrow-down', () => changeDraft(scMoveField(draft, f.id, 1), `f:${f.id}`), { disabled: i === draft.length - 1 }),
        fieldButton('del', `Delete the field ${f.label}`, 'trash', () => changeDraft(scDeleteField(draft, f.id)), { danger: true, disabled: Boolean(f.virtual) }));
      const opts = document.createElement('ul');
      opts.className = 'fe-opts';
      f.options.forEach((o, j) => {
        const li = document.createElement('li');
        li.className = 'fe-row';
        const text = document.createElement('input');
        text.type = 'text';
        text.value = o.label;
        text.maxLength = SC_FIELD_LABEL_MAX;
        text.setAttribute('aria-label', `Choice ${j + 1} of ${f.label}`);
        text.dataset.focus = `o:${f.id}:${o.id}`;
        text.addEventListener('change', () => { if (!changeDraft(scRenameOption(draft, f.id, o.id, text.value))) text.value = o.label; });
        li.append(text,
          fieldButton('up', `Move ${o.label} up`, 'arrow-up', () => changeDraft(scMoveOption(draft, f.id, o.id, -1), `o:${f.id}:${o.id}`), { disabled: j === 0 }),
          fieldButton('down', `Move ${o.label} down`, 'arrow-down', () => changeDraft(scMoveOption(draft, f.id, o.id, 1), `o:${f.id}:${o.id}`), { disabled: j === f.options.length - 1 }),
          fieldButton('del', `Delete the choice ${o.label}`, 'trash', () => changeDraft(scDeleteOption(draft, f.id, o.id), `a:${f.id}`), { danger: true }));
        opts.append(li);
      });
      const add = document.createElement('div');
      add.className = 'fe-add';
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = SC_FIELD_LABEL_MAX;
      input.placeholder = 'Add a choice';
      input.setAttribute('aria-label', `Add a choice to ${f.label}`);
      input.dataset.focus = `a:${f.id}`;
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn btn-small';
      go.textContent = 'Add';
      const addOption = () => { if (input.value.trim()) changeDraft(scAddOption(draft, f.id, input.value), `a:${f.id}`); };
      go.addEventListener('click', addOption);
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addOption(); } });
      add.append(input, go);
      block.append(head, opts, add);
      box.append(block);
    });
    hydrate(box);
    const lost = scFieldsRewrite(list(), state.fields, draft).length;
    $('fields-note').textContent = lost ? `Saving takes a choice off ${lost} ${kindWord('work', { many: lost !== 1 })}. You can undo it.` : draft.length ? '' : 'No fields yet.';
    $('fields-new-go').disabled = draft.length >= SC_FIELDS_MAX;
    if (focus) { const el = [...box.querySelectorAll('[data-focus]')].find((x) => x.dataset.focus === focus); if (el) el.focus(); }
  }
  function openFieldsEditor() {
    if (!canFields()) return;
    draft = state.fields.map((f) => ({ ...f, options: f.options.map((o) => ({ ...o })) }));
    fieldsError('');
    pickedField = draft.length ? draft[0].id : '';
    drawFields();
    fieldsEditor.open({ focus: $('fields-new-go') });
  }
  async function addFieldFromPrompt() {
    const text = await host.ui.prompt({ title: 'New field', label: 'Name', action: 'Add', validate: (v) => scAddField(draft, v).problem || '' });
    if (text === null) return;
    const r = scAddField(draft, text);
    if (r.field) pickedField = r.field.id;
    changeDraft(r, r.field ? `a:${r.field.id}` : '');
  }
  $('fields-new-go').addEventListener('click', addFieldFromPrompt);
  $('fields-pick').addEventListener('change', () => { pickedField = $('fields-pick').value; drawFields(); });
  $('fields-cancel').addEventListener('click', () => fieldsEditor.cancel());
  $('fields-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (fieldsBusy || !draft) return;
    const diff = scFieldsDiff(state.fields, draft);
    if (!diff.write.length && !diff.remove.length) { fieldsEditor.close(); return; }
    const rewritten = scFieldsRewrite(list(), state.fields, draft);
    const touched = [...diff.write.map((f) => f.id), ...diff.remove];
    const plan = { created: [], was: rewritten.map((e) => storedNow(e.id)).filter(Boolean), fields: touched.map((id) => ({ id, was: (state.fieldRows.get(SC_FIELD_PREFIX + id) || {}).value || null })) };
    fieldsBusy = true;
    $('fields-save').disabled = true;
    try {
      for (const f of diff.write) await writeField(f.id, scFieldValue(f));
      for (const id of diff.remove) await removeField(id);
      for (const e of rewritten) { const had = state.entries.get(e.id); await write(e, had ? had.version : undefined); }
    } catch (err) {
      try { await putBack(plan); } catch (again) { /* read on the next load */ }
      fieldsError(err && err.status === 409 ? 'Someone else changed the fields just now. Close this and try again.' : (err && err.message) || 'The fields could not be changed.');
      return;
    } finally { fieldsBusy = false; $('fields-save').disabled = false; }
    fieldsEditor.close();
    render();
    offerUndo(plan, 'Changed the fields.');
  });
  async function writeField(id, value) {
    const key = SC_FIELD_PREFIX + id;
    const had = state.fieldRows.get(key);
    const saved = await host.storage.set(key, value, had ? { version: had.version } : {});
    takeField(key, value, saved && saved.version, false);
  }
  async function removeField(id) {
    const key = SC_FIELD_PREFIX + id;
    const had = state.fieldRows.get(key);
    if (!had) return;
    await host.storage.delete(key, { version: had.version });
    takeField(key, null, 0, true);
  }

  // --- Set a field on everything the Filters show -------------------------------------------------------------------------------------
  // The one place a field is set on many pieces of work at once: a field and a choice (or no choice) from a menu, then every piece of
  // work the Board shows (so the Filters pick them) gets it. It says how many first, writes one after another with the host's pace, and
  // offers Undo, as an import does. A field is the space's own: in a followed plan nothing here goes to GitHub.
  function setFieldMenu(x) {
    if (!canFields() || importing) return;
    const items = [];
    for (const f of state.fields) {
      for (const o of f.options) items.push({ id: `${f.id}:${o.id}`, label: `${f.label}: ${o.label}`, onClick: () => setFieldOnShown(f, o) });
      items.push({ id: `${f.id}:`, label: `${f.label}: no choice`, onClick: () => setFieldOnShown(f, null) });
    }
    host.menu.show({ id: 'fields-set', at: { x, y: 4 }, items });
  }
  async function setFieldOnShown(f, o) {
    const work = boardWork();
    // An Area worked out from the title (`auto`) is read, never stored: setting a choice stores it (and takes the `auto` mark off that field), but
    // "no choice" cannot take it off, the title would give it back, so that work is left out.
    const derived = (e) => Boolean(e.auto && e.auto.includes(f.id));
    const targets = work.shown.filter((e) => canSetFields(e) && (e.fields && e.fields[f.id] || '') !== (o ? o.id : '') && (o || !derived(e)));
    const what = o ? `${f.label} to ${o.label}` : `no ${f.label}`;
    if (!targets.length) { say(`Nothing to change: everything shown already has ${what}.`); return; }
    const n = targets.length;
    const word = kindWord('work', { many: n !== 1 });
    let ok = false;
    try { ok = await host.ui.confirm({ title: `Set ${what}?`, message: `${work.on ? 'The Filters show' : 'The Board shows'} ${n} ${word} that would change.${work.on ? '' : ' Turn on a filter first to set fewer.'} You can undo it.`, action: 'Set it' }); } catch (err) { ok = false; }
    if (!ok) return;
    importing = true;
    const plan = { created: [], was: [], fields: [] };
    let done = 0;
    let failure = '';
    const progress = () => `Setting ${what}: ${done} of ${n}.`;
    try {
      for (const t of targets) {
        const had = storedNow(t.id);
        if (!had) { done += 1; continue; }
        const fields = { ...(t.fields || {}) };
        if (o) fields[f.id] = o.id; else delete fields[f.id];
        const auto = t.auto ? t.auto.filter((id) => id !== f.id) : undefined;
        try { await paced(() => write({ ...t, fields, auto: auto && auto.length ? auto : undefined }, (storedNow(t.id) || {}).version), progress); } catch (err) { failure = (err && err.message) || 'It could not be written.'; break; }
        plan.was.push({ id: t.id, value: had.value });
        done += 1;
        if (n >= PACE_SHOW_FROM) showProgress(progress());
      }
    } finally { importing = false; endProgress(); }
    render();
    const set = plan.was.length;
    if (failure) say(`Set ${what} on ${set} of ${n} ${word}. ${failure}`, 'danger');
    if (set) offerUndo(plan, `Set ${what} on ${set} ${kindWord('work', { many: set !== 1 })}.`);
  }

  // --- what other modules may ask of this one ----------------------------------------------------------------------------------
  // The actions library's handlers (ACTION_HANDLERS in schedule-lib-actions.js: addMilestone, addWork, addNote, setDone,
  // updateEntry), carried out here by the SDK (host.actions.fromLibrary) when a person's page carries a request, as the server's
  // runner carries an agent's (the manifest's actions.server). The handler reads what the SDK gives both ways (ctx.settings,
  // ctx.util.label, order and rollup, ctx.space.phases) and answers everything an edit's save does: the entry, the milestones'
  // done and progress, and the link to what it was made from. They run under the rights of the page that carries them (canEdit).
  let carried = null; // the handlers, carried out in this page (set below, before anything is drawn)
  const REFUSED = `You may not add to the ${label('plan')} here.`;
  const CHANGE_REFUSED = `You may not change the ${label('plan')} here.`;
  // Once a request's writes are made, they show at once.
  async function afterAction({ writes }) {
    for (const w of writes) if (!takeBoard(String(w.key), w.value, w.version, false) && !takeField(String(w.key), w.value, w.version, false)) remember(String(w.key).slice(SC_PREFIX.length), w.value, w.version);
    render();
  }
  if (host.actions && host.actions.provide && host.actions.fromLibrary) carried = host.actions.fromLibrary(ACTION_HANDLERS, { after: afterAction });
  if (carried) {
    host.actions.provide(Object.fromEntries(Object.entries(carried).map(([name, fn]) => [name, (input, by) => {
      if (!canEdit) throw new Error(name.startsWith('add') ? REFUSED : CHANGE_REFUSED);
      if (pullOn() && (name.startsWith('add') || pulled(entry(input && input.ref && input.ref.id)))) throw new Error(SC_PULLED_SAY);
      return fn(input, by);
    }])));
  }
  if (host.objects && host.objects.onOpen) {
    host.objects.onOpen((ref) => {
      if (ref.module !== info.module.id || ref.kind !== 'plan') return;
      const show = () => openEditor(ref.id);
      if (state.loaded) show(); else state.openWanted = show;
    });
  }

  // --- the plan as a JSON file: Export, and Import (add to the plan, or replace it) -----------------------------------------------------
  // The format is in src/FORMAT.md; the rules (what is read, what is refused) are in schedule-lib-file.js. A file is read whole and
  // checked before anything is written. The writes are the plan's own (host.storage.set, one entry at a time, as an edit is), so
  // they need the edit right and meet the same guards; Replace needs the clear right as well. A write that fails puts back what was
  // there. For a short time after, Undo puts back what the import changed.
  const UNDO_SECONDS = 30;
  let importing = false;
  let undoTimer = 0;
  let undoPlan = null; // { created: [ids], was: [{ id, value }] }: what the last import changed
  const canClear = () => host.can('clear');
  function deliver(blob, name) {
    if (host.files && typeof host.files.save === 'function') return host.files.save(blob, { name });
    const address = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = address;
    a.download = name;
    a.rel = 'noopener';
    a.hidden = true;
    $('app').append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(address), 60000);
    return true;
  }
  async function exportPlan() {
    if (!state.entries.size) { say('There is nothing in the plan to export yet.'); return; }
    try {
      const body = JSON.stringify(scExportFile(list(), { module: info.module.id, boards: [currentBoard()], fields: state.fields }), null, 2);
      await deliver(new Blob([body], { type: 'application/json' }), scExportName(today()));
    } catch (err) { say('This browser would not save the file.', 'danger'); }
  }
  // What a file holds, in the plan's words: "3 milestones, 5 work and 1 note".
  function countWords(entries) {
    const parts = SC_KINDS.map((k) => [k, entries.filter((e) => e.kind === k).length]).filter((x) => x[1]).map(([k, n]) => `${n} ${kindWord(k, { many: n !== 1 })}`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || 'nothing';
  }
  const storedNow = (id) => { const x = state.entries.get(id); return x ? { id, value: scValue(x.e), version: x.version } : null; };
  // Puts back what an import changed: the entries it made come off, the ones it replaced or removed return. Others' work is left.
  async function writeBoard(value) {
    const saved = await host.storage.set(BOARD_KEY, value, state.boardVersion === undefined ? {} : { version: state.boardVersion });
    state.boardRaw = value;
    state.boardVersion = saved && saved.version;
  }
  // The host lets a module save about 240 times a minute for one person; over that it answers 429 and says how long to wait. A big import,
  // or the Undo of one, would stop half way. So each write waits as long as it is told and carries on, and the bar says how far it is.
  const PACE_WAITS_MAX = 12; // a wait is at most a minute, so this is far past anything real
  const PACE_SHOW_FROM = 30; // a run of fewer writes than this is over in a moment and shows no progress
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
  function showProgress(text) {
    clearTimeout(undoTimer);
    $('undo-text').textContent = text;
    $('undo-btn').hidden = true;
    $('undo').hidden = false;
  }
  function endProgress() { $('undo-btn').hidden = false; $('undo').hidden = true; }
  async function paced(fn, progress) {
    for (let tries = 0; ; tries += 1) {
      try { return await fn(); } catch (err) {
        if (!(err && err.status === 429) || tries >= PACE_WAITS_MAX) throw err;
        const secs = Math.min(65, Math.max(1, Math.ceil(Number(err.retryAfter)) || 5));
        for (let left = secs; left > 0; left -= 1) {
          if (progress) showProgress(`${progress()} Waiting ${left} ${left === 1 ? 'second' : 'seconds'} for the ${label('plan')} to catch up.`);
          await sleepMs(1000);
        }
      }
    }
  }
  // Puts back what `plan` changed, one write at a time, each waiting out the host's limit. Never stops at the first it cannot do: answers
  // { total, failed, rest } where `rest` is what could not be put back, in the shape of a plan, so Undo can be offered for it again.
  async function putBack(plan, verb) {
    const things = (plan.fields || []).length + plan.created.length + plan.was.length + (plan.board ? 1 : 0);
    let done = 0;
    const progress = () => `${verb || 'Putting it back'}: ${done} of ${things}.`;
    const step = () => { done += 1; if (things >= PACE_SHOW_FROM) showProgress(progress()); };
    const rest = { created: [], was: [], fields: [] };
    const fail = (err) => { rest.error = rest.error || (err && err.message) || ''; };
    if (plan.board) {
      try {
        if (plan.board.was) await paced(() => writeBoard(plan.board.was), progress);
        else if (state.boardRaw) { await paced(() => host.storage.delete(BOARD_KEY, { version: state.boardVersion }), progress); state.boardRaw = null; state.boardVersion = undefined; }
      } catch (err) { /* read again on its change */ }
      step();
    }
    for (const f of plan.fields || []) {
      try { await paced(() => (f.was ? writeField(f.id, f.was) : removeField(f.id)), progress); } catch (err) { rest.fields.push(f); fail(err); }
      step();
    }
    for (const id of plan.created) {
      const x = state.entries.get(id);
      if (x) {
        try { await paced(() => host.storage.delete(SC_PREFIX + id, { version: x.version }), progress); } catch (err) { if (err && err.status === 429) { rest.created.push(id); fail(err); step(); continue; } /* gone already */ }
        state.entries.delete(id);
        host.objects.setLinks(pointer(id), []).catch(() => {});
      }
      step();
    }
    for (const w of plan.was) {
      const x = state.entries.get(w.id);
      try {
        const saved = await paced(() => host.storage.set(SC_PREFIX + w.id, w.value, x ? { version: x.version } : {}), progress);
        remember(w.id, w.value, saved && saved.version);
        host.objects.setLinks(pointer(w.id), w.value.ref ? [w.value.ref] : []).catch(() => {});
      } catch (err) { rest.was.push(w); fail(err); }
      step();
    }
    try { await paced(() => settleMilestones(), progress); } catch (err) { /* read on the next load */ }
    render();
    return { total: things, failed: rest.created.length + rest.was.length + rest.fields.length, rest };
  }
  // `newBoard`: the file's board to store first (the columns right, `columns`, is asked of the server by that write: a refusal is the
  // server's own sentence and nothing has been written yet).
  // `newFields`: the fields the file defines that the plan lacks or has to gain choices on (stored first; the `columns` right is asked of the
  // server by those writes). `mode` 'update' writes only the entries given, which are the plan's own changed in what the space owns.
  // What a failed import says: nothing was imported, or, when the put-back could not finish, how many entries keep the imported values.
  const importFailure = (err) => {
    const base = err && err.status === 409 ? 'Someone else changed the plan just now.' : (err && err.message) || '';
    const n = err && err.notPutBack;
    if (n) return `${base} Stopped part way: ${n} ${n === 1 ? 'entry keeps' : 'entries keep'} the imported values.`.trim();
    return err && err.status === 409 ? `${base} Nothing was imported. Try again.` : `Nothing was imported. ${base}`.trim();
  };
  async function applyImport(entries, mode, newBoard, newFields) {
    const plan = { created: [], was: [] };
    importing = true;
    const total = (newBoard ? 1 : 0) + (newFields ? newFields.length : 0) + entries.length;
    let done = 0;
    const progress = () => `Importing: ${done} of ${total}.`;
    const step = () => { done += 1; if (total >= PACE_SHOW_FROM) showProgress(progress()); };
    try {
      if (newBoard) {
        plan.board = { was: state.boardRaw };
        await paced(() => writeBoard(scBoardValue(newBoard)), progress);
        step();
      }
      if (newFields && newFields.length) {
        plan.fields = newFields.map((f) => ({ id: f.id, was: (state.fieldRows.get(SC_FIELD_PREFIX + f.id) || {}).value || null }));
        for (const f of newFields) { await paced(() => writeField(f.id, scFieldValue(f)), progress); step(); }
      }
      const keep = new Set(entries.map((e) => e.id));
      for (const e of entries) {
        const had = storedNow(e.id);
        if (had) plan.was.push({ id: e.id, value: had.value }); else plan.created.push(e.id);
        await paced(() => write(e, (storedNow(e.id) || {}).version), progress);
        step();
      }
      if (mode === 'replace') {
        for (const old of list().filter((x) => !keep.has(x.id))) {
          const had = storedNow(old.id);
          if (!had) continue;
          plan.was.push({ id: old.id, value: had.value });
          await host.storage.delete(SC_PREFIX + old.id, { version: had.version });
          state.entries.delete(old.id);
          host.objects.setLinks(pointer(old.id), []).catch(() => {});
        }
      }
    } catch (err) {
      // What was written is put back; if some of it cannot be, the person is told how many entries keep the imported values.
      let left = plan.created.length + plan.was.length;
      try { left = (await putBack(plan, 'Putting it back')).failed; } catch (again) { /* left stays as counted */ }
      if (left) err.notPutBack = left;
      throw err;
    } finally { importing = false; endProgress(); }
    for (const e of entries) if (e.ref) host.objects.setLinks(pointer(e.id), [e.ref]).catch(() => {});
    await paced(() => settleMilestones(), progress);
    render();
    return plan;
  }
  function offerUndo(plan, text) {
    clearTimeout(undoTimer);
    undoPlan = plan;
    $('undo-text').textContent = text;
    $('undo-btn').hidden = false;
    $('undo').hidden = false;
    undoTimer = setTimeout(() => { undoPlan = null; $('undo').hidden = true; }, UNDO_SECONDS * 1000);
  }
  $('undo-btn').addEventListener('click', async () => {
    const plan = undoPlan;
    clearTimeout(undoTimer);
    undoPlan = null;
    $('undo').hidden = true;
    if (!plan) return;
    importing = true; // nothing else is imported while this runs
    try {
      const r = await putBack(plan);
      if (!r.failed) say('Put back.', 'success');
      else {
        // Not everything could be: say how many, and keep Undo for what is left.
        say(`Put back ${r.total - r.failed} of ${r.total}.${r.rest.error ? ` ${r.rest.error}` : ''} Undo again for the rest.`, 'danger');
        offerUndo(r.rest, `${r.failed} ${r.failed === 1 ? 'entry is' : 'entries are'} not put back yet.`);
      }
    } catch (err) { say((err && err.message) || 'It could not be put back.', 'danger'); } finally { importing = false; if (!undoPlan) endProgress(); }
  });
  // Check file: the same reading as Import, nothing written. Says what the file would add, or its problems.
  async function showCheck(file, parsed) {
    const name = String(file.name || 'the file').slice(0, 60);
    let o;
    if (parsed.problem) {
      const all = parsed.problems || [parsed.problem];
      o = { title: all.length > 1 ? `This file has ${all.length} problems` : 'This file has a problem', message: `${all.map((p, i) => (all.length > 1 ? `${i + 1}. ${p}` : p)).join('\n\n')}${all.length > 5 && parsed.problems ? '\n\nOnly the first problems are listed: fix them and check again.' : ''}`, action: 'OK', cancel: 'Close' };
    } else {
      const n = parsed.entries.length;
      if (parsed.update) {
        const r = scApplyUpdate(parsed.entries, list());
        const more = [r.missing ? `${r.missing} ${r.missing === 1 ? 'is' : 'are'} not in the ${label('plan')}` : '', r.same ? `${r.same} would not change` : '', parsed.fields.length ? `${parsed.fields.length} ${parsed.fields.length === 1 ? 'field is' : 'fields are'} added or gain choices` : ''].filter(Boolean);
        o = { title: `This file is good: Update by id would change ${r.entries.length} ${r.entries.length === 1 ? 'entry' : 'entries'}`, message: `${n} ${n === 1 ? 'entry' : 'entries'} in ${name}${more.length ? `; ${more.join('; ')}` : ''}. Nothing was changed.`, action: 'OK', cancel: 'Close' };
      } else o = { title: `This file is good: it would add ${n} ${n === 1 ? 'entry' : 'entries'}`, message: `${countWords(parsed.entries)}, from ${name}. Nothing was changed.${parsed.fields && parsed.fields.length ? ` It adds ${parsed.fields.length} ${parsed.fields.length === 1 ? 'field' : 'fields'} or choices.` : ''}`, action: 'OK', cancel: 'Close' };
    }
    try { await host.ui.confirm(o); } catch (err) { /* closed */ }
  }
  async function importFile(file, mode) {
    if (!file || importing || (mode === 'update' || mode === 'check' ? !canEdit : !canAdd()) || (mode === 'replace' && !canClear())) return;
    if (file.size > SC_FILE.maxBytes) { say(`The file is too big: at most ${SC_FILE.maxBytes / 1024 / 1024} MB.`, 'danger'); return; }
    let text;
    try { text = await file.text(); } catch (err) { say('That file could not be read.', 'danger'); return; }
    const parsed = scParseFile(text, { label: (k) => kindWord(k), datesRequired: state.settings.datesRequired, fields: state.fields, mode });
    if (mode === 'check') { await showCheck(file, parsed); return; }
    if (parsed.problem) { say(parsed.problem, 'danger'); return; }
    if (parsed.fields && parsed.fields.length && !canFields()) { say('This file defines fields, and only someone who can change the columns and fields may add those. Take them out of the file, or ask them.', 'danger'); return; }
    if (mode === 'update') { await updateById(file, parsed); return; }
    if (mode === 'add' && state.entries.size + parsed.entries.length > SC_FILE.maxPlan) { say(`The plan holds at most ${SC_FILE.maxPlan} entries. This file would make ${state.entries.size + parsed.entries.length}.`, 'danger'); return; }
    const words = countWords(parsed.entries);
    const name = String(file.name || 'the file').slice(0, 60);
    let ok = false;
    try {
      ok = await host.ui.confirm(mode === 'add'
        ? { title: `Add ${words} to the ${label('plan')}?`, message: `From ${name}. What is in the ${label('plan')} now stays.`, action: 'Add to the plan' }
        : { title: `Replace the ${label('plan')}?`, message: `The ${state.entries.size} ${state.entries.size === 1 ? 'entry' : 'entries'} in the ${label('plan')} come off it and ${words} from ${name} go in.\n\nYou can undo this for ${UNDO_SECONDS} seconds.`, action: 'Replace the plan', kind: 'destructive' });
    } catch (err) { ok = false; }
    if (!ok) return;
    let entries;
    try {
      // The file's board is stored when it replaces the plan, or when the plan has no board of its own yet; an Add to a plan whose
      // board was edited keeps that board (work in a column it does not have lands in its first column, as scColumnOf says).
      const fileBoard = parsed.boards && parsed.boards[0] ? parsed.boards[0] : null;
      const newBoard = fileBoard && (mode === 'replace' || !state.boardRaw) ? fileBoard : null;
      entries = scImportEntries(parsed.entries, { mode, existing: list(), newId: () => host.util.id(), orderAfter: (prev) => host.util.order(prev, null), by: info.user.key, board: newBoard || currentBoard() });
      const plan = await applyImport(entries, mode, newBoard, parsed.fields);
      offerUndo(plan, mode === 'add' ? `Added ${words}.` : `Replaced the ${label('plan')} with ${words}.`);
    } catch (err) {
      say(importFailure(err), 'danger');
    }
  }
  // Update by id: only what the space owns (fields, days, owners, order) on the entries that are in the plan; nothing else about them.
  async function updateById(file, parsed) {
    const name = String(file.name || 'the file').slice(0, 60);
    const r = scApplyUpdate(parsed.entries, list());
    if (!r.entries.length && !parsed.fields.length) { say(r.missing ? `None of the ${parsed.entries.length} entries in the file is in the ${label('plan')}. Nothing was changed.` : 'Nothing in the file would change the plan.'); return; }
    const n = r.entries.length;
    let ok = false;
    try {
      ok = await host.ui.confirm({ title: `Update ${n} ${n === 1 ? 'entry' : 'entries'} by id?`, message: `From ${name}. This sets only the fields, days, ${label('owner', { many: true })} and order the file gives, on entries with the same id. Titles, columns and the rest stay.${r.missing ? `\n\n${r.missing} ${r.missing === 1 ? 'entry is' : 'entries are'} not in the ${label('plan')} and ${r.missing === 1 ? 'is' : 'are'} skipped.` : ''}\n\nYou can undo this for ${UNDO_SECONDS} seconds.`, action: 'Update by id' });
    } catch (err) { ok = false; }
    if (!ok) return;
    try {
      const plan = await applyImport(r.entries, 'update', null, parsed.fields);
      offerUndo(plan, `Updated ${n} ${n === 1 ? 'entry' : 'entries'} by id.`);
    } catch (err) {
      say(importFailure(err), 'danger');
    }
  }
  let picker = null;
  function pickFile(mode) {
    if ((mode === 'update' || mode === 'check' ? !canEdit : !canAdd()) || importing || (mode === 'replace' && !canClear())) return;
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = '.json,application/json';
      picker.hidden = true;
      picker.setAttribute('aria-label', 'Plan file');
      picker.addEventListener('change', () => { const f = picker.files && picker.files[0]; const m = picker.dataset.mode; picker.value = ''; importFile(f, m); });
      $('app').append(picker);
    }
    picker.dataset.mode = mode;
    picker.click();
  }
  function moreItems() {
    const items = [{ id: 'export', label: 'Export as JSON', icon: 'file-export', disabled: !state.entries.size, hint: state.entries.size ? '' : 'Nothing yet', onClick: exportPlan }];
    if (canEdit) items.push({ id: 'check', label: 'Check file', icon: 'file-circle-check', disabled: importing, onClick: () => pickFile('check') });
    if (canEdit) items.push({ id: 'import-update', label: 'Import JSON: update by id', icon: 'file-import', disabled: importing, onClick: () => pickFile('update') });
    if (canAdd()) items.push({ id: 'import-add', label: 'Import JSON: add to the plan', icon: 'file-import', disabled: importing, onClick: () => pickFile('add') });
    if (canAdd() && canClear()) items.push({ id: 'import-replace', label: 'Import JSON: replace the plan', icon: 'file-import', danger: true, disabled: importing, onClick: () => pickFile('replace') });
    return items;
  }
  host.on('toolbar', (e) => {
    if (takeFilter(e)) return;
    if (e.id === 'plan-search') { setSearch(e.value); return; }
    if (e.id === 'plan-pull') { pullNow(); return; }
    if (e.id === 'col-add') { addColumn(); return; }
    if (e.id === 'fields-edit') { openFieldsEditor(); return; }
    if (e.id === 'fields-set') { setFieldMenu(Number(e.x) || 0); return; }
    if (e.id === 'board-rows') { setRows(e.value === 'field' && state.fields.length ? `field:${state.fields[0].id}` : e.value === 'none' ? '' : String(e.value || '')); return; }
    if (e.id === 'board-field') { setRows(String(e.value || '')); return; }
    if (e.id !== 'plan-more') return;
    host.menu.show({ id: 'plan-more', at: { x: Number(e.x) || 0, y: 4 }, items: moreItems() });
  });

  // --- settings, phases ---------------------------------------------------------------------------------------------------------
  function takeSettings(v) {
    const s = v && typeof v === 'object' ? v : {};
    state.settings = {
      datesRequired: s.datesRequired !== false,
      dependencies: s.dependencies !== false,
      progressBy: s.progressBy === 'work' ? 'work' : 'milestones',
      defaultView: s.defaultView === 'list' || s.defaultView === 'board' ? s.defaultView : 'timeline',
      boardColumns: s.boardColumns === 'priority' ? 'priority' : 'stages',
      sizing: s.sizing === 'points' || s.sizing === 'tshirt' ? s.sizing : 'off',
      tags: (Array.isArray(s.tags) ? s.tags : []).filter((t) => t && typeof t.id === 'string' && typeof t.label === 'string'),
    };
  }
  const takePhases = () => { try { state.phases = (host.phases() || []).filter((p) => p && typeof p.id === 'string'); } catch (err) { state.phases = []; } };
  // `phaseStates` is any change of the set; `phases` alone is a skip or a date change, which `phaseStates` does not carry.
  host.on('phaseStates', () => { takePhases(); redraw(); });
  host.on('phases', () => { takePhases(); redraw(); });

  // --- start -----------------------------------------------------------------------------------------------------------------
  const fit = () => {
    const w = host.rootElement.clientWidth;
    if (!w) return;
    const next = w < 520;
    if (next === narrow) return;
    narrow = next;
    $('app').classList.toggle('narrow', narrow);
    if (state.loaded && (state.view === 'timeline' || state.view === 'list')) render();
  };
  fit();
  new ResizeObserver(fit).observe(host.rootElement);
  viewSwitch = host.ui.viewSwitch({ id: 'view', label: 'View', options: VIEW_OPTIONS(), value: 'timeline', onChange: showView });
  let wired = false;
  async function load() {
    $('msg').hidden = true;
    $('loading').hidden = true;
    $('app').hidden = false;
    try {
      const [people, settings, pull, , canFollow] = await Promise.all([
        host.people().catch(() => []),
        host.settings.get().catch(() => null),
        host.issues && host.issues.status ? host.issues.status().catch(() => null) : null,
        loadEntries(),
        host.setup && host.setup.can ? host.setup.can().catch(() => false) : false,
      ]);
      state.canFollow = canFollow === true;
      takePull(pull);
      state.people = people;
      takeSettings(settings);
      takePhases();
      loadFilter();
      try { const kept = localStorage.getItem(ROWS_KEY) || ''; state.rows = scRowsByOk(kept) ? kept : ''; } catch (err) { state.rows = ''; }
      // The view: the person's own choice, else the List on a phone, else the plan's default.
      let mine = '';
      try { mine = localStorage.getItem(VIEW_KEY) || ''; } catch (err) { /* none */ }
      state.view = mine === 'list' || mine === 'timeline' || mine === 'board' ? mine : pullOn() ? 'board' : narrow ? 'list' : state.settings.defaultView;
      await Promise.all([...new Set(['plus', 'pen', 'trash', 'rotate-left', 'circle-check', 'link', 'right-left', 'file-export', 'file-import', 'file-circle-check', 'flag', 'bars-progress', 'note-sticky', 'diagram-project', 'chart-gantt', 'list', 'table-columns', 'arrow-left', 'arrow-right', 'square-check', 'square', 'rotate', 'arrow-up-right-from-square', 'triangle-exclamation', 'sliders', 'arrow-up', 'arrow-down', ...state.settings.tags.map((t) => t.icon).filter(Boolean)])].map(wantIcon));
      state.loaded = true;
      render();
      loadLinks().catch(() => {});
      if (!wired) {
        wired = true;
        host.settings.onChange((v) => { takeSettings(v); if (state.loaded) render(); });
        // A pull runs on the server's timer: look again each minute, and read the plan when it has moved.
        // Set up is the host's panel: the 'setup' event says it closed. Coming back to the page (a click here, or the tab shown again) looks at once too.
        const again = () => { if ($('app') && !document.hidden) refreshPull(true); };
        window.addEventListener('focus', again);
        document.addEventListener('visibilitychange', again);
        host.on('setup', () => refreshPull(true)); // Set up closed: the Follow button there acts at once
        const t = setInterval(() => { if (!$('app')) return void clearInterval(t); if (!document.hidden) refreshPull(true); }, 60000);
      }
      if (state.openWanted) { const f = state.openWanted; state.openWanted = null; f(); }
    } catch (err) {
      $('app').hidden = true;
      showMsg(`The ${label('plan')} could not load`, err.message, load);
    }
  }
  await load();
})();
