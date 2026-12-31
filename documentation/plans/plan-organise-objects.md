# Organise Objects Plan: one shared list for every module

**Audience:** Thomas, who decides. Then the core builders (experience-design, with server-development for the check), and the Study Guide and Whiteboard module agents, who build from "The contract".

**Status:** decided by Thomas, 2026-12-30, for issue #2145 (decisions 3 to 10 chosen from the offered options and relayed by the project manager). Steps 1 to 3 are built and step 4 is in progress (status corrected 2026-12-31 by content-manager from the code on `main`; decisions unchanged): the shared list `host.ui.objectList` with Documents moved onto it, Study Guide on it with thumbnails (Study Guide 0.2.7, #2162), saving a tag change in `host.tags.commit` (#2165) and `"tags": true` in the Whiteboard's `module.json`, and the Whiteboard's list of boards (Whiteboard 0.2.18, part 1 of step 4); the board's stored author is built (a board keeps `madeBy`); board tags with their picker, chips and filter and the agent's `setTags` are not shown built, and step 5 (the board's picture) is not built. Nothing is open that blocks the build. Thomas, comparing three modules: "Documents is correct. Study Guide only leverages part of it, Whiteboard is lacking the top level view altogether." Asked how to plan the shared piece, he chose to plan it from Documents. Everything marked **lean** is the planner's suggestion, not a decision. What is said about the code was read, not run.

**Related plans:** [plan-documents](plan-documents.md), [plan-study-guide](plan-study-guide.md), [plan-whiteboard-boards](plan-whiteboard-boards.md), [plan-tags](plan-tags.md), [plan-module-agents](plan-module-agents.md).

## The idea in two sentences

A module that holds objects shows them all in one list with the same tools: how it looks, how it is grouped, search, filters and a count. Core draws that list once, the way Documents does today, and each module only says what its objects are and draws what is inside each one.

## Decisions

1. **Documents' list is the right one** (Thomas, 2026-12-30). Reason: it is the only one of the three with all the tools.
2. **The shared piece is planned from Documents** (Thomas, 2026-12-30). Reason: the same.
3. **The first step shares the whole list, thumbnails too** (Thomas, 2026-12-30: "Whole list, thumbnails too"). Reason: every module then looks and works the same.
4. **There is a separate sort, in every module** (Thomas, 2026-12-30: "Yes, Sort by in Filters"): newest edit, oldest edit, A to Z. Documents gets it too. Reason: issue #2145 asked for it.
5. **Whiteboard opens on all the boards, always** (Thomas, 2026-12-30: "All the boards, always"). Reason: the same as Documents. This replaces decision 8 of [plan-whiteboard-boards](plan-whiteboard-boards.md), which opened the last board used.
6. **A board's thumbnail is a small drawing, shapes and colours, no words** (Thomas, 2026-12-30: "A small drawing, no words"). Reason: small and always current.
7. **Boards are grouped by everything Documents has** (Thomas, 2026-12-30: "Tag and Author too"): None, A to Z, Tag, Author, Edit date. So boards get tags, and a stored author. Reason: the same tools everywhere.
8. **Decks and tests have thumbnails, showing the first flash card or question** (Thomas, 2026-12-30: "Yes, first card or question"). Reason: the same two looks as Documents.
9. **Whiteboard keeps the exceptions to opening on all the boards** (Thomas, 2026-12-30: "Keep the exceptions"): a link or a search result opens its board, and a presentation to everyone on the person's last board opens that board. Otherwise it is always the list. Reason: nobody misses a presentation, and a link goes where it says.
10. **An agent may tag a board: tags only, never the drawing, with Undo for 7 days** (Thomas, 2026-12-30: "Yes, tags only with Undo"). Reason: the same as in Documents and Study Guide.
11. **A list built on the shared piece fills the whole window width** (Thomas, 2026-12-30, after looking at Study Guide's list, drawn in a fixed-width centred 960 px column with empty space on either side, beside Documents' list, which fills the window). It is never put in a fixed-width centred inner frame. A reading column (a `max-width` with auto margins) is only for a page that reads like a page: a document, a deck's or test's page, studying. Reason: the list is a working surface and every module's should look the same. Cause: Study Guide's `.view > * { max-width: 960px; margin-inline: auto }` in `studyguide.css` applied the reading column to its list in 0.2.7; the Study Guide module agent is fixing it.

## What exists today

### Documents: what is shared and what is its own

| Part of the list | Where it lives |
|---|---|
| The buttons for **List** and **Thumbnails**, and for **Organise** | shared: `host.ui.viewSwitch`. The choices behind them are Documents' own |
| The search box and the **Filters** menu | shared: `host.toolbar.set` |
| Matching what was typed | shared: `host.util.text.matchAll` |
| Tag chips, counts, choices and matching | shared: `host.tags`, moved to core in #2140 |
| The groups (None, A to Z, Tag, Author, Edit date), their order and headings | Documents' own: `DL_GROUPS`, `dlGroupDocs`, `dlDateGroup` in `documents-lib-h-view.js` |
| Headings that fold, with a count | Documents' own: `render` in `documents.js`, `.group-head` in `documents.css` |
| Remembering the look and the grouping | Documents' own: `documents-listview` and `documents-listgroup` in the browser |
| Rows and the thumbnail grid | Documents' own: `row`, `thumbItem`, `.rows`, `.thumbs` |
| The line under the list ("3 documents, about 12 KB of text...") | Documents' own: `#size` |
| **Show** (Documents, Trash, All) | the menu is shared; the trash is Documents' own |

Documents has no separate choice of sort. Each grouping brings its order: A to Z sorts by title, and everything else is newest edit first. The search, the filters and the folded headings are not remembered after a reload.

### Study Guide

`studyguide.js` has its own version: a switch for All, Decks and Tests, fixed headings (Waiting for you, Decks, Tests) that do not fold, a search on titles only, and its count in the host's status line. There is no grouping, no thumbnails and nothing remembered. Decks and tests have tags with the filter since 0.2.3 (#2143, merged 2026-12-30).

### Whiteboard

It opens straight on a board: the one used last in this browser, else the first. The title bar's menu lists the boards, and its **Manage boards…** has New, Rename, Delete and Deleted boards. There is no list of boards.

**Two earlier decisions this touches.** [plan-whiteboard-boards](plan-whiteboard-boards.md) set aside "a list view like Documents, with a thumbnail for each board" as "later, if people ask". Thomas has now asked. Its decision 8 (land on the last board used) was made by the project manager while Thomas was away; decision 5 here replaces it. Its limit of 10 boards and the 7-day trash stay.

## The shared piece

One drawn piece in the SDK, `host.ui.objectList` (the name is a lean), with its rules beside it as plain functions a check can run without a page, as the tag rules are.

**The piece does:** the two switches, the search, the tag filter, the module's own filters, the grouping, the headings that fold, the list and thumbnail layouts, the empty messages, the line under the list, and remembering the person's choice.

**The module does:** says what its objects are, draws the inside of a row and of a thumbnail, opens an object, and stores everything. The piece never writes a module's data.

The grid, the frame, the title and the place of the "..." are core's (decision 3). The picture inside a thumbnail stays the module's: a page in Documents, a board in Whiteboard, a flash card or a question in Study Guide.

### Organise and Sort by

**Organise makes the headings. Sort by puts the objects in order under each one**, or in the whole list when Organise is None. Changing one never changes the other.

- **Sort by** is the first group in **Filters**: **Newest edit** (the start), **Oldest edit**, **A to Z**. It is a single choice, as the Vault's is.
- **Organise, A to Z** now means headings by first letter. The titles under a letter follow Sort by. Today Documents always puts them in title order there, so with the start, Newest edit, a letter's titles are no longer alphabetical until the person picks Sort by A to Z.
- **Organise, Edit date** means headings by when: Today, Yesterday and so on. What is under each follows Sort by.
- **The headings' own order (lean):** letters, tags and authors are always A to Z, with "#" and "No tag" last. The date headings run newest first, and oldest first when Sort by is Oldest edit.
- **A to Z** ignores capitals and reads numbers as numbers, so "Board 2" is before "Board 10". Two objects that tie are ordered by title, then id, so the list never jumps.
- **The Filters button** counts a sort other than Newest edit as one applied, and **Clear filters** puts it back, because core's menu treats any single choice so. The Vault's Sort does this today.

## The contract

There are no new routes, permissions or status codes. Core stores nothing new. The Whiteboard module does; see "What a board stores".

### The call

```js
const list = host.ui.objectList(el, {
  label: 'document',                    // the module's own renameable word, for the search, the count and the empty message
  facts: (o) => ({ id, title, text, tags, author, editedAt, pinned, broken }),
  looks: ['list', 'thumbs'],            // one look: no switch is drawn
  groups: ['alpha', 'tag', 'author', 'date', { id, label, of: (o) => [{ id, label, order }] }],
  start: { look: 'list', group: 'none', sort: 'newest' }, // sort: 'newest', 'oldest' or 'alpha', in every module
  filters: () => [{ id, label, single, value, options, test: (o, chosen) => true }],
  row: (o, box) => {},                  // draws inside the row
  thumb: (o, box) => {},                // draws the picture inside the thumbnail
  menu: (o) => [],                      // the "..." entries; none: no button
  onOpen: (o) => {},
  foot: () => '',                       // more words after the count
});
list.set(objects); list.show(true); list.refresh(); list.destroy();
```

- **`facts`** is all the piece knows about an object. `text` is the extra words search looks in. `tags` is its tag ids; `null` means the tag filter leaves it alone, as Documents' deleted documents are. `pinned` is a heading (`{ id, label }`) always shown first in any grouping, for Study Guide's **Waiting for you**. `broken` marks a record that could not be read: a plain sentence, always last.
- **`set(objects)`** draws what changed. The keyboard's place, the scroll and the folded headings stay as they were.
- **`show(false)`** takes the list and its toolbar tools away while one object is open; `show(true)` brings them back with the search and filters as they were.
- **A wrong call** (no element, no `facts`) throws one plain sentence, as the other SDK pieces do. A module's `row` or `thumb` that fails leaves that object with its title only, and the rest of the list stands.

### What a person sees

- **The toolbar, in this order everywhere:** the look (List, Thumbnails), **Organise**, then the module's own buttons; at the right, search and one **Filters** button. The SDK adds its tools to the module's, so a module sends only its own through `host.toolbar.set`.
- **Organise:** None, A to Z, Tag, Author, Edit date, and any group the module adds. Tag is there only for a module that uses tags. The rules are Documents' as they are: an object with two tags is under both headings, "No tag" is last, titles that do not start with a letter are under "#", and the dates are Today, Yesterday, This week, This month, Older.
- **Headings:** a press folds or unfolds; the count is beside the name. They are real buttons that say whether they are open. A folded heading is not remembered after a reload, as today.
- **Filters:** Sort by, then Tags with a count each, then the module's own groups such as Documents' **Show**. Two tags mean "has both".
- **The line under the list (lean):** "3 documents", or "Showing 2 of 3 documents" while a search or filter is on, then the module's own words. "Showing" is new for Documents; it comes from Study Guide.
- **Nothing to show:** "No documents yet." or "Nothing matches that."
- **Remembered (lean):** the look, the grouping and the sort, for each person in this browser and for each module, as Documents does for the first two. Search, filters and folded headings are not. A choice the module no longer offers falls back to its start. With no browser storage it lasts for the visit.
- **Width (decision 11):** the list, its headings and its thumbnails fill the whole width of the window, as Documents' do. This is a rule for every module that adopts the piece, Whiteboard's step 4 and later lists included. A module never puts its list in a fixed-width centred inner frame (a `max-width` with auto margins, or a rule that applies one to every child of the view). A reading column is only for a page that reads like a page, such as a document, a deck's or test's page, or studying.
- **Phone:** the thumbnails are one column, a heading and each "..." are at least 44 px tall, and the toolbar folds as the host already does it.
- **Who may do what** does not change. The piece shows what the module hands it, so a module leaves out what a person may not see or do.

### Documents

- Its list is drawn by the piece. `DL_GROUPS`, `dlCleanGroup`, `dlDateGroup`, `dlGroupDocs`, `DL_LISTVIEWS`, `dlCleanListView`, the two browser keys and the list's own CSS are removed. No copy is left.
- It keeps its page thumbnail, the excerpt, who is editing now, the lock words, the trash with Restore and Delete for good, and the storage words in the line under the list.
- It gains Sort by. Otherwise it works as it does today, apart from the "Showing" words, the order under a letter (above) and one more thing: a deleted document sorts by when it was deleted, so in **Show**, All it sits among the others by time and not after them. It looks the same but for small differences where its hand-drawn row becomes the shared one; those are shown on the pull request. A person's remembered choice is lost once, since the browser key is new; the product is not released, so nothing is carried over.

### Study Guide

- **Organise:** Type (Decks, Tests), None, A to Z, Tag, Author, Edit date. **Lean:** it starts on Type, so it opens looking as it does now, with headings that fold.
- **Lean:** the All, Decks and Tests switch becomes **Show** in **Filters**, where Documents has its own Show, so both toolbars match.
- **Waiting for you** stays first, whatever the grouping.
- Each row keeps how far the person is. The count moves from the status line to under the list.
- Edit date is the stored record's own time (`updatedAt`, which `host.storage.list` already answers), so no field is added. Approving or tagging a deck counts as an edit.
- **Thumbnails (decision 8):** a deck shows the front of its first flash card, and a test its first question. A picture is shown whole, small, through `host.files.src`. The answer, the choices and which one is right are never shown. "First" is the written order, not a person's shuffle. How far the person is sits under the title, as in the row.

### Whiteboard: all the boards

- **A list of the space's boards**, with **Back** in an open board's title bar, as in Documents. It opens on this list, always (decision 5). The title bar's menu of boards stays, to go straight from one board to another.
- **Each board shows** its name, when it was last changed, who made it, its tags, and how many blocks it has. Its "..." has Rename, Tags and Delete, by the rules there are now. **New board** is the `+`, off at 10 boards.
- **Show** (Boards, Deleted, All) in **Filters** replaces **Deleted boards…**, with the days left and Restore. **Manage boards…** goes; New, Rename and Delete sit in the title bar's menu as in Documents.
- **Going back to the list** ends what a switch of boards ends today: it finishes an edit or a stroke, sends what waits, stops presenting, and stops sending the pointer. The board's tools and keyboard shortcuts are off while the list is shown.
- **While someone has a board open**, a board deleted by another person takes them to the list, with "This board was deleted."
- **What it reads:** the last change and the count come from the boards' blocks, read when the list is shown. There are at most 10 boards, and the module holds at most 5 MB in all.
- **Two ways past the list (decision 9):** a link or a search result opens its board. If someone is presenting to everyone on the person's last board, it opens on that board as it does today, so nobody misses the presentation.

**The picture of a board (decision 6).** The blocks as shapes in their own colours, on the board's background, with no words and no pictures: a picture block is a plain box. The sums are the overview's (`whiteboard-lib-n-overview.js`), which draws plain boxes today. It is drawn from the blocks when the thumbnails are shown and is never saved. An empty board is its background alone.

**What a board stores (decision 7)**

| What | Where | Size |
|---|---|---|
| Who made it | two new fields on the record `board:<id>`: `madeBy` (the person's key, up to 64 characters) and `madeByName` (their name then, up to 80) | under 200 bytes a board |
| Its tags | a record of its own, `tags:<id>`, shaped as Documents' is: `{ id, type: 'tags', tags, by, at }`, up to 8 tag ids | under 300 bytes a board |

- **Why a new author field:** a board's `by` is replaced by whoever renames, deletes or restores it. `madeBy` is written once, when the board is made, and every later save keeps it. The name is kept so a person who has left still reads as someone.
- **Why a record of its own for tags:** the board's record is saved whole and the last save wins, so a rename and a tag at the same moment would lose one. The server already holds an agent's writes at `tags:<id>` to the space's own tags.
- **Together** that is about 5 KB for a space with 10 boards, out of the module's 5 MB.
- **No migration.** The product is not released. A board made before this, and the first "Board 1" that has no record yet, has no author and is under "Someone", Documents' word for that, for good. Its tags start empty.
- **The code that must know the new fields:** the record's cleaner (`wbCleanBoardRecord` drops fields it does not know), the page's new, rename, delete and restore, and the agent's two actions that make and rename a board. An agent's board has the agent as its author.
- **Clear and delete:** a board in the trash keeps its tags. The 7-day purge removes `tags:<id>` with the rest, `main`'s too; `main` keeps its author. The module's Clear takes the tags, and its Undo brings them back.
- **Who may tag:** whoever may edit the board. Tagging is not an edit of the drawing, so it does not change the edit date.
- **`module.json`** gets `"tags": true` and the action below. No permission changes.

**An agent tags a board (decision 10).** A new action, `setTags`, shown as "Tag this board", carried by the server like the module's others:

- **It takes** `board` (the id, left out for the first board, as the module's other actions do), `add` and `remove`: tag names in one line with commas, turned into ids by `ctx.util.tags.named` and applied by `ctx.util.tags.apply`.
- **It writes `tags:<id>` and nothing else**, so it cannot touch the drawing, the name or the author.
- **It refuses with a sentence:** a tag the space does not have (listing the ones it has; an agent never makes a tag here), more than 8 tags, neither `add` nor `remove`, and a board that is not there or is in the trash. If nothing would change, it says so and writes nothing.
- **Undo** is core's: the change is in the agent's **What it changed** list for 7 days.
- **Which boards (lean):** any board the agent may edit, as in Documents, and as its rename already works. Study Guide's allows only what the agent made, because only the maker or an approver may change a deck; a board has no such rule.
- It is not offered to the built-in AI chat (`aiChat: false`), as in the other two modules.

## Which other modules would gain

Seen in a search of the code, not studied. None is in this plan's steps.

- **Vault:** the closest. It has its own List and Grid, Sort, filters and remembered choice.
- **Research:** its own Cards and List, kinds, tags and remembered layout. Its tags are not yet the shared ones.
- **Polls, To-do, Budget's costs:** their own group headings, with no folding.

The Calendar, the Itinerary, Maps and Project draw by day, place or column, so this is not for them.

## Reuse check

The kinds are those of `CLAUDE.md`: 1 use it, 2 extend core once and move the copies onto it, 3 build it in the module. Shared pieces are mandatory (Thomas, 2026-12-23): once the object list is in the Design System, a module that shows such a list uses the piece itself, never its look alone. Where a module needs more, the piece is extended.

| Piece | Core has | Kind |
|---|---|---|
| The switches, search, Filters, the "...", icons | `host.ui.viewSwitch`, `host.toolbar.set`, `host.ui.moreButton`, `host.menu.show` | 1 |
| Matching the search; the tag picker, chips, counts and matching | `host.util.text`, `host.tags` | 1 |
| Saving a tag change so two people's tags both stay | nothing; Documents (`dlTagsCommit`) and Study Guide (`changeTags`) each have a copy | 2: a third copy is not allowed, so `host.tags` gains it and both move, before boards get tags |
| An agent naming tags | `ctx.util.tags.named` and `apply`, the server's check on `tags:<id>`, Undo | 1; the action itself is the module's, 3 |
| Sort by | the single choice in Filters; the orders are the Vault's own | 2: the three orders go in the piece |
| Rows | the shared row, `.sdk-row` in `.sdk-list`; Documents draws its own `.row` by hand | 1: the piece draws the shared row, and Documents' own goes |
| Headings | the shared group heading, `.sdk-group-head` with `.sdk-group-count`; it does not fold | 2: it gains a folding form, and Documents' copy goes |
| Grouping and its order | nothing; Documents has it | 2: Documents, Study Guide and Whiteboard use it |
| The thumbnail grid and frame | nothing; Documents has it, the Vault and Research have their own | 2: Documents moves now, the others can later |
| Remembering the look, grouping and sort | nothing shared; each module has its own | 2: Documents moves now |
| The count and empty messages | `.sdk-empty`, nothing for the count | 2 |
| Going back from an object | `host.header.set` | 1 |
| The Whiteboard's trash, rename and delete | its own `whiteboard-lib-s-boards.js` | 1, moved to new places on screen |
| The picture inside a thumbnail | nothing | 3: a page, a deck and a board have nothing in common |

`host.ui.outline` and `host.ui.board` also draw objects with folding, but as an ordered tree and as columns a person drags between, so neither fits.

## The Design System

The same pull request that builds the piece adds:

- **An entry, "Object list"**, in `public/design-system/components-3.js`: the toolbar's order, Filters with Sort by, the list, the thumbnails, a heading open and folded, a pinned heading, nothing yet, nothing matching, and the phone width; light and dark. A working one goes under the live SDK pieces.
- **A section in `documentation/designsystem/design-theme.md`**: when to use it, the toolbar's order, and the heading's look. Documents' folding heading is plain strong text with a caret, while the shared `.sdk-group-head` is small grey capitals. **Lean:** the shared heading gains a folding form that looks as in Documents, and the plain one stays as it is.
- **The Study Guide entry** is updated when Study Guide moves. Its deck and test thumbnails go there too. The Whiteboard's board picture is added to the Object list entry when it is built. A module agent may not edit those pages, so the project manager's experience-design builder does it with that step.

`documentation/api/api-module-sdk.md` gets the call, as it did for the tag rules.

## Left to build, in order

Thomas names the build kind when he says go. Each step can be tried on its own.

| Step | What | Who | Needs |
|---|---|---|---|
| 1 | The shared piece with Sort by, and its rules, in `public/sdk/host.js` and `system.css`; its check; the Design System entry; and Documents moved onto it in the same pull request, so there is never a second copy | experience-design (core); server-development for `tools/check-object-list-sdk.mjs` | nothing |
| 2 | Study Guide moves onto it, with its thumbnails | Study Guide module agent | step 1 |
| 3 | Saving a tag change, in `host.tags`, with Documents and Study Guide moved onto it; and the one line `"tags": true` in the Whiteboard's `module.json` | server-development (core) | not at the same time as steps 1 and 2, which change the same files |
| 4 | Whiteboard: the list of boards, opening on it, Back, Show with the deleted boards, the stored author, tags on boards with their picker, chips and filter, and the agent's `setTags` | Whiteboard module agent | steps 1 and 3 |
| 5 | Whiteboard: the picture of a board | Whiteboard module agent | step 4 |

Until step 5 the Whiteboard offers List only. A changed module bumps its version in each step.

**The module agents.** There is one definition, `.claude/agents/module-agent.md`, started by Thomas for a module with `/module`. `CLAUDE.md` says Whiteboard's exists, Documents was the pilot, and Study Guide's tags (#2143) were module-agent work. Documents' own agent is not needed for step 1, but should not change the list while steps 1 and 3 are open. A module agent may not turn on `tags` in `module.json` (its fence), so step 3 does that one line (**lean**). The `setTags` entry under `actions` is fenced too, and it cannot come before its code, so it is part of step 4: Thomas allows the Whiteboard agent that one entry when he starts it, as he did for Study Guide, or server-development adds it to the same pull request.

**What the decisions made bigger**

- **Step 1** has a sort that Documents never had, so Documents changes a little in use and is not only moved.
- **Step 3 is new.** Tags on boards would have been a third copy of the same saving code.
- **Step 4** is now the largest Whiteboard step: a new top level, two stored fields, a new record, the purge, two agent actions changed and one new. If one pull request is too much, the list with the author comes first, and tags with `setTags` second.
- **Step 2** gains a thumbnail to draw, with the Vault's pictures in it.

## Verify

**By a tool**

- The rules: every grouping and its order, two tags, no tag, a dead tag, a title that starts with a number, the dates around midnight, a pinned heading, a saved choice that is no longer offered; each sort under each grouping, ties, and "2" before "10". Documents' own tests for these move with the code.
- The piece: a stored title is set as text, never as HTML; a failing `row` leaves the rest; the toolbar has each tool once, and none while an object is open.
- Documents: none of the removed names is left, and its module checks pass.
- Whiteboard: what waits is sent when a person goes back to the list, and nothing is written for a board that is not open. The author stays through a rename, a delete and a restore, by a person and by an agent. A purge removes the tags. A board with no author reads as "Someone".
- Whiteboard's opening: the list; a link's board; the last board while someone presents on it to everyone, and the list again once nobody does.
- An agent's `setTags`: tags added and taken off by name, each refusal above, only `tags:<id>` written, and Undo on a board that had tags and on one that had none.
- Tags: two people tag the same object at once and both tags stay, in all three modules.
- Study Guide: a thumbnail never holds the answer or marks the right choice.
- `npm run check:module -- <id>` for each module moved, the Design System checks and `npm run check:docs`.

**By hand, in a browser**

- Documents before and after, side by side: list and thumbnails, each grouping with each sort, trash, light and dark, at 390 and 1280 wide.
- The keyboard alone: every switch, heading, object and "...". The focus stays when another person's change arrives.
- Two people: a new, renamed or deleted object appears in the other's list without closing a heading or moving the page.
- Width (decision 11): each adopting module's list is checked at 1280, 390 and a wide window (1920), and it fills the width at each, with no empty column either side.
- Whiteboard with 10 full boards: how long the list takes. Draw, go back at once, open again: the stroke is there.

**Cannot be checked here:** anything in a real call, such as a shared presentation while people come from the list, since there is no LiveKit server. A real phone is Thomas's to try.

## Risks

- **The Whiteboard has always had a board open.** Leaving one for the list is new for its saving, pointers and presenting. The lean is to keep the last board loaded behind the list with its tools off, not to teach every part to work with none.
- **Reading every block of every board** to show a list is new. Up to 10 boards are read each time the list opens; if it is slow with full boards, the names come first and the pictures and dates after.
- **A core change reaches every module that uses it.** Documents goes first, and nothing else moves until it is right.
- **The Filters menu shows at most 24 choices in a group**, so a space with more tags in use does not see them all. That is so in Documents today, and this plan does not change it.

## What is not decided

- When the Vault and Research move onto it.
- Whether an agent's list calls should group the same way. Nothing here needs it.

## Open questions

None. The first six are decisions 3 to 8, and two later ones are decisions 9 and 10. The leans above stand unless Thomas says otherwise.
