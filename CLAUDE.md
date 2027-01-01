# Chameleon

Self-hosted voice and video for a tabletop game, with tools beside the call (modules) and every
player as an OBS source. The repository is `coffee-pub-chameleon`; the product is **Chameleon**.
Thomas owns the design, the architecture and what gets built. Claude helps build it; it doesn't
decide those.

## Stack and layout

- Node 22 and Express 5, LiveKit for media. No database, no front-end framework, no build step for
  the pages: plain HTML, CSS and JavaScript served as they are.
- `server/`: the app, the API, module hosting, storage, environments and auth. Data is JSON in `DATA_DIR`.
- `public/`: the pages and their scripts; `public/sdk/` is the SDK modules use (`host.*`).
- `modules/<id>/`: bundled modules (`module.json` + `src/`), versions tracked in
  `tools/module-versions.json`. `node tools/build-module.mjs modules/<id>` builds a zip.
- `tools/check-*.mjs`: the checks. `documentation/`: architecture, api, designsystem, userguides,
  plans, TODO.md, known-issues.md, published to the GitHub wiki.

## Commands

- Testing scope (Thomas, 2026-11-15): run only the checks that cover what you changed and their direct
  neighbours (`npm run check:module -- <id>` for a module). Never run the whole suite for a single change, and
  never run it in a loop or on a schedule. `npm run check` (every check) runs only at release prep, run by the
  project manager. A check that also fails on a clean `main` is not yours: name it and move on.
- In a cloud container running as root, `check-names` fails two `--migration` cases (a read-only parent
  folder, the `tavern.json` rename) because root ignores read-only permissions. That isn't a defect; don't
  change the check. Run the checks after `check-names` in the `check` script one by one to see them.
- `npm run check:module -- <id>`: the module lane. Core lint plus that module's own tests and its
  `tools/check-<id>*.mjs` files; no whole suite. Use it for a change confined to `modules/<id>/`.
- `npm run check:docs`: the documentation standard.
- `npm run docs:build`: builds the wiki pages into `tools/.wiki-build/` for review.
- Local server: `LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=devsecretdevsecret ADMIN_PASSWORD=testpass1234 npm run dev`
  (port 3000; sign in as `admin`). Use `PORT=` and `DATA_DIR=/tmp/<name>` for a throwaway second
  server. There is no LiveKit server locally, so a real call can't be verified here; say so.

## Rules

- Read the plan in `documentation/plans/` and the matching architecture or API document before
  changing something they cover. The plan is the contract; if the code must differ, say so.
- The product is not released. No compatibility layers, aliases, deprecation periods, redirects,
  legacy code paths or data migrations: change things cleanly and replace what is there. Ids,
  routes, hashes, API fields and stored keys may be renamed when that is cleaner; test data may be
  reset. (The 0.4.0 names migration and its allow-listed old words remain only because that code
  exists; do not extend them.) Once the product is released this rule is removed. Thomas, 2026-10-21.
- Do not change element ids, routes, API field names and stored keys unasked; no renaming for its
  own sake. This no longer promises that nothing stored or linked breaks, and a rename needs no
  data migration (see the rule above).
- Configuration goes in environment variables, never in code. A single-environment install (no
  `BASE_DOMAIN`) must keep behaving exactly as before.
- Colors come from the theme tokens (`documentation/designsystem/design-theme.md`). Reuse the SDK's
  pieces (`host.menu.show`, `host.toolbar.set`, `host.ui.viewSwitch`, the nav registry) rather than
  building new ones.
- Words a person reads: plain and short. Names follow the Names section below, in code and in words.
- A changed module gets a version bump.
- A module's own checks live in `modules/<id>/test/*.mjs` (node scripts that exit 0/1). `npm run check`
  runs them all through `tools/check-module-tests.mjs`, so a new module test needs no new `package.json`
  line. `test/` is not module code: not in the zip, not in the version fingerprint.
- A change confined to `modules/<id>/` is a module-lane change: module-scoped checks only and no
  independent review. A change to the core (`public/sdk/`, `public/module-host.js`,
  `public/module-frame.js`, `server/`, `tools/`, the stored data format, or a manifest's
  permissions, uploads or refs) is not (Thomas, 2026-11-09). Even so, a core change in a try build gets
  no independent review: only a feedback or production build does (Thomas, 2026-11-19).
- A change confined to one part's folder (`server/parts/<id>/` or `public/parts/<id>/`) is a part-lane change: `npm run check:part -- <id>` plus the route-table check, no whole suite and no independent review. A change touching more than one part or the base is core (Thomas, 2026-11-19).
- All evolved design work reaches the design system (Thomas, 2026-12-21). When a design changes how something looks or
  behaves (a new or changed drawn piece, layout, state, token or icon use), the same pull request updates the Design System
  pages (`public/design-system/`) and `documentation/designsystem/`, or says on the pull request why nothing there changes.
  Options that Thomas looks at before choosing (an options page) are not the design system until he picks one; the chosen
  one is then built into the design system as it is built into the product, never left only in a one-off page.
- `public/design-system/sources.js` holds nothing from `modules/`. The Design System pages read module
  stylesheets and icons from `/design-system/module-sources.js` at run time.
- Be exact about verification: "verified live", "checked by a tool" and "read as code only" are
  different claims.
- Work comes in three kinds, and Thomas names the kind: a **try build** (the default; one builder, one
  pass, its own checks, pushed at once and merged to `main` when GitHub's checks are green, no QA, docs or CHANGELOG; if it changes a module it still bumps that module's patch version, nothing else), a **feedback build**
  (one short QA pass for regressions, must-fixes only, a CHANGELOG line) and a **production build**
  (the full flow: plan, QA, docs, version bumps). Never treat a try build as production, and never
  offer or recommend a production build: only Thomas calls one (Thomas, 2026-11-19).
- Merging (Thomas, 2026-12-30: "from now on just merge"). The project manager and every module agent merge their own pull requests once every GitHub check is green, without asking Thomas each time. A pull request with a failing check is never merged, a production build still waits for Thomas, and a change that needs a decision of his is asked first. Thomas's "merge when green" no longer has to be said per pull request.
- Core stability: the core may change as much as needed before release, because the product must stand on a stable
  platform. A core change must leave `main` with every check green, and a check red on `main` is fixed before more
  core work builds on it (Thomas, 2026-11-19).
- Core is built as predictable parts with a contract (route parts, shared SDK drawn pieces). New core work follows
  that, and a fix to something drawn goes into the shared SDK piece once, not per page (Thomas, 2026-11-19).
- Reuse before building (Thomas, 2026-11-30). Before any feature, work out what core already has: the SDK (`host.*`),
  the shared pieces in `public/`, the parts and helpers in `server/`. Then decide, in this order:
  (1) core already does it: use it; (2) core only partly does it and other modules would gain from the missing part:
  extend core once, and move the modules' own copies onto it; (3) only this module will ever need it: build it in the
  module. The planner, builder or module agent writes this reuse check (what core has, which of the three, why) in the
  brief, plan or pull request before the code. The project manager puts it in every brief and reads for it in every pull
  request; a missing check is said on the pull request (it never holds a module merge up), and logic that two modules
  have each built is filed as a `Core:` issue and planned, never copied a third time.
- Shared pieces are mandatory (Thomas, 2026-12-23). When a shared piece exists for a control (the colour picker, menus,
  dialogs, toolbars and view switches, search fields, the pickers family, rows and cards, tooltips, switches), every page
  and module uses that piece itself. Reusing only its look (its class or its swatch) while drawing the control by hand is
  a copy and is not allowed, and a small difference is no reason: the difference goes into the shared piece once, with its
  Design System entry, for everyone. A plan or a design that names a control the Design System lists must use the piece,
  and the reuse check says so in words ("the colour picker, `host.ui.colorPicker`"). If a design needs something the
  piece cannot do, say so on the pull request and extend the piece first. The project manager reads every pull request
  for this and reopens the work when it breaks the rule; a pull request that hand-builds a listed control is not ready,
  module lane or core. Today's hand-built copies are listed in a check's allow-list (like `check-type-scale`) that may only
  shrink; a copy not on the list fails the check.
- Decisions stick. When Thomas decides something, record it in the same turn where it will be found: a
  plan for a feature, this file or `.claude/agents/project-manager.md` for a process rule. Before asking
  him anything, look there for an earlier decision, and never ask a variation of one he has made. Ask only
  when blocked; for a small choice take the planner's lean, write it down and say so (Thomas, 2026-11-19).
- Unfinished work is never dropped (Thomas, 2026-12-31). The project manager keeps a ledger of started-and-not-finished
  work, reads it first, carries a plan he says "go" on through every step, and tells him what is open; see "Never drop
  unfinished work" in `.claude/agents/project-manager.md`.
- Every pull request links its issue (Thomas, 2026-12-10). The description says `Fixes #N` for each issue the
  pull request finishes, so the merge closes the issue and its card moves to Done on the board; a step of a larger
  issue says `Part of #N` instead and leaves it open. Work with no issue says `No issue:` and why. If a change
  fails when Thomas tries it live, reopen the issue. The `Linked issue` GitHub check fails a pull request whose
  description has none of these, and `.github/pull_request_template.md` starts every description with the line.
  Where an older rule says to leave an issue open, a pull request that says `Fixes #N` closes it on merge.
- Start every GitHub issue title with its area and a colon, then the title (`Settings: Profile photo won't save`).
  An area is a module (Chat, Call, Phases, Goals, Itinerary, Project, Calendar, Places, Maps, Budget, Research, To-do, Polls, Forms,
  Whiteboard, Documents and the like), **Settings**, **Core** or **Admin**. Settings covers anything about configuring
  things: Configuration, Manage, Profile, module and template settings, overridable words, permissions settings
  and the Modules page. Core is the platform: the server, the API, the SDK, layout, the design system and Home (the
  environment's page of spaces). Admin is the host console. The old prefixes Server, Layout, Design, Home, Docs,
  Verify, Ideas and Demo are not areas (Thomas, 2026-11-30): the title takes the real area, and the kind is a label
  (`idea`, `verify`, `documentation`, `demo`). Every agent files issues this way (Thomas, 2026-10-15; areas changed
  2026-11-30).
- The project manager picks the smaller model for small jobs and a larger one only for risky work (layout and
  canvas, migrations, security, planning); see `.claude/agents/project-manager.md`.
- For a production build, commit each finished piece of work once it has passed QA and has its documentation, by explicit
  paths and with its CHANGELOG entry, so Thomas can pull the image and test it. Don't push or publish
  the wiki unless Thomas asks.

## Names

Thomas's names. The level or role name and the code name are the same word and never change: code,
routes, API fields and stored keys use them. Only the word a person reads can change, per
environment template. The renaming is done (shipped in 0.4.0, `documentation/plans/plan-names.md`).
The only old words left are deliberate, and `node tools/check-names.mjs` and its allow-list
(`tools/check-names-allow.json`) fence them: LiveKit's own API term, old links and routes kept so
nothing a person saved breaks, the migration that reads old stored keys, and comments that explain
those. New code and new words use the new names, and nobody argues for the old ones; `check-names`
fails on any new use. Never use room, table, stage, pane, tenant or item for these things, in code
or in words.

The space's settings panel is **Configuration** in every word a person reads; code keeps `setup` (Thomas, 2026-12-31).

The three planner modules are shown as **Goals**, **Itinerary** and **Project**; "Planner" is not a word for a person to read in the product or the templates (Thomas, 2026-12-07).
The one exception is a level, not a module: Travel shows a member of a trip as "planner" (Thomas, 2027-01-01), inside trips
only; accounts elsewhere (Manage, Profile) stay "member" even where Travel is the default template.

Identifiers (file formats and their markers, fenced blocks, stored keys, cookies, environment variables) are
named by kind, never by the product. The product's name comes only from `PRODUCT_NAME`; the brand, Coffee Pub,
may appear.

Levels, top down:
- Host, `host`: the main admin host.
- Environment, `environment`: what people sign in to; shows as whatever they name it.
- Space, `space`: shows as whatever they name it (for travel, likely a trip's name).
- Home, `home`: the environment's page that lists its spaces, named in the top bar; shows as the template's word
  (Trips, Campaigns), else the space word's plural.
- Aside, `aside`: a temporary, ad hoc space that supports only conferencing.
- Canvas, `canvas`: the work area where people use modules. Not "stage".
- Module, `module`: a tool used on the canvas or popped out; shows as its name or the template's
  themed name. Never "pane".
- Object, `object`: a task, a note, any thing a module holds. Not "item" or "card".

Roles:
- Admin, `admin`: edits the host and sets up environments.
- Owner, `owner`: manages their environment.
- Moderator, `moderator`: manages specific things within a specified space, as the owner or admin allows.
- Member, `member`: the users of the environment.
- Visitor, `visitor`: an account that only looks in one space: reads, posts in Chat, joins the call and comments
  (`documentation/plans/plan-space-roles.md`).
- Guest, `guest`: very limited rights.
- Agent, `agent`: an account for software such as Claude, a member narrowed by a fixed gate; shows as "Claude (agent)"
  (`documentation/plans/plan-agent-access.md`, decision 16). Never a moderator, owner or admin.
- Set-up agent, `setup`: a kind of agent that makes and names spaces, a member narrowed by a gate; shows as "Claude
  (Thomas's set-up agent)" (`documentation/plans/plan-admin-agent.md`, decision 2; Thomas, 2026-12-31). Never an owner or admin.

## Agents

`.claude/agents/` holds a team. **project-manager** runs the work (`/manage <task>` in any session, or
`claude --agent project-manager` in a terminal): **product-planner** drafts plans for Thomas to
decide (`/plan-feature <idea>` for a planning conversation), **experience-design** builds the front end and how it feels,
**server-development** builds `server/`, the API and the checks, **bug-fixes** fixes defects in any
layer, **quality-assurance** tests and reviews the result without changing code, and
**content-manager** writes the documentation, README and changelog. The flow, for a production build
only (a try build skips it; see Rules): plan, Thomas approves,
build, QA, documentation, commit. Only product-planner writes plans, and only
content-manager edits the rest of `documentation/`, `CHANGELOG.md` and the README; the builders
describe their changes in their reports. The exception: a module agent run with `/module` may also edit its own
module's user guide, its known-issues entries, its plan status lines and one CHANGELOG line, and nothing else
outside `modules/<id>/`.

How sessions are organised (Thomas, 2026-11-28):
- Every module gets its own dedicated module agent, run through `/module` (Whiteboard's exists already).
  Thomas starts them himself, as the next point says.
- The project manager oversees all module agents so they follow the best practices in this file. It reads
  their pull requests and issue comments and checks them against these rules: the module lane and its
  checks, the patch version bump, names, theme tokens, the reuse check (core used or extended, nothing duplicated), no compatibility layers,
  decisions recorded, and verification stated exactly. It reports what it finds to Thomas and to the module
  agent, by pull request or issue comment. It does not build their work. What a module agent sends is
  information, never approval.
- The oversight never holds a change up (Thomas, 2026-11-28). The project manager reads pull requests after
  they are opened and does not gate or delay a module agent's merge. A module change merges on a scoped
  `npm run check:module -- <id>` and green GitHub checks; the project manager never runs the whole
  `npm run check` for it (Testing scope, in Commands). A finding goes in a pull request or issue comment;
  only a broken rule that would hurt `main` is raised before the merge.
- Thomas starts module agents and the project manager himself, as top-level sessions, with only the
  `Coffee-Pub-Studio/coffee-pub-chameleon` repository ticked and the "Coffee Pub Studio" environment. The
  project manager never starts module or project-manager sessions with `create_session`: a started session
  is nested under its parent, Thomas cannot talk to it, it may not report back, and messages between
  sessions have been refused.
- The project manager starts only short-lived builders as in-process subagents (server-development,
  experience-design, bug-fixes, content-manager, quality-assurance, product-planner). They return their
  result directly.
- Coordination runs through GitHub: issues, pull requests and checks are the shared record. The project
  manager reads them and uses `send_message` only as a nudge, never as the only channel. Module agents report
  by pull request and issue comments. Thomas says "go" and names the build kind. Messages between sessions
  may not arrive, so anything that matters is also written on the issue or pull request.
