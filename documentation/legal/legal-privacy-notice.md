# Privacy notice: first draft for counsel

**I am not a lawyer. This is a first draft written from the code and documents, for a lawyer to rework. Every legal choice is marked "[Counsel: ...]" as a suggestion only.**

Dated 2026-12-01. Part A is the text a person would read. Part B is for the lawyer and is not shown to users. Where Part B says "not verified", I did not find it in the code or documents.

---

# PART A: The notice text

## Privacy notice for Chameleon

*Last updated: [date]. Applies to: [Chameleon beta].*

### Who we are

Chameleon is run by [COMPANY LEGAL NAME] ("Coffee Pub Studio", [legal entity, address and registration number to be confirmed]), "we".

Chameleon is set up in two ways, and which one you use changes who looks after your data:

- **Hosted by us.** [Counsel: confirm. We run the server and each group's environment on it.]
- **Run by someone else.** A group's owner can run their own server. [Counsel: this notice may not apply to them, or they may need their own. Decide.]

An **environment** is the place a group signs in to. Its **owner** manages it. [Counsel: decide whether we, the owner, or both are the "controller" of what is kept in an environment, and whether we are a "processor" for the owner. Say so here in one sentence.]

### What we collect

**Your account.** A login, a display name and a password (we keep a scrambled form of the password, not the password). If you turn on two-step sign-in we keep what it needs, including recovery codes. Optional: a profile picture, a light or dark choice, a link to your GitHub account (its number and login name) if you link one. We do not ask for an email address, and Chameleon has no code that sends email. [Counsel: confirm the product will stay this way.]

**What you write and add.** Chat messages, and what you put into the tools in a space: notes, tasks, plans, places, documents, files, pictures, calendar items. Your owner can read most of it. Private chat messages (such as your questions to the AI) are kept apart and are for you only.

**Calls.** Your voice and video pass through the call server (LiveKit). We found no code that records calls. While you are in a call, the call server knows your display name and an identifier for you, and who else is in it.

**Guests.** If you come in as a guest, you type a name. We keep that name, a random guest number, and a record that you agreed to our texts (the name, which text, which version, and when). [Counsel: see "Agreement records" below.]

**Technical data.** Your internet address (IP address) is used to limit how fast someone can try passwords or flood a space. Our server's event log keeps a short code made from your address, not the address itself, and the same address gives the same code for one day. Software accounts for AI assistants ("agents") are logged with their real address. The log records what happened (sign-in problems, errors, refusals), who (an account key, never a name) and which part of the product. It does not keep message text, passwords or file contents. [Counsel: is the coded address still personal data? Likely yes.]

**Cookies and similar storage.** See "Cookies" below.

### Why we use it, and on what basis

To run your account, let you sign in, show your work to the people you chose, make calls work, keep the service safe, and meet our legal duties. [Counsel: choose and state the lawful basis for each purpose (for example contract, legitimate interests, consent, legal obligation). Say it here in plain words.]

We do not sell your data. We do not use advertising or analytics. The product's own pages load no scripts, fonts or styles from other companies. [Counsel: confirm the wording; see Part B.]

### Who can see what

- **Members of a space** see what is shared in that space: chat, tools, call, and files marked for everyone there.
- **Owners** can see everything in their environment, including every file in the Vault, the list of members, and the activity list. They can also download a copy of the environment.
- **Admins** run a server. The **host admin** of a hosted server can sign in to any environment on it. [Counsel: this must be stated clearly. Say what we will and will not do with that access.]
- **Guests** see only the spaces that let guests in. They never see the Vault.
- **Anyone with a share link** can open the files the link holds, with no account, until the link ends (1, 7 or 30 days). The page shows only the first name of the person who made it.
- **Other people in a call** see and hear what you send.

### Who we share it with

We pass data to outside services only in these cases. Each is off until someone sets it up, unless noted.

- **The call server (LiveKit).** Needed for calls. [Counsel/ops: where it runs and who runs it. In the standard setup it runs beside our server.]
- **AI providers (OpenAI or Anthropic, or an address an owner or host admin chooses).** Off by default. It works only after an administrator installs the AI Assistant, sets it up with a key and turns it on, and the space's AI switch is on. When someone asks the AI something, the question and the parts of the space the owner allows (a setting called **What AI may see**) are sent to that provider. Guests cannot use it. We keep a count of each AI call (when, who, how many tokens), never the question or the answer. [Counsel: provider terms, data use, region.]
- **Place search (Photon at photon.komoot.io, or an address the administrator gives).** Off until chosen. The text of a place search is sent.
- **Weather (MET Norway).** Off until chosen. Only a place rounded to about 1 km and dates are sent, not names.
- **GitHub.** Only if an administrator sets up the GitHub link, and only for people who link their own account.
- **Web pages you paste as links, and calendar addresses you add.** The server fetches the page or file at that address to show a preview or your events. That site sees our server's address, not yours.
- **A map file host.** If an administrator points Maps at a map file on someone else's server, your browser contacts that host directly, and it can see your IP address and roughly the area you look at.

We do not otherwise send your data to anyone. [Counsel: add legal disclosures, sale of the business, and authorities.]

### AI features

Off by default. See above. Anything sent to the provider leaves our server. We do not control what the provider does with it. [Counsel: add the provider's retention, training and region statements once reviewed.] The AI cannot change anything for you. Passwords, keys and secret links are removed from what is sent.

### Cookies

We set small files in your browser that the site needs to work. None is used for advertising or tracking. [Counsel: decide whether a cookie notice or consent is needed. The list below is the full set found.]

- **app_session**: keeps you signed in. 30 days.
- **host_session**: keeps a host admin signed in to the host console.
- **mfa_pending**: holds the half-finished two-step sign-in. 10 minutes.
- **mfa_trust**: "remember this browser" for two-step sign-in, if you chose it. 30 days.
- **guest_session**: keeps a guest in. 24 hours by default.
- **env_hint**: on hosted servers, a short list of environment addresses this browser has used. One year. Names no person.

Your browser also keeps settings on your device (not sent to us): light or dark mode, your layout and call preferences, remembered choices in chat and tools, and, in older cases, a copy of recent chat. You can clear these in your browser.

### How long we keep it

- **Chat:** text only, only in real spaces, at most 30 days, at most 500 public messages per space and 200 private ones per person.
- **The event log:** 30 days. **The log of AI agents:** 30 days. **The AI call counts:** 30 days.
- **Guest agreement records:** [Counsel: no end is built in. Decide.]
- **Requests to enter a space:** 30 days after an answer.
- **Everything else** (accounts, tool data, files): until it is deleted. [Counsel: set a stated period.]
- **Deleted things** can be undone for a short time, then are removed. Deleting a space removes its chat, tool data and files. Removing a person removes their account, pictures and place in spaces. It does not remove what they wrote or added; [Counsel: decide the rule.]
- **An environment deleted by a host admin** is moved aside on the server, not erased. [Counsel: set a period.]
- **Backups:** [to be decided].

### Your choices and rights

You can change your display name, picture and settings in your profile. An owner can download a copy of the environment and ask for its deletion. A person's own export of their data is not available. [Counsel: say how someone asks us or their owner to see, correct, delete or move their data, how fast we answer, and how to complain. Placeholders for GDPR, UK GDPR and California rights.]

### Children

[Counsel: age limit, e.g. 16 or 18. Chameleon asks no age.]

### Security

Passwords are stored as hashes. Sign-in cookies are marked so scripts cannot read them and are sent over HTTPS when the server is. Saved keys for outside services are encrypted on the server. The rest of what we keep is stored as plain files on the server's disk. [Counsel/ops: encryption at rest and backup statements.] No system is perfectly safe. [Counsel: breach notice wording and timing.]

### International transfers

[Counsel: where servers, the call server and AI providers are, and the transfer basis.]

### Changes to this notice

We will post changes here and change the date. [Counsel: how we tell you of big changes.]

### Contact

[Contact name or role, postal address and email for privacy questions; data protection officer or representative if required.]

---

# PART B: Notes for the lawyer (not shown to users)

## How I worked

I read the code and documents on 2026-12-01. "Verified" means I read the line in the file named. I ran no server and tested nothing live. I did not check the product's pages for every script. No personal names or contacts are in this draft.

## Data items verified (what, and where)

- **Account fields.** Login, display name, password hash, two-step data (including a recovery list), role, created time: `server/store.js` (`sanitizeUser`, around lines 1093 to 1150; `addUser`, around 2143). A theme choice, a welcome-note "read" time, and a linked GitHub account (id, login, link time) are stored on the account too (same file). No email field in `server/store.js`; I found no mail-sending code or dependency (`package.json` has seven dependencies, none for mail).
- **Whether recovery codes are stored hashed** is not verified (`server/auth.js` line 238 keeps a list of strings, named `h`).
- **Agreements, accounts.** `agreed: [{ doc, version, at }]` on the account, at most 200 entries: `server/agreements.js`.
- **Agreements, guests.** `{ guest, name, doc, version, at }` in `agreements.json`, added to only, up to 100000 records, never dropped. Name at most 40 characters. No IP address in the record: `server/agreements.js`.
- **Guest session.** Signed cookie holding guest id, typed name, environment, texts agreed, time: `server/guest-door.js`. The register of who is here is in memory only (15-minute window).
- **Request to enter.** `access.json`: requests with the account key or the guest id and name, state, times. Old answers kept 30 days (`KEPT_MS`): `server/access-requests.js`.
- **Chat.** Text only, real spaces only, 30 days, 500 public, 200 private per person per space: `server/chat-history.js`. Files `chat.json`, `chat-private.json`. A message may carry a link preview (title, description, image).
- **Module data.** JSON per environment and space, and Vault files under the vault folder: `server/space-erase.js` header lists every per-space file.
- **Activity list.** Last 300 lines per environment in `modules/activity.json`: module, what, who (account key), space: `server/environment.js` (`noteActivity`). Owners and admins see it.
- **Server log.** Day files, 30 days, 2 MB a day, one line per event, `who` an account key, `addr` a daily tag made with a server-kept key, never the address; never a name, email, message text or body: `server/server-log.js` (header). Every line also goes to the container's console output.
- **Agents' log.** 30 days. It records the real IP address (`address`, kept only if it is a valid IP) for an agent's calls, including refused ones: `server/agent-log.js` line 267, `server/index.js` (`agentGate`).
- **AI call log.** `modules/assistant/ai-log.jsonl`, 30 days, a fixed list of fields (when, environment, space, person, template, provider, model, tokens, outcome, counts). No question, answer, key or header: `server/ai.js` (`LOG_FIELDS`), `documentation/architecture/architecture-ai.md`. Exception: `AI_LOG_PROMPTS=1` writes every prompt to the server log; ignored when `BASE_DOMAIN` is set (hosted): `server/index.js` lines 84 and 344.
- **Call.** The call token carries the identity (account key, or `guest-link:<token>` for a guest) and a display name; 24 hours for a publisher, 12 for a viewer (OBS): `server/index.js` `mintToken` (line 1743). I found no recording or egress code in `server/*.js`.
- **Notifications, share links, tags, attention, facts, layouts, workspaces:** exist per environment (`server/space-erase.js` header). Contents not read in detail.
- **Profile and OBS pictures.** Under the environment's images folder; removed when an account is removed (`server/store.js` `removeUser`).
- **Linked calendars.** Addresses a person pastes are stored sealed; events are held in memory, refreshed every 30 minutes for people seen in the last 14 days: `server/external-calendars.js`.
- **Flight schedule.** One per server, learned from flights people save: airline, airports, times, days. Never who or where from: `server/flight-lookup.js`. No outside service is asked.
- **Places.** Searches' results (not the search text, who or where from) can be kept by the server for reuse if the administrator allows: `server/geocode.js`.
- **Weather cache.** Rounded position and day only; no person or space: `server/weather.js`.

## Outbound services (with code location)

- **LiveKit.** Media server, set by `LIVEKIT_*` environment variables. Normally on the same host. Server SDK: `server/index.js`. Where a hosted install's LiveKit runs is not verified.
- **OpenAI** `https://api.openai.com/v1` and **Anthropic** `https://api.anthropic.com`: `server/ai-providers.js` line 15. Also an "other" (compatible) address typed by an administrator; on a host, https only and never private addresses: `server/ai-http.js`. The AI is off until the Assistant is installed, set up and on (`documentation/architecture/architecture-ai.md`, "environment variables"). A host may offer "managed" provider settings; those are the host's keys. What is sent: the person's question, earlier turns, and summaries of permitted objects (kind, title, subtitle, dates, done, category, amounts, place name and text); chat and member names only if the owner's `chat` and `members` settings are on (both off by default): `server/ai-policy.js` (`SEES_DEFAULTS`, `SENT_FIELDS`). Known and unverified: no real provider has answered a question in the project's checks (architecture-ai.md, "Not yet tried against a real service"), so real-provider behavior is not verified.
- **Photon** `https://photon.komoot.io/api`, or a custom address: `modules/maps/module.json` (the setting offers None, Photon or "my own address"; the help text says nothing is sent unless one is chosen). The default value of that setting is not verified. Text of the search is sent, with the server's user agent (`server/product-name.js`) naming the product's repository address.
- **MET Norway** `https://api.met.no/weatherapi/locationforecast/2.0/compact`: `server/weather-providers/met-norway.js`. Position rounded to 2 decimals and days. Only after a host/admin accepts the service's terms (`server/service-terms.js`). Default is None.
- **GitHub** `https://api.github.com`, `https://github.com`: `server/issue-providers/github.js`, only when the GitHub app is set up by the administrator; a person's linking is optional.
- **Link previews.** Any address a person types in chat or a link field; private addresses are refused, including after redirects: `server/link-preview.js`. The page's title, description and image are fetched and stored with the message.
- **External calendar addresses.** Any `https` address a person pastes, through the same guard: `server/external-calendars.js`.
- **Map file at a web address.** If an administrator sets "Map file address" the person's browser requests ranges from that host directly: `documentation/userguides/userguide-maps.md`. The server's `pmtiles` program also reads a source address when cutting a region (`server/region-cut.js`).
- **Billing.** A payment provider calls the server's webhook; the server calls no payment provider. A checkout link may be set by the operator (`BILLING_CHECKOUT_<PLAN>`): `documentation/userguides/userguide-getting-started.md`.
- **No other outbound host.** A search of `server/*.js` for `https://` addresses found only the above, plus the product's repository address, schema and standard-namespace strings. A site-wide scan of `public/` (excluding legacy design-system demo files) found no page that loads from an outside address, except text links; font and icon files are local (`public/fonts`, `public/vendor`). Not verified: every page by running it; `public/credits.json` and the Admin About text mention third parties by name only.
- **What `check-no-outside-urls` implies.** It scans only the bundled modules `documents` and `maps` (`tools/vendored-scope.json`), all other modules are "not covered yet". It fails on any unlisted `http`, `https`, `ws`, `wss` or protocol-relative address in those modules' files. So it supports "no CDN scripts, fonts or CSS in Documents and Maps", and it does not by itself prove the whole product. It does not catch addresses built at run time. The Maps module's allowed outside addresses (the Photon address and the map host) are by design.
- **Service worker.** `public/sw.js` does nothing but make the site installable. No caching. Registered only for signed-in pages.

## Cookies and storage (names)

- **app_session**: signed, not a database; HttpOnly, SameSite=Lax, Secure when HTTPS; 30 days (`SESSION_DAYS`): `server/auth.js`. The old name `tavern_session` is read, never written.
- **host_session**: host admin's own; same function.
- **mfa_pending**: 10 minutes. **mfa_trust**: set through `setSessionCookie`, so 30 days.
- **guest_session**: 24 hours by default (`GUEST_SESSION_HOURS`).
- **env_hint**: base domain only; 365 days; `httpOnly: false`; names environment slugs (`server/index.js` `setEnvHint`).
- **localStorage keys** (names found in `public/`): `app.themeMode`, `app.debug`, `app.call`, `app.column.<space>`, `app.words`, `app.verbs`, `app.recentEnvironments`, `app.destination.<id>`, `app.canvas.<space>` (a guest's layout), `app:chat:<space>:<key or guest token>` and `app:chatclear:...` (an older browser copy of chat history), `chat-keep-place:*`, `chat-send-place:*`, `host-console.rows`, plus keys the SDK builds from names a module gives it. **sessionStorage:** `app.space`, `chat-view:<space>`, `welcome-seen`, `app.firstPasswordLogin` (a login name, in a sign-in page).
- Not verified: every storage key (the SDK and modules build some names at run time), and whether module pages in their sandboxed frames set their own.

## Retention facts

- Chat: 30 days and caps (above). Event log, agent log, AI call counts: 30 days. Access requests: 30 days after an answer.
- Guest agreement records: no expiry (up to 100000 per environment).
- Sessions: 30 days (account), 24 hours default (guest). Share links: 1, 7 or 30 days, then gone from the list; whether the file record is removed at once is not verified.
- Undo holds for deleted module values and agent changes: a timed hold, then removed (`server/module-holds.js`); the length is a setting I did not read.
- Deleting a space: removes the files listed in `server/space-erase.js`. Removing an account (`server/store.js` `removeUser`): removes the account, memberships, layouts, workspaces, pictures. It does not remove what the person wrote, their Vault files, or objects they made (plan-release.md "Deletion"; plan-vault-privacy slice 4 not built).
- Deleting an environment (host admin): the folder is moved to `environments-deleted/<slug>-<time>`. I found no code that later erases it (`server/index.js` line 3281). Backups: the host's backup is unfiltered and holds password hashes; the daily backup scheme is decided (plan-release decision 21) and not built.
- Owner's export: leaves out sign-in secrets and private chat, but still carries logins, display names, notification and module setting values and the Vault's file records (known-issues.md, "An owner's copy still carries some personal details"). A person's own export does not exist.

## What I did not verify

- Any live behavior. No server was run for this draft.
- Whether the host admin's password can open every environment: the documents say yes and say it is deliberate (plan-release decisions 15 and tension 2); I did not trace the code.
- Where a hosted server and its LiveKit physically run; disk encryption; backups in operation.
- The length of the undo holds, the plan for deleted environments, share-link record removal.
- Recovery code storage form; the exact contents of notifications, share links, activity text (it can name people and what they did).
- "Report a problem" (plan-report-a-problem.md) is a draft; I found no route for it in `server/index.js`. If built, it sends a person's words to a private GitHub repository and the notice must change.
- Whether an agent or a module can send data out in ways beyond those listed: third-party modules (uploaded by an owner or admin) run in a sandbox but the plan notes outside authors are not reviewed by us (plan-release Track 5).
- GitHub app flow details and what the GitHub link stores beyond id, login and time.

## Open questions for counsel

1. **Roles.** Studio, environment owner and member: who is controller, who is processor, for hosted and self-run servers? Does the host admin's reach into every environment (plan-release decision 15) change that? The notice, terms and owner's guide must say so before an owner enters people's data.
2. **Lawful basis** for account data, content, logs, guests; whether any consent is needed.
3. **International transfers:** LiveKit and server location; AI providers (OpenAI, Anthropic) and their regions; Photon (a service run by a third party) and MET Norway.
4. **Data subject requests.** Owners hold most data. Who answers an access or deletion request, in what time, and how should a person without an owner reach us? A person's own export and the "removal leaves their words behind" rule are not built.
5. **Minors.** Nothing asks an age.
6. **Cookie consent.** All cookies listed are for sign-in or security; `env_hint` is the one a lawyer may question (it persists a year, is readable by scripts, hosted only). No analytics or ads found.
7. **Guests.** What a guest leaves: a typed name, an agreement record that never expires, chat in the space, a 24-hour session, and an address-based rate limit (memory only). The share link visitor leaves a count of opens and, for wrong passwords, a rate-limit entry by address in memory (`server/vault-share.js`); no account.
8. **Log retention** (30 days) and the coded address in the event log; the real address in the agents' log.
9. **AI provider terms** (use of data, storage, minors, training), and whether to name providers in the notice.
10. **A data processing agreement** for hosted environments, and a sub-processor list (LiveKit host, AI provider, hosting).
11. **Breach notification** duties and timing; the plan calls for a security contact file (`SECURITY.md`) and a short leak plan, which does not exist yet.
12. **Is the typed-name agreement record personal data?** (It holds a name, a guest number and a time. For accounts the record sits on the account.) How long to keep it as proof of agreement, and how this fits an NDA/terms record of consent drafted separately.
13. **Other plan-release items** (`documentation/plans/plan-release.md`, Track 4): no `LICENSE` file; no terms or NDA text in the repository (the server only shows files named by `TERMS_FILE` and `NDA_FILE`); module author terms; trademark; export controls; licences of fonts, icons and map data (OpenStreetMap credit); host admin statement; who signs off (a named lawyer, in writing).
14. **Third-party modules.** An owner can install a module that is not ours. What the notice says about what such a module can read.
15. **Statements of security.** I kept to what the code shows (hashed passwords, flagged cookies, sealed keys, plain files at rest). Please check nothing reads as a stronger promise.
