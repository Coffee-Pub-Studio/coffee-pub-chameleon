# Call on Move Plan

**Audience:** Thomas decides the open questions; experience-design builds the question and the move; server-development builds phase 2's server part, if there is one; content-manager documents.

**Status:** drafted 2026-12-27 from GitHub #1929 ("Keep the call when moving between projects?"); body brought into line with the product as built 2026-12-28 (Thomas said yes). One decision is made: the product asks each time (Thomas, 2026-12-27). **Phase 1 is built** and on `main`: `choices` in the confirm and the question with its three answers (#2050), and the links that reloaded the page, with Back keeping the call (#2047). Also built, as the planner suggested: a private conversation you start or accept moves your call with you without asking (question 3), and a person who was muted or Away arrives muted, for a move and for pulls (question 4). #2048 (the Dashboard shows who is on it) is related and built. One fix is decided and being built, not built (#2055): on a phone, moving to open an object and choosing **Join** keeps the object's module showing and still joins the call (Thomas, 2026-12-28). **Phase 2, staying on the call while in another project, is not built and not decided**; it waits on question 1 (Thomas: "I look forward to hearing what you guys come up with"). What was read as code only, and what no one has run: a real call (no LiveKit server in the checks); see "Verify". The user guide is [The call](../userguides/userguide-call.md), "Moving to another project while on the call"; the architecture is in [architecture-canvas](../architecture/architecture-canvas.md).

"Project" is the word a person reads for a space under the current template. This plan says **space** for the thing in code and "project" in example wording; the product takes the word from `word('space')`.

## What it is today

Read as code on `main` (`public/space.js`, `public/confirm.js`, `public/opens-with.js`, `public/sheet-history.js`) and from the pull requests; no one has tried it in a real call.

- **Moving yourself asks, once, before anything changes.** `enterFromCard()`, `joinInvitedSpace()` and `openInSpace()` call `moveCallChoice(spaceId)` first. It answers `'move'` at once (not on a call, or the space is the one you are in), else asks with `confirmDialog()` and its `choices`: **Stay here**, **Leave the call**, and **Join the call there** (**Start a call there** when nobody is on it). The question is built by the pure `moveCallOffer()` in `public/opens-with.js`, which leaves out Join when the person may not use the call there. `moveToSpace(spaceId, answer)` then moves. Phase 1 is built as the contract below says; where it differs, the section says so.
- **The answers.** Stay here changes nothing. Leave the call sets `leftCall`, so the new space's **Join on entry** does not join. Join asks `POST /api/call/join` first, while still on the old call; a refusal shows in the dialog and nothing moves; if allowed, `reconnectTo(spaceId, '', { joinCall: true })`.
- **`reconnectTo()` has `joinCall`,** separate from `keepCall`, which stays for the six pulls. It reads whether the microphone was off before leaving and the new call starts with it off (muted or Away before, you arrive muted), for a move and for pulls.
- **A private conversation you start or accept** goes through `joinPrivate()`: nothing is asked and your call moves with you; the server may refuse, and then a notice shows and you stay where you are.
- **Home, Calendar, Map, Profile and Manage keep the call.** They open over the space and mark you Away (`setAway(true)`). Back from them (`sheet-history.js`, `wide: true`, any width) closes the page and puts you back on the call instead of leaving the project page (#2047). Going Home and a phone's Back are not asked.
- **A request to enter a project** (the bell, its toast, Today, the Dashboard) opens Set up through `app:enter-space` without loading the page again (`openAsk` in `public/brand.js`, #2047). If it is for another project, the move asks like any other.
- **An aside's pull keeps you on the call,** unchanged (Thomas, 2026-09-30, "Pull keeps you on the call").
- **Leave still asks** "Leave and end your call?" with **Leave** and **Stay** (Thomas, 2026-11-01), with no second question.
- **Each space has its own call** (`callName(spaceId)`), and the server keeps one place per person (`placeOf()` in `server/live.js`). Being on one space's call while in another still has no screen and no presence record: that is phase 2. #2048 added `layout: "dashboard"` to the place so the Dashboard row shows who is on it; it does not change calls.
- **Still ends the call, by design:** a reload, closing the tab, typing an address, signing out, a computer browser's Back out of the project page, and the guest door's `/guest#home` (question 5).
- **Not built, decided, being built (#2055):** on a phone, moving to open an object and choosing **Join**. The move lands on the object's module and the call still joins, but the phone's call tab can win, so the object does not show. Decided (Thomas, 2026-12-28): the object's module stays showing and the call still joins. Join on entry does the same today, read as code; found by the builder of phase 1.

### Earlier decisions this touches

- [plan-primary-nav](plan-primary-nav.md), decision 2 (2026-10-02): another space opens as a view over the one you are in, "The call never stops", and you are Away while you look. Dropping the call was rejected because "people would think you dropped". That is the **visit view**, step 8. It is not built, so moving to another space still ends the call unless you say Join; phase 1's question exists so that never happens without a warning. The visit view is one of the ways to build "stay on this one" (phase 2, not decided).
- [plan-phone-experience](plan-phone-experience.md), decision 6, says Back from a space asks while on a call. The code instead shows Home and keeps the call, so nothing is lost and this plan adds no question there.

## Decisions

1. **When a person on a call moves to another space themselves, the product asks each time** what happens to the call (Thomas, 2026-12-27: "Ask each time"). The project manager recorded the three answers as leave the call, join the new space's call, or stay on this one. No reason was recorded, and what "stay" means exactly is question 1.

2. **On a phone, moving to open an object and choosing Join: the object's module stays showing and the call still joins** (Thomas, 2026-12-28, "The object stays showing, the call still joins"). Decided, being built as #2055; not built.

Phase 1's contract below was the planner's proposal; Thomas confirmed only decisions 1 and 2, and the rest was built as proposed (the project manager took the planner's lean for small choices, as the rules allow). Phase 2 is the planner's proposal and is not decided. Points that are his to settle are under "Open questions".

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

## The contract: phase 1 (built)

What follows is the contract as built. Read from code and from the pull requests (#2047, #2050); checked by a tool where "Verify" says so, never in a real call.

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

## Phase 2: stay on this call while in another project (not decided, not built)

Nothing here is decided or built. Thomas said he looks forward to hearing what comes up; the options below are the planner's, as drafted 2026-12-27, and nothing is added to them.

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

Phase 1, built (on `main`):

1. **`choices` in `public/confirm.js`** (#2050): the option, its stacked layout, its entry on the Design System's Confirm page and in `documentation/designsystem/`, and `tools/check-confirm.mjs`. A refusal inside any confirm is now drawn in the error colour.
2. **The question and the three answers** (#2050): the pure function, `moveCallChoice()`, the three movers, `joinCall` on `reconnectTo()`, and the check before leaving. Also built: muted or Away arrives muted, and a private conversation moves your call without asking.
3. **The links that reloaded the page** (#2047): the bell's, its toast's, Today's and the Dashboard's requests open Set up through `app:enter-space`. Back from Profile, Manage, Home and a module's page keeps the call.
4. **Documentation** (content-manager): the user guide for the call and the architecture page for navigation. Not part of the try builds; status not checked here.

Decided, being built:

5. **#2055, the phone's Join choice** (experience-design): the object's module stays showing and the call still joins.

Phase 2, after question 1, not started: the contract (product-planner), presence and moderation (server-development), then the call apart from the space and the bar (experience-design).

## Verify

Checked by a tool (per the pull requests; not re-run for this edit):

- **`tools/check-confirm.mjs`:** `choices` answers each id. Escape, the close button and a click outside answer `false`. Focus starts on Stay here. A refusal from `run` keeps the dialog open. `cleanConfirm()` drops `choices`.
- **`tools/check-canvas.mjs`:** it pins today's rule that moving yourself never joins, and must change with it. It should hold that only `moveCallChoice()` leads to `joinCall`, that the three movers ask before they change anything, that `keepCall` is still for the six pulls only, and the pure function's table (on a call or not, may join or not, somebody on the call or not).
- **`tools/check-call-move.mjs` (new, #2050),** in a browser with the stand-in call library that `tools/check-leave-confirm.mjs` uses, at 1280 and 390 px:
  - off a call, no question;
  - Stay here keeps the space, the call and an open page;
  - Leave arrives off the call, also where Join on entry is on;
  - Join arrives on the new call;
  - a refused join stays on the old call and shows the reason;
  - Home does not ask, and a pull does not ask;
  - a `/?setup=` link asks.

- **`tools/check-call-kept.mjs` (new, #2047),** in a browser at 1280 and 390 px: Back keeps the call, and the bell's request does not reload. Today's and the Dashboard's requests are source assertions only (`check-nav`); the toast's is read as code.

Not checkable without a real LiveKit call, and not verified by anyone: that sound and the microphone really move from one call to the other, how long the gap is, and that an iPhone or iPad starts the new call from the press in the dialog.

## Open questions

Phase 1 has none left open. Question 1 blocks phase 2.

1. **What does "stay on this one" mean?** Not decided. (a) Do not move; (b) move, and keep talking on the old call from a call bar; (c) look at the other project while Away, as decided on 2026-10-02. **Suggestion:** (a) in phase 1, which already stops calls ending without warning, then (b) as phase 2. Phase 1 built (a) as **Stay here**.
2. **Should going Home ask too?** Built as the suggestion: no, the call is kept, so there is nothing to choose. Thomas has not said otherwise.
3. **Should a private conversation you accept or start yourself ask?** Built as the suggestion: no; your call moves onto it, as a pull does (`joinPrivate()`).
4. **If you were muted, do you arrive muted?** Built as the suggestion: yes, if you were muted or Away, for this move and for pulls.
5. **Should a guest from the guest door be asked too?** Not built. **Suggestion:** later, on its own; it needs that page to stop reloading.

Questions 2 to 4 were taken at the planner's lean and built; Thomas can still change them.
