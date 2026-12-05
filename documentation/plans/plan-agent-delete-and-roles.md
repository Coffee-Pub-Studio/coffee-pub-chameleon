# Agent Delete and Roles Plan

**Audience:** Thomas decided whether an agent may delete without a person's approval of each delete, and how an agent
may change roles (Decisions). server-development builds the Roles rows, the gate, the delete path
and the role asks (`server/`, `tools/`, larger model; security); experience-design builds the Roles grid's rows and
sentence, the bell lines and the review list's words (`public/`); quality-assurance reads the server half as a security
change; content-manager documents.

**Status:** approved by Thomas 2026-12-03; nothing built. Thomas, 2026-12-03: "An admin should be able to opt in to
things like delete if they choose", for all modules, and "there should be an option to let an agent create/delete/modify
roles". The same day he answered A1 to A3 and B1 directly, and A4 to A6, B2 to B4 and F1 took the planner's lean
(decisions 1 to 13). This plan builds on [plan-agent-edit-delete](plan-agent-edit-delete.md), which is built (steps 1
to 8), and does not re-ask what it decided. Both parts change earlier decisions, named under "What it changes". Nothing
is open. Note (2026-12-05): built after [plan-agent-owners](plan-agent-owners.md), which Thomas chose for the freeze window; this plan takes its `onBehalfOf` field and `mayManageAgent` helper as they are.

## What it is today

Read as code on `origin/main` at `9381cf66` (2026-12-03), plus `90dbdac7` (`core/agent-module-rows`, being merged).

### Deleting

- **An agent never deletes; it asks.** With the Agent column's **Ask to delete {objects}** row (`agentDelete`, one row for
  every module, off by default; `server/agent-routes.js:78`, `AGENT_DEFAULTS` `:91`) an ordinary agent may
  `POST /api/spaces/:id/delete-asks` (`server/index.js:7680`, MCP `ask_to_delete`) for one object of a kind whose module
  declares an `effect: "delete"` action. Nothing goes until an owner, the admin or that space's moderator who could delete
  it themselves approves that one ask; then the server deletes exactly that key at that version through the shared delete
  path, as the approver, holds a copy, and records `deleted` with **Undo** for 7 days (`AGENT_UNDO_DAYS`,
  `server/agent-routes.js:113`). Caps: 10 asks waiting, 30 a day, 7 days before a declined object can be asked again
  (`DELETE_ASK_LIMITS`, `:111`). This is plan-agent-edit-delete decisions 1, 2, 5 and 7.
- **The action route refuses a delete action** with "Ask for that with ask_to_delete; a person must approve it."
  (`agentMayAsk` holds only for `effect: "write"`).
- **Ten delete actions in nine modules** exist (plan-agent-edit-delete step 8): `schedule:deleteEntry`,
  `travel:deletePlan`, `calendar:deleteEvent`, `todo:deleteTask`, `polls:deletePoll`, `goals:deleteEntry`,
  `budget:deleteCost`, `maps:deletePlace`, `research:deleteNote`, `research:deleteLink`.
- **Destructive things no agent can reach:** Clear (`DELETE /api/modules/:id/data`, `server/index.js:17336`, a whole
  module's data in a scope, with its own short Undo), restore (`POST /api/modules/:id/data/restore`, `:17380`), and any
  action declared `effect: "destructive"` (`server/action-catalog.js:25`; no bundled module declares one).
- **The Agent column's module rows** (`90dbdac7`): per module, the read and write guards, an action's `takes`, and now the
  `need` of a guard on an object the module makes (Polls' `create`), these last starting off. A manager's row (a guard's
  `others.change`, `others.delete`, or `clear`, such as Polls' `manage_any`) is never offered to an agent. So an agent's
  writes are held to what a member who made the object could do, and never to what a manager may do to others' objects.
- **The sentence under the grid** (`#roles-agent-never`, `public/admin.html:384`): "An agent never deletes or erases
  anything itself. With Ask to delete ticked it may ask ... It never changes roles, makes tokens or other agents, changes
  this {environment}'s settings or billing, ... or becomes a {moderator}, {owner} or admin."

### Roles

- **There are no custom roles.** The Roles grid's columns are fixed: owner (every right, not editable), moderator, member
  and guest (`EDITABLE_ROLES`, `server/store.js:217`), then the Agent column while `AGENT_TOKENS` is on and the set-up
  agent's column while `AGENT_SETUP` is on too (`roleColumns`, `:3253`). Stored as overrides per column in
  `settings.roles` (`:393`). The comment at `:173` says "no custom roles yet".
- **An account's role** is `admin`, `owner` or `member` (`ROLES`, `:161`); moderator is a tick per space on a member
  (`SPACE_PERMISSIONS`). An agent is always `member` and can never be owner, admin or moderator (`AGENT_CANT_BE`).
- **Who edits the grid:** `GET /api/roles` and `PATCH /api/roles/:role` (`server/index.js:18255`), `requireOwner`:
  owners and the admin. Neither is on the gate's list, so an agent's token gets 403.
- **The agent columns do not read the member column.** `agentSetRaw` (`server/store.js:3279`) starts from the agent
  defaults and the manifests' member defaults, then the Agent column's own stored ticks, "never the member column's
  ticks". So a change to the member, moderator or guest column does not change what an agent may do (read as code only).
- **The set-up agent already asks about people:** add a person to a space it made, take one off, tick or untick them as
  moderator (`SETUP_ASKS`, `server/agent-routes.js:108`), each waiting for an owner's yes, with Undo
  ([plan-admin-agent](plan-admin-agent.md)).
- **Earlier decisions in the way of the roles part:** [plan-agent-access](plan-agent-access.md) decision 4 (an agent is
  "never a moderator, owner or admin") and its gate section: "Nothing an agent sends counts as a person's yes: it can't
  approve an access request, a join, a proposal, a role or another agent"; [plan-agent-matrix](plan-agent-matrix.md)
  decision 4 (roles are in the never sentence); plan-agent-edit-delete section 2 ("never deletes ... settings or roles").

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| A per-module right in the Agent column | The Agent column's module rows (`agentModuleRows`, `90dbdac7`), `AGENT_ONLY_PERMISSIONS`, `neverRows`, `PATCH /api/roles/:role` | Extend: the opt-in is one more agent-only row per module that has a delete action, worked out from the manifest beside the module rows. No new grid, no new route. |
| Deleting for an agent | The shared delete path, keyed holds, `agent-records.js` (`deleted` with Undo), the review list (`public/agent-review.js`), the bell | Use them. A direct delete is the approved delete without the approval: the same path, hold, record and Undo, done as the agent instead of the approver. |
| The agent's way to delete | `ask_to_delete`, the action route, `list_actions`' `approval` and `may` | Use the action route for a direct delete (it is the agent's change route) and keep `ask_to_delete` for the rest; `approval` says which. |
| Asking about a role change | The set-up agent's asks (`SETUP_ASKS`, Approve, Decline, Undo, 7 days, the bell line, the agent's page **Waiting for you**) | Extend: one more ask kind, `roles`, in the same store and the same list. |
| Custom roles | Nothing | Not in this plan (question R1); a plan of its own if wanted. |

Every step is a core change (the gate, the Roles grid, stored settings). No module changes except the words of a
module's delete action's description, if any.

## The idea in one paragraph

**Delete:** beside the existing **Ask to delete** row, each module with a delete action gets a row in the Agent column,
**Delete {objects} without asking**, off by default. An owner or the admin who ticks it lets agents delete that module's
objects at once, within the module's own rules as the agent; every such delete is still held for **Undo** for 7 days,
listed in the review list and announced on the bell. Clear, restore and destructive actions stay out of reach. **Roles:**
"create, delete and modify roles" can mean three different things here; Thomas chose the smallest, safe one: a set-up
agent may *ask* to change ticks in the people's columns (moderator, member, guest), and an owner or the admin approves
each change. An agent never touches the agent columns, the owner column, or anyone's account role.

## Decisions

Thomas, 2026-12-03. Decisions 1 to 3 and 8 he answered directly; decisions 7 and 12 follow from them; the others took the planner's lean, recorded here as
the rules allow (he may change any of them).

1. **One row per module in the Agent column, "Delete {objects} without asking"** (A1), shown only for a module that
   declares a delete action, off at first. Reason: the risk differs by module, and it matches the Agent column's module
   rows.
2. **Owners and the admin tick it** (A2), as every Roles row.
3. **A direct delete reaches only objects the agent made itself** (A3). Other people's objects still need a person's
   approval through Ask to delete; decision 7 of plan-agent-edit-delete stands. Reason: an agent misled into removing
   people's work is the larger risk; cleaning up its own mistakes is the common case.
4. **Direct deletes and asks to delete share one cap of 30 a day per agent** (A4, the lean), each also a write against
   the agent's limits.
5. **Clear, restore and destructive actions are never an agent's**, whatever is ticked (A5, the lean). They stay in the
   never sentence.
6. **One bell line for each direct delete** (A6, the lean), to that space's approvers, with Undo.
7. **Every direct delete is held, recorded `deleted` and undoable for 7 days**, under the same Undo rules as an approved
   delete (following from decisions 1 to 3 and decision 3 of plan-agent-edit-delete; the contract is A4 below).
8. **The set-up agent may ask to change Roles ticks in the moderator, member and guest columns only; an owner or the
   admin approves each ask; Undo for 7 days** (B1). Never the agent columns or the owner column, and never an account's
   role. Reason: a tick changes what every member or guest may do at once, so it applies only after a person's yes.
9. **Owners and the admin approve a role ask, not a moderator** (B2, the lean): the grid is the environment's.
10. **The set-up agent only** (B3, the lean); the ordinary agent, which reads Chat, gets no roles right.
11. **Giving people roles is not in this plan** (B4, the lean), beyond the set-up agent's existing moderator ask in spaces
    it made.
12. **Custom roles are not in this plan.** Following from B1; a plan of its own if wanted later.
13. **Part A before the freeze if it can merge by about 2026-12-09 (A1 to A3 are answered), Part B after the release**
    (F1, the lean). No freeze exception is asked for.

## Part A: deleting without an approval each time

### A1. What the opt-in is

| Option | Cost | Rules out |
|---|---|---|
| **A1a. A row per module in the Agent column, "Delete {objects} without asking"** (key `module.<id>.agentDeleteDirect`), shown only for a module that declares a delete action. Off by default. | One generated row per such module (ten today), the same machinery as `90dbdac7`'s module rows. | Nothing; an owner opts in module by module, as Thomas said ("for all modules" read as: offered in every module). |
| A1b. One row for every module, "Delete without asking". | Least work. | Opting in for To-do but not for Budget. |
| A1c. A choice on the existing **Ask to delete** row: Off, Ask each time, Delete without asking. | A three-way cell the grid does not draw today. | The grid's one-box-per-cell rule; a new drawn piece. |

Decided (decision 1): **A1a**. It matches the Agent column's module rows, it is what "for all modules" most likely means, and the risk
differs by module (a cost in Budget against a To-do task).

- **Ticking it does not need Ask to delete.** The two rows are independent: Ask to delete covers modules without the direct
  row, and objects the direct row does not reach (A3).
- **Asking still works** for a module with the direct row ticked: an agent may still choose to ask, for example for an
  object it is unsure about. (The planner's lean on a small choice, recorded.)

### A2. Who may tick it

| Option | Cost | Rules out |
|---|---|---|
| **A2a. Owners and the admin**, as every Roles row today (`requireOwner`). | None. | Nothing new. |
| A2b. The admin only (the host admin's stand-in, or the server's admin). | A per-row rule the grid does not have; an owner sees a box they can't tick. | An owner without an admin running their own environment. |

Decided (decision 2): **A2a**. Thomas's words were "an admin"; in this product the Roles grid is the owners' and the admin's, and an
owner manages their environment. If he meant the admin alone, A2b.

### A3. Which objects a direct delete reaches

| Option | Cost | Rules out |
|---|---|---|
| **A3a. Only objects the agent made itself**; another person's object still goes through Ask to delete and an approval (decision 7 of plan-agent-edit-delete stands). | The object's `by` checked against the agent. | Cleaning up a person's old entries without an approval each time. |
| A3b. Any object the module's own guards let the agent delete, as a member. | None beyond the guards. | Nothing; but where a module has no owner guard (a member may delete anyone's), an agent can delete people's work without a person seeing it first. |

Decided (decision 3): **A3a**. The risk Thomas's decision 7 answered (an agent misled into removing people's work) is the larger one;
cleaning up its own mistakes is the common case.

### A4. What a direct delete is

- **The way in:** the module's delete action through `POST /api/spaces/:id/action` (MCP `ask_for_change`), allowed for an
  agent only when that module's direct row is ticked and the object passes A3. `agentMayAsk` gains this one case; any
  other delete action stays refused with today's sentence. `list_actions` shows the action with `approval: "none"` and
  `may` true, or `approval: "each"` (the `ask_to_delete` path) as today.
- **The path:** the same shared delete function an approval uses, the same checks (the module's write row in the Agent
  column, its guards as the agent, not a copy, the object's own space), in one synchronous step from check to write.
  Done **as the agent**, so `noteActivity` names "Claude (agent)".
- **Kept and undoable:** a hold of the object and what went with it, a `deleted` record in `agent-records.js` with
  **Undo** for 7 days, under the same Undo rules and refusal sentences as an approved delete; who may undo is unchanged
  (decision 5 of plan-agent-edit-delete).
- **Seen:** one bell line to the space's approvers for each direct delete: "Claude (agent) deleted the task "Book the
  taxi" in To-do, in Lisbon 2027. Undo". The review list shows it with no "approved by". (Decision 6: a bell line for every
  direct delete, because no person saw it before.)
- **Logged:** one agent log line as for any action (`kind: "write"`), never the title; **What it did** reads "Deleted a
  task in To-do in Lisbon 2027".
- **Caps:** at most 30 direct deletes a day per agent, shared with the delete asks' 30 (one count, "deletes and asks to
  delete"), each also a write against the agent's limits. Over: 429 with the existing sentence. (Decision 4.)
- **Turning it off** takes effect on the next call; deletes already made stay undoable.

### A5. Clear, restore and destructive actions

| Option | Cost | Rules out |
|---|---|---|
| **A5a. Never, whatever is ticked.** They stay in the never sentence. | None. | An agent emptying a module. |
| A5b. Clear with an approval each time, never direct. | A new ask kind holding a whole scope's data; Clear's Undo is 30 seconds by default, so the hold must be the agent's 7 days instead. | Nothing, but a large hold and the worst blast radius of any ask. |

Decided (decision 5): **A5a**. Clear takes everything a module holds in a space at once, restore replaces it, and `destructive` means it
can't be had back; none of them fits an opt-in made by ticking a box. An agent that must empty a module can delete object
by object, each undoable.

### A6. The bell for a direct delete

- **A6a. One bell line per direct delete. (Decision 6.)**
- A6b. One line a day per agent and space: "Claude (agent) deleted 4 objects today. Review".
- A6c. No bell line; the review list only.

### What it changes

- **plan-agent-edit-delete decision 2** ("a right plus an approval for each delete") gains an exception: per module, an
  owner or the admin may let agents delete that module's objects without an approval, under A3.
- **plan-agent-matrix decision 4's note** and the sentence under the grid: "An agent never deletes or erases anything
  itself" becomes "An agent deletes only where you tick Delete without asking, and only what it made; anything else waits
  for a person's approval. It never clears a module, ..." (the rest as today, the roles words per Part B).
- **MCP:** `ask_for_change`'s and `ask_to_delete`'s descriptions say which path a delete takes; `me`'s `permissions` lists
  the direct rows ticked.

## Part B: an agent and roles

### What "create, delete and modify roles" can mean here

1. **Change the ticks of a column on the Roles grid** (what a moderator, a member or a guest may do). This exists for
   people today (owners and the admin) and is the nearest thing to "modify roles".
2. **Give people roles:** make a member an owner, tick them as a space's moderator, or take that away. The set-up agent
   already asks to tick or untick a moderator in a space it made.
3. **Create and delete roles:** new named columns ("Player", "Game master") with their own ticks, given to people. There
   are no custom roles today; this would be a new feature: a stored list of roles, a role on each person per environment
   (or per space), how a person's rights are worked out from it (`store.spacePermissions`, every route that asks a
   permission), the grid's columns, templates' words for each role, guests and agents beside it, and the export. A plan of
   its own, several builder-weeks, and a stored-format change the freeze stops.

### What an agent may never do, whichever is chosen

- Change either agent column (its own rights or another agent's), the owner column, or any row an agent column may tick.
- Make anyone owner or admin, change any account's role, or touch an agent's account.
- Approve its own ask, or count as a person's yes for anything (plan-agent-access, the gate section, stands).
- Become a moderator, owner or admin (plan-agent-access decision 4 stands).

Because the agent columns never read the people's columns (see "What it is today"), changing a people column cannot raise
an agent's own rights. A check proves it (step B3).

### B1. Which meaning, and how

| Option | Cost | Rules out |
|---|---|---|
| **B1a. The set-up agent may ask to change ticks in the moderator, member and guest columns; an owner or the admin approves each ask, with Undo for 7 days.** | One ask kind (`roles`) in the existing asks store and list; one gate route; one Roles row in the set-up column, **Ask to change roles**, off. About 3 builder-days. | Custom roles; any change without a person's yes. |
| B1b. The same, but direct with a Roles row **Change roles**, Undo for 7 days, a bell line per change. | Less clicking. | A person seeing a change before it applies to every member of the environment. |
| B1c. Custom roles first (meaning 3), then B1a on top. | A plan of its own and several builder-weeks; after the release. | Nothing, eventually. |
| B1d. Not now: roles stay in the never sentence. | None. | Thomas's request. |

Decided (decision 8): **B1a**. A Roles tick changes what every member or guest of the environment may do at once, so it should not apply
without a person's yes; the ask path, its list and its Undo already exist for the set-up agent. The set-up agent is the
kind that configures; the ordinary agent reads space content and Chat, where text can steer it, so it gets no roles right
(question B3).

### B2. The contract (decision 8)

- **The row:** `agentAskRoles`, "Ask to change roles", in the set-up agent's column only, off by default, ticked by owners
  and the admin.
- **The way in:** `POST /api/agent/role-asks { role, changes: { <permission key>: true | false }, reason? }` for a set-up
  agent's token with the row ticked. `role` is `moderator`, `member` or `guest`. At most 10 keys an ask; each must be a row
  that column may have (the guest's locked rows refused). Refused with 403 "An agent can't change that role." for any
  agent column, the owner column, or an unknown key; 409 when nothing would change. Answers 202 `{ ask: { id, state:
  "waiting", expiresAt } }`; `ask_status` reads it. MCP `ask_to_change_role`, and `list_roles` (the people columns and
  their ticks, read only) for the same token.
- **Stored:** an ask `{ id, agent, ask: "roles", role, changes, before, reason, at, state }` in `agent-records.json`,
  `before` the ticks at asking.
- **Approving:** owners and the admin only (not a moderator: the grid is the environment's). The dialog shows the column,
  each row's change in words ("Members: Send pictures in chat, off to on"), and the agent's reason labelled as its words.
  The server applies it through the same code as `PATCH /api/roles/:role`, as the approver, only while each row still has
  its `before` value (else 409 "The roles changed since Claude asked. Nothing was changed.").
- **Undo:** for 7 days, the same rule: only while the rows still hold what the ask set.
- **Caps:** 5 waiting, 10 a day per agent. **Log:** one line, `change: "ask:roles"`, never the keys or the reason.
- **Words:** the never sentence keeps "never changes the {owner} column or any agent's rights, never gives anyone a role".

### B3. Which kind of agent

- **B3a. The set-up agent only. (Decision 10.)**
- B3b. Both kinds, each with its own row.

### What it changes

- **plan-agent-access, the gate section**: "it can't approve ... a role" stands; asking is not approving.
- **plan-agent-matrix decision 4** and the never sentence: roles leave the list of what an agent never does, replaced by
  what it may ask.
- **plan-admin-agent**: one more ask kind and one more row in the set-up column.

## Left to build, in order

Each step is built and checked on its own. Part B waits for Part A only for the never sentence's words.

1. **A, the rows (server-development, larger model; security; 1 day).** `module.<id>.agentDeleteDirect` generated beside
   `agentModuleRows` for each module with a delete action, off by default, agent column only, in `neverRows` for every
   other column; `PATCH /api/roles/agent` accepts them. `tools/check-agent-matrix.mjs`.
2. **A, the direct delete (server-development, larger model; security; 1.5 days).** `agentMayAsk`'s one case, A3's check,
   the shared delete path as the agent, the hold and `deleted` record, the shared cap, the bell line, `list_actions`'
   `approval`, the MCP descriptions. `tools/check-agent-review.mjs` and `check-agent-tokens`.
3. **A, the pages (experience-design; half a day).** The rows in the grid's Agent column, the never sentence, the review
   list's and **What it did**'s words for a direct delete. `tools/check-agent-pages.mjs`.
4. **B: the role asks (server-development, larger model; security; 2 days).** The row, the route, the MCP tools,
   the ask kind, approve, decline, undo, the caps, the log. `tools/check-agent-setup.mjs`, `check-route-table`,
   `check-mcp`.
5. **B, the pages (experience-design; 1 day).** The ask in **Waiting for you** and its dialog, the row in the set-up
   column, the sentence.
6. **QA (quality-assurance)** as a security read, and **documentation (content-manager)**: api-agents,
   architecture-agent-access, userguide-agents, the roles guide, and dated notes on plan-agent-edit-delete decision 2,
   plan-agent-matrix decision 4, plan-agent-access and plan-admin-agent (product-planner's, once approved).

About 6 builder-days in all; about 3 for Part A alone.

## Verify

Checked by a tool on throwaway servers (single install and `BASE_DOMAIN` with two environments):

- **Part A:** every direct row starts off; with it off a delete action through the action route is refused with today's
  sentence; ticked, the agent's own object is deleted in the same call, held, recorded `deleted`, on the bell, and undone
  by an approver; another person's object is refused (A3a) and still askable; a Calendar copy, an environment object and
  another space's object are refused; the shared cap gives 429; Clear, restore and a `destructive` action are refused with
  every row ticked; an agent's token can't `PATCH /api/roles/agent`; no title in a log line.
- **Part B:** the row starts off and exists only in the set-up column; an ask for an agent column, the owner column, an
  unknown key or a guest's locked row is 403 and stores nothing; an ask changes nothing until approved; a moderator's
  approval is 403; an approval after the grid changed is 409; Undo puts back exactly the ticks; the agent's own rights
  (`store.roleSet('agent')`, `roleSet('setup')`) are identical before and after any approved role ask (proves an agent
  can't raise its own rights this way); a token from environment A changes nothing in B.

Not checkable here: a real agent choosing between the two delete paths, or being steered by text into a role ask. No step
needs a LiveKit call.

## Risks, worst first

1. **A direct delete of something that mattered,** with no person in the loop. Bounded by: opt-in per module, own objects
   only (A3a), 30 a day, the bell line, and Undo for 7 days with the object and its children held.
2. **A role change that opens rights to every guest.** Bounded by B1a's approval by an owner or the admin, the dialog in
   words, and Undo; guests' locked rows can't be asked for.
3. **An agent raising its own rights.** Impossible by construction (the agent columns don't read the people columns, and
   neither agent column can be asked for); proven by a check.
4. **Prompt injection** steering an agent into deleting or asking. The approval (roles, others' objects) and Undo (own
   objects) are the checks; the ordinary agent, which reads Chat, gets no roles right under B3a.
5. **The freeze:** both parts add Roles rows and stored record kinds; Part B adds a route. See below.

## The freeze

The release freeze (about 2026-12-11 to 2026-12-18) stops new routes, stored keys and record kinds. Part A adds Roles
rows (stored as ticks in `settings.roles.agent`) and no route; Part B adds a route, an ask kind and two MCP tools.

**Decided (decision 13):** Part A before the freeze if it can merge by about 2026-12-09, else after the release; Part B
after the release. Neither is needed for the release.

## Open questions

None. Thomas answered A1 to A3 and B1 on 2026-12-03, and A4 to A6, B2 to B4 and F1 took the planner's lean the same day
(decisions 1 to 13).
