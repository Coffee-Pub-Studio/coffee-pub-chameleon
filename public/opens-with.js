// What a space opens with when someone enters it (documentation/plans/plan-entering.md, "What opens on entering";
// plan-layout-picker.md, decisions 2 and 14). canvas.js's restore() asks this, after a fresh request to open one module
// on one object (which wins, and is handled there). Pure, no document and no imports, so tools/check-canvas.mjs runs it
// in node.
//
// Each workspace opens, in order (plan-shared-workspaces.md, step 3):
//   1. the person's own arrangement of it (`__open`), once they have chosen something in it (firstVisitShape); never for a
//      guest;
//   2. its shape (a shared workspace's, or a module's declared one): firstVisitShape() answers it, and the canvas places it
//      with its own shape loader (loadShape), so it is only the starting arrangement (plan-layout-picker.md, decision 6);
//   3. what it names otherwise (a module's workspace: the module, docked), or nothing.
// whatOpens is the list a kept arrangement reopens; with none remembered, the chat and every module on in the space, without
// the conference (for a guest, the conference and the chat).
//
// `canOpen(id)` says whether this person may open a module here (the conference by conferenceAllowed() below, the chat
// by its permission; any other id by being on in the space for them). `modules` is the ids on in the space for
// this person, in the Modules menu's order.
// `column`: the always-on column holds the conference and the chat (plan-one-bar.md, step 6), so wider than a phone
// the canvas asks with it and the two ids are left out of the answer, whichever list names them. The lists still
// hold them (a phone opens them as tabs; nothing a person stored changes).
export const COLUMN_IDS = Object.freeze(['conference', 'chat']);
// `aliases` (composites.js's aliasesFor; plan-calendar-todo.md and plan-map-places.md, step 3): a stored id read as
// another, or as a list of others ({ calendar: 'dest:calendar' } while the Calendar is on in the
// space; { maps: 'dest:map' } while the space's Map is shown), each once, in the first place it is
// named. The lists themselves are never rewritten.
export function readAliased(list, aliases = {}) {
  const out = [];
  for (const id of Array.isArray(list) ? list : []) {
    const to = aliases && Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : id;
    for (const one of Array.isArray(to) ? to : [to]) if (typeof one === 'string' && one && !out.includes(one)) out.push(one);
  }
  return out;
}
export function whatOpens({ remembered = null, modules = [], canOpen = () => true, guest = false, column = false, aliases = {} } = {}) {
  const keep = (list) => (column ? list.filter((id) => !COLUMN_IDS.includes(id)) : list);
  if (!guest && Array.isArray(remembered)) return keep(readAliased(remembered, aliases));
  return keep(readAliased(guest ? ['conference', 'chat'] : ['chat', ...modules], aliases).filter((id) => canOpen(id)));
}

// The shape a workspace starts from (step 2 above), or null: `shape` is its { shape, areas } (a shared workspace's, as
// GET .../layouts lists it; a shared workspace may be `one` with its area empty). Only while this person has
// chosen nothing here (Thomas, 2026-11-19): `placed` (the canvas's `__placed`) says a module of theirs has ever been on the
// canvas here, chosen in an empty area, opened by them, or placed by a shape or a layout; a remembered list naming any
// module but the chat and the call says so too. Nothing chosen is nothing remembered: the chat alone is not a choice, so
// a person who came back without filling a shared workspace's empty area gets the area and its chooser again. After
// that the person's own arrangement wins (plan-layout-picker.md, decision 2), even one they emptied by closing what they
// placed. A guest has no remembered arrangement, so a guest starts from it every time. Whether the shape's id is known,
// and what each area may hold here, is the canvas's to decide when it places it.
export function firstVisitShape({ shape = null, remembered = null, placed = false, guest = false } = {}) {
  const chosen = placed === true || (Array.isArray(remembered) && remembered.some((id) => !COLUMN_IDS.includes(id)));
  if (!guest && chosen) return null;
  return shape && typeof shape === 'object' && typeof shape.shape === 'string' && Array.isArray(shape.areas) ? shape : null;
}

// Which workspace a visit opens on (plan-shared-workspaces.md, decisions 13 and 14; plan-workspaces.md, decision 20;
// plan-settings-cleanup.md, decisions 12 and 13): the person's own last one (`last`, sent by the server only while their
// Remember the last tab I used is on, and already checked by the page as still there: in the bar, or one of their own) wins
// for anyone signed in; else the first tab as the server resolved it for this viewer (`firstVisit`, GET .../layouts or
// GET /api/modules/for-space: the first in the bar; for a guest the first shared one shown); else null: no workspace at all, so the page shows the call
// and the chat alone. A guest has no last. The id is any workspace's: a module's, the Conference, a shared one or one of the
// person's own. The page keeps no list of them; the server names the ones there are.
import { isSavedLayoutId } from './layout-ids.js';
export { isSavedLayoutId };
export function firstVisitLayout({ firstVisit = null, guest = false, last = null } = {}) {
  if (!guest && typeof last === 'string' && last) return last;
  const layout = firstVisit && typeof firstVisit.layout === 'string' && firstVisit.layout ? firstVisit.layout : null;
  if (guest && layout && !isSavedLayoutId(layout)) return null;
  return layout;
}

// Where entering a space lands (plan-project-dashboard.md, "What a project opens with"): DASHBOARD, a workspace's id, or null for
// "as the first tab says" (firstVisitLayout above: a guest, a person with no Dashboard, a link to a module). The first that applies:
//   1. `link`: 'module' (a link to a module or an object goes straight to it) or 'dashboard' (a link that names the Dashboard);
//   2. no Dashboard for this viewer (`dashboard` false: a guest, an aside);
//   3. the person's own last place, only while they remember it: the Dashboard (`lastDashboard`), else a workspace (`last`);
//   4. what the space opens on (`opensOn`, resolved by the server: the owner's choice, else the template's), while its tab is
//      there for this person (`tabs`, ids);
//   5. the Dashboard.
export const DASHBOARD = 'dashboard';
export function entryPlace({ link = '', dashboard = true, last = null, lastDashboard = false, opensOn = null, tabs = [] } = {}) {
  if (link === 'module' || !dashboard) return null;
  if (link === 'dashboard' || lastDashboard === true) return DASHBOARD;
  for (const id of [last, opensOn]) if (typeof id === 'string' && id !== DASHBOARD && tabs.includes(id)) return id;
  return DASHBOARD;
}

// Whether the conference may be opened: the server has a call service (branding.callService; with none there is no
// conference at all), the environment's switch, for everyone (an owner and the admin included), then this person's own
// permission ("See and join the conference").
export function conferenceAllowed({ callService = true, conferenceEnabled = true, permitted = false } = {}) {
  return callService !== false && conferenceEnabled !== false && Boolean(permitted);
}

// Whether entering a space joins the call by itself (GitHub #199; the space's `call.joinOnEntry`, from its look). Only with
// the setting on (`setting`); never while already in the call; only for a person the Join
// button would show to (`canJoin`: connected, the conference allowed here for them); never in an aside (an aside is the
// call already, and a pull into one keeps the call on its own); and not for a person who left the call since they
// entered (`left`): they stay out until they enter again. Asked once per entry, so a join never repeats.
export function shouldAutoJoin({ setting = false, inCall = false, elsewhere = false, canJoin = false, aside = false, left = false } = {}) {
  return setting === true && !inCall && !elsewhere && Boolean(canJoin) && !aside && !left;
}

// What a person on a call is asked when they move to another space themselves (plan-call-on-move.md): null, no question (not on a
// call, or already there: `same`), else { join }: 'join' when somebody is on that call, 'start' when nobody is, '' when they may
// not join it (`mayJoin`), so only Go and be Away, Leave the call and Stay here are offered.
export function moveCallOffer({ inCall = false, same = false, mayJoin = false, running = false } = {}) {
  if (!inCall || same) return null;
  return { join: !mayJoin ? '' : running ? 'join' : 'start' };
}

// What Set up says a new person sees open, read only, in plain words (plan-layout-picker.md, step 3): the template's
// layout (`layout`, { shape, areas }) as its shape and the modules in it, else, with none, what the product opens (the
// chat and the modules on here). `nameOf(id)` is the name a person reads; `groupOf(id)` the id whose name an id sits
// under (a part of a composite under its main). `canOpen(id)`: whether the module is on here; an area whose
// module is not closes up (decision 13), and the line says so. `space` is the word a person reads for a space (the
// page's word()); the default is for node. The line never needs the word for a module, so no article ever goes wrong.
// "Whiteboard opens on the left, with Goals above Documents on the right." Each shape's words take its areas' names, null
// for an area left empty; two or three empty areas are counted ("two empty areas"), never listed one by one.
const EMPTY = 'an empty area';
const or = (name) => name || EMPTY;
const SHAPE_WORDS = {
  one: ([a]) => `${or(a)} fills the workspace.`,
  'two-equal': ([a, b]) => (!a && !b ? 'Two empty areas open side by side, the same width.' : `${or(a)} and ${or(b)} open side by side, the same width.`),
  'wide-narrow': ([a, b]) => (!a && !b ? 'Two empty areas open, one wide and one narrow beside it.' : `${or(a)} opens wide, with ${or(b)} narrow beside it.`),
  'three-equal': (areas) => {
    const named = areas.filter(Boolean);
    if (!named.length) return 'Three empty areas open side by side, the same width.';
    if (named.length === 1) {
      const at = areas.findIndex(Boolean);
      return at === 1 ? `${named[0]} opens in the middle, with an empty area on each side, all the same width.`
        : `${named[0]} opens on the ${at === 0 ? 'left' : 'right'}, with two empty areas beside it, all the same width.`;
    }
    return `${or(areas[0])}, ${or(areas[1])} and ${or(areas[2])} open side by side, the same width.`;
  },
  'tall-split': ([a, b, c]) => {
    if (!b && !c) return a ? `${a} opens on the left, with two empty areas above each other on the right.` : 'Three empty areas open: one on the left, and two above each other on the right.';
    if (!a && !(b && c)) return `${b || c} opens on the right, at the ${b ? 'top' : 'bottom'}. The other two areas are empty.`;
    return `${or(a)} opens on the left, with ${or(b)} above ${or(c)} on the right.`;
  },
  'wide-split': ([a, b, c]) => {
    if (!b && !c) return a ? `${a} opens wide, with two empty areas above each other narrow beside it.` : 'Three empty areas open: one wide, and two above each other narrow beside it.';
    if (!a && !(b && c)) return `${b || c} opens narrow on the right, at the ${b ? 'top' : 'bottom'}. The other two areas are empty.`;
    return `${or(a)} opens wide, with ${or(b)} above ${or(c)} narrow beside it.`;
  },
  // The shapes for wide monitors (plan-workspaces.md, decision 42): four areas of one width, then five with a large one.
  'two-large-right-split': ([a, b, c, d]) => {
    if (!a && !b && !c && !d) return 'Four empty areas open: two side by side, and two above each other on the right.';
    return `${or(a)} and ${or(b)} open side by side, with ${or(c)} above ${or(d)} on the right.`;
  },
  'two-large-left-split': ([a, b, c, d]) => {
    if (!a && !b && !c && !d) return 'Four empty areas open: two above each other on the left, and two side by side.';
    return `${or(a)} above ${or(b)} open on the left, with ${or(c)} and ${or(d)} side by side beside them.`;
  },
  quarters: ([a, b, c, d]) => {
    if (!a && !b && !c && !d) return 'Four empty areas open, two above two.';
    return `${or(a)} above ${or(b)} open on the left, and ${or(c)} above ${or(d)} on the right.`;
  },
  'large-two-splits': ([a, b, c, d, e]) => {
    if (!a && !b && !c && !d && !e) return 'Five empty areas open: one large, and two pairs, each one above the other, beside it.';
    return `${or(a)} opens large, with ${or(b)} above ${or(c)} beside it, and ${or(d)} above ${or(e)} on the right.`;
  },
};
const andList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
const upFirst = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
export function layoutLine({ layout = null, modules = [], canOpen = () => true, nameOf = (id) => id, groupOf = (id) => id, space = 'space' } = {}) {
  const words = layout && typeof layout === 'object' && Object.prototype.hasOwnProperty.call(SHAPE_WORDS, layout.shape) ? SHAPE_WORDS[layout.shape] : null;
  if (!words || !Array.isArray(layout.areas)) {
    const names = [...new Set(whatOpens({ modules, canOpen }).map(groupOf))].map(nameOf);
    if (!names.length) return 'Nothing opens.';
    return upFirst(`${andList(names)} ${names.length > 1 ? 'open' : 'opens'}.`);
  }
  const areas = layout.areas.map((id) => (typeof id === 'string' && id ? id : null));
  if (layout.shape === 'one' && !areas[0]) return 'One empty area opens. Each person chooses what goes in it.';
  const off = [];
  const named = areas.map((id) => {
    if (!id) return null;
    if (!canOpen(id)) off.push(nameOf(id));
    return nameOf(groupOf(id));
  });
  const lines = [upFirst(words(named))];
  const empty = areas.filter((id) => !id).length;
  if (empty) lines.push(`Each person chooses what goes in the empty ${empty > 1 ? 'areas' : 'area'}.`);
  if (off.length) lines.push(`${andList(off)} ${off.length > 1 ? 'are' : 'is'} off in this ${space}, so ${off.length > 1 ? 'their areas close' : 'its area closes'} up.`);
  return lines.join(' ');
}
