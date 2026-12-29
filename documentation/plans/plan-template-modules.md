# Template Modules Plan

**Audience:** Thomas, who decided decisions 1 to 5 below and decides the open questions; server-development, which builds the
server half (`server/templates.js`, `server/store.js`, `server/modules.js`, `server/index.js`, the checks in `tools/`);
experience-design, which builds the pages (the host console, Manage, Add space, Set up, the layout picker); content-manager
for the guides once Thomas names the build kind.

**Status:** steps 1, 2, 3 and 5 built on `main` (status brought into line with the code, 2026-12-29; read as code and by
the check files' own assertions, not run live). Decisions 1 to 5 taken by Thomas, 2026-12-04, with clickable choices (4 and 5
answer open questions 1 and 2, both as the plan's lean). Not built: asking for a module (step 6, blocked on question 3);
step 4 (reset test data) and step 7 (the guides) are not confirmed. Questions 3, 4, 6 and 7 are still open. From his
decisions of 2026-12-04, taken with
clickable choices while designing the shipped templates, recorded on GitHub #1524 ("Core: Remove the Default template and
assign a template everywhere") and #1525 ("Core: Templates, the modules a space may use, and asking for modules"). His
words on #1524: "We are going to delete the default template. Like creating an environment, the admin needs to assign a
template to the space. If we are missing a template that covers what they need, we can work around that. But default is
meaningless." On #1525 he asked to discuss "how we assign templates to a module, versus modules available to a space,
versus how in the future they need to be able to request modules that we're not necessarily enabled", then decided that
one list, the modules enabled for the environment, is the source of truth. What each template opens on, its tab list, and
the names, icons and shapes are designed after this plan, on the Bug Squash whiteboard (boards "Templates: today (audit,
2026-12-04)", "Templates: decided and open (2026-12-04)", "Templates: one list of enabled modules (decided 2026-12-04)").

**What was read.** `CLAUDE.md`; issues #1524 and #1525 with their comments; the template audit of 2026-12-04 (the
whiteboard's first board); `templates/*.json`; [plan-templates-redesign](plan-templates-redesign.md) (decisions 1 to 10,
31, 33, 46, "The Default template", "Resolution per space", "What each template turns on");
[plan-environment-templates](plan-environment-templates.md) (decisions and addenda); [plan-space-templates](plan-space-templates.md)
(decisions); [plan-template-workspaces](plan-template-workspaces.md), [plan-template-tab-list](plan-template-tab-list.md),
[plan-shared-workspaces](plan-shared-workspaces.md) (headings and decisions); [plan-left-nav-layout](plan-left-nav-layout.md)
(decisions 11 to 14); [plan-access-bundle](plan-access-bundle.md) (status). In code, read and not run: `server/templates.js`
(`DEFAULT_ID`, `loadTemplates`, `useLive`, `applyTemplate`, `turnOnModules`, `offerFor`, `spacesReading`, the workspace
check at line 360), `server/store.js` (`templateOffers`, `lensTemplateOf`, `environmentTemplate`, `moduleOffered`, `lookOf`,
`addSpace`, `seedWorkspaces`, `workspaceSeed`, `chosenTemplate`, `spaceTemplatesOn`), `server/modules.js` (`onInSpace`,
`offeredIn`, `update`), `server/environment.js` line 148, `server/index.js` (`useTemplate`, `moduleAllowedByPlan`,
`POST /api/spaces`, `PATCH /api/modules/:id`, `tellOwners`, `offeredAtHome`), `server/ai-policy.js` lines 255 and 276,
`server/access-requests.js` (head), `server/layout-shapes.js` (`cleanShape`), `public/primary-nav.js` (`layoutTabs`),
`public/template-choice.js`, `public/space-add.js`, `public/host.js` (the create form's template and plan), `public/admin.js`
(the Modules switch, the Template tab's layout picker), `tools/check-templates.mjs`, `tools/template-versions.json`.
Nothing was run or seen live.

## Why

Three lists that should agree drift apart today: what the environment has on, what a space's template offers, and what a
template's shared workspace and tab list name. Thomas: "there is a gap between what shows in the NAV from a module
perspective, what the environment has access to from a module perspective, and what shows in a shared layout. For instance,
you might have Budget in a shared layout, but you don't have Budget in the main NAV. For that to happen, it needs to be
enabled for the environment." And the Default template, which offers everything and names nothing, is "meaningless".

## What it is today

*This section describes the code before steps 1 to 3 and 5. Those are built now: the Default template, `"*"`, `offeredIn`,
`store.moduleOffered`, `templateOffers`, `settings.spaceTemplates` and `moduleShift` are gone from `server/`, `public/` and
the checks (`tools/check-template-lens.mjs`, `check-space-templates.mjs` and `check-template-pages-b.mjs` assert it).
Asking for a module (the last bullet) is still as described.*

- **Three gates on a module in a space** (code). A module is on in a space when (1) the host's plan allows it, which gates
  only turning it on (`moduleAllowedByPlan`, `index.js` 3508; a list of ids or `all`), (2) it is enabled for the environment
  (the registry's `enabled`, switched on Manage's Modules page through `PATCH /api/modules/:id`, owner or admin), and (3)
  the template the space reads offers it (`ModuleManager#onInSpace` asks `offeredIn`, which is `store.moduleOffered`, which
  is `templateOffers`: `"*"` offers every module). Gate 3 is [plan-templates-redesign](plan-templates-redesign.md) decision
  10, "The template decides a space's modules". `ai-policy.js` and `offeredAtHome` ask `moduleOffered` too.
- **The Default template** (file, code). `templates/default.json` (v7) is the only template with `modules: "*"`. The server
  will not start without it (`loadTemplates`: "the Default template is missing, and the server needs it"), lists it first,
  and reads it wherever nothing else applies: an environment with no template recorded, a recorded template the server no
  longer has, `TEMPLATE` unset on a single install, and the host console's create form, whose first choice is Default
  (`host.js` 1082). Nobody may edit it (403). `tools/template-versions.json` and `check-templates` name it.
- **A space's template** (code). A space records `template` only when someone picked one; else it reads the environment's
  template live ("Same as the environment", `template-choice.js`). The owner's switch `settings.spaceTemplates` turns own
  templates off for every space. Changing a space's template changes which modules are on there
  (`space-setup.js` `moduleShift`), and [plan-templates-redesign](plan-templates-redesign.md) decision 31 turns the old
  planner off there.
- **What a template seeds** (code). When a space is made, `addSpace` writes the template's shared workspaces and its tab
  list (`seedWorkspaces`, `workspaceSeed`); a module workspace the tab list leaves out is hidden. When an environment is made,
  `applyTemplate` turns on the template's modules (`turnOnModules`, skipping what the plan does not allow) and sets
  `conferenceEnabled`. A template's areas must name modules the template lists (`templates.js` 367); a tab row naming one it
  does not list passes and does nothing (audit, file: Games' Whiteboard, Mentoring's Maps, Whiteboard and Planner, and
  others).
- **Every shipped shared workspace is called "Workspace"** with no icon, so the nav draws the generic `columns` icon
  (file; `primary-nav.js` 296).
- **Asking for something** (code). One request flow exists, for entering a space: `server/access-requests.js` (a file per
  environment, states pending, approved, denied, withdrawn, expired, with limits) and `tellOwners` in `index.js`. Nothing
  lets a person ask for a module.

## Earlier decisions this changes

| Plan and number | What it says | This plan |
|---|---|---|
| [plan-templates-redesign](plan-templates-redesign.md) 3, 33, 46 | A fixed Default template, the fallback, offering the whole catalog | **Changes** (decision 1): Default is deleted, and so is `"*"`. |
| [plan-templates-redesign](plan-templates-redesign.md) 10 | "The template decides a space's modules" | **Changes** (decision 3): the environment's enabled list decides. |
| [plan-templates-redesign](plan-templates-redesign.md) 31 | On a template change the old planner turns off in that space | **Changes**: a template change turns nothing off. Data is untouched either way. |
| [plan-environment-templates](plan-environment-templates.md) 4 | "Unset, everything is as today" | **Changes**: an environment always gets a template when it is made. |
| [plan-environment-templates](plan-environment-templates.md) 3 and 7 | "Defaults, never locks"; a template's modules are on in every space | **Returns to these**, which decision 10 above had overridden. |
| [plan-space-templates](plan-space-templates.md) 2, `template-choice.js` | "Same as the environment" as a space's choice | **Changes** (decision 4): every space records its own template; "Same as the environment" goes. |
| `CLAUDE.md`, Rules | "A single-environment install (no `BASE_DOMAIN`) must keep behaving exactly as before" | **Conflicts**: a fresh single install with no `TEMPLATE` can no longer start on Default. Thomas accepted this one exception (decision 5); `CLAUDE.md` is not changed. |

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| The one gate | `ModuleManager#onInSpace` (the one check every route asks), the registry's `enabled`, the plan cap | **Use it, narrowed:** drop `offeredIn`, so `onInSpace` reads `enabled` and the Lobby rule only. |
| Turning a template's modules on | `turnOnModules`, `withRequirements`, the plan's `allowed` | **Use it**, unchanged, when an environment is made. |
| Seeding a space | `seedWorkspaces`, `workspaceSeed`, `Layouts#add` | **Use it**, unchanged. |
| Checking a template's areas | the area check in `templates.js` and `cleanShape` | **Use it**; extend the same rule to tab rows. |
| Checking a layout made in a space | `cleanLayout` with `shapeOptions(space)` (the modules on in the space) | **Use it**; with gate 3 gone it reads the enabled list on its own. |
| Picking a template | `template-choice.js` (`optionList`), `space-add.js`, the host console's create form, Manage's Template tab | **Use them**, without the Default and "Same as" choices. |
| A missing template | `useLive(store, null)`: the core words, the manifests' names | **Use it** as the state for a recorded template the server no longer has. It is never offered as a choice. |
| Asking for a module | `server/access-requests.js`, `tellOwners`, the bell | **Extend core once** when the flow is decided: the same file and states, with a `module` kind, not a second request store. |
| Workspace names and icons | a template's `shared[].icon` (checked, unused); `layoutTabs()` draws it | **Use it.** No code; files only. |

Nothing here is one module's: every step is core.

## Decisions

Thomas, 2026-12-04, with clickable choices, on #1524 and #1525. Only these are his.

1. **Delete the Default template.** "We are going to delete the default template. Like creating an environment, the admin
   needs to assign a template to the space. If we are missing a template that covers what they need, we can work around
   that. But default is meaningless." A template is assigned when an environment is made and for each space; nothing falls
   back to Default.
2. **Each template's shared workspace gets its own name and its own icon.** Today all six are "Workspace" with the generic
   icon. The names and icons themselves are designed on the whiteboard, not here.
3. **One list is the source of truth: the modules enabled for the environment.** Enabling a module for the environment is
   the only gate. The left nav and shared layouts both draw only from that list, but each is its own choice: a module can
   be in a layout with no nav entry. A template sets the starting choices (nav, layouts, names, labels, settings) and
   nothing more. Turned down: the template stays the gate, with rules against drift.
4. **Every space records its own template.** The template picker starts on the environment's template. "Same as the
   environment" and the owner's `spaceTemplates` switch go. Nothing falls back to anything, which fits "Default is
   meaningless". An environment's template change then reaches Home, the Lobby and new spaces, not existing spaces.
   (Answers open question 1; unblocks step 2.)
5. **A single install with no `TEMPLATE` on a fresh data folder refuses to start and lists the templates**, as an unknown
   `TEMPLATE` already does; the example compose file gets `TEMPLATE`. Thomas accepted that this is the one case where a
   single install behaves differently from before (`CLAUDE.md`: "A single-environment install must keep behaving exactly
   as before"). The exception is recorded here; `CLAUDE.md` is not changed, since only Thomas edits it. (Answers open
   question 2; unblocks step 2.)

Left open by Thomas the same day, and asked below: the request flow for a module that is not enabled; what "enabled for the
environment" means in the host console and in Manage; whether a space can narrow the list.

## The contract

### One gate (server-development; core)

- `ModuleManager#onInSpace(entry, manifest, spaceId)` answers true when the entry is enabled (with what it requires) and,
  in the Lobby, the manifest allows the Lobby. `offeredIn` is removed, with `store.moduleOffered`, `templateOffers` and
  the wiring in `environment.js` 148.
- Every caller of `moduleOffered` reads the enabled list instead: `ai-policy.js` (the Assistant's 403 `not-here` and the
  tool filter) and `offeredAtHome` in `index.js`. The build greps for any other (`moduleOffered`, `offeredIn`,
  `lookOf(...).modules`) and lists them in its report.
- `store.lookOf(place).modules` answers the enabled modules in the catalog's order, not the template's list. `names`,
  `labels` and `settings` keep coming from the template's entries for the modules it names.
- The host's plan cap keeps its meaning: it gates turning a module on (`PATCH /api/modules/:id`, 403 "This environment's
  plan does not include <name>."), never a module already on.
- A template change, for the environment or a space, turns nothing on or off. `space-setup.js`'s `moduleShift` question
  ("these modules turn off here") goes; the space's names, labels and settings follow the new template live, as they do now.
- Data stays where it is. A module turned off for the environment answers in every space as one that is off does today.

### What a template's `modules`, `tabs` and shared workspaces mean now (server-development; core)

- `modules` is an object of entries by id, as now. `"*"` is no longer allowed: `problemsOf` refuses it ("List the modules
  this template sets up."). Each entry still takes only `name`, `icon`, `settings`, `labels` and `starter` (redesign
  decision 15 stands).
- What the entries mean: the modules this template names and sets up, and the modules turned on when an environment is made
  from it (`applyTemplate`, as now). Whether a space template should also offer to turn its modules on is question 4.
- `workspace.shared[].areas` and `workspace.tabs` may name only modules the template lists, plus the Conference. The area
  rule exists; the tab rule is new: `problemsOf` refuses a tab row naming a module the template does not list ("<template>'s
  tab list names <module>, which this template doesn't include."). Lean (suggestion), taken as a small choice: this is what
  stops the drift the audit found, inside one file.
- `workspace.shared[]` may carry `icon` (exists, checked against Font Awesome Free solid). Every shipped template gives its
  shared workspace a name of its own and an icon (decision 2); `check-templates` refuses a shipped template whose shared
  workspace is named "Workspace" or has no icon. A template an owner or the host makes is not held to that.
- At seed time in an environment where a module the template names is not enabled: lean (suggestion), question 5: the tab
  row is left out (the nav draws only from the enabled list) and the area is kept, showing the plain "not on here" state
  that the canvas draws today for a module that is off.

### Without Default (server-development; core)

- `templates/default.json` is deleted, with `DEFAULT_ID`, `defaultTemplate()`, the "Default template is missing" start
  check, the "Default first" order (bundled templates list by id), the Default 403s on `PATCH` and `DELETE`, and the
  `default` entry in `tools/template-versions.json`.
- **Making an environment needs a template.** The host console's create (and the sign-up form, where it exists): a request
  with no `template`, or one the server does not have, is refused 400 "Pick a template." On a single install (decision 5),
  fresh data with no `TEMPLATE` does not start, and says which templates there are, as an unknown `TEMPLATE` already
  does; the example compose file gets `TEMPLATE`.
- **Making a space records a template.** `addSpace` always writes `space.template`. `POST /api/spaces` takes `template`;
  when it is left out, the server records the environment's template id on the space (a written choice, not a read-time
  fallback), so a set-up agent and the starter spaces keep working. "Same as the environment" is gone as a live link, and
  so is `settings.spaceTemplates` (decision 4).
- **A recorded template the server no longer has** (the host deleted one of its own, a release dropped a bundled one): the
  place reads no template (the core words, the manifests' own names, no phases), logs one line, and Manage's Template tab
  says "This <environment>'s template is gone. Pick one." No module is affected, since the template no longer gates. This is
  an error state, never a choice.
- **Deleting a template that is in use** is refused 409, naming where it is used, for an owner's own as it already is for
  the host's ([plan-environment-templates](plan-environment-templates.md) addendum decision 7). Today an owner's delete
  moves its spaces to the environment's template and the environment to Default; with no Default that path has nowhere to
  go. Lean (suggestion), taken as a small choice.
- **Existing data:** the product is unreleased. Test environments and spaces that read Default, or have no template
  recorded, are reset; no migration. The demo data (`templates/demo/*`) has no Default set (audit) and needs nothing.

### Pages (experience-design; core)

- **Host console, create an environment:** the Template choice has no Default and no empty choice; it starts on "Pick a
  template" and the create button waits for one. The switch on an environment's panel lists no Default.
- **Manage, Template tab:** no Default in the choices; the "gone" sentence above; the shipped template pages no longer
  carry the Default-only read-only paths (`host-templates.js` `DEFAULT_ID`, `template-pages.js`).
- **Add space and Set up's Template choice** (`template-choice.js`, `space-add.js`, `space-setup.js`): per decision 4, the
  picker starts on the environment's template and has no "Same as the environment" choice; the owner's `spaceTemplates`
  switch goes from Manage. The question about modules turning off on a change goes.
- **Manage, Modules:** the switch says what it does now: "On in every <space>". Nothing else changes until question 3.
- **The layout picker:** in a space (Set up, New workspace) it offers the modules enabled for the environment (it reads
  `shapeOptions(space)` already). In a template editor it offers the modules the template lists, as now.

### The shipped templates (server-development; files in `templates/`; after the whiteboard)

- Each template's shared workspace gets the name and icon Thomas picks on the boards (decision 2), and its tab list names
  only modules it lists (the new check). The first screens, tab lists and shapes are designed there first.
- Each changed template raises its `version` and is recorded with `node tools/check-templates.mjs --update`.

### Asking for a module (not a contract yet)

Blocked on question 3. What the build will need once it is answered: who may ask, where the button is, who answers and
where, what the asker sees while waiting and after, how the plan cap is said, and the limits (reusing
`access-requests.js`'s per-day and pending caps). The planner's lean is in question 3.

## Left to build, in order

Built state, 2026-12-29 (read in code on `main`; nothing run live): steps 1, 2, 3 and 5 are built. Step 4 is not confirmed
(no code; the project manager's). Step 6 is not built (`server/access-requests.js` has no module kind). Step 7: a docs pass
(#2092) touched some pages; `architecture-environments.md` still describes the old model (content-manager's).

1. **One gate** (built) (server-development, core, M). `onInSpace` without `offeredIn`; every `moduleOffered` caller moved;
   `lookOf().modules`; no module turns off on a template change. No dependency. *Check:* `check-template-lens`,
   `check-modules`, `check-template-switch`, `check-template-ai` updated and passing; a new case: a module enabled and not in
   the space's template is on there.
2. **Delete Default, server half** (built) (server-development, core, M). The file, the constant, the start check, `"*"`, the 403s,
   the version entry; environments and spaces always record a template; the gone state; delete-in-use refused; the tab-row
   check and the shipped-template name and icon check (the shipped files get placeholder names and icons until step 5, so
   `main` stays green, or the check lands with step 5: the builder says which). Needs step 1; decisions 4 and 5 settle what it builds. *Check:*
   `check-templates`, `check-space-templates`, `check-space-template-choice`, `check-template-seed`, `check-host-registry`,
   `check-admin-load` and every check the grep for `'default'` finds (about 30 files in `tools/` name it; the build lists the
   ones it changed).
3. **Delete Default, pages** (built) (experience-design, core, M). The host console create form and switch, Manage's Template tab,
   the space's Template choice, the Modules switch's words. Needs step 2.
4. **Reset test data** (not confirmed; project manager, on the test servers; no code). After step 3 is merged.
5. **The shipped templates' names, icons and tab lists** (built) (server-development, files, S to M). Needs the whiteboard designs.
   *Check:* `check-templates` with the versions raised.
6. **Asking for a module** (not built; server-development then experience-design, core, M to L). Needs question 3; planned as an
   addendum here once answered.
7. **The guides** (partly; content-manager, when Thomas names a feedback or production build): `userguide-templates.md` (Default
   goes; it also has the stale lines the audit found), `userguide-environment-settings.md`, the host's guide to creating
   an environment, and the architecture page on templates.

## Verify

- **Checked by a tool:** the gate (a module enabled and not named by the template is on in the space; one not enabled is
  off everywhere; the Lobby rule holds); `check-templates` refuses `"*"`, a tab row outside the template's modules, and
  (shipped only) a "Workspace" name or a missing icon; the server starts with no `templates/default.json`;
  `POST /api/spaces` with no template records the environment's id; a create with
  no template is 400; a delete in use is 409.
- **Seen live** (on a throwaway server, `DATA_DIR=/tmp/<name>`): the host console's create form, Add space, Set up's
  Template choice and Manage's Template tab with no Default; a new space from each shipped template opens on its named
  workspace with its icon in the left nav; turning Budget on in Manage shows it in the layout picker of every space, and
  turning it off removes it there.
- **Cannot be verified here:** nothing in this plan touches a running call. The Conference's place in a seeded tab list
  can be seen; joining it needs a LiveKit server.

## Risks

1. **More modules on in every space than before.** Gate 3 kept Travel's spaces from showing the Goals planner, say. With one
   gate, an environment with all three planners on shows all three in every space's layout picker. Mitigation: the
   template still decides the names, the tab list and the first workspace; the owner turns off what they do not use.
   Question 6 asks whether a space may narrow.
2. **Spaces whose template changes keep the old planner on.** Its data stays, and it is still reachable. Mitigation: the
   tab list is the space's own and is not reseeded; the old planner shows only where someone puts it.
3. **About 30 checks name Default.** A green `main` after step 2 depends on finding them all. Mitigation: the grep in step 2
   and the core-stability rule (no core work on top of a red check).
4. **A single install's first start changes** (decision 5), which `CLAUDE.md` says must keep behaving as before. Thomas
   decided it: this is the one accepted exception.

## What is not decided

- The names, icons, shapes, first screens and tab lists of the six shipped templates (decision 2; the whiteboard).
- Whether a "Blank"-style plain template is wanted in place of Default (#1524 asks; Thomas's words lean against: "If we are
  missing a template that covers what they need, we can work around that").
- The request flow, and the host console's and Manage's meaning of "enabled" (questions 3 and 7).

## Open questions for Thomas

1. Answered, see decision 4. (The numbers below stay as they are, so the references to them hold.)
2. Answered, see decision 5.
3. **Asking for a module: who asks, who answers, what the asker sees, and what an approval widens?** Lean: a member or
   moderator asks from the layout picker (a "More" list of modules the plan allows that are not on) and from an area whose
   module is off; owners and the admin answer in Manage > Modules and by the bell (`tellOwners`); the asker sees "Asked"
   and gets a bell notice with the answer; an approval turns the module on for the environment, because that is the only
   gate; a module the plan leaves out says "Not in this <environment>'s plan" and cannot be approved. Guests and agents do
   not ask. Blocks step 6 only.
4. **When a space is made from a template whose modules are not all on, does the maker get an offer to turn them on?** Lean:
   an owner or the admin sees "This template uses Budget and Maps, which are off here. Turn them on?"; a member sees the
   same sentence with "Ask" once question 3 is built. Does not block steps 1 to 3.
5. **A seeded workspace that names a module that is not on: keep the area (showing "not on here") or leave it out?** Lean:
   keep the area, leave out the tab row (nav entries draw only from the enabled list). Small; taken as the lean unless you
   say otherwise.
6. **May a space narrow the environment's list?** Lean: no, not now. A space already chooses what its nav and layouts show,
   which covers "I don't want Budget here" without a second gate. Revisit if testers ask.
7. **What does "enabled for the environment" mean on the host console?** Lean: the host's plan says what an environment may
   turn on (as now, hosted only); Manage's Modules page is the one list; the host console shows that list on the
   environment's panel, read only. Does not block a step.

**Small choices taken** (the planner's leans, written down per "Decisions stick"; built unless Thomas says otherwise): a tab
row may name only modules the template lists; `"*"` goes with Default; deleting a template in use is refused for owners'
templates too; a recorded template the server no longer has reads as no template, with a sentence in Manage.
