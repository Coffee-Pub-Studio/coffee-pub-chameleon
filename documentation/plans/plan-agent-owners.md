# Agent Owners Plan

**Audience:** Thomas decides how an app a member connects (Claude, ChatGPT, Codex) belongs to that member
(Decisions). server-development builds the account, the routes' rights and the reach (`server/`, `tools/`; larger model,
security); experience-design builds the Users list, the member's own page for their agents, Set up and the labels;
quality-assurance reads the server half as a security change; content-manager documents and changes the Names entry in
`CLAUDE.md`.

**Status:** four decisions taken by Thomas in conversation, 2026-12-04; the rest are small choices taken at the planner's
lean (below), and one question is open (when to build it, because of the freeze). Awaiting Thomas's approval of the
whole plan. Nothing is built. The request, Thomas, 2026-12-04: every member will attach their own tools, and "when I have
my agent do something, it is doing so on behalf of me... not just on its own"; there should be alignment between
"Thomas", "Thomas's Claude" and "Thomas's ChatGPT", and an agent tied to a member may get different options than one tied
to an owner. His newest thought was to show which users have an attached agent, not to add dedicated users to the list.
This reverses [plan-agent-access](plan-agent-access.md) decision 2, [plan-mcp-oauth](plan-mcp-oauth.md) decision 1 and its
"Who may approve", and changes [plan-agent-edit-delete](plan-agent-edit-delete.md) decision 5 (dated notes added there).

## What it is today

Read as code and documents on `main` at `4d9c9bd` (2026-12-04); nothing run live.

- **An agent is a generic account.** A user record with `agent: true`, role `member`, no sign-in, shown "Claude (agent)".
  An owner or the admin makes it on Manage > Users (`POST /api/users { agent: true }`, `requireOwner`) and it is tied to
  nobody. The only trace of a person is `allowedBy` on a sign-in connection (`server/index.js`, the approve route), and a
  pasted token records none. See [architecture-agent-access](../architecture/architecture-agent-access.md), "The agent
  account".
- **Who may connect.** Owners and the admin only. [plan-mcp-oauth](plan-mcp-oauth.md): "A member can't authorize anything,
  not even for their own spaces", and the approval page makes a new agent or picks an existing one, never the approving
  person.
- **Where an agent works.** Spaces it is a member of, added by an owner in the space's Set up members list, where it shows
  `<name> (agent)`. `agentWorksIn` is the one test; the Lobby is never an agent's space.
- **What it may do.** The gate's list (`AGENT_ROUTES`), and the Agent column of the Roles grid inside it
  ([plan-agent-matrix](plan-agent-matrix.md), built: `store.agentSetRaw`). It is a member's at most, never a moderator, owner
  or admin.
- **What people see.** An agent's row in the Users list (`<name> (agent)`, an **Open** button, no connection state), its
  own page in Manage (`public/agent-page.js`, `#agent/<key>`), the shared review list (`public/agent-review.js`) and the
  approval page (`public/connect-app.js`). Nothing in a space says which agents work there except the Set up members list.
- **Who approves an agent's delete.** Owners, the admin and the space's moderators, each for what they could delete
  themselves ([plan-agent-edit-delete](plan-agent-edit-delete.md) decision 5; the person who asked the agent was not chosen,
  when agents had no owner).
- **What is recorded and not built.** [plan-agent-access](plan-agent-access.md), "The smaller fix": store `madeBy` on the token
  and hold the agent to the maker's agreement. This plan's `owner` makes it possible.
- **Plans in flight on the same ground.** [plan-agent-limits](plan-agent-limits.md) and
  [plan-agent-delete-and-roles](plan-agent-delete-and-roles.md), both approved and not built. Neither is changed here
  (see "What it touches").
- **Counts.** About 43 places in 8 server files read `agent: true`; objects, chat and comments carry the agent's own key as
  `by`. That is why this plan keeps the account and changes who it belongs to and how it is shown.

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| The agent record | `store.addAgent`, `sanitizeUser`, `publicUser` | Extend: one field, `owner`. |
| Who may manage an agent | `requireOwner` on `POST /api/users`, `PATCH /api/users/:key`, `POST /api/users/:key/token`, `GET /api/users/:key/agent-log`, the delete | Extend: one helper, the agent's person, or an owner or the admin. No new route. |
| Where an agent works | `agentWorksIn` | Extend: the person is still a member who may enter, and the space does not refuse agents. |
| Its rights | `store.agentSetRaw`, the Agent column | Extend: intersect with the person's own rights in that space. No new column. |
| A space refusing | `aiOff` on the space (`server/store.js`, `patch.aiOff`) and its Set up switch | Use the same pattern: `agentsOff`. |
| An environment switch | `settings.agents` and `PATCH /api/settings` | Extend: `memberAgents` beside it. |
| The agent's page, the connect panel, the review list | `mountAgentPage` (`public/agent-page.js`), `public/agent-review.js`, `public/connect-app.js` | Use them, mounted from the person's Profile as well as Manage. No second copy. |
| The label | Two helpers, not one: `agentMark` on the server (`server/index.js:4147`, used where the server writes a name) and `agentName` on the pages (`public/agent-page.js:14`); chat draws its mark from the message's `agent` flag (`public/space.js`) | Extend each once, so the person's name goes in front in one place per side; no page keeps its own. The builder checks whether a chat or comment name is stored with the record or drawn when read (if stored, older records keep "Claude (agent)"). |
| Limits, the log, the gate, tokens, sign-in | `agent-log.js`, `agentGate`, `tokens.js`, `oauth.js` | Use unchanged. |

Nothing here is a module's, so the module lane does not apply: every step is core.

## The idea in one paragraph

An ordinary agent belongs to the person who connected it. Underneath it is still its own account, with its own key, token,
limits, log and review list, so what it did stays distinguishable from what the person did. On the surface it is the
person's: it shows as a mark on their row and as "Thomas's Claude (agent)" in chat and records, and it has no separate row
in the Users list or the Members lists. It can see only spaces its person is in and ticks, only while the space allows
agents, and it can do no more than the Agent column allows and no more than the person can do there. A member may connect
their own when the owner allows it.

## Decisions

Thomas, 2026-12-04, answering four questions by clickable options; each took the planner's lean.

1. **An agent is a person's agent, shown on the person.** It stays its own account underneath and is shown as part of its
   person: a mark on their row in the Users list, a name that starts with theirs wherever it is drawn, no separate row in the
   Users or Members lists. Reason: "when I have my agent do something, it is doing so on behalf of me". Not chosen: no agent
   account, the connection acting as the person ("Thomas, via Claude"), which touches every record of who made something and
   makes an agent's mistake read as the person's own; keeping separate rows with an owner named beside them.
2. **One Agent column, capped by the person.** An agent's right in a space is the Agent column's AND its person's own right
   there, worked out each time it is asked. A member's agent can never do what that member cannot. No new columns on the Roles
   grid. Not chosen: an Agent column per role; exactly the person's rights minus a never list, which would drop the owner's
   control Thomas asked for on 2026-11-20.
3. **The person ticks the spaces, and a space can say no.** The person picks from the spaces they are in. A space has a switch
   that refuses agents, like turning the in-app AI off, and shows which agents work in it. Reason: no outside AI reads a
   space's chat unseen. Not chosen: the person ticks with nothing more; a space owner adds each agent.
4. **An agent's delete ask can be approved by its person, as well as by those who may today.** Owners, the admin and the
   space's moderators keep what decision 5 of plan-agent-edit-delete gave them. The person may approve and Undo their own
   agent's asks and changes for anything they could delete or change themselves. A member sees only their own agent's list.
   Not chosen: owners, admin and moderators only; only the person.

## Small choices at the planner's lean

Taken under the rule for small choices, written down, and Thomas can change any of them.

5. **Who may connect: owners and the admin always; members and moderators when the owner turns on "Members may connect their
   own"; never a guest.** The switch is `settings.memberAgents`, off by default, under **Agents** on Manage > Users, and works only
   where **Agents** and `AGENT_TOKENS` are on.
6. **Several agents a person, one for each connection, at most five** (`AGENTS_PER_PERSON`, default 5). A Claude in the app and
   Claude Code on a laptop are two agents, as one way in per agent already says.
7. **The name.** The agent's own name is the app's ("Claude", "ChatGPT"); the person's name is put in front where it is drawn:
   "Thomas's Claude (agent)". A person may rename their own agent. The "(agent)" mark still comes from the flag, never the name.
8. **Reach starts empty and follows the person.** The person ticks spaces they are members of. Leaving a space, being taken
   off it, or the space closing for set-up ends the agent's reach there at once. Never the Lobby.
9. **A space's refusal is one switch, `agentsOff`, default allowed,** set by whoever may set the space up. It stops every ordinary
   agent there, an owner's too, at once; the memberships stay, so turning it back restores them.
10. **A person's connection lasts at most 90 days; "a year" and "never" stay for owners and the admin.** Members choose 30, 60
    or 90 days.
11. **Limits stay owner-and-admin's** ([plan-agent-limits](plan-agent-limits.md)): a member cannot change their own agent's
    numbers.
12. **The person's role changing, or the person going, is followed at once.** A role change narrows or widens the agent the next
    time it is asked, because rights are worked out then. A deleted person's agents and their tokens are deleted. A person who
    becomes a guest loses theirs.
13. **The agreement gate follows the person.** An ordinary agent is refused while its person has not agreed to the current terms
    and NDA (the recorded "smaller fix", with `owner` for `madeBy`). The set-up agent is as today.
14. **Words and the set-up agent.** `CLAUDE.md`'s Names entry for the agent changes at the build: it belongs to the person who
    connected it, shown "Thomas's Claude (agent)". The set-up agent is not changed: still made by an owner or the admin, tied to
    nobody, its own row, "Claude (set-up agent)".

## The contract

### The account (server)

- `owner`: the key of a person, on an ordinary agent's record. **`owner` is a working name only:** Owner is a role's code name
  (Names), the server already reads `owner` as "has owner rights" in places (`viewer.owner`), and "an owner's agent" would be
  ambiguous. Thomas names the stored key (open question 2); in this plan "the person" means the account it points at, and
  "an owner's agent" means the agent of a person whose role is owner. A person here is a member, moderator, owner or the admin's
  stand-in (the "Host admin" row in the Users list); never a guest or an agent. `sanitizeUser` refuses an ordinary agent without a valid `owner`, and an `owner` on
  anything that is not an ordinary agent. A set-up agent has none.
- `publicUser` carries `owner` for an agent, for an owner, the admin and the agent's own person. A person's record carries
  `agents: [{ key, name, off, connected }]` to the same readers, so the Users list can draw the mark.
- Deleting a person deletes their agents and the tokens ([architecture-agent-access](../architecture/architecture-agent-access.md),
  "Deleting") and their sign-in connections. Making a guest of a person does the same.
- `settings.memberAgents` (default false); `PATCH /api/settings` takes `{ memberAgents }`, owners and the admin; refused while
  **Agents** is off. `GET /api/settings` carries it.
- `AGENTS_PER_PERSON` (default 5) bounds how many ordinary agents one person may have, owners' and the admin's included.

### Who may do what to an agent (server)

One helper, `mayManageAgent(user, agent)`: true for an owner or the admin, and for the agent's own person while
`memberAgents` is on (or the person is an owner or the admin). It replaces `requireOwner` on these existing routes and adds
no route:

- `POST /api/users { agent: true }`: makes an ordinary agent owned by the caller. An owner or the admin may name another
  person as `owner`; a member cannot. Refused 403 "Members can't connect their own tools here." while `memberAgents` is off.
  Refused 400 at the cap.
- `PATCH /api/users/:key` for an agent: rename, **Turn off** and **Turn on** (the person's, an owner's or the admin's); limits
  stay owners' and the admin's.
- `POST /api/users/:key/token` and revoking it: the person's own agent, lifetime capped at 90 days for a member.
- `GET /api/users/:key/agent-log`: the person's own agent's log, or any agent's for an owner or the admin.
- The delete: the person's own agent.
- The other agent routes, all `requireOwner` today and all needed for a person's own agent, take the same helper: `GET
  /api/users/:key`, `GET /api/users/:key/token`, `DELETE /api/users/:key/token`, `GET /api/users/:key/asks` and
  `POST /api/users/:key/asks/:id` (decision 4), `GET /api/users/:key/changes` and `POST /api/users/:key/changes/:id/undo`.
- Ticking the spaces: `PATCH /api/users/:key/spaces/:spaceId` and `DELETE /api/spaces/:id/members/:key`, opened to the agent's
  person for their own agent (only into a space they are a member of), and to anyone who may set the space up for **Take off**.
  A person's own list of agents comes on the read the page already makes for the signed-in person (`GET /api/me`); the builder
  confirms this adds no route, or says which one it adds, since a new route counts against the freeze.
- The approval page's route (`oauth.js`, the approve call): any signed-in person who may connect (decision 5), for a new agent
  or one of their own, never another person's. The agent it makes or picks is owned by the person signed in. The page's
  "who may approve" refusal becomes "Members can't connect an app to <environment> yet. Ask an owner." while `memberAgents` is
  off.

### Reach and rights (server)

- `agentWorksIn` also requires: the agent's `owner` is a member of the space who may enter it, and the space does not have
  `agentsOff`. It is asked every time, so leaving a space ends the reach with no sweep. A sweep that removes the agent from a
  space a person has left is housekeeping, not what the rule rests on.
- A person ticks spaces on the approval page and on their own page; the server adds the agent as a member of those spaces only
  if the person is a member there. `PATCH /api/spaces/:id` takes `agentsOff` (anyone who may set the space up), and
  is refused for a Lobby.
- Rights: for each row the Agent column ticks, the agent has it in a space only if its person has it in that space (the owner's
  role there, moderators' ticks included). Rows only an agent column has (Send chat messages, Ask to delete) follow the person's
  matching right: the chat right, and the delete right of the module. The never list is unchanged; an agent is never the
  person for tokens, roles, billing or anything not on the gate's list.
- `GET /api/agent/me` adds `owner: { key, name }`; the MCP server text and the `me` tool say "You act for <name>" and not
  "an account a person made for you", so Claude can say whose behalf it is on.

### Asks and the review list (server and pages)

- An agent's delete ask is approvable by its person as well as by owners, the admin and the space's moderators, for an object
  the approver could delete themselves. The person gets one bell line for it, as each approver does today; the first decision
  settles it. The person sees and Undoes their own agent's changes under the same per-change rule.
- The shared review list (`public/agent-review.js`) shows a member only their own agents' asks and changes; owners, the
  admin and moderators see all of a space's, as now.

### What a person sees (pages)

- **Users list** (Manage): ordinary agents have no row. Each person's row carries a chip for each of their agents ("Claude",
  "ChatGPT"), with its state (connected, off) opening that agent's page. A set-up agent keeps its row. Under **Agents**, a second
  switch "Members may connect their own".
- **The person's own page:** a section "Connected tools" on Profile, mounting the same agent page (name, **Make token**, the
  connect panel, **Turn off**, **Revoke**, **Delete**, **What it did**, the review list, the spaces it works in) for their own agents,
  and **Add a tool** while the switch allows and they are under the cap. A member has no Manage page, so the mount moves from
  `admin.html`-only into a piece Profile also hosts.
- **A space's Set up:** the members list no longer lists ordinary agents. A new section **Agents in this space** lists those
  working there grouped by person, with **Take off** for anyone who may set the space up, and the switch **Let agents work
  here** (`agentsOff`).
- **Labels:** the shared label piece draws "Thomas's Claude (agent)" with the agent mark, in chat, comments, the activity list,
  the review list and the log.
- **Roles grid:** the sentence under the grid gains "An agent also can't do what the person it belongs to can't."

## What it touches

- [plan-agent-limits](plan-agent-limits.md): unchanged; a member cannot set limits (choice 11).
- [plan-agent-delete-and-roles](plan-agent-delete-and-roles.md): its Agent-column rows apply as ticked, capped by the person. An
  owner's agent can use a delete row a member's cannot, with no change to that plan. Its roles part is the set-up agent's only.
- [plan-mcp-oauth](plan-mcp-oauth.md): the approval page's states change as above. Its decision 5 (one way in per agent) stands.
- [plan-admin-agent](plan-admin-agent.md): not changed.
- The Names section of `CLAUDE.md`: changes at the build (choice 14), by the content-manager and Thomas; this plan does not edit it.
- **Order against the other agent plans** (the project manager's read, 2026-12-04, as code and documents only): build one after
  another, never side by side, because they share `sanitizeUser`, `PATCH /api/users/:key`, `server/agent-routes.js`,
  `public/agent-page.js`, `public/agent-review.js` and the checks `check-agent-review`, `check-agent-pages` and
  `check-agent-tokens`. Part A of plan-agent-delete-and-roles (which wants to merge about 2026-12-09) and plan-agent-limits go first;
  Part A's direct-delete rows then need a defined "matching right of the person", which choice 2's intersection supplies. Thomas's
  live trial of the sign-in flow (plan-mcp-oauth step 3) should run before this changes `server/oauth.js`, `/connect-app` and
  the MCP text, or he trials the new flow.

## Left to build, in order

Each step is core. The kind of build is Thomas's to name.

1. **The account and the rights (server-development, larger model; security), in two runs, one after the other.**
   1a: the stored key, `sanitizeUser`, the deletes, the settings switch, `mayManageAgent` on the routes above, the cap and the
   approval route. 1b: `agentsOff`, `agentWorksIn`, the intersection, the person's approval of asks, `me`, the agreement gate,
   `agentMark`, and the checks.
2. **The approval page for members (experience-design, after 1a).** `/connect-app` for a member, own agents only.
3. **The person's page, Users and Set up (experience-design).** The chips, Profile's Connected tools (the agent page mounted
   there), Set up's section and switch, the members list change, and the connect guide's step that sends people to the Set up
   members list (`public/agent-page.js`), which no longer applies.
4. **The labels (experience-design, with 1b's `agentMark`).** `agentName` extended once; every page that draws an agent's name
   uses it.
5. **QA (quality-assurance).** The security read and the cases under Verify.
6. **Documentation (content-manager).** architecture-agent-access, api-agents, userguide-agents, userguide-connecting-claude
   (a member's own steps), the Roles guide, the settings reference, and the Names entry.

## Verify

Not checkable here: a real Claude, ChatGPT or Codex connecting, and the sign-in page opened by an app, which need a public
server (see plan-mcp-oauth, Verify). The rest is checked by tools:

- A member with `memberAgents` off gets 403 on making an agent, a token or an approval; with it on, succeeds for their own and
  gets 403 on another person's agent (every route above).
- An agent can never exceed its person: a member's agent is refused a write that a member without that right is refused; a
  moderator's agent has the moderator's ticks only in the space they moderate; an owner's agent has the Agent column and no more.
- A person leaves a space: the agent's next call there is refused, no sweep waited for. A person deleted or made a guest: the
  agent and its token are gone, and a call with the old token is 401.
- `agentsOff` stops every ordinary agent in the space, an owner's too, and turning it off again restores the memberships.
- The cap, and a member's lifetime refused above 90 days.
- A member cannot change limits, read another person's agent log, or approve an ask for an object they cannot delete.
- The Lobby is never an agent's space, and Set up lists no ordinary agent as a member.
- `me` names the owner; the label reads "Thomas's Claude (agent)" wherever the mark is drawn (a page check).
- `tools/route-table.json` is unchanged by this plan (no new route), and `npm run check:docs`.

## Risks, worst first

1. **A member's agent doing more than the member.** Bounded by working out the intersection each time, never storing it, and the
   never list. The main security case for QA.
2. **An outside AI reading a space's chat unseen.** Bounded by decision 3: the space can refuse, and shows who works in it.
   Private messages are never read by an agent.
3. **Prompt injection through chat steering a person's agent.** The same bound as today (the gate, the Agent column, the cap on
   writes, Undo), and a delete still waits for a person's yes; the person approving their own agent's ask is the one new way
   through, so the ask names the object and the reason as the agent's words.
4. **An agent's token shared or left behind.** The person revokes it; an owner or the admin can turn it off; the lifetime for a
   member is at most 90 days.
5. **Many more agents.** Several per person across an environment; the cap and each agent's own limits bound the load, and the
   log's folders are per agent already.

## What is not decided

1. **When to build it, because of the freeze** (about 2026-12-11 to 2026-12-18, stopping new routes, stored keys and record kinds;
   [plan-release](plan-release.md)). This plan adds stored keys (`owner`, `memberAgents`, `agentsOff`) and no route. Options:
   (a) before the freeze, by about 2026-12-09, which is tight for a security change; (b) a freeze exception Thomas allows
   (plan-release decision 20); (c) after the release, which ends the "no data migrations" rule, so every ownerless agent needs a
   rule (the planner's version: delete them and ask their owners to connect again). The planner leans (b) or (a): resetting
   test agents costs nothing now and a migration later does. Blocks scheduling, not the design.
2. **What the stored key is called.** `owner` is a role's code name and is already read as "has owner rights" in the server, so a
   second meaning would confuse the code. Options: `onBehalfOf` (Thomas's own words, "on behalf of me"), `person`, or
   `connectedBy` (true of a sign-in connection, less so of a pasted token). The planner leans `onBehalfOf`. Blocks step 1; the
   plan's word "owner" is replaced when he chooses.
3. **Whether other members of a space see an agent working there.** Decision 3 shows it in Set up to those who set the space up.
   Whether everyone in the space sees a small mark on the person ("Claude works here for Thomas") in the People list is
   open. The planner leans yes: it is the answer to an outside AI reading chat unseen, and it is what Thomas's
   "show which users have an attached agent" reads as.
4. **Whether ChatGPT and Codex agents need anything Claude's do not.** Not as far as the plans show (the sign-in plan treats them
   alike); Thomas's live trial (plan-mcp-oauth step 3) decides.
