# Object Links Limit Plan

**Audience:** Thomas, who decided the number. Then server-development, who builds the core half, and the Study Guide and Vault module agents, who each have one small step.

**Status:** decided by Thomas, 2026-12-30; nothing built (issue #2139). Found by the Study Guide module agent on its picture flash cards (pull request 2138). Everything under "The contract" that is not the decision itself is the planner's lean.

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

## The contract

- **One number for every module.** `LIMITS.perItem` is 250 and is the only place it is written. There is no per-module setting: nothing found here needs one, and a module that wants fewer keeps its own lower limit, as To-do does with 5.
- **What counts is unchanged.** Links to every kind count together. The server's own pairs (a Calendar copy) do not count.
- **Past the limit is unchanged.** The route keeps the first 250 and leaves the rest out; an agent's request is refused whole with 413 "an object holds at most 250 links".
- **A change is announced once, and only to what changed.** The `links` event goes to the object that holds the links and to each target gained or lost. A target that was linked before and still is hears nothing. See the first row below.
- **A full store says so.** When the environment's 20,000 links are used up, `POST /api/objects/links` answers 507 "no more links can be kept" instead of a success that kept nothing. An agent's request already does this.

### One limit the number does not remove

What a deck was made from (`source`) is also a link. A deck with a source can therefore hold 249 different pictures, not 250. The module already counts this and its sentence gives the right number.

## What a bigger list touches

Sizes and times marked "measured" come from a script run against `ModuleLinks` in the build container on 2026-12-30, with 19,000 links stored. The rest is read from the code.

| What | At 250 | Result |
|---|---|---|
| **The change event** | `ModuleLinks.set` names every old and every new target, changed or not, and the stream sends one event for each. Swapping one picture in a full deck sends 501 events to every open page; adding 250 pictures one at a time sends about 63,000. The Vault lists all its files again on each one. | **Must change**: name only what changed. The same swap sends 3 events, and the 250 additions 500 in all. |
| **The first save of a full deck** | 250 new links are 251 events, and an open Vault asks for its list 250 times. | **Must change** in the Vault: one refresh for a burst. |
| **Finding what points at a file** | `to()` reads every stored link, once for each file asked about. 250 files take about 430 ms (measured), and the server does nothing else meanwhile. 20 took about 44 ms. | **Must change**: an index, kept until the links change, as `pairIndex` is. |
| **Pictures held by the page** | `host.files.src` keeps 100 pictures. A deck page that draws 250 small ones fetches them all again at every redraw. | **Moves with it**: `FILE_SRC_MOST` from 100 to 300. Its 150 MB limit stays and is the real guard on memory. |
| **The 64 KB route body** | 250 pointers to Vault files are about 27 KB (measured); 250 of the longest pointers the page allows are about 61 KB. | Safe, but without much room: a limit above about 260 would need a bigger body. |
| **The stored record** | About 270 bytes a link, so about 67 KB for a full deck. `links.json` is about 5 MB when the store is full, as today, because the total does not change. | Safe. |
| **Undo of a refused request** | `held` and `putBack` copy the object's links and put them back exactly; about 25 ms (measured). The page's own undo reverses one link at a time. | Safe. `putBack` follows the same event rule. |
| **Undo of a delete** | The hold keeps the links of a holder it removed, and puts them back with `set`. | Safe, and complete up to the new limit. |
| **The agent's record** | It counts links added and removed, never the list. One answer still makes at most 5 link changes. | Safe. |
| **What an agent or the AI reads** | An agent's link list is up to 250 summaries, well under the 1 MB answer. The AI's context keeps its own caps (5 for each object, 20 in all). | Safe. |
| **`host.files.resolve`, `host.objects.resolve`** | Up to 50 pointers a call; any past the 50th read as hidden. `host.files.src` already asks in batches of 50. | No change. A module that resolves a longer list itself must ask in batches. |

**The environment's total stays 20,000.** That is 80 full objects, where it was 1,000. A real environment is unlikely to hold 80 decks of 250 different pictures, and a larger total makes every save write a larger file.

**A hostile writer.** Someone who may change a module's data can fill the 20,000 with 80 requests where it took 1,000. They could already do it, the result is the same (no new links in that environment, nothing lost, other environments untouched), and the 507 now makes it visible. The index removes the slower harm, which was making the server search all the links over and over. No new limit is proposed.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| The limit | `LIMITS` in `server/module-links.js` | 2, extend core once: export it, and the route and `action-effects.js` read it in place of their own 20 |
| The index | `pairIndex()`, built when asked and dropped by `save()` | 2, extend: the same pattern for `to` and `from` |
| The picture cache | `fileSrcCache` in `public/sdk/host.js` | 1, use it with a larger number |
| One refresh for a burst | nothing shared; only the Vault hears one | 3, in the Vault module |
| A deck's picture count | `SG_LIMITS.links`, Study Guide | 3, the module's own number and sentence |

## Left to build, in order

### 1. Core (server-development; one pull request, `Part of #2139`)

1. `server/module-links.js`: `perItem: 250`, freeze `LIMITS` and export it. Correct the "counts against its 20" comment.
2. The same file, events: `set` and `putBack` name `from` and only the targets gained or lost. `drop` names each pointer once (it repeats the holder for every link today). Every pointer sent stays a fresh copy, since each needs its own event id.
3. The same file, index: `to(ref)` and `from(ref)` answer from maps built on first use and cleared in `save()`. Same answers, in the same order.
4. The same file, a full store: `set` returns `null` when the total would be passed, and `[]` still means nothing changed.
5. `server/index.js`, `POST /api/objects/links`: read `LIMITS.perItem` targets, and answer 507 `{ error: 'no more links can be kept' }` when `set` returns `null`.
6. `server/action-effects.js`: drop `perObject` and use `LIMITS.perItem` from `module-links.js` in the check and its sentence.
7. `public/module-host.js`, `'objects.setLinks'`: remove `.slice(0, 20)`, so the number is not written a second time in the browser. The server cuts the list, and the body limit still refuses an absurd one (413).
8. `public/sdk/host.js`: `FILE_SRC_MOST = 300`, and "100 pictures" in the comment on `files.src`.

Tests, in the same pull request:

- `tools/check-vault-links.mjs`: 250 targets in one replace are all kept, and the 251st is left out; `op: "add"` on a full object keeps 250; links of another kind count. Swapping one target of several sends events for the holder, the one lost and the one gained, and no others.
- The same file, against `ModuleLinks` directly: `to` and `from` are right after `set`, `putBack`, `addPair`, `detachPair`, `drop`, `forgetSpace` and `dropModule`; `set` returns `null` when full. Fill `items` in memory rather than through 80 requests.
- `tools/check-module-actions.mjs`: the 250th link is made, the 251st is refused with 413 and the object's links are exactly as they were.
- `tools/check-module-host.mjs`: `objects.setLinks` passes on 250 pointers, and 250 of the longest allowed make a body under 64 KB.
- `tools/check-sdk-file-src.mjs`: the asserted default changes from 100 to 300.

### 2. The Vault refreshes once for a burst (Vault module agent, `Part of #2139`)

`modules/vault/src/vault.js`: the `links` listener waits about 250 ms and refreshes once for all events in that time. A module test and a patch version bump. It can go before or after step 1, but should land before step 3.

### 3. Study Guide uses it (Study Guide module agent, `Fixes #2139`)

After step 1. `modules/studyguide/src/studyguide-lib.js`: `SG_LIMITS.links` is 250. In `modules/studyguide/test/check-studyguide.mjs`, the picture limit test expects 250 different pictures without a source and 249 with one. Patch version bump, and the limit in its user guide.

An agent adds pictures one card at a time (`addPicture`), so a deck of 250 takes 250 of its 300 changes a day. That is unchanged.

## Documents that change

By content-manager, or by the builder's report in a try build:

- `documentation/api/api-modules.md`, `POST /api/objects/links`: 20 becomes 250 in both places, and the 507.
- `documentation/api/api-module-sdk.md`: "At most 20 targets" on `setLinks`, and the picture cache if its number is given.
- `documentation/architecture/architecture-modules.md`: "the 20 an object may hold", and who hears a `links` event.
- `documentation/plans/plan-ai-integration.md` ("up to 20 per object") and `plan-vault-picture-address.md` (100 pictures).
- `documentation/userguides/userguide-studyguide.md` with step 3.

Nothing drawn changes, so the Design System does not.

## Verify

- **Step 1:** the five test files above, plus the direct neighbours that read links or their events: `check-links`, `check-streams`, `check-copy-rights`, `check-vault-visibility`, `check-calendar-twins`, `check-agent-review`. Not the whole suite.
- **Step 1, by time:** with 19,000 links stored, asking what points at each of 250 files takes a few milliseconds instead of about 430. Reported in the pull request, not asserted in a check, since times vary by machine.
- **Step 2:** `npm run check:module -- vault`. **Step 3:** `npm run check:module -- studyguide`.
- **By hand on a local server:** a deck with more than 100 different pictures shows them all; a second person with the Vault open sees one refresh, not hundreds; changing one card's picture leaves the rest in place. None of this needs a LiveKit call.

## What is not decided

Neither of these blocks the build.

1. **Other modules' own 20.** Documents (files in a document), Whiteboard (files on a board), Goals (links on a goal) and Invoices (billed lines it links) each hold their own 20. They keep working and are not changed here. Invoices' 20 exists only because of the old limit: an invoice with more lines leaves the rest without "Invoiced". The lean is to raise that one in its own module, and to leave the other three until someone needs more.
2. **A deck with a source and 250 different pictures** needs 251 links. The lean is to accept 249.
