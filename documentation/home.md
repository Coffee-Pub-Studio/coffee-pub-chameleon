# Coffee Pub Chameleon

**Audience:** anyone deciding whether to run Chameleon, or looking for where to read more
about it.

Self-hosted voice and video for a tabletop game. Each player signs in once with a login and password, or
with a personal link, allows camera and microphone, and is in. Nothing to install. Every player is
also available to OBS as a separate Browser Source: their camera, or a set of pictures the game
master assigns when the camera is off. It is built for recording Foundry VTT sessions alongside
Coffee Pub Studio, and it runs on your own server; nothing about your calls is sent to anyone else.

Known defects and their workarounds are in [Known issues](known-issues.md).

## Running Chameleon

- [Getting started](userguides/userguide-getting-started.md) -- running the server, signing in
  for the first time and a first look around.
- [Settings reference](userguides/userguide-settings-reference.md) -- the optional server settings that are not in
  the compose file, with their defaults.
- [The call](userguides/userguide-call.md) -- joining a space, the always-on column of call and chat, the
  controls, layouts, reactions, away, and the pop-out window.
- [Tabs and workspaces](userguides/userguide-workspaces.md) -- the tabs along the top, adding your own workspaces, the tab menu, Manage tabs, Bring everyone here and layouts for everyone.
- [Accounts, roles and permissions](userguides/userguide-accounts.md) -- who can do what, guests,
  invites, and personal links.
- [The Dashboard](userguides/userguide-dashboard.md) -- the page a project opens on: where it stands, what changed since you left, what to do next, who is here and what happened.
- [Search](userguides/userguide-search.md) -- finding objects across your spaces from the header, the dropdown and the full search window.
- [Spaces](userguides/userguide-spaces.md) -- Home and Today, the left column, the project colour, the top bar, the status strip, phases, Configuration, and stepping aside.
- [Participant and Character images](userguides/userguide-images.md) -- the pictures OBS shows for
  each player.
- [Chameleon in OBS](userguides/userguide-obs.md) -- adding a player to OBS by hand.
- [Manage](userguides/userguide-environment-settings.md) -- every tab of the Manage page, where an environment is set up.
- [Setting up email](userguides/userguide-email.md) -- an environment's own mail account: picking the service, the settings it needs and sending a test.
- [The welcome note](userguides/userguide-welcome-note.md) -- a short text an owner writes for people to read at their first sign-in, and how to read it again.
- [Agents](userguides/userguide-agents.md) -- letting Claude, or another assistant, work in some spaces through a token: adding one, the token, turning it off and what it did.
- [Connecting Claude](userguides/userguide-connecting-claude.md) -- giving an agent's token to Claude Code: the command, checking it, what to ask, the limits and what is not yet tried for the Claude apps.
- [Creating themes](userguides/userguide-themes.md) -- the colours, light and dark, and sharing a theme as a file.
- [Your environment](userguides/userguide-environments.md) -- an owner's view on a hosted server: the plan, the caps, a copy, leaving.
- [Templates](userguides/userguide-templates.md) -- the shipped templates (Travel, Gaming, Projects, Education and Mentoring), the pages, switching a template and its starter spaces, a space's own template, and making your own.
- [Chat](userguides/userguide-chat.md) -- one box with Discussion and Assistant tabs: messages, `/ai`, module commands and bringing in research.
- [Modules](userguides/userguide-modules.md) -- adding features with a module zip.
- [Calendar](userguides/userguide-calendar.md) -- events and reminders, for the environment and for each space.
- [To-do](userguides/userguide-todo.md) -- a shared task list, for the environment and for each space.
- [Polls](userguides/userguide-polls.md) -- asking a group to choose.
- [Study Guide](userguides/userguide-studyguide.md) -- flash cards and tests for a space, made by hand or by an agent and approved first.
- [Planner - Itinerary](userguides/userguide-planner.md) -- planning a trip day by day, with phases (the Itinerary in the Travel template).
- [Planner - Projects](userguides/userguide-planner-projects.md) -- milestones, work with owners and dates, and what waits on what, with Export and import as a JSON file (the Project plan in the Projects template).
- [Planner - Goals](userguides/userguide-planner-goals.md) -- goals, steps and progress, with dates optional, with Export and import as a JSON file (the Learning plan and the Development plan).
- [Budget](userguides/userguide-budget.md) -- costs planned and paid, the space's target, the burndown and settling up.
- [Research](userguides/userguide-research.md) -- notes, links and photos a group finds while it plans.
- [Vault](userguides/userguide-vault.md) -- a space's files: adding, finding, opening, linking from other tools and sharing photos, audio, video, PDFs and notes, and files an agent adds.
- [Documents](userguides/userguide-documents.md) -- shared written notes for a space: the list, reading, writing with one editor at a time, tags and the trash.
- [Whiteboard](userguides/userguide-whiteboard.md) -- a shared board for a space: notes, text, shapes, drawings and pictures, colours, grid, presenting, undo and who can change it.
- [Places](userguides/userguide-places.md) and [Maps](userguides/userguide-maps.md) -- saved places, the map, and a
  picture map for an invented world.
- [Assistant](userguides/userguide-assistant.md) -- the AI Assistant module: setting up the AI behind `/ai`, and bringing in research from another AI.

## For developers

- [OBS view links](api/api-obs-view.md) -- the URL contract for a player's OBS page.
- [Module SDK](api/api-module-sdk.md) -- writing a module: the manifest, the SDK, and the sandbox.
- [Writing a module](api/api-writing-modules.md) -- the short path for an author outside this repository: the folder, building, checking, and what the admin approves.
- [Modules API](api/api-modules.md) -- the routes for installing, managing and running modules.
- [Agents API](api/api-agents.md) -- what an agent's token may call, its limits, and the routes an owner uses to make and manage agents.
- [Today API](api/api-today.md) -- `GET /api/today`, the next-step rules, and the manifest's `today` block that gives a kind of object to Today.
- [Members API](api/api-members.md) -- `GET /api/members` and its actions: friends, requests and blocks, what a person may know of another, and who may start a private call.
- [Pinned projects API](api/api-pinned-spaces.md) -- `GET /api/me/pinned-spaces`, `PUT` and `DELETE /api/me/spaces/:spaceId/pin`: a person's own pinned projects, the limit of three and the refusals.
- [Search API](api/api-search.md) -- `GET /api/search`: what is matched, the order, the privacy rules and the limit.
- [Dashboard API](api/api-dashboard.md) -- `GET /api/spaces/:id/dashboard` and its Activity page: every part of the answer and who sees what.
- [Welcome note API](api/api-welcome-note.md) -- the routes and the text cleaner behind the welcome note.
- [Account and smaller routes API](api/api-account.md) -- signing out, the second step of sign-in, a person's own colours and call settings, a project's welcome note and status facts, resetting its tabs.
- [Agent connection API](api/api-agent-connect.md) -- the OAuth routes an app uses to connect to the MCP door, and the approval page an owner answers.
- [Set-up agent API](api/api-agent-setup.md) -- the routes a set-up agent uses to make and change spaces and ask about people, and an owner's undo.
- [Shared pages and booking pages API](api/api-sharing.md) -- making and managing share links, booking pages and bookings, and the routes a visitor uses.
- [Pictures API](api/api-images.md) -- setting, removing and reading a person's pictures, the OBS sets, the site icons and the studio logo.
- [Read bookings from text API](api/api-ai-extract.md) -- `POST /api/spaces/:id/ai/extract`: the request, the answer and the refusals.
- [Theme and design tokens](designsystem/design-theme.md) -- the colors every page, and every
  module, must draw from.
- [Architecture overview](architecture/architecture-overview.md) -- the pieces, the technology,
  and where the code lives.
- [Teams and budgets](architecture/architecture-teams-and-budgets.md) -- how work is divided into teams, what each may spend, the usage file and the quick-fix lane.
- [Modules architecture](architecture/architecture-modules.md) -- how module install and storage
  are built.
- [Canvas architecture](architecture/architecture-canvas.md) -- the canvas: its grid of modules, docked
  and floating, and the layout rules.
- [Access architecture](architecture/architecture-access.md) -- who may enter a space, the agreements gate, the guest door, request access, and their routes.
- [Agent access architecture](architecture/architecture-agent-access.md) -- agent accounts, their tokens, the route gate, the limits and log, copies and restores, the asker carried through the bus, the server runner for agents' module actions, and delete asks.
- [Documents architecture](architecture/architecture-documents.md) -- the module's stored keys, the edit lock, saving, tags and the licence rules.
- [Whiteboard architecture](architecture/architecture-whiteboard.md) -- the module's libraries, the block format, how it saves and hears changes, undo, pictures and its checks.
- [Module window architecture](architecture/architecture-module-window.md) -- the titlebar, toolbar and
  action bar the host draws around every module.
- [Navigation architecture](architecture/architecture-navigation.md) -- the header's two bars, the nav
  registry, the left column's cards, the header search and live presence.
- [The shared walk](architecture/architecture-walk.md) -- how Today, Search and the Dashboard read objects at request time, how a module's kind joins by its manifest and how each person's view is scoped.
- [Environments architecture](architecture/architecture-environments.md) -- one host, many environments:
  the seam, the host console, the roles, the Names migration and templates (the format, the resolver, starter content, the phases' measure and the call settings).
- [Weather architecture](architecture/architecture-weather.md) -- where the weather on a day comes from, the Weather module and the shared terms of outside services, what is kept and what leaves the server.
- [AI architecture](architecture/architecture-ai.md) -- how the AI is asked: the prompt registry, what is sent and what it may see, who may ask, refunds, records, the key and the address guard.
- [Today architecture](architecture/architecture-today.md) -- one answer worked out once, Brief me and its facts, and an agent's `read_today`.
- [The demo seeder and the checks](architecture/architecture-demo-site.md) -- filling a server with demo data (seven demos, one for each template with a demo file), adding one from the host console, a demo site that resets itself, the checks added since 0.4, the page-load checks, the roadmap sync and the testing rule.

See the [repository README](https://github.com/Coffee-Pub-Studio/coffee-pub-chameleon) for requirements and the
short install summary.
