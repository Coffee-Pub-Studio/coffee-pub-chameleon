# Call on Move Plan

**Audience:** Thomas decides; experience-design builds the question and the move; server-development builds the server part of
Away; content-manager documents.

**Status:** drafted 2026-12-27 from GitHub #1929 ("Keep the call when moving between projects?"). The product asks each time
(Thomas, 2026-12-27). **Phase 1 is built** (#2047, #2050). **Phase 2, staying on the call while somewhere else, is decided by
Thomas on 2026-12-31 and built**: a person stays on the call as **Away** (#2239, with fixes from its security read in #2245).
His words: the core part of the ask had been missed, and "we need to clean our code if this is a do-over -- a version of this
already existed". So it is built on the Away that was there, and there is no "hold" anywhere. #2048 (the Dashboard shows who is
on it) is related and built. #2055 (on a phone, **Join** keeps the object's module showing) was decided 2026-12-28; whether it
has landed was not checked for this edit. Read as code and from the pull requests; no one has tried it in a real call (no
LiveKit server in the checks); see "Verify". The user guide is [The call](../userguides/userguide-call.md); the architecture is
in [architecture-canvas](../architecture/architecture-canvas.md).

"Project" is the word a person reads for a space under the current template. This plan says **space** for the thing in code and "project" in example wording; the product takes the word from `word('space')`.

## What it is today

Read as code on `main` at `f585e92c` (`public/space.js`, `public/call-away.js`, `public/opens-with.js`, `server/live.js`); no
one has tried it in a real call.

- **Moving yourself on a call asks, once, before anything changes.** `moveCallChoice(spaceId)` asks with `moveQuestion()`:
  **Stay here**, **Go and be Away**, **Join the call there** (**Start a call there** when nobody is on it; left out when the
  person may not use the call there) and **Leave the call**.
- **Going somewhere that is not a space asks too** (Today, Home, Manage, Profile, a place or a module's page): `goingTo()` asks
  with `placeQuestion()`: **Stay here**, **Go and be Away**, **Leave the call**. A phone's or a browser's Back is not asked.
- **Away keeps the call.** The microphone and camera go off, nothing is heard, and the page moves on. The top bar shows
  **Away**, the space's name and the time (on a phone without the name), beside your own picture; its menu has **Back to
  <space>** and **Hang up**. Already Away, moving again asks nothing.
- **One call at a time.** Starting or joining another call while on one asks `hangUpQuestion()`: **Hang up and join here** (or
  **start**), or **Stay Away**. A call on another device counts. The server keeps the call joined last.
- **The server keeps two facts** about a person: where they are (`space`) and which call they are on (`callSpace`, told only
  to someone who belongs to it). Mute, kick and pull find a person by the call they are on.
- **The others are told** "<name> left the call" only when the person who left was Away.
- **A private conversation you start or accept** moves your call with you without asking (`joinPrivate()`); if you are Away on
  another call, hanging it up is asked first.
- **An aside's pull keeps you on the call,** unchanged (Thomas, 2026-09-30).
- **Leave for the space still asks** "Leave and end your call?" (Thomas, 2026-11-01).
- **Still ends the call, by design:** a reload, closing the tab, typing an address, signing out, a computer browser's Back out
  of the project page, and the guest door's `/guest#home` (question 5).

### Earlier decisions this touches

- [plan-primary-nav](plan-primary-nav.md), decision 2 (2026-10-02): another space opens over the one you are in, "The call
  never stops", and you are Away while you look. Phase 2 keeps that promise by another route: you really move, and stay on the
  call as Away. Its visit view (step 8) is not built.
- [plan-phone-experience](plan-phone-experience.md), decision 6, says Back from a space asks while on a call. The code instead shows Home and keeps the call, so nothing is lost and this plan adds no question there.

## Decisions

1. **When a person on a call moves to another space themselves, the product asks each time** what happens to the call (Thomas, 2026-12-27: "Ask each time"). The project manager recorded the three answers as leave the call, join the new space's call, or stay on this one. No reason was recorded. What "stay" means was answered later, by decision 3.

2. **On a phone, moving to open an object and choosing Join: the object's module stays showing and the call still joins** (Thomas, 2026-12-28, "The object stays showing, the call still joins"). Decided, being built as #2055; not built.

3. **A person on a call can stay on it while they are somewhere else, as Away** (Thomas, 2026-12-31). Away is the earlier
   version of this and the better one; the word is **Away** everywhere, never "hold". Away is silent both ways: microphone and
   camera off, nothing heard. It is built on what existed, with leftovers removed, never a second copy.

4. **Away is added to the move question, and the other choices stay** (Thomas, 2026-12-31). Going somewhere that is not a
   space (Today, Manage and the like) asks too, with the choices adjusted: there is nothing to join there.

5. **A global indicator near the profile button shows you are Away on a call** (Thomas, 2026-12-31).

6. **Joining a call in another space asks whether to hang up the one you are Away on;** yes hangs up, and the others there are
   told (Thomas, 2026-12-31).

7. **Already Away and moving again asks nothing;** only starting or joining another call asks (Thomas, 2026-12-31).

8. **Back to Home asks nothing, you are just Away** (Thomas, 2026-12-31). Built as: a phone's or a browser's Back is never
   asked. Pressing Home in the top bar does ask ("Go to Trips?"), as going to any place that is not a space does.

9. **The "left the call" notice is only for people who were Away** (Thomas, 2026-12-31).

The rest of phase 1's contract was the planner's proposal, built as proposed (the planner's lean for small choices).

## Reuse check

| Piece | What core has | Which of the three |
| --- | --- | --- |
| The question | `confirmDialog()` in `public/confirm.js`: title, message, focus, Escape, and `run`, which keeps the dialog open and shows a refusal. It answers only yes or no | **Extend core once**: a page-only `choices` option. No module has a copy to move onto it |
| Moving between spaces | `reconnectTo()`, `leaveSpaceNow()`, `join()`, `enterSpace()` | Use it, with one new option |
| Joining the new call | `joinTheCall()` and `startCall()`, as a pull uses | Use it |
| May I join there | `POST /api/call/join`: access, the Conference permission, the plan's limit on calls | Use it, asked before leaving. No server change |
| Not being joined after saying Leave | `leftCall`, read by `shouldAutoJoin()` | Use it |
| Who is on the new call | `presenceUsers` (`space`, `inCall`) from `GET /api/presence` | Use it |
| Staying on the call while elsewhere (phase 2) | Away (`setAway()`), presence (`server/live.js`), `confirmDialog()`'s `choices`, the shared menu (`openHostMenu`), the nav registry, the call's time words | Built on them: Away extended to outlive the space; one new top-bar entry (`public/call-away.js`) |

Nothing here belongs in a module, and no new SDK call is needed.

## What counts as moving

| What the person does | Ask? |
| --- | --- |
| Picks another space in the left nav, the switcher, a Home card or a card's module button | Yes, with Away, Join or Start, and Leave |
| Opens an object, a search result or a Today row that lives in another space | Yes, the same |
| Opens another space's Configuration or Agents view, or a request from the bell or Today | Yes, the same |
| Makes a new space | Yes, after it is made. Staying keeps the new space and does not open it |
| Goes to Home, Today, a place, Profile, Manage or a module's page | Yes, with Away and Leave only |
| Is already Away and moves again | No. Only starting or joining another call asks |
| Presses Back on a phone or in the browser | No. You are Away |
| Accepts or starts a private conversation | No, the call moves with you; Away on another call, hanging it up is asked |
| Is pulled into an aside or back, presses Rejoin call, or is brought back | No. A call you are on moves with you. Away on an aside's call that ends, you stay where you are and are told |
| Presses **Leave** for the space | No second question. It keeps its own |
| Is removed from the space, or the space is deleted | No. It is not their move; the call ends and they are told why |
| Opens a space in a new tab | No. This tab and its call are untouched |
| Reloads, closes the tab, types an address, signs out, or uses a computer browser's Back out of the page | No. The page is going |

Not on a call, nothing asks and moving is one press, as now.

## The contract: phase 1 (built)

What follows is the contract as built, with the Away answers of phase 2 written in. Read from code and from the pull requests (#2047, #2050); checked by a tool where "Verify" says so, never in a real call.

### What a person sees

One dialog, in the middle of the window, over whatever they pressed:

> **Move to Paris?**
> You're on the call in Kyoto. Away, you stay on it: your microphone and camera are off and you hear nothing. Joining a call
> there hangs this one up.
>
> **Stay here** | **Go and be Away** | **Join the call there** | **Leave the call**

- **Stay here** cancels the move: still in Kyoto, still on its call.
- **Go and be Away** moves and keeps Kyoto's call, silent both ways.
- **Leave the call** moves to Paris, off any call.
- **Join the call there** moves to Paris and onto its call. With nobody on that call it reads **Start a call there**, so
  nobody starts one by surprise. It is left out when this person may not use the call in Paris, or it has none.
- Going somewhere that is not a space, the title is that place's ("Open Manage?") and there is no Join.
- In an aside the message says so. No "remember my answer": Thomas said ask each time.

**Keyboard.** Focus starts on **Stay here**, so Enter never ends a call by accident. Tab goes through the choices and the close button and stays in the dialog. Escape, the close button and a click outside all mean **Stay here**. Focus returns to what was pressed.

**Phone.** The same small dialog, not a full sheet. The choices are stacked at full width, 44 px high. They stack on a wide window too if the three do not fit the dialog's 360 px.

**Screen reader.** The dialog is an `alertdialog`, named by its title and described by its message, as every confirm is.

### What each answer does

**The question comes before anything changes.** Today the callers set `landOn`, call `canvas.requestOpen()`, or close an open page before they move. All of that waits for the answer, so **Stay here** leaves the page exactly as it was, including Home or a page open over the space.

| Answer | In code |
| --- | --- |
| Stay here | Nothing runs. The caller returns, and nothing is left pending |
| Go and be Away | `setAway(true)`, then the move; the call goes with the page (`carryCall()`), and coming back to its space takes it up again |
| Leave the call | `leftCall = true`, then the move, so the new space's **Join on entry** does not put them on a call they just declined |
| Join the call there | `POST /api/call/join` for the new space **while still on the old call**. If it is refused, the dialog stays open with the server's sentence and nothing has moved. If it is allowed, `reconnectTo(spaceId, '', { joinCall: true })` |

- **One function asks for a space, one for a place.** `moveCallChoice(spaceId)` answers `'move'` (not on a call, or back to
  its space), `'away'`, `'stay'`, `'leave'` or `'join'`; `goingTo(title, go)` asks for everywhere else. What to offer is
  `moveCallOffer()` in `public/opens-with.js`; the words are in `public/call-away.js`.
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

## Phase 2: stay on the call while somewhere else, as Away (decided, built)

Decisions 3 to 9. Built in #2239 and #2245. The options the planner drafted on 2026-12-27 (a visit view, a call bar in which
you keep talking, nothing more) are replaced: you really move, and you are **Away** on the call, not talking.

- **Presence has two facts:** where a person is and which call they are on. `PATCH /api/spaces/:id/presence` with
  `onCall: true` is about that space's call, from wherever the page is ([api-modules](../api/api-modules.md)).
- **One call per person,** the one joined last (`POST /api/call/join`). The other is ended and its page is told
  (`call-ended`, `elsewhere`).
- **The server ends the call** and says why on a kick, a lost access, a closed or deleted space, or leaving the space
  (`call-ended`: `kicked`, `left`, `access`, `elsewhere`). A kick is held for a page that is reconnecting.
- **Moderation follows the call:** someone Away on a space's call is muted or kicked from that space, wherever they are.
- **A private conversation is never named** to the stream for OBS (`activeSpace`), and `callSpace` is told only to someone who
  belongs to it.

## Left to build, in order

Phase 1, built (on `main`):

1. **`choices` in `public/confirm.js`** (#2050): the option, its stacked layout, its entry on the Design System's Confirm page and in `documentation/designsystem/`, and `tools/check-confirm.mjs`. A refusal inside any confirm is now drawn in the error colour.
2. **The question and the three answers** (#2050): the pure function, `moveCallChoice()`, the three movers, `joinCall` on `reconnectTo()`, and the check before leaving. Also built: muted or Away arrives muted, and a private conversation moves your call without asking.
3. **The links that reloaded the page** (#2047): the bell's, its toast's, Today's and the Dashboard's requests open Configuration through `app:enter-space`. Back from Profile, Manage, Home and a module's page keeps the call.
4. **Documentation** (content-manager): the user guide for the call and the architecture page for navigation. Not part of the try builds; status not checked here.

Decided, being built:

5. **#2055, the phone's Join choice** (experience-design): the object's module stays showing and the call still joins.

Phase 2, built (on `main`): presence, the server's rules, the question, the top bar entry, the Design System and the API and
architecture pages (#2239); the fixes from the security read (#2245).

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

Phase 2, per #2239 and #2245 (not re-run for this edit): `check-call-move`, `check-call-kept`, `check-canvas`, `check-live`,
`check-presence` and `check-today` follow the new contract.

Not checkable without a real LiveKit call, and not verified by anyone: that Away really silences both ways and the call holds while the person moves about, that sound and the microphone really move from one call to the other, how long the gap is, and that an iPhone or iPad starts the new call from the press in the dialog.

## Open questions

Questions 1 and 2 are answered. None blocks anything built.

1. **What does "stay on this one" mean?** Answered (Thomas, 2026-12-31): move, and stay on the call as Away (decision 3).
2. **Should going Home ask too?** Answered (Thomas, 2026-12-31): going to a place that is not a space asks (decision 4); Back
   to Home does not (decision 8).
3. **Should a private conversation you accept or start yourself ask?** Built as the suggestion: no, except that Away on
   another call, hanging it up is asked.
4. **If you were muted, do you arrive muted?** Built as the suggestion: yes, if you were muted or Away, for this move and for
   pulls.
5. **Should a guest from the guest door be asked too?** Not built. **Suggestion:** later, on its own; it needs that page to
   stop reloading.

Questions 3 and 4 were taken at the planner's lean and built; Thomas can still change them.
