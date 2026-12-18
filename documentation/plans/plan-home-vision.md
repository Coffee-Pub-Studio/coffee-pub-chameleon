# Home Vision Plan

**Audience:** Thomas, who decides what Home becomes and what leaves it. Then experience-design (the page, the cards, the layout) and server-development (the few new fields in `GET /api/today`).

**Status:** A vision for Thomas to react to, 2026-12-18. Nothing here is decided and nothing is built from it. Drafted by product-planner from Thomas's words of the same day: "Before I retire anything I need to see a vision for the future state of the dashboard. I know we will remove the chat, but right now it is mostly a bunch of rows. It is still hard to know where to focus. Also, 'projects' are treated like rows of data and these are gateways into projects." Here "the dashboard" is Home, and "projects" are spaces (a trip, a campaign, a client job). Read against `main` at `3f251fff` (#1794, Today's clearer hierarchy and small charts). A designer is making a static picture of it: the mock, `home-vision/index.html` in the session's scratchpad (not in the repository, and not looked at for this draft). It builds on [plan-today](plan-today.md), whose decisions stand.

## The problem

- Home is a stack of rows of nearly equal weight: Today's groups, Who's around, then one row per space.
- There is no single place for the eye to land. The next step is a banner, but the rows below it compete with it.
- A space is drawn as a data row (name, thin track, chips, counts), the same shape as a task. It reads as a record, not a door.
- Three columns (Chat, the middle, the Modules tiles) split the attention three ways before the person has read anything.

## The vision

Home answers one question first, "what should I do now?", with one big thing, and then shows each space as a doorway into its story. The top of the page is a **focus**: the single next step (a live call, the most overdue thing, the next thing due), with two or three smaller "then" lines under it. Below it, a **week ahead** strip runs across all spaces, so the person sees the shape of the next seven days at a glance. Then the **spaces**, as cards, not rows: each card tells where that space is on its journey (the strip with a "you are here" mark), its single next milestone, whether it is on pace, what in it needs the person, who is in it, what changed, and one-click doors into its modules. The cards are ordered by how much they need the person and come in three sizes: a large card for the one or two that need attention, a medium card for the rest that are moving, and a single folded line for the quiet ones. There is no chat column. The Modules column becomes a slim rail of icons or folds into the cards' doors. The page is calm: one accent colour, used only for the focus and for what needs the person.

### Wider than a phone

```
+------------------------------------------------------------------------------+
| (logo) Trips                                               bell  (me)        |
+----+-------------------------------------------------------------------------+
| ## |  Thursday, December 18                                                  |
| C  |  +-------------------------------------------------------------------+  |
| T  |  |  NOW   3 people are in a call in The Salt Crown        [ Join ]   |  |
| P  |  |  then  Proofread the menu page, 2 days late · Linden Bakery   >   |  |
| .. |  |        Vote: Where do we eat? closes tonight · Portugal       >   |  |
|    |  +-------------------------------------------------------------------+  |
|rail|                                                                         |
|    |  THIS WEEK   Thu   Fri   Sat        Sun   Mon   Tue   Wed            |
|    |              o     oo    [Flight]   .     o     .     o              |
|    |                                                                         |
|    |  +--------------------------------+  +--------------------------------+ |
|    |  | (pic) PORTUGAL         2 need you | | (pic) LINDEN BAKERY   behind 2d | |
|    |  | Pre-Trip ===|=======---- Trip    | | Build ====|======----- Open    | |
|    |  |       you are here               | | Next: Menu final, Fri            | |
|    |  | Next: Flight to Lisbon, Sat      | | 1 needs you · 4 new · (faces)    | |
|    |  | EUR 4,092 of 6,500  [=====--]    | | [To-do 1] [Docs] [Calendar]      | |
|    |  | 12 new · (faces) 1 in the call   | +--------------------------------+ |
|    |  | [Itinerary] [Polls 1] [Budget]   |  +--------------------------------+ |
|    |  |                       [ Enter ]  | | THE SALT CROWN   Level 4 · live  | |
|    |  +--------------------------------+  | (faces) 3 in the call  [ Join ]  | |
|    |                                      +--------------------------------+ |
|    |  Quiet: Spring garden · Book club · 2 more                    show  v   |
+----+-------------------------------------------------------------------------+
```

The rail on the left holds the module pages that read across spaces (Calendar, To-do and the others), as icons. The large card is the space that needs the person most; medium cards sit beside it; quiet spaces are one line.

### On a phone (390 px)

```
+--------------------------------+
| (logo) Trips        bell  (me) |
| Thursday, December 18          |
| +----------------------------+ |
| | NOW  3 people in a call    | |
| | The Salt Crown             | |
| | [ Join                   ] | |
| | then Proofread the menu  > | |
| | then Vote: Where do we eat>| |
| +----------------------------+ |
| THIS WEEK  T F [S] S M T W     |
| +----------------------------+ |
| | (pic) PORTUGAL  2 need you | |
| | ===|=====---  Trip in 3 d  | |
| | Next: Flight to Lisbon, Sat| |
| | [Itinerary][Polls 1][ > ]  | |
| +----------------------------+ |
| | LINDEN BAKERY  behind 2d > | |
| Quiet: 3 more              v   |
+--------------------------------+
| Home | Calendar | To-do | ...  |
+--------------------------------+
```

One column. The large card stays a card; medium cards become one tall row each; quiet spaces stay folded.

### Principles

1. **One focus.** One hero at the top, from Today's rules (`next`), with at most three "then" lines. Nothing else on the page is as loud.
2. **Spaces are doorways.** A card tells the space's story and opens into it, or straight into one of its modules.
3. **Ordered by attention.** What needs the person comes first; quiet spaces fold away but are one click from open.
4. **Three sizes.** Large (needs you, or live now), medium (moving), folded (quiet).
5. **The week, not only today.** One strip across all spaces for the next seven days.
6. **No chat column.** The modules column shrinks to a rail or folds into the doors.
7. **Calm.** One accent, used for the focus and for what needs the person. No motion. Counts in words, small bars only where a share means something.

## What it takes

Most of it exists. Today's read already gives the hero (`next`), the "then" lines (`needs`, `on`), and per space the journey (`phases` with `segments` and `pace`), facts, faces, call counts, needs and changed counts ([api-today](../api/api-today.md)). The journey strip is a shared drawing (`journeyBands` in `public/journey-layout.js`, `.sdk-journey`). The new parts are the card shape, the week strip, the doors and three server fields.

| Piece | Exists | New |
|---|---|---|
| Hero and "then" | `next`, `needs`, `on`; `.sdk-banner-lead` (#1794) | Picking the two or three "then" lines (page) |
| Journey with you-are-here | `phases.segments`, `journeyBands`, `.sdk-journey` (full and `data-thin`) | A medium height for a card, added to the shared piece once |
| Health | `phases.pace` (`on`, `behind`, `late`, with words and tone) | Nothing for spaces with phases; a space with none has no health |
| Next milestone | `phases.next` ("Trip in 3 days") | One per-space `next` object: the next phase start or the next `on` row there (server) |
| What needs you | `spaces[].needs` (a count) | The count split by reason, overdue, due, answer, ask (server) |
| Who is in it, what changed | `faces`, `here`, `inCall`, `changed` | Nothing |
| Doors into modules | `openInSpace` and `openRef()` in `public/dashboard.js` | Per space, the modules on there that the person may read, with a count each (server) |
| Week ahead | `on` (today only), `.sdk-dayline` (#1794) | `week`: the next seven days of `on` rows across spaces, capped (server); a seven-day form of the day line (page) |
| Three card sizes | `.sdk-card`, `.sdk-card-home` | A size attribute on the shared card (page, once in `system.css`) |
| Order by attention | `spaces` is already ordered by needs, then new, then last visit | The page picks sizes from it |
| No chat column, slim rail | the three columns (`#join`, plan-home-lobby step 3) | A layout change; the chat's new home is open (question 3) |

### Phases

Each is one builder, one pass, a try build unless Thomas names another kind. Smallest useful first.

1. **The focus** (experience-design, page only, size S). The hero with up to three "then" lines from `needs` and `on`. Who's around moves below the spaces or into the rail. Reuse check: core has `next`, the rows and `.sdk-banner-lead`, so use it (1); nothing new on the server.
2. **Doorway cards from today's data** (experience-design, page only, size M). Space rows become cards: picture or icon, a medium journey strip with you-are-here, `phases.next`, the pace words, facts, faces, needs and changed counts, **Enter**. Three sizes from the order the server already gives; quiet spaces fold to one line. Reuse check: `.sdk-card-home`, `journeyBands` and `.sdk-journey` exist, so use them (1); the medium strip height and the card's size attribute are added once to the shared pieces (2), since a module's own cards gain from them too.
3. **What each card needs from the server** (server-development, size M). Add to each `spaces` row: `milestone` (the next phase start or the next dated thing there, one only), `needsBy` (the count split by reason) and `doors` (up to four modules on in that space the person may read, each with its needs count). Then the page draws them (experience-design, size S). Reuse check: the phase rules, the `today` rows and the module permission checks exist in `server/today.js` and `server/index.js`; this extends Today's read once (2), and no module changes.
4. **The week ahead** (server-development then experience-design, size S each). `week` in the read: the next seven days of `on` rows across spaces, at most a few a day. The page draws a seven-day strip with a dot per thing and the main events named. Reuse check: the `on` rows and `.sdk-dayline` exist; extending both once (2). Calendar's own Coming up tile is not copied.
5. **The layout** (experience-design, size L, larger model). The chat column leaves Home; the Modules column becomes a slim rail of module icons; the phone tabs change to match. Blocked on questions 3 and 4. Reuse check: the three-column layout and the nav registry exist (1); the rail is a narrower form of `#dashboard`, built once.

**Verify.** Phases 1, 2 and 5 live in headless Chromium at 1920, 1280, 1000 and 390 px with demo spaces. Phases 3 and 4 by `tools/check-today.mjs` (a closed space gives no door, no milestone and no week row; a module the person cannot read gives no door). Not verifiable here: a real call as the hero, a real phone, a screen reader.

## What it does to the open items

- **Tile retirement** ([plan-today](plan-today.md), decision 5). The vision settles it, if Thomas takes it: Due soon and Need your vote leave Home, since the focus and each card's "needs you" show the same rows. Coming up also leaves Home's middle, since the week strip shows the week; the Calendar module keeps its own page, reached from the rail. Decision 5 said to keep Coming up, so its leaving is Thomas's call (question 5).
- **The Lobby direction** (plan-today, "Direction, 2026-12-17"). With no chat column, Home's chat (the Lobby's chat, [plan-home-lobby](plan-home-lobby.md) decision 6) needs a new place. The vision's suggestion: the Lobby becomes a place a person chooses to enter, shown as one doorway card (or a rail button) that opens its chat and call. That answers plan-today's Lobby questions 2 and 3 in one move, and reverses plan-home-lobby decisions 1, 2 and 4, which only Thomas can do.
- **The Calendar, Due soon and Need your vote tiles.** All three leave Home in the vision. Their module pages stay, reached from the rail.
- **Who's around.** Not a section of its own: faces sit on each card, and the rail can hold the full list.

## Open questions for Thomas

Each has the planner's lean. None blocks phase 1 or 2.

1. **When nothing needs you, what is the focus?** (a) the next thing on, or the space you were in last, as Today's rules 7 and 8 already pick; (b) the largest space card moves up and there is no hero. Lean: (a), so the page always has one place to look.
2. **How are the spaces ordered?** (a) by attention, as the read does now; (b) a fixed order the person sets, with attention only for size. Lean: (a), with pinning a space as a later choice.
3. **Where does Home's chat go?** (a) into the Lobby, entered from one card or a rail button; (b) a chat button in the top bar that opens it over Home; (c) nowhere, Home has no chat. Lean: (a). Blocks phase 5.
4. **What happens to the Modules column?** (a) a slim rail of module icons on the left; (b) gone, the doors on each card are the only way in; (c) a row under the week strip. Lean: (a), since the cross-space pages (Calendar, To-do) still need a way in. Blocks phase 5.
5. **Do all three tiles leave Home, Coming up included?** (a) yes, once phases 1 and 4 are built; (b) Due soon and Need your vote only, as decision 5 says, and Coming up stays in the rail. Lean: (a).
