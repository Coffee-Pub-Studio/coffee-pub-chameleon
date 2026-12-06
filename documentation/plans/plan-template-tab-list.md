# Template Tab List Plan

**Audience:** Thomas decides. server-development builds the template key and the seed; experience-design builds the list in the two template editors. A core change (`server/`, the stored template format), so it gets an independent read.

**Status:** Short note for Thomas, 2026-11-19, by product-planner. Nothing is built. Thomas, looking at the template editor's Default Workspace part, in his words: "would it not be easier to have a list stacked from 1st to last like we have in other places with a "show" check? that would let them set the enabled and order the tabs appear. The first position being the default one?" He asked for a short note and a quick build, then feedback.

**Update, 2026-12-05, by product-planner.** The list proposed below is built (#938, `main`), in a different shape from the proposal: `workspace.shared` and `workspace.tabs`, where a row of `tabs` is `{ id, show }` for a module's workspace or `{ shared: <name>, show }` for one of the template's shared workspaces (`WORKSPACE_KEYS`, `server/templates.js`; `Store#workspaceSeed`, `server/store.js`), not a list of shown ids. Where this text and the code differ, the code is right; the sections from "The proposal" to "Questions that block a first build" are kept as the record of the first note. Thomas's new decision, a per-space reset to the template, is at the end (Decision 1) and is not built.

## What exists today

- **A space already has an owner's order.** The space record holds `tabs: { order, hide }` (`cleanTabs()`, `server/layouts.js`). `systemLayoutsFor()` (`server/index.js`) answers the Fixed Workspaces in that order, and `layoutTabs()` (`public/primary-nav.js`) draws them in the order it is given, the Workspace too. Read as code. So plan-workspaces decision 13 is built, not only planned.
- **Set up already has the list.** Set up > Settings > Layouts has one row per layout with Show in the bar, Move up, Move down, a live region ("Calendar moved to position 2.") and a separate Opens first radio, which can also name a shared layout (`layoutRows()`, `withLayoutMoved()`, `movedWords()` in `public/space-setup.js`). Owners, the admin and moderators may change it. Read as code.
- **A template cannot set an order.** It has `workspace.show` (checkboxes) and `workspace.opensFirst` (a dropdown) (`WORKSPACE_KEYS`, `server/templates.js`). `workspaceSeed()` (`server/store.js`) turns them into `tabs.hide` and `defaultLayout` once, when a space is made, always in the default order. With no `show`, every Fixed Workspace shows. Read as code.
- **What opens on entering.** A person's last layout wins, then their own arrangement, then the space's `defaultLayout` (`firstVisitLayout()`, `public/opens-with.js`). So "opens first" only reaches someone with no remembered choice. Guests get no Fixed Workspaces and open the Workspace. Read as code.

## The proposal

1. In both template editors (the host console's, `public/host-templates.js`, and Manage's, `public/template-pages.js`), one ordered list replaces the "workspaces a new space shows" checkboxes and the Opens first dropdown.
2. One row for the Workspace and one for each Fixed Workspace (Calendar, Map, Conference, Whiteboards, Documents). Each row has a Show check, Move up and Move down. The Workspace's Show check is always on and can't be changed.
3. The first shown row opens first. The Workspace can move like any other row, as it can in Set up today.
4. The new template key is `workspace.tabs`: the shown ids in order, for example `["conference", "workspace", "calendar"]`. It must contain `workspace`. `show` and `opensFirst` are removed with no alias.
5. A new space is seeded from it: `tabs.order` is the list followed by the rest, `tabs.hide` is the rest, and `defaultLayout` is the first id unless that is `workspace`. After that the space keeps its own order, and Set up changes it as it does today.
6. The rows reuse Set up's Layouts rows (the same markup and helpers, moved to one shared file), not `public/list-rows.js`. That file edits labels, icons and colours with Remove and Add, so it doesn't fit.
7. Test data: the shipped Gaming, Education, Mentoring and Projects files are rewritten, and any owner's own template stored with `show` or `opensFirst` is reset. Spaces keep their stored `tabs`.

## What changes in code

`server/templates.js` (the key and its check), `server/store.js` (`workspaceSeed()`), `server/index.js` (`lookView()`'s guest rule), `templates/*.json`, `public/template-pages.js`, `public/host-templates.js`, `public/host.html`, `public/space-setup.js` (the rows moved to a shared file), and the checks that name `show` or `opensFirst`: `check-templates`, `check-pinned-workspaces`, `check-pinned-pages`, `check-template-lens`, `check-template-pages-b`, `check-admin-load`.

## Questions that block a first build

1. **Does Set up follow the same rule?** Today Set up has a separate Opens first radio, and it can name a shared layout. Lean: build the template list first and leave Set up as it is. Change Set up only if the feedback asks for it. This blocks only whether step 2 touches Set up.
2. **A template with no list (Default, Travel, an owner's template saved without one).** Lean: as today, the Workspace first, then every Fixed Workspace in the default order. Write the list out in all six shipped files so each one says what it opens.

## Decisions

Thomas's. Nothing else in this plan is decided; the first note above was built on his word for a quick build and feedback, and its choices were not numbered.

1. **A space resets its own tabs to its template** (2026-12-05; asked as a choice, he took the planner's lean). After he accepted the new versions of the Projects template, his existing space kept the old shared workspace name, the old tab order and no Goals tab. A template's `workspace` is seeded on a new space only (`Store#seedWorkspaces`: "A later change of template touches none of it"). The update offer (`applyWorkspaces`, `server/templates.js`) can add a template workspace by name where a space has none of that name (it goes last; the space's tabs and default are never written) and, on **Replace mine**, overwrite the shape, areas and icon of the same-named one (never rename, never reorder). Nothing brought an existing space to the template's names or order. The decision is a button, **Reset tabs to the template**, in that space's Set up. It acts on that one space and nothing else.
   - **Who.** An owner, the admin, and a moderator of that space: the people who may already save the space's tabs and default (`MODERATOR_SPACE_FIELDS` in `server/index.js`, `canSetDefault` in `layoutSpaceFor`). No new permission.
   - **What it writes, in this order.** (a) Each of the template's shared workspaces the space does not have, by name, is added (the offer's add). Each it has by name is set to the template's shape, areas and icon (the offer's replace). (b) The space's `tabs.order`, `tabs.hide` and `defaultLayout` are written from the template's `workspace.tabs`, the same seed a new space gets (`workspaceSeed`).
   - **What it never does.** A shared workspace the template does not name is never deleted or changed: it follows in the order and is hidden, and the owner can show it again. It never renames a workspace. It does not turn a module on: a tab for a module that is off in the environment is listed and appears when the module is turned on (the offer's modules row turns modules on). Every other setting of the space is untouched.
   - **The confirm.** It says exactly this before anything changes (its words are under "The contract").
   - **No template workspace, no button.** A template with no `workspace` makes the button absent.
   - **The offer stays as it is** and nothing else reaches existing spaces. The offer's text says plainly that order and names are for new spaces and each space resets its own.

## Reset tabs to the template: the contract

**Reuse check** (`CLAUDE.md`, Reuse before building):

| Piece | What core has | Decision |
|---|---|---|
| Adding and replacing a template's shared workspaces in one space | `applyWorkspaces` and its helpers (`offeredWorkspaces`, `hasWorkspace`, `workspaceDiffers`, `sameName`), `Layouts#add` and `#update`, in `server/templates.js` and `server/layouts.js`. `applyWorkspaces` loops over every space that reads the template. | Extend core once. Pull the body of that loop into one function for one space and have `applyWorkspaces` call it, so the offer and the reset share one add and one replace. Neither copies the other. |
| The order, hidden list and default | `Store#workspaceSeed` and `cleanTabs`. | Use it. One small extension: it must also take the space's own shared workspaces that the template does not name, so they follow in the order and are hidden. `Store#seedWorkspaces` for a new space is unchanged. |
| Saving tabs and default with the keep-one-on rule | `Store#updateSpace` (`patch.tabs`, `patch.defaultLayout`). | Use it. |
| Who may | `isOwner`, `moderates`, `layoutSpaceFor`'s `canSetDefault`. | Use them. |
| The notice to people with the space open | `tellWorkspaceChanged` (`added`, `saved`, `tabs`, `default`). | Use it. |
| The confirm | `confirmDialog` in `public/confirm.js`, with its `run` option so a refusal reads inside the dialog. | Use it. |
| The button and its place | Set up's Layouts section (`public/space-setup.js`, the same section that holds Show in the bar, Move up, Move down, Opens first). | Build the one button there, because only Set up needs it. |
| The offer's sentence | `public/template-offer.js`, the one piece Manage's Template tab and the console both draw. | Change the words there, once. |

**Server (server-development; core).**

- **Route.** `POST /api/spaces/:id/reset-tabs`, no body. The route's name is a suggestion for the builder; the behaviour is the decision.
- **Who.** Signed in, and an owner, the admin or this space's moderator (the same people as `PATCH /api/spaces/:id` with `tabs`). 401 signed out; 403 a member, a guest or an agent (one sentence, as `bringAccess` words its own); 404 a space that does not exist or an aside's id.
- **Which template.** The one the space reads now: its own `template`, else the environment's (the one a new space made here would take). Live, as it is now, not as it was when the space was made.
- **Refusals**, 400, one sentence each, and **nothing is written** when any applies. All of them are checked before the first write, because the shared workspaces and the space record are two stores:
  - the template has no `workspace` (or nothing in it a space can take);
  - adding would take the space over `LAYOUT_LIMITS.shared` (10) shared workspaces;
  - the result would leave nothing on in the bar for everyone (`updateSpace`'s keep-one-on rule), for example a template whose only shown tabs are for modules that are off here.
- **The Lobby.** No button and a 400: the offer leaves the Lobby out, and so does the reset.
- **What it writes.**
  1. For each of the template's shared workspaces, in the template's order: missing by name (`sameName`, the offer's rule) is added last, by the person pressing; present by name and different is set to the template's shape, areas and icon (an icon only when the template gives one), keeping its id and the space's own spelling of the name. A shared workspace with every area empty is skipped, as in the offer (template-workspaces decision 10): it is not added and not replaced.
  2. `tabs.order`, `tabs.hide` and `defaultLayout` from `workspaceSeed` over the template's `workspace.tabs`, with the space's own ids for the shared rows. Rows in the template's order come first; a row with `show: false` is hidden. Every other workspace the space has follows in the order it has now (modules' workspaces and the space's own shared ones) and is hidden. The default is the first shown row, as for a new space. If the seed gives no default, the space's default is cleared, so the space opens as a new one would.
  3. When the template has `shared` and no `tabs`, the result is a new space's: the template's shared workspaces first, shown, the first one the default; everything else follows, hidden.
- **What it never writes.** It never deletes a layout, never renames one, never touches a person's own layouts, a member's arrangement or last visit, `members`, `phases`, `budget`, the welcome note, the call settings, the modules on or off, or the template record.
- **Answer.** 200 `{ space, added, saved, hidden }`: how many workspaces were added and set, and the names of the space's own workspaces that were hidden because the template does not name them (so the page can say so). The `space` is the answered space as `PATCH` answers it.
- **Notices.** The existing `workspace-changed` event, once for each workspace added (`added`) or set (`saved`), then one `tabs` event for the bar, `by` the person who pressed. Nobody is left out but the person who pressed. No Undo, as in template-workspaces decision 8.
- **Who may see the button.** The Layouts section's data (`GET /api/spaces/:id/layouts`, answered to those who may set tabs) gains one flag, `resetTabs`, true when the space's template has a `workspace` to reset to. The button is shown only when it is true. Guests and people who cannot set tabs get nothing new.

**Pages (experience-design; core).**

- **Where.** Set up > Settings > Layouts, under the rows of tabs, to those who may set them, when `resetTabs` is true. Not in the Lobby's Set up.
- **The button.** **Reset tabs to the template**, a plain secondary button. It acts at once on the server, not on the unsaved draft of the rows above it, so the confirm says when that draft is dropped.
- **The confirm** (`confirmDialog`, kind `plain`, the action is **Reset tabs**, Cancel beside it). Title: `Reset tabs to the template?` Message, with the environment's words for space and workspace:
  `This adds the template's workspaces this space doesn't have, and sets the ones with the same name to the template's. Then the tabs take the template's order. Workspaces the template doesn't name are kept, moved to the end and hidden; you can show them again. Nothing is deleted, and nothing else in this space changes.`
  If the Layouts rows have unsaved changes, one more line: `Changes you haven't saved in the tabs above are dropped.` A refusal from the server reads inside the dialog (`run`).
- **After.** The Layouts rows are read again from the server. A line under the button, plain: `Tabs reset to the template.` and, when `hidden` is not empty, `Hidden because the template doesn't name them: <names>.` The live region says the first sentence.
- **The offer's text** (`public/template-offer.js`, the Workspaces group): add one plain line under its heading, `New spaces get the template's workspace names and tab order. A space that already exists keeps its own; its owner can reset it in Set up.` (the space word is the environment's.)

## Left to build, in order

Each step changes the core (`server/`, `public/`, a stored record and an API answer). Not decided: the build kind; Thomas names it.

| Step | Job | Agent | Waits on |
|---|---|---|---|
| 1 | **Server.** Pull the per-space add and replace out of `applyWorkspaces`; `workspaceSeed` takes the space's other shared ids; the route and its refusals, checked before any write; the notices; `resetTabs` on the layouts answer; checks added to `tools/check-template-switch.mjs` (the neighbour that covers `applyWorkspaces`) and `tools/check-templates.mjs` if the seed changes | server-development | The decision; Thomas's go |
| 2 | **Pages.** The button and its confirm in Set up's Layouts section; the offer's one new line | experience-design | Step 1 merged |

Step 1 alone leaves the pages working (the button is absent until the page reads `resetTabs`).

## Verify

**Checked by a tool** (step 1; new cases in `tools/check-template-switch.mjs`):

- A space made before the template changed (old name, old order, no Goals tab, an extra shared workspace of its own) is reset: the template's missing workspaces are added, a same-named one is set to the template's shape, areas and icon and keeps its id and spelling, `tabs.order` and `tabs.hide` are the template's rows then the rest hidden, and `defaultLayout` is the first shown row.
- The space's own shared workspace the template does not name still exists, unchanged, hidden, after the template's rows.
- Nothing else on the space record, and no module's on or off state, changed (compare the whole record before and after, apart from `tabs` and `defaultLayout`).
- A template with no `workspace`: 400 and no write; `resetTabs` is absent from the layouts answer.
- Over 10 shared workspaces: 400 and no write. A result with nothing on: 400 and no write (the layouts file and the space record are both as before).
- A space whose template shows a tab for a module that is off: the tab is in the order and is not turned on.
- Permission: owner, admin and this space's moderator 200; another space's moderator, member, guest and agent 403; signed out 401; an aside's id 404; the Lobby 400.
- An empty shared workspace in the template is neither added nor set.
- The notices: one for each add and set and one `tabs`, to the other people with the space open.
- The new space's seed is unchanged (`tools/check-templates.mjs` and the neighbour that covers `workspaceSeed` still pass).

**Needs a real server and a browser** (headless Chromium is enough; no LiveKit): the button is there for an owner and a moderator and absent for a member and in a space whose template has no `workspace`; the confirm's words; Cancel changes nothing; **Reset tabs** shows the template's names and order, with the extra workspace hidden and shown again by its switch; the offer's new line; narrow width and the keyboard (focus lands on the confirm's action, then back on the button).

**Not checked by any step:** a person in a real call while the bar changes under them (needs LiveKit), a real phone, Safari, Firefox, a real screen reader.

## Open questions

None blocks the build. These leans were taken by the planner on 2026-12-05 (`CLAUDE.md`: for a small choice take the planner's lean, write it down and say so). They are not Thomas's answers, and he may reverse any of them.

- **A space that left the template's modules off: does it still list their tabs?** Lean: yes. The seed lists every tab the template names, as a new space's does; a tab for a module that is off is in the order and does not show until the module is on (the offer's modules row turns it on). Ruled out: dropping those tabs from the order, which would make a later turn-on put them at the end.
- **A refusal when nothing would be on.** Lean: refuse and change nothing, with `updateSpace`'s own sentence ("Keep at least one workspace on."), rather than show a tab the person cannot open.
- **Unsaved rows in Set up.** Lean: the confirm warns that they are dropped, and the page reads the rows again after.
- **The Lobby.** Lean: no button, as the offer leaves it out.
- **A moderator's own edits to a same-named workspace are overwritten by the set,** as Replace mine does, with no Undo across spaces (template-workspaces decision 8). Lean: the confirm says "sets the ones with the same name to the template's" and that is all the warning. Alternative: a count and names in the confirm, like the offer's **Show which**. Costs one more field in the layouts answer.
- **The route's name and the answer's fields** are the builder's to adjust; the behaviour above is the contract.

## Proposed, not decided: tell owners when a template changed

**Status:** Proposal by product-planner, 2026-12-06. Nothing here is Thomas's decision and none of it is built. It follows from what Thomas said after trying the build with **Reset tabs to the template** (Decision 1, built in #1583), in his words: "NOTHING at all TOLD ME that ANYTHING CHANGED nor that this was even a thing. I would have expected, as admin, a popup that said: 'The Projects template has been updated. Would you like to adopt the new version of the template? (Recommended) Here is what changed: [list]. Heads-up: you will lose any layout customizations like navigation order, titles, etc. but you will not lose any personalized workspaces you created.'" He had accepted the environment's update offer. It changed modules, words and defaults, but nothing visible in his existing space, Bug Squash: it kept the old "Workspace" name, the old tab order and had no Goals tab.

If Thomas decides any of it, the decisions go in **Decisions** above, numbered, and this section is replaced by the contract.

### What is true in the code today

Read as code, not run.

- **The page shows no workspace rows.** The server's offer has them: `workspaceOffer()` answers `{ spaces, rows, full }`, each row with `add`, `here` and `differs`, and the confirm takes `workspaces` and `replace` (`applyTemplateOfferNow`, `server/index.js`). `public/template-offer.js` draws only the one hint line `data-offer-workspace-note`, and its confirm body never sends `workspaces` or `replace`. So no owner can add or replace a workspace from any page today, and nothing tells them what the workspace part would do.
- **Nothing in the offer says what changed.** The offer lists what the template has that the environment lacks (modules to turn on, the Lobby's words, the new-space profile, workspaces). It does not say "version 10 to 11" or why it is open. The only sign outside the panel is a "1" badge on Manage's Template tab (`renderTemplateBadge`, `public/admin.js`).
- **`partFingerprints` cannot list what changed.** `applied` in the environment's template record holds one 16-character hash for each of `modules`, `lobby`, `spaceDefaults` and `workspace`. A hash says which part differs, never how. What a list can say comes from comparing the template with the environment as it is now (`offerFor`), which needs no new storage and is what the rows already do. It cannot say what a part used to be.
- **A change of tab order alone opens no offer.** The `workspace` part's value is `workspace.shared` only; `workspace.tabs` is left out on purpose (`partValue`, `server/templates.js`; template-workspaces decision 6). So a new version that only reorders or adds tabs gives no open offer (`offerIsOpen`) and no badge. Projects 10 to 11 had a shared workspace change as well, which is why the offer opened. That reason is gone now the reset exists, and it is a gap.
- **Words, phases and the home icon are read live** from the template, so they change in every space at once and nothing records that they did. They are not in `applied`, so no list can say they changed.
- **A space records only which template it reads** (`space.template`, an id; `Store#addSpace`, `sanitizeSpace`). It records no version and no hash of the tabs it was set from, so nothing can tell a space made from version 10 from one made from 11.
- **The offer reaches only spaces that read the environment's template** (`spacesReading`, via `Store#lensTemplateOf`). A space with its own other template is never in it (template-workspaces, "Not in this plan").
- **What the reset does to titles, today** (`resetTabs`, `server/templates.js`). A same-named workspace keeps the space's own spelling of its name and takes the template's shape, areas and icon. A workspace of the template the space has no name for is added. A shared workspace the template does not name, including the old "Workspace", is kept untouched, moved to the end and hidden. Nothing is renamed or deleted. So "you lose titles" is not true today: no title is lost, and the old "Workspace" does not become "Overview"; a new "Overview" is added beside it and the old one is hidden. The module tabs' names are the template's words, read live; they are not stored per space, so there is nothing of them to lose.
- **No workspace records that the template seeded it.** `Layouts#add` stores `by`, the key of the person who made it, and `at`; `Store#seedWorkspaces` and `writeWorkspaces` pass the creating person (or `null`), and the ids are random. Nothing says "this one came from the template" or which template name it had. The first Projects workspace (version 10) was named "Workspace" and a check now forbids that name in a shipped template (#1560), so only spaces made before then have one.

### Reuse check

| Piece | What core has | Case |
|---|---|---|
| Telling the owner | The offer and its panel, `renderOffer` in `public/template-offer.js`, drawn by Manage's Template tab and the console's environment card; `offerIsOpen`, `templateView.offerOpen`; the "1" badge. An owner-only banner on every page: `public/environment-banner.js` with `.sdk-banner`. | Use them. Extend the offer's answer and the panel once; the console gets it free. One new banner, built like the environment banner. |
| What changed | `offerFor` (modules, Lobby, profile, `workspace.rows`) and `partFingerprints`. | Use `offerFor`. Extend `PARTS` once with a `tabs` part. |
| Resetting many spaces | `resetTabs(env, template, spaceId, { by })` and `spacesReading`; the offer's confirm, run one at a time (`templateTurn`); `tellWorkspaceChanged`. | Use them. The confirm calls `resetTabs` once for each space; no second copy of the rule. |
| The confirm wording | `confirmDialog` (`public/confirm.js`) and `resetTabsWords` (`public/space-setup.js`). | Use them. |
| A space's notice | `GET /api/spaces/:id/layouts`, which the space page already reads and which already carries `resetTabs` to those who may; the reset route; `.sdk-banner`. | Use them. One new flag on the answer, one banner on the space page. |
| What a space was set from | Nothing. `fingerprint()` in `server/templates.js` hashes a value. | Extend core once: a new stored key on the space and a fingerprint of the template's whole `workspace`. |

### 1. What the owner sees when the template has a newer version

The same four tellings belong together: a banner that says there is something, a panel that says what, a warning that says what is lost and kept, one action.

**Where it shows.**

- **(a) Banner plus panel (lean).** An owner, and the admin, see one line under the header on Home and on Manage while an offer is open: "The Projects template has been updated. Review what changed." with a button that opens Manage's Template tab at the panel. It stays while the offer is open (as the badge does) and has no dismiss. The panel holds the list, the warning and the action. Costs one small page piece next to `environment-banner.js`, and a read of the template record on those pages (`GET /api/environment/template` or a flag on `/api/me`'s environment, the builder's choice). Rules out nothing.
- **(b) A popup (`confirmDialog`) on sign-in** with the list inside, as Thomas wrote it. It is what he described, but it shows on every sign-in until adopted, in the way of whatever page he is on, and a dialog is a poor place for a long list. Costs the same plus a "seen" record so it does not come back at every page.
- **(c) The badge only, as today.** Ruled out: it is what he did not notice.

Lean: (a). The popup he described is the panel; the banner brings him to it from any page. Suggestion only; he may want (b).

**What the panel says.** Wording is a suggestion, in the environment's words:

> The Projects template was updated (version 10 to 11). Adopt the new version? (Recommended)
>
> What changed: [the list below]
>
> Heads-up: adopting resets the tabs of the spaces you choose to the template's: its workspaces, their order, which show and which opens first. You lose changes you made to those tabs. You keep your own workspaces and any workspace the template does not name; those stay and are hidden, and you can show them again. Nothing is deleted.

**The list, and where each line comes from.**

| Line | Source | New storage |
|---|---|---|
| Modules to turn on, with the plan's refusals | `offer.modules` | None |
| The Lobby's name or description; the new-space profile | `offer.lobby`, `offer.spaceDefaults` | None |
| Workspaces: "Adds Overview to 3 spaces; 1 space has an Overview that differs" | `offer.workspace.rows` (`add`, `differs`) | None; the page needs rows (below) |
| Tabs: "The tab order and which tabs show changed" | a new `tabs` part in `PARTS` (a hash of `workspace.tabs`) | None; one more hash in `applied` |
| Words, phases and the home icon | A fixed line only: "Words, phases and the home icon already follow the template, in every space." It says nothing of whether they changed, because nothing records it. | None |

A line that says exactly which tab was added or moved needs the old tab list. Options, for Thomas:

- **(a) Say that tabs changed, not which (lean).** No storage. The per-space step says what the reset will do in that space.
- **(b) Keep the last applied `workspace.tabs`** (a few rows, bounded by the template's own size limit) in the template record beside `applied`. Then the list can say "Goals added; Overview now first". Costs a stored array in the environment's record and a rule for when it is replaced.
- **(c) A "what's new" sentence written in the template file for each version.** Ruled out as lean: a new stored template format, and a sentence someone must remember to write.

**The workspace rows.** The page gets the rows it never had: each with its name, "adds to N spaces" and "differs in M" (the server already answers `differs` by name, at most 20, `differsMore`), the add tick and the **Replace mine** tick, sent as `workspaces` and `replace`. Step 2 below makes them mostly redundant for the spaces that are reset, so the panel says so in a line.

**Small choice (flagged):** the `tabs` part makes a version that changes only tabs open the offer, and Apply on it records the new hash and changes nothing else, as for any offer with nothing to tick.

### 2. Adopting and resetting the spaces' tabs in the same step

**Options.**

- **(a) A tick in the panel (lean).** "Also reset the tabs of these 4 spaces (recommended): Bug Squash, Kickoff, ..." (names listed, at most 20 and "and N more", as `differs` is). Ticked by default, because Thomas wrote "Recommended"; the warning above sits over it. One tick for all of them, not one each: the per-space button remains for anyone who wants to leave one out. The confirm body gains `resetSpaces: true`. The server runs `resetTabs` for each space that reads the template and whose recorded tabs differ (step 3 below), after the modules are turned on, so tabs for modules just turned on show. A space that cannot be reset (over the cap of shared workspaces, nothing would be on) is left as it was and named in the answer, not an error for the rest. Everyone with a changed space open is told as for the offer's own workspaces. Costs one field on the confirm, one loop on the server and one line in the answer (`reset: { done, refused: [{ id, name, why }] }`). Rules out nothing; the per-space button stays.
- **(b) No bulk; only the per-space notice (step 3).** Costs the owner one reset per space, but nothing is reset that a person did not look at. It is the safer reading of "you will lose your changes". It is what exists now plus a notice.
- **(c) Reset every space with no tick.** Ruled out: it changes everyone's bar with no say.

Lean: (a), with step 3 as well, since a space made later or left out still needs the notice. A suggestion; the tick's default (ticked) is a small choice to flag.

**What the warning may truthfully say.** Written from the code as it is now:

- The template's workspaces are added where a space has none of that name, and a same-named one takes the template's shape, areas and icon. If a moderator changed such a workspace, those changes are replaced. The offer's **Replace mine** tick does not decide this for a space that is reset: the reset always sets a same-named workspace.
- The tab order, which tabs show and which opens first are written from the template. This is the "navigation order" he names.
- A person's own workspaces, and a shared workspace the template does not name, are kept at the end and hidden. Nothing is deleted. A member's own arrangement and last visit are untouched.
- "Titles": no title of a template workspace is lost today; a same-named one keeps its spelling. The old "Workspace" is not renamed to "Overview"; it stays, hidden, beside the new "Overview". If the warning says titles are lost it is wrong; if Thomas expects the rename, see below.

**Should the reset rename the seeded workspace ("Workspace" to "Overview")?** It needs a way to know a workspace was the template's. Nothing records that (see above). Options:

- **(a) No rename (lean).** Say so plainly; the old one is hidden and the owner deletes it when they like. Costs a hidden tab per old space. Needs nothing.
- **(b) Record the seed from now on.** `Store#seedWorkspaces` and the reset's add write which template name each shared workspace came from (a key on the layout, or a map on the space: template name to layout id). Then the reset can tell "this is the template's seed" and a template can say, in its own file, what a workspace used to be called (a new key in a `shared` row, such as `was: ["Workspace"]`). The reset then renames and sets that one instead of adding a second. Costs a stored key, a template key and its check, and it does not reach spaces made before, which have no record. Those would still be handled by (a).
- **(c) Rename by the old name alone** (a `was` list with no record). Reaches old spaces too, but it renames a person's own workspace that happens to be called "Workspace". Ruled out as lean for that reason.

Lean: (a) for the first build, and (b) only if Thomas wants the rename; then it is its own step. This is his call: it decides whether a reset can ever remove the old workspace's tab.

### 3. A notice in each existing space

**What it shows.** To an owner, the admin and this space's moderators (the people for whom `resetTabs` is already true on the layouts answer), when the space was last set from an older version of the template's workspaces: one line at the top of the space, "This space's tabs are from an older version of the Projects template." with **Reset tabs** (opens the same confirm as Set up, `resetTabsWords`) and **Keep mine** (hides the line for this version). A line in Set up's Layouts hint says the same. Nobody else sees it.

**What it stores per space.** Options:

- **(a) A fingerprint of the template's `workspace` (lean).** A new key on the space record, for example `tabsFrom`: the 16-character hash (`fingerprint()` in `server/templates.js`) of the template's whole `workspace` (`shared` and `tabs`) the tabs were last set from. `Store#addSpace` writes it from the space's template; the reset writes it; **Keep mine** writes the template's current one. The notice shows when the space has a template with tabs to reset (`hasTabsToReset`) and its key differs from the template's now. It fires only when the template's workspaces or tabs changed, not for a version bump that changed only words.
- **(b) The template's version number** (`templateVersion`). Simpler to read, but every version bump fires the notice, including ones that touched nothing a reset changes. A bundled template's version goes up for any change.
- **(c) Nothing stored: compare the space with what a reset would give** (the planning half of `resetTabs`, run without writing). Never stale, but an owner who changed the tabs on purpose sees the notice for ever, with no way to say "keep mine".

Lean: (a). It also fires when a space's own template is changed in Set up, which is right: its tabs are no longer from that template. No migration (`CLAUDE.md`, the product is unreleased): the key is simply absent on a space made before, and a test space may be reset.

**Spaces made before this.** None of them has the key. Lean: absent counts as older, so each existing space shows the notice once, until an owner resets it or chooses **Keep mine**. The cost is one notice in a space whose tabs already match. A way to cut that (show it only when a dry run of the reset would change something) is option (c) used as a filter; it costs extra code and is not leaned.

**The server's part.** `GET /api/spaces/:id/layouts` gains one flag beside `resetTabs`, for those who may set tabs. **Keep mine** is one more route (the builder names it; the behaviour is the proposal) that writes the key and answers the space; same people may call it, the same refusals as the reset. Both the reset and **Keep mine** write the key in the same save as the tabs, so a failed reset leaves the notice.

### Build order and checks

Not decided: the build kind; Thomas names it. Each step changes the core, so a feedback or production build gets the independent read.

| Step | Job | Agent | Waits on |
|---|---|---|---|
| 1 | **Server, the offer.** A `tabs` part in `PARTS` and `offerIsOpen`; the offer's answer carries what the page needs for the list (`tabs`, and the spaces to reset with their names); the confirm takes `resetSpaces` and runs `resetTabs` for each space after the modules; answer `reset: { done, refused }`; the notices | server-development | Thomas's decisions in 1 and 2 |
| 2 | **Pages, the offer.** The workspace rows (add, Replace mine), the list, the warning, the reset tick and its names, the sentence after Apply ("Reset the tabs of 3 spaces. 1 could not be reset: ..."); the banner on Home and Manage | experience-design | Step 1 |
| 3 | **Server, the space.** The stored key, written by `addSpace`, the reset and **Keep mine**; the flag on the layouts answer; the route | server-development | Decision on 3 |
| 4 | **Pages, the space.** The banner on the space page and the line in Set up | experience-design | Step 3 |
| 5 | **Only if wanted:** the seed record and the `was` key (the rename) | server-development, then experience-design for the template editors | Thomas's call on the rename |

Steps 1 and 3 each leave the pages working: the new fields are unread until the pages read them.

**Checks it would need.** In `tools/check-template-switch.mjs` (the neighbour that covers `offerFor` and the confirm): a version that changes only `workspace.tabs` opens the offer and Apply with nothing ticked closes it; `resetSpaces` resets exactly the spaces that read the template, in order, after the modules are on; a space over the cap or with nothing to show is named in `refused` and the rest are reset; a space with its own other template is not reset; a stale `offerId` still refuses with nothing written. In `tools/check-reset-tabs.mjs`: the reset writes the space's key and **Keep mine** writes it without touching the tabs; the layouts answer carries the flag only for those who may set tabs; the key is absent on a space made before and counts as older; `check-layouts.mjs` asserts the layouts answer whole, so its cases change. In `tools/check-templates.mjs`: a new space has the key. Read as code only until a browser run: the banner, the panel and the list, the confirm's words, narrow width and the keyboard. Not checkable here: a real call while the bar changes under a person (needs LiveKit).

### Open questions for Thomas

Those that block step 1 are marked.

1. **(Blocks step 1.)** Banner and panel, or the popup he described (1, where it shows)? Lean: the banner.
2. **(Blocks step 1.)** Does the list need to say exactly which tabs changed (1, option (b), a stored copy of the last applied tab list), or is "the tab order changed" enough? Lean: enough.
3. **(Blocks step 1.)** Bulk reset: a tick, ticked by default, for all the spaces together (2, option (a))? Lean: yes.
4. **(Blocks step 5 only.)** Should a reset rename the template's old seed ("Workspace" to "Overview")? Lean: no; the old one is hidden. Today the warning must not say titles are lost.
5. **(Blocks step 3.)** The space's key: a fingerprint of the template's workspaces (lean) or the version number?
6. A space made before has no key. Lean: counts as older, one notice each.

**Small choices taken as leans, to flag:** the `tabs` part opens the offer on a tab-only change; the tick is ticked by default and covers all the spaces together, not one each; a space that cannot be reset is skipped and named, never an error for the rest; the notice has no dismiss other than **Keep mine**; the banner has no dismiss; words, phases and the home icon get one fixed line, not a list.

**Not in this proposal:** an offer for a space whose own template differs from the environment's (template-workspaces question 7), an undo of a bulk reset, and removing a workspace the template dropped.
