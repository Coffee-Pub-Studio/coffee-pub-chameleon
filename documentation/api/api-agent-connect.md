# Agent connection API (OAuth)

**Audience:** a developer connecting an app (an AI client that speaks MCP) to an environment, or reading how a person allows it.

An app connects to the environment's MCP door (`/mcp`) by signing in with OAuth. The environment is its own issuer: every address below is on the environment's own host. The plan is [plan-mcp-oauth](../plans/plan-mcp-oauth.md); what an agent may do once connected is in [api-agents](api-agents.md).

Each route was read from `server/oauth.js` and, for the approval page, `server/index.js`. None was called live for this page. These routes exist only where the sign-in server works: the environment variable `AGENT_TOKENS` is `true` and the request reaches an environment. Anywhere else each answers as a path that does not exist.

An app registers once, sends a person to the authorize address, and trades the code it gets back for a token. The person is anyone with an account (never a guest or an agent), who allows or refuses on the approval page, for an agent of their own. No token value is shown in this document; a token is shown to the app once, in the token answer.

## Each agent's own address

An app can usually add one connector per address, so each agent has its own: `/mcp/<id>`, where `<id>` is six characters of `a-z` and `2-9`. **Add agent** shows a fresh one; nothing is made or stored until **Allow**. The id is not a secret and grants nothing by itself.

- Every rule of `/mcp` holds at an address: the same methods, sizes, limits, log lines (route `/mcp`) and origin check. A pasted token works at `/mcp` and at any address.
- A sign-in is tied to the address it was made for. Its `resource` is the environment's address plus `/mcp/<id>`, and its access token is 401 at `/mcp` and at every other address. A sign-in that sends no `resource` is for plain `/mcp`.
- **Allow** gives the address to the agent, new or chosen, and takes it from the person's other agents. Signing in on it again starts with that agent chosen. This goes by the person: someone else's address reads exactly as an unused one, and using it takes nothing from them. For a set-up agent, the person is the owner who last connected it.
- `GET /api/users/:key/token` also answers `address`, the agent's id or null.

## Metadata

| Route | Who | What it does |
|---|---|---|
| `GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-protected-resource/mcp` and `GET /.well-known/oauth-protected-resource/mcp/:address` | Anyone | 200 `{ resource, authorization_servers, bearer_methods_supported: ["header"], scopes_supported, resource_name }`. `resource` is the environment's address plus `/mcp` (plus `/<id>` for the third route; an `:address` that is not six characters of `a-z` and `2-9` is 404); `resource_name` is the environment's name. 400 `This address can't be an issuer.` when the address is not one an issuer can have. |
| `GET /.well-known/oauth-authorization-server` | Anyone | 200 the issuer's endpoints: `issuer`, `authorization_endpoint` (`/oauth/authorize`), `token_endpoint` (`/oauth/token`), `registration_endpoint` (`/oauth/register`), and what it supports: `response_types_supported: ["code"]`, `response_modes_supported: ["query"]`, `grant_types_supported` (`authorization_code`, `refresh_token`), `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported` (`none`, `client_secret_basic`, `client_secret_post`), `scopes_supported` (`agent`, `offline_access`) and `authorization_response_iss_parameter_supported: true`. Same 400 as above. |

The 401 on `/mcp` names `/.well-known/oauth-protected-resource/mcp` in its `WWW-Authenticate` header, and the 401 on `/mcp/<id>` the one for that address.

## Register an app

**`POST /oauth/register`** with a JSON body, no sign-in. Anyone may register; registration is limited by address and the environment keeps at most 200 apps.

| Field | Meaning |
|---|---|
| `redirect_uris` | A list of 1 to 5 return addresses. Required. |
| `client_name` | The name shown on the approval page, up to 60 characters. Defaults to `An app`. |
| `token_endpoint_auth_method` | `none`, `client_secret_basic` or `client_secret_post`. Defaults to `client_secret_basic`. |
| `grant_types` | Must include `authorization_code`; may add `refresh_token`. |
| `response_types` | Only `["code"]`. |

Answers 201 with `client_id`, `client_id_issued_at`, `client_name`, `redirect_uris`, `token_endpoint_auth_method`, `grant_types`, `response_types` and `scope`. An app that uses a secret also gets `client_secret` and `client_secret_expires_at: 0`: this once, never again. Errors are `{ error, error_description }`:

| Status | `error` | When |
|---|---|---|
| 400 | `invalid_client_metadata` | The body is not JSON, or a field above is wrong. |
| 400 | `invalid_redirect_uri` | `redirect_uris` is missing, too long, or an address is not allowed. |
| 403 | `access_denied` | The environment already has as many apps as it may. |
| 429 | `invalid_request` | Too many registrations from this address (`Retry-After`). |

## Send a person to sign in

**`GET /oauth/authorize`** with the query `client_id`, `redirect_uri`, `response_type=code`, `code_challenge` (an S256 challenge), `code_challenge_method=S256`, and optionally `state` (up to 2,000 characters), `scope` and `resource`. `redirect_uri` may be left out only when the app registered exactly one.

- A `client_id` that is not registered, or a `redirect_uri` that is missing, not one of the registered addresses or not allowed, is answered to the person as a plain-text 400, never sent to the app.
- Any other fault is sent back to the app's return address as a 302 with `error`, `error_description`, `state` and `iss`: `unsupported_response_type`, `invalid_request` (no or wrong challenge, a repeated or oversized `state`), `invalid_target` (a `resource` that is not this environment's `/mcp` or `/mcp/<id>`) or `temporarily_unavailable` (too many sign-ins waiting).
- 429 plain text with `Retry-After` when one address asks too often.
- Otherwise a 302 to `/connect-app?request=<id>`. The request waits 10 minutes.

## The approval page

**`GET /connect-app`** serves the approval page. A signed-out person is sent to `/login` and comes back here. The page is never framed and never cached.

The page reads and answers a request with these routes. Each needs a signed-in person (401 `sign in first`; a guest gets 403 `<Guests> can't connect an app to <environment>.`) and answers 404 `{ error, ended: true }` once the request is used, refused, past its 10 minutes or its app is gone.

| Route | What it does |
|---|---|
| `GET /api/oauth/requests/:id` | 200 `{ app: { name, returnsTo }, environment, mayApprove, agentsOn }`. `returnsTo` is the host of the return address. With agents on, it also holds `kinds` (`setup` only for an owner or the admin), `agents` (the person's own, and the set-up agents for an owner or the admin, each `{ key, name, label, kind, hasToken, connected, spaces }`, `label` as people read it, `spaces` the ids of the ones it is in; one that is off is left out), `again` (the key of the agent this same app last signed in as, or null; always null on an agent's own address), `ownAddress` (true when the sign-in is on `/mcp/<id>`), `here` (the key of the person's agent that has that address, or null), `offHere` (the name of theirs that has it and is turned off, or null), `full` (why the person can make no more agents now, as a sentence, or null; `kinds` then has no `agent`, and their own agents can still be connected again), `spaces` (the ones the person is in and may enter, `{ id, name, agentsOff }`; `agentsOff` true means it can't be chosen, and allowing with it is 403 `Agents are off in <space>.`), `deletes` (true when a module's **Delete without asking** row is ticked for agents, so the page says an agent can delete what it made itself), `lifetimes` (`1y` and `never` only for an owner or the admin), `defaultLifetime` and `form`, a one-time value made new each time the page is opened and tied to this session. |
| `POST /api/oauth/requests/:id/allow` | Body `{ form, agent, name?, kind?, spaces?, expires? }`. `agent` is `new` or the key of an existing agent; `name` and `kind` (`agent` or `setup`) go only with `new`; `spaces` is a list of space ids (a set-up agent takes none). For an existing agent it is taken off the person's other spaces; leave `spaces` out to change none; `expires` is one of `lifetimes`. It makes an agent that belongs to this person, or picks one of theirs, adds it to the spaces and ends its other way in. If the connection can't be made, no agent is left behind. 200 `{ redirect }`, the return address with `code`, `state` and `iss`. 429 `You have made as many agents as you may this hour. Try again later.` with `Retry-After`, in seconds, past `AGENTS_MADE_PER_HOUR`. |
| `POST /api/oauth/requests/:id/deny` | Body `{ form }`. 200 `{ redirect }`, the return address with `error=access_denied`, `state` and `iss`. |

Errors on `allow` and `deny`: 403 when `form` is not the value this session was given. On `allow` also 400 for a body with other fields or a wrong value, 403 when agents (or set-up agents) are off, 403 when the environment is at its member limit, 403 `You can only add your agent to <spaces> you are in.`, 404 `no such user` (someone else's agent too), 400 `Choose 30, 60 or 90 days.` for a longer life from someone who is not an owner, 409 `You have connected as many agents as you can. Delete one first.`, 409 `This agent is turned off. Turn it on first.`

## Trade the code for a token

**`POST /oauth/token`** as a form (`application/x-www-form-urlencoded`). The app identifies itself by `client_id` and, if it has a secret, by the method it registered: an `Authorization: Basic` header or `client_secret` in the form.

| `grant_type` | Fields |
|---|---|
| `authorization_code` | `code`, `code_verifier` (43 to 128 characters), `redirect_uri` (required when the authorize request had one), optionally `resource`. A code lasts 1 minute and is used once. |
| `refresh_token` | `refresh_token`, optionally `resource`. Each refresh token is used once and a new pair comes back. |

200 answers `{ access_token, token_type: "Bearer", expires_in, refresh_token, scope }` with `Cache-Control: no-store`. The access token is what the app sends to `/mcp`, or to the `/mcp/<id>` it signed in for.

Errors are `{ error, error_description }`: 401 `invalid_client` (the app or its secret is wrong; `WWW-Authenticate: Basic` when it used Basic), 400 `invalid_request` (not a form, or no `grant_type`), 400 `unsupported_grant_type`, 400 `invalid_grant` (the code or refresh token is unknown, expired, for another app, already used, the verifier does not match, or the connection has ended or its agent is off), 400 `invalid_target` (a different `resource`), 429 `invalid_request` with `Retry-After` (too many tries). A code used twice, or an old refresh token used again, ends the whole connection, since someone may hold a copy. Wrong tries from one address also lock that address out for a while.
