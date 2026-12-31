# Connect Your AI Plan

**Audience:** Thomas decides where a person connects their AI app (Claude, ChatGPT, Codex), what they see when they join, and
what a row does. experience-design builds the Connections page, the line on Home and the approval page's changes;
server-development builds the few fields they read.

**Status:** approved by Thomas, 2026-12-29, and not built. The build kind is not named. It depends on
[plan-agent-owners](plan-agent-owners.md) steps 1 to 3 (members may connect, the cap, a space's refusal). The idea is Thomas's,
2026-12-29, relayed by the project manager: make it easier for people, when they join an environment or the site, to connect
their AI app, the way a phone app he uses does it. That app's profile page has a **Connections** screen with a short sample of
what the AI can then answer, headed **Example**, and one row for each AI app (ChatGPT, Claude) that you tap to connect. The
planner had that description only, not the picture. Thomas answered the six questions on 2026-12-29 by clickable options, taking
the planner's lean on each; they are the Decisions below.

**2026-12-31:** adding and reconnecting an agent is one flow, the same for members and for Manage > Agents
([plan-agent-owners](plan-agent-owners.md) decisions 25 to 27, built in #2240). Where this plan differs from those decisions,
they hold; decision 5 below is changed.

**Why a plan of its own.** [plan-mcp-oauth](plan-mcp-oauth.md) is the approved contract for how an app signs in, and its server
and page are built. [plan-agent-owners](plan-agent-owners.md) decides who an agent belongs to. This plan is what a person sees
before and around both, and changes neither's decisions.

## Decisions

Thomas, 2026-12-29, chosen from clickable options, the planner's lean each time. The Options section below keeps the
alternatives he did not choose.

1. **One page, Profile > Connections, which also holds the person's own agents.** This also settles the placement of
   Profile > Agents in plan-agent-owners (decision 9, choice 10): that page is this one. Reason: one place to connect and to
   manage.
2. **One line on Home, once, only when connecting would work.** It shows when agents are on, the person is in a space and they
   have no agent, and never comes back once closed. Reason: new people hear of it without being asked before they have seen
   the place.
3. **Rows: Claude, ChatGPT, Codex and Another app.** Each does the most its app allows.
4. **A written example, marked "Example", with nothing real read.** The same for everyone, so it says nothing false about a
   person's own spaces.
5. **A person's only space ticked for them on the approval page.** Ticking a space is not required (Thomas, 2026-12-31; this
   replaces "at least one needed"). The pre-tick changes "Reach starts empty" (plan-agent-owners, choice 12) for that one case.
6. **When agents are off, only owners see the page,** with one sentence and a link to the switch. Members see nothing. The switch
   stays a deliberate act in Manage (plan-mcp-oauth, decision 8).

## The problem

A person who joins is never told they can use their own AI here. If they hear of it, they can't do it themselves: only an owner
can connect an app, on a page a member can't open. An owner who does it must know to look in Manage > Users, make an agent,
pick a kind of app from a menu, copy an address, find the right form in the app and paste it.

## What it is today

Read as code on `main` at `8d4585cb` (2026-12-29), unless said otherwise.

| Piece | State |
|---|---|
| The sign-in server, plan-mcp-oauth step 1 (`server/oauth.js`) | Built (pull request #1009) |
| The approval page and the agent page's connection line, step 2 (`/connect-app`) | Built (pull request #1011) |
| The live trial with real apps, step 3 | No result is written down |
| The user guide, step 4 | Not done. [Connecting Claude](../userguides/userguide-connecting-claude.md) still says there is no sign-in and to paste a token |
| Client ID metadata documents, step 5 | Not built, planned for later |
| An agent belongs to its person, a member may connect, Profile > Agents ([plan-agent-owners](plan-agent-owners.md)) | Decided, not built: no code has `onBehalfOf` or `agentsOff` |

- **What a new member sees.** They open an invite or sign up (`public/register.js`), choose a name and a password, and land on
  Home. The owner's welcome note shows once, if there is one. Nothing mentions an AI app. Someone who signed up without an
  invite is in no space yet.
- **What happens if a member tries.** From their app they reach the approval page, which says only an owner can connect an app
  (`mayApprove` in `server/index.js`).
- **Profile** (`public/profile.js`) has Account, Sign-in, Look, Pictures, the spaces and the modules' settings. Nothing about agents.
- **The guide for owners** (`connectGuide`, `public/agent-page.js`) has "An app that signs in (easiest)": copy the address, paste it
  in the app, allow it. It does not name Claude or ChatGPT, and does not open them.
- **What must be on.** `AGENT_TOKENS` on the server, then the owner's **Agents** switch. Both are off until someone turns them on.

## What each app allows

Read in the makers' public help pages on 2026-12-29. Not tried against Chameleon.

| App | The shortest way in | Limits |
|---|---|---|
| Claude | A link opens Claude's own **Add custom connector** form with the name and address filled in. The person checks it, adds it, presses **Connect**, and allows it on our page | A free Claude account holds one custom connector. On a Team or Enterprise plan, an owner there adds it first |
| ChatGPT | No link that fills in the form was found. The person opens ChatGPT's **Plugins** page, chooses **Add custom MCP server** and pastes our address | Web only, not the phone app. The help page names Business and Enterprise/Edu; it does not say whether personal plans can |
| Codex | Settings, **MCP servers**, **Add server**, paste the address, then **Authenticate**. Or two commands in a terminal | It is on the person's computer, so it is not a phone path |

- **We can't match the phone app's one tap.** An app listed in Claude's or ChatGPT's own directory can offer a shorter path. A
  self-hosted server has its own address and is not listed. The best we can do is about four presses for Claude and one paste
  for ChatGPT.
- **The server must be on the internet**, on port 443, for Claude and ChatGPT. A server at home on a private address can't be
  reached by them. Codex on the same network can reach it.
- **One connection is for one environment.** A person in three environments connects three times, since accounts, agents and
  sign-in are separate in each.

## The idea in one paragraph

Profile gets a **Connections** page: a short example, then a row for each AI app. A row opens the app at the right place, or shows
the one thing to paste. The app sends the person to the approval page that exists today, they tick their spaces and choose
**Allow**, and the row turns to "Connected". Someone new sees one line about it on Home, once, when it would work for them.

## Options

These are the options as put to Thomas. His choices are the Decisions above; each "(lean)" was the one he took.

### 1. Where it lives

- **A. One page, Profile > Connections (lean).** It is the page plan-agent-owners calls Profile > Agents, with the app rows on top
  and the person's own agents under them. That plan's placement still waits for Thomas's yes, so this settles both. Cost: small,
  on top of that plan's step 5.
- **B. Two pages, Connections and Agents.** Connect in one, manage in the other. Two places for one thing.
- **C. Keep it in Manage > Users.** Nothing to build there, but members never see it.

### 2. What a person sees when they join

- **A. One line on Home, once (lean).** "Use Claude or ChatGPT with your spaces." with **Connect** and a close. It shows only when it
  would work: agents are on, the person is in a space, and they have no agent. It never comes back once closed. It sits in Home's
  start slot, which [plan-today](plan-today.md) keeps for first-run help.
- **B. A step right after sign-up.** Seen by everyone, but it asks before the person has seen the place, and someone in no space
  has nothing to connect to.
- **C. Nothing on joining.** Connections is only on Profile. Free, and most people won't find it.

An owner can also link to the page from their welcome note in any of these, with no build.

### 3. What a row does

- **A. A row for each app, each doing the most that app allows (lean).** Claude opens its filled-in form. ChatGPT and Codex open a
  short panel: the address with **Copy**, a link to the app's page where there is one, and three or four steps. **Another app** opens
  today's guide.
- **B. One address and one set of steps for every app.** Less to keep right when an app changes its pages, but no easier than today.
- **C. Get listed in the apps' directories.** Claude's directory takes a listing where each person types their own address, after a
  review and with its Verified label. It is worth a look after release. It does not replace A.

### 4. What the example shows

- **A. A written example, marked "Example" (lean).** One question and one answer in the environment's own words, the same for
  everyone: "What is still to do for the Lisbon trip?" and a two-line answer. It says nothing false about the person's own spaces.
- **B. A real answer from the person's own spaces.** More striking, but it needs a new read, and is empty for someone new.
- **C. No example.** The page is then a list of brand names with no reason to press one.

The example only asks a question. Whether an agent may add or change things is the owner's choice in the Agent column, so an
example that adds something could promise what is refused.

### 5. The spaces on the approval page

Today every space starts unticked and **Allow** works with none, which leaves a connected app that can see nothing.

- **A. Ask for at least one space, and tick it already when the person has only one (lean).** A person still sees and chooses what the
  app reads. This changes "Reach starts empty" (plan-agent-owners, choice 12, a planner's lean) for that one case.
- **B. Tick all their spaces.** Fewest presses, but an outside AI reads every chat unless the person notices.
- **C. As today.** Safe, and the likeliest cause of "it doesn't work".

### 6. When agents are off

- **A. Members see nothing; an owner sees the page with one sentence and a link to the switch (lean).** "Agents are off for
  <environment>. Turn them on in Manage, Users." The switch stays a deliberate act in Manage (plan-mcp-oauth, decision 8).
- **B. Members see the page with "Ask an owner to turn this on."** Owners hear of the wish, but the page offers nothing.

If `AGENT_TOKENS` is off on the server, nobody sees the page.

## What a person must already have

1. The server has `AGENT_TOKENS` on, and the owner has turned **Agents** on.
2. They are a member, moderator or owner, not a guest (plan-agent-owners, decision 7).
3. They are in at least one space that allows agents.
4. They have fewer than five agents (plan-agent-owners, choice 11).
5. They have an account with the AI app, on a plan that allows a custom connector.
6. For Claude and ChatGPT, the server is on the internet.

What the agent may then do is not changed: the Agent column, and never more than its person.

## The contract

### Server (server-development)

- `GET /api/me` says whether the page is shown: `agentsOn` (both switches on) beside the `agents` list plan-agent-owners adds. Each
  connected agent there also carries `returnsTo` (the host the app goes back to), `lastUsedAt` and `expiresAt`.
- The Home line's close is kept on the person's account, so it stays closed on their other devices. The builder names the field;
  `welcomeSeen` (`server/store.js`) is the pattern.
- `POST /api/oauth/requests/:id/allow` takes an agent with no space ticked. A set-up agent takes none.
- No new right, token or way in. Who may allow is plan-agent-owners step 1.

### Pages (experience-design)

- **Profile > Connections** (`#connections`), a section of the settings place, on a person's own Profile only:
  - One line: "Let your own AI app read and help in your spaces."
  - **Example**: the question and the answer.
  - Rows: **Claude**, **ChatGPT**, **Codex**, **Another app**. Each has the app's name, one line, and **Connect**, or a state:
    "Connected, 2 hours ago", "Ends in 3 days", "Ended". A connected row opens that agent's page.
  - Under them, the person's own agents, as plan-agent-owners describes.
- **Which row a connection belongs to** is read from the host it goes back to, never from the name the app gives itself. One that
  matches no row shows only in the list of agents. Codex goes back to the person's own computer, so it always shows there.
- **Claude's link** is
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=<environment>&connectorUrl=<origin>/mcp`, both
  values encoded, opened in a new tab. The environment's name tells two environments apart. The row then waits and turns to
  "Connected" by itself, as the agent page's live line does.
- **A server the apps can't reach.** When the page's own address is plain `http`, a local or private one, or on another port, the
  Claude and ChatGPT rows say "Needs a server on the internet." in place of **Connect**. The page can't catch every such case.
- **The apps' links and steps** live in one shared list, used by this page and by the owner's guide, so a change is made once.
- **The approval page:** a single space ticked already; none is required.
- **The Home line** in the start slot, with **Connect** opening `#connections` and a close.
- The Design System pages get the app row and its states in the same pull request.

## Reuse check

Kinds: 1, core has it, use it; 2, extend core once; 3, build it here because only this needs it.

| Piece | What core has | Kind |
|---|---|---|
| Signing in, tokens, the gate, limits, the log | `server/oauth.js`, `server/tokens.js`, `agentGate` | 1 |
| The approval page | `public/connect-app.js` | 2: the space rule |
| Who may connect, the owner on the agent, the cap | plan-agent-owners steps 1 to 3, not built | 1 once built. Nothing is built twice here |
| The page in Profile | the settings place (`public/settings-place.js`) | 1 |
| The agent's own page, its live line and warnings | `mountAgentPage`, `connectedText`, `endingText` (`public/agent-page.js`) | 1, through plan-agent-owners step 5 |
| The steps for each app | `connectGuide` and `ROUTES` (`public/agent-page.js`) | 2: named apps move into one list; the owner's guide uses it too |
| The address with **Copy** | `copyBlock`, private to `public/agent-page.js` | 2: export it; no second copy |
| Rows and states | `.sdk-row`, `.sdk-status` | 1 |
| The line on Home | the start slot (`#today-start`), `.sdk-banner` with its action and close | 1 |
| The words for a space, an owner | `word()` | 1 |
| The written example | nothing | 3: one short block on this page |

No module is touched, so every step is core.

## Left to build, in order

1. **Try sign-in with the real apps (Thomas, no build).** plan-mcp-oauth step 3: Claude by the link above, ChatGPT, Codex, against a
   public server, as an owner. It works on today's code, and what it shows may change the rows.
2. **Members may connect their own** (plan-agent-owners steps 1 to 3). Nothing here helps a member before this. That plan's step 2
   holds the cap on rights and a space's refusal, so it comes before members are invited to connect.
3. **The fields and the space rule (server-development, S).** `agentsOn`, the facts on `agents`, the Home line's close and the
   approval page's tick.
4. **Profile > Connections (experience-design, M).** Built as part of plan-agent-owners step 5 (its step 4 first), with the example,
   the rows and the shared list.
5. **The line on Home (experience-design, S).** After step 4, so that it leads somewhere that works.
6. **The user guide (content-manager), if the build kind has documentation.** Sign-in first, the pasted token second.

## Verify

- **Checked by a tool:** the page shown and hidden by switch, role and whose Profile it is; Claude's link with a name and address
  that need encoding; the row matched by host; a made-up app name that says "Claude" but goes elsewhere is not shown as Claude; an
  allow with no space; the Home line's conditions, and that it stays closed; wide and phone. `check-oauth`, `check-oauth-page` and
  `check-agent-pages` are updated.
- **Only against a public server, by a person:** each app's own form, the link, whether a phone opens Claude's app or its website,
  and which plans are allowed.
- No step needs a LiveKit call.

## Risks

1. **The apps change their pages.** The steps go out of date without a check failing. One list keeps the fix small.
2. **More outside AI reading chat.** The person ticks the spaces, a space can refuse, and members see which agents work there
   (plan-agent-owners, decision 3 and choice 19). This is why step 2 comes first.
3. **A person's AI plan doesn't allow it.** The row says so before they start, where the maker's help page does.

## Open questions

None. The six questions are decided above. What is still unknown is how each app behaves against a public server (step 1 of
the build), which may change the rows and does not block the server work.
