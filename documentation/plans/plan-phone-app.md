# Phone App Plan

**Audience:** Thomas, who decides what a phone is for in the product, how far the phone goes (a companion or a first-class
way in), which phone jobs come first, how templates and modules choose what a phone shows, what interrupts a person, and
which road leads to a dedicated app. Then the sessions that would build it: experience-design (the phone shell, Today and
the Inbox on a phone, the Add sheet, the "open on a computer" card), server-development (the manifest field, the template
block, the notification model, Web Push, the checks), each module agent (one manifest line per module), quality-assurance
(each step, and the device pass with Thomas), content-manager (the documents once steps land).

**Status:** decided, ready to build, 2026-12-19, by product-planner. Updated 2026-12-20: the step 5 drawings of
plan-phone-experience (shared sheets and bars) were approved for building (decisions 15 to 21). **Built, read as code by content-manager on 2026-12-23 (none tried on a real phone):** step 1's foundations (`host.screen` and the touch rules, #1858; one history entry for each sheet, #1861; the shared phone pieces, the action bar, the bottom sheet, the full-width banner and the offline banner, #1908); step 2 (`surfaces.phone` and its install checks, #1855); step 3 (every bundled module declares its mode, #1855); step 4 (a `desktop` module left out on a phone and the "made for a bigger screen" card, #1865; **Send to my computer** is not offered yet); step 5 (a template's `phone` block, #1857, which no page reads yet); step 9 (the installable web app, #1863). **Not built:** step 6 (the app bar and Today on a phone), step 7 (the Inbox), step 8 (quick add), steps 10 to 12 (notifications, offline read). Documented in [architecture-overview](../architecture/architecture-overview.md), "The phone", and [api-module-sdk](../api/api-module-sdk.md), "The screen and the phone". All fourteen questions are Thomas's
decisions (1, 3, 6 and 10 on 2026-12-18; 2, 4, 5, 7, 8, 9, 11, 12, 13 and 14 on 2026-12-19; see "Decisions"). No
question is left open.
From Thomas, 2026-12-18, typed: "We need to start thinking through having
specific mobile experiences set in our templates. Phones should not have the same features and functions implemented as a
degraded desktop experience." Then: "Yes, have the planner write the phone plan. We need a dedicated, amazing phone
experience. Look for best practices. Keep in mind that what someone does on a phone is different than what we do on a
computer. Also, this will be the gateway to a dedicated app."

**Why a new plan, not more of the old one.** [plan-phone-experience](plan-phone-experience.md) (draft, 2026-10-30, with
decisions 1 to 16) is about the shape of one space on a phone: the width and touch rules, back and history, the shared
sheets, the space's bottom bar (decision 16), the keyboard, offline and each module's phone treatment. It is already
1,000 lines and its decisions stand. What Thomas asked for now sits one level above it: what a person does on a phone
across all their spaces, how a template chooses its phone experience, how a module says what it is on a phone, which
events reach a phone that is in a pocket, and how the phone web app becomes a dedicated app. That plan's question 13
already suggested notifications get "its own plan"; this is it, and more. So this plan is new, builds on that plan and on
[plan-ios-app](plan-ios-app.md) without repeating them, and says below each place where it differs from them and why.

**How to read the claims.** **[repo]**: read in this repository on 2026-12-18 at `cdc34d63`, with the file named.
**[plan]**: from another plan, named. **[source]**: from a source in "Sources", opened on 2026-12-18 unless it says
otherwise. **[own]**: the planner's own knowledge of Apple's and Google's design guidance, not checked against a page
today. **[assumption]**: what the planner believes about our users, for Thomas to confirm or correct. Nothing here was
tried on a real phone.

## What it is today

### What other plans already decided for phones

- **[plan] plan-phone-experience**, decisions by Thomas on 2026-11-01 and 2026-11-03: the shape comes from the width and
  the touch rules from the input (decision 1); a phone held sideways gets the compact shape (2); sheets push one history
  entry each and back from a space goes Home (6); menu entries before long press (7); the phone foundations come before
  the object window (8); members and guests phone first, planning and admin desk first but usable at 390 px (9); Home,
  Set up, Profile and sign in made for the phone, Manage and the host console usable only (10); some things are not
  offered on a phone, hidden rather than disabled (11); every module gets the phone treatment (12); offline says so, keeps
  what is unsaved and caches nothing (15); **in a space the bottom bar is four module buttons and a switcher, and the
  call is in the top bar, never a bottom-bar button** (16). Steps 3 to 6 of that plan (foundations, history, the shared
  sheets, the navigation) are not built.
- **[plan] plan-left-nav-layout** (built as a try build, 2026-12-04): wider than a phone a space has a left nav; on a
  phone the nav is a drawer behind the space's name, with the workspaces and Leave, and the bottom tabs are the picked
  workspace's modules with Chat, Start (Join), Online and the "...". Decision 16's bar is still not built.
- **[plan] plan-home-vision** (vision, 2026-12-18): Home is project cards with a week strip, a hero (one next step) and
  module buttons, with a project overview behind each card (decisions 1 to 14). Its phone sketch is one column with a
  bottom bar ("Home | Calendar | To-do | ..."). Its question 6 asks whether Home differs by template through a `homeView`
  block, with Travel and Projects first; not decided. Open follow-ups #1829 (the week strip is long on a phone) and the
  "Then" rows (#1849, built).
- **[plan] plan-today** (decided 2026-12-16, phases 1 to 3 and 5 built): `GET /api/today` answers `{ day, next, needs, on,
  start }` and more per space; a module's manifest says what it puts on Today with a `today` block on a kind (To-do's
  `"today": { "due": true, "finished": "doneAt" }` in `modules/todo/module.json`); **Brief me** gives a person's Today in
  words.
- **[plan] plan-ios-app** (draft, nothing decided): four roads to an iOS app, with a lean for the installed web app now,
  then a thin hand-rolled shell; a push relay question (its question 9); "Open in the app"; device tokens.

### What the code does on a phone today

- **Width, not purpose.** `public/space.js`, `public/nav-bar.js` and the SDK ask `matchMedia('(max-width: 640px)')`
  [repo]. Every module that shows on a desktop shows on a phone, in its own narrow layout; none says what it is for on a
  phone, and the module manifest has no field for it (the manifest's fields in [api-modules](../api/api-modules.md):
  `surfaces.canvas`, `surfaces.page`, `surfaces.keyed`, `surfaces.destination`, no `phone`) [repo].
- **Templates say nothing about phones.** `FIELDS` in `server/templates.js` is `id`, `name`, `description`, `version`,
  `words`, `home`, `icons`, `lobby`, `modules`, `call`, `workspace`, `phases`, `phaseMeasure`, `reactions`, `iconSet`,
  `spaceDefaults`, `starterSpaces`, `settings` [repo]. plan-phone-experience's question 27 proposed a `phoneDefault`
  field (the four bar modules); it is not built.
- **The installed app.** `GET /manifest.webmanifest` (`server/index.js`) gives the environment's name, `start_url: '/'`,
  `display: 'standalone'`, a fixed `#0e1a2b` colour (not the theme's tokens), and icons at 192 and 512 px and an SVG, all
  `purpose: 'any'`; no `id`, no `maskable`, no `shortcuts`, no `share_target`. Only `public/space.html` and
  `public/diag.html` link it [repo]. `public/sw.js` caches nothing and has no `push` or `notificationclick` handler
  [repo]. `describeInstall()` in `public/space.js` shows an install hint ("Add to your home screen for a full-screen
  call: Share, then Add to Home Screen.") [repo].
- **Notifications stay in the open page.** `host.notify` and `host.schedule` store notices per person (up to 50), listed
  by `GET /api/notifications`, sent on `/api/notifications/stream`, shown as toasts and counts (the bell) [repo,
  `server/module-hooks.js`]. A stored notice has `module`, `spaceId`, `title`, `body`, `at`, `read`, and for core's own
  notices `href`, `about` (a comment's object) and `group` with `count` (a new notice of the same group replaces the
  unread one and counts) [repo]. A module's notice carries no pointer to its object [repo]. Nothing uses the Push API,
  the Notification API, the Badging API or `navigator.share` [repo]. The server sends no email [repo].
- **Links into an object.** `/modules/<id>?space=<id>#ref=<json pointer>` opens a module's own page at an object
  (`public/space.js`, line 7521) [repo]. plan-object-window proposes `#object=<module>.<kind>.<id>` to replace `#ref=`
  (draft, not built) [plan].
- **History.** Home and a project overview push and pop entries (`openOverview`, `popstate` in `public/space.js`)
  [repo]; a space's sheets do not (plan-phone-experience step 4, not built).
- **Checks for phones.** `tools/check-phone-targets.mjs` (44 px controls at 375 px with touch), `tools/check-touch.mjs`
  (16 px fields at 390, 360 and 844 by 390 with touch emulation), `tools/check-narrow.mjs` (layout rules at narrow sizes)
  [repo]. Nothing checks 430 px.
- **Things a person might send from a phone.** `actions.provides` in a manifest declares actions with typed `input`
  fields (`string`, `text`, `date`, `number`, `ref`, `object`) that the action bus, the AI and agents already use
  (`host.actions.list`, `host.actions.request` in `public/sdk/host.js`) [repo]. That is the nearest thing core has to a
  "quick add" form.

## What people do on a phone, and what stays at the desk

Our users are small groups: a trip with family or friends, a project with a small team, a class, a game group
[plan, plan-phone-experience "How common each layout is"]. Nothing in the product counts how people use it yet (that
plan's step 0 is not built), so every row below is **[assumption]** unless marked, for Thomas to confirm or correct.

### Jobs on a phone

| Job | A trip | A project | How often, guessed | What exists |
|---|---|---|---|---|
| **Triage: what needs me** | Pay my share, vote on dinner, confirm a booking | Answer a question, unblock a task, approve a change | Several times a day, under a minute | Today's `needs`, the bell's notices |
| **Glance at today and the next step** | Where we go next, when the flight leaves, the weather | What is due, what I said I'd do today | Every morning, and on the move | Today's `next` and `on`, the hero, Brief me |
| **Answer or approve one thing** | Tap a poll's answer, tick a to-do | Tick a task, accept a date | Often, seconds each | Polls, To-do, delete asks, each module's own view |
| **Quick capture** | A receipt (photo and amount), a place we saw, a note | A note from a meeting, a photo of a whiteboard, a new task | Once or twice a day, on the spot | Budget's add form, Research's photo, To-do's add, Chat; no single Add |
| **Join or follow a call** | Join the group call from the car; listen in | Join the stand-up; mute while walking | Scheduled or when told | The call, decision 16's top-bar call, the call strip (not built) |
| **Notifications that matter** | "The group is on a call", "Vote closes tonight" | "You were mentioned", "Your task is due" | A few a day at most | Notices in the page only |
| **Find a thing** | The hotel's address, the booking number | The latest version of a document, a decision | Several times on a trip | Each module's search (`host.util.text`), no search across spaces |
| **Chat** | Talk to the group | Talk to the team | Many times a day | Chat in each space |

### What stays at the desk

Planning a whole trip or project (Itinerary's days, Project's rounds, phases and goals), arranging (the canvas, layouts,
workspaces, moving many objects), whiteboards, long writing (Documents), set-up (Set up's heavier tabs, Manage, module
configuration, templates, the host console), and anything that needs two things side by side. This matches decision 9
and decision 11 of plan-phone-experience. **[assumption]**: an owner on a trip still needs single edits on the phone
(move one stop, change one date), which plan-phone-experience already keeps.

### What Thomas must confirm

1. That these are the jobs, and their order (question 2).
2. Whether "find a thing" across all spaces is a phone job worth a search of its own, or each module's search is enough.
3. Whether Chat is the most used phone job (the call and Chat were first in plan-phone-experience's default order).

## Best practices

From the sources (see "Sources") and the planner's own knowledge where marked **[own]**. Each is a practice others
follow, not a law; the thumb zone in particular is a hypothesis about grip, not a measurement of our users.

1. **Design from the phone's own jobs; do not shrink the desktop.** Slack rebuilt its phone app around a few core uses
   instead of carrying the desktop's whole shape (slack.com blog, as relayed; the page was not opened). Microsoft's
   guidance for Teams apps says users "prepare data on desktop but consume and share more data using mobile", and to
   "start with the consumption experience" and then move "some actions from desktop" [source]. Thomas's words say the
   same.
2. **One hand, the thumb, and a bottom bar of three to five places.** About half of people hold a phone in one hand
   (Hoober's research, as reported by Smashing Magazine [source]); controls used most belong in easy reach at the foot.
   Apple's tab bar and Material's navigation bar both hold three to five top-level places, always visible, each a
   noun, with a label under the icon [own]. Baymard's mobile research is the same advice from shopping sites [source].
3. **One thing at a time, sheets over pages.** A phone screen shows one task; detail and short forms rise as sheets
   from the bottom and close by swipe or back [own: Apple's sheets, Material's bottom sheets]. plan-phone-experience's
   principles 3 and 4 already say this.
4. **Short sessions.** A phone visit is often under a minute: open, see the one thing, act, close. The landing screen
   answers "what needs me" without a tap [own; Teams' "consumption first" points the same way].
5. **Notify with restraint.** Interrupt only for what a person must act on soon, group the rest into a digest, respect
   quiet hours, and let a notification open straight onto its object, not onto a home page (Bitrix24's and Pega's
   guidance, as relayed; not opened) [own: Apple's and Google's notification guidance say the same].
6. **The phone's own tools.** The camera and photo library, the share sheet, the phone's date pickers, the system back
   gesture [own]; plan-phone-experience principle 10.
7. **The installed web app on iOS is weaker than a native app.** Web Push works on iOS and iPadOS from 16.4, but only for
   a web app added to the Home Screen, and permission must be asked from a tap [source: WebKit's announcement]. Background
   work and storage are limited (iOS may clear a site's data after a while without use) and home-screen web apps had a
   disputed status in the EU in 2024 [own, plan-ios-app's "To verify" 1 and 2]. Check Apple's current pages before
   relying on any of this.

## The phone shell (built once, in core)

Core stability (CLAUDE.md, 2026-11-19): what is drawn is drawn once, in the shared SDK piece. A module never draws a
bottom bar, a top bar, a sheet or an "open on a computer" card of its own.

### Two levels: the app, and a space

The brief asked for a bottom bar of Today, the current space, Calls, Chat or Inbox, and Me. That **conflicts with
decision 16** of plan-phone-experience, which Thomas made on 2026-11-03: inside a space the bottom bar is four module
buttons and a switcher, and the call is never a bottom-bar button ("the call is not a place a person switches to like a
module"). Three ways to settle it (question 3):

- **(A) Two levels.** Outside a space (Today, the list of spaces, the Inbox, Me) the phone shows an **app bar**; entering
  a space swaps it for decision 16's **space bar**, with a Back to the app in the top bar. Calls are not a tab: a live
  call shows at the top of Today ("3 people in a call, The Salt Crown, Join"), as the Home vision's phone sketch draws
  the hero, and in the space's top bar as decision 16 says. Keeps decision 16 whole. Cost: two bars a person learns;
  the swap must be plain (the space's name and Back at the top). Slack hides its bar inside a channel, which is the
  same idea [own].
- **(B) One app bar everywhere.** The app bar stays inside a space too, and the space's modules become a row of tabs
  under the space's name at the top (the Teams shape [own]). Reverses decision 16: needs Thomas to say so. Cost: the
  space's modules move to the top of the screen, out of thumb reach.
- **(C) Only the space bar.** No app bar; Home on a phone is one scrolling page (Today, then the spaces) as today. Cost:
  the Inbox, Me and a quick Add have no fixed place outside a space.

*Lean: (A),* because it keeps a decision Thomas made, gives the phone's own jobs (triage, glance, capture) a home of
their own, and the space bar stays what it was designed to be.

### The app bar (if (A) or (B))

Four or five places (question 4). The planner's proposal:

```
+------------------------------------------------+
| Today | <Home word> |  (+)  | Inbox (3) |  Me  |
+------------------------------------------------+
```

- **Today**: the landing. The hero (one next step), what needs me, what is on today, live calls first, across every
  space. Drawn from `GET /api/today` as Home's top is now; the week strip collapses to one line (#1829).
- **<Home word>** (Trips, Projects, the template's word): the space cards, one column, ordered by attention, each
  opening its overview, as plan-home-vision draws.
- **(+) Add**: a raised round button in the middle, the one place for quick capture (see "Quick add"). This matches the
  convention plan-phone-experience's question 26 noted, that a round middle button reads as "add".
- **Inbox**: the bell's notices as a page, grouped by space, newest first, each opening its object; its count on the
  tab. The bell in the top bar goes on a phone (the tab replaces it).
- **Me**: Profile, notification choices, quiet hours, Install, sign out, the environment's switch if there is more than
  one.

Each place at least 56 px wide and tall, as decision 16's four; labels always shown; the one in use marked
(`aria-current`). The bar sits above the safe area (`env(safe-area-inset-bottom, 0px)`, decision 14).

### What the shell draws once

| Piece | Where it would live | Who uses it |
|---|---|---|
| The app bar | a new shared piece in `public/` (proposed `public/phone-bar.js`), drawn from a list of places, the way `public/nav-bar.js` draws the bars from its registry | Home, Today, Inbox, Me |
| The space bar | decision 16's bar, plan-phone-experience step 6 | every space |
| The top bar on a phone | the existing primary bar (`nav-bar.js`, `phoneZones()`), with Back when deeper than the bar's places | every page |
| The full-screen sheet and the bottom sheet | plan-phone-experience step 5 (not built) | quick add, an object, pickers |
| The "made for a bigger screen" card | the SDK (`host.ui`), one piece | any module that says `desktop` |
| Swipe | back by the system gesture only (history, decision 6); swipe to close a bottom sheet; no swipe between tabs (it fights maps, whiteboards and lists that scroll sideways) [own] | everywhere |

## How templates choose

A template is data; nothing in code knows which template names which module [plan, plan-home-vision]. A **phone
profile** in the template would choose, from a fixed menu, what leads on a phone. The proposal (question 8):

```json
"phone": {
  "bar": ["chat", "travel", "calendar", "maps"],
  "lead": "next",
  "add": ["budget.addCost", "research.savePhoto", "research.addNote"],
  "hide": ["whiteboard"]
}
```

- `bar`: the space bar's four module ids, in order. This is plan-phone-experience question 27's `phoneDefault`, moved
  here so the phone's choices sit in one block. A module that is off in the space is skipped and the next in the Show
  list's order fills its place (as question 27 proposed).
- `lead`: what Today leads with on a phone: `next` (the hero), `needs` (what needs me) or `on` (today's plan). Travel
  would lead with `next` ("Flight to Lisbon, 08:40, gate B12"); Projects with `needs`.
- `add`: the quick adds the (+) offers, in order, each `<module id>.<action name>` from that module's
  `surfaces.phone.add` (below). The action names in the examples are real entries in today's manifests (Budget's
  `addCost`, Research's `savePhoto` and `addNote`, To-do's `addTask`) [repo].
- `hide`: modules this template never shows on a phone, beyond what each module itself says.

**Tied to `homeView`** (plan-home-vision question 6): if Thomas takes question 6 (a), the phone profile is a part of the
same fixed-menu idea, checked by `FIELDS` and `server/templates.js`'s checks, answered per space by `store.lookOf`, live
like the words (`useLive`). If he takes 6 (c), one Home for every template, the phone profile still carries the four
(`bar`), which decision 16 needs anyway. **Travel and Projects first**, as the Home vision suggests, since they differ
most: a trip in a line toward a date, and a project in rounds.

Proposed content for the two (approved by Thomas, 2026-12-19, question 9):

| | Travel (`templates/travel.json`) | Projects (`templates/project.json`) |
|---|---|---|
| `bar` | `chat`, `travel` (Itinerary), `calendar`, `maps` (decision 16 already) | `chat`, `schedule` (Project), `todo`, `documents` |
| `lead` | `next` | `needs` |
| `add` | a cost (`budget.addCost`), a photo (`research.savePhoto`), a note (`research.addNote`) | a task (`todo.addTask`), a note (`research.addNote`), a photo (`research.savePhoto`) |
| `hide` | `whiteboard` | `whiteboard`, `stream` |

## How modules declare their phone behaviour

### The field

A module says what it is on a phone in its manifest, under `surfaces`, beside `canvas`, `page`, `keyed` and
`destination` (question 5):

```json
"surfaces": {
  "phone": {
    "mode": "view",
    "add": ["addCost"]
  }
}
```

- **`mode`**, one of:
  - **`full`**: made for the phone; everything a person does with it on a phone works there (Chat, Polls, To-do).
  - **`view`**: reading and single small acts (tick, vote, open one object, one edit in the full-screen sheet); the
    planning view is not offered (Itinerary, Calendar, Project, Budget, Maps with its places, Research).
  - **`add`**: no phone view of its own; it is reached only through the (+) and its objects open read only
    (a candidate for a module whose only phone job is capture).
  - **`desktop`**: not offered on a phone (Whiteboard, Stream).
- **`add`**: names of entries in the module's own `actions.provides`. The host draws each action's `input` as a short
  form in the full-screen sheet (a `text` field, a `number` with `inputmode="decimal"`, a `date` with the phone's picker,
  an image from the camera or the library) and sends it through the action bus, as an agent's request already goes.
  No second form language, and an agent, the AI and the phone all add the same way. At most three fields are drawn;
  an action with more required fields cannot be named in `add` (the install is refused with a sentence).

**The rule:** a module never ships a squeezed editor. On a phone a module shows its phone view (`full` or `view`), or
the host's card, never its desktop editor cut to 390 px. Where a module's `view` needs a one-object edit, it uses the
shared full-screen sheet (`host.ui.editor` as a sheet, plan-phone-experience step 5).

### Options for the shape

- **(a) `surfaces.phone`** as above. Fits where the manifest already declares how a module is hosted; reuses
  `actions.provides` for the forms.
- **(b) One top-level word**, `"phone": "full" | "view" | "add" | "desktop"`, with a separate `"phoneAdd"` naming a form
  the module draws itself. Simpler to read; a second way to describe a form, and each module draws its own.
- **(c) Nothing in the manifest**; the template's `hide` and the host's defaults decide. No module work; no module can
  say "I am made for phones".

*Lean: (a).*

### A module that says nothing

Question 6. (a) **Treated as `desktop`** until it declares: honest, but hides it on phones until its agent adds one
line. (b) **Treated as `full`**, as today: nothing disappears, and the squeezed editors stay. (c) **Treated as `view`**
with no add. *Lean: (a)*, with every bundled module declaring in the same step that adds the field, so nothing a person
uses today disappears without a choice made for that module. An uploaded module that says nothing gets the card.

### What the host does with a `desktop` module on a phone

Decision 11 of plan-phone-experience says what a phone does not offer is **hidden, not shown disabled**. This plan keeps
that for the bars and the switcher's list: a `desktop` module is not on them. It adds one case decision 11 does not
cover: a person **reaches** a `desktop` module by a link, a notification or an object's pointer. Then the host shows one
card, drawn once in the SDK:

```
+--------------------------------+
| (icon) Whiteboard              |
| Made for a bigger screen.      |
| Open it on your computer.      |
|                                |
| [ Send to my computer        ] |
| [ Copy link ]   [ Share... ]   |
+--------------------------------+
```

- **Send to my computer** stores a notice to the person themselves (`host`'s own notice, `announce` in
  `server/module-hooks.js`, with `href` set to the link), so it is waiting in the bell when they next open the product
  on a computer. No email: the server sends none [repo].
- **Copy link**, and **Share...** where `navigator.share` exists (the phone's share sheet).
- Question 7 has the options (this card; hidden even from links; the module anyway with a warning).

## The road to a dedicated app

The phone web app is the gateway, so what it builds now must carry over to whichever app comes later. This plan does
not choose the app; [plan-ios-app](plan-ios-app.md) holds that choice (its questions 1 to 3 and 9). The three roads, as
they look from here:

| | (a) The installed web app with Web Push | (b) A thin native shell (hand-rolled, or Capacitor-style) around each server's own pages | (c) A fully native app |
|---|---|---|---|
| What it adds | Install from the browser, Web Push (on iOS only once installed), a badge | Native push for every user, share from Photos, the keychain, App Store presence; the call may survive the lock screen (unknown) | Everything native |
| Code | JavaScript, HTML, CSS, JSON, which Thomas writes | Swift or a Capacitor project, and a macOS runner | A second client of every screen |
| Modules | as today | as today, in the web view | in a web view anyway, since modules are web code [plan, plan-ios-app (c)] |
| Push for a self-hosted install | each server's own keys, no relay | needs Apple's and Google's keys, so a relay Thomas runs, or a self-hoster who builds their own app | as (b) |
| Rules out | nothing; all of it carries over | nothing | the one module system everywhere |

*Lean (same as plan-ios-app's question 1 and 2):* (a) now; (b) later on its own plan; not (c).

### The self-hosted problem

Each install is its own server at its own address. A native app in a store reaches all of them, which means:

- **Push** for a native app needs the developer's key (APNs for Apple, FCM for Google). Each install cannot hold it, so
  either Thomas runs a relay (plan-ios-app's options B and B2), or only Thomas's own host gets native push (option D), or
  a self-hoster builds and signs their own copy. Web Push avoids this: each server makes its own keys.
- **Links into the app** (universal links) work only for domains built into the app, so not for self-hosted
  installs; a custom scheme and a QR code cover the rest [plan, plan-ios-app "Links into the app"].
- **Configuration in environment variables**, never in code: Web Push keys as `WEB_PUSH_PUBLIC_KEY`,
  `WEB_PUSH_PRIVATE_KEY` and `WEB_PUSH_CONTACT` (names proposed, by kind); unset means no push and nothing changes, so a
  single-environment install behaves exactly as before. With `BASE_DOMAIN`, each environment is its own origin, so a
  subscription belongs to one environment.

### What the phone web app does now so any road works later

1. **An installable manifest** on every page a signed-in person reaches, with `id`, colours from the theme's tokens,
   a `maskable` icon and `shortcuts` (Today, Add, Inbox): plan-phone-experience step 10, pulled earlier.
2. **One notification model behind an API, not behind the page.** Every notice carries what a phone needs (an object
   pointer, a link, an urgency, a group), stored on the server and readable by any client (`GET /api/notifications`),
   delivered by whichever channel the person has: the open page's stream, Web Push, later a native push. A native shell
   then adds a channel, not a model.
3. **One link form for an object.** Every notification, share and "Send to my computer" uses the same address for an
   object, so a shell can route it. Today's form is `#ref=` on a module's page; plan-object-window proposes
   `#object=`. This plan needs one form, decided once (question 14).
4. **Pages that work without the browser's chrome:** the app's own Back everywhere (plan-phone-experience step 4), no
   reliance on the address bar.
5. **Offline read of Today** in the installed app, if Thomas wants it (question 13): the last Today answer, read only,
   with its time, so the app opens to something on a ferry.

## Notifications

### What exists

Notices in the page (the bell, toasts, counts); a module's `host.notify` and `host.schedule`; core's own notices for
comments (with `about` and grouping) and host notices (with `href`) [repo]. No push, no quiet hours, no digest, no choice
per person of what notifies, and a module's notice cannot point at its object [repo].

### What interrupts (proposed, question 12)

Interrupt means a push to a pocket. Everything else waits in the Inbox and in a daily digest.

| Event | Default | Why |
|---|---|---|
| A call starts in a space I am in, and I am not in a call | interrupt, once per call | Joining is time-bound |
| Someone asks me directly: a mention in a comment, a delete ask waiting for me, an owner's ask | interrupt | It is addressed to me and waits on me |
| A reminder I set (`host.schedule` to me) | interrupt | I asked for it |
| A poll I have not answered closes within 24 hours | interrupt, once | Time-bound and mine |
| A reply in a thread I wrote in | digest | Useful, rarely urgent |
| A module's notice to the whole space | digest | Many people, rarely urgent |
| New objects, edits, finished work | never pushed; shown on Today and the overview | Progress, not a call to act |

- **The module says how urgent.** `host.notify` and `host.schedule`'s `notify` gain an optional `urgency`: `now`
  (may interrupt) or `later` (digest only, the default). The person's own choices then decide; a module cannot force an
  interrupt past them.
- **The person decides** in Me: per kind above, on or off; per space, mute. Defaults as in the table.
- **Quiet hours** per person, default 22:00 to 08:00 in their own zone (proposed); an interrupt during them waits for
  the morning digest, except a reminder the person set for that time.
- **The digest** is one notice a day at a time the person picks (default 08:00), built from Today's read (Brief me's
  words, plan-today phase 5): what needs me, what is on, what changed. On a phone that is one push; in the Inbox it is
  one row.
- **Grouping.** Core's existing `group` and `count` (`server/module-hooks.js`) carries over: three replies are one
  notice "3 new replies".
- **Deep links.** Every notice carries an object pointer (`ref`) where it is about one, or an `href`; tapping it opens
  the object's sheet over its module in its space (decision 6's history: back lands on the module). A notice about a
  `desktop` module opens the card.
- **The badge** on the installed app's icon is the Inbox's unread count (`navigator.setAppBadge`, where supported).
- **Words.** A notice says the space and who, never a guest pass or a link's token [plan, plan-ios-app].

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Phone width and touch rules | `matchMedia('(max-width: 640px)')` in `space.js`, `nav-bar.js`, the SDK; plan-phone-experience step 3's `host.screen` (proposed) | (1) use it, once step 3 lands | The width class and input are already decided (decisions 1 and 2) |
| The app bar | `public/nav-bar.js` (registry of tools, `phoneZones()`), today's phone tab bar | (2) extend core once: one shared bar drawn from a list of places | No page draws its own bar |
| The space bar | decision 16, plan-phone-experience step 6 | (1) use that plan's step | Not redrawn here |
| Sheets | `host.ui.editor` (a full-screen sheet on a phone), the kind picker's sheet; plan-phone-experience step 5 | (2) extend core once, in that plan's step 5 | Quick add and objects open in the same sheet |
| Today on a phone | `GET /api/today`, `public/today.js`, the hero, Brief me | (1) use it | The phone shows the same read, laid out for one column |
| The Inbox | `GET /api/notifications`, the stream, the bell | (1) use it; (2) a page of its own drawn once | The bell's list already exists |
| Quick add forms | `actions.provides` with typed `input`, `host.actions.request` | (2) extend core once: the host draws an action's input as a form | Agents and the AI already add through it; no second form language |
| The phone declaration | `surfaces` in the manifest (`canvas`, `page`, `keyed`, `destination`), `cleanToday` style checks in `server/modules.js` | (2) extend core once: `surfaces.phone` | Every module answers in one line |
| The template's phone profile | `FIELDS`, `lookOf`, `useLive` in `server/templates.js` and the store | (2) extend core once: one field | As `homeView` would be |
| The "made for a bigger screen" card | nothing | (2) one SDK piece | Every `desktop` module gets the same card |
| Send to my computer | `announce` (a host notice with `href`) in `server/module-hooks.js` | (1) use it | No email in the server |
| Notification urgency, `ref`, quiet hours, digest | the notice store, `group` and `count`, Brief me | (2) extend core once | One model for every channel |
| Web Push | nothing; `public/sw.js` has no handlers | (2) new in core, behind environment variables | Needed by the installed app and carries to Android |
| The manifest | `GET /manifest.webmanifest` | (2) extend: `id`, theme colours, `maskable`, `shortcuts`, linked everywhere | plan-phone-experience step 10 |
| Object links | `#ref=` on a module's page; `#object=` proposed | (1) use the one decided (question 14) | Never a second scheme |

Nothing here is built inside one module: every piece is core, or one manifest line per module.

## Left to build, in order

Sizes are S (a day or less of agent work), M (a few days), L (a week or more, larger model). Thomas names each build's
kind.

| # | Step | Who | Size | Blocked by |
|---|---|---|---|---|
| 0 | **Decisions.** Done: Thomas has answered every question. Left: the tester device list from plan-phone-experience step 0 and the testers' message about the job order (no code). | Thomas, product-planner | none | |
| 1 | **The phone foundations**, as plan-phone-experience orders them: step 3 (width and touch rules, `host.screen`), step 4 (history), step 5a then 5 (the drawn bar and the shared sheets). Owned by that plan. | experience-design, server-development | L | that plan's questions 26 to 30 for 5a; step 5's drawings are approved (decisions 15 to 21), not built; question 26 stays open |
| 2 | **`surfaces.phone` in the manifest:** the field and its install checks (`mode`, `add` naming real `actions.provides` entries with at most three drawn fields); `GET /api/modules` reports it; a static check that every bundled module declares one. A module that declares nothing is treated as `desktop` (question 6, decided). | server-development | S | none |
| 3 | **Every bundled module declares** its `mode` and `add` (one line each, a patch version bump each), from the audit's primary phone tasks (plan-phone-experience decision 4). | each module agent | S each | 2 |
| 4 | **The host honours it:** `desktop` modules off the bars and the switcher; the "made for a bigger screen" card in the SDK with Send to my computer, Copy link, Share. | experience-design | M | 2 |
| 5 | **The template's `phone` block:** the field, its checks, `lookOf` answering it; Travel's and Projects' content. Replaces plan-phone-experience question 27's `phoneDefault`. | server-development, then product-planner for the content | S | none |
| 6 | **The app bar and Today on a phone:** the shared bar, Today as the landing, the <Home word> list, Me; the week strip as one line (#1829). | experience-design | L | 3, 4, step 1 |
| 7 | **The Inbox:** the bell's notices as a page, grouped by space, each opening its object; the bell leaves the phone's top bar. | experience-design | M | 6 |
| 8 | **Quick add:** the (+) sheet: choose a space (the last used first), then a quick add (the template's `add`, else each module's), the action's input as a form, the camera or library for an image, send by the action bus; "Added to <space>" with Open. | experience-design, server-development (the form drawing in the SDK) | M | 2, step 1 |
| 9 | **Installability now:** the manifest with `id`, theme colours, `maskable`, `shortcuts` (Today, Add, Inbox), linked on every signed-in page and sign in; `check-manifest`. plan-phone-experience step 10, pulled earlier. | server-development, experience-design | S | none |
| 10 | **The notification model:** `ref` and `urgency` on a notice, `host.notify`'s and `host.schedule`'s new fields, per-person choices and quiet hours (stored on the account), the daily digest from Today's read. No push yet: the Inbox and the bell use it. | server-development, experience-design (Me) | M | none |
| 11 | **Web Push:** keys from environment variables, the subscription routes, the store in `DATA_DIR`, `sw.js`'s `push` and `notificationclick` (opening the object's link), the badge; Me's "Turn on notifications" from a tap, and the install line on iOS first. | server-development, experience-design | L | 10 |
| 12 | **Offline read of Today** in the installed app, if chosen. | experience-design | M | later, after step 11 (question 13) |
| 13 | **Hand-off to the app plan:** plan-ios-app's Stage 0 exit, with the evidence from steps 9 to 11 on Thomas's iPhone. | product-planner, Thomas | S | |
| 14 | **Documentation:** the manifest field, the template block, the notification model, the phone user guide. | content-manager | M | each step as it lands |

All fourteen questions are answered, so no step waits on a question. Steps 2, 4, 5, 6,
10, 11 and 12's blockers are cleared: step 2 and step 5 can start now; step 4 needs step 2; step 6 needs steps 3, 4 and
the phone foundations (step 1); step 10 needs nothing; step 11 needs step 10. Step 12 (offline read of Today) is not
built now: Thomas chose later, after push, and decision 15 stands. Step 13 is set: the installed web app now, a native
shell later on plan-ios-app.

**Recommended order for the first builds** (the planner's suggestion; Thomas names each build's kind):

1. **Step 2 and step 3:** the manifest field `surfaces.phone` and its install checks, with every bundled module's
   declaration landing in the same change set, so no bundled module vanishes on a phone (decision 3). Step 5 (the
   template `phone` block and its checks) can run beside it, as it touches only templates.
2. **Step 1:** the phone foundations from plan-phone-experience steps 3 to 5 (width and touch rules, `host.screen`,
   history, the drawn bar and the shared sheets). This is the largest piece and the other phone steps wait on it.
3. **Step 4:** the host honours `surfaces.phone`; the "made for a bigger screen" card.
4. **Step 6:** the app bar with Today as the landing. Steps 9 (installability) and 10 (the notification model) can run
   beside steps 4 and 6.
5. Then steps 7 and 8 (the Inbox and Quick add), step 11 (Web Push), and the documentation.

## Verify

**Checked by a tool**, in headless Chromium through `tools/shots.mjs` with touch emulation (`Emulation.setTouchEmulationEnabled`
and a mobile device override, as `tools/check-touch.mjs` does today), at **375, 390 and 430 px** portrait and 844 by 390:

- Step 2: install refusals (an unknown `mode`, an `add` naming no action, an action with more than three required
  fields), each with its sentence, on a throwaway server (`DATA_DIR=/tmp/<name>`); the static check fails on a bundled
  module with no `surfaces.phone`.
- Step 4: at 390 px with touch, no `desktop` module on the bar or the switcher; a link to one shows the card; Send to my
  computer adds a notice with its `href` to the person's own list (read by `GET /api/notifications`).
- Step 5: `tools/check-templates.mjs` refuses a bad `phone` block; `lookOf` answers per space.
- Steps 6 to 8: the app bar's places at least 56 px, labels shown, `aria-current` on the one in use, nothing under the
  safe-area inset (set by `Emulation.setSafeAreaInsetsOverride`), at 375, 390 and 430; Today's hero above the fold at
  375 px; the Inbox opens an object's sheet and back returns; the (+) form's fields 16 px and Save above an emulated
  keyboard (the viewport shrunk, as the audit did). `check-phone-targets` and `check-touch` extended to 430 px.
- Step 9: `check-manifest` reads the fields, the icons' sizes and purposes, and that each page links it.
- Steps 10 and 11: the routes and the store with fake subscriptions; quiet hours and the digest with a fixed clock; no
  push sent and the routes answering 404 when the variables are unset; the service worker's `notificationclick` opening
  the right address in Chromium.

**Only on a real phone** (the device pass in plan-phone-experience, "Real devices and emulation", with Thomas): one
hand and the thumb's reach, how fast the jobs feel in a real minute, installing from Safari and Chrome, Web Push arriving
on an installed iPhone app and on Android, quiet hours across a real night, the badge, the share sheet, the camera and
photo library, the back gesture, the keyboard, a real network. **Only with a real LiveKit:** the call from Today and the
call strip. Nothing in this plan can be "verified live" in this container.

## Risks

- **Two bars confuse.** If (A) is chosen, the swap between the app bar and the space bar must be plain; the device pass
  watches for people getting lost.
- **Too many notices.** One noisy module can make people turn everything off. The defaults push little, a module cannot
  force an interrupt, and the digest carries the rest.
- **iOS push only when installed.** Many iPhone users never add the app to the Home Screen; for them push does not
  exist until a native shell. The install line says why it matters.
- **Modules disappearing.** Defaulting an undeclared module to `desktop` hides it on phones; step 3 must land with step
  2 so no bundled module vanishes.
- **Drawn twice.** A page that builds its own phone bar or card breaks the core rule; the static checks look for it.
- **The EU and iOS.** The status of home-screen web apps in the EU must be read on Apple's current pages before the
  install line promises anything there.
- **Scope.** The phone shell is large; this plan builds on plan-phone-experience's steps, which are parked behind other
  work (decision 16's note). Thomas sets the queue.

## How it relates to other plans

- **[plan-phone-experience](plan-phone-experience.md):** keeps every decision. Differs in three places, each a proposal:
  an app bar outside a space (question 3), which does not touch decision 16 under (A); the template's `phone.bar` in
  place of its question 27's `phoneDefault`; and a card for a `desktop` module reached by a link, which decision 11 does
  not cover. Its question 13 (notifications in their own plan) is answered here, if Thomas takes this plan. Its step 10
  (installability) is pulled earlier.
- **[plan-ios-app](plan-ios-app.md):** this plan is its Stage 0 for the parts it names (installability, Web Push, the
  notification model, one link form). Its questions 1, 2, 3 and 9 still decide the app; this plan's leans match its
  leans.
- **[plan-home-vision](plan-home-vision.md):** Today and the <Home word> places draw its hero, cards and week strip in one
  column; the phone profile joins `homeView` if its question 6 is (a).
- **[plan-today](plan-today.md):** the landing and the digest read `GET /api/today` and Brief me.
- **[plan-left-nav-layout](plan-left-nav-layout.md):** the phone drawer stays the way to a space's workspaces.
- **[plan-object-window](plan-object-window.md):** an object on a phone opens in its sheet; its link form is question 14.

## Decisions

Thomas, 2026-12-18, answering clickable questions in a typed session. Each was the planner's lean and he took it.

1. **How far the phone goes (question 1): a companion now, and a module moves up to first-class when usage counts show
   people need it there.** Answer: "Companion now, grow by usage". Reason: it matches plan-phone-experience's decisions 9
   and 11, gives an excellent phone for the jobs people do there, and builds no phone editor for a whiteboard.
2. **The bottom bar and decision 16 (question 3): decision 16 is kept whole.** Answer: "Keep decision 16". The call is
   never a bottom-bar button, and there is no Calls place. A live call shows as a banner and a join button (at the top of
   Today and in the space's top bar). There are two levels: an app bar outside a space, and decision 16's space bar
   inside one. This is option (A).
3. **A module that declares nothing (question 6): it is treated as `desktop` on a phone until it declares.** Answer:
   "Desktop only until it declares". Every bundled module declares its phone behaviour in the same step that adds the
   field (step 3), so nothing a person uses today disappears without a choice made for that module.
4. **The road to an app (question 10): the installed web app with Web Push now, and a native shell later under
   [plan-ios-app](plan-ios-app.md).** Answer: "Installed web app with push now". This is option (a), the same as
   plan-ios-app's question 1.

Thomas, 2026-12-19, answering clickable questions in a typed session. Each was the planner's lean and he took it.

5. **The phone jobs, in order (question 2).** Answer: take the planner's order, and ask the testers beside it (options (a)
   and (c)). The order: (1) triage what needs me, (2) glance at today and the next step, (3) answer or approve one thing,
   (4) join or follow a call, (5) quick capture, (6) Chat, (7) find a thing. Reason: it sets what step 6 builds first, and
   the testers' answer can reorder it later with no code.
6. **The app bar's places (question 4): Today, <Home word>, (+) Add, Inbox, Me.** Answer: option (a). There is no Calls
   place, as decision 2 above says.
7. **The manifest field (question 5): `surfaces.phone` with `mode` and `add`.** Answer: option (a). `add` names
   `actions.provides` entries.
8. **A `desktop` module reached by a link on a phone (question 7): the "made for a bigger screen" card.** Answer:
   option (a). It offers Send to my computer, Copy link and Share.
9. **The template's phone profile (question 8): a separate `phone` block.** Answer: option (a), with `bar`, `lead`, `add`
   and `hide`, kept apart from `homeView`.
10. **How Web Push is sent (question 11): the `web-push` npm package.** Answer: option (a). It is a new dependency; the
    VAPID keys come from environment variables, never from code.
11. **What interrupts (question 12): the defaults in "What interrupts".** Answer: option (a), with quiet hours 22:00 to
    08:00 and a digest at 08:00.
12. **Offline read of Today (question 13): later, after push.** Answer: option (c). Decision 15 of plan-phone-experience
    ("cache nothing now") stands for now, and the installed app caches nothing until this is asked again.
13. **Travel's and Projects' phone profiles (question 9): taken as written in "How templates choose".** Answer: option
    (a). Travel's bar is Chat, Itinerary, Calendar, Maps; Projects' is Chat, Project, To-do, Documents.
14. **The link form for an object (question 14): plan-object-window's `#object=<module>.<kind>.<id>`.** Answer: option
    (a). A notice, the Inbox and a shared link all open an object the same way.

Thomas, 2026-12-20, answering clickable questions in a typed session, on the drawings of plan-phone-experience step 5
(the Prototype page, "Phone pieces"). Each was the planner's lean and he took it.

15. **The offline banner says how old the page is.** Answer: the plan's sentence plus the page's age, for example "This
    is what you saw 5 minutes ago." Nothing is cached, so decision 12 and plan-phone-experience's decision 15 still hold.
16. **The offline banner sits full width under the top bar.**
17. **The action bar's More is an icon**, named "More actions" for screen readers.
18. **A sheet that only shows an object has Edit at the foot.** While editing, Save moves to the top bar.
19. **Bottom sheets keep a Cancel button**, though swiping down and tapping outside also close them.
20. **A long bottom sheet stops under the top bar.** Its title and Cancel stay put and the list scrolls.
21. **A Chat message that failed to send stays at the end of the message list**, marked "Not sent", with "Send again".

Question 26 of plan-phone-experience (the bottom bar under the action bar in a call) stays open.

The decisions this plan builds on are plan-phone-experience's 1 to 16 and plan-home-vision's 1 to 14, recorded in those
plans.

## Open questions

None is left open. Each question has options and the planner's lean, marked as a suggestion.

1. **DECIDED (Thomas, 2026-12-18): (c), "Companion now, grow by usage".** Step 3's choices are unblocked. Options as
   first written: **How far does the phone go?** (a) **A companion:** the phone does the phone jobs very well, and desk work says
   "open it on your computer". (b) **First-class:** every module made fully for the phone. (c) A companion now, and a
   module moves up to first-class when the counts (plan-phone-experience step 0) show people need it there.
   *Lean: (c),* since it matches decisions 9 and 11, gives an "amazing" phone for the jobs people do there, and leaves
   the door open without building phone editors for whiteboards. Blocks step 3's choices.
2. **DECIDED (Thomas, 2026-12-19): (a), and (c) beside it.** Options as first written: **Which phone jobs matter most?** The planner's order: (1) triage what needs me, (2) glance at today and the next
   step, (3) answer or approve one thing, (4) join or follow a call, (5) quick capture, (6) Chat, (7) find a thing.
   (a) Take it. (b) Reorder. (c) Ask the testers first (one message, no code). *Lean: (a) now, and (c) beside it.*
   Sets what step 6 builds first.
3. **DECIDED (Thomas, 2026-12-18): (A), "Keep decision 16". The call is never a bottom-bar button; it shows as a banner
   when live and a join button.** Step 6 no longer waits on this question. Options as first written: **The app bar and
   decision 16.** (A) Two levels: an app bar outside a space, decision 16's space bar inside. (B) One
   app bar everywhere, the space's modules as tabs at the top; reverses decision 16. (C) Only the space bar; no app bar.
   *Lean: (A).* Blocks step 6.
4. **DECIDED (Thomas, 2026-12-19): (a), Today, <Home word>, (+) Add, Inbox, Me.** Options as first written: **The app bar's places.** (a) Today, <Home word>, (+) Add, Inbox, Me. (b) The same without Add (capture from each
   space). (c) Home (Today on top, as now), Inbox, Me. A Calls place is not offered, since decision 16 says the call is
   not a place. *Lean: (a).* Blocks step 6.
5. **DECIDED (Thomas, 2026-12-19): (a), `surfaces.phone` with `mode` and `add`.** Options as first written: **The manifest field's shape.** (a) `surfaces.phone` with `mode` and `add` naming `actions.provides` entries. (b) A
   top-level `phone` word and a `phoneAdd` form each module draws. (c) Nothing in the manifest. *Lean: (a).* Blocks
   step 2.
6. **DECIDED (Thomas, 2026-12-18): (a), "Desktop only until it declares".** Step 2 no longer waits on this question.
   Options as first written: **A module that declares nothing.** (a) Treated as `desktop` (the card) until it declares; bundled modules declare in
   the same step. (b) Treated as `full`, as today. (c) Treated as `view`. *Lean: (a).* Blocks step 2.
7. **DECIDED (Thomas, 2026-12-19): (a), the "made for a bigger screen" card.** Options as first written: **A `desktop` module reached by a link on a phone.** (a) The "made for a bigger screen" card with Send to my
   computer, Copy link and Share. (b) Hidden even then: the link opens the space. (c) The module anyway, with a warning
   line. *Lean: (a);* it extends decision 11 (hidden from the bars) for a case it did not cover. Blocks step 4.
8. **DECIDED (Thomas, 2026-12-19): (a), a separate `phone` block.** Options as first written: **The template's phone profile.** (a) A `phone` block: `bar`, `lead`, `add`, `hide`. (b) The same choices inside
   `homeView`. (c) Only `bar` (question 27's `phoneDefault`) and nothing else. *Lean: (a),* kept apart from `homeView` so
   it works whatever plan-home-vision's question 6 becomes. Blocks step 5.
9. **DECIDED (Thomas, 2026-12-19): (a), take them as written.** Options as first written: **Travel's and Projects' phone profiles.** As in the section "How templates choose". (a) Take them. (b) Change them.
   *Lean: (a).* Blocks step 5's content.
10. **DECIDED (Thomas, 2026-12-18): (a), "Installed web app with push now"; a native shell comes later under
    plan-ios-app.** Step 13 is set. Options as first written: **The road to an app.** (a) The installed web app with Web Push now; a thin shell later on plan-ios-app. (b) Start a
    shell now beside it. (c) A fully native app. *Lean: (a),* as plan-ios-app's question 1. Blocks nothing here; sets
    step 13.
11. **DECIDED (Thomas, 2026-12-19): (a), the `web-push` npm package.** Options as first written: **How Web Push is sent.** (a) The `web-push` npm package (a new dependency, widely used). (b) Written in core with
    `node:crypto` (VAPID signing and the payload's encryption, about a few hundred lines). (c) Not now. *Lean: (a),* since
    the encryption is easy to get wrong and the package is small. Blocks step 11.
12. **DECIDED (Thomas, 2026-12-19): (a), the defaults, quiet hours 22:00 to 08:00, 08:00 digest.** Options as first written: **What interrupts.** (a) The defaults in "What interrupts", with quiet hours 22:00 to 08:00 and an 08:00 digest. (b)
    Fewer: only a call starting and a reminder I set. (c) Everything pushes, the person turns things off. *Lean: (a).*
    Blocks step 10.
13. **DECIDED (Thomas, 2026-12-19): (c), later, after push; decision 15 stands.** Options as first written: **Offline read of Today.** Decision 15 of plan-phone-experience says cache nothing now and a cached offline page
    later. (a) Keep decision 15 as it is. (b) In the installed app only, keep the last Today answer and the shell,
    read only, with "As of 08:12". (c) Later, after push. *Lean: (c);* (b) changes decision 15's "nothing cached" and is
    only done if Thomas says so. Blocks step 12.
14. **DECIDED (Thomas, 2026-12-19): (a), `#object=<module>.<kind>.<id>`.** Options as first written: **One link form for an object.** (a) plan-object-window's `#object=<module>.<kind>.<id>`, decided there first. (b)
    Today's `#ref=<json>` on a module's page, kept. *Lean: (a),* decided once in that plan; this plan only needs it to
    exist. Blocks steps 7 and 11's deep links.

## Sources

Opened on 2026-12-18 unless marked.

- Microsoft, "Plan responsive tabs for Teams mobile":
  https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/design/plan-responsive-tabs-for-teams-mobile
- Microsoft, "Tabs on mobile": https://learn.microsoft.com/en-us/microsoftteams/platform/tabs/design/tabs-mobile
- WebKit, "Web Push for Web Apps on iOS and iPadOS" (16.4, Home Screen web apps only, permission from a tap):
  https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Smashing Magazine, "The Thumb Zone: Designing For Mobile Users" (Hoober's 49% one-handed figure):
  https://www.smashingmagazine.com/2016/09/the-thumb-zone-designing-for-mobile-users/
- Baymard Institute, mobile UX research: https://baymard.com/blog/mobile-ux-ecommerce
- Nielsen Norman Group, "Basic Patterns for Mobile Navigation": https://www.nngroup.com/articles/mobile-navigation-patterns/
- web.dev, push notifications overview: https://web.dev/articles/push-notifications-overview
- MDN, making web apps installable:
  https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- Apple, Human Interface Guidelines, tab bars: https://developer.apple.com/design/human-interface-guidelines/tab-bars
  (reachable; the practices quoted from it are the planner's own knowledge, not read today)
- Material Design 3, navigation bar: https://m3.material.io/components/navigation-bar/guidelines (reachable; as above)
- Apple, "The Digital Markets Act and apps in the EU": https://developer.apple.com/support/dma-and-apps-in-the-eu/
  (reachable; it did not say anything about home-screen web apps when read, so their EU status is still to verify)
- Slack, "A simpler, more organized Slack on your phone", on the Slack blog (https://slack.com/blog): relayed by the
  project manager; the page's address was not found, so not opened.
- Bitrix24 and Pega guidance on notification restraint and digests: relayed by the project manager; not opened.
