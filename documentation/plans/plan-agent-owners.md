# Agent Owners Plan

**Audience:** Thomas decides how an app a member connects (Claude, ChatGPT, Codex) belongs to that member
(Decisions). server-development builds the stored owner field, the name rule, the routes' rights, the caps and the reach
(`server/`, `tools/`; larger model, security); experience-design builds the Connect screen, Profile > Agents, the Users list,
Configuration and the labels. If Thomas later calls a feedback or production build, quality-assurance reads the server half as a
security change and content-manager documents it and changes the Names entry in `CLAUDE.md`.

**Status:** decided by Thomas, 2026-12-04 (four decisions), 2026-12-05 ("Use onBehalfOf, build before the freeze") and
2026-12-20 (the name, who may connect, where a member manages their agents, and "Update the plan, then build", a try build
now) and 2026-12-31 (decisions 22 and 23: Off stops new agents; set-up credentials end with their maker; decisions 24 to 27:
set-up agents sit under Agents with their maker's name, every agent lives in Manage > Agents, and one flow adds one). The rest
are small choices taken at the planner's lean (below). Built as try builds: the six steps (#2214, #2221, #2223, with follow-ups
#2224 to #2226 and #2230), the set-up agent's place and name (#2238) and the one add flow in Manage > Agents (#2240). Taken from
the pull requests; no record here says it was tried with a real app. The request, Thomas, 2026-12-04: every
member will attach their own tools, and "when I have my agent do something, it is doing so on behalf of me... not just on its
own"; there should be alignment between "Thomas", "Thomas's Claude" and "Thomas's ChatGPT". On 2026-12-20, seeing the Connect
screen: "I assume every member who connects an agent will get this screen... Should the name get the user appended to it? ...
I assume there would be 10 'Claude' names." And: "how can a member add their agent when it is only available from the 'User'
menu. I am thinking it is actually part of their profile." This reverses [plan-agent-access](plan-agent-access.md) decision 2,
[plan-mcp-oauth](plan-mcp-oauth.md) decision 1 and its "Who may approve", and changes
[plan-agent-edit-delete](plan-agent-edit-delete.md) decision 5 (dated notes added there). It was drafted on 2026-12-04 in
draft pull request #1529 and brought onto `main` on 2026-12-20; that pull request's code is not used.

## What it was before the build

Read as code only, on `main` at `752f2ad1` (2026-12-20); nothing run live.

- **An agent is a generic account.** A user record with `agent: true`, role `member`, no sign-in (`store.addAgent`,
  `server/store.js`; default name "Claude"). Nothing on it names a person. The only trace of one is `allowedBy` on a sign-in
  connection (`approveConnection`, `server/index.js`); a pasted token records none. See
  [architecture-agent-access](../architecture/architecture-agent-access.md), "The agent account".
- **Who may connect.** Owners and the admin only. `POST /api/users { agent: true }` (`addAgent`) and every
  `/api/users/:key/...` agent route (`GET` and `PATCH /api/users/:key`, the delete, the token routes, `agent-log`, `asks`)
  are behind `requireOwner`. The sign-in page's `mayApprove` is `hasOwnerRights(user) && !user.agent`
  (`server/index.js`, the object passed to `server/oauth.js`).
- **Where agents are managed.** Only Manage > Users (`public/admin.js`), where an agent's row opens its page
  (`mountAgentPage`, `public/agent-page.js`: the name, the Connect an app block, the token, the spaces, the log, the review
  list). A member has no way to it. Profile (`public/profile.js`) has the pages Account, Sign-in, Look, Pictures and the
  spaces' page (`OWN_TABS`, drawn through the nav registry), and nothing about agents.
- **The Connect screen** (`public/connect-app.html`, `public/connect-app.js`, read from `GET /api/oauth/requests/:id`): a
  member sees "Only an owner can connect an app to <environment>." An owner sees **Connect as** (a menu: "A new agent", then
  every agent of the environment by `agentName`), a free-text **Name** box (40 characters, filled with the name the app gives
  itself) shown only for a new agent, **What it does** when set-up agents are on, **Works in** (every space but the Lobby, not
  only the owner's), the lifetime (30, 60, 90 days, a year, never) and **Allow**. `connectFacts` offers every agent of the
  environment to pick from.
- **The name.** The typed name is stored as `displayName`. The mark is added where it is drawn, never stored: "Claude (agent)",
  or "Claude (set-up agent)" for the set-up kind (`CLAUDE.md`, Names). The server draws it in two helpers and some inline
  joins: `agentMark` (`server/index.js`, used by the members list, the ask's words, `madeBy` and the activity names) and
  `agentShownName` (the change records' words). The pages draw it with `agentName` (`public/agent-page.js`, used by Manage >
  Users, the agent's page and the Connect screen), inline `' (agent)'` in the Set up members list (`public/space-setup.js`), the
  log lines in `public/admin.js`, and Chat's chip reading "agent" after the name (`public/space.js`, from the message's
  `agent: true`). A person's name can't end in "(agent)" or "(set-up agent)" (`store.checkDisplayName`,
  `server/guest-door.js`). Ten agents all called "Claude" are told apart by nothing.
- **Chat keeps the name it was posted under.** A message stores `who` (the display name at the time) and `by` (the key), for an
  agent and a person alike, and the page draws `who`; a later rename does not change old messages.
- **Where an agent works.** Spaces it is a member of, added in the space's Set up members list or ticked on the Connect screen.
  `agentWorksIn` is the one test; the Lobby is never an agent's space. No switch lets a space refuse agents; the nearest is
  `aiOff` (the space's in-app AI switch).
- **What it may do.** The gate's list (`AGENT_ROUTES`, `server/agent-routes.js`) and the Agent column of the Roles grid inside it
  ([plan-agent-matrix](plan-agent-matrix.md)). A member's at most, never a moderator, owner or admin. Not capped by any person.
- **Built since the draft.** Per-agent limits (`limits` on the agent record, [plan-agent-limits](plan-agent-limits.md)) and the
  Agent-column delete rows ([plan-agent-delete-and-roles](plan-agent-delete-and-roles.md)) are on `main` as code; their plans'
  status lines still say "nothing built" (content-manager's to update).
- **Who approves an agent's delete.** Owners, the admin and the space's moderators, each for what they could delete themselves
  ([plan-agent-edit-delete](plan-agent-edit-delete.md) decision 5).
- **The agreement gate.** Agents are exempt (`agreementExempt`; plan-agent-access, decided 2026-11-16 for the private release).

What this plan adds: the stored owner (`onBehalfOf`), the name rule and its one helper on each side, any member connecting and
managing their own agents on Profile, the cap per person, the person's cap on the agent's rights, a space's refusal
(`agentsOff`), the person's approval of their own agent's asks, and the pages for all of it.

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| The agent record | `store.addAgent`, `sanitizeUser`, `publicUser` | Extend: one field, `onBehalfOf`. |
| Who may manage an agent | `requireOwner` on the routes listed under "Who may do what" | Extend: one helper, `mayManageAgent`, replacing `requireOwner` on those routes. No new route. |
| The Connect screen | `public/connect-app.js`, `connectFacts`, `approveConnection`, `mayApprove` | Extend in place: own agents only, the name rule. No second page. |
| The agent's page (name, Connect an app, token card, spaces, log, review list) | `mountAgentPage` (`public/agent-page.js`), `showToken`, `public/agent-review.js` | Use it from both Manage > Users and Profile > Agents, given who is looking. The token card's warning before a token ends, being added on the Users page now by another builder, lives in this same piece, so Profile gets it with no copy. |
| Profile's new page | Profile's `OWN_TABS` and the nav registry | Use: one more entry, `agents`. |
| The name | `agentMark` and `agentShownName` on the server; `agentName` on the pages; inline joins in `space-setup.js`, `admin.js`, Chat's chip | Extend core once: one server helper (`agentMark` grows into the label, `agentShownName` and the inline joins move onto it) and one page helper (`agentName`; the inline joins and Chat's chip move onto it). |
| Refusing a person's name that looks like an agent's | `checkDisplayName`, `endsWithAgentMark` (`server/guest-door.js`) | Extend the one pattern to "(<name>'s agent)". |
| Where an agent works | `agentWorksIn` | Extend: the person may enter the space, and the space does not refuse agents. |
| Its rights | `store.agentSetRaw`, the Agent column | Extend: intersect with the person's own rights in that space. No new column. |
| A space refusing | `aiOff` on the space and its Set up switch | Use the same pattern: `agentsOff`. |
| Limits, the log, the gate, tokens, sign-in | `agent-log.js`, `agentGate`, `tokens.js`, `oauth.js`, `agent-records.js` | Use unchanged. |

Nothing here is a module's, so the module lane does not apply: every step is core.

## The idea in one paragraph

An ordinary agent belongs to the person who connected it. Underneath it is still its own account, with its own key, token,
limits, log and review list, so what it did stays distinguishable from what the person did. On the surface it is the
person's: it reads "Claude (Thomas's agent)" everywhere, is managed on the person's own Profile, shows as a mark on their row,
and has no separate row in the Users or Members lists. It can see only spaces its person is in and ticks, only while the space
allows agents, and it can do no more than the Agent column allows and no more than the person can do there. Any member may
connect their own.

## Decisions

Thomas, 2026-12-04, answering four questions by clickable options; each took the planner's lean.

1. **An agent is a person's agent, shown on the person.** It stays its own account underneath and is shown as part of its
   person: a mark on their row in the Users list, a name that carries theirs wherever it is drawn, no separate row in the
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

Thomas, 2026-12-05: "Use onBehalfOf, build before the freeze."

5. **The stored key is `onBehalfOf`.** Reason: his own words, "on behalf of me", and `owner` is a role's code name. Not chosen:
   `person`, `connectedBy`. (Recorded in draft pull request #1529; that pull request never merged, so this is its first record on
   `main`.)

Thomas, 2026-12-20, answering by clickable options, each the planner's lean.

6. **A connected agent's name reads as the app's name plus its owner: "Claude (Thomas's agent)".** The person types only the
   app's name; the owner part is added by the product and can't be edited. It is drawn from the owner's current name, never
   stored in the typed name, so renaming the person renames how their agent reads. Two agents of one person are told apart by
   number: "Claude" and "Claude 2". It reads this way everywhere an agent's name is shown (see "The name"). Reason: ten members
   who each connect Claude would otherwise make ten "Claude (agent)". Not chosen: "Thomas's Claude (agent)" (the 2026-12-04
   lean), a free name with "(agent)" as today.
7. **Any member may connect an agent for themselves.** A member, a moderator, an owner or the admin's stand-in, each for
   themselves only; never a guest or an agent. No owner switch for it (this replaces the 2026-12-04 lean `memberAgents`). Its
   rights are the Agent column capped by the person's own (decision 2), and a space can refuse agents (decision 3). The
   environment's **Agents** switch and `AGENT_TOKENS` still decide whether agents exist at all. Not chosen: owners only; members
   only when an owner turns a switch on.
8. **Build it now, as a try build** ("Update the plan, then build", 2026-12-20). This answers the freeze timing of 2026-12-05,
   which is past. The kind is a try build: one builder a step, its own checks, no QA pass, documentation or CHANGELOG.
9. **A member manages their own agents from their Profile** (Thomas, 2026-12-20: "I am thinking it is actually part of their
   profile"). Decided in intent; the exact placement is the planner's proposal below, **Profile > Agents**, for Thomas to
   confirm. Owners and the admin see every agent in Manage > Agents (decision 25). Reason: agents could be managed only from a
   page a member can't open, so a member could connect an app but never see, renew or end it.
   Note (2026-12-29): the page is Profile > Connections, [plan-connect-ai](plan-connect-ai.md) decision 1.

## Small choices at the planner's lean

Taken under the rule for small choices, written down, and Thomas can change any of them.

10. **The placement: Profile > Agents (proposal, for Thomas to confirm).** A page in Profile's nav after Account, Sign-in, Look,
    Pictures and the spaces' page, shown only on a person's own Profile (hidden when an owner opens another person's Profile:
    they use Manage > Users), and only while the environment's **Agents** switch and `AGENT_TOKENS` are on. Not proposed: a
    section inside Account (too long a page), a page of its own outside Profile (one more place to find).
11. **Several agents a person, one for each connection, at most five** (`AGENTS_PER_PERSON`, default 5). A Claude in the app and
    Claude Code on a laptop are two agents, as one way in per agent already says.
12. **Reach starts empty and follows the person.** The person ticks spaces they are members of. Leaving a space, being taken
    off it, or the space closing for set-up ends the agent's reach there at once. Never the Lobby.
13. **A space's refusal is one switch, `agentsOff`, default allowed,** set by whoever may set the space up. It stops every ordinary
    agent there, an owner's too, at once; the memberships stay, so turning it back restores them.
14. **A member's connection lasts at most 90 days; "a year" and "never" stay for owners and the admin.** Members choose 30, 60
    or 90 days.
15. **What owners and the admin do to another person's agent.** They see it, turn it off and on (Off also stops that person making new agents, decision 22),
    delete it (no Revoke button, decision 27), read its log and set its limits ([plan-agent-limits](plan-agent-limits.md)). They never make a token for it, so
    they never hold another person's token, and they never make an agent in another person's name (decision 7, "for
    themselves"). A member cannot change their own agent's limits.
16. **The person's role changing, or the person going, is followed at once.** Rights are worked out when asked, so a role change
    narrows or widens the agent at its next call. A deleted person's agents and their tokens and connections are deleted. A person
    who becomes a guest loses theirs.
17. **The agreement gate follows the person.** An ordinary agent is refused while its person has not agreed to the current terms
    and NDA (plan-agent-access's recorded "smaller fix", with `onBehalfOf` for `madeBy`). The set-up agent is as today.
18. **The set-up agent is not changed.** Still made by an owner or the admin, belonging to nobody (its credentials end with their maker, decision 23), its own row in Manage > Agents,
    "Claude (Thomas's set-up agent)" (decision 24), never on Profile > Connections. Decisions 6, 7 and 9 are about ordinary agents.
19. **Everyone in a space sees which agents work there** (taken 2026-12-05 so the build was not held up). A person whose agent
    works in the space carries a small mark in the space's People list ("Claude works here for Thomas"), not in the
    environment-wide lists. Reason: it answers an outside AI reading chat unseen, and it is what "show which users have an
    attached agent" reads as.
20. **How the number and the name work.** The number is part of the typed name, stored: when a person makes or renames an agent
    to a name one of their own agents already has, the server stores the next free number ("Claude 2", "Claude 3"). Two
    people's agents may share a typed name, since the owner part tells them apart. The owner part is always "<name>'s", even
    for a name ending in s ("James's agent"). The typed name keeps today's rules (40 characters, not ending in an agent or
    guest mark), and a person's own name may not end in "(<anyone>'s agent)".
21. **Chat keeps its typed name as posted, and draws the owner part live.** A message keeps `who` as posted, as a person's
    messages do today; the owner part comes from the agent's `onBehalfOf` when the message is read, so a person's rename shows
    on all their agent's messages, and an agent's own rename does not change old ones.

Thomas, 2026-12-31, answering two questions by clickable options; each took the planner's lean.

22. **An owner's Off on a person's agents also stops that person making or connecting new agents.** While an owner or the admin
    has turned a person's agents off, that person can't make an agent, mint a token or connect an app until an owner or the
    admin turns them on again. Reason: otherwise Off is undone by connecting a new agent. Not chosen: Off stops only the agents
    that exist.
23. **Set-up agents end with their maker's sign-in.** Each set-up token and each set-up connection records the person who made
    it, on the token or connection itself, in one new stored key, `madeBy`. When that person's password or personal link changes,
    they are changed from owner to member, or they are removed, the set-up tokens and connections they made end. The set-up agent itself stays and belongs to nobody
    (decision 18 stands); any owner connects it again. Changing an owner to a member ends them too (Thomas, 2026-12-31).
    Reason: a credential should not outlive the sign-in that made it. Not chosen: leaving the set-up credentials alive when
    their maker's sign-in changes.

    A held person (an owner turned off one of their agents, decision 22) cannot renew tokens until an owner or the admin
    lifts it (Thomas, 2026-12-31). A token that runs out while the person is held stays out until the lift.

Thomas, 2026-12-31, on where agents are listed and how one is added (issues #2234, #2109 and #2112).

24. **Set-up agents sit under Agents and carry their maker's name** (#2234). In a space's Configuration > People a set-up agent
    is in the **Agents** group, not among the people. It reads as its typed name, then its maker's: "Claude (Thomas's set-up
    agent)". Old ones are deleted and added again; no migration.
25. **All agents live in Manage > Agents** (#2109): the switches, the list of every agent with its owner, **Add agent** and each
    agent's page. Users lists only people. Thomas: "I thought we decided to move agents OUT of users and into agents in the manage
    area". This replaces decision 9's earlier line that Manage > Users lists every agent.
26. **One flow adds an agent, and members get the same one** (#2112). **Add agent**, then a selector, then only what that choice
    needs, with no activity or "what it can do" clutter before the agent exists. The agent is created only when the person makes
    the token or completes the address flow (**Allow**), never on first use; first use marks it **Active**. For the address flow
    the name and the rest are set on the approval page; for the other ways they show under the selector, as they apply. Once the
    agent exists the adding steps are gone, and no control offers a token lifetime that would cancel the token by accident. An
    expired or lost way in offers **Reconnect** where possible; where not, the page says it is disconnected and must be deleted in
    Chameleon and in the app.
27. **Answers on the screens.** No **Revoke** or End connection button: **Reconnect**, **Turn off** and **Delete** cover it. The
    approval page keeps both lines: what the agent can do, and that the app chose its own name. Ticking a space is not required.
    The second kind reads **Sets up spaces** (the space word is the template's).

## The contract

### The account (server)

- `onBehalfOf`: the key of a person, on an ordinary agent's record. "The person" means the account it points at. A person is
  a member, moderator, owner or the admin's stand-in (the "Host admin" row in the Users list); never a guest or an agent.
  `sanitizeUser` refuses an ordinary agent without a valid `onBehalfOf`, and an `onBehalfOf` on anything that is not an ordinary
  agent. A set-up agent has none. Existing agents in test data are reset (no migration).
- `publicUser` carries `onBehalfOf: { key, name }` for an agent to an owner, the admin and the agent's own person. A person's
  record carries `agents: [{ key, name, off, connected }]` to the same readers, so the Users list can draw the mark, and
  `GET /api/me` carries the signed-in person's own `agents` for Profile > Agents.
- Deleting a person deletes their agents, the tokens and their sign-in connections
  ([architecture-agent-access](../architecture/architecture-agent-access.md), "Deleting"). Making a guest of a person does the
  same.
- Off on a person's agents (decision 22): while it is set, `POST /api/users { agent: true }`, `POST /api/users/:key/token` and
  `approveConnection` for that person, and renewing any of their tokens, are refused 403 "Your agents are off. Ask an owner to turn them on." Turning them on lifts
  it. It is a stored mark on the person, set and lifted only by an owner or the admin.
- `madeBy` (decision 23): the key of the person who made a set-up token or connection, stored on the token or connection record
  (`server/tokens.js`, `server/oauth.js`). A password change, a personal-link change, changing an owner to a member or removing a person ends every set-up token
  and connection whose `madeBy` is that person, in the same step that ends their own sessions. The set-up agent's record is not
  touched and has no maker; any owner or the admin connects it again.
- `AGENTS_PER_PERSON` (default 5) bounds how many ordinary agents one person has. Making one more is refused 409 "You have
  connected as many agents as you can. Delete one first."

### The name (server and pages)

- **Rule.** An ordinary agent reads `<typed name> (<person's name>'s agent)`: "Claude (Thomas's agent)", "Claude 2 (Thomas's
  agent)". A set-up agent reads `<typed name> (<maker's name>'s set-up agent)` (decision 24), from the maker's display name now, or
  `<typed name> (set-up agent)` when the maker is gone or was never kept. The person's name is their display name now.
- **Server.** One helper (`agentMark` grows into it, taking the agent and reading `onBehalfOf`), used everywhere the server
  writes an agent's name in words: the members list, an ask's words, `madeBy`, the activity names, the change records (where
  `agentShownName` and the inline joins move onto it), the bell line, and `GET /api/agent/me`.
- **Storing.** `store.addAgent` and the rename on `PATCH /api/users/:key` store only the typed name, cleaned, with the number
  added if the person already has an agent of that name (choice 20). A typed name ending in an agent mark is refused, as today.
  `checkDisplayName` also refuses a person's name ending in "(<anything>'s agent)".
- **Pages.** One helper, `agentName` in `public/agent-page.js`, given the agent with its `onBehalfOf`, draws the label. Every
  page that names an agent uses it: Manage > Agents and the agent's page, Profile > Connections, the Connect screen, Configuration's agent
  section, the review list and its Waiting-for-you and delete-ask cards (`public/agent-review.js`), the log lines
  (`public/admin.js`), and the bell. Chat's message carries `agent: true` and `onBehalfOf: { key, name }` from the server at
  read; its chip reads "Thomas's agent" instead of "agent", after the typed name (choice 21). The Roles grid's column word stays
  **Agent**.

### Who may do what to an agent (server)

One helper, `mayManageAgent(user, agent, what)`: true for the agent's own person, and for an owner or the admin except where
`what` is making a token (choice 15). It replaces `requireOwner` on these existing routes and adds no route; a member acts only
on their own agents and gets 404 for anyone else's, so the route does not say it exists:

- `POST /api/users { agent: true }`: makes an ordinary agent with `onBehalfOf` the caller, for any person (decision 7); refused 403
  for a guest or an agent, and 409 at the cap. A set-up agent (`kind: "setup"`) stays owners' and the admin's, with no
  `onBehalfOf`.
- `GET /api/users/:key`, `PATCH /api/users/:key` for an agent (rename, **Turn off**, **Turn on**): the person's own, or any for an
  owner or the admin; limits stay owners' and the admin's.
- `POST /api/users/:key/token`: the person's own agent only; a member's lifetime is at most 90 days, refused 400 "Choose 30, 60
  or 90 days." above it. `GET` and `DELETE /api/users/:key/token` (its state, revoking): the person's own, or any for an owner or
  the admin. No route ever returns a token after it is made, as today.
- `GET /api/users/:key/agent-log`: the person's own agent's log, or any agent's for an owner or the admin.
- `DELETE /api/users/:key` for an agent: the person's own, or any for an owner or the admin.
- `GET /api/users/:key/asks` and its decision route, and the changes and their Undo (decision 4).
- Ticking spaces: `PATCH /api/users/:key/spaces/:spaceId` and `DELETE /api/spaces/:id/members/:key`, opened to the agent's
  person for their own agent, only into a space they are a member of, and to anyone who may set the space up for **Take off**.
  The builder confirms these routes are as named on `main`, and says so if a route has to be added.

### The Connect screen (server and page)

- `mayApprove` becomes: a signed-in person who is not a guest or an agent. A guest sees "Guests can't connect an app to
  <environment>." The "Only an owner can connect" sentence goes. The Agents switch being off still shows its sentence.
- `connectFacts` offers only the signed-in person's own agents to pick from, each with its label, and only the spaces the person
  is a member of and may enter (never the Lobby), each with whether it refuses agents. It offers "a year" and "never" only to an
  owner or the admin.
- **Connect as** lists "A new agent", then the person's own agents drawn "Claude (Thomas's agent)". A new agent is selected
  first, as today.
- **Name** holds only the app's name: it starts filled with the name the app gives itself, else "Claude", and under it a line
  shows the whole label as it will read, "Shows as Claude (Thomas's agent).", updated as the person types. The owner part is
  not in the box and can't be typed over.
- **Works in** shows a space that refuses agents with its tick off and disabled and the line "Agents are off in <space>."
- `approveConnection` makes the agent with `onBehalfOf` the person signed in, or picks one of theirs (404 for another person's),
  adds it only to spaces the person is a member of (403 otherwise), applies the cap and the lifetime rule, and records
  `allowedBy` as today.

### Profile > Connections and Manage > Agents (pages)

One shared piece each, no second copy, mounted by both pages: **Add agent** (`public/agent-add.js`) and the agent's page
(`mountAgentPage`, `public/agent-page.js`). The page passes who is looking (`viewer: "own"` or `"manager"`), and the piece hides
what that viewer may not do: an owner or the admin looking at another person's agent can't reconnect it or tick its spaces; a
person looking at their own gets no limits. The server refuses the same things, so the page hiding a button is never the only
guard. Built in #2223 and #2240; read from the code, checked by tools as those pull requests report.

A person sees:

- **The list.** Their own agents by label (Manage > Agents: every agent, with its owner), each with its state (**Active**,
  **Not used yet**, **Off** or **Disconnected**, and "Token ends in N days" or "Sign-in ends in N days" while that is near),
  opening that agent's page in place. **Add agent** under the cap. A set-up agent is added in Manage > Agents only.
- **Add agent** (decision 26). "What are you connecting?": **An app that signs in (Claude app)**, **Claude Code**, **Codex or
  another app with a form**, **A script or other tool**.
  - An app that signs in: the address and short steps only. "Nothing is added until you press Allow." Name, kind, spaces and
    lifetime are set on the approval page.
  - Any other: **Name** (with the "Shows as" line), **What it does** (**Works in spaces** or **Sets up spaces**, only where a
    set-up agent may be made), "How long should it work?" (30 days first; a year and never for owners and the admin), and **Make
    token**. "Nothing is added until you press Make token." `POST /api/users` with `expires` makes the agent and its token
    together, or neither.
  - The token window shows the token once, the steps of the chosen way only, the spaces to tick (not required) and whether it
    has been used yet.
- **An agent's page:** the name, the **Connection** panel (how it gets in, last use, how long it lasts, the warning before it
  ends, **Reconnect**), the spaces it works in, **Waiting for you**, **What it changed** with Undo, the limits (owners and the
  admin), **What it did**, **Turn off** and **Delete**. No Revoke (decision 27). **Delete** says to remove it from the app too.
- **Reconnect:** for a token, a warning and then a new token; for an app that signs in, how to connect again from inside the
  app, choosing this agent under **Connect as**.
- A space that refuses agents: in the ticks, an already ticked space keeps its tick with "Off here for now: <space> doesn't let
  agents work in it." and an unticked one can't be ticked, with "Agents are off in <space>." The agent's membership stays, so it
  works again when the space turns agents back on. When every ticked space refuses, the agent's line on the list says "Can't
  work anywhere now."
- Agents off for the environment: the page is not in the nav (choice 10).

Manage > Agents (owners and the admin, decision 25) lists every agent, opening the same piece as a manager, who may see, turn
off and on, delete, read the log and set limits, but not make a token for another person's agent.

### Reach and rights (server)

- `agentWorksIn` also requires: the agent's person may enter the space, and the space does not have `agentsOff`. It is asked every
  time, so leaving a space ends the reach with no sweep.
- `PATCH /api/spaces/:id` takes `agentsOff` (anyone who may set the space up); refused for the Lobby.
- Rights: for each row the Agent column ticks, the agent has it in a space only if its person has it in that space (the person's
  role there, moderators' ticks included). Rows only an agent column has (Send chat messages, Ask to delete, the delete rows of
  plan-agent-delete-and-roles) follow the person's matching right: the chat right, and the module's delete right. The never list
  is unchanged.
- `GET /api/agent/me` adds `onBehalfOf: { key, name }`; the MCP server's text and the `me` tool say "You act for <name>" in place of
  "an account a person made for you". In a space that refuses agents, a call is refused 403 "Agents are off in this <space>."

### Asks and the review list (server and pages)

- An agent's delete ask is approvable by its person as well as by owners, the admin and the space's moderators, for an object
  the approver could delete themselves. The person gets one bell line for it, as each approver does today, opening Profile >
  Agents; the first decision settles it. The person sees and Undoes their own agent's changes under the same per-change rule.
- The shared review list shows a member only their own agents' asks and changes; owners, the admin and moderators see all of a
  space's, as now.

### Elsewhere (pages)

- **Users list** (Manage): people only (decision 25). No agent has a row or a chip there.
- **A space's Configuration > People:** the members list lists no agents. The **Agents** group lists those working there by
  label, set-up agents among them (decision 24), with **Take off** for anyone who may set the space up, and the switch **Let agents work here** (`agentsOff`).
- **The space's People list:** the mark of choice 19.
- **Roles grid:** the sentence under the grid gains "An agent also can't do what the person it belongs to can't."

## What it touches

- [plan-agent-limits](plan-agent-limits.md) and [plan-agent-delete-and-roles](plan-agent-delete-and-roles.md): on `main` as code
  (read as code only). This plan builds on them as they are: the limits stay owners' and the admin's, and the delete rows are
  capped by the person like every other row.
- [plan-mcp-oauth](plan-mcp-oauth.md): the Connect screen's states change as above. Its decision 5 (one way in per agent) stands.
- [plan-admin-agent](plan-admin-agent.md): not changed.
- The token card's warning before a token ends: being built now on the Users page by another builder, inside the shared agent
  page. Step 5 starts after it merges, so Profile reuses it.
- The Names section of `CLAUDE.md` (Agent: shows as "Claude (agent)"): becomes "Claude (Thomas's agent)", the app's name and its
  person's. A process file, so Thomas or the project manager changes it when this lands; this plan does not edit it.

## Left to build, in order

Each step is core and a try build. Sizes are S (an hour or two), M (a day), L (more than a day).

All six are built (see Status). They are kept as written; where one says Manage > Users lists agents or carries chips, or
Profile > Agents, decisions 25 to 27 and the contract above hold.

1. **The account, the name and who may connect (server-development, larger model; security; L).** The hold of decision 22 on the
   person, and `madeBy` with the endings of decision 23. `onBehalfOf` in
   `sanitizeUser` and `addAgent`, the cascades on delete and on becoming a guest, `AGENTS_PER_PERSON`, `mayManageAgent` on the
   routes above (a member acts on their own agents only; a manager never makes another person's token), the 90-day rule, the name
   rule (the one server helper, the number, the person-name refusal), `mayApprove`, `connectFacts` and `approveConnection` for any
   person, and `publicUser` and `GET /api/me` carrying the fields. Checks: a new `tools/check-agent-owners.mjs`;
   `check-agent-tokens`, `check-oauth`, `check-agent-pages` and `check-environment-export` updated where they make agents.
2. **Reach and rights (server-development, larger model; security; L; after step 1).** `agentsOff`, `agentWorksIn`, the
   intersection, the person's approval of asks and Undo, the review list's reach, `me` and the MCP text, the agreement gate, and
   Chat's `onBehalfOf` on read. Checks: `check-agent-owners` extended; `check-agent-review`, `check-agent-delete-asks`,
   `check-agent-chat`, `check-agent-comments`, `check-mcp` and `check-agent-asker` updated.
3. **The Connect screen (experience-design; M; after step 1).** Own agents in **Connect as**, the Name box with its "Shows as"
   line, the guest sentence, the spaces (with refusing ones disabled) and lifetimes the server offers. Checks:
   `check-oauth-page`.
4. **The labels (experience-design; M; after step 2).** `agentName` extended once; Chat's chip, Set up, the review list and its
   cards, the log lines and the bell move onto it. Checks: a new `tools/check-agent-owners-pages.mjs`, `check-agent-chat-page`.
5. **Profile > Agents (experience-design, with server-development for anything step 1 left in "a member may act on their own
   agents only"; L; after steps 1 and 4 and the token-warning work).** The `agents` entry in Profile's nav, the shared agent page
   taking `viewer`, the list, the token card, the ticks with a refusing space's lines, Waiting for you, and the bell line opening
   it. Checks: `check-agent-owners-pages` extended, `check-agent-pages`, `check-nav`.
6. **Users and Set up (experience-design; M; after step 5).** The chips on a person's row opening the same piece as a manager,
   Set up's section and switch, the members list change, the People list mark, the Roles sentence, and the connect guide's step
   that sends people to the Set up members list (`public/agent-page.js`), which no longer applies. Checks:
   `check-agent-owners-pages` extended.

## Verify

Not checkable here: a real Claude, ChatGPT or Codex connecting, and the Connect screen opened by an app, which need a public
server (see plan-mcp-oauth, Verify). This plan needs no LiveKit call. The rest is checked by tools:

- A member makes an agent, a token and a connection for themselves, and gets 404 on another person's agent on every route
  above; a guest and an agent are refused.
- An owner or the admin turns off, revokes, deletes and reads the log of another person's agent, and gets 403 making a token
  for it.
- The label: "Claude (Thomas's agent)" from the server's helper and the pages' helper; a second "Claude" of one person is stored
  "Claude 2"; two people's "Claude" both stand; renaming the person changes the label with nothing else changed; a person's name
  ending in "(Ana's agent)" is refused; a set-up agent reads "Claude (Thomas's set-up agent)".
- Profile > Connections is in the nav on a person's own Profile while agents are on, and not when an owner opens another person's;
  Manage > Agents and Profile mount the same piece (a page check that no second copy of the agent page exists).
- An agent never exceeds its person: a member's agent is refused a write a member without that right is refused; a moderator's
  agent has the moderator's ticks only in the space they moderate; an owner's agent has the Agent column and no more.
- A person leaves a space: the agent's next call there is refused. A person deleted or made a guest: the agent and its token are
  gone, and a call with the old token is 401.
- `agentsOff` stops every ordinary agent in the space, an owner's too, the page shows its lines, and turning it back restores
  the memberships.
- Off on a person's agents: their existing agents are refused, and so are a new agent, a new token and a new connection (403),
  until an owner or the admin turns them on; a member can't lift it.
- A set-up token and a set-up connection each carry `madeBy`; their maker changing password or personal link, or being removed,
  ends them, and the set-up agent stays and can be connected again by an owner. Another person's set-up credentials are not ended.
- The cap; a member's lifetime refused above 90 days; a member cannot change limits or approve an ask for an object they cannot
  delete.
- The Lobby is never an agent's space, and Configuration lists no agent as a member.
- `tools/route-table.json` unchanged (no new route), `check-names`, and `npm run check:docs` for this plan.

## Risks, worst first

1. **A member's agent doing more than the member.** Bounded by working out the intersection each time, never storing it, and the
   never list. In a try build no independent security read happens; Thomas may call one before the release.
2. **A member reaching another person's agent.** Every agent route takes `mayManageAgent`; the page hiding a button is never the
   guard. Step 1's check covers each route.
3. **An outside AI reading a space's chat unseen.** Bounded by decision 3: the space can refuse, and shows who works in it.
   Private messages are never read by an agent.
4. **Prompt injection through chat steering a person's agent.** The same bound as today (the gate, the Agent column, the cap on
   writes, Undo), and a delete still waits for a person's yes; the person approving their own agent's ask is the one new way
   through, so the ask names the object and the reason as the agent's words.
5. **A token shared or left behind.** The person reconnects or deletes the agent; an owner or the admin can turn it off or delete it; a member's
   lifetime is at most 90 days, with the warning before it ends.
6. **A person's Off undone by a new agent, or a set-up credential outliving its maker.** Bounded by decisions 22 and 23; step 1's
   check covers each route that makes a token or a connection.
7. **Many more agents.** Every member may now connect; the cap and each agent's own limits bound the load.

## What is not decided

1. **The placement, Profile > Agents** (choice 10): settled by Thomas, 2026-12-29, in [plan-connect-ai](plan-connect-ai.md)
   decision 1. It is one page, Profile > Connections, which also holds the person's own agents. Nothing waits for it.
2. **Whether ChatGPT and Codex agents need anything Claude's do not.** Not as far as the plans show; Thomas's live trial of
   plan-mcp-oauth decides. Does not block the build.
3. **Whether everyone in a space should see which agents work there** (choice 19) is a lean, not Thomas's decision. Does not block
   the build; it is step 6's People mark and can be dropped there.
