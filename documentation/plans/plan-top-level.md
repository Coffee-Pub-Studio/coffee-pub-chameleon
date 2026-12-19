# Top Level Plan

**Audience:** Thomas, who decides what the level above any one space is for, and whether it grows. Then, only for what he takes: experience-design (Home and the destination pages), server-development (any new cross-space read and its checks in `tools/`), and the module agents for Calendar, Timesheets and Invoices (each module's own page).

**Status:** An evaluation for Thomas to react to, 2026-12-19. Thomas answered four questions the same day: two are decided (2 and 4), two are not picked (1 and 3), and the planner's lean, option A, is not taken. The next planning step is the information architecture across levels (new question 10). See Decisions. Everything else here is not decided. Drafted by product-planner from Thomas's words of the same day, relayed by the project manager: "I am toying with what to do with the top level area. Right now it is an empty promise. Now that we are serving user-focused experiences, I am wondering if we CONSIDER (not decided): Calendar (changing it to be specific to the user, not just global), Activity Feed (the stream of what has changed and by who), the Dashboard (our current homepage), Time (across all projects for the user), Budget (across all projects for the user), Invoices (across all projects for the user), a master view of projects. I am thinking about this as if the environment is the company, and a user belongs to one or more projects." He asked for "an honest evaluation as to if it makes sense", and pointed to a gallery of dashboard designs (muz.li, "50 Best Dashboard Design Examples for 2026"). Read as code only, against `main` at `fb846a1d`; nothing was run and no page was looked at live for this plan.

**What was read.** Plans: [plan-home-vision](plan-home-vision.md), [plan-today](plan-today.md), [plan-home-lobby](plan-home-lobby.md), [plan-dashboard](plan-dashboard.md), [plan-environments](plan-environments.md), [plan-phone-app](plan-phone-app.md), [plan-primary-nav](plan-primary-nav.md), [plan-two-zone-nav](plan-two-zone-nav.md), [plan-space-calendars](plan-space-calendars.md), [plan-timesheets-invoicing](plan-timesheets-invoicing.md). Code: `server/today.js`, `server/destinations.js`, `readableSpacesOf`, `userIsIn`, `refScope`, `hiddenFor` and `GET /api/modules/:id/spaces-data` in `server/index.js`, `destinationTools()` in `public/primary-nav.js`, the manifests of Calendar, To-do, Budget, Timesheets and Invoices, `modules/calendar/src/calendar.js`, `modules/invoices/src/invoices.js`, and `templates/*.json`.

**About the dashboard gallery.** It is visual inspiration: hierarchy, cards in a grid, restrained colour, soft edges. It is not evidence about what a person should see across their projects. Its fifty examples are mostly single-subject (finance, health, analytics), none shows one person's view across several projects with per-project access, and most show figures with nothing to do about them, which is the trap Thomas already named on Home ("42 finished: what am I supposed to do with this?"). Its looks can inform Home's visual pass (plan-home-vision decision 10); it cannot settle any question below.

## The short answer

The top level is not empty; it is thin in places and mostly already built. Home is Today plus a card per space with a project overview, and the top bar already carries Calendar, Map and To-do pages that read across a person's spaces. Of the seven pieces, three already exist (the dashboard, a cross-space calendar, a master view of the person's projects), one is planned inside Home (named changes, in place of a separate feed), and three are money and time pages that only a business environment with Timesheets or Invoices turned on would use, and no bundled template turns those two on. The "environment is the company" framing fits the Projects template and a travel business, and does not fit Gaming, Social, School, Education or Mentoring. The planner's honest lean is to do less: finish what Home already promises, add a list view of the spaces, and keep money off the top level until a real business asks for it. Option A below.

## What the top level is today

The top level is everything a signed-in person reaches outside a space. All of it is per environment: an environment is its own store, its own people and its own accounts (plan-environments, "The model"), so nothing ever reads across environments.

- **Home** (`/`, `public/space.html` and `public/today.js`). Where signing in lands. The greeting and summary, one next step with **Then** lines, **This week** (seven days across the person's spaces), and one card per space ordered by attention, each with its module buttons and an **Overview** link to `/?overview=<space id>` (plan-home-vision, "Built so far"). The chat, the Modules column and its tiles left Home on 2026-12-18 (plan-home-vision decision 9).
- **Today's read** (`GET /api/today`, `server/today.js`). Already cross-space and already per person: `next`, `needs` (overdue, due, votes, asks), `on`, `week`, `changed` (counts by space and module, with up to three names of who), `notices`, and a `spaces` row each with phases, pace, facts (such as Budget's spent of target), `doors`, `needs`, `changed` and `finished`. Brief me says it in a paragraph (`POST /api/today/brief`). An agent has its own narrower read (`GET /api/agent/today`: no space rows, no notices).
- **Destinations** (`server/destinations.js`, `public/destination.html`). Pages in the top bar's left zone: Calendar (`/calendar`), Map (`/map`) and To-do (`/todo`), each shown while an owner's switch is on (`showCalendar`, `showMap`, `showTodo`). A module takes part by declaring a `main` or `panel` part in `surfaces.destination`; the host names the destinations, never a module. Every bundled template but Social turns the Calendar destination on.
- **Module environment pages** (`surfaces.page` at environment scope). Calendar, To-do and Invoices have one. Invoices' environment page holds Clients and Rates only, not invoices.
- **The bell** (notices) and, on a phone, the app bar Thomas decided on 2026-12-19: Today, the Home word, Add, Inbox, Me (plan-phone-app decision 6).
- **The Lobby** (`lobby`, every member in it) is a space, not the top level; its chat left Home.

**What is already cross-space, and under what sight.** Every cross-space read goes through one rule: a person sees a space only if they are a member and may enter it (`userIsIn`: `space.members` includes them, and `spaceAccess.mayEnter`), the module is on there, and their role may read that module there (`readableSpacesOf`, then `refScope` per space). Hidden fields (`guards.hidden`, `hiddenFor`) keep a module's guarded fields from guests only. Two consequences matter for this plan:

1. **An owner sees nothing of a space they are not a member of** in Today, the Calendar destination, the To-do destination or any `spaces-data` read. Owner rights do not widen membership. A company-wide view for an owner is therefore new sight, not a new page.
2. **Money follows each module's own read permission, per space.** Budget's `view` is on for members by default, so every member reads a space's costs. Timesheets' `view` is on for members, so every member reads everyone's hours. Invoices' `view` is off for members and on for moderators; its clients and rates are owners' and the admin's only (plan-timesheets-invoicing decision 7).

**Per-space data the money pieces keep** (read as code only):

| Module | Kept per space | Cross-space today | In templates |
|---|---|---|---|
| Calendar | `event` objects, dated; the environment's own events; each person's own other calendars (`external`) | The destination shows the environment's events, every space the person is in, and their own calendars | Every template; its destination is on in all but Social |
| Budget | `cost` objects (`planned`, `actual`, `paidBy`, `billable`); the space's own currency (`space.budget.currency`) | Only the fact "spent of target" on each Home card | Gaming, Education, Mentoring, Projects, Travel |
| Timesheets | `time` entries (`day`, `minutes`, `billable`, `byKey`) | None; space scope only, no page | None |
| Invoices | `invoice` per space; clients, rates and the counter for the environment | The environment page shows Clients and Rates, not invoices | None |

## Is "the environment is the company" right?

It is right for one shape and wrong for most. An environment is "one group" (plan-environments), and the templates say what group:

| Template | What the environment is | What the top level is for there |
|---|---|---|
| Projects | A studio, a team, a business | The person's work across projects; an owner may want the portfolio and money |
| Travel | A family or friends, or a travel business ("for yourself, your family, your group, or your business") | The next trip, what must be booked; money is per trip and per currency |
| Gaming | A gaming group | The next session; no money, no time |
| School | A school or a class | Homework due across classes; no money |
| Education, Mentoring | A learning group, a mentoring programme | Next sessions, steps due; no money |
| Social | A place to hang out | Who is around; almost nothing else |

So the frame that fits every template is **the person's view across their spaces**, which is what Home already is. A company view (money, every project, invoices) is a Projects or business add-on, and should be one only where a template or an owner turns it on. plan-home-vision already proposes that Home differs by template (`homeView`, its question 6, not decided); any company pieces would ride on that rather than on a second dashboard.

## Each piece, honestly

Verdicts are the planner's lean, for Thomas to take or reverse.

### Calendar, made the person's own

| | |
|---|---|
| Job | "What is on for me, across everything", in one place |
| Who | Members, moderators, owners; guests have no top level |
| Exists | The Calendar destination already shows only the spaces the person is in, plus the environment's own events and their own other calendars, with a filter per space (`hiddenSpaces`), and To-do's due tasks as a panel (`inCalendar`). Home's **This week** shows the person's next seven days. |
| Missing | "Only events with me": a Calendar event has no people on it, so nothing can say an event is mine. The environment's own events show to everyone. |
| Cost | A filter that hides the environment's events: small, module lane. People on events: a stored-data change in Calendar, a form field, and every event needs someone to fill it. |
| Belongs | Top level (it is already there) |
| Verdict | **Mostly exists.** What "global" means to Thomas decides the rest (question 5). If it means "I see all events in my spaces, not mine", people on events is a Calendar plan of its own, not a top-level plan. |

### Activity feed

| | |
|---|---|
| Job | "What changed, and who did it" |
| Who | Everyone; most useful to a leader across several spaces |
| Exists | Today's `changed` (per space and module: added, changed, and up to three names), "N new since Tue" on each card, the bell's notices. Named objects in "what changed" are planned as plan-home-vision phase 6 and Thomas's want in #1823. |
| Missing | An object's words in a change line, which needs the same read checks as opening the object. |
| Cost | A new core read that walks records by `updatedAt` and `by` and checks each one through `refScope`; a feed of every change in every space is the most expensive read on the page. |
| Belongs | Inside Home and the overview, by space, not as a separate stream |
| Verdict | **Don't build as a page; finish it on Home.** The Today plan Thomas approved lists "A feed of every change" under "Left out, on purpose", and his own goal on 2026-12-18 was status that is "always there and relevant", not a stream to scroll. A feed is the stream of text he said he has to scroll up through. Question 6. |

### The dashboard (today's Home)

| | |
|---|---|
| Job | Land, see what needs me, decide where to go |
| Exists | Home, as above, with its vision plan and a series of decided passes |
| Belongs | It is the top level |
| Verdict | **Keep; it is the top level.** Not a separate piece. Any of the others either becomes part of Home or a destination beside it. A second dashboard beside Home would split the one place a person lands, which plan-today decision 1 settled ("One place to land, not two"). |

### Time across the person's projects

| | |
|---|---|
| Job | "Log this week's hours for all my jobs in one grid", and "how many hours have I done this week" |
| Who | A member who logs hours in several spaces; a moderator or owner fixing anyone's (`manage_any`) |
| Exists | Timesheets keeps `time` entries per space with `byKey` and `minutes`. Its summary maps `minutes` and `person` (`SUMMARY_FIELDS`), so the objects search can already read them across spaces under refScope. No page outside a space. |
| Missing | An environment page (the manifest's `scope` gains `environment`, and a page or a destination part), and a week grid across spaces. |
| Cost | Module lane for the page; core only if it becomes a destination (`DESTINATIONS` names the host's destinations, so a fourth is one line and its owner switch). Sight is the existing rule, the person's own entries only. |
| Belongs | Top level, if used: logging across projects is exactly the job a space cannot do |
| Verdict | **Later, and the strongest of the money and time pieces.** It is the one cross-project view that does a job no space can. But Timesheets is in no bundled template, and nobody has asked for it from use yet. Build it when a real person logs hours in two or more spaces. Question 7. |

### Budget across the person's projects

| | |
|---|---|
| Job | "How much have I spent across trips this year", or an owner's "how are all projects against budget" |
| Who | A member for their own; an owner for the portfolio |
| Exists | Budget's "spent of target" fact on each Home card and on the overview. |
| Missing | Any sum across spaces. Each space has its own currency and Chameleon does not convert currencies (plan-timesheets-invoicing), so a total across a EUR trip and a USD trip cannot be said; it can only be listed per currency. A portfolio across spaces the owner is not in needs new sight (see "What is already cross-space"). |
| Cost | A cross-space read of costs per currency (objects search with `has=amount` already reads one space at a time); for owners, a new sight rule. |
| Belongs | In each space, where the target and the decisions are; at most a line per space on Home, which exists |
| Verdict | **Don't, for now.** A member's spending is a per-trip or per-job decision, Home's card already shows it, and a number across currencies would be invented. An owner's portfolio is a real job for a business, and waits on the owner-sight question (question 4). Question 8. |

### Invoices across the person's projects

| | |
|---|---|
| Job | An owner's "what is unpaid and overdue, across all clients" |
| Who | Owners and the admin only (decision 7 of plan-timesheets-invoicing keeps the business's data from moderators); never members |
| Exists | Invoices' environment page (Clients and Rates); invoices are kept per space. |
| Missing | A list of every space's invoices with their state and due day. |
| Cost | Module lane for the view on Invoices' own page, plus the owner-sight rule if an owner is not in every space where invoices are sent. |
| Belongs | Invoices' own environment page, for owners; not the person's top level, since members never see invoices |
| Verdict | **Later, inside Invoices, not at the top level.** It is a real job for a business, and it belongs to one module that already has a page for the whole business. Invoices is in no bundled template; build it when someone sends invoices from more than one space. Question 9. |

### A master view of projects

| | |
|---|---|
| Job | "All my projects on one screen, compared": a leader over several projects scanning status, pace and what needs them |
| Who | Anyone with several spaces; an owner who wants every space, including ones they are not in |
| Exists | Home's cards are this view for the person's own spaces, ordered by attention, with phase, pace, needs, finished and faces; Manage's Spaces lists every space for owners, as administration, with no status. |
| Missing | A dense form: one line per space with the same facts in columns, so ten projects compare at a glance. Every space for an owner who is not a member is new sight. |
| Cost | A list view of the cards Home already draws, from the same `spaces` rows: page only. Every space for an owner: a new core read with its own sight rule. |
| Belongs | Home, as a second view of the same cards |
| Verdict | **Build small: a list view on Home.** The data exists and the job is real (Thomas: "If I'm a leader over seven projects"). A separate page would duplicate Home. Question 3; the owner part is question 4. |

## The options

### A. Do less: Home is the top level, finished (the planner's lean)

Home stays the one place a person lands. The top bar keeps Calendar, Map and To-do. Added: a list view of Home's cards (the master view), and the named change lines already planned on the card and the overview (plan-home-vision phase 6, #1823) in place of an activity feed. Calendar stays as it is until Thomas says what "global" means (question 5). Time, Budget and Invoices stay inside their spaces, with Time and Invoices recorded as later, each behind a real user.

- **Costs:** one page step (the list view) and the phase 6 work already planned. No new sight.
- **Risks:** the top bar still feels thin to Thomas, if "empty promise" meant the bar. It does not answer an owner who wants the whole business.
- **Access:** none new. Everything reads through `readableSpacesOf` and `refScope` as Today does.
- **Phone:** nothing new; the app bar Thomas decided (Today, the Home word, Add, Inbox, Me) already holds it, and the list view is a wide-screen view.

### B. The person's work across spaces

A, plus two destinations beside Calendar and To-do: **Time** (the person's own week of hours across spaces, from Timesheets) and **Activity** (named changes across spaces, newest first). Money only on owners' own pages (Invoices' environment page gains All invoices).

- **Costs:** one core step to add destinations (`DESTINATIONS` gains `time` and its switch), Timesheets' environment scope and page (module lane), a core read for named changes with a per-object `refScope` check (size M to L, and the most expensive read so far), Invoices' view (module lane).
- **Risks:** Activity is the stream plan-today left out on purpose and Thomas described scrolling through; it competes with Home's "new since" and the bell, so a person has three places that say what changed. Time is built before anyone logs hours. Destinations need a place on a phone, where the decided app bar has none, so they would sit under Me or be marked desktop.
- **Access:** the existing rule for Time (own entries) and Activity (each object through `refScope`, so a change in a module the person cannot read there is never named). No owner sight.

### C. The company dashboard

B, plus a company page for owners: every space in a master view whether or not they are a member, money across spaces (Budget per currency, Invoices unpaid and overdue, Timesheets hours by person and by project), and an activity feed across the whole environment.

- **Costs:** a new sight rule in core, "an owner reads every space's rows in these views", with its own checks; per-currency sums; a template switch so Gaming, Social, School and the rest never see it. Size L across server and pages.
- **Risks:** privacy. Today an owner of a Travel environment does not read the money of a trip they are not on; C would change that for every environment where the owner is a parent or a friend, not a manager. It is the dashboard most likely to show figures with no action under them. It duplicates Home for the owner.
- **Access:** new. Owner rights would widen past membership for the first time. That is a decision about the product's privacy model, not about a page.

**The planner's recommendation: A, now.** It costs least, needs no new sight, and finishes the promises Home already makes. Take the Time destination from B only when a real person logs hours across spaces, and Invoices' All invoices only when someone sends invoices from more than one space. Leave C unbuilt unless Thomas wants owners to see inside spaces they are not in, which should be decided on its own (question 4) before any page is drawn for it.

## Decisions

Thomas, 2026-12-19:

1. **An owner sees only the spaces they are in** (question 4, option a). Membership stays the rule for every cross-space view. This rules out option C's company dashboard, which needs an owner to read spaces they are not in.
2. **The environment is not framed as "the company"** (question 2). In his words: "Company is just the 'entity' that holds a collection of users." This is closest to option (a), but the options' wording did not match his, so his words are the record.

Not picked, in his words:

- **Question 1, what the top level is for.** "We are trying to determine what the top level is for... we need to think through the larger model and information architecture. Right now it serves as a project switcher and a path into settings/profile/notification. The sidebar is the nav for project level. My thought might possibly make sense one level up." The planner's lean, option A (do less), is not taken. Options A, B and C stay as the evaluation, but none is chosen.
- **Question 3, the master view.** "my thought was it would be a dedicated view that spans all of the users projects and gives them insights specific to the work to be done." This is neither the list view of option (a) nor a copy of Home's cards. It waits on question 10.

**Next planning step:** an information-architecture model across the levels (environment, space, canvas, module): what each level's navigation is for, where the project switcher, settings, profile and notifications sit, and what the sidebar does at each level. Then a dedicated cross-project view with insights on work to be done. It fits what Today already reads (`GET /api/today`); how it relates to Today and Home is not decided.

Decisions from other plans that bind it:

- One place to land, not two: Today is the middle of Home (plan-today decision 1).
- The chat, the Modules column and the tiles left Home (plan-home-vision decision 9).
- Home's visual design is paramount, and uses only data that exists (plan-home-vision decision 10).
- The phone's app bar is Today, the Home word, Add, Inbox, Me (plan-phone-app decision 6).
- Only owners and the admin read the business's environment data in Invoices, Timesheets and Budget (plan-timesheets-invoicing decision 7).
- An environment is one group, its own store, its own accounts (plan-environments).

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| The person's view across spaces | `GET /api/today`, `readableSpacesOf`, `refScope`, `objectRows`, `copySight` | (1) use it | Every option starts from it |
| A master view | Home's `spaces` rows and cards (`public/today.js`); the shared view switch behind `host.ui.viewSwitch` | (1) use the rows; (2) if the switch cannot be drawn on a core page, make it shareable once | Same data, a second shape |
| A new top-level page | `DESTINATIONS` and `surfaces.destination` (`server/destinations.js`, `public/destination.html`), with an owner's switch per destination | (2) extend core once: one line per destination; the module draws the page | Calendar, Map and To-do already work this way |
| Person's calendar | The Calendar destination, `hiddenSpaces`, `external` calendars | (1) use it; (3) people on events would be Calendar's own | Only Calendar holds events |
| Named changes | `changed` with `updatedAt` and `by` (`server/today.js`) | (2) extend core once, as plan-home-vision phase 6 plans | One read for Home, the overview and any feed |
| Time across spaces | Timesheets' summary (`minutes`, `person`), the objects search | (1) for the read; (3) the week grid in Timesheets | Only Timesheets logs hours |
| Budget across spaces | Budget's fact on each card; `has=amount` | (1) as it is; nothing new | No sum across currencies exists to reuse |
| Invoices across spaces | Invoices' environment page | (3) in Invoices | Only Invoices has invoices |
| Owner sight over every space | Nothing: owner rights never widen membership | (2) a new core rule, only if question 4 is (b) or (c) | One rule, read by every cross-space view, never per module |

## Left to build, in order

Only for option A, and only once Thomas has answered questions 1 and 3. Each is one builder, one pass, a try build unless Thomas names another kind.

1. **The list view on Home** (experience-design, size S, page only, core lane since it is `public/`). A switch between Cards and List on Home; List draws one line per space from the same `spaces` rows, with name, phase and pace, needs, new since, finished this week and Budget's fact, in the read's order, each line opening the overview. Remembered per browser. Hidden on a phone.
2. **Named changes** are plan-home-vision phase 6 and #1823, already planned there; nothing is added here.
3. **Calendar**, only if question 5 is (b): a Calendar plan of its own (people on events), drafted when asked.

For option B, after A: 4. destinations gain `time` (server-development, size S, core); 5. Timesheets' environment page with the person's week (the Timesheets module agent, size M); 6. the Activity read and page (server-development size M to L, then experience-design size M); 7. All invoices on Invoices' page (the Invoices module agent, size S). Option C needs question 4 settled and a plan of its own.

## Verify

- Step 1 seen live in headless Chromium at 1920, 1280 and 1000 px with a seeded environment of at least seven spaces, light and dark: the list shows the same spaces, in the same order, with the same figures as the cards; a space with nothing for the person is a quiet line; at 390 px the switch is not offered.
- Any new read (B or C) by `tools/check-today.mjs` or its own check: a space the person is not a member of gives no line; a module their role cannot read there names nothing; a guest gets 403; an agent gets nothing it would not get from `GET /api/agent/today`. For C, an owner who is not a member sees the space only in the views question 4 allows, and a member never does.
- Not checkable here: whether the top level stops feeling like an empty promise, which only Thomas using it can tell. No LiveKit call is involved.

## Open questions for Thomas

Each has the planner's lean. Questions 2 and 4 are answered (see Decisions); questions 1 and 3 are not picked and wait on question 10, which blocks step 1; the rest block only their own piece.

1. **What is the top level for?** (a) The person's view across their spaces, everywhere: option A. (b) The person's view, plus owners' business pages where a module has them: option B. (c) A company dashboard for owners: option C. *Lean: (a), because every template has a person and only some have a company.* **Not picked** (2026-12-19); the lean is not taken. See Decisions and question 10.
2. **Is the environment "the company"?** (a) No: the top level is the person's view, and its words follow the template, as Home's do. (b) Only for the Projects template, through plan-home-vision's `homeView`. (c) Yes, in every template. *Lean: (a), with (b) if Thomas takes C later; Gaming, Social and School are not companies.* **Answered** (2026-12-19), in his words: "Company is just the 'entity' that holds a collection of users." Closest to (a).
3. **The master view of projects.** (a) A List view of Home's cards, same data, one line per space. (b) A separate page with its own columns. (c) Nothing; the cards are enough. *Lean: (a), since the data exists and a separate page duplicates Home.* **Not picked** (2026-12-19); his thought is a dedicated view of all the person's projects with insights on the work to be done. Waits on question 10.
4. **May an owner see inside spaces they are not a member of, from the top level?** (a) No: membership stays the rule for every cross-space view. (b) Yes, everything their owner rights allow. (c) Status only: name, phase, pace and counts, never objects or money. *Lean: (a) now; (c) if Thomas wants a portfolio, since it gives the overview without opening a trip's money to a parent or a friend who set up the environment.* **Decided: (a)** (2026-12-19).
5. **What should "my calendar" mean?** (a) The spaces I am in, the environment's events and my own calendars, as the Calendar destination already shows. (b) Only events I am part of, which needs people on Calendar events (a stored-data change in Calendar). (c) (a), with the environment's own events off by default. *Lean: (a), and Thomas tries the destination with "global" in mind; if he meant (b), it becomes a Calendar plan.*
6. **The activity feed.** (a) No page: named changes on Home's cards and the overview, as plan-home-vision phase 6 and #1823 already plan. (b) A top-level Activity page, newest first, across the person's spaces. (c) Both. *Lean: (a), since plan-today left a feed of every change out on purpose and Thomas wants status always there, not a stream to scroll.*
7. **Time across projects.** (a) Later: built when a real person logs hours in two or more spaces. (b) Now, as a Time destination with the person's own week. (c) Never at the top level; hours stay in each space. *Lean: (a); it is the strongest money or time piece, and Timesheets is in no template yet.*
8. **Budget across projects.** (a) Not at the top level; each card's "spent of target" stays. (b) Owners only, summed per currency. (c) Everyone, their own spaces, summed per currency. *Lean: (a), since spaces have their own currencies and Chameleon does not convert them.*
9. **Invoices across projects.** (a) Not now; when someone sends invoices from more than one space, an All invoices view on Invoices' own page, for owners. (b) Now, on Invoices' own page. (c) A top-level page. *Lean: (a); members never see invoices, so it is not a top-level piece.*
10. **The information architecture across levels.** What is each level's navigation for: the environment (the project switcher, settings, profile, notifications), the space (the sidebar as the project-level nav), the canvas and the module? Where does each of those sit, and what does the sidebar do at each level? Thomas's thought is that the sidebar's job "might possibly make sense one level up". Then a dedicated cross-project view with insights on work to be done: how does it relate to Today and Home (the same page, a second view, or a destination beside them), and what insights does it carry, given plan-today's rule that a figure needs something to do under it? (a) Model the levels first, then place the cross-project view in the model. (b) Draw the cross-project view first and fit the navigation around it. (c) Treat the cross-project view as Home's next pass and leave the navigation as it is. *Lean: (a), since Thomas named the larger model as the thing to settle first, and the view's place (Home, Today or a new page) follows from what each level's navigation is for. Not decided.*
