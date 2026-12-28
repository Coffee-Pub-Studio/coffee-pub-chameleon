# Call on Move Plan

**Audience:** Thomas decides the open questions; experience-design builds the question and the move; server-development builds phase 2's server part, if there is one; content-manager documents.

**Status:** drafted 2026-12-27 from GitHub #1929 ("Keep the call when moving between projects?"). One decision is made: the product asks each time (Thomas, 2026-12-27). **Phase 1 is built** (steps 1 to 3: `choices` in the confirm, the question and its three answers, and the links that reloaded the page; #2047 and #2050, on `main` 2026-12-27). Also built, as the planner suggested: a private conversation you start or accept moves your call with you without asking (question 3), and a person who was muted or Away arrives muted, for a move and for pulls (question 4). **Phase 2, staying on the call while in another project, is not built**; it waits on question 1. Not verified by anyone: a real call (no LiveKit server in the checks). The user guide is [The call](../userguides/userguide-call.md), "Moving to another project while on the call"; the architecture is in [architecture-canvas](../architecture/architecture-canvas.md).

"Project" is the word a person reads for a space under the current template. This plan says **space** for the thing in code and "project" in example wording; the product takes the word from `word('space')`.

## What it is today

Read as code on `main` at `ebd5766f`; not tried in a real call.

- **Moving yourself ends the call, with no question.** Three functions in `public/space.js` move a person: `enterFromCard()`, `joinInvitedSpace()` and `openInSpace()`. When already in a space each calls `reconnectTo(spaceId)`, which calls `leaveSpaceNow()`, which calls `stopCall()`. The new space is then entered.
- **You arrive out of the new call, unless that space has Join on entry.** `autoJoinOnEntry()` then joins you with the microphone and camera off.
- **An aside's pull keeps you on the call.** The six pulls pass `{ keepCall: true }`, and `enterSpace()` joins the new call (Thomas, 2026-09-30, "Pull keeps you on the call").
- **Leave already asks.** On a call, `leaveSpace()` asks "Leave and end your call?" with **Leave** and **Stay** (Thomas, 2026-11-01). Moving to another space ends the same call and asks nothing.
- **Home, Calendar, Map, Profile and Manage keep the call.** They open over the space and mark you Away (`setAway(true)`): you hear nothing, and your microphone and camera are held off.
- **Each space has its own call** (`callName(spaceId)`), and the server keeps one place per person (`placeOf()` in `server/live.js`). Being on one space's call while in another has no screen and no presence record.
- **Some links reload the page, which also ends the call.** A request to enter a space (`/?setup=<id>#members`) is opened with `window.location.href` from the bell and its toast (`public/brand.js`) and from Today (`go()` in `public/today.js`).

### Earlier decisions this touches

- [plan-primary-nav](plan-primary-nav.md), decision 2 (2026-10-02): another space opens as a view over the one you are in, "The call never stops", and you are Away while you look. Dropping the call was rejected because "people would think you dropped". That is the **visit view**, step 8. It is not built, so today's product does what was rejected. It is one of the ways to build "stay on this one" (phase 2).
- [plan-phone-experience](plan-phone-experience.md), decision 6, says Back from a space asks while on a call. The code instead shows Home and keeps the call, so nothing is lost and this plan adds no question there.

## Decisions

1. **When a person on a call moves to another space themselves, the product asks each time** what happens to the call (Thomas, 2026-12-27: "Ask each time"). The project manager recorded the three answers as leave the call, join the new space's call, or stay on this one. No reason was recorded, and what "stay" means exactly is question 1.

Everything below is the planner's proposal until Thomas confirms it. Points that are his to settle are under "Open questions".

## Reuse check

| Piece | What core has | Which of the three |
| --- | --- | --- |
| The question | `confirmDialog()` in `public/confirm.js`: title, message, focus, Escape, and `run`, which keeps the dialog open and shows a refusal. It answers only yes or no | **Extend core once**: a page-only `choices` option. No module has a copy to move onto it |
| Moving between spaces | `reconnectTo()`, `leaveSpaceNow()`, `join()`, `enterSpace()` | Use it, with one new option |
| Joining the new call | `joinTheCall()` and `startCall()`, as a pull uses | Use it |
| May I join there | `POST /api/call/join`: access, the Conference permission, the plan's limit on calls | Use it, asked before leaving. No server change |
| Not being joined after saying Leave | `leftCall`, read by `shouldAutoJoin()` | Use it |
| Who is on the new call | `presenceUsers` (`space`, `inCall`) from `GET /api/presence` | Use it |
| A small call strip (phase 2) | The strip shown when the call is out of the column: microphone, deafen, camera, hang up | Extend it, if phase 2 is a call bar |

Nothing here belongs in a module, and no new SDK call is needed.

## What counts as moving

| What the person does | Ask? |
| --- | --- |
| Picks another space in the left nav, the switcher, a Home card or a card's module button | Yes |
| Opens an object, a search result or a Today row that lives in another space | Yes |
| Opens another space's Set up or Agents view, or a request from the bell or Today | Yes. The links that reload the page today must go through the page's own move first (step 3) |
| Makes a new space, which then opens on Set up | Yes, after it is made. Staying keeps the new space and does not open it |
| Goes Home, or opens Today, Calendar, Map, To-do, Profile or Manage | No. The call is kept and you are Away, as now. Picking another space from there asks |
| Presses Back on a phone | No. It shows Home with the call kept |
| Accepts or starts a private conversation | See question 3 |
| Is pulled into an aside or back, presses Rejoin call, or is brought back | No. The call moves with you, as now |
| Presses **Leave** for the space | No second question. It keeps its own |
| Is removed from the space, or the space is deleted | No. It is not their move |
| Opens a space in a new tab | No. This tab and its call are untouched |
| Reloads, closes the tab, types an address, signs out, or uses a computer browser's Back out of the page | No. The page is going, and a browser allows no question of ours there |

Not on a call, nothing asks and moving is one press, as now.

## The contract: phase 1

### What a person sees

One dialog, in the middle of the window, over whatever they pressed:

> **Move to Paris?**
> You're on the call in Kyoto.
>
> **Stay here** | **Leave the call** | **Join the call there**

- **Stay here** cancels the move: still in Kyoto, still on its call. This is what "stay on this one" can honestly mean before phase 2. The person cannot see Paris and stay on Kyoto's call yet.
- **Leave the call** moves to Paris, off any call.
- **Join the call there** moves to Paris and onto its call. With nobody on that call it reads **Start a call there**, so nobody starts one by surprise.
- The third choice is left out when this person may not use the call in Paris, or it has none.
- Both names come from `spaceDisplayName()`. In an aside the message is "You're on the call in an aside."
- No "remember my answer", in this dialog or in Settings: Thomas said ask each time.

**Keyboard.** Focus starts on **Stay here**, so Enter never ends a call by accident. Tab goes through the choices and the close button and stays in the dialog. Escape, the close button and a click outside all mean **Stay here**. Focus returns to what was pressed.

**Phone.** The same small dialog, not a full sheet. The choices are stacked at full width, 44 px high. They stack on a wide window too if the three do not fit the dialog's 360 px.

**Screen reader.** The dialog is an `alertdialog`, named by its title and described by its message, as every confirm is.

### What each answer does

**The question comes before anything changes.** Today the callers set `landOn`, call `canvas.requestOpen()`, or close an open page before they move. All of that waits for the answer, so **Stay here** leaves the page exactly as it was, including Home or a page open over the space.

| Answer | In code |
| --- | --- |
| Stay here | Nothing runs. The caller returns, and nothing is left pending |
| Leave the call | `leftCall = true`, then `reconnectTo(spaceId)`. `join()` runs as a pull there, so `leftCall` holds and the new space's **Join on entry** does not put them on a call they just declined. That is the one change from today |
| Join the call there | `POST /api/call/join` for the new space **while still on the old call**. If it is refused, the dialog stays open with the server's sentence and nothing has moved. If it is allowed, `reconnectTo(spaceId, '', { joinCall: true })`, which leaves, enters and joins through `joinTheCall()` |

- **One function asks.** `moveCallChoice(spaceId)` in `public/space.js` answers `'stay'`, `'leave'` or `'join'`. Not on a call, or when the space is the one they are in, it answers `'move'` at once with no question, and today's code runs unchanged (`leftCall` is not touched). The three movers call it first. What to show is a pure function beside `shouldAutoJoin()` in `public/opens-with.js`, so a check can run it without a page.
- **`reconnectTo()` gains `joinCall`,** separate from `keepCall`, which stays for pulls only.
- **`confirmDialog()` gains `choices`,** an array of `{ id, label, kind, run }`. It resolves to the chosen `id`, or `false` for Stay here. `cleanConfirm()` does not pass it through, so a module cannot send it. Every existing caller is unchanged.
- **The microphone** follows a press on **Join the call**: it comes on, unless push to talk holds it, and the camera is off (question 4 may change this). The new space's Join on entry does not make it a quiet join, because the person pressed Join.

### When the new call cannot be joined

| Case | What happens |
| --- | --- |
| Voice and video are off, or this person's role has no **See and join the conference** there | No Join choice |
| The plan's limit on calls at once is reached | The server's sentence in the dialog. Still on the old call. Someone alone on the old call is not counted against themselves (`callsCapRefusal()` leaves them out) |
| The new space is closed, or they were taken out of it since the page read it | The server's sentence in the dialog. Still on the old call |
| The call itself is full | There is no limit on people in one call today, so this cannot happen |
| The server allows it, then the call service does not answer | They are in the new space, off both calls, with today's "Call not started" message. The old call has ended and is not rejoined by itself |

The check before leaving may hold one of the plan's call slots for up to 15 seconds, as pressing Join does now.

### Guests and agents

- **A guest by link** has one space, so never sees the question.
- **A guest from the guest door** changes space through `/guest#home`, a real page, which ends the call without a question. Phase 1 leaves that as it is (question 5).
- **An agent** is never on a call and has no page, so nothing applies.

## Phase 2: stay on this call while in another project

The large part. Phase 1's **Stay here** does not move you. Phase 2 lets you be in Paris and stay on Kyoto's call. The call connection is already one object for the whole page, so it can outlive a space. What ties it to one is everything around it.

| Option | What it is | What it costs | What it rules out |
| --- | --- | --- | --- |
| A. The visit view | Paris opens over Kyoto. You stay in Kyoto, on its call and Away: heard by nobody, hearing nobody. Already decided in [plan-primary-nav](plan-primary-nav.md), step 8 | A second canvas on the page, a second module stream, chat sent by the server for the visited space. Presence and moderation stay as they are | Talking while you work in Paris |
| B. A call bar | You really move to Paris. A bar on every page says "On the call in Kyoto" with the microphone, deafen, camera, hang up and **Go back** | The list below, front end and server | Being on Paris's call at the same time. It also changes the 2026-10-02 rule that you are Away while in another space |
| C. Nothing more | Phase 1 is enough | Nothing | Seeing one project while on another's call |

**Suggestion: B**, built only once phase 1 has been used on real calls. It is the only one where you can keep talking, which is the point of staying on a call. If looking something up is all that is needed, A is already decided and leaves presence alone.

What B needs:

1. **The call apart from the space.** `leaveSpaceNow()` stops ending the call when the answer is to stay. The call keeps its own space id, and the tiles, asides, messages and call settings that read `currentSpace` read that instead. `startCall()` also stops itself when the Conference closes, which must not happen on a move.
2. **Presence with two facts.** The server keeps where a person is and, separately, which call they are on. Today `placeOf()` and `mergeCall()` count someone as on the call only in the space they are in, so Kyoto would show them gone while they are still talking.
3. **Moderation follows the call.** Mute, kick, pull aside and bring back find a person by their place today. They must find someone who is on Kyoto's call from Paris, and losing access to Kyoto must end the call.
4. **The microphone and the tiles.** The microphone stays as it was. Sound keeps playing. The bar shows who is speaking; faces come back with **Go back**, or in the call's own window, which already exists.
5. **The bar on every screen,** including a phone, Home and pages open over the space, built from the call strip there is today.
6. **The question's words.** **Stay here** gives way to **Stay on this call**, which moves you, and Cancel means do not move. While the bar shows, Paris offers **Join the call**, which leaves Kyoto's.

Phase 2 gets its own contract, written into this plan, once Thomas picks A, B or C.

## Left to build, in order

Phase 1:

1. **`choices` in `public/confirm.js`** (experience-design): the option, its stacked layout, its entry on the Design System's Dialogs page (`public/design-system/components-2.js`) and in `documentation/designsystem/`, and `tools/check-confirm.mjs`.
2. **The question and the three answers** (experience-design): the pure function, `moveCallChoice()`, the three movers, `joinCall` on `reconnectTo()`, and the check before leaving.
3. **The links that reload the page** (experience-design): the bell's, its toast's and Today's `/?setup=` links go through `app:enter-space` with `action: 'setup'` when the space page can take it.
4. **Documentation** (content-manager), if the build kind includes it: the user guide for the call and the architecture page for navigation.

Steps 1 to 3 ship together as phase 1. This is a core change, not a module change.

Phase 2, after question 1: the contract (product-planner), presence and moderation (server-development), then the call apart from the space and the bar (experience-design).

## Verify

Checked by a tool:

- **`tools/check-confirm.mjs`:** `choices` answers each id. Escape, the close button and a click outside answer `false`. Focus starts on Stay here. A refusal from `run` keeps the dialog open. `cleanConfirm()` drops `choices`.
- **`tools/check-canvas.mjs`:** it pins today's rule that moving yourself never joins, and must change with it. It should hold that only `moveCallChoice()` leads to `joinCall`, that the three movers ask before they change anything, that `keepCall` is still for the six pulls only, and the pure function's table (on a call or not, may join or not, somebody on the call or not).
- **A new `tools/check-call-move.mjs`,** in a browser with the stand-in call library that `tools/check-leave-confirm.mjs` uses, at 1280 and 390 px:
  - off a call, no question;
  - Stay here keeps the space, the call and an open page;
  - Leave arrives off the call, also where Join on entry is on;
  - Join arrives on the new call;
  - a refused join stays on the old call and shows the reason;
  - Home does not ask, and a pull does not ask;
  - a `/?setup=` link asks.

Not checkable without a real LiveKit call: that sound and the microphone really move from one call to the other, how long the gap is, and that an iPhone or iPad starts the new call from the press in the dialog.

## Open questions

None blocks phase 1 if the suggestions are taken. Question 1 blocks phase 2.

1. **What does "stay on this one" mean?** (a) Do not move; (b) move, and keep talking on the old call from a call bar; (c) look at the other project while Away, as decided on 2026-10-02. **Suggestion:** (a) in phase 1, which already stops calls ending without warning, then (b) as phase 2.
2. **Should going Home ask too?** **Suggestion:** no. The call is kept, so there is nothing to choose.
3. **Should a private conversation you accept or start yourself ask?** It is a call and nothing else, and today you arrive out of it and must press Join. **Suggestion:** do not ask; move onto its call, as a pull does. That is a change to what happens now, so until it is answered it asks like any other move.
4. **If you were muted, do you arrive muted?** Joining turns the microphone on today, also after a pull. **Suggestion:** arrive muted if you were muted or Away, for this move and for pulls.
5. **Should a guest from the guest door be asked too?** **Suggestion:** later, on its own; it needs that page to stop reloading.
