# Sign-in Timing Plan

**Audience:** Thomas, who decides; server-development, who builds it and its check. A server-only change: no page
changes, nothing a person reads changes.

**Status:** drafted 2026-11-29, raised while the sign-in lines of the server log were built
([plan-server-log](plan-server-log.md), section 1, `signin`). Not yet decided: the forks are under "For Thomas".

## Why

A sign-in that names a known account takes longer to refuse than one that names an unknown account, because the
password hash is checked only when there is a hash to check. The difference is one scrypt run (tens of milliseconds
with Node's default cost; read as code, not measured), large enough to see over the network. So anyone can find out
which usernames exist on an environment, or which login is the host admin's, by timing refusals. The answers
themselves already give nothing away.

## What it is today

- **The hash.** `server/auth.js`: `hashPassword()` is `scrypt$<salt>$<hash>` from `crypto.scryptSync` with Node's
  default cost, a 16-byte salt and a 32-byte key. `verifyPassword(password, stored)` returns `false` at once, with no
  scrypt run, when `stored` is not a string or is not `scrypt$`-shaped.
- **`POST /api/login`** (`server/index.js`) calls `resolveLoginUser(login, password)`. Scrypt runs per refusal path:
  - no account with that login, no host registry or no host admin with that login: **none**;
  - an agent's account: **none** (refused before any check);
  - an account with no password yet (`passwordHash` null, a new owner awaiting their first password): **none**;
  - an account with a password, wrong password: **one**;
  - the host admin's login (a stand-in here, or none yet), wrong password: **one**, against the registry's hash.
  Every refusal answers the same 401 `wrong username or password` and counts the address in `limiter`.
- **`POST /api/host/login`**: an unknown login runs **none**, a known one **one**. Same 401, `hostLimiter`.
- **`POST /api/login/verify`** and **`POST /api/host/login/verify`** (the second step): reachable only with a valid
  pending token, so only after the right password. A wrong code runs a TOTP check, then one scrypt per remaining
  recovery code (`verifyMfaCode`, `mfa.recovery.find`); an ended step runs none.
- **`POST /api/login/first-password`** and **`/set`**: the link's token is looked up by its SHA-256, and `/set` needs
  the step's cookie before the login it names is compared. No scrypt on any refusal; the login typed is never looked
  up alone. No account-existence leak by timing.
- **The limiters** (`auth.LoginLimiter`) count by address only. There is no per-account counter and no account lockout,
  so a counter cannot show that an account exists.
- **`server/oauth.js`** (an app's sign-in for MCP) uses the person's existing session; it never takes a password.
- **The checks.** `tools/check-auth.mjs` tests `server/auth.js` in-process and the sign-in limits against a spawned
  server; `tools/check-first-password.mjs` spawns a server. Neither looks at timing or at how many hashes run.

## For Thomas

Each fork with the planner's lean first.

1. **What the check measures.** (a) *Lean:* count scrypt runs through a seam. The decision of a sign-in moves out of
   `server/index.js` into a function the check calls in-process with a real store, and `server/auth.js` counts its
   scrypt runs; the check asserts that every refusal path runs exactly one. Exact, never flaky, and it fails the day
   someone adds a path that skips the work. It does not prove the wall-clock times match, only that the work does.
   (b) A statistical timing test against a spawned server (many tries each way, medians compared with a generous
   margin). Closer to the real leak, but slow, and noisy on GitHub's runners; a margin wide enough not to flake would
   also miss small leaks. (c) Both. The lean is (a) alone; a timing test can be run by hand once on a real host.
2. **Agent accounts.** (a) *Lean:* the same one dummy run as any other refusal. An agent's login is an account key
   shape a person could guess, and the rule "every refusal costs one scrypt" is simpler to check with no exception.
   (b) Leave them refused at once; agents are few and named by the owner.
3. **The second step.** (a) *Lean:* leave it as it is, named here. It is reachable only after the right password, and
   what its timing shows (how many recovery codes are left) is worth nothing to someone who has the password already.
   (b) Always run a fixed number of scrypt runs on a wrong code (pad with the dummy), at up to ten runs a wrong code.

## Taken on the planner's lean

- **The dummy hash is made at start**, once per process in `server/auth.js`, by `hashPassword()` of random bytes that
  are then thrown away. So it always has the same cost as a real hash, follows any change to the cost, is never a real
  account's hash, and needs no constant in code. It is made at load, not at first use, so the first refusal costs no more
  than the rest.
- **The dummy's result is always thrown away.** A refusal path never returns true, whatever was typed.
- **A malformed stored hash** (not `scrypt$`-shaped) is checked against the dummy too, and refuses.
- **No change** to what is answered, the status codes, the limiters, or the server log's `signin` lines and reasons.
- **No per-account lockout** is added. One would itself show which accounts exist unless it counted unknown logins too.
- **Scrypt stays synchronous** (`scryptSync`). Moving sign-in to the queued `crypto.scrypt` that
  `server/vault-share.js` uses is a separate change; the address limiters already cap refusals at ten in 15 minutes.

## The contract (server-development)

- `server/auth.js`:
  - A dummy hash made when the module loads, as above. Never exported, never stored, never logged.
  - `checkPassword(password, stored)`: runs scrypt exactly once whatever `stored` is. Against `stored` when it is a
    well-formed `scrypt$` hash, else against the dummy. Returns true only for a well-formed `stored` that matches.
    `verifyPassword` is replaced by it everywhere a password is checked (no second function kept).
  - `scryptRuns()`: how many scrypt runs this process has made since it loaded (a plain counter, read-only). The seam
    for the check (fork 1).
- `server/signin.js` (new, pure, no routes): `signInWithPassword({ store, hostRegistry, login, password })` answers the
  user (or the host admin stand-in to make) or null, as `resolveLoginUser` does today, and `hostSignIn({ hostRegistry,
  login, password })` answers the host admin or null. Each runs `checkPassword` exactly once on every path, success or
  refusal: unknown or empty login, an agent (fork 2), no password yet, wrong password, the host admin's login at an
  environment. `resolveLoginUser` is removed; `POST /api/login` and `POST /api/host/login` call these.
- Nothing else changes: the same 401 and sentence on every refusal, the same limiter counts, the same log lines.

## Left to build, in order

| Step | What | Who |
|---|---|---|
| 1 | `server/auth.js`: the dummy hash, `checkPassword`, `scryptRuns`; every `verifyPassword` caller moved to `checkPassword`. | server-development |
| 2 | `server/signin.js` with both functions; `POST /api/login` and `POST /api/host/login` use them; `resolveLoginUser` removed. | server-development |
| 3 | The check (below). | server-development |

Each step is a core change (`server/`). Steps 1 and 2 can ship together if the builder prefers; step 3 ships with step 2.

## Verify

- **Step 1, `tools/check-auth.mjs`:** `checkPassword` adds exactly one to `scryptRuns()` for a matching hash, a wrong
  password, a null hash, an empty string and a malformed hash; only the matching one returns true.
- **Step 3, a new `tools/check-signin-timing.mjs`** (in-process, a real store from `buildEnvironment` and a real host
  registry in a throwaway `DATA_DIR`): for each path in the contract, `scryptRuns()` goes up by exactly one and the
  answer is right. Both functions, with and without a host registry.
- **Unchanged answers:** `tools/check-auth.mjs` (its live limiter part), `tools/check-first-password.mjs` and
  `tools/check-server-log.mjs` (the `signin` lines and reasons) stay green.
- **Not checked by a tool:** that the wall-clock times match over a network. Fork 1's lean leaves that to one run by
  hand on a real host. No step needs a LiveKit call.

## Other leaks, named and not fixed here

- **Sign-up and invite links** answer "that username is taken" (`store.addUser`, through `POST /api/register` and
  `POST /api/invites/:token/accept`). That shows an account exists, by design, but only while sign-up is on or to
  someone holding an invite.
- **The second step** shows how many recovery codes are left, to someone who has the password (fork 3).
- **The server log's** "unknown account" line names nobody, and only owners and the host admin read it. Fine as it is.
- **Response bodies and headers** are already the same on every refusal; this plan keeps them so.

## Open questions

The three forks above. Fork 1 blocks step 3; fork 2 changes one line of step 2; fork 3 adds nothing to build if the
lean is taken.
