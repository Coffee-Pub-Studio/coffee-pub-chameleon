// The Timesheets module: the hours people spend in a space. Each person logs their own time entries (a day, how long, a note,
// optionally the task or plan and the phase it was spent on); someone with "Change anyone's hours" may add or fix anyone's. Three
// views: Week (this person's days, the default), Everyone (by person and day, with totals) and By task or phase. The entries live
// in the module's store (see timesheets-lib.js); the server keeps whose hours they are (guards.keys[].owner). This page draws into
// the markup in timesheets.html by cloning its templates and filling their [data-slot] and [data-icon] hooks. Nothing here names
// another module, money or clients: the Billable switch shows only while another module that reads billable time is on in the
// space, and an entry shows "Invoiced" when such a module links to it. A person may also run a clock (one at a time, in any space,
// kept in their own data): stopping it opens the editor with the time it ran, and saving makes an ordinary entry.
(async () => {
  'use strict';

  const host = (document.currentScript && document.currentScript.host) || window.host;
  const root = host.root;
  const word = host.util.word;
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
    showMsg('Timesheets could not start', err.message, () => location.reload());
    return;
  }
  if (info.context.scope !== 'space') {
    showMsg(`${info.module.name} opens in ${word('space', { a: true })}.`);
    return;
  }
  /*__LIB__*/

  const canEdit = host.can('edit');
  const canManage = canEdit && host.can('manage_any');
  const me = info.user.key;

  // --- state ---------------------------------------------------------------------------------------------------------
  const today = () => host.util.ymd(new Date());
  const state = {
    entries: new Map(), // id -> { entry, version }
    people: [], // [{ key, name }]
    view: 'week',
    week: weekStart(today()), // the Monday of the week shown in Week and Everyone
    whose: 'all', // By task or phase: 'all' or 'mine'
    readers: [], // the ids of other modules on in this space that read billable time
    links: new Map(), // entry id -> the summaries that point at it
    hiddenLinks: new Map(), // entry id -> how many links point at it from what this person can't see
    titles: new Map(), // objectKey -> the linked task's title now ('' while gone or hidden)
    gone: new Set(), // objectKey of a linked task the host says is gone (not one this person may not see)
    loaded: false,
    editing: null,
    clock: null, // this person's running clock (timesheets-lib.js cleanClock), in this space or another, or null
    stillMs: CLOCK_STILL_MS, // how long a clock runs before "Still working?" (the person's own setting)
  };
  const here = () => (host.space() && host.space().id) || info.context.spaceId || '';
  const nameOf = (key) => (state.people.find((p) => p.key === key) || {}).name || '';
  const personWords = (e) => nameOf(e.byKey) || e.by || 'Someone who left';
  const all = () => [...state.entries.values()].map((x) => x.entry);
  const billableOn = () => state.readers.length > 0;
  // The SDK's list of what a Phase field offers (null: no phases here, or hidden), and the label of a phase an entry names, "Booking (removed)" style.
  const phaseChoices = (held) => host.util.phaseChoices(held);
  const phaseLabel = (id) => { if (!id) return ''; const p = (phaseChoices(id) || []).find((x) => x.id === id); return p ? p.label : ''; };
  const mayChange = (e) => canEdit && (e.byKey === me || canManage);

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
  const TASK_GONE_WORDS = 'A task that was deleted';
  const TASK_HIDDEN_WORDS = 'A task you can\'t see';
  const say = (text, kind) => { if (text && host.ui && host.ui.toast) host.ui.toast(String(text), kind ? { kind } : undefined).catch(() => {}); };

  // Days in words: "Mon, Dec 7"; the year only when it is not this one.
  const thisYear = new Date().getFullYear();
  const dayDate = (d) => host.util.parseYmd(d);
  const yearIf = (x) => (x.getFullYear() !== thisYear ? { year: 'numeric' } : {});
  const dayShort = (d) => { const x = dayDate(d); return x.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...yearIf(x) }); };
  const dayLong = (d) => { const x = dayDate(d); return x.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...yearIf(x) }); };
  const weekday = (d) => dayDate(d).toLocaleDateString(undefined, { weekday: 'short' });
  const rangeWords = (start) => `${dayShort(start)} to ${dayShort(addDays(start, 6))}`;
  const isThisWeek = () => state.week === weekStart(today());

  // --- the entry store ---------------------------------------------------------------------------------------------------
  const remember = (id, value, version) => {
    const e = value ? cleanEntry(id, value) : null;
    if (e) state.entries.set(id, { entry: e, version }); else state.entries.delete(id);
  };
  async function loadEntries() {
    state.entries.clear();
    for (const it of await host.storage.list(TIME_PREFIX)) remember(it.key.slice(TIME_PREFIX.length), it.value, it.version);
  }
  host.on('change', (e) => {
    if (!String(e.key).startsWith(TIME_PREFIX) || e.scope === 'spaces' || e.scope === 'person' || e.scope === 'environment') return;
    remember(String(e.key).slice(TIME_PREFIX.length), e.deleted ? null : e.value, e.version);
    if (state.loaded) { render(); lookTitles(); }
  });
  host.on('changes', (e) => {
    if (e.scope === 'spaces' || e.scope === 'person' || e.scope === 'environment') return;
    const list = (Array.isArray(e.changes) ? e.changes : []).filter((c) => String(c.key).startsWith(TIME_PREFIX));
    if (!list.length) return;
    if (list.some((c) => !c.deleted && c.value === undefined)) { if (state.loaded) loadEntries().then(render).catch(() => {}); return; }
    for (const c of list) remember(String(c.key).slice(TIME_PREFIX.length), c.deleted ? null : c.value, c.version);
    if (state.loaded) render();
  });
  const pointer = (id) => host.objects.make('time', id);
  async function saveEntry(e, version) {
    const id = e.id || host.util.id();
    const value = entryValue(e);
    const saved = await host.storage.set(TIME_PREFIX + id, value, version === undefined ? {} : { version });
    const stored = cleanEntry(id, (saved && saved.value) || value);
    state.entries.set(id, { entry: stored, version: saved && saved.version });
    host.objects.setLinks(pointer(id), stored.ref ? [stored.ref] : []).catch(() => {});
    render();
    return stored;
  }
  async function removeEntry(id) {
    const had = state.entries.get(id);
    await host.storage.delete(TIME_PREFIX + id, had ? { version: had.version } : {});
    state.entries.delete(id);
    host.objects.setLinks(pointer(id), []).catch(() => {});
    render();
  }

  // --- what points at the entries: an invoice marks one "Invoiced" ----------------------------------------------------------
  // A link from a module that reads billable time (state.readers) is an invoice. When the host also says how many links point at
  // an entry from what this person can't see (`withheld` on its row), that is "On an invoice you can't see".
  let linksAsked = 0;
  async function loadLinks() {
    if (!host.objects || !host.objects.linksToAll || !billableOn()) { if (state.links.size || state.hiddenLinks.size) { state.links = new Map(); state.hiddenLinks = new Map(); render(); } return; }
    const ids = [...state.entries.keys()];
    const ask = ++linksAsked;
    const next = new Map();
    const hidden = new Map();
    for (let i = 0; i < ids.length; i += 200) {
      let answer = [];
      try { answer = await host.objects.linksToAll(ids.slice(i, i + 200).map(pointer)); } catch (err) { return; }
      for (const row of Array.isArray(answer) ? answer : []) {
        if (!row || !row.ref) continue;
        if (Array.isArray(row.summaries)) next.set(row.ref.id, row.summaries);
        if (Number(row.withheld) > 0) hidden.set(row.ref.id, Number(row.withheld));
      }
    }
    if (ask !== linksAsked) return;
    state.links = next;
    state.hiddenLinks = hidden;
    if (state.loaded) render();
  }
  host.on('links', () => { loadLinks().catch(() => {}); });
  // 'shown' (on an invoice this person sees), 'hidden' (on one they can't see) or ''.
  function invoicedOf(id) {
    if (!billableOn()) return '';
    const list = state.links.get(id) || [];
    if (list.some((s) => s && s.ref && state.readers.includes(s.ref.module))) return 'shown';
    return state.hiddenLinks.get(id) ? 'hidden' : '';
  }
  const INVOICED_WORDS = { shown: 'Invoiced', hidden: 'On an invoice you can\'t see' };

  // Which other modules on in this space read billable time: found by their manifest (the host's answer), never by name. Asked on
  // load, on focus and every 30 seconds, as the Itinerary asks whether Budget is on.
  async function lookReaders() {
    if (!host.billable || typeof host.billable.readers !== 'function') return;
    let ids;
    try { ids = await host.billable.readers(); } catch (err) { return; }
    const next = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x !== info.module.id).sort();
    if (next.join('\n') === state.readers.join('\n')) return;
    state.readers = next;
    if (state.loaded) { render(); loadLinks().catch(() => {}); }
  }

  // The titles of the tasks the entries point at, as this person may see them now (for By task or phase, and the rows).
  let titlesAsked = 0;
  async function lookTitles() {
    const refs = new Map();
    for (const e of all()) if (e.ref) refs.set(host.util.objectKey(e.ref), e.ref);
    const missing = [...refs.entries()].filter(([k]) => !state.titles.has(k));
    if (!missing.length) return;
    const ask = ++titlesAsked;
    let answer = [];
    try { answer = await host.objects.resolve(missing.map(([, r]) => r)); } catch (err) { return; }
    if (ask !== titlesAsked) return;
    missing.forEach(([k], i) => {
      const s = answer[i];
      state.titles.set(k, s && !s.error && typeof s.title === 'string' ? s.title : '');
      if (s && s.state === 'gone') state.gone.add(k); else state.gone.delete(k);
    });
    if (state.loaded) render();
  }
  host.objects.onChange(({ ref }) => { if (ref) { state.titles.delete(host.util.objectKey(ref)); state.gone.delete(host.util.objectKey(ref)); lookTitles(); } });
  const taskTitle = (ref) => (ref ? state.titles.get(host.util.objectKey(ref)) || '' : '');
  // What to call a linked task with no title to show: one that was deleted, or one this person may not read (the host tells them apart).
  const taskWords = (ref) => taskTitle(ref) || (ref && state.gone.has(host.util.objectKey(ref)) ? TASK_GONE_WORDS : TASK_HIDDEN_WORDS);

  // --- the pieces of the page ---------------------------------------------------------------------------------------------
  const fit = () => {
    const w = host.rootElement.clientWidth;
    if (!w) return;
    const narrow = w < 520;
    if ($('app').classList.contains('narrow') !== narrow) $('app').classList.toggle('narrow', narrow);
  };

  const views = { week: 'view-week', everyone: 'view-everyone', work: 'view-work' };
  const VIEW_OPTIONS = [
    { id: 'week', label: 'Week', icon: 'calendar-week' },
    { id: 'everyone', label: 'Everyone', icon: 'users' },
    { id: 'work', label: 'By task or phase', icon: 'list-check' },
  ];
  let viewSwitch = null;
  function showView(next) {
    state.view = next;
    try { localStorage.setItem('timesheets-view', next); } catch (err) { /* not remembered */ }
    host.menu.close();
    render();
  }

  function render() {
    if (!state.loaded) return;
    viewSwitch.set(state.view, VIEW_OPTIONS);
    for (const [id, el] of Object.entries(views)) hide($(el), id !== state.view);
    if (state.view === 'week') renderWeek();
    else if (state.view === 'everyone') renderEveryone();
    else renderWork();
    syncToolbar();
    hydrate(root);
    chrome();
  }

  function entryRow(e, o = {}) {
    const el = clone('tpl-entry');
    el.dataset.id = e.id;
    const task = taskTitle(e.ref);
    const phase = e.phase ? phaseLabel(e.phase) : '';
    const sub = [o.person ? personWords(e) : '', o.day ? dayShort(e.day) : '', o.task !== false && e.note && task && task !== e.title ? task : '', o.phase === false ? '' : phase].filter(Boolean).join(' · ');
    const invoiced = invoicedOf(e.id);
    fill(el, {
      title: e.note ? e.title : task || e.title,
      sub,
      length: durationWords(e.minutes),
      billable: billableOn() && e.billable ? 'Billable' : '',
      invoiced: invoiced ? INVOICED_WORDS[invoiced] : '',
    });
    const words = [e.note ? e.title : task || e.title, sub, durationWords(e.minutes), billableOn() && e.billable ? 'Billable' : '', invoiced ? INVOICED_WORDS[invoiced] : ''].filter(Boolean).join(', ');
    el.querySelector('.entry-main').setAttribute('aria-label', `${words}. ${mayChange(e) ? 'Change it' : 'Open it'}`);
    return el;
  }
  function emptyState(title, text, add) {
    const el = clone('tpl-state');
    fill(el, { title, text });
    const btn = el.querySelector('[data-action="add"]');
    hide(btn, !add || !canEdit);
    btn.addEventListener('click', () => openEditor(null));
    return el;
  }

  // --- Week ----------------------------------------------------------------------------------------------------------------
  function renderWeek() {
    const w = weekOf(all(), state.week, me);
    fill($('view-week'), { 'week-total': `${durationWords(w.minutes)} ${isThisWeek() ? 'this week' : 'that week'}`, 'week-range': rangeWords(state.week) });
    const now = today();
    if (!w.minutes) {
      $('week-days').replaceChildren(emptyState(isThisWeek() ? 'No time logged this week.' : 'No time logged that week.', canEdit ? 'Log what you worked on, a day at a time. Each entry can say the task and the phase.' : '', true));
      return;
    }
    $('week-days').replaceChildren(...w.days.filter((d) => d.entries.length || d.day === now).map((d) => {
      const g = clone('tpl-group');
      setIcon(g.querySelector('[data-icon]'), 'calendar-day');
      fill(g, { title: d.day === now ? `Today, ${dayShort(d.day)}` : dayLong(d.day), total: d.minutes ? durationWords(d.minutes) : '' });
      const rows = g.querySelector('.rows');
      if (d.entries.length) rows.replaceChildren(...d.entries.map((e) => entryRow(e)));
      else { const n = clone('tpl-none'); fill(n, { text: 'Nothing logged yet today.' }); rows.replaceWith(n); }
      return g;
    }));
  }

  // --- Everyone --------------------------------------------------------------------------------------------------------------
  function renderEveryone() {
    const w = everyoneOf(all(), state.week, state.people);
    fill($('view-everyone'), { 'all-total': `${durationWords(w.minutes)} ${isThisWeek() ? 'this week' : 'that week'}`, 'all-range': rangeWords(state.week) });
    const box = $('everyone-grid');
    if (!w.rows.length) {
      box.replaceChildren(emptyState(isThisWeek() ? 'No time logged this week.' : 'No time logged that week.', 'Hours anyone logs show here, by person and day.', true));
      return;
    }
    const t = clone('tpl-grid');
    t.setAttribute('aria-label', `Hours by person and day, ${rangeWords(state.week)}`);
    const cell = (tag, text, cls, scope) => { const c = document.createElement(tag); c.textContent = text; if (cls) c.className = cls; if (scope) c.scope = scope; return c; };
    const now = today();
    t.querySelector('thead tr').append(cell('th', 'Person', '', 'col'), ...w.days.map((d) => { const c = cell('th', weekday(d), `num${d === now ? ' today' : ''}`, 'col'); c.title = dayLong(d); return c; }), cell('th', 'Total', 'num', 'col'));
    t.querySelector('tbody').append(...w.rows.map((r) => {
      const tr = document.createElement('tr');
      tr.append(cell('th', nameOf(r.key) || (all().find((e) => e.byKey === r.key) || {}).by || 'Someone who left', '', 'row'), ...r.days.map((m) => cell('td', m ? durationWords(m) : '–', m ? 'num' : 'num empty')), cell('td', durationWords(r.minutes), 'num total'));
      return tr;
    }));
    t.querySelector('tfoot tr').append(cell('th', 'Total', '', 'row'), ...w.dayTotals.map((m) => cell('td', m ? durationWords(m) : '–', m ? 'num' : 'num empty')), cell('td', durationWords(w.minutes), 'num total'));
    box.replaceChildren(t);
  }

  // --- By task or phase ----------------------------------------------------------------------------------------------------
  function renderWork() {
    const list = all().filter((e) => state.whose === 'all' || e.byKey === me);
    const box = $('work-groups');
    if (!list.length) {
      box.replaceChildren(emptyState(state.whose === 'mine' ? 'You have logged no time yet.' : 'No time logged yet.', 'Point an entry at a task or a phase to see the hours spent on it.', true));
      return;
    }
    box.replaceChildren(...byWork(list, host.util.objectKey).map((g) => {
      const el = clone('tpl-group');
      setIcon(el.querySelector('[data-icon]'), g.ref ? 'list-check' : g.phase ? 'flag' : 'circle-question');
      const title = g.ref ? taskWords(g.ref) : g.phase ? phaseLabel(g.phase) || 'A phase' : 'No task or phase';
      fill(el, { title, total: durationWords(g.minutes) });
      el.querySelector('.rows').replaceChildren(...g.entries.map((e) => entryRow(e, { person: true, day: true, task: g.ref ? false : undefined, phase: g.ref ? undefined : false })));
      return el;
    }));
  }
  // Rows: a press opens the entry.
  for (const id of ['week-days', 'work-groups']) {
    $(id).addEventListener('click', (e) => {
      const row = e.target.closest('.entry-row');
      if (row && e.target.closest('[data-action="open"]')) openEditor(row.dataset.id);
    });
  }

  // The toolbar row: on Week and Everyone, the week before, this week and the week after; on By task or phase, whose hours.
  function syncToolbar() {
    if (state.view === 'work') {
      host.toolbar.set([
        { type: 'chips', id: 'whose', label: 'Whose hours', single: true, value: state.whose, options: [{ id: 'all', label: 'Everyone' }, { id: 'mine', label: 'Only mine' }] },
      ]).catch(() => {});
      return;
    }
    host.toolbar.set([
      { type: 'button', id: 'prev', label: 'Week before', icon: 'chevron-left' },
      { type: 'button', id: 'now', label: isThisWeek() ? 'This week' : 'Back to this week', icon: 'calendar-check' },
      { type: 'button', id: 'next', label: 'Week after', icon: 'chevron-right' },
    ]).catch(() => {});
  }
  host.on('toolbar', (e) => {
    if (e.id === 'prev') { state.week = addDays(state.week, -7); render(); }
    else if (e.id === 'next') { state.week = addDays(state.week, 7); render(); }
    else if (e.id === 'now') { state.week = weekStart(today()); render(); }
    else if (e.id === 'whose' && typeof e.value === 'string') { state.whose = e.value === 'mine' ? 'mine' : 'all'; render(); }
  });

  // --- the window around it: add, status line ----------------------------------------------------------------------------------
  const ADD_TIME = { id: 'time', label: 'Log time', icon: 'plus' };
  function chrome() {
    const running = clockHere();
    const clockItem = running ? { id: 'clock', label: 'Stop the clock', icon: 'stop' } : { id: 'clock', label: 'Start the clock', icon: 'play' };
    host.add.set(canEdit ? [clockItem, ADD_TIME] : []).catch(() => {});
    const line = [{ text: statusWords(all(), me, today()), icon: 'clock' }];
    if (state.clock) {
      const now = Date.now();
      line.unshift({ text: running ? `Clock running since ${clockTime(state.clock.startedAt)}, ${durationWords(Math.max(0, Math.round((now - state.clock.startedAt) / 60000)))}` : `A clock is running${state.clock.space ? ` in ${state.clock.space}` : ' in another place'}`, icon: 'play' });
    }
    host.status.set(line).catch(() => {});
  }
  host.on('add', (e) => {
    if (!canEdit) return;
    if (e.id === 'time') openEditor(null);
    else if (e.id === 'clock') { if (clockHere()) stopClock(); else startClock(); }
  });

  // --- the clock ---------------------------------------------------------------------------------------------------------------
  // One clock per person, in every space: its one key lives in the person scope. Stopping it here opens the editor with the day, the
  // time it ran and its start and end; the clock is removed only when that entry is saved, so cancelling the editor keeps it running.
  const PERSON = { scope: 'person' };
  const STILL_KEY = `still:${me}`;
  const clockHere = () => Boolean(state.clock && state.clock.spaceId === here());
  const instantWords = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const clockTime = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  async function loadClock() {
    let rows = [];
    try { rows = (await host.storage.list(CLOCK_KEY, PERSON)) || []; } catch (err) { rows = []; }
    const row = rows.find((r) => r.key === CLOCK_KEY);
    state.clock = row ? cleanClock(row.value) : null;
  }
  const saveClock = (clock) => host.storage.set(CLOCK_KEY, clock, PERSON);
  const dropClock = async () => { await host.storage.delete(CLOCK_KEY, PERSON); state.clock = null; host.cancelSchedule(STILL_KEY).catch(() => {}); };
  // The "Still working?" notice reaches the person even with Timesheets closed; without the owner's approval of the hooks it is
  // not sent, and the prompt below still comes when the page is open.
  function remindLater(clock) {
    if (typeof host.schedule !== 'function') return;
    host.schedule({ key: STILL_KEY, at: clockAskAt(clock, state.stillMs), notify: { title: 'Still working?', body: `Your clock has been running since ${clockTime(clock.startedAt)}${clock.space ? ` in ${clock.space}` : ''}.`, to: me } }).catch(() => {});
  }
  async function startClock() {
    if (!canEdit || !state.loaded) return;
    if (state.clock) {
      if (clockHere()) { stopClock(); return; }
      const ok = await host.ui.confirm({
        title: 'A clock is already running',
        message: `You have one clock at a time. It has run since ${instantWords(state.clock.startedAt)}${state.clock.space ? ` in ${state.clock.space}` : ''}. Open that ${word('space')} and stop it there to keep its time, or throw it away and start this one.`,
        action: 'Throw it away and start here',
        cancel: 'Keep it running',
        kind: 'destructive',
      }).catch(() => false);
      if (!ok) return;
      try { await dropClock(); } catch (err) { say(err && err.message ? err.message : 'The clock could not be thrown away.', 'danger'); return; }
    }
    const now = Date.now();
    const space = host.space();
    const clock = { spaceId: here(), space: space && space.name ? space.name : '', startedAt: now, askedAt: now };
    try { await saveClock(clock); } catch (err) { say(err && err.message ? err.message : 'The clock could not start.', 'danger'); return; }
    state.clock = cleanClock(clock);
    remindLater(state.clock);
    chrome();
  }
  function stopClock() {
    const clock = state.clock;
    if (!clock || !clockHere() || !canEdit) return;
    const end = Date.now();
    const run = clockRun(clock, end);
    if (run.minutes < 1) {
      dropClock().then(() => { say('The clock ran less than a minute, so nothing was logged.'); chrome(); }).catch((err) => say(err && err.message ? err.message : 'The clock could not be stopped.', 'danger'));
      return;
    }
    openEditor(null, { clock, day: host.util.ymd(new Date(clock.startedAt)), minutes: run.minutes, tooLong: run.tooLong, start: new Date(clock.startedAt).toISOString(), end: new Date(end).toISOString() });
  }
  // "Still working?": asked a set time after the start and after each answer, while this page is open in the clock's space.
  let asking = false;
  async function askStill() {
    if (asking || !state.loaded || !state.clock || !clockHere() || !canEdit || state.editing || !clockStillDue(state.clock, Date.now(), state.stillMs)) return;
    asking = true;
    try {
      const run = clockRun(state.clock, Date.now());
      const going = await host.ui.confirm({
        title: 'Still working?',
        message: `Your clock has been running for ${durationWords(Math.round((Date.now() - state.clock.startedAt) / 60000))}, since ${clockTime(state.clock.startedAt)}.${run.tooLong ? ' It is past 24 hours, which is the most one entry can hold.' : ''}`,
        action: 'Still working',
        cancel: 'Stop the clock',
      }).catch(() => true);
      if (!state.clock || !clockHere()) return;
      if (going) {
        const next = { ...state.clock, askedAt: Date.now() };
        try { await saveClock(next); state.clock = cleanClock(next); remindLater(state.clock); chrome(); } catch (err) { say(err && err.message ? err.message : 'The clock could not be kept.', 'danger'); }
      } else stopClock();
    } finally { asking = false; }
  }
  host.on('change', (e) => {
    if (e.scope !== 'person' || e.key !== CLOCK_KEY) return;
    state.clock = e.deleted ? null : cleanClock(e.value);
    if (state.loaded) chrome();
  });
  host.on('changes', (e) => {
    if (e.scope !== 'person') return;
    const c = (Array.isArray(e.changes) ? e.changes : []).find((x) => x && x.key === CLOCK_KEY);
    if (!c) return;
    if (!c.deleted && c.value === undefined) { loadClock().then(() => state.loaded && chrome()).catch(() => {}); return; }
    state.clock = c.deleted ? null : cleanClock(c.value);
    if (state.loaded) chrome();
  });
  host.on('schedule', (e) => { if (e && e.key === STILL_KEY) askStill(); });
  // The person's own choice of how long before "Still working?" (Settings > Module settings). A change moves the next ask, and the
  // notice that goes out while the page is closed, to the new length.
  async function loadStill() {
    let prefs = {};
    try { prefs = await host.settings.get(); } catch (err) { prefs = {}; }
    state.stillMs = stillMsOf(prefs);
  }
  host.settings.onChange((prefs) => {
    state.stillMs = stillMsOf(prefs);
    if (state.clock && clockHere()) remindLater(state.clock);
    askStill();
  });

  // --- the entry, in the editor window ---------------------------------------------------------------------------------------
  const editorError = (text) => { $('f-error').textContent = text; $('f-error').hidden = !text; };
  const formSnapshot = () => JSON.stringify([$('f-person').value, $('f-day').value, $('f-minutes').value, $('f-note').value, state.editing && state.editing.ref ? host.util.objectKey(state.editing.ref) : '', $('f-phase').value, $('f-billable').checked]);
  const formDirty = () => Boolean(state.editing && state.editing.opened !== undefined && !state.editing.readOnly && state.editing.opened !== formSnapshot());
  const dates = { current: null };
  const editor = host.ui.editor($('editor'), { size: 'medium', isDirty: formDirty, onClose: () => { state.editing = null; if (dates.current) { dates.current.destroy(); dates.current = null; } } });

  // What the How long field reads as, under it, as the person types: "Reads as 1 h 30 m", or the sentence saying what is wrong.
  const MINUTES_HINT = 'Such as 1:30, 1.5 or 90m.';
  let minutesAlert = ''; // the length sentence last put in the alert box
  function readMinutes() {
    const text = $('f-minutes').value;
    const hint = $('f-minutes-hint');
    $('f-minutes').removeAttribute('aria-invalid');
    if (minutesAlert && $('f-error').textContent === minutesAlert) editorError(''); // typing again takes back the length sentence, not another one
    if (!text.trim()) { hint.textContent = MINUTES_HINT; return null; }
    const got = parseDuration(text);
    hint.textContent = got.error ? got.error : `Reads as ${durationWords(got.minutes)}.`;
    return got;
  }
  // A length that can't be read is said once on Save: in the alert box (the one announced region), with the field marked invalid
  // and its hint back to the plain example, so the sentence isn't also written under the field. As the person types, the hint says it.
  function minutesError(text) {
    $('f-minutes-hint').textContent = MINUTES_HINT;
    $('f-minutes').setAttribute('aria-invalid', 'true');
    minutesAlert = text;
    editorError(text);
    $('f-minutes').focus();
  }
  $('f-minutes').addEventListener('input', readMinutes);

  function showTask() {
    const ref = state.editing && state.editing.ref;
    const name = $('f-task-name');
    name.textContent = ref ? (taskTitle(ref) || state.editing.refTitle || taskWords(ref)) : 'None';
    name.classList.toggle('unset', !ref);
    fill($('f-task-pick'), { label: ref ? 'Change' : 'Pick a task' });
    hide($('f-task-clear'), !ref || state.editing.readOnly);
    hide($('f-task-pick'), state.editing.readOnly);
  }
  $('f-task-pick').addEventListener('click', async () => {
    const ed = state.editing;
    if (!ed || ed.readOnly) return;
    let ref = null;
    try { ref = await host.objects.pick({ kinds: ['task', 'plan'], title: 'Pick a task' }); } catch (err) { say(err && err.message ? err.message : 'Tasks could not be listed.', 'danger'); return; }
    if (!ref || state.editing !== ed) return;
    ed.ref = cleanTimeRef(ref);
    try { const s = await host.objects.resolve(ed.ref); ed.refTitle = s && !s.error ? s.title || '' : ''; if (ed.refTitle) state.titles.set(host.util.objectKey(ed.ref), ed.refTitle); } catch (err) { ed.refTitle = ''; }
    if (state.editing === ed) showTask();
  });
  $('f-task-clear').addEventListener('click', () => { if (state.editing && !state.editing.readOnly) { state.editing.ref = null; state.editing.refTitle = ''; showTask(); $('f-task-pick').focus(); } });

  // The SDK's list (host.util.phaseChoices): the space's set in force, the entry's own phase always kept. null hides the field; a save keeps the stored phase.
  function fillPhase(held) {
    const list = phaseChoices(held);
    $('f-phase-wrap').hidden = !list;
    if (!list) return;
    const options = [{ id: '', label: 'None' }, ...list];
    $('f-phase').replaceChildren(...options.map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: p.label })));
    $('f-phase').value = held || '';
  }
  // The space's phases changed: the rows and groups say the new names, and an open form draws its choice again, keeping what is chosen.
  function phasesChanged() {
    if (!state.loaded) return;
    const ed = state.editing;
    if (ed && !ed.readOnly) fillPhase($('f-phase-wrap').hidden ? ed.phase : $('f-phase').value);
    render();
  }
  host.on('phases', phasesChanged);
  host.on('phaseStates', phasesChanged);
  function fillPeople(shown, isNew) {
    const offer = isNew && canManage;
    hide($('f-person-wrap'), !offer);
    if (!offer) return;
    const people = state.people.some((p) => p.key === me) ? state.people : [{ key: me, name: info.user.name || 'You' }, ...state.people];
    $('f-person').replaceChildren(...people.map((p) => Object.assign(document.createElement('option'), { value: p.key, textContent: p.key === me ? `${p.name} (you)` : p.name })));
    $('f-person').value = shown.byKey || me;
  }

  function openEditor(id, seed) {
    const found = id ? state.entries.get(id) : null;
    if (id && !found) return;
    if (!id && !canEdit) return;
    const shown = found ? found.entry : { id: '', day: (seed && seed.day) || (isThisWeek() ? today() : state.week), minutes: (seed && seed.minutes) || 0, note: '', billable: false, ref: null, phase: '', start: (seed && seed.start) || '', end: (seed && seed.end) || '', byKey: me, by: '' };
    const readOnly = id ? !mayChange(shown) : false;
    state.editing = { id: id || null, version: found ? found.version : undefined, readOnly, ref: shown.ref, refTitle: taskTitle(shown.ref), clock: (!id && seed && seed.clock) || null, start: shown.start, end: shown.end };
    $('editor-title').textContent = id ? (readOnly ? 'Time entry' : 'Change this time entry') : 'Log time';
    $('f-readonly').textContent = readOnly ? (canEdit ? 'You can look at someone else\'s time entry but not change it.' : 'You can look at the hours but not change them.') : '';
    hide($('f-readonly'), !readOnly);
    const invoiced = id ? invoicedOf(id) : '';
    $('f-invoiced').textContent = invoiced && !readOnly ? 'This time entry is on an invoice. The invoice keeps the hours it was sent with.' : '';
    hide($('f-invoiced'), !invoiced || readOnly);
    const clocked = shown.start && shown.end ? `Clocked from ${instantWords(Date.parse(shown.start))} to ${instantWords(Date.parse(shown.end))}.` : '';
    $('f-clocked').textContent = clocked && seed && seed.tooLong ? `${clocked} The clock ran past 24 hours, which is the most one entry can hold. Trim it to what you worked.` : clocked;
    hide($('f-clocked'), !clocked);
    fillPeople(shown, !id);
    $('f-day').value = shown.day;
    $('f-minutes').value = shown.minutes ? durationField(shown.minutes) : '';
    readMinutes();
    $('f-note').value = shown.note;
    state.editing.phase = shown.phase || '';
    fillPhase(state.editing.phase);
    hide($('f-billable-wrap'), !billableOn());
    $('f-billable').checked = shown.billable;
    const who = id ? personWords(shown) : '';
    $('f-by').textContent = id ? (shown.byKey === me ? 'Your hours' : `${who}'s hours`) : '';
    editorError('');
    for (const el of $('form').querySelectorAll('input, select, textarea')) el.disabled = readOnly;
    hide($('f-actions'), readOnly);
    hide($('f-delete'), readOnly || !id);
    $('f-delete').textContent = 'Delete';
    state.editing.armed = false;
    showTask();
    state.editing.opened = formSnapshot();
    dates.current = host.ui.datePicker($('f-day'), { clearable: false });
    editor.open({ focus: readOnly ? editor.element : $('f-minutes'), returnTo: () => (state.editing && state.editing.id && root.querySelector(`.entry-row[data-id="${state.editing.id}"] .entry-main`)) || null });
    dates.current.refresh();
  }
  $('f-cancel').addEventListener('click', () => editor.cancel());
  $('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ed = state.editing;
    if (!ed || ed.readOnly) return;
    const day = $('f-day').value;
    if (!isTimeDay(day)) { editorError('The day is a date, such as 2026-10-14.'); $('f-day').focus(); return; }
    const got = parseDuration($('f-minutes').value);
    if (got.error) { minutesError(got.error); return; }
    const was = ed.id ? (state.entries.get(ed.id) || {}).entry : null;
    const note = cleanNote($('f-note').value);
    const byKey = was ? was.byKey : (canManage && $('f-person').value) || me;
    const draft = {
      id: ed.id || '',
      day,
      minutes: got.minutes,
      note,
      billable: billableOn() ? $('f-billable').checked : Boolean(was && was.billable),
      title: entryTitle(note, ed.ref ? (taskTitle(ed.ref) || ed.refTitle) : '', got.minutes),
      ref: ed.ref || null,
      phase: $('f-phase-wrap').hidden ? (was ? was.phase : '') : $('f-phase').value,
      start: was ? was.start : ed.start || '',
      end: was ? was.end : ed.end || '',
      byKey,
      by: was ? was.by : (byKey === me ? info.user.name || '' : nameOf(byKey)),
    };
    $('f-save').disabled = true;
    try {
      await saveEntry(draft, ed.version);
      if (ed.clock) {
        // The hours are saved; now the clock is done. If it can't be removed, say so, so it is not counted twice by accident.
        try { await dropClock(); } catch (err) { say('The time is saved, but the clock is still running. Stop it again to remove it.', 'warning'); }
      }
      editor.close();
      // Saved on a day outside the week shown: show that week, so the entry is where the person looks.
      if (draft.day < state.week || draft.day > addDays(state.week, 6)) { state.week = weekStart(draft.day); render(); }
    } catch (err) {
      if (err && err.status === 409) {
        if (err.current && state.editing) state.editing.version = err.current.version;
        editorError('Someone else changed this time entry while you had it open. Save again to keep your changes.');
      } else editorError(err && err.message ? err.message : 'The time entry could not be saved.');
    } finally {
      $('f-save').disabled = false;
    }
  });
  $('f-delete').addEventListener('click', async () => {
    const ed = state.editing;
    if (!ed || !ed.id || ed.readOnly) return;
    if (!ed.armed) { ed.armed = true; $('f-delete').textContent = 'Really delete?'; return; }
    try {
      await removeEntry(ed.id);
      editor.close();
    } catch (err) {
      editorError(err && err.message ? err.message : 'The time entry could not be deleted.');
    }
  });

  // --- what other modules may ask of this one ----------------------------------------------------------------------------------
  // The actions library's handlers (ACTION_HANDLERS in timesheets-lib-actions.js: addTime and updateTime), carried out here by the
  // SDK (host.actions.fromLibrary). Only someone who may log hours does; the server holds the rest (whose entry it is).
  const REFUSED = { addTime: 'you may not log hours here', updateTime: 'you may not change hours here' };
  const withPage = (name, fn) => (input, ctx) => {
    if (!canEdit) throw new Error(REFUSED[name]);
    return fn(input, ctx);
  };
  function afterAction({ writes }) {
    for (const w of writes) {
      const id = w.key.slice(TIME_PREFIX.length);
      const e = cleanEntry(id, w.value);
      if (e) state.entries.set(id, { entry: e, version: w.version });
    }
    render();
    lookTitles();
  }
  if (host.actions && host.actions.provide) {
    host.actions.provide(host.actions.fromLibrary(Object.fromEntries(Object.entries(ACTION_HANDLERS).map(([name, fn]) => [name, withPage(name, fn)])), { after: afterAction }));
  }
  if (host.objects && host.objects.onOpen) {
    host.objects.onOpen((ref) => {
      if (ref.module !== info.module.id || ref.kind !== 'time') return;
      const show = () => {
        const found = state.entries.get(ref.id);
        if (found) { state.week = weekStart(found.entry.day); if (state.view === 'work' || (found.entry.byKey !== me && state.view === 'week')) state.view = found.entry.byKey === me ? 'week' : 'everyone'; render(); }
        openEditor(ref.id);
      };
      if (state.loaded) show(); else state.openWanted = show;
    });
  }

  // --- start -----------------------------------------------------------------------------------------------------------------
  fit();
  new ResizeObserver(fit).observe(host.rootElement);
  try {
    const last = localStorage.getItem('timesheets-view');
    if (views[last]) state.view = last;
  } catch (err) { /* the default */ }
  viewSwitch = host.ui.viewSwitch({ id: 'view', label: 'View', options: VIEW_OPTIONS, value: state.view, onChange: showView });
  let wired = false;
  async function load() {
    $('msg').hidden = true;
    $('loading').hidden = true;
    $('app').hidden = false;
    try {
      const [people] = await Promise.all([host.people().catch(() => []), loadEntries(), loadClock(), loadStill(), lookReaders()]);
      state.people = people;
      await Promise.all(['plus', 'clock', 'calendar-day', 'calendar-week', 'list-check', 'flag', 'circle-question', 'link', 'users', 'chevron-left', 'chevron-right', 'calendar-check'].map(wantIcon));
      state.loaded = true;
      render();
      lookTitles();
      loadLinks().catch(() => {});
      askStill();
      if (!wired) {
        wired = true;
        // The clock's running time on the status line, and "Still working?" when it is due, every 30 seconds while the page is shown.
        const tick = setInterval(() => { if (!host.rootElement.isConnected) clearInterval(tick); else if (!document.hidden && state.loaded) { if (state.clock) chrome(); askStill(); } }, 30000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) askStill(); });
        const timer = setInterval(() => { if (!host.rootElement.isConnected) clearInterval(timer); else if (!document.hidden) lookReaders(); }, 30000);
        window.addEventListener('focus', lookReaders);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) lookReaders(); });
        host.on('space', () => { if (state.loaded) render(); });
      }
      if (state.openWanted) { const f = state.openWanted; state.openWanted = null; f(); }
    } catch (err) {
      $('app').hidden = true;
      showMsg('The hours could not load', err.message, load);
    }
  }
  await load();
})();
