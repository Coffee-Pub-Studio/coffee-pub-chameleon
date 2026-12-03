# Live Messages to a Person's Other Windows Plan

**Audience:** Thomas, who decides. server-development builds the core step (the server's live relay, the page's live
bridge and `host.live`, and their checks); content-manager writes the documentation step; the Documents module agent
later removes Documents' one-window lease in its own module lane. quality-assurance reads the core step if the build kind
calls for it, because it changes who receives a live message.

**Status:** draft, 2026-12-03, for issue #1458 ("Core: Live messages should reach a person's other windows (so Documents
can drop its one-window lease)", priority: now). The request, as the issue gives it: "a person's other windows should
hear that person's live messages, so Documents can drop its one-window-per-person lease", asked for by Thomas, who finds
the lease makes no sense beside co-editing. The project manager asked for a plan the builder can start from the same
day. Nothing is built. Thomas, 2026-12-03: "draft the plan first. critical. Move into build asap." So step 1 is approved to build as a try build once this plan is on `main`; his one open question (below) does not block it, and the plan's lean stands until he says otherwise. Drafted by product-planner. Facts are marked **(code)**, read on `origin/main` at `a78d30ed`, or
**(docs)**, read in the documentation. Nothing was run except `npm run check:docs`.

**What was read.** `CLAUDE.md`; [plan-module-live](plan-module-live.md) (Decisions, the contract);
[plan-documents-coediting](plan-documents-coediting.md) (the parts on rates and cursors); `server/module-live.js` (all);
the live section of `server/index.js` (17567-17625 and 17823-18058); `public/module-live.js` (all);
`public/module-stream.js` (its header and the relay); `host.live` in `public/sdk/host.js` (7207-7392); the live wiring
named in `public/module-host.js` (1486-1510, 2878-2880, by search only); the headers of `tools/check-module-live.mjs` and
`tools/check-sdk-live.mjs`; [api-module-sdk](../api/api-module-sdk.md), "Live messages"; [api-modules](../api/api-modules.md),
"Live messages"; the Whiteboard's pointers (`modules/whiteboard/src/whiteboard-lib-p-pointers.js`, and
`whiteboard.js` 4690-4800); the Whiteboard's presenting helpers (`whiteboard-lib-q-present.js` 60-80); Documents' sync
(`documents-lib-u-coedit-sync.js` 1-80, 600-640) and lease (`documents-lib-x-coedit-meta.js` 180-310, by search).

**Not read.** The rest of Documents' co-editing (`documents.js` beyond the lease lines found by search, the gate, the
save and cursor files), so how Documents behaves in the days between this core step and its own change was not traced;
the rest of `public/module-host.js`; the agent routes (an agent does not hold a module stream as far as the code read
shows, `moduleLiveFor` refuses a keyed viewer, `server/index.js` 17975); whether the canvas can mount the same module
twice on one page (see Risks).

## Reuse check

What core has, for each piece:

- **Who sent it, from which window.** Core already names each window: a module stream with a space is one connection in
  the live register, with an unguessable id (`ModuleLive.open`, `server/module-live.js` 113-120), said to the page as
  `ready { stream }` (`server/index.js` 17952) and already proven to be the person's own on join and leave
  (`moduleLiveConnection`, `server/index.js` 17993). **Use it**: the send names the same `stream`, checked by the same
  function. No new token.
- **Delivery.** `tellModuleLive` (`server/index.js` 17885) already walks a space's connections and skips some. **Extend it
  once**: skip the sending connection instead of every connection of the sending person.
- **A window id others may see.** Nothing in core has one: the stream id is a secret (it proves ownership) and must not
  be handed to other people. **Extend core once**: the register mints a second, public id per connection beside the
  secret one.
- **Dropping a stale message.** `host.live` keeps the last sequence number per sender's key (`public/sdk/host.js`
  7237-7267). **Extend it once**: key it by sender and window.
- **Documents' lease.** Built in the module only because core could not deliver to a person's other windows
  (`documents-lib-x-coedit-meta.js` 184-310). Once core does, the module's copy goes (step 3); nothing of it moves into
  core.

Outcome: (2), extend core once. Every module that uses `host.live` gains it (two today: Documents and the Whiteboard), and
the one module copy of the workaround is removed rather than moved.

## What it is today

- **The sender's every connection is skipped.** The send route calls `tellModuleLive(..., { except: ctx.me.key, to })`
  and `tellModuleLive` skips any connection whose `who` is that key (code: `server/index.js` 17888, 18039). So no tab of
  the sender hears the message, whether sent to everyone or with a `to` that names them.
- **That was decided.** [plan-module-live](plan-module-live.md), decision 8 (Thomas, 2026-11-09): "The sender's other tabs
  are left out, as the sending tab is." (docs). This plan replaces that decision.
- **The send does not say which window sent it.** The body is `{ topic, data, to? }` and any other field is refused
  (code: `readSend`, `server/module-live.js` 79-93). The page's bridge holds the stream id (`stream`, from `ready`) but
  sends it only on join and leave (code: `public/module-live.js` 141, 243-251).
- **A window is one module stream connection, not one browser frame.** All module mounts on a page share one stream, and
  a window frame on the Workspace hears the page's stream through the relay (code: `public/module-stream.js` 1-48). So
  "the sending window" means the sending page and every module frame relayed through it.
- **The sequence number is per module and space, not per person.** `stamp` counts up per module and space (code:
  `server/module-live.js` 278-283), and the route stamps and writes to every connection in the same synchronous step
  (code: `server/index.js` 18038-18039), so one connection always receives messages in sequence order. The SDK drops a
  message whose `seq` is not above the last one heard from the same sender key, and clears its memory on a fresh `ready`
  and when that person leaves (code: `public/sdk/host.js` 7237, 7253, 7266, 7280). Because the server never writes out
  of order to one connection, this rule is a guard against a repeat or a bug, not something that drops messages in normal
  use; keyed by person, it would also hold when a person's two windows both send, since their messages share one counter.
- **Limits that already bound fan-out.** A person has at most `LIVE_STREAMS_PER_PERSON` (default 50) module streams at
  once, counted apart from the page's live stream (code: `server/index.js` 8951-8961, 17577-17579). Sending is rated per
  person and module, per person, per guest link and per space in bytes (code: `server/index.js` 18005-18016). Nothing is
  rated per delivery.
- **Guests.** A guest's pass is minted by `POST /api/guest-join` with a new id each time (code: `server/index.js` 5584)
  and is held in the page's memory only, so a reload asks the name again (code: `public/space.js` 229-231). Each guest tab
  is therefore already a different sender, and already hears the guest's other tabs today.

### What each consumer assumes today

- **Whiteboard pointers.** Assumes nothing about own windows: `wbLiveRead` drops any message whose `from.key` is the
  viewer's own key (code: `whiteboard-lib-p-pointers.js` 121-124, called at `whiteboard.js` 4712). After this change a
  person's own pointer from another window reaches that window and is still dropped there. No change needed; no pointer
  is drawn twice. The pointer store is keyed by person, so a person moving pointers in two windows shows to others as one
  pointer jumping between two places, exactly as today.
- **Whiteboard presenting.** Storage is the truth and nothing depends on `host.live` (code: `whiteboard-lib-q-present.js`
  6-7); `wbPresentAcceptLive` is defined there and was not found called. No change.
- **Documents co-editing.** Assumes it never hears its own key from another window, and keeps that true with the lease.
  The sync session keys everything by `from.key` (code: `documents-lib-u-coedit-sync.js` 20, 612): the refusal counters,
  the roster (`roster.hear(key, ...)`, 625) and the writer, the lowest key among synced editors (25-28). Some paths already
  test `key !== o.me` (621, 627, 629), the roster does not. Once own windows hear each other, two windows of one person
  have the same key, so Documents must key its peers by person and window (step 3). Until then the lease still keeps a
  person to one editing window.

## Decisions

From the issue (Thomas's request, relayed by the project manager, 2026-12-03):

1. **A person's live messages reach their other windows, never the window that sent them.** Replaces
   [plan-module-live](plan-module-live.md), decision 8. Reason: two windows of one person editing one shared document
   must hear each other, so Documents can drop its one-window lease.
2. **The "older than the last heard" rule is per window, not per person.**
3. **The SDK documentation says so** ([api-module-sdk](../api/api-module-sdk.md), "Live messages").
4. **Documents removes its lease and its notices in a later module change**, after the core step is on `main`.

### Taken on the planner's lean (Thomas was not asked; say so if any should change)

These are technical choices inside the decisions above. CLAUDE.md says to take the lean for a small choice and record it.

5. **A window is one module stream connection.** The sending window is the connection the send names. Module frames on
   one page share that connection (the relay), so they are one window. Reason: it is the unit the server already knows,
   proves and counts; anything finer would need a new id minted by the page, which the server could not prove.
6. **The send names its window with the existing `stream` id, and it is required.** Body `{ topic, data, to?, stream }`.
   The server checks it with `moduleLiveConnection`: the person's own, open, in this space, else 409; missing or not a
   string of 1 to 64, 400. There is no send without it (no old path). Reason: the same proof join and leave already use;
   no new secret.
7. **A second, public id per window: `window`.** Minted by the register when the connection opens, 9 random bytes in
   base64url (12 characters), never the same as the secret `stream` id and never derived from it. It lives exactly as
   long as the connection: a reconnect or a reload is a new connection with a new `stream` and a new `window`. The page
   learns its own from `ready { stream, window }`; everyone else sees it as `from.window` on a message. Reason: modules
   that keep peers (Documents) must tell two windows of one person apart, and must not be handed the secret.
8. **Delivery skips only the sending connection.** Without `to`: every connection in the space whose reader may read the
   module now, the sender's other windows included. With `to`: only the named people's connections, so the sender's other
   windows receive it only when the sender names themselves. There is no `to` by window. Reason: `to` stays exact; a module
   that wants its own other windows to hear a directed message names its own key.
9. **`joined`, `left` and `people` stay per person.** A person's second window joining is still not news to anyone, and
   their own windows are still not told of their own join or leave. Reason: decision 3 of plan-module-live tracks people,
   and presence counts and the Documents editors list read it as people.
10. **The server's sequence stays one counter per module and space.** The per-window rule is the SDK's: the last `seq`
    is kept per `from.key` and `from.window`. Reason: the one counter already orders everything a connection receives;
    a counter per window on the server would add state and change nothing a receiver can see.
11. **No new limits.** A message counts once against the sender's rates, as today. Its extra deliveries go only to the
    sender's own windows, at most `LIVE_STREAMS_PER_PERSON` (50) of them, the same fan-out another person with that
    many tabs causes today.
12. **No send while the window has no stream.** While the page holds no `stream` id (before the first `ready`, or after
    `lost`), `host.live.publish` rejects with status 409 and "live messages are connecting; try again in a moment", and
    the module's `state` is `connecting`. Reason: messages are lossy and not replayed; holding them would be a queue
    nobody asked for.

## The contract

### The server (`server/module-live.js`, the live section of `server/index.js`)

- `ModuleLive.open(...)` keeps `window` beside `id` on the connection entry, from its own `makeWindow` (default
  `crypto.randomBytes(9).toString('base64url')`, handed in for checks as `makeId` is).
- `ready` on `GET /api/modules/stream?space=<id>` is `{ stream, window }`.
- `POST /api/modules/:id/live?space=<id>`, body `{ topic, data, to?, stream }`. `readSend` accepts `stream` as a field
  (and still refuses any other: "send only topic, data, to and stream"). The route checks, in this order: `moduleLiveFor`
  as today; the publish permission; the body; the size; then the connection (`moduleLiveConnection`: 400 "stream must be
  the id the module stream gave", 409 "open the space first; there is no module stream of yours there"); then the rates.
  A refused connection takes nothing from the rates.
- The `live` event is `{ module, topic, data, from: { key, name, guest, window }, at, seq, spaceId }`, where `window` is
  the named connection's public id, set by the server, never read from the body.
- `tellModuleLive(moduleId, spaceId, bytes, { exceptConnection, to })` skips the one connection whose `id` is
  `exceptConnection`. `tellModuleLivePeople` keeps skipping the person's key for `joined` and `left` (decision 9), so the
  two callers pass different things and the parameter names say which.
- **Forging.** A client can name only its own person's open connection in this space; another person's `stream`, a closed
  one or one in another space is 409. A person who names their own other window's `stream` makes the message skip that
  window and reach the one that sent it, and stamps it with that window's `window`: only that person's own windows are
  affected. `from.key`, `from.name` and `from.guest` stay the server's, as today.
- **Who newly hears anything.** Only the sender's own other connections in that space whose reader may read the module
  there now: the same reader, with the same access, rechecked as today. No other person receives a message they did not
  receive before. The one new thing others learn is `from.window`: which of a person's windows sent a message, so they can
  count how many of that person's windows send in that module. It carries nothing else.
- Guests: unchanged in kind. A guest with a valid pass sends with their stream like anyone; a guest without one still only
  receives and cannot send. Each guest tab is already its own guest.

### The page (`public/module-live.js`, `public/module-host.js`)

- The bridge keeps `window` from `ready` beside `stream`, clears both on `lost`, and tells the module its window with the
  state: `live.state { state, fresh?, window }` (`window` a string, or null while there is none).
- `live.publish` sends `{ topic, data, to?, stream }` with the current `stream`; with none it refuses as in decision 12.
  A 409 from the server clears `stream`, as a 409 on join does now.
- `cleanIncoming` requires `from.window`, a string of 8 to 24 of `A-Z`, `a-z`, `0-9`, `_` and `-`, and hands it on; a
  message without it is dropped.

### The SDK (`host.live` in `public/sdk/host.js`)

- `from` is `{ key, name, guest, tint, window }`.
- `host.live.window`: this window's id, or null until the stream is ready; it changes after a reconnect (heard as the
  `state` event with a new window).
- The stale rule: the last `seq` is kept per sender key and window. A message is dropped when its `seq` is not above the
  last one heard from that same window. Memory clears on a fresh `ready`, drops every window of a person on their `left`,
  and holds at most 500 senders (the oldest heard goes first).
- The comment block above `makeLive` replaces "The sender's own pages never hear their own messages" with the new rule.

### What a person sees

Nothing changes on screen from the core step alone. The Whiteboard draws no own pointer from another window (it drops
its own key). Documents changes only in step 3.

## Left to build, in order

1. **Core: deliver to a person's other windows** (core lane; server-development). Everything in "The contract" above, in
   one change, since the send needs `stream` from the page and the page needs the server to accept it. Files:
   `server/module-live.js`, the live section of `server/index.js`, `public/module-live.js`, the live wiring in
   `public/module-host.js` if the state event needs it, `host.live` in `public/sdk/host.js`. Checks changed (not new
   files; both already run the throwaway servers and two-tab people this needs):
   - `tools/check-module-live.mjs`, the register on its own: a connection has a `window` distinct from its `id`;
     `readSend` takes `stream` and still refuses anything else.
   - `tools/check-module-live.mjs`, point 1 on the servers: its "never the sender's own two tabs" becomes: a member with
     two tabs sends from tab 1; tab 2 receives with `from.window` equal to tab 1's `ready.window`; tab 1 does not; the
     other member receives exactly as before; with `to` naming only the other member, tab 2 does not receive; with `to`
     naming the sender, tab 2 does. A send with no `stream` is 400; with another person's stream, a closed stream or one
     in another space is 409, and no one receives it and no rate is taken; with the sender's own tab 2 stream it reaches
     tab 1 and not tab 2, and no other person's delivery changes. A reconnect gives a new `stream` and a new `window`.
     `from.window` is never equal to any `stream` id handed out.
   - `tools/check-sdk-live.mjs`, part 1 in Node: `ready` keeps `window`; publish sends `stream`, refuses with 409 with
     no stream and after `lost`; `cleanIncoming` drops a message without a well-formed `from.window` and keeps it.
   - `tools/check-sdk-live.mjs`, part 2 in Chromium: one member in two browser pages of one context: the other page hears,
     the sending page does not; two windows of one person interleaved hear each other in order; a repeated `seq` from one
     window is dropped while a lower `seq` from another window of the same person that was not yet heard from is kept
     (as the server would never send it, the check feeds it to the frame directly, as it does for a stale message today);
     `host.live.window` is set after ready and changes after the server restarts. Part 2 is skipped, said so, where there
     is no Chromium; that is not a pass.
   - Run: `node tools/check-module-live.mjs`, `node tools/check-sdk-live.mjs`, `node tools/check-streams.mjs` (the
     neighbour that runs the hub), `npm run check:module -- whiteboard` and `npm run check:module -- documents` (their
     tests must still pass with the new `from`), `node tools/check-route-table.mjs`, `node tools/check-names.mjs`.
2. **Documentation** (content-manager). [api-module-sdk](../api/api-module-sdk.md), "Live messages": `from.window`,
   `host.live.window`, "You never hear your own messages" becomes "The window that sent a message never hears it; your
   other windows do, unless `to` leaves you out", the stale rule per window, publish refusing while connecting.
   [api-modules](../api/api-modules.md), "Live messages": the send body with `stream` and its 400 and 409, `ready` with
   `window`, the `live` event's `from.window`, "never the sender's own" becoming "never the sending connection". The
   comment blocks in the code are the builder's. [plan-module-live](plan-module-live.md), decision 8, gets a line saying
   this plan replaces it (the planner adds it with this plan).
3. **Documents: remove the lease** (module lane; the Documents module agent, after step 1 is on `main`; held). A short
   note only: it removes the lease key and its renewal (`dlLeaseHold`, `DL_LEASE`), "Edit here instead", "Checking for
   another window…" and "You are editing this document in another window", and keys its roster, refusal counters,
   writer election and cursors by `from.key` and `from.window` (its own by `host.live.window`), so two windows of one
   person are two peers. Its own plan status and tests are its own.

Between steps 1 and 3, Documents hears its own other windows while the lease still keeps a person to one editing window.
Whether the reading window's sync session misbehaves on its own key in that gap was not traced. A safe first move for the
Documents agent, possible before step 1 lands, is to ignore a message whose `from.key` is its own until step 3 (today's
behaviour, kept explicitly).

## Verify

- Checked by a tool, once built: every case listed under step 1 (the server's delivery and refusals on throwaway
  servers with no LiveKit; the bridge in Node; the SDK in Chromium when there is one).
- Only with a real server and two browser windows of one person: that the Whiteboard draws no own pointer in the second
  window and the other person's view is unchanged, and, after step 3, that two Documents windows of one person co-edit one
  document and save once. No LiveKit call is involved in any of this (live messages never use the call), so none is
  needed.
- Read as code only, at the time of writing: everything in "What it is today".

## Risks

- **The same module twice on one page.** Two mounts of one module on one page share one connection, so they still never
  hear each other. Whether the canvas allows that (for instance a module on the canvas and again in a window frame of
  the same page) was not read. If it does, it is a follow-up, not this build.
- **Documents in the gap** (see above).
- **Window churn.** A flaky connection mints a new window id on each reconnect; receivers keep at most 500 senders' last
  `seq`, and Documents' roster must age old windows out (it already ages people by beats).

## Not built

- A `to` by window, and any way to send to one window of a person.
- `joined`, `left` and `people` per window.
- Any change to the rates or to `LIVE_STREAMS_PER_PERSON`.

## Open questions

None blocks the build. One is Thomas's if he wants it: other people's pages see `from.window`, so they can tell how many
of a person's windows are sending in a module. Lean: acceptable, since Documents needs it to elect one writer the same
way on every page, and it says nothing about what a window shows.
