# Template Tab List Plan

**Audience:** Thomas decides. server-development builds the template key and the seed; experience-design builds the list in the two template editors. A core change (`server/`, the stored template format), so it gets an independent read.

**Status:** Short note for Thomas, 2026-11-19, by product-planner. Nothing is built. Thomas, looking at the template editor's Default Workspace part, in his words: "would it not be easier to have a list stacked from 1st to last like we have in other places with a "show" check? that would let them set the enabled and order the tabs appear. The first position being the default one?" He asked for a short note and a quick build, then feedback.

**Update, 2026-12-05, by product-planner.** The list proposed below is built (#938, `main`), in a different shape from the proposal: `workspace.shared` and `workspace.tabs`, where a row of `tabs` is `{ id, show }` for a module's workspace or `{ shared: <name>, show }` for one of the template's shared workspaces (`WORKSPACE_KEYS`, `server/templates.js`; `Store#workspaceSeed`, `server/store.js`), not a list of shown ids. Where this text and the code differ, the code is right; the sections from "The proposal" to "Questions that block a first build" are kept as the record of the first note. Thomas's decision of 2026-12-05, a per-space reset to the template (Decision 1), is built (#1583).

**Update, 2026-12-06, by product-planner.** After trying the reset, Thomas said nothing told him a template had changed or that the reset existed. He decided how owners are told: decisions 2 to 10 below, with the contract in "Tell owners when a template changed: the contract" at the end. Decisions 2 to 5 are his; 6 to 10 are small choices taken by lean and he may reverse them. Nothing in 2 to 10 is built.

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

Thomas's, except where a decision says it was taken by lean. Nothing else in this plan is decided; the first note above was built on his word for a quick build and feedback, and its choices were not numbered. Decision 1 is built (#1583). Decisions 2 to 10 are not built.

1. **A space resets its own tabs to its template** (2026-12-05; asked as a choice, he took the planner's lean). After he accepted the new versions of the Projects template, his existing space kept the old shared workspace name, the old tab order and no Goals tab. A template's `workspace` is seeded on a new space only (`Store#seedWorkspaces`: "A later change of template touches none of it"). The update offer (`applyWorkspaces`, `server/templates.js`) can add a template workspace by name where a space has none of that name (it goes last; the space's tabs and default are never written) and, on **Replace mine**, overwrite the shape, areas and icon of the same-named one (never rename, never reorder). Nothing brought an existing space to the template's names or order. The decision is a button, **Reset tabs to the template**, in that space's Set up. It acts on that one space and nothing else.
   - **Who.** An owner, the admin, and a moderator of that space: the people who may already save the space's tabs and default (`MODERATOR_SPACE_FIELDS` in `server/index.js`, `canSetDefault` in `layoutSpaceFor`). No new permission.
   - **What it writes, in this order.** (a) Each of the template's shared workspaces the space does not have, by name, is added (the offer's add). Each it has by name is set to the template's shape, areas and icon (the offer's replace). (b) The space's `tabs.order`, `tabs.hide` and `defaultLayout` are written from the template's `workspace.tabs`, the same seed a new space gets (`workspaceSeed`).
   - **What it never does.** A shared workspace the template does not name is never deleted or changed: it follows in the order and is hidden, and the owner can show it again. It never renames a workspace. It does not turn a module on: a tab for a module that is off in the environment is listed and appears when the module is turned on (the offer's modules row turns modules on). Every other setting of the space is untouched.
   - **The confirm.** It says exactly this before anything changes (its words are under "The contract").
   - **No template workspace, no button.** A template with no `workspace` makes the button absent.
   - **The offer stays as it is** and nothing else reaches existing spaces. The offer's text says plainly that order and names are for new spaces and each space resets its own. (Decisions 2 to 4 later add to the offer.)

2. **Owners are told with a banner, then a panel** (Thomas, 2026-12-06; asked as a choice, he took the recommendation). His words, after trying decision 1: "NOTHING at all TOLD ME that ANYTHING CHANGED nor that this was even a thing. I would have expected, as admin, a popup that said: 'The Projects template has been updated. Would you like to adopt the new version of the template? (Recommended) Here is what changed: [list]. Heads-up: you will lose any layout customizations like navigation order, titles, etc. but you will not lose any personalized workspaces you created.'" What is decided: owners and the admin see a one-line banner on Home and on Manage while an offer is open. It opens a panel with what changed, a heads-up about what is replaced and kept, the workspace rows (add, **Replace mine**) and one **Adopt** action. Not a sign-in popup, and not the badge alone. By lean, the banner has no dismiss; it goes when the offer closes.

3. **Adopting can reset the spaces' tabs too, with one tick, on by default** (Thomas, 2026-12-06; recommendation taken). The panel has `Also reset the tabs of these N spaces (recommended)`, with their names listed (20 at most, then `and N more`). For each, the confirm calls the existing per-space reset (`resetTabs`) after the modules are turned on. One tick for all the spaces, not one each; the per-space button in Set up stays for leaving one out.

4. **The list says which part changed** (Thomas, 2026-12-06; recommendation taken). Plain lines: modules turned on, the Lobby's words and the new-space profile, workspaces added or replaced, tab order changed; plus one fixed line that words and phases update by themselves. A new `tabs` part in `PARTS` makes a tab-only change open the offer. No new storage for the list: it does not say which tab was added or moved.

5. **The heads-up, as the intent** (Thomas, 2026-12-06). His wording: "Heads-up: you will lose any layout customizations like navigation order... but you will not lose any personalized workspaces you created." The panel must word it truthfully as the code behaves: a person's own workspaces, and shared workspaces the template does not name, are kept, hidden. Titles of same-named workspaces are kept. The shape, areas, icon and tab order (which tabs show, which opens first) are replaced. Nothing is deleted. The suggested text is in the contract.

Decisions 6 to 10 are small choices taken from the planner's leans (`CLAUDE.md`: for a small choice take the lean, write it down and say so). Thomas may reverse any of them.

6. **The per-space key is a fingerprint, not a version number** (by lean). `tabsFrom` on the space is the fingerprint of the template's whole `workspace` part (`shared` and `tabs`) the space's tabs were last set from. A version bump that changed only words does not raise the notice.

7. **A space with no key counts as older** (by lean). Each space made before shows the notice once, until reset or **Keep mine**. No migration.

8. **A reset does not rename the old seeded workspace in the first build** (by lean). The old "Workspace" stays and is hidden beside the new one. Nothing records that the template seeded a workspace, so a rename needs a stored record and a template key; that is step 5, deferred, built only if Thomas wants it.

9. **The space banner has no dismiss** (by lean). It has **Reset tabs** and **Keep mine**; **Keep mine** writes the template's current fingerprint and hides the banner until the template changes again.

10. **A space that can't be reset is skipped and named** (by lean). It is left as it was, named in the answer and in the sentence after **Adopt**; the rest are still reset. It is never an error for the others.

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


## Tell owners when a template changed: the contract

Decisions 2 to 10 above are the rule. This section is what the server half and the pages half build. It comes from the proposal of 2026-12-06 (Thomas's words in decision 2) and replaces it. Read as code, not run.

### What is true in the code today

- **The page shows no workspace rows.** The server's offer has them: `workspaceOffer()` answers `{ spaces, rows, full }`, each row with `add`, `here` and `differs`, and the confirm takes `workspaces` and `replace` (`applyTemplateOfferNow`, `server/index.js`). `public/template-offer.js` draws only the hint line `data-offer-workspace-note`, and its confirm body never sends `workspaces` or `replace`. So no owner can add or replace a workspace from any page today.
- **Nothing in the offer says what changed.** It lists what the template has that the environment lacks (modules to turn on, the Lobby's words, the new-space profile, workspaces). The only sign outside the panel is a "1" badge on Manage's Template tab (`renderTemplateBadge`, `public/admin.js`).
- **`partFingerprints` says which part differs, never how.** `applied` in the environment's template record holds one 16-character hash for each of `modules`, `lobby`, `spaceDefaults` and `workspace`. What a line can say comes from comparing the template with the environment as it is now (`offerFor`).
- **A change of tab order alone opens no offer.** The `workspace` part's value is `workspace.shared` only; `workspace.tabs` is left out on purpose (`partValue`, `server/templates.js`; template-workspaces decision 6). Decision 4 changes that.
- **Words, phases and the home icon are read live** from the template. They are not in `applied`, so nothing can say they changed.
- **A space records only which template it reads** (`space.template`). It records nothing about the tabs it was set from.
- **The offer reaches only spaces that read the environment's template** (`spacesReading`, via `Store#lensTemplateOf`).
- **What the reset does to titles** (`resetTabs`, `server/templates.js`): a same-named workspace keeps the space's spelling of its name; a workspace the template names and the space lacks is added; a shared workspace the template does not name, including an old "Workspace", is kept and hidden. Nothing is renamed or deleted. The module tabs' names are the template's words, read live.
- **No workspace records that the template seeded it.** `Layouts#add` stores `by` and `at` only; the ids are random.

### Reuse check

| Piece | What core has | Case |
|---|---|---|
| Telling the owner | The offer and its panel, `renderOffer` in `public/template-offer.js`, drawn by Manage's Template tab and the console's environment card; `offerIsOpen`; the "1" badge; `public/environment-banner.js` with `.sdk-banner`. | Use them. Extend the offer's answer and the panel once (the console gets it free). One new banner built like the environment banner. |
| What changed | `offerFor` (modules, Lobby, profile, `workspace.rows`) and `partFingerprints`. | Use `offerFor`. Extend `PARTS` once with a `tabs` part. |
| Resetting many spaces | `resetTabs(env, template, spaceId, { by })`, `spacesReading`, the offer's confirm run one step at a time (`templateTurn`), `tellWorkspaceChanged`. | Use them. The confirm calls `resetTabs` once for each space; no second copy of the rule. |
| The confirm wording | `confirmDialog` (`public/confirm.js`) and `resetTabsWords` (`public/space-setup.js`). | Use them. |
| A space's notice | `GET /api/spaces/:id/layouts` (already carries `resetTabs` to those who may), the reset route, `.sdk-banner`. | Use them. One new flag on the answer, one route, one banner on the space page. |
| What a space was set from | Nothing. `fingerprint()` in `server/templates.js` hashes a value. | Extend core once: a stored key on the space and a fingerprint of the template's whole `workspace` (decision 6). |

### The panel

- **The banner** (decision 2). To owners and the admin, on Home and on Manage, while an offer is open: `The <template name> template has been updated. Review what changed.` and a button that opens Manage's Template tab at the panel. No dismiss. It goes when the offer closes. It reads the template record the way the badge does; how (a call on `GET /api/environment/template` or a flag on the environment in `/api/me`) is the builder's choice. Members, guests and agents never see it.
- **The panel** holds, in this order: the title and the recommendation, the list of what changed, the heads-up, the workspace rows, the reset tick, one **Adopt** action. Suggested title, in the environment's words: `The Projects template was updated. Adopt the new version? (Recommended)`
- **The list** (decision 4), one plain line for each part that changed:
  - modules to turn on, with the plan's refusals (`offer.modules`);
  - the Lobby's name or description and the new-space profile (`offer.lobby`, `offer.spaceDefaults`);
  - workspaces added or replaced, as a count (`offer.workspace.rows`): `Adds Overview to 3 spaces; 1 space has an Overview that differs.`;
  - `The tab order and which tabs show changed.` (the `tabs` part);
  - one fixed line, always: `Words and phases already follow the template, in every space.` It says nothing of whether they changed, because nothing records it.
  The list never says which tab was added or moved. A version that changes only `workspace.tabs` opens the offer; **Adopt** on it records the new hash and changes nothing else when nothing is ticked.
- **The heads-up** (decision 5). Wording is a suggestion for the builder, in the environment's words, and must stay true to the code:
  `Heads-up: for the spaces you reset, you lose changes you made to the tab order, which tabs show and which opens first. A workspace the template names takes the template's shape, areas and icon, and keeps its own title; if you changed one, those changes are replaced. Your own workspaces, and shared workspaces the template doesn't name, are kept and hidden. Nothing is deleted.`
- **The workspace rows.** Each row: its name, `adds to N spaces`, `differs in M` (the server already answers `differs` by name, at most 20, `differsMore`), the add tick and the **Replace mine** tick, sent as `workspaces` and `replace`. One line says that a space reset by the tick below always has same-named workspaces set to the template's, whatever **Replace mine** says.
- **The reset tick** (decision 3). `Also reset the tabs of these N spaces (recommended)`, ticked, with the spaces' names listed, at most 20 and `and N more`. N counts the spaces that read the template and whose `tabsFrom` differs (decision 6). No tick when N is 0. One tick for all; the per-space button stays for anyone who wants to leave one out.
- **After Adopt.** One plain sentence: `Reset the tabs of 3 spaces. 1 could not be reset: Kickoff (too many workspaces).`

### Server, the offer (step 1)

- `PARTS` gains `tabs`, a fingerprint of `workspace.tabs`, so `offerIsOpen` and `partFingerprints` see a tab-only change.
- The offer's answer carries what the page needs for the list (which parts differ, and the workspace rows it already has) and the spaces to reset: id and name for at most 20, a count of the rest.
- The confirm gains `resetSpaces` (boolean). When true it runs, after the modules are turned on, `resetTabs` for each space that reads the template and whose `tabsFrom` differs, one at a time, `by` the person who pressed. The modules first, so the tabs for modules just turned on show. All the spaces are reset, not only the 20 named.
- A space `resetTabs` refuses (over `LAYOUT_LIMITS.shared`, or nothing would be on) is left as it was and named; the others go on (decision 10).
- Answer: the existing fields and `reset: { done, refused: [{ id, name, why }] }`. `done` counts the spaces reset.
- The existing `workspace-changed` notices go out for each reset, as the reset route does. A stale `offerId` still refuses with nothing written. A space with its own other template is not in it.
- No new storage for the list.

### Server, the space (step 3)

- **The key.** `tabsFrom` on the space record: the 16-character `fingerprint()` of the template's whole `workspace` (`shared` and `tabs`) that the space's tabs were last set from (decision 6). Written by `Store#addSpace` from the space's template, by `resetTabs`, and by **Keep mine** (the template's current one). Written in the same save as the tabs, so a failed reset leaves the notice. Changing a space's own template in Set up leaves `tabsFrom` as it was, so the notice shows if the new template's `workspace` differs. No migration: a space with no key counts as older (decision 7).
- **The flag.** `GET /api/spaces/:id/layouts` gains one flag beside `resetTabs`, for those who may set tabs: true when the space has a template with a `workspace` to reset to (`hasTabsToReset`) and its `tabsFrom` is absent or differs from the template's now. Nobody else gets it. A version bump that changed only words sets it for nobody.
- **Keep mine.** One route (the builder names it; the behaviour is the contract): `POST /api/spaces/:id/keep-tabs`, no body. The same people and refusals as the reset (401, 403, 404, the Lobby 400, a template with no `workspace` 400). It writes `tabsFrom` and nothing else, and answers the space as `PATCH` does.

### Pages, the space (step 4)

- **The banner.** At the top of a space, to those who get the flag: `This space's tabs are from an older version of the <template name> template.` with **Reset tabs** (the same confirm as Set up, `resetTabsWords`) and **Keep mine**. No dismiss other than **Keep mine** (decision 9). It goes when either is done.
- **Set up.** The Layouts hint says the same in one line when the flag is true.

### Left to build, in order

Not decided: the build kind; Thomas names it. Each step changes the core, so a feedback or production build gets the independent read.

| Step | Job | Agent | Waits on |
|---|---|---|---|
| 1 | **Server, the offer.** The `tabs` part; the offer's answer; `resetSpaces` and the answer `reset`; the notices | server-development | Thomas's go |
| 2 | **Pages, the offer.** The workspace rows, the list, the heads-up, the reset tick, the sentence after Adopt, the banner on Home and Manage | experience-design | Step 1 |
| 3 | **Server, the space.** `tabsFrom`, the flag, **Keep mine** | server-development | Thomas's go (step 1 for the confirm's use of `tabsFrom`) |
| 4 | **Pages, the space.** The banner on the space page, the line in Set up | experience-design | Step 3 |
| 5 | **Deferred, only if wanted:** the seed record and a `was` key so a reset can rename the old seeded workspace (decision 8) | server-development, then experience-design for the template editors | Thomas's call on the rename |

Steps 1 and 3 each leave the pages working: the new fields are unread until the pages read them. The confirm's `resetSpaces` needs `tabsFrom` to pick spaces, so build step 3 before or with step 1, or build step 1 to pick every space that reads the template until the key exists. The builder says which.

### Verify

**Checked by a tool.** In `tools/check-template-switch.mjs` (the neighbour that covers `offerFor` and the confirm):

- A version that changes only `workspace.tabs` opens the offer; **Adopt** with nothing ticked closes it and changes nothing else.
- `resetSpaces` resets exactly the spaces that read the template and whose key differs, in order, after the modules are on, and reports `done`.
- A space over the cap or with nothing to show is named in `refused` and the rest are reset.
- A space with its own other template is not reset. A stale `offerId` refuses with nothing written. The offer's answer names at most 20 spaces and counts the rest.

In `tools/check-reset-tabs.mjs`: the reset writes `tabsFrom`; **Keep mine** writes it without touching the tabs; the flag is present only for those who may set tabs and only when the key is absent or differs; a space made before (no key) gets the flag; permissions for **Keep mine** match the reset (owner, admin and this space's moderator 200; another space's moderator, member, guest and agent 403; signed out 401; an aside 404; the Lobby 400). `tools/check-layouts.mjs` asserts the layouts answer whole, so its cases change. In `tools/check-templates.mjs`: a new space has `tabsFrom`.

**Needs a real server and a browser** (headless Chromium is enough; no LiveKit): the banner on Home and Manage for an owner and the admin and absent for a member; the panel's list, heads-up, rows and tick; Adopt with and without the tick; the sentence after; the space banner and its two buttons; narrow width and the keyboard.

**Not checked by any step:** a person in a real call while the bar changes under them (needs LiveKit), a real phone, Safari, Firefox, a real screen reader.

### Open questions

None blocks a build. Decisions 6 to 10 were taken by lean (`CLAUDE.md`, small choices), and Thomas may reverse any of them.

1. **Does a reset rename the old seeded workspace?** Decision 8 says no for the first build. It blocks step 5 only. His call decides whether a reset can ever remove the old workspace's tab.
2. **Is the heads-up wording right?** Decision 5 keeps his sentence as the intent and words the panel as the code behaves. The suggested text above is the planner's; he may want it shorter or sharper.
3. **The list names words and phases only in the fixed line.** Nothing records that they changed, so no line can say so. If he wants "Words changed" as a real line, a stored copy of the last applied words and phases is needed. Not planned.

**Not in this plan:** an offer for a space whose own template differs from the environment's (template-workspaces question 7), an undo of a bulk reset, a line that names which tab was added or moved, and removing a workspace the template dropped.
