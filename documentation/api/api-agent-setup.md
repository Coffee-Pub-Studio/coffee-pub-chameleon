# Set-up agent API

**Audience:** a developer writing a set-up agent, or reading what one may do and how an owner undoes it.

A set-up agent (`kind: "setup"`) makes spaces from a template, names them, and asks an owner to add people. It works only in the spaces it made. The plans are [plan-admin-agent](../plans/plan-admin-agent.md) and [plan-agent-access](../plans/plan-agent-access.md); the gate every agent passes, the limits and the other agent routes are in [api-agents](api-agents.md).

Each route was read from `server/index.js`. None was called live for this page.

Every route in "Making and changing spaces" and "Asking about people" is for a set-up agent's token only. The answers when it is not:

| Status | Error | When |
|---|---|---|
| 401 | `sign in first` | No session and no token. |
| 403 | `This is for a set-up agent's token only.` | A signed-in person, not an agent. |
| 403 | `An agent can't do that.` | An agent that is not a set-up agent. |

Each body is a JSON object holding only the fields named; any other field is a 400 `Only <fields> can be sent.` A field that should be text and is not is a 400 `<field> is text.`

## Making and changing spaces

| Route | What it does |
|---|---|
| `GET /api/agent/templates` | 200 `{ templates: [{ id, name }] }`: the templates the environment offers (every one not hidden). |
| `GET /api/agent/icons` | 200 `{ icons: [id] }`: the icons a space may have. |
| `POST /api/agent/spaces` `{ name, template, description?, icon? }` | Makes a space from a template, with the template's modules and starter content. The agent becomes a member and the space is marked as made by it. 200 `{ space: { id, name } }`. 400 `A space needs a name.` (also over 60 characters once cleaned), 400 `That template is not one this environment offers.`, 429 with `Retry-After` when the agent has made its 5 spaces for the day. |
| `PATCH /api/agent/spaces/:id` `{ name?, description?, icon? }` | Changes one of the spaces the agent made, these three fields only. 200 `{ space: { id, name, description, icon } }`. 400 `Send at least one of name, description or icon.`, 404 `no such space` for any space it did not make, 429 `The agent has done as much as it may for now.` after 30 changes in a day. |

The day's limits are 5 spaces made and 30 changes, counted from the agent's log, so a restart keeps them. Making a space and each change keeps the earlier values for 7 days so an owner can undo it.

## Asking about people

A set-up agent never adds or removes a person itself. It asks, and an owner or the admin answers on the agent's page. An ask waits 7 days, at most 10 at once for one agent. It ends at once when the agent is turned off, revoked or deleted, when set-up agents or agents are switched off, or when the space stops being one it made.

| Route | What it does |
|---|---|
| `GET /api/agent/people` | 200 `{ people: [{ key, name }] }`, by name: the environment's members. Never a guest, an agent, an owner or the admin, and nothing else about a person. |
| `POST /api/agent/spaces/:id/asks` `{ ask, person, on? }` | Asks an owner. `ask` is `add`, `remove` or `moderator`; `person` is a key from the list above; `on` (true or false) goes with `moderator` only, to tick or untick them. 202 `{ ask: { id, state: "waiting" } }`, and the owners get one line in their bell. 400 for a body that is not JSON, another field, an unknown `ask`, a `person` that is not a member, a missing or misplaced `on`; 404 `no such space`; 409 with the reason when it cannot be asked as things stand (they are in the space already, not in it, or already the moderator or not); 429 over the 10 waiting. |
| `GET /api/agent/asks/:id` | One of the agent's own asks (either kind of agent's): `{ ask: { id, ask, person, space, on?, state, at, decidedAt? } }`. `state` is `waiting`, `approved`, `declined` or `expired`. Never who answered. 403 for a person's session, 404 `No such ask.` for another agent's or none. |

## An owner undoes a change

| Route | Who | What it does |
|---|---|---|
| `POST /api/users/:key/changes/:id/undo` | An owner or the admin; `:key` is the agent | Undoes one of the agent's changes within 7 days. A space it made is deleted with everything kept for it, as Configuration's delete does. A change puts back the earlier values of the fields that still hold what the agent set. 200 `{ ok: true, change: "made" \| "changed", space: { id, name } or null }`. An ordinary agent's object change is undone as this owner and answers `{ ok: true, change, object }`; see [api-agents](api-agents.md). 404 for no such change or one older than 7 days, 409 with the reason when it cannot be undone now, and the module's own refusal (403, 429) for an object change. |

The list this undoes from is `GET /api/users/:key/changes` (owners), which answers each change with `undoable` and, when it is false, `why`.
