# Account and smaller routes API

**Audience:** a developer calling the routes for signing out, the second step of sign-in, a person's own colours and call settings, a project's welcome note and status facts, or resetting its tabs.

These routes were in no other document. Each was read from `server/index.js` on `main` at `3c17743c`; none was called live for this page. The status codes are the ones the handlers send. Two-step sign-in as a whole is in [plan-mfa](../plans/plan-mfa.md); the welcome note for the environment is in [api-welcome-note](api-welcome-note.md).

A guest is a person with a link and no account. "Signed in" means a session; an agent's token reaches only what [api-agents](api-agents.md) lists.

## Signing in and out

| Route | Who | What it does |
|---|---|---|
| `POST /api/logout` | Anyone | Clears the session cookie. The trusted-browser cookie stays, so a remembered browser still skips the code. 200 `{ ok: true }`. |
| `POST /api/login/verify` `{ code, remember?, pending? }` | Someone whose first step passed | The second step. `code` is an authenticator code or a recovery code. `pending` is the short-lived token from the first step; the cookie carries it too. On success 200 `{ user, token }`, the session cookie is set, and `remember` also sets the trusted-browser cookie. 401 `sign in again` when the step is gone or the token is not valid, 401 `wrong code`, 429 `too many attempts, try again in a few minutes` (a wrong code counts like a wrong password; see "Wrong passwords and codes" below). The trusted-browser cookie is good for skipping the code only: it is never a session. |
| `POST /api/me/mfa/start` `{ password?, code? }` | Signed in, or holding an enrolment token while the account has no second step | Makes a new secret, kept unconfirmed until `enable`; another `start` replaces it. Until `enable` the account has no second step and none is asked for. An account that already has one sends its `password`, or a `code` (an authenticator code or a recovery code): 403 `Enter your password, or a code from your authenticator app, to replace two-step sign-in.` with neither, 401 `wrong password` or `wrong code`, 429 as below. 200 `{ otpauth, qr, secret }` (`qr` is an SVG). 401 `sign in first`. 403 `Two-step sign-in can't be turned on for a demo account.` |
| `POST /api/me/mfa/enable` `{ code }` | The same | Confirms the secret with a code. 200 `{ recoveryCodes, user, token }`: the recovery codes are shown this once. 400 `start enrolment again` (none started, or started over an hour ago), 401 `wrong code`, 403 for a demo account as above. |
| `POST /api/me/mfa/disable` `{ code }` | Signed in | Turns the second step off. 200 `{ ok: true, token }`. 400 `no second factor to disable`, 403 when the environment requires one for this account, 401 `wrong code`, 429 as below. |
| `POST /api/me/mfa/reset` `{ password }` | An owner or the admin, only while `ADMIN_MFA_LOCKOUT_BYPASS` is on | The way back in for someone who lost their means of making a code. 200 `{ ok: true, token }`. 403 when the bypass is off or the account may not use it, 401 `wrong password`, 429 as below. |
| `DELETE /api/users/:key/mfa` | An owner or the admin | Resets another person's second step; they are signed out everywhere. 200 `{ ok: true }`. 400 for your own account (use disable) and for the server's admin; 404 `no such user`. |
| `GET /login/verify` | Anyone | The page for the second step, for an account that has one. A person already fully signed in is sent to `next`. |
| `GET /login/enrol` | Anyone | The same page, for an account the environment requires a second step for and that has none yet. The same redirect. |

The four `/api/me/mfa/*` routes answer 403 `two-step sign-in is not offered on this server` where it is not offered.

**Wrong passwords and codes.** Every route that checks a password or a code counts the wrong ones, in memory:

- 10 wrong from one address in 15 minutes: 429 `too many attempts, try again in a few minutes`. Only a finished sign-in, with no code still owed, takes failures off the count, and only those at that same account.
- The same 10 for one address at one login, across every environment and the console.
- After 10 wrong at one login, from whatever addresses, each further try at it waits before it is answered: 1 second, doubling to 8, until 15 minutes have passed with no wrong one. It is never refused for this. Passwords and codes are counted apart.

The console's own routes (`POST /api/host/login`, `/api/host/login/verify`, `/api/host/logout` and `/api/host/me/mfa/*`) follow the same rules.

**Ending sessions.** A new password, a personal link made or turned off, and a second step turned on, replaced, reset, turned off or passed with a recovery code each end every session and trusted browser of that account for good (the browser where a person changes their own second step is signed in afresh). For a host admin that includes their sessions inside every environment.

## A person's own colours and call settings

| Route | Who | What it does |
|---|---|---|
| `GET /api/me/color-grid` | Signed in; not a guest | `{ colors }`: the person's own colour grid, or `{ colors: null }` until they have edited it. |
| `PUT /api/me/color-grid` `{ colors }` | The same | Replaces the whole list and answers `{ colors }` as kept. 400 when the body is not exactly `{ colors }`. |
| `GET /api/me/color-recent` | The same | `{ colors }`: Recent colours, newest first, or `{ colors: null }`. |
| `PUT /api/me/color-recent` `{ colors }` | The same | Replaces the list (at most 8, no colour twice). 400 as above. |
| `PATCH /api/me/call-prefs` | Signed in | A person's own microphone and camera processing (gain, noise suppression, echo cancellation, push to talk, quality, mirror, background, master volume), not which device. Each field is checked and clamped (`sanitizeCallPrefs` in `server/store.js`); a missing field keeps its value. 200 `{ callPrefs }`. |
| `PATCH /api/users/:key/call-prefs` | An owner or the admin | The same for another person. 200 `{ callPrefs }`, 404 `no such user`. |

A guest gets 403 on the four colour routes. An agent's token cannot reach any of these.

## A project's welcome note and status facts

| Route | Who | What it does |
|---|---|---|
| `GET /api/spaces/:id/welcome` (`?visit=1`) | Signed in or a guest | `{ note: { text, updatedAt } or null, seen, guest, maxLength, how, every, version, show }`. `show` says whether this person should see it now; `visit=1` counts this as a visit for the "every few visits" setting. 401 `sign in first`, 404 no such project. |
| `POST /api/spaces/:id/welcome/seen` | The same | Marks the note read for a person (a guest keeps nothing). 200 the same answer with `seen: true`. |
| `GET /api/spaces/:id/facts` | A member of the project, or an owner or the admin; never a guest | `{ modules: [{ module, name, facts, at }] }`: how the project stands as each module last said it, only from the modules this person may read there. |
| `PUT /api/spaces/:id/facts/:module` `{ facts }` | Someone who may write in that module there | Replaces that module's facts: at most 6, each `{ id, icon, text, value?, progress? }` (`id` a short lower-case code, `icon` a Font Awesome solid name, `text` 1 to 40 characters, `value` up to 24, `progress` 0 to 1). An empty list clears them. 200 `{ ok: true }`. 400 with the sentence for the first fact that is wrong, 403 when the module is not available or the role may not write, 404 no such module. |
| `DELETE /api/spaces/:id/facts/:module` | The same | Clears that module's facts. 200 `{ ok: true }`. |

## A project's tabs and its template

| Route | Who | What it does |
|---|---|---|
| `POST /api/spaces/:id/reset-tabs` | Owners, the admin and the project's moderators; never a member, a guest or an agent | Puts the project's tabs back to its template's: each shared workspace the template gives is added, or set to the template's shape, areas and icon; the order and which show are the template's. A shared workspace the template does not name stays, follows in the order and is hidden. 200 `{ space, added, saved, hidden }`. 400 with nothing written when the template has no workspace to give, the project would be over its limit of shared workspaces, or nothing would show in the bar. Everyone with the project open is told. |
| `POST /api/spaces/:id/keep-tabs` | The same | **Keep mine**: the project keeps its tabs and is no longer told they are behind its template, until the template's workspace changes again. Writes only that mark. 200 `{ space }`; the refusals are reset-tabs'. Tells nobody. |
| `GET /api/environment/space-templates` | Signed in | What the Add form offers: `{ environment: { id, name, description } or null, choices: [{ id, name, description }] }`, only templates a new project may take, and only their names and descriptions. |

## The environment

| Route | Who | What it does |
|---|---|---|
| `POST /api/environment/delete-request` `{ reason? }` | An owner, on a hosted server | Asks the host admin to delete the environment; the host admin carries it out on the console. 404 `not hosted` on a single install. |
| `DELETE /api/environment/delete-request` | The same | Withdraws the request. 200 `{ ok: true }`. |
| `PATCH /api/users/:key` `{ role: "member", replaceKey? }` | An owner or the admin | Takes the owner role away. `replaceKey: true` also makes a new stream key, as the next row; left out or `false`, the key stays. 200 `{ user }`. 400 `replaceKey is true or false.`, or `replaceKey is only for taking an owner away.` when `true` comes with any other change. Nothing is changed by a refusal. |
| `DELETE /api/users/:key?replaceKey=1` | The same | Deletes an owner and makes a new stream key. Left out or `0`, the key stays. 200 `{ ok: true }`. 400 `replaceKey is 1 or 0.`, or the sentence above when the person is not an owner. |
| `POST /api/stream-key/regenerate` | An owner | Makes a new stream key. 200 `{ streamKey }`. Every OBS link with the old key stops working, and the OBS viewers on a call are taken off it; one opened by an owner's own session comes back by itself. The two rows above do the same when they replace the key. |
| `GET /api/backgrounds` | Signed in | `{ backgrounds }`: the pictures that ship with the product, for the picker beside an image slot. 401 `sign in first`. |
| `GET /api/pages/:path` | The stream key | What a keyed page needs to mount the module that claims `:path`: `{ page: { path, entry, module } }`. 404 `no such page`. |
| `GET /healthz` | Anyone | `{ ok: true }`, for a load balancer or a container check. |
