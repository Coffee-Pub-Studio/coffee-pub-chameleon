# Message My Agent Plan

**Audience:** Thomas decides whether a person may write to their own connected agent from Chat, what a request carries,
and how the agent hears about it (Decisions, once made). server-development builds the stored message, the agent's
routes and tools, and any delivery (`server/`, `tools/`; larger model where the gate or an outgoing call is touched);
experience-design builds the recipient choice in Chat's Assistant view, the drawn reply and the agent's Messages section
on Profile > Agents, with their Design System entries.

**Status:** a draft for Thomas, 2026-12-21. Nothing decided, nothing built. The question, Thomas, 2026-12-21: "If a user
has configured their Claude or OpenAI bot in a space, is there a world where we could add a switch and let them message it
here?" And, the same day: "it is really more of a convenience thing... it is not hard to use Claude outside of the
Chameleon, but we could do more with attachments and context for requests." So this plan leads with what a request can
carry, and keeps how the agent hears about it small.

## Why, and the honest value

A person can already open the Claude or ChatGPT app, type "look at the Lisbon trip in Chameleon" and let their connected
agent read through its tools. What Chameleon can add over that is **context**: the request leaves from where the person
is, with the object, the words they picked, the files and the place they were looking at already attached, so the agent
starts at the right thing instead of searching. That is the whole value. Delivery (whether the agent is woken) is a
convenience on top, and for the most common agent, Claude or ChatGPT in their own apps, Chameleon cannot wake it at all.

Plainly, where the context is thin today (read as code only):

- **An agent can already read most of the space by itself** (`read_context`, `read_data`, `search_objects`,
  `read_today`, `read_chat` in `server/mcp.js`). A pointer saves it a search; it does not give it anything new.
- **Files are thin.** An agent may add a file to the Vault but never read a file's bytes (`server/agent-routes.js`, the
  library entry; [plan-agent-vault](plan-agent-vault.md)). An attached file reaches it as a name and a summary only, unless
  a new read is added (open question 4).
- **Pictures are not attachable yet** ([plan-ai-pictures](plan-ai-pictures.md)).
- **What the person sees on the page** (the open module, the workspace, a scroll position) exists only in the page. It can
  travel as a pointer and a label, not as a screenshot.

If Thomas judges the pointer and words part enough, the feature is small. If the value depends on files or pictures, it
waits on those reads.

## What it is today

Read as code only, on `main` at `251fd233` (2026-12-21); nothing run live.

### The agent

- An agent is an account with `agent: true`, role `member`, a token (`server/tokens.js`) and the gate's list
  (`AGENT_ROUTES`, `server/agent-routes.js`). It reaches Chameleon only through `POST /mcp` (stateless Streamable HTTP,
  `server/mcp.js`) or the gated routes. It is "never online, never in the call, never sent notifications"
  ([plan-agent-access](plan-agent-access.md), "The agent account").
- **Chat.** It reads public messages only, at most 100 a reply (`GET /api/spaces/:id/chat`, `read_chat`), and posts plain
  public text (`POST /api/spaces/:id/chat`, `post_chat`; `server/index.js`, the chat post route), stored with `by`, `who` and
  `agent: true`, so every page labels it. Private messages, the live stream and `/ai` are not on its list.
- **Objects.** It resolves pointers in its own spaces (`POST /api/objects/resolve`, `resolve_objects`), each module through
  its own Agent column row.
- **Limits and log.** Reads 60 a minute and 3,000 a day, writes 20 a minute and 300 a day (`AGENT_LIMITS`,
  `server/agent-log.js`), settable per agent ([plan-agent-limits](plan-agent-limits.md)). Every call is a line in
  `DATA_DIR/agent-log/<agent key>/<day>.jsonl`, never with a message's text.
- **Its person.** [plan-agent-owners](plan-agent-owners.md) is decided and not built: `onBehalfOf`, the label "Claude
  (Thomas's agent)", the agent capped by its person's own rights, a space's `agentsOff`, Profile > Agents. No code has
  `onBehalfOf` yet. This plan builds on that plan and does not start before its steps 1, 2 and 5.

### Nothing wakes an agent

- No outgoing webhook exists. The only webhook is an incoming one (billing, `server/index.js`, `BILLING_SECRET`).
- Chat has no mentions. Comment threads have mentions of person keys (`server/comments.js`), never of an agent.
- `POST /mcp` is stateless: the server answers calls and never starts one. An agent learns something only on its next call.

### The built-in Assistant

- Chat's **Assistant** view (`#chat-view-assistant` in `public/space.html`, kept by `public/chat-input.js`) shows the person's
  own private messages from the one chat store (`server/chat-history.js`, `visibility: "private"`, received only by `by`).
- `/ai` answers are stored private with `kind: "ai"`, `who: "AI"` and `sent` and `used`, which draw the **AI used:** line
  under an answer (`server/ai-context.js`, `aiUsedParts` in `public/chat-input.js`). **Share** makes one public.
- The context it builds (`buildContext`, `server/ai-context.js`): the space, today, phases, the asker, relevant and linked
  objects, recent public chat and members, each as the owner's **What AI may see** allows; plus `material` (attached
  objects with their text) and `words` (attached words).
- `host.chat.attach({ label, text })` or `({ label, ref })` stages one chip in Chat's box and opens the Assistant view; it
  refuses when the AI is off in the space (`public/sdk/host.js`, [api-module-sdk](../api/api-module-sdk.md)). The person
  presses **Send**.
- The space's switch `aiOff` turns the built-in AI off.

### Reaching outside safely

- `publicAddresses` and `blockedAddress` (`server/link-preview.js`) resolve a host first and refuse private, loopback and
  link-local addresses, also after a redirect; `getOnce` connects only to the addresses already checked. `server/weather.js`
  already reuses them.
- Sealed values: `server/module-secrets.js` keeps write-only values sealed with the server's secrets key (AES-256-GCM),
  out of an owner's export.

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| What a request carries | `host.chat.attach` chips (words or one object), the Assistant view's chips, `buildContext`'s `material` and `words` | Extend core once: the same chips go to whichever recipient is chosen. No second attach call, no second chip. |
| Where the person writes | Chat's Assistant view and its input (`public/chat-input.js`) | Extend: a recipient choice in the same input. No new view. |
| Storing the request and reply | `server/chat-history.js` private messages | Extend: a private message may name a second reader, `to`. No new store. |
| The agent reading the request | The gate (`AGENT_ROUTES`), `POST /api/objects/resolve`, `server/mcp.js` | Extend: two gate routes and two tools. Pointers resolve through the existing route, with the agent's own rights. |
| The agent's label on a reply | `agentName` (pages) and the server helper of plan-agent-owners | Use. |
| The switch for each agent | Profile > Agents and the shared agent page (`mountAgentPage`, `public/agent-page.js`) | Use: one section on the same piece. |
| Limits and the log | `AgentLog`, `AGENT_LIMITS`, per-agent `limits` | Use: a read is a read, a reply is a write. One new log note kind. |
| An outgoing call (only if a webhook is chosen) | `publicAddresses`, `blockedAddress`, `getOnce` (`server/link-preview.js`), sealing (`server/module-secrets.js`), HMAC as in `server/auth.js` | Use the guard and sealing as they are; the call itself is new and core (no module needs it). |
| A stream (only if chosen) | The server's event-stream routes (`/api/live` and others in `server/index.js`) | Use their pattern for one gated route. |

Nothing here belongs to one module: Chat is core, and the agent's routes are core. Every step is core.

## The idea in one paragraph

In Chat's Assistant view, a person whose own agent works in this space picks it as the recipient instead of the built-in
Assistant and sends a request with the same chips they would give the Assistant: an object, the words they picked, a file,
the place they were looking at. The request is a private message between the person and that agent. The agent reads it
with `read_messages`, opens every pointer through its own gate (never seeing more than its account may read), and answers
with `reply_message`. The answer shows in the person's Assistant view, labelled as their agent, and they may Share it as
any answer. The agent learns of the request on its next call; an agent the person runs themselves may also be told at
once (delivery, below). Nothing goes to the environment's AI service and nothing from it goes to the agent.

## What a request carries (the main part)

Each is offered as a proposal; Thomas picks.

1. **The person's words.** Up to the private message length (`MAX_TEXT`, 1,000; or the AI length, 8,000, for a long
   request, small choice at the lean of 8,000).
2. **Objects, as pointers.** The chips the Assistant takes (from `host.chat.attach({ ref })`, dragging an object onto Chat,
   or **Add context**), at most 10. Stored as pointers only. The agent resolves each through `POST /api/objects/resolve`
   with its own rights; one it may not read comes back as not found, exactly as today. The page warns before sending:
   "Claude can't open 1 of these." when the server says so (the send route checks with the agent's rights and answers the
   count, never what it is).
3. **Words the person picked** (`host.chat.attach({ text })`, a selection in Documents or a note). These are the person's
   own act of sharing, like pasting, so they travel as text in the message even from an object the agent may not read.
   Lean; open question 3 asks Thomas, since it is the one way something beyond the agent's reach gets to it.
4. **Where the person was.** The page adds, without the person doing anything, a small `from` block: the space, the
   module they had open, and the object it shows if any (a pointer), with its label. Shown as a chip the person can take
   off. The agent resolves it like any pointer.
5. **Files.** A Vault file is an object (`vault:file`), so it travels as a pointer and the agent sees its name, type and
   summary. Reading the bytes needs a new gated read (open question 4). Thin until then.
6. **Pictures.** Not attachable anywhere yet ([plan-ai-pictures](plan-ai-pictures.md)); out of this plan.
7. **Not carried:** the space's chat beyond what the agent may already read, the person's private messages, the built-in
   AI's answers (a shared one is public and readable anyway), other people's private anything, and the page's screen.

The agent's `read_messages` answer gives the words, the pointers with their labels, the `from` block, the space and the
sender's name, and nothing resolved: it resolves what it needs, each call counted and logged. That keeps the gate the only
place that decides what an agent sees.

## Where it lives and who may use it (proposals)

- **The switch: per agent, on Profile > Agents.** A **Messages** section on the agent's page: "Let me send it requests
  from Chat" (off by default). Managers (owners, the admin) may turn it off, never on for someone else, as with tokens
  (plan-agent-owners, choice 15). Not proposed: a switch per space (a space already refuses agents with `agentsOff`, which
  also stops requests there); a switch in the Assistant view (one more place).
- **Addressing: a recipient choice in the Assistant view.** A button at the start of the input, "To: Assistant", opening
  the shared menu: **Assistant** (the built-in, when the AI is on here) and each of the person's own agents that works in
  this space with Messages on, by label. The choice is kept per person and space while the page is open; it resets to the
  Assistant on reload. Not proposed: `@Claude` in the Discussion, which would make a private request public, needs Chat
  mentions that do not exist, and invites others to steer the person's agent.
- **Who may send: only the agent's own person.** Not others in the space (open question 2). An agent's run costs its
  person (their subscription or key), and a stranger's request is a stranger steering it.
- **Rights.** The person needs the `chat` right in the space; the agent must work there (`agentWorksIn`, so not
  `agentsOff`) and have Messages on. A new row in the Agent column ([plan-agent-matrix](plan-agent-matrix.md)), "Read and
  answer its person's requests", ticked by default, lets an owner stop the feature for the environment (open question 6).
- **`host.chat.attach` when the AI is off:** it opens the Assistant view with the chip even when `aiOff` is set, if the
  person has an agent here with Messages on; the recipient starts as that agent. Otherwise it refuses as today.

## How the reply looks

- The request shows in the Assistant view as the person's own line, with "To Claude" above it and its chips.
- Its state under it: "Waiting for Claude", then "Read by Claude <time>" once the agent has fetched it (open question 7),
  then the reply.
- The reply is drawn as an agent's message: its label "Claude (Thomas's agent)" and the agent mark, never "AI" and never
  an **AI used:** line (Chameleon sent no context of its own). Plain text, with links to objects drawn as the Assistant's
  links are, each opened only if the reader may.
- **Share** works as for an AI answer: it becomes public in the Discussion, still labelled as the agent's.
- While the person is not on the Assistant view, the view's dot lights (`chat-view-assistant-dot`); the bell is open
  question 8.
- With no reply after a day the line says "Claude hasn't answered. It reads requests when it next runs." Nothing expires
  sooner than the private window (`MAX_AGE_MS`, 30 days).

## Separate from the built-in Assistant

- A request to an agent is never sent to the environment's AI service, never counted in its spend, and never in its
  context (`buildContext` leaves out private messages with `to`).
- The agent never reads the person's other private messages or the AI's answers. `read_messages` answers only messages
  whose `to` is the agent, and the agent's own replies.
- **What AI may see** governs only the built-in AI. What an agent sees is its gate and its column, as now.

## Delivery: how the agent hears about it (the smaller part)

The honest picture: Claude in the Claude apps and ChatGPT connected by sign-in cannot be called. They run only when their
person opens a conversation and offer no address (as far as is known, 2026-12; not verifiable here). For them only the
first option works, and it is enough for "send it now, ask Claude to check later". The others help only a bot the person
runs themselves (a small program, an automation service).

| | A. It checks next time | B. Webhook nudge | C. Stream |
|---|---|---|---|
| What happens | The request waits. `me` and `read_today` carry `requestsWaiting: n`, so any call shows it; `read_messages` reads them. | On a new request the server calls the address the person gave, with a signed nudge. The agent then reads through the gate. | The agent holds `GET /api/agent/messages/stream` open with its token and gets a line per request. |
| Works with the Claude and ChatGPT apps | Yes | No | No |
| Person's setup | None | An address, a secret to copy, a test | A program that keeps a connection |
| Reliability | Total, but late | Retries; a sleeping receiver misses until retried | Reconnects; a bot behind a home router works |
| Security | Nothing new leaves | An owner-given address: outgoing request forgery risk, bounded by the existing guard; a secret to keep; text leaving to a third place | The same token and gate; nothing leaves |
| Server cost | None | An outgoing call per request | One open connection per agent |
| Build | S | M to L, security | M, security |

Lean: **A first, alone** (cheap, works with every agent, and the value is the context, not the speed). B as a later step
only if Thomas has a bot of his own to wake; C only if someone asks. Open question 1.

If B is chosen, the contract is:

- Behind `AGENT_WEBHOOKS` (default off), on top of `AGENT_TOKENS`. Only the agent's person sets the address; managers can
  clear it.
- `https` only, port 443, no user and password in it. Resolved and checked with `publicAddresses` at each call, connected
  only to those addresses (`getOnce`), redirects not followed, 5 seconds, the answer's body read to 1 KB and ignored.
- The body is a nudge only: `{ type: "request", space, message: { id, at }, from: { name } }`. Never the text or pointers
  (open question 5); the agent reads them through the gate.
- Signed: `x-agent-signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>">`, `x-agent-delivery: <id>`. The secret is
  made by the server, shown once, stored sealed as `server/module-secrets.js` seals, out of the export. **Make a new
  secret** ends the old one.
- Retries after 1 and 10 minutes. Ten failures in a row turn delivery off, with a line on the agent's page and the
  person's bell: "Requests to Claude can't reach its address. Delivery is off."
- At most one call per agent every 10 seconds; requests in between share the next call.
- **Send a test** on the page; the last call's time and status shown. The log gets a note per call: time, status, the
  address's host only.

## Limits, the log, consent

- A person may send their agent 10 requests a minute and 100 a day (constants, small choice at the lean), over the chat
  limit every poster has. `read_messages` counts as a read, `reply_message` as a write, against the agent's own limits.
- The agent's log gets a note per request received (time, space, sender's key, the request's id, the number of pointers,
  never the text) and its reads and replies as any call. Its person, owners and the admin read the log, as
  plan-agent-owners says.
- Consent: the person turns it on for their own agent, sees on the page "Your requests and what they point to can be read
  by Claude. With an address, Chameleon tells that address a request is waiting.", and the space's People list already
  shows which agents work there (plan-agent-owners, choice 19). No one else's words are sent.

## The contract

### Server (server-development)

- **The message.** A private chat message may carry `to: <key>`: a request from a person has `to` its agent's key and
  `kind: "request"`; a reply from the agent has `by` the agent, `to` its person and `agent: true`. A private message is
  received by `by` and `to`. `refs` (at most 10 pointers), `words` ({ label, text }) and `from` ({ module, ref, label }) on a
  request. Counts in the person's private window.
- **`POST /api/spaces/:id/requests`** `{ to, text, refs?, words?, from? }`, a signed-in person only: 404 for an agent not
  theirs, 403 "Claude doesn't take requests here." when it does not work there, Messages is off or its column row is off,
  429 over the limits. Answers `{ message, unreadable: n }`, `n` being the pointers the agent could not open.
- **`GET /api/spaces/:id/chat`** answers the reader's requests and their replies with the rest of their private messages;
  the live stream sends a reply to the person only.
- **Gate:** `GET /api/agent/messages?since=` (`read`, answers waiting requests in the agent's spaces, newest last, at most
  20, and marks each read with the time) and `POST /api/agent/messages/:id/reply` `{ text, refs? }` (`write`, only to a
  request addressed to it, in a space it still works in; refused 403 otherwise). Both need the new column row. MCP tools
  `read_messages` and `reply_message`; `me` and `read_today` gain `requestsWaiting`.
- **The agent's record:** `messages: { on }`, set through `PATCH /api/users/:key` by the agent's person (a manager may set
  it off only).
- `buildContext` leaves out messages with `to`.
- `tools/route-table.json` gains the three routes.

### Pages (experience-design)

- The recipient button and menu in the Assistant view's input; the chips as today; a "Claude can't open 1 of these."
  line when the send answers `unreadable`.
- The request's line, its state, the reply with the agent label and mark, Share.
- `host.chat.attach` with `aiOff`, as above.
- Profile > Agents: the Messages section with its switch and words.
- Design System: the recipient button, the request line and its states, and the agent's reply, on the Chat page of the
  Design System and in `documentation/designsystem/` (rule of 2026-12-21).
- Phone: the recipient button shrinks to the agent mark with its name in the button's label; the menu is the shared sheet
  the phone already uses; nothing extra on the bottom bar.
- Accessibility: the button is "To: Assistant" (its accessible name says the recipient), the menu a list of radio choices,
  a reply announced politely in the existing live region as "Reply from Claude (Thomas's agent)", states as text, never
  only a colour.

## Left to build, in order

Each step can be built and checked alone. Sizes: S (an hour or two), M (a day), L (more than a day). Starts after
plan-agent-owners steps 1, 2 and 5.

1. **The request and the agent's reads and replies (server-development, Opus: the gate; M).** `to`, the send route, the
   two gate routes, the column row, the tools, `requestsWaiting`, the limits, the log note, `buildContext` leaving them out.
   Checks: a new `tools/check-agent-requests.mjs`; `check-agent-chat`, `check-mcp`, `check-ai-context` (or its current
   name) where they touch.
2. **The Assistant view (experience-design, Sonnet; M; after 1).** The recipient choice, the request and reply lines, the
   states, Share, the phone and the live region, the Design System entries. Checks: a new
   `tools/check-agent-requests-page.mjs`, `check-agent-chat-page`.
3. **Profile > Agents: Messages (experience-design, Sonnet; S; after 1).** The switch and words. Checks:
   `check-agent-owners-pages` extended.
4. **Attach with the AI off (experience-design, Sonnet; S; after 2).** `host.chat.attach` choosing the agent. Checks: the
   SDK's chat check.
5. **Only if chosen: a file's bytes for the agent (server-development, Opus; M).** One gated read of a Vault file attached
   to a request addressed to it, within the Vault's own read row. Checks: `check-agent-vault` extended.
6. **Only if chosen: the webhook (server-development, Opus; L; then experience-design, Sonnet; S).** As in Delivery B.
   Checks: a new `tools/check-agent-webhook.mjs` with the address lookup replaced, as `check-link-preview` does.
7. **Only if chosen: the stream (server-development, Opus; M).**

## Verify

Checked by tools, when built:

- A person sends a request to their own agent; another person's agent answers 404; a guest and an agent are refused; a space
  with `agentsOff`, Messages off or the column row off refuses.
- Another member never receives the request or the reply; the agent's `read_messages` returns only its own requests and
  never another private message or an AI answer.
- A pointer the agent may not read is counted in `unreadable` and comes back not found from `resolve`.
- `buildContext` leaves requests out; the AI's spend does not move.
- Limits, the log note with no text, `requestsWaiting` in `me`.
- For the webhook: a private, loopback or link-local address refused, also after DNS changes; a redirect not followed; the
  signature checked by a stand-in receiver; ten failures turn it off.

Not checkable here: a real Claude or ChatGPT reading a request through MCP; a real outside bot receiving a webhook or
holding a stream; a hosted server's outgoing network; a real phone and screen reader. No LiveKit call is needed.

## Open questions

1. **Build it, and which delivery?** (a) Requests wait; the agent checks next time (lean). (b) (a) plus a webhook.
   (c) (a) plus a stream. (d) Not now: the value is too thin. Blocks everything.
2. **Who may send an agent a request?** (a) Only its own person (lean). (b) Also members of spaces where it works, if its
   person allows. (c) Moderators decide per space. Blocks step 1.
3. **Picked words from an object the agent can't read:** (a) they travel, as the person's own sharing (lean). (b) Refused,
   so the agent only ever sees what it may read. Blocks step 1.
4. **Files:** (a) a name and summary only for now (lean). (b) Add the agent's read of a file attached to a request (step 5).
   Does not block steps 1 to 4.
5. **If a webhook: does the call carry the text?** (a) No, a nudge only; the agent reads through the gate (lean). (b) Yes,
   text and pointers. Blocks step 6 only.
6. **Can an owner stop it for the environment?** (a) Yes, a row in the Agent column, ticked by default (lean). (b) No, the
   agent's person and the space's `agentsOff` are enough. Blocks step 1.
7. **Show "Read by Claude" when the agent fetches a request?** (a) Yes (lean). (b) No. Does not block.
8. **Tell the person on the bell when their agent replies?** (a) Only the Assistant view's dot (lean). (b) The bell too,
   when they are not on the view. Does not block.
