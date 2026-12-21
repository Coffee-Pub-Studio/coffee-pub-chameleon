# Global Search Plan

**Audience:** Thomas decides where search sits, what it looks at and how results are ordered (Decisions, once made).
server-development builds the read (`server/`, its check; larger model, because it is a read across spaces and privacy is
the hard part). experience-design builds the Search row in the Today card, the search window and its Design System entry.
Module agents add the `open` flag to Documents and Whiteboard if Thomas wants their results to open the object itself.

**Status:** a draft for Thomas, 2026-12-21. Nothing decided, nothing built. The request, Thomas, 2026-12-21: "we should
have a search in the today section (our global section) that searches across spaces." It came while he parked the
project-name Find in the left column ("I do not think the find is useful as scrolling is faster and I do not expect it
would be needed until you are past 30 or so spaces. Maybe, not a build now."). This is a different thing: Find filters
the list of projects by name; this searches what is inside them. Drafted by product-planner, read as code only against
`main`; nothing was looked at live.

## The idea, in one sentence

From the Today card (your places: Today, Calendar, To-do, All projects), a person types a few words and finds the objects
that match in every space they may enter (tasks, entries, events, notes, documents, boards, places, files), grouped by
space, and one press takes them straight to the object.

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

None yet. The proposals below are the planner's; they become decisions only when Thomas makes them.

## What the planner proposes

These are suggestions for Thomas to accept or change. Each open question at the end says which.

1. **One read on the server, through Today's walk.** A new route, `GET /api/search`, in a new mounted part
   `server/search.js` beside `server/today.js` and `server/space-dashboard.js`, handed the same helpers. It walks every
   produced kind (not only `today` kinds) in the same set of spaces Today reads, through the same checks. No module code
   runs and no module has to add anything.
2. **It looks at the summary only, in the first build.** Title, subtitle, the kind's name, the category and the place's
   name. Never a stored field the summary does not carry, and never a hidden one: `refScope`'s `hide` is applied before the
   summary is made, so a word only in a hidden field can't be found (the rule the AI's search already keeps).
3. **The person's set of spaces is Today's.** A space they are in and may enter. Owners and the admin get the spaces they
   are in, not every space they could open, as Today does.
4. **A Search row in the Today card opens a search window**, with Ctrl+K (Cmd+K on a Mac) from anywhere the column is
   drawn. The window is the object picker's family, grouped by space.
5. **Grouped by space, best groups first.** Inside a group, the best matches first.
6. **A result opens the object in its space**, through `openRef`, as Today's rows do.

## The contract

### The server: `GET /api/search`

`server/search.js`, `mountSearch(app, deps)`, mounted in `server/index.js` beside `mountToday`, handed `makeWalk`'s
helpers and `visits`.

```
GET /api/search?q=<words>[&space=<id>]
```

- `q`: 2 to 100 characters after trimming and folding spaces. Matched by the same rule as `host.util.text.matchAll`
  (every word must be found, any case), with accents folded as the column's `findMatches` does. The server's copy is one
  small pure function in `server/search.js`, exported for the check; it is not a second rule.
- `space` (optional): only this space. Used by "More in <space>".

Answers:

```
{ q, groups: [{ space: { id, name, icon, tone }, rows: [row], more }], cut }
row = { ref, title, subtitle?, kind, kindName, module: { id, name, icon }, when?, end?, allDay?, done?, open, on? }
```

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

1. Every word in the title as one phrase, then every word in the title, then the rest.
2. Then not done before done.
3. Then `on` the person first.
4. Then by date: the nearest `when` to today first; undated last.
5. Then title.

Order of the groups: the group with the best first row first; ties by when the person was last in that space (`visited`,
latest first, "where was I"), then by name.

Cost, with JSON in `DATA_DIR` and no index:

- The walk's kept rows (`keptRows`) are already in memory and kept until a module writes in that space, so a search is a
  pass over summaries held in memory, matched as plain text. No index, no new file. The planner's sum: 30 spaces with
  1,000 objects each is 30,000 short strings, a few milliseconds to tens of milliseconds a search (an estimate, not
  measured).
- Vault files are not kept (their sight is per person) and are read each search. The scan limit holds them in.
- Scan limit: at most 50,000 rows looked at in one request (the walk's `SCAN_MAX`). Past it the read stops and says
  `cut: true`.
- The page waits 250 ms after the last key, cancels the request it no longer needs, and asks nothing under 2 characters.
  No new rate limiter: a person has one request in flight at a time.
- The `keptRows` memo key moves from `today:` to a name that says it serves every kind (`walk:`); no other change to it.

The check, `tools/check-search.mjs`, with its line in `package.json`:

- A member finds an object by a word in its title and by one in its subtitle; two words must both be there.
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

- A row **Search** with a magnifier, first in the card above Today (or last; the drawing decides, open question 1). It is
  a button, not a field: a press opens the window. The column stays narrow (248 px) and results need more width than it
  has.
- Folded (56 px): the magnifier alone, `data-tip="Search"`.
- On a phone: the same row in the drawer's Today card; the window is a full-height sheet, as the object picker's is.
- Ctrl+K (Cmd+K on a Mac) opens it from any page that draws the column, unless focus is in a module's frame or the
  person has set Ctrl+K as one of their call keys (`public/hotkeys.js`; theirs wins).

**The window** (the `.sdk-dialog-pick` family; the shared listbox moved out of `public/object-pick.js` so both use it):

- Title "Search", a search field (`.sdk-search`) with focus in it, placeholder "Search your <spaces>" in the
  environment's word ("Search your projects").
- Results grouped by space. A group's header is the space's mark (`.sdk-space-mark`, its tone) and its name. Each row is
  the shared `.sdk-row`: the kind's icon, the title with the matched words marked, and one quiet line: the kind's name, the
  module's shown name, and the date or "Done" when it has one ("Task · To-do · Due 3 Jan"). A done object's title is muted.
- After a group's rows: **More in <space>** when `more` is above 0. It narrows the window to that space (a chip
  "In <space> ×" next to the field; × or Backspace in an empty field widens it again).
- A press or Enter opens the object through `openRef` (in its space, the module on the object). Ctrl or Cmd with a press
  opens it in a new tab. The window closes.
- Keyboard: the combobox-with-listbox pattern the object picker has. Down and Up move through every row across groups,
  Enter opens, Escape closes and puts focus back on the Search row. Groups are `role="group"` named by the space.
- A polite live region says the count once results settle: "12 found in 3 projects". Nothing per key.

**The words a person reads** (plain, the environment's words through `word()`):

- Before typing: "Type at least 2 letters. Search looks at the titles of what is in your <spaces>."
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
| The objects body text | `summary.text` and `withText` | Not in the first build (open question 3) | Kept for the AI hook today |
| Showing the object, not just the module | `"open": true` and `host.onOpen` | (1) per module: Documents and Whiteboard add it in their own lane | A module flag, not core |

## Left to build, in order

The kind of build is Thomas's to name. Each step is built and checked on its own.

1. **The read** (server-development, size M, Opus: a read across spaces). `server/search.js` and `GET /api/search` as in
   "The contract", the memo key rename, `tools/check-search.mjs` and its `package.json` line, the route in `check-route-table`. No page changes.
2. **The window and the Search row** (experience-design, size M, Sonnet). The shared listbox out of `object-pick.js`
   (the picker unchanged to a person), the search window with groups, More in, the words and the live region; the Search
   row in the Today card, folded and in the phone drawer; Ctrl+K. The Design System entry (the window with groups, empty,
   searching, nothing found, light and dark, desktop and phone) and `documentation/designsystem/` in the same pull request.
   `check-left-column` and `check-nav` follow.
3. **Open the object in Documents and Whiteboard** (each module's agent, size S, Sonnet, module lane with a patch
   bump), only if Thomas wants it: `"open": true` on `document` and `board`, and `host.onOpen` showing that document or
   board.
4. **Later, each only if Thomas says yes** (open questions 2, 3, 5, 6): the environment's own and the person's own
   objects; body text; Chat messages; recent work in the empty window.

## Verify

- Step 1: checked by a tool (`tools/check-search.mjs`, the cases in "The contract"), and `check-today` and `check-space-dashboard`
  still green, since the walk's memo key moves.
- Step 2: seen live in headless Chromium on a throwaway `DATA_DIR` with two people in different spaces and one space only
  one of them is in, at 1920, 1280 and 390 px, light and dark: the row opens the window; Ctrl+K opens it and Escape puts
  focus back; groups and rows read in the right order; More in narrows and × widens; a press opens the object in its
  space with the module on it (To-do, Goals); the other person's space never appears; nothing found and too short say
  their words; a screen reader's names checked by reading the accessibility tree.
- Step 3: live, a Documents and a Whiteboard result open that document and that board.
- Not checkable here: nothing in search needs a call, so no LiveKit is needed. How fast it feels with thirty real spaces
  full of objects can only be measured on a real data folder; the estimate above is a sum, not a measurement.

## Open questions

Each has the planner's lean. Questions 1 and 4 block step 2; question 7 blocks step 1. The rest can wait.

1. **Where does search sit?** (a) A Search row in the Today card that opens a window, plus Ctrl+K. (b) A field always
   showing in the Today card, results dropping over the column. (c) A Search page of its own. Lean: (a). The column is
   248 px, too narrow for a space name, a module name and a title side by side; a window works the same on a phone; and the
   row is one line, so the Today card stays short.
2. **The environment's own and the person's own objects?** To-do's and the Calendar's environment entries, Maps' and
   Research's own (person) ones are not in any space. Lean: yes, as a first group named "Yours", since To-do and the
   Calendar sit in the same Today card. A small addition to step 1 (`refScope` with `environment` and `person`, as the
   objects search reads them).
3. **Search inside the text (a note's body, a document's words)?** Lean: not in the first build. Titles find most
   things; body text is larger, Documents keep it in parts the summary does not carry, and a match needs a line of
   context to make sense. Later, through each kind's existing `summary.text`, as its own step.
4. **Grouped by space, or one ranked list?** Lean: by space. A person thinks "it was in the Lisbon trip", and the space's
   colour makes the groups easy to scan. A flat list mixes spaces with the same words in their titles.
5. **Chat messages?** Lean: later, as its own step, if at all. Messages are not objects, and private messages, kept
   messages and AI answers each have their own rules for who sees them (`chatHistory.list`'s viewer).
6. **Recent work in the empty window ("where was I")?** Before typing, the last five objects the person changed, across
   spaces. Lean: yes, as a later step. The window then helps even with nothing typed.
7. **Owners and the admin: only the spaces they are in?** Lean: yes, the same set as Today. Searching every space they
   could open would mix in spaces they do not work in, and Today already decided this set.
8. **Project names in the results?** A first group "Projects" when a space's name matches, from the list the page has
   (no server). Lean: yes; it costs nothing and is not the parked Find, which filters the column.
9. **Agents?** A search across an agent's spaces in the MCP tools. Lean: not in this plan; the agent already searches
   one space at a time with `search_objects`.
