# Guest Today Plan

**Audience:** Thomas, who decides what a guest lands on. Then server-development (what the guest is told, the demo reset, the guest link), experience-design (the page, Set up) and content-manager.

**Status:** a draft for Thomas, 2026-12-28. He decided the direction that day; how it is built is open. Nothing is built. Read against `main` at `f860a16e`. Thomas: "I think there is a today for guests… so it matches the same models as other users."

**Related plans:** [plan-today](plan-today.md) (Today for people with an account), [plan-access-bundle](plan-access-bundle.md) (the guest door), [plan-entering](plan-entering.md) (the welcome note), [plan-demo-space](plan-demo-space.md) (the demos and the reset), [plan-lobby-retire](plan-lobby-retire.md) (the Lobby goes).

## The short answer

- **Most of it exists.** A guest from the sign-in page already has a page of their own with the spaces open to them. It is bare: a list of things they can't do, then a list of names.
- **The lean, not a decision:** turn that page into Today. A welcome, a few things to try, then the spaces as cards. It looks like Home, but has its own read, so no code for a signed-in person has to handle a guest.
- **The demo server has a gap to close first.** The nightly reset makes each demo space again and forgets that it was open to guests. So each morning a guest would find nothing.

## Why

Thomas, 2026-12-28: "Let's assume that the reason you would let guests in is so that they can experience the environment as a potential user, not just because they were invited to a specific space [...] we would want to orient them, and I think the best place to do that would be on the Today page, where, similar to your welcome page idea, we would incorporate that plus the spaces they're allowed to [enter], and potentially a recommendation on things that they should explore and do. This will be critical for our demo server, where guests will be allowed to log in and play with the different types of environments there."

## What it is today

Each line says how it is known: **(run)** was asked of a throwaway server on 2026-12-28, **(code)** was only read.

### Two kinds of guest

| | From the sign-in page (the guest door) | By a guest link |
|---|---|---|
| How they come in | **Continue as guest**, then a name, and the texts where there are any (code) | `/guest/<token>`, then the same (code) |
| Where they land | `/guest`: what a guest can't do, then **Continue** to the list of spaces (code) | Straight in the one space (code) |
| How they are known | A signed `guest_session` cookie, 24 hours (code) | A pass the page holds in memory. A reload asks the name again (code) |
| Spaces | Every space with **Visiting guests** on, those an owner approved, and those they may ask to enter (code) | That one only (code) |
| Turned on by | The host's switch, off at first, and then each space's own (code) | **Invited guests** and the link, in the space's Set up (code) |

A guest from the door never enters the Lobby (code). An agent is an account, not a guest, so none of this is for agents (code).

### What a guest is told and refused

- **Refused (run):** `GET /api/today` and `POST /api/today/seen` (403, "Guests have no Today."), `GET /api/spaces`, `GET /api/me` and the bell (401), a space's status facts and Dashboard (403), Search (403). `/` goes to the sign-in page.
- **Answered (run):** `GET /api/guest-door` gives their name, the spaces (id, name, whether there is a picture, open or ask) and the list of what they can't do. For a space they may enter: who is in it, its modules, its words and its phases. The environment's welcome note.
- **The welcome note** opens as a dialog over the first space they enter, not on `/guest` (code).
- **By default a guest looks and does not touch.** They read Calendar, Documents, Goals, Maps, Polls, Research, Project, To-do, Itinerary and Whiteboard; they can't open Budget, Vault, Invoices or Timesheets (code). They can chat, send pictures, react, join the call and share a screen (code).
- **An owner can allow more** for all guests in Manage, Roles. With To-do's edit turned on, a guest's task was saved (run). It is stored as by "guest", not by their name (run). A vote stays refused, since a vote belongs to an account (code).

### What Today needs that a guest lacks

| Today uses | For a guest |
|---|---|
| An account, and being a member of the space (`homeSpacesOf`, `readableSpacesOf`) | Neither. They may enter without being a member |
| When they last visited (`visits.json`) | Nothing kept, so no "new since" and no "go back to" |
| What needs them: tasks, votes, asks | Nothing can. They are on no task and cast no vote |
| The bell, **Brief me**, the status facts | Refused, and stays so |
| What is on, this week, phases, module buttons | Could be worked out from the spaces they may enter |

### The demo server

- **The nightly reset closes the demos to guests (run).** A demo space was opened to guests, then the demo was loaded again. It came back under a new id without the setting, and the guest's list no longer had it. This was run with the seeder; the console's nightly reset uses the same loader (code). The space's welcome note goes the same way, and the demo's guest link changes (code).
- **Seven demos can sit in one environment,** each a space that reads its own template: Games, Learning, Mentoring, Project, School, Social and Travel. A project demo in a social environment read its own words, "project" and not "room" (run).
- **Their descriptions talk to the operator:** "Reset by running it again." is in six of the seven (code). A guest would read that.
- **Not built (code):** the demo flag with its banner, and the shared `demo` login (plan-demo-space, decisions 5 and 11). Nothing in `server/` or `public/` has them.
- **Limits (code):** 10 guests in a space and 50 in an environment at once, and 5 new guests an address in 15 minutes. They are server settings, the same for every environment.

## Decisions

Thomas, 2026-12-28.

1. **Guests get a Today, on the same model as other people.** Reason: guests are let in to try the environment as a possible user.
2. **Today is where a guest lands,** not a single space.
3. **It holds** a welcome that orients them, the spaces they may enter, and possibly things to explore and do.

Everything below is a suggestion until he says otherwise.

## The options

### 1. Which page it is

- **A. The guest's own page grows into Today (lean).** `/guest` stays the address. It uses Home's shared card and look, and its own small read.
  - For: no signed-in read has to handle a guest, so nothing private can slip through. The page stays light for a stranger on a phone.
  - Against: a later change to Home's layout has to be made here too, unless it is in a shared piece. Medium work.
- **B. The real Home, with parts hidden.** `/` opens `space.html` for a guest, and `GET /api/today` answers them too.
  - For: truly one page.
  - Against: Home, Today's walk, the left column and Search all assume an account. Each needs a guest case, and one missed case shows a stranger something. Large work.
- **C. Keep today's two screens and only add the welcome.** Small, but it is still a list and does not meet decision 1.

### 2. Where "things to try" come from

- **A. An owner writes them on the space (lean).** Up to three short lines, each able to open one module: "Look at the ten days in the Itinerary". The demo files carry their own, so the demo server has them from the start. A space with none shows none.
  - Against: an owner has to write them. One new field on a space.
- **B. Made from the modules that are on.** "Polls: quick polls and votes." No writing, but it reads the same everywhere and says nothing about what is in there.
- **C. The template brings them.** Good for a new space, but a template does not know what a space holds, and an owner would need to change them anyway. It can be added to A later.

With any of these, each card also has module buttons, as Home's cards do. So there is always something to open.

### 3. Whether it shows what is on

- **A. Only the welcome, things to try and the spaces (lean for the first build).**
- **B. Also what is on today and this week** in the spaces they may enter. It makes a demo look alive, as Home does for a person. It needs Today's walk to read as a guest, which is privacy work of its own. It can follow later.

Never, in either: what needs you, what is new since, the bell, Brief me.

### 4. What a guest by link sees

Decision 2 reads as covering them too. Then a link takes a name and opens Today, not the space.

- **A. The link's space alone (lean).** The link still opens nothing more than it was made for.
- **B. That space and every space open to visiting guests.** Closer to "experience the environment", but a link then gives more than its maker chose, and only where the host's door is on.

Either way a link guest needs to be remembered between Today and the space. That means a session cookie in place of the pass in the page. It is sign-in work, so it is its own step.

### 5. How the demo server is set out

- **A. One environment with the seven demos as spaces (lean).** One name to type, one Today, seven cards. Nothing to build beyond this plan. The card list is headed with one environment's word, and each demo reads its own words inside.
- **B. One environment for each kind.** Truer to "different types of environments": each has its own Home, name and theme. A guest types a name in each, since a guest session works in one environment only. It needs a page that lists them, which is new.

### 6. Whether demo guests can change things

- **A. Yes, on the demo server only (lean).** An owner turns the editing permissions on for guests there. Nothing to build. Plan-demo-space decision 12 already accepts this risk for the shared login, and the nightly reset clears it. Until then every guest sees what others wrote. Voting stays off.
- **B. Look only.** Safe, but it is a tour, not play.

### 7. Whether guests replace the shared demo login

Plan-demo-space decision 5 has one shared `demo` member login. It is not built.

- **A. Guests replace it (lean).** One way in, no known password.
- **B. Both.** The shared login shows the real Today, with things that need you. But every visitor shares one account, its visits and its bell.

### Side by side

| Option | Cost | Stored | Rules out |
|---|---|---|---|
| 1A own page | Medium | Nothing | One single Home page for all |
| 2A owner's lines | Small to medium | One field on a space | Nothing |
| 3B what is on | Medium, later | Nothing | Nothing |
| 4A link lands on Today | Medium, sign-in work | A cookie, 24 hours | A link that goes straight in |
| 5A one demo environment | None | Nothing | Nothing; 5B can follow |

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Who the guest is, what they may enter | `guestOf`, `mayEnter`, `doorSpacesFor` (`server/index.js`, `server/space-access.js`) | Use it |
| The read | `GET /api/guest-door`, which `/guest` already asks every 12 seconds | Extend core once: a few fields more |
| The welcome | The environment's welcome note, `GET /api/environment/welcome`, `welcomeHtml` (`public/welcome-note.js`) | Use it |
| Space cards | `drawSpaceCard` (`public/space-card.js`); Home's own card head and module buttons in `public/space.js` | Use the shared card. If Home's module buttons are wanted, move them into the shared piece once |
| The date and greeting | `public/today.js`, not exported | Extend core once: export them |
| Modules a guest may read in a space | The check behind `GET /api/modules/for-space` | Use it |
| Opening a module on entry | `canvas.requestOpen` (`public/canvas.js`), for people with an account | Extend core once: a guest's entry calls it too |
| Things to try | Nothing | Extend core once: a field on a space, edited in Set up beside the space's welcome note |
| Asking to enter | `POST /api/spaces/:id/request` and its row in `public/guest.js` | Use it |

Nothing is built in a module.

## The contract, if Thomas takes the leans

### What a guest sees

```
+--------------------------------------------------+
| (icon) The Pub                           [Leave] |
| Monday, December 28                              |
| Good evening, Ana                                |
|                                                  |
| <the owner's welcome note>                       |
|                                                  |
| THINGS TO TRY                                    |
|  Look at the ten days in the Itinerary Portugal >|
|  See what is due this week              Bakery > |
|                                                  |
| <SPACES, in the environment's word>              |
| +---------------------+ +---------------------+  |
| | (i) Portugal        | | (i) Linden Bakery   |  |
| | Ten days in ...     | | A new website ...   |  |
| | Itinerary  Map  +2  | | Project  To-do  +3  |  |
| |              [Open] | |              [Open] |  |
| +---------------------+ +---------------------+  |
|                                                  |
| You are in as Ana (Guest). What a guest can't do |
+--------------------------------------------------+
```

- **One screen, not two.** **Continue** goes. What a guest can't do stays on the page, folded under one line, since plan-access-bundle requirement 4 asks for it.
- **Welcome.** The environment's welcome note, in full. With none: "Welcome to <environment>. Open a <space> to look around." The note then does not open again as a dialog over the first space.
- **Things to try.** At most five, one from each space in the owner's order, then second ones. A line whose module is off, or that a guest may not read there, is not shown. With none, the group is not drawn.
- **Cards.** Name, colour, icon or picture, description, up to four module buttons and **Open**. In the owner's order. A space they may ask to enter keeps its **Request access** row, below the cards.
- **Not on a card:** people, how many are there, a live call, phases, numbers. A guest learns who is in a space by entering it, as now.
- **Empty.** The welcome, then "No <spaces> are open to <guests> at this time.", as now.
- **Session over, or the texts changed.** Back to the name form, as now.
- **Phone (390 px).** One column in the same order. No tabs and no menu, as guests have now.
- **Keyboard and screen readers.** The date is the heading. Each group has its own heading and is a list. A read again never moves the focus.

### The server

- **`GET /api/guest-door`** keeps its fields. Each `open` space gains `description`, `icon`, `tone`, `doors: [{ module, name }]` and `tryFirst: [{ text, module? }]`. A space they may only ask for gains nothing. A refusal stays 401.
- **`GET /api/today` still refuses a guest,** 403. The sentence becomes "This is for people with an account.", since guests now have a Today.
- **`tryFirst` on a space:** at most 3 lines of plain text, 120 characters each, with an optional module id. `PATCH /api/spaces/:id`, for owners and the admin; anything else is 400 with a plain sentence. Never on an aside. A demo file may carry it.
- **The demo reset** reads **Visiting guests** and **Request access** from the space it is about to remove and sets them on the new one. If that fails, the reset's report says so.
- **A module opens on entry** from `/guest/<space id>#open=<module id>`. One that is not there or not readable is ignored, and the space opens as usual.

### Stored, and private

- **Nothing new is kept about a guest.** No visits, no "seen". What a page needs to remember stays in the browser tab.
- **What is already kept (code):** the typed name in `agreements.json` where there are texts to agree to; what they write in Chat; a request to enter. So the guest form's "Nothing about you is kept once you leave." is not quite true. Lean: "We don't make an account for you. What you write in a <space> stays there."
- **New to a guest:** the description of an open space, and the names of its modules, before they enter. Both are readable today by entering.
- **Agents, never.** An agent has its own `read_today`.

## Left to build, in order

Each is a try build unless Thomas names another kind.

1. **The demo reset keeps guests in** (server-development, small, core). The two settings are carried over, and "Reset by running it again." leaves the demo files. Waits for nothing.
2. **The read** (server-development, small, core). The new fields on `GET /api/guest-door`, without `tryFirst`. Blocked by question 1.
3. **The page** (experience-design, medium, core). `/guest` as drawn, opening a module on entry, the honest line on the form, and the Design System entry for anything shared that changes. Blocked by question 1.
4. **Things to try** (server-development for the field and the seven demo files, then experience-design for Set up and the page; medium). Blocked by question 2.
5. **Guest links land on Today** (server-development, the larger model, then experience-design; medium). It changes how a guest is known, so plan-access-bundle's rule of an independent security read applies. Blocked by question 4.
6. **What is on** (later, only if question 3 says so).

**The demo server itself** needs no build after steps 1 to 4. Thomas, or the host, turns on the guest door, adds the demos, opens each to visiting guests, writes the welcome note and sets the guest role (questions 5 to 7). A busy day may need higher guest limits.

## Verify

- **Step 1:** by a tool: `check-demo-remove` and `check-demo-loader`, with a new case: open a demo to guests, reset, and a guest still sees it. A closed one stays closed.
- **Step 2:** by a tool: `check-guest-door` and `check-access`. New cases: a space not open to guests gives no name, description or module; a module guests can't read is not in `doors`; `/api/today` still refuses.
- **Step 3:** `check-guest-pages`, and live in headless Chromium at 1280 and 390, light and dark: no spaces, one, seven, one to ask for, no welcome note, a 4000 character note.
- **Step 4:** by a tool: a line too long, too many, an unknown module, a member refused. Live: a line opens its space with that module open.
- **Step 5:** by a tool: a link guest gets only that space; a link turned off or made again ends the session; one environment's cookie is refused in another.
- **Not checkable here:** a guest on a real call, a real phone, a real screen reader, and the console's nightly run on Thomas's demo server. Entering a space as a guest was not looked at in a browser for this plan.

## What changes in other plans, once decided

- [plan-today](plan-today.md): "Guests: no change. A guest has no Home and no Today."
- [plan-access-bundle](plan-access-bundle.md): the two-screen landing, and decision 8 (the guest link stays unchanged) if links land on Today.
- [plan-entering](plan-entering.md): decision 14 (one line, nothing stored) holds for storing. The page says more than one line.
- [plan-demo-space](plan-demo-space.md): decisions 5 and 12, if guests replace the shared login.

## Small choices taken on the planner's lean

Thomas may reverse any.

- The welcome is the note members already get, not a second text for guests. Guests are shown it today.
- "Your welcome page idea" is read as the owner's welcome note. If Thomas meant something else, he should say.
- No people or counts on a card.
- `/guest` stays the address.

## Open questions for Thomas

1. **Which page is a guest's Today?** Blocks steps 2 and 3.
   - (a) Their own page, made to look like Home. **Lean.**
   - (b) The real Home with parts hidden: one page, but much more work and more risk of showing a stranger too much.
2. **Who writes the things to try?** Blocks step 4.
   - (a) The space's owner, up to three lines; the demos come with theirs. **Lean.**
   - (b) Made from the modules that are on: no writing, but dull.
   - (c) None for now, only module buttons on the cards.
3. **Should a guest see what is on today and this week?** Blocks only step 6.
   - (a) Not in the first build. **Lean.**
   - (b) Yes, from the spaces they may enter.
4. **What does a guest by link see on their Today?** Blocks step 5.
   - (a) Only the space the link is for. **Lean.**
   - (b) That space and every space open to visiting guests.
5. **How is the demo server set out?** Blocks setting it up, no step here.
   - (a) One environment with the seven demos as spaces. **Lean.**
   - (b) One environment for each kind, with a page that lists them.
6. **May guests change things on the demo server?** Blocks setting it up.
   - (a) Yes, cleared every night. **Lean.**
   - (b) No, look only.
7. **Do guests replace the shared demo login?** Blocks nothing here.
   - (a) Yes, drop it. **Lean.**
   - (b) Keep both.

**Not asked, for later:** what a guest who likes it does next, such as making an account from this page.
