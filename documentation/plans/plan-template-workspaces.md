# Template Workspaces Plan

**Audience:** Thomas decides. If he approves, server-development builds the offer's new part, the apply body and the checks (`server/templates.js`, `server/index.js`, `tools/check-template-switch.mjs`); experience-design builds the rows a person ticks, in the one shared piece that draws the offer for Manage's **Template** tab and the host console (`public/template-offer.js`). Every step changes the core (`server/`, `public/`, a stored record and an API answer), so none is a module-lane or part-lane change: each is checked by its own checks and their neighbours when it lands, and by the whole `npm run check` at release prep, run by the project manager (`CLAUDE.md`, Testing scope). No module changes, so no module takes a version bump. content-manager documents after.

**Status:** Draft for Thomas, 2026-12-03, by product-planner. Asked for by Thomas on 2026-12-03, in his words: "yes, existing spaces should get template workspaces too given our recent changes." The main choices he made the same day, by clickable answers and in his own words, are under **Decisions**. Nothing here is built.

Updated 2026-12-03, later. Thomas answered the draft's open questions 1, 2, 4 and 6 by clickable box (decisions 8 to 11): how a moderator's edits are protected from **Replace mine**, when to build, empty workspaces, and the default. He asked for it to be built now, before the freeze, as a try build, server first and then the pages (decision 9). The project manager took the planner's lean for questions 3, 5 and 7; those are listed under "Leans taken for building" and are not Thomas's answers. The remaining "Lean (suggestion):" lines are small choices the builder builds as written.

**What was read.** `CLAUDE.md`; [plan-shared-workspaces](plan-shared-workspaces.md) (decisions 1 to 16, the contract, "The notice", "Leans taken for building"); [plan-templates-redesign](plan-templates-redesign.md) (decision 8 and the freeze estimate); [plan-release](plan-release.md), "The freeze"; [architecture-environments](../architecture/architecture-environments.md), "Templates" (all of it, including "Workspaces and pins", "Followed live, and applied once", "The offer" and "A space's own template"). In code: `server/templates.js` (all), `server/index.js` (`applyRecordedTemplate`, `offerIsOpen`, `switchTemplateNow`, `templateAnswer`, `offerIdOf`, `applyTemplateOfferNow`, `templateTurn`, both apply routes, `layoutSpaceFor`, the three layouts write routes, `tellWorkspaceChanged`), `server/store.js` (`cleanTemplateRecord`, `lensTemplateOf`, `addSpace`, `seedWorkspaces`, `workspaceSeed`, `syncDefaultLayout`, `tabIdsOf`, `onHereIds`, `shownIdsOf`), `server/layouts.js` (`LAYOUT_LIMITS`, `cleanTabs`, `tabsOf`, `Layouts#add`, `#update`), `public/template-offer.js` (all), the six files in `templates/` (their `workspace` and `version`) and `tools/template-versions.json`. Only searched: `public/admin.js` and `public/host.js` (where they call `renderOffer`), `public/template-pages.js` (the Default Workspace page's name). Everything here is read as code only; nothing was run.

## Why

Since steps 2 to 6 of plan-shared-workspaces, a space's workspaces are its own: shared workspaces stored in `layouts.json`, the tabs and the default on the space record. The template gives only the first version, on a new space (plan-shared-workspaces, "Leans taken for building", question 7). So a change of template, or a better workspace in a new version of the same template, never reaches a space that already exists.

What this means in practice (read as code only): every shipped template gives one shared workspace named "Workspace". An environment that switches from Default to Travel keeps, in every space, the Default template's empty "Workspace"; Travel's "Workspace" (Itinerary, Vault and To-do) reaches only spaces made after the switch. The same happens when the host improves a bundled template or an owner edits their own.

## What it is today

Read as code only.

- **What a template gives a space.** `workspace` takes `shared` and `tabs` only (`WORKSPACE_KEYS`, `server/templates.js:70`): `shared` is at most 10 `{ name, icon?, shape, areas }` (`SHARED_KEYS`, line 71), names unique without regard to case (line 353); `tabs` is rows `{ id, show }` or `{ shared, show }` (line 372 onward). The shipped templates (`templates/*.json`): Default (version 7) and Gaming (13) give "Workspace" with one empty area (`shape: "one"`, `areas: [null]`); Projects (10), Education (`learning`, 10), Mentoring (11) and Travel (20) give "Workspace" with modules in it.
- **Seeded on a new space only.** `Store#addSpace` (`server/store.js:2597`) calls `seedWorkspaces()` (line 2633) with the space's own template or else the environment's; it writes each shared workspace through `Layouts#add` with `by` the creator (or `null`) and puts `workspaceSeed()`'s (line 2649) `tabs` and `defaultLayout` on the space. Its comment says it: "A later change of template touches none of it." The Lobby is made by the store itself, not through `addSpace`, so it is never seeded.
- **A space keeps no trace of where a workspace came from.** A stored shared workspace is `{ id, name, by, at, shape, areas, icon? }` (`SHARED_FIELDS`, `server/layouts.js`); there is no template or key on it. Its name is the only link to the template's.
- **Adding and replacing a shared workspace.** `Layouts#add` (`server/layouts.js:361`) refuses a name the space has already, without regard to case (409 "There is already a layout called <name>."), and an eleventh (409 "This <space> has 10 shared layouts. Delete one first."). A new one is not in the space's `tabs.order`, so `tabsOf()` puts it after the ordered ones, and it is not in `hide`, so it is shown (`Store#shownIdsOf`, `server/store.js:3024`). `Layouts#update` (line 376) replaces the shape and areas in place: the id stays, so the tabs, the default and everyone's last tab still point at it; `at` moves, which drops each person's own resize of it (plan-shared-workspaces, step 4).
- **The offer.** `PARTS` is `['modules', 'lobby', 'spaceDefaults']` (`server/templates.js:91`). `partFingerprints()` (line 100) hashes each; `appliedPartsChanged()` (line 105) compares them to the record's `applied`. `offerFor()` (line 684) answers `{ modules, lobby, spaceDefaults }`, each part only when its fingerprint changed since `applied` (or always, with no `applied`). `applyOffer()` (line 716) applies the confirmed part. In `server/index.js`: `offerIsOpen()` (line 1288) is true after a switch until it is confirmed, or when the template's `version` is above the record's `appliedVersion` and `offerFor()` has something in it; `templateAnswer()` (line 1345) adds `offerId` (`offerIdOf`, line 1355), `version` and `starterSpaces`; `applyTemplateOfferNow()` (line 1373) checks the body, refuses a stale `offerId` or `version` with 409, applies, records `applied: partFingerprints(template)` and then makes the ticked starter spaces. Switches and confirms of one environment run one at a time (`templateTurn`).
- **Who confirms.** The owner's route `POST /api/environment/template/apply` (`requireOwner`, `server/index.js:18457`; the starter spaces are made as the person confirming) and the host's `POST /api/host/environments/:slug/template/apply` (`requireHostAdmin`, line 3177; no person). Both run `applyTemplateOffer()`.
- **The workspace is already in the version rule.** `appliedOnceFingerprint()` (`server/templates.js:114`) hashes `workspace` with the other applied-once fields, and `tools/check-templates.mjs` fails a bundled template whose fingerprint changed while its version did not (`tools/template-versions.json`). So a change to a shipped template's workspaces already needs a version bump, and that bump already opens an offer, which today carries nothing about workspaces.
- **Switching to Default** records the template as applied at once (`switchTemplateNow`, line 1321): Default has no offer.
- **The stored record keeps any part's fingerprint.** `cleanTemplateRecord()` (`server/store.js:116`) keeps every key of `applied` that is 1 to 20 letters with a short string value, so a `workspace` fingerprint is kept with no change to the cleaner.
- **Which template a space reads.** `Store#lensTemplateOf(id)` (`server/store.js:1366`): the space's own while `settings.spaceTemplates` is on and the id exists, else the environment's.
- **The notice.** `tellWorkspaceChanged(spaceId, me, layout, change)` (`server/index.js:9551`) sends `workspace-changed { spaceId, layout, change, by, at }` to everyone with the space open except `me`, guests and agents, never held; `change` is one of `saved`, `added`, `removed`, `tabs`, `default`. It needs `me` (a user, for `by` and the skip); it sends nothing without one.
- **An empty locked workspace shows nothing, to everyone** (checked for decision 10, read as code only). A shared workspace is locked for everyone, a moderator too (`public/canvas.js`, the comment at line 225). `loadShape()` (line 2904) passes `chooser: !guest && !locked` to `placeShape()` (`public/layouts.js:398`), and an area with no module where there is no chooser is closed up (`placeShape`, line 422: `chooser && !phone ? { empty: true } : { closed: true }`). So a shape of one empty area opens no module and no chooser, and the page shows "Nothing of this workspace is open here." (`#canvas-empty-locked`, `public/space.html:439`, set by `paintNoWorkspace()` in `public/space.js`). A moderator fills it only through **Edit layout**, which saves the workspace. The brief's statement that members see nothing is right, and it holds for moderators and owners on the canvas too.
- **The pages.** `renderOffer()` in `public/template-offer.js` draws the offer for both Manage (`public/admin.js`) and the console (`public/host.js`): modules ticked, the rest unticked, then **Apply** and **Not now**. Its header still names `reactions` and `iconSet` in the offer and the body, which the server no longer sends or reads (stale, for bug-fixes; not this plan's).

## Decisions

Thomas's, 2026-12-03. Nothing else in this plan is decided.

1. **Existing spaces get the template's workspaces** (in his words: "yes, existing spaces should get template workspaces too given our recent changes").
2. **They arrive as an offer the owner ticks** (his clickable answer, "An offer the owner ticks"). The template's shared workspaces become part of the same offer as the modules, the Lobby, the space defaults and the starter spaces, with `offerId` and `version` working as they do now. It is shown after a switch of template and when the template's version goes up. Nothing changes until the owner confirms.
3. **Every space reading the template** (his clickable answer). The owner ticks which workspaces, not which spaces. A confirm applies to every space in the environment that reads that template, through its own template or the environment's.
4. **Added at the end, shown; a same name is not doubled.** The template's workspaces are added at the end of each space's bar, shown. A workspace with the same name that the space already has is not added again, and its row says "Already here".
5. **Replace mine, one row at a time, unticked** (his clickable answer, "Yes, with an unticked 'Replace mine' per row"). On a row whose workspace a space already has, the owner may tick **Replace mine**, which overwrites that space's workspace of that name with the template's. It is unticked by default; the default offer only adds.
6. **Everything else stays as it is.** The space's tab order, its default, and what is hidden or shown are kept. Added workspaces are shown (decision 4). (The first wording also had an exception for a space with nothing shown; decision 11 replaces it.)
7. **At most 10 per space.** A space has at most 10 shared workspaces. If adding would take a space over, the offer says so, and nothing is added to that space.

Decisions 4, 6 and 7 came from the project manager's lean, which Thomas accepted; decision 5 is his own addition to it.

Later the same day, 2026-12-03, by clickable box, answering the draft's open questions:

8. **Show the count and send the notice** (question 1, his choice: "Show the count and send the notice"). A row with **Replace mine** shows how many spaces have a same-named workspace that differs from the template's, with their names under **Show which**, and the existing `workspace-changed` notice (plan-shared-workspaces, "The notice") is sent to people with the space open. There is no Undo across spaces and no `from` marker on a workspace now.
9. **Build it now, before the freeze, as a try build** (question 2). Server first, then the pages.
10. **An empty shared workspace is never offered** (question 4): neither as an add nor as a Replace mine. An empty one is one whose every area is empty, as Default's and Gaming's "Workspace" are. What the code does with one is under "What it is today".
11. **The default is not touched** (question 6). Added workspaces are shown at the end of the bar, and the space opens where it did before. Nothing else is written for a space with nothing shown.

## Reuse check

What core has for each piece, and which of the three it is (`CLAUDE.md`, Reuse before building). Nothing here is in a module; every piece is core.

| Piece | What core has | Which | Why |
|---|---|---|---|
| The offer, its id, its version and its record | `offerFor()`, `applyOffer()`, `PARTS`, `partFingerprints()`, `appliedPartsChanged()`, `offerIsOpen()`, `offerIdOf()`, `templateTurn`, the `applied` record | **Extend core once** | One more part, `workspace`, in the one list; no second offer and no second record |
| Which spaces read the template | `Store#lensTemplateOf()` | **Use it** | The one resolver every route reads; the switch for a space's own template is honoured by it |
| Adding a shared workspace | `Layouts#add` (the name check, the cap of 10, `at`), and `tabsOf()` putting an unordered id last and shown | **Use it** | Decision 4 is what `add` already does; no tab write is needed |
| Replacing one | `Layouts#update` with a shape and its areas | **Use it** | Keeps the id, so tabs, default and last tab stay; `at` moves, which already drops each person's own resize |
| Telling people with the space open | `tellWorkspaceChanged()`, `workspace-changed`, the page's `onWorkspace` and its toast | **Extend core once** | It needs a user for `by`; the host's route has none. One optional name for `by`, no new event |
| The rows a person ticks | `renderOffer()` in `public/template-offer.js`, one piece for Manage and the console | **Extend core once** | One new group in the shared piece, so both pages get it at once |
| The shape check of the template's workspace | `problemsOf()` and `cleanShape()` already check `workspace.shared` | **Use it** | The workspace is checked when the template is saved; applying it adds no new check |
| A version bump when the workspace changes | `appliedOnceFingerprint()` already holds `workspace`; `check-templates` already enforces it | **Use it** | Nothing to add |

## The contract

Specific enough to build from. Where a point is a lean, it says so; the builder builds the lean and says so if Thomas has not answered.

### Words

In code and the API: `workspace` for the part and `workspaces` for the offer's rows; `replace` for Replace mine. A person reads "workspace", the space word of the template (`word('space')`), and each workspace's name. Never "layout" in new words a person reads (the older refusals of `Layouts#add` are not shown here: the offer reports its own sentences).

### The part (server-development; core)

- **`PARTS`** becomes `['modules', 'lobby', 'spaceDefaults', 'workspace']`. `partValue(template, 'workspace')` is the template's `workspace.shared` with the empty ones left out (below), or `null`. Lean (suggestion): `tabs` is not in the value, because a template's tab list is never applied to an existing space (decision 6).
- **Which workspaces are offered.** Each of the template's `workspace.shared`, in its order, except one whose every area is empty (`areas` all `null`). Decided (decision 10): an empty one is never offered, not even as "Already here", so it can never replace a moderator's workspace with nothing. This leaves Default and Gaming offering no workspaces.
- **Which spaces.** Every space other than the Lobby whose `Store#lensTemplateOf(id).template.id` is the offered template's id. A space whose own template is another one is not touched (lean taken, question 7). Lean (suggestion): not the Lobby, because it was never seeded and has its own part of the offer; asides are not spaces and are never touched.
- **A template with no shared workspace, or only empty ones,** has `workspace: null` in the offer and nothing is asked.
- **Its fingerprint.** As the other parts: the part is offered only when its value's fingerprint differs from `applied.workspace`. A record with no `applied.workspace` (every record made before this is built) counts as changed, as the other parts do. Applying, even with nothing ticked, records it with the others, so a part passed over is offered again only when the template changes it.
- **Whether the offer is open.** `offerIsOpen()` also counts `offer.workspace`. A part with only "Already here" rows still counts, because Replace mine is a choice to make.

### The offer's shape (server-development; core)

`offerFor()` answers, beside `modules`, `lobby` and `spaceDefaults`:

```
workspace: {
  spaces: <number of spaces reading the template>,
  rows: [{
    index,            // the place in the template's workspace.shared
    name, icon?,      // the template's
    add: <n>,         // spaces that have no workspace of this name
    here: <n>,        // spaces that have one already (same name, case not counted)
    differs: [{ id, name }],   // of those, the spaces whose one differs from the template's (shape, areas or icon); at most 20, then
    differsMore: <n>           //   how many more
  }],
  full: [{ id, name, free }]   // spaces that can't take every row that adds to them: `free` places left of 10
} | null
```

`templateAnswer()` passes it through unchanged; `offerId` and `version` stay as they are (decision 2). The rows are read when the offer is asked for and read again on the confirm, so a space that changed between the two is applied as it is at the confirm.

### The confirm (server-development; core)

The body of both apply routes gains two optional fields:

- `workspaces: [index]`: the rows to add.
- `replace: [index]`: the rows whose same-named workspaces to overwrite (decision 5).

Applied in `applyTemplateOfferNow()`, after the other parts and before `recordTemplate` and the starter spaces (a starter space is seeded from the template by `addSpace` already, so it never gets a workspace twice). For each space reading the template:

1. **Room.** Count the ticked rows this space has no workspace of. If that is more than the places left (10 less its shared workspaces), add none of them to this space and list it in the answer's `full` (decision 7). Replace still applies to it, because replacing adds nothing.
2. **Add.** Each ticked row this space has no workspace of, in the template's order: `Layouts#add(spaceId, by, { name, shape, areas, icon? })`. It goes last in the bar and is shown (decision 4); `tabs` and `defaultLayout` are not written (decision 6).
3. **Replace.** Each row in `replace` this space has a workspace of (matched by name, case not counted): `Layouts#update(spaceId, id, { shape, areas, icon? })`. Its name, id, place in the bar, shown or hidden, and whether it is the default all stay. Lean (suggestion): its name keeps the space's spelling.
4. **The default.** Not written (decision 11). An added workspace is shown already (it is in no `hide`); the space's `defaultLayout` and `tabs` stay as they were, so the space opens where it did before.
5. **Notice.** For each workspace added or replaced, `workspace-changed` with `change` `added` or `saved` (decision 8). No Undo is offered to the person confirming. Lean (suggestion): `by` is the confirming person's display name on the owner's route; on the host's route, which has no person, `tellWorkspaceChanged` takes a name instead of a user and it reads "Admin" (the admin word).

`by` on an added workspace: the confirming person's key on the owner's route; `null` on the host's route, as `seedWorkspaces` does with no creator (lean, suggestion).

The answer gains `workspaces: { added: <n>, replaced: <n>, spaces: <n>, full: [{ id, name }] }` beside `made`.

**Refusals**, 400, before anything changes, each one sentence (the space word is the environment's):

- `Name the workspaces to add as a list of their numbers from the offer.` (`workspaces` not a list of whole numbers)
- `Name the workspaces to replace as a list of their numbers from the offer.` (`replace` likewise)
- `Each workspace is named once.` (a number twice in either list)
- `This offer has no workspace <n>.` (a number that is not a row, or `workspace` is null)
- `Replace mine needs its workspace ticked too.` (a number in `replace` not in `workspaces`). Lean (suggestion): ticking Replace mine ticks its row, so the page never sends this; the server still refuses it.

A stale offer is refused whole with the existing 409 `This template changed since it was offered; look at the offer again.` A space that fills up or gains a same-named workspace between the offer and the confirm is not a refusal: it is counted as it is at the confirm.

### Who may do what

| Who | May |
|---|---|
| Owner, and the environment's admin (`requireOwner`) | See and confirm the offer on Manage's Template tab, including Replace mine |
| The host, on the console | The same, for any environment, through its own route |
| Moderator, member, guest, agent, set-up agent | Nothing here. A moderator still edits, adds and deletes shared workspaces in their space as built |

Both routes may tick Replace mine; the host's route is the same function, the same body and the same rules, and an owner's own template and a host-edited bundled template behave the same, since both raise the version on every save (lean taken, question 5).

### What a person sees (experience-design; core)

In `renderOffer()`, so Manage's **Template** tab and the console's environment page show the same, a group after **Turn on**:

- Its label: **Workspaces**. Its hint, under the rows: "Added at the end of each {space}'s workspaces. Nothing else in a {space} changes."
- **A row that adds somewhere**: ticked by default (as a module is), the workspace's icon and name, and a hint: "Adds to all 6 {spaces}." or "Adds to 2 {spaces}. Already in 4."
- **A row every space already has**: no add box; the name and "Already here" (decision 4).
- **Replace mine**: on any row with `here` above 0, a second box, unticked, "Replace mine". Ticking it ticks the row. While ticked, a line under it: "Replaces the {space}'s own {name} in 4 {spaces}. 3 of them differ from the template's." with **Show which** folding open the names (`differs`, then "and 2 more"). Decided (decision 8); the words are the planner's lean.
- **Full spaces**: above Apply, while any ticked row adds to a space in `full`: "Bug Squash has 9 workspaces, so nothing will be added there." (one line per space, at most five, then "and N more").
- **After Apply**, in the status line, beside the existing sentences: "Added 2 workspaces to 6 {spaces}." and, if any, "Replaced Workspace in 4 {spaces}." and "Nothing was added to Bug Squash: it is full."
- **People with the space open** get the toast built in step 5 of plan-shared-workspaces (lean words there: "<name> updated <workspace>."); someone on a replaced workspace has it re-placed at once.
- **Keyboard and screen reader**: each box is a real checkbox with its label; Replace mine is named "Replace mine: <name>". **Phone** (Manage at 390 pixels): the rows stack; each box is a 44 by 44 pixel target.

## Left to build, in order

Scheduled (decision 9): steps 1 and 2 are built now, before the freeze, each as a try build (one builder, one pass, its own checks, merged when GitHub's checks are green; no QA, docs or CHANGELOG), server first, then the pages. No module changes, so no module version bump. Size: S a short sitting, M about half a day, L a day or more.

| Step | Job | Agent | Size | Waits on |
|---|---|---|---|---|
| 1 | **Server.** `workspace` in `PARTS` and `partValue` (empty workspaces left out, decision 10); `offerFor()` answers `workspace` with `differs` (decision 8); `applyOffer()` and `applyTemplateOfferNow()` take `workspaces` and `replace` with the refusals; `tabs` and `defaultLayout` never written (decision 11); `offerIsOpen()` counts it; the notices, with no Undo; `tellWorkspaceChanged` takes a name on the host's route; the answer's `workspaces`; `tools/check-template-switch.mjs` extended | server-development | M | Nothing: decided (decisions 1 to 11) and the leans taken |
| 2 | **Pages.** The Workspaces group in `public/template-offer.js` (rows, Already here, Replace mine, the differ count and Show which, full spaces, the result sentences), drawn the same on Manage and the console | experience-design | S to M | Step 1 merged |
| 3 | **Documentation.** architecture-environments ("The offer", "Followed live, and applied once", and the stale lines listed by the planner), api-modules if it lists the apply body, userguide-templates | content-manager | S | Not scheduled: a try build has no documentation step; the project manager schedules it |

Step 1 must land before the page sends the new fields; the page sends `workspaces` and `replace` only when the offer has a `workspace` part, so step 1 alone leaves the pages working. No shipped template's version goes up for this (lean taken, question 3).

## Verify

**Checked by a tool** (step 1, `tools/check-template-switch.mjs`, and `tools/check-templates.mjs` as its neighbour):

- A switch from Default to Travel on an environment with two spaces: the offer has one row, "Workspace", `here: 2`, `differs` both (Default's is empty); confirmed with `workspaces: [0]` and no `replace`, nothing changes in either space; with `replace: [0]`, both spaces' "Workspace" take Travel's shape and areas and keep their ids, tabs and default.
- `differs` (decision 8): a space whose "Workspace" a moderator changed is listed; one identical to the template's is not; past 20, `differsMore` counts the rest.
- A template with a workspace the spaces lack: added last, shown, `tabs` and `defaultLayout` byte for byte as before (decision 11), including in a space with nothing shown; a space at 9 offered two rows is in `full` and gets neither.
- A space on its own template is not touched by the environment's offer; with the switch for a space's own template off, it is.
- The Lobby is not touched. An empty shared workspace is never a row, as an add or as Replace mine (decision 10); Default and Gaming offer `workspace: null`, and a template with one empty and one full workspace offers only the full one.
- Applying with nothing ticked records `applied.workspace`; the same version offers no workspace part again; a version whose workspace changed offers it again.
- Each refusal sentence, on both routes; a stale `offerId` refused whole.
- The `workspace-changed` stream check: sent once per workspace added or replaced to the other streams in that space, never to a guest or an agent, never held; on the host's route with `by` "Admin".
- `check-templates`: the bundled versions file is unchanged by this plan (no shipped template changes).

**Needs a real server and a browser** (headless Chromium is enough; no LiveKit):

- Manage's Template tab and the console, at 1280 and 390 pixels, light and dark: the rows, Already here, Replace mine ticking its row, Show which, the full line, the result sentences; keyboard only.
- Two browsers: a member in a space while the owner confirms Replace mine sees the toast and the workspace re-placed.

**Not checked by any step:** a person in a real call while their workspace is replaced (needs LiveKit), a real phone, Safari, Firefox, a real screen reader.

## Risks, ranked

1. **Replace mine overwrites a moderator's work in every reading space at once**, with no undo and no warning to the moderator beforehand. Mitigation: unticked by default (decision 5), the count and names of spaces that differ (question 1), the notice to people with the space open. A backup is the only way back.
2. **The name is the only identity.** A moderator's own workspace that happens to be named like the template's is counted "Already here" and is replaced if Replace mine is ticked. Mitigation: the Show which list; the `from` marker of question 1, option C, later.
3. **Many spaces.** One confirm may write to every space and send a notice per space and per workspace. Mitigation: one `layouts.json` save per space at most (or one for all, if `Layouts` allows it), and the notices only to open streams.
4. **The freeze.** A new offer part, two new body fields, a new answer field and a new key in a stored record: what the freeze stops (question 2).
5. **No offer appears on an environment that exists today** until its template's version goes up or it switches template (question 3).
6. **A space on a template other than the environment's** gets nothing until a later plan (question 7).

## Rollback

No setting is added. Each step reverts alone, step 2 first. A reverted server leaves `applied.workspace` in stored records, which `cleanTemplateRecord()` keeps and `appliedPartsChanged()` no longer reads: harmless. Workspaces already added or replaced stay; they are ordinary shared workspaces a moderator can delete.

## Not in this plan

- The template's `tabs` order applied to existing spaces (decision 6 keeps each space's own).
- Removing a workspace from spaces because the template dropped it.
- An undo of a confirm across spaces.
- An offer for a space whose own template differs from the environment's, or whose own template is changed in Set up (question 7).
- Per-space choice in the offer (decision 3: the owner ticks workspaces, not spaces).
- Any change to how a moderator edits shared workspaces, or to the notice's words (plan-shared-workspaces, question 12).

## Open questions

**For Thomas, with the planner's lean.** None blocks step 1 if the lean is taken; question 2 decides when.

1. **How a moderator's edits are protected from Replace mine.** A space stores no `from` marker, so the name is the identity, and Replace mine overwrites a same-named workspace in every reading space at once. The options:
   - A. **Show what would be lost.** The row shows how many spaces have a same-named workspace that differs from the template's (shape, areas or icon), with their names folded under **Show which**. Cost S, no stored key, no new route. Rules out nothing. It cannot tell a moderator's edit from an older version of the template: both count as "differs", which is what Replace would change either way.
   - B. **Tell people, with Undo.** The existing `workspace-changed` notice goes to people with the space open (no new event). An Undo for the confirmer would need a copy of every replaced workspace across every space, kept somewhere: a new stored key and a new route, M to L, and the freeze stops both.
   - C. **A `from: { template, key }` marker** on a seeded or added shared workspace, so identity is not the name and an edit since seeding can be seen (`at` against the seed). A new stored key, and a `key` in the template's `workspace.shared` (a template format change); the spaces made before it carry no marker, so the name is still needed for them. M, and the freeze stops it.
   - Lean (suggestion): **A and the notice of B, without Undo; C not now.** A tells the owner exactly how much Replace mine changes before they tick it, and the notice is already built. Undo and C are worth revisiting after the release if Replace mine is used often.
2. **When to build it, given the freeze.** Not decided; Thomas's call. This adds an offer part, two apply body fields, an answer field and a new key in the stored `applied` record, which [plan-release](plan-release.md) "The freeze" stops ("new routes, new stored keys ... and any change to a stored format"); it adds no route. The freeze is estimated at about 2026-12-11 to 2026-12-18 ([plan-templates-redesign](plan-templates-redesign.md)).
3. **Should the shipped templates' versions go up when this lands**, so every environment that exists sees the offer? Without it, no environment sees a workspace offer until a template it reads changes or it switches. Lean (suggestion): no bump for this alone; every shipped template's workspace is "Workspace", which every space made from it has already, so the offer would be "Already here" everywhere. Thomas's Sandbox can be tested by switching its template.
4. **An empty shared workspace** (Default's and Gaming's "Workspace": one empty area). Since step 4 of plan-shared-workspaces, a locked empty workspace shows nothing to members until a moderator uses Edit layout (as the brief states; the planner did not check it in the code). Lean (suggestion): never offer an empty one, as an add or as Replace mine; it adds nothing a member can use, and as a Replace it would wipe a moderator's layout.
5. **Who confirms.** Lean (suggestion): the owner's route and the host's route both, the same body and the same rules, as every part of the offer is today; an owner's own template and a host-edited bundled template behave the same, because both reach the offer through a version that goes up on every save.
6. **Decision 6's exception, a space with nothing shown.** Read as written, the added workspaces are shown already, so the exception needs nothing more. Lean (suggestion): no other write; if Thomas meant the first added workspace also becomes that space's default when it has none, that is one line.
7. **Spaces on another template.** The offer is the environment's, for the environment's template; a space whose own template is another one, or whose own template the owner changes in Set up, or whose own template is edited, gets no offer. Lean (suggestion): a later plan, with the same rows in Set up's Space tab when its template changes; not now.

**Smaller leans, taken unless Thomas says otherwise:** `tabs` not in the part's value; the Lobby left out; a row that adds is ticked by default, Replace mine never; a replaced workspace keeps the space's spelling of its name; `by` on an added workspace is the confirming person, or `null` from the console; the notice's `by` on the host's route is "Admin".
