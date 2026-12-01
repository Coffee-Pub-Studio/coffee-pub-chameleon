# To-do List Plan: a dedicated To-do, with an optional place in the Calendar

**Audience:** Thomas has decided every open question (decisions 1 to 7). server-development builds the host's side
(the destination, its switch, the layout lists and the checks), the To-do module's own part is built in the module lane
(experience-design or the To-do module agent), and experience-design builds the Manage switch. content-manager documents
after, on a production build only.

**Status:** Built, 2026-12-01. Drafted for Thomas 2026-11-12 by product-planner; updated 2026-11-30 from Thomas's
request the same day: "plan the to-do list work for #730"; updated 2026-12-01 to what is built. Steps 1 to 5 are built:
step 1, the `todo` destination and `showTodo` (PR #1337, #1326 closed); steps 2 and 3, To-do's main part (To-do
1.15.40), the client destination table row and the Manage switch (PR #1339); steps 4 and 5, the `todo` layout tab
hidden in the shipped templates and one layout id list per side (PR #1342, #1327 closed). Step 6, the documentation,
was done on a try build (PR #1347). The Manage switch says "Show in the menu" (decision 8). GitHub issue #730; #1325
(a shared "every space's list") stays open, and #1340 (the hand-kept client destination tables) was filed while
building.

## The brief

Thomas, 2026-11-12:

> "We need to put back the ability for the user to have a dedicated todo list. Inside of the todo config we should have "show in the calendar" if the calendar module is installed. Some people like lists."

Earlier, 2026-11-12, in the workspaces thread: "There is no "todo" without calendar, right? It is part of calendars now."
This plan reverses that for people who want a list alone. Related: [plan-workspaces](plan-workspaces.md) says a returning
To-do is one more layout row with the id `todo`, listed only while the module is on.

## Why

Since [plan-calendar-todo](plan-calendar-todo.md) the To-do had no page of its own where the Calendar is on: its list was
a panel inside the Calendar. Some people want a list with no calendar around it. They should have one, and people who use
both should choose whether the list also sits in the Calendar.

## Names

Module: To-do (`todo`). Its objects are tasks (kind `task`). The new place is the **To-do** destination (`todo`), shown
in the menu like Calendar and Map (the profile menu when wide, the phone menu on a phone). The Calendar is `calendar`. No "room", "table", "stage", "pane" or "item"; say
"task", not "item".

## Where it stands

Read as code on `main` on 2026-12-01 (`server/destinations.js`, `server/store.js`, `server/layouts.js`,
`public/module-config.js`, `public/module-host.js`, `public/primary-nav.js`, `public/layout-ids.js`,
`modules/todo/module.json`, `templates/*.json`). Nothing was run for this update.

**Built.**

- **The panel rule (J4, #783, independently read).** A destination panel may carry `showWhenSetting`, and a setting may
  carry `needsModule`: `flagAllows` and `panelsOf` in `server/destinations.js`, `cleanDestinationParts` and
  `cleanSettings` in `server/modules.js`, the form's rule in `public/module-config.js`.
- **To-do's setting.** `inCalendar` ("Show in the Calendar", boolean, environment, default `true`,
  `needsModule: "calendar"`), and the `calendar` panel part carries `showWhenSetting: "inCalendar"`.
- **The Fixed Workspace switch.** `server/fixed-workspaces.js` offers `todo` / `inCalendar` on the Calendar layout's
  Modules tab ([plan-workspaces](plan-workspaces.md), step 12).
- **To-do's own window (#957, decision 4).** `dest:calendar` in `public/composites.js` has parts `['calendar']` only, so
  a stored `todo` in a layout or an Opens with list opens To-do's own window.
- **Mentoring and Travel (#958).** Mentoring opens `wide-split` with `["documents", "todo", "goals"]` and Travel with
  `["travel", "vault", "todo"]` ([plan-layout-picker](plan-layout-picker.md), decision 24).
- **The `todo` destination (step 1, PR #1337).** `{ id: 'todo', setting: 'showTodo', path: '/todo' }` in
  `DESTINATIONS`. The setting names are read from `DESTINATIONS` (#1326 closed). `showTodo` is off by default and no
  template sets it. `destinationOfModule` puts the destination where the module is the main part first.
- **To-do's main part (step 2, PR #1339).** To-do 1.15.40 declares `{ "id": "todo", "part": "main" }` beside the
  `calendar` panel.
- **The Manage switch (step 3, PR #1339).** A `todo` row in `public/module-config.js` and in the client `DESTINATIONS`
  table in `public/module-host.js`. The switch reads "Show in the menu" (decision 8).
- **The `todo` layout tab (steps 4 and 5, PR #1342).** `MODULE_LAYOUT_IDS` in `server/layouts.js` is
  `['whiteboard', 'documents', 'schedule', 'todo']` and `SYSTEM_IDS` builds on it; the public side reads one list from
  `public/layout-ids.js` (#1327 closed). Every shipped template that lists its tabs has `{ "id": "todo", "show": false }`.
- **Documentation (step 6, PR #1347),** on a try build.

**Found while building.** The plan missed or got these wrong:

- `public/module-host.js` has its own client `DESTINATIONS` table, a hand-kept copy of the server's; a new destination
  needs a row there too (GitHub issue #1340).
- `SYSTEM_TAB_DEFAULTS` in `public/primary-nav.js` was a fifth public copy of the layout ids, not four; it now reads
  `public/layout-ids.js`.
- The template files did need edits: `check-templates` requires every tab list to name every layout, even though a
  tab missing from a list is already hidden.
- The generated `public/design-system/sources.js` must be regenerated after any change in `public/`.

**Not seen by anyone.**

- Mentoring and Travel opening a new space with To-do stacked, as running code.
- Any of it on a real server.
- Any of it on a real phone.
- Whether tapping a task in Due soon opens its editor on `/todo`.

## Decisions

1. **The shape (Thomas, 2026-11-12):** a real destination, a Manage switch like Calendar and Map, a composite entry,
   and the "show in the calendar" setting. (The composite entry is withdrawn by decision 6.)
2. **The setting is tied to the To-do panel by a flag on the panel part that names the module's setting** (Thomas,
   2026-11-12, question 1, option A). The part reads `{ id: "calendar", part: "panel", showWhenSetting: "inCalendar" }`.
   Reason: one rule in the host that any module can use later, and no special case for the Calendar. Built (#783).
3. **"Only when the Calendar is installed" is a `needsModule` field on the setting** (Thomas, 2026-11-12, question 2,
   option 2). Reason: it says what it means, and the route already knows which modules are installed. Built (#783).
4. **To-do is its own module window again, not part of the Calendar composite** (Thomas, 2026-11-20, #957; recorded in
   [plan-layout-picker](plan-layout-picker.md)). The Calendar's To-do panel still follows `inCalendar`.
5. **The To-do menu entry is off in every template; an owner turns it on in Manage** (Thomas, 2026-11-30, question 4,
   option a). Reason: every shipped template that has To-do also has the Calendar with the list in its panel, so an
   entry on by default would be a second way to the same list. `showTodo` stays off as the store default and no
   template sets it.
6. **`todo` in a saved layout opens To-do's own window; there is no `dest:todo` composite** (Thomas, 2026-11-30,
   question 5, option a). Reason: the `/todo` page has one part, so a composite would only show the same list in a
   frame, and composites cannot sit in stacked areas, so it would take To-do out of Mentoring's and Travel's layouts
   (#958). This withdraws the composite named in decision 1.
7. **To-do gets its own layout tab, like Whiteboards, Documents and Projects, hidden in the shipped templates**
   (Thomas, 2026-11-30, question 6, option a). It is listed while To-do is on in the space; an owner shows it. Reason:
   it is the row [plan-workspaces](plan-workspaces.md) kept for To-do, and hidden by default it changes nothing for
   anyone until asked.
8. **The Manage switch for Calendar, Map and To-do says "Show in the menu"** (Thomas, 2026-12-01). Heading "Menu";
   hint "Adds To-do to the menu: tasks from every {space} in one list." (and the same pattern for Calendar and Map).
   Reason: the entries live in the profile menu when wide and the phone menu on a phone
   ([plan-one-bar](plan-one-bar.md), decision 6), not in the top bar.

## Small choices taken by the planner

Taken under the "Decisions stick" rule (2026-11-30, product-planner). Thomas may overturn any of them; until he does,
they are built as written. Questions 4, 5 and 6 are no longer here: Thomas decided them (decisions 5 to 7).

- **Question 3, the default of `inCalendar`: on.** It is built that way, it keeps the list where people find it today,
  and three templates already set it on. Changing it later is one value in the manifest and a patch version.
- **Where To-do's environment page and its "Due soon" heading lead** while both the Calendar and `/todo` are shown:
  `/todo`. Today `destinationOfModule` in `server/destinations.js` takes the first shown destination that has the module
  as main or panel, which is the Calendar (`/calendar#panel=todo`). It should prefer the destination where the module is
  the main part. One line in core, and it is right for any module with a main part and a panel elsewhere.
- **The `/todo` page's space filter is the destination page's own**, not To-do's. As the main part, To-do takes the
  filter from `host.destination.onState`, as its panel already does.
- **The Manage switch's line:** "tasks from every {space} in one list.", in lower case like the Calendar's "events and
  tasks from every {space} in one place."

## The contract

### Server half (core; server-development)

- `server/destinations.js`: add `{ id: 'todo', setting: 'showTodo', path: '/todo' }` to `DESTINATIONS`, after `map`.
  That one row gives, with no other change: the `/todo` route serving `public/destination.html` (the loop in
  `server/index.js`), its framing headers (`FRAMED_HERE_PATHS`), `GET /api/destinations` and `/api/destinations/todo`,
  the `?space=<id>` view, `topBarReasons.todo` ("Turn on To-do on the Modules tab first." while no main part is
  enabled) and `cleanDestinationParts` accepting `id: "todo"`.
- `showTodo`: off by default in `server/store.js`, accepted by the settings patch, answered in `ownerSettings`, allowed
  in a template as `showTodo: bool` (`server/templates.js`). See the Reuse check: these four places read the setting
  names from `DESTINATIONS` instead of listing each by hand (#1326). No shipped template sets `showTodo` (decision 5).
- `destinationOfModule`: prefer the shown destination whose main part is the module; else the first with it as a panel.
  `widgetHref` and `destinationPathOf` follow it.
- `GET /api/destinations` lists `todo` only while `showTodo` is on, To-do is enabled and the viewer may read it at
  environment level (To-do's `view`). Anyone else gets `/todo` sent home, as `/calendar` does today. Status codes are
  the Calendar's: a page redirect for a person, 401 or 403 in a frame.

### To-do's half (module lane; `modules/todo/` only)

- `module.json` gains `{ "id": "todo", "part": "main", "entry": "page.html" }` beside the `calendar` panel: two parts,
  one main and one panel, for different ids, which `cleanDestinationParts` allows. Patch version bump.
- `todo.js`: when `part === 'main'`, draw the full list as the environment page does today (the environment's own list and
  every space's list), with the space filter taken from `host.destination.onState` like the panel, not drawn by the
  module. Open and Done stay in the module's own toolbar items, which the page puts in its row.
- `/t`: the builder checks that `/t` still finds its target on `/todo`, on the Calendar with the panel and with only the
  Calendar open. If not, `commands[].action` points at `createTask`.

### Pages half (core; experience-design)

- `public/module-config.js`: one row in its `DESTINATIONS` list, and one row in the client `DESTINATIONS` table in
  `public/module-host.js` (found while building; #1340):
  `{ id: 'todo', key: 'showTodo', hint: () => fill('tasks from every {space} in one list.') }`. The reason line and
  the disabled state come from `topBarReasons` as for Calendar and Map.
- The menu needs no change: `public/primary-nav.js` already draws a `dest-<id>` entry (and `menu-dest-<id>`) for each
  id `GET /api/destinations` lists, with the main module's name and icon (To-do's `list-check`, or the template's).
- `public/destination.js`: the `KINDS` table has no `todo` row and falls back to `{ views: [] }`, which still shows the
  spaces filter on the environment page. No row is needed unless the builder finds the row empty; read as code only.
- No `dest:todo` composite (decision 6): `public/composites.js`, `public/layouts.js` and `server/layout-shapes.js`
  are unchanged, and a `todo` in a layout keeps opening To-do's own window.

### The `todo` layout tab (core; server-development, then experience-design)

- First one layout id list per side (#1327; see the Reuse check), then `todo` added to it as a module layout beside
  `whiteboard`, `documents` and `schedule`: listed while To-do is on in the space, To-do docked large, as
  `systemLayoutOn` and `systemLayoutsFor` in `server/index.js` do for those three (decision 7).
- Hidden in the shipped templates: each template that lists its tabs gains `{ "id": "todo", "show": false }` beside its
  `whiteboard` and `schedule` rows, and its version rises in `tools/template-versions.json`. The edits are needed even
  though a missing tab is already hidden, because `check-templates` requires every list to name every layout.

## Reuse check

Thomas's rule of 2026-11-30 (Reuse before building), piece by piece. "Use" means core already does it; "extend" means
core does part of it and other modules gain; "module" means only To-do needs it. The three core clean-ups are filed as
`Core:` issues: #1325 (a shared "every space's list with a spaces filter"), #1326 (destination setting names read from
`DESTINATIONS`) and #1327 (one layout id list per side).

| Piece | What core has | Choice | Why |
|---|---|---|---|
| The `/todo` page | The destinations: `server/destinations.js`, the route loop, framing and `/api/destinations` in `server/index.js`, the page `public/destination.html` and `public/destination.js` | Use | One `DESTINATIONS` row gives the route, the answer, the space view and the reasons. Nothing new is drawn. |
| The menu entry | The nav registry: `public/primary-nav.js` builds `dest-<id>` entries from `GET /api/destinations` | Use | Generic already; no To-do code. |
| The `showTodo` setting | `showCalendar` and `showMap`, each listed by hand in `server/store.js` (default and patch), `ownerSettings` in `server/index.js` and `server/templates.js` | Extend (#1326) | A third hand-copied name is the pattern the rule stops. Read the names from `DESTINATIONS[].setting` in those three files, and move `showCalendar` and `showMap` onto it. `check-destinations` already reads `DESTINATIONS`. |
| The Manage switch | The row list in `public/module-config.js`, with `topBarReasons` | Use | One row. |
| The panel's switch | `showWhenSetting` and `needsModule` (#783) | Use | Built for any module; nothing more. |
| The space filter on `/todo` | The destination page's filter, sent to parts by `host.destination.onState` | Use | To-do's panel already uses it. Calendar, Polls and To-do each also carry their own copy of "every space's list with a spaces filter" on their environment pages (`spaceInfo`, `hiddenSpaces` in `calendar.js`, `polls.js`, `todo.js`). That is three copies, and #1325 asks for one shared SDK piece they move onto. This plan does not add a fourth and does not wait on #1325. |
| Where a module's page leads | `destinationOfModule` in `server/destinations.js` | Extend | Prefer the destination whose main part is the module. Any module with a main part and a panel elsewhere gains. |
| Drawing the list as a main part | `todo.js` already draws the environment page and the panel by `info.context.destination.part`, as `calendar.js` and `maps.js` do | Module | Only To-do draws its tasks. |
| A `todo` layout tab (decision 7) | Whiteboards, Documents and Projects (`schedule`) are module layouts: listed while the module is on in the space, the module docked large (`systemLayoutOn` and `systemLayoutsFor` in `server/index.js`) | Extend (#1327) | Use that pattern, not a composite (decision 6: no `dest:todo`). The layout id list is copied five times (`SYSTEM_IDS` in `server/layouts.js`, `SYSTEM_TABS` in `public/opens-with.js`, `LAYOUT_IDS` in `public/space-setup.js`, `TAB_IDS` in `public/tab-list.js`, and `SYSTEM_TAB_DEFAULTS` in `public/primary-nav.js`, which the plan missed), and the module layouts `['whiteboard', 'documents', 'schedule']` twice in `server/index.js`. Make one list on each side, held together by `check-layouts`, before adding `todo`. |
| Reminders, markers, the `task` kind, `createTask` | The `schedule` and `notify` hooks, `refs.produces` with `dated` and `marker` | Use | Unchanged. |

## What changes for a person

- **A To-do destination.** Off in every new environment (decision 5). When the owner turns on "Show in the menu" in Manage, a **To-do** entry joins the
  menu like Calendar and Map and opens `/todo`: every task the person can see, in one list, with the page's space filter.
- **"Show in the Calendar" in To-do's settings** (built). On: the list is also the Calendar's side panel. Off: the
  Calendar has no To-do panel; dated tasks still show on the Calendar's days, because that is the Calendar reading the
  `task` kind. The setting shows only while the Calendar module is on.
- **Calendar off or missing:** the setting is hidden and counts as off. To-do stands alone as page, window and widget,
  as now.
- **In a space:** To-do is its own window, as now (#957), also when a saved layout names it (decision 6). The widget
  "Due soon" is unchanged.
- **A To-do layout tab** (decision 7), offered while To-do is on in the space and hidden in the shipped templates until
  an owner shows it.

## Roles and permissions

`view` and `edit` stay. The `todo` destination is listed only to those who may `view` To-do. Guests with view see the list
and cannot edit, as in the module now. The Manage switch is the owner's, like Calendar and Map.

## Phones

The To-do page is one column, the list on top and "+" in the toolbar; the destination page already collapses on phones.
Targets stay 44 px. In the Calendar the panel stays under the grid on a phone as now.

## Accessibility

Ticking a task is a checkbox with the task's name; the Manage switch has a label; the setting's help line says "The list
also appears in the Calendar's side panel." The needs-the-Calendar rule is text, not colour.

## Left to build, in order

All six steps are done (2026-12-01); step 6 on a try build. The `dest:todo`
composite step is dropped (decision 6): composites cannot sit in stacked areas, and it would take To-do out of
Mentoring's and Travel's layouts from #958. No template step for `showTodo` is needed either (decision 5).

| Step | What | Lane | Who | Size | Waits on |
|---|---|---|---|---|---|
| 1 (J1) | The `todo` destination and `showTodo`, with the setting names read from `DESTINATIONS` (#1326); `destinationOfModule` prefers the main | Core | server-development | S to M | Done, PR #1337 |
| 2 (J3) | To-do's main part, `todo.js` drawing it, `/t` checked; patch bump | Module lane (`modules/todo/`) | experience-design or the To-do module agent | S to M | Done, PR #1339 (To-do 1.15.40) |
| 3 (J2) | The Manage switch row, and the client `DESTINATIONS` row in `public/module-host.js` | Core | experience-design | S | Done, PR #1339 |
| 4 (J5) | One layout id list per side (#1327), then the `todo` module layout | Core | server-development, then experience-design | M | Done, PR #1342 |
| 5 (J5, templates) | The `todo` tab hidden in the shipped templates, and their versions rise | Core | server-development | S | Done, PR #1342 |
| 6 (J7) | Guides and architecture | Docs | content-manager | S | Done on a try build, PR #1347 |

## Verify

No LiveKit call is involved anywhere in this plan; nothing waits on a real call.

- **Step 1, checked by a tool:** `check-destinations` (new cases: `todo` not listed and `/todo` sent home while
  `showTodo` is off or To-do is off; listed with To-do's name and icon once on; `topBarReasons.todo` says to turn To-do
  on; `destinationOfModule('todo')` answers `/todo` when both are shown; Calendar and Map unchanged), `check-templates`
  (the schema takes `showTodo`), `check-route-table`, `check-nav`. Live with `curl` on a throwaway server (`PORT=`,
  `DATA_DIR=/tmp/<name>`): `GET /api/settings`, `PUT` `showTodo`, `GET /api/destinations`.
- **Step 2, checked by a tool:** `npm run check:module -- todo`, `check-module-versions`, `check-one-input` (for `/t`).
  Live in headless Chromium: `/todo` at 1280 px and at phone width, the filter, add and tick a task; the Calendar with
  `inCalendar` on and off, the panel present and absent and the Agenda still there.
- **Step 3:** live in headless Chromium: the Manage switch saved and read back, the menu entry appearing and going,
  the reason line while To-do is off.
- **Step 4:** `check-layouts`, `check-fixed-workspaces`, `check-setup-tabs`, `check-canvas`; live, the tab listed only
  while To-do is on in the space, and Mentoring and Travel still opening a new space with To-do in its stacked area.
- **Step 5:** `check-templates` and `tools/template-versions.json`; live, a new environment from a shipped template has
  the `todo` tab hidden and the To-do menu entry off.
- **Not seen by anyone** (2026-12-01): see "Where it stands".
- **Only Thomas:** the feel on a real phone; a real Google subscription still showing task markers (the feed is not
  changed).

## Risks, ranked

1. **Two ways to reach the list** (the Calendar's panel and `/todo`) may confuse; the Manage words must say which is which.
2. **`todo` the module and `todo` the destination share a word;** a lookup that confuses them (as `dest:map` and `maps`
   can) is the likely bug. `destinationOfModule` is where it shows first.
3. **The `/t` command** may lose its target; see the To-do half.
4. **Templates:** a changed default does not reach environments that already exist. This is by design but must be said.

## Not in v1

Several lists, lists per person, sharing a list, drag between lists, Google or other sync of tasks, any redesign of the
Calendar page, anything else in [plan-workspaces](plan-workspaces.md).

## Doc facts

New: setting `showTodo`; path `/todo`; destination `todo`; the main part of To-do. Built: setting `inCalendar` of To-do,
default on, offered only while the Calendar is on; its stored value is kept while the Calendar is off and counts again
when it comes back. Words a person reads: "To-do", "Show in the Calendar", "Menu", "Show in the menu", "Adds To-do to the menu: tasks
from every {space} in one list."
Names in code: `todo`, `task`. There is no `dest:todo` (decision 6).

## Open questions for Thomas

None. The numbers are kept so earlier messages still match:

- Questions 1 and 2: answered 2026-11-12 (decisions 2 and 3).
- Question 3, the default of `inCalendar`: taken as built, on (see "Small choices").
- Question 4, the menu entry in new environments: answered 2026-11-30, off in every template (decision 5).
- Question 5, `todo` in a layout: answered 2026-11-30, To-do's own window, no `dest:todo` composite (decision 6).
- Question 6, a layout tab of its own: answered 2026-11-30, yes, hidden in the shipped templates (decision 7).
