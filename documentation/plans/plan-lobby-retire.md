# The Old Lobby Plan

**Audience:** Thomas, who decides what happens to the Lobby. Then the builders, one step each: server-development (the record, the fallbacks, the delete) and experience-design (Home, Manage, Set up).

**Status:** decided by Thomas, 2026-12-28 (the decisions below; all but the first relayed by the project manager). Nothing is built, and he has not named a kind of build. This is one change for every environment. One small question is open, and it blocks nothing. Read against `main` at `a37f1e5a`. Thomas asked, about a space he saw in Manage with no **Edit** button and a reminder from it: "How are we dealing with the legacy lobbies? This lobby no longer exists... nor does the idea of a lobby... correct?", and then: "do we delete the legacy 'home/lobby' spaces or do we expose them as a normal, deletable space? Which is safer?"

**Related plans:** [plan-home-lobby](plan-home-lobby.md) (the Lobby became Home's hidden record), [plan-today](plan-today.md) (Today is where people land), [plan-home-vision](plan-home-vision.md) (decision 9: the chat left Home), [plan-modules](plan-modules.md) (which modules the Lobby takes), [plan-environment-templates](plan-environment-templates.md) (a template names the Lobby).

## The short answer

- The old Lobby is shown as a normal space with everyone in it: a minimal one, with the Calendar and Chat. Showing it loses nothing.
- Before that, everything that falls back to it stops doing so. New environments no longer get one.
- Then each old one is looked at and deleted, one environment at a time.
- Showing it can be undone. Deleting it cannot.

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

"Normal" means the id stays `lobby`, it is treated like any other space, and its member list starts with everyone (decision 2). "Deleted" means the record is gone.

### The record and who is in it

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/store.js`, load | Makes a Lobby when there is none | Must stop, or every new environment gets a stray space | Must stop, or it comes back at the next start |
| `server/store.js`, `spaces` | Everyone is a member; `isLobby: true`. The record's own member list starts empty | The list must be filled once, with everyone, or nobody is in it | Nothing left to do |
| `server/store.js`, `updateSpace`, `removeSpace`; `server/space-erase.js` | Refuses a colour, template, members, who can enter, closing, a welcome note, call settings, Opens on, and delete | The refusals go; delete waits for step 3 | The erase already clears everything a space holds |
| `server/space-access.js` | Lets every account in, whoever is a member; never closed, never open to door guests | Must follow the member list, or an owner cannot take anyone out | Nothing left to do |
| `server/index.js`, spaces lists, pins, profile, access requests | Leave it out | Works like any space | Nothing left to do |

### Chat, the call and the stream

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/chat-history.js` | Keeps its chat and each person's Assistant messages, by the same rules as every space ("Its chat", below) | The same chat, shown again | Lost |
| `POST /api/spaces/:id/chat/pictures` | Refuses pictures in the Lobby's chat | The refusal goes | Nothing left to do |
| `server/index.js`, live stream | Sends the Lobby's chat to every space's page, to those who may read it | Must stop: a space's page needs only its own chat | Nothing left to do |
| `activeSpaceId()`, `GET /api/status` | The stream follows the first owner online, else the Lobby | Goes in step 1 (decision 4) | Must answer "none" |
| `POST /api/token`, `POST /api/call/join`, `server/call-names.js` | Use the Lobby when no space is named | Works | Must ask for a space |
| `POST /api/asides/return` | Sends people to the Lobby when the space they came from is gone | Goes in step 1: Home instead | Fails: there is no space to answer with. Must answer Home |
| `modules/stream/src/stream-keyed.js`, `host.media.watch` (`public/sdk/host.js`, `public/module-host.js`) | An OBS box watches the Lobby while its person is away | Works | Must watch nothing. The Stream module gets a version bump |
| Coffee Pub Studio, a separate app (not an environment) | Reads `isLobby` from `GET /api/status` (from plan-home-lobby; Studio's code is not here) | The field goes, and Studio is changed to match | The same |

### Modules, Today and the calendars

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/modules.js`, `refusedInLobby()` | Only a module with `surfaces.canvas.lobby` is on there: the Calendar | Every enabled module is on, as in any space; only the Calendar's tab shows at first ("Its modules", below). Data other modules kept there from before 2026-09-25, if any, shows again | The field and the refusal go |
| `modules/calendar`, `modules/todo` | Leave its events and tasks out of the cross-space pages | They show, to its members. Both modules get a version bump | Its events are lost |
| `server/today-walk.js` | Reads its events, because everyone is a member | Only its members see them | They go |
| `server/today.js`, `server/search.js`, the Dashboard | Never a space row, a search place or a Dashboard. Its unread notices still reach Today's read | Works like any space | Nothing left to do |
| The published calendar and calendar addresses | Never in them | It joins the published calendar, where there is one, unless its **In the published calendar** switch is turned off | Nothing left to do |
| `server/booking.js` | Never offered on a booking page | Offered to its members | Nothing left to do |

### Guests, agents and notices

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| Guest link (`/guest/<token>`) | An old Lobby link still works and shows the Lobby's chat | Set up can turn it off | The link stops |
| Agents (`agentWorksIn`) | Never in the Lobby | Left out when the list is filled; an owner could add one later, as anywhere | Nothing left to do |
| `server/added-notices.js` | Says nothing about the Lobby | The first fill tells nobody; later changes are told as anywhere | Nothing left to do |

### Templates and the pages

| Where | What it does | If normal | If deleted |
|---|---|---|---|
| `server/templates.js`, `templates/*.json` (all seven), `public/template-fields.js`, `public/template-offer.js` | A template gives the Lobby a name and description, once, and offers them on a switch | Would rename an ordinary space: must go | Fails: there is nothing to rename. Must go |
| The Lobby's own template | It has none and reads the environment's | It has none until an owner picks one in Set up, so it reads the plain words and has no phases | Nothing left to do |
| `public/space.js`, `public/primary-nav.js` | Hide its card and its switcher entry; send `/#join=lobby` to Home | These go | The usual answer for a space that is gone |
| `public/space-setup.js`, `public/admin.js` | No Edit, no Set up; "Everyone" | These go | Nothing left to do |
| Words: `public/admin.html`, `public/host.html`, `public/space-setup.js` ("Its members stay in the Lobby") | Name the Lobby to people | Untrue: must go | Must go |
| About 60 files under `tools/` and the modules' tests | Name `lobby` or expect one | Many need the same check in a new shape | The same |

`server/migrate-names.js` also names it, in the old names migration. Leave it alone.

### Its chat

Once shown, its chat is simply there, like any other space's. The code has no separate rule for the Lobby:

- It is in the same file as every space's (`chat.json`, under the id `lobby`), and each person's Assistant messages are in `chat-private.json`.
- Every space keeps the last 500 messages and each person's last 200 Assistant messages, and **none older than 30 days**. The Lobby is the same.
- The one difference is pictures, which the Lobby's chat refuses. That refusal goes.

So nothing has to be saved or moved. But "kept like any other space's" means 30 days: what people wrote on Home, last on 2026-12-18, goes around 2027-01-17 whether the space is shown by then or not. If step 2 lands later than that, the chat starts empty.

### Its modules

- **Today** the Lobby has the Calendar, Chat and the call. Every other module is refused there.
- **A normal space** has every module that is enabled in the environment. There is no switch for one space, and the code does not let a template turn one off either: a template names modules, sets them up and says which tabs show.
- **So a minimal space is a matter of tabs.** With nothing set, the old Lobby would show a tab for every enabled module. To be "calendar and chat", the one-time write also hides every module's tab but the Calendar's. Chat and the call sit beside it, as in every space, and it opens on the Dashboard like any space.
- **To add more,** an owner opens **Set up** > **Settings** > **Layouts** and shows another tab. Picking a template there adds its words and phases, and **Reset tabs** then gives that template's tabs.
- The hidden modules are still on, only without a tab. A module enabled later shows its tab, as in any space whose tabs were set earlier.

Two user guides say otherwise: `userguide-modules.md` ("Which modules a space has") and `userguide-spaces.md` ("A space's own template") say a template turns modules off in a space. The code and its comment (`onInSpace()` in `server/modules.js`) say it does not. That is for content-manager to check.

### How this was checked

- **Run by a tool, 2026-12-28:** a throwaway server with the project template, no LiveKit, asked over its API. A Lobby event with a reminder showed in `GET /api/today` as the next step and in the week for a member and the admin. The reminder reached the member's bell. `/modules/calendar?space=lobby` answered 200. A Lobby guest link could be made. Delete answered "the Lobby cannot be deleted". To-do was refused there.
- **Run the same way, later that day:** the Lobby beside a new space. The Lobby listed only the Calendar with Chat and the call; the new space listed all eight enabled modules that go in a space. Both chats took a message and are kept in the one file. A picture was refused in the Lobby (403) and taken in the space. With nothing set, the Lobby's stored tabs hide nothing.
- **Read as code only:** everything else here, including what the bell and the toast open.
- **Not checked:** Thomas's servers (which Lobbies hold what, and which event his reminder is), Coffee Pub Studio, and anything on a real call or in OBS.

## Decisions

Thomas, 2026-12-28.

1. **People land on Today.** "We will be sticking with 'Today' as the place they land."
2. **When the old Lobby shows as a normal space, everyone in the environment is in it.** What follows:
   - its Calendar reminders keep reaching everyone, and everyone sees its events, its last 30 days of chat and a new card on Home;
   - an owner can take people out later, and from then on they cannot read it;
   - its member list has to be written once, because today it is empty and "everyone" is worked out on each read.
3. **New environments do not start with a shared space.** No Lobby is made, and templates lose the Lobby's name and description. An owner's own saved template that has them needs saving again.
4. **The stream and an OBS box follow nothing when nobody is in a call.** There is no default place, and every fallback to the Lobby goes.
5. **Once it shows, the old ones are deleted, one environment at a time.** Look first, make again what is worth keeping, then delete.
6. **It is a minimal space with the Calendar and Chat, and works like any other.** "If this becomes a normal space, per the plan, it gets the same functionality as other spaces, right? So the chat would be there. It would just be a minimal space with calendar and chat, yeah?" So its old chat needs no export and no copy.
7. **This is a global change,** the same for every environment. "Why are you asking a question specific to one environment? This is a global change."

**A Lobby guest link:** Thomas knows of none in use. Deleting the Lobby ends any there is, and nothing replaces it.

**Coffee Pub Studio** follows from the rules, not from a question. It is another app that reads `GET /api/status`. The product is unreleased, so there is no compatibility layer (`CLAUDE.md`, Rules): the field is removed and Studio is changed to match. It holds nothing up.

A shared place on purpose (option C) is not being built. Thomas: "I suppose there is a use case for anyone on the server having a share place, but not convinced."

## The options, as laid out

Thomas chose A, then B. Kept here for the reasons.

### A. Show it as a normal space

It gets a card for its members, **Edit**, members, a choice of template and every enabled module. The id stays `lobby`, so its chat, events and guest link stay where they are, with nothing copied.

- **For:** nothing is lost. The reminder has a place again. The guest link can be turned off. Most special cases go.
- **Against:** one more space to look at until it is deleted. Everyone gets one more card.
- **Cost:** medium. It touches who may enter a space, so it is core work.

### B. Delete it

Safe only after the fallbacks above are gone. For each environment, the delete takes:

- the chat of the last 30 days. Nothing was added from Home after 2026-12-18, so except for what guests post, it empties by itself around 2027-01-17;
- each person's Assistant messages there;
- its Calendar events and their reminders;
- its guest link, and anything other modules kept there long ago.

**Keeping any of it.** The product is unreleased, so there is no automatic migration (`CLAUDE.md`, Rules). Two plain ways:

- **After A (chosen, decision 5):** open the space, make again the few events worth keeping in the right space, then delete. Nothing to build.
- **Without A:** a one-time **Move its events to...** in Manage, which writes each event and its reminder into a space the owner picks and says how many moved. It is new code used once per environment. Chat would not move.

An environment's copy (the export) holds its chat, events and reminders as files, but not private Assistant messages.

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

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Card, Edit, members, guest link, template choice | Home's cards, Manage's row and the Set up panel, for every space | Use it; remove the Lobby's exceptions |
| Delete and all that goes with it | `eraseSpace` and the question in Set up | Use it; remove the refusal |
| Going Home when a space is gone | `landOnHome()` in `public/space.js` | Use it |
| Open to every account | **Who can enter** (`entry: "accounts"`) | Use it |
| Showing only the Calendar's tab, and adding more | The space's stored tabs (`tabs.hide`) and **Layouts** in Set up | Use it |
| Everyone a member automatically | Only the Lobby's own rule | Not built. If C is ever chosen, extend core once |

## The contract

- **Server.**
  - `lobby` is an ordinary id. `mayEnter` and the member list treat it as any other, and nothing asks whether a space is the Lobby.
  - **`isLobby` is removed cleanly** from every answer (`GET /api/spaces`, `/api/presence`, `/api/status`) and from the pages and checks that read it. No API page names it today; the builder updates the ones that describe those answers.
  - **The member list is filled once.** At the first start after step 2, an environment that has an old Lobby gets every account it has at that moment written as a member, and a stored mark so it never happens again, even if an owner later empties the list. Agents are left out: they count as accounts, but have never been allowed in the Lobby. Nobody gets an "added" notice.
  - **The same write sets its tabs:** the Calendar's shown, every other module's hidden, unless an owner's tabs are already stored. An environment without the Calendar enabled gets no tabs written.
  - **This is a one-time data write,** which `CLAUDE.md` (Rules, no migrations) otherwise rules out. Decisions 2 and 6 need it. It is this one write only, and it is removed once Thomas's environments have run it.
  - **Accounts made later are not added.** Nothing would add them, as with any space: an owner adds them, or opens the space under **Who can enter** (the open question).
  - No Lobby is made at start. A record already there is kept as it is.
  - `activeSpace` in `GET /api/status` and in presence is `null` when no owner is online in a space. That is today's rule for whom the stream follows, with "none" in place of the Lobby. An OBS box watches nothing while its person is away.
  - `POST /api/token` and `POST /api/call/join` answer 400 with a plain sentence when no space is named.
  - `POST /api/asides/return` answers `{ space: null }` when the space is gone, and the pages go Home.
- **Pages.** Members see its card and its place in the left column. Owners see its row with **Edit** and the arrows. A person who is not a member sees nothing of it. No sentence names the Lobby.
- **Templates.** The `lobby` field goes from the format, the seven files, the editors and the offer. A template file refuses fields it does not know, so an owner's own saved template that carries `lobby` must be saved again without it. The builder counts these first and says what happens to them.
- **Delete** stays refused, "This space can't be deleted yet.", until step 3.

## Left to build, in order

Each step is a try build unless Thomas says otherwise. All three are core. The order is fixed: a Lobby can stop being made only once nothing needs one.

0. **Look first** (Thomas, no build). On each environment, open `/modules/calendar?space=lobby` and note what is there. Delete or change the event behind the reminder. This alone stops it.
1. **Remove the fallbacks** (server-development, then experience-design for the pages; the larger model). The call, token, aside, stream and OBS fallbacks answer "none" or Home (decision 4). The extra Lobby chat on every live stream stops. Nothing a signed-in person sees changes, except an OBS box whose person is away. `activeSpace` can now be `null` in `GET /api/status`, and Studio is changed to match. Nothing blocks it.
2. **Show it as a normal space, with everyone in it** (server-development for the access rule, the one-time write and the start; experience-design for Home, Manage and Set up; the larger model, since it changes who may enter a space). No Lobby is made for a new environment, and the template field and the words go in the same step (decisions 2 and 3). Its chat takes pictures, and only the Calendar's tab shows (decision 6). Needs step 1. `isLobby` goes in this step and not in step 1: until the space is shown, Home and Manage use it to hide the card and to say "Everyone". Studio is changed to match in the same step.
3. **Allow the delete** (server-development; small). The refusal goes, and the ordinary **Delete** works. Needs step 2.
4. **Delete the old ones** (Thomas, no build; decision 5). For each environment: look, make again what is worth keeping in the right space, then delete. This ends any guest link to it.

## Verify

- **Step 0:** Thomas, on his servers.
- **Step 1:** by a tool, on a throwaway server: `check-live`, `check-presence`, `check-obs-reactions`, and new cases for a token and a call join with no space, and for an aside whose space is gone. Real calls, OBS and Studio are Thomas's to try.
- **Step 2:** by a tool: `check-access`, `check-templates`, `check-setup-tabs`, `check-nav`, `check-calendar-todo`. New cases, on a data folder that has an old Lobby with chat, an event, a reminder and a guest link:
  - after a start, all four are still there, every person is a member and no agent is;
  - a reminder still reaches everyone;
  - only the Calendar's tab shows, an owner can show another in Set up, and a restart does not hide it again;
  - its chat reads as before and takes a picture;
  - no answer has `isLobby`;
  - a person an owner takes out is refused its chat, events and call, as for an unknown id, and stays out after a restart;
  - an account made afterwards is not in it;
  - an owner can open Set up and turn the guest link off;
  - a new data folder has no Lobby.

  In headless Chromium at 1280 and 390, as an owner, a member and a person who is not a member.
- **Step 3:** by a tool: `check-space-erase` run on `lobby`, then a restart, and it does not come back. Its event is gone from Today, and its reminder does not fire.

## Risks

- **Access.** Today any account may read the Lobby. If one of the access exceptions is missed in step 2, people an owner took out could still read it.
- **Old things showing again.** The last 30 days of chat, old events and any old module data become visible to everyone in the environment.
- **Agents.** They are accounts too. If the one-time fill does not leave them out, they gain a space nobody gave them.
- **Reminders carry on** to everyone until the event is changed or the space is deleted.
- **OBS.** A box that relied on the Lobby while its person was away will show nothing from a call.

## Open question for Thomas

Everything else was answered on 2026-12-28 and is under Decisions.

1. **Should accounts made after it shows be in it too?** Blocks nothing. (a) No, as with any space. (b) They can join themselves: an owner sets **Who can enter** to anyone with an account, which core already does. (c) Added automatically, which is new code. Lean, used unless Thomas says otherwise: (a), since the space is to be deleted.
