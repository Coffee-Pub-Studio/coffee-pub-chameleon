# Environments Architecture

**Audience:** developers changing `server/index.js`, `server/environment.js`, `server/host-registry.js`, `server/domains.js`,
`server/migrate-names.js`, or adding a new module-level singleton to the server.

What this is for and the decisions behind it are [plan-environments](../plans/plan-environments.md) (phases 1 to 5
are built; the plan was written as "tenants" and renamed with the [Names plan](../plans/plan-names.md)). This document is what you can only learn from the code: how the seam actually
works, and the one thing to get right whenever you touch it.

## The seam, in one sentence

Every request resolves one *environment* (a built set of `store`, `modules`, `moduleData` and the rest, all from
one data directory) before any route handler runs, and every handler keeps reading those names exactly as it
always has -- because the names are no longer the real objects, they are Proxies that forward to whichever
environment the current request resolved.

## `server/environment.js`: what an environment is

`buildEnvironment(dataDir, { slug, admin })` is the whole of what server startup used to do at module scope:
constructs `Store`, `ModuleManager`, `ModuleHooks` and the rest from one directory, wires the event listeners
that turn a change into an activity-log line, starts that environment's own `ModuleHooks` 10-second poll, and
(for the default environment only) makes or resets the server's admin from `ADMIN_LOGIN` and `ADMIN_PASSWORD` (see "Roles" below). It returns a plain object
with one property per service. Nothing here is a Proxy -- these are the real instances.

Three things it does **not** build, because they are the host's, not any one environment's: the LiveKit
`RoomServiceClient` (one call service, shared -- see "Call names" below), the Font Awesome Pro
override (`DATA_DIR/fontawesome-pro/`, a host-level admin asset the migration never moves), and the flight
schedule (`DATA_DIR/flight-schedule.json`, built once in `server/index.js`, learned from every environment's saved
flights and in no environment's export or backup; see "Flight lookup" in
[architecture-modules](architecture-modules.md)).

Calendar addresses are an example of data that is each environment's own ([plan-space-calendars](../plans/plan-space-calendars.md)): a person's everything address (`user.calendarFeed`), their address for one space (`user.spaces[<space id>].calendarFeed`) and the published calendar's (`settings.publishedCalendarFeed`) are hashes in that environment's `app.json`, as is a space's `publishCalendar: false`, and `GET /feed/<token>.ics` looks a hash up only in the environment the request reached (`findFeed()` in `server/index.js`, through the Proxy), so one environment's address is a plain 404 at another, on a single and a hosted install alike; the reads-per-minute count is keyed by the environment's slug and the hash. See "Calendar feeds" in [architecture-modules](architecture-modules.md).

`flushEnvironment(env)` writes the four things under the seam that only debounce rather than writing
synchronously on every change (`chatHistory`, `ai`, `geocodeCache`, the activity log). Called on process exit
(every built environment) and before a backup or a restore (that one environment, so nothing recent is missing
from the zip, or overwritten by a stale in-memory copy right after).

An environment's own name is its `environmentName` setting (the author's call; `serverName` before step 5a). `environmentFor()` in `index.js` runs one
check every time it builds an environment, not just the first: still on the shipped sentinel default ("Coffee
Pub Tavern", `UNNAMED_ENVIRONMENT` in `server/store.js`, from before an install's name was ever set, or before the setting existed at all) means the
default environment gets the product name (`PRODUCT_NAME`, or the default when it is blank) and a hosted environment gets `hostRegistry.findEnvironment(slug).name`, written with
`store.updateSettings`. The same check covers a brand new environment (still on the sentinel right after
`buildEnvironment`) and an old one catching up on its next start after skipping a few versions -- one code path,
not two.

## `server/index.js`: the Proxy and the door

```js
const envContext = new AsyncLocalStorage();
const environments = new Map(); // slug ('' for the default) -> a built environment

function proxyFor(name) {
  // every trap resolves envContext.getStore()[name] and, for a method, binds it to the real instance
}
const store = proxyFor('store');
const modules = proxyFor('modules');
// ...one per name buildEnvironment returns
```

`proxyFor` is generic: it works the same way for a class instance (`store`), a plain `Map` (`presence`), or an
`EventEmitter` (`inviteEvents`), because the only thing it does is forward every property access to
`envContext.getStore()[name]` and, when the value is a function, `.bind()` it to the real object first --
without the bind, `store.someMethod()` would call the method with `this` set to the Proxy, not the real `store`,
and it would break.

The "door" is one middleware, registered right after `express.json()`, before any route:

- **No `BASE_DOMAIN`:** `app.use((req, res, next) => envContext.run(environmentFor(''), next))`. Every request
  gets the one environment. This is the whole of the several-environments machinery's effect on a self-hosted install:
  one extra `AsyncLocalStorage.run` wrapping every request, resolving to the same environment every time.
- **`BASE_DOMAIN` set:** the hostname picks one branch, in this order (`server/index.js`, "the door"; the
  settings are read by `domainSettings()` in `server/domains.js`, [plan-domains](../plans/plan-domains.md)):
  1. `admin.<base>`, the console host, dispatches to `hostRouter` (a separate `express.Router()`, never mounted
     on `app` directly, so a request there can never fall through to a route that needs an environment). The
     console is always at `admin.<base>`; there is no setting to move it.
  2. The **product host** serves one page, the start page (`public/start.html`, `start.js` and `start.css`, see
     "The start page" below), for `/`, and a short allowlist of other paths (`PRODUCT_HOST_PATHS`: `/start.css`,
     `/start.js`, `/theme-head.js`, `/style.css`, `/theme.css`, `/img/site/icon`, `/favicon.ico`, `/api/product`,
     `/api/product/environment`, `/api/product/address`, `/api/product/signup`, and `/fa/*`, `/fonts/*` and
     `/assets/images/brand/*`), beside the design system pages and the SDK as static files. The product host is
     `PRODUCT_DOMAIN`, or the bare `<base>` when that is unset or equal to the base. No environment is ever
     resolved there, so `siteIcon` falls back to "nothing set" when `envContext.getStore()` is empty, the same as
     any environment that has not set its own (that bundled default, and the one `/manifest.webmanifest` offers
     alongside any environment's own custom icon, is `public/assets/images/brand/brandmark-color.png` -- the one
     file a rebrand replaces, not a copy of it). `/theme.css` there sends the bundled default theme, light and
     dark (`DEFAULT_THEME`), since there is no owner's theme to follow. There are no use pages: `/travel` and
     `/games` answer 404 like anything else on that host.
  3. A hostname under `PREVIOUS_BASE_DOMAINS` gets a 301 to the same path at the current base. It comes after the
     product host, so an old base that is now the product host is never redirected.
  4. The bare `<base>`, when the product host is elsewhere, gets a 302 to the same path and query at the product
     host, the request's port carried through (`redirectToHost()`).
  5. `<slug>.<base>` resolves that slug's environment the same way the no-base-domain case resolves the default
     one.
  6. Anything else is a plain 404.

  The two redirects and the sign-up answer carry the port the same way (`requestPort()`): behind a proxy it
  is implicit, in local development it matters.

  **The default logo** (Thomas, 2026-11-19). Where an environment shows its logo (the top bar's logo box, the sign-in pages), an environment that has not set its own shows the product's mark, `public/assets/images/brand/mark.svg` (`mark-dark.svg` on a dark page); the owner's own logo replaces it once set. The top bar used to show the environment's home icon there when no logo was set.

  **The settings.** `PRODUCT_DOMAIN` is a host name, lower-cased: no scheme, no port, no path. A value that is
  not a host name logs a line and is ignored (the start page stays at the base). It equal to `admin.<base>`
  stops the start. `RESERVED_SLUGS` is a comma list of names. Both are ignored without `BASE_DOMAIN`, with one
  start line naming those that were set. Nothing about them is written to `host.json`; they are read on every
  start. The start line names the console host and the product host.

  **Reserved names.** `isReserved(slug)` in `server/host-registry.js` is true for the built-in `RESERVED_SLUGS`
  set (`www`, `api`, `host`, `admin`, `mail`, `smtp`, `imap`, `pop`, `pop3`, `ftp`, `ns1`, `ns2`, `static`, `cdn`,
  `assets`, `app`, `status`, `support`, `help`, `blog`, `docs`, `livekit`, `turn`, `stun`, `console`, `signup`,
  `login`), for the `RESERVED_SLUGS` setting's names, and for the automatic labels: the first label of
  `PRODUCT_DOMAIN` and of `LIVEKIT_HOST` when each sits directly under the base (`setReservedNames()`). It is
  checked **only where an environment is made**: `addEnvironment()` (so the console's create form and sign-up) and
  `MIGRATE_ENVIRONMENT_SLUG`, with a 400 `"<slug>" is reserved. Pick another.` It is not checked in `cleanSlug()`,
  which also runs when `host.json` is read, so a name reserved later never drops an existing environment: it keeps
  working, and the start logs once per such environment that it "is now reserved". The one start check is
  that `PRODUCT_DOMAIN`'s own label, when directly under the base, is not an existing environment's slug (the
  start page would hide it); the start stops with a line naming it. All of these checks run before `host.json`
  is written.

  `PRODUCT_NAME` (default "Coffee Pub Chameleon") and `CONTACT_EMAIL` (default none) are
  configuration, never code -- `GET /api/product` (registered on
  both the main app and `hostRouter`, never behind a session) answers `{ name, productShortName, contact, baseDomain, productDomain, version, signup, plans, templates, productSiteUrl }`
  wherever it is reached; `productDomain` is the product host (`PRODUCT_DOMAIN`, else the base), null without a base domain. `PRODUCT_NAME` unset, empty or only spaces means the default, everywhere: `productName()`
  in `server/product-name.js` is the one rule, and `DEFAULT_PRODUCT_NAME` there is the only place the default is
  written. `PRODUCT_NAME` holds the full name; `shortProductName()` in the same file derives the short form by dropping a
  leading "Coffee Pub " (any letter case), so the default's short form is "Chameleon", and a name without that prefix, such as a
  branded "Travel Pub", is its own short form and shows everywhere. The short form is `productShortName` in `GET /api/product`,
  `/api/branding` and `/api/host/settings`. Titles, sign-in, first mentions and the About tab use the full name; running text
  uses the short one. An environment that already stored a name keeps it, and the About tab prints the name once (it no longer
  adds "A Coffee Pub product"). A compose file that still sets `PRODUCT_NAME: "Collaborator"` overrides the default and keeps
  the old name on a new install: change it to the new name. The pages write no name of their own: they start with none and fill it in from branding. `version` is
  the package version and the first seven characters of `APP_REVISION` (`v0.4.0 (1a2b3c4)`), which the Dockerfile
  sets to the commit the image was built from (`dev` when unset). It was `TAVERN_REVISION`, which is no longer read;
  only the Dockerfile ever set it.
  Identifiers (file formats and their markers, fenced blocks, stored keys, cookies, environment variables) are
  named by kind, never by the product ([plan-kind-names](../plans/plan-kind-names.md)), and
  `tools/check-names.mjs` fails on a product name written into the code (see "The product name guard", under
  "The Names migration" below; the formats are in [architecture-modules](architecture-modules.md), "The objects
  format", and [architecture-overview](architecture-overview.md), "Themes").

A start without `BASE_DOMAIN` on a data folder that already belongs to a hosted server (it has `host.json` or an
`environments/` folder) stops before anything is written: `refuseHostedDataWithoutBaseDomain()` in
`server/index.js` logs "This data folder belongs to a server with environments: set BASE_DOMAIN." and exits
with code 1. Without it, such a start built a second, empty single-environment install (`app.json`, `chat.json`,
the AI files, `secrets.key`) beside the environments, and every later start with `BASE_DOMAIN` refused (GitHub
#90). `tools/check-host-registry.mjs` covers it.

**The start page.** `/` on the product host is the start page, the only page it serves. It is the product's front
door: a person types the address of their environment and goes to its sign-in. Its parts, top to bottom
(`public/start.html`, `start.js`, `start.css`):

- **The header.** The studio's: the mark, the lockup (the studio's name, then the product's name in coral), a round
  light and dark button, and, when `PRODUCT_SITE_URL` is set, **Support** and **Find Out More**. It stays at the top
  while the page scrolls.
- **The hero.** The badge **Private Beta**, the product's name, one lead paragraph, the line "Your own environment at
  `yourname.<base domain>`" and, when `PRODUCT_SITE_URL` is set, **Request an Invite** (the studio's contact page),
  beside a drawing.
- **Find your environment.** The address is typed, with the base domain after the field. The page asks
  `GET /api/product/environment?slug=` about 400 ms after the last keystroke, one request at a time, and shows the
  environment's name when it exists. **Go** opens only that environment's own sign-in address, built from the slug the
  lookup returned, in the same tab. Under it, **Got a link?** says that a guest link or an invite takes a person in
  on its own.
- **Recent.** In the same band, under the address. The environments this browser reached through the page, newest
  first, up to five, kept in the browser under the key `app.recentEnvironments`; the server stores nothing for it.
  Each is a chip that opens that environment's sign-in and has a button to remove it. The part is not drawn when
  the list is empty.
- **Ways to use** (the product's short name). Five cards (Travel, Gaming, then Projects, Mentoring and Real estate,
  marked **Coming soon**), each a link to a page on the studio's site.
- **The footer.** The studio's: an About paragraph and the columns Products, Studio and Elsewhere, then the legal line.

Every link out is built from the origin of `PRODUCT_SITE_URL` (`siteLink()` in `start.js`), with a path of the
studio's. With it unset, the header's two links, **Request an Invite**, the Ways to use cards and the footer are not
drawn, and the page is the address and Recent alone. The Elsewhere column is the exception: its three links are
written out in the script, since they are not on the studio's site.

There is no sign-up on the page. `POST /api/product/signup` and the `signup` field of `GET /api/product` remain on
the server (see "The first password"), but nothing on the start page calls them.

If `GET /api/product` cannot be reached the page shows "This page did not load" and **Try again**. The page does not
use the app's theme. It has its own palette, taken from the studio's design system: the `--sp-*` names, written once
in three `:root` blocks at the top of `start.css` (light, the picked dark, and the browser's dark), with the same
values in the two dark blocks. It loads `sdk/system.css` for the two font families only, and light mode is the
default unless the browser picked dark (`theme-head.js`). `tools/check-start-page.mjs` reads the files for these rules
and runs the page in headless Chromium.

`PRODUCT_SITE_URL` is read once at start. Unset or empty means no link. A value that is not an absolute `http` or
`https` address, or that carries a user name or password, stops the start with one line naming it, as a bad
`PRODUCT_DOMAIN` does. It is configuration, never code. `GET /api/host/settings` carries `productSiteUrl` too, and the
console's facts show it as **Product site**, beside **Start page** (the product host).

Two more pieces let the start page's **Go** send someone to the right place, without the host ever learning
who anyone is (accounts live inside each environment, not in `host.json`). The page lists no environments and takes no
password: a person types their environment's address (the base domain is shown after the field) and presses **Go**,
and the page opens `<slug>.<base>/login` in the same tab once the lookup below finds it. A line under the form says
"Got a link from someone? Just open it." The environment's own sign-in page does the rest, so the session cookie is
first-party and nothing is posted across sites.

- On every real sign-in to an environment (`GET /j/:token`, `POST /api/login`, `POST /api/register`,
  `POST /api/invites/:token/accept` -- never the host admin's own `POST /api/host/login`), `setEnvHint(req, res)`
  sets a cookie `env_hint` on the parent `BASE_DOMAIN`: a comma-separated list of slugs, most recent first,
  deduplicated, capped at five, `Path=/`, `SameSite=Lax`, `Secure` when the request is, a year long, **not**
  `HttpOnly`. Never cleared on sign-out. A no-op without `BASE_DOMAIN`. **Nothing reads it now**: the old product page
  used to preselect from it and no longer does (plan-product-site.md, decision 11).
- `GET /api/product/environment?slug=` (registered on both the main app and `hostRouter`, and in
  `BARE_BASE_PATHS`, so it answers at the bare base domain too) answers `{ slug, name }` for an `active` or
  `pastDue` environment and a plain 404 for anything else -- unknown, suspended, refused at startup (see "Refused
  environments"), or a slug that fails `cleanSlug`'s own shape check before it ever reaches the registry. These all
  look identical on purpose: a slug is already a public address (it is the environment's own subdomain), so confirming
  one exists reveals nothing a browser couldn't already see by just visiting it. It shares the address check's limit:
  120 a minute from one address, counted together with `GET /api/product/address`, then 429
  `{ error: "Too many checks from this address; try again in a minute." }`. The limit is checked before the slug is
  read, so unknown and malformed slugs count too.
- There is no list of environments. `GET /api/product/environments` is removed and answers 404 on every host, so no
  visitor is ever shown another customer's environment.
- `GET /api/product/address?slug=` (same registration pattern, and in `PRODUCT_HOST_PATHS`) is the sign-up
  form's check as the name is typed. It answers `{ slug, free, reason }` through `HostRegistry#addressFor()`:
  `reason` is `shape` (not a slug; `slug` is echoed lower-cased, cut to 64 characters), `reserved`, `taken` (an
  environment has it, whatever its status) or null when `free` is true. It is public, 404 without a
  `hostRegistry`, and limited to 120 a minute per address (429, same sentence), shared with the lookup above. It says
  nothing about the environment beyond whether the name is taken.
- The form `POST /login` is removed with its `?error=1&login=` return. Sign-in is `POST /api/login` from the
  environment's own `/login` page (`public/login.js`, and `public/login-step.js` for the second step).
  Both keep the `next` address only through `sameSiteNext` in `public/next-address.js`: it must start with a single
  `/` and stay on this site; `//evil`, `/\evil`, absolute addresses and tab or newline tricks fall back to `/`.
- `POST /api/product/signup` (main app only, in `PRODUCT_HOST_PATHS`, so it is served at the product host; off
  unless `SIGNUP=on`; five tries an hour per address) makes the environment on the free plan and its owner, and
  answers 201 `{ url }` with `Cache-Control: no-store`. It takes `{ slug, name, template, owner: { login, displayName } }`
  and **no password**: any `owner.password` or `password` is a 400 `Sign-up takes no password. You choose it on your
  new environment's own page.` The owner's login is checked first, before anything is made: 400
  `Sign-up needs the owner's login.`, and 400 `The owner's name must be text.` for a display name that is not text.
  A reserved name is a 400 `"<slug>" is reserved. Pick another.`; a taken one a 409 `"<slug>" is already in use`.
  A folder already in `DATA_DIR/environments/<slug>` with no registry entry (left behind) is answered the same 409 and
  is never read, changed or removed. If the owner cannot be made, the environment made a moment before is undone.
  The `url` is `<scheme>://<slug>.<BASE_DOMAIN>[:port]/login/first-password#<token>`: see "The first password" below.

Because `AsyncLocalStorage` context follows the real async causality chain (promises, `await`, timers,
`EventEmitter.emit`), a route handler can `await` anything, register a `setInterval`, or call `moduleBus.on(...)`
and the Proxy still resolves correctly inside all of it, with one exception below.

## The first password

A new owner made at sign-up has no password. They choose it on the new environment's own page, with a link that works
once. The start page is another site from the environment, so no cookie can carry the person across, and the start
page never sees a password. Plan: [plan-first-password](../plans/plan-first-password.md).

**The link.** The token is 32 random bytes in base64url (43 characters), made by `auth.oneTimeToken()`. It is in the
address's **fragment** (after `#`), never the query, so a browser does not send it to a server or a proxy, and it
cannot appear in an access log or a `Referer`. The server keeps only its SHA-256, on the owner's account, as
`firstPassword: { hash, expiresAt }`; after the link is used it is `{ claim, claimedAt, expiresAt }`, where `claim` is a random 32-hex id for that use
(carried as `c` in the pending cookie). A stored record without a valid claim is dropped when it is loaded. The token
is never stored or logged. The link made by sign-up lives 15 minutes. The field is never made for the host admin's stand-in account, is
left out of the owner's export (`USER_LEFT_OUT`), and the host's backup, which is not filtered, keeps the hash only.
Setting a password any other way ends the link.

**The routes**, on a hosted install only (without `BASE_DOMAIN` they do nothing, and the single-environment install is
unchanged):

| Route | What it does |
|---|---|
| `GET /login/first-password` | The page (`public/login-first-password.html` and `.js`). The file is reachable only at this route: `/login-first-password.html` answers 404 everywhere, like an unknown file (`ROUTE_ONLY_FILES`). It never redirects, signed in or not, because a redirect would carry the fragment on. `Cache-Control: no-store`, `Referrer-Policy: no-referrer`. |
| `POST /api/login/first-password` `{ token }` | The exchange. Hashes the token, finds the owner whose link matches and is not ended, and spends it. Sets the `mfa_pending` cookie (10 minutes, purpose `first-password`) bound to the owner, the environment and this claim. 200 `{ login, displayName, environmentName }`. |
| `POST /api/login/first-password/set` `{ login, password }` | Reads the pending cookie only for who the step is (never the body). `login` must be the login of the owner the cookie names (cleaned as a login is), so a page still naming an older link's owner cannot set this one's password; a missing, non-text or different `login` is the 401 below. The password is 8 to 200 characters, enforced here (the field has no `maxlength`; the rule comes from the page's script and the server): 400 `A password needs at least 8 characters.` or `A password can have at most 200 characters.` Hashes with scrypt as every password is, stores it, then runs the normal second-step gate (`mfaGate()`): `{ mfaRequired: true, enrol: true }` when the environment requires a second step, else a session and 200 `{ user }`. |
| `POST /api/host/environments/:slug/owners/:login/first-password` | Host admin only (on `hostRouter`). A new link for an owner with no password, valid 24 hours, single use, no-store, answering `{ url }` once. It replaces older links and any step already begun from them. 404 `no such environment` or `no owner with that login there`; 400 when the owner has a password already. |

**Every failure of the two login routes** (no such token, ended, already used, a bad, missing or foreign pending cookie, a
step from an older claim, a `login` that is not the cookie's owner) is the same 401 `This link has expired or was already used. Ask whoever runs this host for a new
one.` The environment's own sign-in limit applies to them: after the limit, 429 `too many attempts, try again in a few
minutes`. A good use clears the count.

**The window and its closed doors.** From sign-up until the password is set, the environment has an owner with no
password. Nothing else can use that gap: an account with no password never signs in by password; the owner has no
personal link and no second factor; and `POST /api/register` answers 403 `sign-up is turned off` while any owner waits
(`Store#awaitingFirstPassword()`), even if the environment allows self sign-up. The sign-in page says nothing about the
wait.

**Limits.** The two login routes share the environment's sign-in limit (10 failures in 15 minutes per address, then 429), as
wrong passwords do. Sign-up has its own five tries an hour per address. The address check and the environment lookup on
the product host (`GET /api/product/address` and `GET /api/product/environment`) share one limiter of 120 a minute per
address (`addressLimiter`, 429 `Too many checks from this address; try again in a minute.`); the first-password routes do not
use it.

**Framing.** `/login/first-password` is in `FRAMED_HERE_PATHS` on a hosted install, so
every variant of the path (case, trailing slash) answers with the framed-here headers. The page carries its own
Content-Security-Policy and loads only its own script.

**The page.** It reads the token from the fragment, removes it from the address at once (`history.replaceState`), and
keeps it in memory only. A link opened in a tab that already shows the page is used too: the page listens for the
fragment changing, takes the new token and removes it from the address and history the same way. It has one password field with **Show**, and the hint "8 to 200 characters". A reload within
the 10 minutes still works because the cookie, not the address, says who it is. For that, the page keeps the owner's
**login** (never the token) in the tab's session storage after a good exchange, so a reload can send it with the password; it
is cleared when the step ends. The same link opened again in the tab that already used it is recognised and ignored, so the
form stays and nothing is sent (the page keeps the spent token in memory to compare). A different new link opened in that tab is
used in its turn, one at a time, and the page then names the owner of the last one. A fragment that is not a link's form
(not 43 characters of base64url) is removed from the address and never sent.

**The console.** `GET /api/host/environments` lists, for each environment, `awaitingFirstPassword`: the logins of its
owners with no password (logins only, never a link, a hash or a time). The card shows **New first-password link** for
each, and shows the link it gets back once, with **Copy**: "This link works once, for 24 hours. Send it to the owner."

**Other ways to set a password** are unchanged and still checked only for "not empty" on the server; only a new host admin
is held to 8 characters.

**Known limits.**
- A leftover folder is never deleted by sign-up or by the console's list. The undo after a failed owner removes the folder
  that request itself made, then removes it again once the environment's background work (the template, the module installs)
  has finished, unless the address was taken again in the meantime.
- The console's create route adopts a leftover folder, and the console page sends no framing headers (GitHub #442 and #441).
- Nothing removes an environment whose owner never arrives. The address stays taken until a host admin makes a new link or
  deletes the environment.

**Accepted risks.** The browser's navigation timing entry holds the token for the page's lifetime; only this site's
scripts can read it. An attacker can make a lookalike environment and send its link: the person ends up signed in to
that environment only, and the attacker never learns the password. Both are low.

**Not verified.** That the fragment survives the move from the product host to an environment on separate domains, and a
proxy redirect, in Chromium, Firefox and Safari; that the token is absent from the proxy's access log; that password
managers offer to save the login.

## Sign-in timing

A refusal at sign-in must not show, by its time, whether the login names an account. Plan:
[plan-signin-timing](../plans/plan-signin-timing.md).

**The one-run rule.** `auth.checkPassword(password, stored)` runs scrypt exactly once on every path. It checks against
`stored` when that is a well-formed `scrypt$<salt>$<hash>`, and otherwise against a dummy hash made once when
`server/auth.js` loads (never exported, stored or logged). It answers true only for a well-formed `stored` that
matches. `auth.scryptRuns()` is a read-only counter of scrypt runs, there for the check alone.

**`server/signin.js`** holds the decision, with no routes. `signInWithPassword({ store, hostRegistry, login, password })`
serves `POST /api/login` and `hostSignIn({ hostRegistry, login, password })` serves `POST /api/host/login`. Each runs
`checkPassword` once on every path: an unknown or empty login, an agent, an account with no password yet, a wrong
password, a malformed stored hash and the host admin's stand-in. The stand-in is never checked against a password of its
own; its hash is already stripped when it loads.

**The check.** `tools/check-signin-timing.mjs` counts the scrypt runs on each path in-process, then compares the refusals
of live spawned servers, single and hosted. Equal time on a real network is not checked by a tool; it is read as code
and needs one run by hand on a real host.

**Left as they are.** The recovery-code check stops at the first match. Vault share passwords use their own scrypt queue,
reached by a 32-byte token, and reveal no account. Sign-up and accepting an invite say "username taken", by design. The
second step shows how many recovery codes are left.

## The one gotcha: a callback that outlives the request

`envContext.run(env, callback)` only extends to work causally descended from `callback`. A request handler's own
synchronous body, and anything it directly awaits or schedules, is covered. `req.on('close', ...)` is not: the
underlying socket's `'close'` event is Node's own connection machinery, not something the handler's code
causally triggers, so whether it inherits the request's ALS context is not something to rely on.

The three SSE routes (`/api/notifications/stream`, `/api/modules/stream`, `/api/modules/:id/events`) and the
region-cut job stream all do the same small, explicit thing about it:

```js
app.get('/api/modules/stream', (req, res) => {
  const env = currentEnvironment(); // captured once, synchronously, while it is definitely correct
  // ...register listeners on the Proxy as normal; they resolve `env` correctly here...
  req.on('close', () => envContext.run(env, () => {
    // ...off() the same listeners...
  }));
});
```

Registering a listener (`moduleBus.on('event', onBus)`) is always safe without this -- that call happens
synchronously inside the handler, definitely inside the request's own context. It is only the *cleanup*, in a
callback Node schedules on its own, that needs the environment handed back to it explicitly. If you add a fourth
long-lived connection that registers listeners and cleans them up on `'close'`, copy this pattern.

## `server/host-registry.js`: the one thing that is never per-environment

`DATA_DIR/host.json` -- which environments exist (its `environments` list), their plans, the host admins -- is built once, only when
`BASE_DOMAIN` is set, and is never wrapped in the Proxy machinery above: it is the one piece of state that is
explicitly *not* scoped to an environment, by definition. A host admin's own session is a structurally identical
but entirely separate mechanism from an environment's (`auth.HOST_COOKIE` instead of `auth.COOKIE`, `hostRegistry.
sessionSecret` instead of any environment's `store.sessionSecret`, `hostRegistry.findAdminByKey` instead of any
environment's `store.userByKey`) -- see `currentHostAdmin`/`requireHostAdmin` in `server/index.js`. The two cookies
can never be confused for one another even if somehow set on the same browser, because nothing ever reads one
where it expects the other.

The person running the whole deployment can still sign into any one environment, without a second account to
remember: `signInWithPassword` in `server/signin.js`, used by `POST /api/login`, checks the environment's own users first (as always) and only then, when that fails and
there is a host registry, `hostRegistry.findAdminByLogin`. A match there never touches that environment's own
data for the password: it only ensures a user record exists for that login (`hostAdmin: true`, `passwordHash`
always `null`, so nothing inside the environment can authenticate as it directly -- `PATCH /api/users/:key`
refuses a password change for one), created once and reused after. Gated on `(!user || user.hostAdmin)`, so a
login that already belongs to a *different*, ordinary user in that environment never matches the registry --
a name collision just means the host admin cannot sign in with that particular login there, never that they
take over someone else's account.

## A suspended environment

The host console's **Suspend** sets the environment's `status` to `suspended` (`PATCH /api/host/environments/:slug`).
It then opens for no one, and nothing of it is removed. A single-environment install has no such state.

- **The door.** On `<slug>.<base>` every request is answered 503, before any route, session, link, key or token is
  looked at, and the environment is not loaded for it. A browser asking for a page gets a notice; everything else gets
  `{ error: "This <environment> is suspended. No one can open it for now. Nothing has been deleted.", suspended: true }`,
  with `Cache-Control: no-store`. Only the few files that draw the notice are served, and a demo run already under way
  may finish.
- **Open pages.** A page that reads `suspended: true` reloads into the notice (`public/agreement-redirect.js`), and the
  notice reloads itself each minute (`public/suspended.js`), so pages and browser sources come back after **Resume**.
- **What stops.** Open live streams end, and its calls are ended and the tokens for them revoked, at **Suspend** and
  again each minute.
- **What waits.** Module schedules, GitHub pulls, other calendars, the comments' sweep, agents' held changes, missed
  invitations and asides. Asides and held chat pictures are given their time again on **Resume**.
- **Billing.** Only **Resume** lifts a suspension; a billing event changes the plan and the past-due clock but not the
  status. Suspending keeps that clock, and **Resume** returns an environment that owed to `pastDue`.

## Call names

One `RoomServiceClient`, shared by every environment, built with `requestTimeout: 2` (seconds; the SDK's own is
10). When the call service does not answer, every request to it gives up after two seconds, so `GET /api/presence`
and `GET /api/status` answer with nobody in a call instead of waiting (GitHub #71), and the page carries on with the
space list it has (see [architecture-overview](architecture-overview.md), presence). Each space has its own call at LiveKit, and its name is
worked out, never stored (plan-names decision 14). `server/call-names.js` holds both directions: `callName()`
and `spaceIdOfCall()`, wrapped in `index.js` by `callName(spaceId)` and `spaceIdOfCall(name)` for the current
environment.

| Install | A space | An aside |
|---|---|---|
| Single environment | `<id>` | `aside-<id>` |
| Hosted | `<slug>.<id>` | `<slug>.aside-<id>` |

No slug and no space or aside id can hold a dot, so the dot marks exactly where the slug ends and one
environment's call can never be read as another's. `spaceIdOfCall()` answers null for a call that is not this
environment's, which is what keeps another environment's calls out of this one's presence, its placement and
its calls cap.

For one release, `spaceIdOfCall()` also reads the names calls had before step 3, when they came from the stored
`settings.room`: `table` and `table-<id>` on a single install, `<slug>-table` and `<slug>-table-<id>` hosted. So
people already in a call when the server upgrades are still found, placed, muted and kicked in the call they are
really in, and the calls cap still counts them. An id this environment really has is read as itself first (a
space whose id is `table` is that space), a dotted name is never an old one, and when a longer slug of another
environment also matches (`acme-table-table` is environment `acme-table`'s old Lobby), the name is that
environment's. The plan had the old shapes go by step 10; they are still read after it (0.4.0) and go in a later
release. New tokens are only ever minted
for the new names.

### The old Lobby

Until 2026-12-29 every environment was made with a space with the id `lobby`, called the Lobby, that everyone was in
and that had rules of its own. No environment is made with one now, and nothing in the code treats that id apart. An
environment that has one keeps it as an ordinary space. The first start after the update changes it once
(`Store#showOldLobby`, called by `environmentFor` in `server/index.js`): every account there then becomes a member, agents
aside, and its bar shows Calendar and Chat with its other modules' workspaces hidden. It writes `lobbyShown: true` in `app.json`
so it never runs again: a person an owner takes out stays out, a workspace an owner shows stays shown, and an account
made later is not in it. The space records no template, so it reads the built-in words and no phases until an owner
picks one in Configuration. An owner deletes it as any space, with everything in it, and it does not come back.

## The console

`public/host.html`, `public/host.js`, `public/host-templates.js` and `public/host.css`, served for `/` at `admin.<base>` by the host router and nowhere else ([plan-host-console](../plans/plan-host-console.md); GitHub #213, built in #509). It keeps the primary nav's left zone only (`body.host-console` hides the middle and right zones: the console has no spaces to navigate to and no environment's profile or Manage to reach). It talks only to `/api/host/` through the shared `api()` helper, and reads nothing of an environment beyond the usage counts the API returns and its server log's lines (account keys and roles, never names; [plan-server-log](../plans/plan-server-log.md), decision 3; see "Server log" in [architecture-overview](architecture-overview.md)). The console's own styles are in `public/host.css`.

- **The shell.** A left navigation of six sections: **Environments**, **Templates**, **Modules**, **Plans**, **Server** and **Log**. One is shown at a time and the address names it, so a reload and Back return to it. At 640 px and under the navigation folds into one strip of tabs that scrolls inside itself. The addresses are `#environments`, `#environments/new`, `#environments/<slug>` and `#environments/<slug>/<tab>` (`overview`, `plan`, `template`, `owners`, `backups`, `danger`), `#templates`, `#templates/new`, `#templates/<id>`, `#modules`, `#plans`, `#server` and `#log`. An address that is not valid percent-encoding falls back to Environments; `#templates/<id>` asks the server only for an id of the server's pattern, so `.` and `..` go back to the list. The old tab names (Host, AI, Maps as tabs of their own) are gone: AI, Maps and the flight schedule are parts of Server.
- **Environments** is a list: Name with its address, Plan, Status chips (the status, deletion asked, at a cap or near one, degraded), Use (Members, AI calls and Calls against their caps) and Template. Rows that need attention come first. Above it the needs-attention strip counts past due, suspended, won't open, deletion asked, at cap, near a cap (80 percent or more of a cap; 100 percent is at cap) and degraded, and each count is a filter. Beside it are a search (name and address), a status filter, a sort (needs attention first, name, plan, newest, highest use), a count, and a **Comfortable** or **Compact** switch (Compact shows one bar, the use closest to its cap, with the others in a tooltip and read out; on a phone it sits under the name). Each row has a **More** menu (`host.menu.show`) with Open, Back up, Suspend or Resume, and Delete. The list sits in a box that scrolls inside itself, with a cue on a phone. It is built only from what `GET /api/host/environments` returns; storage is `null` there and shows on an environment's Overview only.
- **New environment** is its own view (`#environments/new`), with the first owner's fields. Its form is emptied on leaving it, so a typed owner password never waits in a hidden field.
- **An environment's own page** (`#environments/<slug>/<tab>`) has its name, address, chips and **Open environment**, and tabs on the arrow keys: **Overview** (why it needs a look, status and dates, use against each cap, storage), **Plan and modules** (name, plan, its own caps and the modules it may run as tick boxes, one **Save**), **Template** (made from, left out, **Switch template**, and the offer with **Review**), **Owners and two-step** (the reset of an owner's second factor by login, and the first-password links), **Backups** (download, and restore) and **Danger zone** (Suspend or Resume, and Delete). **Domain** is drawn dimmed with the badge "later" and does nothing yet (GitHub #50). A first-password link is dropped on leaving the page and on signing out. An environment whose `refused` is set (see "Refused environments" below) shows the chip "won't open", the reason, the file and the time, what to do, and a dash for every usage count, and hides the owner's second-factor reset, which could not reach the environment.
- **Templates** is a list: name and id, kind (Bundled, Own, Imported, with Edited), version, **Used by** (the environments by name, each a link to its page; past four, "and N more"), the **Hidden** switch and a **More** menu (Edit, Export, Duplicate, Reset to shipped, and Delete when it is an Own template and unused). The update notice keeps **Review**. The editor is its own view (`#templates/<id>`, `#templates/new`) with its parts and a jump list beside them (a strip on a phone), and one **Save**.
- **Modules** and **Plans** are read only (Thomas, 2026-11-09). Modules lists the modules this host ships, from `GET /api/host/settings`' `modules`. Plans shows each plan's caps and how many environments are on it. Plans can be changed only through the API (`PUT /api/host/plans`); there is no editor. The Modules route (`GET /api/host/modules`, with versions and which environment runs each) is not built (slice 7 of the plan).
- **Server** holds the host's facts, the host admin's own two-step sign-in, the host admins (a table with each one's two-step state), AI, Maps and the flight schedule, with a jump strip. **Remove** on a host admin is not offered for yourself or the last one; the server does not forbid either.
- **Log** (`#log`, titled "Server log") shows the host's server log and every environment's, drawn by `public/server-log-view.js` (the list an owner's **Log** tab in Manage draws too), from `GET /api/host/server-log`. Above the table are the log (**All logs**, **Host**, or one environment, a native select with the environments by name), the area (a native select), the level as one switch (**All**, **Problems**, **Errors**, **Warnings**; Problems is warnings and errors), a search (a reference, a reason, a route or an account key), a count, **Refresh** and **Copy for support**. The lines are an `.sdk-table` in a box that scrolls inside itself: reference with the time, the environment (when **All logs** is picked), the level chip, the area, what happened, who (the account key with its role, or the address tag, or "No one") and the route with the status answered. **More** loads the next 100 and keeps the filters, which run on the server. A row's menu (`host.menu.show`) has **Copy this line** and **Search for this reference**. **Copy for support** copies the lines shown, at most 500, as plain text: a first line with the product, its version and the filter, then each line as its time and the line the server says on its own output (`tools/check-server-log-page.mjs` holds the two equal). The console shows keys and roles, never a person's name.
- **Asking first.** `confirmDialog` asks before Suspend and Resume, Restore, removing a host admin and resetting an owner's second factor. Delete asks for the environment's address typed out, and its button stays off until it matches. The cards' two-click buttons and their timers are gone. A backup is fetched as a blob and offered as `<slug>-<date>.zip` (the server's own `Content-Disposition` name is not used); restore posts the chosen zip to `POST /api/host/environments/:slug/restore`.
- **Dark only.** The console's host serves no `/theme.css` light set, so the console is dark today. Light mode needs a server change.
- **Names in the lists** (environment, owner, template and plan names) are set as text and never run as markup.
- The console never learns the host admin's session beyond `GET /api/host/me` succeeding or not: signed out, it shows the sign-in panel and nothing else.
- **The template editor locks while it loads** (#2041). Asking for another template runs `blankEditor()` in `public/host-templates.js`: it resets the form, empties every drawn part (basics, labels, modules, layout, tabs, phases, reactions, starter spaces), clears the title and status and sets the form `inert`, so the last template's form is never shown, or edited, under the next one's name. `openEditor` unlocks it once the template is drawn. `tools/check-host-console.mjs` holds the load, asserts the blank locked form, then releases it and reads the drawn list back (seen in headless Chromium by the pull request; not looked at by eye).
- **Checks.** `tools/check-host-console.mjs` drives Chromium against throwaway hosted servers seeded by `tools/host-console-seed.mjs` (30 environments in every state, then 6, then none); `tools/check-first-password-console.mjs` follows the link to the page's Owners and two-step tab.

## The Names migration

`server/migrate-names.js` is the frame for [plan-names](../plans/plan-names.md)'s data migration: stored keys,
files and folders renamed from the old words to the new, one recorded part per step of that plan. Each step adds its part
to the end of `HOST_PARTS` or `ENVIRONMENT_PARTS`. `HOST_PARTS` holds `names-environment` (step 2, below);
`ENVIRONMENT_PARTS` holds `names-table` (step 3), `names-roles` (step 4), `names-spaces` (step 5a), `names-pointers` (step 5c), `names-objects` (step 7) and `names-asides` (step 8), all below.

- **Where it runs.** `buildEnvironment()` calls `migrateEnvironment(dataDir)` before `Store` reads `app.json`,
  so every service sees the data in its current shape, including an environment restored from an old backup.
  With `BASE_DOMAIN` set, `migrateHost(DATA_DIR)` runs once at startup, before `host.json` is read and before
  any environment is built; a single-environment install has no `host.json` and never runs it.
- **A part.** `{ id, files(dir), run(ctx) }`. `files()` answers the paths (from the directory) of the JSON
  files it will rewrite; `ctx` has `dir`, `copyRoot` (where this part's originals were copied), `read(rel)`,
  `write(rel, value)` and `move(fromRel, toRel)`. `write`
  refuses a path `files()` did not list, since only those were copied first. Writes and moves are staged and
  applied after `run` returns. A part must change nothing when run over data it has already changed. `ctx` also
  has `remove(rel)` (a folder deleted, staged like the rest and applied after the moves, before the writes),
  `ranThisStart` (the ids of the parts that ran before it in this start) and `wait()` (the part is not recorded
  this start and runs again on the next).
- **The record.** Parts run in list order, and a part the record names never runs again. An environment's
  record is `app.json`: `version` goes from 1 to 2 (`NAMES_VERSION`) only when a part runs, and
  `migrations: [{ id, at, moved: [{ from, to }] }]` gains one entry per part. The host's is `host.json`'s
  `migrations`, with no `version`. `Store.load()` and `HostRegistry` keep `version` (when above 1) and
  `migrations` exactly as found, so the record survives every later save. A directory with no record yet is
  new: every due part is recorded as run with `moved: []`, since there is nothing old to rename.
- **The copy.** Before a part writes, every file it listed and the record file are copied to
  `<environment>/pre-names/<part>/`, keeping their paths; the host's go to `DATA_DIR/pre-names-host/<part>/`,
  which the pre-environment move (`migrateIfNeeded()`) leaves where it is. A copy already there, from an
  attempt that stopped part-way, is kept. Folders a part only moves are listed in `moved`, not copied. A part
  declared with `copies: false` keeps no copy; only `names-copies-removed` (below) is.
- **The commit.** Everything is checked first: each value serialises, no write lands on a folder, no move's
  target exists or is shared. Each write goes to a `.names-tmp` file beside its target. Then the folders move,
  then the writes are renamed into place, the record last. A failed move puts back the moves already made and
  removes the staged files; a folder that cannot be put back is named in the error ("This folder was moved and
  could not be put back, so it is still at the new place: `<to>` (was `<from>`)."). A failed write names the
  part's own copy folder (`pre-names/<part>` or `pre-names-host/<part>`) as where the originals are. Either way
  there is no record entry, so the part runs again on the next start.
- **The moved-folders note.** Before each folder moves, the moves so far are written to
  `pre-names/<part>.moved.json` (the host's: `pre-names-host/<part>.moved.json`). When the part is recorded, the
  note is read back, keeping only moves that really happened (the folder gone from where it was and present
  where it went), merged with the attempt's own, and deleted. So a part stopped between two moves, by an error or
  by the process being killed, still records every folder it moved when it runs again.
- **The error.** Every failure is a `MigrationError` with `file` and `reason`: `newer` (the record names a
  part this server does not know), `unreadable` (the environment's data file cannot be read, below) or `failed`
  (a part could not finish). The newer check runs whether or not a part is due.
- **Data that cannot be read** (plan-names decision 23). Before anything else, `migrateEnvironment()` reads the
  environment's `app.json` (or `tavern.json` while `app.json` is missing) and refuses it as `unreadable` when it
  is there but cannot be read, is not valid JSON, or is valid JSON but not an object (a list, `null`, a number).
  Until step 3, `Store` read such a file as empty and its first save wrote a new `app.json` over it. `Store.load()`
  refuses it too now, with a `StoreError` (500), in case the file changed after the build. A missing file is a new
  environment and starts fresh. The log line names the file: `<file> is not valid JSON (...), so this environment
  will not be opened: nothing was changed. Fix or restore this file, then start again.`, or `<file> is not an
  environment's data (it holds a list, not an object), ...` with the same ending.

`tools/check-names.mjs` (in `npm run check`) holds the frame to this: `--migration` copies
`tools/fixtures/names-v1/` to the system's temporary folder and runs the frame twice over it with stand-in
parts and with the real ones, including runs killed part-way. Its other modes report the old names left in the
code, level by level (environment, table, role, space, canvas, module, object, aside); a level only reports
until its step switches it to fail. The environment level (`tenant`, `tenants`) fails, in code and in words,
from step 2. `--words` reports "room", "rooms" and "table" in what people read, and `--list[=level]` lists
every hit. The allow-list is `tools/check-names-allow.json`: `{ file, level, pattern, line?, reason }`, the
pattern tested against the hit's own name; an entry with no reason fails, `level: "*"` or a pattern that
matches anything is allowed only for one exact file or under `tools/fixtures/`, and unused entries are listed. One entry is scoped to a folder: the word `table` (the Whiteboard's table block, an HTML table a person writes in, with its `WB_TABLE` limits and `wbTable*` names) is allowed in `modules/whiteboard/src/**` only. It is not the call, and the fence holds everywhere else; a case in `check-names` shows it.

**The product name guard** (`productNameCheck`, run on every `check-names` mode). No product name is written into
an identifier or into text in what the server ships and checks: the name comes only from `PRODUCT_NAME`, and
identifiers are named by kind ([plan-kind-names](../plans/plan-kind-names.md)). The names are the default,
read from `DEFAULT_PRODUCT_NAME` in `server/product-name.js` and never repeated in the check, and the past names in
`PAST_PRODUCT_NAMES` (magpie and tavern), matched in any letter case anywhere in a line, comments included, and in
file and folder names, under `server/`, `public/`, `modules/`, `tools/` and `templates/`, and in the `Dockerfile`.
The brand, Coffee Pub, and the repository and image addresses (`github.com/Coffee-Pub-Studio/coffee-pub-chameleon`,
`ghcr.io/coffee-pub-studio/coffee-pub-chameleon`) are allowed. Anything else is exempt only by an allow-list entry of level
`product-name` with a reason: the read-once migrations of what installs stored or were configured with (the
`tavern_session` cookie, `tavern.json`, the "Coffee Pub Tavern" environment name, `TAVERN_AI_KEY` and the removed
admin names, the browser's `tavern.*` keys), the checks that prove them, the default's one definition,
`PAST_BLOCK_LABELS` in `server/file-format.js` and `tools/fixtures/format-old/`. The guard also fails when the
entry for the default's line or for `PAST_BLOCK_LABELS` would allow more than that one line as it is, and when
`PAST_BLOCK_LABELS` is not a frozen list of two. The checks whose sentences carry the product's name run with
`PRODUCT_NAME=Testname` and build what they expect from it, so a sentence that hard-codes the default fails too.
If the default product name ever changes, the old one must be added to `PAST_PRODUCT_NAMES` by hand (the list is magpie, tavern and collaborator since the rename to Coffee Pub Chameleon).

### The host's part: `names-environment`

The first real part, in `HOST_PARTS`, run by `migrateHost(DATA_DIR)` on a hosted server only (a
single-environment install runs no host part). It renames:

- `DATA_DIR/tenants/` to `DATA_DIR/environments/`, and `tenants-deleted/` to `environments-deleted/`;
- `host.json`'s `tenants` key to `environments`, in the same place among its keys, every other key untouched.

It is recorded in `host.json`'s `migrations` with
`moved: [{ from: "tenants", to: "environments" }, { from: "tenants-deleted", to: "environments-deleted" }]`
(only the folders that were there), and the original `host.json` is kept at
`DATA_DIR/pre-names-host/names-environment/host.json`. Over a host already in the new shape it changes
nothing. A `host.json` with no record yet (a brand-new host) records the part as run, moving nothing.

One refusal: a `host.json` with both `tenants` and a non-empty `environments` that differs from it stops the
start, since the part cannot tell which list to keep:

> The names migration part "names-environment" stopped at `<DATA_DIR>/host.json`: it lists environments under both "tenants" and "environments", and they differ,
> so it cannot tell which to keep. Nothing was changed: remove the out-of-date key from
> `<DATA_DIR>/host.json` and start again (a copy of the file as it was is in
> `<DATA_DIR>/pre-names-host/names-environment`).

An `environments` key that is empty or the same as `tenants` is replaced by `tenants`' list without a refusal.

### The first environment part: `names-table`

In `ENVIRONMENT_PARTS`, run by `migrateEnvironment()` on each environment's first build after the upgrade. It
removes `settings.tableName` (the call's old display name, "The Table") and `settings.room` (the call's old
base name, `table`) from `app.json`, keeping the other keys in their order, and replaces the Lobby's
description only when it is still exactly the old seed, "Everyone at the table.", with the new one, "Where
everyone meets." (an owner's own wording is left alone). `app.json` goes to `version: 2` and records the part;
the original is kept in `pre-names/names-table/app.json`. A new environment is seeded with "Where everyone
meets." and records the part as run. Over data with neither setting and no old description, it writes only the
record.

### The environment part: `names-roles`

Step 4's part, after `names-table`. In `app.json`:

- `users[].role`: `admin` becomes `owner` and `user` becomes `member`. An account with `hostAdmin: true` (the
  host admin's own account in that environment) becomes `admin`, always, even if an owner had changed its role
  before. So after the upgrade the host admin has every right in every environment.
- `settings.roles`: `user` becomes `member` (and a hand-made `admin` entry becomes `owner`). When both an old
  and a new key are there and differ, it stops with the same kind of sentence as the host part: `its
  settings.roles has both "user" and "member", and they differ, so it cannot tell which to keep. Nothing was
  changed: remove the out-of-date key from <file> and start again (a copy of the file as it was is in
  <copy>).`
- `invites[].role` values are renamed the same way.

The original is kept in `pre-names/names-roles/app.json`.

### The environment part: `names-spaces`

Step 5a's part, after `names-roles`. It renames an environment's stored data:

| Where | Old | New |
|---|---|---|
| `app.json` | `rooms`, `users[].rooms`, `invites[].rooms`, `settings.serverName` | `spaces`, `users[].spaces`, `invites[].spaces`, `settings.environmentName` |
| `chat.json` | `rooms` | `spaces` |
| `images/` | `images/rooms/`, `images/<key>/rooms/` | `images/spaces/`, `images/<key>/spaces/` |
| `modules/registry.json` | `allRooms`, `rooms` | `allSpaces`, `spaces` |
| `modules/settings.json` | `{ server, rooms, people }` | `{ environment, spaces, people }` |
| a module's data | `data/server.json`, `data/room-<id>.json` | `data/environment.json`, `data/space-<id>.json` (moved; pointers inside a module's own values are rewritten by `names-pointers`, below) |
| a module's uploads | `uploads/server/`, `uploads/room-<id>/` | `uploads/environment/`, `uploads/space-<id>/` |
| `modules/links.json`, `bus.json` | scope keys and pointers (`server`, `room:<id>`, `scope: 'room'`, `room`) | `environment`, `space:<id>`, `scope: 'space'`, `space` |
| `modules/schedules.json` | `scopeKey`, `id`, `roomId`, `notify.to` | the same with the new scope names, and `spaceId` |
| `modules/notifications.json`, `activity.json` | scope `server`/`room`, `roomId` | `environment`/`space`, `spaceId` |

Where an old and a new key (or file) are both there and differ, it stops with the file named: "... Nothing was
changed: remove the out-of-date one and start again (...pre-names/names-spaces)". The JSON originals are kept
in `pre-names/names-spaces/`, and every folder and file it moves is listed in the record's `moved`.

### The environment part: `names-pointers`

Step 5c's part, after `names-spaces`. A module's pointers to other modules' objects sit inside its own stored
values, where the host cannot read them by meaning, and since step 5c the SDK refuses a pointer with an old
scope. So this part rewrites, by shape and never by module, every `.json` file under `modules/<id>/data/` and
`modules/bus.json` (its events and its actions). A value with string `module`, `kind` and `id` and
`scope: 'server'` becomes `scope: 'environment'`; one with `scope: 'room'` and a string `room` becomes
`scope: 'space'` with `space`. Its other keys are kept, everything else is left as it is, and a file that is not
valid JSON is skipped. The originals are kept in `pre-names/names-pointers/`.

### The environment part: `names-objects`

Step 7's part moves and rewrites nothing: the host stores no summary (one is made on every request), the pointers
in `links.json`, `bus.json`, `schedules.json` and `notifications.json` keep their field names, an installed
module's `module.json` is never rewritten, and a module's own keys are its own to rename (with
`storage.renamed`, see [architecture-modules](architecture-modules.md)). It is recorded like every part, so data
from after step 7 is refused by a build from before it.

### The environment part: `names-asides`

Step 8's part rewrites `app.json` only. An aside used to be a row in `spaces` with `ephemeral: true`; now it is
its own record, `asides`. The old aside rows are dropped rather than moved: an aside lives only while someone is
in it, and anyone still in one when the server upgrades is back in a space after the page reloads. Every other
space loses `ephemeral`, `origin` and `private` (which every space carried as false, null and false), the rest of
the row and the order kept. An aside never had chat history, pictures, modules or settings, so nothing else
changes. Over data already in the new shape it writes nothing. The original `app.json` is kept in
`pre-names/names-asides/` until `names-copies-removed` deletes it.

### The last part: `names-copies-removed`

Step 10's part is last in both `HOST_PARTS` and `ENVIRONMENT_PARTS` (plan-names decision 18). It deletes the
copies every earlier part kept: an environment's `pre-names/` as a whole, or the host's `DATA_DIR/pre-names-host/`.
It keeps no copy of its own (`copies: false`) and rewrites no file but the record. With no copy folder there, it
only records itself. The log line reads `Names migration: ran "names-copies-removed" in <dir>; removed <folder>.`

When any other part ran in the same start (data upgraded straight from before the rename), it calls `wait()`: it
is not recorded, and it deletes the copies on the next start. So the copies survive the start that changed the
data, and are gone after the start after it. This departs from the plan, which had the copies go with the part's
first run; the project manager chose the extra start. A delete that fails part-way is not recorded, and the next
start deletes what is left.

### Bundled modules built for an older version

Since step 5c a manifest in the old names can't run (see [architecture-modules](architecture-modules.md)). So,
on each start, `updateOutdatedBundled()` in `index.js` installs the new copy of each module that came with this
deployment (`source: "bundled"`) whose installed version is outdated, requirements first (Places before Maps),
keeping its on or off, its spaces and its data. A module that was on is turned back on only when what it newly
asks for widens nothing (`pendingWidensNothing()`: a new permission that is off for every role); anything else
waits for an owner's approval, as any update does. Each update logs one line, such as `Updated "polls" to
1.12.11: the version installed was built for an older version of <product>.` (<product> is `PRODUCT_NAME`); if turning it back on is refused, the line adds
"It is off for now: <reason>" rather than reporting a failed update. A failed install logs
`Could not update "<id>" ...`. Since step 7 the same start also updates every bundled module, outdated or not, to
the version the server ships whenever the update asks for nothing new to approve; one that asks for more waits for
an owner while the installed version keeps running. Uploaded modules are never touched. On a hosted server every startup line an
environment logs starts with `[<slug>] `.

### A pre-environment install

With `BASE_DOMAIN` set and data still at `DATA_DIR`'s own root (`app.json`, or `tavern.json` from before that
rename), `migrateIfNeeded()` refuses to start until told which environment the data becomes:

> BASE_DOMAIN is set and `<DATA_DIR>` is a single-environment install. Set MIGRATE_ENVIRONMENT_SLUG=`<slug>` for
> one start to move it to that environment, then remove it.

With `MIGRATE_ENVIRONMENT_SLUG` set, everything at the root except `host.json`, `fontawesome-pro`,
`environments`, `environments-deleted`, `pre-names-host` and `flight-schedule.json` (the flight schedule is the
host's, so what the single install learned stays shared) moves to `DATA_DIR/environments/<slug>/`, and the
environment is added to the registry. The old name, `MIGRATE_TENANT_SLUG`, is no longer read (0.4.0): set, it
moves nothing, and each start logs "MIGRATE_TENANT_SLUG is no longer read: use MIGRATE_ENVIRONMENT_SLUG instead."

## Roles

A level in a space (moderator, member or visitor) is separate from the account's role; see [architecture-access](architecture-access.md), "Levels and flags in a space".

Inside an environment an account's `role` is `owner` or `member` (`ASSIGNABLE_ROLES` in `server/store.js`), and
`admin` only for the server's admin: the host admin's own account (`hostAdmin: true`) on a hosted server, or the
account `ADMIN_LOGIN` makes on a single install. `admin` is never given in Manage. `owner` and `admin` have every right, in the
host and in every module (`OWNER_RIGHTS`, `hasOwnerRights()`); routes that need it use `requireOwner`. The pages
show Owner, Member, Admin ("Admin: runs this server") and Host admin.

| Where | Refusal |
|---|---|
| An owner-only route, from a person who is not one | 403 `owners only` (a page: `Owners only.`) |
| `POST /api/users`, `PATCH /api/users/:key` with another role | 400 `role must be owner or member` |
| `PATCH /api/users/:key` changing the host admin's account's role | 400 `this account is the host admin's, so its role can't be changed here` |
| Any change to the single install's admin: role, login, password, personal link, deleting it | 400 `this account is the server's admin, so its role can't be changed here`, `this account is the server's admin: it signs in with ADMIN_LOGIN and ADMIN_PASSWORD, so its sign-in can't be changed here`, `this account is the server's admin, so it can't be removed here` |
| Resetting the single install's admin's two-step sign-in from Manage | 400 `this account is the server's admin: it recovers its two-step sign-in with ADMIN_PASSWORD and the lockout bypass, so it can't be reset here` |
| Changing your own role | 400 `you cannot demote yourself` |
| `PATCH /api/roles/owner` | 400 `the owner has every permission, so that role can't be changed` |
| `PATCH /api/roles/user` | 404 (it is `PATCH /api/roles/member` now) |
| Module settings of the environment, or of a space | 403 `only an owner changes the environment's settings` / `only an owner or the space's moderators change its settings` (in the environment's words) |
| `POST /api/me/mfa/reset` or `/api/host/me/mfa/reset` while the lockout bypass is off | 403 `the lockout bypass (ADMIN_MFA_LOCKOUT_BYPASS) is not turned on` |

`GET /api/roles` answers the permissions keyed `owner`, `moderator`, `member`, `visitor` and `guest` (then `agent` and `setup` while those are on). A module's context
(`GET /api/modules/:id/context`) gives `user.role` as `admin`, `owner`, `member` or `guest` (`viewer` on a keyed
page), and a module asks `host.can()` rather than reading the role; an owner has every module permission.

`ADMIN_LOGIN` and `ADMIN_PASSWORD` make the server's admin on every install, and reset its password on each
start when it differs (plan-names decision 7, amended):

- **Hosted:** the host admin (`host.json`); other host admins are untouched. With no `ADMIN_PASSWORD`, a
  hosted server creates and resets no host admin; the existing ones keep their passwords.
- **Single install:** `buildEnvironment()` makes the default environment's admin: role `admin`, every right, not
  an owner (`store.setServerAdmin()`, `store.serverAdmins()`). It is locked, per the table above. An account
  already under that login (an owner, after step 4) becomes the admin again. There is no "keep at least one
  owner": an environment may have none.
- **No `ADMIN_PASSWORD`:** a brand-new install with no accounts gets an admin (`ADMIN_LOGIN`, default `admin`)
  with a random password logged once; an install with accounts gets nothing made and nobody promoted, and the
  log says "This install has no server admin. Set ADMIN_LOGIN and ADMIN_PASSWORD, then restart, to have one."
- **Old names no longer read** (0.4.0, plan-names decision 20, and the three password names after it):
  `ADMIN_USER`, `TAVERN_ADMIN_USER` and `HOST_ADMIN_LOGIN` (for `ADMIN_LOGIN`), `HOST_ADMIN_PASSWORD`,
  `TAVERN_ADMIN_PASSWORD`, `TAVERN_ADMIN_KEY` and `ADMIN_KEY`, the pre-account password (for `ADMIN_PASSWORD`),
  and `MIGRATE_TENANT_SLUG` (for `MIGRATE_ENVIRONMENT_SLUG`), on single and hosted installs alike. Set, each logs "`<old>` is no longer read: use `<new>` instead." on every
  start (`REMOVED_CONFIG_NAMES` in `server/index.js`). With no `ADMIN_LOGIN` the admin's login is `admin`. `OWNER_PASSWORD`
  (step 4) is ignored: "OWNER_PASSWORD is ignored: owners are made in Manage. Use ADMIN_PASSWORD for the server's
  admin."
- **The pre-environment move** makes the install's admin the new environment's owner.
  Its encrypted secrets (the AI key and two-step sign-in) are re-encrypted from the install's own key to the
  host's, so they keep working; the start logs "Moved <n> encrypted secret(s) of <where> (the AI key, two-step
  sign-in) to the host's key." A secret that can't be read with the install's key is left as it was and logged,
  and if the install's key file itself can't be read, the start logs that the AI key and two-step secrets need
  setting again. The host's managed AI keys in `host.json` are encrypted too.

The lockout bypass (`ADMIN_MFA_LOCKOUT_BYPASS`) covers owners and the server's admin, and the start logs "The
lockout bypass (ADMIN_MFA_LOCKOUT_BYPASS) is on: every owner and the server's admin skips two-step sign-in
entirely. Turn it off once you are back in." (on a hosted server: "every owner and host admin"). `PORT=0` picks
a free port, and the start logs the real one.

## The host API: environments

Served only at `admin.<base>` by `hostRouter`; the same paths reached from an environment's own host answer
404. Every route but billing needs a host admin's session and answers 401 `{ error: "sign in first" }` without
one. The old `/api/host/tenants...` paths are gone and answer 404; there is no alias.

| Route | Answer |
|---|---|
| `GET /api/host/environments` | `{ environments: [{ ...the registry record, usage: { members, storageBytes, aiCallsThisMonth, spaces }, refused, template }] }`, `template` being `{ id, name, source, version, appliedVersion, appliedAt, offerOpen, skipped: [{ id, name, why }] }` (with `gone: true` and null `id` and `name` for an environment that records none, or one this server no longer has), read from the environment itself (see "Templates"); every field is present even for an environment that isn't open |
| `GET /api/host/settings` | `{ baseDomain, productDomain, version, hostAdmins, productName, contactEmail, productSiteUrl, plans, signup, billingSecretSet, modules }`; `modules` is `[{ id, name, icon }]`, the conference and the chat first, then the bundled modules by id, for the template editor; `builtIn` is `{ reactions, icons }`, the built-in lists (`server/default-lists.js`) that an environment's set starts as, for the editor's read-only fold; `productDomain` is the product host (`PRODUCT_DOMAIN`, else the base), and the console is always `admin.<baseDomain>`, so there is no console field |
| `PUT /api/host/plans` `{ free: { name, caps }, ...named plans }` | `{ plans }`, the saved catalog. 400 `Give the plan a name.` when a plan's name is empty or only spaces (nothing is saved). Loading is lenient: a stored plan with no name loads under its id, and the next save asks for a name |
| `GET /api/host/templates` | `{ templates: [{ id, name, description, source, version, hidden, edited, update, usedBy: [slugs] }] }`, every template the host can see (see "Templates"); `edited` is true for a bundled template with the host's edits, and `update` is `{ shippedVersion }` while its "updated in this image" notice is open, else null |
| `GET /api/host/templates/:id` | `{ template }`, the template in full, with `source`, `version`, `hidden`, `createdAt` and `updatedAt`; an edited bundled template adds `shipped`, the shipped template in full, for compare; 404 `There is no template called <id>.` |
| `POST /api/host/templates` `{ ...the template's fields }` | 201 `{ template }`, saved as version 1, not hidden; 400 `{ error, problems }` (the first problem, then every one); 409 `There is already a template called <id>.` |
| `PATCH /api/host/templates/:id` `{ ...fields?, hidden? }` | `{ template }`. Any field raises `version` by one and reaches every environment using it at once (its live part); a field sent as `null` is removed; `id`, `version` and the dates are ignored. `{ hidden }` alone hides or shows it, with no new version. A bundled id takes the same body and checks, kept as the host's edit (see "Editing a bundled template"). 400 `hidden must be true or false.` or `{ error, problems }`; 404 as above |
| `DELETE /api/host/templates/:id/edits` | Reset a bundled template to the shipped file: `{ template }`, the edit dropped and `version` up by one. 400 `Only a bundled template can be reset.`; 409 `<name> has no edits to reset.`; 404 as above |
| `POST /api/host/templates/:id/update` `{ keep: "shipped" \| "mine" }` | Answers the "updated in this image" notice: `shipped` is a reset (above); `mine` keeps the edits and closes the notice, with no new version. `{ template }`; 400 `keep must be shipped or mine.`; 409 `There is no update to review for <name>.`; 404 as above |
| `POST /api/host/templates/:id/duplicate` `{ id, name }` | 201 `{ template }`: a new host template with the fields of the template in use (bundled, edited or not, or a host one), version 1, not hidden. 400 `{ error, problems }`; 409 `There is already a template called <id>.`; 404 as above |
| `DELETE /api/host/templates/:id` | `{ ok: true }`; 403 `Bundled templates can't be deleted. Hide it instead.`; 409 `Environments use this template: <names>. Hide it instead.` (the environment word is the host's); 404 as above |
| `GET /api/host/templates/:id/export` | the template file (`Content-Disposition` `<name>.template.json`), bundled ones included; an edited bundled template's file is the template in use plus `"edited": true`, which every import ignores without listing it in `dropped`; 404 as above |
| `POST /api/host/templates/import[?id=<new id>]`, the file's text as the body (any content type) | 201 `{ template, dropped }`, keeping the file's `version`; `?id=` saves it under another id. 400 `That isn't a <product> template file.`, `This template was made by a newer version of <product>.`, `That template file is in an older format. Export the template again and import the new file.` or `{ error, problems }` (<product> is `PRODUCT_NAME`); 409 `There is already a template called <id>.`; 403 from another origin with a cookie (`sameOriginOnly`) |
| `POST /api/host/themes/check`, a theme file's text (or its JSON) as the body, at most 16 KB | For the template editor's theme picker: reads the file exactly as `POST /api/themes/import` does and stores nothing. 200 `{ theme: { name, author?, light, dark }, dropped }`, `dropped` listing the keys left out; 400 `{ error }` with the theme file's sentence (`That isn't a <product> theme file.`, also for a body over 16 KB or one the parser can't read; `This theme was made by a newer version of <product>.`; `That theme file is in an older format. Export the theme again and import the new file.`; or the no complete set sentence); 403 from another origin with a cookie (`sameOriginOnly`) |
| `POST /api/host/environments/:slug/owners/:login/first-password` | 200 `{ url }`, a new first-password link (24 hours, single use); see "The first password". The list's `awaitingFirstPassword` is the owners it is for |
| `POST /api/host/environments` `{ slug, name, plan?, template?, owner?: { login, displayName, password } }` | 201 `{ environment }`; 409 `"<slug>" is already in use`; a bad slug answers `cleanSlug`'s own error; 400 `There is no template called <id>.` or `A template is named by its id, such as travel.` |
| `PATCH /api/host/environments/:slug` `{ name?, plan?, status?, template? }` | `{ environment }`; 404 `no such environment`; 400 for a status not in the list. With `template` (an id; there is no "none") it switches the environment's template, building the environment if it isn't built yet, and `environment` also carries `template` and `offer` (see "Templates"); 400 `There is no template called <id>.`, `A template is named by its id.` or `Every environment has a template; pick one.` (the environment's own word) |
| `GET /api/host/environments/:slug/template` | `{ template, offer, choices }`, as the owner's `GET /api/environment/template`; read-only; 404 `no such environment` |
| `POST /api/host/environments/:slug/template/apply` `{ offerId, version, modules?, spaceDefaults?, starterSpaces? }` | `{ environment }` with `template`, `offer` and `made`; the same body and refusals as the owner's apply (`offerId` and `version` are required); the starter spaces ticked are made by the environment's first owner, not by the host; 404 `no such environment` |
| `DELETE /api/host/environments/:slug` | `{ ok: true }`, the data moved to `DATA_DIR/environments-deleted/<slug>-<ms>/`, never removed; 404 `no such environment` |
| `POST /api/host/environments/:slug/backup` | the environment's folder as a zip (`Content-Disposition` `<slug>-backup.zip`), every regular file byte for byte, private chat and person data included; a symbolic link is not followed and is logged by path; 404 `no such environment` |
| `POST /api/host/environments/:slug/restore` | see "Refused environments", Restore |
| `DELETE /api/host/environments/:slug/owners/:login/mfa` | `{ ok: true }`; 404 `no such environment` or `no owner with that login there` |
| `GET` and `DELETE /api/host/flight-schedule[?number=]` | The flight schedule every environment shares: its counts, forgetting one number, or clearing it all. The answers and refusals are in [api-modules](../api/api-modules.md), "Flight lookup" |
| `GET /api/host/server-log[?log=&area=&level=&q=&before=]` | The host admin's read of the server log: `{ entries, more }`, the newest 100 lines first, each `{ at, ref, area, level, env, who, role, method, route, status, reason, detail, space, module, addr, count }` (see "Server log" in [architecture-overview](architecture-overview.md)). `log` is `host` (the host's own lines), an environment's slug (read from its folder whether it is open or not) or `all` (the default: the host's and every environment's, merged newest first); `area` is one of `github`, `signin`, `refused`, `server`, `modules`, `storage`, `startup`, `page`; `level` is `error`, `warn`, `info` or `problems` (warnings and errors); `q` is at most 100 characters, found in a line's reference, reason, route or account key, in any case; `before` is a time like `2026-11-16T10:00:00Z`, the page before it, taken from the last line of the page before. `Cache-Control: no-store`. 401 `sign in first` signed out; 404 `no such environment` for a slug that is none; 400 `area is one of github, signin, refused, server, modules, storage, startup, page.`, `level is one of error, warn, info and problems.`, `q is at most 100 characters.` or `before is a time, like 2026-11-16T10:00:00Z.` Lines hold account keys and roles, never names |
| `POST /api/host/billing` `{ slug, plan, event }` | `{ environment }` (was `{ tenant }`); no session, a signature: 401 `bad signature`, 404 when `BILLING_SECRET` is not set |

### The server log's other routes

These are served at every address, not only the console's, and are described with the log in
[architecture-overview](architecture-overview.md), "Server log".

| Route | Answer |
|---|---|
| `GET /api/server-log[?area=&level=&q=&before=]` | An environment's own log, for its owners (and a single install's admin): `{ entries, more }`, the newest 100 first, each line as above without `env`. The filters and their 400 sentences are the host route's. `Cache-Control: no-store`. 401 `sign in first` signed out; 403 `Only owners can read the server log.` for a moderator, a member or a guest (the environment's word for owners; an agent is refused by the agents' gate first) |
| `POST /api/page-report` | What a browser reports about a page of ours it blocked. Public: no session is read. The body is `application/csp-report` (what `report-uri` sends) or `application/reports+json` (what `report-to` sends), at most 8 KB; the route reads a body as that type or no other. **204** for a report that could be read, whether or not it made a line. **415** `A page report must be sent as application/csp-report or application/reports+json.`; **413** `A page report may be at most 8 KB.`; **400** `A page report could not be read.` (not JSON, or not a report of its type); **429** `Too many page reports came from this address; try again in a minute.` after 30 requests a minute from one address (each request counts), with one `refused` line when it starts refusing. A line is written only for a page on the host the report came to: in the log of the environment that host names, the host's own for the console and the product host, and none for an address that is no environment or a page on another host. A report of another type (a deprecation, a crash) makes none. One line a minute for each route and directive, however many browsers send it |
| a 500 from the last-resort handler | `{ "error": "server error", "ref": "K7Q2MX" }`: `ref` is the reference of the `server` line (or, when the disk refused a write, the `storage` line) written for it; it is left out only when no line could be written. A failed file save answers `ref` in the same way. A 502 our code answers after a service failed has its line and no `ref` |

The framing policies that name the report route are `frame-ancestors 'none'; report-uri /api/page-report` (the app shell, with
`X-Frame-Options: DENY`) and `frame-ancestors 'self'; report-uri /api/page-report` (the pages our own frames hold, with
`X-Frame-Options: SAMEORIGIN`). There is no `Reporting-Endpoints` header and no `report-to`.

## Refused environments

Data that records a migration part this server does not know is from a newer version, and is refused rather
than read in a shape this server does not understand (plan-names decision 22).

- **At startup, when nothing else can run.** An unknown part in `host.json`, or in the one environment of a
  single-environment install, logs one line and exits with code 1; so does an unreadable `app.json` on a single
  install (see "Data that cannot be read" above). For an unknown part, the line names the file and the part:
  `<file> records the migration part "<id>", which this version of <product> does not know: this data is from a
  newer version of <product>, so it will not be opened here.` (<product> is `PRODUCT_NAME`)
- **On a hosted server, one environment.** `buildAtStartup()` in `index.js` skips an environment whose build
  throws a `MigrationError`; the others and the console keep running. `environmentFor()` keeps the refusal in
  `refusals` (by slug: `reason`, `file` relative to `DATA_DIR`, such as `environments/beta/app.json`, the full `message`, the sentence, `at`), logs
  the message once per refusal, and tries to build again on every request, so a fixed or restored environment
  opens without a restart. The log line for a skipped environment adds "This environment is skipped and answers 503
  until its data is restored or fixed; the others run as usual." Until it builds, the error handler answers 503 with
  `{ error: "This environment's data is from a newer version of <product>." }` (`newer`),
  `{ error: "This environment's data could not be read. The host admin has been told." }` (`unreadable`) or
  `{ error: "This environment's data could not be updated. The host admin has been told." }` (`failed`), or a
  plain HTML page with the same sentence for a browser asking for a page. The file and the detail go to the log
  and the console only. A refused environment is answered 404 by `GET /api/product/environment`, and the console's
  map-region search skips it.
- **The console's list.** `GET /api/host/environments` gives each environment
  `refused: null | { reason: 'newer' | 'unreadable' | 'failed', file, message, at }`, and every `usage` count is `null` while
  it is refused.
- **Restore.** `POST /api/host/environments/:slug/restore` checks the zip before touching anything: when the
  `app.json` or `tavern.json` that would land (names normalised, the last of a repeated entry) records an
  unknown part, it answers 400 `{ error: "This backup is from a newer version of <product>." }` and the
  environment is unchanged. Otherwise it replaces the environment's folder, builds it at once, and answers
  `{ ok: true }`, or `{ ok: true, refused: { reason, file, message, at } }` when the restored data is itself
  refused. A backup whose `app.json` (or `tavern.json`, when there is no `app.json`) is not valid JSON or not an
  object is refused the same way, before anything is replaced: 400
  `{ error: "This backup's data can't be read, so nothing was restored." }` (`UNREADABLE_BACKUP`). The other
  answers are as before: 404 `no such environment`, 400 `choose a zip file to restore`, and
  400 with the zip reader's message. A restore always drops `secrets` from the zip's `app.json` (see the next section).

## The owner's copy and a restore

`GET /api/environment/export` (an owner; hosted only, else 404 `not hosted`) answers the environment's zip, `<slug>-export.zip`,
with `Cache-Control: private, no-store`. It is built from allow-lists in `server/environment-export.js`: a field of `app.json`
or a file is in the copy only when the module names it, so anything added later stays out until someone classifies it.
The host's backup is not filtered.

- **Left out of `app.json`:** `secrets` (the session key and the stream key), `invites`; on each person `passwordHash`,
  `linkToken`, `mfa`, `externalCalendars`, `calendarFeed`, `firstPassword`; on each space `guestToken`; `settings.publishedCalendarFeed`.
  The AI Assistant's setting (`modules/assistant/ai.json`) is kept without any `key`; the key is the module's sealed secret in `modules/secrets.json`, which is never copied.
- **Left out of the files:** `secrets.key`, the pre-names copies, `chat-private.json`, `ai-threads.moved.json`, `visits.json` (when each person last saw Home and entered each space; personal state, [api-today](../api/api-today.md)), each person's
  module data, hold and uploads (`modules/<id>/data|trash/person-<key>.json`, `modules/<id>/uploads/person-<key>/`), a library
  module's `*.shares.json`, and half-written files (`*.tmp`, `*.part`, names starting with a dot).
- **Still in the copy:** logins and display names, module notifications, AI-log counts (never the text), module setting
  values (a typed address can carry a key), a space's link, and the Vault's file records (names and sizes).
- **Symbolic links.** Neither the export nor the backup follows a link inside an environment (for example `modules` linked to
  another disk): it is left out, and the server logs each skipped link by path with `console.warn`. A symbolic `DATA_DIR`
  or environment folder itself still works.
- **The guard.** `tools/check-environment-export.mjs` (in `npm run check`) fails when a person, space or aside field, or a
  file, is on neither list. Settings fields are classified by hand.

**The server log in a copy and a restore.** `server-log/` is in the host's backup and never in an owner's copy
(`server/environment-export.js` leaves it out of the allow-list, and a restore of a hand-made zip drops one). A restore
keeps the environment's own `server-log/`. When the folder has a real `server-log/` (a folder, not a link), the restore
deletes every entry except it and drops any zip entry under `server-log/`, so the live log, which is newer than the
backup's, is never moved and survives a restore that fails half way. With no live log the folder is wiped as before and
the backup's `server-log/` is written like any other file; an owner's copy carries none. If the log can't be checked, one
console line says so and the restore goes on. The restore then writes its own `startup` line in the host's log and in the
environment's (the kept one), naming the host admin's key and whether it was a backup or an owner's copy.
`agent-log/` is replaced by a restore like any other entry.

**A restore** (the host's restore, of an owner's copy or of a backup) removes `secrets` from the zip's `app.json`
(`restoreEntries`), so `Store.load` makes a new session key and a new stream key. It also replaces a stored session key shorter
than 43 base64url characters, or a stream key shorter than 24. The result for people:

- everyone is signed out; "remember this device" cookies stop working; guests open their guest link again; visitors to a
  password-protected Vault share enter the password again;
- every OBS browser source and keyed link needs the new stream key from Settings;
- from a host backup, passwords, personal links, guest links, invites and calendar feeds survive; from an owner's copy nobody
  has a password or link until the host admin gives out new ones;
- a person record with `hostAdmin: true` keeps no `passwordHash`, `linkToken` or `mfa` (dropped on load and on restore);
- a record with role `admin` that is not the host admin's stand-in is restored as `owner`.

## Templates

A template is a lens over the environment's catalog ([plan-templates-redesign](../plans/plan-templates-redesign.md), built in steps 1 to 15b; the owner's view is [userguide-templates](../userguides/userguide-templates.md)). It is data, not code: `templates/<id>.json` at the repository's root (the Dockerfile copies `templates/`), the host's own and an owner's own, all read and checked by `server/templates.js`. Nothing in the code knows which template names which module.

**Three tiers.** The **environment** is the catalog: the modules installed, its own whole reaction and icon lists, its template and its own default theme. A **template** is a lens over it: the words people may rename, what the modules a space has are called, how each module behaves, the phases, the Default Workspace, the call's defaults, extra reactions and icons, starter spaces and starter content. A **space** records the template it reads (its own choice, or the environment's when it was made) and has its own dates and data; Home reads the environment's. Every route and page reads a template through one resolver, `Store#lookOf(spaceId)` (below).

**Where templates come from.** `templateCatalog(env)` in `server/index.js` gathers them, each with a `source`:

- `bundled`: `templates/<id>.json`, released with the image. On a hosted server the host can edit one in place; the edit is kept in `host.json`, not in the file (see "Editing a bundled template"). A bundled template is not deleted, and a template in use is not deleted.
- `host`: `host.json`'s `templates: [{ ...the template, version, hidden, createdAt, updatedAt }]`, made, edited and imported on the host console (`HostRegistry#putTemplate`, `#removeTemplate`). Only on a hosted server.
- `own`: an owner's own, in the environment's `app.json` `templates: [{ ...the template, version, createdAt, updatedAt, copiedFrom: { id, version } }]` (`Store#putOwnTemplate`, `#removeOwnTemplate`), on a hosted server and a single install alike. An owner copies any template the environment may use, edits and deletes their own, imports a file as one and exports any. At most 20 (`MAX_OWN_TEMPLATES`). A backup carries them, and the owner's copy of an environment does too.

Ids are unique across every source an environment sees: a new, copied or imported template with a taken id is refused with 409 (the host's own new, duplicated and imported templates are also checked against every environment's own, and the sentence names the environment). A host template that has a bundled template's id keeps it, and the bundled one isn't offered on that server (logged once). An owner's template whose id another source has is left out (logged once). A stored template that fails its check is left out with a log line.

### The file

One shape for every source. The product is not released, so the shape was replaced, not migrated: `formatVersion` stays 1 and a file in the old shape (`verbs`, `moduleNames`, `moduleIcons`, `theme`, a list for `modules`) is refused.

```json
{
  "id": "project", "name": "Project", "description": "Run a project together: ...", "version": 2,
  "words": { "space": { "one": "project", "many": "projects" } },
  "home": { "one": "Projects", "many": "Projects" },
  "icons": { "home": "diagram-project" },
  "modules": {
    "schedule": { "name": "Project plan", "settings": { "datesRequired": true, "dependencies": true } },
    "calendar": { "labels": { "event": { "one": "meeting", "many": "meetings" } } },
    "documents": { "starter": { "doc:projectbrief": { }, "text:projectbrief:briefch1": { } } },
    "chat": {}
  },
  "call": { "joinOnEntry": false, "position": "top", "layout": "grid" },
  "workspace": { "shared": [{ "name": "Working view", "icon": "diagram-project", "shape": "wide-narrow", "areas": ["schedule", "todo"] }], "tabs": [{ "shared": "Working view", "show": true }, { "id": "calendar", "show": true }, { "id": "documents", "show": true }] },
  "phases": [{ "id": "start", "label": "Start" }, { "id": "build", "label": "Build", "main": true }],
  "phaseMeasure": "dates",
  "reactions": [{ "id": "ship", "glyph": "...", "label": "Ship it" }],
  "iconSet": ["rocket"],
  "spaceDefaults": { "profile": "participants" },
  "starterSpaces": [{ "name": "Your first project", "description": "A place to try things." }],
  "settings": { "showCalendar": true, "showMap": false }
}
```

`problemsOf()` in `server/templates.js` checks every field; a key it does not know is refused with `"<key>" is not a template field; the fields are ...`, never dropped (a file is the easiest way to hand a server a hostile template). A template is at most 128 KB (`MAX_TEMPLATE_BYTES`) and 16 levels deep, and no key anywhere may be `__proto__`, `constructor` or `prototype`. The fields:

- `id` (lowercase letters, digits and dashes, starting with a letter; it must match the file's name), `name` (1 to 40 characters), `description` (1 to 200), `version` (a whole number, 1 to 1,000,000; a bundled file without one is 1).
- **`modules`**: one object by module id, in display order (`"*"` is refused: a template lists what it sets up), each `{ name?, icon?, settings?, labels?, starter? }`. Any other key is refused: `modules.<id>: a template sets only name, icon, settings, labels and starter.` That sentence is how a template never reaches a module's permissions, uploads, refs, actions, hooks, events, destinations, secrets or files. At most 60 entries; `chat` must be listed (it has no switch of its own yet). `name` is a display name (the store's `displayNameProblem`) and `icon` a plain solid Font Awesome Free icon. `settings` holds only keys the module's manifest marks `driven` or `default` (a key marked own or unknown: `modules.<id>.settings: "<key>" is not a setting the <id> module lets a template set.`; of a refused type: `... "<key>" is a <type>, so a template can't set it.`; a person's own marked driven: `... is each person's own, so a template can only suggest it.`), each value checked by the module's own setting rules (`cleanValue`, `server/module-settings.js`). `labels` holds only keys the manifest declares in `labels`, each `{ one, many, a? }` by the word rules (`words.cleanWord`). `starter` (below) only for a module whose manifest says `"starter": true`.
- **`words`**: only `space`, `moderator`, `member` and `visitor` (`words.SPACE_KEYS`). A locked word is refused: `words: "<key>" reads the same everywhere, so a template can't change it.` `home` is its own field (`{ one, many }`), read only when the template is the environment's default template. A template with a `lobby` field, which older ones had, is refused like any field a template does not have. There is no `verbs`: the `enter` and `layout` verbs are locked. `icons` takes only `home`.
- **`account`**: `{ one, many }`, what an account reads as outside a space, for a template whose `member` word names only the level (Travel: `member`, while `words.member` is `planner`). Read only when the template is the environment's default.
- **`flags`**: up to 8 of `{ key, one, many, on }`, the marks a person in a space on this template can carry; `on` says whether everyone who joins has it.
- **`call`**: `{ joinOnEntry?, position?, layout? }`, the three core call settings, each a default the owner, a moderator and each person may change. `position` is one of `top`, `bottom`, `left`, `right`, `float`, `workspace`, `window`; `layout` one of `grid`, `strip`, `focus`, `spotlight` (`server/call-settings.js`).
- **`opensOn`**: what a space opens on when entered, at the top level and not inside `workspace`: `"dashboard"` (also what a missing key means), a module workspace's id such as `"conference"`, or `{ "shared": "<name>" }`. It must be `"dashboard"` or a shown entry of the template's own `workspace.tabs`, else `"opensOn" must be "dashboard" or a workspace in this template.` (`problemsOf` and `cleanTemplate` in `server/templates.js`). Gaming, Mentoring and Social name `"conference"`. A space may carry its own `opensOn` (a workspace id, `"dashboard"`, or none to follow the template), read live with the template's by `lookOf()` and `Store#opensOnOf()`; see [api-modules](../api/api-modules.md), "A template's layout".
- **`scene`**: the picture Get started draws in an environment on this template: one of `shopfront` (what a missing key means), `castle`, `library`, `mountain`, `building-site`, `schoolhouse`, `lounge` or `camper-van`; anything else is refused: `"scene" must be one of ...`. Read live, like the words. The drawings are in `public/get-started-scenes.js`.
- **`workspace`**: what a new space starts with, `shared` and `tabs`; any other key is refused: `workspace takes only shared and tabs.` `shared` is a list of shared workspaces (at most the space's limit, each name once), each `{ name, icon?, shape, areas }`: one of the six shapes and a module id or `null` for each area (see [architecture-canvas](architecture-canvas.md), "Layout shapes and the picker"). Every module in `areas` must be one of this template's `modules` and have a place on the canvas (`surfaces.canvas`). `tabs` is the order of the space's tabs and which show, each row `{ id, show }` for a module's workspace (the Conference's too) or `{ shared: "<name>", show }` for one of `shared`; the first shown row opens first. The rules for an area are in [api-modules](../api/api-modules.md), "A template's layout".
- **`phases`** (at most 12, `{ id, label, main?, icon? }` as before) and **`phaseMeasure`**: `dates` (the default), `goals` or `progress`.
- **`reactions`** (at most 40) and **`iconSet`** (at most 60): additions only, put on top of the environment's lists. A save no longer refuses a repeat of the built-in set, because a template does not know which environment will read it; a repeat of an entry the environment's list has is dropped where the lists are joined. A repeat inside the template's own list is still refused: `reactions[<i>]: the id "<id>" is listed twice.` or `reactions[<i>]: <glyph> is listed twice.` A glyph may hold the zero-width joiner that emoji are built from and no other hidden character (`reactions[<i>]: each reaction needs a glyph of 1 to 8 characters, with no hidden characters.`). `theme` is gone; the theme left templates.
- **`spaceDefaults`**: `profile` only (`roleplaying`, `participants` or `characters`).
- **`starterSpaces`**: at most 5 `{ name, description? }`, a name of at most 40 characters (what a space's name may be; a longer one is refused, not cut) and a description of at most 300.
- **`settings`**: the environment-wide allow-list applied once when an environment is made from the template: `language`, `clock`, `currency`, `loginText`, `allowRegistration`, `mfaRequired`, `maxQuality`, `allowScreenShare`, `allowAsides`, `allowPrivate`, `allowReactions`, `showCalendar`, `showMap`, `showTodo`, `calendarFeeds`, `otherCalendars` and `publishedCalendar`. No theme keys.

**No template is the plain one.** There is no Default template and no `templates/default.json`; a template always lists the modules it sets up (`modules` is required, and it must list `chat`). An environment is made from a template: the host console and the product page's sign-up answer 400 `Pick a template.` when none is named, or when the one named is not on this server or is hidden. A single install on new data with no `TEMPLATE` does not start (`docker-compose.yml` sets one). An environment that records no template, or one this server no longer has, reads none: the core words, the modules' own names and no phases (said once in the log).

**The shipped templates** (`templates/`, recorded in `tools/template-versions.json`): `games`, `learning`, `mentoring`, `project`, `school`, `social` and `travel`, at the versions in that file. Each lists the modules it sets up, with names, labels and settings for them; its call, workspace, phases and measure are in its file, and the table in [userguide-templates](../userguides/userguide-templates.md) says them in words. Read as code, not run: the older per-template detail that used to follow here (which planner each lists, the Vault's name, the Assistant) is not repeated, because the files are the record.

Every bundled file is checked when the server starts, and an invalid one stops the start with a line naming each problem; a host template, an owner's and an import are checked before they are saved. `tools/check-templates.mjs` (in `npm run check`) checks the same, against the real manifests.

**A bundled template's version is raised by hand** when what it applies or creates once changes (its modules, settings, space defaults, reactions, icon set, workspace, starter spaces and starter content; `templates.appliedOnceFingerprint()`); a change to words, phases or names alone needs none, since those are live. `tools/template-versions.json` keeps each bundled template's version beside a fingerprint of that part, and `check-templates` fails when the part changed but the version didn't, or when either is new and not recorded. After raising `version`, record it with `node tools/check-templates.mjs --update`.

### Resolution per space

`Store#lookOf(spaceId)` (`server/store.js`) answers everything a template gives a place: `{ template, words, verbs, phases, phaseMeasure, modules, names, labels, settings, call, workspace, reactions, icons, inUseIcons }`.

- **Phases.** In a space, `phases` and `phaseMeasure` are its set in force (`Store#phasesInForce`): none while `phasesOff`, else its own `phaseSet`, else its template's ([api-modules](../api/api-modules.md), "A space's own phases"). `Store#phaseSetOf` answers the set even while hidden, for Configuration and for checking a save; the rule for a set, a template's or a space's, is `server/phase-set.js`.
- **Which template.** A space reads the one it records (`space.template`, from `Store#spaceTemplateFor`); there is no switch that turns this off and no fallback to the environment's. A space that records none, or an id this server no longer has (said once in the log), reads no template. Home (no space) reads the environment's (`Store#environmentTemplate`); an aside reads the template of the space it was pulled out of. Never two mixed.
- **Words.** The owner's own words for `space` and `member`, then the template's, then the defaults. Every locked word and both verbs read the defaults whatever any template holds. `home` is the environment's.
- **Modules.** A template names and sets up modules; it never decides which are on. `Store#lookOf` answers every module that is enabled for the environment (`enabledModuleIds`), in the catalog's order, whatever the template lists, and the template's `name`, `icon`, `settings` and `labels` for the ones it has an entry for. Whether one is **on in a space** is `ModuleManager#onInSpace(entry, manifest, spaceId)`, the one check every route asks: it is enabled in the catalog with what it requires running. A template never turns a module off in a space, and a space cannot turn one off on its own. A module that is off keeps its data. `store.lensStamp` (the module registry's revision, and the host's templates) is what the memo of templates by id (`templateNamed`) is thrown away on, so an edit is read on the very next ask. `problemsOf` (`server/templates.js`) also refuses a tab row that names a module the template does not list.
- **Names, labels, settings.** `names` is `{ <id>: { name, icon } }` (the owner's own, then the template's, else null: the manifest's); `labels` and `settings` are the template's entries as stored, each only for a module the template gives some. They are not trusted: the manifest layer re-checks them (below).
- **Call.** The defaults, then the template's `call`, then the space's own `call` (`resolveCall`); a key the space does not hold is the template's. An aside reads its origin's.
- **Reactions and icons.** The environment owns the whole lists: `settings.reactions` (at most 300) and `settings.icons` (at most 400), in the owner's order. They start as the built-in lists in `server/default-lists.js` (105 reactions, 113 icons). `Store#load` copies those into a store once, when it first loads, and marks it `settings.builtinListsSeeded`; an environment stored before that gets the built-in lists once, and the additions it held under the old rule are dropped (no data migration; the owner lists them again by hand). Nothing else reads `default-lists.js` when a list is resolved. `lookOf()` and `allIcons()` answer the environment's list in its order, then the template's `reactions` and `iconSet`, a repeat of an entry before it dropped: a reaction by id or by glyph, an icon by id only. A template never changes or removes an environment's entry, and a space has no list of its own. The first six reactions of the resolved list are the call's keys 1 to 6. `PATCH /api/settings` stores the lists as sent, cleaned for shape, and may remove any entry, built in or not ([api-modules](../api/api-modules.md), "Reactions and icons"). A template's icons (its `iconSet`, its home icon and its modules' icons) are read live from the template the place reads and are never copied into `settings.icons` (#888); a space on a template of its own reads that template's additions, not the environment's. `inUseIcons` is the icons the environment still shows that the offered list no longer holds, for drawing only: the home icon as shown, each space's link icon, each module's display icon, each saved layout's icon and each person's system-layout icon (`Layouts#iconIds`, cached until the next layout write). An owner may therefore remove an icon that is in use; it keeps drawing and is not offered again. Real Font Awesome Free solid icons only (`server/fa-solid.js`, read once), at most 200 after the offered ones are left out; the pages draw from `icons`, then `inUseIcons`, then the link icon (`public/brand.js`), and no picker offers them. Saving back the icon a layout, a space or the environment already has is accepted; a changed one must be offered. The starter spaces are recorded on their template (see "Starter spaces and starter content").
- **Phases and the measure.** The template's own for a space on a template of its own; an aside reads the environment's.

`Store#moduleLens(place, moduleId)` is what the settings layer reads: the template's `settings` and `labels` for that module at that place, the template's name (for those who may change settings, never for a module) and what the place calls the module.

**The server's own sentences.** `server/words.js` `useCurrent` reads `store.wordsNow()`: the words of the space the request is about, else the environment's. The space comes from a second `AsyncLocalStorage`, `spaceContext`, set by a router in front of every `/api/spaces/:id` route, and only when the viewer may enter that space (`spaceAccess.mayEnter`); for anyone else the answer to an id reads exactly as for an id that does not exist.

**The pages.** `public/words.js` keeps the environment's words (and `localStorage`) and adds a scoped set: `setSpaceLook(look)` when `space.js` has read the space's look on entering, `clearSpaceLook()` on Home, another space or out, and `envWord(key)` for what is above a space (the switcher, the bell, Home). The scoped set is never written to `localStorage`.

### The manifest marks, labels and starter

The server reads three additions to `module.json` ([api-modules](../api/api-modules.md), "Module manifest"), checked at install (`server/modules.js`): a `template` mark on a setting (`driven` or `default`; absent is the module's own), `labels`, and `starter`. The settings layer (`server/module-settings.js`) takes a template layer:

- `ModuleSettings#layerOf(manifest, place)` asks `lens` (set by `server/environment.js` to `store.moduleLens`) for the template's values at that place and keeps only the keys the manifest marks (`templateValuesFor`), each made to fit by the setting's own rules, in a null-prototype object; one it cannot read is left out, not a failure.
- `values()` and `effective()` resolve **driven** (the template's value wins whatever is stored), **default** (a stored value wins; else the template's; else the manifest's default; so an owner's environment-wide value wins in every space) and **own** (the manifest's). `defaults()` is the same with nothing stored.
- A write of a driven setting the template gives a value is refused with 409 `<module>'s <label> is set by the <template> template; ask an owner to copy the template to change it.` (the same value is left out, so a form saving several settings still saves the rest). A `null` for a default setting forgets the stored value, so the template's applies again (the forms' **Reset**).
- `GET /api/module-settings/:scope` and the module's own settings answer each setting with `template` (`driven`, `default` or null), `templateValue` and `templateName` (only while the template gives it), `locked` and `stored`. Every other module setting is the module's own, and a template never touches it.

`labels` are read as `effectiveLabels(manifest, templateLabels)` (`server/module-labels.js`): for each key the manifest declares, the template's word when it is a good one, else the manifest's. The module context carries them as `locale.labels`, and the SDK as `host.locale().labels` and `host.util.label` ([api-module-sdk](../api/api-module-sdk.md)).

### Starter spaces and starter content

`server/starter.js` holds what can be said without the server; the writes are `fillStarter()` in `server/index.js`.

- **When.** Once, when a space is made (`POST /api/spaces`, and each of an environment's starter spaces). `Store#claimStarter(spaceId)` records `starterDone: true` on the space first and answers true only once, so nothing writes twice, whether or not every write passed. Never on a change of template, a restore or a demo load (`POST /api/spaces` takes `starter: false`, which the demo loader sends; it claims the space and writes nothing).
- **What.** The template's `modules.<id>.starter`: the module's own data keys and values, written into that space only, as the person who made it, through `moduleAccessAt` and `putModuleValue`: the module on there and opted in as installed now, that person's write permission, the module's guards, the key rule and the size caps, and never over a value already there (`expected: 0`). At most 20 keys per module and 64 KB per template (`starterBlocks`); a module that takes none, a module id that is no id, a prototype key and a starter over the limits are each left out and said in the log. A write that fails is skipped and logged; the space is still made.
- **Starter spaces.** A template's `starterSpaces` are made once, when an environment is made from the template, in the same step that records `appliedAt` and only when the data folder was fresh (`makeStarterSpaces`): never on a restore or a later start, and on a switch only the ones the owner ticks in the offer (see "The offer"). Each is recorded on its template (`chosenTemplate`), so a later switch of the environment's template leaves it on it. The creator is the environment's first owner, else its admin, else the host admin's stand-in, else nobody (the spaces are made; their starter content is skipped). A space that cannot be made is logged and the rest still are.
- **No rate limit.** Starter writes go through `putModuleValue` and so skip the module data route's rate limit (`overLimit`); the caps above are the only bound.

### The phases' measure

`phaseMeasure` (in a space with phases of its own, `phaseSet.measure`) says what a phase is measured by (`server/phase-measure.js`, pure; `phaseStatesOf(spaceId)` and `phaseTallyOf` in `server/index.js` read the entries):

- `dates`: the dates on the space's timeline, as before; no state.
- `progress`: a **Done** switch per phase, stored on the space as `phaseDone: { <phase id>: true }` (`Store#setPhaseDone`; at most 50 ids, so stale ones are kept as the phase dates are). The first phase not done is the current one.
- `goals`: every planner entry that names the phase is done. The entries are every module's `plan` refs in a module on in that space whose `summary` maps `phase` (read with `objectSummary`, at most 5,000 a planner); an entry counts when it has a `phase` that is one of the template's and a `done` that is true or false (`tallyOf`). A phase no entry names uses the same switch. The count is kept per space for 5 seconds (`PHASE_TALLY_TTL_MS`, `ModuleData.memo`), and is read again at once when any planner's data, the planners on or the phase ids change, so a poll that closes by its time is never more than 5 seconds old. A phase id such as `constructor` or `toString` is counted and measured like any other (the tally has no prototype).
- Routes: `GET /api/spaces/:id/phases` and `PUT /api/spaces/:id/phases/:phase/done` ([api-modules](../api/api-modules.md), "Phases on a space"). The module context carries each phase with its state and `phaseMeasure`, so `host.phases()` has them.

### Core call settings

A space may hold `call: { joinOnEntry?, position?, layout? }`, each a key the template's `call` supplies when missing; `PATCH /api/spaces/:id { call }` ([api-modules](../api/api-modules.md)) is for owners, the admin and the space's moderators. The environment's old `autoJoinCall` setting is gone. The page reads the resolved values from the space's look (`look.call`, with `CALL_DEFAULTS` under them); a person's own position and layout, kept in their browser, win once picked, and a start from the template is never written to that record. Joining on entry joins with the microphone and camera off; where the browser wants a tap first (`browserNeedsTap()`: no user activation yet, as on a reloaded page on an iPhone or iPad, and an unknown counts as needing it), the page shows **Join the call** and says once "Your browser needs a tap before the call can start." The rule is `shouldAutoJoin()` in `public/opens-with.js` (never in an aside, only where **Join the call** would show, not for a person who left the call since they entered). They move to the call's manifest when the call becomes a module (plan-release decision 7).

### Workspaces and pins

A template's `workspace` is the first version of a new space's shared workspaces and tabs. `Store#seedWorkspaces` writes each `shared` entry as a shared workspace of the new space and `workspaceSeed` builds its `tabs` from the template's `tabs` row by row (a workspace the template leaves out is hidden), then the owner owns them: a later change of template touches none of it, and `PATCH /api/spaces/:id` takes no `opensWith`. The shared workspaces and the tab list are two parts of the template's offer (`workspace` and `tabs` in `PARTS`, `server/templates.js`): a space that exists is offered the shared workspaces it lacks, and a space whose tabs were set from another version of the list (`tabsFrom` on the space) is offered a reset (`resetTabs`) or can keep its own (`keepTabs`). The **pin rule**: a Fixed Workspace the owner shows is `pinned` on its system layout, and nobody hides it for themselves, by any route (`PATCH .../layouts/system/:id` with `tab: false`, `DELETE .../layouts/:id/favorite`): 409 `The owner keeps this one in the bar.` for a person, and for someone who may set the owner's tabs `To take this one out of the bar, hide it for everyone in Configuration.`; a hide already stored is ignored and never rewritten, the Workspace is always shown, and the owner's own hide still wins with its own sentence.

### Each person's theme

A person's account may carry `theme: <theme id> | null` (kept by `Store#setPersonTheme`, in the owner's copy of an environment); `PATCH /api/me { theme }` and `GET /api/me/themes` ([api-modules](../api/api-modules.md)). `/theme.css` for that person is the chosen theme's, the environment's for everyone else. Deleting a theme puts everyone who chose it back on the environment's and tells their open pages at once (the `mode` event). A guest has no choice: 403.

### Followed live, and applied once

Live (read from the template on every build, and a host template's or an owner's edit reaches every space reading it at once, `refreshTemplateLive()`): words, the Home word, phases and their measure, the home icon, module names, labels and settings, the call, the Default Workspace, and the added reactions and icons. Applied once, when an environment is made from the template (or offered on a switch): `settings`, `spaceDefaults`, the modules it lists (offered to turn on), and `starterSpaces` (made on creation, and on a switch only the ones the owner ticks). The template's home and module icons are not applied: they are read live (`store.allIcons`) and never copied into `settings.icons`. It is recorded in `app.json`'s `template`: `{ id, appliedAt, appliedVersion, applied, switchedAt?, skipped: [{ id, why }] }`; `applied` holds a fingerprint of each applied-once part the offer can carry (`modules`, `spaceDefaults`; `templates.partFingerprints()`). A module is skipped when the plan doesn't include it or when it needs a skipped one; the console's page for the environment and Manage's **Template** tab list them. A backup carries the record. The view the pages get (`templateView()`) is `{ id, name, source, version, appliedVersion, appliedAt, offerOpen, skipped: [{ id, name, why }] }`; `source` is `bundled`, `host` or `own`, or null when this server doesn't have the template. A reaction, an icon or a theme is no longer offered or applied from a template: a template's reactions and icons are read live, and it has no theme.

**Picked at creation.** When an environment is made: `POST /api/host/environments` `{ template }`, the product page's `POST /api/product/signup` `{ template }` (`GET /api/product` lists `templates`), or `TEMPLATE=<id>` on a single install's new data folder. `TEMPLATE` on existing data, or on a hosted server, is ignored with a log line; an unknown id stops the start with a line listing the templates there are. With none on new single-install data, the server does not start and says which templates there are; on a hosted server a creation with none is refused 400 `Pick a template.` A space made later records a template too: the one named, else the environment's (`Store#addSpace`).

**Switched later** (plan-environment-templates, "Addendum: switching a template"). An owner or the host can switch an environment to another template; there is no "none" (`Every environment has a template; pick one.`, with the environment's word). `switchTemplate()` waits for a creation-time template to finish applying, then replaces the record with `{ id, appliedAt: null, switchedAt, skipped: [] }` runs `templates.useLive()` (the template's icons are read live, not added to any list), and follows the registry entry on a hosted server. Words, phases, the module set, labels, settings, the call and the workspace change at once; nothing is deleted and no data is touched. Each switch adds `{ from, to, at, by }` to `templateHistory` (the last 20). A space that changes template follows the same rules: each planner keeps its own data (the old planner turns off in that space with its plan kept; the new one starts with its own), driven settings follow at once, a default setting someone stored is kept, phase dates are kept, starter content is never made again and a value someone stored for the call is kept.

**The offer.** A template's once-only part is an offer (`offerOpen: true`) after a switch until it is applied, and when the template's `version` is above the record's `appliedVersion` (`offerIsOpen()`). `templates.offerFor()` answers `{ modules: [{ id, name, allowed, why? }], spaceDefaults: { profile? } | null, workspace, tabs, changes, resettable }`: the modules the template lists (with what they require) that are not enabled yet, `allowed: false` with `why: "not in the plan"` when the plan leaves one out, the conference when listed and off, and the profile new spaces start with. `templates.applyOffer()` applies only what is confirmed; applying, even with nothing ticked, writes `appliedAt`, `appliedVersion`, `applied` and `skipped`, so the offer closes. The template's settings are never offered.

**The starter spaces in an offer** (#889). The answer's `offer` also carries `offerId`, `version` and `starterSpaces`. `offerId` is 16 hexadecimal characters hashed from the record's template id, `switchedAt` and `appliedAt` and the template's id and version (`offerIdOf`), so a switch away and back, another template at the same version and a new version each give another. `version` is the template's. `starterSpaces` is `[{ index, name, description? }]` for the template's starter spaces while a switch is waiting to be confirmed (`switchedAt` set, `appliedAt` not), else `[]`: an environment made from the template made its own already, and a newer version of the same template offers none. The pages show them unticked; only the ones the confirm names by `index` are made. A confirm that does not send the offer's own `offerId` and `version`, or sends ones that are no longer the open offer's (another template, a switch away and back, a new version), is refused before anything changes. Switches and confirms of one environment run one at a time (`templateTurn`), as does deleting an owner's own template that the environment uses, so of two confirms of one offer only the first changes anything and a confirm never finishes on a template that was deleted meanwhile. The ticked spaces are made after the offer is recorded as applied, once each, by the person who confirmed on the owner's route (the environment's first owner on the host's route), and the answer's `made` lists them; a space that cannot be made is logged and the rest still are. Each is recorded on the template it was made from, as `POST /api/spaces` records a chosen one, where a space may have its own template; where it may not, it reads the environment's, which is that template now, and the log says so (see "Starter spaces and starter content").

**Hidden and deleted.** A host template can be hidden (`PATCH { hidden: true }`): it is left out of the create form, sign-up and every switch's choices, and an environment using it keeps it. Deleting a host template answers 409 while any environment's registry entry or any space names it; a bundled one can be hidden (no new version) but not deleted (403). An owner's own template cannot be deleted while the environment or any space records it: the delete answers 409 `This template is in use by <names>. Pick another template there first.` and nothing moves.

**Template files** (`server/template-file.js`). `<name>.template.json`, at most 128 KB, `{ "format": "template", "formatVersion": 1, ...the template's fields }` (`templateToFile()` writes every field the template has; the marker is `readMarker()` in `server/file-format.js`, the one rule for the theme, template and objects files). `readTemplateFile()` refuses, in order: over the size, not JSON, not an object, or a marker that isn't `"format": "template"` with a whole-number `formatVersion` ("That isn't a <product> template file."); a file from before the formats were named by kind ("That template file is in an older format. Export the template again and import the new file."); a newer `formatVersion` ("This template was made by a newer version of <product>."); then the template's own check (the first problem is the error, `problems` lists every one). An unknown key anywhere in the file is a problem, not a drop. An import keeps the file's `version`. Any template can be exported, a bundled one included. To start a host template from another, the console's **Duplicate** is the one step.

**Editing a bundled template** (addendum 3, hosted servers only). `host.json` keeps `bundledEdits: [{ id, template, version, base: { version, fingerprint, whole }, hidden, updatedAt }]`, one record per bundled id the host has touched (not the Default template). The merge is whole: while `template` is set it is the template, and the shipped file is not read. `version` is what environments see: the first edit is the shipped version plus one and every later edit, reset or take-new adds one. `base` is the shipped file the edit was made against; while it differs from the shipped file an edited template carries `update: { shippedVersion }`, the console's notice. At start, `reconcileBundledEdits()` moves a record with no edit onto the new shipped file with `version` + 1 and no notice, and leaves one with an edit as it is. Every edit, reset and take-new runs `refreshTemplateLive()`. `tools/check-templates.mjs` covers it, and `tools/check-template-switch.mjs` edits and resets Travel.

### Routes

The host's routes are in "The host API: environments". An owner's:

| Route (owner) | Answer |
|---|---|
| `PATCH /api/settings` `{ template: "<id>", ...settings? }` | `{ settings, template, offer }`; any other fields save as before. 400 `Every environment has a template; pick one.` (the environment's own word) for `null` or `"none"`; 400 `A template is named by its id.` or `There is no template called <id>.` |
| `GET /api/environment/template` | `{ template, offer, choices }`: the view above, the open offer (or null), and each template the environment can see that isn't hidden (plus the one it uses) as `{ id, name, description, source, version, hidden }` |
| `POST /api/environment/template/apply` `{ offerId, version, modules?: [ids], spaceDefaults?: boolean, starterSpaces?: [index] }` | `{ template, offer, made }`; `made` is the ids of the starter spaces made (`[]` when none was ticked); module ids not in the offer are ignored. `offerId` and `version` are required and are sent back exactly as the offer gave them. 400 `Send the offer's offerId and version.` (either one missing), `offerId is the offer's own, as the offer gave it.`, `version is the template's version from the offer.`, `A confirm is sent as named fields, not as a list or a single value.`, `Name the modules to turn on as a list of their ids.`, `<key> must be true or false.`, `Name the starter spaces to make as a list of their numbers from the offer.`, `At most 5 starter spaces can be made.`, `Each starter space is named once.` or `This offer has no starter space <n>.` (the space word is the environment's); 409 `This environment has no template to apply.`, `This template has already been applied.`, `This server doesn't have the "<id>" template any more.` or `This template changed since it was offered; look at the offer again.` |
| `GET /api/environment/templates` | `{ templates: [{ id, name, description, source, version, hidden, editable, copiedFrom, spaces, environment }] }`: every template the environment may use (and the one it has); `editable` is true for an owner's own, `spaces` how many spaces read it, `environment` whether it is the environment's default |
| `GET /api/environment/templates/:id` | `{ template }` in full, with `editable`; 404 `There is no template called <id>.` |
| `POST /api/environment/templates` `{ from, id, name }` | 201 `{ template }`: a copy of any template the environment may use, at version 1, with `copiedFrom`. 400 `A copy takes only from, id and name; "<key>" is not one of them.`, `There is no template called <from> to copy.` or `{ error, problems }`; 409 `There is already a template called <id>.` or `This environment has 20 templates of its own, the most it can keep; delete one first.` |
| `PATCH /api/environment/templates/:id` `{ ...fields }` | `{ template }`: the owner's own template with those fields (a field sent as `null` is removed); checked as every template is; the version goes up and every space reading it follows on the next read. 403 `Shipped templates stay as they are; copy one to change it.`; 400 `A template's id can't be changed; copy it to make one with another id.`, `A template's version is the server's to set.` or `{ error, problems }`; 409 `This template has reached its highest version; copy it to go on changing it.` |
| `DELETE /api/environment/templates/:id` | `{ ok: true }`. 403 `Shipped templates can't be deleted.` for a shipped or host template; 409 `This template is in use by <names>. Pick another template there first.` while the environment or any space records it; 404 as an unknown template |
| `POST /api/templates/import[?id=<new id>]`, the file's text as the body | 201 `{ template }` as one of the owner's own (the file's `version`); on any install, hosted or not. 400 and 409 as the host's import; 403 from another origin with a cookie (`sameOriginOnly`) |
| `GET /api/templates/:id/export` | The template file, for any template the environment can see; 404 `There is no template called <id>.` |

The old `DELETE /api/templates/:id` (an imported template, single install only) is gone with the `imported` source; and a hosted owner may now import and export like any other. `tools/check-template-switch.mjs` (in `npm run check`) covers switching, the offer and applying it, host templates (made, used, edited, hidden, refused deletion, exported and imported) and an owner's own; `tools/check-templates.mjs` covers the shape, the files, the update offer and the bundled versions.

### A space's own template

A space can read a template of its own ([plan-space-templates](../plans/plan-space-templates.md), #750; the routes are in [api-modules](../api/api-modules.md), "A space's own template"). The environment records the template it was made from; every space records its own too, and reads that one.

- **Stored.** A space record has `template: "<id>"` (`sanitizeSpace` keeps only a well-formed id). `addSpace` records one on every new space: the one named (checked as `updateSpace` checks it), else the environment's, written as a choice made then and never read live from the environment. There is no off switch (`settings.spaceTemplates` is gone) and `updateSpace` refuses `template: null` (`Pick a template for the <space>.`). A space whose recorded template this server no longer has reads none.
- **Resolved.** As above: the space's template gives words (`space`, `member`), phases and their measure, module names, labels, settings, the call's defaults, the Default Workspace and the added reactions and icons. The earlier plan's rule that a space's template never changes modules, settings, reactions or icons is replaced ([plan-templates-redesign](../plans/plan-templates-redesign.md), "What this replaces"). Home and every list across spaces read the environment's template.
- **Reads.** `GET /api/spaces/:id` and the space lists carry `template`; `GET /api/spaces/:id/look` answers `{ look }` for anyone who may enter, and 404 as an unknown id for everyone else, with no template id in any body and `Cache-Control: no-store`; `GET /api/guest-link/:token` carries `look`; the module context answers the space's `locale.words`, `locale.labels`, `phases`, `phaseMeasure` and `module` name and icon. The access key reads no template.
- **Choosing and refusing.** `updateSpace` and `addSpace` check a template through `chosenTemplate`: an id this environment's catalog can see (400 `There is no template called <id>.` otherwise), hidden ones only if the space already has it. Owners and the admin only: `template` is not in `MODERATOR_SPACE_FIELDS`. A host template that a space names cannot be deleted (409), and `usedBySpaces` counts them on the console; an owner's own cannot be deleted while a space or the environment records it (409, see the routes above).
- **Phase dates.** `updateSpace` checks `phases` against `phasesOfDraft(draft)`, the phases the space will read. Dates the record holds for ids the template lacks are kept and never fail a save.
- **In the pages.** `public/template-choice.js` draws the choice in Configuration's Space tab and the Add dialog; `public/admin.js` has the Manage switch; `public/host-templates.js` the console's "Used by". `tools/check-space-templates.mjs`, `tools/check-space-look.mjs` and `tools/check-space-template-choice.mjs` hold it.

### The pages

Manage's **Template** tab is a short page (the environment's template with **Switch**, which starts on "Pick a template" and says "This environment's template is gone. Pick one." when the environment's template is gone, and the offer) and one page per part, each at its own address: `#template/<id>/basics`, `/labels`, `/workspace`, `/phases`, `/reactions`, `/modules`, and `#template/list`. `public/admin.js` draws them with `public/template-fields.js` (Environment Basics, Experience Labels) and `public/template-pages.js` (Default Workspace, Phases, Additional Reactions and Icons, Modules): each part is markup drawn into a box, read back as template fields and wired once, and a template that is not editable draws plain lines instead of fields. The Modules page groups the three planners (`PLANNER_IDS`: `travel`, `schedule`, `goals`) under **Plans**. The console's editor (`public/host-templates.js`, `public/host.html`) is one form shown as nine tabs, one part on the screen at a time: Environment Basics, Experience Labels, Modules, Default Workspace, Call, Phases, Reactions, Icons and Starter spaces. Each tab has its own address, `#templates/<id>/<part>` (also `#templates/new/<part>`), with the parts `basics`, `words`, `modules`, `workspace`, `call`, `phases`, `reactions`, `icons` and `starter`; an unknown part opens Environment Basics, and changing tab changes the address, so back and forward move between tabs while what was typed stays. The arrow keys, Home and End move between tabs. There is one **Save template** and it saves every part. A tab with a problem carries a count; a failed save says "N parts have problems, marked on their tabs." (the plain refusal when there is one part), and after a save focus goes to the saved template's row in the list. A new reaction row gets its id from its label when saved (else from its emoji, else a random one; 1 to 24 lowercase letters, digits and dashes, not one the list has). It shares Basics and Labels with Manage; its Modules part does not edit a module's settings, labels or starter content (they are kept as the template has them), so the console lacks the Manage pages' Modules view.

**Reactions and icons on the pages.** Manage's **Environment** tab, **Reactions and Icons** (`public/admin.html`, `public/admin.js`) edits the environment's whole lists: **Start again from the built-in set** (it asks first and sends `resetLists: true`), then **Reactions (n)** (open) and **Icons (n)** (folded), compact rows with **Move earlier**, **Move later** and **Remove** (named by row, 44 by 44 pixels on a phone, focus kept on the pressed button), each list in a box that scrolls at 70vh, and a save bar that stays on screen with **Save reactions** and **Save icons**. A new row gets its id from the server. The template pages (Manage's Additional Reactions and Icons, and the console's Reactions and Icons) say "Added on top of the environment's set." and show the environment's set read only and folded; the console, which knows no environment, shows the built-in lists from `GET /api/host/settings`' `builtIn` as "An environment's set starts as these (n)". Manage marks a template addition the environment's set already has with "Already in the environment's set, not added again." (reactions by id or glyph, icons by id); the console has no such mark. Manage has no page for a template's call or starter spaces; an owner's copy keeps those of the template it was copied from. `tools/check-admin-load.mjs` opens every Manage tab and template page at 1280 and 390 pixels, and `tools/check-template-pages-b.mjs` covers the later pages (it is not in `npm run check`).

## The Studio alias

Removed in 0.4.0 (plan-names step 10). `server/studio-alias.js` added the old names Coffee Pub Studio read
(`tableName`, `serverName`, `rooms`, `activeRoom`, the old role values) to the answers of bearer-token requests.
Now `GET /api/me` and `GET /api/status` answer a bearer request exactly as they answer the pages, with roles
`admin`, `owner` and `member`. `tools/check-host-registry.mjs` asserts none of the old names comes back.

## The host's managed AI and shared files

Two things are the host's, above every environment, decided in the plan's "Managed AI" and "Shared files" sections.

- **Managed AI.** The host registry keeps one AI service per company (`host.json`'s `ai`: `openai`, `anthropic` and `compatible`, each with a model and a key, the last with an address), set on the console's Managed AI panel (`GET`/`PUT /api/host/ai` one company at a time, `POST /api/host/ai/models`, a key never in a view) only (no environment variable sets a key, a provider, an address or a model); a company with a key and no saved model uses the built-in default model for it (`DEFAULT_MODELS` in `server/ai.js`), so a key alone is enough. A company with a key (an address, for `compatible`) and a model is offered. Each environment's `Ai` is built with a `managed()` function that answers with the offered companies, and its own `ai.json` carries `source: 'managed' | 'custom'` and `managedProvider`: managed calls go out with that company's model and the host's key, custom ones with the environment's own; the enable step, the monthly allowance and the usage stay the environment's. A fresh environment starts managed on the first offered company. A fresh environment with no offered company starts `custom`. An `ai.json` that has a provider and a model but no key, which once worked only through a variable, now stays `custom`: nothing seeds the host's slot from it.
- **Shared files.** A `files` setting a module declares `"shared": "host"` (Maps' `map`) lives in `DATA_DIR/shared/<module>/<folder>/` for every environment, or in the module's own folder as before when there is no `BASE_DOMAIN`. The environment's settings view marks it `shared: true` and lists the host's files, its values answer every file, its file and region-cut routes refuse for that folder, and the host router carries the folder's own API (`/api/host/shared`, files, the region source address, the region cut). On the first start with `BASE_DOMAIN`, a missing shared folder takes the files of the one environment that has any.

The console page for both is `public/host.js` with the form and the region cut shared with the environment's pages (`public/ai-form.js`, `public/region-cut.js`), so a host admin and an environment admin see the same controls where they overlap.

## Phases 2 to 5: the owner, the caps, the calls, self-serve and billing

Built to the contract in plan-environments.md, "Phases 2 to 5 in detail". The owner is the environment's `owner` role (see "Roles" below; before step 4 it was `admin`, shown as Owner only on a hosted server), and the host's own cross sign-in (`environment.hostAdmin`) is the one viewer who still sees the host-only controls on Manage (uploading a module zip, running a module in the page). `GET /api/environment` gives an owner the plan and the usage; the caps are enforced at the seam, one thing at a time, with a 403 and a sentence: members on account creation, registration and invites; storage on uploads and pictures (the environment's directory measured at most once a minute and cached on the registry entry); assistant calls on `host.ai.ask` (counted per month on the entry); the module list on install and enable; calls at once on the join that would start a call (see "The calls cap" below). The plan catalog lives in `host.json` (`plans`, `free` always present) and an environment's plan carries the catalog's `name` beside its own caps. Sign-up is `POST /api/product/signup` on the free plan, rate-limited, and off unless `SIGNUP=on`; billing is the signed webhook `POST /api/host/billing` (`BILLING_SECRET`) with `paid`, `lapsed` and `cancelled`, an hourly sweep that degrades an environment past due for fourteen days to the free caps, and checkout pages that are configuration (`BILLING_CHECKOUT_<PLAN>`). An owner's export is the environment's zip; a deletion request is a mark on the registry entry the console shows and a host admin acts on.

### The calls cap

Counted from real calls (Thomas, 2026-09-30). Entering a space is never refused: it needs no LiveKit, and
`POST /api/guest-join` never asks the cap. A person is on the call when the register of who is where says so (the page
tells the server with `PATCH /api/spaces/:id/presence`), and a person is at LiveKit only after `POST /api/call/join`,
the one route that mints a call token. A space (or aside) counts as a running call while at least one person, not
hidden, is at its LiveKit call (`runningCalls() in `server/index.js`: LiveKit's calls that `spaceIdOfCall()` says are this environment's, with
their participants listed; never cached, so a call ending frees its place at once). The cap is asked just before a
join, by `POST /api/call/join` (`callsCapRefusal()`): joining a call already running is never refused, the person
joining is left out of the count (moving from one call to another never counts their own), and over the limit the
answer is 403 "This <environment>'s plan allows N call(s) at once; one is running in <space>." Two starts at the
same moment would both see a free place, so a start that passes holds its space's place for 15 seconds
(`CALL_START_HOLD_MS`, in memory for each environment, `callStartHolds`) until the person shows on the call; a
restart drops the holds, which only reopens that short window. `POST /api/asides` asks the cap before pulling anyone,
leaving the aside's members out of the calls they are in (if nobody stays behind, the aside takes that call's
place), and holds the new aside's place. When LiveKit cannot be asked, the cap fails open.

`usage.callsNow` counts the same way: `GET /api/environment` (`liveCallCount()`, 0 when LiveKit cannot be asked)
and the host console's `GET /api/host/environments` (`hostCallsNow()`, from one list of LiveKit's calls for the
whole host, and only for an environment whose plan caps calls; left out otherwise). The console's list therefore
waits on LiveKit when any environment has a calls cap: up to two seconds a request (the call service client's
timeout), one to list the calls and one for each call's participants.

The cap is enforced by the page asking first. A token can publish as soon as it is minted, so a modified page could
skip `POST /api/call/join`, as it could before; making the cap binding means granting publish only after the check.

## Adding a new module-level singleton

If you add a thirteenth thing like `store` -- built once from a data directory, read throughout the route
handlers by a bare name -- it needs the same three edits: construct it in `buildEnvironment` (using the real
instances already in scope there, not the Proxies), add its name to the object `buildEnvironment` returns, and
add a matching `const yourName = proxyFor('yourName');` near the others in `index.js`. If it needs flushing on
exit, add that to `flushEnvironment` too. If you wire an event listener on it at the point it is built (the
pattern every existing singleton with cross-singleton wiring uses), do that inside `buildEnvironment`, closing
over the real instances in that same call -- never at module scope in `index.js`, which now only runs once,
before any environment exists.
