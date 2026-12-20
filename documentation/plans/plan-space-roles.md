# Space Roles Plan: one ladder for every space, relabelled by templates

**Audience:** Thomas, who decides the ladder, the words and what each level may do; then server-development (the
store, the rights, the routes), experience-design (Roles, Set up, the member lists) and the Travel module agent (who
is traveling).

**Status:** Draft for Thomas, 2026-12-20. Four questions are decided (Q1, Q2, Q3, Q8; see Decisions) and eleven are
still open with leans. Nothing is built. The idea came from Thomas, spoken on
2026-12-20 (the wording is as relayed, not checked): in a travel space some people travel, some contribute without
traveling (a travel agent) and some only look, and today that is not supported. He does not want travel to define its
own roles. He wants "other levels of roles" for all spaces, one shared ladder, with each template relabelling them
(travel could read them as traveler, contributor and viewer): "It's really just identifying the hierarchy that we will
need." He sees all spaces letting people in to view but not edit, beside moderator and member, and suggested the word
"visitor". Travel is the benchmark. Added the same day, typed: "there may be a world where we create the roles, but we
can then attach different flags to a role. For instance, a traveler is just a member that has the traveler flag set."
Both shapes are laid out below as options A and B; Thomas chose B on the same day.

## Decisions

Thomas, 2026-12-20, answering the draft's questions:

1. **The new level is named `visitor`** (question 1). The code word and the word a person reads are both Visitor, his
   word. Today's door switch "Visiting guests" gets another name: "Guests from the sign-in page" (the planner's
   suggestion, not Thomas's wording; he may change it). CLAUDE.md's Roles list gains Visitor when step 1 builds the
   level, not before.
2. **Ladder plus flags, option B** (question 2). The ladder is about rights only; flags say who something is for and
   never change what someone may edit.
3. **A visitor may post in Chat and writes nowhere else** (question 3). The planner's lean was never; Thomas chose
   "chat allowed". Every module's write permission is locked off for visitors except Chat's send and post permissions.
4. **The level is stored on the person, per space** (question 8): `users[].spaces[<space id>].level` replaces the
   moderator tick. `space.members` is left alone.

## The idea

Every space gets the same short ladder of levels that decide what a person may do there. A template only changes the
words a person reads for those levels. Who is traveling (or playing, or on the booking list) is a separate question
from who may edit, and option B answers it with named flags rather than with more levels.

## What it is today

Read as code only, from `main` on 2026-12-20. Nothing here was tried live for this plan.

- **An account's role is environment-wide.** `ROLES = ['admin', 'owner', 'member']` on each account
  (`server/store.js`, near line 159). `hasOwnerRights` is owner or admin. There is no per-space role for an account
  apart from the moderator tick.
- **Moderator is a per-space tick.** `SPACE_PERMISSIONS = ['moderator']`, stored as
  `users[].spaces[<space id>].permissions.moderator` (`store.js`, `cleanSpacePermissions`, `spaceFlags`,
  `setSpacePrefs`). Ticked, it lays the whole Moderator column over the member's own (`spacePermissions`, near line
  3327). `moderates(user, space)` in `server/index.js` reads it. A moderator may PATCH only `MODERATOR_SPACE_FIELDS`
  (`phases`, `tabs`, `budget`, `closed`, `call`).
- **Membership is a list of keys.** `space.members` is an array of account keys. `userIsIn` (`server/index.js`, near
  line 2239) is "in the list and `mayEnter`". About 45 places in `server/index.js` and `server/store.js` read
  `.members`.
- **Entering** is decided only by `mayEnter` in `server/space-access.js` (`entry`: `invited`, `accounts`, `guests`;
  `closed`; the guest link; the guest door). Joining (`POST /api/spaces/:id/join`) and an approved request
  (`store.joinSpace`) put the key in `members`; there is no level to choose.
- **The Roles grid** (Manage, Roles; `renderRoles` in `public/admin.js`) has the columns `owner`, `moderator`,
  `member`, `guest`, then `agent` and `setup` when switched on (`roleColumns`). Rows are the built-in
  `ROLE_PERMISSIONS` and each enabled module's `module.<id>.<key>`. The grid is environment-wide: there are no
  per-space overrides.
- **Module permissions.** A manifest lists `permissions` with `default: { member, guest, moderator }`
  (`server/modules.js`, `permissionDefaults`; a missing moderator follows member) and an `access` map, usually
  `{ read: 'view', write: 'edit' }`. The server checks a data call with `moduleCan(manifest, modulePerms(who, space),
  need)`; the page gets the resolved set and modules ask `host.can(key)` (`public/sdk/host.js`, near line 6818).
- **Guests** have no account: a link guest (one space) or a door guest (spaces whose `entry` is `guests`). They read
  the `guest` column, with library rows locked (`guestLocked`). The Set up switch for door guests reads "Visiting
  guests" (`public/space-setup.js`, near line 629).
- **Agents** read the `agent` or `setup` column in every one of their spaces and are never moderators
  (`spacePermissions`, `setSpacePrefs`, `AGENT_CANT_BE`; [plan-agent-matrix](plan-agent-matrix.md)).
- **Words.** `server/words.js`: the keys include `owner`, `moderator`, `member`, `guest`; only `space`, `home` and
  `member` may be changed (`CHANGEABLE`), and a space's own template changes only `space` and `member` (`SPACE_KEYS`).
  The travel template (`templates/travel.json`) changes only `space` (trip). Games and school change `member` (player,
  student).
- **Who is traveling.** Travel splits costs and counts "travellers" over `host.people()`
  (`modules/travel/src/travel.js`, near lines 1573, 2512, 4383), and `host.people()` is everyone in `space.members`
  (`public/module-host.js`, near line 2739). So today every member of a trip is a traveler, the agent account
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
| Moderator | `moderator` | per space | Member's rights plus the Moderator column. Unchanged, but stored as a level, not a tick. |
| Member | `member` | per space, the default | Read and write what the modules allow members. Unchanged defaults. |
| Visitor (new) | `visitor` | per space | Enter, read what the modules let them read, read and post in Chat. Writes nowhere else. |
| Guest | `guest` | no account | Unchanged. |

Agents and set-up agents keep their own columns; see "Agents" below.

The new level is `visitor` (decided, question 1). `viewer` stays the code word for the person an access check is
about (`mayEnter(viewer, space)`), and the door switch "Visiting guests" is renamed "Guests from the sign-in page"
(the planner's suggestion) so the two words do not collide.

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

- **Travel's three groups** become: traveler = member (or moderator) with the `traveler` flag; contributor = member
  without it; viewer = visitor. Travel's splits, counts and reminders read the flag.
- **Flags never change rights** (decided with question 2; question 7 stays open only for module permissions granted to a flag). What a person may edit is the ladder and the Roles grid only;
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
- `CHANGEABLE` and `SPACE_KEYS` gain `moderator` and `visitor`, so a space's template can say what its levels are
  called (question 4 asks whether `guest` joins them). The Roles grid's headings, Set up, the member lists and the
  server's sentences use `word()` as they already do.
- A template declares its flags:

  ```json
  "flags": [{ "key": "traveler", "one": "traveler", "many": "travelers", "on": "member" }]
  ```

  `key` is the code name (`^[a-z][a-z0-9_]{0,23}$`, as permission keys), `one` and `many` are the words, `on` says who
  gets it on joining (`member`, `none`; question 9). At most 8 flags a template.
- Under option B, travel's level words stay plain and the flag carries "traveler". A suggested set: moderator "trip
  leader", member "member", visitor "viewer", flag "traveler". The words are Thomas's (question 5).

## Module permissions and the Roles grid

- **A Visitor column** in Manage, Roles, between Member and Guest (`EDITABLE_ROLES` gains `visitor`;
  `roleColumns` follows). Built-in defaults for a visitor: `conference` on, `chatRead` on, `chat` on (decided, question 3), `react` on,
  `sendPictures`, `shareScreen`, `comment`, `privateCall`, `startAside` off, every moderation row off, `useAi` off, images
  as a member's (question 6 still asks about the call and comments; question 3a, below, asks about pictures in Chat).
- **A manifest may name `visitor`** in a permission's `default`. When it does not, the visitor's default is: on for the
  key the manifest names as `access.read`, when the member's default is on; off for everything else. That makes every
  bundled module view-only for visitors with no manifest edit, and keeps any write or share key off.
- **A visitor writes nowhere but Chat** (decided, question 3). Like the guest's locked rows, the key a manifest names
  as `access.write` is locked off for the visitor column on every module (shown with no box, as the agent column's
  never rows are), so an owner cannot turn a visitor into a member by ticks. The exception is Chat's own send and
  post permissions (built-in `chat`, and Chat's write key), which stay tickable and default on. What that means for
  pictures in Chat is question 3a, still open.
- **Per-space overrides of the grid** are not part of this plan. The level is per space; the column it reads is the
  environment's.

## What changes in the server

Read as code only; sizes in "Left to build".

- **The level is stored per person per space** (decided, question 8): `users[].spaces[<space id>].level`, one of
  `moderator`, `member`, `visitor`; absent reads as `member`. It replaces `permissions.moderator` (and with it
  `SPACE_PERMISSIONS` and `cleanSpacePermissions`). `space.members` stays the list of who is in, visitors included,
  so `userIsIn`, presence and the 45 readers of `.members` do not change. No migration: test data is reset, and a
  stored `permissions.moderator` is simply no longer read (CLAUDE.md, the product is unreleased).
- **`spacePermissions(key, spaceId)`** reads the level: owner rights first, then the agent's column, then
  `roleSet(level)` (moderator keeps laying its column over member's). `spaceFlags` becomes `spaceLevel`.
- **Flags** are stored beside the level: `users[].spaces[<space id>].flags`, an array of the template's flag
  keys. A key the space's template does not declare is dropped on read.
- **The routes that put a person in** take a level: Set up adding a person, `POST /api/spaces/:id/join` (joins at the
  space's `joinAs`, question 10), an approved request (`POST /api/spaces/:id/access-requests/:requestId` takes
  `{ decision, level }`), an invite. `PATCH` of a person in a space takes `{ level, flags }` from owners and the admin
  (question 11 asks whether moderators may too).
- **`moderates(user, space)`** reads `level === 'moderator'`. Closed spaces still let moderators in; visitors are
  refused like members.
- **Refusals.** A write by a visitor is the 403 every module write already gives when `moduleCan` is false; the text
  names the level word ("Visitors can't change this trip."). Chat posts are not refused.

## What changes in the SDK

- `host.can(key)` is unchanged: the set it reads is already per space and will carry the level's rights.
- `host.people()` returns `[{ key, name, level, flags }]` (`public/module-host.js`, `people()`), so a module can show
  who is a visitor and filter by a flag. The page already has the level from the presence answer once the server
  adds it there.
- `host.space()` gains `flags: [{ key, one, many }]`, the template's flags for this space, and `level`, the person's own.
- Nothing else; no new drawn piece. The people picker (`host.ui.peoplePicker`) takes a `flag` option to list only
  flagged people (lean, so Travel and Budget do not each filter).

## What changes in the pages

- **Roles** (Manage): the Visitor column; the "never" cells for the write rows; headings from the template's word.
- **Set up, People** (`public/space-setup.js`): each person gets a level choice (Moderator, Member, Visitor, in the
  template's words), replacing the moderator tick; and a tick for each flag the template declares (Traveler). The
  owner's Who can enter section gains "New people join as" (question 10).
- **Request access**: Approve offers the level (Approve as Member, Approve as Visitor).
- **Member lists and who is here** (`public/space-people.js` and the lists in Set up): the level word after a name
  when it is not member, and the flag words as small tags.
- **A visitor in a space** sees the modules as a member does, with the module's own read-only state (most modules
  already hide edit controls when `host.can(edit)` is false; each module's behaviour with `edit` off is read as code
  only and needs a pass per module).
- **The guest door** is unchanged. The Set up switch "Visiting guests" is renamed "Guests from the sign-in page"
  (decided with question 1; the wording is the planner's).

## Agents

- An agent stays at the agent column, and the set-up agent at its own: their rights do not come from the ladder.
- The lean (question 12): an agent's level in a space can be `member` or `visitor`; at visitor its set is the agent
  column with every write key off, so an owner can let Claude read a trip it may not change. Never moderator, as
  today.
- An agent can carry flags only if the template says so; the lean is never (an agent is not a traveler), so Travel's
  splits never count it.
- The set-up agent makes spaces and adds people; the level it may give is at most member, and it never sets
  moderator (the same ceiling as today's `AGENT_CANT_BE`).

## The owner who is not a member

Three ways, question 13:

1. **Owners count as members of every space** for Today and the cross-space reads. Simple, but an owner of 40 spaces
   gets 40 rows on Today.
2. **Home marks it and offers Join** ("You are not in this trip"); Today stays the spaces the person is in. The owner
   joins (at any level) to get the rows. Lean: this keeps Today personal and explains the gap where the owner sees it.
3. **Owners get an implicit visitor seat**: read rows on Today without being in the members list. Mixes rights with
   membership and needs a second path in `readableSpacesOf`.

## Data

The product is unreleased: no migration, no alias. `permissions.moderator` is replaced by `level`; old values are not
read and test data is reset. Templates gain `flags`. Nothing else stored changes shape. The demo loader
(`server/demo-loader.js`) and the travel demo set levels and flags directly.

## Risks

- **Travel counts visitors as travelers** the moment a visitor level exists, unless Travel reads the flag in the same
  build. Step 5 must land with or before step 2 reaches people.
- **Each module's read-only state is uneven.** A module that hides nothing when `edit` is off shows dead buttons to a
  visitor; the server still refuses the write. Needs a pass over the bundled modules.
- **Words collide.** "Visitor" against "Visiting guests" (the switch is renamed); a person might also read "visitor"
  and "guest" as the same thing, which the guest-versus-visitor paragraph in The ladder is there to prevent.
- **A per-space level against an environment-wide account role.** "Member" means two things: the account's role
  (`users[].role`) and the level in a space. The plan keeps both under one word because CLAUDE.md names member as the
  user of the environment; CLAUDE.md's Roles list gains Visitor when step 1 builds the level (decided), and the account's role and the space
  level stay under the one word member, which is not yet put to Thomas as a question.
- **Security.** The level decides rights; the PATCH that sets it must be owner-only (or owner and moderator), and an
  agent token must never reach it. Checked by `tools/check-access.mjs` and `tools/check-agent-matrix.mjs` extended.

## Left to build, in order

Each step can be built and checked on its own. Sizes: S (a day or less), M (a few days), L (a week).

1. **The level** (server-development, larger model; security; L). `level` per person per space replacing the
   moderator tick; `spacePermissions`, `moderates`, `spaceLevel`; the Visitor column and its defaults; the manifest
   rule for `visitor` and the locked write keys, with Chat's send and post permissions the exception; `words.js`
   `visitor`; the door switch renamed "Guests from the sign-in page"; refusal texts. Also adds Visitor to the Roles
   list in CLAUDE.md (and, per the project's rules, content-manager's documents).
2. **Putting people in at a level** (server-development; M). Set up add, join with `joinAs`, request approval with a
   level, invites, the PATCH of a person's level; presence and `host.people()` carry `level`.
3. **The pages** (experience-design; M). Roles' Visitor column; Set up's level choice and "New people join as";
   Approve as; the level word in the lists.
4. **Template words** (server-development; S). `CHANGEABLE` and `SPACE_KEYS` gain `moderator` and `visitor`; the
   template editors offer them; travel's words.
5. **Flags** (server-development then experience-design; M). The template's `flags`; the stored flags; the
   PATCH; `host.space().flags`, `host.people()` flags, the picker's `flag` option; the ticks in Set up and the tags in
   the lists.
6. **Travel reads the traveler flag** (Travel module agent; S; patch bump). Splits, counts and reminders over flagged
   people. Budget the same if it splits (Budget module agent).
7. **Agents at visitor** (server-development; S). The agent column with writes off at visitor; flags never on agents.
8. **The owner who is not a member** (per question 13; experience-design, S, for option 2).
9. **Read-only pass over the bundled modules** (each module's agent; S each). What a visitor sees with `edit` off.
10. **Documentation** (content-manager). architecture-access, architecture-environments ("Roles"), api-module-sdk
    (`host.people`, `host.space`), the roles and spaces guides, the template guide.

## Verify

- Step 1: `tools/check-access.mjs` and a new `tools/check-space-roles.mjs` (checked by a tool): one account as member
  in space A and visitor in space B gets each column; a visitor's module write is 403 but a Chat post is not; a moderator is still let into a
  closed space and a visitor is not; the locked write keys cannot be ticked for visitors, and Chat's can.
- Step 2: `tools/check-request-access.mjs` extended: approve as visitor gives the visitor level; join uses `joinAs`.
- Step 3 and 5: the pages in a headless browser as owner, member and visitor on a throwaway server (verified live, no
  call).
- Step 6: `npm run check:module -- travel` with a trip of two travelers, one contributor and one visitor: the split is
  over two.
- Step 7: `tools/check-agent-matrix.mjs`: an agent at visitor cannot write.
- Not checkable without a real LiveKit call: whether a visitor's call rights (`conference` on, `shareScreen` off) hold
  in a real call, since screen share and chat in the call are enforced by the page, not the server.

## Reuse check

- **Who may enter** (`mayEnter`, `space.members`): core does it; use it unchanged. Visitors are members of the list.
- **Rights per space** (`spacePermissions`, `roleSet`, the Roles grid, `moduleCan`, `host.can`): core does it; extend
  once with a column and a per-space level. No module builds its own "view-only" switch.
- **Words** (`server/words.js`, `word()`, template `words`): core does it; extend once with `visitor` and two more
  changeable keys.
- **Who a thing is for** (Travel's own "everyone in `host.people()`"): core only partly does it. Extend core once with
  flags on `host.people()` and the picker's `flag` option, and move Travel's (and Budget's, if it splits) own counting
  onto it. Building "traveler" inside Travel is ruled out by Thomas's idea itself: travel does not define its own
  roles.
- **The guest door and guest links**: core does it; unchanged.
- **The agent columns and ceiling** (`agent-routes.js`, `agentSetRaw`): core does it; extend once (writes off at
  visitor).

## What is not decided

Questions 1, 2, 3 and 8 are decided (see Decisions) and kept below with their answers. The eleven others are open,
each with a lean for Thomas to answer by choice:

1. **Decided: `visitor`.** The door switch is renamed (planner's wording). CLAUDE.md's Roles list changes in step 1.
2. **Decided: ladder plus flags (B).** Flags never change what someone may edit.
3. **Decided: chat allowed.** A visitor posts in Chat and writes nowhere else; write keys are locked off except
   Chat's send and post permissions.
   - **3a. Open: pictures in Chat.** Does a visitor's Chat post include pictures? (a) text only, `sendPictures` stays
     off (planner's lean: it is the one Chat write that uploads a file, and the plan's lean for visitors was
     no sharing); (b) pictures too, `sendPictures` on. Not blocking: take (a) until Thomas says.
4. **Which level words a template may change.** (a) moderator and visitor added; (b) also guest; (c) also owner.
   Lean: (a). Guest is shared with the door and the link and reads well everywhere.
5. **Travel's words.** (a) moderator "trip leader", member "member", visitor "viewer", flag "traveler";
   (b) member "planner", visitor "viewer", flag "traveler"; (c) Thomas writes them. Lean: (a), since "planner" is a
   word kept out of the product (CLAUDE.md, Names).
6. **A visitor's call and comments.** Chat sending is decided (question 3). (a) see and join the call, no screen
   share, no comments; (b) comments allowed too; (c) no call. Lean: (a).
7. **Do flags change rights?** (a) never; labels and module behaviour only; (b) a module permission may be granted to
   a flag. Lean: (a). Keeps "who may edit" in one place.
8. **Decided: on the person, per space.** `users[].spaces[<id>].level` replaces the moderator tick; `space.members` is
   left alone.
9. **Who gets a flag on joining.** (a) the template's `on` says (travel: every new member is a traveler, untick the
   agent); (b) nobody until ticked; (c) everyone. Lean: (a).
10. **What a person joining an open space becomes.** (a) a per-space setting "New people join as", member by default;
    (b) always member; (c) always visitor. Lean: (a). This is Thomas's "let people in to view but not edit".
11. **Who sets levels and flags.** (a) owners and the admin only; (b) also the space's moderators, flags only;
    (c) moderators for both, up to member. Lean: (b): a trip leader ticks travelers but cannot make moderators.
12. **Agents at visitor.** (a) an agent may be put at visitor (read only there); (b) agents are always member level.
    Lean: (a).
13. **The owner who is not a member.** (a) owners count as members everywhere; (b) Home marks it with Join, Today
    unchanged; (c) an implicit visitor seat. Lean: (b).
14. **Can a person have several flags?** (a) yes, any of the template's; (b) one at most. Lean: (a).
15. **Flags on a space whose template changes.** (a) a flag the new template does not declare is dropped on read and
    comes back if the template returns; (b) deleted. Lean: (a), it costs nothing.

The decided questions no longer block step 1. Questions 5, 9 and 14 block step 5. The rest can follow the lean.
