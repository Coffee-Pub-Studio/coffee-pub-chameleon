// What the header's search box and the search window both draw around the words (Thomas, 2026-12-23), from ONE search-query.js question,
// so the two never differ: the scope chip (where to look), the Filters button with its count, the applied filters as removable chips with
// Clear, and the foot when the read stopped early ("Searched N of M projects", Keep searching).
//
//   createSearchControls({ doc, query, spaces(), words(), search, text(), labelled })
//     query    the shared question (search-query.js)    spaces()  the person's spaces { id, name, tone, mark }   words()  { one, many }
//     search   GET /api/search as search-window.js has it (the Filters menu asks for its counts with it)    text()  the words typed now
//     labelled the Filters button says "Filters" (the window); else it is the header's icon button
//   -> { scope, filters, chips, sync(), openScope(), noteAnswer(answer, text) }
//   sync() draws all three from the question; noteAnswer keeps the answer's counts for the Filters menu.
//
//   cutFootEl(make, { answer, run, words, scoped, onKeep, onStop, onOne }) -> the foot's element, or null when nothing is to be said
import { filterItems } from './filters-menu.js';
import { drawSpaceMark } from './space-card.js';
import { YOURS, kindWords, WHEN, STATE } from './search-query.js';

// The shared menu (host-menu.js) is loaded when a menu is first opened: the pure parts of search-window.js are read by Node checks, which have no page.
const menus = () => import('./host-menu.js');
let wordOf = (id, o) => (o && o.cap ? id.charAt(0).toUpperCase() + id.slice(1) : id); // set by words() below: /words.js is an absolute address the Node checks cannot import
import('/words.js').then((m) => { wordOf = m.word; }, () => {});
const openHostMenu = (trigger, items) => menus().then((m) => m.openHostMenu(trigger, items));
const refreshHostMenu = () => menus().then((m) => m.refreshHostMenu());
const icon = (doc, name) => { const i = doc.createElement('i'); i.className = `fa-solid fa-${name} fa-fw`; i.setAttribute('aria-hidden', 'true'); return i; };

export function createSearchControls({ doc, query, spaces = () => [], words = () => ({ one: 'space', many: 'spaces' }), search, text = () => '', labelled = false }) {
  const make = (tag, cls, t) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; return e; };
  const scope = make('span', 'search-scope');
  const filters = make('button', labelled ? 'btn btn-small search-filters' : 'icon-link search-filters');
  filters.type = 'button';
  filters.setAttribute('aria-haspopup', 'menu');
  const chips = make('div', 'search-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Applied filters');
  chips.hidden = true;

  // --- where to look ---
  const scopeItems = () => {
    const w = words();
    const now = query.scope();
    const row = (label, space, lead) => ({ label, radio: true, checked: (now ? now.id : null) === (space ? space.id : null), keepOpen: false, ...(lead ? { icon: lead } : {}), onPick: () => query.setScope(space) });
    return [
      row(`All ${w.many}`, null, 'layer-group'),
      row('Yours', { id: YOURS, name: 'Yours' }, 'user'),
      { divider: true },
      ...spaces().map((p) => row(p.name, { id: p.id, name: p.name })),
    ];
  };
  function drawScope() {
    const w = words();
    const now = query.scope();
    scope.replaceChildren();
    if (!now) {
      const b = make('button', 'sdk-chip');
      b.type = 'button';
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-label', `Search in: all ${w.many}`);
      b.append(make('span', 'sdk-chip-label', `All ${w.many}`), icon(doc, 'chevron-down'));
      b.addEventListener('click', () => openHostMenu(b, scopeItems));
      scope.append(b);
      return;
    }
    const c = make('span', 'sdk-chip-removable search-scope-picked');
    const p = spaces().find((x) => x.id === now.id);
    if (p) c.append(drawSpaceMark(p, { size: 'sm' })); else c.append(icon(doc, now.id === YOURS ? 'user' : 'folder'));
    const name = make('button', 'sdk-chip-label search-scope-name', now.name);
    name.type = 'button';
    name.setAttribute('aria-haspopup', 'menu');
    name.setAttribute('aria-label', `Search in: ${now.name}. Change`);
    name.addEventListener('click', () => openHostMenu(name, scopeItems));
    const x = make('button', 'sdk-chip-x');
    x.type = 'button';
    x.setAttribute('aria-label', `Search all ${w.many} again`);
    x.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    x.addEventListener('click', () => query.setScope(null));
    c.append(name, x);
    scope.append(c);
  }

  // --- the filters ---
  const groups = () => {
    const f = query.filters;
    const fx = query.facets;
    const listed = fx ? fx.kinds : [];
    const kinds = [...listed, ...[...f.kinds].filter((k) => !listed.some((x) => x.kind === k)).map((k) => ({ kind: k, kindName: k, count: 0 }))];
    const modules = new Map();
    for (const k of listed) if (k.module) modules.set(k.module.id, { ...k.module, kinds: [...((modules.get(k.module.id) || {}).kinds || []), k.kind] });
    const states = (fx && fx.states) || {};
    return [
      { id: 'kind', heading: 'Kind', options: kinds.map((k) => ({ id: k.kind, label: kindWords(k.kindName), on: f.kinds.has(k.kind), count: fx ? k.count : undefined })),
        extra: () => [
          ...(fx ? [] : [{ label: 'Looking for kinds...', disabled: true }]),
          ...(modules.size ? [{ label: wordOf('module', { cap: true }), icon: 'puzzle-piece', items: () => [...modules.values()].map((m) => ({ label: m.name, ...(m.icon ? { icon: m.icon } : {}), checked: m.kinds.every((k) => f.kinds.has(k)), toggle: true, keepOpen: true, onPick: () => { const on = !m.kinds.every((k) => f.kinds.has(k)); for (const k of m.kinds) query.apply('kind', k, on); } })) }] : []),
        ] },
      { id: 'person', heading: 'Person', single: true, value: f.person, options: [{ id: '', label: 'Anyone' }, { id: 'me', label: 'On me', note: 'Assigned to you' }] },
      { id: 'state', heading: 'State', single: true, value: f.state, options: [{ id: '', label: 'Any' }, { id: 'open', label: STATE.open, count: fx ? states.open : undefined }, { id: 'done', label: STATE.done, count: fx ? states.done : undefined }],
        extra: () => (f.state ? [{ label: 'Only things that can be done', disabled: true }] : []) },
      { id: 'when', heading: 'Date', single: true, value: f.when, options: [{ id: '', label: 'Any time' }, { id: 'today', label: WHEN.today }, { id: 'week', label: WHEN.week }] },
    ];
  };
  const menu = () => filterItems({ groups: groups() }, { fire: ({ id, value, on }) => query.apply(id, value, on) });
  // The counts beside the kinds are the matches for the words typed (the answer's facets); before there is one for these, ask.
  async function prime() {
    const t = text();
    if (query.facetsFresh(t) || !search) return;
    const key = query.facetKey(t);
    const p = query.params();
    delete p.kind;
    delete p.state;
    const q = [...t].length >= 2 ? t : '';
    if (!q) p.state = 'open'; // a question with no words needs a filter; the kinds are counted before it
    try {
      const a = await search(q, p);
      if (a && a.facets) { query.setFacets(a.facets, key); refreshHostMenu(); }
    } catch { /* the menu stays without counts */ }
  }
  filters.addEventListener('click', () => { openHostMenu(filters, menu); prime(); });
  function drawFilters() {
    const n = query.count();
    filters.replaceChildren(icon(doc, 'filter'));
    if (labelled) filters.append(make('span', '', 'Filters'));
    if (n) filters.append(make('span', labelled ? 'sdk-badge' : 'sdk-badge-micro', String(n)));
    filters.setAttribute('aria-label', n ? `Filters, ${n} applied` : 'Filters');
    if (!labelled) filters.dataset.tip = 'Filters';
  }
  function drawChips() {
    const list = query.chips();
    chips.replaceChildren();
    chips.hidden = !list.length;
    for (const c of list) {
      const el = make('span', 'sdk-chip-removable');
      if (c.tip) el.dataset.tip = c.tip;
      const x = make('button', 'sdk-chip-x');
      x.type = 'button';
      x.setAttribute('aria-label', `Remove filter: ${c.label}`);
      x.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
      x.addEventListener('click', () => c.remove());
      el.append(make('span', 'sdk-chip-label', c.label), x);
      chips.append(el);
    }
    if (list.length) {
      const clear = make('button', 'btn btn-small btn-quiet search-chips-clear', 'Clear');
      clear.type = 'button';
      clear.addEventListener('click', () => query.clear());
      chips.append(clear);
    }
  }
  const sync = () => { drawScope(); drawFilters(); drawChips(); };
  // "Search one project": the scope menu, from the chip.
  const openScope = () => { const b = scope.querySelector('button'); if (b) openHostMenu(b, scopeItems); };
  const noteAnswer = (answer, t) => { if (answer && answer.facets) query.setFacets(answer.facets, query.facetKey(t)); };
  return { scope, filters, chips, sync, openScope, noteAnswer };
}

// How many were found in an answer (rows and the ones left out under "N more").
export const foundCount = (a) => [a && a.yours, ...((a && a.groups) || [])].reduce((n, g) => n + (g ? g.rows.length + (g.more || 0) : 0), 0);

// The foot when the read stopped before the end, while it goes on, and once it has all been read after a Keep searching.
export function cutFootEl(make, { answer, run, words, scoped = false, onKeep, onStop, onOne }) {
  if (!answer) return null;
  const home = answer.homesTotal || 0;
  const read = answer.read || 0;
  const foot = make('div', 'search-cut');
  const line = make('p', 'search-cut-line');
  const buttons = make('div', 'search-cut-buttons');
  const btn = (cls, name, label, fn) => {
    const b = make('button', `btn btn-small ${cls}`);
    b.type = 'button';
    b.append(icon(foot.ownerDocument, name), make('span', '', label));
    b.addEventListener('click', fn);
    return b;
  };
  if (run.keeping) {
    line.textContent = `Searching ${words.one} ${Math.min(read + 1, home)} of ${home}...`;
    const bar = make('div', 'sdk-progress sdk-progress-sm');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `Searching your ${words.many}`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(home || 1));
    bar.setAttribute('aria-valuenow', String(read));
    const fill = make('div', 'sdk-progress-fill');
    fill.style.setProperty('--pct', `${home ? Math.round((read / home) * 100) : 0}%`);
    bar.append(fill);
    buttons.append(btn('', 'stop', 'Stop', onStop));
    foot.append(line, bar, buttons);
    return foot;
  }
  if (answer.next) {
    const left = Math.max(0, home - read);
    line.textContent = `Searched ${read} of ${home} ${words.many}.${left ? ` There may be more in the other ${left}.` : ''}`;
    buttons.append(btn('btn-primary', 'forward', 'Keep searching', onKeep));
    if (!scoped) buttons.append(btn('', 'folder', `Search one ${words.one}`, onOne));
    foot.append(line, buttons);
    return foot;
  }
  if (run.kept && !answer.cut) {
    line.textContent = `Searched all ${home} ${words.many}. ${foundCount(answer)} found.`;
    foot.append(line);
    return foot;
  }
  return null;
}
