// The fixed layouts, in one place for every page (documentation/plans/plan-workspaces.md, "The fixed set"; #1327): their ids in
// the default tab order, the word each shows by default and its icon. Set up's Layouts section (space-setup.js), a template's
// tab list (tab-list.js), the tab bar (primary-nav.js) and what a visit opens (opens-with.js) all read this file and keep no list of
// their own. The server's one list is MODULE_LAYOUT_IDS and SYSTEM_IDS in server/layouts.js; tools/check-layout-tabs.mjs holds the
// two to each other. A layout added here is one line in LAYOUTS. No imports: pages and check scripts can load it alone.
const LAYOUTS = Object.freeze([
  Object.freeze({ id: 'workspace', name: 'Workspace', icon: 'columns' }),
  Object.freeze({ id: 'calendar', name: 'Calendar', icon: 'calendar-days' }),
  Object.freeze({ id: 'map', name: 'Map', icon: 'map-location-dot' }),
  Object.freeze({ id: 'conference', name: 'Conference', icon: 'video' }),
  Object.freeze({ id: 'whiteboard', name: 'Whiteboards', icon: 'chalkboard' }),
  Object.freeze({ id: 'documents', name: 'Documents', icon: 'file-lines' }),
  Object.freeze({ id: 'schedule', name: 'Projects', icon: 'diagram-project' }),
  Object.freeze({ id: 'todo', name: 'To-do', icon: 'list-check' })
]);

export const LAYOUT_IDS = Object.freeze(LAYOUTS.map((l) => l.id));
// Every fixed layout but the Workspace: the ones that are tabs beside it.
export const SYSTEM_TABS = Object.freeze(LAYOUT_IDS.filter((id) => id !== 'workspace'));
export const LAYOUT_NAMES = Object.freeze(Object.fromEntries(LAYOUTS.map((l) => [l.id, l.name])));
export const LAYOUT_ICONS = Object.freeze(Object.fromEntries(LAYOUTS.map((l) => [l.id, l.icon])));
