// The primary nav's pure parts (documentation/plans/plan-primary-nav.md, "The bar" and step 2): which entries the
// profile menu has for an account, the host console's address, the space switcher's entries and what a pick does, the
// bell's count and words, and the breadcrumb's segments. brand.js and space.js draw them; nothing here touches a
// document, so tools/check-nav.mjs runs them in node.
import { WORKSPACE_ID, isSavedLayoutId } from './layout-ids.js';
import { FACE_MAX } from './space-people.js';

// The profile menu's entries, in order, as a pure function of the account, the install and the browser's offer
// (decisions 4 and 17):
//   - every account: View profile, the light or dark switch, Install as an app while the browser offers it, Sign out last;
//   - an owner: Manage;
//   - the admin on a single install (not hosted): Manage only, which holds the server's settings there;
//   - the host admin's stand-in on a hosted server: Manage and Host console;
//   - a member (a moderator is a member with rights in a space): nothing more.
// No account, or a guest: no menu at all. The environment's Calendar, To-do and Map are not here: they are the left column's
// places (plan-top-level-models.md, Model 6; public/space-nav.js, columnPlaces), which replace plan-one-bar.md decision 6.
export function profileEntries({ role, hostAdmin = false, hosted = false, installOffered = false, themeSwitch = true } = {}) {
  if (!role || role === 'guest') return [];
  const out = ['profile'];
  if (themeSwitch) out.push('theme');
  if (role === 'owner' || role === 'admin') out.push('manage');
  if (role === 'admin' && hosted && hostAdmin) out.push('host-console');
  if (installOffered) out.push('install');
  out.push('sign-out');
  return out;
}

// Who sees the module update count on the bell: those who can act on it (decision 9), owners and the admin.
export const seesUpdates = (role) => role === 'owner' || role === 'admin';
// Who may make a space (Thomas, 2026-11-23; POST /api/spaces decides the same): every account, owners, the admin and members.
// A moderator is a member account with a per-space tick, so it is 'member' here; a guest has no account role that is one of
// these, and an agent never has a page. "+ New <space>" (brand.js) and Home's Add card (space.js) show by this.
export const mayMakeSpace = (role) => role === 'member' || role === 'owner' || role === 'admin';

// The host console's address, from an environment's own (<slug>.<base domain>, the console at admin.<base domain>).
// Null when it can't be worked out (a single install has no slug and no console).
export function hostConsoleUrl({ protocol = 'https:', hostname = '', port = '' } = {}, slug = '') {
  if (!slug || !hostname.toLowerCase().startsWith(`${String(slug).toLowerCase()}.`)) return null;
  const base = hostname.slice(String(slug).length + 1);
  if (!base) return null;
  return `${protocol}//admin.${base}${port ? `:${port}` : ''}/`;
}

// The space switcher (decision 15): the spaces the viewer belongs to, in the space list's order, never an aside and
// never the Lobby (Home's hidden backing, plan-home-lobby.md, decision 6: Home is reached by the Home link). Each
// says whether you are present there and how many are. `present` is the space you are present in (an aside's parent
// when you are in an aside), or null. Present somewhere in the list, the last entry is Leave for that space
// (plan-one-bar.md, step 5: `{ id, leave: true }`; the top bar's menu draws it last, and the space page leaves on a pick).
export function switcherEntries({ spaces = [], users = [], present = null } = {}) {
  const out = spaces
    .filter((s) => s && s.mine && !s.isAside && !s.isLobby) // the Lobby is Home itself (plan-home-lobby.md, step 2)
    .map((s) => ({
      id: s.id,
      name: s.name,
      icon: s.icon || 'folder',
      here: s.id === present,
      count: users.filter((u) => isHere(u, s.id)).length,
      people: users.filter((u) => isHere(u, s.id)).map((u) => ({ key: u.key, name: u.displayName || u.name || '' })),
    }));
  // Spaces I may enter but have not joined come after mine, to be joined from the menu (`join: true`).
  for (const s of spaces) if (s && !s.mine && s.entry && !s.isAside && !s.isLobby) out.push({ id: s.id, name: s.name, icon: s.icon || 'folder', here: false, count: 0, people: [], join: true });
  if (present && out.some((e) => e.here)) out.push({ id: present, leave: true });
  return out;
}

// A space's status in the switcher's menu (plan-top-level-models.md, Model 6: "every project by name with its status"), from
// the person's Today read: its `spaces` row (`inCall`, `needs`) and the read's `needs` rows (a late one is `why: 'overdue'`).
// One short tag, the first that holds: a call is live there, how many are late, how many need the person; '' for none. Pure.
export function spaceStatusWords(row, needs = []) {
  if (!row || typeof row.id !== 'string') return '';
  if (Number(row.inCall) > 0) return 'Call live';
  const late = (Array.isArray(needs) ? needs : []).filter((r) => r && r.why === 'overdue' && r.space && r.space.id === row.id).length;
  if (late) return `${late} late`;
  const n = Math.max(0, Number(row.needs) || 0);
  return n ? `${n} need${n === 1 ? 's' : ''} you` : '';
}

// When the person last entered a space, as a deck row's second line (plan-left-nav-cards.md, "Not in a project": "Seen
// yesterday", from Today's `visited`), counted in whole days of the viewer's own calendar; '' when never. Pure.
export function seenWords(at, now = Date.now()) {
  const t = Date.parse(at || '');
  if (!Number.isFinite(t)) return '';
  const day = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((day(now) - day(t)) / 86400000);
  if (days <= 0) return 'Seen today';
  if (days === 1) return 'Seen yesterday';
  if (days < 7) return `Seen ${days} days ago`;
  if (days < 14) return 'Seen last week';
  if (days < 60) return `Seen ${Math.floor(days / 7)} weeks ago`;
  return `Seen ${Math.floor(days / 30)} months ago`;
}

// The left column's spaces (plan-left-nav-cards.md; public/left-column.js draws them through space-nav.js): from presence (the
// person's spaces, `tone` and `hasImage` on each, who is where, the ones they may join or ask to enter) and their Today read
// (`rows`, the `spaces` rows in attention order: needs, here, inCall, faces, visited; `needs`, the read's rows, for "late").
// `list`: the person's own spaces (switcherEntries' rule: never an aside or the Lobby) in Today's order, each the plain data
// public/space-card.js draws ({ id, name, tone, mark, icon, needs, here, faces, inCall, status, seen, href }); `status` is the
// cover card's line (spaceStatusWords' "Call live" or "2 late"; a "need you" is the card's own words), `seen` a deck row's.
// `joins`: the spaces they may join, then those they may ask to enter, worded as the switcher's menu worded them. Pure.
const FOLDER = 'folder';
const facesOf = (name) => { const w = String(name || '').trim(); return w ? Array.from(w)[0].toUpperCase() : ''; }; // the first letter, as the shared face stack draws a face with no picture
export function columnSpaces({ spaces = [], users = [], rows = [], needs = [], now = Date.now() } = {}) {
  const list = Array.isArray(spaces) ? spaces.filter(Boolean) : [];
  const read = Array.isArray(rows) ? rows.filter((r) => r && typeof r.id === 'string') : [];
  const rank = (id) => { const i = read.findIndex((r) => r.id === id); return i < 0 ? read.length : i; };
  const entries = switcherEntries({ spaces: list, users: Array.isArray(users) ? users : [], present: null });
  const byId = new Map(list.map((s) => [s.id, s]));
  const mine = entries.filter((e) => !e.join).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e.id) - rank(b.e.id) || a.i - b.i).map(({ e }) => {
    const s = byId.get(e.id) || {};
    const row = read.find((r) => r.id === e.id) || null;
    const status = spaceStatusWords(row, needs);
    const icon = (row && row.icon) || e.icon;
    return {
      id: e.id,
      name: e.name,
      tone: s.tone || (row && row.tone) || '',
      mark: s.hasImage ? `/img/space/${encodeURIComponent(e.id)}` : '',
      icon: icon && icon !== FOLDER && /^[a-z0-9-]{1,40}$/.test(icon) ? icon : '',
      needs: row ? Math.max(0, Number(row.needs) || 0) : 0,
      here: row ? Math.max(0, Number(row.here) || 0) : e.count,
      faces: row && Array.isArray(row.faces) ? row.faces.map((f) => facesOf(f && f.name)).filter(Boolean).slice(0, FACE_MAX) : [],
      inCall: Boolean(row && Number(row.inCall) > 0),
      status: status && !/ you$/.test(status) ? status : '',
      seen: row ? seenWords(row.visited, now) : '',
      href: `/#join=${encodeURIComponent(e.id)}`,
    };
  });
  const joins = [
    ...entries.filter((e) => e.join).map((e) => ({ id: e.id, name: e.name, kind: 'join', words: 'Join' })),
    ...list.filter((r) => r.request).map((r) => (r.request === 'pending'
      ? { id: r.id, name: r.name, kind: 'pending', words: 'Requested · Withdraw' }
      : r.answer === 'denied'
        ? { id: r.id, name: r.name, kind: 'denied', words: 'Declined' }
        : { id: r.id, name: r.name, kind: 'request', words: 'Request access' })),
  ];
  return { list: mine, joins };
}

// Where a person is, as GET /api/presence tells this viewer (decision 6, step 3). `space` is a place the viewer
// belongs to, or null with `elsewhere: true` for one they don't. Someone in an aside reads as the aside's id with
// `aside: true` to the aside's own people (and owners and the admin), and as the parent space's id with `aside: true`
// to the rest of the parent's people: stepped out of that space, not in it. `aside` here says whether `spaceId` is
// itself an aside (then its own people, `aside: true`, are in it).
export function steppedOut(u, spaceId, { aside = false } = {}) {
  return Boolean(u && u.online && spaceId && !aside && u.aside && u.space === spaceId);
}
export function isHere(u, spaceId, { aside = false } = {}) {
  return Boolean(u && u.online && spaceId && u.space === spaceId && !steppedOut(u, spaceId, { aside }));
}

// Whether a member of the space I am in (`current`: { id, isAside }) gets the "In an aside" placeholder tile instead
// of nothing, and what it says: null for none, else { private, members } (`members`: who they are with, to name;
// never for a private one). Two ways to know: the person reads as stepped out of this space (the presence answer
// alone, for those not in the aside), or as in an aside listed in `spaces` (its own people, owners, the admin, or the
// aside-started message's entry). `started`, when given, is what the live stream's aside-started message said of the aside
// they went to ({ private, members }), the only way someone outside it learns who it is with. Private is the
// answer's own `asidePrivate` (so it holds after a reload), the aside record's, or the message's.
export function asidePlaceholder(u, current, spaces = [], started = null) {
  if (!u || !u.online || !current || !current.id) return null;
  if (steppedOut(u, current.id, { aside: Boolean(current.isAside) })) {
    const priv = Boolean(u.asidePrivate || (started && started.private));
    return { private: priv, members: started && !priv && Array.isArray(started.members) ? started.members : [] };
  }
  if (!u.space || u.space === current.id) return null;
  const record = spaces.find((r) => r && r.id === u.space);
  if (!record || !record.isAside) return null;
  const priv = Boolean(record.private || u.asidePrivate);
  return { private: priv, members: priv ? [] : record.members || [] };
}

// Where Who's around says someone is: "in <the space's name>" for a space I belong to, "in an aside" for an aside
// (stepped out of one of my spaces or in one of mine), "in another <space>" for a place I can't see, '' when online
// with no place. A private aside reads "in a private conversation". `spaces` holds the spaces and the asides the page
// knows (each aside with `isAside`); `words` the environment's words, from word(): { aside: word('aside', { a: true }),
// space: word('space') }. The aside is checked first: someone stepped out reads as their parent space's id, and must
// never read as in it.
export function whereWords(u, spaces = [], words = {}) {
  if (!u) return '';
  const record = u.space ? spaces.find((r) => r && r.id === u.space) : null;
  if (u.aside || (record && record.isAside)) return u.asidePrivate || (record && record.isAside && record.private) ? 'in a private conversation' : `in ${words.aside}`;
  if (u.elsewhere) return `in another ${words.space}`;
  return record ? `in ${record.name}` : '';
}

// What a pick in the switcher does (decision 15, until the visit view): present nowhere, it enters; present in that
// space, it goes back to it; present in another, it enters (the visit view replaces this in a later step).
export function switchPick(present, id) {
  if (present && present === id) return 'back';
  return 'enter';
}

// How the space page opens a page asked for with app:open-page (decision 2, option (a)): the host console, another
// site, in a new tab; a module page over the space while present in one (home over the space included), and as a real
// page present nowhere, where nothing is lost; anything else (Manage, a new space, the updates line) over the page.
export function pageOpens({ kind = '', present = false } = {}) {
  if (kind === 'host-console') return 'new-tab';
  if ((kind === 'module' || kind === 'destination') && !present) return 'page';
  return 'overlay';
}

// Where Home sends an object (Today's rows, dashboard.js openRef): one in a space goes into that space (`how: 'space'`, `href`
// its module's page there, for a new tab), anything else to its module's page, opened on it (`#ref=`). `?ref=1` says so to the
// server, which reads no hash: a module drawn as a panel of a destination (To-do on the Calendar) is led there without the
// #panel= that would take the pointer's place.
// Returns { how: 'page' | 'space', href }.
export function tileRefTarget(ref) {
  const hash = `#ref=${encodeURIComponent(JSON.stringify(ref))}`;
  const q = ref.scope === 'space' && ref.space ? `?${new URLSearchParams({ space: ref.space })}` : '?ref=1';
  return { how: ref.scope === 'space' && ref.space ? 'space' : 'page', href: `/modules/${encodeURIComponent(ref.module)}${q}${hash}` };
}

// The space page's address that opens an object there, from a page that is not the space page (the Calendar, To-do and Map pages):
// it enters `space` with the object's module open on it (space.js, init). A person's own object is in no space, so it is named beside.
const SPACE_ID = /^[A-Za-z0-9_-]{1,64}$/;
export function openAddress(space, ref) {
  return `/#open=${encodeURIComponent(JSON.stringify({ space, ref }))}`;
}
// What such an address asks for, { space, ref }, or null. Only a pointer's own fields are kept, and one in a space must name that space.
export function readOpenAddress(hash = '') {
  if (!String(hash).startsWith('#open=')) return null;
  try {
    const { space, ref } = JSON.parse(decodeURIComponent(String(hash).slice(6)));
    const ok = SPACE_ID.test(space) && ref && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(ref.module) && ['kind', 'id', 'scope'].every((k) => typeof ref[k] === 'string' && ref[k].length <= 200);
    if (!ok || (ref.scope === 'space' ? ref.space !== space : ref.scope !== 'person')) return null;
    return { space, ref: { module: ref.module, kind: ref.kind, id: ref.id, scope: ref.scope, ...(ref.scope === 'space' ? { space } : {}) } };
  } catch {
    return null;
  }
}

// The bell (decisions 9 and 18): its count is the unread module notices, and for owners and the admin the module
// updates too. `moduleWord` is the environment's word for a module.
// `asks`: the agents' delete asks waiting for this person's answer (GET /api/notifications' `asks`; plan-agent-edit-delete.md,
// "The bell and the badge"), counted for whoever the server counts them for, and named only when there are some.
// `approvals`: the modules on with an update that waits for approval in Manage > Modules, counted for owners and the admin.
export function bellState({ unread = 0, updates = 0, asks = 0, approvals = 0, role = null, moduleWord = '' } = {}) {
  const u = Math.max(0, Number(unread) || 0);
  const m = seesUpdates(role) ? Math.max(0, Number(updates) || 0) : 0;
  const a = Math.max(0, Number(asks) || 0);
  const p = seesUpdates(role) ? Math.max(0, Number(approvals) || 0) : 0;
  let title = `Notifications, ${u} unread`;
  if (seesUpdates(role)) title += `, ${m} ${moduleWord} update${m === 1 ? '' : 's'}`;
  if (p) title += `, ${p} ${p === 1 ? 'update needs' : 'updates need'} approval`;
  if (a) title += `, ${a} ${a === 1 ? 'ask' : 'asks'} waiting for you`;
  return { count: u + m + a + p, updates: m, approvals: p, asks: a, title };
}

// The breadcrumb after the Spaces slot (decision 14): nothing on home; in a space, its name, current; in an aside, the
// parent's name (which does what Rejoin call does, decision 25), then "<Aside word>: <the other members' first names>",
// current. Each segment is { label, current, action? }.
export function crumbSegments({ space = null, parentName = '', asideWord = '', others = [] } = {}) {
  if (!space) return [];
  if (!space.isAside) return [{ label: space.name, current: true }];
  const firsts = others.map((n) => String(n || '').trim().split(/\s+/)[0]).filter(Boolean);
  const own = firsts.length ? `${asideWord}: ${firsts.join(', ')}` : asideWord;
  const out = [];
  if (parentName) out.push({ label: parentName, current: false, action: 'rejoin', title: `Rejoin call in ${parentName}` });
  out.push({ label: own, current: true });
  return out;
}

// What the anchor shows on any page but the space page (plan-two-zone-nav.md, decisions 7 and 10): the top bar holds
// places, not a breadcrumb, so wider than a phone nothing (a destination's entry is marked current, and the page bar
// names the rest); on a phone the page's name as a plain label (its icon and name, current, the whole name as its
// title), since the phone's bar names where you are in that place. Null for nothing.
export function pageAnchor({ phone = false, name = '', icon = '' } = {}) {
  const label = String(name || '').trim();
  if (!phone || !label) return null;
  return { label, icon: String(icon || ''), title: label, current: 'page' };
}

// What the anchor shows on the space page, from where the page is: the breadcrumb of the space it is in (crumbSegments),
// nothing while it shows home over a space it is still in (`viewingHome`, until the return pill of a later step), and
// for a guest who has not entered yet, the guest link's space. `viewingHome` only counts while there is a space:
// entering any space shows that space's breadcrumb whatever was on screen before.
export function anchorSegments({ space = null, viewingHome = false, guestSpaceName = '', ...rest } = {}) {
  if (!space) return guestSpaceName ? [{ label: guestSpaceName, current: true }] : [];
  if (viewingHome) return [];
  return crumbSegments({ space, ...rest });
}

// A destination page's `#panel=<module id>` (a panel tile's heading, plan-calendar-destination.md): the panel to show,
// as `panel:<id>` when it is one of `panelKeys`, else '' (unknown or unreadable: ignored). `rest` is the hash without
// it, for the rest of the page's places (#ref=, #day=). `hash` is location.hash without its '#'.
export function hashPanel(hash, panelKeys = []) {
  const bits = String(hash || '').split('&');
  const at = bits.findIndex((b) => b.startsWith('panel='));
  if (at < 0) return { key: '', found: false, rest: String(hash || '') };
  let id = '';
  try {
    id = decodeURIComponent(bits[at].slice(6));
  } catch {
    id = '';
  }
  bits.splice(at, 1);
  const key = /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) && panelKeys.includes(`panel:${id}`) ? `panel:${id}` : '';
  return { key, found: true, rest: bits.join('&') };
}

// The destinations (plan-calendar-destination.md, "The bar's entry"; plan-map-destination.md): one entry per
// destination GET /api/destinations lists for this viewer, in its order, each its main module's name and icon as this
// environment shows them. The `bar` entry (`dest-<id>`, the core links' look, a left-zone tool in the
// group `where`) is no longer drawn in the top bar: in a space Calendar and Map are layout tabs (layoutTabs() below), and wider than
// a phone the environment's own are the left column's places (Model 6, public/left-column.js). On a phone an entry in the
// menu after the Spaces slot's entries (`menu-dest-<id>`, in their group, before New <space>). `current`
// while that page is open (`path` is the page's own). `overlay` while present in a space, so the space page opens it
// over the space as a page (data-overlay-link, Away while on the call). Anything malformed in the list is left out.
export function destinationTools(list, { path = '', present = false } = {}) {
  const ok = (d) => d && /^[a-z][a-z0-9-]{1,31}$/.test(d.id || '') && typeof d.name === 'string' && d.name.trim()
    && typeof d.href === 'string' && /^\/[a-z][a-z0-9-]*$/.test(d.href);
  return (Array.isArray(list) ? list : []).filter(ok).slice(0, 8).map((d, i) => {
    const shared = { icon: /^[a-z0-9-]{1,40}$/.test(d.icon || '') ? d.icon : 'puzzle-piece', label: d.name.trim().slice(0, 40), href: d.href, current: path === d.href, overlay: Boolean(present) };
    return {
      bar: { id: `dest-${d.id}`, zone: 'left', group: 'where', groupOrder: 1, order: 1 + i, ...shared },
      menu: { id: `menu-dest-${d.id}`, zone: 'right', group: 'menu-where', order: 950 + i, ...shared },
    };
  });
}

// The workspace tabs in the top bar's left zone, right after the space switcher (plan-layout-views.md, decisions 1, 2, 5,
// 13 and 17; plan-shared-workspaces.md, decisions 1, 13 and 14, step 3): every view is a workspace. First the bar
// (`bar`, GET /api/spaces/:id/layouts's: every workspace shown for everyone that this person can open, a module's, the
// Conference or a shared one, in the owner's order), each named and iconed by its record (`system` for a module's and the
// Conference, `shared` for a shared one) and pinned: the owner keeps it in the bar for everyone. Then the workspaces this
// person added (plan-workspaces.md, decision 39: `own`, GET /api/spaces/:id/workspaces's, { id, name }), in their order. No
// tab is the page's own: none is named "Workspace" unless a moderator names a shared one so. A guest has no tabs (decision
// 14); an aside and a page outside a space have none. `current` is the id of the workspace shown. Returns [{ id:
// 'layout-tab-<workspace id>', layout, kind ('system', 'shared' or 'own'), icon, label, current, pinned? }]; the ids are the
// tabs' element ids.
const TAB_ICON = /^[a-z0-9-]{1,40}$/;
const OWN_ID = /^w[a-z0-9]{6}$/; // a workspace a person added (server/workspaces.js)
export function layoutTabs({ bar = [], system = [], shared = [], own = [], current = null, guest = false, aside = false, space = '' } = {}) {
  if (aside || !space || guest) return [];
  const name = (s, fallback) => String((s && s.name) || '').trim().slice(0, 40) || fallback;
  const icon = (s, fallback) => (s && TAB_ICON.test(s.icon || '') ? s.icon : fallback);
  const modules = Array.isArray(system) ? system.filter((s) => s && typeof s.id === 'string' && WORKSPACE_ID.test(s.id)) : [];
  const layouts = Array.isArray(shared) ? shared.filter((l) => l && typeof l.id === 'string' && isSavedLayoutId(l.id)) : [];
  const out = [];
  for (const id of Array.isArray(bar) ? bar : []) {
    if (typeof id !== 'string' || out.some((t) => t.layout === id)) continue;
    const m = modules.find((s) => s.id === id);
    if (m) { out.push({ layout: id, kind: 'system', icon: icon(m, 'puzzle-piece'), label: name(m, id), pinned: true }); continue; }
    const l = layouts.find((s) => s.id === id);
    if (l) out.push({ layout: id, kind: 'shared', icon: icon(l, 'columns'), label: name(l, id), pinned: true });
  }
  for (const w of Array.isArray(own) ? own : []) {
    if (!w || typeof w.id !== 'string' || !OWN_ID.test(w.id) || out.some((t) => t.layout === w.id)) continue;
    out.push({ layout: w.id, kind: 'own', icon: 'object-group', label: name(w, 'Your workspace') });
  }
  return out.map((t) => ({ id: `layout-tab-${t.layout}`, ...t, current: t.layout === current }));
}

// The workspace's modules in the phone's tab bar's order (canvas.js, update(): the bar draws its module tabs from this, for
// everyone who has a tab bar, a guest and an aside too). The inputs are what the canvas already knows, taken as it holds them:
//   - `builtin`: the built-in modules this person may use here, [{ id, name, icon, order, allowed? }] as the canvas registers them
//     (the chat, the assistant), names and icons as this environment shows them. The caller passes none while a column holds
//     them (canvas columnMode()). `allowed: false` leaves one out. The conference is never listed: the call is the column's, not
//     a module's row (the tab bar skips it too).
//   - `modules`: the space's modules this person may read, [{ id, name, icon }] as GET /api/modules/for-space answers them
//     (composeList()); the server already gives the template's themed name and icon, so a name here is what a person reads.
//     One the person may not read is not in it, and so is not listed.
//   - `open`: the ids open in this workspace (an array or a Set; the canvas's `opened`). `locked`: a locked shared workspace
//     lists only the modules open in it, as its tabs do, since nothing is added there.
//   - `current`: the id being shown (the canvas's `view`; null wider than a phone, where every open module shows).
//   - `unread`: { <id>: count }, as the canvas counts them (a composite's parts summed by the caller).
// Returns [{ id, kind ('builtin' or 'module'), icon, label, open, current, unread }]: built-ins by `order`, then the modules in
// their own order. `id` is the module's id, the one canvas.js's data-builtin and data-module carry. An id listed twice, or not a
// module's id, is left out once. Pure.
// A row's id: a module's (WORKSPACE_ID's form) or a composite's in its main's place (composites.js, `dest:<id>`: the Calendar
// and the Map on a phone are tabs of their own).
const MODULE_ROW_ID = /^(?:dest:)?[a-z][a-z0-9-]{1,31}$/;
export function moduleRows({ builtin = [], modules = [], open = [], current = null, locked = false, unread = {} } = {}) {
  const isOpen = new Set(open && typeof open[Symbol.iterator] === 'function' ? open : []);
  const name = (s, id) => String((s && s.name) || '').trim().slice(0, 40) || id;
  const icon = (s) => (s && TAB_ICON.test(s.icon || '') ? s.icon : 'puzzle-piece');
  const count = (id) => { const c = Math.floor(Number(unread && unread[id])); return c > 0 ? c : 0; };
  const out = [];
  const add = (s, kind) => {
    if (!s || typeof s.id !== 'string' || !MODULE_ROW_ID.test(s.id) || out.some((r) => r.id === s.id)) return;
    out.push({ id: s.id, kind, icon: icon(s), label: name(s, s.id), open: isOpen.has(s.id), current: s.id === current && isOpen.has(s.id), unread: count(s.id) });
  };
  const rank = (s) => (Number.isFinite(s.order) ? s.order : Infinity);
  const builtins = (Array.isArray(builtin) ? builtin : []).filter((s) => s && s.id !== 'conference' && s.allowed !== false);
  for (const s of builtins.map((s, i) => [s, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((p) => p[0])) add(s, 'builtin');
  for (const s of Array.isArray(modules) ? modules : []) if (s && (!locked || isOpen.has(s.id))) add(s, 'module');
  return out;
}

// Which layout tabs stay in the bar when it is tight (plan-layout-views.md, decisions 11, 14 and 17): all of them while
// they fit side by side in `avail`; else the tabs leave from the right, one at a time, into a "..." after the last one
// shown, as many staying as fit with the "..." (`more`, its width) beside them. The tab that opens first (`first`, its
// index; -1 for none) and the tab shown now (`current`, its index; -1 for none) never leave (Thomas, 2026-10-13, for the
// Workspace that opened first then): they stay even where nothing else fits, and the bar's other tools give way after them;
// with neither, the leftmost stays.
// Tabs are never shortened. `widths` are the tabs' widths in order, `gap` the space between two neighbours.
// `keepMore`: the "..." shows whatever fits (it holds New workspace), so it and its gap are counted even when every tab
// fits; they are counted once, here, and never taken off `avail` by the caller as well. Gives { out, count, more }: the
// indexes of the tabs in the "...", in order, how many tabs show, and whether the "..." shows. Pure, for check-nav.
export function tabOverflow({ avail, gap = 0, widths = [], more = 0, current = -1, first = -1, keepMore = false } = {}) {
  const limit = Number.isFinite(avail) ? avail : Infinity;
  const n = widths.length;
  const row = (list) => list.reduce((sum, i) => sum + widths[i], 0) + gap * Math.max(0, list.length - 1);
  const all = widths.map((_, i) => i);
  if (row(all) + (keepMore && n ? gap + more : 0) <= limit + 0.5) return { out: [], count: n, more: keepMore };
  const pinned = (i) => i === first || i === current;
  const others = all.filter((i) => !pinned(i));
  if (!others.length) return { out: [], count: n, more: keepMore }; // nothing that may leave
  let keep = others.length - 1;
  const least = all.some(pinned) ? 0 : 1; // with none that stays, the leftmost does: the bar is never only the "..."
  const shownWith = (k) => all.filter((i) => pinned(i) || others.slice(0, k).includes(i));
  while (keep > least && row(shownWith(keep)) + gap + more > limit + 0.5) keep -= 1;
  const out = others.slice(keep);
  return { out, count: n - out.length, more: true };
}

// The icons a layout may wear (plan-layout-views.md, decision 4 and "Icons", step 4): what Change icon's grid offers.
// The defaults first (the shared workspace's, the Layout button's, Calendar's and Map's as this environment shows them, from
// GET .../layouts's `system` list), then the environment's own icon list (Manage > Theme, brand.js getIcons()), only
// the ones drawn as `fa-solid fa-<id>` (the way the tabs and the menu draw an icon; the server takes these), then the
// layout's current icon if it is none of those, so it is always there to be marked. Each { id, label }: the label is
// what a screen reader hears for it (the list's own label, else the id's words). Nothing malformed, nothing twice. Pure.
const LAYOUT_ICON_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
export function layoutIconChoices({ icons = [], system = [], current = '' } = {}) {
  const out = new Map();
  const add = (id, label) => {
    if (typeof id !== 'string' || !LAYOUT_ICON_ID.test(id) || out.has(id)) return;
    const words = typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : id.replace(/-/g, ' ');
    out.set(id, words);
  };
  add('columns');
  add('object-group');
  for (const s of Array.isArray(system) ? system : []) if (s) { add(s.defaultIcon); add(s.icon); }
  add('calendar-days');
  add('map-location-dot');
  for (const i of Array.isArray(icons) ? icons : []) {
    if (!i || typeof i.id !== 'string') continue;
    const tokens = String(i.classes || '').split(/\s+/).filter((t) => t && !/^fa-(fw|lg|xs|sm|2x|3x)$/.test(t));
    if (tokens.length === 2 && tokens.includes('fa-solid') && tokens.includes(`fa-${i.id}`)) add(i.id, i.label);
  }
  add(current);
  return [...out].map(([id, label]) => ({ id, label }));
}

// Whether an icon answers a search in Change icon's grid: every word typed is in its label or its id. Pure.
export function iconMatches(choice, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${choice?.label || ''} ${choice?.id || ''} ${String(choice?.id || '').replace(/-/g, ' ')}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// Where an arrow key moves in a grid of `count` icons drawn `columns` to a row (the radiogroup's keys, as a radio
// group's): Left and Right one step, wrapping round the ends; Up and Down a row, staying put at the top or bottom
// edge; Home and End the first and the last. Returns the new index, or -1 for a key that is not one of these. Pure.
export function gridStep(index, key, count, columns) {
  if (!(count > 0)) return -1;
  const cols = Math.max(1, Math.floor(columns) || 1);
  const at = Math.min(Math.max(0, Math.floor(index) || 0), count - 1);
  switch (key) {
    case 'ArrowRight': return (at + 1) % count;
    case 'ArrowLeft': return (at - 1 + count) % count;
    case 'ArrowDown': return at + cols < count ? at + cols : at;
    case 'ArrowUp': return at - cols >= 0 ? at - cols : at;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return -1;
  }
}
