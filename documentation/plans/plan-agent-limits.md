# Agent Limits Plan

**Audience:** Thomas decides how far an agent's limits may be changed and by whom (the questions at the end).
server-development builds the server half (`server/`, `docker-compose.yml`, the checks); experience-design builds the
agent's page (`public/agent-page.js`, `public/admin.html`); content-manager documents.

**Status:** drafted 2026-12-03, not approved. Thomas asked for an agent's limits to be settable and chose "a compose
default plus a per-agent setting": the compose file sets the server's default and a ceiling, and an owner or the admin
sets each agent's limits on its page, up to the ceiling. Everything else here is the planner's draft for him to decide.
Nothing is built.

## What it is today

File and line numbers are at `fdfdbb15` (origin/main, 2026-12-03).

- **The numbers are code.** `AGENT_LIMITS` in `server/agent-log.js:52`: reads 60 a minute and 3,000 a day, writes 20 a
  minute and 300 a day, the same for every agent of every environment ([plan-agent-access](plan-agent-access.md),
  decision 15). A set-up agent has the same, plus its own day caps (`SETUP_LIMITS` in `server/agent-routes.js:101`:
  5 spaces made, 30 changes, 10 asks waiting; [plan-admin-agent](plan-admin-agent.md), "Limits").
- **How they are counted.** `AgentLog.take(agent, kind)` (`server/agent-log.js:203`) is asked by the gate
  (`agentGate`, `server/index.js:4362`) before anything else, so a refused call counts as any other. The minute's
  counts are in memory; the day's are read back from the agent's day file (`countsOf`, `:184`) the first time it calls
  that day, so a restart does not reset them. That read takes at most the file's last 8 MB (`MAX_READ` in
  `server/server-log.js:40`, the shared `DayFolder`).
- **Over a limit.** 429 with `Retry-After` and `{ error: "The agent has done as much as it may for now." }`
  (`AGENT_OVER`); the first such call of each minute leaves one note line, which the page shows as "Over its limit"
  (`public/agent-page.js:134`).
- **What the agent sees.** `GET /api/agent/me` (`server/index.js:7245`) answers `limits.reads` and `limits.writes`,
  each `{ perMinute, perDay, usedToday }`, from `AGENT_LIMITS`.
- **What the owner sees.** The agent's page in Manage > Users (`#agent-page` in `public/admin.html:39`, wired by
  `mountAgentPage` in `public/agent-page.js:499`) shows no limits for an ordinary agent; for a set-up agent it lists what
  it has left of its day caps (`[data-agent-limits]`, drawn with `leftText`, `public/agent-page.js:495`).
- **The compose file** has only the two agent switches, `AGENT_TOKENS` and `AGENT_SETUP` (`docker-compose.yml:75`).
- **The agent record** is a user record with `agent: true`, optional `kind: "setup"` and optional `off: true`
  (`sanitizeUser`, `server/store.js:1141`). `PATCH /api/users/:key` (`server/index.js:6399`, `requireOwner`: owners and
  the admin, the host admin's stand-in included) already carries one agent-only field, `off`.
- **Precedent for a default and a ceiling.** The modules' live messages read `MODULE_LIVE_BYTES` (the default) and
  `MODULE_LIVE_MAX_BYTES` (the most), and use min(asked or default, most), with the most itself held under a fixed bound
  in code (`server/index.js:17898`). The guest door reads its numbers the same way (`readLimits` and `whole` in
  `server/guest-door.js:22`): anything but a whole number above 0 is the default.

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| Reading numbers from the environment | `whole()` and `readLimits()` in `server/guest-door.js`; the `MODULE_LIVE_*` and `MODULE_LIVE_MAX_*` pair | Use the same pattern: a small `readAgentLimits(env)` beside `AGENT_LIMITS` in `server/agent-log.js`. Moving `whole()` into a shared helper would touch the guest door and module live for no gain now; a one-line copy is acceptable, and if a third copy appears it becomes a `Core:` issue. |
| Counting and refusing | `AgentLog.take`, `countsOf`, the 429 note | Extend: `take(agent, kind, limits)` takes the agent's effective numbers instead of reading `AGENT_LIMITS`. Nothing else in the counting changes. |
| Storing the setting | The agent's user record and `sanitizeUser`; `PATCH /api/users/:key` with its agent-only `off` | Extend: one more agent-only field, `limits`, on the same record and the same route. No new file, no new route. |
| Telling the page the default and the ceiling | `ownerSettings()` (`server/index.js:18246`), which already carries `agentTokens` and `agents` to the Users tab | Extend: one more field, `agentLimits`. |
| The control on the page | The agent page's panels (`.panel`, `.fields`, `.row`, `btn btn-small`, the `ctx.say` status line), number inputs with a placeholder as on the host console's caps (`public/host.html:187`), `sdk-optional`, `leftText` | Use them. No new drawn piece, so nothing goes into the SDK. |
| What the agent sees | `GET /api/agent/me`'s `limits` | Use it: same shape, the agent's own numbers. |

Nothing here is a module's, so the module lane does not apply: every step is a core change.

## The idea in one paragraph

The server's runner may set, in the compose file, the default limits every agent gets and a ceiling no agent may pass.
Left unset, the default is today's numbers and the ceiling is the default, so nothing changes. On an agent's page an
owner or the admin may give that one agent other numbers, between 1 and the ceiling. An agent never changes its own.
The gate counts each agent against its own numbers; the agent reads them from `me`; the 429 stays as it is.

## Decisions

1. **A compose default plus a per-agent setting** (Thomas, 2026-12-03). Environment variables set the server-wide
   default and a ceiling; an owner or the admin sets each agent's limits on its page, up to the ceiling. Reason: one
   number for every agent is too tight for a busy project agent and too loose for a small one, and the runner of the
   server must still bound what any owner can allow.

No other decision is made yet. The contract below is the planner's draft; each point Thomas has not decided is marked
with its lean and listed under "Open questions".

## The contract

### The environment variables (server)

Named by kind, never by the product. All are optional, and the compose file carries them as commented lines with their
defaults, beside `AGENT_TOKENS`.

| Variable | Unset | Meaning |
|---|---|---|
| `AGENT_READS_PER_MINUTE` | 60 | The default reads a minute for an agent with no number of its own. |
| `AGENT_READS_PER_DAY` | 3000 | The default reads a day. |
| `AGENT_WRITES_PER_MINUTE` | 20 | The default writes a minute. |
| `AGENT_WRITES_PER_DAY` | 300 | The default writes a day. |
| `AGENT_MAX_READS_PER_MINUTE` | the default above | The most any agent may be given, reads a minute. |
| `AGENT_MAX_READS_PER_DAY` | the default above | The same, reads a day. |
| `AGENT_MAX_WRITES_PER_MINUTE` | the default above | The same, writes a minute. |
| `AGENT_MAX_WRITES_PER_DAY` | the default above | The same, writes a day. |

(Lean, open question 1: these eight names, following `MODULE_LIVE_BYTES` and `MODULE_LIVE_MAX_BYTES`.)

- **Read once at start-up**, like every other variable; a change needs the container recreated.
- **A value that is not a whole number above 0 is ignored** (the guest door's `whole()`), and the start-up log says so
  once, naming the variable, never the value.
- **A fixed bound in code** holds every number, default and ceiling alike, whatever the environment says: 300 reads a
  minute, 15,000 reads a day, 100 writes a minute, 1,500 writes a day (five times today's). Reason: each call is one
  line in the agent's day file, and the day's count is read back from at most the file's last 8 MB; 16,500 call lines
  plus 2,880 note lines at about 300 bytes is under 6 MB. A larger bound needs that read changed first. (The line size
  is an estimate read from code; the check in step 1 measures it. Lean, open question 2.)
- **A default above its ceiling** is held to the ceiling, and the start-up log says so once.
- **Per minute above per day** (in the default or the ceiling) is held to the day's number.
- `GET /api/agent/me` and the page always show the numbers actually used after all of this.

### The stored setting (server)

- **Key:** `limits` on the agent's own user record (in `users.json` of the environment, beside `agent`, `kind` and
  `off`): `{ reads: { perMinute, perDay }, writes: { perMinute, perDay } }`. Each of the four numbers is optional.
- **A missing number means the server's default**, read at the moment of the call. So an owner who sets only writes a
  day leaves the other three following the compose file, and a later change to the compose default moves them.
- **Stored only while set.** An agent with no numbers of its own has no `limits` key at all; `sanitizeUser` drops the
  key for a person, drops any number that is not a whole number from 1 to the code's fixed bound, and drops `reads` or
  `writes` when empty. A person's record never carries it. An export and a restore carry it as part of the user record,
  as they carry `off`.
- **A stored number above today's ceiling** (the ceiling was lowered after it was set) is kept as stored but used as the
  ceiling, and the page says so (below). Nothing rewrites the record. (Lean, open question 3.)
- The product is unreleased: no migration. Agents made before this have no `limits` and follow the default, which is
  today's numbers.

### The effective number

For each of the four: the agent's stored number if set, else the server's default; then at most the server's ceiling;
then per minute at most per day. One function, `agentLimitsOf(agent)` beside `readAgentLimits`, answers
`{ read: { perMinute, perDay }, write: { perMinute, perDay } }` and is the only place this is worked out. The gate, `me`
and the page's numbers all come from it.

### Setting it (server)

`PATCH /api/users/:key` with `{ limits }`, owners and the admin (`requireOwner`, as today; the host admin's stand-in is
the admin). No new route, so the route table does not change.

- **Body:** `limits` is `null` (every number back to the default) or `{ reads?, writes? }`, each `null` (that kind back
  to the default) or `{ perMinute?, perDay? }`, each a whole number or `null` (back to the default). Only the numbers
  named change; anything else in `limits` is refused.
- **Refused, nothing changed:**

  | Status | `error` | When |
  |---|---|---|
  | 400 | `Only an agent has limits.` | The account is a person. |
  | 400 | `A limit is a whole number of 1 or more.` | A number is 0, negative, not whole, or not a number; or an unknown key. |
  | 400 | `Reads a minute can be at most 60 on this server.` (the kind, the period and the ceiling filled in) | A number is above the server's ceiling for it. |
  | 400 | `Reads a minute can't be more than reads a day.` (or writes) | The result would have per minute above per day. |

- **Never needs the switches.** Setting limits works with `AGENT_TOKENS` or **Agents** off, as turning an agent off
  does, so an owner can always lower one. (Lean: the same rule as `off`; small, taken.)
- **Takes effect at once**, on the agent's next call. The minute's counts and the day's counts are not reset: an agent
  lowered below what it has used today is refused until the next day.
- **An agent never sets its own.** `PATCH /api/users/:key` is not on the gate's list for either kind, so an agent's token
  gets 403 "An agent can't do that." before the route runs. The check proves it (step 1).
- **A moderator** can't set them: `requireOwner` refuses a moderator, as for every other field of an agent.
- **One line in the server log** (`server/server-log.js`) each time an agent's limits change: the agent's key, who
  changed them, and nothing else. (Lean, open question 6.)

### What the page is told (server)

- `publicUser` for an agent carries `limits` exactly as stored (only the numbers set), so the page can tell "set" from
  "the default".
- `ownerSettings()` gains `agentLimits: { default: { reads: { perMinute, perDay }, writes: {...} }, most: { reads: {...},
  writes: {...} } }`, after the code's bound and the start-up rules. The Users tab already reads these settings.
- `GET /api/users/:key/agent-log` (the first page, without `before`) gains `usedToday: { reads, writes }` from
  `agentLog.usedToday`, so the page can say what is left today without the agent's token. (Lean, open question 5.)

### The gate and `me` (server)

- `agentGate` calls `env.agentLog.take(agent.key, kind, agentLimitsOf(agent))`. `AGENT_LIMITS` stays only as the code's
  starting defaults that `readAgentLimits` falls back to.
- `GET /api/agent/me`: the same shape as today; `perMinute` and `perDay` are the agent's effective numbers. No new
  field, so an agent's client needs no change.
- **The 429 stays as it is:** status, `Retry-After`, `{ error: "The agent has done as much as it may for now." }`.
  (Lean, open question 4.)
- **The agent's log does not change:** no new field on a line, no new note. The page's "Over its limit" note stays.
- The set-up agent's own day caps (`SETUP_LIMITS`) are not part of this plan and stay in code. (Lean, open question 7.)

### The agent's page (experience-design)

A new panel on `#agent-page`, for both kinds of agent, placed after the **Token** and connect panels and before
**What it changed**. It reuses the page's own pieces: `.panel`, `h2`, `.fields`, labelled `<input type="number">` as on
the host console's caps, `sdk-optional`, a **Save limits** button as **Save name** is drawn (`btn btn-small`), and the
status line through `ctx.say`. Colors only from the theme tokens; nothing new is drawn, so no SDK piece changes.

- **Heading:** "Limits".
- **One line of what it has left today**, with `leftText`: "Reads left today: 2,940 of 3,000", "Writes left today: 280
  of 300".
- **Four fields:** "Reads a minute", "Reads a day", "Writes a minute", "Writes a day". Each `min="1"`,
  `max=` the server's ceiling, `step="1"`. A field with no number of its own is empty and shows the default as its
  placeholder ("60"); a field with its own number shows it.
- **The hint under the fields:** "Leave a field empty to use the server's number. The most this server allows: 60 and
  3,000 reads, 20 and 300 writes." When the ceiling equals the default for all four (nothing set in the compose file):
  "You can lower these. The person who runs the server can allow more."
- **A stored number above the ceiling** shows the ceiling's number with the hint "Held to 60 by the server." under that
  field.
- **Save limits** sends only the fields that changed (an emptied field as `null`). A refusal shows the server's sentence
  and the fields go back to what is stored. Saved: "Saved."
- **Use the server's numbers**, a plain button beside it, shown only while any number is set, sends `{ limits: null }`.
- For a set-up agent the existing "What it has left today" list of its day caps stays where it is.
- Who sees the panel: everyone who sees the agent's page today (owners and the admin). Nothing for members.

### Single and hosted installs

- **Single install (no `BASE_DOMAIN`), nothing set in the compose file:** every agent counts against 60, 3,000, 20 and
  300, as today; `me` answers the same numbers; the 429 is the same. The only new thing is that an owner may lower an
  agent's numbers on its page. With `AGENT_TOKENS` unset there are no agents and nothing changes.
- **Hosted (`BASE_DOMAIN`):** the variables are the server's, so the default and the ceiling are the same for every
  environment. Each environment's owners set their own agents' numbers, stored in that environment's `users.json`; the
  counts stay per environment, as today. The host console shows nothing of agent limits. A per-environment ceiling set by
  the host (beside the plan caps on the host console: members, storage, AI calls a month, calls at once) is not in this
  plan. (Lean, open question 8.)

## What it touches, and the freeze

The release freeze (about 2026-12-11 to 2026-12-18; [plan-release](plan-release.md), "The freeze") stops new stored
keys and any change to a stored format. This plan adds:

- **Eight environment variables** (`docker-compose.yml`, commented lines; nothing required).
- **One stored key,** `limits`, on an agent's user record in `users.json`. No new file and no change to any other
  record.
- **Two answer fields** (`agentLimits` in the owner settings, `usedToday` in the agent log's first page) and one body
  field (`limits` on `PATCH /api/users/:key`). No new route, no SDK call, no manifest field.
- **Code:** `server/agent-log.js`, `server/index.js` (the gate, the PATCH, `ownerSettings`, the agent log route, `me`),
  `server/store.js` (`sanitizeUser`), `public/admin.html`, `public/agent-page.js`, `docker-compose.yml`, and the checks.
  The gate is security code, so this is a core change.

**Lean on the freeze:** it fits before the freeze if the server step is merged by about 2026-12-09, because with nothing
set every number is today's, it adds no route, and the one stored key is optional. If it is not merged by then, hold it
until after the release rather than ask for a freeze exception: nothing in the release depends on it. (Open question 9.)

## Left to build, in order

Sizes in builder-days. Each step is built and checked before the next.

1. **The server (1 day, server-development, larger model: it touches the gate).** `readAgentLimits` with the code's
   bound and the start-up warnings; `agentLimitsOf`; `take(agent, kind, limits)`; `limits` in `sanitizeUser` and on
   `PATCH /api/users/:key` with its refusals; `agentLimits` in `ownerSettings`; `usedToday` on the agent log's first
   page; `me` from `agentLimitsOf`; the server-log line if question 6 is taken; the commented lines in
   `docker-compose.yml`. The comments at the top of `server/agent-log.js` that name 3,000 and 300 as the file bound are
   rewritten to name the code's bound. The check cases below, in `tools/check-agent-tokens.mjs` (its limit cases are
   there) or a new `tools/check-agent-limits.mjs` if that file grows too long; a new check file gets its line in
   `package.json`'s `check` script.
2. **The page (half a day, experience-design).** The **Limits** panel on `#agent-page`, its fields, hints, **Save
   limits** and **Use the server's numbers**, and the left-today line. Its cases in `tools/check-agent-pages.mjs`.
3. **Documentation (half a day, content-manager).** The files listed under "Documentation", and this plan's status.

About 2 builder-days in all.

## Verify

Checked by a tool on a throwaway server (step 1):

- With no variable set, `me` answers 60, 3,000, 20 and 300, and the 21st write in a minute is 429 with the same
  sentence and `Retry-After` (the existing case keeps passing unchanged).
- With `AGENT_WRITES_PER_MINUTE=5`, an agent with no number of its own is refused on the 6th write; with
  `AGENT_MAX_WRITES_PER_MINUTE=40` and the agent set to 30, it is refused on the 31st.
- A default above its ceiling, a ceiling above the code's bound, and per minute above per day are each held as the
  contract says, and `me` shows the held numbers.
- A value of `abc`, `0`, `-1` or `2.5` in a variable is ignored and logged once, without the value.
- `PATCH` refusals: a person (400), 0 and a fraction (400), above the ceiling (400 naming the ceiling), per minute above
  per day (400); nothing is stored after a refusal.
- `PATCH` with `null` for one number, one kind and the whole `limits` puts each back to the default, and the record has
  no `limits` key when nothing is set.
- An agent's token on `PATCH /api/users/:key`, for itself or another agent, is 403 and nothing changes; a member's
  session is refused by `requireOwner`.
- Lowering a limit takes effect on the next call; the day's count is not reset by the change or by a restart.
- A stored number above a lowered ceiling is used as the ceiling, and the record is not rewritten.
- On a `BASE_DOMAIN` server with two environments, an agent's numbers in A do not change B's agent.
- The longest agent log line the gate writes is measured, and the code's bound times it stays under 8 MB.

Checked by a tool (step 2): the panel is drawn for both kinds, shows defaults as placeholders and set numbers as values,
sends only changed fields, and shows the server's refusal.

Read by a person, not a tool: the panel on a wide screen and a phone, in a light and a dark theme.

Not checkable here: nothing in this plan needs a LiveKit call. A real Claude client meeting a changed limit is not
checked; the tool proves only the server's answers.

## Documentation (content-manager, step 3)

- `documentation/api/api-agents.md`: `me`'s numbers are the agent's own; `limits` on `PATCH /api/users/:key` with its
  refusals; `agentLimits` and `usedToday`.
- `documentation/architecture/architecture-agent-access.md`: the limits section (default, ceiling, the code's bound,
  per agent, the effective number).
- `documentation/userguides/userguide-agents.md`: the **Limits** panel.
- `documentation/userguides/userguide-settings-reference.md`: the eight variables, beside `AGENT_TOKENS`.
- `documentation/userguides/userguide-getting-started.md`: one line beside its `AGENT_TOKENS` paragraph.
- `documentation/userguides/userguide-connecting-claude.md`: where it names the numbers, say they may differ per agent.
- [plan-agent-access](plan-agent-access.md), decision 15, and [plan-admin-agent](plan-admin-agent.md), "Its limits": a
  dated note that the numbers are now defaults, pointing here (a status-line note, product-planner's once this plan is
  approved).
- `documentation/TODO.md`: a short entry once Thomas agrees the plan.

## Risks

- **A raised limit widens what a leaked token can do.** Today a leak is bounded at 300 writes a day; with a ceiling of
  1,500 an owner can allow five times that. The ceiling is the runner's, and unset it is today's number, so only a runner
  who sets it opens this. The kill switches are unchanged.
- **The day count after a restart** depends on reading the whole day's file. The code's bound keeps the file under the
  8 MB read; raising the bound later without changing that read would let an agent past its day limit after a restart.
- **A lowered limit refuses at once,** possibly in the middle of an agent's work. That is the intent; the agent sees the
  same 429 and `Retry-After` it handles today.
- **Before the freeze:** a new stored key late in the cycle. It is optional and reads as absent everywhere, so the risk
  is low, but it is a core change to the gate.

## Open questions

Each has a lean so it can be answered with one choice.

1. **The variable names.**
   a. Eight variables: `AGENT_READS_PER_MINUTE`, `AGENT_READS_PER_DAY`, `AGENT_WRITES_PER_MINUTE`,
      `AGENT_WRITES_PER_DAY`, and the same with `AGENT_MAX_` for the ceiling. Clear in the settings reference; follows
      `MODULE_LIVE_MAX_BYTES`. **(Lean.)**
   b. Four defaults and one `AGENT_LIMITS_MAX_TIMES` (the ceiling is the default times this). Fewer lines, but a reader
      must multiply.
   c. Two packed values, `AGENT_LIMITS="60,3000,20,300"` and `AGENT_LIMITS_MAX`. Shortest, easiest to get wrong.
2. **The code's fixed bound on every number.**
   a. Five times today's (300 and 15,000 reads, 100 and 1,500 writes), held under the 8 MB read. **(Lean.)**
   b. No bound in code; the runner's ceiling is the only limit. Simpler, but a large ceiling breaks the restart count.
   c. Ten times today's, and change the day count to keep a running total instead of reading the file back. More work in
      the gate before the freeze.
3. **A stored number above a lowered ceiling.**
   a. Kept, used as the ceiling, and shown as "Held to N by the server". Raising the ceiling again restores it.
      **(Lean.)**
   b. Dropped from the record at start-up. Cleaner data, but the server rewrites owners' settings on its own.
4. **The 429.**
   a. Unchanged: the same sentence and `Retry-After`. **(Lean.)** Clients already handle it.
   b. Add a `limit` field (`{ kind: "writes", per: "minute", most: 20 }`) beside the same sentence, so an agent can say
      which limit it met.
5. **What the owner sees of today's use.**
   a. "Reads left today" and "Writes left today" in the panel, from `usedToday` on the agent log's first page.
      **(Lean.)** One small field, and the owner can see why an agent stopped.
   b. Nothing new; the owner reads "Over its limit" in **What it did**.
6. **Recording a change of limits.**
   a. One line in the server log: the agent's key and who changed it. **(Lean.)** A raised limit is worth a trace.
   b. Nothing recorded; the page shows the current numbers.
7. **The set-up agent's own day caps** (5 spaces, 30 changes, 10 asks waiting).
   a. Stay in code, out of this plan. **(Lean.)** Nobody has asked, and they are small on purpose.
   b. Join this plan with their own variables and fields.
8. **A per-environment ceiling on a hosted server.**
   a. Not now: one ceiling for the whole server, from the compose file. **(Lean.)**
   b. The host console's plan caps gain agent limits, held under the server's ceiling. Useful for paid plans; a host
      console change and a host registry field.
9. **Before or after the freeze.**
   a. Build before the freeze if step 1 is merged by about 2026-12-09; otherwise after the release. **(Lean.)**
   b. After the release only.
   c. Before the freeze, with an exception if it runs late.

Nothing else blocks step 1 once questions 1, 2 and 9 are answered; questions 3 to 8 each change one small part and can
take the lean.
