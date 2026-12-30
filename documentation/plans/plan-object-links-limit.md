# Object Links Limit Plan

**Audience:** Thomas, who decided the number. Then server-development, who builds the core half, and whoever builds the five module steps: the Study Guide module agent, and for Documents, Whiteboard, Goals and Invoices that module's agent or the project manager's builder.

**Status:** decided by Thomas, 2026-12-30, with no question open; nothing built (issue #2139). Found by the Study Guide module agent on its picture flash cards (pull request 2138). Everything under "The contract" that is not the decision itself is the planner's lean.

**Related plans:** [plan-study-guide](plan-study-guide.md), [plan-vault-picture-address](plan-vault-picture-address.md), [plan-linked-objects](plan-linked-objects.md).

## Why

One object may point at 20 others at most. A picture shows in a module only when one of that module's objects links to it (`host.files.src`), so a Study Guide deck can use only 20 different pictures, though it holds up to 250 cards.

The 20 is written in four places in core, and all four have to change:

| Where | What it does |
|---|---|
| `LIMITS.perItem`, `server/module-links.js` | how many links are stored for one object |
| `POST /api/objects/links`, `server/index.js` | `.slice(0, 20)`: how many targets are read from the body |
| `'objects.setLinks'`, `public/module-host.js` | `.slice(0, 20)`: how many targets the page sends |
| `LIMITS.perObject`, `server/action-effects.js` | the refusal for a link made by an agent's request |

Changing only `LIMITS.perItem` would do nothing for a module's page, because the page and the route would still cut the list at 20.

## Decisions

1. **One object holds up to 250 links** (Thomas, 2026-12-30, chosen over 100 and 20). Reason: a Study Guide deck can then link a different picture on each of its 250 cards.
2. **A deck made from a source holds 249 different pictures** (Thomas, 2026-12-30: "Accept 249"). The source is a link too, so 250 pictures and a source would be 251. Reason: core keeps one number, with no exception for a source.
3. **Documents, Whiteboard, Goals and Invoices go to 250 as well** (Thomas, 2026-12-30: "All four"). Each kept its own limit of 20; they are raised along with core.

## The contract

- **One number for every module.** `LIMITS.perItem` is 250 and is the only place core writes it. There is no per-module setting: nothing found here needs one. A module that states a limit to a person keeps that number in its own code, because it cannot read the server's. Study Guide, Documents, Whiteboard, Goals and Invoices all go to 250. To-do keeps its own 5.
- **What counts is unchanged.** Links to every kind count together. The server's own pairs (a Calendar copy) do not count.
- **Past the limit is unchanged.** The route keeps the first 250 and leaves the rest out; an agent's request is refused whole with 413 "an object holds at most 250 links".
- **A change is announced once, and only to what changed.** The `links` event goes to the object that holds the links and to each target gained or lost. A target that was linked before and still is hears nothing. See the first row below.
- **A burst reaches a module once.** The page gathers a module's `links` events for about 100 ms and hands it one, `{ refs: [...] }`, with each pointer once. It replaces `{ ref }`.
- **`host.objects.resolve` answers a longer list.** The page asks the server in batches of 50 and gives the answers back in one list, in order, for up to 500 pointers. `host.files.resolve` goes through it and gains the same.
- **A full store says so.** When the environment's 20,000 links are used up, `POST /api/objects/links` answers 507 "no more links can be kept" instead of a success that kept nothing. An agent's request already does this.

## What a bigger list touches

Sizes and times marked "measured" come from a script run against `ModuleLinks` in the build container on 2026-12-30, with 19,000 links stored. The rest is read from the code.

| What | At 250 | Result |
|---|---|---|
| **The change event** | `ModuleLinks.set` names every old and every new target, changed or not, and the stream sends one event for each. Swapping one picture in a full deck sends 501 events to every open page; adding 250 pictures one at a time sends about 63,000. The Vault lists all its files again on each one. | **Must change**: name only what changed. The same swap sends 3 events, and the 250 additions 500 in all. |
| **The first save of a full deck, or sending a long invoice** | 250 new links are 251 events, and an open Vault asks for its list 250 times. An invoice of 200 lines does the same to Timesheets and Budget, which each ask again for all their links on every event. | **Must change**: one event for a burst, in the page, so no module needs its own wait. |
| **Finding what points at a file** | `to()` reads every stored link, once for each file asked about. 250 files take about 430 ms (measured), and the server does nothing else meanwhile. 20 took about 44 ms. | **Must change**: an index, kept until the links change, as `pairIndex` is. |
| **Pictures held by the page** | `host.files.src` keeps 100 pictures. A deck page that draws 250 small ones fetches them all again at every redraw. | **Moves with it**: `FILE_SRC_MOST` from 100 to 300. Its 150 MB limit stays and is the real guard on memory. |
| **The 64 KB route body** | 250 pointers to Vault files are about 27 KB (measured); 250 of the longest pointers the page allows are about 61 KB. | Safe, but without much room: a limit above about 260 would need a bigger body. |
| **The stored record** | About 270 bytes a link, so about 67 KB for a full deck. `links.json` is about 5 MB when the store is full, as today, because the total does not change. | Safe. |
| **Undo of a refused request** | `held` and `putBack` copy the object's links and put them back exactly; about 25 ms (measured). The page's own undo reverses one link at a time. | Safe. `putBack` follows the same event rule. |
| **Undo of a delete** | The hold keeps the links of a holder it removed, and puts them back with `set`. | Safe, and complete up to the new limit. |
| **The agent's record** | It counts links added and removed, never the list. One answer still makes at most 5 link changes. | Safe. |
| **What an agent or the AI reads** | An agent's link list is up to 250 summaries, well under the 1 MB answer. The AI's context keeps its own caps (5 for each object, 20 in all). | Safe. |
| **`host.files.resolve`, `host.objects.resolve`** | Up to 50 pointers a call, and the rest are dropped without a word. A goal with 60 links would show 10 of them as "No longer available". | **Must change**: batches of 50, in the page. The server's 50 a request stays. |

**The environment's total stays 20,000.** That is 80 full objects, where it was 1,000. Few environments will hold 80 decks of 250 different pictures. Invoices add up faster now that every line links: 100 invoices of 200 lines, or about 660 of 30 lines, would fill it, where it took 1,000 before. A larger total makes every save write a larger file, so the lean is to leave it until an environment comes near it.

**A hostile writer.** Someone who may change a module's data can fill the 20,000 with 80 requests where it took 1,000. They could already do it, the result is the same (no new links in that environment, nothing lost, other environments untouched), and the 507 now makes it visible. The index removes the slower harm, which was making the server search all the links over and over. No new limit is proposed.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| The limit | `LIMITS` in `server/module-links.js` | 2, extend core once: export it, and the route and `action-effects.js` read it in place of their own 20 |
| The index | `pairIndex()`, built when asked and dropped by `save()` | 2, extend: the same pattern for `to` and `from` |
| The picture cache | `fileSrcCache` in `public/sdk/host.js` | 1, use it with a larger number |
| One event for a burst | nothing; the Vault, Timesheets and Budget would each need it | 2, extend core once, in `public/module-host.js` |
| Resolving more than 50 | `host.files.src` batches for itself, and so does Documents | 2, extend core once, in `'objects.resolve'`; Goals gets it with no code. Documents' own batching also gathers separate asks, so it stays |
| Each module's number and sentence | nothing a module can read | 3, in each module |

## Left to build, in order

### 1. Core (server-development; one pull request, `Part of #2139`)

1. `server/module-links.js`: `perItem: 250`, freeze `LIMITS` and export it. Correct the "counts against its 20" comment.
2. The same file, events: `set` and `putBack` name `from` and only the targets gained or lost. `drop` names each pointer once (it repeats the holder for every link today). Every pointer sent stays a fresh copy, since each needs its own event id.
3. The same file, index: `to(ref)` and `from(ref)` answer from maps built on first use and cleared in `save()`. Same answers, in the same order.
4. The same file, a full store: `set` returns `null` when the total would be passed, and `[]` still means nothing changed.
5. `server/index.js`, `POST /api/objects/links`: read `LIMITS.perItem` targets, and answer 507 `{ error: 'no more links can be kept' }` when `set` returns `null`.
6. `server/action-effects.js`: drop `perObject` and use `LIMITS.perItem` from `module-links.js` in the check and its sentence.
7. `public/module-host.js`, `'objects.setLinks'`: remove `.slice(0, 20)`, so the number is not written a second time in the browser. The server cuts the list, and the body limit still refuses an absurd one (413).
8. The same file, `'objects.resolve'`: batches of 50, one after another, up to 500 pointers.
9. The same file, the `links` stream event: gather for about 100 ms for each mount and send one `{ refs }`, each pointer once. Two modules read `e.ref` and change in this pull request, each with a patch bump: `modules/polls/src/polls.js` and `modules/calendar/src/calendar.js` look through `e.refs`. The other listeners ignore what the event carries.
10. `public/sdk/host.js`: `FILE_SRC_MOST = 300`, and "100 pictures" in the comment on `files.src`.

Tests, in the same pull request:

- `tools/check-vault-links.mjs`: 250 targets in one replace are all kept, and the 251st is left out; `op: "add"` on a full object keeps 250; links of another kind count. Swapping one target of several sends events for the holder, the one lost and the one gained, and no others.
- The same file, against `ModuleLinks` directly: `to` and `from` are right after `set`, `putBack`, `addPair`, `detachPair`, `drop`, `forgetSpace` and `dropModule`; `set` returns `null` when full. Fill `items` in memory rather than through 80 requests.
- `tools/check-module-actions.mjs`: the 250th link is made, the 251st is refused with 413 and the object's links are exactly as they were.
- `tools/check-module-host.mjs`: `objects.setLinks` passes on 250 pointers, and 250 of the longest allowed make a body under 64 KB. `objects.resolve` with 120 pointers makes three requests and answers 120 in order. Many `links` events at once reach the module as one, with every pointer once.
- `tools/check-sdk-file-src.mjs`: the asserted default changes from 100 to 300.

### 2. Study Guide (its module agent, `Part of #2139`)

`src/studyguide-lib.js`: `SG_LIMITS.links` is 250. In `test/check-studyguide.mjs`, the picture limit test expects 250 different pictures without a source and 249 with one. The limit goes in its user guide.

An agent adds pictures one card at a time (`addPicture`), so a deck of 250 takes 250 of its 300 changes a day. That is unchanged.

### 3. Documents (`Part of #2139`)

`src/documents-lib-d-reader.js`: `DL_FILES_MOST = 250`, and its comment. The sentences already take the number from it. Tests: `test/check-documents-vault-files.mjs` and `test/check-documents-agent-file.mjs` build their full and nearly full documents from `DL_FILES_MOST` (250 and 249 held) and assert 250.

### 4. Whiteboard (`Part of #2139`)

`src/whiteboard-lib-actions.js`: `WB_ACT_FILES_MOST = 250`. Its sentence follows. Test: in `test/check-whiteboard-addfile.mjs`, the 250th file goes on, the 251st is refused with "A board can hold 250 different files at most.", and one already held is still allowed.

### 5. Goals (`Part of #2139`)

`src/goals-lib.js`: `MAX_LINKS = 250`, its comment, and the constant exported. `src/goals-lib-file.js`: the import check and its sentence read the exported number instead of a second `20`. Tests: `test/check-goals-lib.mjs` cuts 300 links to 250; `test/check-goals-file.mjs` takes 250 links on one entry and refuses 251, and its size test uses 250 links with the longest pointers against what a key may hold today (400 KB, not the 60 KB in its title).

### 6. Invoices (`Part of #2139`)

`src/invoices.js`: `LINKS_MAX = 250`, and the comment that explains the 20. An invoice holds at most 200 lines, so every line it bills is now linked and reads "Invoiced". Test: `test/check-invoices-send.mjs` also asserts that `LINKS_MAX` is not below the 200 lines an invoice may hold. An invoice already sent keeps the links it had, since links are made when it is sent.

### Who builds the module steps

Steps 2 to 6 do not depend on each other, and all wait for step 1: raised earlier, a module would promise 250 while core kept 20. Each is a module-lane change: its own pull request, a patch version bump (`module.json` and `tools/module-versions.json`), `npm run check:module -- <id>`, no independent review. Whichever lands last says `Fixes #2139`.

`CLAUDE.md` gives every module its own agent, which Thomas starts with `/module`. It names only Whiteboard's as existing already; Study Guide's found this issue. So step 2 is the Study Guide agent's, and step 4 the Whiteboard agent's or the project manager's builder's. Documents, Goals and Invoices go to that module's agent if one is running, else to the builder.

## Documents that change

By content-manager, or by the builder's report in a try build:

- `documentation/api/api-modules.md`, `POST /api/objects/links`: 20 becomes 250 in both places, and the 507.
- `documentation/api/api-module-sdk.md`: "At most 20 targets" on `setLinks`, the `links` event (`e.refs`), and how many pointers `resolve` takes.
- `documentation/architecture/architecture-modules.md`: "the 20 an object may hold", and who hears a `links` event.
- `documentation/plans/plan-ai-integration.md` ("up to 20 per object") and `plan-vault-picture-address.md` (100 pictures).
- `documentation/userguides/userguide-studyguide.md` with step 2.
- `documentation/userguides/userguide-documents.md` with step 3: 20 files, in two places, and the sentence the agent is told.
- `documentation/userguides/userguide-whiteboard.md` with step 4: 20 different files on a board.
- `documentation/plans/plan-agent-vault.md`: the 20 files a document holds, in two places. Its "20 files a day" for an agent is another limit and stays.
- No user guide gives Goals' or Invoices' limit, so nothing changes there.

Nothing drawn changes, so the Design System does not.

## Verify

- **Step 1:** the five test files above, plus the direct neighbours that read links or their events: `check-links`, `check-streams`, `check-copy-rights`, `check-vault-visibility`, `check-calendar-twins`, `check-agent-review`, and `npm run check:module` for Polls and Calendar. Not the whole suite.
- **Step 1, by time:** with 19,000 links stored, asking what points at each of 250 files takes a few milliseconds instead of about 430. Reported in the pull request, not asserted in a check, since times vary by machine.
- **Steps 2 to 6:** `npm run check:module -- <id>` for `studyguide`, `documents`, `whiteboard`, `goals` and `invoices`.
- **By hand on a local server:** a deck with more than 100 different pictures shows them all; a second person with the Vault open sees one refresh, not hundreds; changing one card's picture leaves the rest in place; a goal with 60 links shows every title; an invoice with 30 billed lines marks all 30 "Invoiced". None of this needs a LiveKit call.

## Notes on the four modules

These are risks to know about, not questions. None blocks the build. All are read from the code.

- **Documents draws whole pictures.** The reader and the printout ask for each picture at full size, not the small one. A document with a great many large photos goes past the page's 150 MB cache, so a redraw fetches them again, and a printout, which waits only a few seconds for pictures, could leave some out. The text itself is no problem: a file's line is short against the 150,000 characters a document may hold.
- **Whiteboard's limit is only on the agent's action.** `WB_ACT_FILES_MOST` is not used when a person drops a file. Past core's limit a file's link is not kept, so its picture does not draw. That happens at the 21st file today and moves to the 251st.
- **Goals looks its links up again every minute.** An open plan resolves the links of its goals again every 60 seconds, in batches of 50, so a plan with many full goals asks far more often than today. The stored value is safe: 250 of the longest pointers are about 79 KB, and a key may hold 400 KB. An exported file may be 1 MB, and 250 ordinary links are about 25 KB, so a plan with some 40 goals full of links could not be imported again.
- **Invoices use up the environment's total faster,** as said under "The environment's total".

## Open questions

None.
