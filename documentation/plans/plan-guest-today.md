# Guest Today Plan

**Audience:** Thomas, who decides what a guest lands on. Then server-development (what a guest is told, the demo reset, the guest link), experience-design (Home for a guest, Manage, Set up), a reader for the security read, and content-manager.

**Status:** Thomas decided the direction and four of the seven questions on 2026-12-28 (relayed by the project manager). The page itself is his stated leaning, not yet his final word. Five questions are open; steps 1 to 3 wait for none of them. Nothing is built, and he has not named a kind of build. Read against `main` at `f860a16e`. Thomas: "I think there is a today for guests… so it matches the same models as other users."

**Related plans:** [plan-today](plan-today.md) (Today for people with an account), [plan-access-bundle](plan-access-bundle.md) (the guest door, asking to enter), [plan-entering](plan-entering.md) (the welcome note), [plan-demo-space](plan-demo-space.md) (the demos and the reset), [plan-lobby-retire](plan-lobby-retire.md) (the Lobby goes).

## The short answer

- **A guest gets the real Home,** with only the parts meant for guests. The server works out a guest's answer on its own, so nothing of a member's can slip into it.
- **A guest link opens its space first.** Today is then one press away, with that space, the spaces open to guests, the ones they may ask to enter, and the owner's message.
- **To keep that across a reload,** a link guest needs a cookie, as a guest from the sign-in page has. The server still stores nothing about them; their browser does, for up to 24 hours.
- **First, the demo reset has to stop closing demos to guests.** Today every reset does. That fix is small and waits for nothing.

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
2. **Today is where a guest lands,** not a single space. Decision 5 says how a link does it.
3. **It holds** a welcome that orients them, the spaces they may enter, and things to explore and do.
4. **Things to try come from both:** the space's owner, up to three lines, and the modules that are on.
5. **A guest link opens its space first.** In his words: "I would expect a guest link to a space to deep link into that space initially… and they they still have the today nav and it is that space, any open to guests (or requestable per our current functionailty), and any message from the owner." This replaces plan-access-bundle decision 8, that the link stays unchanged.
6. **The demo server is one environment with the seven demos as spaces.**

**His leaning, not final: the real Today, configurable.** He asked: "What is the right answer from a scale an maintenance perspective? I am actually thinking the real one, configurable." The next section answers it. The plan is written around the real one.

## Which page: scale and maintenance

**The answer: the real one.** Thomas's leaning is right, and his link decision settles it. This plan first leaned to a separate page; that was for safety, and the safety can be had another way.

| | A separate guest page | The real Home for a guest |
|---|---|---|
| **To build** | Medium | Large, once |
| **When Home gains a feature** | Someone must build it again for guests, or the guest page falls behind. Nothing says so | A guest does not get it until someone adds it to the guest list. Adding it is one line and its data |
| **When Home changes its look** | Two pages to change. `/guest` today is still two bare screens, while Home was rebuilt on 2026-12-18 | One |
| **Going from a space to Today** | A new page load. It leaves the space, and the call with it | Home opens over the space and the call goes on, as for members |
| **If someone forgets a case** | A stranger sees too little | A stranger could see too much. Needs the two guards below |
| **More guests** | The same | The same. The server's work is what counts, and it is small either way |
| **What a guest's browser loads** | A small page, then the large one on entering | The large one at once |

**Scale is not what decides it.** At most 50 guests are in an environment at once. Each asks again every 12 seconds, so about four small reads a second. A guest's answer is the same for every guest, apart from their link and what they were let into, so it can be kept and shared. No guest's answer walks through their tasks or visits.

**Maintenance does.** The real page is also a chance to remove code. A link guest's token is passed around by hand today: 113 lines name `guestToken` in four page scripts (code). With a cookie for both kinds of guest, that goes.

**The two guards that make it safe:**

1. **The server builds a guest's answer from nothing.** It has its own function, which adds only what a guest may have. It never takes a member's answer and removes things.
2. **A part of Home is hidden from a guest unless it is on a short list.** A tool fails when a new part is on Home and nobody has said whether guests get it.

### How it is configured

| Who | Sets | New? |
|---|---|---|
| **Host** | Whether the guest door is on, and the limits | No |
| **Environment's owner** | The message to guests, and which of the optional parts guests see | Yes, in Manage, Environment, under **Guests** |
| **Space's owner** | Whether the space is open to guests or can be asked for; its things to try | The second is new, in Set up |
| **Template** | Nothing at first. It could set the starting values later | Question 1 |

**Fixed, and never a switch:** what needs you, what is new since your last visit, the bell, Brief me, Search and who is around. A guest has no account to have them for, and a switch would be a way to show a stranger too much.

## A guest by link

1. They open `/guest/<token>`, type a name and agree to the texts where there are any, as now.
2. They are **in the space** at once, as now. The space's own welcome note shows, if it has one.
3. They have **the left column**, which they don't have today: Today at the top, then their spaces. On a phone it is in the menu. This is how the plan reads "the today nav".
4. **Today** shows the owner's message, things to try, the link's space first, then every space open to guests, then those they may ask to enter.
5. A reload, or coming back within 24 hours, keeps all of it.

**Asking to enter** exists and is used as it is (code). A space's owner turns on **Request access**. The guest sees its name and description with a button, then "Requested". The owner or admin gets a notice and answers in Set up. Approval lasts until the guest's session ends. Today a link guest is refused ("A guest link opens one space only."); that refusal goes.

### What must change for a reload to work

- **Today:** the pass is kept in the page's memory, so a reload loses it and asks the name again (code).
- **Then:** the link gives the same `guest_session` cookie the guest door gives, which also says which link they came by. It holds a fingerprint of the link, never the link itself. The browser sends it by itself, so the pass goes.
- **A second link** adds its space to the same session, up to five. The name is not asked again.
- **What it costs "nothing is stored":** the server stores nothing new. The browser keeps the name and the link's fingerprint for up to 24 hours, or until **Leave**. On a shared computer the next person is still that guest until then. The guest door already works this way.

### For the security read

Plan-access-bundle asks for an independent security read of work like this. It should look at:

1. **Reach.** A link opens one space today. After this, its guest also sees every open space. That is no more than the guest door gives anyone, but only where the host's door is on. With it off, a link must still give its own space alone.
2. **Turning a link off,** or making a new one, must end its guests at once, live streams too. So must the owner's "end all guests", the 24 hours and a changed text.
3. **The cookie** must never read as an account, never work in another environment, and never carry the link itself.
4. **Every place that treats the two kinds of guest apart** in `server/index.js`. A missed one either shuts a guest out or lets one too far in: people's pictures, who is where, live streams, the call, modules.
5. **Home's reads.** `GET /api/today` and `GET /api/presence` start to answer a guest who is in no space. They must name no person, and no space that is closed to them.
6. **Asking to enter** by link guests: the limits for each person, address and space must hold, or a leaked link can flood an owner's bell.
7. **The limits** of 10 in a space and 50 in an environment must count link guests too. Today the 50 does not (code).
8. **Owner-written words** are shown to strangers. They go through the welcome note's own cleaner and are drawn by the same safe reader.

## The owner's message to guests

One short text from the environment's owner, at the top of a guest's Today. "Welcome to the demo. Everything here is made up, and it is cleared every night."

| | The welcome note (exists) | The message to guests (new) | Things to try (new) |
|---|---|---|---|
| **For** | Everyone, once | Guests only, always there | Guests only |
| **Says** | How this place works | Why you are here, and what is new | One thing to do, in one space |
| **Written by** | The environment's owner | The environment's owner | The space's owner, and the modules |
| **Where it is set** | Manage, Environment | Manage, Environment, **Guests** | The space's Set up |
| **At most** | 4000 characters | 600 characters | Three lines of 120 |
| **Shown** | A dialog, once | On Today, until changed | On Today, as rows that open something |

- It takes what the welcome note takes: paragraphs, bold, italic, lists and links.
- **With no message,** Today shows the welcome note in its place. With neither, one line: "Welcome to <environment>. Open a <space> to look around."
- **The welcome note's dialog no longer opens for guests.** Otherwise a link guest would meet two notes in a row on the way into the space.
- It is the same for every guest. It is not a private message to one person.

## Things to try

**From the owner:** up to three lines on each space, each able to open one module. "Look at the ten days in the Itinerary."

**From the modules:** each module that is on, that a guest may read there and that has something in it, gives one line. How it is worded is question 2.

**How they combine.** Today shows five at most.

1. The owners' lines first, one from each space in turn, the link's space first.
2. Then the modules' lines fill what is left, in the same order. A module an owner's line already opens there is skipped.
3. A line is left out when its module is off, or a guest can't read it there.

**When there are neither,** the group is not drawn. The cards still have **Open** and their module buttons. With no spaces either, Today is the message and "No <spaces> are open to <guests> at this time."

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| The page | Home: Today, the space cards with module buttons, asking to enter, going Home over a space (`public/space.js`, `public/today.js`) | Use it, with the guest list |
| The left column | `public/space-nav.js`, `public/left-column.js` | Use it; Today and the spaces only |
| Who the guest is, what they may enter | `guestOf`, `mayEnter`, `doorSpacesFor` | Extend core once: one kind of guest |
| Asking to enter | `server/access-requests.js` and Home's request card | Use it; link guests may ask |
| The guest's answer | `GET /api/today`'s shape. Its walk reads for a person with an account | Extend core once: a guest's own function, the same shape |
| The message | The welcome note's cleaner, safe reader and text area (`server/welcome-note.js`, `public/welcome-note.js`) | Use them, with one more text |
| Owner's lines | Nothing | Extend core once: a field on a space |
| Modules' lines | The manifest's `today` block, which modules opt into | Extend core once, the same way |

Nothing is built inside a module, apart from one manifest line each if question 2 says so. `public/guest.html` and `public/guest.js` are removed.

## The contract

### What a guest sees

```
+-----------+--------------------------------------------+
| Today     | Monday, December 28                        |
|           | Good evening, Ana                          |
| PROJECTS  | <the owner's message>                      |
| Portugal  |                                            |
| Bakery    | THINGS TO TRY                              |
| Salt Crown|  Look at the ten days          Portugal  > |
|           |  See what is due this week     Bakery    > |
|           |                                            |
|           | PROJECTS                                   |
|           | [Portugal    ] [Bakery      ] [Salt Crown] |
|           | [ Itinerary..] [ Project .. ] [ Goals .. ] |
|           | [Class 7B    ]  Request access             |
|           |                                            |
|           | You are in as Ana (Guest).         [Leave] |
|           | What a guest can't do                      |
+-----------+--------------------------------------------+
```

- **Address.** `/`, as for everyone. `/guest` goes, with its two screens. **Continue as guest** leads to `/`. `/guest/<token>` stays for links, and the address changes to the space's own once they are in, so the link does not sit in the browser's bar.
- **Cards** are Home's: name, colour, picture, description, module buttons and **Open**. No people, counts, phases or numbers.
- **The left column** has Today and the spaces. No Search, Calendar, To-do or Map, no pins, no New, no workspaces. In a space, its card's menu has **Leave**.
- **What a guest can't do** stays on Today, folded under one line. Plan-access-bundle requirement 4 asks for it.
- **Asking the server again:** every 12 seconds while Today is open, as `/guest` does now, since a guest in no space has no live stream.
- **The link was turned off, or time ran out.** One sentence, "You are no longer in as a guest here.", with a way to the sign-in page.
- **Phone (390 px).** One column, the left column in the menu. The bar shows the menu, which guests lack today.
- **A signed-in person** who opens a guest link is told to sign out first to come in as a guest, or goes straight in when they may enter the space anyway.
- **Agents, never.**

### The server

- **`POST /api/guest-join { token, name, versions }`** sets the cookie and answers the space and what a guest may do. No pass. With a guest session already there, `name` is not needed. 404 for a link that is off, 403 for a closed space or a full environment, 429 past the limits, 409 for a signed-in person.
- **The session** gains up to five links, each a space id and a fingerprint. Each request checks them against the spaces' links as they are now. With the host's door off, a session holds only its links' spaces; with no link left, it is over.
- **`GET /api/today` for a guest** answers the same shape, plus `guest: { name, message, tryFirst, parts, unavailable }`. `spaces` is filled; `next` is null and `needs`, `on`, `week`, `changed` and `notices` are empty. `POST /api/today/seen` and `/brief` still refuse a guest.
- **`GET /api/presence` for a guest in no space** answers the spaces they may enter or ask for, and no people.
- **`GET /api/guest-door`** answers who the guest is and what they may do. Its list of spaces moves to Today, so there is one list and not two.
- **Settings:** `guestMessage` and `guestToday: { tryFirst }`, the switches of question 1, for owners and the admin.
- **`tryFirst` on a space:** at most three `{ text, module? }`, through `PATCH /api/spaces/:id`, for owners and the admin. Never on an aside. A demo file may carry it.
- **The demo reset** reads **Visiting guests** and **Request access** from the space it is about to remove, and sets them on the new one. If that fails, its report says so.

### Stored, and private

- **On the server, nothing new about a guest.** No visits and no "seen".
- **Kept already (code):** the typed name in `agreements.json` where there are texts to agree to, what they write in Chat, and a request to enter.
- **The guest form's line** "Nothing about you is kept once you leave." is not quite true today, and would be less so. Lean: "We don't make an account for you. This browser remembers you for a day, or until you leave. What you write in a <space> stays there."
- **New to a guest before they enter:** a space's description and the names of its modules.

## Left to build, in order

All core. Each is a try build unless Thomas names another kind.

1. **The demo reset keeps guests in** (server-development, small). Waits for nothing. "Reset by running it again." leaves the demo descriptions too.
2. **What a guest is told** (server-development, medium). A guest's own `GET /api/today` and presence, with neither message nor things to try. For guests from the sign-in page only. Security points 5 and 8.
3. **The real Home for a guest** (experience-design, the larger model, large). `/` serves it, the guest list and its check, the left column, the phone. `/guest` goes. Link guests work as today until step 6.
4. **The message to guests** (server-development, then experience-design; small to medium). The setting, its place in Manage, and the switches. Question 1 blocks only the switches.
5. **Things to try** (server-development, then experience-design; medium). The field, Set up, the modules' lines and the seven demo files. Question 2 blocks the modules' half only.
6. **Guest links** (server-development, the larger model, then experience-design; large). The cookie, the link's space first and Today after, asking to enter, the limits. The pass and the token in the pages go. Security points 1 to 4, 6 and 7, read before it merges.
7. **What is on** (medium, only if question 3 says yes).

Steps 1 to 5 give the demo server what it needs. Links come last because they are the riskiest, and the demo does not need them. If Thomas wants links sooner, step 6 can follow step 3.

**The demo server itself** then needs only setting up: turn on the guest door, add the seven demos, open each to guests, write the message, and settle questions 4 and 5. Ten guests in a space may be too few for a busy day; it is a server setting.

## Verify

- **Step 1:** by a tool: `check-demo-remove` and `check-demo-loader`, with a new case: open a demo to guests, reset, and a guest still sees it. A closed one stays closed.
- **Step 2:** by a tool: `check-today`, `check-guest-door`, `check-access`, `check-presence`. New cases: no person is named; a closed space gives no name, description or module; `seen` and Brief me still refuse; a member's answer has not changed.
- **Step 3:** by a tool: `check-guest-pages`, `check-today-page`, `check-nav`, `check-left-column`, and the new check of the guest list. Live in headless Chromium at 1280 and 390, light and dark: no spaces, one, seven, one to ask for. A member's Home looked at beside it, to show it has not changed.
- **Step 4:** by a tool: too long, a tag, a bad link, a member refused. Live: message, note in its place, neither.
- **Step 5:** by a tool: the order, the five, a skipped module, one that is off. Live: a line opens its space with that module.
- **Step 6:** by a tool, for each kind of guest: every route that names a space, the link turned off mid-visit, made again, a second link, another environment, the door on and off, the limits. Live: a link, the space, Today, a reload, back again.
- **Not checkable here:** a guest going Home while on a real call, a real phone, a real screen reader, and Thomas's servers. No page was opened in a browser for this plan.

## What changes in other plans

- [plan-today](plan-today.md): "Guests: no change" no longer holds.
- [plan-access-bundle](plan-access-bundle.md): decision 8 is replaced, and the two-screen landing goes with step 3.
- [plan-entering](plan-entering.md): decision 14's "nothing is stored" holds for the server. A guest now gets more than one line, and no welcome dialog.
- [plan-demo-space](plan-demo-space.md): decisions 5 and 12, if question 5 drops the shared login.

## Small choices taken on the planner's lean

Thomas may reverse any.

- With the host's guest door off, a link guest's Today shows the link's space alone, since nothing else is open to guests then.
- Turning a link off ends its guests, even if they could have come in by the sign-in page.
- The browser remembers a link guest for 24 hours, as the guest door does.
- With no message to guests, the welcome note takes its place.
- The message is for the whole environment. A space has its own welcome note already.

## Open questions for Thomas

New, from his answers:

1. **What does "configurable" cover?** Blocks the switches in step 4.
   - (a) The owner writes the message and turns the optional parts on or off. The order is fixed. **Lean.**
   - (b) That, and a template sets how it starts. Useful when many environments are made the same way; more to build in the template format.
   - (c) That, and the owner arranges the parts too. Home has no arranging for anyone today, so it would be new for all.
2. **How is a module's own "thing to try" worded?** Blocks the modules' half of step 5.
   - (a) Each module brings one line of its own, such as "Go through the trip day by day". It reads well; each module needs a one-line change. **Lean.**
   - (b) Core says the same for all: "See what is in Itinerary". No module changes, but it is dull.

Still open from before:

3. **Should a guest see what is on today and this week?** Decides step 7.
   - (a) Not in the first build. **Lean.** It can be one of the owner's switches later.
   - (b) Yes, from the spaces they may enter. It makes a demo look alive, and it is more privacy work.
4. **May guests change things on the demo server?** Blocks setting it up.
   - (a) Yes, cleared every night. An owner turns it on for guests in Roles, and nothing is built. Voting stays off. **Lean.**
   - (b) No, look only.
5. **Do guests replace the shared demo login?** It was decided on 2026-11-06 and is not built. Blocks nothing here.
   - (a) Yes, drop it. One way in, and no known password. **Lean.**
   - (b) Keep both. The login shows a member's Today, with things that need you, but every visitor shares it.

**Not asked, for later:** what a guest who likes it does next, such as making an account from this page.
