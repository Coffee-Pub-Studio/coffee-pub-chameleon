// The registry behind both nav bars (documentation/plans/plan-nav.md, "Modules register into the bars";
// documentation/architecture/architecture-navigation.md). The primary nav (brand.js) and the secondary (space.js) each
// attach their two zones here (plan-two-zone-nav.md: a left zone and a right zone, no middle) and register their own
// controls as tools; a module's tools arrive through
// module-host.js under the module's own namespace. One drawing path: the host draws every tool and owns its look, so a
// module never hands over markup, and the page's own controls are registrations of the same shape as a module's.
//
// A tool is { id, bar: 'primary' | 'secondary', zone: 'left' | 'right', icon, label, title?, order?, group?,
// groupOrder?, href? | onClick?, visible?, toggleable?, active?, badge? }, plus, for the page's own tools only,
// `phone` (where it goes on a phone: 'bar', a tool that stays in the bar instead of folding into the menu, the top bar's
// bell and the space bar's Leave and Rejoin call; 'popout', a space bar tool hidden on a phone and in the "..." only in a
// narrow popped-out window, Full screen and Pop out; see phoneZones() and phoneFold()), `short` (a word shown under the
// icon where the space bar is the phone's tab bar: Rejoin call's "Rejoin"), `activeLabel` (what a toggle's entry in the
// "..." reads while it is on: Pop out's "Pop it back in"),
// `element` (an element the registry places and orders but does not draw: the snap slider, the clock, your picture),
// `labelled` (drawn as a small text button with its icon, not an icon alone: Pull participants back) and `activeIcon`
// (the icon a toggle shows while it is on: full screen's compress), and `workspace` (a tool of the Workspace's toolbar:
// Layout, Full screen, Pop out, Pull participants back and every module tool. It lives in whichever bar the
// page names with setWorkspace(): the top bar wider than a phone, where it sits nearest the middle (last in the left zone,
// first in the right) and folds into the top bar's own "..."; the space bar where that is the phone's tab bar. 'only'
// shows while the page's setWorkspace({ shown }) says so (the space page: not in an aside), 'every' always). A tool of either
// bar may also give `fit(avail)`: the fit (fitBar, below) calls it with the width it may take before anything folds
// (fitWidth), and the tool shrinks to fit (Who is here: its names become the count, then portraits drop, then it shows only
// the short count). In the left zone (fitLeft) each is fitted to what the rest of the zone leaves. In the right zone
// (fitRight: Who is here in the top bar, plan-left-nav-layout.md) it gives way before any tool there folds. (The phase chip had a
// fit in the top bar; it is the space bar's status strip now, plan-space-status-strip.md, and has none.) `register()` returns the element drawn, which lives
// until `unregister()`, so the page may mark it (a data attribute the overlay opener looks for).
//
// The pure parts (the bands, the sort, the visibility rule, the cleaning of a module's registration, the phone's fold
// of the space bar) touch no document,
// so tools/check-nav.mjs runs them in node.

const BARS = ['primary', 'secondary'];
const ZONES = ['left', 'right'];

// Where an order lands: the system's core tools first, then its secondary and utility ones, a module's own after
// them, and 999 for the one thing that goes last (Leave). Nobody coordinates numbers across modules: a module's
// orders are clamped into its band by cleanModuleTools.
export const BANDS = {
  core: [1, 10],
  secondary: [11, 50],
  utility: [51, 100],
  module: [101, 998],
  last: [999, 999],
};
export const DEFAULT_ORDER = 500; // the middle of the module band, for a tool that names none
export function bandOf(order) {
  const n = Number(order);
  for (const [name, [lo, hi]] of Object.entries(BANDS)) if (n >= lo && n <= hi) return name;
  return null;
}

// `visible` is a boolean or a function; left out means shown (and other code may still toggle the element's own
// `hidden`, which the registry then leaves alone). A function that throws counts as shown, so a bug in it never
// hides a control.
export function isVisible(tool) {
  if (typeof tool.visible === 'function') {
    try {
      return Boolean(tool.visible());
    } catch (err) {
      return true;
    }
  }
  return tool.visible === undefined ? true : Boolean(tool.visible);
}

const orderOf = (t) => (Number.isFinite(t.order) ? t.order : DEFAULT_ORDER);

// The tools of one zone as groups in drawing order: groups by groupOrder (the smallest any tool of the group names,
// or its first tool's order when none does), tools by order; ties keep registration order (`seq`). Hidden tools
// stay in their place so they can be shown again without moving; the caller decides what a divider separates.
export function arrange(list) {
  const groups = new Map();
  for (const t of list) {
    const key = t.group || '';
    let g = groups.get(key);
    if (!g) {
      g = { key, tools: [], seq: Number.isFinite(t.seq) ? t.seq : groups.size, groupOrder: null };
      groups.set(key, g);
    }
    g.tools.push(t);
    if (Number.isFinite(t.groupOrder)) g.groupOrder = g.groupOrder === null ? t.groupOrder : Math.min(g.groupOrder, t.groupOrder);
    if (Number.isFinite(t.seq) && t.seq < g.seq) g.seq = t.seq;
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.tools.sort((a, b) => orderOf(a) - orderOf(b) || (a.seq || 0) - (b.seq || 0));
    if (g.groupOrder === null) g.groupOrder = orderOf(g.tools[0]);
  }
  out.sort((a, b) => a.groupOrder - b.groupOrder || a.seq - b.seq);
  return out.map((g) => g.tools);
}

// A module's registration, checked and namespaced. Ids, groups and orders are the module's own (`<module>:<id>`,
// `<module>:<group>`, orders clamped into the module band), so a module can neither touch another's tools nor the
// system's, nor get ahead of them. Every module tool is a Workspace tool (`workspace: 'only'`) of the right zone: it
// goes where the page puts the Workspace's toolbar (setWorkspace: the top bar's right zone wider than a phone, the tab
// bar's "..." on a phone), where it can fold, and shows while the page says the Workspace's tools show. A module never chooses a bar
// (plan-primary-nav.md, decision 10) nor the left zone (plan-two-zone-nav.md, decision 5). A tool written for an older
// contract, with bar: 'primary', system: true or any `zone` ('left', 'middle'), is not refused; all three are ignored
// and it lands in the right zone like any other. Throws with a status on anything else, so the module hears why.
const TOOL_ID = /^[a-z][a-z0-9-]{0,39}$/;
const ICON = /^[a-z0-9-]{1,40}$/;
const clamp = (n, lo, hi, fallback) => (Number.isFinite(Number(n)) ? Math.max(lo, Math.min(hi, Math.round(Number(n)))) : fallback);
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
export function cleanModuleTools(moduleId, tools) {
  if (!Array.isArray(tools)) refuse('nav.set takes a list of tools');
  if (tools.length > 12) refuse('a module may register at most 12 nav tools');
  const [lo, hi] = BANDS.module;
  const seen = new Set();
  return tools.map((raw) => {
    const t = raw && typeof raw === 'object' ? raw : {};
    const id = String(t.id ?? '');
    if (!TOOL_ID.test(id)) refuse(`a nav tool needs an id of letters, digits and hyphens (got "${id.slice(0, 40)}")`);
    if (seen.has(id)) refuse(`nav tool "${id}" is listed twice`);
    seen.add(id);
    const bar = 'secondary'; // `bar`, `system` and `zone` are not read: the host decides where a module's tools go
    const zone = 'right';
    const icon = String(t.icon ?? '');
    if (!ICON.test(icon)) refuse(`nav tool "${id}" needs an icon (a Font Awesome name)`);
    const label = String(t.label ?? '').trim().slice(0, 40);
    if (!label) refuse(`nav tool "${id}" needs a label (what a screen reader and a tooltip say)`);
    const href = t.href === undefined || t.href === null ? '' : String(t.href).slice(0, 500);
    if (href && !/^(\/(?!\/)|https:\/\/)/.test(href)) refuse(`nav tool "${id}": href must be a path on this server or an https address`);
    const group = String(t.group ?? '');
    if (group && !TOOL_ID.test(group)) refuse(`nav tool "${id}": a group is letters, digits and hyphens`);
    const out = {
      id: `${moduleId}:${id}`,
      own: id,
      module: moduleId,
      bar,
      zone,
      icon,
      label,
      title: String(t.title ?? '').slice(0, 80) || undefined,
      order: clamp(t.order, lo, hi, DEFAULT_ORDER),
      group: `${moduleId}:${group || 'own'}`,
      groupOrder: clamp(t.groupOrder, lo, hi, DEFAULT_ORDER),
      visible: t.visible === undefined ? true : Boolean(t.visible),
      toggleable: Boolean(t.toggleable),
      active: Boolean(t.active),
      badge: clamp(t.badge, 0, 999, 0),
      workspace: 'only',
    };
    if (href) out.href = href;
    return out;
  });
}

// --- the registry ------------------------------------------------------------------------------

const tools = new Map(); // id -> tool (with seq)
const els = new Map(); // id -> the element drawn (or placed) for it
const bars = { primary: null, secondary: null }; // bar -> { el, zones: { left, right }, place }
let seq = 0;
// Where the Workspace's tools (`workspace`) live now and whether the Workspace is the view being shown (`shown`, a
// boolean or a function). The space page sets both (setWorkspace): the top bar wider than a phone, the space bar (the
// tab bar) on a phone, where the tabs stay in every view. Until it does, the space bar, as before.
const workspace = { bar: 'secondary', shown: true };
const workspaceShown = () => {
  if (typeof workspace.shown !== 'function') return Boolean(workspace.shown);
  try { return Boolean(workspace.shown()); } catch { return true; }
};
const isWorkspaceTool = (t) => Boolean(t.workspace) && !t.more;

// On a phone the primary nav's right zone folds into the one menu (the right zone's element, which the stylesheet
// turns into the menu), and back when the window widens. Only a tool that says `phone: 'bar'` stays in the bar (the
// bell), drawn in the phone's place (`.nav-middle`, #core-nav: the top bar's middle element, empty and not drawn from
// 641px, plan-two-zone-nav.md); your picture folds in, last (brand.js shows it there with your name and the profile
// menu's entries after it).
const phone = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 640px)') : null;
if (phone) phone.addEventListener('change', () => draw('primary'));

export function has(bar) {
  return Boolean(bars[bar]);
}

// Tell the registry where a bar is: its element holds `.nav-left` and `.nav-right` (the top bar also `.nav-middle`,
// #core-nav, the phone's place for the bell: nothing registers into it). Tools registered before this are drawn now. The elements may later move to another document (the popped-out window takes the header
// with it); the registry follows them, since it keeps the elements, not selectors.
export function attach(bar, el) {
  if (!BARS.includes(bar)) throw new Error(`no such bar: ${bar}`);
  bars[bar] = { el, zones: Object.fromEntries(ZONES.map((z) => [z, el.querySelector(`:scope > .nav-${z}`)])), place: el.querySelector(':scope > .nav-middle') };
  attachFold(bar, el);
  draw(bar);
}

export function register(tool) {
  if (!tool || typeof tool.id !== 'string' || !tool.id) throw new Error('a nav tool needs an id');
  if (!BARS.includes(tool.bar)) throw new Error(`nav tool "${tool.id}": bar must be primary or secondary`);
  if (!ZONES.includes(tool.zone)) throw new Error(`nav tool "${tool.id}": zone must be left or right`);
  const prev = tools.get(tool.id);
  const rec = { ...tool, seq: prev ? prev.seq : ++seq };
  if (isWorkspaceTool(rec)) rec.bar = workspace.bar; // a Workspace tool goes where the page put the toolbar, whatever it named
  tools.set(tool.id, rec);
  const b = bars[rec.bar];
  if (b) {
    if (els.has(rec.id)) apply(els.get(rec.id), rec); // registered again: the same element, brought up to date
    else ensureEl(rec, b.el.ownerDocument);
    draw(rec.bar);
  }
  if (prev && prev.bar !== rec.bar) draw(prev.bar); // moved between bars: the bar it left loses its place and divider
  return els.get(tool.id) || null;
}

// Where the Workspace's tools go (`bar`) and whether the Workspace is the view being shown (`shown`; 'only' tools hide
// otherwise). The space page calls it as the window crosses the phone's width and as the view changes; every Workspace
// tool moves to the bar named, and both bars are drawn again.
export function setWorkspace({ bar = workspace.bar, shown = workspace.shown } = {}) {
  if (!BARS.includes(bar)) throw new Error(`setWorkspace: bar must be primary or secondary`);
  workspace.bar = bar;
  workspace.shown = shown;
  for (const t of tools.values()) {
    if (!isWorkspaceTool(t) || t.bar === bar) continue;
    t.bar = bar;
    if (!els.has(t.id) && bars[bar]) ensureEl(t, bars[bar].el.ownerDocument);
  }
  draw();
}

export function unregister(id) {
  const t = tools.get(id);
  if (!t) return;
  tools.delete(id);
  const el = els.get(id);
  els.delete(id);
  if (el) el.remove(); // the page's own element is only taken out of the bar; whoever made it still has it
  draw(t.bar);
}

// Every tool whose id starts with `prefix` (a module's namespace) goes.
export function unregisterAll(prefix) {
  for (const id of [...tools.keys()]) if (id.startsWith(prefix)) unregister(id);
}

export function get(id) {
  return tools.get(id) || null;
}

export function elementOf(id) {
  return els.get(id) || null;
}

// A toggle's state, in place: the element takes or drops `on` and says so to a screen reader. Never a re-registration.
export function setActive(id, on) {
  const t = tools.get(id);
  if (!t) return false;
  t.active = Boolean(on);
  const el = els.get(id);
  if (el && !t.element) {
    el.classList.toggle('on', t.active);
    el.setAttribute('aria-pressed', String(t.active));
  }
  return true;
}

// A count on the tool (unread items, updates waiting); 0 takes it off.
// `opts.tone: 'ok'` draws it green and `opts.label` is what it says aloud ("2 updates available"): the count then
// is not hidden from a screen reader.
export function setBadge(id, n, opts = {}) {
  const t = tools.get(id);
  if (!t) return false;
  t.badge = Math.max(0, Math.round(Number(n) || 0));
  t.badgeTone = opts.tone === 'ok' ? 'ok' : '';
  t.badgeLabel = typeof opts.label === 'string' ? opts.label : '';
  const el = els.get(id);
  if (el && !t.element) paintBadge(el, t);
  const f = folds[t.bar];
  if (f && f.ids.has(id)) paintMoreBadge(t.bar);
  return true;
}

// The primary bar's zones on a phone (plan-primary-nav.md, decision 7: the logo, the anchor, the bell and the menu
// button): the left stays, but a left tool that says `phone: 'menu'` (none registers it now: a space's views used it
// until they became layout tabs, plan-layout-views.md step 3) goes into the menu, first; a right tool that says `phone: 'bar'` (the bell) stays in the
// bar, drawn in the phone's place (`bar`: #core-nav); everything else from the right goes into the menu, which is the
// right zone's element. Each is a list of runs, each run arranged on its own. Pure, for check-nav.
export function phoneZones(byZone) {
  const stays = (t) => t.phone === 'bar';
  const toMenu = (t) => t.phone === 'menu';
  return {
    left: [byZone.left.filter((t) => !toMenu(t))],
    bar: [byZone.right.filter(stays)],
    right: [byZone.left.filter(toMenu), byZone.right.filter((t) => !stays(t))],
  };
}

// The space bar on a phone is the tab bar, and the screen's order is the module tabs, the "..." (More), then an aside's Back and Leave
// (system.css, tabbar block). The "..." is registered in the right zone, before Leave, for the wider bar; a tool that says
// `afterTabs` moves into the left zone right after the module chooser here, so the keyboard goes in the order the screen
// shows. Pure, for check-nav.
export function tabBarZones(byZone) {
  const moved = (t) => t.afterTabs === true;
  const chooser = byZone.left.find((t) => t.group === 'modules');
  const order = chooser ? orderOf(chooser) + 0.5 : 0.5;
  return {
    left: [...byZone.left, ...byZone.right.filter(moved).map((t) => ({ ...t, zone: 'left', group: 'modules', groupOrder: undefined, order }))],
    right: byZone.right.filter((t) => !moved(t)),
  };
}

// The top bar wider than a phone (plan-one-bar.md, step 7, Thomas 2026-10-13: the space bar's controls in the top bar):
// the Workspace's tools (`workspace`, and the bar's own "...", which folds them) sit nearest the middle of the bar,
// after the bar's own in the left zone and before them in the right (Pull participants back, a module's tools and the
// "..." before Layout, the bell and your picture). Each a run of its own, so a module's orders never interleave with
// the bar's; a divider separates two runs when both show something. A Workspace tool may name a `place` in the right
// zone instead (Thomas, 2026-10-13, the one bar's feedback): 'own' puts it among the bar's own tools, by its group and
// order (Layout, in the bell's group); 'end' puts it in a last run after them, and so may one
// of the bar's own (Set up, then Full screen and Pop out, right of your picture: one group, no divider between them).
// On a phone the Workspace's tools are the tab bar's and `place` is not read. Pure, for check-nav.
export function wideZones(byZone) {
  const inner = (t) => Boolean(t.workspace) && t.place !== 'own' && t.place !== 'end';
  const own = (t) => (!t.workspace && t.place !== 'end') || (Boolean(t.workspace) && t.place === 'own');
  const end = (t) => t.place === 'end';
  return {
    left: [byZone.left.filter((t) => !t.workspace), byZone.left.filter((t) => Boolean(t.workspace))],
    right: [byZone.right.filter(inner), byZone.right.filter(own), byZone.right.filter(end)],
    bar: [],
  };
}

// Redraw a bar (or both): order, dividers and visibility. Call it after something a `visible` function reads has
// changed; registering, unregistering and the phone fold call it themselves.
export function draw(bar) {
  if (!bar) {
    for (const b of BARS) draw(b);
    return;
  }
  const b = bars[bar];
  if (!b) return;
  const doc = b.el.ownerDocument;
  // Phone or not is the bar's own window (a popped-out header is in a window of its own width; space.js redraws it there).
  const view = doc.defaultView;
  const fold = bar === 'primary' && Boolean(view && typeof view.matchMedia === 'function' ? view.matchMedia('(max-width: 640px)').matches : phone && phone.matches);
  const byZone = { left: [], right: [] };
  for (const t of tools.values()) if (t.bar === bar) byZone[t.zone].push(t);
  const targets = { ...b.zones, bar: b.place };
  for (const zone of Object.values(targets)) {
    if (!zone) continue;
    for (const d of zone.querySelectorAll(':scope > [data-nav-divider]')) d.remove();
  }
  const wide = !fold && bar === 'primary';
  if (bar === 'secondary' && view && typeof view.matchMedia === 'function' && view.matchMedia('(max-width: 640px)').matches) Object.assign(byZone, tabBarZones(byZone));
  const runs = fold ? phoneZones(byZone) : wide ? wideZones(byZone) : { left: [byZone.left], right: [byZone.right], bar: [] };
  for (const [z, list] of Object.entries(runs)) if (targets[z]) place(targets[z], flattenRuns(list, doc, { divide: wide }));
  scheduleFit(bar);
}

// A zone's runs one after the other; with `divide`, a divider between two runs that both show something (the top bar's
// Workspace tools and its own). The phone's menu keeps its runs plain.
function flattenRuns(runs, doc, { divide = false } = {}) {
  const out = [];
  let shownBefore = false;
  for (const run of runs) {
    const { els: list, shown } = flatten(run, doc, divide && shownBefore);
    out.push(...list);
    if (shown) shownBefore = true;
  }
  return out;
}

// --- drawing -------------------------------------------------------------------------------------

// The look is the host's, by where the tool is: the primary nav's left zone is the core navigation (an icon and its
// name: the destinations; plan-two-zone-nav.md), everywhere else a tool is an icon button with its name as the tooltip and for a screen reader, unless the
// page marked it `labelled`. Every class here already exists in the stylesheet; nothing new is styled. A labelled tool's
// words are the nav text (.nav-text, style.css: the one type of every word in the bars), as the core links' are.
const lookOf = (t) => (t.bar === 'primary' && t.zone === 'left' ? 'core' : t.labelled ? 'labelled' : 'icon');
const LOOK_CLASSES = { core: ['core-link'], labelled: ['btn', 'btn-small', 'nav-text'], icon: ['icon-link'] };
const PLAIN_ID = /^[a-z][a-z0-9-]*$/;

function ensureEl(t, doc) {
  let el = els.get(t.id);
  if (el) return el;
  if (t.element) {
    el = t.element;
  } else {
    el = doc.createElement(t.href ? 'a' : 'button');
    if (!t.href) el.type = 'button';
    // The page's own tools keep the element ids other code and the checks look up; a module's carry a colon and
    // get none, which also keeps them from ever colliding with the page's.
    if (PLAIN_ID.test(t.id)) el.id = t.id;
    el.addEventListener('click', (event) => {
      const now = tools.get(t.id);
      if (now && typeof now.onClick === 'function') now.onClick(event);
    });
  }
  el.dataset.navTool = t.id;
  els.set(t.id, el);
  watchHidden(t.id, el);
  apply(el, t);
  return el;
}

// A tool with no `visible` is shown or hidden by other code (Manage for an admin, your picture for a guest); when it
// is, its bar is drawn again so no divider is left before a group with nothing in it. The draw never writes these
// elements' `hidden`, so this cannot loop.
const pending = new Set();
function watchHidden(id, el) {
  if (typeof MutationObserver !== 'function') return;
  new MutationObserver(() => {
    const t = tools.get(id);
    if (!t || t.visible !== undefined || els.get(id) !== el) return;
    if (!pending.size) queueMicrotask(() => { const list = [...pending]; pending.clear(); for (const b of list) draw(b); });
    pending.add(t.bar);
  }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
}

function iconEl(doc, name, extra) {
  const i = doc.createElement('i');
  i.className = `${name.includes(' ') ? name : `fa-solid fa-${name}`} fa-fw${extra ? ` ${extra}` : ''}`;
  i.setAttribute('aria-hidden', 'true');
  return i;
}

// The word under a tool's icon where the space bar is the phone's tab bar: the tab's label (system.css, tabbar block;
// style.css shows it only there); its accessible name stays the tool's label.
function shortEl(doc, text) {
  const s = doc.createElement('span');
  s.className = 'sdk-tabbar-label';
  s.setAttribute('aria-hidden', 'true');
  s.textContent = text;
  return s;
}

function apply(el, t) {
  if (t.element) return; // its look is its own
  const doc = el.ownerDocument;
  const look = lookOf(t);
  el.classList.add(...LOOK_CLASSES[look]);
  if (t.href) {
    el.setAttribute('href', t.href);
    if (t.target) el.setAttribute('target', t.target);
    else el.removeAttribute('target');
  }
  const label = String(t.label || '');
  const title = t.title || (look === 'icon' ? label : '');
  // An icon-only tool names itself with the tooltip (data-tip, the same words as its aria-label); a tool with a word keeps a plain hint.
  el.removeAttribute('title');
  el.removeAttribute('data-tip');
  if (title) el.setAttribute(look === 'icon' ? 'data-tip' : 'title', title);
  el.setAttribute('aria-label', label);
  if (t.toggleable) el.setAttribute('aria-pressed', String(Boolean(t.active)));
  else el.removeAttribute('aria-pressed');
  el.classList.toggle('on', Boolean(t.toggleable && t.active));
  const parts = [];
  if (t.icon) parts.push(iconEl(doc, t.icon, t.activeIcon ? 'icon-on' : ''));
  if (t.activeIcon) parts.push(iconEl(doc, t.activeIcon, 'icon-off')); // shown while on, see .icon-link.on in style.css
  if (look === 'core') {
    const s = doc.createElement('span');
    s.className = 'core-label';
    s.textContent = label;
    parts.push(s);
  } else if (look === 'labelled') {
    parts.push(doc.createTextNode(` ${label}`));
  }
  if (t.short) parts.push(shortEl(doc, t.short));
  el.replaceChildren(...parts);
  paintBadge(el, t);
}

function paintBadge(el, t) {
  const cls = lookOf(t) === 'core' ? 'sdk-badge' : 'sdk-badge-micro';
  let badge = el.querySelector(`:scope > .${cls}`);
  const n = Number(t.badge) || 0;
  if (!n) {
    if (badge) badge.remove();
    return;
  }
  if (!badge) {
    badge = el.ownerDocument.createElement('span');
    badge.className = cls;
    el.appendChild(badge);
  }
  if (t.badgeTone === 'ok') badge.dataset.tone = 'ok'; else delete badge.dataset.tone;
  if (t.badgeLabel) {
    badge.removeAttribute('aria-hidden');
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', t.badgeLabel);
  } else {
    badge.removeAttribute('role');
    badge.removeAttribute('aria-label');
    badge.setAttribute('aria-hidden', 'true');
  }
  badge.textContent = n > 9 ? '9+' : String(n);
}

// A tool counts as shown when its `visible` says so, or, with no `visible`, while whoever owns its `hidden` has not set
// it (your picture, hidden for a guest). `hiddenOf(tool)` says whether its element is hidden. Pure, for check-nav: a
// divider only ever separates two groups that each show something.
export function isShown(tool, hiddenOf) {
  if (tool.visible !== undefined) return isVisible(tool);
  return !hiddenOf(tool);
}

// One zone's elements in drawing order, dividers between the groups that show something (`after`: something already
// shows before this list, so its first group gets one too). A tool whose `visible` says no keeps its place, hidden; one
// with no `visible` is left to whoever toggles its `hidden` (and the bar is drawn again when they do, see watchHidden),
// except that a Workspace tool that says 'only' is hidden while the Workspace is not the view (written only when it
// changes, so the watch never loops). Gives the elements and whether anything shows.
function flatten(list, doc, after = false) {
  const out = [];
  let shownBefore = after;
  let any = false;
  const onView = workspaceShown();
  for (const group of arrange(list)) {
    for (const t of group) {
      const el = ensureEl(t, doc);
      let want;
      if (t.workspace === 'only' && !onView) want = true;
      else if (t.visible !== undefined) want = !isVisible(t);
      else if (el.dataset.navViewHid) want = false; // the registry hid it off the Workspace; back on it, shown again
      else continue;
      if (el.hidden !== want) el.hidden = want;
      if (t.workspace === 'only') { if (onView) delete el.dataset.navViewHid; else el.dataset.navViewHid = '1'; }
    }
    const shown = group.filter((t) => isShown(t, (x) => Boolean(ensureEl(x, doc).hidden)));
    if (shown.length && shownBefore) {
      const d = doc.createElement('span');
      d.className = 'nav-divider';
      d.dataset.navDivider = '';
      out.push(d);
    }
    if (shown.length) { shownBefore = true; any = true; }
    for (const t of group) out.push(ensureEl(t, doc));
  }
  return { els: out, shown: any };
}

// Put the owned elements into the container in this order, moving only what is out of place. Anything else in the
// container (the space's name and module switches, an overlay page's Back button) stays where it is: the registry
// owns its own elements, not the zone.
const owned = (n) => n.nodeType === 1 && n.dataset && ('navTool' in n.dataset || 'navDivider' in n.dataset);
function place(container, list) {
  let cursor = null;
  for (const el of list) {
    let n = cursor ? cursor.nextSibling : container.firstChild;
    while (n && n !== el && !owned(n)) n = n.nextSibling;
    if (n !== el) {
      if (cursor) cursor.after(el);
      else container.insertBefore(el, n);
    }
    cursor = el;
  }
}

// --- the bars' "..." ---------------------------------------------------------------------

// A bar never lets its zones run into each other: when they do not fit, the right zone's tools fold into a "..."
// (More) and come back as the bar widens. The space bar's "..." (#subnav-more) sits just before Leave; the top bar's
// (#topbar-more) after the Workspace's tools, before Layout, the bell and your picture, and in the top bar only the
// Workspace's tools (`workspace`) fold: the bar's own never do. Which fold first is by band, each band from its
// end: the secondary tools (Pop out, then Full screen), then a module's own, then the core ones (the snap switch with
// its grid slider, then Dock all), then the utility ones (Rejoin call, then Pull participants back). Leave (the last
// band) never folds, a tool that says `fold: false` never does, and nothing in the left zone does: a tool there that can
// shrink (`fit`: Online, the layout tabs) gives way first, before anything here folds. An `element` tool with no
// click of its own (the grid slider) folds with the tool before it, the one it belongs to. On a phone the space bar is the
// tab bar and folds its own way (phoneFold() and phoneTabs() below, plan-phone-space-bar.md); the top bar's row folds nothing there.
//
// `foldSteps(list)` takes a zone's tools in drawing order and gives the steps in folding order, each step the ids that
// fold together. Pure, for check-nav.
const FOLD_RANK = { secondary: 0, module: 1, core: 2, utility: 3 };
export function foldSteps(list) {
  const steps = [];
  let prev = null;
  list.forEach((t, at) => {
    const band = bandOf(orderOf(t));
    const foldable = t.fold !== false && band !== 'last' && band !== null;
    if (t.element && typeof t.onClick !== 'function' && !t.href) {
      if (prev && foldable) prev.ids.push(t.id); // a companion folds with the tool it sits after
      else if (foldable) steps.push((prev = { ids: [t.id], rank: FOLD_RANK[band], at }));
      return;
    }
    if (!foldable) { prev = null; return; }
    steps.push((prev = { ids: [t.id], rank: FOLD_RANK[band], at }));
  });
  steps.sort((a, b) => a.rank - b.rank || b.at - a.at);
  return steps.map((s) => s.ids);
}

// The width a left-zone tool that can shrink (`fit`: Online) may take before anything folds: the bar's inner width
// (`width`), less the gap between the two zones (`gap`), the right zone at its natural width with nothing folded
// (`right`, with its margins: its column is as wide as that) and the rest of the left zone (`left`: its padding, the
// Layout button, the divider and the gaps, the one before the tool too). A tool given exactly this width folds nothing
// (foldCount). Pure, for check-nav.
export function fitWidth({ width, gap = 0, left = 0, right = 0 }) {
  return width - gap - left - right;
}
// How many of those steps to fold for the bar to fit. `width` is the bar's inner width, `gap` the gap between its two
// zones, `left` the left zone's width once its fitting tool has shrunk (its box: its max-width is its column's), `right`
// the right zone's natural width with nothing folded, `more` what the "..." adds to the right zone once it shows, and
// `steps` the widths the steps free, in folding order. The left zone takes what the right does not; folds everything
// when even that does not fit. Pure, for check-nav.
export function foldCount({ width, gap = 0, left = 0, right = 0, more = 0, steps = [] }) {
  const fits = (r) => left + r + gap <= width + 0.5;
  if (fits(right)) return 0;
  let r = right + more;
  for (let k = 0; k < steps.length; k += 1) {
    r -= steps[k];
    if (fits(r)) return k + 1;
  }
  return steps.length;
}

// --- the space bar on a phone (plan-phone-space-bar.md; the Tab bar family, design system step 31) -------------------
// At 640px and below (the bar's own window: a phone, a narrow window, a narrow pop-out) the bar is the tab bar, every one of
// its controls a tab of the same width (system.css, tabbar block). In a space (GitHub #2362) it is the space's own four
// (canvas.js gives the tabs in that order) and More, always there, which holds everything else: the other tabs and every tool of
// the bar. The page opens it (setPhoneMore). In an aside it is Call, Chat and the tools that say `phone: 'bar'` (Back, Leave),
// with a "..." only when something does not fit or folds.

// The least width of a tab and the space between two: system.css's --tabbar-min and --tabbar-gap say the same; check-nav holds
// them equal. A tab takes one slot of TAB_MIN + TAB_GAP of the bar's width (and one gap more). PHONE_BAR_MAX: the places beside
// More, the most a template's `phone.bar` may name (server/templates.js).
export const TAB_MIN = 56;
export const TAB_GAP = 4;
export const PHONE_BAR_MAX = 4;

// Which tabs show and which fold. `width` is the bar's inner width, `fixed` the width of the tools that always show, `more` the
// "..."'s, `tabs` the tab ids in order, `foldsTools` whether a tool is in the "..." already, `four` the space's bar: at most
// PHONE_BAR_MAX tabs, and More always there. Every tab shows when nothing folds and they all fit at `tabMin`; else the "..." takes its
// width and the first tabs that fit show, at least one. A tab never moves to make room for the view shown, so each keeps its place.
// Pure, for check-nav: { shown, folded }, ids in order.
export function phoneTabs({ width, fixed = 0, more = 0, tabMin = TAB_MIN, tabs = [], foldsTools = false, four = false }) {
  const list = [...tabs];
  const spare = width - fixed;
  if (!four && !foldsTools && list.length * tabMin <= spare + 0.5) return { shown: list, folded: [] };
  const n = Math.max(1, Math.min(list.length, four ? PHONE_BAR_MAX : Infinity, Math.floor((spare - more + 0.5) / tabMin)));
  return { shown: list.slice(0, n), folded: list.slice(n) };
}

// The right zone's tools that go into the "..." on a phone, in the order given: all but the "..." itself (`fold: false`) and, in an
// aside, those that say `phone: 'bar'` (Leave, Back); the space's bar (`four`) keeps none of them. A tool that says `phone: 'popout'` (Full screen, Pop out)
// goes in only in a popped-out window (`popped`); elsewhere on a phone the stylesheet hides it. Pure, for check-nav.
export function phoneFold(list, { popped = false, four = false } = {}) {
  return list.filter((t) => (four || t.phone !== 'bar') && t.fold !== false && (t.phone !== 'popout' || popped)).map((t) => t.id);
}

// The page's own More for the space's bar: `open(trigger, { tabs, tools })` shows it (space.js, the bottom sheet), and `four()` says whether
// the bar is the space's now (false in an aside). `waiting()` is a count of the page's own for More (the notices, where the bell is not drawn). Without one, or where it says no, the "..." opens the shared menu.
let phoneMore = null;
export function setPhoneMore({ four, open, waiting = () => 0 }) {
  phoneMore = { four, open, waiting };
  scheduleFit('secondary');
}
const fourNow = (view) => Boolean(phoneMore && phoneMore.four() && view && view.matchMedia('(max-width: 640px)').matches);

// A folded tool has an entry in the "..." unless it is a companion element with no click of its own (the grid slider).
const hasEntry = (t) => Boolean(t) && !(t.element && typeof t.onClick !== 'function' && !t.href);
// A phone tab's id: its module (`module:<id>`) or built-in (`builtin:<id>`), as canvas.js draws it.
const tabKey = (tab) => (!tab ? null : tab.dataset.builtin ? `builtin:${tab.dataset.builtin}` : `module:${tab.dataset.module}`);
const unreadOf = (tab) => parseInt((tab.querySelector('.sdk-badge-micro')?.textContent || '0').replace('@', ''), 10) || 0;

// Each bar's fold: its "..." (`more`), the ids folded into it, the folded tabs (the phone's tab bar) and what was last
// picked from its menu.
const folds = { primary: null, secondary: null };
const FOLDED = 'nav-folded';

function attachFold(bar, el) {
  if (folds[bar]) { folds[bar].el = el; return; }
  const doc = el.ownerDocument;
  const more = doc.createElement('button');
  more.type = 'button';
  more.id = bar === 'secondary' ? 'subnav-more' : 'topbar-more';
  more.className = 'sdk-icon-btn btn-quiet btn-small nav-more'; // the same "..." as a module's bars (host.ui.moreButton, module-host.js)
  more.dataset.tip = 'More';
  more.setAttribute('aria-label', 'More');
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  more.appendChild(iconEl(doc, bar === 'secondary' ? 'ellipsis' : 'ellipsis-vertical'));
  if (bar === 'secondary') more.appendChild(shortEl(doc, 'More')); // its name under the icon in the phone's tab bar
  more.addEventListener('click', () => openFoldMenu(bar));
  const fold = { el, more, ids: new Set(), tabs: [], showMore: false, picked: null };
  folds[bar] = fold;
  // The space bar's: just before Leave, in its group, so the divider before Leave's group comes before it too. The top
  // bar's: last of the Workspace's run (`more` marks it the bar's own, so setWorkspace never moves it).
  if (bar === 'secondary') register({ bar, zone: 'right', group: 'leave', id: 'subnav-more', order: 998, afterTabs: true, fold: false, icon: 'ellipsis', label: 'More', element: more, visible: () => fold.showMore });
  else register({ bar, zone: 'right', group: 'more', groupOrder: 999, id: 'topbar-more', order: 998, fold: false, workspace: 'every', more: bar, icon: 'ellipsis-vertical', label: 'More', element: more, visible: () => fold.showMore });
}

// Each bar is fitted on the next frame, once whatever changed has been laid out; any number of calls in one frame
// fit once (fitBar: the space bar's fold and its Online, the top bar's layout tabs). `fits` keeps each bar's pending
// frame and the window it watches.
const fits = { primary: { frame: 0, frameView: null, view: null, observer: null }, secondary: { frame: 0, frameView: null, view: null, observer: null } };
function scheduleFit(bar) {
  const b = bars[bar];
  const f = fits[bar];
  if (!b || !f) return;
  const view = b.el.ownerDocument.defaultView;
  if (!view) return;
  // A frame asked of another window (the pop-out, closing with the bar's frame still pending) never comes: ask again here.
  if (f.frame && f.frameView !== view) {
    try { f.frameView.cancelAnimationFrame(f.frame); } catch { /* that window is gone */ }
    f.frame = 0;
  }
  if (f.frame) return;
  f.frameView = view;
  f.frame = view.requestAnimationFrame(() => {
    f.frame = 0;
    fitBar(bar);
  });
}
// Watch what can change the width a bar has to work with, in whichever window it is in now (the header moves to a popped-out
// window): the bar's width, and the left zone's content (the words loading, Online's people coming and going, a layout tab added).
function watchFit(bar, view) {
  const b = bars[bar];
  const f = fits[bar];
  if (!b || !f || f.view === view) return;
  if (f.observer) f.observer.disconnect();
  f.view = view;
  f.observer = null;
  const again = () => scheduleFit(bar);
  if (typeof view.ResizeObserver === 'function') {
    f.observer = new view.ResizeObserver(again);
    f.observer.observe(b.el);
    if (b.zones.left) f.observer.observe(b.zones.left);
  }
  view.addEventListener('resize', again);
  view.matchMedia('(max-width: 640px)').addEventListener('change', again);
  const fonts = view.document.fonts;
  if (fonts && typeof fonts.addEventListener === 'function') {
    fonts.addEventListener('loadingdone', again);
    fonts.ready.then(again, () => {});
  }
}

const shownEl = (el) => !el.hidden && el.ownerDocument.defaultView.getComputedStyle(el).display !== 'none';
const px = (v) => parseFloat(v) || 0;

// A zone's natural width: its shown children side by side with its gap between them, each with its own margins (the
// branding's -16px and 6px, style.css `.topbar > .nav-left > .brand-home`: a child's margins take or give room in the row
// as its width does), plus the zone's own padding and margins (the header's zones carry both, style.css `.topbar .nav-left`). Measured while the bar is
// `nav-measuring` (style.css), when nothing in it shrinks, so each item counts at its full width.
// `margins: false` for the left zone: its max-width (100%, style.css) holds its box, not its margins, to its column.
// `n` is how many children counted, so a caller leaving one out (`skip`) knows whether a gap goes before it.
function naturalWidth(zone, skip, { margins = true } = {}) {
  const view = zone.ownerDocument.defaultView;
  const zs = view.getComputedStyle(zone);
  const gap = px(zs.columnGap);
  let w = px(zs.paddingLeft) + px(zs.paddingRight) + (margins ? px(zs.marginLeft) + px(zs.marginRight) : 0) + px(zs.borderLeftWidth) + px(zs.borderRightWidth);
  let n = 0;
  const skipped = Array.isArray(skip) ? skip : [skip];
  for (const c of zone.children) {
    if (skipped.includes(c) || !shownEl(c)) continue;
    const cs = view.getComputedStyle(c);
    w += c.getBoundingClientRect().width + px(cs.marginLeft) + px(cs.marginRight);
    n += 1;
  }
  return { w: w + gap * Math.max(0, n - 1), gap, n };
}

// The phone's fold: the right zone's tools into the "..." (phoneFold), then the tabs past the space's four or those that do
// not fit (phoneTabs). Every tab is one slot of the bar (TAB_MIN, TAB_GAP apart): the tools still shown in it (an aside's Back
// and Leave) take one each, the "..." one when it shows, and the module tabs share the rest. Gives the folded tool ids and
// the folded tab elements.
function fitPhone(b, el, width, four) {
  const doc = el.ownerDocument;
  const right = b.zones.right;
  const fold = folds.secondary;
  const inOrder = [...right.children].map((c) => c.dataset && c.dataset.navTool).filter(Boolean).map((id) => tools.get(id))
    .filter((t) => t && t.bar === 'secondary' && t.zone === 'right');
  const shown = inOrder.filter((t) => isShown(t, (x) => Boolean(els.get(x.id)?.hidden)));
  const ids = new Set(phoneFold(shown, { popped: Boolean(doc.body && doc.body.classList.contains('popout')), four }));
  for (const id of ids) els.get(id).classList.add(FOLDED);
  const strip = b.zones.left ? b.zones.left.querySelector('.sdk-tabbar-tabs') : null;
  const tabEls = strip ? [...strip.querySelectorAll(':scope > .sdk-tabbar-tab')] : [];
  if (!tabEls.length) return { ids, tabs: [] };
  const slot = TAB_MIN + TAB_GAP;
  const pinned = [...tools.values()].filter((t) => {
    const tool = t.bar === 'secondary' ? els.get(t.id) : null;
    return Boolean(tool) && tool !== fold.more && !tool.contains(strip) && !tool.classList.contains(FOLDED) && shownEl(tool);
  }).length;
  const answer = phoneTabs({
    width: width + TAB_GAP,
    fixed: pinned * slot,
    more: slot,
    tabMin: slot,
    tabs: tabEls.map(tabKey),
    four,
    foldsTools: [...ids].some((id) => hasEntry(tools.get(id))),
  });
  const out = new Set(answer.folded);
  const tabs = tabEls.filter((t) => out.has(tabKey(t)));
  for (const t of tabs) t.classList.add(FOLDED);
  return { ids, tabs };
}

// A bar's left-zone tools that can give way (`fit`): each is told what it may take, and gives it before anything
// folds: what the rest of the left zone and the right zone at its full width leave (fitWidth), so the left zone never
// runs past its column. `right` is the right zone's
// natural width (nothing folded), `gap` the gap between the two zones. A tool is fitted unless its `visible` hid it
// (`hidden`): what its own fit did to its display never keeps it from being fitted again as the bar widens.
function fitLeft(bar, { width, gap, right }) {
  const b = bars[bar];
  if (!b || !b.zones.left) return;
  const fitting = [...tools.values()].filter((t) => t.bar === bar && t.zone === 'left' && typeof t.fit === 'function' && els.has(t.id) && !els.get(t.id).hidden);
  for (const t of fitting) {
    const rest = naturalWidth(b.zones.left, els.get(t.id), { margins: false });
    const avail = fitWidth({ width, gap, left: rest.w + (rest.n ? rest.gap : 0), right });
    try { t.fit(avail); } catch { /* a tool that cannot measure keeps its size */ }
  }
}

// A bar's right-zone tools that can give way (`fit`: Who is here in the top bar, plan-left-nav-layout.md decision 1): each
// is told what the left zone and the rest of the right zone, at its full width with nothing folded, leave (fitWidth), and
// gives way to that before any of the right zone's tools fold. Measured while the bar is `nav-measuring`; a tool hidden by
// its `visible` is left alone.
function fitRight(bar, { width, gap }) {
  const b = bars[bar];
  const fold = folds[bar];
  if (!b || !b.zones.right) return;
  const fitting = [...tools.values()].filter((t) => t.bar === bar && t.zone === 'right' && typeof t.fit === 'function' && els.has(t.id) && !els.get(t.id).hidden);
  for (const t of fitting) {
    const rest = naturalWidth(b.zones.right, [els.get(t.id), fold && fold.more].filter(Boolean));
    const left = b.zones.left ? Math.ceil(naturalWidth(b.zones.left, null, { margins: false }).w) : 0;
    const avail = fitWidth({ width, gap, left, right: rest.w + (rest.n ? rest.gap : 0) });
    try { t.fit(avail); } catch { /* a tool that cannot measure keeps its size */ }
  }
}

// On a phone every tool shown in the space bar is a tab (system.css, tabbar block): the tool's button (an element tool's
// own) takes the tab's class there and drops it wider. The module tabs are canvas.js's.
function markTabs(b, phoneNow) {
  const strip = b.zones.left ? b.zones.left.querySelector('.sdk-tabbar-tabs') : null;
  for (const t of tools.values()) {
    const tool = els.get(t.id);
    if (!tool || (strip && tool.contains(strip))) continue;
    const tab = tool.matches('button, a') ? tool : tool.querySelector(':scope > button');
    // A tool that moved to the top bar (wider than a phone) drops it too.
    if (tab) tab.classList.toggle('sdk-tabbar-tab', phoneNow && t.bar === 'secondary');
  }
}

// Fit a bar to its width (plan-one-bar.md, step 7: one fit for both bars). Its left-zone tools that can give way
// (the space bar's Online) shrink to what the rest of the bar leaves (fitLeft), and its right-zone ones (Who is here in
// the top bar) to what the rest of the bar leaves them (fitRight), then its right zone folds into its "..." (foldCount: in the top bar only
// the Workspace's tools, see foldSteps). On a phone the space bar is the tab bar (fitPhone), and the top bar's one row
// is its own (step 8: each fitting tool is whole again; nothing folds).
function fitBar(bar) {
  const b = bars[bar];
  const fold = folds[bar];
  if (!b || !fold || !fold.more) return;
  const el = b.el;
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  watchFit(bar, view);
  const right = b.zones.right;
  if (!right) return;
  const wasFocused = el.contains(doc.activeElement) ? doc.activeElement : null;
  // Everything back and at its full size, to measure it as it would be: the tools, and on a phone the tabs.
  for (const c of el.querySelectorAll(`.${FOLDED}`)) c.classList.remove(FOLDED);
  const cs = view.getComputedStyle(el);
  const width = el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
  const phoneNow = view.matchMedia('(max-width: 640px)').matches;
  const four = phoneNow && bar === 'secondary' && fourNow(view);
  let ids = new Set();
  let tabs = [];
  if (phoneNow && bar === 'primary') {
    for (const t of tools.values()) {
      if (t.bar !== bar || t.zone !== 'left' || typeof t.fit !== 'function' || !els.has(t.id)) continue;
      try { t.fit(Infinity); } catch { /* keeps its size */ }
    }
    fold.ids = ids;
    fold.tabs = tabs;
    fold.showMore = false;
    fold.more.hidden = true;
    paintMoreBadge(bar);
    return;
  }
  if (bar === 'secondary') markTabs(b, phoneNow);
  if (phoneNow) {
    if (width > 0 && shownEl(el)) ({ ids, tabs } = fitPhone(b, el, width, four));
  } else {
    el.classList.add('nav-measuring');
    if (width > 0 && shownEl(el)) {
      const gap = px(cs.columnGap);
      // A right-zone tool that can give way (`fit`: Who is here in the top bar) does so first, before anything folds
      // (fitRight), so the widths below are the ones it settled at.
      fitRight(bar, { width, gap });
      // What may fold: the right zone's tools of this bar, in drawing order; in the top bar only the Workspace's.
      const list = [...tools.values()].filter((t) => t.bar === bar && t.zone === 'right' && els.has(t.id) && (bar === 'secondary' || t.workspace));
      const inOrder = [...right.children].map((c) => c.dataset && c.dataset.navTool).filter(Boolean).map((id) => tools.get(id)).filter((t) => t && list.includes(t));
      const steps = foldSteps(inOrder.filter((t) => shownEl(els.get(t.id))));
      const r = naturalWidth(right, fold.more);
      const stepWidths = steps.map((s) => s.reduce((sum, id) => sum + els.get(id).getBoundingClientRect().width + r.gap, 0));
      const moreWidth = px(view.getComputedStyle(fold.more).width) + r.gap;
      // A left tool that can give way (`fit`: the layout tabs, Online) is told what it may take, and gives it
      // before anything here folds (fitLeft).
      fitLeft(bar, { width, gap, right: r.w });
      // The left zone as it is now (its box, not its negative margin), rounded up: a cut is counted in whole pixels.
      const leftWidth = b.zones.left ? Math.ceil(naturalWidth(b.zones.left, null, { margins: false }).w) : 0;
      const k = foldCount({ width, gap, left: leftWidth, right: r.w, more: moreWidth, steps: stepWidths });
      ids = new Set(steps.slice(0, k).flat());
    }
    el.classList.remove('nav-measuring');
    for (const id of ids) els.get(id).classList.add(FOLDED);
  }
  const heldBefore = fold.ids;
  fold.ids = ids;
  fold.tabs = tabs;
  fold.showMore = four || tabs.length > 0 || [...ids].some((id) => hasEntry(tools.get(id)));
  fold.more.hidden = !fold.showMore;
  // No divider with nothing shown before it since the last one (a group that folded away).
  let seen = false;
  for (const c of right.children) {
    if (c.dataset && 'navDivider' in c.dataset) {
      if (!seen) c.classList.add(FOLDED);
      seen = false;
    } else if (!c.classList.contains(FOLDED) && shownEl(c)) {
      seen = true;
    }
  }
  paintMoreBadge(bar);
  if (bar === 'secondary') paintMoreState(fold, { four });
  // A tab picked from the "..." is named by its id: canvas.js draws the tabs afresh as the view changes.
  const picked = typeof fold.picked === 'string' ? (b.zones.left ? [...b.zones.left.querySelectorAll('.sdk-tabbar-tabs > .sdk-tabbar-tab')].find((t) => tabKey(t) === fold.picked) : null) : fold.picked;
  fold.picked = null;
  const focusable = (node) => node && (node.matches('button, a[href], input, select, [tabindex]') ? node : node.querySelector('button, a[href], input, select, [tabindex]'));
  const visible = (node) => node && node.isConnected && !node.closest(`.${FOLDED}`) && shownEl(node) && node.getBoundingClientRect().width > 0;
  const inLeft = () => (b.zones.left ? [...b.zones.left.querySelectorAll('button, a[href], input')].find(visible) : null);
  if (picked) {
    // A tool picked from the "...": the keyboard goes to it when the pick brought it back into the bar (the bar fits
    // now), else stays on the "..." while that shows, else (the "..." gone) to the first control in the left zone;
    // never left on a hidden button, nor taken by whatever the tool opened.
    const target = [focusable(picked), fold.more.hidden ? null : fold.more, inLeft()].find(visible);
    if (target) target.focus();
  } else if (wasFocused === fold.more && fold.more.hidden) {
    // The "..." had the keyboard and is gone (the bar grew): to the first tool it held, back in the bar now, else the
    // left zone's first control; never left on <body>.
    const back = [...right.children].filter((c) => c.dataset && heldBefore.has(c.dataset.navTool)).map(focusable);
    const target = [...back, inLeft()].find(visible);
    if (target) target.focus();
  } else if (wasFocused && wasFocused.closest(`.${FOLDED}`)) fold.more.focus(); // what had focus folded away: the "..." holds it
}

// A count on a folded tool, or a folded tab's unread count, shows on the "..." too, so it is not lost.
function paintMoreBadge(bar) {
  const fold = folds[bar];
  if (!fold) return;
  let n = 0;
  for (const id of fold.ids) n += Number(tools.get(id)?.badge) || 0;
  for (const tab of fold.tabs) n += unreadOf(tab);
  if (bar === 'secondary' && phoneMore) n += phoneMore.waiting();
  paintBadge(fold.more, { badge: n, bar, zone: 'right' });
  // Something in it is for me by name: "@1", as the tab itself says it.
  const named = fold.tabs.filter((tab) => tab.dataset.named).reduce((sum, tab) => sum + unreadOf(tab), 0);
  if (named) fold.more.querySelector(':scope > .sdk-badge-micro').textContent = `@${named > 9 ? '9+' : named}`;
}

// The phone's More says what it holds: it is the one marked while the view shown is one of its own, and it carries the call's mark
// (`in-call`, and the live microphone's `data-mic`) while the call's own tab is in it, so nobody talks unseen.
function paintMoreState(fold, { four }) {
  const { more, tabs } = fold;
  const here = tabs.find((t) => t.classList.contains('on'));
  const call = tabs.find((t) => t.classList.contains('in-call'));
  more.setAttribute('aria-haspopup', four ? 'dialog' : 'menu');
  more.classList.toggle('on', Boolean(here));
  more.classList.toggle('in-call', Boolean(call));
  more.dataset.mic = call?.dataset.mic === 'live' ? 'live' : 'off';
  const unread = tabs.filter((t) => !t.dataset.named).reduce((n, t) => n + unreadOf(t), 0) + (four ? phoneMore.waiting() : 0);
  const said = ['More', unread ? `${unread} new` : '', here ? `${here.querySelector('.sdk-tabbar-label')?.textContent || ''} shown` : '', call ? `on a call, microphone ${more.dataset.mic === 'live' ? 'on' : 'off'}` : '', ...tabs.map((t) => t.dataset.named || '')];
  more.setAttribute('aria-label', said.filter(Boolean).join(', '));
}

// What the "..." holds, in the bar's order: the folded tabs (on a phone), then the folded tools. A pick is a click on the tab's
// or the tool's own element, so it does exactly what it does in the bar.
function foldedTabs(bar) {
  const fold = folds[bar];
  return fold.tabs.filter((tab) => tab.isConnected).map((tab) => {
    const key = tabKey(tab);
    return {
      key,
      icon: [...(tab.querySelector('.sdk-tabbar-glyph > i')?.classList || [])].filter((c) => c !== 'fa-fw').join(' '),
      label: tab.querySelector('.sdk-tabbar-label')?.textContent || '',
      badge: tab.querySelector('.sdk-badge-micro')?.textContent || '',
      named: tab.getAttribute('aria-label') || '',
      current: tab.classList.contains('on'),
      call: !tab.classList.contains('in-call') ? '' : tab.dataset.mic === 'live' ? 'live' : 'on',
      count: unreadOf(tab),
      pick: () => {
        fold.picked = key;
        // Drawn again while the sheet was open: the tab of that name now.
        const now = tab.isConnected ? tab : [...(bars[bar].zones.left?.querySelectorAll('.sdk-tabbar-tabs > .sdk-tabbar-tab') || [])].find((t) => tabKey(t) === key);
        now?.click();
        scheduleFit(bar);
      },
    };
  });
}
function foldedTools(bar) {
  const fold = folds[bar];
  const out = [];
  for (const c of bars[bar].zones.right.children) {
    const id = c.dataset && c.dataset.navTool;
    if (!id || !fold.ids.has(id)) continue;
    const t = tools.get(id);
    if (!hasEntry(t)) continue; // the grid slider has no place in a menu
    const on = Boolean(t.toggleable && t.active);
    const relabelled = on && Boolean(t.activeLabel); // "Pop it back in": an action, not a box to tick
    out.push({
      icon: on && t.activeIcon ? t.activeIcon : t.icon,
      label: relabelled ? t.activeLabel : t.label,
      checked: t.toggleable && !relabelled ? on : undefined,
      badge: Number(t.badge) || 0,
      pick: () => {
        fold.picked = c;
        c.click();
        scheduleFit(bar); // the fit after the pick says where the keyboard goes (fitBar)
      },
    });
  }
  return out;
}

// A press on the "...": the page's own More on the phone's bar in a space (setPhoneMore), else the page's shared menu under it.
// A toggle shows its state there (a checkbox item).
async function openFoldMenu(bar) {
  const fold = folds[bar];
  if (!fold || !bars[bar] || !bars[bar].zones.right) return;
  const tabs = foldedTabs(bar);
  const items = foldedTools(bar);
  if (bar === 'secondary' && fourNow(fold.more.ownerDocument.defaultView)) { phoneMore.open(fold.more, { tabs, tools: items }); return; }
  const { openHostMenu } = await import('/host-menu.js');
  const entry = ({ pick, ...rest }) => ({ ...rest, onPick: pick });
  openHostMenu(fold.more, [...tabs.map((t) => entry({ icon: t.icon || undefined, label: t.label, badge: t.count, pick: t.pick })), ...(tabs.length && items.length ? [{ divider: true }] : []), ...items.map(entry)]);
}

export const nav = { attach, register, unregister, unregisterAll, get, elementOf, setActive, setBadge, setWorkspace, draw, has, arrange, isVisible, isShown, phoneZones, wideZones, phoneTabs, phoneFold, setPhoneMore, TAB_MIN, foldSteps, foldCount, fitWidth, cleanModuleTools, bandOf, BANDS };
export default nav;
