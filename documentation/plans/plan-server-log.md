# Server Log Plan

**Audience:** Thomas, who decides; server-development (the store, the lines, the read routes and the checks);
experience-design (the console's **Log** section and the owner's **Log** tab in Manage); content-manager (the documents
once each step lands).

**Status:** built, steps 1 to 7, and merged on `main` (2026-11-29). Thomas, while linking his Profile to GitHub on his
own server and landing on a page the browser blocked, so nobody could see what happened: "what is odd is we do zero
logging in our manage area to see issues". He chose to plan it first, then build, and on 2026-11-29 decided the four
forks (decisions 2 to 5). The small choices are in "Taken on the planner's lean". What was built and how far it was seen
is under "Built", below. On 2026-11-29, after the build, he accepted `report-uri` (decision 6) and decided two changes
that are built: the log is kept across a restore (decision 7) and a GitHub link's step lines are not folded
(decision 8).

## Why

When something goes wrong on a server, the only record is the container's output (`docker logs`), which an owner
cannot reach and the host admin has to go to a terminal for. Nothing in the host console or an owner's Manage shows a
refusal, a failed sign-in, a GitHub link that stopped half way, a pull that failed, or a 500. A person who hits an error
page has nothing to quote that matches a line anywhere.

## What it is today

- **The container's output only.** `server/index.js` has 134 `console.log`, `console.warn` and `console.error` calls
  (about 40 more across `server/*.js`). They cover startup and configuration (`TEMPLATE`, `AGENT_TOKENS`, LiveKit,
  `PRODUCT_SITE_URL`, the secrets key), module installs and updates, the issue pull and write
  (`The issue pull failed`, `The issue write to ... was not accepted`, the pull's timer), module server action faults,
  live stream listeners, library uploads and the last-resort error handler (`console.error(err)` then
  `{ error: 'server error' }`, the `app.use((err, ...))` block near the end of the file). None is kept, none is shown.
- **What leaves no line at all.** `POST /api/login` answers 401 "wrong username or password" and counts the address in
  `limiter`, and writes nothing; the second step, the first-password routes and the host console's sign-in
  (`hostLimiter`) are the same. `sameOriginOnly` refuses another site's write with 403 and writes nothing. Every 429 from
  the address limiters writes nothing.
- **The GitHub link, where Thomas got stuck.** A person's link (plan-github-full-sync, section 4) runs across three
  places: `POST /api/me/github` (409 when there is no working app or the terms are not accepted), GitHub, then
  `GET /api/issues-link/back` (on the product host when there are environments, with no session) and
  `GET /api/me/github/back` in the environment. Each refusal is `issueLinkPage(...)`, a plain page with one sentence
  and **Back**, and nothing is written. A repository link (Connect to GitHub, plan-github-app, section 6) takes the same
  path. If the browser blocks a page on the way, the server never hears of it, and there is no record that the link
  began, so nobody can tell where it stopped.
- **The agent log is the one log that exists** (`server/agent-log.js`, plan-agent-access, "The log"). Per environment,
  `DATA_DIR/agent-log/<agent key>/<YYYY-MM-DD>.jsonl`, one JSON line a call, only named short fields, each cleaned as it
  is written; the route is the gate's pattern or a fixed shape built from the app's own route words (`refusedRoute`,
  `routeTrie`), never a path or a query. Day files older than 30 days are deleted whole; a read takes at most a file's
  last 8 MB; repeats (a 429, a 401) leave one line a minute (`note`). `GET /api/users/:key/agent-log?before=` gives an
  owner the last 100, newest first; `public/agent-page.js` draws them as a list with **More**. It is in the host's
  backup only, never in an owner's copy (`server/environment-export.js`).
- **The pages.** The host console is `public/host.html` and `public/host.js` (architecture-environments, "The
  console"): five sections (Environments, Templates, Modules, Plans, Server). Its Environments list already has a
  search, a status filter, a count, `.sdk-table`, `.sdk-status` chips and a **More** menu through `host.menu.show`. An
  owner's Manage is `public/admin.html`: Environment, Template, Theme, Spaces, Roles, Users, Modules, About.

### Where this meets earlier plans

- **The console reads nothing of an environment** beyond usage counts (architecture-environments, "The console"). A
  host admin reading an environment's log lines goes past that (decision 3), so the console's wording of that rule
  changes with step 2.
- **A person's GitHub link is "in no log line"** (the comment above `githubLinkWhy()` in `server/index.js`, from
  plan-github-full-sync, sections 4 and 7). This plan keeps that as read: a line says that a person's link stopped and
  why, keyed to their account, and never holds their GitHub login or id.
- **Report a problem** (plan-report-a-problem) sends a person's own words to a private repository. It is a separate
  thing; **Copy for support** here copies log lines, not a report.

## Decisions

Thomas, 2026-11-29.

1. **Plan it first, then build.** *Reason:* his choice when he found the manage area had no log.
2. **The browser reports blocked pages itself.** Our pages name `report-uri /api/page-report` in their
   Content-Security-Policy, and the browser posts what it blocked to `POST /api/page-report`, which writes a `page`
   line. So the last build step (step 7) exists. *Reason:* it needs no script and works even when the page never ran.
   It does not cover the browser's own safety pages or extensions. The mechanism was first `report-to` with a
   `Reporting-Endpoints` header; on 2026-11-29 Thomas accepted `report-uri` in its place (decision 6).
3. **The host admin reads every environment's lines, account keys and roles only, never names.** The console's wording
   of its current rule (it reads only usage counts) changes with step 2. *Reason:* the host admin runs the server and
   the request asked for it.
4. **A line's `addr` is a same-all-day tag of the address that cannot be turned back into the address.** One address
   gets the same tag for a day. *Reason:* repeated sign-in failures from one place show, and no address is kept.
5. **Failures, plus the begun and finished steps of the GitHub links; no routine successes.** A successful sign-in
   writes no line. *Reason:* fewer lines and less about people.

Thomas, 2026-11-29, after the build (chosen from offered answers):

6. **`report-uri /api/page-report` on the framing policies, in place of `report-to` and `Reporting-Endpoints`.**
   *Reason:* in headless Chromium 158 `report-to` sent nothing for a framed block, and a policy with both sent it
   through neither (see "Built"). Decision 2 stands: the browser reports, and there is no script on the pages.
7. **An environment's server log is kept across a restore.** The live `server-log/` stays; a backup that carries an
   older log does not overwrite it; the restore's own lines are written into the live log. *Reason:* a restore is
   when the log matters most, and an older copy would erase what led up to it. Decided; built 2026-11-29.
8. **A GitHub link's step lines are not folded.** The begun, back and finished lines of each attempt are all written,
   so an attempt reads start to finish. Failures, refusals and limiter lines still fold (section 5), and a cap for
   one person or one address stops a flood of steps. *Reason:* folded step lines can hide where a repeated attempt
   stopped; each attempt should read start to finish. Decided; built 2026-11-29 (a cap of 20 such lines a minute per person or address).

## The shape, with the leans

### 1. What gets a line

Events, never every request. Each area is a code name; the page shows the word beside it.

| Area | Shown as | Lines |
|---|---|---|
| `github` | GitHub | A link begun, back from GitHub, refused (each `issueLinkPage` reason), finished; for a person's link and a repository link. A pull that failed (GitHub's status, the fixed reason), and the first good pull after a failure. A write GitHub did not accept, a rate limit GitHub set (until when). |
| `signin` | Sign-in | A wrong password or second step (the account's key when the username is one, else none), a first-password link refused, a host console sign-in refused, an address over a sign-in limit. |
| `refused` | Refused | Another site's write (`sameOriginOnly`), a body over its limit (413), an address over any limiter (429). Not ordinary 401s from a session that ran out, and not 404s. |
| `server` | Server | Every 500 from the error handler, and any 502 our code answers after a service failed. |
| `modules` | Modules | A module's server action fault, a write on the server that failed, a hook that threw, a live stream listener that failed, an install or update that failed. |
| `storage` | Storage | A store or module data write that failed, a file that could not be read and was set aside, the agents' log failing to write. |
| `startup` | Start | The configuration warnings and refusals said at start (the `console.warn` and `console.error` lines before `listening on`), and the start line itself with the version. |
| `page` | Page | What the browser reported about one of our own pages it blocked. |

Levels: `error` (something broke), `warn` (refused or degraded, worth a look), `info` (a step of a flow, a start).

### 2. What never gets a line

Tokens of any kind (session, access key, agent, GitHub user and installation tokens, the app's key and JWT), OAuth
codes, `state`, PKCE verifiers, a link's completion secret (`done`), passwords, second-step and recovery codes,
first-password tokens, module secrets, AI keys, cookies and headers, request bodies, query strings, the path asked for
(only the route pattern or `refusedRoute`'s shape), the username someone typed, names, e-mail addresses, GitHub logins
and ids, a message's text, an object's content, a file's name. The `reason` is a fixed sentence from code; the only
free text is `detail`, an error's message passed through one scrubber (below) and cut to 200 characters.

### 3. The record

One JSON line, the same in every log:

`{ at, ref, area, level, env, who, role, method, route, status, reason, detail, space, module, addr, count }`

- `at`: ISO time, each line later than the last (as the agent log does). `ref`: 6 characters from a 32-letter alphabet
  without look-alikes, made for the line; shown to the person on our error pages (section 7).
- `env`: the environment's slug (`''` on a single install, `host` for a host line). `who`: an account key, never a
  name; `role` its role then (`owner`, `member`...), or null.
- `route`: as the agent log writes it (the pattern, or `refusedRoute`). `space` and `module`: safe ids only.
- `addr`: decision 4, a tag of the address that is the same for one address for a day and cannot be turned back into
  it; never the address. `count`: on a note line, how many like it were dropped in that minute's run (section 5).

### 4. Where it lives, and the cap

- `server-log/<YYYY-MM-DD>.jsonl` in the environment's own folder (beside `agent-log/`): `DATA_DIR/server-log/` on a
  single install, `DATA_DIR/environments/<slug>/server-log/` for an environment. On a host with environments, the host's
  own lines (start, configuration, the console's sign-in, the product host's GitHub back address when the link names no
  environment, a 500 outside any environment) go to `DATA_DIR/server-log/`. A back-address line whose link names an
  environment goes to that environment's log, so its owner sees their own link.
- Kept 30 days, each day's file deleted whole, as the agent log. A day's file stops at 2 MB: the first line refused
  writes one `storage` warn "Today's log is full; later lines are dropped." So one log is at most about 60 MB.
- Every line also still goes to the container's output, as now. Files `0600`. In the host's backup only, never in an
  owner's copy, as `agent-log/`.
- One store, `server/server-log.js`, with the day-file reading, the newest-first page and the pruning moved out of
  `server/agent-log.js` into a piece both use, so there is one way to keep a day log.

### 5. Writing it: the scrubber, the repeats, the cost

- `serverLog.write({ area, level, ... })` builds the line from named fields only, as `AgentLog.write` does. `detail`
  goes through `scrub()`: anything shaped like a token (`gh[pousr]_`, `github_pat_`, `Bearer ...`, `eyJ...` with two
  dots, runs of 32 or more hex or base64 characters), a query (`?` and after), `code=`, `state=`, `password`, an e-mail
  address and a URL's userinfo become `[removed]`.
- Repeats: the same area, reason, route and `who` (or `addr`) within a minute write once; the next line after the minute
  carries `count`. The map is bounded (10,000 keys, as `note`). A GitHub link's begun, back and finished lines are
  not folded; a cap for one person or one address stops a flood instead (decision 8, built).
- Cost: lines are written only at the named points, never by a middleware on every response; one `appendFileSync` of
  under 500 bytes for each, as the agent log already does on every agent call. A read takes the newest files' last
  8 MB at most. Nothing runs on an ordinary request.

### 6. Who reads what

- **The host admin**: the host's lines and every environment's (decision 3), on the console.
- **An owner**: their own environment's lines only, in Manage. On a single install, the server's admin and the owners.
- **Moderators, members, guests, agents and set-up agents**: nothing. The read routes refuse them.

### 7. The ref on what a person sees

`issueLinkPage` and the other plain refusal pages end with "Reference: K7Q2MX" (the line's `ref`). A 500's answer
becomes `{ error: 'server error', ref }`, and the page's error line shows it. A person quotes it; the log's search finds
the line.

### 8. A page the browser blocked

The server cannot write a line for a page the browser stopped. Two things cover it. First, the flow's own lines: a
link that has "begun" and no "back from GitHub" stopped between GitHub and our back address, and the page shows that
plainly. Second, the browser's own reports (decision 2).

### 9. The pages

- **Console:** a sixth section, **Log** (`#log`), titled "Server log". Above the list: which log (Host, All, or an
  environment, a native `<select>`), the level as one view switch (**All | Problems | Errors**, the `.tb-tabs` switch;
  Problems is `warn` and `error`), the area (a native `<select>`), a search (ref, reason, route, account key) and a
  count, as the Environments list has. The lines are an `.sdk-table`: time, level (`.sdk-status`), area, what happened,
  who, route and status, ref. **More** loads the next 100. Each row's **More** menu (`host.menu.show`) has **Copy this
  line**. Above the table, **Copy for support** copies the lines shown (at most 500) as plain text, one a line, with a
  first line of the product, version and filter.
- **Manage:** a **Log** tab after About, the same list for the owner's environment, without the log picker. Names:
  the owner's view shows the person's display name, looked up when the page draws it; the console shows the key and role.
- Colours from the theme tokens, the shared pieces above, no new drawn piece unless the table needs one, and then in the
  shared SDK piece.

## The contract

### Server (server-development)

- `server/server-log.js`: `ServerLog(dataDir, { now })` with `write(line)` and `entries({ before, area, level, q })`
  (100, newest first, `{ entries, more }`); the shared day-file piece used by it and `AgentLog`; `scrub()` exported.
  One store per environment (made in `server/environment.js` beside `agentLog`) and one for the host.
- `GET /api/host/server-log?log=host|all|<slug>&area=&level=&q=&before=`: the host admin only (401 signed out, 404 for
  an unknown slug). `all` merges the newest lines across the host and every environment.
- `GET /api/server-log?area=&level=&q=&before=`: owners, and a single install's admin; 403 for anyone else, agents
  included, 401 signed out. `level=problems` means `warn` and `error`. An unknown `area` or `level` is 400.
- Each answer is `Cache-Control: no-store`. Entries carry the fields in section 3; the owner's answer leaves `env` out.
- The lines in section 1, written where each event happens; the `ref` on the refusal pages and the 500 answer.
- `POST /api/page-report` (step 7), the browser's report body (`application/reports+json` and
  `application/csp-report`), at most 8 KB, 30 a minute from one address, 204 always. Only the report's type, the
  directive and our own route shape are kept; the query is dropped, other sites' addresses become their origin.

### Pages (experience-design)

- `public/host.html` and `public/host.js`: the **Log** section as in section 9, at 1280 and 390 wide, the table
  scrolling inside its box on a phone.
- `public/admin.html` and its script: the **Log** tab, the same list drawn by the same code (one module both pages
  import, so a fix lands once).
- The plain refusal pages and the pages' error line show the `ref` when the answer has one.

### Docs (content-manager)

The console paragraph in architecture-environments, a "Server log" section in architecture-overview (the store, the
fields, what never gets in, who reads it), the routes where the host API is described, and a few lines in the host's
and the owner's user guides.

## Built

Steps 1 to 7 are built as the table below says, with the documents in [architecture-overview](../architecture/architecture-overview.md)
("Server log"), [architecture-environments](../architecture/architecture-environments.md) (the console's **Log** section and the
routes), the owner's [Manage](../userguides/userguide-environment-settings.md) ("Log") and the host's
[Getting Started](../userguides/userguide-getting-started.md) ("Find out what went wrong"). Where the build differs from the plan:

- **Decision 2's mechanism became `report-uri`.** The plan named a `Reporting-Endpoints` header and `report-to`. In headless
  Chromium 158 (tried by hand, 2026-11-29) a `frame-ancestors` block sent nothing through `report-to`, and a policy with both
  `report-to` and `report-uri` sent it through neither; `report-uri` alone sent it. So the pages' policies name
  `report-uri /api/page-report`, there is no `Reporting-Endpoints` header, and the route also reads the Reporting API's
  `application/reports+json` body. The route's answers are 204, 400, 413, 415 and 429, not "204 always". Thomas
  accepted this on 2026-11-29 (decision 6).
- **Built (decisions 7 and 8, 2026-11-29):** a restore keeps the live `server-log/` and writes its own lines into
  it; a GitHub link's step lines are written unfolded, under a cap for one person or one address.
- **The level switch has four buttons:** **All**, **Problems**, **Errors** and **Warnings**; the plan named three.
- **What was seen.** Checked by a tool against a throwaway server (and, for the GitHub half, a stand-in for GitHub):
  `tools/check-server-log.mjs` (the scrubber, the caps with a fake clock, repeats, the address tag, every GitHub step and
  refusal, the sign-in lines, the 500's reference, the refused and module lines, the start and storage lines, the page-report
  route, who reads), `tools/check-server-log-page.mjs` (the console's Log section at 1280 and 390, light and dark, headless
  Chromium), `tools/check-server-log-manage.mjs` (Manage's tab, the same) and `tools/check-error-ref.mjs`. Seen by hand:
  one frame block reported through `report-uri` in headless Chromium 158.
- **Not seen:** a real GitHub round trip, and the page Thomas's browser blocked; whether Firefox, Safari or another Chromium
  sends a report for a block (from memory); an `X-Frame-Options` block, which is never reported; the lines for a second-step
  wrong code, the host console's verify refusals and a disk-full 500, read as code only. The limits are in
  [known-issues](../known-issues.md), "Server log: limits that are known".

## Left to build, in order

Built (see "Built" above). Each step shipped alone and was a core change. The `addr` tag is added
from step 3, where the first address is logged.

| Step | What | Who |
|---|---|---|
| 1 | The store and the shared day-file piece, `scrub()`, the read routes, the `github` lines (link begun, back, refused, finished, for both kinds; pull failed and recovered; write not accepted; GitHub's rate limit) and the `ref` on `issueLinkPage`. Until step 2 the lines are read through the route or the file. | server-development |
| 2 | The console's **Log** section, with **Copy for support**. | experience-design |
| 3 | The `signin` lines (environment and console) and the 429 notes of the sign-in limiters. | server-development |
| 4 | The owner's **Log** tab in Manage. | experience-design |
| 5 | The `server` lines and the 500's `ref`, the `refused` lines, the `modules` lines. | server-development |
| 6 | The `startup` and `storage` lines: the start-time warnings and the storage failures written through the log. | server-development |
| 7 | The reporting headers and `POST /api/page-report`. | server-development |

## Verify

- **`tools/check-server-log.mjs`** (new, steps 1, 3, 5, 6, 7), against a throwaway server and the stand-in GitHub that
  `tools/check-github-link.mjs` uses:
  - **Secrets never appear:** run the person's link and the repository link through every refusal and success with
    known values for the code, `state`, `done`, a token and a password, then search every file under `server-log/` and
    every route answer for each value; none may be found. `scrub()` is fed each token shape.
  - **A refusal gets a line:** 409 with no app, a back address with an unknown `state`, a wrong password; each leaves
    one line of the right area and level, and the `ref` on the refusal page is that line's.
  - **The cap:** with a fake clock, a day past 30 is deleted; a day's file stops at 2 MB with one "full" line; repeats
    within a minute leave one line and a `count`.
  - **Who reads:** the host admin reads both routes' data; an owner reads only their environment's (another
    environment's lines never appear); a member, a moderator, a guest and an agent get 403; signed out gets 401.
- `tools/check-agent-tokens.mjs` and the agent log's checks stay green after the shared piece moves (step 1).
- Steps 2 and 4: `tools/check-host-console.mjs` extended with the Log section (filters, search, More, Copy for
  support) at 1280 and 390, a Playwright pass of the Manage tab, and the design checks (`check-no-raw-colours`,
  `check-touch`, `check-narrow`, `check-switches`, `check-conformance`).
- **Not checkable here:** a real GitHub round trip and the page Thomas's browser blocked (it needs his server, his
  domain and GitHub); whether a given browser sends a report for a given block (step 7) is checked by hand in Chrome
  and Firefox on a real host. No step needs a LiveKit call.

## Taken on the planner's lean

Thomas may overturn any of these; none blocks step 1.

- One store for both logs' day files, moved out of `server/agent-log.js`; the agent log's shape and routes do not change.
- Kept 30 days and 2 MB a day, fixed in code as the agent log's 30 days are; no new environment variable.
- The area names and levels in section 1; `role` stored with `who`.
- The filters run on the server, so **More** keeps the filter.
- The console's section is **Log**, titled "Server log"; the owner's tab is **Log**, after About.
- Moderators see nothing.
- Every line still goes to the container's output too.
- Only the `console` calls in the areas above move to the log; the rest (module install notes, template notes) stay
  in the container's output.
- `ref` is shown on refusal pages and 500s only, not on every 4xx answer.

## Open questions

None blocks the build. The four forks are decided (decisions 2 to 5), and decisions 6 to 8 settle what the build
raised.

- Whether an owner should be told, on Manage's front, that the log has new errors (a count beside the tab). Not in
  this plan.
