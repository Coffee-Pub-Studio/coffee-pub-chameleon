# Today Plan

**Audience:** Thomas, who decides what a person lands on and what it shows. Then server-development (the read, the manifest block, the visits record, the checks), experience-design (the Today section on Home, the space rows) and the module agents (one manifest line each, filed as issues). The onboarding planner reads the last section.

**Status:** Decided by Thomas, 2026-12-16, on the planner's leans: he took the lean on all six open questions (relayed by the project manager; his answer was "Build phase 1"). Phase 1 is approved to build. Thomas has not named a build kind, so it is a try build, the default. Phases 1, 2 and 3 are built and on `main`, and the module part of phase 4 (the `today` block on Itinerary, Project and Goals); see Progress below. Phase 5 (**Brief me** and `read_today`) is built and on `main` (#1792). Home's Coming up, Due soon and Need your vote tiles are gone (#1828), and Today's read now shares its walk with Search and the Dashboard ([architecture-walk](../architecture/architecture-walk.md)); content-manager, 2026-12-23, read as code (`public/today.js`, `server/today-walk.js`). Nothing in phase 4's retiring of the tiles is left. Drafted the same day by product-planner. Read against `main` at `bc7c27d0`. Home and one space were looked at live on a throwaway server with three demo spaces, at 1280 and 390 px wide (no LiveKit, so no call). The other products named under "What good products do" are from the planner's own knowledge; nothing was looked up in this session.

**Progress, 2026-12-16** (read as code on `main` at `0f1a78af`; the checks were not run for this note). Phase 1a, the read, is built (#1766, part of #1763): the `today` block (`cleanToday` in `server/modules.js`), `GET /api/today` with `{ day, next, needs, on, start }` (`server/today.js`, a mounted part), the nine rules as pure code (`server/today-rules.js`), and the block on Calendar (1.24.66, `on`), To-do (1.15.44, `due`) and Polls (1.15.43, `answer`); `tools/check-today.mjs`. Phase 1b, the page, is built (#1768, part of #1763): `public/today.js`, `#today` and `#today-start` in `public/space.html`, `tools/check-today-page.mjs`. Documented in [api-today](../api/api-today.md) and [userguide-spaces](../userguides/userguide-spaces.md), "Today". Where the code differs from this plan:

- **No five-minute refresh.** The page reads when Home comes into view, when the browser tab is visible again and on the bell's `notification` event. It has no timer. "Fresh" under The page still says every five minutes.
- **The answer is only `{ day, next, needs, on, start }`.** `since`, `changed`, `notices` and `spaces` are phase 2 and 3 and are not in it.
- **Rules 5, 6 and 8 never match yet.** `pickNext` has them (`ask`, `catch-up`, `back`), but the route passes it no asks, no `changed` and no `back`, since the visits record and the owner's ask rows are not built. In practice rules 1 to 4 and 7 can match, and 9 gives `start`.
- **The next step's sentence for a thing with no day** and its button words are the page's: **Open** for an object, **Enter** for a space.
- **No start-slot guide.** `#today-start` holds only the plain line (no spaces, or nothing to do).
- **`POST /api/today/seen` and `DATA_DIR/visits.json`** were not built then; they are now (below).

**Progress, 2026-12-17** (read as code on `main` at `cda0c715`; the checks were not run for this note). Built since:

- **Phase 2, what changed** (server #1783, page #1785): `server/visits.js` and `DATA_DIR/visits.json`; `POST /api/today/seen`; `since`, `changed` and `notices` in the answer; rules 6 (`catch-up`) and 8 (`back`) fed; `ChatHistory.countSince`; the bell's list shared as `bellList`. The visits file is left out of an owner's copy and dropped with the person and with the space. The page draws the "New since <day>" group and sends its marks when Home is left for a space or the page is closed (not on a tab switch); the notices are not drawn again.
- **Phase 3, where things stand** (server #1784, page #1787): `spaces` in the answer (phases, facts, faces, needs, changed, visited) and owner and admin `ask` rows in `needs`, with rule 5 fed. Home's big space cards are short rows: a `.sdk-row`, the shared `journeyBands` in `public/journey-layout.js` and the thin track look `.sdk-journey[data-thin]`. The member tiles with online dots, call marks and off-stream badges are gone from Home, the description shows only for a space the person may ask to enter, the fact chips and faces are hidden on a phone, and the rows are names alone when Today cannot load. An ask row opens the bell's link.
- **Phase 4, the module part**: the `today` block on Itinerary 0.16.55 (`on`), Project 0.1.61 and Goals 0.1.16 (`due` with `people: "owners"`).

Documented in [api-today](../api/api-today.md), [userguide-spaces](../userguides/userguide-spaces.md) and [design-theme](../designsystem/design-theme.md), "Home's space rows". Where the code differs from this plan, or is short of it:

- **Asks are owner and admin only.** Rule 5 above (under The contract) says "an owner, a moderator or the admin", and counts an agent's delete ask. The code builds only requests to enter a space, for an owner of that space and the admin. An agent's delete ask is not an ask row.
- **Faces and call counts refresh when Today re-reads**, not on Home's 5 second poll of who is online.
- **`hereCount`, `isHere` and `offStream`** in `public/primary-nav.js` have no page user now (#1786).
- **Goals' steps have no owners** (#1781), so they give no rows; the Goals line in the per-module table ("progress through the phases") is not built.
- **The Calendar copy of a done object still shows** on Today (#1780).
- **Phase 5**: **Brief me** and `read_today`, built in #1792 (`POST /api/today/brief`, prompt `brief@1`, `GET /api/agent/today`).
- **Not built, waiting for Thomas:** phase 4's retiring of the Due soon and Need your vote tiles (they are still on Home). The Lobby section ("Direction, 2026-12-17") is a direction, not a decision, and nothing has been built from it.

**See also, 2026-12-18:** [plan-home-vision](plan-home-vision.md), a vision for Home's future state that Thomas asked to see before any tile is retired. Not decided; nothing here is changed by it.

**See also, 2026-12-28:** [plan-lobby-retire](plan-lobby-retire.md), the separate plan for the Lobby that the Direction below asks for. Thomas decided it that day: the old Lobby is shown as a normal space, then deleted. He also said: "We will be sticking with 'Today' as the place they land."

**See also, 2026-12-28:** [plan-guest-today](plan-guest-today.md). Thomas decided that guests get a Today too, which replaces "Guests: no change" under The page. Not built.

Thomas, 2026-12-16: "Right now we dump our user into a bunch of spaces. Ideally, we would dump them someplace that lets them think through what they need to do today, know what's important, tell them the thing that they need to know, show them the data that they need to see, and guide them into the space they need to be in to get work done. Our lobby is not that place. [...] It's time this product grows up and stops being just a bunch of tools in a toolbox."

## Direction, 2026-12-17

Thomas gave this by voice on 2026-12-17 (relayed by the project manager) and asked for it to be added to the plan. He is still thinking it through. It is a direction, not a decision: nothing under Decisions changes, and nothing is built from it until he decides the questions below.

- **Home is where a person lands after signing in.** It answers three questions: what has changed since I was last here, what do I need to do, and what do I need to know to decide well.
- **The spaces take a smaller share of Home.** Today the space cards take most of the room. Thomas said yes to this.
- **The Lobby is not where a person lands.** The Lobby, the place that holds everybody, becomes a place a person chooses to enter. Thomas said yes to this.
- **It serves the outside person too.** A client's Home would show only their own spaces and their own updates. That role is a core piece not yet decided (issue #1763's comment, and the go-to-market notes).

**What it touches.**

- **Phase 2 (What changed)** is the direct answer to "what has changed since I was last here": the visits record, `changed`, `notices` and the New group. The direction raises its weight; it does not change its contract.
- **Phase 3 (Where things stand)** is where the spaces get smaller: the short space rows in place of the cards, and how the room on Home is split between Today and the spaces.
- **The Lobby** is a separate question and likely needs its own plan. It reverses [plan-home-lobby](plan-home-lobby.md) decision 1 ("the Lobby goes away as a dedicated space; Home becomes the Lobby") and touches decision 6 (the Lobby's record is Home's hidden backing, and Home's chat is the Lobby's chat). Nothing in this plan builds it.

**Open questions it raises.** None blocks phase 2. The Lobby ones block any Lobby work.

1. **What Home shows when nothing has changed and nothing needs the person.** Today's empty line ("Nothing needs you today.") and the next thing on, or more room for the spaces, or something else.
2. **Where the Lobby is entered from.** A row or button on Home, the top bar, the phone's tabs, or the space list. And whether it comes back as a space card, which the 2026-10-14 work removed.
3. **What happens to Home's chat.** Home's chat is the Lobby's chat today (plan-home-lobby decision 6). If the Lobby is its own place, does Home keep a chat column, or does that chat move into the Lobby with it.
4. **How phone and narrow layouts split the room.** Home's phone tabs are Chat, the `home` word and Modules (plan-home-lobby decision 9). Which of Today, the spaces and the Lobby gets a tab, and what Home opens on.
5. **How this meets the outside person.** Whether a client lands on the same Home with fewer rows, or a narrower one (no Who's around, no Lobby, no Modules column), and whether that waits for the role to be decided.

## Decisions

Thomas, 2026-12-16, taking the planner's lean on each of the six questions asked (rows 1, 2 and 4 to 7). Rows 3 and 8 were not asked: they are still the planner's leans, taken as small choices, and Thomas may reverse them.

| # | Choice | Decided | Why |
|---|---|---|---|
| 1 | Where Today lives | **It becomes the middle of Home.** Chat stays on the left. | One place to land, not two. Home keeps its name and its word (Trips, Campaigns). |
| 2 | What a module gives | **A `today` block on a kind, in the manifest. The server reads the stored objects.** No module code runs. | Works for a space nobody has opened today. Works for an uploaded module. Core names no module. |
| 3 | The next step | **Rules, in a fixed order, first match wins.** No AI. (Planner's lean, not asked.) | The same answer every time, and it can be checked by a tool. |
| 4 | The space cards | **They become short rows that say where each space stands.** | The big portraits say nothing about the work. This is the rollup asked for on 2026-10-02. |
| 5 | The tiles | **Keep Coming up. Retire Due soon and Need your vote once Today shows the same rows.** The retirement itself is decided after Thomas has tried phase 1. | Two lists of the same things is the toolbox feel. |
| 6 | A task with no person on it | **It needs everyone who can write in that module there.** | To-do has no assignee today. Hiding shared tasks would hide the work. |
| 7 | One space only | **Still land on Today.** | The space says what the group is doing. Today says what needs you. |
| 8 | AI | **Optional and later.** The page never waits for it. (Planner's lean, not asked.) | A page that needs AI is empty on a server with none set up. |

## What a person needs on arrival, in order

1. **The next step.** One sentence and one button, into the right space with the right object open.
2. **What needs me.** Overdue, due today, a vote to cast, an ask to answer. Mine only.
3. **What is on today.** Events and sessions, with times. The call that is running now.
4. **What changed since I was last here.** New messages, what people added or changed, unread notices. Counts, not a feed.
5. **Who is around.** As Home shows it now.
6. **Where things stand.** One row per space: its phase, its countdown, one or two numbers, and how much needs me there.

**Left out, on purpose.** Other people's work. Charts. A feed of every change. Done things. Anything more than today (Coming up holds the week). Settings and module launchers. A layout to customise. Greetings and tips. AI text. Any count from a space the person cannot enter.

## What good products do

Todoist's Today and Things' Today show overdue first, then today, then stop. Linear's inbox and Slack's Activity show only what involves you. Basecamp's "Hey!" shows what changed, as unread lines. Asana's My Tasks and Notion's Home add upcoming events and a short list of your own work. Sunsama asks you to pick a few things for the day. All of them leave out team-wide data, charts and configuration. None of them shows a grid of tools.

## What it is today

- **Home** is `#join` in `public/space.html`, drawn by `public/space.js`: Chat on the left, Who's around and the space cards in the middle, the Modules column (`#dashboard`) on the right ([plan-home-lobby](plan-home-lobby.md)). Signing in lands there.
- **The space cards** show a name, a description, big portraits of the members and **Enter**. Nothing on a card says what is happening in the space. Three cards fill a 1280 px screen.
- **The tiles** (`public/dashboard.js`, `GET /api/modules/widgets`, `surfaces.widget`): Coming up, Due soon, Need your vote. Each is a module's own page, each reads across spaces by itself (`GET /api/modules/:id/spaces-data`), each draws its own list ([plan-dashboard](plan-dashboard.md)).
- **Inside a space** the status strip already tells the story: "Phase 3 of 5, Pre-Trip", "Trip in 3 days", "€4,092.30 of €6,500.00". None of that reaches Home.
- **Seen live:** `GET /api/spaces/:id/facts` and `/attention` were empty for a space until someone opened its modules there. Both stores hold what a module's page last reported, so Home cannot rely on them alone.
- **On a phone** Home is Who's around, then the cards, one per screen. The tiles are far below.
- **Nothing records when a person was last here.** Chat's unread count lives in the page, not on the server.
- **Guests** have no Home. **Agents** do not use the pages.

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Reading objects across spaces | `refs.produces[].summary` and `dated` in every manifest; `refScope()`, `objectRows()`, `objectSummary()`, `readableSpacesOf()` in `server/index.js` (the read behind `GET /api/objects/search?scope=spaces` and the calendar feed) | 1, use it | Already checks entry, the module being on, the read permission, hidden fields and Vault sight. |
| A kind opting in | `feed: true`, `marker: true` beside `dated` (`cleanRefs`, `server/modules.js`) | 2, extend core once | One new block, `today`, cleaned the same way. Any module gains. |
| Who can enter | `closedTo()`, `closedToWho()`, `spaceAccess.mayEnter()` | 1, use it | A closed space is never read, so it is never counted. |
| A cheap repeat read | `moduleData.memo()` and `stampOf()` (the phase count uses them) | 1, use it | The space's rows are kept until that module's data is written. |
| Pairs | `markPair()`, `copySight()` (a dated object and its Calendar twin are offered once) | 1, use it | Stops an Itinerary flight showing twice. |
| When something changed | every stored value has `updatedAt` and `by` (`server/module-data.js`) | 1, use it | "Mia added 3 places" needs no new log. |
| Notices | `moduleHooks.list()`, `GET /api/notifications`, `sourceOf()`, the `notification` event | 1, use it | Today lists the unread ones. The bell stays the history. |
| Owner asks | `asks` in `GET /api/notifications`, access requests, set-up asks, `bellState()` | 1, use it | Today shows them as rows. No new store. |
| Phases, pace, countdown | `phaseStatesOf()`, `GET /api/spaces/:id/phases`; `chipWords()`, `countdown()`, `paceOf()`, `phaseTrack()` in `public/phases.js` | 1, use it | The space row says what the strip says, from the same code. |
| Headline numbers | the facts store (`server/facts.js`, `host.facts.set`) | 1, use it, and say it can be stale | A fact is as fresh as the module's last visit. The row shows its age when old. |
| Needs action, per person | the attention store (`server/attention.js`, `host.attention.set`) | 1, use it, as a second source | For a module whose need cannot be read from stored fields. |
| Who is around, who is in a call | `GET /api/presence`, `renderWho()`, `whereWords()` | 1, use it | Unchanged. |
| Opening an object in its space | `openRef()` in `public/dashboard.js`, `tileRefTarget()`, `openInSpace` (the space page enters with the module open on the pointer) | 1, use it | The next step and every row open this way. |
| Drawing | `.sdk-row`, `.sdk-card-icon`, `.sdk-badge`, `.sdk-avatar-stack`, `.sdk-banner`, `.sdk-skel`, `.sdk-empty-line`, `.sdk-journey`, `.sdk-band-progress`, `.sdk-strip-chip`; the theme tokens | 1, use it | No new look. If a piece is missing a size, it is added to the shared piece once. |
| When a person was last here | nothing | 2, extend core once | A small visits record. Chat's unread and the space row gain from it too. |
| Picking the next step | nothing | 2, build once in core | Pure rules in one file, checked by a tool. |

Nothing is built inside a module. Each module adds manifest lines only.

## The contract

### The manifest: `today` on a kind

In `refs.produces[]`, beside `summary` and `dated`. Every part is optional. A kind with no `today` gives Today nothing.

```json
"today": { "on": true, "due": true, "answer": "vote:{id}:{person}", "people": "assignees" }
```

- `on: true`: the kind's dated objects are listed on their day. Needs `dated`.
- `due: true`: an object that is not done needs doing once its day comes. The day is the summary's `end` when mapped, else `when`. Needs `summary.done`.
- `answer: "<key>"`: an object that is not done needs each person until that stored key exists. `{id}` is the object's id and `{person}` the person's key. Polls already stores `vote:{poll}:{person}`.
- `people: "<stored field>"`: the field that holds whom the object is for, one key or a list. With it, `due` rows go only to those people. Without it, they go to everyone who can write in the module there (decision 6).

`server/modules.js` refuses a `today` that names a missing field, as it does for `feed` and `marker`. A change to a manifest's `refs` is a core change, so each module's line is one small core pull request with a patch bump.

### The server

**`GET /api/today?tz=<IANA zone>`**, for a signed-in person. 401 signed out. 403 for a guest ("Guests have no Today."). 401 for the access key. One request for the whole page.

```
{ day, since,
  next:    { why, text, row } | null,
  needs:   [row],            // overdue first, then due today, then answers, then asks
  on:      [row],            // today, by time
  changed: [{ space, messages, lines: [{ module, kind, added, changed, by }] }],
  notices: [notice],         // unread, as GET /api/notifications gives them
  spaces:  [{ id, name, icon, here, inCall, phases, facts, factsAt, needs, changed }],
  start:   null | { reason } }
row: { title, why, when, end, allDay, days, space: { id, name, icon }, module: { id, name, icon }, kind, ref }
```

- `why` is one of `now`, `overdue`, `due`, `answer`, `ask`, `on`, `catch-up`, `next`, `back`.
- `needs` and `on` are capped at 50 rows each. `changed` holds counts and at most three names, never an object's words.
- `since` is the person's last visit to Home. `POST /api/today/seen` moves it, sent when the person leaves Home or enters a space.
- `start` is set when the person has no space, or has spaces with nothing in them. It is the seam for onboarding (see the last section).
- **The visits record:** `DATA_DIR/visits.json`, per person: the time they last saw Home and the time they last entered each space. Dropped with the person or the space.
- **The rules** live in one pure file (`server/today-rules.js`): rows in, `next` and the order out. The route is a mounted part (`mountToday(app, deps)`, the shape of `mountComments`).

### The next step: rules, first match wins

1. `now`: a call is running in one of my spaces, or something of mine starts within the hour. "Three people are in The Salt Crown now."
2. `overdue`: the oldest overdue thing that needs me.
3. `due`: the first thing due today.
4. `answer`: the vote or answer that closes soonest, else the oldest.
5. `ask`: an ask only I can settle (an access request, an agent's delete ask), for an owner, a moderator or the admin.
6. `catch-up`: the space with the most new since my last visit. "12 new messages and 3 changes in Portugal."
7. `next`: the next thing on, any day. "Flight to Lisbon, Saturday."
8. `back`: the space I entered last.
9. None of these: `next` is null and `start` says why.

The sentence always says why. The button opens the object in its space, or enters the space when there is no object.

**Rules or AI.** Everything above is rules. AI is optional and later: a **Brief me** button that turns this same answer into a short paragraph through the environment's AI service, shown only where one is set up; and a `read_today` tool so an agent can read its own Today ([plan-agent-access](plan-agent-access.md)). Neither changes the page's rows or its next step.

### The page

Today is a section at the top of Home's middle column. Chat and the Modules column do not move. Wider than a phone:

```
+-----------+-----------------------------------------------+----------------+
| Chat      | Wednesday, December 16                        | MODULES        |
| (Home's,  | +-------------------------------------------+ | Coming up      |
| as now)   | | NEXT   Proofread the menu page            | | (the month     |
|           | | Overdue by 2 days · Linden Bakery [Open]  | |  and agenda,   |
|           | +-------------------------------------------+ |  as now)       |
|           | NEEDS YOU  3                                  |                |
|           | (o) Vote: Where do we eat?      Portugal   >  |                |
|           | (o) Exchange some euros  Today  Portugal   >  |                |
|           | (o) Mia asks to join            The Salt.. >  |                |
|           | TODAY                                         |                |
|           | 9:30 AM  Weekly check-in        Bakery     >  |                |
|           | All day  Level 4: update        Salt Crown >  |                |
|           | NEW SINCE TUESDAY                             |                |
|           | Portugal: 12 messages · Mia added 3 places >  |                |
|           | WHO'S AROUND  2   (as now)                    |                |
|           | TRIPS                              [+ Add]    |                |
|           | (i) Portugal   Pre-Trip · Trip in 3 days      |                |
|           |     ===|====------  €4,092 of €6,500          |                |
|           |     2 need you · (faces) 1 here      [Enter]  |                |
|           | (i) Linden Bakery   Build · behind by 2 days  |                |
|           |     1 needs you                      [Enter]  |                |
+-----------+-----------------------------------------------+----------------+
```

On a phone (390 px), one column on Home's own tab, in the same order:

```
+--------------------------------+
| (logo)              bell  menu |
| Wednesday, December 16         |
| +----------------------------+ |
| | NEXT  Proofread the menu.. | |
| | Overdue by 2 days · Bakery | |
| | [ Open                   ] | |
| +----------------------------+ |
| NEEDS YOU  3                   |
| (o) Vote: Where do we eat?   > |
| (o) Exchange some euros      > |
| TODAY                          |
| 9:30 AM  Weekly check-in     > |
| NEW SINCE TUESDAY              |
| Portugal: 12 messages        > |
| WHO'S AROUND  2                |
| TRIPS                          |
| (i) Portugal · Trip in 3 days  |
|     2 need you         [Enter] |
+--------------------------------+
| Chat | Trips | Modules         |
+--------------------------------+
```

- **Pieces.** The next step is the shared banner (`.sdk-banner` with its action button). Every row is the shared row (`.sdk-row`) with the kind's disc (`.sdk-card-icon`), the space's name in dim text and the go arrow the tiles use. Counts are `.sdk-badge`. A space row carries the phase words from `chipWords()`, the thin track from `phaseTrack()`, up to two fact chips and the faces as `.sdk-avatar-stack`. Colours are theme tokens only.
- **Calm.** Each group shows five rows, then "N more". A group with nothing is not drawn. Nothing moves or blinks.
- **Loading:** three skeleton rows (`.sdk-skel`) at a fixed height, so the spaces below do not jump. **Empty:** "Nothing needs you today.", with the next thing on, or **Back to <space>**. **Error:** one line with **Retry**; Who's around and the spaces still draw, since they do not depend on the read.
- **One space:** the same page. The next step enters that space. **Many spaces:** rows with something for me come first, then the rest by last visit.
- **No spaces or nothing yet:** Today shows only the start slot (`#today-start`). Until onboarding is built it holds the empty line from [plan-entering](plan-entering.md): "You're not in any spaces yet."
- **Guests:** no change. A guest has no Home and no Today. *Replaced by Thomas, 2026-12-28: guests get a Today ([plan-guest-today](plan-guest-today.md)); not built yet.*
- **Owners and the admin:** the same page, plus `ask` rows.
- **Keyboard and screen readers.** Today is a `<section>` region named by its heading. The date is an `h2`, as Who's around and the space list are; each group is an `h3`. Each group is a list; each row is one link, one tab stop, opened with Enter. The next step's button is the first stop in the region. One polite status says "3 things need you" when the number changes, and nothing else is read aloud.
- **Fresh.** Today reads again when Home comes into view, when the bell's `notification` event arrives, and every five minutes while Home is in view. No new stream.

### Data and privacy

- **The server computes everything.** The page draws. A person with 30 spaces makes one request.
- **Cost.** For each space the person can enter, each kind with a `today` block is read from the store's memory and kept (`moduleData.memo`) until that module's data in that space is written. The first read after a start loads those JSON files once. The per-person part (mine or not, voted or not) is a filter over kept rows.
- **A space the person cannot enter is never read.** It gives no row, no count and no name. A module that is off there, or that their role cannot read there, gives nothing. Hidden fields stay hidden (`hiddenFor`). A Vault file hidden from them is not counted.
- **Scope.** One environment. Spaces of different templates sit side by side; each row uses its own space's words.
- **The day** is the person's own, from `tz`.

## Per module: what it gives Today

Read from each `module.json` on `main`. "Changed" means the counts under New, which need no manifest line.

| Module | Gives | How |
|---|---|---|
| Calendar | Events on today; "starts in 20 minutes" | `on` |
| To-do | Overdue and due today | `due` |
| Polls | Votes I have not cast | `answer: "vote:{id}:{person}"` |
| Itinerary | Today's flights, stays and plans; its next-booking fact | `on`; `host.facts` as now |
| Project | Work past its end and not done, for the people on it | `due`, `people` |
| Goals | Goals past their date; progress through the phases | `due`; `people` if it stores an owner |
| Budget | Spent against target, on the space row | `host.facts` as now |
| Documents, Whiteboard | Changed counts; comment mentions later, through the bell | nothing to add |
| Research, Maps, Vault | Changed counts | nothing to add |
| Invoices, Timesheets | Nothing at first: an unpaid invoice needs a due date it does not store | later, their agents' call |
| Assistant, Weather, Stream | Nothing: they hold no objects a person acts on | none |
| Core: Chat, the call, asks | New messages per space; "N in the call now"; asks | core, no module |

Once object status is built ([plan-object-status](plan-object-status.md)), "action required" joins `due` through the same block.

## Outcomes Today serves

The space's template sets the words; its modules decide the rows.

| A person comes to | Today shows |
|---|---|
| Run a game night (Gaming) | Tonight's session and its time, who is in the call now, prep due |
| Plan a trip together (Travel) | Days to the trip, votes to cast, bookings and tasks due, money against target |
| Keep a project moving (Projects) | My overdue work, today's meetings, "behind by N days", the budget |
| Learn or be mentored (Education, Mentoring, School) | The next session, exercises due, how full each bar is |
| Stay in touch with a group (Social) | Who is around, new messages, polls, what is coming |
| Record or stream a session | Only the call that is running. The OBS pages are keyed and are not a person's day |
| Run the place (owner, admin) | Who asks to come in, what an agent asks to delete, updates |
| Work with an agent | Asks waiting for me; later the brief |

## Phases

Each is a try build Thomas can try. Thomas names the build kind.

1. **The thinnest Today.** Size M for each half.
   - **1a, the read** (server-development): the `today` block, `GET /api/today` with `next`, `needs` and `on`, the rules file, and the block added to Calendar, To-do and Polls with a patch bump each. Checks: a new `tools/check-today.mjs` (the rules as pure cases; a closed space gives nothing; a guest and the access key are refused; a vote cast clears its row; a manifest with a bad `today` refused, as `check-feed` does for `feed`), `check-modules` and `check-module-versions` for the three manifests, `check-route-table`, `check-closed-space`.
   - **1b, the page** (experience-design): the date, the next step, Needs you and Today above Who's around, with loading, empty and error. Checks: `check-nav`; live in headless Chromium at 1280 and 390 px.
2. **What changed.** Size M. The visits record, `changed` and `notices`, `POST /api/today/seen`, the New group. Checks: `check-today` (my own changes are not counted; nothing from a space I cannot enter), `check-presence`.
3. **Where things stand.** Size L, a layout change. The space rows with phase, pace, facts, faces and "N need you"; `ask` rows for owners. Checks: `check-phases`, `check-facts`, `check-nav`; live at 1920, 1280, 1000 and 390 px.
4. **More modules, fewer tiles.** Size S each. Itinerary, Project and Goals add their block (one issue each). To-do and Polls drop their tile once Thomas has tried phase 1 and says so (decision 5).
5. **Optional AI.** Size S each. **Brief me**, and the agent's `read_today`.

**Not verifiable locally:** a real call, so the `now` step from a running call, entering from it, and Home over a call. Also two real people changing things at once, a real phone and a real screen reader. Those are Thomas's to try.

## Plans this makes stale

Each has a one-line pointer to this plan. Their decisions are not rewritten.

- [plan-home-lobby](plan-home-lobby.md): decisions 2 and 5 (the middle column is the spaces) and decision 10 (the Modules column is the tiles as they are).
- [plan-dashboard](plan-dashboard.md): phase 5, the space tile's rollup and its five open questions (phase 3 here answers them); "Phase 1 is laid out by us".
- [plan-entering](plan-entering.md): Part 2's welcome card, checklist and empty space list sit "on the space list"; they would sit in the start slot.
- [plan-space-story-strip](plan-space-story-strip.md): question 13, whether Home reads the same facts (phase 3 here says yes).
- [plan-space-status-strip](plan-space-status-strip.md): the stale-count risk; Today's own count comes from the server read, not from `host.attention`.

## Small choices taken on the planner's lean

Thomas may reverse any.

- "Today" is not a new Name or level. It is a part of Home. The heading a person reads is the date. In code it is `today`.
- `since` is the last visit to Home, not a fixed number of hours.
- Refresh, not a live stream.
- Five rows a group, then "N more".
- Who's around stays above the spaces ([plan-home-lobby](plan-home-lobby.md), decision 3).
- Customising Today (hide, reorder) is out.
- The tiles keep the code name `widget`; the rename is its own plan.

## Open questions for Thomas

None block the build. The six asked on 2026-12-16 are answered and are under Decisions (rows 1, 2 and 4 to 7).

- **Still to come, from decision 5:** after trying phase 1, Thomas says when Due soon and Need your vote leave Home. Coming up stays. Until then all three tiles stay as they are.
- **Filed, not asked:** "To-do: assign a task to a person", as its own issue (decision 6 holds until then).

## What onboarding will need from Today

- **The start slot** (`#today-start`) and `start.reason` in the read: the one place a first-run guide is drawn. Today draws nothing else there.
- **The outcomes list above,** as the choices a new person picks from. Each maps to a template.
- **The same rows.** A first task, a first event or a first vote made during onboarding shows up as the next step with no extra work.
- **The `back` and `next` rules,** so a person who has done one thing is sent somewhere, never left on an empty page.
- **The visits record,** to tell a first visit from a return.
- **The owner's `ask` rows,** as the place a new owner's set-up steps could appear.
- **Not designed here:** the guide itself, its words, the checklist and the welcome card ([plan-entering](plan-entering.md), Part 2).
