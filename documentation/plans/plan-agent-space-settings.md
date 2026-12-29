# Agent Space Settings Plan

**Audience:** Thomas decides which of a space's settings an agent may change, and the open questions below. server-development
builds the right, the two routes, the MCP tools and the Undo (`server/`, `public/phases.js`, `tools/`); experience-design builds the
words on Manage > Roles, the agent's page and the review list (`public/`).

**Status:** a draft for Thomas, 2026-12-29. The right and its wide scope are decided (Decisions); everything marked a lean is not.
Nothing is built. It came from Thomas asking Claude, an agent, about the Highland trip: "Update the Highland trip so that we're in the
trip phase. There is no planning or pre-trip or anything. Just the trip." The agent could not. Thomas, the same day: "We need to add
that as a roll for agents to be able to update", and of the rights offered he picked **Space settings**. The build kind is not named.

## The idea in one paragraph

Manage > Roles gets one more row in the Agent column, **Change {a space}'s settings**, off until an owner or the admin ticks it. With it,
an agent may read and change a fixed list of a space's Set up choices, only in spaces it works in. A change is made at once, is in the
agent's log, and can be undone for 7 days. Who may come in, who is what, and deleting stay out of reach whatever is ticked. The first
step is the phases' dates alone.

## What it is today

Read as code on `main` at `804fda33` (2026-12-29); the phase rule was also run, as said.

- **Set up saves with `PATCH /api/spaces/:id`** (`server/index.js`), checked and stored by `updateSpace` (`server/store.js`). An owner
  or the admin may send any field. A space's moderator may send only `phases`, `tabs`, `budget`, `closed`, `call` and `tone`
  (`MODERATOR_SPACE_FIELDS`). The route is not on the agents' list, so an agent gets 403.
- **An agent changes things through module actions, tags, comments and files.** No action sets a phase's dates. One thing comes near:
  four of the Itinerary's actions may move the main phase's end later, to cover a new day (`phaseEnd`).
- **The set-up agent** may change the name, description and icon of spaces it made, through its own route
  (`PATCH /api/agent/spaces/:id`), with 30 changes a day and an owner's Undo ([plan-admin-agent](plan-admin-agent.md)).
- **An agent belongs to nobody yet.** The rule that an agent can do no more than its person
  ([plan-agent-owners](plan-agent-owners.md), decision 2) is decided and not built: no code has `onBehalfOf`. Today only owners and the
  admin can make an agent.
- **The phase rule can't say "just the trip".** Travel has Planning, Booking, Pre-Trip, Trip and Post-Trip. The first phase can't be
  skipped and starts on the day the space was made, and Trip must start after it. Run against the shipped Travel phases, for a space
  made today with the trip starting today:

| Dates sent | Answer |
|---|---|
| Planning skipped | "Planning is the first phase and can't be skipped." |
| Booking and Pre-Trip skipped, Trip from today | "Trip must start after Planning starts, 2026-12-29." |
| Planning from yesterday, Booking and Pre-Trip skipped, Trip from today | Taken. Today is in Trip; Planning shows as one past day |

  So this right gets the Highland trip into the Trip phase, with a one-day Planning before it. A person in Set up meets the same rule.
  Question 1 is about that.

## Decisions

1. **Agents get a right to change a space's settings, in spaces the agent is in** (Thomas, 2026-12-29). Reason: he asked an agent for
   a change any owner makes in Set up, and nothing the agent has reaches it.
2. **The right covers Set up's choices, not only the phases' dates** (Thomas, 2026-12-29): the dates, the name, the description, the
   tabs and the other choices. Which "other choices" is the table below, a lean.

## Reuse check

Kinds: 1, core does it, use it; 2, extend core once; 3, build it in a module. Nothing here is kind 3: a space's settings are core.

| Piece | What core has | Kind |
|---|---|---|
| The right | `AGENT_ONLY_PERMISSIONS`, `AGENT_BUILT_IN`, `AGENT_DEFAULTS` (`server/agent-routes.js`), the grid | 2: one more row |
| The gate, the place check, the limits, `me`'s `permissions` | `AGENT_ROUTES`, `spaceParam`, `agentLog` | 1: two more entries on the list |
| Checking and storing a value | `updateSpace` and its sentences | 1: the only writer, unchanged |
| A fixed body that refuses any other key | `setupBody`, for the set-up agent | 2: one checker for both kinds; the set-up route moves onto it |
| The phases' order | `problemOf` in `public/phases.js` | 1 |
| Changing some phases and keeping the rest | `moveBoundary` and `skipPhase`, one edit at a time | 2: one new function in `public/phases.js`, `mergeDates`, for several at once |
| The day's cap | `roomFor` and `spent` with `changes`, 30 a day | 1 |
| Undo | `agent-records.js` `changed`, `setupUndoProblem`, the undo route. They hold text fields only, for a set-up agent | 2: hold any listed field, for both kinds |
| The review list | `GET /api/spaces/:id/agent-review`, which lists object changes only | 2: list settings changes too |
| The MCP tools | `server/mcp.js`, a tool for each route, as the tags have | 2: two more tools |

**Why not a module action (`space:update`)?** `list_actions` and the action route look a module up by its id, and a space is not a
module. Tags met the same question and got their own routes and tools. This does the same.

**Why not open `PATCH /api/spaces/:id` to agents?** A field added there later would reach agents by accident.

## What it covers, and what it never does

All leans, except the first three rows, which Thomas named. "Whose agent" applies once an agent belongs to a person: an agent may send
a field only where its person could.

| Setting (field sent) | May an agent? | Whose agent | Step |
|---|---|---|---|
| Phases' dates and skipping (`phases`) | Yes | An owner's or that space's moderator's | 1 |
| Name, description (`name`, `description`) | Yes | An owner's | 2 |
| Tabs, their order and which are hidden (`tabs`) | Yes | An owner's or moderator's | 3 |
| Icon (`icon`), colour (`tone`) | Yes | Icon an owner's; colour also a moderator's | 2 |
| What the space opens on (`opensOn`) | Yes | An owner's | 3 |
| Budget target (`budget`) | Yes | An owner's or moderator's | 3 |
| Call position and layout (`call`) | Yes. Not joining the call on entering (question 5) | An owner's or moderator's | 3 |
| Welcome note, link, picture | No (question 4) | | |
| Template | No (question 3) | | |

**Never, whatever is ticked:** members and moderators; who can enter, asking for access, guests and the guest link; closed for set up;
what guests see; the AI switch and what AI sees; the published calendar; **Keep**; deleting the space; a module's own settings; anything
of the environment's. Reason: each one decides who gets in, what is shown outside, or what limits the agent itself.

**The moderator's reach, and one conflict.** An agent never becomes a moderator, and gets none of a moderator's powers over people. But
a moderator can't rename a space today, and Thomas named the name and the description. So the list is the moderator's fields, without
`closed`, plus the few owner-only ones above. A moderator's or member's agent never gets those: the person's own right decides.

## The contract

### The right (server)

- **Key** `agentSpaceSettings`, **label** "Change {a space}'s settings", group "Agents", in the Agent column only. Off by default. The
  set-up agent's column never has it. One row for the whole list, not one a field.
- **`mayChange(agent, space, field)`** is the one place that answers whether a field may be sent. It asks the row now. When plan-agent-owners
  lands, it also asks the person's right in that space. **A member may not connect their own agent before that check is in**, or a
  member's agent could do what the member can't.
- A later step makes an already ticked row cover more. That is acceptable before release; the row's words say "settings" from the start.

### The routes (server)

Both are for an agent's token only, need `agentSpaceSettings`, and answer 404 for a space the agent does not work in (a closed one
included).

**`GET /api/spaces/:id/settings`** (a read):

```
{ settings: { phases: [{ id, label, main, start, end, skipped, current }] },
  stored: { phases: { trip: { start: "2026-12-29" } } },
  may: ["phases"], clears: ["phases"] }
```

`settings` is what the space shows now, `stored` what was set by hand, `may` the fields this agent may send here, `clears` the ones that
take `null`. Later steps add their fields, and `choices` (the icon ids, the tab ids with their names).

**`PATCH /api/spaces/:id/settings`** (a write) takes one or more of the fields in `may`, and answers the same shape. All or nothing: one
refused field changes nothing.

- **`phases`** is a set by phase id: `{ "trip": { "start": "2026-12-29", "end": "2027-01-02" }, "booking": { "skipped": true } }`. Only
  the phases named change; each one named is replaced whole, and `null` clears its dates. `phases: null` clears them all. This differs
  from Set up's PATCH, which sends the whole set, so an agent can't wipe dates it did not mention.
- **No gaps.** Set up's sheet keeps the main phase's end and the next phase's start together, but the server does not check it (run:
  Trip to 2 January and Post-Trip from 6 January is taken). `mergeDates` moves the side that was not sent, and refuses when both were
  sent and leave a gap. It then runs `problemOf`.
- **The other fields** go to `updateSpace` as they are. `description: ""` clears it. `null` clears `tone`, `tabs`, `opensOn`, `budget` and
  each key of `call`. A name is never empty.
- A change of `tabs` tells the people in the space, as a person's does (`tellWorkspaceChanged`).

### The MCP tools (server)

- **`read_space_settings`** `{ space }`, read only: "What a space is set to, which settings you may change and which can be cleared. Read
  this before change_space_settings."
- **`change_space_settings`** `{ space, phases?, ... }`, a write: "Change a space's settings, at once. A phase you don't name keeps its
  dates; null clears. Days are YYYY-MM-DD. Only the main and the last phase have an end; another ends the day before the next one starts.
  The first phase can't be skipped." The schema lists only the fields built so far.
- `me` lists `agentSpaceSettings` in `permissions`, and its description says which tools it lets run.

### Approval, Undo, limits and the log

- **No approval first** (lean, question 2). An agent's adds and edits are made at once, and this is an edit. The approve-first switch
  belongs to the Study Guide alone, and delete asks are for deletes.
- **Undo for 7 days, yes.** The record keeps each field's earlier and new value. Undo puts back only the fields that still hold what the
  agent set, through `updateSpace`. If the earlier value is no longer allowed (the template changed, say), it is refused with the
  rule's sentence.
- **Who may undo:** an owner or the admin, on the agent's page or in the space's review list. A moderator, in the review list, when every
  field in the change is one they may set.
- **Limits:** a write each, and at most 30 changes a day, the set-up agent's number, counted apart for each agent. No bell line.
- **The log:** one line a call, with the space and which fields, never the values. The earlier and new values are in the Undo record only.

### What a person reads

| Where | Words |
|---|---|
| Review list | "Claude (agent) changed the phases' dates in Highland" with **Undo** |
| The agent's page, What it did | "Changed the phases' dates of Highland" |
| Roles, What an agent never does | "With "Change {a space}'s settings" ticked, it changes them at once, and you can undo it for 7 days. It never changes who is in {a space} or who can enter it." |

Refusals, to the agent:

| When | Answer |
|---|---|
| The row is off | 403 "An agent can't do that." |
| A field never allowed, or not in `may` | 403 "An agent can't change <field> here." |
| Nothing sent | 400 "Send at least one setting to change." |
| A phase rule broken | 400, the rule's own sentence, as in the table above |
| A gap sent | 400 "Post-Trip must start the day after Trip ends, 2027-01-03." |
| Over the day's cap | 429 "The agent has done as much as it may for now." |

## What it must not break

- **The set-up agent.** Its routes, its three fields, its "only spaces it made" and its tools stay. It gets 403 on the new routes, and an
  ordinary agent still gets 403 on its. An ordinary agent's change never sets or clears `madeBy`.
- **A person's Set up.** `PATCH /api/spaces/:id` and `MODERATOR_SPACE_FIELDS` do not change.
- **The review list.** It takes only object changes today, so a settings change must be handled there in the same step that first records
  one.
- **A server without `AGENT_TOKENS`** behaves as before.

## The risk

An agent reads Chat and module text, so someone in a space can try to talk it into renaming the space or hiding tabs. What bounds it: the
row is off until ticked, the list holds nothing about people or access, 30 changes a day, and Undo.

## Left to build, in order

All core. Each step can be used on its own.

1. **Phases' dates** (server-development, with the few words in `public/`): the row, the two routes with `phases` only, `mergeDates`,
   both tools, the cap, the log words, the Undo record and the review list's line. This alone puts the Highland trip in Trip.
2. **Name, description, icon and colour** (server-development).
3. **Tabs, opens on, budget and the call's position and layout** (server-development).
4. **The person's cap**, inside plan-agent-owners' own step for rights, before members connect agents. If that step lands first, step 1
   here includes it.

Letting the first phase be skipped, if chosen (question 1), is its own core change to `public/phases.js` and what draws from it. It can
come before or after step 1.

## Verify

By a tool on throwaway servers, in a new `tools/check-agent-space-settings.mjs`:

- The row is off at first, tickable only in the Agent column; each route is 403 without it and 404 for another space.
- Every field `updateSpace` takes is either on this plan's list or refused, so a new one fails the check until someone decides.
- Phases: the Highland dates are taken and today is in Trip; unnamed phases keep their dates; a gap, an unknown phase and a skipped first
  phase are refused; one bad field changes nothing.
- Undo puts the dates back; it refuses after a person's later change; a moderator can't undo a rename.
- The log holds no name, description or date. The cap survives a restart.
- The set-up agent is unchanged.

Neighbours: `check-agent-matrix`, `check-agent-setup`, `check-agent-review`, `check-agent-pages`, `check-mcp`, `check-phases`,
`check-route-table`.

Not checkable here: a real Claude choosing the right tool and dates. Thomas tries it on the Highland trip. No step needs a LiveKit call.

## Open questions

None blocks step 1.

1. **Should "just the trip" be possible, with no Planning at all?**
   - A. Yes: let the first phase be skipped, for people and agents, as its own change (lean; it is what Thomas asked for).
   - B. No: a one-day Planning before the trip is fine.
2. **Does an agent's settings change wait for a person's yes?**
   - A. No: at once, with Undo for 7 days (lean).
   - B. Yes, every one.
   - C. Only the name and the tabs, which everyone sees.
3. **May an agent switch a space's template?**
   - A. Never (lean; it changes the space's words and phases together).
   - B. Yes, and it waits for an owner's yes.
4. **May an agent write the welcome note, the link or the picture?**
   - A. No (lean; the note is put in front of everyone who enters, and a link can lead anywhere).
   - B. The welcome note only.
   - C. All three.
5. **May an agent set the call to join by itself on entering?**
   - A. No (lean; it puts people in a call they did not choose).
   - B. Yes.
