# Space Roles Plan: one ladder for every space, relabelled by templates

**Audience:** Thomas, who decides the ladder, the words and what each level may do; then server-development (the
store, the rights, the routes), experience-design (Roles, Set up, the member lists) and the Travel module agent (who
is traveling).

**Status:** Agreed, 2027-01-01 (issue #2321). Thomas decided the open questions that change what a person sees; the
project manager took the plan's leans for the rest, listed apart, and they stand unless he says otherwise. "Go ahead on the traveler work" was said the same day. Code references were read on `main` on 2027-01-01, before anything was built.

**Progress, read from the code on 2027-01-02:** built are step 1 (the level, #2330), step 2 (coming in at a level,
#2332), step 4 (template words and Travel's three, #2350), the server half of step 5 (flags, #2333), a visitor's
Vault files (decision 13, #2349) and step 6 for Itinerary and Budget (commit `da76c155`, part of #2368). The Roles
grid has its Visitor column. Not built: step 3's other pages, step 5's ticks and tags (so no page can yet make a
viewer a traveler), steps 7 to 9. Step 10 (documentation) covers only part of what is built. Decisions 14 and 15
were added on 2027-01-02.

The idea came from Thomas, spoken on 2026-12-20 (the wording is as relayed, not checked): in a travel space some
people travel, some contribute without traveling (a travel agent) and some only look, and today that is not supported.
He does not want travel to define its own roles. He wants one shared ladder of levels for all spaces, with each
template relabelling them: "It's really just identifying the hierarchy that we will need." All spaces would let people
in to view but not edit, beside moderator and member; he suggested the word "visitor". Travel is the benchmark. Added
the same day, typed: "there may be a world where we create the roles, but we can then attach different flags to a
role. For instance, a traveler is just a member that has the traveler flag set." Both shapes are laid out below as
options A and B; he chose B.

## Decisions

Thomas, 2026-12-20:

1. **The new level is named `visitor`** (question 1). The code word is `visitor`; templates may show another word.
   Today's door switch "Visiting guests" gets another name: "Guests from the sign-in page" (the planner's wording,
   not Thomas's; he may change it). CLAUDE.md's Roles list gains Visitor when step 1 builds the level.
2. **Ladder plus flags, option B** (question 2). The ladder is about rights only; flags say who something is for and
   never change what someone may edit.
3. **A visitor may post in Chat** (question 3). The planner's lean was no writing at all; Thomas chose chat.
4. **The level is stored on the person, per space** (question 8): `users[].spaces[<space id>].level` replaces the
   moderator tick. `space.members` is left alone.

Thomas, 2027-01-01:

5. **Travel's words** (question 5): member shows as **planner** (can edit), visitor as **viewer** (looks only), and
   the flag is **traveler**, which either can carry. "Planner" is his explicit choice for this level. CLAUDE.md's
   Names line that "Planner" is not a word for a person to read (2026-12-07) was about the three planner modules; this
   is a level, not a module. The line needs that exception written beside it when step 4 lands.
6. **Moderator stays above planner, shown as "trip leader"** in travel: the person who manages that trip.
7. **A person may carry several flags** (question 14). One person is not both planner and viewer: those are levels.
8. **Every joiner is a traveler until unticked; agents never are** (question 9). Amended by decision 14: a viewer is
   the exception.
9. **Moderators tick flags; owners set levels** (question 11).
10. **An open space has "New people join as"**, member by default (question 10).
11. **A visitor reads, posts in Chat, joins the call and comments** (question 6: "Call and comments"). They write
    nowhere else.
12. **An owner who is not in a space sees it marked, with Join** (question 13).
13. **A visitor sees a space's Vault files:** open and download only, no adding or changing.

Thomas, 2027-01-02:

14. **A viewer is not a traveler unless ticked.** Everyone else who joins is still a traveler by default (amends
    decision 8). A viewer is someone who only looks.
15. **A cost for everyone stays a live split** between whoever is traveling now, so the shares of older costs move
    when who is traveling changes. The trip says who is left out. Nothing is locked when a cost is saved.

## Leans taken by the project manager

Taken 2027-01-01 so the build can start. Thomas has not decided these and may change any of them.

- A template may rename `moderator` and `visitor` (it renames `member` already); nothing else is opened (question 4).
- Flags never change rights, including module permissions (question 7).
- An agent may be put at visitor (question 12).
- A flag the space's template does not declare is hidden, not deleted (question 15).
- A visitor's Chat is text only (question 3a), and a visitor may not share their screen.

## The idea

Every space gets the same short ladder of levels that decide what a person may do there. A template only changes the
words a person reads for those levels. Who is traveling (or playing, or on the booking list) is a separate question
from who may edit, and option B answers it with named flags rather than with more levels.

## What it is today

Read as code only, from `main` on 2027-01-01. Nothing here was tried live for this plan.

- **An account's role is environment-wide.** `ROLES = ['admin', 'owner', 'member']` on each account
  (`server/store.js`, near line 159). `hasOwnerRights` is owner or admin. There is no per-space role for an account
  apart from the moderator tick.
- **Moderator is a per-space tick.** `SPACE_PERMISSIONS = ['moderator']`, stored as
  `users[].spaces[<space id>].permissions.moderator` (`server/store.js`, `cleanSpacePermissions`, `spaceFlags`,
  `setSpacePrefs`, `endMembership`). Ticked, it lays the whole Moderator column over the member's own (`spacePermissions`).
  `moderates(user, space)` in `server/index.js` reads it, and so do `public/space.js`, `public/module-host.js` and
  `server/demo-loader.js`. A moderator may PATCH only `MODERATOR_SPACE_FIELDS` (phases, `tabs`, `budget`, `closed`,
  `call`, `tone`, `agentsOff`), not the members. Every account but an agent may make a space, and a member who does is
  its moderator (`POST /api/spaces`).
- **Membership is a list of keys.** `space.members` is an array of account keys. `isIn` and `userIsIn`
  (`server/index.js`) are "in the list and `mayEnter`", an agent only while its person is in too. Many places in
  `server/` read `.members`.
- **Entering** is decided only by `mayEnter` in `server/space-access.js` (`entry`: `invited`, `accounts`, `guests`;
  `closed`; the guest link; the guest door). Joining (`POST /api/spaces/:id/join`) and an approved request
  (`store.joinSpace`) put the key in `members`; there is no level to choose.
- **The Roles grid** (Manage, Roles; `renderRoles` in `public/admin.js`) has the columns `owner`, `moderator`,
  `member`, `guest`, then `agent` and `setup` when switched on (`roleColumns`). Rows are the built-in
  `ROLE_PERMISSIONS` and each enabled module's `module.<id>.<key>`. The grid is environment-wide: there are no
  per-space overrides.
- **Comments** are core: reading needs the module's `read`, writing also needs the built-in `comment`; guests are
  locked out (`commentAccess` in `server/index.js`, `server/comments.js`).
- **Chat** is built in, not a module: `chatRead`, `chat`, `sendPictures` and `react` (`ROLE_PERMISSIONS`).
- **Module permissions.** A manifest lists `permissions` with `default: { member, guest, moderator }`
  (`server/modules.js`, `permissionDefaults`; a missing moderator follows member) and an `access` map, usually
  `{ read: 'view', write: 'edit' }`. The server checks a data call with `moduleCan(manifest, modulePerms(who, space),
  need)`; the page gets the resolved set and modules ask `host.can(key)` (`public/sdk/host.js`).
- **Guests** have no account: a link guest (one space) or a door guest (spaces whose `entry` is `guests`). They read
  the `guest` column, with library rows locked (`guestLocked`). The Set up switch for door guests reads "Visiting
  guests" (`public/space-setup.js`).
- **Agents.** An ordinary agent belongs to a person and has what the `agent` column ticks and that person holds there
  too (`agentPermissionsFor`). A set-up agent reads the `setup` column and may ask an owner to add or remove a person
  or tick them moderator (`SETUP_ASKS`, `server/agent-routes.js`). Neither is ever a moderator (`AGENT_CANT_BE`;
  [plan-agent-matrix](plan-agent-matrix.md)).
- **Words.** `server/words.js`: the keys include `owner`, `moderator`, `member`, `guest`; only `space`, `home` and
  `member` may be changed (`CHANGEABLE`; `moderator` is locked), and a space's own template changes only `space` and
  `member` (`SPACE_KEYS`). The travel template (`templates/travel.json`) changes only `space` (trip). Games, learning
  and school change `member`.
- **Who is traveling.** Travel splits costs and counts "travellers" over `host.people()`
  (`modules/travel/src/travel.js`), and `host.people()` is everyone in `space.members`
  (`people()` in `public/module-host.js`). So today every member of a trip is a traveler, the agent account
  included if it is a member. A view-only person added as a member would be counted as one too.
- **The owner who is not a member.** An owner may enter every space (`mayEnterOpen`: `viewer.owner`), so Home lists
  it. Today's rows and the cross-space module reads come from `readableSpacesOf`, which needs `userIsIn` and so the
  members list: an owner outside the list gets no row there. (The same gap is in known-issues, "Phases can look stale
  ... for an admin who is not a member".)

So: one view-only person per space cannot be expressed today. A member's rights are the environment's member column
everywhere; making someone view-only means unticking edit for every member in every space.

## The ladder

Both options share this ladder. Levels in a space, top down. The first two and the last are unchanged.

| Level | Code | Where it is set | What it may do (defaults; the Roles grid changes them) |
|---|---|---|---|
| Owner (and the admin) | `owner`, `admin` | the account | Everything, every space. Unchanged. |
| Moderator | `moderator` | per space | Member's rights plus the Moderator column. Unchanged, but stored as a level, not a tick. Travel: trip leader. |
| Member | `member` | per space, the default | Read and write what the modules allow members. Unchanged defaults. Travel: planner. |
| Visitor (new) | `visitor` | per space | Enter, read what the modules let them read, post text in Chat, join the call, comment. Writes nowhere else. Travel: viewer. |
| Guest | `guest` | no account | Unchanged. |

Agents and set-up agents keep their own columns; see "Agents" below.

The new level is `visitor` (decided, question 1). `viewer` stays the code word for the person an access check is
about (`mayEnter(viewer, space)`); travel showing the word "viewer" changes no code name. The door switch "Visiting
guests" is renamed "Guests from the sign-in page" so it does not read as Visitor.

A visitor differs from a guest in having an account: they sign in, keep a profile, see the space on Home and Today, get
notices, and can be raised to member without a new link. A guest stays a person with no account.

## Option A: the ladder, relabelled only (not chosen)

The ladder gets one more level for "edits but does not travel": owner, moderator, member, contributor, visitor, guest.
Travel reads member as traveler, contributor as contributor, visitor as viewer.

- **What it costs.** Two new levels and two new Roles columns. Contributor and member have nearly the same rights, so
  most rows in those two columns would be ticked the same, and an owner has to keep them in step.
- **Who is traveling** becomes "who is at the member level". Travel reads levels from `host.people()`.
- **What it rules out.** A moderator who travels and one who does not cannot be told apart. A person who is both "on
  the booking list" and "gets flight reminders" but not the other needs another level. Each new "who is it for"
  question becomes a level with its own rights column, though it is not about rights.
- **Other templates.** Games has no use for contributor; it shows as an unused column or a word that reads oddly.

## Option B: the ladder plus flags (chosen)

The ladder stays at the five levels above, about rights only. Separately, a space may carry named flags that a person
in it can have. A template declares its flags and their words; a module reads them. Thomas's example: a traveler is a
member with the `traveler` flag.

- **Travel's groups** become: trip leader (moderator), planner (member) and viewer (visitor), and any of them may
  also be a traveler (the `traveler` flag). Travel's splits, counts and reminders read the flag, whatever the level.
- **Flags never change rights** (decisions 2; the lean covers module permissions too). What a person may edit is the ladder and the Roles grid only;
  a flag only says who something is for.
- **What it costs.** One new store field and one new Set up control (ticks beside each person), a template field, and
  `host.people()` carrying flags. No new Roles column beyond visitor.
- **What it opens.** A game's `player` vs `spectator` among members, a school's `presenter`, a project's `billable`,
  all without new levels.
- **What it rules out.** A flag cannot be used to grant rights, so "travelers may edit the budget, others not" is not
  possible through a flag (it would need a module permission and the level).

### Comparing them

| | Who may edit | Who is traveling | New Roles columns | Fits other templates |
|---|---|---|---|---|
| Today | everyone at member | every member | none | yes |
| A | member and contributor | member level only | contributor, visitor | contributor unused outside travel |
| B | member (and moderator) | whoever has the `traveler` flag | visitor | flags are per template, none shown when none declared |

"Lean" was option B, and Thomas chose it (Decisions 2). "May edit" and "is traveling" are different questions, and option A ties them together so that
every new "who is it for" becomes a level with a rights column. B keeps the ladder short and the same in every
space, which is what Thomas asked for ("one shared ladder"), and his addendum describes B exactly. The rest of this
plan is written for B; the remarks about A are kept only to show what was not chosen.

## How a template relabels

- `server/words.js` gains `visitor` (`{ one: 'visitor', many: 'visitors' }`) in `KEYS` and `DEFAULTS`.
- A template may change `moderator` and `visitor` as it changes `member` now. `SPACE_KEYS` gains both. The owner's
  own Words settings do not gain them: `CHANGEABLE` is used today for both the owner and a template, so step 4 splits
  what a template may change from what an owner may. The Roles grid's headings, Set up, the member lists and the
  server's sentences use `word()` as they already do. This opens `moderator`, locked until now
  ([plan-templates-redesign](plan-templates-redesign.md), decisions 5 and 32), to templates only.
- `templates/travel.json` sets `moderator` "trip leader", `member` "planner", `visitor` "viewer".
- A template declares its flags:

  ```json
  "flags": [{ "key": "traveler", "one": "traveler", "many": "travelers", "on": "joining" }]
  ```

  `key` is the code name (`^[a-z][a-z0-9_]{0,23}$`, as permission keys), `one` and `many` are the words, `on` is
  `joining` (a person above visitor has it until unticked; a visitor only once ticked, decision 14) or `none` (nobody
  until ticked). At most 8 flags a template.

## Module permissions and the Roles grid

- **A Visitor column** in Manage, Roles, between Member and Guest (`EDITABLE_ROLES` gains `visitor`;
  `roleColumns` follows). Built-in defaults for a visitor: `conference`, `chatRead`, `chat`, `react` and `comment`
  on; `sendPictures`, `shareScreen`, `privateCall`, `startAside`, `useAi` and every moderation row off; images as a
  member's.
- **A manifest may name `visitor`** in a permission's `default`. When it does not, the visitor's default is: on for the
  key the manifest names as `access.read`, when the member's default is on; off for everything else. That makes every
  bundled module view-only for visitors with no manifest edit.
- **A visitor writes nowhere but Chat and comments.** The key a manifest names as `access.write`, and the keys a guest
  is locked out of for page-sharing and booking modules (`guestLocked` in `server/environment.js`), are locked off for
  the visitor column (shown with no box), so an owner cannot turn a visitor into a member by ticks. A library module
  differs from a guest's: a visitor sees the space's Vault files, to open and download only, and every other key of it
  (adding, changing, sharing) is locked off (Thomas, 2027-01-01).
  The built-in `chat` and `comment` stay tickable and on. `sendPictures` and `shareScreen` stay tickable and off.
- **Per-space overrides of the grid** are not part of this plan. The level is per space; the column it reads is the
  environment's.

## What changes in the server

Read as code only; sizes in "Left to build".

- **The level is stored per person per space:** `users[].spaces[<space id>].level`, one of `moderator`, `member`,
  `visitor`; absent reads as `member`. It replaces `permissions.moderator` (and with it `SPACE_PERMISSIONS` and
  `cleanSpacePermissions`). `space.members` stays the list of who is in, visitors included, so `userIsIn`, presence and
  the readers of `.members` do not change. No migration: test data is reset.
- **`spacePermissions(key, spaceId)`** reads the level: owner rights first, then the agent's rule, then the level's
  column (moderator keeps laying its column over member's; visitor reads the visitor column alone). `spaceFlags`
  becomes `spaceLevel`. `endMembership` clears the level and the flags, as it clears the tick now.
- **Flags** are stored beside the level as `users[].spaces[<space id>].flags`, `{ <flag key>: true | false }`. A tick or
  untick stored there wins, whatever the level. A key with no entry reads as the template's start: on for `on:
  "joining"`, except for a visitor, who has no flag until ticked (`personFlags` in `server/store.js`; decision 14). So
  a joiner above visitor is a traveler until unticked, people already in the space too, and someone never ticked
  stops being one when made a visitor. A stored key the space's template does not declare is kept and not shown. An
  agent never has a flag, whatever is stored, and neither has someone not in the space.
- **Putting a person in.** `POST /api/spaces/:id/join` uses the space's `joinAs` (`member` or `visitor`, absent reads
  as `member`; owners set it). An approved request (`POST /api/spaces/:id/access-requests/:requestId`) takes
  `{ decision, level }`, and `level` defaults to `joinAs`. An owner adding a person may choose the level; it defaults
  to `member`. A person who makes a space is its moderator, as now.
- **Changing a person.** `PATCH /api/users/:key/spaces/:spaceId` takes `{ level }` and `{ flags }` in place of
  `{ permissions }`. `level` is for owners and the admin only, as the tick is now. `flags` is also for that space's
  moderators, which the route does not let in today (`requireManagerOf`, then owners only). A request from anyone
  else is 403, and an agent token never reaches either. The "added" notice for a role change follows the level.
- **`moderates(user, space)`** reads `level === 'moderator'`. Closed spaces still let moderators in; visitors are
  refused like members.
- **Refusals.** A write by a visitor is the 403 every module write already gives when `moduleCan` is false; the text
  names the level word ("Viewers can't change this trip."). Chat posts and comments are not refused.

## What changes in the SDK

- `host.can(key)` is unchanged: the set it reads is already per space and will carry the level's rights.
- `host.people()` returns `[{ key, name, level, flags }]` (`flags` is the keys that are on; `public/module-host.js`,
  `people()`), so a module can show
  who is a visitor and filter by a flag. The page already has the level from the presence answer once the server
  adds it there.
- `host.people({ flag })` lists only the people with that flag on; in a space whose template does not declare it, it
  lists everyone, as the picker does.
- `host.space()` gains `flags: [{ key, one, many }]`, the template's flags for this space, and `level`, the person's own.
- Nothing else; no new drawn piece. The people picker (`host.ui.peoplePicker`) takes a `flag` option to list only
  flagged people (the planner's choice, so Travel and Budget do not each filter).

## What changes in the pages

- **Roles** (Manage): the Visitor column; the "never" cells for the write rows; headings from the template's word.
- **Set up, People** (`public/space-setup.js`): each person shows their level (trip leader, planner, viewer in a
  trip) and a tick for each flag the template declares (Traveler). An owner changes the level; the tick replaces no
  control. Who can enter gains "New people join as".
- **A trip leader ticking travelers.** A moderator has no People section in Set up today. They get one that lists the
  people with their level read-only and the flag ticks, and nothing else (no adding or removing).
- **Request access**: Approve offers the level, starting at the space's "New people join as".
- **Member lists and who is here** (`public/space-people.js` and the lists in Set up): the level word after a name
  when it is not member, and the flag words as small tags.
- **Home**: a space an owner is not in is marked and offers **Join** (the existing join route). Today stays the spaces
  the person is in.
- **A visitor in a space** sees the modules as a member does, with the module's own read-only state (most modules
  already hide edit controls when `host.can(edit)` is false; each module's behaviour with `edit` off is read as code
  only and needs a pass per module).
- **The guest door** is unchanged. The Set up switch "Visiting guests" is renamed "Guests from the sign-in page"
  (decided with question 1; the wording is the planner's).

## Agents

- An agent keeps the `agent` column, narrowed by what its person holds in that space, as now. So a visitor's agent
  cannot write there without any new rule; it may comment and post in Chat only as far as both allow.
- An agent itself may also be set to visitor in a space, which turns every write key off for it there, so an owner can
  let Claude read a trip it may not change. Never moderator.
- An agent never has a flag, so Travel's splits never count it.
- A set-up agent's `moderator` ask stays, and now sets the level (`moderator`, or `member` when unticked). It asks for
  no other level.

## The owner who is not a member

An owner may enter every space, so Home lists it, but Today and the cross-space reads need the members list
(`readableSpacesOf`). Decided: Home marks such a space and offers Join; Today is unchanged. An owner who joins gets the
rows, and like any joiner above visitor is a traveler until unticked.

## Data

The product is unreleased: no migration, no alias. `permissions.moderator` is replaced by `level`; old values are not
read and test data is reset. A space gains `joinAs`, a person's space entry gains `flags`, templates gain `flags`.
Nothing else stored changes shape. The demo loader
(`server/demo-loader.js`) and the travel demo set levels and flags directly.

## Risks

- **No page can tick a traveler yet.** Until step 5's ticks are built, a viewer who is going on the trip is not counted
  and nothing on screen changes that (only the route does). Nobody else can be unticked on screen either.
- **Older shares move** (decision 15): making someone a viewer, ticking or unticking, or someone joining or leaving
  changes the shares of costs already saved that name nobody. The Money view and Settle up say who is left out.
- **Each module's read-only state is uneven.** A module that hides nothing when `edit` is off shows dead buttons to a
  visitor; the server still refuses the write. Needs a pass over the bundled modules.
- **Leaving and rejoining.** In a space open to accounts, someone an owner set to visitor who leaves and joins again
  comes in at "New people join as". `endMembership` clears the level, as it clears the moderator tick today.
- **The member word reaches further than a trip.** An environment whose default template is Travel uses that
  template's words environment-wide, so accounts there would read as "planners", viewers included (as Games shows
  "players" now). See What is not decided.
- **Words collide.** "Visitor" against "Visiting guests" (the switch is renamed); a person might also read "visitor"
  and "guest" as the same thing, which the guest-versus-visitor paragraph in The ladder is there to prevent.
- **Security.** The level decides rights; only owners and the admin may set it, and an agent token must never reach
  it. Checked by `tools/check-access.mjs` and `tools/check-agent-matrix.mjs` extended.

## Left to build, in order

Each step can be built and checked on its own. Sizes: S (a day or less), M (a few days), L (a week).

1. **The level** (server-development, larger model; security; L). `level` replaces the moderator tick everywhere it is
   read: `server/store.js`, `server/index.js` (`moderates`, the demo cleanup and the set-up agent's asks),
   `server/demo-loader.js`, `public/space.js`, `public/module-host.js` and `public/space-setup.js` (the existing
   moderator control writes the level). The Visitor column, its defaults, the manifest rule and the locked keys;
   `words.js` `visitor`; the door switch's new name; refusal texts; CLAUDE.md's Roles list gains Visitor.
2. **Putting people in at a level** (server-development; M). `joinAs`, join, request approval with a level, an
   owner's add, changing a level; presence and `host.people()` carry `level`.
3. **The level's pages** (experience-design; M). Roles' Visitor column; Set up's level choice and "New people join
   as"; Approve as; the level word in the lists. Lands with or after step 6.
4. **Template words** (server-development; S). Templates may change `moderator` and `visitor`; the template editors
   offer them; travel's three words; the exception beside CLAUDE.md's "Planner" line.
5. **Flags** (server-development, then experience-design; M). Server half built (#2333; the viewer's default changed in
   `da76c155`, which also added `host.people({ flag })`). Not built: the ticks and the tags. The template's `flags`, the stored flags, who may tick
   them; `host.space().flags`, `host.people()` flags, the picker's `flag` option; the ticks in Set up (including the
   moderator's view) and the tags in the lists.
6. **Travel reads the traveler flag** (Travel module agent; S; patch bump). Built for Itinerary and Budget (commit
   `da76c155`, part of #2368), ahead of step 5's ticks. A cost that names nobody is split between the travelers; a
   cost that names people keeps its split, viewers included; with no travelers it stays in the total and nobody owes.
   "Whose is it" and "Shared by" use `host.ui.peoplePicker` and list the travelers and anyone already chosen; "Paid
   by" lists everyone. The Money view (when such a cost exists) and Settle up name who is left out. Itinerary's
   traveler count counts only travelers. Invoices, Schedule and Timesheets also read `host.people()` and were not
   changed.
7. **Agents at visitor** (server-development; S). Writes off for an agent set to visitor; flags never on agents.
8. **Home's Join mark** (experience-design; S). Independent of the other steps.
9. **Read-only pass over the bundled modules** (each module's agent; S each). What a visitor sees with `edit` off,
   comments included.
10. **Documentation** (content-manager). architecture-access, architecture-environments ("Roles"), api-module-sdk
    (`host.people`, `host.space`), the roles and spaces guides, the template guide.

Order: 1, then 2, 4 and 5; 6 after 5; 3 after 2 and 6; 7 after 2; 8 any time.

## Verify

- Step 1: `tools/check-access.mjs` and a new `tools/check-space-roles.mjs` (checked by a tool): one account as member
  in space A and visitor in space B gets each column; a visitor's module write is 403 but a Chat post and a comment
  are not; a picture in Chat is; a moderator is still let into a closed space and a visitor is not; the locked keys
  cannot be ticked for visitors.
- Step 2: `tools/check-request-access.mjs` extended: approve as visitor gives the visitor level; join uses `joinAs`; a
  moderator changing a level is 403.
- Step 5: a new joiner above visitor has `traveler`; a viewer has it only once ticked; an agent does not; a moderator can untick it, a member cannot, and a template
  switch hides and restores it.
- Steps 3, 5 and 8: the pages in a headless browser as owner, trip leader, planner and viewer on a throwaway server
  (verified live, no call).
- Step 6: `npm run check:module -- travel` with a trip of four people, two ticked: the split is over two, and a ticked
  viewer counts.
- Step 7: `tools/check-agent-matrix.mjs`: an agent at visitor, and a visitor's agent, cannot write.
- Not checkable without a real LiveKit call: whether a visitor's call rights (`conference` on, `shareScreen` off) hold
  in a real call, since screen share is enforced by the page, not the server.

## Reuse check

- **Who may enter** (`mayEnter`, `space.members`): core does it; use it unchanged. Visitors are members of the list.
- **Rights per space** (`spacePermissions`, `roleSet`, the Roles grid, `moduleCan`, `host.can`): core does it; extend
  once with a column and a per-space level. No module builds its own "view-only" switch.
- **Words** (`server/words.js`, `word()`, template `words`): core does it; extend once with `visitor` and two more
  changeable keys.
- **Who a thing is for** (Travel's own "everyone in `host.people()`"): core only partly does it. Extend core once with
  flags on `host.people()`, `host.people({ flag })` and the picker's `flag` option, and move Travel's and Budget's own
  counting onto it. Building "traveler" inside Travel is ruled out by Thomas's idea itself: travel does not define its own
  roles.
- **Comments and Chat** (`server/comments.js`, the built-in rights): core does it; visitors use both unchanged.
- **Joining and requests** (`POST /api/spaces/:id/join`, `server/access-requests.js`): core does it; extend once with
  a level. Home's Join uses the same route.
- **Drawn pieces**: the switches, pickers (`host.ui.peoplePicker`), menus and rows core has; nothing new is drawn by
  hand.
- **The guest door and guest links**: core does it; unchanged.
- **The agent rights** (`agentPermissionsFor`, `agentSetRaw`): core does it; extend once (writes off at visitor).

## What is not decided

The fifteen earlier questions are answered: by Thomas (1, 2, 3, 5, 6, 8, 9, 10, 11, 13, 14) or by a lean taken (3a,
4, 7, 12, 15). One new point came up while checking against `main`, and blocks nothing before step 4:

- **Does "planner" show environment-wide?** A template's `member` word also names accounts across an environment
  whose default template it is. (a) accept it, as Games does with "players"; (b) travel's "planner" names the level
  in a trip only, and accounts stay "members", which needs a second word. Lean: (b), since a viewer is an account too
  and would otherwise read as a planner in Manage.
