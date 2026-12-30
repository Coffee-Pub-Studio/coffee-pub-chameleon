# Organise Objects Plan: one shared list for every module

**Audience:** Thomas, who decides. Then the core builders (experience-design, with server-development for the check), and the Study Guide and Whiteboard module agents, who build from "The contract".

**Status:** draft, 2026-12-30, for issue #2145. Nothing is built and six questions are open, at the end. Thomas, comparing three modules: "Documents is correct. Study Guide only leverages part of it, Whiteboard is lacking the top level view altogether." Asked how to plan the shared piece, he chose to plan it from Documents. Everything marked **lean** is the planner's suggestion, not a decision. What is said about the code was read, not run.

**Related plans:** [plan-documents](plan-documents.md), [plan-study-guide](plan-study-guide.md), [plan-whiteboard-boards](plan-whiteboard-boards.md), [plan-tags](plan-tags.md), [plan-module-agents](plan-module-agents.md).

## The idea in two sentences

A module that holds objects shows them all in one list with the same tools: how it looks, how it is grouped, search, filters and a count. Core draws that list once, the way Documents does today, and each module only says what its objects are and draws what is inside each one.

## Decisions

1. **Documents' list is the right one** (Thomas, 2026-12-30). Reason: it is the only one of the three with all the tools.
2. **The shared piece is planned from Documents** (Thomas, 2026-12-30). Reason: the same.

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

`studyguide.js` has its own version: a switch for All, Decks and Tests, fixed headings (Waiting for you, Decks, Tests) that do not fold, a search on titles only, and its count in the host's status line. There is no grouping, no thumbnails and nothing remembered. Tags on decks and tests, with the filter, are in the open pull request #2143.

### Whiteboard

It opens straight on a board: the one used last in this browser, else the first. The title bar's menu lists the boards, and its **Manage boards…** has New, Rename, Delete and Deleted boards. There is no list of boards.

**Two earlier decisions this touches.** [plan-whiteboard-boards](plan-whiteboard-boards.md) set aside "a list view like Documents, with a thumbnail for each board" as "later, if people ask". Thomas has now asked. Its decision 8 (land on the last board used) was made by the project manager while Thomas was away, and he can revisit it: question 2 does. Its limit of 10 boards and the 7-day trash stay.

## The shared piece

One drawn piece in the SDK, `host.ui.objectList` (the name is a lean), with its rules beside it as plain functions a check can run without a page, as the tag rules are.

**The piece does:** the two switches, the search, the tag filter, the module's own filters, the grouping, the headings that fold, the list and thumbnail layouts, the empty messages, the line under the list, and remembering the person's choice.

**The module does:** says what its objects are, draws the inside of a row and of a thumbnail, opens an object, and stores everything. The piece never writes a module's data.

### How much in the first step

| | What is shared first | Cost | Rules out |
|---|---|---|---|
| **A. The whole list (lean)** | everything above, the thumbnail layout included | the largest first step; Documents moves over completely | nothing |
| **B. The tools, not the layout** | the switches, grouping, search and filters; each module draws its own rows and grid | smaller | headings and thumbnails keep being drawn three ways |
| **C. The rules only** | grouping and remembering, as functions | smallest | the list still looks different in each module, which is the complaint |

The lean is A. With thumbnails shared, the grid, the frame, the title and the place of the "..." are core's. The picture inside stays the module's: a page in Documents, a board in Whiteboard.

### Sorting

Documents has no Sort. The lean is to keep it that way, since each grouping already brings an order. The other way is a **Sort by** group in **Filters** for every module, as the Vault has (question 6).

## The contract

There are no new routes, permissions, stored fields or status codes in core. This is the pages half only.

### The call

```js
const list = host.ui.objectList(el, {
  label: 'document',                    // the module's own renameable word, for the search, the count and the empty message
  facts: (o) => ({ id, title, text, tags, author, editedAt, pinned }),
  looks: ['list', 'thumbs'],            // one look: no switch is drawn
  groups: ['alpha', 'tag', 'author', 'date', { id, label, of: (o) => [{ id, label, order }] }],
  start: { look: 'list', group: 'none' },
  filters: () => [{ id, label, single, value, options, test: (o, chosen) => true }],
  row: (o, box) => {},                  // draws inside the row
  thumb: (o, box) => {},                // draws the picture inside the thumbnail
  menu: (o) => [],                      // the "..." entries; none: no button
  onOpen: (o) => {},
  foot: () => '',                       // more words after the count
});
list.set(objects); list.show(true); list.refresh(); list.destroy();
```

- **`facts`** is all the piece knows about an object. `text` is the extra words search looks in. `tags` is its tag ids; `null` means the tag filter leaves it alone, as Documents' deleted documents are. `pinned` is a heading (`{ id, label }`) always shown first in any grouping, for Study Guide's **Waiting for you**.
- **`set(objects)`** draws what changed. The keyboard's place, the scroll and the folded headings stay as they were.
- **`show(false)`** takes the list and its toolbar tools away while one object is open; `show(true)` brings them back with the search and filters as they were.
- **A wrong call** (no element, no `facts`) throws one plain sentence, as the other SDK pieces do. A module's `row` or `thumb` that fails leaves that object with its title only, and the rest of the list stands.

### What a person sees

- **The toolbar, in this order everywhere:** the look (List, Thumbnails), **Organise**, then the module's own buttons; at the right, search and one **Filters** button. The SDK adds its tools to the module's, so a module sends only its own through `host.toolbar.set`.
- **Organise:** None, A to Z, Tag, Author, Edit date, and any group the module adds. Tag is there only for a module that uses tags. The rules are Documents' as they are: an object with two tags is under both headings, "No tag" is last, titles that do not start with a letter are under "#", and the dates are Today, Yesterday, This week, This month, Older.
- **Headings:** a press folds or unfolds; the count is beside the name. They are real buttons that say whether they are open. A folded heading is not remembered after a reload, as today.
- **Filters:** Tags with a count each, then the module's own groups such as Documents' **Show**. Two tags mean "has both".
- **The line under the list (lean):** "3 documents", or "Showing 2 of 3 documents" while a search or filter is on, then the module's own words. "Showing" is new for Documents; it comes from Study Guide.
- **Nothing to show:** "No documents yet." or "Nothing matches that."
- **Remembered (lean):** the look and the grouping, for each person in this browser and for each module, as Documents does. Search, filters and folded headings are not. A choice the module no longer offers falls back to its start. With no browser storage it lasts for the visit.
- **Phone:** the thumbnails are one column, a heading and each "..." are at least 44 px tall, and the toolbar folds as the host already does it.
- **Who may do what** does not change. The piece shows what the module hands it, so a module leaves out what a person may not see or do.

### Documents

- Its list is drawn by the piece. `DL_GROUPS`, `dlCleanGroup`, `dlDateGroup`, `dlGroupDocs`, `DL_LISTVIEWS`, `dlCleanListView`, the two browser keys and the list's own CSS are removed. No copy is left.
- It keeps its page thumbnail, the excerpt, who is editing now, the lock words, the trash with Restore and Delete for good, and the storage words in the line under the list.
- It works as it does today, apart from the "Showing" words, and looks the same but for small differences where its hand-drawn row becomes the shared one; those are shown on the pull request. A person's remembered choice is lost once, since the browser key is new; the product is not released, so nothing is carried over.

### Study Guide

- **Organise:** Type (Decks, Tests), None, A to Z, Tag, Author, Edit date. **Lean:** it starts on Type, so it opens looking as it does now, with headings that fold.
- **Lean:** the All, Decks and Tests switch becomes **Show** in **Filters**, where Documents has its own Show, so both toolbars match.
- **Waiting for you** stays first, whatever the grouping.
- Each row keeps how far the person is. The count moves from the status line to under the list.
- Edit date is the stored record's own time (`updatedAt`, which `host.storage.list` already answers), so no field is added. Approving or tagging a deck counts as an edit.
- Thumbnails are question 5.

### Whiteboard: all the boards

- **A list of the space's boards**, with **Back** in an open board's title bar, as in Documents. The title bar's menu of boards stays, to go straight from one board to another.
- **Each board shows** its name, when it was last changed, and how many blocks it has. Its "..." has Rename and Delete, by the rules there are now. **New board** is the `+`, off at 10 boards.
- **Show** (Boards, Deleted, All) in **Filters** replaces **Deleted boards…**, with the days left and Restore. **Manage boards…** goes; New, Rename and Delete sit in the title bar's menu as in Documents.
- **Going back to the list** ends what a switch of boards ends today: it finishes an edit or a stroke, sends what waits, stops presenting, and stops sending the pointer. The board's tools and keyboard shortcuts are off while the list is shown.
- **While someone has a board open**, a board deleted by another person takes them to the list, with "This board was deleted."
- **What it reads:** the last change and the count come from the boards' blocks, read when the list is shown. There are at most 10 boards, and the module holds at most 5 MB in all. Nothing new is stored.

**What it opens on (question 2)**

| | What happens | Cost |
|---|---|---|
| **A. All the boards, always (lean)** | the same as Documents | one more press to get back to a drawing, even with one board, and after a reload |
| **B. The last board, with Back to the list** | as today, plus the list one press away | the top-level view is easy to miss |
| **C. All the boards, only when there is more than one** | a space with one board opens on it | the module opens two different ways |

In all three, a link or a search result opens its board. If someone is presenting to everyone on the person's last board, it opens on that board as it does today, so nobody misses the presentation.

**The picture of a board (question 3)**

| | What it is | Cost |
|---|---|---|
| **A. A small drawing (lean)** | the blocks as shapes in their own colours, on the board's background, without words or pictures. The sums are the overview's (`whiteboard-lib-n-overview.js`), which draws plain boxes today | small; always current; cannot read a word in it |
| **B. A small copy** | the real blocks at a small size, words and pictures included, closest to Documents | the board's drawing code has to draw several boards at once, which it has never done; slow with full boards; to be measured first |
| **C. No picture** | list only, no thumbnail choice | nothing; boards are told apart by name only |

A saved picture for each board was left out: a person who only looks could not refresh it, it would go out of date, and it would use the module's upload space.

**What boards can be grouped by (question 4).** None, A to Z and Edit date need nothing stored. Tag needs tags on boards: a manifest line, a stored list and a picker, the work Study Guide is doing in #2143. Author needs a new stored field, because a board's `by` is replaced by whoever renames it. The lean is to wait with both; 10 boards are few enough to find.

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
| Matching the search; tag chips, counts and matching | `host.util.text`, `host.tags` | 1 |
| Rows | the shared row, `.sdk-row` in `.sdk-list`; Documents draws its own `.row` by hand | 1: the piece draws the shared row, and Documents' own goes |
| Headings | the shared group heading, `.sdk-group-head` with `.sdk-group-count`; it does not fold | 2: it gains a folding form, and Documents' copy goes |
| Grouping and its order | nothing; Documents has it | 2: Documents, Study Guide and Whiteboard use it |
| The thumbnail grid and frame | nothing; Documents has it, the Vault and Research have their own | 2: Documents moves now, the others can later |
| Remembering the look and grouping | nothing shared; each module has its own | 2: Documents moves now |
| The count and empty messages | `.sdk-empty`, nothing for the count | 2 |
| Going back from an object | `host.header.set` | 1 |
| The Whiteboard's trash, rename and delete | its own `whiteboard-lib-s-boards.js` | 1, moved to new places on screen |
| The picture inside a thumbnail | nothing | 3: a page, a deck and a board have nothing in common |

`host.ui.outline` and `host.ui.board` also draw objects with folding, but as an ordered tree and as columns a person drags between, so neither fits.

## The Design System

The same pull request that builds the piece adds:

- **An entry, "Object list"**, in `public/design-system/components-3.js`: the toolbar's order, the list, the thumbnails, a heading open and folded, a pinned heading, nothing yet, nothing matching, and the phone width; light and dark. A working one goes under the live SDK pieces.
- **A section in `documentation/designsystem/design-theme.md`**: when to use it, the toolbar's order, and the heading's look. Documents' folding heading is plain strong text with a caret, while the shared `.sdk-group-head` is small grey capitals. **Lean:** the shared heading gains a folding form that looks as in Documents, and the plain one stays as it is.
- **The Study Guide entry** is updated when Study Guide moves. The Whiteboard's board picture is added to the Object list entry when it is built. A module agent may not edit those pages, so the project manager's experience-design builder does it with that step.

`documentation/api/api-module-sdk.md` gets the call, as it did for the tag rules.

## Left to build, in order

Thomas names the build kind when he says go. Each step can be tried on its own.

| Step | What | Who | Needs |
|---|---|---|---|
| 1 | The shared piece and its rules in `public/sdk/host.js` and `system.css`, its check, the Design System entry, and Documents moved onto it in the same pull request, so there is never a second copy | experience-design (core); server-development for `tools/check-object-list-sdk.mjs` | questions 1 and 6 |
| 2 | Study Guide moves onto it | Study Guide module agent | step 1, #2143 merged, question 5 |
| 3 | Whiteboard: the list of boards, opening, Back, Show with the deleted boards | Whiteboard module agent | step 1, questions 2 and 4 |
| 4 | Whiteboard: the picture of a board | Whiteboard module agent | step 3, question 3 |

Steps 2 and 3 do not wait for each other. Each bumps its module's version.

**The module agents.** There is one definition, `.claude/agents/module-agent.md`, started by Thomas for a module with `/module`. `CLAUDE.md` says Whiteboard's exists, Documents was the pilot, and Study Guide's tags (#2143) are module-agent work. Documents' own agent is not needed for step 1, but should not change the list while step 1 is open. If question 4 brings tags to boards, `module.json` changes, which a module agent may not do without Thomas's word.

## Verify

**By a tool**

- The rules: every grouping and its order, two tags, no tag, a dead tag, a title that starts with a number, the dates around midnight, a pinned heading, a saved choice that is no longer offered. Documents' own tests for these move with the code.
- The piece: a stored title is set as text, never as HTML; a failing `row` leaves the rest; the toolbar has each tool once, and none while an object is open.
- Documents: none of the removed names is left, and its module checks pass.
- Whiteboard: what waits is sent when a person goes back to the list, and nothing is written for a board that is not open.
- `npm run check:module -- <id>` for each module moved, the Design System checks and `npm run check:docs`.

**By hand, in a browser**

- Documents before and after, side by side: list and thumbnails, each grouping, trash, light and dark, at 390 and 1280 wide.
- The keyboard alone: every switch, heading, object and "...". The focus stays when another person's change arrives.
- Two people: a new, renamed or deleted object appears in the other's list without closing a heading or moving the page.
- Whiteboard with 10 full boards: how long the list takes. Draw, go back at once, open again: the stroke is there.

**Cannot be checked here:** anything in a real call, such as a shared presentation while people come from the list, since there is no LiveKit server. A real phone is Thomas's to try.

## Risks

- **The Whiteboard has always had a board open.** Leaving one for the list is new for its saving, pointers and presenting. The lean is to keep the last board loaded behind the list with its tools off, not to teach every part to work with none.
- **A core change reaches every module that uses it.** Documents goes first, and nothing else moves until it is right.
- **The Filters menu shows at most 24 choices in a group**, so a space with more tags in use does not see them all. That is so in Documents today, and this plan does not change it.

## What is not decided

- When the Vault and Research move onto it.
- Whether an agent's list calls should group the same way. Nothing here needs it.

## Open questions

Each can be asked as it stands. The lean is the first choice.

1. **How much should be shared in the first step?** Blocks step 1.
   - The whole list, thumbnails too (lean): every module looks and works the same.
   - The tools only: each module keeps drawing its own rows and thumbnails.
   - The rules only: the smallest step, and the lists still look different.
2. **What should Whiteboard open on?** Blocks step 3.
   - All the boards, always, as Documents does (lean).
   - The last board used, with Back to all the boards.
   - All the boards, but only when there is more than one.
3. **What should a board's thumbnail show?** Blocks step 4 only.
   - A small drawing: shapes and colours, no words (lean).
   - A small copy with its words and pictures: closer to Documents, slower, and measured first.
   - No thumbnails: a plain list of boards.
4. **What should boards be grouped by?** Blocks step 3.
   - A to Z and Edit date (lean): nothing new is stored.
   - Those and Tag: boards get tags.
   - Those, Tag and Author: the same as Documents.
5. **Should decks and tests have thumbnails?** Blocks step 2.
   - Yes, showing the first flash card or question (lean): the same two looks as Documents.
   - No, list only: Study Guide has no look switch.
6. **Should there be a separate Sort?** Blocks step 1.
   - No, as in Documents: Organise sets the order (lean).
   - Yes, Sort by in Filters, in every module: newest edit, oldest edit, A to Z.
