# Global Search Plan

**Audience:** Thomas has decided where search sits, what it looks at and how results are ordered (Decisions).
server-development builds the read (`server/`, its check; larger model, because it is a read across spaces and privacy is
the hard part). experience-design builds the Search row in the Today card, the search window and its Design System entry.
Module agents add the `open` flag to Documents and Whiteboard if Thomas wants their results to open the object itself.

**Status (content-manager, 2026-12-23, read as code):** Steps 1 and 2 are built and merged (#1992 the read, #1994 the window), then changed by Thomas on 2026-12-23: Search is a real field in the global header with a dropdown of results, and the Search row in the Today card is gone (#2004, #2015). Documented in [api-search](../api/api-search.md), [userguide-search](../userguides/userguide-search.md) and [architecture-navigation](../architecture/architecture-navigation.md). Since then (content-manager, 2026-12-25, read as code): the server's filters and Keep searching (#2020) and the page half, the scope chip, Filters button and Keep searching foot (#2025), and the field on every page with the shared header (#2027, which closes #2010); the user guide and [api-search](../api/api-search.md) cover them. Not built: step 3 (the measure on a real data folder, and a real 50,000-object cut), step 4 (opening a Documents or Whiteboard result on the object itself) and the later parts.

**Status when decided:** decided, ready to build, nothing built (2026-12-22). Thomas answered the open questions on 2026-12-22; they are
Decisions 1 to 9 below. The request, Thomas, 2026-12-21: "we should
have a search in the today section (our global section) that searches across spaces." It came while he parked the
project-name Find in the left column ("I do not think the find is useful as scrolling is faster and I do not expect it
would be needed until you are past 30 or so spaces. Maybe, not a build now."). This is a different thing: Find filters
the list of projects by name; this searches what is inside them. Drafted by product-planner, read as code only against
`main`; nothing was looked at live.

## The idea, in one sentence

From the Today card (your places: Today, Calendar, To-do, All projects), a person types a few words and finds the objects
that match, by title and by the words inside them, in every space they are in (tasks, entries, events, notes, documents,
boards, places, files), grouped by space, with their own things first, and one press takes them straight to the object.

## What it is today

There is no search across spaces for a person. What exists, read as code only:

| Piece | Where | What it does |
|---|---|---|
| The objects search | `GET /api/objects/search` (`server/index.js`) | For a module: the objects it may link to, in one scope, or with `scope=spaces` in every space the person is in. Matches one phrase in title and subtitle. Needs `from` (a module) and only reads the kinds that module may consume. Newest first, at most 50. Guests refused for `spaces`. |
| The agent's search | `search_objects` in `server/mcp.js` | The same route, one space at a time, for an agent. |
| The in-app AI's search | `search_objects` in `server/ai-tools.js` | One space, scored by how many words match, best first, 15 at most. |
| Looking up pointers | `POST /api/objects/resolve`, `POST /api/chat/citations` | A summary per pointer, or why not (`gone`, `hidden`). The citations route skips the consumer check, as a page that is not a module needs. |
| The walk | `makeWalk` in `server/today-walk.js` | Every readable object of the wanted kinds across the person's spaces, with each kind's rows in a space kept in memory (`keptRows`, `moduleData.memo`) until that module's data there is written. Today and the Dashboard both use it. |
| Who may read what | `readableSpacesOf`, `userIsIn` (`spaceAccess.mayEnter`), `refScope`, `copySight`, `onePerPair` | A space the person is in and may enter; a module on there that their role may read; hidden fields removed (`hide`) before the summary is made; a copy whose original they may not see left out; a pair offered once. |
| The summary | `objectSummary` and each manifest's `refs.produces[].summary` | `title`, `subtitle`, `kindName`, `category`, `place.name`, `when`, `done`, the module's shown name and icon, `open`. `text` (a note's body) is read only for the AI hook (`withText`). |
| When the person was last in each space | `server/visits.js` (`visited` on Today's `spaces` rows) | Already orders the projects in the column. |
| Opening an object | `openRef` (`public/dashboard.js`) and `tileRefTarget` (`public/primary-nav.js`) | Today's rows and the Dashboard open an object in its space with the module on it ("skip the overview"). The module shows the object when its kind has `"open": true` (`host.onOpen`). |
| A search window | `pickObjects` (`public/object-pick.js`), the `.sdk-dialog-pick` family | The object picker: a search box, `.sdk-row` rows (kind icon, title, subtitle, module), a status line, the combobox-with-listbox keyboard pattern, a full-height sheet on a phone. |
| A search field | `.sdk-search` (`public/sdk/system.css`) | The shared field with its magnifier. |
| Matching words | `host.util.text.matchAll` (`public/sdk/host.js`) | Every word typed must be found, any case. The rule every module's search box uses. |

Kinds that would be searched today (every produced kind of every bundled module): Budget's costs, Calendar's events,
Documents' documents, Goals' entries, Invoices' invoices, Maps' places, Polls' polls, Research's notes, links, photos and
answers, Project's (`schedule`) entries, Timesheets' time, To-do's tasks, Itinerary's (`travel`) trips and entries, Vault's
files, Whiteboard's boards. Documents and Whiteboard have no `"open": true`, so a result opens the module in its space
but not the object itself.

## Decisions

Thomas, 2026-12-22, answering the nine open questions the draft asked (the numbers are the old question numbers):

1. **Where search sits (old Q1):** a Search row in the Today card that opens a window, plus Ctrl+K (Cmd+K on a Mac). The
   column is 248 px, too narrow for a space name, a module name and a title side by side; the window works the same on a
   phone.
2. **Yours (old Q2):** yes. A first group named "Yours" holds the environment's own and the person's own objects (To-do's
   and the Calendar's environment entries, Maps' and Research's person ones), which are in no space.
3. **Search inside the text (old Q3):** yes, from the first build. Thomas chose this against the planner's lean of titles
   only. The first build searches body text through each kind's existing `summary.text` (`withText`) and shows a line of
   context for a text match. How kinds whose summary carries no text are handled is in "Body text" below.
4. **Grouped by space (old Q4):** yes, not one ranked list. A person thinks "it was in the Lisbon trip", and the space's
   colour makes groups easy to scan.
5. **Chat messages (old Q5):** later, if at all. Not in this plan's steps.
6. **Where was I (old Q6):** yes, as a later step. Before typing, the last five objects the person changed, across spaces.
7. **Owners and the admin (old Q7):** only the spaces they are in, the same set as Today. Nothing blocks step 1 now.
8. **Projects (old Q8):** yes. A first group "Projects" when a space's name matches, from the list the page already has (no
   server). The word comes from the template's word for spaces, plural (the word Home uses), else the space word's plural.
9. **Agents (old Q9):** not in this plan. This is the planner's lean; Thomas did not rule. The agent already searches one
   space at a time with `search_objects`.

## How it works

The shape these decisions give (the planner's design of Thomas's choices; where it makes a choice of its own it says so).

1. **One read on the server, through Today's walk.** A new route, `GET /api/search`, in a new mounted part
   `server/search.js` beside `server/today.js` and `server/space-dashboard.js`, handed the same helpers. It walks every
   produced kind (not only `today` kinds) in the same set of spaces Today reads, through the same checks. No module code
   runs and no module has to add anything.
2. **It looks at the summary, with its body text** (Decision 3). Title, subtitle, the kind's name, the category, the
   place's name, and `summary.text` where the kind has one. Never a stored field the summary does not carry, and never a
   hidden one: `refScope`'s `hide` is applied before the summary is made, so a word only in a hidden field can't be found
   (the rule the AI's search already keeps).
3. **The person's set of spaces is Today's** (Decision 7), plus their own things (Decision 2).
4. **A Search row in the Today card opens a search window** (Decision 1), the object picker's family.
5. **Groups, in this order** (Decisions 2, 4, 8): "Projects" (space names that match), "Yours", then the spaces, best
   first. Inside a group, the best matches first.
6. **A result opens the object in its space**, through `openRef`, as Today's rows do.

### Body text

The summary reads `text` only when asked (`withText`, `objectSummary` in `server/index.js`); it is cut to 8,000 characters
and control characters are turned to spaces. The search asks for it, once per kind that has it, as the AI hook does.

- **Searched:** every kind whose summary carries `text` (read as code only: a note's body, Goals' entries, Research's
  notes, and the like; the build lists the kinds in its report).
- **Not searched, title-only:** Documents. A document keeps its body in `parts` (`text`, `handover`) that the summary does
  not carry, so its words are not found. Whiteboard boards and Vault files have no body text either. The build does not
  read parts, so as to leave each module's data and its privacy rules alone.
- **Nothing misleading:** a title-only kind never shows a "match in the text" line. The "nothing found" and header words
  say "titles and text" only where text was searched; the window's help line says "Search looks at titles and at the
  words inside notes and entries. Documents are found by title." Thomas to confirm this wording and this edge (see "Not
  decided").
- **Cut at 8,000 characters:** a word beyond that in a long note is not found. The window does not claim more.

## The contract

### The server: `GET /api/search`

`server/search.js`, `mountSearch(app, deps)`, mounted in `server/index.js` beside `mountToday`, handed `makeWalk`'s
helpers and `visits`.

```
GET /api/search?q=<words>[&space=<id>]
```

- `q`: 2 to 100 characters after trimming and folding spaces. Matched by the same rule as `host.util.text.matchAll`
  (every word must be found, any case), with accents folded as the column's `findMatches` does. The server's copy is one
  small pure function in `server/search.js`, exported for the check; it is not a second rule. Every word must be found in
  the same object, in any of its fields or its text, not necessarily the same one.
- `space` (optional): only this space. Used by "More in <space>". The id `yours` (not a space id) means the "Yours" group.

Answers:

```
{ q, yours?: { rows: [row], more }, groups: [{ space: { id, name, icon, tone }, rows: [row], more }], cut }
row = { ref, title, subtitle?, kind, kindName, module: { id, name, icon }, when?, end?, allDay?, done?, open, on?, match? }
match = { where: 'text', snippet, at: [[start, end], ...] }   // only when no word is in the title or subtitle but the text has them
```

- `yours`: the person's own objects, at most 5 rows, drawn first. Read with `refScope` for `environment` and `person`, as the
  objects search reads them; it is one more walk beside the spaces, not a space.
- `match`: a line of context for a text match: the first place in `text` where a word is found, 60 characters before and
  after, cut at word boundaries, with ellipses, control characters already gone. Marked words are given as offsets so the
  page does not re-run the match. Absent when the title or subtitle matched (the title is shown marked instead).
- `groups`: at most 12 spaces, each with at most 5 rows (with `space`: one group, at most 50 rows). `more`: how many more
  matched there that the person may read. Never a count of anything they may not read.
- `on`: the row's object is on the person (a task assigned to them, their own entry), from the kind's `today.people`
  field where it has one and that field is not hidden; used only for order.
- `cut`: true when the walk stopped at the scan limit (below).
- A copy and its original are one row (the original; `onePerPair`). A library file appears only where the person may see
  it (the walk's file sight).

Refusals, as the Dashboard words them:

- 401: signed out, or the access key.
- 403: a guest, an agent, a set-up agent. ("Search is for people with an account.")
- 404: `space` given and the person may not enter it, one sentence with no name, the same answer whether the space exists
  or not.
- 400: `q` too short, too long or missing; a `space` that is not an id.

Order, inside a group:

1. Every word in the title as one phrase, then every word in the title, then every word in the title and subtitle, then
   words found in the text (a text match never outranks a title match).
2. Then not done before done.
3. Then `on` the person first.
4. Then by date: the nearest `when` to today first; undated last.
5. Then title.

Order of the groups: the group with the best first row first; ties by when the person was last in that space (`visited`,
latest first, "where was I"), then by name.

Cost, with JSON in `DATA_DIR` and no index:

- The walk's kept rows (`keptRows`) are already in memory and kept until a module writes in that space, so a search is a
  pass over summaries held in memory, matched as plain text. No index, no new file. Body text changes the sum, because a
  summary with text is up to 8,000 characters, not a short title. The planner's sum: 30 spaces with 1,000 objects each is
  30,000 summaries; if a third carry text averaging 1,500 characters, that is about 15 MB of text held, and a search
  scans it in tens to low hundreds of milliseconds (an estimate, not measured). Worse cases (many long notes) are
  several times that.
- The kept rows must hold the text. Today and the Dashboard do not need it, so the memo grows for every reader if text is
  kept in the same rows. The build keeps text rows under a separate memo key (`walk-text:`), built the first time a person
  searches and dropped on the same writes as the rest, so Today's memory use does not change. If the first search in a
  space is slow, that is where it lands; the page shows "Searching..." and the later ones are fast.
- Vault files are not kept (their sight is per person) and are read each search. The scan limit holds them in.
- Scan limit: at most 50,000 rows looked at in one request (the walk's `SCAN_MAX`). Past it the read stops and says
  `cut: true`.
- The page waits 250 ms after the last key, cancels the request it no longer needs, and asks nothing under 2 characters.
  No new rate limiter: a person has one request in flight at a time.
- The `keptRows` memo key moves from `today:` to a name that says it serves every kind (`walk:`); no other change to it.

The check, `tools/check-search.mjs`, with its line in `package.json`:

- A member finds an object by a word in its title and by one in its subtitle; two words must both be there.
- A word only in a kind's `summary.text` finds it, with a `match` snippet around the word; a word only in a title gives no
  `match`. A word past the 8,000th character is not found. A kind with no `summary.text` (Documents' body) is found by its
  title only.
- A word only in a field the person's role may not read, or one that is hidden (`hide`), finds nothing, in the title,
  subtitle or text; the snippet never carries a hidden field's words. A module the person's role may not read gives no text.
- "Yours": a person's own and environment objects appear in `yours`, only for that person; another person's own objects
  never do.
- A space the person is not in, or is in but may not enter (closed), gives no group, no row and no count, even when every
  word matches. With `space` it is 404 with the same words as a space that does not exist.
- A module off in a space, or one the person's role may not read there, gives nothing.
- A word only in a hidden field (a guarded field for that person) finds nothing.
- A copy and its original are one row.
- A guest is 403, an agent is 403, signed out is 401; `q` of 1 character is 400.
- Order: a title match comes before a subtitle match; done after not done; groups by best row then `visited`.
- `more` counts only readable matches; `cut` appears past the scan limit (with the limit lowered for the check).

### The page: the Search row and the search window

**In the Today card** (your places, `public/space-nav.js` and `public/left-column.js`):

- A row **Search** with a magnifier, first in the card above Today (or last; the drawing decides). It is
  a button, not a field: a press opens the window. The column stays narrow (248 px) and results need more width than it
  has.
- Folded (56 px): the magnifier alone, `data-tip="Search"`.
- On a phone: the same row in the drawer's Today card; the window is a full-height sheet, as the object picker's is.
- Ctrl+K (Cmd+K on a Mac) opens it from any page that draws the column, unless focus is in a module's frame or the
  person has set Ctrl+K as one of their call keys (`public/hotkeys.js`; theirs wins).

**The window** (the `.sdk-dialog-pick` family; the shared listbox moved out of `public/object-pick.js` so both use it):

- Title "Search", a search field (`.sdk-search`) with focus in it, placeholder "Search your <spaces>" in the
  environment's word ("Search your projects").
- Results grouped, in this order: **Projects** (the environment's word, plural; a space whose name matches, filtered from
  the list the page already has, no request; a press opens that space's overview), **Yours**, then the spaces. A space's
  header is its mark (`.sdk-space-mark`, its tone) and its name. Each row is
  the shared `.sdk-row`: the kind's icon, the title with the matched words marked, and one quiet line: the kind's name, the
  module's shown name, and the date or "Done" when it has one ("Task · To-do · Due 3 Jan"). A done object's title is muted.
  A text match adds one more quiet line under it: the `match` snippet with the matched words marked, one line, cut with
  an ellipsis, never wrapping to a third line. Text is set as text, never as markup.
- After a group's rows: **More in <space>** when `more` is above 0. It narrows the window to that space (a chip
  "In <space> ×" next to the field; × or Backspace in an empty field widens it again).
- A press or Enter opens the object through `openRef` (in its space, the module on the object). Ctrl or Cmd with a press
  opens it in a new tab. The window closes.
- Keyboard: the combobox-with-listbox pattern the object picker has. Down and Up move through every row across groups,
  Enter opens, Escape closes and puts focus back on the Search row. Groups are `role="group"` named by the space.
- A polite live region says the count once results settle: "12 found in 3 projects". Nothing per key.

**The words a person reads** (plain, the environment's words through `word()`):

- Before typing: "Type at least 2 letters. Search looks at titles and at the words inside notes and entries in your
  <spaces>. Documents are found by title." (Wording to confirm; see "Not decided".) Later, the last five changed objects
  fill this state (the "where was I" step).
- Searching: "Searching..."
- Nothing found: "Nothing found for "<words>"."
- `cut`: "Some <spaces> were not searched. Pick one to search all of it." (the same narrowing as More in).
- Refused or failed: "Couldn't search. Try again."
- An object is called by its kind's name ("Task", "Note") or the environment's word for object, never by another word.

**Live behaviour:** results are what was true when the search ran. They are not kept up to date while the window is
open; typing again or reopening reads again. An object deleted in between opens to the module's own "that <object> is no
longer there".

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Reading objects across spaces with every privacy rule | `makeWalk` (`server/today-walk.js`), `readableSpacesOf`, `refScope`, `copySight`, `onePerPair` | (1) use it, with `kinds: () => true` | Today and the Dashboard already prove the rules; a third read with its own rules is how a space leaks |
| Keeping the rows cheap | `keptRows` and `moduleData.memo` | (1) use it; rename its memo key only | No index needed |
| The summary and what is hidden | `objectSummary`, the manifests' `summary`, `hide` | (1) use it | No module adds anything |
| The route | `GET /api/objects/search?scope=spaces` | Not reused: it needs `from` (a module), reads only that module's consumable kinds, matches one phrase and sorts newest first. Changing it for a page would change what every module's picker gets | A new route in its own part, as Today and the Dashboard are |
| The matching rule | `host.util.text.matchAll` (page), `findMatches` (column) | (1) the same rule on the server, one pure copy for the check | Search behaves as every module's search box does |
| "Where was I" | `visits` (`visited`) | (1) use it for the group order | Already the column's order |
| The window | `pickObjects` and `.sdk-dialog-pick` | (2) extend core once: move the listbox (rows, keyboard, status line) out of `object-pick.js` into a shared piece that both the picker and search draw, with groups added | Two windows, one listbox; a fix lands once |
| The field, the rows, the space mark | `.sdk-search`, `.sdk-row`, `.sdk-space-mark` | (1) use them | Nothing new to draw |
| Opening an object | `openRef`, `tileRefTarget` | (1) use it | The same deep link as Today and the Dashboard |
| The shortcut | `public/hotkeys.js` | (1) read it, so a person's own keys win | No second key store |
| The objects body text | `summary.text` and `withText` | (1) use it, from the first build (Decision 3); a separate memo so Today's memory does not grow | Already read, redacted and cut for the AI hook; no second reader |
| "Yours" | `refScope` with `environment` and `person`, as the objects search reads them | (1) use it | The same scopes To-do and the Calendar already use |
| "Projects" group | The list of spaces the page already has (`findMatches` in the column) | (1) use it, no server | Nothing new to ask or draw |
| Showing the object, not just the module | `"open": true` and `host.onOpen` | (1) per module: Documents and Whiteboard add it in their own lane | A module flag, not core |

## Left to build, in order

The kind of build is Thomas's to name. Each step is built and checked on its own.

Body text and "Yours" move into the first build, which makes the read larger: step 1 grows from M to L. Step 2 grows a
little (the Projects group, the "Yours" group, the snippet line) but stays M.

1. **The read** (server-development, size L, Opus: a read across spaces, with body text and privacy). `server/search.js`
   and `GET /api/search` as in "The contract" (titles, subtitles, body text through `withText` under its own memo, the
   `match` snippet, `yours`), the memo key rename, `tools/check-search.mjs` and its `package.json` line, the route in
   `check-route-table`. A list in the report of which kinds carry text and which are title-only. No page changes.
2. **The window and the Search row** (experience-design, size M, Sonnet). The shared listbox out of `object-pick.js`
   (the picker unchanged to a person), the search window with Projects, Yours and space groups, the snippet line, More
   in, the words and the live region; the Search
   row in the Today card, folded and in the phone drawer; Ctrl+K. The Design System entry (the window with groups, a text
   match, empty,
   searching, nothing found, light and dark, desktop and phone) and `documentation/designsystem/` in the same pull request.
   `check-left-column` and `check-nav` follow.
3. **Measure on a real data folder** (server-development or the project manager, size S): the first and the later search
   on a copy of a real `DATA_DIR`, time and memory, written in the pull request. If the first search is too slow, the
   fix is decided then (see "Not decided").
4. **Open the object in Documents and Whiteboard** (each module's agent, size S, Sonnet, module lane with a patch
   bump), only if Thomas wants it: `"open": true` on `document` and `board`, and `host.onOpen` showing that document or
   board.
5. **Later: where was I** (Decision 6; experience-design with a small server read of the last five changed objects,
   size S to M, its own plan section when it is built).
6. **Later, if at all:** Chat messages (Decision 5).

Build order: 1, then 2 (2 needs the route), then 3. Step 4 any time after 2. Nothing blocks step 1 or step 2 now.

## Verify

- Step 1: checked by a tool (`tools/check-search.mjs`, the cases in "The contract"), and `check-today` and `check-space-dashboard`
  still green, since the walk's memo key moves.
- Step 2: seen live in headless Chromium on a throwaway `DATA_DIR` with two people in different spaces and one space only
  one of them is in, at 1920, 1280 and 390 px, light and dark: the row opens the window; Ctrl+K opens it and Escape puts
  focus back; groups and rows read in the right order; More in narrows and × widens; a press opens the object in its
  space with the module on it (To-do, Goals); the other person's space never appears; nothing found and too short say
  their words; a screen reader's names checked by reading the accessibility tree.
- Step 3: measured, not estimated: time of the first and a later search, and memory held, on a copy of a real data
  folder, said with its size (spaces, objects, text held).
- Step 4: live, a Documents and a Whiteboard result open that document and that board.
- Not checkable here: nothing in search needs a call, so no LiveKit is needed. How fast it feels with thirty real spaces
  full of objects can only be measured on a real data folder; the estimate above is a sum, not a measurement.

## Risks body text adds

- **Privacy:** text is where a hidden or guarded word is most likely to hide. The only defence is that the summary is made
  after `hide` and the role's module read, so the check must cover a hidden field and a role that may not read the module
  with text in the field. A snippet makes a leak visible where a title match only shows a title.
- **Cost:** text is held in memory and scanned on every search; see "Cost". The estimate is a sum, not a measurement.
- **Uneven coverage:** Documents are found by title only while notes are found by text, which a person may not expect.
  The window says so; Thomas may want Documents' parts read later (a module change, and its own privacy check).
- **Cut text:** words past 8,000 characters in one object are not found.
- **Noise:** common words match long notes. Title matches rank first, and a text match never outranks one.
- **Snippet safety:** text is untrusted; it is set as text and marked by offsets, never as markup.

## Not decided

None of these blocks step 1 or step 2; each has the planner's lean.

- **Documents and body text.** The first build searches Documents by title only, as above. Lean: accept that for now;
  have Documents' agent make its text available to the summary later if people miss it.
- **The help wording** that says Documents are found by title.
- **If the first search is slow on real data:** (a) accept it and show "Searching...", (b) build the text memo for a
  person's spaces when the Search row is first drawn, (c) build a small index. Lean: (a), decided by step 3's numbers.
- **Agents** (Decision 9) are the planner's lean; Thomas did not rule.

## Answered questions (kept for the record)

The draft's nine questions. The answers are Decisions 1 to 9.

