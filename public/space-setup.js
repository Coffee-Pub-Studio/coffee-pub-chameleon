// Set up (documentation/plans/plan-setup-panel.md; plan-settings-cleanup.md, step 1): every setting of a space in one side
// panel on the space's own screen beside the left nav, titled "Configuration" beside the space's name, drawn on the settings
// place (public/settings-place.js): a side list of sections, one section shown at a time, and Save, Cancel and Delete in an
// action bar locked to its bottom (public/action-bar.js). The bar's Set up tool puts `body.setting-up` on (and shows pressed),
// the space's name becomes an input in the bar, and this panel opens (a full-screen sheet on a phone, where the side list is a
// selector at the top). `/?setup=<id>#<section>` opens it from an address (space.js; setupAddress below reads it).
//
// The sections, in this order; each code id is also its address fragment (the ids are older than the words, and are kept):
//   The space's own (the list's first group, headed with the space's name):
//   details   "Basics": About (the picture, name, description, template, Opens on), Welcome note (Write | Preview, How often), Template and
//             Launch link (its address and icon)
//   members   "People": who is in the space and their role, Agents in this space (who works here, Take off, and Let agents work here), Who can enter (with New people join as and People can ask to come in), Waiting to come in (each with Join as), Guests can see
//             costs, then Links (the invite link and the guest link: actions, at once)
//   phases    "Phases": Show phases (the switch that hides them for everybody), whose phases these are, and the space's own set
//             (public/phase-set.js, the one editor of a set: how they are measured, name, icon, colour, order, add, remove, bring
//             back), each phase with its start and end, inline, through the rule in public/phases.js. All of it a draft; the
//             phase chip's sheet is its own surface and still saves as it is set there
//   layout    "Layout": Tabs in the bar (each workspace's pin, pinned or not, and its order; the first one shown opens
//             first), Shared workspaces, and for a moderator the open and close switch (an owner's is in Who can enter) and
//             Let agents work here (an owner's is on People; both see who works here)
//   tags      "Tags": the space's shared tags (each change at once, so the bar hides here while nothing waits for Save)
//   ai        "AI": Use AI in this space and What AI may see (an owner's, while AI Assistant is on and set up)
//   The Modules group (plan-settings-cleanup.md, decision 1 and step 2): one place per module that has settings here, named
//   after the module (the name test: a setting lives under the thing it belongs to), id `module-<module id>`, Conference
//   first, then by name. Each is drawn from what the server already says, as it comes:
//     module-conference  the call (Join on entry, Position, Layout) and an owner's Faces in the call (space fields)
//     the budget         target and currency, in the place of the module that reads it (Budget; budgetWanted)
//     the calendar       an owner's "In the published calendar" switch, in the place of the module that carries it
//     For everyone here  the module's space settings (GET /api/module-settings/space, drawn by module-settings.js in its
//                        draft mode) and the switches a Fixed Workspace offers for it (server/fixed-workspaces.js, answered
//                        with GET /api/spaces/:id/layouts)
//     Just for you       the person's own settings of a module that is on here (GET /api/module-settings/person: Calendar's
//                        and Goals' Open on), saved with Save through the same person route Profile uses
//     For the whole environment  an owner's link to the module in Manage, naming its settings kept one level up
//                        (Budget's categories, when polls close): a link, never a copy
//   A module with nothing for this space has no place.
//   The You group (plan-settings-cleanup.md, decisions 13 and 14): you-tabs "Tabs" (Remember the last tab I used, saved at
//   once through PUT /api/spaces/:id/remember-last, and the Manage tabs sheet), you-call "Call" (what this person picked for
//   the call in this space, in this browser; read here, picked in the call's menu) and you-profile "Profile" (their pictures
//   for this space and the link to Profile). Each acts at once or only reads, so the bar hides there while nothing waits for Save.
// Delete is not a section: it is the bar's Delete (its own question there; it does not wait for Save), for an owner.
// What is personal to a workspace (Open for you, Arrange, the layout picker) is not here: it is the menu on a workspace's
// tab (canvas.js, space.js tabMenuItems), because it changes only this person's own canvas.
// An owner and the admin see every section; a moderator sees Phases, Layout (with the template it reads), Tags, the module
// places and You (the server lets a moderator PATCH exactly `phases`, `phaseSet`, `phasesOff`, `tabs`, `closed`, `budget`, `agentsOff`
// and the call's settings, and set a space's module settings); a member has no Set up. Phases is there with no phases too (a space can
// add its own), and AI shows once the environment's AI is known to be on and set up.
//
// Every field is a draft until Save. Save sends, in order, and stops at the first refusal: PATCH /api/spaces/:id with
// what changed (one body; a moderator's holds only their fields), the call's own PATCH, the picture (PUT or DELETE
// /api/spaces/:id/image), each changed module's settings (PUT /api/modules/:id/settings/space), each changed module's own
// settings of the person (PUT /api/modules/:id/settings/person), then each changed Fixed Workspace switch (PUT
// /api/modules/:id/settings/<its scope>). A refusal keeps the panel open on that field's section with
// the server's sentence and the keyboard on the field, and says what did save. After a full save the panel closes. A section
// with unsaved changes shows a dot. Cancel drops every draft; Escape cancels at once when nothing changed and asks "Discard
// your changes?" when something did; a click outside does nothing. A helper under a field is one sentence of at most 60
// characters; longer help is behind More (tools/check-forms.mjs reads this file for it).
//
// The pure parts (setupTabs, pickTab, setupAddress, setupPatch, dirtyTabs, takeSaved, problemField, setupSaidWords,
// budgetEntryProblem, budgetWanted, fixedRows) touch no document, so tools/check-nav.mjs runs them in node; the page hands
// the panel what it needs (createSpaceSetup's `deps`).
import { actionBar } from './action-bar.js';
import { iconPicker } from './icon-picker.js';
import { WORKSPACE_ID, isSavedLayoutId } from './layout-ids.js';
import { confirmDialog } from './confirm.js';
import { previewWelcome } from './welcome-note.js';
import { createSettingsPlace, moreHtml, segmentedHtml, pickSegment, writePreview } from './settings-place.js';
import { levelChoices, levelsOf, JOIN_LEVELS } from './space-levels.js';
import { mountSees, fullSees, sameSees } from './ai-sees.js';
import { loadTemplateChoices, fillSelect, optionList, changeQuestion, NONE } from './template-choice.js';
import { rowsOf, dayWords, plainDays, sameDates } from './phase-sheet.js';
import { phaseSetEditor, phaseIcons, copySet, sameSet as samePhaseSet, setToSend, goneOf, withBack, brokenBy, templateSetOver, removeQuestion } from './phase-set.js';
import { isSpaceTone, themeTones, drawSpaceCard, drawSpaceDeck } from './space-card.js';
import { agentName } from './agent-name.js';
import { agentsOn } from './agents-on.js';
import { pinButtonHtml, moveButtonsHtml, isPinned, rememberHtml, wireRemember } from './tab-row.js';

// The name of the Set up button and of the panel's title, for every space word (the panel names the space beside it).
// One constant, so the two say the same.
export const CONFIGURATION_LABEL = 'Configuration';
// Profile's tab with a person's pictures for each space they are in (public/profile.html, its subtab's id).
const PROFILE_PICTURES = '/profile#spaces';

// The sections, in the order shown, by rights.
const WELCOME_MAX = 4000; // the most characters a welcome note may have (server/welcome-note.js, MAX_NOTE)
// How often the welcome note shows, in the segmented switch's order (the server's values, server/welcome-note.js).
const WELCOME_HOW = Object.freeze([['off', 'Off'], ['once', 'Once'], ['always', 'Every visit'], ['every', 'Every']]);
// The space's own sections, then the You group's. The module places (`module-<id>`) are added as the server says which
// modules have settings here, so they are not in these lists.
export const OWN_TABS = Object.freeze(['details', 'members', 'phases', 'layout', 'tags', 'ai']);
export const YOU_TABS = Object.freeze(['you-tabs', 'you-call', 'you-profile']);
export const SETUP_TABS = Object.freeze([...OWN_TABS, ...YOU_TABS]);
export const OWNER_TABS = SETUP_TABS;
export const MODERATOR_TABS = Object.freeze(['phases', 'layout', 'tags', ...YOU_TABS]);
// A module's place: its section id (and address fragment), and the module id it names, else null.
export const moduleTab = (id) => `module-${id}`;
export const moduleOfTab = (tab) => (/^module-[a-z0-9_-]+$/i.test(String(tab)) ? String(tab).slice(7) : null);
// The fields a moderator's PATCH may hold (server/index.js, MODERATOR_SPACE_FIELDS; the call goes in its own PATCH).
export const MODERATOR_FIELDS = Object.freeze(['phases', 'phaseSet', 'phasesOff', 'tabs', 'budget', 'closed', 'tone', 'agentsOff']);
// AI is drawn
// for an owner and shown only once the environment's AI is known to be on (the panel hides its row until then).
export function setupTabs({ owner = false, moderator = false } = {}) {
  return [...(owner ? OWNER_TABS : moderator ? MODERATOR_TABS : [])];
}
// The section an address fragment asks for, else the first the person may see (an unknown fragment is never an error). A
// module's place is added once the server answers, so the panel asks again then (`#modules` is the Modules group's first).
export function pickTab(tabs, hash = '') {
  const id = String(hash || '').replace(/^#/, '');
  return tabs.includes(id) ? id : tabs[0] || null;
}
// `/?setup=<id>#<section>`: the space to set up and the section the fragment asks for ('' for none), or null when the
// address does not ask. The section is checked later, against what the person may see (pickTab).
export function setupAddress(search = '', hash = '') {
  const id = new URLSearchParams(search).get('setup');
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return { id, tab: String(hash || '').replace(/^#/, '') };
}
// A section's name in the list (a module's place is named after the module, as the server names it).
export const tabLabelOf = (id) => ({
  details: 'Basics', members: 'People', phases: 'Phases', layout: 'Layout', tags: 'Tags', ai: 'AI', 'you-tabs': 'Tabs', 'you-call': 'Call', 'you-profile': 'Profile',
})[id] || id;

// Which section each saved field lives on (the dirty dots, and the section a refusal opens).
export const FIELD_TAB = Object.freeze({
  name: 'details', description: 'details', welcomeNote: 'details', welcomeShow: 'details', welcomeEvery: 'details', template: 'details', opensOn: 'details', link: 'details', linkIcon: 'details', tone: 'details', image: 'details', imageRemoved: 'details',
  members: 'members', levels: 'members', joinAs: 'members', allowGuests: 'members', entry: 'members', requestAccess: 'members', closed: 'members', guestsSeeHidden: 'members', agentsOff: 'members',
  phases: 'phases', phaseSet: 'phases', phasesOff: 'phases',
  tabs: 'layout',
  aiOff: 'ai', aiSees: 'ai',
  // The space's fields that name a module live in that module's place (decision 2): the call and Faces under Conference, the
  // budget under the module that reads it, the published calendar under the module that carries it. These are the places'
  // usual ids; the panel names the module it found (`homes`, budget: 'module-travel'), as tabOfField takes it.
  call: 'module-conference', profile: 'module-conference', budget: 'module-budget', publishCalendar: 'module-calendar',
});
// A module's settings, in the save's lists and its words, are `module:<id>`, the person's own settings of a module
// `person:<id>`, and a Fixed Workspace switch `fixed:<module>:<key>`: each lives in its module's place.
// Closing a space is an owner's in Who can enter on People, and a moderator's on Layout (a moderator has no People).
export const closedTabOf = (tabs) => (tabs.includes('members') ? 'members' : 'layout');
// Whether agents may work here goes the same way: beside who works here on People, and on Layout for a moderator.
export const agentsTabOf = closedTabOf;
// The space's colour is an owner's on Basics, and a moderator's (who has no Basics) on Layout, beside the other things they set.
export const toneTabOf = (tabs) => (tabs.includes('details') ? 'details' : 'layout');

// The Fixed Workspaces' switches (plan-workspaces.md, decisions 35 and 38): from the layouts the server lists for this space
// (`system`, each Fixed Workspace with its `settings`), one row per module setting, each once even when two workspaces offer
// it, grouped under its module. A row is { id, module, moduleName, key, scope, label, note, on, disabled, where }: `where` the
// workspaces that show it ("the Calendar"), `note` the setting's help, then who it applies to or why it cannot be changed.
// `word` is the page's word helper. All of it is text for textContent.
// Why a switch is dimmed, by the scope of the setting it writes.
export const fixedSwitchReason = (scope, word = (w) => w) => (scope === 'space' ? `Only the ${word('owner')} or the ${word('moderator')} can change this.` : `Only the ${word('owner')} can change this.`);
export function fixedRows(system = [], word = (w) => w) {
  const rows = new Map();
  for (const entry of Array.isArray(system) ? system : []) {
    if (!entry || !Array.isArray(entry.settings)) continue;
    const place = String(entry.name || entry.defaultName || entry.id || '');
    for (const d of entry.settings) {
      if (!d || d.type !== 'boolean' || typeof d.module !== 'string' || typeof d.key !== 'string') continue;
      const id = `${d.module}:${d.key}`;
      const had = rows.get(id);
      if (had) { if (place && !had.where.includes(place)) had.where.push(place); continue; }
      const scope = d.scope === 'space' || d.scope === 'person' ? d.scope : 'environment';
      const reach = scope === 'environment' ? `It applies to every ${word('space')} in the ${word('environment')}.` : '';
      rows.set(id, {
        id, module: d.module, moduleName: String(d.moduleName || d.module), key: d.key, scope,
        label: String(d.label || d.key),
        note: [d.help ? String(d.help) : '', d.canChange ? reach : fixedSwitchReason(scope, word)].filter(Boolean).join(' '),
        on: Boolean(d.value),
        disabled: !d.canChange,
        where: place ? [place] : [],
      });
    }
  }
  return [...rows.values()];
}

// What Set up offers for each, in the words a person reads (the call's own menu and layout buttons say the same). `null` is the
// template's. The values are the server's (server/call-settings.js).
export const CALL_POSITION_CHOICES = Object.freeze([
  ['top', 'Top of the column'], ['bottom', 'Bottom of the column'], ['left', 'Left of the chat'], ['right', 'Right of the chat'],
  ['float', 'Floating window'], ['workspace', 'In the workspace'], ['window', 'Its own window'],
]);
export const CALL_LAYOUT_CHOICES = Object.freeze([['grid', 'Grid'], ['strip', 'Strip'], ['focus', 'Focus'], ['spotlight', 'Spotlight']]);
export const CALL_SAME = 'Same as the template';
const callOf = (c) => {
  const o = c && typeof c === 'object' ? c : {};
  return {
    joinOnEntry: typeof o.joinOnEntry === 'boolean' ? o.joinOnEntry : null,
    position: CALL_POSITION_CHOICES.some(([v]) => v === o.position) ? o.position : null,
    layout: CALL_LAYOUT_CHOICES.some(([v]) => v === o.layout) ? o.layout : null,
  };
};
// The call's own PATCH body, `{ call: { <key>: value | null } }` with only the keys that changed (null follows the template
// again), or {} when none did. Sent alone, never mixed with the rest (a moderator's body may hold the call only).
export function callPatch(before = {}, after = {}) {
  const was = callOf(before.call);
  const now = callOf(after.call);
  const call = {};
  for (const k of Object.keys(was)) if (was[k] !== now[k]) call[k] = now[k];
  return Object.keys(call).length ? { call } : {};
}
export function tabOfField(f, tabs = null, homes = {}) {
  if (f === 'closed' && tabs) return closedTabOf(tabs);
  if (f === 'agentsOff' && tabs) return agentsTabOf(tabs);
  if (f === 'tone' && tabs) return toneTabOf(tabs);
  if (homes && homes[f]) return homes[f];
  if (FIELD_TAB[f]) return FIELD_TAB[f];
  const m = String(f).match(/^(?:module|person|fixed):([a-z0-9_-]+)/i);
  return m ? moduleTab(m[1]) : null;
}

// The four switches of Who can enter, from the stored fields: `open` (Members of the space; off = closed for set up),
// `accounts` (all the environment's members), `invited` (Invited guests: the guest link) and `visiting` (Guests from
// the sign-in page). The nesting is the radios' own: Guests from the sign-in page needs All members.
export function entrySwitches(draft = {}) {
  const entry = draft.entry === 'accounts' || draft.entry === 'guests' ? draft.entry : 'invited';
  return { open: draft.closed !== true, accounts: entry !== 'invited', invited: draft.allowGuests !== false, visiting: entry === 'guests' };
}
// The draft after one switch is turned on or off. Guests from the sign-in page on turns All members on; All members off turns them
// off; closing changes only `closed`, so reopening restores exactly what was set.
export function withEntrySwitch(draft = {}, which, on) {
  const next = { ...draft };
  const now = entrySwitches(draft);
  if (which === 'open') next.closed = !on;
  else if (which === 'invited') next.allowGuests = Boolean(on);
  else if (which === 'accounts') next.entry = on ? (now.visiting ? 'guests' : 'accounts') : 'invited';
  else if (which === 'visiting') next.entry = on ? 'guests' : (now.accounts ? 'accounts' : 'invited');
  return next;
}

// An ordinary agent, which belongs to a person (plan-agent-owners.md). A set-up agent belongs to nobody and stays a member's row.
const isAgent = (u) => u.agent === true;
const sameSet = (a = [], b = []) => a.length === b.length && a.every((k) => b.includes(k));
const text = (v) => (typeof v === 'string' ? v.trim() : '');
// A space's phase dates as stored ({ <phase id>: { start?, end? } }), copied; anything else is none.
const datesCopy = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : {});
// The budget target as the panel holds it (#216): { amount, currency } as the fields' text ('' for none, '' for the
// reporting module's own currency), and in the draft `bad: true` while the number field holds something it cannot read
// (`12-3`, `1e`: the browser then reports the value as '' and validity.badInput). budgetSent() is what the PATCH sends:
// null for none (only when both the amount and the currency are empty), { currency } for a currency with no amount, else
// { amount, currency? }. The draft always holds the stored amount, so a changed currency goes with it (the server
// replaces the whole target, so a currency sent alone would lose an amount). An amount that is not a number (or a bad
// entry) goes as { amount: null }, which the server refuses with its sentence, so a bad entry never clears a stored budget.
const budgetText = (v) => ({
  amount: v && v.amount !== undefined && v.amount !== null && v.amount !== '' ? String(v.amount).trim() : '',
  currency: v && typeof v.currency === 'string' ? v.currency.trim().toUpperCase() : '',
});
// The sentence refusing what the budget field holds before anything is sent, or null when it may go: a bad entry, or an
// amount that is not a finite number. Empty is fine (no budget); the server's own rules (above zero, 12 digits) stay its.
export const BUDGET_NOT_A_NUMBER = 'The budget must be a number, such as 4000 or 4000.50.';
export function budgetEntryProblem(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.bad === true) return BUDGET_NOT_A_NUMBER;
  const { amount } = budgetText(v);
  if (amount && !Number.isFinite(Number(amount))) return BUDGET_NOT_A_NUMBER;
  return null;
}
// Whether Set up shows the Budget section, and the module it names: a module that reads the target is on here (its
// manifest says `"budget": true`; `installed` is the module list the person may read: GET /api/modules for an owner,
// GET /api/modules/for-space for a moderator, every enabled module being on in every space),
// a module reported a fact marked `budget` (`reported`, { name }), or a target is set already, an amount or a
// currency alone. { show, name, id }: `id` the module whose place holds the target (Budget's when it is on here, else the
// first module that reads it, else 'budget'), and `icon` its icon.
export function budgetWanted({ installed = [], reported = null, stored = null } = {}) {
  const readers = (Array.isArray(installed) ? installed : []).filter((m) => m && m.enabled !== false && m.budget === true && Array.isArray(m.scope) && m.scope.includes('space'));
  const reads = readers.find((m) => m.id === 'budget') || readers[0];
  const name = (reported && reported.name) || (reads ? reads.displayName || reads.name || '' : '');
  return { show: Boolean(reads || reported || budgetText(stored).amount || budgetText(stored).currency), name, id: reads ? reads.id : 'budget', icon: reads && reads.icon ? reads.icon : '' };
}
function budgetSent(v) {
  const b = budgetText(v);
  if (v && v.bad === true) return { amount: null, ...(b.currency ? { currency: b.currency } : {}) };
  if (!b.amount) return b.currency ? { currency: b.currency } : null;
  const amount = Number(b.amount);
  return { amount: Number.isFinite(amount) ? amount : null, ...(b.currency ? { currency: b.currency } : {}) };
}
const sameBudget = (a, b) => JSON.stringify(budgetSent(a)) === JSON.stringify(budgetSent(b));

// The owner's tabs (plan-workspaces.md, "Owner controls"; plan-shared-workspaces.md, decisions 1, 5 and 13; server/layouts.js
// cleanTabs and tabsOf): `tabs` whole as { order: [every id], hide: [ids] }, as the server answers it, over the modules'
// workspaces (the Conference's too) and the shared workspaces. No workspace is the page's own or locked on: the server keeps at
// least one shown ("Keep at least one workspace on.", said where Save says what it refused). The first one shown opens first
// (decision 12). The Layout tab works on a draft that holds `tabs`; each helper answers a new draft and never changes the one it was given. Pure, for
// check-nav.
const KEEP_ONE = 'Keep at least one workspace on.';
const tabId = (id) => typeof id === 'string' && (WORKSPACE_ID.test(id) || isSavedLayoutId(id));
// Whole tabs from what is stored or sent: anything that is not a workspace's id, and repeats, are dropped.
export function tabsWhole(raw) {
  const have = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const list = (v) => (Array.isArray(v) ? v.filter((id, i) => tabId(id) && v.indexOf(id) === i) : []);
  return { order: list(have.order), hide: list(have.hide) };
}
const sameTabs = (a, b) => {
  const x = tabsWhole(a);
  const y = tabsWhole(b);
  return x.order.join() === y.order.join() && x.hide.join() === y.hide.join();
};
// The rows of Tabs in the bar: the workspaces this space can show, in the owner's order, each { id, kind, name, icon, shown }:
// a module's (`system`, the server's list for this person: the Conference's too), kind 'module', its own name and icon; a
// shared one (`shared`, GET .../layouts's), kind 'shared', its name and icon (none: the columns). One the owner's order leaves
// out follows it, in the server's order.
export function layoutRows(tabs, system = [], shared = []) {
  const here = new Map();
  for (const l of Array.isArray(system) ? system : []) if (l && typeof l.id === 'string' && WORKSPACE_ID.test(l.id) && !here.has(l.id)) here.set(l.id, { kind: 'module', name: String(l.defaultName || l.name || l.id), icon: l.defaultIcon || l.icon || '' });
  for (const l of Array.isArray(shared) ? shared : []) if (l && isSavedLayoutId(l.id) && !here.has(l.id)) here.set(l.id, { kind: 'shared', name: String(l.name || l.id), icon: l.icon || 'columns' });
  const whole = tabsWhole(tabs);
  return [...whole.order, ...[...here.keys()].filter((id) => !whole.order.includes(id))].filter((id) => here.has(id)).map((id) => ({ id, ...here.get(id), shown: !whole.hide.includes(id) }));
}
// Opens on (plan-project-dashboard.md, "What a project opens with"): what entering the space opens on. `rows` is layoutRows();
// `value` the space's own choice (a workspace's id, 'dashboard', or null for the template's).
// The choices, [[value, label]]: the template's, the Dashboard, then each workspace in the bar in its order; a chosen one that is
// not in the bar stays listed, so the field always says what is stored.
export function opensOnChoices(rows = [], value = null) {
  const shown = rows.filter((r) => r.shown).map((r) => [r.id, r.name]);
  const known = !value || value === 'dashboard' || shown.some(([id]) => id === value);
  return [['', CALL_SAME], ['dashboard', 'Dashboard'], ...shown, ...(known ? [] : [[value, rows.find((r) => r.id === value)?.name || 'A workspace that is gone']])];
}
// The template's own choice (`opensOn` as the template holds it: absent, 'dashboard', an id, or { shared: <name> }) as the name a
// person reads here: the Dashboard when it names none, or one that is not in this space's bar.
export function templateOpensOn(opensOn, rows = []) {
  const shared = opensOn && typeof opensOn === 'object' ? String(opensOn.shared || '').toLowerCase() : null;
  const row = rows.find((r) => r.shown && (shared !== null ? r.kind === 'shared' && r.name.toLowerCase() === shared : r.id === opensOn));
  return row ? row.name : 'Dashboard';
}
// The line under the field: what the template says while the space follows it (`template`: its name, '' while not known), or that
// the workspace chosen is not in the bar.
export function opensOnNote(rows = [], value = null, template = '') {
  if (!value) return template ? `Now: ${template}.` : '';
  return value === 'dashboard' || rows.some((r) => r.shown && r.id === value) ? '' : "That workspace isn't in the bar, so it opens on the Dashboard.";
}
// Pin (show in the bar for everyone) or unpin one workspace (decision 11: the pin is the one control, it writes `tabs.hide`);
// an id that is not a workspace's is no change.
export function withLayoutShown(draft = {}, id, on) {
  if (!tabId(id)) return draft;
  const whole = tabsWhole(draft.tabs);
  const hide = on ? whole.hide.filter((h) => h !== id) : [...whole.hide.filter((h) => h !== id), id];
  return { ...draft, tabs: tabsWhole({ order: whole.order, hide }) };
}
// Move one workspace up (`by` -1) or down (+1) past its neighbour among the ones this space can show (`available`, ids);
// ids it cannot show keep their places. At the end of the list, or an unknown id, no change.
export function withLayoutMoved(draft = {}, id, by, available = null) {
  const whole = tabsWhole(draft.tabs);
  // A workspace the space can show that the owner's order leaves out follows it.
  const all = [...whole.order, ...(available || []).filter((x) => !whole.order.includes(x))];
  const here = all.filter((x) => !available || available.includes(x));
  const at = here.indexOf(id);
  const to = at + (by < 0 ? -1 : 1);
  if (at < 0 || to < 0 || to >= here.length) return draft;
  const order = [...all];
  const a = order.indexOf(here[at]);
  const b = order.indexOf(here[to]);
  [order[a], order[b]] = [order[b], order[a]];
  return { ...draft, tabs: { order, hide: whole.hide } };
}
// "<name> moved to position N." for the live region: N counts the workspaces this space can show, from 1.
export function movedWords(draft = {}, id, name, available = null) {
  const order = tabsWhole(draft.tabs).order;
  const at = [...order, ...(available || []).filter((x) => !order.includes(x))].filter((x) => !available || available.includes(x)).indexOf(id);
  return at < 0 ? '' : `${name} moved to position ${at + 1}.`;
}
// The PATCH body for what changed between `before` (the space as it was) and `after` (the panel's draft), each
// { name, description, profile, link, linkIcon, publishCalendar, members, levels, joinAs, allowGuests, phases, tabs,
// aiOff, budget }; a field left out of `after` is unchanged. The budget goes as null (none) or { amount, currency? }. The phase dates go whole, when any phase's start or end changed
// (the order of the keys is no change). A name is trimmed, and an empty one is no change. The
// members are a set (their order is no change). {} when nothing changed.
const sameAiSees = (a, b) => (a ? (b ? sameSees(a, b) : false) : !b);
// `phaseIds`, when given, are the phases the panel shows: the dates go only for those. A date the space holds for a phase its set
// no longer has is neither sent nor a change, so a save never carries it and the server keeps it (plan-space-phases.md, "Ids").
// `phaseSet` goes whole, or as null when it is the template's (`templateSet`; setToSend in phase-set.js). Phases that were hidden
// and stay hidden can't be changed, so then neither the set nor the dates go.
const datesFor = (dates, ids) => {
  const all = datesCopy(dates);
  return Array.isArray(ids) ? Object.fromEntries(Object.entries(all).filter(([id]) => ids.includes(id))) : all;
};
const noteText = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
export function setupPatch(before = {}, after = {}, { phaseIds = null, templateSet = null } = {}) {
  const patch = {};
  const name = typeof after.name === 'string' ? after.name.trim() : '';
  if (name && name !== (before.name || '')) patch.name = name;
  if (typeof after.description === 'string' && text(after.description) !== text(before.description)) patch.description = text(after.description);
  // The space's welcome note goes as its text; '' removes it. Line ends are compared as the server stores them.
  if (typeof after.welcomeNote === 'string' && noteText(after.welcomeNote) !== noteText(before.welcomeNote)) patch.welcomeNote = noteText(after.welcomeNote);
  // How often the note shows, and every how many visits. The count goes only when it changed; text that is not a whole
  // number goes as it is, so the server says why it is refused.
  if (typeof after.welcomeShow === 'string' && after.welcomeShow !== (before.welcomeShow || 'once')) patch.welcomeShow = after.welcomeShow;
  if (after.welcomeEvery !== undefined && String(after.welcomeEvery).trim() !== String(before.welcomeEvery ?? 5)) {
    const every = String(after.welcomeEvery).trim();
    patch.welcomeEvery = /^\d{1,6}$/.test(every) ? Number(every) : every;
  }
  if (after.template && after.template !== before.template) patch.template = after.template; // a space always has one: there is no clearing
  // What entering the space opens on: a workspace's id, 'dashboard', or null for the template's (sent only as a change).
  if (after.opensOn !== undefined && after.opensOn !== (before.opensOn || null)) patch.opensOn = after.opensOn;
  if (after.profile !== undefined && after.profile !== (before.profile || 'participants')) patch.profile = after.profile;
  if (typeof after.link === 'string' && text(after.link) !== text(before.link)) patch.link = text(after.link);
  if (typeof after.linkIcon === 'string' && after.linkIcon && after.linkIcon !== before.linkIcon) patch.linkIcon = after.linkIcon;
  // The colour, '#rrggbb', when it is not the one shown now; null means "use the default" and is sent whenever it was asked for
  // (the space's stored colour is not told apart from its default, so a stored one can always be cleared).
  if (after.tone === null) patch.tone = null;
  else if (isSpaceTone(after.tone) && after.tone !== before.tone) patch.tone = after.tone;
  if (typeof after.publishCalendar === 'boolean' && after.publishCalendar !== (before.publishCalendar !== false)) patch.publishCalendar = after.publishCalendar;
  if (Array.isArray(after.members) && !sameSet(after.members, Array.isArray(before.members) ? before.members : [])) patch.members = [...after.members];
  // The people this adds come in at the role shown beside them; named even as a member, so what the page shows is what they get.
  if (patch.members && after.levels) {
    const had = new Set(before.members || []);
    const levels = Object.fromEntries(patch.members.filter((k) => !had.has(k) && after.levels[k]).map((k) => [k, after.levels[k]]));
    if (Object.keys(levels).length) patch.levels = levels;
  }
  if (typeof after.joinAs === 'string' && after.joinAs !== (before.joinAs || 'member')) patch.joinAs = after.joinAs;
  if (typeof after.entry === 'string' && after.entry !== (before.entry || 'invited')) patch.entry = after.entry;
  if (typeof after.closed === 'boolean' && after.closed !== (before.closed === true)) patch.closed = after.closed;
  if (typeof after.requestAccess === 'boolean' && after.requestAccess !== (before.requestAccess === true)) patch.requestAccess = after.requestAccess;
  if (typeof after.allowGuests === 'boolean' && after.allowGuests !== (before.allowGuests !== false)) patch.allowGuests = after.allowGuests;
  if (typeof after.guestsSeeHidden === 'boolean' && after.guestsSeeHidden !== (before.guestsSeeHidden === true)) patch.guestsSeeHidden = after.guestsSeeHidden;
  if (typeof after.phasesOff === 'boolean' && after.phasesOff !== (before.phasesOff === true)) patch.phasesOff = after.phasesOff;
  const stayHidden = before.phasesOff === true && after.phasesOff === true;
  const set = stayHidden ? undefined : setToSend(before.phaseSet, after.phaseSet, templateSet);
  if (set !== undefined) patch.phaseSet = set;
  if (!stayHidden && after.phases && typeof after.phases === 'object' && !sameDates(datesFor(after.phases, phaseIds), datesFor(before.phases, phaseIds))) patch.phases = datesFor(after.phases, phaseIds);
  if (typeof after.agentsOff === 'boolean' && after.agentsOff !== (before.agentsOff === true)) patch.agentsOff = after.agentsOff;
  if (typeof after.aiOff === 'boolean' && after.aiOff !== (before.aiOff === true)) patch.aiOff = after.aiOff;
  // What AI may see: null follows the environment's choice; else the space's own, whole.
  if (after.aiSees !== undefined && !sameAiSees(after.aiSees, before.aiSees)) patch.aiSees = after.aiSees ? fullSees(after.aiSees) : null;
  if (after.budget !== undefined && !sameBudget(after.budget, before.budget)) patch.budget = budgetSent(after.budget);
  // The owner's tabs go whole ({ order, hide }) and only when the order or the hidden set changed.
  if (after.tabs !== undefined && !sameTabs(after.tabs, before.tabs)) patch.tabs = tabsWhole(after.tabs);
  return patch;
}

// The roles to change for people who were in the space and stay: [{ key, level }], each its own request (PATCH
// /api/users/:key/spaces/:spaceId). Someone this save adds has theirs in the space's PATCH (setupPatch, `levels`).
export function levelChanges(before = {}, after = {}) {
  const was = before.levels || {};
  const now = after.levels || {};
  const stays = new Set(after.members || []);
  return (before.members || []).filter((k) => stays.has(k) && now[k] && now[k] !== was[k]).map((k) => ({ key: k, level: now[k] }));
}

// The sections with unsaved changes: the PATCH's fields, the picture when one was chosen or removed, and the places of the
// modules (`modules`, their ids) whose settings, own settings of the person or Fixed Workspace switches changed. `homes` is
// tabOfField's.
export function dirtyTabs(patch = {}, { image = false, modules = [], tabs: have = null, homes = {} } = {}) {
  const tabs = new Set(Object.keys(patch).map((f) => (FIELD_TAB[f] ? tabOfField(f, have, homes) : null)).filter(Boolean));
  if (image) tabs.add('details');
  for (const id of modules || []) tabs.add(moduleTab(id));
  return tabs;
}

// Which field of a refused PATCH the server's sentence is about (store.updateSpace's sentences), else its first.
const PROBLEM_FIELDS = [
  [/^Phase \d|set of phases|phase id|main one|earlier phase|are measured by/i, 'phaseSet'],
  [/how many visits/i, 'welcomeEvery'],
  [/welcome note shows/i, 'welcomeShow'],
  [/welcome note/i, 'welcomeNote'],
  [/template/i, 'template'],
  [/or the Dashboard/i, 'opensOn'],
  [/budget|currenc/i, 'budget'], [/may see/i, 'aiSees'], [/\bAI\b/, 'aiOff'], [/agents/i, 'agentsOff'], [/icon/i, 'linkIcon'], [/colou?r/i, 'tone'], [/publish/i, 'publishCalendar'], [/link/i, 'link'], [/joinAs/, 'joinAs'], [/\blevels?\b/i, 'levels'], [/member/i, 'members'], [/guest/i, 'allowGuests'],
  [/tabs|order|hide|always shown|listed twice|each layout once|at least one workspace|in the list|old workspace/i, 'tabs'], [/profile/i, 'profile'], [/phase|date|\b(starts?|ends?)\b/i, 'phases'], [/phase|date|\b(starts?|ends?)\b/i, 'phaseSet'],
];
export function problemField(patch = {}, problem = '') {
  const keys = Object.keys(patch);
  for (const [re, field] of PROBLEM_FIELDS) if (keys.includes(field) && re.test(problem)) return field;
  return keys[0] || null;
}

// The line a person reads after Save: what was saved, in words, and what to do next. `saved` is the fields that went
// through (the PATCH's keys, 'image' or 'imageRemoved', and `module:<id>` for a module's settings); `failed` a field
// that did not with the server's sentence. `words` names a field in this environment's words: the panel always gives
// the members ("the players") and the guest link switch, which are role words, and each module's settings by its name.
const FIELD_WORDS = {
  name: 'the name', description: 'the description', welcomeNote: 'the welcome note', welcomeShow: 'how often the welcome note shows', welcomeEvery: 'how often the welcome note shows', template: 'the template', opensOn: 'what it opens on', profile: 'the faces in the call', link: 'the launch link', linkIcon: 'the link icon', tone: 'the colour',
  publishCalendar: 'the published calendar', phases: 'the phase dates', phaseSet: 'the phases', phasesOff: 'whether phases show', aiOff: 'Use AI', agentsOff: 'Let agents work here', aiSees: 'What AI may see',
  levels: 'the roles', joinAs: 'what new people join as', tabs: 'the tabs in the bar', call: 'the call settings', image: 'the picture', imageRemoved: 'the picture', budget: 'the budget',
};
export function setupSaidWords({ saved = [], failed = null, problem = '' } = {}, { setUp = CONFIGURATION_LABEL, words = {} } = {}) {
  const wordOf = (f) => words[f] || FIELD_WORDS[f] || f;
  const names = [...new Set(saved.map(wordOf))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
  if (failed) {
    const what = wordOf(failed);
    const why = problem ? ` ${problem[0].toUpperCase()}${problem.slice(1).replace(/\.?$/, '.')}` : '';
    const many = ['members', 'levels', 'phases', 'phaseSet', 'call'].includes(failed) || /^(module|person):/.test(String(failed)); // "the players", "the Maps settings"
    return `${what[0].toUpperCase()}${what.slice(1)} ${many ? 'were' : 'was'} not saved.${why}${names.length ? ` ${list[0].toUpperCase()}${list.slice(1)} ${names.length > 1 ? 'were' : 'was'} saved.` : ''}${/open Configuration again/i.test(problem) ? '' : ' Change it and press Save again, or Cancel.'}`; // a refusal that says what to do ends there: Save again would be refused the same
  }
  if (!names.length) return `Nothing changed. Press ${setUp} to change something.`;
  return `Saved ${list}. Everyone sees it now; press ${setUp} to change more.`;
}

// The space as the panel's `before`: each field as the server means it (no link is '', the calendar and guests are
// on unless false).
function beforeOf(space = {}) {
  return {
    name: space.name || '',
    description: typeof space.description === 'string' ? space.description : '',
    welcomeNote: space.welcomeNote && typeof space.welcomeNote.text === 'string' ? space.welcomeNote.text : '', // the note's text; '' is none
    welcomeShow: ['off', 'always', 'every'].includes(space.welcomeShow) ? space.welcomeShow : 'once', // how often the note shows
    welcomeEvery: Number.isInteger(space.welcomeEvery) ? space.welcomeEvery : 5, // for 'every': every how many visits
    template: typeof space.template === 'string' ? space.template : NONE, // the space's own template; '' when it reads none
    opensOn: typeof space.opensOn === 'string' && space.opensOn ? space.opensOn : null, // null: the template's
    // 'roleplaying' is the older name of the participants' pictures (server/store.js), so it reads as that here.
    profile: space.profile === 'characters' ? 'characters' : 'participants',
    link: typeof space.link === 'string' ? space.link : '',
    linkIcon: typeof space.linkIcon === 'string' ? space.linkIcon : '',
    tone: isSpaceTone(space.tone) ? space.tone : '', // the colour shown: the one chosen, else the server's default for the space
    publishCalendar: space.publishCalendar !== false,
    members: Array.isArray(space.members) ? [...space.members] : [],
    joinAs: space.joinAs === 'visitor' ? 'visitor' : 'member', // the role people who join by themselves get
    allowGuests: space.allowGuests !== false,
    entry: space.entry === 'accounts' || space.entry === 'guests' ? space.entry : 'invited',
    requestAccess: space.requestAccess === true,
    closed: space.closed === true,
    guestsSeeHidden: space.guestsSeeHidden === true,
    tabs: tabsWhole(space.tabs),
    phases: datesCopy(space.phases),
    aiOff: space.aiOff === true,
    agentsOff: space.agentsOff === true,
    aiSees: space.aiSees && typeof space.aiSees === 'object' ? fullSees(space.aiSees) : null,
    budget: budgetText(space.budget),
    call: callOf(space.call), // the space's own; null for a key means the template's
  };
}
const copyOf = (b) => ({ ...b, tabs: tabsWhole(b.tabs), members: [...b.members], phases: datesCopy(b.phases), phaseSet: b.phaseSet ? copySet(b.phaseSet) : null, budget: { ...b.budget }, call: { ...b.call }, aiSees: b.aiSees ? { ...b.aiSees, modules: Array.isArray(b.aiSees.modules) ? [...b.aiSees.modules] : b.aiSees.modules } : null });
// After a step of the save went through: each field it sent is now what the server answered, in both `before` and the
// draft, so a value the server normalized (a link stored as https://example.com/ for https://example.com) is no
// change and leaves no dot. The fields it did not send stay as they were. Answers { before, draft }, new objects.
export function takeSaved(before = {}, draft = {}, fields = [], answer = {}) {
  const fresh = beforeOf(answer);
  const nextBefore = { ...before };
  const nextDraft = { ...draft };
  for (const k of fields) {
    if (!(k in fresh)) continue;
    const v = fresh[k];
    nextBefore[k] = v;
    nextDraft[k] = Array.isArray(v) ? [...v] : k === 'tabs' ? tabsWhole(v) : k === 'phases' ? datesCopy(v) : k === 'budget' || k === 'call' ? { ...v } : v;
  }
  return { before: nextBefore, draft: nextDraft };
}
// What Reset tabs to the template asks, and says when done (pure, for check-nav): exactly what changes and what stays. `unsaved`: the
// rows above the button have changes not saved, which the reset drops.
const RESET_DONE = 'Tabs reset to the template.';
export const resetTabsWords = (space = 'space', unsaved = false) => `This adds the template's workspaces this ${space} doesn't have, and sets the ones with the same name to the template's. Then the tabs take the template's order. Workspaces the template doesn't name are kept, moved to the end and hidden; you can show them again. Nothing is deleted, and nothing else in this ${space} changes.${unsaved ? "\n\nChanges you haven't saved in the tabs above are dropped." : ''}`;
export function resetTabsDone(answer = {}) {
  const names = (Array.isArray(answer.hidden) ? answer.hidden : []).filter((x) => typeof x === 'string' && x);
  return names.length ? `${RESET_DONE} Hidden because the template doesn't name them: ${names.join(', ')}.` : RESET_DONE;
}
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- the panel ----------------------------------------------------------------------------------------------------

// `deps`: { openMenu, api, word, verb, icons, switchListHtml, wireSwitchList, escapeHtml, doc,
// renderModuleSettings, onLayouts }: `onLayouts(spaceId)` is told after Copy one of mine made a layout for everyone. Returns { open(opts), close(), done(), cancel(), isOpen(), select(tab), el }. `open({ space,
// owner, moderator, rule, today, tab, onDone, onSaved, onDeleted, onLinks, onTab, onLeave, nameInput })`:
// `space` the space's record, `rule` the Phases object (public/phases.js),
// `today` a day (YYYY-MM-DD), `tab` the address fragment asking for a tab, `nameInput` the bar's input (kept in step
// with the Name), `onDone(space, said, saved)` is told once the whole save went through, `onSaved(space, saved)` after
// a part of it did and a later request was refused, `onDeleted(space)` after Delete, `onLinks(space)` after an invite
// or guest link action, `onTab(id)` as the tab changes, `onLeave()` when the mode ends either way.
export function createSpaceSetup(deps) {
  const { api, word, envWord = word, switchListHtml, wireSwitchList, escapeHtml, iconClasses, openMenu: openHostMenu } = deps; // openMenu (host-menu.js) comes from the page
  const doc = deps.doc || document;
  const el = doc.createElement('aside');
  el.id = 'space-setup';
  el.className = 'space-setup action-surface';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'space-setup-title');
  el.hidden = true;
  let state = null; // while open: { space, tabs, tab, draft, before, options, layouts, opts, image, links, users, saving, bar, place }

  const esc = (s) => escapeHtml(String(s ?? ''));
  const spaceWord = () => word('space');
  const membersWord = (cap = false) => word('member', { many: true, cap });
  // Every account, which a template may call something else than a member of this space (Travel: "members", and "planners" in a trip).
  const accountsWord = (cap = false) => envWord('member', { many: true, cap });
  const modulesWord = (cap = false) => word('module', { many: true, cap });
  // A switch row (the form standard's .sdk-choice-row): the switch on the left (drawn first by system.css), its words, an optional helper under them.
  const switchRow = (id, label, hint = '') => `<label class="sdk-choice-row"><span class="sdk-choice-text"><span class="sdk-choice-label">${label}</span>${hint ? `<span class="sdk-choice-desc">${hint}</span>` : ''}</span><input type="checkbox" class="sdk-switch" role="switch" id="${id}"></label>`;
  const tabLabel = (id) => tabLabelOf(id);
  // A group of a section (the form standard's .sdk-section): its title, then its fields. `id` is its data-section, what the
  // panel shows and hides by.
  const groupHtml = (id, title, inner, { hidden = false, titleId = '' } = {}) => `<fieldset class="sdk-section" data-section="${id}"${hidden ? ' hidden' : ''}><legend class="sdk-section-title"${titleId ? ` id="${titleId}"` : ''}>${title}</legend>${inner}</fieldset>`;
  // A helper line (.sdk-hint): one sentence of at most 60 characters (tools/check-forms.mjs); longer help goes in moreHtml.
  const hintHtml = (words, id = '', { hidden = false } = {}) => `<span class="sdk-hint"${id ? ` id="${id}"` : ''}${hidden ? ' hidden' : ''}>${words}</span>`;

  // Colour (plan-left-nav-cards.md, "Configuration's colour choice"): the full shared colour picker, a preview of how the cards look, and a way back to the default. An owner's on Basics, a moderator's on Layout (they have no Basics).
  const colourGroupHtml = () => groupHtml('colour', 'Colour', `
        <div class="sdk-field" role="group" aria-labelledby="setup-tone-label"><span class="sdk-label visually-hidden" id="setup-tone-label">Colour</span>
          <div class="setup-tone">
            <div class="setup-tone-pick">
              <span class="setup-tone-field"><input type="text" id="setup-tone" tabindex="-1" aria-hidden="true"></span>
              <button type="button" class="btn btn-small" id="setup-tone-default">Use the default</button>
            </div>
            <div class="setup-tone-preview" id="setup-tone-preview" inert aria-hidden="true"></div>
          </div>
          ${hintHtml(`The ${esc(spaceWord())}'s colour in the left column.`)}
        </div>`);

  // Basics: About (picture, name, description and the template, an owner's, shown once the choices are in), Welcome note and Launch link.
  function detailsTabHtml() {
    const { space } = state;
    const parts = [];
    parts.push(groupHtml('about', 'About', `
        <div class="sdk-field" role="group" aria-labelledby="setup-picture-label"><span class="sdk-label" id="setup-picture-label">Picture</span>
          <div class="setup-picture">
            <img id="setup-picture-img" alt="" hidden>
            <span class="setup-picture-none" id="setup-picture-none">No picture</span>
            <span class="setup-picture-buttons">
              <label class="btn btn-small setup-picture-pick"><input type="file" id="setup-picture-file" accept="image/png,image/jpeg,image/gif,image/webp" class="visually-hidden"><i class="fa-solid fa-image fa-fw" aria-hidden="true"></i> Choose a picture</label>
              <button type="button" class="btn btn-small" id="setup-picture-remove" hidden><i class="fa-solid fa-xmark fa-fw" aria-hidden="true"></i> Remove</button>
            </span>
          </div>
        </div>
        <label class="sdk-field"><span class="sdk-label">Name</span><input type="text" id="setup-name" maxlength="40" autocomplete="off"></label>
        <label class="sdk-field"><span class="sdk-label">Description <span class="sdk-optional">(optional)</span></span><textarea id="setup-description" rows="3" maxlength="300"></textarea></label>
        <label class="sdk-field" data-section="template" hidden><span class="sdk-label">Template</span><select id="setup-template"></select>${hintHtml('', 'setup-template-about')}</label>
        ${!state.owner ? '' : `<div class="sdk-field" data-section="opens-on" hidden><label class="sdk-label" for="setup-opens-on">Opens on</label><select id="setup-opens-on" aria-describedby="setup-opens-on-hint setup-opens-on-now"></select>
          ${hintHtml('What people see first when they enter.', 'setup-opens-on-hint')}
          ${hintHtml('', 'setup-opens-on-now', { hidden: true })}
          ${moreHtml(`<p>A link to something in this ${esc(spaceWord())} still goes straight to it. Someone who can't open the workspace gets the Dashboard.</p><p>People who remember their last tab go back to that instead.</p>`)}</div>`}`));
    parts.push(groupHtml('welcome', 'Welcome note', `
      <div class="sdk-field sdk-field-wide" id="setup-welcome-field">
        <div class="sdk-field-head"><label class="sdk-label" for="setup-welcome">Note <span class="sdk-optional">(optional)</span></label></div>
        <textarea id="setup-welcome" rows="6" aria-describedby="setup-welcome-count" placeholder="A few lines for people when they come in"></textarea>
        ${hintHtml('', 'setup-welcome-count')}
        ${moreHtml(`<p>Shown when someone enters this ${esc(spaceWord())}, as How often says. Leave it empty for no note.</p><p>Plain text, with <code>**bold**</code>, <code>*italic*</code>, lines that start with <code>- </code> for a list, and <code>[words](https://address)</code> for a link. Anything else is saved as plain text.</p>`)}
      </div>
      <div class="sdk-field" role="group" aria-labelledby="setup-welcome-how-label"><span class="sdk-label" id="setup-welcome-how-label">How often</span>
        <div class="setup-how">
          ${segmentedHtml({ id: 'setup-welcome-how', labelledBy: 'setup-welcome-how-label', choices: WELCOME_HOW })}
          <span class="setup-how-every"><input type="number" class="setup-welcome-every" id="setup-welcome-every" min="2" max="99" step="1" inputmode="numeric" autocomplete="off" aria-label="Every how many visits"><span class="sdk-unit">visits</span></span>
        </div>
        ${moreHtml('<p>Off keeps the note but never shows it.</p><p>Once shows it the first time each person enters, and again to anyone who read it when you change the text.</p><p>Every N visits shows it on the first visit, then on every Nth one after, from 2 to 99.</p>', { id: 'setup-welcome-how-more' })}
      </div>`));
    if (state.owner) parts.push(colourGroupHtml());
    const enter = typeof deps.verb === 'function' ? deps.verb('enter') : 'Enter';
    const icons = (typeof deps.icons === 'function' ? deps.icons() : []).length > 0;
    parts.push(groupHtml('link', 'Launch link', `
        <label class="sdk-field"><span class="sdk-label">Address <span class="sdk-optional">(optional)</span></span><input type="url" id="setup-link" maxlength="500" placeholder="https://your-game-or-site.example" autocomplete="off" inputmode="url">${hintHtml(`A button by ${esc(enter)} and in the call opens it.`)}</label>
        ${icons ? '<div class="sdk-field" role="group" aria-labelledby="setup-link-icon-heading"><span class="sdk-label" id="setup-link-icon-heading">Icon</span><div id="setup-link-icon"></div></div>' : ''}`));
    return parts.join('');
  }

  // The budget (#216): an amount and its currency, a draft saved with Save, in the place of the module that reads it (Budget;
  // decision 2). Drawn for every space, parked until a module here reads it or one is set (budgetWanted;
  // paintBudgetSection), which is known only once the person's own record, the module list and the facts have come; then it
  // moves into that module's place, so nothing typed is lost. An owner, the admin and a moderator of the space have it.
  function budgetSectionHtml() {
    return `<div class="setup-module-field" data-section="budget" hidden>
        <div class="sdk-field" role="group" aria-labelledby="setup-budget-heading"><span class="sdk-label" id="setup-budget-heading">Target <span class="sdk-optional">(optional)</span></span>
          <div class="setup-budget">
            <label class="setup-budget-amount"><span class="visually-hidden">Amount</span><input type="number" id="setup-budget-amount" min="0" step="any" inputmode="decimal" placeholder="No budget" autocomplete="off"></label>
            <label class="setup-budget-currency"><span class="visually-hidden">Currency</span><select id="setup-budget-currency"></select></label>
          </div>
          ${hintHtml('Leave it empty for no budget.', 'setup-budget-hint')}
          ${moreHtml('<p id="setup-budget-more"></p>', { id: 'setup-budget-more-box' })}
        </div></div>`;
  }

  // The call (plan-templates-redesign.md, step 4; plan-workspaces.md, decision 38), in Conference's place (decision 2): Join
  // on entry, Position and Layout, each the template's until set, for every space but an aside, shown once the
  // stored values are in (hidden until then, so nothing typed is lost) and saved with Save as its own request (a person's own
  // Position and Layout, picked in the call, win over these: Call shows them); then, an owner's, Faces in the call.
  function callSectionHtml() {
    const options = (list) => `<option value="">${esc(CALL_SAME)}</option>${list.map(([v, label]) => `<option value="${v}">${esc(label)}</option>`).join('')}`;
    const field = (id, label, list) => `<label class="sdk-field"><span class="sdk-label">${esc(label)}</span><select id="${id}">${list}</select>${hintHtml('', `${id}-now`)}</label>`;
    return groupHtml('call', 'How the call opens', `
        ${field('setup-call-join', 'Join on entry', `<option value="">${esc(CALL_SAME)}</option><option value="true">Join the call on entry</option><option value="false">Do not join on entry</option>`)}
        ${field('setup-call-position', 'Position', options(CALL_POSITION_CHOICES))}
        ${field('setup-call-layout', 'Layout', options(CALL_LAYOUT_CHOICES))}
        ${moreHtml('<p>Joining on entry starts with the microphone and camera off.</p><p>A person\'s own position and layout win once they pick them.</p>')}`, { hidden: true, titleId: 'setup-call-heading' });
  }
  function facesHtml() {
    return groupHtml('faces', 'Faces in the call', `<label class="sdk-field"><span class="sdk-label">Tiles show</span><select id="setup-profile">
          <option value="participants">People's own pictures</option>
          <option value="characters">Their character pictures</option>
        </select>${hintHtml('What a tile shows while its camera is off.')}</label>`);
  }
  const callAsked = () => !state.space.isAside;
  const callWord = (list, v) => (list.find(([x]) => x === v) || [, ''])[1];
  function paintCall() {
    const section = q('[data-section="call"]');
    if (!section) return;
    if (state.callIn) section.hidden = false;
    const draft = state.draft.call;
    q('#setup-call-join').value = draft.joinOnEntry === null ? '' : String(draft.joinOnEntry);
    q('#setup-call-position').value = draft.position || '';
    q('#setup-call-layout').value = draft.layout || '';
    // What the call does now, from the server's own reading (the template's value where this space holds none).
    const now = state.lookCall || {};
    const say = (id, own, text) => { const n = q(`#${id}-now`); if (n) { n.textContent = own === null && text ? `Now: ${text}.` : ''; n.hidden = !n.textContent; } };
    say('setup-call-join', draft.joinOnEntry, typeof now.joinOnEntry === 'boolean' ? (now.joinOnEntry ? 'joins on entry' : 'does not join on entry') : '');
    say('setup-call-position', draft.position, callWord(CALL_POSITION_CHOICES, now.position));
    say('setup-call-layout', draft.layout, callWord(CALL_LAYOUT_CHOICES, now.layout));
  }
  function wireCall() {
    const set = (id, key, parse) => q(`#${id}`)?.addEventListener('change', (event) => { state.draft.call[key] = parse(event.target.value); refresh(); });
    set('setup-call-join', 'joinOnEntry', (v) => (v === 'true' ? true : v === 'false' ? false : null));
    set('setup-call-position', 'position', (v) => v || null);
    set('setup-call-layout', 'layout', (v) => v || null);
  }
  // The call's own body now, or {} (nothing changed, or the section is not here for this space).
  const callPatchNow = () => (state && callAsked() && state.callIn ? callPatch(state.before, state.draft) : {});

  // Agents in this space (plan-agent-owners.md, step 6): Let agents work here (stored as agentsOff, shown inverted; saved with Save)
  // and, for an owner, the ordinary agents that work here, each with Take off (at once). Hidden until agents are known to be on here.
  const agentsGroupHtml = () => groupHtml('agents', `Agents in this ${esc(spaceWord())}`, `${switchRow('setup-agents-on', 'Let agents work here', "Off stops every agent here; they keep their places.")}
        <div id="setup-agents"></div><p class="setup-links-status" id="setup-agents-status" role="status" aria-live="polite"></p>
        ${hintHtml('People add their own agents, from their Profile.')}`, { hidden: true });

  // People: who is in the space and their role, Agents in this space, Who can enter, Waiting to come in (an owner's), what guests see, and the links (actions, at once).
  function membersTabHtml() {
    const { space } = state;
    const guests = word('guest', { many: true, cap: true });
    const guestsMany = word('guest', { many: true });
    const parts = [];
    parts.push(groupHtml('members', `In this ${esc(spaceWord())}`, '<div class="setup-members" id="setup-members" role="group" aria-labelledby="setup-members-heading"></div>', { titleId: 'setup-members-heading' }));
    parts.push(agentsGroupHtml());
    if (state.owner) {
      parts.push(groupHtml('entry', 'Who can enter', `<div class="setup-switches" id="setup-entry" role="group" aria-labelledby="setup-entry-heading">
          ${switchRow('setup-open', '<span id="setup-open-label"></span>')}
          ${switchRow('setup-entry-accounts', `All <span id="setup-environment-name"></span> ${esc(accountsWord())}`)}
          ${switchRow('setup-allow-guests', esc(`Invited ${guestsMany}`))}
          ${switchRow('setup-entry-guests', esc(`${word('guest', { many: true, cap: true })} from the sign-in page`))}
        </div>
        ${hintHtml(`Closed: only ${esc(word('owner', { many: true }))}, ${esc(word('moderator', { many: true }))} and the ${esc(word('admin'))} can enter.`, 'setup-closed-note', { hidden: true })}
        ${hintHtml(`The host has ${esc(word('guest'))} sign-in off, so this does nothing yet.`, 'setup-door-note', { hidden: true })}
        <div class="sdk-field sdk-field-wide setup-join-as" id="setup-join-as-field" role="group" aria-labelledby="setup-join-as-label" hidden>
          <span class="sdk-label" id="setup-join-as-label">New people join as</span>
          ${segmentedHtml({ id: 'setup-join-as', labelledBy: 'setup-join-as-label', choices: levelChoices(word, JOIN_LEVELS) })}
          ${hintHtml('For people who join by themselves.')}${hintHtml('Approving a request starts here too.')}
        </div>
        ${moreHtml(`<p>People in the ${esc(spaceWord())} come in. All ${esc(accountsWord())} see it on Home and can join it.</p><p>Invited ${esc(guestsMany)} come in with a ${esc(word('guest'))} link. ${esc(word('guest', { many: true, cap: true }))} from the sign-in page come in with just a name.</p><p>Closing it for set up keeps what the other switches say.</p>`, { id: 'setup-entry-more' })}
        ${switchRow('setup-request-access', 'People can ask to come in', 'They see the name, picture and description, and can ask.')}`, { titleId: 'setup-entry-heading' }));
      parts.push(groupHtml('waiting', 'Waiting to come in', '<div id="setup-waiting"></div><p class="setup-links-status" id="setup-waiting-status" role="status" aria-live="polite"></p>'));
    }
    parts.push(groupHtml('guests', esc(guests), switchRow('setup-guests-see-hidden', `${esc(guests)} can see costs and private details`)));
    parts.push(groupHtml('links', 'Links', `
        <div class="sdk-field" role="group" aria-labelledby="setup-invite-heading"><span class="sdk-label" id="setup-invite-heading">Invite to sign up</span>
          <div class="setup-link-row">
            <button type="button" class="btn btn-small" id="setup-make-invite"><i class="fa-solid fa-envelope fa-fw" aria-hidden="true"></i> <span id="setup-make-invite-label">Generate invite link</span></button>
          </div>
          <div class="setup-link-row" id="setup-invite-row" hidden>
            <code class="key link" id="setup-invite-link"></code>
            <button type="button" class="btn btn-small" id="setup-invite-copy">Copy</button>
          </div>
          ${hintHtml(`Signs someone up into this ${esc(spaceWord())}, once, within 7 days.`)}
        </div>
        <div class="sdk-field" role="group" aria-labelledby="setup-guest-link-heading"><span class="sdk-label" id="setup-guest-link-heading">${esc(word('guest', { cap: true }))} link</span>
          <div class="setup-link-row">
            <code class="key link" id="setup-guest-link-value">off</code>
            <button type="button" class="btn btn-small" id="setup-guest-link-on">Turn on</button>
            <button type="button" class="btn btn-small" id="setup-guest-link-copy" hidden>Copy</button>
            <button type="button" class="btn btn-small" id="setup-guest-link-new" hidden>New link</button>
            <button type="button" class="btn btn-small btn-danger" id="setup-guest-link-off" hidden>Turn off</button>
          </div>
          ${hintHtml('', 'setup-guest-link-note')}
          ${hintHtml('Anyone with it can come in with just a name.')}
        </div>
        <p class="setup-links-status" id="setup-links-status" role="status" aria-live="polite"></p>`));
    return parts.join('');
  }

  // Phases (plan-setup-panel.md, step 4; plan-space-phases.md, step 4): Show phases first, then whose phases these are, then the
  // space's set in the shared editor (phase-set.js), each row with the phase sheet's dates under it: a start and an end (native date
  // inputs) and its length, or "Not scheduled" with Add dates. Every edit of a date goes through the rule (public/phases.js:
  // setPhaseDate, addDatesFor, skipPhase, as the sheet does), so the timeline has no gap and a refusal is one sentence by its row.
  // With no dates at all, one first step, "Start the first phase on". All of it is a draft: it goes in Save's PATCH. With phases
  // hidden only the switch and its line show. Drawn once the server has said the set (takePhaseSetup).
  function phasesTabHtml() {
    return `${groupHtml('phases-show', 'In use', `
        <label class="sdk-choice-row"><span class="sdk-choice-text"><span class="sdk-choice-label">Show phases</span></span><input type="checkbox" class="sdk-switch" role="switch" id="setup-phases-show" aria-describedby="setup-phases-show-line" disabled></label>
        <p class="setup-phases-line" id="setup-phases-show-line">Off, nobody sees phases in this ${esc(spaceWord())}. They are kept for when you turn them on.</p>
        <p class="setup-phases-line" id="setup-phases-loading" role="status">Loading the phases…</p>
        <div class="setup-phases-whose" id="setup-phases-whose" hidden><p class="setup-phases-line" id="setup-phases-source"></p><button type="button" class="btn btn-small" id="setup-phases-template" hidden>Use the template's phases</button></div>`)}
      ${groupHtml('phases', 'Phases', `
        <p class="setup-phases-now" id="setup-phases-now"></p>
        ${hintHtml('', 'setup-phases-measure')}
        <div class="phase-first setup-phase-first" id="setup-phase-first" hidden>
          <label class="phase-first-label" for="setup-phase-first-day">Start the first phase on</label>
          <input type="date" class="phase-date" id="setup-phase-first-day">
          <button type="button" class="btn btn-small" id="setup-phase-first-go">Start</button>
        </div>
        <div id="setup-phase-set"></div>
        <div id="setup-phases-help" hidden>${hintHtml('', 'setup-phases-hint')}${moreHtml('<p id="setup-phases-more"></p>')}</div>
        <p class="setup-phases-status sdk-error" id="setup-phases-broken" hidden></p>
        <p class="setup-phases-status" id="setup-phases-status" role="status" aria-live="polite"></p>`, { hidden: true, titleId: 'setup-phases-heading' })}`;
  }
  // What a phase's row has under its name: its dates, what is done and a refusal's sentence (paintPhases fills it).
  const phaseBodyHtml = (p) => `
            <label class="phase-row-field phase-row-start"><span class="phase-row-word">Start</span><input type="date" class="phase-date" data-edge="start" data-id="${esc(p.id)}" data-named="% starts"></label>
            <label class="phase-row-field phase-row-end"><span class="phase-row-word">End</span><input type="date" class="phase-date" data-edge="end" data-id="${esc(p.id)}" data-named="% ends"></label>
            <span class="phase-row-days"></span>
            <div class="phase-row-off" hidden><span class="phase-row-off-word">Not scheduled</span><button type="button" class="btn btn-small phase-add" data-named="Add dates for %"><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i> Add dates</button></div>
            <div class="phase-row-done" data-done-for="${esc(p.id)}" hidden></div>
            <p class="phase-row-problem" hidden></p>`;

  // Tabs in the bar, the first group of Layout (plan-workspaces.md, decisions 4, 13, 22 and 38; plan-shared-workspaces.md,
  // step 3; plan-settings-cleanup.md, decisions 11 and 12): one row per workspace this space can show, shared and module ones
  // alike, in the owner's order, each with its pin (pinned: shown in the bar for everyone) and two arrows (buttons, so no
  // dragging). The first one shown opens first. Painted by paintLayoutRows(); a draft, saved with Save. The server keeps at
  // least one shown; its sentence is said where Save says what it refused.
  function layoutsSectionHtml() {
    return groupHtml('layouts', 'Tabs in the bar', `
        ${hintHtml('Everyone here sees these tabs; keep at least one on.', 'setup-layouts-hint')}
        ${moreHtml(`<p>Pin a workspace to show it as a tab for everyone in this ${esc(spaceWord())}. ${esc(word('guest', { many: true, cap: true }))} open on the first shared one.</p><p>Nobody can hide a pinned tab for themselves.</p><p>A tab shows here only when Manage has it on.</p>`)}
        <ul class="setup-layout-rows" id="setup-layout-rows" aria-labelledby="setup-layouts-heading" aria-describedby="setup-layouts-hint"></ul>
        ${hintHtml(KEEP_ONE, 'setup-layouts-keep', { hidden: true })}
        <p class="visually-hidden" id="setup-layouts-live" role="status" aria-live="polite"></p>
        <div class="setup-reset-tabs" id="setup-reset-tabs-box" hidden>
          ${hintHtml('These tabs are from an older version of the template.', 'setup-tabs-behind', { hidden: true })}
          <p><button type="button" class="btn btn-small" id="setup-reset-tabs" aria-describedby="setup-reset-tabs-hint"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Reset tabs to the template</button></p>
          ${hintHtml('Happens at once.', 'setup-reset-tabs-hint')}
          <p class="setup-links-status" id="setup-reset-tabs-status" role="status" aria-live="polite"></p>
        </div>`, { titleId: 'setup-layouts-heading' });
  }
  // Shared workspaces, a group of Layout (plan-workspaces.md, decisions 39 and 49; plan-shared-workspaces.md, step 3):
  // Copy one of mine, which offers one of the person's own workspaces to everyone as a shared workspace (its shape and areas),
  // at once; its tab then joins the rows above. Only for those who may make one (`canShare`: the owner, the admin and this
  // space's moderators). The copy is copyMine().
  function sharedSectionHtml() {
    return `<fieldset class="sdk-section" data-section="shared-layouts" id="setup-shared-section" hidden><legend class="sdk-section-title" id="setup-shared-heading">Shared workspaces</legend>
        <p><button type="button" class="btn btn-small" id="setup-copy-mine" aria-haspopup="menu" aria-describedby="setup-shared-hint"><i class="fa-solid fa-copy" aria-hidden="true"></i> Copy one of mine</button></p>
        ${hintHtml('Copies one of yours as a tab for everyone, at once.', 'setup-shared-hint')}
        ${moreHtml(`<p>A shared workspace is a tab for everyone in this ${esc(spaceWord())}.</p><p>Make one with New workspace for everyone, from the + at the foot of the left nav.</p>`)}
        <p class="setup-links-status" id="setup-copy-status" role="status" aria-live="polite"></p></fieldset>`;
  }
  // Layout (plan-workspaces.md, decision 38): Tabs in the bar, then Shared workspaces; for a moderator, who has
  // no People, the one switch of Who can enter that is theirs, closing the space while it is set up. It sits here because it
  // decides who can come in to see what this section sets out (the owner's own is in Who can enter, on People).
  // A moderator also reads the template this space reads here, first (an owner chooses it in Basics): it is what Reset tabs
  // to the template follows.
  function layoutTabHtml() {
    const parts = [layoutsSectionHtml(), sharedSectionHtml()];
    if (!state.owner) parts.push(colourGroupHtml());
    if (!state.owner) parts.unshift(groupHtml('template-seen', 'Template', `<p id="setup-template-seen"></p>${hintHtml(`Only the ${esc(word('owner'))} can change it.`)}`, { hidden: true }));
    if (!state.owner) {
      parts.push(groupHtml('open', 'Who can enter', `${switchRow('setup-open', '<span id="setup-open-label"></span>', `Off closes the ${esc(spaceWord())} while you set it up.`)}${hintHtml(`Closed: only ${esc(word('owner', { many: true }))}, ${esc(word('moderator', { many: true }))} and the ${esc(word('admin'))} can enter.`, 'setup-closed-note', { hidden: true })}`, { titleId: 'setup-open-heading' }));
      parts.push(agentsGroupHtml());
    }
    return parts.join('');
  }

  // AI (an owner's; plan-settings-cleanup.md, decision 2): Use AI in this space (stored as aiOff, shown inverted) while AI Assistant is on, and What AI may see. The
  // row shows once GET /api/ai says AI is on and set up (loadOwnerParts).
  function aiTabHtml() {
    return `${groupHtml('ai', 'AI Assistant', switchRow('setup-ai-off', `Use AI in this ${esc(spaceWord())}`, 'Off: nobody here can use AI, whatever the roles allow.'), { hidden: true })}
      ${groupHtml('ai-sees', 'What AI may see', `${hintHtml('It never sees what the person asking could not open.')}<label class="sdk-choice-row"><span class="sdk-choice-text"><span class="sdk-choice-label" id="setup-ai-sees-follow-label">Same as the ${esc(word('environment'))}'s choice</span></span><input type="checkbox" class="sdk-switch" role="switch" id="setup-ai-sees-follow"></label><div id="setup-ai-sees-box"></div>`, { hidden: true })}`;
  }

  // The module places (plan-settings-cleanup.md, decision 1 and step 2). Each is the same skeleton: For everyone here (the
  // space's own fields that name the module, moved in once it is known which module they name; the module's space settings;
  // its Fixed Workspace switches), Just for you (the person's own settings of the module) and, for an owner, For the whole
  // environment (a link to the module in Manage, naming what is kept there). Every group is hidden until it has something.
  const placeSkeleton = (id) => `<div class="setup-module-place" data-place-of="${esc(id)}">
      ${groupHtml('module-everyone', 'For everyone here', `<div class="setup-module-fields" data-slot="fields"></div><div class="setup-module-settings" data-settings-of="${esc(id)}"></div><div class="setup-fixed-modules" data-fixed-for="${esc(id)}"></div>`, { hidden: true })}
      ${groupHtml('module-you', 'Just for you', `<div class="setup-module-settings" data-person-of="${esc(id)}"></div>`, { hidden: true })}
      ${groupHtml('module-up', `For the whole ${esc(word('environment'))}`, `<p class="setup-module-up"><span class="sdk-hint" data-up-words></span> <a class="btn btn-small" data-up-link target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square fa-fw" aria-hidden="true"></i> Open in Manage</a></p>`, { hidden: true })}
    </div>`;
  // Conference's place, drawn with the panel (what it holds is known at once): the call, and an owner's Faces in the call.
  const conferenceWanted = () => callAsked() || state.owner;
  function conferenceHtml() {
    return `${callAsked() ? callSectionHtml() : ''}${state.owner ? facesHtml() : ''}`;
  }
  // The space's fields whose module is known only once an answer comes: parked, hidden, in the panel (so they are filled and
  // wired with the rest) until paintBudgetSection or loadCalendarSwitch moves them into their module's place.
  function parkedHtml() {
    const { space } = state;
    const parts = [];
    parts.push(budgetSectionHtml());
    if (state.owner) {
      parts.push(`<div class="setup-module-field" data-section="calendar" hidden>${switchRow('setup-publish-calendar', 'In the published calendar', `${esc(word('owner', { many: true, cap: true }))} can publish one calendar of every ${esc(spaceWord())}.`)}</div>`);
    }
    return `<div class="setup-parked" id="setup-parked" hidden>${parts.join('')}</div>`;
  }

  // The You group: the person in this space (decision 1). Only what exists: Remember the last tab I used and the Manage tabs
  // sheet, what they picked for the call here (kept in this browser, picked in the call's own menu), their pictures for this
  // space and the link to Profile.
  // Remember the last tab I used (plan-settings-cleanup.md, decision 13): this person's own, for this space, off unless they
  // turn it on. It acts at once (PUT /api/spaces/:id/remember-last), not through Save: it is not the space's draft. It shows
  // once GET .../layouts says `rememberLast` (left out for a guest, who has no remembered tab).
  function youTabsHtml() {
    const sheet = typeof state.opts.manageTabs === 'function'
      ? `<p class="setup-you-action"><button type="button" class="btn btn-small" id="setup-manage-tabs" aria-describedby="setup-manage-tabs-hint"><i class="fa-solid fa-sliders fa-fw" aria-hidden="true"></i> Manage tabs</button></p>
        ${hintHtml('Put your own tabs in order, or remove them.', 'setup-manage-tabs-hint')}`
      : '';
    return groupHtml('you-tabs', `In this ${esc(spaceWord())}`, `${rememberHtml('setup-remember')}${sheet}`);
  }
  function youCallHtml() {
    const row = (id, label) => `<div class="sdk-field" role="group" aria-labelledby="${id}-label"><span class="sdk-label" id="${id}-label">${label}</span><p class="setup-you-value" id="${id}"></p></div>`;
    return groupHtml('you-call', `In this ${esc(spaceWord())}`, `${row('setup-you-call-position', 'Position')}${row('setup-you-call-layout', 'Layout')}
        ${hintHtml("Picked in the call's own menu, in this browser.")}`);
  }
  function youProfileHtml() {
    const parts = [];
    parts.push(groupHtml('you-pictures', `Pictures in this ${esc(spaceWord())}`, `<p class="setup-you-action"><a class="btn btn-small" id="setup-you-pictures" target="_blank" rel="noopener"><i class="fa-solid fa-image fa-fw" aria-hidden="true"></i> Your pictures</a></p>
      ${hintHtml('Your own pictures here, on your profile.')}`));
    parts.push(groupHtml('you-everywhere', 'Everywhere', `<p class="setup-you-action"><a class="btn btn-small" id="setup-you-profile" href="/profile" target="_blank" rel="noopener"><i class="fa-solid fa-user fa-fw" aria-hidden="true"></i> Open your profile</a></p>
        ${hintHtml('Your picture, sign-in and look.')}`));
    return parts.join('');
  }
  // What this person picked for the call here (deps' ownCall, the page's own record), in the words the call's menu uses.
  function paintYouCall() {
    const pos = q('#setup-you-call-position');
    if (!pos) return;
    const own = typeof state.opts.ownCall === 'function' ? state.opts.ownCall() || {} : {};
    const same = `Same as the ${spaceWord()}`;
    pos.textContent = callWord(CALL_POSITION_CHOICES, own.position) || same;
    q('#setup-you-call-layout').textContent = callWord(CALL_LAYOUT_CHOICES, own.layout) || same;
  }

  // Tags (plan-tags.md, decisions 4 and 8): the space's shared tag list, renamed, recoloured and deleted here by the people the
  // Roles grid lets (the "Rename, recolour and delete tags" right: moderators and owners by default, the admin always). Not a
  // draft: each change goes to the server at once (PATCH or DELETE /api/spaces/:id/tags/:tag) and the server decides and
  // answers in a sentence; a tag is made from a module's tag picker, not here. A name is set with textContent or .value.
  // A tag's colour (plan-colour-picker.md, decision 30) is set with the SDK's colour picker (window.hostColour.field, no opacity),
  // '#rrggbb', with "No colour" beside it for the plain chip; the chip is drawn by the SDK's paintTag. Without the SDK on the page
  // the colour stays a text field holding the hex.
  const TAG_NO_COLOUR = 'No colour';
  const paintTagChip = (chip, color) => {
    if (window.hostColour && typeof window.hostColour.paintTag === 'function') window.hostColour.paintTag(chip, color);
    else chip.dataset.tone = 'neutral';
  };
  function tagsSectionHtml() {
    return `<div class="setup-tags-box" data-section="tags"><div class="setup-tags" id="setup-tags" role="list" aria-label="Tags">${hintHtml('Loading…')}</div><p class="setup-tags-status status" id="setup-tags-status" role="status" aria-live="polite"></p></div>`;
  }
  const tagsPath = (spaceId, tag = '') => `/api/spaces/${encodeURIComponent(spaceId)}/tags${tag ? `/${encodeURIComponent(tag)}` : ''}`;
  function tagsSay(words, bad = false) {
    const s = q('#setup-tags-status');
    if (!s) return;
    s.textContent = '';
    s.textContent = words;
    s.classList.toggle('bad', bad);
  }
  function paintTags() {
    const box = q('#setup-tags');
    if (!box || !state.tags) return;
    const may = state.tagsManage === true;
    box.replaceChildren();
    if (!state.tags.length) {
      const none = doc.createElement('p');
      none.className = 'sdk-hint';
      none.textContent = `No tags yet. They are made from a ${word('module')}'s tag picker.`;
      box.appendChild(none);
      return;
    }
    for (const t of state.tags) {
      const row = doc.createElement('div');
      row.className = 'setup-tag-row';
      row.setAttribute('role', 'listitem');
      row.dataset.tag = t.id;
      if (!may) {
        const chip = doc.createElement('span');
        chip.className = 'sdk-chip-tag';
        paintTagChip(chip, t.color);
        chip.textContent = t.name;
        row.appendChild(chip);
        box.appendChild(row);
        continue;
      }
      const name = doc.createElement('input');
      name.type = 'text';
      name.className = 'setup-tag-name';
      name.maxLength = 24;
      name.autocomplete = 'off';
      name.value = t.name;
      name.setAttribute('aria-label', `Name of the tag ${t.name}`);
      name.addEventListener('change', () => changeTag(t, { name: name.value }, '.setup-tag-name'));
      const tone = doc.createElement('span');
      tone.className = 'setup-tag-field'; // sized by what it shows: the swatch and the hex, or "No colour"
      const colour = doc.createElement('input');
      colour.type = 'text';
      colour.className = 'setup-tag-colour';
      colour.maxLength = 7;
      colour.autocomplete = 'off';
      colour.spellcheck = false;
      colour.value = t.color || '';
      colour.setAttribute('aria-label', `Colour of the tag ${t.name}`);
      colour.addEventListener('change', () => changeTag(t, { color: colour.value.trim() }, '.setup-tag-field .sdk-picker, .setup-tag-colour'));
      tone.appendChild(colour);
      const plain = doc.createElement('button');
      plain.type = 'button';
      plain.className = 'btn btn-small setup-tag-plain';
      plain.textContent = TAG_NO_COLOUR;
      plain.setAttribute('aria-label', `No colour for the tag ${t.name}`);
      plain.disabled = !t.color;
      plain.addEventListener('click', () => changeTag(t, { color: '' }, '.setup-tag-field .sdk-picker, .setup-tag-colour'));
      const del = doc.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-small btn-danger';
      del.setAttribute('aria-label', `Delete the tag ${t.name}`);
      del.textContent = 'Delete';
      del.addEventListener('click', () => deleteTag(t));
      row.append(name, tone, plain, del);
      box.appendChild(row);
      if (window.hostColour) window.hostColour.field(colour, { opacity: false, none: TAG_NO_COLOUR, label: `Colour of the tag ${t.name}` });
    }
  }
  // `back`: where the keyboard goes in the tag's row once the list is drawn again (after a colour, and after a refusal).
  async function changeTag(tag, patch, back) {
    const spaceId = state.space.id;
    try {
      const answer = await api('PATCH', tagsPath(spaceId, tag.id), patch);
      if (!state || state.space.id !== spaceId) return;
      state.tags = state.tags.map((t) => (t.id === tag.id ? { id: answer.tag.id, name: answer.tag.name, color: answer.tag.color } : t)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      tagsSay(patch.name !== undefined ? `Renamed to ${answer.tag.name}.` : answer.tag.color ? 'Colour changed.' : 'Colour taken off.');
      paintTags();
      if (patch.color !== undefined) tagFocus(tag.id, back);
    } catch (err) {
      tagsSay(err.message, true); // the server's sentence
      paintTags(); // the field goes back to what is kept
      tagFocus(tag.id, back);
    }
  }
  function tagFocus(id, sel) {
    const row = sel ? q(`.setup-tag-row[data-tag="${id}"]`) : null;
    const again = row && [...row.querySelectorAll(sel)].find((f) => f.getClientRects().length > 0);
    if (again) again.focus();
  }
  async function deleteTag(tag) {
    const spaceId = state.space.id;
    const yes = await confirmDialog({ title: `Delete the tag ${tag.name}?`, message: `It is taken off everything that uses it, in every ${word('module')}. This can't be undone.`, action: 'Delete', kind: 'destructive' }, doc).catch(() => false);
    if (!yes || !state || state.space.id !== spaceId) return;
    try {
      await api('DELETE', tagsPath(spaceId, tag.id));
      if (!state || state.space.id !== spaceId) return;
      state.tags = state.tags.filter((t) => t.id !== tag.id);
      tagsSay(`Deleted the tag ${tag.name}.`);
      paintTags();
      const next = q('#setup-tags .setup-tag-name') || q('#setup-content-tags');
      if (next) next.focus();
    } catch (err) {
      tagsSay(err.message, true);
    }
  }
  async function loadTags(space) {
    if (!q('#setup-tags')) return;
    const [list, me] = await Promise.all([
      api('GET', tagsPath(space.id)).then((r) => r.tags || []).catch((err) => { tagsSay(err.message, true); return null; }),
      api('GET', '/api/me').then((r) => r.user || null).catch(() => null),
    ]);
    if (!state || state.space.id !== space.id || !list) return;
    // Who may change them is the server's to say on each call; this only decides whether the fields are drawn, from the person's
    // own rights here (an owner and the admin always; else the right the Roles grid gives their role in this space).
    const { role, spaces: mine } = me || {};
    state.tagsManage = role === 'admin' || role === 'owner' || Boolean(mine && mine[space.id] && mine[space.id].effective && mine[space.id].effective.manageTags);
    state.tags = list.map((t) => ({ id: t.id, name: t.name, color: t.color }));
    paintTags();
  }

  const TAB_HTML = { details: detailsTabHtml, members: membersTabHtml, phases: phasesTabHtml, layout: layoutTabHtml, tags: tagsSectionHtml, ai: aiTabHtml, 'you-tabs': youTabsHtml, 'you-call': youCallHtml, 'you-profile': youProfileHtml };
  // Each section's icon and its one line under the title (plan-settings-cleanup.md, "A section").
  const TAB_ICON = { details: 'circle-info', members: 'user-group', phases: 'flag', layout: 'table-columns', tags: 'tag', ai: 'wand-magic-sparkles', 'you-tabs': 'sliders', 'you-call': 'video', 'you-profile': 'user' };
  const tabLede = (id) => ({
    details: `What this ${spaceWord()} is, and what people see first.`,
    members: `Who is in this ${spaceWord()}, and who else can come in.`,
    phases: 'The phases, their dates and how they are measured.',
    layout: 'The tabs everyone sees, first to last.',
    tags: `Shared by every ${word('module')} here, and changed at once.`,
    ai: `What AI may do and see in this ${spaceWord()}.`,
    'you-tabs': `Which tab opens, and your own tabs in this ${spaceWord()}.`,
    'you-call': 'Where your call sits, and how it is laid out.',
    'you-profile': 'Your pictures, and your profile for everywhere.',
  })[id] || '';
  const moduleLede = (name) => `How ${name} works in this ${spaceWord()}.`;
  // The sections that act at once or only read: the bar hides there while nothing waits for Save.
  const INSTANT = ['tags', ...YOU_TABS];

  // A module's place in the Modules group (moduleTab(id)), made the first time something of it is known: Conference first,
  // then by name. Answers its section. `html` is what goes above the skeleton's groups (Conference's call, drawn with the
  // panel). An address that asked for this place opens it now, unless the person has already picked a section.
  function modulePlace(id, name, icon = '', html = '') {
    const tab = moduleTab(id);
    const had = state.place.section(tab);
    if (had) return had;
    const label = String(name || id);
    const later = [...state.modulePlaces.entries()].filter(([mid, n]) => mid !== 'conference' && id !== 'conference' && n.localeCompare(label) > 0).map(([mid]) => moduleTab(mid));
    const ids = state.place.shownIds(); // the list's order (a module's row is never hidden)
    const before = id === 'conference' ? ids.find((x) => moduleOfTab(x)) || null : ids.find((x) => later.includes(x)) || null;
    state.modulePlaces.set(id, label);
    const section = state.place.add('modules', { id: tab, label, title: label, icon, lede: moduleLede(label), html: `${html}${placeSkeleton(id)}` }, { before });
    if (!state.tabs.includes(tab)) state.tabs.push(tab);
    paintUp(id);
    const asked = state.askedTab;
    if (!state.picked && (asked === tab || (asked === 'modules' && !state.tabs.some((t) => t !== tab && moduleOfTab(t))))) select(tab);
    return section;
  }
  // Show a place's group once something is in it.
  const showGroup = (id, which) => { const g = state.place.section(moduleTab(id))?.querySelector(`[data-section="${which}"]`); if (g) g.hidden = false; };

  function draw() {
    const { tabs, space } = state;
    const one = tabs.length === 1;
    const item = (id) => ({ id, label: tabLabel(id), title: tabLabel(id), icon: TAB_ICON[id], lede: tabLede(id), html: TAB_HTML[id](), instant: INSTANT.includes(id), hidden: id === 'ai' });
    const groups = [
      { id: 'own', heading: space.name || spaceWord(), items: tabs.filter((id) => OWN_TABS.includes(id)).map(item) },
      { id: 'modules', heading: modulesWord(true), items: [] },
      { id: 'you', heading: 'You', items: tabs.filter((id) => YOU_TABS.includes(id)).map(item) },
    ];
    el.innerHTML = `
      <div class="setup-head">
        <h2 id="space-setup-title">${esc(one ? tabLabel(tabs[0]) : CONFIGURATION_LABEL)}</h2>
        <p class="setup-which" id="space-setup-which"></p>
      </div>`;
    state.place = createSettingsPlace({
      doc,
      idPrefix: 'setup',
      label: CONFIGURATION_LABEL,
      groups,
      onSelect: (id) => { if (!state) return; state.tab = id; if (typeof state.opts.onTab === 'function') state.opts.onTab(id); },
    });
    el.appendChild(state.place.el);
    // A section picked by hand: a module's place that comes later no longer takes the panel over (the address's ask is done).
    const picked = (event) => { if (state && (event.type === 'change' || event.target.closest('.sdk-place-item'))) state.picked = true; };
    state.place.el.querySelector('.sdk-place-list').addEventListener('click', picked);
    state.place.el.querySelector('.sdk-place-list').addEventListener('keydown', picked);
    state.place.el.querySelector('.sdk-place-select').addEventListener('change', picked);
    el.insertAdjacentHTML('beforeend', parkedHtml());
    if (conferenceWanted()) modulePlace('conference', 'Conference', 'video', conferenceHtml());
    el.insertAdjacentHTML('beforeend', '<p class="setup-status status" id="space-setup-status" role="status" aria-live="polite"></p>');
    // Delete is the bar's (plan-settings-cleanup.md, decision 2): an owner's, with its own question there.
    const mayDelete = state.owner;
    state.bar = actionBar({
      label: 'Save Configuration',
      doc,
      ids: { save: 'setup-save', cancel: 'setup-cancel-button', delete: 'setup-delete', deleteYes: 'setup-delete-yes', deleteKeep: 'setup-delete-keep' },
      discardWords: 'Discard your changes?',
      doneLabel: 'Done', // Cancel reads Done while nothing is changed: what acts at once (Follows GitHub) is finished with it
      dirty: isDirty,
      onSave: () => done(),
      onCancel: () => close(),
      ...(mayDelete ? { onDelete: () => deleteSpace(), deleteLabel: `Delete ${spaceWord()}`, deleteAsk: () => `Delete ${state ? state.space.name : ''}? Its ${membersWord()} keep their accounts.` } : {}),
    });
    el.appendChild(state.bar.el);
    state.place.setBar(state.bar);
    el.querySelector('#space-setup-which').textContent = space.name;
    fillFields();
    wire();
  }

  // The Fixed Workspaces' switches (fixedRows), each in its module's place, under For everyone here. A switch is a draft, saved
  // with Save through the module's own settings route for its scope (what Manage writes); `state.fixedDraft` holds what was
  // changed. Drawn again whenever the layouts list arrives; the labels come from module manifests and are set with textContent.
  function paintFixed() {
    if (!state) return;
    for (const old of el.querySelectorAll('[data-fixed-block]')) old.remove();
    const rows = fixedRows(state.layouts.system, word);
    state.fixedRows = rows;
    const byModule = new Map();
    for (const r of rows) { if (!byModule.has(r.module)) byModule.set(r.module, []); byModule.get(r.module).push(r); }
    for (const [moduleId, list] of byModule) {
      const icon = ((state.options.modules || []).find((m) => m.id === moduleId) || {}).icon || '';
      const section = modulePlace(moduleId, list[0].moduleName, icon);
      const holder = section && section.querySelector(`[data-fixed-for="${CSS.escape(moduleId)}"]`);
      if (!holder) continue;
      const block = doc.createElement('div');
      block.className = 'setup-fixed-block';
      block.dataset.fixedBlock = moduleId;
      for (const r of list) {
        const sub = doc.createElement('p');
        sub.className = 'setup-subheading';
        sub.textContent = r.where.length ? `In the ${r.where.join(' and ')} ${r.where.length > 1 ? 'tabs' : 'tab'}` : '';
        const box = doc.createElement('div');
        box.className = 'switch-list';
        box.innerHTML = switchListHtml([{ id: r.id, icon, name: ' ', note: r.note ? ' ' : '', on: r.id in state.fixedDraft ? state.fixedDraft[r.id] : r.on, disabled: r.disabled }], 'fixed');
        const input = box.querySelector('input.sdk-switch');
        input.dataset.fixed = r.id;
        const row = input.closest('label');
        row.querySelector('.sdk-choice-label').textContent = r.label;
        const desc = row.querySelector('.sdk-choice-desc');
        if (desc) desc.textContent = r.note;
        input.addEventListener('change', () => {
          if (input.checked === r.on) delete state.fixedDraft[r.id]; else state.fixedDraft[r.id] = input.checked;
          refresh();
        });
        wireSwitchList(box);
        if (sub.textContent) block.appendChild(sub);
        block.appendChild(box);
      }
      holder.appendChild(block);
      showGroup(moduleId, 'module-everyone');
      paintUp(moduleId); // a switch drawn here is not named again in the link one level up
    }
  }
  // The Fixed Workspace switches changed and not yet saved: [{ id, row, on }].
  const fixedChanges = () => (state && state.fixedRows ? state.fixedRows.filter((r) => r.id in state.fixedDraft && state.fixedDraft[r.id] !== r.on).map((r) => ({ id: r.id, row: r, on: state.fixedDraft[r.id] })) : []);

  const q = (sel) => el.querySelector(sel);
  const say = (words) => { const s = q('#space-setup-status'); if (s) { s.textContent = ''; s.textContent = words; } };
  const sayIn = (sel, words) => { const s = q(sel); if (s) { s.textContent = ''; s.textContent = words; } };

  // --- the sections ---
  function select(id, { focus = false } = {}) {
    if (!state || !state.tabs.includes(id)) return;
    state.place.select(id, { focus }); // tells onSelect: state.tab and the address follow
  }

  // The dots: a section with unsaved changes, said to a screen reader too; the bar hides on Tags while nothing waits.
  function paintDots() {
    if (!state) return;
    state.place.paint({ dirty: dirtyNow(), anyDirty: isDirty() });
  }
  function refresh() {
    if (!state) return;
    state.bar.refresh();
    paintDots();
  }

  // The Template choice (owners and the admin): each template offered. Hidden until the choices are in.
  function paintTemplate() {
    const section = q('[data-section="template"]');
    if (!section || !state) return;
    const show = state.owner && Boolean(state.templates);
    section.hidden = !show;
    if (!show) return;
    const options = fillSelect(q('#setup-template'), state.templates, state.draft.template);
    const about = q('#setup-template-about');
    about.textContent = (options.find((o) => o.value === q('#setup-template').value) || {}).description || '';
    about.hidden = !about.textContent;
  }
  // Opens on (owners and the admin): the template's, the Dashboard or a workspace in the bar, as the draft's tabs have it. Hidden
  // until the space's record and its workspaces are in. While it follows the template, the template's own choice is said under it.
  function paintOpensOn() {
    const section = q('[data-section="opens-on"]');
    if (!section || !state) return;
    section.hidden = !(state.ownerPartsIn && state.layouts.read);
    if (section.hidden) return;
    const { draft } = state;
    const rows = rowsNow();
    const select = q('#setup-opens-on');
    select.replaceChildren(...opensOnChoices(rows, draft.opensOn).map(([v, label]) => new doc.defaultView.Option(label, v)));
    select.value = draft.opensOn || '';
    const known = state.templateOpens.get(draft.template);
    if (!draft.opensOn && known === undefined) loadTemplateOpens(draft.template);
    const note = q('#setup-opens-on-now');
    note.textContent = opensOnNote(rows, draft.opensOn, known ? templateOpensOn(known.opensOn, rows) : '');
    note.hidden = !note.textContent;
  }
  // What a template opens on, read once for each one looked at (GET /api/environment/templates/:id, an owner's); null when it can't be read.
  async function loadTemplateOpens(id) {
    const { space, templateOpens } = state;
    templateOpens.set(id, null);
    const found = id ? await api('GET', `/api/environment/templates/${encodeURIComponent(id)}`).then((r) => r.template || null).catch(() => null) : null;
    if (!state || state.space.id !== space.id || !found) return;
    templateOpens.set(id, { opensOn: found.opensOn });
    paintOpensOn();
  }
  // A moderator reads the template and does not choose it (decision 2): a line in Layout, named when the server says the name.
  function paintTemplateSeen(record) {
    const section = q('[data-section="template-seen"]');
    if (!section) return;
    const id = record && typeof record.template === 'string' ? record.template : '';
    const name = (record && record.templateName) || id;
    section.hidden = false;
    q('#setup-template-seen').textContent = id ? `This ${spaceWord()} reads the ${name} template.` : `This ${spaceWord()} reads no template.`;
  }

  // The welcome note's count. Over the length the server refuses it.
  function countWelcome() {
    const box = q('#setup-welcome');
    const line = q('#setup-welcome-count');
    if (!box || !line) return;
    const n = box.value.length;
    line.textContent = `${n} of ${WELCOME_MAX} characters`;
    line.classList.toggle('sdk-error', n > WELCOME_MAX);
  }
  // How often: the segmented switch shows the draft's choice.
  const paintHow = () => pickSegment(q('#setup-welcome-how'), state.draft.welcomeShow);

  // --- filling the fields from the draft ---
  function fillFields() {
    const { draft, opts } = state;
    const set = (sel, v) => { const f = q(sel); if (f && f.value !== v) f.value = v; };
    set('#setup-name', draft.name);
    set('#setup-description', draft.description);
    set('#setup-welcome', draft.welcomeNote);
    countWelcome();
    paintHow();
    set('#setup-welcome-every', String(draft.welcomeEvery));
    paintTemplate();
    paintOpensOn();
    set('#setup-profile', draft.profile);
    set('#setup-link', draft.link);
    const cal = q('#setup-publish-calendar');
    if (cal) cal.checked = draft.publishCalendar;
    paintEntry();
    const ask = q('#setup-request-access');
    if (ask) ask.checked = draft.requestAccess;
    const seeHidden = q('#setup-guests-see-hidden');
    if (seeHidden) seeHidden.checked = draft.guestsSeeHidden;
    paintPicture();
    paintIcons();
    paintTone();
    paintMembers();
    paintGuestLink();
    if (q('#setup-layout-rows')) paintLayouts();
    paintAgents();
    const ai = q('#setup-ai-off');
    if (ai) ai.checked = !draft.aiOff; // the stored flag is 'off'; the switch says 'Use AI'
    paintAiSees();
    paintBudgetSection();
    paintBudget();
    paintCall();
    paintYouCall();
    paintPhases();
    if (opts.nameInput && state.owner) opts.nameInput.value = draft.name;
  }

  // What AI may see (ai-sees.js): the space's own, or, with the switch on, the environment's choice shown and not changeable.
  function wireAiSees() {
    const box = q('#setup-ai-sees-box');
    if (!box) return;
    state.sees = mountSees(box, { word, idPrefix: 'setup-ai-sees', onChange: (v) => { state.draft.aiSees = v; refresh(); } });
    q('#setup-ai-sees-follow').addEventListener('change', (event) => {
      state.draft.aiSees = event.target.checked ? null : fullSees(state.envSees);
      paintAiSees();
      refresh();
    });
  }
  function paintAiSees() {
    if (!state.sees) return;
    const follow = state.draft.aiSees === null || state.draft.aiSees === undefined;
    q('#setup-ai-sees-follow').checked = follow;
    state.sees.setModules((state.installed || []).filter((m) => m.enabled && Array.isArray(m.scope) && m.scope.includes('space')));
    state.sees.set(follow ? state.envSees : state.draft.aiSees, { locked: follow, lookupOff: state.envSees && state.envSees.lookup === false ? `Off for the whole ${word('environment')}.` : '' });
  }

  function paintPicture() {
    const img = q('#setup-picture-img');
    if (!img) return;
    const { space, image } = state;
    let src = '';
    if (image.file) src = image.url;
    else if (!image.remove && space.hasImage) src = `/img/space/${encodeURIComponent(space.id)}?v=${space.imageVersion || 0}`;
    img.hidden = !src;
    if (src) img.src = src;
    q('#setup-picture-none').hidden = Boolean(src);
    q('#setup-picture-remove').hidden = !src;
    paintTone();
  }

  // Whether the Budget section shows, and its hint naming the module that reads it (budgetWanted). Once shown it stays
  // for this opening, so a field someone is typing in never goes away under them.
  function budgetNow() {
    return budgetWanted({ installed: state.installed || (state.options && state.options.budgetModules) || [], reported: state.opts.budget || null, stored: state.before.budget });
  }
  function paintBudgetSection() {
    const section = q('[data-section="budget"]');
    if (!section) return;
    const { show, name, id, icon } = budgetNow();
    // Shown once it is known, in the place of the module that reads it (once moved it stays there for this opening).
    if (show && state.ownerPartsIn && section.closest('#setup-parked')) {
      const reader = (state.installed || (state.options && state.options.budgetModules) || []).find((m) => m.id === id);
      const place = modulePlace(id, reader ? reader.displayName || reader.name : name || 'Budget', icon || (reader && reader.icon) || 'wallet');
      const slot = place && place.querySelector('[data-slot="fields"]');
      if (slot) { slot.appendChild(section); state.homes.budget = moduleTab(id); showGroup(id, 'module-everyone'); }
    }
    if (show && state.ownerPartsIn && !section.closest('#setup-parked')) section.hidden = false;
    // The helper stays one short line (tools/check-forms.mjs); who reads the target, and its currency, is behind More.
    const more = q('#setup-budget-more');
    if (more) more.textContent = name ? `What you plan to spend. ${name} shows what is spent against it, and uses its currency for costs.` : 'What you plan to spend.';
  }
  // The budget's amount and currency (the page's currency list, window.hostCurrency from /sdk/host.js: the common ones
  // first, then every other the server takes; the first choice "" is the reporting module's own currency). A bad entry
  // in the field is left as it is (the browser holds it; the draft says `bad`).
  function paintBudget() {
    const amount = q('#setup-budget-amount');
    const currency = q('#setup-budget-currency');
    if (!amount || !currency) return;
    const b = state.draft.budget || budgetText(null);
    if (!state.draft.budget?.bad && amount.value !== b.amount) amount.value = b.amount;
    const empty = 'Default currency';
    const fill = doc.defaultView && doc.defaultView.hostCurrency ? doc.defaultView.hostCurrency.fill : null;
    if (fill) fill(currency, { value: b.currency, empty, currencies: state.currencies || undefined });
    else if (!currency.options.length) currency.innerHTML = `<option value="">${esc(empty)}</option>${b.currency ? `<option value="${esc(b.currency)}">${esc(b.currency)}</option>` : ''}`;
    currency.value = b.currency;
  }

  // The link icon: the shared icon picker (icon-picker.js) as a radio group on the page: one tab stop, the arrows move the choice.
  let iconPick = null;
  let iconMadeFor = null; // the element it was drawn in, and the icons it was drawn with
  let iconsMade = '';
  function paintIcons() {
    const grid = q('#setup-link-icon');
    if (!grid) return;
    const icons = deps.icons();
    const picked = icons.some((i) => i.id === state.draft.linkIcon) ? state.draft.linkIcon : (icons[0] && icons[0].id);
    const key = icons.map((i) => `${i.id}|${i.classes}|${i.label}`).join();
    if (iconPick && iconMadeFor === grid && key === iconsMade) { iconPick.set(picked); return; }
    if (iconPick) iconPick.destroy();
    iconMadeFor = grid;
    iconsMade = key;
    iconPick = iconPicker(grid, { icons, value: picked, label: 'Icon', onPick: (e) => pickIcon(e.id) });
  }
  function pickIcon(id) {
    state.draft.linkIcon = id;
    refresh();
  }

  // The colour: the colour chip, which opens the full shared picker, and the big card and the medium one as they would look.
  // `state.draft.tone` is '#rrggbb', or null for the default (the chip is empty until Save, and the preview keeps the saved colour).
  let toneField = null;
  let toneMadeFor = null; // the input it was made on, and the quick picks it was made with
  let tonePicks = '';
  let toneWatched = false; // listening for a change of theme
  function paintTone() {
    const input = q('#setup-tone');
    if (!input) return;
    const now = state.draft.tone;
    // The quick picks are the theme's own eight as they show now, so the field is made again when the theme or its mode changes.
    const picks = themeTones(doc.documentElement);
    const key = picks.map((c) => c.color).join();
    if (window.hostColour && (toneMadeFor !== input || key !== tonePicks)) {
      if (toneField) toneField.destroy();
      toneMadeFor = input;
      tonePicks = key;
      toneField = window.hostColour.field(input, {
        ...(picks.length ? { palette: [{ heading: 'Quick picks', colours: picks }] } : {}),
        opacity: false,
        none: 'The default',
        label: 'Colour',
        onChange: ({ color }) => pickTone(color),
        // While a colour is dragged the preview follows; when the picker closes with nothing chosen it goes back to the draft's.
        onInput: ({ color }) => previewTone(doc.querySelector('.setup-tone-field > [aria-expanded="true"]') ? color : state.draft.tone),
      });
    }
    if (toneField) toneField.set(isSpaceTone(now) ? now : '');
    const keep = q('#setup-tone-default');
    if (keep) keep.setAttribute('aria-pressed', String(now === null));
    previewTone(now);
  }
  function previewTone(now) {
    const box = q('#setup-tone-preview');
    if (!box) return;
    const shown = isSpaceTone(now) ? now : state.before.tone;
    const { space: s, image } = state;
    const src = image.file ? image.url : !image.remove && s.hasImage ? `/img/space/${encodeURIComponent(s.id)}?v=${s.imageVersion || 0}` : '';
    const one = { id: s.id, name: s.name || '', tone: shown, mark: src, icon: state.draft.linkIcon || s.linkIcon || '', needs: 1, line: 'Needs you' };
    const covers = doc.createElement('ul');
    covers.className = 'sdk-space-covers';
    covers.append(drawSpaceCard(one, { iconClasses }));
    const deck = drawSpaceDeck([{ ...one, needs: 0, line: 'Seen today' }], { iconClasses });
    box.replaceChildren(covers, deck);
  }
  function pickTone(tone) {
    state.draft.tone = tone;
    paintTone();
    refresh();
  }

  // The people: a switch for each, their picture and name; on while they are in the draft, and then their role under the name (not
  // an owner's or the admin's, who can do everything). An agent has no row, the set-up
  // kind neither (Thomas, 2026-12-31): the ones here show under Agents in this space.
  function paintMembers() {
    const list = q('#setup-members');
    if (!list) return;
    const chosen = new Set(state.draft.members);
    if (!state.users) { list.innerHTML = '<span class="sdk-hint">Loading…</span>'; return; }
    const roleOf = (u) => (state.draft.levels?.[u.key]
      ? `<div class="setup-member-role" data-role-of="${esc(u.key)}"${chosen.has(u.key) ? '' : ' hidden'}>${segmentedHtml({ id: `setup-role-${u.key}`, label: `Role of ${u.displayName || u.key}`, choices: levelChoices(word), value: state.draft.levels[u.key] })}</div>` : '');
    list.innerHTML = state.users.filter((u) => !isAgent(u)).map((u) => `<div><label class="sdk-choice-row setup-member"><img class="setup-member-face" alt="" src="/img/${encodeURIComponent(u.key)}/profile"><span class="sdk-choice-text"><span class="sdk-choice-label">${esc(u.displayName || u.key)}</span></span><input type="checkbox" class="sdk-switch" role="switch" data-member="${esc(u.key)}"${chosen.has(u.key) ? ' checked' : ''}></label>${roleOf(u)}</div>`).join('');
    wireSwitchList(list);
  }

  // Agents in this space: the switch from the draft, then who works here, from the owner's list of accounts and the space's members.
  function paintAgents() {
    const on = q('#setup-agents-on');
    if (!on) return;
    on.checked = !state.draft.agentsOff;
    // An owner's list is worked out from the accounts and the members; a moderator is told who works here by the space (`agents`).
    const known = state.owner ? state.users : state.spaceAgents;
    const here = state.owner ? (state.users || []).filter((u) => isAgent(u) && state.before.members.includes(u.key)) : state.spaceAgents || [];
    // Not offered where agents are off, unless there is something here to see or undo.
    q('[data-section="agents"]').hidden = !(state.agentsOn || here.length || state.before.agentsOff);
    const box = q('#setup-agents');
    if (!box) return;
    const make = (tag, cls, words) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (words !== undefined) n.textContent = words; return n; };
    if (!here.length) { box.replaceChildren(make('p', 'sdk-empty-line', known ? 'No agents work here.' : 'Loading\u2026')); return; }
    const ul = make('ul', 'setup-waiting');
    for (const a of here) {
      const label = agentName(a);
      const li = make('li', 'setup-waiting-row');
      li.dataset.agent = a.key;
      const who = make('span', 'setup-waiting-who');
      who.append(make('strong', '', label));
      const why = state.before.agentsOff && a.kind !== 'setup' ? 'Off here for now' : a.off === true ? 'Turned off' : '';
      if (why) who.append(make('span', 'sdk-hint', why));
      const actions = make('span', 'setup-waiting-actions');
      if (state.owner) { // Take off stays an owner's
        const button = make('button', 'btn btn-small', 'Take off');
        button.type = 'button';
        button.setAttribute('aria-label', `Take ${label} off`);
        button.addEventListener('click', () => takeAgentOff(a, label));
        actions.append(button);
      }
      li.append(who, actions);
      ul.append(li);
    }
    box.replaceChildren(ul);
  }
  // Take off happens at once, apart from Save, so it leaves the draft and what was alike: a later Save doesn't put it back.
  async function takeAgentOff(a, label) {
    const { space } = state;
    const taken = await confirmDialog({
      title: `Take ${label} off?`,
      message: a.kind === 'setup'
        ? `Without a place here it can't change this ${spaceWord()}, and it can't be added again.`
        : `It stops working in this ${spaceWord()} at once. Only ${a.onBehalfOf ? a.onBehalfOf.name : 'its person'} can add it again.`,
      action: 'Take off',
      kind: 'destructive',
      run: () => api('DELETE', `/api/spaces/${encodeURIComponent(space.id)}/members/${encodeURIComponent(a.key)}`), // a refusal is read in the dialog
    });
    if (!taken || !state || state.space.id !== space.id) return;
    const without = (list) => (Array.isArray(list) ? list.filter((k) => k !== a.key) : list);
    state.draft.members = without(state.draft.members);
    state.before.members = without(state.before.members);
    state.space = { ...state.space, members: without(state.space.members) };
    paintAgents();
    q('#setup-agents-status').textContent = `${label} no longer works here.`;
    q('#setup-agents-on').focus();
    refresh();
  }
  // Whether the group shows at all: agents on for this environment (agents-on.js).
  async function loadAgentsOn(space) {
    const on = await agentsOn(api);
    if (!state || state.space.id !== space.id) return;
    state.agentsOn = on;
    paintAgents();
  }

  // The four switches of Who can enter from the draft (entrySwitches). Closed for set up dims the other three, which keep
  // their values; Guests from the sign-in page is dimmed too while the host's guest sign-in is off, with one line saying so.
  function paintEntry() {
    const sw = entrySwitches(state.draft);
    const closed = !sw.open;
    const set = (sel, on, off) => { const f = q(sel); if (f) { f.checked = on; f.disabled = off; } };
    set('#setup-open', sw.open, false);
    set('#setup-entry-accounts', sw.accounts, closed);
    set('#setup-allow-guests', sw.invited, closed);
    set('#setup-entry-guests', sw.visiting, closed || state.door === false);
    const open = q('#setup-open-label');
    if (open) {
      // "People in <this space's saved name>", as text (never markup), the whole name: a long one wraps.
      const full = String((state.before && state.before.name) || state.space.name || '').trim() || spaceWord();
      open.textContent = `People in ${full}`;
    }
    const name = q('#setup-environment-name');
    if (name) name.textContent = state.environmentName || word('environment');
    const note = q('#setup-closed-note');
    if (note) note.hidden = !closed;
    // New people join as: while people can join by themselves, and while it is set to anything but the usual, so it never acts unseen.
    const join = q('#setup-join-as-field');
    if (join) {
      join.hidden = !(sw.accounts || state.draft.joinAs === 'visitor' || state.before.joinAs === 'visitor');
      pickSegment(q('#setup-join-as'), state.draft.joinAs);
    }
    const door = q('#setup-door-note');
    if (door) door.hidden = state.door !== false;
  }
  // The guest link as the server has it (the same record the in-space guest link controls read: guestToken and
  // allowGuests). It follows the saved Allow guests, not the draft: turning guests on is saved with Save.
  function paintGuestLink() {
    const value = q('#setup-guest-link-value');
    if (!value) return;
    const { links, draft } = state;
    const token = links.guestToken || null;
    const allowed = links.allowGuests !== false;
    const origin = doc.defaultView ? doc.defaultView.location.origin : '';
    value.textContent = token ? `${origin}/guest/${token}` : 'off';
    q('#setup-guest-link-on').hidden = !allowed || Boolean(token);
    q('#setup-guest-link-copy').hidden = !token;
    q('#setup-guest-link-new').hidden = !allowed || !token;
    q('#setup-guest-link-off').hidden = !token;
    const note = q('#setup-guest-link-note');
    const guestLink = `${word('guest')} link`;
    note.textContent = !allowed
      ? (draft.allowGuests ? `Press Save to turn on the ${guestLink}, then make the link.` : `The ${guestLink} is off, so the link can't be made.`)
      : (!draft.allowGuests && token ? `Saving with the ${guestLink} off turns this link off too.` : '');
    note.hidden = !note.textContent;
  }

  // The rows of Tabs in the bar, from the draft and the workspaces the server lists for this space.
  const iconOk = (icon) => /^[a-z0-9-]{1,40}$/.test(icon || '');
  const rowsNow = () => layoutRows(state.draft.tabs, state.layouts.system, state.layouts.shared);
  // Tabs in the bar's rows, from the draft: written fresh on each change, the keyboard put back where it was.
  function paintLayoutRows(focus = null) {
    const list = q('#setup-layout-rows');
    if (!list) return;
    const rows = rowsNow();
    const can = state.layouts.canSetDefault;
    list.innerHTML = rows.length ? rows.map((r, i) => {
      const name = escapeHtml(r.name);
      return `<li class="setup-layout-row" data-layout="${escapeHtml(r.id)}" data-kind="${r.kind}">
        <div class="setup-layout-head"><i class="fa-solid fa-${iconOk(r.icon) ? escapeHtml(r.icon) : 'object-group'} fa-fw" aria-hidden="true"></i><span class="setup-layout-name">${name}</span>
          <span class="setup-layout-move">${pinButtonHtml({ name, pinned: r.shown, attr: `data-layout-show="${escapeHtml(r.id)}"`, disabled: !can })}${moveButtonsHtml({ name, top: i === 0, bottom: i === rows.length - 1, disabled: !can })}</span></div></li>`;
    }).join('') : `<li class="sdk-hint">Nothing to show yet: turn a ${esc(word('module'))} on, or add a workspace.</li>`;
    if (focus) {
      const row = list.querySelector(`[data-layout="${CSS.escape(focus.id)}"]`);
      const mine = row && (focus.move === 'pin' ? row.querySelector('[data-layout-show]:not(:disabled)') : row.querySelector(`[data-move="${focus.move}"]:not(:disabled)`));
      const other = row && row.querySelector('[data-move]:not(:disabled)');
      (mine || other || row)?.focus();
    }
  }
  function paintLayouts() {
    paintLayoutRows();
    paintOpensOn();
    const box = q('#setup-shared-section');
    if (box) box.hidden = !state.layouts.canShare;
    const reset = q('#setup-reset-tabs-box');
    if (reset) reset.hidden = !state.layouts.resetTabs;
    const behind = q('#setup-tabs-behind');
    if (behind) behind.hidden = !(state.layouts.resetTabs && state.layouts.tabsBehind); // the space page's notice says the same, with Keep mine
  }
  // Reset tabs to the template: the question says exactly what changes, and its action sends the reset (the dialog stays open and shows
  // a refusal under the question). It acts on the server, not on the draft above: the answer is now the space's tabs, so the draft and
  // what Save compares with take it (a draft not saved is dropped, and the question says so), and the page's bar is read again.
  async function resetTabs() {
    if (!state || !state.layouts.resetTabs) return;
    const { space } = state;
    const status = q('#setup-reset-tabs-status');
    const unsaved = !sameTabs(state.draft.tabs, state.before.tabs);
    let answer = null;
    const yes = await confirmDialog({
      title: 'Reset tabs to the template?',
      message: resetTabsWords(word('space'), unsaved),
      action: 'Reset tabs',
      run: async () => { answer = await api('POST', `/api/spaces/${encodeURIComponent(space.id)}/reset-tabs`, {}); },
    }, doc).catch(() => false);
    if (!state || state.space.id !== space.id) return;
    if (yes && answer) {
      const mine = answer.space || {};
      const tabs = tabsWhole(mine.tabs);
      for (const side of [state.before, state.draft]) { side.tabs = { order: [...tabs.order], hide: [...tabs.hide] }; }
      await loadOptions();
      if (!state || state.space.id !== space.id) return;
      paintLayouts();
      refresh();
      const live = q('#setup-layouts-live');
      if (live) live.textContent = RESET_DONE;
      if (status) { status.textContent = resetTabsDone(answer); if (typeof status.scrollIntoView === 'function') status.scrollIntoView({ block: 'nearest' }); }
      if (typeof deps.onLayouts === 'function') deps.onLayouts(space.id);
    }
  }
  // Copy one of mine: the person's own workspaces (GET .../workspaces), in the page's shared menu under the button. One with a
  // layout (a shape) is copied as a shared workspace under its name (POST .../layouts, shared, as New workspace for everyone
  // sends: the server checks the shape against what is on here and keeps its limits), shown, at the end of the tabs; one with
  // no layout yet, or with the name of a shared workspace, can't be, and says why. With none of their own, the line under the
  // button says so and how to add one.
  async function copyMine(button) {
    if (!state || !state.layouts.canShare) return;
    const { space } = state;
    const status = q('#setup-copy-status');
    const say = (text) => { if (status) status.textContent = text; };
    say('');
    let own = [];
    try {
      const got = await api('GET', `/api/spaces/${encodeURIComponent(space.id)}/workspaces`);
      own = (Array.isArray(got.workspaces) ? got.workspaces : []).filter((w) => w && typeof w.name === 'string');
    } catch (err) {
      say((err && err.message) || 'Your workspaces could not be read. Try again.');
      return;
    }
    if (!state || state.space.id !== space.id) return;
    if (!own.length) {
      say('You have no workspace of your own here to copy. Add one with the + at the foot of the left nav, then copy it.');
      return;
    }
    const taken = (name) => state.layouts.shared.find((l) => String(l.name || '').toLowerCase() === name.toLowerCase());
    const items = [{ heading: 'Your workspaces' }, ...own.map((w) => {
      const hasShape = Boolean(w.shape && typeof w.shape.shape === 'string' && Array.isArray(w.shape.areas));
      const same = taken(w.name);
      if (!hasShape) return { icon: 'table-cells-large', label: w.name, disabled: true, hint: 'It has no layout yet. Pick one with Edit layout.' };
      if (same) return { icon: 'table-cells-large', label: w.name, disabled: true, hint: `There is already a shared workspace called ${same.name}.` };
      return { icon: 'table-cells-large', label: w.name, onPick: () => copyOne(w, button) };
    })];
    openHostMenu(button, items);
  }
  async function copyOne(w, button) {
    if (!state) return;
    const { space } = state;
    const status = q('#setup-copy-status');
    try {
      const got = await api('POST', `/api/spaces/${encodeURIComponent(space.id)}/layouts`, { shared: true, name: w.name, shape: w.shape.shape, areas: w.shape.areas });
      if (!state || state.space.id !== space.id) return;
      if (got && got.layout) state.layouts.shared = [...state.layouts.shared, got.layout];
      paintLayouts();
      if (status) status.textContent = `${w.name} is now a workspace for everyone.`;
      if (typeof deps.onLayouts === 'function') deps.onLayouts(space.id);
    } catch (err) {
      if (status) status.textContent = (err && err.message) || `${w.name} could not be copied. Try again.`;
    }
    if (button && button.isConnected) button.focus();
  }
  // One of the Layout tab's controls changed or was pressed: the draft follows, the rows are drawn again.
  function layoutsEvent(event) {
    if (!state) return;
    const t = event.target;
    const live = q('#setup-layouts-live');
    const available = rowsNow().map((r) => r.id);
    const pin = t.closest ? t.closest('[data-layout-show]') : null;
    if (pin) {
      if (pin.disabled) return;
      const id = pin.dataset.layoutShow;
      const on = !isPinned(pin);
      // The last one shown stays pinned (the server refuses it in the same words).
      const keep = q('#setup-layouts-keep');
      if (!on && !rowsNow().some((r) => r.shown && r.id !== id)) {
        if (keep) keep.hidden = false;
        if (live) live.textContent = KEEP_ONE;
        return;
      }
      if (keep) keep.hidden = true;
      const name = (rowsNow().find((r) => r.id === id) || {}).name || id;
      state.draft = withLayoutShown(state.draft, id, on);
      paintLayouts();
      paintLayoutRows({ id, move: 'pin' });
      if (live) live.textContent = `${name}: ${on ? 'pinned' : 'not pinned'}.`;
      return;
    }
    const b = t.closest ? t.closest('[data-move]') : null;
    if (!b || b.disabled) return;
    const id = b.closest('[data-layout]').dataset.layout;
    const name = (rowsNow().find((r) => r.id === id) || {}).name || id;
    state.draft = withLayoutMoved(state.draft, id, b.dataset.move === 'up' ? -1 : 1, available);
    paintLayoutRows({ id, move: b.dataset.move });
    if (live) live.textContent = movedWords(state.draft, id, name, available);
  }

  // --- the phases: the space's set in the shared editor (phase-set.js), each row with its dates, all as a draft (phasesTabHtml) ---
  // What the server says of the set (GET /api/spaces/:id, `phaseSetup`: { own, off, measure, phases, gone, taken, template }), kept as
  // `state.phaseSetup`; the draft holds the set and the switch from then on. `force`: over a draft too (after a save that went part way).
  function takePhaseSetup(setup, dates, { force = false } = {}) {
    if (!q('#setup-phase-set')) return;
    if (!setup || !state.rule) {
      if (!state.phaseSetup) q('#setup-phases-loading').textContent = "Couldn't load the phases. Close this and open it again.";
      return;
    }
    state.phaseSetup = setup;
    const fresh = { phaseSet: copySet(setup), phasesOff: setup.off === true, phases: datesCopy(dates) };
    for (const k of Object.keys(fresh)) {
      if (!force && state.before[k] !== undefined && state.before[k] !== null && !sameValue(state.draft[k], state.before[k])) continue;
      state.before[k] = fresh[k];
      state.draft[k] = k === 'phaseSet' ? copySet(fresh[k]) : k === 'phases' ? datesCopy(fresh[k]) : fresh[k];
    }
    keepSet(state.draft.phaseSet);
    state.phaseEditor = phaseSetEditor(freshPhaseBox(), {
      set: state.draft.phaseSet, rule: state.rule, openMenu: openHostMenu, word, listId: 'setup-phase-list', rowClass: 'phase-row',
      icons: () => phaseIcons(typeof deps.icons === 'function' ? deps.icons() : [], [state.draft.phaseSet, setup.template]),
      taken: () => [...(setup.taken || []), ...setup.phases, ...setup.gone, ...((setup.template && setup.template.phases) || [])].map((p) => p.id || p),
      gone: (set) => goneOf(setup.phases, setup.gone, set),
      body: phaseBodyHtml,
      menu: phaseMenu,
      apply: applyPhaseEdit,
      onChange: (set) => { keepSet(set); refresh(); },
      onRows: (list) => list.querySelectorAll('input.phase-date').forEach(wirePhaseInput),
      onPaint: paintPhases, // the dates, after every edit
    });
    if (!state.phaseStatesAsked) { state.phaseStatesAsked = true; loadPhaseStates(); }
    // Opened on this section before the set was known: the keyboard waited on the section itself.
    if (state.tab === 'phases' && [doc.body, state.place.section('phases')].includes(doc.activeElement)) focusFirst();
  }
  function freshPhaseBox() {
    const box = doc.createElement('div');
    box.id = 'setup-phase-set';
    q('#setup-phase-set').replaceWith(box);
    return box;
  }
  function keepSet(set) {
    state.draft.phaseSet = set;
    state.phaseList = state.rule.cleanPhases(set.phases);
    state.measure = set.measure;
  }
  const phaseTemplate = () => (state.phaseSetup && state.phaseSetup.template) || null;
  // Whether the draft's phases are the space's own: not its template's, or with no template, any at all.
  const ownPhases = () => Boolean(state.phaseSetup) && (phaseTemplate() ? !samePhaseSet(state.draft.phaseSet, phaseTemplate()) : state.draft.phaseSet.phases.length > 0);
  // An edit of the set, before it is kept: the dates that go with it, and the question before a phase goes. Answers the set, or null.
  async function applyPhaseEdit({ kind, id, to, phase, set }) {
    const R = state.rule;
    const mine = state;
    const created = state.space.createdAt;
    if (['label', 'icon', 'color'].includes(kind)) return set;
    if (kind === 'remove') {
      const was = state.draft.phaseSet.phases.find((p) => p.id === id);
      const { named = 0 } = [...state.phaseSetup.phases, ...state.phaseSetup.gone].find((p) => p.id === id) || {};
      const ask = removeQuestion(was, { named, main: was.main === true && state.measure !== 'parallel' });
      if (ask && !await confirmDialog(ask)) return null;
      if (state !== mine) return null;
    }
    if (kind === 'back') {
      const back = withBack(state.draft.phaseSet, state.draft.phases, phase, { rule: R, created, template: phaseTemplate() });
      state.draft.phases = back.dates;
      sayIn('#setup-phases-status', back.lost ? `${phase.label} is not scheduled: its dates no longer fit.` : ''); // the editor says it is back
      return back.set;
    }
    if (kind === 'move') {
      const moved = R.movePhase(state.draft.phaseSet.phases, state.draft.phases, id, to, { created, measure: state.measure });
      if (moved.ok) { state.draft.phases = moved.dates; return { ...set, phases: moved.phases }; }
    }
    state.draft.phases = R.fitDates(set.phases, state.draft.phases, { measure: set.measure });
    sayIn('#setup-phases-status', '');
    return set;
  }
  // Skip and Unskip, in the row's menu: any phase but the first.
  function phaseMenu(p, i) {
    const skipped = Boolean((state.rule.cleanDates(state.draft.phases)[p.id] || {}).skipped);
    if (skipped) return [{ label: 'Unskip', icon: 'rotate-left', onPick: () => phaseUnskip(p.id) }];
    return i > 0 ? [{ label: 'Skip', icon: 'forward', onPick: () => phaseSkip(p.id) }] : [];
  }
  async function useTemplatePhases() {
    const t = phaseTemplate();
    const mine = state;
    if (!t || !await confirmDialog({ title: `Use the ${t.name} template's phases?`, message: `This ${spaceWord()}'s own phases are replaced. Dates stay on the phases both have.`, action: 'Use them' }) || state !== mine) return;
    const taken = templateSetOver(state.draft.phaseSet, state.draft.phases, t, { rule: state.rule, created: state.space.createdAt });
    state.draft.phases = taken.dates;
    keepSet(taken.set);
    state.phaseEditor.set(taken.set);
    refresh();
    q('#setup-phases-show').focus();
  }
  // Show phases, off: the Itinerary's days came from the main phase, so where that module is on it asks first.
  async function showPhases(box) {
    const mine = state;
    const off = !box.checked;
    if (off) {
      await state.optionsIn;
      if (state !== mine) return;
      const itinerary = (state.options.budgetModules || []).find((m) => m.id === 'travel');
      if (itinerary && !await confirmDialog({ title: 'Hide phases?', message: `The ${itinerary.displayName || itinerary.name} then shows its own days, from its first entry to its last.`, action: 'Hide' })) { if (state === mine) box.checked = true; return; }
      if (state !== mine) return;
    }
    state.draft.phasesOff = off;
    paintPhases();
    refresh();
  }
  // The switch, whose phases these are, and what shows with them.
  function paintPhaseFrame() {
    const { draft, phaseSetup } = state;
    q('#setup-phases-show').disabled = false;
    q('#setup-phases-show').checked = !draft.phasesOff;
    q('#setup-phases-loading').hidden = true;
    q('[data-section="phases"]').hidden = draft.phasesOff;
    const own = ownPhases();
    const t = phaseSetup.template;
    const following = t && t.phases.length ? `These are the ${t.name} template's phases. Change them and this ${spaceWord()} has its own.` : '';
    q('#setup-phases-source').textContent = own ? `This ${spaceWord()} has its own phases.` : following;
    q('#setup-phases-template').hidden = !own || !t;
    q('#setup-phases-whose').hidden = draft.phasesOff || !(own || following);
    const side = state.measure === 'parallel';
    q('#setup-phases-help').hidden = !state.phaseList.length;
    q('#setup-phases-hint').textContent = side ? 'Skip a phase to leave it out of the bars.' : 'Skip a phase to leave it out of the bar.';
    q('#setup-phases-more').textContent = side ? 'Give a phase dates to see if it is on pace.' : 'Each phase starts the day after the one before ends.';
    // Dates that no longer fit the set (side by side bars that overlap, put back in order): Save would be refused, so it is said here.
    const broken = brokenPhases();
    q('#setup-phases-broken').hidden = !broken;
    q('#setup-phases-broken').textContent = broken ? plainDays(broken, fmtDay) : '';
  }
  const brokenPhases = () => brokenBy(state.draft.phaseSet, state.draft.phases, { rule: state.rule, created: state.space.createdAt });
  const fmtDay = (d) => dayWords(d, { today: state.today });
  const phaseTimeline = () => state.rule.timelineOf(state.phaseList, state.draft.phases, { today: state.today, created: state.space.createdAt });
  const phaseRow = (id) => [...el.querySelectorAll('#setup-phase-list .phase-row')].find((li) => li.dataset.id === id) || null;
  const daysWord = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
  function paintPhases() {
    const list = q('#setup-phase-list');
    if (!list || !state.phaseSetup) return;
    paintPhaseFrame();
    const R = state.rule;
    const bands = phaseTimeline();
    const rows = rowsOf(bands, { rule: R });
    paintNow();
    // Side by side (the parallel measure, plan-progress-tracks.md step 4; plan-phase-pace.md decision 4): no Main and no Done switches
    // (what is stored stays); a row is its name, its own start and end (bars may overlap: Phases.barSpansOf, checked by problemOf under
    // parallel) and what its bar says (a skipped phase leaves the bars and has no dates).
    const side = state.measure === 'parallel';
    list.toggleAttribute('data-side', side);
    const own = side ? R.cleanDates(state.draft.phases) : null;
    for (const r of rows) {
      const row = phaseRow(r.id);
      if (!row) continue;
      if (side) {
        row.classList.remove('off', 'main');
        row.classList.toggle('skipped', r.skipped);
        row.querySelector('.phase-add').hidden = true;
        const span = own[r.id] && !own[r.id].skipped ? own[r.id] : {};
        const start = row.querySelector('input[data-edge="start"]');
        const end = row.querySelector('input[data-edge="end"]');
        row.querySelector('.phase-row-start').hidden = r.skipped;
        row.querySelector('.phase-row-end').hidden = r.skipped;
        start.disabled = r.skipped;
        end.disabled = r.skipped;
        start.value = span.start || '';
        end.value = span.end || '';
        if (span.end) start.max = span.end; else start.removeAttribute('max');
        if (span.start) end.min = span.start; else end.removeAttribute('min');
        start.removeAttribute('min');
        row.querySelector('.phase-row-days').textContent = span.start && span.end && span.end >= span.start ? daysWord(R.daysBetween(span.start, span.end) + 1) : '';
        row.querySelector('.phase-row-off').hidden = !r.skipped;
        row.querySelector('.phase-row-off-word').textContent = r.skipped ? 'Skipped' : '';
        continue;
      }
      for (const sel of ['.phase-row-start', '.phase-row-end']) row.querySelector(sel).hidden = false; // hidden side by side while skipped
      row.classList.toggle('off', !r.dated);
      row.classList.toggle('skipped', r.skipped);
      row.classList.toggle('main', r.main);
      const start = row.querySelector('input[data-edge="start"]');
      const end = row.querySelector('input[data-edge="end"]');
      start.value = r.start || '';
      end.value = r.end || '';
      start.disabled = !r.dated;
      end.disabled = !r.endEditable;
      if (r.minStart) start.min = r.minStart; else start.removeAttribute('min');
      if (r.maxStart) start.max = r.maxStart; else start.removeAttribute('max');
      if (r.minEnd) end.min = r.minEnd; else end.removeAttribute('min');
      row.querySelector('.phase-row-days').textContent = !r.dated ? '' : r.days !== null ? daysWord(r.days) : 'no end yet';
      row.querySelector('.phase-row-off').hidden = r.dated;
      row.querySelector('.phase-add').hidden = r.skipped;
      row.querySelector('.phase-row-off-word').textContent = r.skipped ? 'Skipped' : 'Not scheduled';
    }
    const nothing = rows.length > 0 && !side && !Object.values(R.cleanDates(state.draft.phases)).some((span) => !span.skipped);
    const first = q('#setup-phase-first');
    first.hidden = !nothing;
    paintDone();
    const firstDay = q('#setup-phase-first-day');
    if (nothing && !firstDay.value) firstDay.value = state.today || '';
  }
  // Which phase is now (Phases.statedBands, the strip's own rule): the rows' "now" and the "Today, ..." line. Painted apart from the
  // rows' fields, so a count arriving or a Done switch moves it without touching a date being typed. The server's states count
  // only under the measure it holds; side by side has no now.
  function paintNow() {
    const R = state.rule;
    const side = state.measure === 'parallel';
    const got = state.phaseStates && state.phaseStates.measure === state.measure ? state.phaseStates : null;
    const bands = R.statedBands(phaseTimeline(), state.today, side ? { measure: 'parallel' } : got);
    for (const b of bands) {
      const row = phaseRow(b.id);
      if (!row) continue;
      row.classList.toggle('current', b.current);
      row.querySelector('[data-phase-tag="now"]').hidden = !b.current;
    }
    const words = side ? '' : R.chipWords(bands, state.today);
    q('#setup-phases-now').textContent = words && state.today ? `Today, ${fmtDay(state.today)}: ${words}` : words;
  }
  // How the phases are measured (plan-templates-redesign.md, step 6): by dates as before, or by goals or progress, where
  // each phase shows what the server counts (GET /api/spaces/:id/phases) and a Done switch for a phase no goal or task names. The switch
  // acts at once, as the server holds it (PUT .../done), for an owner and a moderator.
  async function loadPhaseStates() {
    const mine = state;
    try {
      const answer = await api('GET', `/api/spaces/${encodeURIComponent(mine.space.id)}/phases`);
      if (state !== mine) return;
      mine.phaseStates = answer;
      paintDone();
      if (mine.phaseSetup) paintNow();
    } catch { /* the dates are still there */ }
  }
  function paintDone() {
    const note = q('#setup-phases-measure');
    const got = state && state.phaseStates;
    if (!note) return;
    if (state.measure === 'parallel') { paintBarsDone(note, got && got.measure === 'parallel' ? got : null); return; }
    // The server counts by the measure it holds: with another one picked here, what is done shows again after Save.
    if (!got || got.measure !== state.measure) {
      note.hidden = !['goals', 'progress'].includes(state.measure);
      note.textContent = note.hidden ? '' : state.rule.ruleWords(state.measure, { owner: word('owner'), moderator: word('moderator') });
      for (const box of el.querySelectorAll('#setup-phase-list .phase-row-done')) { box.hidden = true; box.closest('.phase-row').classList.remove('done'); }
      return;
    }
    const goals = got.measure === 'goals';
    note.hidden = got.measure !== 'goals' && got.measure !== 'progress';
    // The strip's own line (Phases.ruleWords), then what the switch is for.
    note.textContent = `${state.rule.ruleWords(got.measure, { owner: word('owner'), moderator: word('moderator') })} ${goals ? 'A phase no goal or task names has a Done switch.' : 'Switch a phase to Done when it is done.'}`;
    for (const p of got.phases || []) {
      const box = q(`.phase-row-done[data-done-for="${CSS.escape(p.id)}"]`);
      if (!box) continue;
      box.hidden = note.hidden || p.skipped === true; // a skipped phase has no Done switch
      if (box.hidden) continue;
      // Under goals the work decides a phase it names (no switch); under progress the switch decides, whatever work names it.
      const counted = goals && p.work && p.work.total > 0;
      box.innerHTML = counted
        ? `<span class="phase-row-count">${p.work.done} of ${p.work.total} done</span>${p.done ? ' <span class="sdk-chip-tag" data-tone="ok">Done</span>' : ''}`
        : `<label class="sdk-choice-row phase-row-switch"><span class="sdk-choice-text">Done</span><input type="checkbox" class="sdk-switch" role="switch" data-phase-done="${esc(p.id)}" aria-label="${esc(p.label)} is done"${p.done ? ' checked' : ''}></label>`;
      box.closest('.phase-row').classList.toggle('done', p.done === true);
    }
  }
  // Side by side: the note is the rule line ("Fills as work is done."), shown before the count is in; each row then says its bar's
  // words (Phases.phaseBars: "4 of 9", "done", "No work yet"), and has no Done switch.
  function paintBarsDone(note, got) {
    note.hidden = false;
    note.textContent = state.rule.ruleWords('parallel');
    // The bars read against the dates as edited (the draft) and today, so a bar's words say its pace as Save would make it.
    const bars = got ? state.rule.phaseBars(got, { phases: state.phaseList, dates: state.draft.phases, today: state.today }) : null;
    for (const box of el.querySelectorAll('#setup-phase-list .phase-row-done')) {
      const bar = bars ? bars.bars.find((b) => b.id === box.dataset.doneFor) : null;
      box.hidden = !bar || box.closest('.phase-row').classList.contains('skipped');
      box.innerHTML = bar && !box.hidden ? `<span class="phase-row-count">${esc(bar.words)}</span>` : '';
      box.closest('.phase-row').classList.remove('done');
    }
  }
  el.addEventListener('change', async (event) => {
    const box = event.target.closest && event.target.closest('[data-phase-done]');
    if (!box || !state) return;
    box.disabled = true;
    try {
      const answer = await api('PUT', `/api/spaces/${encodeURIComponent(state.space.id)}/phases/${encodeURIComponent(box.dataset.phaseDone)}/done`, { done: box.checked });
      state.phaseStates = answer;
      paintDone();
      paintNow();
      sayIn('#setup-phases-status', box.checked ? 'Marked done.' : 'Marked not done.');
      if (typeof state.opts.onPhaseStates === 'function') state.opts.onPhaseStates(answer);
    } catch (err) {
      box.checked = !box.checked;
      box.disabled = false;
      sayIn('#setup-phases-status', err.message);
    }
  });
  // A refusal's sentence by its row (and read out); an edit kept clears every row's.
  function phaseProblem(id, words) {
    for (const row of el.querySelectorAll('#setup-phase-list .phase-row')) {
      const mine = row.dataset.id === id ? words || '' : '';
      const p = row.querySelector('.phase-row-problem');
      p.textContent = mine;
      p.hidden = !mine;
      row.classList.toggle('has-problem', Boolean(mine));
      for (const d of row.querySelectorAll('.phase-date')) { if (mine) d.setAttribute('aria-invalid', 'true'); else d.removeAttribute('aria-invalid'); }
    }
  }
  function phaseAnswer(id, answer, said) {
    if (!answer.ok) {
      const words = plainDays(answer.problem, fmtDay);
      phaseProblem(id, words);
      sayIn('#setup-phases-status', words);
      paintPhases(); // the input snaps back
      return false;
    }
    state.draft.phases = answer.dates;
    phaseProblem(id, '');
    paintPhases();
    sayIn('#setup-phases-status', said(phaseTimeline()));
    refresh();
    return true;
  }
  const labelOf = (id) => (state.phaseList.find((p) => p.id === id) || { label: id }).label;
  // Side by side: one bar's own start or end set (or cleared with ''), nothing else moved; refused with problemOf's sentence under
  // parallel (an end before its start). The same PATCH saves it with Save.
  function barSet(id, edge, day) {
    const R = state.rule;
    const next = R.cleanDates(state.draft.phases);
    const span = { ...(next[id] || {}) };
    delete span.skipped;
    if (day) span[edge] = day; else delete span[edge];
    if (span.start || span.end) next[id] = span; else delete next[id];
    const problem = R.problemOf(state.phaseList, next, { measure: 'parallel', held: Object.keys(R.cleanDates(state.draft.phases)).filter((k) => k !== id) });
    return phaseAnswer(id, problem ? { ok: false, problem } : { ok: true, dates: next }, () => {
      const kept = next[id] || {};
      if (!day) return `${labelOf(id)} has no ${edge} now.`;
      return kept.start && kept.end ? `${labelOf(id)} runs ${fmtDay(kept.start)} to ${fmtDay(kept.end)}.` : `${labelOf(id)} ${edge === 'end' ? 'ends' : 'starts'} ${fmtDay(day)}.`;
    });
  }
  // One date set while the dates as they stand break the rule (brokenPhases): the rule would refuse every edit, the one that puts it
  // right too, so this day is taken as it is and what is still wrong stays said under the rows. An end that is not the phase's own is
  // the next dated phase's start.
  function looseSet(id, edge, day) {
    const R = state.rule;
    const dates = R.cleanDates(state.draft.phases);
    const i = state.phaseList.findIndex((p) => p.id === id);
    const own = edge === 'start' || state.phaseList[i].main || i === state.phaseList.length - 1;
    const after = own ? null : state.phaseList.slice(i + 1).find((p) => dates[p.id] && dates[p.id].start);
    const put = (key, change) => { const { skipped: _s, ...span } = { ...dates[key], ...change }; for (const k of Object.keys(span)) if (!span[k]) delete span[k]; if (Object.keys(span).length) dates[key] = span; else delete dates[key]; };
    if (own) put(id, { [edge]: day || '' });
    else if (after && day) put(after.id, { start: R.addDays(day, 1) });
    return phaseAnswer(id, { ok: true, dates }, () => `${labelOf(id)} ${edge === 'end' ? 'ends' : 'starts'} ${day ? fmtDay(day) : 'on no day'}.`);
  }
  function phaseSet(id, edge, day) {
    if (state.measure === 'parallel') return barSet(id, edge, day);
    if (brokenPhases()) return looseSet(id, edge, day);
    const created = state.space.createdAt;
    return phaseAnswer(id, state.rule.setPhaseDate(state.phaseList, state.draft.phases, id, edge, day, { created }), (bands) => {
      const me = bands.find((b) => b.id === id);
      if (edge === 'end' && !me.end) return `${me.label} has no end now.`;
      if (edge === 'end' && !bands.some((b, k) => k > bands.indexOf(me) && b.dated)) return `${me.label} runs ${fmtDay(me.start)} to ${fmtDay(me.end)}.`;
      return `${me.label} ${edge === 'end' ? 'ends' : 'starts'} ${fmtDay(edge === 'end' ? me.end : me.start)}.`;
    });
  }
  function phaseSkip(id) {
    // Side by side the dates are not read, so a skip touches no other phase's: only this one is marked skipped (and so while the dates
    // don't fit: looseSet).
    const answer = state.measure === 'parallel' || brokenPhases()
      ? { ok: true, dates: { ...state.rule.cleanDates(state.draft.phases), [id]: { skipped: true } } }
      : state.rule.skipPhase(state.phaseList, state.draft.phases, id, { created: state.space.createdAt });
    const ok = phaseAnswer(id, answer, () => `${labelOf(id)} is skipped.`);
    if (ok) state.phaseEditor.focus(id, 'menu');
  }
  function phaseUnskip(id) {
    const side = state.measure === 'parallel';
    const ok = phaseAnswer(id, state.rule.unskipPhase(state.phaseList, state.draft.phases, id), () => (side ? `${labelOf(id)} is back.` : `${labelOf(id)} is back, not scheduled.`));
    if (ok && side) state.phaseEditor.focus(id, 'menu');
    else if (ok) phaseRow(id)?.querySelector('.phase-add')?.focus();
  }
  function phaseAdd(id) {
    const ok = phaseAnswer(id, state.rule.addDatesFor(state.phaseList, state.draft.phases, id, { created: state.space.createdAt, today: state.today }), (bands) => {
      const me = bands.find((b) => b.id === id);
      return `${me.label} ${me.end ? `is ${fmtDay(me.start)} to ${fmtDay(me.end)}` : `starts ${fmtDay(me.start)}`}.`;
    });
    if (ok) phaseRow(id)?.querySelector('input[data-edge="start"]')?.focus();
  }
  // A date input keeps its edit when its value is a whole day that differs from the row's (Chromium fires change on
  // every keystroke in the year: those wait for the fourth digit, Enter or leaving), as the sheet's do.
  function wirePhaseInput(input) {
    const current = () => {
      if (state.measure === 'parallel') { const span = state.rule.cleanDates(state.draft.phases)[input.dataset.id]; return (span && span[input.dataset.edge]) || ''; }
      const me = phaseTimeline().find((b) => b.id === input.dataset.id);
      return me && me.dated ? (input.dataset.edge === 'end' ? me.end || '' : me.start) : '';
    };
    const tryKeep = ({ typing = false } = {}) => {
      if (!state) return; // the panel closed under it: its input leaves with it
      const v = input.value;
      if (!state.rule.isDay(v)) {
        // An emptied end gives the end up (open-ended again), on leaving or Enter only, as the sheet does.
        if (!typing && v === '' && (input.dataset.edge === 'end' || state.measure === 'parallel') && current() !== '') phaseSet(input.dataset.id, input.dataset.edge, '');
        else if (!typing) paintPhases();
        return;
      }
      if (typing && Number(v.slice(0, 4)) < 1000) return;
      if (v === current()) return;
      phaseSet(input.dataset.id, input.dataset.edge, v);
    };
    input.addEventListener('change', () => tryKeep({ typing: true }));
    input.addEventListener('blur', () => tryKeep());
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); tryKeep(); } });
  }
  function phaseStartFirst() {
    const day = q('#setup-phase-first-day').value;
    if (!state.phaseList.length || !state.rule.isDay(day)) { sayIn('#setup-phases-status', 'Pick a day to start on.'); return; }
    if (phaseSet(state.phaseList[0].id, 'start', day)) phaseRow(state.phaseList[0].id)?.querySelector('input[data-edge="end"]')?.focus();
  }

  // --- Delete: the bar's, with its own question there (action-bar.js), at once, not part of the draft ---
  // Refused: the bar says the server's sentence and keeps its question open (onDelete throws).
  async function deleteSpace() {
    if (!state || state.saving) return false;
    const { space, opts } = state;
    state.saving = true;
    el.classList.add('saving');
    try {
      await api('DELETE', `/api/spaces/${encodeURIComponent(space.id)}`);
    } catch (err) {
      if (state) { state.saving = false; el.classList.remove('saving'); }
      throw new Error((err && err.message) || 'It was not deleted.');
    }
    const onDeleted = opts.onDeleted;
    close();
    if (typeof onDeleted === 'function') onDeleted(space);
  }

  // --- the invite and the guest link: actions, at once ---
  async function linkAction(run, okWords) {
    try {
      await run();
      if (okWords) sayIn('#setup-links-status', okWords);
      if (typeof state?.opts.onLinks === 'function') state.opts.onLinks(state.space);
    } catch (err) {
      sayIn('#setup-links-status', err.message || 'That did not work.');
    }
  }
  async function copyText(value) {
    try {
      await doc.defaultView.navigator.clipboard.writeText(value);
      sayIn('#setup-links-status', 'Copied.');
    } catch {
      doc.defaultView.prompt('Copy this:', value);
    }
  }
  async function setGuestLink(body) {
    const id = encodeURIComponent(state.space.id);
    await linkAction(async () => {
      const answer = body === null ? await api('DELETE', `/api/spaces/${id}/guest-link`) : await api('POST', `/api/spaces/${id}/guest-link`, body);
      if (state && answer && answer.space) {
        state.links = { guestToken: answer.space.guestToken || null, allowGuests: answer.space.allowGuests !== false };
        paintGuestLink();
      }
    }, body === null ? 'The link is off.' : body.regenerate ? 'A new link; the old one no longer works.' : 'The link is on.');
  }

  function wire() {
    const field = (sel, key) => { const f = q(sel); if (f) f.addEventListener('input', () => { state.draft[key] = f.value; }); };
    const name = q('#setup-name');
    if (name) name.addEventListener('input', () => { state.draft.name = name.value; if (state.opts.nameInput) state.opts.nameInput.value = name.value; });
    field('#setup-description', 'description');
    field('#setup-welcome', 'welcomeNote');
    const welcome = q('#setup-welcome');
    if (welcome) welcome.addEventListener('input', countWelcome);
    q('#setup-welcome-how')?.addEventListener('click', (event) => {
      const b = event.target.closest('[data-value]');
      if (!b) return;
      state.draft.welcomeShow = b.dataset.value;
      paintHow();
      refresh();
    });
    const every = q('#setup-welcome-every');
    if (every) {
      every.addEventListener('input', () => { state.draft.welcomeEvery = every.value; refresh(); });
      every.addEventListener('focus', () => { // typing a count means "every N visits"
        if (state.draft.welcomeShow !== 'every') { state.draft.welcomeShow = 'every'; paintHow(); refresh(); }
      });
    }
    // Preview: the real welcome dialog, for the draft as it stands (it marks nothing seen and asks the server for nothing).
    if (welcome) writePreview(q('#setup-welcome-field'), { textarea: welcome, launch: (text) => previewWelcome(text, { title: `Welcome to ${state.space.name}` }), empty: 'No note yet.', idPrefix: 'setup-welcome' });
    field('#setup-link', 'link');
    const template = q('#setup-template');
    if (template) template.addEventListener('change', () => { state.draft.template = template.value; paintTemplate(); paintOpensOn(); refresh(); });
    const opensOn = q('#setup-opens-on');
    if (opensOn) opensOn.addEventListener('change', () => { state.draft.opensOn = opensOn.value || null; paintOpensOn(); });
    const profile = q('#setup-profile');
    if (profile) profile.addEventListener('change', () => { state.draft.profile = profile.value; });
    // A new object on each edit, so the draft never shares one with `before`.
    const budgetAmount = q('#setup-budget-amount');
    // A bad entry (`12-3`, `1e`) reads as '' with validity.badInput: kept as `bad`, never as an empty field (which clears).
    if (budgetAmount) budgetAmount.addEventListener('input', () => {
      const bad = Boolean(budgetAmount.validity && budgetAmount.validity.badInput);
      const { bad: _was, ...rest } = state.draft.budget || {};
      state.draft.budget = { ...rest, amount: budgetAmount.value.trim(), ...(bad ? { bad: true } : {}) };
    });
    const budgetCurrency = q('#setup-budget-currency');
    if (budgetCurrency) budgetCurrency.addEventListener('change', () => { state.draft.budget = { ...state.draft.budget, currency: budgetCurrency.value }; });
    const cal = q('#setup-publish-calendar');
    if (cal) cal.addEventListener('change', () => { state.draft.publishCalendar = cal.checked; });
    for (const [id, which] of [['#setup-open', 'open'], ['#setup-entry-accounts', 'accounts'], ['#setup-entry-guests', 'visiting']]) {
      const box = q(id);
      if (box) box.addEventListener('change', () => { Object.assign(state.draft, withEntrySwitch(state.draft, which, box.checked)); paintEntry(); });
    }
    const askBox = q('#setup-request-access');
    if (askBox) askBox.addEventListener('change', () => { state.draft.requestAccess = askBox.checked; });
    const guests = q('#setup-allow-guests');
    if (guests) guests.addEventListener('change', () => { state.draft.allowGuests = guests.checked; paintEntry(); paintGuestLink(); });
    const seeHidden = q('#setup-guests-see-hidden');
    if (seeHidden) seeHidden.addEventListener('change', () => { state.draft.guestsSeeHidden = seeHidden.checked; });
    const members = q('#setup-members');
    if (members) members.addEventListener('change', (event) => {
      if (event.target.type !== 'checkbox') return;
      // Save sends the whole list, so whoever has no row (the agents) stays in it (the server drops one whose person is taken off).
      const rows = [...members.querySelectorAll('input[data-member]')];
      const shown = new Set(rows.map((i) => i.dataset.member));
      state.draft.members = [...rows.filter((i) => i.checked).map((i) => i.dataset.member), ...state.draft.members.filter((k) => !shown.has(k))];
      const role = [...members.querySelectorAll('[data-role-of]')].find((r) => r.dataset.roleOf === event.target.dataset.member);
      if (role) role.hidden = !event.target.checked;
    });
    // A role picked: part of the draft, sent with Save.
    if (members) members.addEventListener('click', (event) => {
      const part = event.target.closest('.mf-switch-btn');
      if (!part) return;
      pickSegment(part.parentElement, part.dataset.value);
      state.draft.levels = { ...state.draft.levels, [part.closest('[data-role-of]').dataset.roleOf]: part.dataset.value };
      refresh();
    });
    const joinAs = q('#setup-join-as');
    if (joinAs) joinAs.addEventListener('click', (event) => {
      const part = event.target.closest('.mf-switch-btn');
      if (!part) return;
      state.draft.joinAs = part.dataset.value;
      paintEntry();
      refresh();
    });

    const tones = q('#setup-tone');
    if (tones) {
      q('#setup-tone-default').addEventListener('click', () => pickTone(null));
      if (!toneWatched) { toneWatched = true; document.addEventListener('app:theme', () => { if (state) paintTone(); }); } // light or dark, or another theme: its own eight quick picks
    }

    const file = q('#setup-picture-file');
    if (file) file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      if (state.image.url) URL.revokeObjectURL(state.image.url);
      state.image = { file: f, url: URL.createObjectURL(f), remove: false };
      paintPicture();
    });
    const remove = q('#setup-picture-remove');
    if (remove) remove.addEventListener('click', () => {
      if (state.image.url) URL.revokeObjectURL(state.image.url);
      state.image = { file: null, url: '', remove: true };
      paintPicture();
      q('.setup-picture-pick input').focus();
    });

    const invite = q('#setup-make-invite');
    if (invite) {
      invite.addEventListener('click', () => {
        // An invite link works once, so a new one replaces the one shown: the old one goes at once, before the answer.
        q('#setup-invite-row').hidden = true;
        q('#setup-invite-link').textContent = '';
        return linkAction(async () => {
          const { invite: made } = await api('POST', '/api/invites', { spaces: [state.space.id] });
          q('#setup-invite-link').textContent = made.url;
          q('#setup-invite-row').hidden = false;
          q('#setup-make-invite-label').textContent = 'Generate another link';
        }, 'Invite link made.');
      });
      q('#setup-invite-copy').addEventListener('click', () => copyText(q('#setup-invite-link').textContent));
      q('#setup-guest-link-on').addEventListener('click', () => setGuestLink({}));
      q('#setup-guest-link-new').addEventListener('click', () => setGuestLink({ regenerate: true }));
      q('#setup-guest-link-off').addEventListener('click', () => setGuestLink(null));
      q('#setup-guest-link-copy').addEventListener('click', () => copyText(q('#setup-guest-link-value').textContent));
    }

    const show = q('#setup-phases-show');
    if (show) {
      show.addEventListener('change', () => showPhases(show));
      q('#setup-phases-template').addEventListener('click', useTemplatePhases);
      q('[data-section="phases"]').addEventListener('click', (event) => {
        const add = event.target.closest('.phase-add');
        if (add) phaseAdd(add.closest('.phase-row').dataset.id);
      });
      q('#setup-phase-first-go').addEventListener('click', phaseStartFirst);
      q('#setup-phase-first-day').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); phaseStartFirst(); } });
    }
    // Your pictures: Profile's tab of per-space pictures (its address, set here rather than in the markup).
    const pictures = q('#setup-you-pictures');
    if (pictures) pictures.href = PROFILE_PICTURES;
    // Tabs: the page's Manage tabs sheet (public/manage-tabs.js), over the panel; it saves on its own.
    const sheet = q('#setup-manage-tabs');
    if (sheet) sheet.addEventListener('click', () => { if (typeof state.opts.manageTabs === 'function') state.opts.manageTabs(); });
    // Remember the last tab I used: the shared switch (tab-row.js), the one the Manage tabs sheet draws too.
    const rememberFor = state.space.id;
    state.paintRemember = wireRemember({
      root: el, prefix: 'setup-remember', spaceId: rememberFor, request: api,
      current: () => Boolean(state) && state.space.id === rememberFor,
      onValue: (v) => { state.remember = v; },
      onSaved: () => { if (typeof deps.onLayouts === 'function') deps.onLayouts(rememberFor); },
    });
    state.paintRemember(state.remember);
    const copy = q('#setup-copy-mine');
    if (copy) copy.addEventListener('click', () => copyMine(copy));
    const reset = q('#setup-reset-tabs');
    if (reset) reset.addEventListener('click', () => resetTabs());
    const ai = q('#setup-ai-off');
    if (ai) ai.addEventListener('change', () => { state.draft.aiOff = !ai.checked; });
    const agents = q('#setup-agents-on');
    if (agents) agents.addEventListener('change', () => { state.draft.agentsOff = !agents.checked; });
    wireAiSees();
    wireCall();
    const content = q('#setup-content-layout');
    if (content) {
      content.addEventListener('click', layoutsEvent);
    }
  }
  // Any edit in the panel: Save and the dots follow what changed (once, here; the panel is drawn again on each open).
  el.addEventListener('input', () => refresh());
  el.addEventListener('change', () => refresh());
  el.addEventListener('click', () => refresh()); // Remove picture and the like
  // Escape: the bar's Delete question first (Keep), else Cancel, which asks "Discard your changes?" when something changed.
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !state) return;
    event.preventDefault();
    event.stopPropagation();
    state.bar.requestCancel();
  });

  // What would be sent now: the draft against what was, the name from the bar's input for an owner, and for a moderator
  // only the fields the server lets them send.
  function patchNow() {
    const { draft, before, opts } = state;
    const name = opts.nameInput && state.owner ? opts.nameInput.value : draft.name;
    const patch = setupPatch(before, { ...draft, name }, { phaseIds: state.phaseList.map((p) => p.id), templateSet: phaseTemplate() });
    if (!state.owner) for (const k of Object.keys(patch)) if (!MODERATOR_FIELDS.includes(k)) delete patch[k];
    return patch;
  }
  const imageChanged = () => Boolean(state.image.file) || Boolean(state.image.remove && state.space.hasImage);
  // The modules whose settings were changed here: [{ id, name, values }] (module-settings.js, its draft mode, one answer per
  // module place), for the space's settings and for the person's own.
  const changesOf = (answers) => (state ? [...answers.values()].flatMap((a) => (a ? a.changes() : [])) : []);
  const moduleChanges = () => changesOf(state.spaceAnswers);
  const personChanges = () => changesOf(state.personAnswers);
  function dirtyNow() {
    const modules = [...moduleChanges(), ...personChanges()].map((c) => c.id).concat(fixedChanges().map((c) => c.row.module));
    const roles = state.owner && levelChanges(state.before, state.draft).length ? { levels: true } : {};
    return dirtyTabs({ ...patchNow(), ...callPatchNow(), ...roles }, { image: imageChanged(), modules, tabs: state.tabs, homes: state.homes });
  }
  // Whether something would be lost on Cancel: the PATCH has something in it, a picture was chosen or removed, or a
  // module's settings changed.
  function isDirty() {
    if (!state) return false;
    return Object.keys(patchNow()).length > 0 || Object.keys(callPatchNow()).length > 0 || levelChanges(state.before, state.draft).length > 0 || imageChanged() || moduleChanges().length > 0 || personChanges().length > 0 || fixedChanges().length > 0;
  }

  // What the panel draws comes from the server: the space's whole record and the accounts (an owner's tabs), the
  // published calendar's switch, Opens with's choices and the layouts. A field not touched while it was asked is set
  // from the answer.
  function takeServerSpace(record) {
    const fresh = beforeOf(record);
    for (const k of Object.keys(fresh)) {
      if (sameValue(state.draft[k], state.before[k])) {
        state.draft[k] = Array.isArray(fresh[k]) ? [...fresh[k]] : k === 'tabs' ? tabsWhole(fresh[k]) : k === 'phases' ? datesCopy(fresh[k]) : k === 'budget' || k === 'call' ? { ...fresh[k] } : fresh[k];
        state.before[k] = fresh[k];
      }
    }
    state.space = { ...state.space, ...record };
    state.links = { guestToken: record.guestToken || null, allowGuests: record.allowGuests !== false };
  }
  // The call's stored values and the one in force are known: the Call section shows (paintCall).
  function takeCall(record, lookCall) {
    state.lookCall = lookCall;
    const fresh = callOf(record.call);
    if (sameValue(state.draft.call, state.before.call)) state.draft.call = { ...fresh };
    state.before.call = fresh;
    state.callIn = true;
    paintCall();
  }
  // A moderator's own answer for the space ({ id, phases, budget }) holds the stored budget and
  // nothing else of the record, so only the budget (and whether agents may work here) is taken from it; the module list they may use is loadOptions'.
  async function loadModeratorParts(space) {
    let lookCall = null;
    let phaseSetup = null;
    let placed = null; // `agents` beside the space: who works here
    const record = await api('GET', `/api/spaces/${encodeURIComponent(space.id)}`).then((r) => { lookCall = r.look && r.look.call ? r.look.call : null; phaseSetup = r.phaseSetup || null; placed = Array.isArray(r.agents) ? r.agents : []; return r.space; }).catch(() => null);
    if (!state || state.space.id !== space.id) return;
    takePhaseSetup(phaseSetup, record && record.phases);
    if (!record) return;
    takeCall(record, lookCall); // the stored target is not known: the Budget section stays hidden rather than risk replacing it
    paintTemplateSeen(record);
    if (!state || state.space.id !== space.id) return;
    const fresh = budgetText(record.budget);
    if (sameValue(state.draft.budget, state.before.budget)) { state.draft.budget = { ...fresh }; state.before.budget = fresh; }
    state.spaceAgents = placed || [];
    const refuses = record.agentsOff === true;
    if (state.draft.agentsOff === state.before.agentsOff) state.draft.agentsOff = refuses;
    state.before.agentsOff = refuses;
    if (q('#setup-budget-currency')) state.currencies = await api('GET', '/api/currencies').then((r) => r.currencies || null).catch(() => null);
    if (!state || state.space.id !== space.id) return;
    state.ownerPartsIn = true;
    paintAgents();
    fillFields();
    refresh();
  }
  // Waiting to come in: the pending requests for this space (owners and the admin), each with Approve and Deny. Names are
  // drawn as text. A decision is not part of Save: it goes at once, then the list is read again.
  const agoText = (at) => {
    const m = Math.max(0, Math.round((Date.now() - Number(at)) / 60000));
    if (!Number.isFinite(m)) return '';
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    if (m < 1440) return `${Math.round(m / 60)} h ago`;
    return `${Math.round(m / 1440)} d ago`;
  };
  // The Join as field of one request. What is picked is kept by the request, so the list read again (another one answered) keeps it.
  function joinAsField(id) {
    if (!state.waitingLevels.has(id)) state.waitingLevels.set(id, state.before.joinAs);
    const field = doc.createElement('div');
    field.className = 'sdk-field setup-waiting-join';
    field.innerHTML = `<span class="sdk-label" id="setup-waiting-join-${esc(id)}">Join as</span>${segmentedHtml({ id: `setup-waiting-as-${id}`, labelledBy: `setup-waiting-join-${id}`, choices: levelChoices(word, JOIN_LEVELS), value: state.waitingLevels.get(id) })}`;
    field.addEventListener('click', (event) => {
      const part = event.target.closest('.mf-switch-btn');
      if (!part || !state) return;
      pickSegment(part.parentElement, part.dataset.value);
      state.waitingLevels.set(id, part.dataset.value);
    });
    return field;
  }
  // Someone approved is in the space now: they join the list above with their role, in the draft and in what was alike, so a later
  // Save, which sends the whole list, keeps them.
  async function takeApproved(space) {
    const [record, users] = await Promise.all([
      api('GET', `/api/spaces/${encodeURIComponent(space.id)}`).then((r) => r.space).catch(() => null),
      api('GET', '/api/users').then((r) => r.users || null).catch(() => null),
    ]);
    if (!record || !users || !state || state.space.id !== space.id) return;
    const came = (record.members || []).filter((k) => !state.before.members.includes(k));
    const levels = levelsOf(users, space.id);
    const theirs = Object.fromEntries(came.filter((k) => levels[k]).map((k) => [k, levels[k]]));
    state.users = users;
    state.before.members = [...state.before.members, ...came];
    state.draft.members = [...new Set([...state.draft.members, ...came])];
    state.before.levels = { ...levels, ...state.before.levels, ...theirs };
    state.draft.levels = { ...levels, ...state.draft.levels, ...theirs };
    paintMembers();
    refresh();
  }
  async function loadWaiting() {
    const box = q('#setup-waiting');
    const space = state && state.space;
    if (!box || !space) return;
    const say = (text, bad = false) => { const f = q('#setup-waiting-status'); if (f) { f.textContent = text; f.classList.toggle('error', bad); } };
    let rows;
    try {
      rows = (await api('GET', `/api/spaces/${encodeURIComponent(space.id)}/access-requests`)).requests || [];
    } catch (err) {
      if (!state || state.space.id !== space.id) return;
      box.replaceChildren();
      say(err.message || "Couldn't load the list.", true);
      return;
    }
    if (!state || state.space.id !== space.id || !q('#setup-waiting')) return;
    box.replaceChildren();
    if (!rows.length) {
      const p = doc.createElement('p');
      p.className = 'sdk-hint';
      p.textContent = 'Nobody is waiting.';
      box.append(p);
      return;
    }
    const ul = doc.createElement('ul');
    ul.className = 'setup-waiting';
    for (const r of rows) {
      const li = doc.createElement('li');
      li.className = 'setup-waiting-row';
      const who = doc.createElement('span');
      who.className = 'setup-waiting-who';
      const name = doc.createElement('strong');
      name.textContent = r.name;
      const when = doc.createElement('span');
      when.className = 'sdk-hint';
      when.textContent = agoText(r.at);
      who.append(name, when);
      const actions = doc.createElement('span');
      actions.className = 'setup-waiting-actions';
      // Join as: the role an account comes in at, starting at the space's New people join as. A guest has none.
      const join = r.kind === 'account' ? joinAsField(r.id) : null;
      const decide = async (decision, buttons) => {
        buttons.forEach((b) => { b.disabled = true; });
        say('');
        try {
          await api('POST', `/api/spaces/${encodeURIComponent(space.id)}/access-requests/${encodeURIComponent(r.id)}`, { decision, ...(join && decision === 'approve' ? { level: state.waitingLevels.get(r.id) } : {}) });
          if (join && decision === 'approve') takeApproved(space);
        } catch (err) {
          say(err.message || "Couldn't save that. Try again.", true); // a 409 (already answered) and a 429 read as the server says them
        }
        loadWaiting();
      };
      const button = (label, icon, cls, decision) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.dataset.decision = decision;
        const i = doc.createElement('i');
        i.className = `fa-solid ${icon} fa-fw`;
        i.setAttribute('aria-hidden', 'true');
        b.append(i, doc.createTextNode(` ${label}`));
        b.addEventListener('click', () => decide(decision, [...actions.querySelectorAll('button')]));
        return b;
      };
      actions.append(button('Approve', 'fa-check', 'btn btn-small btn-primary', 'approve'), button('Deny', 'fa-xmark', 'btn btn-small', 'deny'));
      li.append(who, ...(join ? [join] : []), actions);
      ul.append(li);
    }
    box.append(ul);
  }
  async function loadOwnerParts(space) {
    const id = encodeURIComponent(space.id);
    let lookCall = null; // the call as it is in force now (the template's, then this space's own): GET's `look.call`
    let phaseSetup = null;
    const [record, users, installed, ai, templates] = await Promise.all([
      api('GET', `/api/spaces/${id}`).then((r) => { lookCall = r.look && r.look.call ? r.look.call : null; phaseSetup = r.phaseSetup || null; return r.space; }).catch(() => null),
      api('GET', '/api/users').then((r) => r.users || []).catch(() => []),
      api('GET', '/api/modules').then((r) => r.modules || []).catch(() => null),
      api('GET', '/api/ai').then((r) => r.ai || null).catch(() => null),
      loadTemplateChoices(api),
    ]);
    if (!state || state.space.id !== space.id) return;
    if (record) { takeServerSpace(record); takeCall(record, lookCall); }
    takePhaseSetup(phaseSetup, record && record.phases);
    // Guests from the sign-in page does something only while the host's guest sign-in is on; the environment's name is in the second switch.
    const branding = await api('GET', '/api/branding').catch(() => ({}));
    if (!state || state.space.id !== space.id) return;
    state.door = Boolean(branding.guestDoor);
    state.templates = templates;
    state.environmentName = typeof branding.environmentName === 'string' ? branding.environmentName.trim() : '';
    paintEntry();
    if (q('#setup-budget-currency')) state.currencies = await api('GET', '/api/currencies').then((r) => r.currencies || null).catch(() => null);
    if (!state || state.space.id !== space.id) return;
    state.users = users;
    state.before.levels = levelsOf(users, space.id);
    state.draft.levels = { ...state.before.levels };
    state.installed = installed;
    state.ownerPartsIn = true; // the stored budget is known now: the Budget section may show (paintBudgetSection)
    fillFields();
    loadWaiting();
    // Use AI is for an environment where AI Assistant is on and set up: then the AI section's row shows (asked for by
    // the address before this was known, it opens now).
    const aiOn = Boolean(ai) && ai.moduleOn !== false && Boolean(ai.active) && ai.active.provider !== 'none';
    const aiSection = q('[data-section="ai"]');
    if (aiSection) aiSection.hidden = !aiOn;
    const seesSection = q('[data-section="ai-sees"]');
    if (seesSection) seesSection.hidden = !aiOn;
    if (state.tabs.includes('ai')) {
      state.place.setShown('ai', aiOn);
      if (aiOn && state.askedTab === 'ai' && state.tab !== 'ai') select('ai');
    }
    state.envSees = fullSees(ai && ai.sees);
    paintAiSees();
    refresh();
    loadCalendarSwitch(space);
  }
  // For the whole environment (an owner's): each module place names the settings of its module kept one level up, with a
  // link to the module in Manage (the plan's lean: a link, never a copy). A Fixed Workspace switch drawn in the place is
  // not named again. Painted as each place is made, once the list is in.
  async function loadEnvironmentSettings(space) {
    const list = await api('GET', '/api/module-settings/environment').then((r) => r.modules || []).catch(() => null);
    if (!state || state.space.id !== space.id || !list) return;
    state.envModules = list;
    for (const id of state.modulePlaces.keys()) paintUp(id);
  }
  function paintUp(id) {
    if (!state || !state.envModules) return;
    const m = state.envModules.find((x) => x.id === id);
    const section = state.place.section(moduleTab(id));
    if (!m || !section) return;
    const drawn = new Set((state.fixedRows || []).filter((r) => r.module === id && r.scope === 'environment').map((r) => r.key));
    const labels = (m.settings || []).filter((d) => !drawn.has(d.key) && d.type !== 'note').map((d) => String(d.label || d.key));
    const group = section.querySelector('[data-section="module-up"]');
    if (!group) return;
    group.hidden = !labels.length;
    if (!labels.length) return;
    const list = labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0];
    group.querySelector('[data-up-words]').textContent = `${list}: set in Manage.`;
    group.querySelector('[data-up-link]').href = `/admin#modules/${encodeURIComponent(id)}`;
  }
  // The modules' own settings (module-settings.js in its draft mode, no Save on each: the panel's Save sends them), each in
  // its module's place: the space's under For everyone here (GET /api/module-settings/space, the server's say on who may
  // set them), and the person's own of a module that is on here under Just for you (GET /api/module-settings/person). Each
  // list is read once and each module drawn from it in its own place (renderModuleSettings' `modules`).
  async function loadModuleSettings(space) {
    if (typeof deps.renderModuleSettings !== 'function') return;
    const read = (scope) => api('GET', `/api/module-settings/${scope}${scope === 'space' ? `?space=${encodeURIComponent(space.id)}` : ''}`).then((r) => r.modules || []).catch(() => []);
    const [here, mine] = await Promise.all([read('space'), read('person'), state.optionsIn]);
    if (!state || state.space.id !== space.id) return;
    const onHere = new Set((state.options.budgetModules || []).map((m) => m.id)); // the modules on in this space for this person
    const draw = async (m, scope) => {
      const section = modulePlace(m.id, m.name, m.icon);
      const box = section && section.querySelector(scope === 'space' ? `[data-settings-of="${CSS.escape(m.id)}"]` : `[data-person-of="${CSS.escape(m.id)}"]`);
      if (!box) return;
      const answer = await deps.renderModuleSettings(box, { scope, space: space.id, draft: true, heading: false, modules: [m], onChange: () => refresh() }).catch(() => null);
      if (!state || state.space.id !== space.id || !answer) return;
      (scope === 'space' ? state.spaceAnswers : state.personAnswers).set(m.id, answer);
      showGroup(m.id, scope === 'space' ? 'module-everyone' : 'module-you');
      // Back from GitHub (space.js asks for `follows`): the place of the module whose follow control this is.
      if (state.askedTab === 'follows' && !state.picked && box.querySelector('[data-follows]')) select(moduleTab(m.id));
    };
    for (const m of here) await draw(m, 'space');
    for (const m of mine.filter((x) => onHere.has(x.id))) await draw(m, 'person');
    if (!state || state.space.id !== space.id) return;
    refresh();
  }
  // The space's place in the published calendar (plan-space-calendars.md, section 2): shown only while an owner has
  // turned publishing on and the module whose events it carries is on, in that module's place.
  async function loadCalendarSwitch(space) {
    try {
      const settings = await api('GET', '/api/settings').then((r) => r.settings || {});
      if (!state || state.space.id !== space.id) return;
      const mods = state.installed || [];
      const m = mods.find((x) => x.sharing === true && x.sharingReasons && 'publishedCalendar' in x.sharingReasons);
      const group = q('[data-section="calendar"]');
      if (!group || settings.publishedCalendar !== true || !(m && m.enabled)) return;
      const place = modulePlace(m.id, m.displayName || m.name, m.icon || 'calendar');
      const slot = place && place.querySelector('[data-slot="fields"]');
      if (!slot) return;
      slot.appendChild(group);
      group.hidden = false;
      showGroup(m.id, 'module-everyone');
      state.homes.publishCalendar = moduleTab(m.id);
    } catch {
      /* the switch stays parked */
    }
  }

  async function loadOptions() {
    const { space } = state;
    const asks = true; // Layout's rows and the module places both need them, for an owner and a moderator alike
    const [answer, layouts] = await Promise.all([
      asks ? api('GET', `/api/modules/for-space?space=${encodeURIComponent(space.id)}`).catch(() => ({})) : Promise.resolve({}),
      asks ? api('GET', `/api/spaces/${encodeURIComponent(space.id)}/layouts`).catch(() => ({})) : Promise.resolve({}),
    ]);
    if (!state || state.space.id !== space.id) return;
    state.options = {
      modules: (answer.modules || []).filter((m) => !m.canvas || m.canvas.menu !== false),
      builtin: answer.builtin || [],
      budgetModules: answer.modules || [], // a moderator's list for the Budget section (an owner has GET /api/modules)
    };
    // This person's own Remember the last tab I used (left out for a guest).
    state.remember = typeof layouts.rememberLast === 'boolean' ? layouts.rememberLast : null;
    if (state.paintRemember) state.paintRemember(state.remember);
    // The server's own view is the freshest: the presence record may lag a save by someone else. The owner's tabs as the server holds them, whole; a draft the person already changed is left alone.
    if (layouts.tabs && sameValue(state.draft.tabs, state.before.tabs)) {
      state.before.tabs = tabsWhole(layouts.tabs);
      state.draft.tabs = tabsWhole(layouts.tabs);
    }
    // Conference's place is named as the environment names the module (a template may theme it).
    const conference = (state.options.builtin || []).find((b) => b && b.id === 'conference');
    const confName = conference && (conference.displayName || conference.name);
    if (confName && state.place.section(moduleTab('conference'))) {
      state.place.setLabel(moduleTab('conference'), confName);
      state.place.section(moduleTab('conference')).querySelector('.sdk-place-title').textContent = confName;
      state.place.section(moduleTab('conference')).querySelector('.sdk-place-lede').textContent = moduleLede(confName);
      state.modulePlaces.set('conference', confName);
    }
    state.layouts = { read: Array.isArray(layouts.system), system: Array.isArray(layouts.system) ? layouts.system : [], shared: Array.isArray(layouts.shared) ? layouts.shared : [], canSetDefault: layouts.canSetDefault !== false, canShare: layouts.canShare === true, resetTabs: layouts.resetTabs === true, tabsBehind: layouts.tabsBehind === true };
  }

  function open(opts) {
    if (state) close();
    const space = opts.space;
    const tabs = setupTabs({ owner: opts.owner, moderator: opts.moderator });
    if (!tabs.length) return false;
    const before = beforeOf(space);
    state = {
      space, tabs, tab: null, opts, owner: Boolean(opts.owner), before, draft: copyOf(before),
      options: { modules: [], builtin: [] }, layouts: { read: false, system: [], shared: [], canSetDefault: true }, templateOpens: new Map(), remember: null,
      image: { file: null, url: '', remove: false }, links: { guestToken: space.guestToken || null, allowGuests: space.allowGuests !== false },
      users: null, waitingLevels: new Map(), agentsOn: false, saving: false, today: opts.today || null,
      // The phases: the rule (public/phases.js), what the server says of the set (takePhaseSetup), its editor, and the draft's set as the rule reads it.
      rule: opts.rule || null, phaseSetup: null, phaseEditor: null, phaseList: [], measure: 'dates',
      installed: null, fixedRows: [], fixedDraft: {},
      // The module places: their names by module id; each module's draft answer (module-settings.js) for the space's settings
      // and the person's own; where the budget and the published calendar were put (tabOfField's `homes`); the
      // environment's module settings (an owner's, for the links one level up); the address's ask, until a section is picked.
      modulePlaces: new Map(), spaceAnswers: new Map(), personAnswers: new Map(), homes: {}, envModules: null,
      askedTab: String(opts.tab || '').replace(/^#/, ''), picked: false,
    };
    el.dataset.who = opts.owner ? 'owner' : opts.moderator ? 'moderator' : 'member';
    draw();
    // The bar's input and the panel's Name are one name: typed in either, the other follows.
    if (opts.nameInput && state.owner) {
      state.onBarName = () => { if (!state) return; state.draft.name = opts.nameInput.value; refresh(); const f = q('#setup-name'); if (f && f.value !== opts.nameInput.value) f.value = opts.nameInput.value; };
      opts.nameInput.addEventListener('input', state.onBarName);
    }
    el.hidden = false;
    if (!el.isConnected) doc.body.appendChild(el);
    // The section the address asks for; AI's row shows only once AI is known to be on, and a module's place once its module
    // is known, so until then the first section (and the one asked for opens when the answer comes: loadOwnerParts,
    // modulePlace). `#modules` asks for the Modules group's first place.
    const asked = state.askedTab === 'modules' ? state.tabs.find((t) => moduleOfTab(t)) : pickTab(state.tabs, state.askedTab);
    if (!asked || !state.place.select(asked)) state.place.select(state.place.shownIds()[0]);
    focusFirst();
    refresh();
    state.optionsIn = loadOptions().then(() => { if (state && state.space.id === space.id) { if (q('#setup-layout-rows')) paintLayouts(); paintFixed(); paintBudgetSection(); refresh(); } });
    if (state.owner) { loadOwnerParts(space); loadEnvironmentSettings(space); }
    else if (opts.moderator) loadModeratorParts(space);
    if (state.owner || opts.moderator) loadAgentsOn(space);
    loadModuleSettings(space);
    if (state.tabs.includes('tags')) loadTags(space);
    return true;
  }
  // The keyboard goes to the section's first field that shows: the name, the first member's switch, Show phases, the first tab in the bar's pin, the first tag, Use AI,
  // Remember the last tab I used (else Manage tabs), the pictures' link; in a module's place its first field (the call's Join on entry in Conference's).
  const FIRST_FIELD = {
    details: '#setup-name',
    members: '#setup-members input, #setup-open',
    phases: '#setup-phases-show',
    layout: '#setup-layout-rows [data-layout-show]:not(:disabled), #setup-open',
    tags: '#setup-tags input',
    ai: '#setup-ai-off, #setup-ai-sees-follow',
    'you-tabs': '#setup-remember-last, #setup-manage-tabs',
    'you-profile': '#setup-you-pictures, #setup-you-profile',
  };
  const PLACE_FIELD = 'input:not([type="hidden"]), select, textarea';
  const shownField = (sel, within = el) => [...(within || el).querySelectorAll(sel || ':not(*)')].find((f) => f.getClientRects().length > 0 && !f.disabled) || null;
  function focusFirst() {
    const content = state.place.section(state.tab);
    const first = moduleOfTab(state.tab) ? shownField(PLACE_FIELD, content) : shownField(FIRST_FIELD[state.tab]);
    if (first) first.focus();
    else if (content) content.focus();
  }

  function close() {
    if (!state) return;
    if (state.image.url) URL.revokeObjectURL(state.image.url);
    const { opts } = state;
    if (state.onBarName && opts.nameInput) opts.nameInput.removeEventListener('input', state.onBarName);
    state = null;
    el.hidden = true;
    el.classList.remove('saving'); // Delete closes with the class on (the space is gone); it must not carry to the next open (#1496)
    el.innerHTML = '';
    if (typeof opts.onLeave === 'function') opts.onLeave();
  }

  // Cancel, as Escape does: asks "Discard your changes?" first when something was edited.
  function cancel() {
    if (!state || state.saving) return;
    state.bar.requestCancel();
  }

  // A refusal: the panel stays, on the field's tab, with the sentence and the keyboard on the field. What went through
  // before it stays saved and is said.
  const FIELD_INPUT = {
    name: '#setup-name', description: '#setup-description', welcomeNote: '#setup-welcome', welcomeShow: '#setup-welcome-how [aria-checked="true"]', welcomeEvery: '#setup-welcome-every', template: '#setup-template', opensOn: '#setup-opens-on', profile: '#setup-profile', link: '#setup-link', linkIcon: '#setup-link-icon [aria-checked="true"]', tone: '.setup-tone-field .sdk-picker',
    publishCalendar: '#setup-publish-calendar', members: '#setup-members input', levels: '#setup-members [data-role-of]:not([hidden]) [aria-checked="true"]', joinAs: '#setup-join-as [aria-checked="true"]', allowGuests: '#setup-allow-guests', entry: '#setup-entry-accounts', closed: '#setup-open', requestAccess: '#setup-request-access', budget: '#setup-budget-amount',
    tabs: '#setup-layout-rows [data-layout-show]:not(:disabled)', image: '.setup-picture-pick input', imageRemoved: '.setup-picture-pick input',
    phases: '#setup-phase-list .phase-date:not(:disabled)', phaseSet: '#setup-phase-set [aria-invalid="true"]', phasesOff: '#setup-phases-show', aiOff: '#setup-ai-off', agentsOff: '#setup-agents-on', aiSees: '#setup-ai-sees-follow', call: '#setup-call-join',
  };
  // The fields in this environment's words: the members, the guest link switch, and each module's settings by its name.
  function fieldWords() {
    const words = { members: 'the people', allowGuests: `invited ${word('guest', { many: true })}`, entry: 'who can enter', closed: `whether the ${spaceWord()} is closed for set up` };
    for (const [id, name] of (state ? state.modulePlaces : [])) { words[`module:${id}`] = `the ${name} settings`; words[`person:${id}`] = `your ${name} settings`; }
    for (const r of (state ? state.fixedRows : [])) words[`fixed:${r.id}`] = `${r.label} (${r.moduleName})`;
    return words;
  }
  function refused(saved, failed, problem) {
    if (state.phasesMoved) {
      const { space } = state;
      state.phasesMoved = false;
      api('GET', `/api/spaces/${encodeURIComponent(space.id)}`).then((r) => { if (state && state.space.id === space.id) { takePhaseSetup(r.phaseSetup, r.space.phases, { force: true }); refresh(); } }).catch(() => {});
    }
    say(setupSaidWords({ saved, failed, problem: ['phases', 'phaseSet'].includes(failed) ? plainDays(problem, fmtDay) : problem }, { setUp: CONFIGURATION_LABEL, words: fieldWords() }));
    const tab = tabOfField(failed, state.tabs, state.homes);
    if (tab && state.tabs.includes(tab)) select(tab);
    const [, kind, moduleId] = String(failed).match(/^(module|person):(.+)$/) || [];
    const answer = moduleId ? (kind === 'person' ? state.personAnswers : state.spaceAnswers).get(moduleId) : null;
    const card = answer ? answer.sectionOf(moduleId) : null;
    const fixedId = String(failed).startsWith('fixed:') ? failed.slice(6) : null;
    const fixedInput = fixedId ? [...el.querySelectorAll('[data-fixed]')].find((f) => f.dataset.fixed === fixedId) : null;
    const input = fixedInput || (card ? card.querySelector('input, select, textarea, button') : q(FIELD_INPUT[failed] || '') || (failed === 'name' && state.opts.nameInput) || (failed === 'phaseSet' && q('#setup-phase-set [data-measure]')));
    if (input) input.focus();
    if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest' });
    refresh();
    return false;
  }

  // One save, in order, stopping at the first refusal: the PATCH for what changed, the call's, the picture, each changed
  // module's settings, the person's own, then each changed Fixed Workspace switch. (No module on/off switches: availability per space was
  // removed; the server ignores `spaces`.)
  async function done() {
    if (!state || state.saving) return false;
    const { space, image, opts } = state;
    if (opts.nameInput && state.owner) state.draft.name = opts.nameInput.value;
    // A budget the field cannot read is refused here, before anything is sent: sent, it would read as no budget.
    const budgetField = q('#setup-budget-amount');
    const entry = budgetField && !q('[data-section="budget"]').hidden ? budgetEntryProblem({ ...state.draft.budget, bad: Boolean(state.draft.budget?.bad || (budgetField.validity && budgetField.validity.badInput)) }) : null;
    if (entry) return refused([], 'budget', entry);
    const patch = patchNow();
    // A change of template asks first: what changes now and what stays (the plan's wording).
    if ('template' in patch) {
      const chosen = optionList(state.templates || {}, patch.template).find((o) => o.value === patch.template);
      // A template change turns no module on or off (plan-template-modules.md, decision 3): the question says only what changes.
      // A space with phases of its own is asked which to have (plan-space-phases.md, decision 2). The template's: its set is not known
      // here, so the dates edited for the old one are not sent; the stored ones stay on the phases both have.
      const answer = await confirmDialog(changeQuestion(chosen ? chosen.label : '', word, { own: ownPhases() }));
      if (!answer || !state) return false;
      if (answer === 'template') { patch.phaseSet = null; delete patch.phases; }
    }
    const moduleChanged = moduleChanges();
    const saved = [];
    let answered = null;
    state.saving = true;
    el.classList.add('saving');
    say('');
    try {
      if (Object.keys(patch).length) {
        try {
          answered = (await api('PATCH', `/api/spaces/${encodeURIComponent(space.id)}`, patch)).space;
          saved.push(...Object.keys(patch));
          // What went through is now what was: a later refusal leaves only the rest to save.
          if (answered) {
            ({ before: state.before, draft: state.draft } = takeSaved(state.before, state.draft, Object.keys(patch), answered));
            if (patch.levels) state.before.levels = { ...state.before.levels, ...patch.levels };
            state.phasesMoved = ['phaseSet', 'phasesOff', 'template'].some((k) => k in patch); // read again if a later part is refused (refused)
            for (const [k, sel] of [['description', '#setup-description'], ['welcomeNote', '#setup-welcome'], ['link', '#setup-link']]) {
              const f = k in patch ? q(sel) : null;
              if (f && f.value !== state.draft[k]) f.value = state.draft[k];
            }
            state.space = { ...state.space, ...answered };
            state.links = { guestToken: answered.guestToken || null, allowGuests: answered.allowGuests !== false };
          }
        } catch (err) {
          return refused(saved, problemField(patch, err.message), err.message);
        }
      }
      // The roles of people who were in already, each its own request. Only an owner has them here.
      for (const { key, level } of state.owner ? levelChanges(state.before, state.draft) : []) {
        try {
          await api('PATCH', `/api/users/${encodeURIComponent(key)}/spaces/${encodeURIComponent(space.id)}`, { level });
          saved.push('levels');
          state.before.levels = { ...state.before.levels, [key]: level };
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, 'levels', err.message);
        }
      }
      // The call is its own request, on its own: a moderator's body may hold nothing else with it.
      const callBody = callPatchNow();
      if (callBody.call) {
        try {
          const back = (await api('PATCH', `/api/spaces/${encodeURIComponent(space.id)}`, callBody)).space;
          saved.push('call');
          if (back) {
            answered = back;
            ({ before: state.before, draft: state.draft } = takeSaved(state.before, state.draft, ['call'], back));
          }
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, 'call', err.message);
        }
      }
      if (image.file) {
        try {
          answered = (await api('PUT', `/api/spaces/${encodeURIComponent(space.id)}/image`, image.file, image.file.type)).space;
          saved.push('image');
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          paintGuestLink();
          return refused(saved, 'image', err.message);
        }
      } else if (image.remove && state.space.hasImage) {
        try {
          answered = (await api('DELETE', `/api/spaces/${encodeURIComponent(space.id)}/image`)).space;
          saved.push('imageRemoved');
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, 'imageRemoved', err.message);
        }
      }
      for (const change of moduleChanged) {
        try {
          await api('PUT', `/api/modules/${encodeURIComponent(change.id)}/settings/space`, { values: change.values, space: space.id });
          saved.push(`module:${change.id}`);
          state.spaceAnswers.get(change.id).saved(change.id); // what went through is now what was
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, `module:${change.id}`, err.message);
        }
      }
      // The person's own settings of a module (Just for you): the route Profile saves them through, for everywhere.
      for (const change of personChanges()) {
        try {
          await api('PUT', `/api/modules/${encodeURIComponent(change.id)}/settings/person`, { values: change.values });
          saved.push(`person:${change.id}`);
          state.personAnswers.get(change.id).saved(change.id);
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, `person:${change.id}`, err.message);
        }
      }
      // A Fixed Workspace's switches: the module's own setting, through its own route for its scope (what Manage writes).
      const fixedChanged = fixedChanges();
      for (const { id, row, on } of fixedChanged) {
        try {
          await api('PUT', `/api/modules/${encodeURIComponent(row.module)}/settings/${row.scope}`, { values: { [row.key]: on }, ...(row.scope === 'space' ? { space: space.id } : {}) });
          saved.push(`fixed:${id}`);
          row.on = on; // what went through is now what was
          delete state.fixedDraft[id];
        } catch (err) {
          if (saved.length && typeof opts.onSaved === 'function') opts.onSaved(answered, saved);
          return refused(saved, `fixed:${id}`, err.message);
        }
      }
      if (fixedChanged.length && typeof opts.onFixedSaved === 'function') opts.onFixedSaved(); // the values the page holds follow
    } finally {
      if (state) { state.saving = false; el.classList.remove('saving'); }
    }
    const said = setupSaidWords({ saved }, { setUp: CONFIGURATION_LABEL, words: fieldWords() });
    const onDone = opts.onDone;
    close();
    if (typeof onDone === 'function') onDone(answered, said, saved);
    return true;
  }

  // The page's facts arrived after the panel opened (opened by address, say): a module reads the budget, so the section
  // shows, named after it. Nothing typed is touched.
  function offerBudget(info) {
    if (!state || !info) return;
    state.opts = { ...state.opts, budget: { name: String(info.name || '') } };
    paintBudgetSection();
    paintBudget();
  }

  return { el, open, close, done, cancel, offerBudget, select: (id) => { if (state) state.picked = true; select(id, { focus: true }); }, isOpen: () => Boolean(state) };
}
