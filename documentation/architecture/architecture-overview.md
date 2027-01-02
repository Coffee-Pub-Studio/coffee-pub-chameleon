# Architecture Overview

**Audience:** a developer changing Coffee Pub Chameleon, who needs the shape of the whole system and
where each part lives.

Chameleon is a small Node web app, plus a LiveKit media server if you want voice and video. LiveKit carries audio and video
and nothing else; entering a space, who is here, chat and asides run through the app itself and work without it. There is no build step and no front-end
framework: the pages are plain HTML, CSS and JavaScript served as they are.

## The pieces

```
+--------------+   WebRTC (one upload each)   +--------------+   WebRTC   +--------------+
| Player       | ---------------------------> | LiveKit      | ---------> | OBS browser  |
| browser      | <--------------------------- | media server | <--------- | sources      |
+--------------+   other players' streams     +--------------+            +--------------+
        ^                                             ^
        | pages and API                               | access tokens
+--------------------------------------------------------------+
| Chameleon (Node/Express): pages, accounts, images, API       |
+--------------------------------------------------------------+
```

- **LiveKit server** is open source and runs as its own container. It is a selective forwarding unit:
  each player uploads once and the server fans the stream out. It has a built-in TURN relay for players
  behind strict routers. Chameleon calls its server API for the calls cap, the microphone and camera marks, kick and mute.
  It is optional: with no LiveKit keys the server starts, logs "No LiveKit: voice and video are off." and the call, the
  Conference and asides are off ([Hosting](#hosting)).
- **Chameleon web app** serves the pages, mints LiveKit access tokens for the call, and keeps accounts, spaces,
  images and settings. It never touches media. It also keeps who is where in memory and sends it, with chat and the
  asides' nudges, on a server-sent stream per page (`GET /api/live`).
- **Coffee Pub Studio** signs in as an owner and creates one OBS Browser Source per player, pointing at
  that player's view page.

## Technology

- **LiveKit** on both sides, with `livekit-client` served by Chameleon itself from `/lib/`. It was chosen
  over a hand-rolled mesh, whose upload cost grows with every person in the call, and over Jitsi, where per-participant
  OBS views would need low-level work.
- **Node 22 and Express 5.** One app serves every page and the JSON API.
- **No database.** Users, spaces, settings and roles live in one JSON file in the data volume, images next
  to it, and installed modules in their own folder. Everything is loaded once and written back whole.
- **Accounts.** Passwords are scrypt hashes. A session is a signed cookie, so there is no session table.
- **Everything self-hosted.** Font Awesome, the LiveKit client and the background-blur model are served
  by the app, so a page never fetches anything from a third party.
- **Styling** is one stylesheet driven by color tokens; see [design-theme](../designsystem/design-theme.md).

## Where things live

| Path | What |
| --- | --- |
| `server/index.js` | Routes, the call's tokens, LiveKit server API, permission checks |
| `server/live.js` | The live register: who is in which space, on the call, away; pure, in memory |
| `server/store.js` | Users, spaces, settings, roles and images on disk |
| `server/auth.js` | Passwords, signed session cookies, login rate limit |
| `server/chat-history.js` | Every chat message per space (500 public, 200 private per person, 30 days): public ones in `chat.json`, private ones in `chat-private.json`; moves the old `ai-threads.json` in once |
| `server/modules.js` | Module install and registry; see [architecture-modules](architecture-modules.md) |
| `server/server-log.js` | The server log and the day-file store it shares with the agents' log; see "Server log" below |
| `server/page-report.js` | What a browser reports about a page of ours it blocked (`POST /api/page-report`) |
| `public/server-log-view.js` | The list the host console's **Log** section and Manage's **Log** tab both draw |
| `public/error-ref.js` | Turns the `ref` of a failed answer into "Reference: XXXXXX" for pages, toasts and modules |
| `public/login.html` | Sign-in page |
| `public/register.html` | Self sign-up and invite acceptance |
| `public/space.html` | The space list (Home) and the call. Until step 5b of the Names plan these were `room.html`, `room.js`, `roomconfig.*` and `room-modules.js`; `/room.html` answers 301 to the new page, keeping the query |
| `public/profile.html` | A player's profile: photo, call settings, default images, a section per space |
| `public/admin.html` | The Manage page |
| `public/space-setup.js` | Configuration: every setting of a space in one side panel on the space's own screen (it replaced the separate settings page at `/spaces/<id>`; the old addresses redirect to it) |
| `public/phases.js` | The phase timeline rule, run by the server and the pages |
| `public/phase-sheet.js` | The timeline sheet behind the phase chip |
| `public/action-bar.js` | The Save and Cancel bar every settings or edit surface has |
| `server/attention.js` | What needs a person's action in a space, as modules reported it (`DATA_DIR/attention.json`) |
| `public/chat-input.js` | Chat's one input: `/ai`, the command picker and routing, and bringing research in |
| `public/canvas.js` | The space's canvas: docking, floating, snapping and popping out the conference, the chat and the modules |
| `public/view.html` | The OBS view |
| `public/brand.js` | Shared header, branding and icon lookup |
| `public/words.js` | The environment's words in the pages: `word()`, `fill()`, `applyWords()` |
| `public/slot-paste.js` | Paste into picture slots; see "Picture slots" under Design rules |
| `server/words.js` | The words, their defaults, and the checks on an owner's own |
| `public/style.css` | The one stylesheet |
| `public/sw.js` | The service worker that lets the app install |
| `server/search.js` | The read behind global search (`GET /api/search`); see [api-search](../api/api-search.md) |
| `server/space-dashboard.js` | The read behind a project's Dashboard (`GET /api/spaces/:id/dashboard` and `.../dashboard/activity`); see [api-dashboard](../api/api-dashboard.md) |
| `server/today.js`, `server/today-walk.js`, `server/today-rules.js` | What needs a person and what changed across their spaces (`GET /api/today`); see [architecture-today](architecture-today.md) and [architecture-walk](architecture-walk.md) |
| `server/mail.js`, `server/added-notices.js` | Email and the notices of being added, taken off or given a new role; see "Email and notices of access" below |
| `server/private-files.js` | The one helper every stored file is written through (mode 0600, folders 0700); see "Files on disk" below |
| `server/demo-nightly.js` | The nightly demo reset's schedule; see [architecture-demo-site](architecture-demo-site.md) |
| `public/left-column.js`, `public/space-card.js`, `public/search-dropdown.js`, `public/search-window.js` | The left column, the project card and deck, and the header search; see [architecture-navigation](architecture-navigation.md) |
| `public/space-dashboard.js`, `public/space-dashboard-pieces.js`, `public/space-dashboard-live.js` | A project's Dashboard page, its shared pieces and its live refresh |
| `public/settings-place.js` | The settings place: a side list of sections, one shown at a time, used by Manage, Profile, the host console and a module's settings; see [design-theme](../designsystem/design-theme.md) |
| `public/sheet-history.js` | The one owner of browser history for sheets on a phone; see "The phone" below |

## Data and permissions

- Every account has a stable eight-character **key**. Images, view links and OBS source names use it, so
  renaming never touches OBS.
- An account's `role` is `owner` or `member`; `admin` is only the server's admin (the account `ADMIN_LOGIN` and
  `ADMIN_PASSWORD` make on a single install, or the host admin's own account inside an environment,
  `hostAdmin: true`), which can't be changed or given (`ROLES` and `ASSIGNABLE_ROLES` in
  `server/store.js`). `owner` and `admin` have every right (`OWNER_RIGHTS`, `hasOwnerRights()`); the
  owner-only routes use `requireOwner` and answer 403 `owners only` (the pages: "Owners only."). An environment may
  have no owner. A guest is not an account. The permissions each
  editable role (`moderator`, `member`, `visitor`, `guest`) has live in `settings.roles` as overrides of built-in
  defaults, so a permission added later starts at its default; `GET /api/roles` answers them keyed `owner`,
  `moderator`, `member`, `visitor` and `guest`, and `PATCH /api/roles/:role` changes one (`/api/roles/owner` answers 400
  "the owner has every permission, so that role can't be changed"). A person also has a level in each space
  they are in: moderator (the Moderator role's permissions there too), member or visitor (the Visitor role's alone);
  see [architecture-access](architecture-access.md), "Levels and flags in a space".
- A member's entry for a space holds their pictures for that space, whether those replace their defaults, their level
  there and their flags. Picture lookups fall from the space's picture, to the member's default, to the environment's
  Default Images.
- **Presence and invitations.** A page tells the server it is open with `POST /api/presence` every half minute while it is visible (`startPresence` in `public/brand.js`); the server remembers when in memory, counts a person as present for 75 seconds, and `GET /api/presence` returns `present` beside `online` (in a call), filtered by what the viewer belongs to (the route's contract is under "Spaces and calls" below). `POST /api/asides/invite` makes a private aside (an `asides` record, `private`, no origin) for the inviter and one present person, and sends an `invite` event down the same server-sent stream as notifications (`/api/notifications/stream`); `brand.js` shows the invitation toast, and the space page joins on accept (`app:invite-accept`, or `/#join=<aside id>` from another page). It needs the private-conversation permission and the environment's setting; an invitation lasts two minutes.
- **Currencies.** `GET /api/currencies` (anyone signed in; otherwise 401 `sign in first`) answers
  `{ currencies: [codes] }`, sorted: exactly the codes `PATCH /api/settings` accepts, the ISO 4217 codes the
  server's Node knows (`CURRENCIES` in `server/store.js`), plus the one already stored if it is not among them
  (`currencyCodes()` in `server/currencies.js`). A module gets the same list as `host.locale().currencies`, and
  `host.ui.currencySelect` draws it; a page that is not a module (Manage) gets the same drawing from
  `window.hostCurrency`, which `/sdk/host.js` defines. Names come from the viewer's browser
  (`Intl.DisplayNames`), not the server.
- **Words.** An environment's levels and roles are shown in its own words (plan-environment-templates, step 1).
  The code names never change; only what people read does. `server/words.js` holds the fourteen keys (`host`,
  `environment`, `space`, `home`, `aside`, `canvas`, `module`, `object`, `admin`, `owner`, `moderator`, `member`,
  `visitor`, `guest`) and their defaults. The owner can change `space`, `member` and `home`, and a template those and the level words `moderator` and `visitor` (plan-templates-redesign decisions 5, 6 and 32; plan-space-roles); the rest are locked and read the same everywhere (`host` and `admin` are the host's own). A patch that names a locked word is refused ("The <key> word reads the same everywhere, so it can't be changed."). `home` is what the home page,
  the list of spaces, is called (plan-primary-nav, decision 13). With no word of its own (the owner's, else the
  template's) it follows the resolved `space` word: both its forms are that word's plural with a capital ("Spaces",
  "Trips"; `homeDefault()`), and its `a` takes the usual article ("a Trips"), which nothing shows. `fill()` has no
  placeholder for it. `branding()` (so `/api/branding`,
  `/api/config`, `/api/me` and `/api/settings`) carries `words`: every key as `{ one, many, a }`, resolved.
  `GET /api/settings` also gives the owner `ownWords`, only what they set. `PATCH /api/settings`
  `{ words: { <key>: { one, many, a? } | null } }` (owner only; `null` puts one back) checks every word and refuses
  the whole save with a sentence naming the word ("The word for `<key>` needs both its singular and its plural.",
  "... can be at most 30 characters.", "... can use only letters, spaces, hyphens and apostrophes.", "... with its
  article must be its singular with the article in front, such as "a `<word>`"."); for `home`
  they read "The word for the home page …"). The server's own sentences go
  through the same words. A space that reads a template of its own has a second context: inside `/api/spaces/:id`
  routes the server's words are that space's for the keys `space` and `member` (`words.SPACE_KEYS`), and the page's `word()` reads the same set once it has called
  `setSpaceLook()`, while `envWord()` always reads the environment's (see [architecture-environments](architecture-environments.md), "A space's own template").
  In the pages, `public/words.js` gives `word(key, { many, cap, a })`, `fill(text)` for placeholders such as
  `{space}`, `{Spaces}` and `{a space}`, and `applyWords(root)`, which fills `data-word` elements (with
  `data-word-form="many cap a"`) and `data-fill` text and attributes (`title`, `placeholder`, `aria-label`, `alt`,
  `data-title`); call `applyWords(el)` after cloning a `<template>`. The browser caches an environment's own words
  under `app.words`. Modules get the words from `host.locale().words`, `host.util.word` and `host.util.fillWords`
  (see [api-module-sdk](../api/api-module-sdk.md)). `tools/check-names.mjs --words` fails, in `server/`, `public/` and
  `modules/`, on a changeable word typed into text people read; the host console and the start page use the
  host's own words and are allow-listed.
  Beside the words, `branding()` carries `verbs`, the actions a person reads on a button: `enter` (default
  "Enter"), the word on a space's main button and the guest form, and `layout` (default "Layout"). Both are locked: they always read the defaults, and `PATCH /api/settings` `{ verbs }` is refused ("The enter and layout verbs read the same everywhere, so they can't be changed."). Pages read them with `verb('enter')`, `data-verb="enter"` or `{enter}` in `fill()`. See
  [architecture-environments](architecture-environments.md), "Templates", for the contract.
- **Who sees a link that signs someone in.** A person's personal sign-in link (`linkToken`) is sent only to owners
  and to that person, and never in `GET /api/status`, whatever key the request carries. A space's guest link
  (`guestToken`) is sent only to owners and to members of that space who may manage its guest link; everyone else
  (other members, guests, the stream access key) gets `null`, in `GET /api/spaces`, `GET /api/presence` and the
  aside answers alike. Before this, the access key in every OBS link could read every personal link from
  `/api/status`, an owner's included.
- **Secrets at rest.** Two-step sign-in secrets, the environment's AI key and the host's managed AI keys are
  encrypted with the server's key (`secrets.key` beside the data on a single install, `host.json`'s key with
  environments); a key saved in plain text by an older version is encrypted on first load. `app.json`,
  `host.json`, `ai.json` and `secrets.key` are made readable only by the server's own user (mode 600), on every
  start and again after a restore or a migration. An AI key that can't be read with this server's key (data
  restored onto another host) doesn't stop the other AI settings from saving; the AI settings say "the saved AI
  key can't be read on this server; enter the key again".
- **Writes only from this origin.** A POST, PUT, PATCH or DELETE that carries a cookie is refused with 403
  `{ error: "This request came from another site, so it was refused." }` when the browser says it came from
  anywhere but this origin (`Sec-Fetch-Site`), or its `Origin` isn't this one (`baseUrl()`, which minds
  `X-Forwarded-*`). A `SameSite=Lax` cookie still rides along from another origin on the same site (every
  environment is `*.BASE_DOMAIN`), which is why this is needed. Passed through: a `Bearer` token (Studio), a request
  with no cookie (webhooks, server-to-server) and one with neither header (old browsers, curl). No path is exempt:
  the start page does not post a sign-in across sites. `sameOriginOnly` in `server/index.js`; `tools/check-origin.mjs` covers it. Follow-ups are
  GitHub #70.
- **Themes.** A theme is `{ id, name, author?, light, dark }` in the environment's settings, each set holding the
  seven base colours and thirteen optional ones by their stored names (`bg`, `bgSection`, `border`, `text`, `textDim`,
  `accent`, `onAccent`, `card`, `headerBg`, `headerText`, `navBrandBg`, `navBrandText`, `navRightBg`, `navRightText`, `icon`, `iconHover`, `primaryHover`, `secondary`,
  `secondaryText`, `secondaryHover`), `null` for Auto (a stored theme, a theme file or a template's theme without a key reads it as Auto, so it looks as before); `server/theme-css.js` is the one place that maps them to CSS (`navBrandBg` to `--nav-brand-bg`, `navBrandText` to `--nav-brand-text`, `navRightBg` to `--nav-right-bg`, `navRightText` to `--nav-right-text`; the top bar's colour areas, see [design-theme](../designsystem/design-theme.md)). A file exported here carries the four nav keys (`null` on Auto); an older server reading it drops them and names them in `dropped`, so `formatVersion` stays 1.
  `GET /api/themes/:id/export` (owner; `default` is the built-in default theme, Chameleon) answers the file
  `{ format: "theme", formatVersion: 1, name, author?, light, dark }` with every key in each set, as
  `<name>.theme.json`, or 404 "no such theme". The marker pair is named by kind, never by the product, and read by
  one rule for all three file formats (`server/file-format.js`, [plan-kind-names](../plans/plan-kind-names.md)).
  `POST /api/themes/import` (owner; the file's text or JSON as the body, at most 16 KB) checks each set as a theme made in Manage would be (`sanitizeTheme`), adds it as a new theme
  ("Name (2)" when the name is taken, never overwriting) without applying it, and answers `{ theme, dropped }`:
  `dropped` lists what was left out, unknown keys and any optional colour that isn't `#rrggbb` (which goes back to
  Auto). It refuses with 400 "That isn't a <product> theme file.", "This theme was made by a newer version of
  <product>.", "That theme file is in an older format. Export the theme again and import the new file." (a file
  from before the formats were named by kind) or "This theme has no complete light or dark set: each needs all seven
  base colors.", where <product> is `PRODUCT_NAME`. A body the parser can't read at all (an unknown charset or
  encoding) gets the same "That isn't a <product> theme file."; Manage
  decodes a UTF-16 file by its byte-order mark before sending it. An environment holds at most 100 themes
  (`MAX_THEMES`): an import past that answers 400 "This environment has 100 themes, the most it can hold. Delete
  one to import another." A theme's name and author lose line breaks and tabs (made spaces) and control, direction
  and zero-width characters (a joiner inside a combined emoji is kept); the name is cut to 40 whole characters,
  the author to 60 (`cleanThemeText()` in `server/store.js`). `tools/check-themes.mjs` holds the round trip and the
  refusals.
- **Chat history.** Chat travels live on the live stream (see "The live stream" below), not through LiveKit. The sender posts the text to `POST /api/spaces/:id/chat`; the server (`server/chat-history.js`) keeps the public messages in `DATA_DIR/chat.json` (under `spaces`) and the private ones in `DATA_DIR/chat-private.json`: the last 500 public messages per space and the last 200 private ones per person per space, none older than 30 days. `GET /api/spaces/:id/chat` returns the public ones and the caller's own private ones to whoever joins ([plan-chat-model](../plans/plan-chat-model.md)). A message is private or public (`visibility`), and its author flips it with `PATCH /api/spaces/:id/chat/:messageId`; the server tells the live stream (`chat-visibility`), and the others' pages add or remove it. A public message can also hold `reactions`, changed with `PUT /api/spaces/:id/chat/:messageId/reaction` and told as `chat-reactions` ([plan-chat-reactions](../plans/plan-chat-reactions.md)); they go with the message. The fields and routes are in [api-modules](../api/api-modules.md), "Chat routes". Reading needs the `chatRead` permission and posting `chat`, and the caller must be a member of the space (an owner or the admin, or a guest of that space, also counts). The sender's name is the account's display name as the server knows it; a guest supplies their own. An aside's chat is held in memory only, for its own members ("Spaces and calls"); pictures are never stored on disk: the server holds the bytes in memory for `CHAT_PICTURE_KEEP_MINUTES` (15), tells the live stream a small `chat-picture` event and each reader fetches them with their own access (bounded per space, environment and server, the oldest pushed out first; see [api-modules](../api/api-modules.md), "Chat routes"), and one person can post 30 messages in 10 seconds. Deleting a space deletes its history. Browsers that kept history locally under the old scheme still show it when the server has none for the space.
- **The live stream.** Each space page holds one server-sent stream (Home holds none since it lost its chat, #1808), `GET /api/live` ([plan-realtime-optional-livekit](../plans/plan-realtime-optional-livekit.md)). Being in a space is that stream being open: the page waits for its first `ready` to enter, and closing it is leaving. The server keeps who is where in one in-memory register per environment (`server/live.js`, pure, with the clock handed in): the open streams, a 15-second grace after the last one closes so a reload or a short drop does not read as leaving, who says they are on the call, who is away and with what message, and nudges held for a stream that is reconnecting (30 seconds). A person is in the space of their most recently opened stream; nothing is stored. The stream carries, as `{ type, ... }` notices (`ready` first, with the `stream` id): `presence` (everyone in the space, on connect and on every change); the chat's `chat`, `chat-delete`, `chat-clear`, `chat-clear-some`, `chat-visibility`, `chat-preview`, `chat-kept` and `chat-picture`, sent only while the reader may read the chat and never for a private message; the asides' `aside-pull`, `aside-started`, `aside-recall` and `aside-return`, only to the people they are for; and `removed` (`reason` `access` or `kicked`), after which the stream ends. Nothing is replayed, so a page reads the history after every `ready`. The page says its own state back with `PATCH /api/spaces/:id/presence` (away and its message, on the call), again after every `ready`, since a new stream starts with nothing said. Access is asked again while the stream is open (`STREAM_RECHECK_MS`, 2 seconds, and at once when a guest link is turned off or replaced or a space changes) and a ping goes out every 25 seconds so a proxy keeps it open. A guest opens it with `?guest=` and the `?pass=` that `POST /api/guest-join` gave. Open streams are counted per signed-in person (`LIVE_STREAMS_PER_PERSON`) and per guest link and address (`LIVE_STREAMS_PER_GUEST_LINK`), in memory per environment. The page side is `public/space-live.js` and `openLive()` in `public/space.js`; a page's `liveChatStream()` reconnects with a retry and, when the server will not take it back, says "Live chat is paused. Reload the page to try again." Events, statuses and limits are in [api-modules](../api/api-modules.md), "The live stream"; the page side is in [architecture-canvas](architecture-canvas.md), "Home" and "The conference and the call".
- **Attention.** What needs a person's action in a space is kept per space, person and module in `DATA_DIR/attention.json` (`server/attention.js`; one file per environment, so an export or a backup carries it). A report is cleaned by one pure function (`cleanReport`: count 0 to 99, label 40, up to 20 items of a 120-character title and an optional object reference), a report older than 7 days is dropped when read and when the file is loaded, and `forgetSpace`, `forgetPerson` and `forgetModule` remove reports when their space or person is deleted, or their module is uninstalled with its data deleted. The routes are in [api-modules](../api/api-modules.md), "What needs action"; the strip that shows the sum is in [architecture-canvas](architecture-canvas.md), "The status strip".
- **One input in Chat** ([plan-one-input](../plans/plan-one-input.md)). `public/chat-input.js` reads the box before it is sent: `/ai` goes to `POST /api/spaces/:id/ai` and the question and the reply are stored as the asker's private messages in `chat-private.json` (`ai-threads.json` is gone; its threads were moved in once, `server/chat-history.js`). A command's echo is the person's private message too (`kind: "command"`), stored by `POST /api/spaces/:id/command`. Each message is drawn with its module's colour and icon (`color` from `/api/modules/for-space`; gold for the AI), and a filter, **All | Private | Public** (`#chat-filter`, `data-filter` on `#messages`, `data-vis` on each message), hides the rest on the page only, remembered per space for the browser session (`chat-filter:<spaceId>`). Any other `/<name>` is looked up among the `commands` the space's modules declare (from `/api/modules/for-space`) and sent to `POST /api/spaces/:id/command`, which puts a `local` request on the module bus; Chat names no module in code. A module's question (Research's **Research this**) reaches Chat through `host.chat.ask`, which `public/module-host.js` hands to the page via the canvas's `onChatAsk`. Keeping an object from an answer, and bringing research in, use the space's `actions` and `objects/check` routes. A reaction on a public message or a picture ([plan-chat-reactions](../plans/plan-chat-reactions.md)) is stored on the message as `reactions` (the emoji, its label then, and who gave it), set by `ChatHistory.setReaction` through `PUT /api/spaces/:id/chat/:messageId/reaction`, and told to every reader as one `chat-reactions` event carrying the message's whole list. The page draws from that event, so two people pressing at once leave no old row; a page that was away reads `reactions` again from the history. The server checks `react` and `allowReactions` itself, and counts reactions apart from messages. The emoji comes from the space's own list (`store.lookOf`), and a reaction on a picture lives in its memory record. An agent has no route for it and reads no `reactions`. The routes are in [api-modules](../api/api-modules.md), "Chat routes".
- The server checks permissions on every request that matters (kick, mute, guest links, aside, images).
  The pages also hide controls the person cannot use, but that is convenience, not enforcement.

## Spaces and calls

The server's routes and fields say space and environment since step 5a of the
[Names plan](../plans/plan-names.md). A space is `GET/POST /api/spaces`, `POST /api/spaces/order`,
`GET/PATCH/DELETE /api/spaces/:id`, `PUT/DELETE /api/spaces/:id/image`, `POST/DELETE /api/spaces/:id/guest-link`,
`GET/POST /api/spaces/:id/chat` and `DELETE /api/spaces/:id/members/:key`, answering `{ space }` or `{ spaces }`;
a person's settings in a space are `/api/me/spaces/:spaceId...` and `/api/users/:key/spaces/:spaceId...`; an
account's list is `spaces` and an invite's `spaces`. The environment's name is `environmentName` (in the
branding every page reads, `/api/me` and `/api/settings`, including `PATCH`). `POST /api/token` takes `space` and
is now only an OBS viewer's token (see below); a guest's join answers `spaceId`, `spaceName`, `permissions` and the guest's `guest` `{ id, name, pass }`, and no token. The
old `/api/rooms...` paths answer 404. Saved links redirect (`server/old-links.js`). For good (301, the rest of the
query kept): `/img/room/:id` to `/img/space/:id`, `/img/:key/:slot?room=&roomOnly=1` to `?space=&spaceOnly=1`,
`/modules/:id?moduleRoom=` to `?space=`, and `/room.html` to `/space.html`. The pages that Configuration replaced answer a
302, and the browser keeps the address's fragment, which names Configuration's tab: `/spaces/:id` and `/rooms/:id` go to
`/?setup=<id>`, `/module-settings?space=<id>` (or `?room=<id>`) goes to `/?setup=<id>#modules`, and
`/space-settings.html`, `/roomconfig.html`, `/module-settings.html` and `/module-settings` with no id go to `/`.
`/?setup=<id>#<tab>` is the Configuration panel's own address ([architecture-canvas](architecture-canvas.md), "Configuration").

Each space has one call, a LiveKit room (LiveKit's own word for a call) named from the space's id (`aside-<id>` for an
aside, each prefixed `<slug>.` on a hosted server; see "Call names" in
[architecture-environments](architecture-environments.md)). Nothing about the name is stored. The call carries audio,
video and reactions only; chat, who is here, away and the asides' nudges are the live stream's. A person is never at
LiveKit until they join the call.

An aside is not a space. Since step 8 of the Names plan it is its own record, `asides` in `app.json`:
`{ id, members, origin, private, createdAt }`, where `origin` is the space it was pulled out of (null for a
private conversation started by invite) and `private` marks an off-the-record conversation. It holds a call and a chat:
no name, modules, layout or settings of its own. Spaces no longer carry
`ephemeral`, `origin` or `private`. `POST /api/call/join` accepts an aside's id as `space`, and so do the chat's own
routes; any other route under `/api/spaces/:id` (settings, modules, AI, commands) answers 404 "no such space" for one.

**An aside's chat** is its members' alone (GitHub #2244): the people in its record's `members`, not owners, the admin,
moderators, agents or the access key, whose requests get the 404 of an id that is nothing (`asideChatAccess()` in
`server/index.js`), and the live stream sends its chat events to those members only. It is held in the server's memory
(`new ChatHistory(null)`, `env.asideChat`), is never written to disk, is in no export, search or log, and goes with the
aside. A server restart empties it.

**How long an aside lasts** (`server/aside-life.js`, `env.asideLife`): until everyone in it has left. Leaving is an act:
`POST /api/asides/:id/leave`, or declining the invitation. Being Away, on another page, reloading or losing the connection
is not leaving. Someone who came and vanished (a closed browser, a lost network) is waited for 10 minutes; someone asked who
never came holds nothing open. After a restart everyone in its record is given the same 10 minutes. The sweep is `sweepAsides()`.

In an aside the page is a space's: the left nav with a temporary card in the space's place, the Conference layout with
the chat beside it, and no workspaces, modules or Configuration (`inAside()` in `public/space.js`; the words are in `public/private-call.js`).

- `GET /api/presence` answers who is online and where (`users`, `spaces`, `asides`, `activeSpace`, `ownerOnline`,
  and the environment's branding), from the live register and each page's own presence ping. LiveKit is asked only for
  the microphone and camera marks (`micOn`, `cameraOn`), and only while the register has someone on a call. A signed-in
  person, the access key (`?s=` or `x-stream-key`) or a guest's token (`?guest=`) may ask; anyone else gets 401
  "sign in first". `?space=<id>` answers `reactions` from that space's resolved list (the environment's, then its
  template's additions) instead of the environment's, for a reader that follows one person into their space (the OBS
  views). The access key may ask for any space; a signed-in person or a guest only for a space they may enter. An
  unknown id and no `space` give the environment's list, and a space the viewer may not enter, an erased one
  and an unknown id get the same answer, so the answer tells nothing about a space the viewer cannot see. The answer is filtered by membership ([plan-primary-nav](../plans/plan-primary-nav.md),
  decision 6, step 3): a viewer reads where a person is only for the spaces and asides the viewer belongs to: a
  member the spaces they are in; owners and the admin belong to every space and every aside. The rules are
  `presenceView()` in `server/presence-view.js` (the viewer is `presenceViewer()` in `server/index.js`), held by
  `tools/check-presence.mjs`.
  - Each user carries `online`, `present`, `space`, `callSpace`, `inCall`, `aside`, `asidePrivate` and `elsewhere`. Where a
    person is (`space`) and which call they are on (`callSpace`) are two facts: Away, a person stays on one space's call
    while they are in another, or on Home (`space: null`). `callSpace` is the id of that space or aside, told only to a
    viewer who belongs to it, else `null`; `inCall` is that it is the call of the `space` shown. A guest reads someone
    Away on their space's call as in that space:
    - in a space the viewer belongs to: `space` is its id, `aside: false`, `elsewhere: false`;
    - in an aside the viewer belongs to: `space` is the aside's id, `aside: true`;
    - in an aside pulled out of a space the viewer belongs to, but not the viewer's aside: `space` is that parent
      space's id, `aside: true`, `inCall: false`. `asidePrivate` says whether it is a private conversation, and
      nothing in the answer says who else is in it;
    - anywhere else: `space: null`, `elsewhere: true`, `online: true`, `inCall: false`;
    - in no call: `space: null`, `aside: false`, `elsewhere: false`, `inCall: false`.
    The viewer always reads their own place, and their own `callSpace`.
  - `spaces` lists every space, each with `mine` (whether the viewer belongs to it). `asides` lists only the asides
    the viewer belongs to, each record with `mine: true`.
  - `activeSpace` is the space the stream follows, or `null`. `null` means follow nothing: no owner is in a space
    or aside, or it is somewhere the viewer cannot see (a space they do not belong to, or an aside they are not in).
  - A guest reads only their own space: `spaces` holds it alone, `users` holds the people in it and its members
    (members who are not in it read `online: false`, `present: false`, with no place), and nobody else.
  - The access key (Coffee Pub Studio, OBS) reads everything, as before.

  `GET /api/status` is unchanged and still carries `asides` (the records), and `GET /api/spaces` lists spaces
  only. `online` means in a space. When LiveKit does not answer within two seconds, both routes answer with
  the marks off (GitHub #71; the client's timeout is in [architecture-environments](architecture-environments.md),
  "Call names"). The space page does not wait on presence: joining, a reload back into a space and the join screen
  go ahead with the spaces they already know, `loadPresence()` gives up after three seconds, and the next poll tries
  again (`public/space.js`).
- How a new space's workspaces first look is its template's `workspace`: `shared`, shared workspaces each with one of six shapes and a module id (or `null`, an empty area) for each of its areas, and `tabs`, the order of the tabs and which show ([plan-shared-workspaces](../plans/plan-shared-workspaces.md), decision 13). They are seeded once when the space is made (`Store#seedWorkspaces`); the stored form is in [architecture-environments](architecture-environments.md), "Templates", and the shapes in [architecture-canvas](architecture-canvas.md), "Layout shapes and the picker". The chat and the call are not in a shape: they are the column on the left. A space record carries no layout of its own and `PATCH /api/spaces/:id` takes no `opensWith`. Asides never carry it. The space still keeps `aiOff` (the space's **Use AI in this space** switch, stored as off), which until 2026-09-30 was dropped every time `app.json` was loaded.
- `POST /api/token` `{ role: 'viewer', space }` answers an OBS viewer's token, `{ token, livekitUrl, identity, call, spaceId }`, with the access key; 400 for anything else (a person's token is made only by `POST /api/call/join`) and 400 "say which `<space>`'s call to watch" when `space` is left out (`<space>` is the environment's own word for a space, built with `word('space')`), 503 with no call service. `POST /api/guest-join` `{ token, name }` answers `{ spaceId, spaceName, permissions, guest: { id, name, pass } }` and no LiveKit token; `pass` proves the guest's id and name to the live stream and to the call. No person's token is minted by entering a space, so nobody is at LiveKit until they join the call, and there is no `call` attribute any more.
- `POST /api/call/join` is asked by the page just before it joins the call, for the plan's calls cap. A signed-in
  person sends `{ space }` and must belong to it, or be an owner (left out, it answers 400 "say which `<space>`'s call to join", with the environment's own word for a space); a guest sends
  `{ guest }`, the guest link's token, in the body or as `?guest=`, and may send `space` only as that link's own
  space. It answers 200 `{ ok: true, token, livekitUrl, call }`, the call's token, the only one a person gets (a guest also sends its `pass`); 503 "voice and video are not set up on this server" with no call service, before anything else; 401 "sign in first"; 403 "voice and video are off" or "you can't join the call in this <space>" where the person may not, "you are not in that space", "that guest link is
  for another space", or the cap's sentence, "This <environment>'s plan allows N call(s) at once; one is running
  in <space>." The sentence names a space only to someone who belongs to it (`overCallsSentence()`); otherwise it
  reads "in an aside" (the `aside` word) or "in another <space>" (the `space` word). `POST /api/asides` uses the
  same sentence. 404 "no such space" or "that guest link is off or wrong". An aside's call is never refused here.
  How the cap counts is in [architecture-environments](architecture-environments.md), "Phases 2 to 5".
- `POST /api/asides` `{ with, private }` pulls people who are in the caller's call into a new aside and answers
  `{ aside }`, the aside's record. It answers 403 "asides are turned off" or "private conversations are turned off" (or the caller
  lacks the permission), 400 "pick someone to pull aside" or "you need to be in a call yourself to pull someone
  aside", 404 "`<name>` is not with you right now", 409 "`<name>` is not in the conference right now", 403 with the calls cap's sentence when the aside would
  start a call over the plan's limit (asked before anyone is pulled). It reads the live register, not LiveKit. With no call
  service every aside route answers 503 "voice and video are not set up on this server"; with the Conference off they answer
  403 "voice and video are off".
- `POST /api/asides/invite` `{ to }` makes a private aside for two and answers `{ aside, invite: { id } }` (the aside's record);
  `POST /api/asides/invite/:id/decline` answers `{ ok: true }` and takes the person who declined out of the aside.
- `POST /api/asides/:id/leave` takes the caller out for good and answers `{ ended }`, true when nobody is left in it: the aside
  and its chat are then gone. 404 for anyone who is not one of its members. Entering again before it ended undoes it. In
  `GET /api/presence` an aside's own members also read `came` and `left`, the keys of who entered it and who left.
- `POST /api/asides/recall` (an owner) ends private conversations the owner is not in: those pulled out of the owner's
  space, or with `{ invited: true }` those with no space (started by invitation). It answers `{ recalled }`, the number
  of them; 400 "you need to be in a space yourself to recall anyone", "nobody is off in a private conversation from here
  right now" or "no private conversation started by invitation is going on".
- `POST /api/asides/return` takes the caller, and the aside's other members, back to the space the aside came
  from and answers `{ space }`; 400 "you are not
  in an aside". When that space is gone, `space` is `null`, `aside-return` carries `spaceId: null`, and everyone in the aside
  goes Home and leaves the call (the page does not rejoin one).

The server tells the other people involved on the live stream (never LiveKit), on five topics: `aside-left`
`{ type, spaceId, by, name, declined }` to the aside's other members when one leaves or declines, `aside-pull`
`{ type, spaceId, byOwner, private, from }` to the people pulled, `aside-started` to everyone on the call the
aside was pulled out of, the people pulled included, `aside-recall` `{ type, spaceId, spaceName }` and `aside-return` `{ type, spaceId }` (before step 5a they carried `roomId` and `roomName`). The old
`/api/table...` routes answer 404 and the old topics are no longer sent.

`aside-started` is what lets the people left behind turn the tiles of those who stepped out into placeholders at
once, before the next presence poll. An ordinary aside's is `{ type, spaceId, members, private: false }`. A private
conversation's is `{ type, spaceId, private: true }` to its own people and `{ type, private: true }` to the others, with
no members: who is in it stays off the record, and the
page learns who stepped out from `GET /api/presence` (`aside: true`, `asidePrivate: true`), which it asks at once.
The space page reads a message without `private` as private, so it never names anyone by mistake, and keeps what
an ordinary aside's message said (`startedAsides` in `public/space.js`) for the placeholders, since presence tells
someone outside the aside only which space they stepped out of.

### Live streams and the back-forward cache

A browser holds about six connections to one site over HTTP/1.1. A page left by navigation and kept in the browser's back-forward cache used to keep its event streams, and the next page's own requests queued behind them. The rule: every script that opens a stream closes it on `pagehide` and opens it again on a `pageshow` with `persisted` true.

Where streams are opened:

- `public/brand.js`: the notifications stream (`/api/notifications/stream`), on every page. It closes at `pagehide`; on a restore it opens again, and its `open` catches up as after a dropped connection (modules, theme, mode), and the unread counts are asked for again.
- `public/space-live.js` (`openLiveStream`, used by `public/space.js`): the space's live stream. `suspend()` closes the connection and any retry timer, and `resume()` opens it again, with a new `ready`, which the page treats as any reconnect. A probe already in flight at suspend does not go on.
- `public/module-stream.js` (the hub, wired in `public/module-host.js`): the modules' stream. `suspend()` closes every connection, keeping the views joined, and `resume()` plans them again. The hub suspends only for a page that is kept (`persisted`), because a page that is destroyed must first let each module send its own leave. Each mount hears `lost`, so its module reads again at the next `ready`.
- `public/region-cut.js`: the progress stream of a map cut. It closes at `pagehide`, and a cut still running is followed again on restore.

`tools/check-stream-lifecycle.mjs` holds the rule: unit cases for the module hub and the space's live stream (suspend, resume, timers cancelled, no second source after a probe); a lint that fails when any file in `public/` calls `new EventSource(` without a `pagehide` handler; and a headless Chromium test with the back-forward cache on that goes to another page and back, asserts that every stream is closed at the restored `pageshow` and open exactly once after it (never more than on the first load), and that after six page hops in one tab Manage > Users draws its list within 5 seconds (the stall as first reported). The browser part mounts no module, so the hub is judged by its unit cases only. It says SKIPPED, not a pass, when there is no Chromium.

A call page restored from the cache may not say again that it is in a call; that needs LiveKit to try. Chrome usually does not cache a page that holds a WebRTC connection.

## Server log

Decided 2026-11-29 ([plan-server-log](../plans/plan-server-log.md)); built in seven steps. Before it, the only record of
a refusal, a failed sign-in, a GitHub link that stopped half way or a 500 was the container's output, which an owner cannot
reach. The server log is a kept record of those events that an owner reads in Manage and the host admin reads on the
console. Every line is also still said on the container's output.

**What is recorded.** One line for an event, never one for a request, written at the named places in `server/index.js`,
`server/environment.js` and `server/oauth.js`. Each line has an area (the code name; the page shows the word beside it)
and a level (`error`, `warn` or `info`):

| Area | Shown as | Lines |
|---|---|---|
| `github` | GitHub | A person's link or a repository link begun, back from GitHub, refused (each refusal page) and finished; a pull that failed (GitHub's status) and the first good pull after it; a change or read GitHub did not accept; a rate limit GitHub set, and until when. The fixed sentences are `GITHUB_SAY`. |
| `signin` | Sign-in | A failed sign-in only, never a success: a wrong password, a second step that ended or got a wrong code, a first-password link refused, a gone invite, a wrong guest link, the sign-in server's refusals, the host console's own refusals, and an address over a sign-in limit. The sentences are `SIGNIN_SAY`. |
| `refused` | Refused | Another site's write (`sameOriginOnly`, 403), a body over its limit (413), an address, an account or a module over a limiter (429). Not an ordinary 401 from a session that ran out, and not a 404. The sentences are `REFUSED_SAY`. |
| `server` | Server | Every 500 from the last-resort handler, and a 5xx that code answers after something failed (a file that could not be saved, a place search, the weather, a call change). The sentences are `SERVER_SAY`. |
| `modules` | Modules (the environment's word) | A module's server action that failed, a write on the server that failed, a listener or schedule that threw, a live stream's listener or access check that failed. The sentences are `MODULE_SAY`. |
| `storage` | Storage | A data file that could not be read (moved aside, over its size cap, read as empty, or not used), a write the disk refused (full, or the folder not writable), the agents' log failing to write, and the one line "Today's log is full; later lines are dropped." The sentences are `STORAGE_SAY` in `server/server-log.js`. |
| `startup` | Start | The start line (the version, and LiveKit, the GitHub app, `BASE_DOMAIN`, agents, set-up agents and agreements as on or off, never a value), each configuration warning or refusal said at start (`START_SAY` in `server/index.js`, a few in `server/environment.js`), a start that stops, and a restore of an environment. |
| `page` | Page | A page of ours that a browser blocked from loading in a frame, or a resource its policy blocked (see "A page the browser blocked" below). |

**What is never recorded.** A token of any kind (session, access key, agent, GitHub, the app's key), a sign-in code, a
`state`, a link's completion secret, a password, a second-step or recovery code, a module's secret, an AI key, a cookie,
a header, a request body, a query string, the path that was asked for, the username typed, a name, an e-mail address, a
GitHub login or id, a message's text, an object's content and a file's name. The `reason` is a fixed sentence from code.
The one free text is `detail`: an error's kind, its code and its message with anything it quotes taken out
(`errorDetail`), then through `scrub()`, which replaces anything shaped like a token (`gh[pousr]_`, `github_pat_`,
`Bearer` and `Basic` values, a JWT, a run of 32 or more hex or base64 characters), a query (`?` and after), `code=`,
`state=`, `password`, an e-mail address and a URL's userinfo with `[removed]`, and cuts it to 200 characters. A line
written for a start or storage failure never holds a variable's value, a path or a key; the data file it names is shown
inside the data folder only.

**The record.** One JSON line, built from named fields only (`ServerLog.writeLine`), each cleaned:

`{ at, ref, area, level, env, who, role, method, route, status, reason, detail, space, module, addr, count }`

- `at` is the time, and each line is later than the one before. `ref` is a reference of 6 characters from
  `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no 0, 1, I or O), made for the line.
- `env` is the environment's slug: `''` on a single install and `host` for the host's own lines. `who` is an account key,
  never a name, and `role` the role it had then (`admin`, `owner`, `moderator`, `member`, `guest`, `agent` or `setup`),
  else null.
- `route` is the route's pattern, or for a path no route matched the fixed shape that `refusedRoute` gives it from the
  app's own route words, as the agents' log writes it; never the path asked for or a query. `method` and `status` are
  those of the request, or for a pull the status GitHub answered. `space` and `module` are safe ids only.
- `count` is on the first line after a run of repeats: how many like it were left out in the minute before. The same
  area, level, reason, route, space and person (or address, or module) within a minute are written once and the repeats
  counted. A `storage` or `startup` line is told apart by its detail as well (which file, which part), and a `page` line
  by its detail and not by who sent it. The exception is a GitHub link's `info` steps (begun, back, install back,
  repositories read or sent on, linked or followed): they are written with `fold: false`, so each attempt reads start to
  finish, up to `UNFOLDED_MAX` (20) such lines a minute for one person or address; after that they fold too. Failures,
  refusals and limiter lines fold as before.

**The ref, and the address tag.** A person who meets an error needs something to quote. The plain refusal pages (the
GitHub link's, the sign-in server's, the Design System sources' plain 500) end with a line "Reference: K7Q2MX", and the
last-resort 500 answers `{ "error": "server error", "ref": "K7Q2MX" }` (a failed file save does too). The shared pieces
(`api()` in `public/brand.js`, the SDK's errors in `public/sdk/host.js`, the module bridge in `public/module-host.js`
and the share page) add " Reference: K7Q2MX" once to the text of a failed call, so a toast shows it. A reference of any
other shape is ignored. The log's search takes the reference alone or as the page shows it ("Reference: K7Q2MX").
`addr` is a tag of the address a request came from: an HMAC (SHA-256) of the day and the address, made with the server's
session key, written as 8 characters. One address has one tag for a whole UTC day and another the next day, and the tag
cannot be turned back into the address without the key. The address itself is never kept, so repeated failures from one
place show without anyone being named. A line with no valid address has no tag.

**Where it lives, and the limits.**

- A folder of day files, `server-log/<YYYY-MM-DD>.jsonl` (UTC days, one JSON line each, mode `0600`), in the
  environment's own folder: `DATA_DIR/server-log/` on a single install, `DATA_DIR/environments/<slug>/server-log/` for an
  environment. On a host with environments the host's own lines (the start, the configuration, the console's sign-in, the
  product host's back address when a link names no environment, a 500 outside any environment) go to `DATA_DIR/server-log/`.
  A line about a link that names an environment goes to that environment's log, so its owner sees their own link.
- A day's file is deleted whole when it is older than 30 days. A day's file stops growing at 2 MB: the first line refused
  writes one `storage` warning, "Today's log is full; later lines are dropped.", and later lines go to the container's
  output only. One log is at most about 60 MB. A read takes at most the last 8 MB of a day's file. The repeat map is
  bounded at 10,000 keys. The limits are fixed in code; there is no setting.
- `DayFolder` in `server/server-log.js` is the one way to keep a day log: the agents' log (`server/agent-log.js`) keeps and
  pages its day files through it too. A write is one `appendFileSync` of under 500 bytes, at the named points only;
  nothing runs on an ordinary request. A failure to write is said once on the container's output, not on every line,
  and never stops the server.
- The environment's export leaves `server-log/` out, and a restore ignores one in an owner's copy, so a copy cannot plant
  lines. The host's backup keeps it (`server/environment-export.js`), as it keeps `agent-log/`. A restore keeps the
  environment's own `server-log/` (see [architecture-environments](architecture-environments.md), "The server log in a
  copy and a restore").

**The start: held, then open.** The host's log is made before the first start line, in a holding mode: its lines are
said on the console at once and kept in memory (at most 500) until `startLog.open()` runs (`server/index.js`), which
makes the folder, checks that it can be written, and writes the held lines. A start that stops (`stopStart`) writes its
lines only into a log folder that is already there, so a start that stops leaves a new data folder as it was. When the
folder cannot be made or written (a file where the folder should be, no right to write), the server says once, "The
server log cannot be written (server-log in the data folder, ...), so its lines go to the console only.", and keeps
running with the container's output as the only record. A single install's one environment uses this same log and folder.

**Who reads what.** The host admin reads the host's lines and every environment's, on the console (`GET
/api/host/server-log`); the lines hold account keys and roles, never names. An owner, and on a single install the
server's admin, reads their own environment's lines only, in Manage (`GET /api/server-log`), and sees each person by their
display name as it is now, looked up when the page draws, with the key under it. Moderators, members, guests, agents and
set-up agents read nothing: the routes refuse them. The routes are in
[architecture-environments](architecture-environments.md), "The host API: environments". The two pages draw the list with
one module, `public/server-log-view.js`, so a fix lands once: a level switch, an area and a search, a count,
**Refresh**, **Copy for support**, the lines as a table, and **More** for the next 100.

**A page the browser blocked.** The server cannot write a line for a page the browser stopped before it ran. Two things
cover it. The flow's own lines do: a link that has a "begun" line and no "back from GitHub" line stopped between GitHub
and our back address. And the browser reports: the framing policies of the app shell and of the pages our own frames hold
(`NOT_FRAMED` and `FRAMED_HERE` in `server/index.js`, and the sign-in server's pages) name `report-uri
/api/page-report`, so a browser that blocks one of them posts what it blocked to `POST /api/page-report`
(`server/page-report.js`), with no script on the page. Only three things of a report are kept: its kind (a frame block,
or another blocked resource), the directive from a fixed list, and the route shape of our own page; never a query, a
hash, a host, the referrer or a script sample. A report about a page on another host is read and dropped. The plan chose
`report-to` with a `Reporting-Endpoints` header; in headless Chromium 158 a frame block sent nothing through that, and
only `report-uri` reported it, so the policies use `report-uri`. The route still reads the Reporting API's body
(`application/reports+json`) too. It does not cover the browser's own safety pages or an extension's blocks.

## Hosting

`docker-compose.yml` has two services, meant to be pasted into Container Station. `chameleon` is the app (container `chameleon-app`) and is all
that most things need; `livekit` is the part you add for voice and video. The app starts without it: leave out the
`livekit` service and the three `LIVEKIT_` settings (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_HOST`;
`LIVEKIT_API_URL` is optional too) and it logs "No LiveKit: voice and video are off." instead of refusing to start. If
only one of the two keys is set it says which is missing and starts the same way. Then `branding().callService` is
false, the call's routes (`POST /api/call/join`, a viewer's `POST /api/token`, mute, the asides) answer 503 "voice and
video are not set up on this server", the Conference can't be switched on (`PATCH /api/settings` answers 503), and the
pages hide the call, the Conference and asides; Manage > Modules says "Voice and video are not set up on this server"
with the switch off. `livekit` is from the
official image, configured entirely through an environment variable (keys, TURN, ports 7880 for
signaling, 7881 TCP and 7882 UDP for media, 3478 for TURN), and `chameleon`, the Node app from
`ghcr.io/coffee-pub-studio/coffee-pub-chameleon`, built by GitHub Actions. A reverse proxy terminates TLS for both
hostnames, because browsers only allow camera access over HTTPS.

**The address a request came from.** `TRUST_PROXY_HOPS` (default 1; a whole number of 0 or more, else a line in the log and 1) is how many reverse proxies stand in front of the container, and is given to Express as `trust proxy`. `req.ip` is then the address the nearest trusted proxy saw, never the leftmost `X-Forwarded-For` entry, which the client writes; `X-Forwarded-Proto` and `-Host` (`req.protocol`, `req.hostname`, so `BASE_DOMAIN`'s host matching) are read only from a trusted proxy's connection. Every limit by address (sign-in among them, and guests in chat) counts by it. With `0` the connection's own address is used. The share links of a library ([api-modules](../api/api-modules.md), "Share links") are the one public route that depends on it most: their limits on wrong passwords count by this address, so the number must equal the proxies actually in front of the container (`0` when it is reached directly). Too high lets a visitor write their own address and dodge the limits; too low gives every visitor the proxy's address, so they limit each other. It used to be `true`, which let a client choose its own address. `LIVE_STREAMS_PER_PERSON` (50), `LIVE_STREAMS_PER_GUEST_LINK` (25) and `GUEST_CHAT_POSTS_PER_MINUTE` (20) are the limits on the live stream and on a guest's chat ([api-modules](../api/api-modules.md), "The live stream"); a value that is not a whole number above 0 means the default. All four are commented examples in `docker-compose.yml`. `LIVE_STREAMS_PER_PERSON` and `LIVE_STREAMS_PER_GUEST_LINK` were `CHAT_STREAMS_PER_PERSON` and `CHAT_STREAMS_PER_GUEST_LINK`; the old names are not read. `CHAT_PICTURE_MAX_MB` (default 3) is the most one chat picture may weigh.

**Frames.** The app page (`/space.html` and `/`) answers `frame-ancestors 'none'` and `X-Frame-Options: DENY`. The pages our own frames hold answer `frame-ancestors 'self'` and `SAMEORIGIN`, and a framed request that would have redirected into a refusing page gets a short page and its status instead; the list and the exceptions are in [api-modules](../api/api-modules.md), "Behavior to rely on".

`MAP_IMAGE_MAX_MB` (default 100, in `docker-compose.yml` as a commented example) is the most a picture map file may weigh, in megabytes: the upload route for a module's picture map stops at it ([api-modules](../api/api-modules.md), "Picture maps"). A value that is empty or not a positive number means 100. It is a limit on one file, not on the data folder; a restore refuses more than 500 MB in all ([plan-map-image](../plans/plan-map-image.md), decision 6).

Bandwidth is the real sizing number: eight players at 720p is roughly eight times 1.5 Mbps in and about
eight times seven times 1.5 Mbps out at the server. Player quality is capped by an owner's setting.

## Email and notices of access

Chameleon sends email for one purpose so far: to confirm a person's own address. The service is `server/mail.js`; the notices of access are `server/added-notices.js`. This section was written from the code (read, not run); `tools/check-mail.mjs` and `tools/check-added-notices.mjs` cover them, and neither was run for it.

**Configuration** is two environment variables, read once at start and the same for every environment: `SMTP_URL` (the mail server, `smtp://user:password@host:587` or `smtps://user:password@host:465`) and `MAIL_FROM` (the address messages are sent from). With both set and valid, email is on. With neither, or with only one, or a value that is not an address, email is off: nothing is ever sent, the routes below answer 409 "Email is not set up on this server.", and everything else works as before. The start line says "Email is on (<host>)" or "Email is off" and never the user or the password. The mail library, `nodemailer`, is loaded only when email is on. `docker-compose.yml` does not list the two variables yet.

**What is sent.** Plain-text messages, one kind today: the message that asks a person to confirm their email address (`PUT /api/me/email`, [api-modules](../api/api-modules.md), "A person's own email address"). A message goes from "<environment name> via <product name>" at `MAIL_FROM`, with the first owner's confirmed address as Reply-To when an owner has one. Every header value is checked for line breaks; a value with one is refused, never cleaned. The links in a message are signed tokens that are not stored: an HMAC under a key made from the environment's session secret, naming the purpose (`confirm`, which lasts 24 hours, or `off`, 60 days), the environment, the account and a hash of the address (never the address). A token is no good for another purpose, environment, account or address. Nothing is sent to an address before its owner has confirmed it. Messages are limited in memory (a restart starts the counts again): 20 a day to one person, 500 a day to one environment, 3 confirm messages an hour to one person, and at most 5 a day to one address across the server (past which the message is quietly not sent, so no answer tells whether an address is known).

**Not built yet.** The gathering of unread notices into one email after 10 minutes, the mail queue, a Notices section on the profile page, and the "named on an object" notice are still plan ([plan-added-notices](../plans/plan-added-notices.md), steps 2, 3, 4, 6 and 7). Until then the switches in `PATCH /api/me/notices` are kept and read back but no notice goes by email.

**Notices of access.** When a person is added to a space, taken off one, or has a role changed (made or unmade a moderator, made an owner or a member), `server/added-notices.js` says who is told and what, and each route that made the change hands the answers to the bell (`tellAdded` in `server/index.js`). The module is pure: it reads and writes nothing. Never told: the person who made the change, an agent, a host admin's stand-in, a demo account and an account that is gone. A bulk add is one notice for each person. The space's name goes only to a person who is a member now (added, role) or was a moment ago (taken off). A newer notice of the same kind about the same space replaces an older one; an "added" notice leaves the bell once the person is no longer a member, a "taken off" notice once they are one again, and a role notice once the role no longer matches (`noticeIsSettled`). A failure to tell is logged and never fails the change. The words come from the environment's words (space, moderator, owner, member): "You were added to <space>", "You were taken off <space>", "You are now a moderator in <space>", "You are no longer a moderator in <space>", "You are now an owner of <environment>", "You are now a member of <environment>".

## Files on disk

Every file the server writes under `DATA_DIR` or `VAULT_DIR` is mode 0600, and every folder it makes is 0700, so another account on the same machine (a NAS's other users, another container mounting the same volume) cannot read them. Every store writes through `server/private-files.js` (`writePrivate`, `appendPrivate`, `privateStream`, `copyPrivate`, `movePrivate`, `makePrivateDir`, `keepPrivate`): a file is written to a temp file beside it (0600 before anything is written) and renamed into place, so a crash leaves the old file or the new one. Only the mode is set; what is stored does not change. Files written before this change keep their mode until they are written again (nothing is tightened at start), and a folder that already exists, such as the data volume's own root, keeps its mode. On a filesystem that ignores modes (Windows, some network shares) a refused change of mode is let go and the write still happens. `tools/check-data-modes.mjs` checks the stores ([plan-storage-scheme](../plans/plan-storage-scheme.md), step 1). The host console's own pages and API answer with the same no-frame headers as the environment's app page (`X-Frame-Options: DENY`, `frame-ancestors 'none'`), set once where a request reaches the console; `tools/check-host-console-frames.mjs` checks it.

## The phone

What is built of [plan-phone-app](../plans/plan-phone-app.md), read as code and not tried on a real phone:

- **What kind of screen** (`host.screen`, in `public/sdk/host.js`). One rule gives five facts: `width` (`compact` at 640px and narrower, or a touch screen held sideways at 500px tall or less; `medium` to 900px; else `wide`), `touch` (the main pointer is a finger), `hover`, `installed` (opened from the home screen) and `orientation`. It is never read from the browser's name. A module in a frame cannot read the top page, so the page that hosts it (`public/module-host.js`) answers for it, and the module gets the top page's width class, not its frame's. The same rule is `window.hostScreen` for the host's own pages, and the stylesheet's rules are `max-width: 640px`, `pointer: coarse` and `hover: none`. A tap area is 44px on a touch screen. The contract for modules is in [api-module-sdk](../api/api-module-sdk.md), "The screen".
- **One history entry for each sheet** (`public/sheet-history.js`). On a compact screen every sheet, menu drill-in and picker pushes one entry when it opens, so the back gesture, Android's back button and the page's Back close it; closing it by its own control goes back one entry. A module never touches `history`: its sheets reach it through the host (`sheet.open`, `sheet.close`, `sheetback`). Wider than a phone nothing is pushed. The exception is `wide: true`: Profile, Manage, Home and the places (Calendar, To-do, Map) open over a space with an entry at any width, so the browser's Back closes them and keeps the call instead of leaving the project page (#2047).
- **What a module is on a phone** (`surfaces.phone` in its manifest, checked at install in `cleanPhone`, `server/modules.js`; [api-modules](../api/api-modules.md), "Module manifest"). `GET /api/modules` reports it as `phoneMode`, `desktop` when a manifest declares nothing. On a compact screen a `desktop` module is left out of what the canvas offers (`leavesOut` in `public/canvas.js`), and a link to one shows "This opens best on a bigger screen. Open it on your computer." (`hostPhone.draw`, one card for every page that hosts a module, drawn by the canvas and by a module's own page, `public/module.js`) with **Copy link** and **Share** (only where the browser has it). **Send to my computer** is built into the card but not offered yet: it waits for a server route that leaves a notice for the person themselves. Every bundled module declares a mode.
- **The shared phone pieces** (the Phone family of the Design System, [design-theme](../designsystem/design-theme.md)): the action bar (`.sdk-actionbar`, with `.sdk-actionbar-foot` as a full-screen sheet's foot), the bottom sheet (`.sdk-bottom-sheet`), the banner edge to edge (`.sdk-banner-full`), "Not sent" on a chat message, and the offline banner (`window.hostOffline.mount(topBar)`, which says "You're offline. Changes will not be saved until you're back." with the age of the page and "Back online." for three seconds; the space page mounts it; `tools/check-offline-banner.mjs`).
- **A template's phone block** (`phone: { bar, lead, add, hide }` in a template, checked in `server/templates.js` and answered by `Store#lookOf`): `bar` is 1 to 4 modules, `lead` is `next`, `needs` or `on`, `add` is up to 6 entries written `module.action` that the module's manifest lists in `surfaces.phone.add`, and `hide` is a list of modules. The Travel and Project templates carry one. No page reads it yet: the phone's app bar, Inbox and quick add (steps 6 to 8 of the plan) are not built.
- **The installable web app.** `GET /manifest.webmanifest` (no sign-in) answers the environment as its own app: `id`, `start_url` and `scope` `/`, `display` `standalone`, its name and a short name, the theme's own page and top bar colours for the default mode as `background_color` and `theme_color`, and icons (the environment's own icon first with no maskable one when it set one, else the product's mark as a maskable icon at 192 and 512 pixels, plus the ordinary ones), and two shortcuts, **Today** and **Home**. Every signed-in page and the sign-in pages link it, with the home-screen icon and a theme colour; a guest's pages and the host console link none. The service worker (`public/sw.js`) holds nothing: it only lets the app install. `tools/check-manifest.mjs` checks the pages, the answer and every icon it names. "Add" and "Inbox" shortcuts come with those pages.

## Design rules

- **A list is not an editor.** A list shows what exists and lets you pick one; editing happens on a page about
  that one thing. People (`/profile/<key>`) and spaces (Configuration, `/?setup=<id>`) work this way: their Manage tabs are a
  roster of a picture, a name, a status line and a link. Keep new admin surfaces to this shape rather than growing
  an inline editor on a list; the two earlier ones scaled badly enough to need rebuilding.
- **Picture slots.** A picture a person sets is a `.slot` holding `.slot-pick-wrap > label.slot-pick >
  input[type=file]`, and a page with slots imports `/slot-paste.js` from its own module script. That one import
  gives every slot on the page, including ones drawn later (it watches the page), a paste by Ctrl+V or Cmd+V
  while the slot has focus, a **Paste** button where the browser offers `navigator.clipboard.read` in a secure
  context, Enter and Space to open the file chooser, the "Paste or click to choose" hint, and a name for screen
  readers. A pasted picture is put into the slot's own file input and a `change` event is sent from it, so the
  page's existing upload handler, limits and messages apply unchanged. A slot that is `.still`, disabled, hidden
  or in a disabled fieldset takes no paste and no focus; a paste in a text field is left alone. The name is the
  slot's `data-slot-name` (level words in braces are filled from the environment's words, `fill()`), or else its
  caption (a `<span>` in the `.slot`, outside the picture) followed by "picture", after the name of each
  `data-slot-group` it sits in, outermost first; an empty `data-slot-group` takes its group's first heading.
  `tools/check-slot-names.mjs` (in `npm run check`) reads the pages' markup and fails a slot with neither a
  `data-slot-name` nor a caption, a `.slot` holding more than one picture, a picture outside a `.slot`, and a
  page with slots whose script does not import `/slot-paste.js`.

## Development

```bash
npm install
LIVEKIT_HOST=localhost:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=... \
ADMIN_LOGIN=gm ADMIN_PASSWORD=secret npm run dev
```

Data goes to `./data` unless `DATA_DIR` says otherwise. `LIVEKIT_API_URL` overrides the HTTP address used
for the LiveKit server API when it differs from the WebSocket host. `npm run check` syntax-checks every
script; `npm run check:docs` checks the documentation structure.

**The core checks lane in CI.** `.github/workflows/core-checks.yml` runs on every pull request that touches `public/`, `server/`, `modules/`, `tools/` or the package files, and by hand. It is a short lane of checks that need no browser, no LiveKit and no running server, about a minute in all: syntax, the generated design system sources, system CSS, modules, catalog, module versions, clear and undo, destinations, space erase, names, no outside addresses in module code, third-party licences and vendored file hashes. Each check is its own step, so a failure names itself, and every step runs even when an earlier one fails. It is the second lane beside `design-check.yml` and `route-table.yml`; the full suite (`npm run check`) is not run there, only at release prep. It does not run `check-closed-space`, `check-template-switch`, `check-environment-export` or `check-action-bar`, which still need a person or the project manager to run.

**The module lane.** `npm run check:module -- <id>` (`tools/check-module.mjs`) runs the checks for a change confined to one bundled module, one after another, each in its own process: first the core lint that reads module sources (syntax, versions, manifest rules, guards, layout, raw colours, names, spacing, radius, type scale, icons, the shared tokens, and that `sources.js` is unchanged), then that module's own tests, `modules/<id>/test/*.mjs`, then the older `tools/check-<id>.mjs` and `tools/check-<id>-*.mjs`. A module's own checks live in its `test/` folder: `tools/check-module-tests.mjs` runs every module's tests, and `npm run check` runs it once, so a new test needs no new line in `package.json`. A `test/` folder is not module code: it is not in the module's zip (`server/module-build.js` builds from `module.json` and `src/` only), not in the version fingerprint (`tools/check-module-versions.mjs`), and not scanned as shipped source by the style checks. Run as root in a container, `check-names` fails two `--migration` cases that need a non-root user; that is not a defect.
