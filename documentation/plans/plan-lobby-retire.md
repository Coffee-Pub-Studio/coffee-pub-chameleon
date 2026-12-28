# The Old Lobby Plan

**Audience:** Thomas, who decides what happens to the Lobby. Then the builders, one step each: server-development (the record, the fallbacks, the delete) and experience-design (Home, Manage, Set up).

**Status:** a draft for Thomas, 2026-12-28. Nothing is built. Read against `main` at `a37f1e5a`. Thomas asked, about a space he saw in Manage with no **Edit** button and a reminder from it: "How are we dealing with the legacy lobbies? This lobby no longer exists... nor does the idea of a lobby... correct?", and then: "do we delete the legacy 'home/lobby' spaces or do we expose them as a normal, deletable space? Which is safer?"

**Related plans:** [plan-home-lobby](plan-home-lobby.md) (the Lobby became Home's hidden record), [plan-today](plan-today.md) (Today is where people land), [plan-home-vision](plan-home-vision.md) (decision 9: the chat left Home), [plan-modules](plan-modules.md) (which modules the Lobby takes), [plan-environment-templates](plan-environment-templates.md) (a template names the Lobby).

## The short answer

- **Exposing it is safer.** Nothing is lost, and it can be undone. Deleting cannot be undone.
- **It cannot simply be deleted today.** The server refuses, makes a new one at the next start if it is missing, and falls back to it in several places.
- **The lean, not a decision:** show it as a normal space, stop everything else leaning on it, then let an owner delete it. No data has to be moved for that.

## What it is today

Every environment has one space with the id `lobby`. A template named it, and an owner may have renamed it, so it can read "Little Zippy's Lobby of Evil". Each environment has its own, so each is dealt with on its own.

**Its last job has gone.** On 2026-10-14 the Lobby was hidden and kept as the store behind Home's chat (plan-home-lobby, decision 6). On 2026-12-18 the chat left Home (plan-home-vision, decision 9, #1808; the date is that plan's). Home (`#join` in `public/space.html`) now has Today, the space cards and Who's around: no Chat column, no Modules column, no tiles. So the Lobby's chat is shown to no signed-in person anywhere. Only a guest on an old Lobby guest link can still read it and post in it.

**What a person can still see of it:**

- **Manage > Spaces** lists it first, as "Everyone · Participant images" ("Everyone" is who is in it, "Participant images" its picture profile). It has no **Edit** button, no delete and no arrows.
- **Today** shows its Calendar events, as the next step and in the week, under the Lobby's name.
- **The bell** shows its reminders, to everyone in the environment.

**It cannot be managed.** `/?setup=lobby` opens Manage, where the row has no Edit. So an old guest link to it cannot be turned off from any page; only the server's route can do it.

### Where the reminder is

The Calendar is the only module allowed in the Lobby, so this is almost certainly a Calendar event placed there.

| Part | Where it is |
|---|---|
| The event | `modules/calendar/data/space-lobby.json` in that environment's data folder |
| The reminder | `modules/schedules.json`; it goes to everyone in the Lobby, which is everyone |
| The notice, once it fires | `modules/notifications.json`, one for each person |

The Calendar page leaves the Lobby's events out on purpose (`load()` in `modules/calendar/src/calendar.js`), while Today and the bell do not. That mismatch is why the reminder seems to come from nowhere. Its line in the bell opens nothing, and its toast opens nothing from Home.

**To see it now, with nothing built:** open `/modules/calendar?space=lobby` on that environment while signed in. That is the Lobby's own Calendar, and the event can be changed or deleted there. A repeating event keeps reminding everyone until then.

## What depends on it

"Normal" means the id stays `lobby` and it is treated like any other space. "Deleted" means the record is gone.

### The record and who is in it

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/store.js`, load | Makes a Lobby when there is none | Must stop, or every new environment gets a stray space | Must stop, or it comes back at the next start |
| `server/store.js`, `spaces` | Everyone is a member; `isLobby: true`. The record's own member list starts empty | Nobody is a member until someone is added | Nothing left to do |
| `server/store.js`, `updateSpace`, `removeSpace`; `server/space-erase.js` | Refuses a colour, template, members, who can enter, closing, a welcome note, call settings, Opens on, and delete | The refusals go; delete waits for step 3 | The erase already clears everything a space holds |
| `server/space-access.js` | Lets every account in, whoever is a member; never closed, never open to door guests | Must change with the member list, or "members" means nothing | Nothing left to do |
| `server/index.js`, spaces lists, pins, profile, access requests | Leave it out | Works like any space | Nothing left to do |

### Chat, the call and the stream

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/chat-history.js` | Keeps its chat and each person's Assistant messages, 30 days at most | Shows again in the space | Lost |
| `server/index.js`, live stream | Sends the Lobby's chat to every space's page, to those who may read it | Must stop: a space's page needs only its own chat | Nothing left to do |
| `activeSpaceId()`, `GET /api/status` | The stream follows the first owner online, else the Lobby | Works, but points at a space nobody chose | Must answer "none" |
| `POST /api/token`, `POST /api/call/join`, `server/call-names.js` | Use the Lobby when no space is named | Works | Must ask for a space |
| `POST /api/asides/return` | Sends people to the Lobby when the space they came from is gone | Would put people in a space they may not be in | Fails: there is no space to answer with. Must answer Home |
| `modules/stream/src/stream-keyed.js`, `host.media.watch` (`public/sdk/host.js`, `public/module-host.js`) | An OBS box watches the Lobby while its person is away | Works | Must watch nothing. The Stream module gets a version bump |
| Coffee Pub Studio | Reads `isLobby` from `GET /api/status` (from plan-home-lobby; Studio's code is not here) | `isLobby` is false everywhere | Same. Needs a look at Studio first |

### Modules, Today and the calendars

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/modules.js`, `refusedInLobby()` | Only a module with `surfaces.canvas.lobby` is on there: the Calendar | Every enabled module is on. Data other modules kept there from before 2026-09-25, if any, shows again | The field and the refusal go |
| `modules/calendar`, `modules/todo` | Leave its events and tasks out of the cross-space pages | They show, to its members. Both modules get a version bump | Its events are lost |
| `server/today-walk.js` | Reads its events, because everyone is a member | Only its members see them | They go |
| `server/today.js`, `server/search.js`, the Dashboard | Never a space row, a search place or a Dashboard. Its unread notices still reach Today's read | Works like any space | Nothing left to do |
| The published calendar and calendar addresses | Never in them | It joins the published calendar, where there is one, unless its **In the published calendar** switch is turned off | Nothing left to do |
| `server/booking.js` | Never offered on a booking page | Offered to its members | Nothing left to do |

### Guests, agents and notices

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| Guest link (`/guest/<token>`) | An old Lobby link still works and shows the Lobby's chat | Set up can turn it off | The link stops |
| Agents (`agentWorksIn`) | Never in the Lobby | An owner could add one, as anywhere | Nothing left to do |
| `server/added-notices.js` | Says nothing about the Lobby | People are told when they are added | Nothing left to do |

### Templates and the pages

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/templates.js`, `templates/*.json` (all seven), `public/template-fields.js`, `public/template-offer.js` | A template gives the Lobby a name and description, once, and offers them on a switch | Would rename an ordinary space: must go | Fails: there is nothing to rename. Must go |
| The Lobby's own template | It has none and reads the environment's | It needs one, picked in Set up, or it reads plain words and has no phases | Nothing left to do |
| `public/space.js`, `public/primary-nav.js` | Hide its card and its switcher entry; send `/#join=lobby` to Home | These go | The usual answer for a space that is gone |
| `public/space-setup.js`, `public/admin.js` | No Edit, no Set up; "Everyone" | These go | Nothing left to do |
| Words: `public/admin.html`, `public/host.html`, `public/space-setup.js` ("Its members stay in the Lobby") | Name the Lobby to people | Untrue: must go | Must go |
| About 60 files under `tools/` and the modules' tests | Name `lobby` or expect one | Many need the same check in a new shape | The same |

`server/migrate-names.js` also names it, in the old names migration. Leave it alone.

### How this was checked

- **Run by a tool, 2026-12-28:** a throwaway server with the project template, no LiveKit, asked over its API. A Lobby event with a reminder showed in `GET /api/today` as the next step and in the week for a member and the admin. The reminder reached the member's bell. `/modules/calendar?space=lobby` answered 200. A Lobby guest link could be made. Delete answered "the Lobby cannot be deleted". To-do was refused there.
- **Read as code only:** everything else here, including what the bell and the toast open.
- **Not checked:** Thomas's servers (which Lobbies hold what, and which event his reminder is), Coffee Pub Studio, and anything on a real call or in OBS.

## Decisions

Thomas, 2026-12-28.

1. **People land on Today.** "We will be sticking with 'Today' as the place they land."

Not decided: what happens to the Lobby. Thomas on a place shared by everyone: "I suppose there is a use case for anyone on the server having a share place, but not convinced."

## The options

### A. Show it as a normal space

It gets a card for its members, **Edit**, members, a template and every module. The id stays `lobby`, so its chat, events and guest link stay where they are, with nothing copied.

- **For:** nothing is lost. The reminder has a place again. The guest link can be turned off. Most special cases go.
- **Against:** one more space to look at until it is deleted. Someone has to decide who is in it.
- **Cost:** medium. It touches who may enter a space, so it is core work.

### B. Delete it

Safe only after the fallbacks above are gone. For each environment, the delete takes:

- the chat of the last 30 days. Nothing was added from Home after 2026-12-18, so except for what guests post, it empties by itself around 2027-01-17;
- each person's Assistant messages there;
- its Calendar events and their reminders;
- its guest link, and anything other modules kept there long ago.

**Keeping any of it.** The product is unreleased, so there is no automatic migration (`CLAUDE.md`, Rules). Two plain ways:

- **After A (the lean):** open the space, make again the few events worth keeping in the right space, copy any chat worth keeping, then delete. Nothing to build.
- **Without A:** a one-time **Move its events to...** in Manage, which writes each event and its reminder into a space the owner picks and says how many moved. It is new code used once per environment. Chat would not move.

An environment's copy (the export) holds its chat, events and reminders as files, but not private Assistant messages. It is worth taking before a delete.

- **For:** the idea of a Lobby is gone from the product.
- **Against:** cannot be undone.
- **Cost:** the fallback work is medium. The delete itself is small.

### C. A shared place for everyone, on purpose

Thomas is not convinced, and this plan does not suggest building it. Core already has most of it: a normal space with **Who can enter** set to anyone with an account. Each person sees it on Home with **Join**.

Only putting everyone in automatically, new accounts included, would be new: an "Everyone is a member" switch on a space. That is small to medium work. It could be added to any space later, so choosing A or B now does not rule it out.

### Side by side

| | A. Normal space | B. Delete | C. Shared place |
|---|---|---|---|
| Loses anything | No | Yes, for good | No |
| Can be undone | Yes | No | Yes |
| Answers the stray reminder | Yes | Yes, by removing it | Yes |
| Needed first | The access rule | All fallbacks gone | A |

**Lean (a suggestion):** A, then B, one environment at a time and whenever Thomas likes. Leave C.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Card, Edit, members, guest link, template choice | Home's cards, Manage's row and the Set up panel, for every space | Use it; remove the Lobby's exceptions |
| Delete and all that goes with it | `eraseSpace` and the question in Set up | Use it; remove the refusal |
| Going Home when a space is gone | `landOnHome()` in `public/space.js` | Use it |
| Open to every account | **Who can enter** (`entry: "accounts"`) | Use it |
| Everyone a member automatically | Only the Lobby's own rule | Not built. If C is ever chosen, extend core once |

## The contract, if Thomas picks the lean

- **Server.**
  - `lobby` is an ordinary id. `mayEnter` and the member list treat it as any other, and `isLobby` leaves the answers.
  - No Lobby is made at start. A record already there is kept as it is.
  - `activeSpace` in `GET /api/status` and in presence is `null` when no owner is in a call.
  - `POST /api/token` and `POST /api/call/join` answer 400 with a plain sentence when no space is named.
  - `POST /api/asides/return` answers `{ space: null }` when the space is gone, and the pages go Home.
- **Pages.** Members see its card and its place in the left column. Owners see its row with **Edit** and the arrows. A person who is not a member sees nothing of it. No sentence names the Lobby.
- **Templates.** The `lobby` field goes from the format, the seven files, the editors and the offer. A template file refuses fields it does not know, so an owner's own saved template that carries `lobby` must be saved again without it. The builder counts these first and says what happens to them.
- **Delete** stays refused, "This space can't be deleted yet.", until step 3.

## Left to build, in order

Each step is a try build unless Thomas says otherwise. All three are core.

0. **Look first** (Thomas, no build). On each environment, open `/modules/calendar?space=lobby` and note what is there. Delete or change the event behind the reminder. This alone stops it.
1. **Stop leaning on it** (server-development, then experience-design for the pages; the larger model). The call, token, aside, stream and OBS fallbacks answer "none" or Home. The extra Lobby chat on every live stream stops. Nothing a signed-in person sees changes, except an OBS box whose person is away. Blocked by question 4.
2. **Show it** (server-development for the access rule and the start; experience-design for Home, Manage and Set up; the larger model, since it changes who may enter a space). The template field and the words go in the same step. New environments no longer get a Lobby. Blocked by questions 1 and 2.
3. **Allow the delete** (server-development; small). The refusal goes, and the ordinary **Delete** works. Thomas then deletes each one himself, or keeps it. Blocked by question 3.

Step 1 comes before step 2 because new environments can stop getting a Lobby only once nothing needs one. If Thomas wants to see it sooner, step 2 can go first, and new environments get a stray Lobby until step 1 lands.

## Verify

- **Step 0:** Thomas, on his servers.
- **Step 1:** by a tool, on a throwaway server: `check-live`, `check-presence`, `check-obs-reactions`, and new cases for a token and a call join with no space, and for an aside whose space is gone. Real calls, OBS and Studio are Thomas's to try.
- **Step 2:** by a tool: `check-access`, `check-templates`, `check-setup-tabs`, `check-nav`, `check-calendar-todo`. New cases, on a data folder that has an old Lobby with chat, an event, a reminder and a guest link:
  - after a start, all four are still there;
  - a person who is not a member is refused its chat, events and call, as for an unknown id;
  - an owner can open Set up and turn the guest link off;
  - a new data folder has no Lobby.

  In headless Chromium at 1280 and 390, as an owner, a member and a person who is not a member.
- **Step 3:** by a tool: `check-space-erase` run on `lobby`, then a restart, and it does not come back. Its event is gone from Today, and its reminder does not fire.

## Risks

- **Access.** Today any account may read the Lobby. If one of the access exceptions is missed in step 2, people who were not added could still read it.
- **Old things showing again.** The last 30 days of chat, old events and any old module data become visible to whoever is added.
- **Reminders go quiet.** If it starts with no members (question 1), its reminders reach nobody until someone is added.
- **OBS.** A box that relied on the Lobby while its person was away will show nothing from a call.

## Open questions for Thomas

1. **Who is in it when it appears?** Blocks step 2.
   - (a) Nobody: owners find it in Manage and add who they want. No one else gets a surprise card, and nothing has to be migrated.
   - (b) Everyone, as today: nothing changes in who can read it, but every person gets a new card, and it needs a one-time write to each environment.

   Lean: (a).
2. **Does a new environment still start with a shared space?** Blocks step 2. (a) No: Home starts with **Add space**, or with a template's starter spaces (only the project template has one today). (b) Yes, a normal one. Lean: (a).
3. **After it shows, do you want to delete the old ones, or keep any?** Blocks step 3 only. Lean: allow the delete, and choose for each environment.
4. **What should the stream and an OBS box follow when no owner is in a call, or the person is away?** Blocks step 1. (a) Nothing. (b) A space the owner picks, which is more to build. Lean: (a). Does Coffee Pub Studio need the Lobby for anything?
5. **Is anything in the old Lobby chat worth keeping?** Blocks nothing here, but it is on a clock: messages go after 30 days, so the last ones from Home go around 2027-01-17. If yes, take an environment's copy before then.
6. **Is a guest link to a Lobby in use anywhere?** Blocks nothing. It cannot be turned off from a page until step 2.
