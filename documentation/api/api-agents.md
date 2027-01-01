# Agents API

**Audience:** a developer or an assistant (Claude, or another) that calls the server with an agent's token, and a developer changing the routes that make and manage agents. For the shape of it and the reasons see [Agent access architecture](../architecture/architecture-agent-access.md); for what an owner does see [Agents](../userguides/userguide-agents.md).

An **agent** is an account that is not a person. An owner makes it, adds it to spaces and makes it a **token**. The agent then calls the server with `Authorization: Bearer <token>` and may use the short list of routes below, in the spaces it is a member of, and no other. Everything else answers 403. Agents are off unless the server's `AGENT_TOKENS` is `true` and the environment's owner has turned **Agents** on.

Every error is `{ "error": "<sentence>" }`. A route that names a space or a module uses the environment's own words in its sentences (`no such <space word>`).

## Part 1. What an agent calls

### Sign-in

The token is `agt_` and 43 characters (`agt_` plus 32 random bytes in base64url). Send it only in the `Authorization` header: a cookie, a query string or a form field is never read as a token. A request whose bearer value starts with `agt_` is the agent's or nobody's: any cookie it also carries is ignored.

| Status | Error | When |
|---|---|---|
| 401 | `That agent token is not valid.` (with `WWW-Authenticate: Bearer`) | The token is unknown, past its end, revoked, from another environment, or its agent is turned off or gone; or **Agents** is off in this environment. The same sentence for every reason. With `AGENT_TOKENS` off the token is an unknown bearer value and the server answers as for any request without a session. |
| 403 | `An agent can't do that.` | The route is not on the list below, the method is not `GET`, `HEAD` or `POST`, or the call names a scope other than `space`. |
| 403 | `Agents are off in this <space word>.` | An ordinary agent and its person are both in the space, and the space has `agentsOff` (below). |
| 403 | `The person this agent belongs to has to agree to the terms first.` (with `agreementRequired: true`) | The server has terms to agree to and the agent's person has not agreed to the current ones. Every call of an ordinary agent is refused until they do. A set-up agent is not asked. |
| 404 | `no such <space word>` | The space does not exist, or the agent does not work in it: the agent is not a member, its person is not a member or may not enter, or the space is closed for set up. |

**What an ordinary agent may do** is what the Agent column of the Roles grid ticks **and** its person may do themselves in that space, with the person's moderator tick there counted. It is worked out at each call, so a change to the person's role, ticks or spaces counts at once. An owner's agent has the Agent column and no more. A right only the column has follows the person's matching one: a module's **Delete without asking** its write right, **Add files to the Vault** the Vault's own `add`; **See who is in the space** and **Ask to delete** have none, and an ask still needs the module's write right. It sees a file only when it added it or its person may see it too.
| 429 | `The agent has done as much as it may for now.` (with `Retry-After`, in seconds) | A limit is reached. |

### Limits

| | A minute | A day (UTC) |
|---|---|---|
| Reads | 60 | 3,000 |
| Writes | 20 | 300 |

A write is `POST /api/spaces/:id/action` or `POST /api/spaces/:id/chat`, and a post counts as one write even when it is refused (the gate counts first). Every other call on the list is a read, and so is a call the gate refuses, so hammering a closed route is bounded too. A 429 counts against nothing. The day's counts survive a restart. **A person's agents share one count and one set of limits**, by the minute and by the day (their Vault files a day too), deleted agents included, so a second agent or one made again starts under the same limits and the same day. `usedToday` everywhere is that shared count. `limits` on `PATCH /api/users/:key` for any one of them sets them for all of that person's agents, now and later. A set-up agent counts on its own. Each module's own per-person limits (`overLimit`) apply as well, and the action route's `too many requests in a minute, slow down` (429).

Adding a file has its own day caps on top of the write it costs: 20 files and 200 MB a (UTC) day for each agent, and 25 MB for one file. They are in code, not settings (`AGENT_FILE_LIMITS` in `server/agent-routes.js`), and counted from the agent's log, so a restart keeps them.

### `GET /api/agent/me`

For an agent's token only (a person's session answers 403 `This is for an agent's token only.`; no sign-in 401).

```json
{
  "agent": { "key": "k3m9x2", "name": "Claude (Thomas's agent)" },
  "onBehalfOf": { "key": "p7f2c1", "name": "Thomas" },
  "kind": "agent",
  "permissions": ["chatRead", "agentMembers"],
  "expiresAt": "2026-12-16T10:00:00.000Z",
  "spaces": [{ "id": "a1b2c3d4", "name": "Moving house" }],
  "limits": {
    "reads": { "perMinute": 60, "perDay": 3000, "usedToday": 12 },
    "writes": { "perMinute": 20, "perDay": 300, "usedToday": 3 },
    "files": { "fileBytes": 26214400, "perDay": 20, "usedToday": 1, "bytesPerDay": 209715200, "bytesToday": 482113 }
  }
}
```

`spaces` are the spaces the agent works in: it and its person are both members who may enter, and the space has not turned agents off. `onBehalfOf` is the person it belongs to, by the name they have now (never on a set-up agent's answer). `permissions` lists each right it has in at least one of those spaces; a call is held to the space it names. `GET /api/spaces/:id` is not on the list (it answers a member "owners only"); this is how an agent learns its spaces. `name` is the agent as people read it: its typed name and its person's name now, or `<name> (Thomas's set-up agent)` for a set-up agent, from the name now of the person who made it (`<name> (set-up agent)` when that person is gone or was never kept). Whether it may post in Chat is `chat` in `permissions` (not there for a new agent); see "Chat" below. `limits.files` is on an ordinary agent's answer only (a set-up agent has none): the most one file may be (`fileBytes`), the files and bytes it may add in a day (`perDay`, `bytesPerDay`) and what it has used today (`usedToday` files, `bytesToday` bytes); see "Adding a file to the Vault". The key `agentFiles` is in `permissions` while its row is ticked.

### Reading

All of these are `GET` and `POST` routes that exist for modules, with the same answers a member gets, narrowed to the agent's spaces. Their parameters and answers are in [Modules API](api-modules.md); what an agent adds is the narrowing.

| Route | Narrowing for an agent |
|---|---|
| `GET /api/modules/:id/context` | `scope=space&space=<id>` required, a space of the agent's. |
| `GET /api/modules/:id/data` and `/data/:key` | The same. A module's stored values in that space, for the module's `read` permission. |
| `GET /api/objects/search` | The same. Summaries of the objects the asking module `from` may link to. |
| `GET /api/objects/links` | The `ref` (a JSON pointer) must be into one of its spaces (403 `An agent can't do that.` for a pointer with another scope, 404 for a space it is not in). Links that go outside its spaces are left out of the answer. |
| `GET /api/objects/kinds` | None; the kinds of object the modules declare. |
| `GET /api/objects/format/schema` | None; the JSON Schema of a typed object (`{ kind, title, details }`): every kind and the fields and types of its details. Read it before sending an `object` input. |
| `GET /api/modules/:id/weather` | `scope=space&space=<id>` required, a space of the agent's; the module's own `read` permission (403 when the Agent column's view row for it is off). Answers as it does a member ([Weather](api-modules.md#weather)); `{ configured: false }` means weather is not set up. Counts as one read, and only an ask that reaches an outside service counts against the `weather` limit, on the agent's key. A space the agent is not in, or a closed one, is 404 as for every agent read. |
| `GET /api/spaces/:id/weather` | `from` and `to` optional (both or neither); a space of the agent's. The weather of the space's own place, found as the agent ([Weather](api-modules.md#weather)): a place the agent may not read is `place: null`. Counts as one read, and only an ask that reaches an outside service counts against the `weather` limit. A space the agent is not in, or a closed one, is 404. |
| `POST /api/objects/resolve` | Every pointer in `refs` (the first 50 are read) must be into one of its spaces. |
| `GET /api/spaces/:id/actions` | Lists only the actions an agent may ask for (below). An agent needs no Chat right for it (a person needs `chatRead`). |

A scope of `environment`, `spaces` or `person`, or none, is 403 `An agent can't do that.`. Other modules' data, a person's own data, the environment's, and any space the agent is not in, are out of reach. There is no `PUT`, `DELETE`, Clear, restore or module upload. The one way an agent sends bytes is one file into a space's Vault ("Adding a file to the Vault", below).

### Chat

Chat is the one place an agent may read what people wrote and write in the space's own voice. It reaches the public messages of the agent's own spaces and nothing else: not the live stream, not a private message, not deleting, hiding or changing a message, pictures, **Keep**, link previews, commands or `/ai`. Every other chat route answers 403 `An agent can't do that.`, `OPTIONS` included.

**`GET /api/spaces/:id/chat`** (a `HEAD` is a read too). Needs `chatRead` (**Open and read the chat**) in the Agent column and for the agent's person in the space (403 `your role cannot do that` without it). A space the agent is not in is 404 as everywhere. It works whether the agent may post or not.

- `?before=<message id>` gives the messages older than that one. A message id is 12 hex characters; anything else is 400 `before is a message id.`; an id that is not in the space's public messages is 404 `no such message`.
- The answer is `{ "messages": [...], "more": true | false }`: at most 100 messages, **newest first**, public ones only (an agent has no private message and never reads anyone's). `more` is true when older ones remain; ask again with `before` set to the id of the last message you were given.
- A message is as a member reads it, with `agent: true` and `onBehalfOf: { key, name }` on an agent's message, and neither on anyone else's. `onBehalfOf` is read from the account each time, so it has the person's name now while `who` stays as posted; a deleted agent's messages still have it, from what each message keeps of whose agent wrote it (the person's name now, or as it was once they are gone too). A shared AI answer keeps only the pointers the agent may open, in its own spaces. A reply carries `quote` (`{ id, who, text }`, or `null` when what it answers is gone), and an edited message `edited`.
- Each reply is **one read** in the agent's limits, however many messages it carries. The log line keeps how many messages came back, never their text.

**`POST /api/spaces/:id/chat`** with `{ "text": "..." }` as JSON. Needs `chat` (**Send chat messages**) in the Agent column, off by default, and for the agent's person in the space (403 `your role cannot do that` without it). It is a write. It checks, in this order, after the space and the role:

| Status | Error | When |
|---|---|---|
| 400 | `An agent sends { text } as JSON.` | There is no JSON body, or it is another type (a form, say). |
| 400 | `An agent sends { text } and nothing else.` | The body is not an object, or has a field other than `text`. |
| 400 | `text is the message, as text.` | `text` is not a string. |
| 400 | `The message is empty.` | `text` is empty once control characters are taken out and the ends trimmed. |
| 400 | `A message is at most 1000 characters.` | The cleaned text is over 1000. It is refused, never cut. |
| 429 | `too many messages, slow down` | The per-person post limit that every account has applies to an agent too. |

It answers `{ "message": { "id", "at", "by", "who", "text", "agent": true, "preview"? } }`: `by` is the agent's key, `who` its display name as typed, and `preview` is the first link's `{ url }` when the text has one (nothing is fetched). The message is an ordinary public message: the space's live streams carry it at once, and nobody is mentioned or notified. `agent: true` is set by the server from the account, never from the name or the request; a person's message, and a guest's (`by: "guest"`), never carry it, whatever a stored file says. A message of an agent that was deleted afterwards keeps its label.

**Turning posting on or off** is the owner's: the `chat` row of the Agent column, one setting for every ordinary agent. There is no switch per agent. Turning it off stops posting and nothing else; reading Chat and asking for changes go on.

**What this opens.** Everything people write in Chat, guests included, can reach whatever reads it for the agent, which is Claude's context. No check on the server closes that: text in a message can try to steer the assistant (a prompt injection). What the server holds is what the agent can then do: its writes go only through the gated routes above (an action a module's own rules allow, or a labelled post), within its limits, and every call is in the log. Make an agent a member only of spaces whose Chat you are happy for it to read.

### Adding a file to the Vault

An ordinary agent may add one file at a time to a space's Vault, when its owner has ticked **Add files to the Vault** (`agentFiles`, in the Agents group of the Agent column of the Roles grid; off by default, one row for every ordinary agent). It reaches the Vault's own upload route, so every check a person's upload gets applies as well: the types the Vault takes, looking inside the file rather than at its name, the scan of pictures, PDFs and structured files, and the space's, the person's and the server's quotas. A set-up agent has no such route.

**`POST /api/modules/:id/library?space=<id>&name=<file name>`** with the raw file as the body, a `Content-Length` (no chunked body) and a `Content-Type`. `:id` is a module that holds files, the Vault (`vault`). Optional: `visibility=everyone|only-me|people` and, with `people`, `people=<key>,<key>` (members of the space, at most 200). Left out, the file is seen by everyone in the space, as a person's is. It is a write.

What is different for an agent:

- The space must be one of the agent's own (404 `no such <space word>` otherwise), and both rows must be ticked: `agentFiles`, then the Vault's own **Add files** row in the Agent column, as for a member.
- At most 25 MB a file, whatever the type allows; at most 20 files and 200 MB a day.
- Where a picture was taken is always removed (`keepPosition` is ignored).
- It can't read a file's bytes, remove or rename a file, change who sees it after it is added, make a share link, add to a person's own files or add a thumbnail: none of those routes is on the gate's list. A file with no thumbnail shows a type tile in the Vault.

| Status | Error | When |
|---|---|---|
| 403 | `An agent can't do that.` | **Add files to the Vault** is off, or the caller is a set-up agent. |
| 404 | `no such <space word>` | The space is not one of the agent's. |
| 403 | `Your role can't do that in <Vault>.` | The Vault's **Add files** row is off in the Agent column. |
| 400 | `Name the file in ?name=.` | `name` is empty or not a usable name. |
| 411 | `Send the file with its size (Content-Length).` | No `Content-Length`, or a chunked body. |
| 400 | `There is no file in that.` | An empty body. |
| 413 | `An agent can add files of at most 25 MB.` | `Content-Length` is over 25 MB. |
| 429 | `The agent has added as many files as it may today.` (with `Retry-After`, to the next UTC midnight) | 20 files, or 200 MB, are used for the day. |
| 400, 413, 429, 404, 500 | the Vault's own sentence | The type is not taken (an SVG, a web page, a program, Office files), the name and the contents disagree, a PDF holds scripts, a type's size is over, a quota is full, the person's minute or uploads at once are over, or the file could not be kept. The same sentences a person gets. |

It answers 201 `{ "file": { "id", "name", "type", "group", "size", "by", "at", "hasThumb", "uses", "visibility", "people"?, "taken"?, "viewable"?, "uncheckedWhy"?, "holdsFiles"? }, "pointer": { "module": "vault", "kind": "file", "id", "scope": "space", "space" } }`. `pointer` is what a module's action takes (`ref:vault:file`): Documents' `addFile` and the Whiteboard's `addFile` put the file in a document or on a board. `file.by` is the agent's key, so the Vault shows the agent's name, such as "Claude (Thomas's agent)", as who added it. The file is the shape of the Vault's own list ([Modules API](api-modules.md), the library routes): `visibility` is there because the agent added the file, and `people` with `visibility: "people"`; `viewable` is `false` only on a PDF kept as download only, with `uncheckedWhy` saying why; `holdsFiles` is `true` on a PDF that has a file inside it. `hasThumb` is `false`, since an agent can't add a thumbnail.

**Log.** The call's line carries `file` (the file's id, 24 hex characters) and `size` (bytes) on a 201, and never the name or the bytes. A refused add is a line with its status. **Undo.** The add is kept in the agents' records as an `added` change whose object is the file (`library: true`), for 7 days. It shows in **What it changed** and an owner, the admin or a moderator who may see the file and may remove other people's files can undo it, which removes the file from the Vault for good ("What it changed and Undo", below).

### Asking a module to do something

**`POST /api/spaces/:id/action`** with `{ "action": "<module>:<name>", "input": { ... } }`. For example `{ "action": "schedule:setDone", "input": { "ref": { ... }, "done": true } }`. It answers at once with `{ "id": <request id>, "status": "done", "ok": ... }` (below), or refuses.

An agent's request is never queued for a page. A module that declares `actions.server` has the server carry the request out at once, under the module's own rules and the agent's rights ([Actions the server carries](api-modules.md#actions-the-server-carries)): the answer is `{ "id", "status": "done", "ok": true, ... }` already, with `ref` (the pointer of what it made or changed), `data` and `note` when the module says more. All the bundled modules with agent actions declare it. An **uploaded module** is carried the same way once the admin has approved running its actions on the server and this server has the network wall (the approval and the wall are in [Modules API](api-modules.md#uploaded-modules-and-the-server)); until then the request is refused with 409 and the reason, and nothing is made or kept. A request that points at another space, or at an object outside the space that is not kept for it, is refused with 403. A person's own request (Chat's Keep, **Send to...**) still waits for a page; an agent never takes part in that.

What an agent may ask for is an action that is `effect: "write"` in its module's manifest and is not `local`, not `askerOnly`, not `ai: false`. It checks, in this order:

| Status | Error | When |
|---|---|---|
| 400 | `that <module word> does not offer that action` | `action` is not `<module>:<name>`. |
| 404 | `that <module word> does not offer that action` | The module has no such action. |
| 403, 404 | the place check's sentence | The module is not on in this space, or the agent's role may not read it there. |
| 403 | `An agent can't ask for that.` | The action is `local`, `askerOnly`, destructive, has no `effect` or is kept from AI. |
| 403 | `An agent can't do that.` | A pointer in `input` to another module's object is not into one of the agent's own spaces. |
| 403 | `A change here can only point to this space or to things kept for everyone.` | A pointer in `input` to the module's own objects is neither in this space nor an environment object kept for it. |
| 409 | `Needs the admin's approval to run on the server.` | An uploaded module whose actions the admin has not approved (or approved another version or library). |
| 409 | `This server doesn't run uploaded modules' actions for agents.` | An uploaded module, on a server without the network wall. |
| 409 | `<Module> can't do this for an agent until it is updated.` or `<Module> has no actions that run on the server, so it can't do this for an agent.` | A module whose installed version has no usable server library. |
| 413 | `That request is too large for <Module> to carry out.` | The input is over 64 KB as JSON. |
| 403 | the module's own refusal | The agent may not change that module in this space (the Agent column, or its person's rights). |
| 400, 403 | the module's sentence | `input` fails the action's declared shape (a field missing, an object of the wrong kind). |
| 429 | `too many requests in a minute, slow down` | The action route's own limit. |

The bundled actions an agent can use today are those marked `write` in `modules/*/module.json`; the Planner - Projects ones are `addMilestone`, `addWork`, `addNote`, `setDone` and `updateEntry` (below). The To-do module's `setTaskDone` marks a task done or opens it again; like any action it is carried out by the server at once.

**`GET /api/spaces/:id/action/:requestId`** tells the agent how its own request went, for ten minutes after it finished:

```json
{ "id": 41, "status": "done", "ok": true, "note": "Added." }
```

`status` is `done` for every request an agent makes, since the server carries it at once (`pending`, `claimed` and `expired` belong to a person's request, which waits for a page). When `done`: `ok` is true or false; `error` is the module's one-line sentence when it failed; `note` is a short line the module may send back, both at most 300 characters and one line. For an agent, when `ok`: `ref` is the pointer of what the request made or changed, `data` is what the module says back when it says more (without `note`, at most 8000 bytes), and, for a request the server carried, `effects` says what it did beside the writes (links, schedules, a notice, the phase end). It needs the member role's `chatRead` too. The request is read only by the agent that asked (anyone else's, an unknown one or one from another place is 404 `no such request`); `requestId` is a whole number (400 otherwise).

**What an agent sees of an action.** `GET /api/spaces/:id/actions` gives each action's name, label, description and input. For an agent it also gives `clears` (inputs it may send as `""` to clear them; one left out is kept), `patch: true` (an object input changes only what it gives), `objectKinds` for each object-typed input (the kinds it takes, with their details fields and types, `"*"` for any; see `GET /api/objects/format/schema`) and a default hint, for an action the server carries, `now: true` when it will make it at once, else `now: false` with `may: false` and `why`, one plain sentence (an uploaded module not yet approved, or a server without the network wall; the same sentence the action route refuses with), and, for a delete action, `effect: "delete"` with `approval: "each"`: it is not for the action route, use a delete ask (below). A person's list is unchanged.

### Delete asks

An agent never deletes. With **Ask to delete** ticked in the Agent column of the Roles grid (the `agentDelete` row, off by default; ticked, it applies to every ordinary agent), it may ask a person to delete one object, and nothing goes until its person, an owner, the admin or that space's moderator approves that one ask, and only one who could delete that object themselves. A delete action in a module is `effect: "delete"` in its manifest ([Modules API](api-modules.md)); the actions are: Planner - Projects `deleteEntry`, Itinerary `deletePlan`, Calendar `deleteEvent`, To-do `deleteTask`, Polls `deletePoll`, Goals `deleteEntry`, Budget `deleteCost`, Maps `deletePlace` and Research `deleteNote` and `deleteLink`. A set-up agent has no delete asks.

**`POST /api/spaces/:id/delete-asks`** (an ordinary agent's token only) with `{ "object": { "module", "kind", "id", "scope": "space", "space" }, "reason"? }`. `reason` is plain text, cut to 200 characters. It answers 202 `{ "ask": { "id", "state": "waiting", "expiresAt" } }`. Nothing is deleted. An ask waits 7 days. Caps: 10 waiting and 30 a day for a person's agents together, deleted ones included, so an agent made again starts with what is left; a 7-day cooldown on an object after a decline; one waiting ask per object across all agents. Deletes made without asking count in the same 30. An ended ask is kept 30 days, and at most the newest 300 of one person's agents; when the file is full (5,000) whoever has the most ended asks gives up their oldest, and 503 is answered only when every ask in it is waiting.

| Status | Error | When |
|---|---|---|
| 400 | `Send { object, reason } as JSON.` | No JSON object body. |
| 400 | `Only object, reason can be sent.` | Another field. |
| 400 | the pointer sentence | `object` is not a pointer with exactly `module`, `kind`, `id`, `scope` and `space`. |
| 400 | `reason is plain text, up to 200 characters.` | `reason` is not text. |
| 403 | `An agent can't do that.` | A set-up agent, or **Ask to delete** is off. |
| 403 | `An agent can only ask to delete <an object> in the <space> it asks in.` | `scope` is not `space`, or `space` is another. |
| 403 | `An agent can't ask to delete that kind of <object>.` | The module has no delete action for that kind, or the agent's role may not. |
| 404 | `That isn't there.` | The object is gone or hidden from the agent. |
| 409 | `That is a copy; ask to delete it in <module name>.` | A Calendar copy. |
| 429, 409 | the records store's sentence | The caps above; a cooldown adds "Don't ask again before <date>." |

**`GET /api/agent/asks/:id`** is the agent's own ask: `{ "ask": { "id", "ask": "delete", "object", "space", "state", "at", "expiresAt", "decidedAt"? } }`. `state` is `waiting`, `approved` (it was deleted), `declined`, `expired` (it ran out, or the object changed after the ask) or `undone` (a person put it back). Never a title, the reason or who answered. Another agent's ask, or none, is 404 `No such ask.` (This route also serves the set-up agent's own asks, with its own shape.)

**A person answers** with `POST /api/spaces/:id/asks/:askId` (owners, the admin and the space's moderators; anyone else in the space for their own agent's asks, 404 `No such ask.` for another's; an agent's token is 403) and `{ "decision": "approve" | "decline", "version"?, "tz"? }`. An approval needs the `version` the ask showed (400 `Send the version the ask showed with an approval.`). `POST /api/users/:key/asks/:id` (the agent's person, owners and the admin) answers the same way from the agent's page. An approval carries the delete out through the module's own delete path, as the approver (the module's delete guard checks their right) and with a hold, so Undo works for 7 days. A stale version ends the ask (409 `That changed since <agent name> asked. Nothing was deleted.`); a closed space keeps it waiting, and so does one with agents off (409 `Agents are off in this <space word>. Answer this when they are on again.`); the agent or its person leaving the space ends it; each ask is answered once, the same answer twice changes nothing, the other answer is 409. The module's activity line reads "deleted a poll, approved by <name>". The bell: one line to the agent's person, each owner, the admin and each moderator with the module's write permission, opening the space's Agents view at that ask; `GET /api/notifications` gains `asks`, the count waiting for the person.

### What it changed and Undo

**`GET /api/spaces/:id/agent-review`** (owners, the admin, the space's moderators; anyone else in the space who has an agent, for their own agents' asks and changes only) answers `{ waiting, done, days }`: the delete asks waiting here, oldest first (title, `madeBy`, what goes with it and links only for a person who may read the module there), and every agent's object changes here, newest first, for 7 days, each `{ id, change: "added" | "edited" | "deleted" | "commented", space, object, count?, moduleName, title, at, text, undone, undoneAt?, undoneBy?, undoable, why? }`. A file the agent added to the Vault is an `added` line whose `object` is the file (`kind: "file"`), with the file's name as `title` while it is there; it is listed only for a person who may see that file. **`POST /api/spaces/:id/changes/:changeId/undo`** (the same people) puts one back, only if they could make that change themselves; 404 for no such change; 409 with one sentence when it cannot be undone now (`That has been changed since, so undo would lose that change.`, `Something new is there now.`, `That was undone already.`, `That is too old to undo.`, `That is gone.`, `Too large to undo.`). Each undo adds an activity line. Undoing an added file removes it, as a person's removal does (the places that link to it read "File removed"): it needs the same right to remove other people's files, and answers 403 `Your role can't remove other people's files in <Vault>.` without it, and 404 for a file the person may not see. `GET /api/users/:key/changes` and `.../changes/:id/undo` serve both kinds of agent for owners. The record keeps keys and ids only, never a value, in `agent-records.json`. A change to an issue pulled from GitHub also keeps `fields`, the names of the parts it changed, so its Undo puts back only those; a `commented` change is an agent's comment on an issue (the record keeps the comment's id, nothing else), and its Undo deletes the comment on GitHub, for an owner with the right to change GitHub there ([api-modules](api-modules.md), "Writing back to the service").

**One line a request.** What an agent adds, edits and removes in one module and space with one request is one line in the list, at the place of its newest change, and one Undo: `id` is the id of the request's first change, `change` is `added` when the request made every object the line names and `edited` otherwise, and `count` is how many objects it names when more than one (`text` reads "Claude (agent) added 3 tasks in To-do", or "changed 4 objects" for several kinds). A change that has no request, an approved delete of a whole object and a comment each stand alone. The Undo of a line is whole or refused whole: it puts back each edited key's earlier value, takes away each key the request added, and brings back each part the request removed, and a key changed since refuses all of it, with one of the sentences above.

**An object and its parts.** For a module whose kind names `parts` ([api-modules](api-modules.md), `refs.produces`), a write to a part is a change of its object: the line names the object (a board, not each block), the record keeps the part's own key (`part`) beside the object's, and the part's earlier value is held as an edit's is. An approved delete of a whole object takes its parts with it, and its Undo brings them back.

**A part the agent removed itself.** An action with `ownParts` ([api-modules](api-modules.md), "Actions the server carries") may remove a part of an object that the same agent added and nobody has changed since. The removal is a `deleted` change with `part`, held for 7 days and in the request's one line; the Undo of the line puts the part back as it was. That Undo is refused with 409 `Something new is there now.` when anything has been written at that key since, even the same value. A part the agent added and removed in one request stays away when the request is undone. Removing anything else (a whole object, a part a person wrote, or one the agent added and anyone changed) is refused to the agent with 403 `An agent may remove only what it added itself and nobody changed since; anything else needs a person's approval.`, and still needs a person's approval ([Delete asks](#delete-asks), where the module has a delete action).

### The Planner's actions

Planner - Projects (`schedule`), version 0.1.7, provides:

- **`schedule:setDone`** `{ ref: "ref:schedule:plan", done: boolean }`: ticks a milestone, or marks work done or not done. A note has nothing to tick off.
- **`schedule:updateEntry`** `{ ref: "ref:schedule:plan", title?: string, date?: date, start?: date, end?: date, notes?: text }`: changes only the fields given. A milestone has a day (`date`); work has a `start` and an `end`; a note has no day. A day sent empty clears it. There is no `progress` input.
- **`schedule:addMilestone`**, **`addWork`**, **`addNote`**: add an entry. Each now records the asker's key as who added it.

Both new actions are checked as the editor checks, run under the rights of the page that carries them, and refuse with the editor's sentences (for example `The end is before the start.`, `Give it a title.`, `Say what to change: a title, a day, notes.`, `That is not on the <plan word>.`, `Someone else changed it just now. Try again.`). They are in the AI's catalog ([AI architecture](../architecture/architecture-ai.md)).

## Part 2. What a person calls

An ordinary agent belongs to the person who made it ([plan-agent-owners](../plans/plan-agent-owners.md)). These routes take a person's session; an agent's own token is refused by the gate. Not signed in: 401 `sign in first`. On the routes with an agent's `:key`:

| Who | What they may do |
|---|---|
| The agent's person (a member, moderator, owner or the admin) | Read it, rename it, turn it off and on, make and revoke its token, read its log, add it to a space they are in, take it off, delete it, answer its asks, see its changes and undo them. Approving and undoing are held to what they could do themselves to that object. |
| Owners and the admin, for anyone's agent | The same, except making its token (403 `Only the person this agent belongs to can make a token for it.`) and adding it to a space with the route below (403 `Only the person this agent belongs to can add it to a space.`). Also its limits. |
| Owners and the admin, for a set-up agent | Everything. It belongs to nobody: who made it is in its name and gives them no more than any other owner. |
| Anyone else | 404 `no such user`, as for a key that is no account. For a person's key: 403 `<Owners> only`. |

**Left spaces.** In its person's lists (`/changes`, `/asks`) a space the person is no longer in is named `a <space word> you left`, never by its name now, and nothing there has a title. Owners and the admin read the name.

**An owner's Off.** When an owner or the admin turns off someone else's agent, `user` and the person's `agents` carry `offByOwner: true`, and only an owner or the admin can turn it on (403 `An <owner word> turned this agent off. Only <owners> and the admin can turn it on again.`) or delete it (403 the same first sentence, then `Only <owners> and the admin can delete it.`). A person who turned their own agent off turns it on again themselves. The person's other agents that are on go on.

It also stops the person making or connecting any: `POST /api/users` with `agent: true`, `POST /api/users/:key/token` for an agent they have, and Allow on the approval page (a new agent, or one they have) are 409 `An <owner word> turned off an agent of yours. Only <owners> and the admin can let you connect one again.` Nothing is made. While it holds, the person's record carries `agentsOff: true`, for owners, the admin and the person only (`GET /api/me` has it in `user`), and leaves it out otherwise. It ends when an owner or the admin turns on the last of the person's agents an owner turned off, or sends **`PATCH /api/users/:key`** with `{ "agentsOff": false }` for the person, which leaves the agents that are off as they are. Deleting the agent does not end it. `agentsOff` on a person, not `false`: 400 `agentsOff can only be false. Turn an agent off to stop its person's agents.`; on an agent, from an owner or the admin: 400 `agentsOff is for a person. Send off for an agent.` It never holds an owner or the admin, who could lift it themselves; it holds again if they become a member. It is not the space's `agentsOff` below.

**`agentsOff`** on `PATCH /api/spaces/:id` (`{ "agentsOff": true | false }`, 400 `agentsOff must be true or false`) says whether ordinary agents may work in the space. Owners, the admin and the space's moderators set it (403 `<Owners> only` for anyone else), and `GET /api/spaces/:id` gives it to them, left out while agents may work. It stops every ordinary agent there at once, an owner's too; their places in the space stay, so turning it back on lets them in again. It does not touch a set-up agent. While it is on, adding or connecting an agent to the space is 403 `Agents are off in <space>.`

**The agents of a space.** `GET /api/spaces/:id` answers owners, the admin and that space's moderators with `agents` beside `space`: the agents placed in the space, in the members' order, an ordinary one exactly `{ key, displayName, off, onBehalfOf: { key, name } }` and a set-up one `{ key, displayName, off, kind: "setup", madeBy: { key, name } }` (`madeBy` left out when its maker is gone or was never kept). Nothing else is told of them, to an owner either: not their other spaces, limits or token, nor who turned one off. An agent keeps its place, and its line, while it is off or the space has agents off. Anyone else is 403 `<Owners> only`, a member whose own agent works there too.

An agent made before agents belonged to a person is dropped the first time this version starts, once, and nothing brings it back. The server's log says how many: `agents: 2 agents that belong to no person here were dropped; people connect their own again.` People connect theirs again.

### The agent

- **`POST /api/users`** with `{ "agent": true, "displayName": "Claude" }` makes an agent. Any person may, always for themselves. `displayName` is optional and defaults to "Claude"; when the person has an agent of that name, the next free number is added ("Claude 2"). `kind: "setup"` makes a set-up agent (owners and the admin). With `expires` (`30d`, `60d`, `90d`, `1y` or `never`, as for `POST /api/users/:key/token` below, with the same limits) its token is made in the same call: both are made or neither is. Nothing else may be sent. Answers 201 `{ user }` (a member in no space), and with `expires` 201 `{ user, token, lifetime, expiresAt }` with `Cache-Control: no-store`; that is the only time the token is sent. `user` is the same as for a person, with `agent: true`, `off: false`, `used: false`, `hasPassword: false`.

  | Status | Error | When |
  |---|---|---|
  | 400 | `agent must be true.` | `agent` is present and is not `true`. |
  | 403 | `Agents are off on this server.` | `AGENT_TOKENS` is not on. |
  | 403 | `Agents are off in this <environment word>. Turn on Agents in Manage first.` | The environment's **Agents** switch is off. |
  | 403 | `<Guests> can't connect an app to <environment>.` | A guest. |
  | 409 | `You have connected as many agents as you can. Delete one first.` | The person has `AGENTS_PER_PERSON` ordinary agents (default 5, at most 100). |
  | 429 | `You have made as many agents as you may this hour. Try again later.` | The person made `AGENTS_MADE_PER_HOUR` ordinary agents in the last hour (default 10, at most 100), deleted ones included, by this route and the approval page together. With `Retry-After`, in seconds, on both. A restart starts the hour over. |
  | 400 | `An agent can't be that.` | The body has a field other than `agent`, `displayName`, `kind` and `expires`. |
  | 403 | `This <environment word> is at its limit of <n> <member word>.` | The plan's member cap, for a set-up agent only: an ordinary agent takes no member's seat, and none is counted in `usage.members`. |
  | 400 | `An agent's name is text.` | `displayName` is not text. |
  | 400 | `A name can't end in (agent).`, `A name can't end in (someone's agent).` or `A name can't have "carried out by" in it.` | The name rules, which hold for every account. `(agent)` and `(set-up agent)` are refused in any brackets, closed or not, whatever comes after. The possessive before "agent" or "set-up agent" ("Bob's agent", "James' agent", "Bob's set-up agent") is refused anywhere in a name, with any apostrophe, with or without brackets. Without an apostrophe it is refused only in brackets and only when it names someone in the environment ("(Bobs agent)" where there is a Bob, "(James agent)" where there is a James), so "(sales agent)" and "(press agent)" are allowed. Accents and letters that pass for Latin ones make no difference. Control characters and characters that draw nothing are taken out of every name first. Other name errors are as for a person. |
  | 400 | `A name is text.` | A person's `displayName` is not text (`PATCH /api/users/:key` for an agent too). |

- **`GET /api/users`** (owners and the admin) and **`GET /api/users/:key`** give agents as people, with `agent: true`, `off` and, for an ordinary agent, `onBehalfOf: { key, name }`; a set-up agent has `kind: "setup"` and `madeBy: { key, name }`, who made it by the name they have now, for owners and the admin only, left out when that person is gone or was never kept. It is set when the agent is made and can't be sent. A person's record carries `agents: [{ key, name, off, connected }]`: `name` as typed, `connected` whether an app's sign-in to it is live. Both fields go to owners, the admin and the person only; `GET /api/me` has the signed-in person's own in `user.agents`.
- **`GET /api/me`** also says, to every signed-in person, `agentsOn` (`true` while the server's `AGENT_TOKENS` and the environment's **Agents** are both on; it doesn't say which one is off) and `agentsPerPerson` (`AGENTS_PER_PERSON`, how many ordinary agents one person may have).
- **`PATCH /api/users/:key`** renames an agent (`displayName`) and turns it off or on with `{ "off": true | false }`. `off` on a person: 400 `Only an agent can be turned off.`; not a boolean: 400 `off is true or false`. A role other than `member`, a password or a change of login: 400 `An agent can't be that.` From a person who is not an owner, `limits` is 403 `Only <owners> and the admin set an agent's limits.` and any other field 403 `You can only rename your agent and turn it off or on.` `onBehalfOf` is 400 `An agent belongs to the person who connected it, and that can't change.`
- **`PATCH /api/users/:key/spaces/:spaceId`** with `{ "member": true }` adds the person's own agent to a space they are in and may enter; 200 `{ user }`. 403 `You can only add your agent to <spaces> you are in.` (the same for a space that does not exist, except to an owner, who gets 404); 400 `This only adds an agent. Send nothing else with it.`
- **`DELETE /api/spaces/:id/members/:key`** takes an agent off a space: its person, an owner or the admin (200 `{ user }`), or that space's moderator for an ordinary agent (200 `{ ok: true }`). Anyone else: 404 `no such user`. Taking a **person** off a space, or their leaving it, takes their agents off it too: when the person comes back they add the agent again. A `members` list (`PATCH /api/spaces/:id`, `POST /api/spaces`) sent with an ordinary agent and not its person is kept without the agent. A list also puts no ordinary agent in a space: one that is not in it already is left out, whoever sends it, and the answer's `members` shows who is in. So an older list saved again brings back none that was taken off; only the agent's person adds it, with the route above. The one exception is a new space, which takes the agents of the owner who makes it. A set-up agent is listed as anyone is. (A member taking someone else off answers as it did before: 403 for a person, 404 for an agent, whose existence is not told.)
- **`POST /api/users/:key/link`** for an agent: 400 `An agent can't be that.` An agent has no personal link, password or two-step sign-in, and can't be an owner, the admin or a space's moderator: each of those answers 400 `An agent can't be that.`
- **`DELETE /api/users/:key`** deletes the agent and its token or connection, and ends its waiting asks. What it did is not hidden: what it added keeps its `by` key; its changes stay in each space's `agent-review` for their 7 days, still "Claude (Ana's agent)", to be undone by those who could before (its person by the space's route); its Chat messages keep `onBehalfOf`; and `GET /api/users/:key/agent-log` still answers owners and the admin for the 30 days the log is kept. Every other route with its key is 404. What a request of its own that was still waiting then leaves (a comment on an issue, a file that was arriving) is named in the same way. Deleting a person deletes their agents the same way.
- **A new password or personal link ends the person's agents' ways in.** `password` on `PATCH /api/users/:key`, and `POST` or `DELETE /api/users/:key/link`, sign the person out everywhere, as before, and end every token and connection of their agents, refresh tokens too, and what those had asked for. The agents stay, not connected; the person connects them again. So does a start with a new `ADMIN_PASSWORD`, for the agents of the admin it names (in a hosted install, in every environment), and removing a host admin. A two-step reset does not.
- **Set-up agents' ways in end with the person who made them.** A set-up agent belongs to nobody, but the same changes to the person who made its token, or allowed its connection, end that token or connection, and so does deleting that person, and so does changing them from owner to member (`role` on `PATCH /api/users/:key`, when they are no longer an owner; changing to owner ends nothing). The set-up agent stays, not connected, and any owner connects it again. One another owner made since goes on. One made before the server kept its maker is left alone.
- **An owner who becomes a member** (`role` on `PATCH /api/users/:key`): each of their agents' tokens and connections then ends at most 90 days from that moment; one that ends sooner is not changed. Becoming an owner again does not give the time back.
- **`PATCH /api/settings`** with `{ "agents": true | false }` is the environment's **Agents** switch. On, while the server's variable is off: 403 `Agents are off on this server.`; off always works. `GET /api/settings` carries `agentTokens` (the server's variable) and `agents`.

### The token

All three answer 404 `no such user` for an unknown key and 400 `That account is not an agent.` for a person, and are `Cache-Control: no-store`.

- **`GET /api/users/:key/token`** answers `{ "token": { "id", "createdAt", "expiresAt", "lastUsedAt", "lastAddress" } }`, or `{ "token": null }`. Never the token or its hash. `lastAddress` is an IP address or null. It also answers `connection` (the app's sign-in, or null) and `address`, the id of the agent's own connector address `/mcp/<id>` or null ([api-agent-connect](api-agent-connect.md)).
- **`POST /api/users/:key/token`** makes a new token and ends any earlier one. 201 `{ "token": "agt_...", "expiresAt": "<ISO time>" }`: **the only time the token is ever sent.** It lives as long as `expires` says: `30d` (the default), `60d`, `90d`, `1y` or `never`; a person who is not an owner may choose 90 days at most (400 `Choose 30, 60 or 90 days.`). 403 as for `POST /api/users` when agents are off; 409 `This agent is turned off. Turn it on first.`, or, when an owner turned it off and the person is not one, `An <owner word> turned this agent off. Only <owners> and the admin can turn it on again.`; 409 too while an owner's Off holds the person ("An owner's Off", above). The approval page answers the same.
- **`DELETE /api/users/:key/token`** revokes it at once: `{ "ok": true, "revoked": true | false }` (`false` when there was none). It works while agents are off.

**The end of a way in.** `GET /api/users` gives each agent `wayIn`: `{ kind: "token" | "connection", expiresAt }` (`expiresAt` null when it never ends), or `null` with neither; never the token or its id. It also gives `used`: `true` once the agent has made a call, and still `true` after it is connected again. The lists of agents read **Active**, **Not used yet**, **Off** and **Disconnected** from these and `off`. Owners and the admin, and an ordinary agent's person (with `href` `/profile#connections`), also get a bell notice (`about.kind` `token`, with the agent and the way in's id) when a way in is within 7 days of its end (`point: "soon"`) and again when it has ended (`"ended"`): once per way in per point, at most one a day per agent, and settled (it leaves the bell) once the agent's way in is gone or replaced, or, for a `soon` notice, once it has ended. What was told is kept in `DATA_DIR/modules/token-ends.json`, written before the notices are made, so a failure loses a notice and never repeats one (`planTokenEnds` in `server/module-notices.js`). Read as code only; no check was run for this section.

### What it did

**`GET /api/users/:key/agent-log`** answers the agent's last 100 log lines, newest first: `{ "entries": [...], "more": true | false }`. `?before=<ISO time>` gives the 100 before that time (400 `before is a time, like 2026-11-16T10:00:00Z.` for anything else). A line:

| Field | What it holds |
|---|---|
| `at` | When, as an ISO time. |
| `token` | The token's `id`, never the token. |
| `method`, `route` | `GET`, `/api/spaces/:id/action`: never the path asked for. When the path matches a route on the gate's list (any method, any case, one trailing slash allowed; an empty segment is not a match), `route` is that route's pattern, in every kind of line: let on, refused, a 401 note and a 429 note. Any other path is written as a fixed shape: each segment is kept only where one of the app's registered routes has that word at that place (compared in lower case), every other segment is `:x`, there is no query, and it holds at most 8 segments and 80 characters (`/api/users/:x/agent-log`). Nothing the caller chose lands in it. |
| `space` | The space's id, only when it is one of the agent's own. |
| `module` | `string` or `null`. The id of an installed module: a data or context route's `:id`, or the part of an action before the colon. `null` for any other route and for a path off the list. A 429 on an action route has `module` `null`, because the action is not read before the limit answers. Lines written before this field existed have no `module` key. |
| `action` | `<module>:<name>` for an action request. |
| `request` | The request's id for an action request. |
| `message` | For Chat: a post's message id (12 hex characters), or how many messages a read carried (a whole number); else `null`. Never text. |
| `file`, `size` | On a file added to the Vault (a 201) only: the file's id and its size in bytes. Never the name or the bytes. |
| `status` | The HTTP status the call got. |
| `address` | An IP address, or `null`. |
| `kind` | `read` or `write`; `null` for a note (a 429, or a 401 for a token that is the agent's but no longer good: written at most once a minute for each). |

A line never holds a request body, a message's text, an object's content or a token. A call with a method the route does not allow (a `DELETE` on a read route) is a line with that route's pattern and status 403. A refused post (403) is a line with the post route and status 403, so the log says it was refused. Lines are kept 30 days.

## Part 3. Who asked, for module authors

A request records its asker. A module's page that carries it out is told, through `host.actions.provide`, `{ from, by, byKey }`: `by` is the asker's name and `byKey` the asker's key (null for a guest or someone no longer here). See [Module SDK](api-module-sdk.md), "Carry out actions".

When the page saves what the request asks for, the SDK sends the asker with the data write, so the server's own records name the asker and not only the page's person:

**`PUT /api/modules/:id/data/:key`** may carry `for` (the asker's key) and `request` (the request's id) beside `value`. It is a **hint**. The server uses it only when all of these hold, and otherwise ignores it, saves the write as the carrier's own and refuses nothing:

- the caller is signed in (not a guest), and is the person whose page claimed that request, which is this module's, still claimed, not their own and not a view (`local`);
- it is within one minute of the request's first claim;
- the write lands in the request's own place;
- `for` is the request's asker;
- the write creates a key that is not there yet (never an overwrite);
- the claim has named fewer than 10 new objects.

`DELETE` on data and `POST /api/bus/actions/complete` never name an asker. `for` raises no right: the carrier's own rights decide the write. What it changes is the record: the activity list (`GET /api/modules/activity`, owners) gives `askerName`, `askerAgent`, `carrierName` and `byName` ("Claude (agent), carried out by Thomas's page"), and a Calendar copy made from the write fills `{by}` with the asker's name. A hint that is not honest leaves one line a minute for each person in the activity list.

## Part 4. The MCP endpoint

`/mcp` is a remote MCP server (Model Context Protocol) for the agent's token: a tool-using client such as Claude Code connects once and gets the routes of Part 1 as tools. It adds no power. Its only credential is the agent's token, read by the same gate, and each tool is a thin wrapper of one route on the gate's list. For the owner's steps see [Connecting Claude](../userguides/userguide-connecting-claude.md). The code is `server/mcp.js`; it is on only while `AGENT_TOKENS` is on (off, `/mcp` is an unknown path).

### Transport

- **Stateless Streamable HTTP, JSON-RPC 2.0.** `POST /mcp` takes one message with `Content-Type: application/json` and answers plain JSON, never an event stream. There is no session and no `Mcp-Session-Id`. A notification (a message with no `id`) or a client's response is answered 202 with no body.
- **`GET /mcp`** answers 405 `This server sends no stream. Send each message with POST.` with `Allow: POST`.
- **Versions.** `2025-11-25`, `2025-06-18` and `2025-03-26`. `initialize` answers the client's own version when it is one of these, else the newest. An `MCP-Protocol-Version` header, when sent, must be one of them.
- **Methods.** `initialize`, `ping`, `tools/list` and `tools/call`. Any other method answers 200 with error -32601. The server offers tools only (`listChanged: false`); no resources, prompts or streams.
- **Credentials.** `Authorization: Bearer agt_...`, as in Part 1, and nothing else. A person's session is 403 `This is for an agent's token only.`; no token is 401 with `WWW-Authenticate: Bearer`; a token that is not good is the gate's 401 (Part 1, "Sign-in").
- **Origin.** A request with an `Origin` that is not this server's own origin is refused (403), to stop a page of another site reaching a server on a private network. A client that is not a browser sends none.

### The tools

All arguments are strict: an argument the tool doesn't list is an error. `space` is a space id from `me`; `module` and `from` are module ids.

| Tool | Arguments | Wraps | Counts as |
|---|---|---|---|
| `me` | none | `GET /api/agent/me` | read |
| `read_context` | `space`, `module` | `GET /api/modules/:id/context?scope=space` | read |
| `read_today` | `tz?`, `since?` (an ISO time) | `GET /api/agent/today` | read |
| `read_data` | `space`, `module`, `key?`, `prefix?` | `GET /api/modules/:id/data/:key` with `key`, else `GET /api/modules/:id/data` | read |
| `read_weather` | `space`, `module?`, `from?`, `to?` (a day, `YYYY-MM-DD`, at most 10 characters) | `GET /api/modules/:id/weather?scope=space` with a `module`; `GET /api/spaces/:id/weather` without | read |
| `search_objects` | `space`, `from`, `q?`, `kind?`, `has?` (`place` or `amount`) | `GET /api/objects/search` | read |
| `object_links` | `ref`, `from`, `dir?` (`to`, the default, or `from`) | `GET /api/objects/links` | read |
| `object_kinds` | `from` | `GET /api/objects/kinds` | read |
| `object_format` | none | `GET /api/objects/format/schema` | read |
| `resolve_objects` | `refs` (1 to 50), `from` | `POST /api/objects/resolve` | read |
| `list_members` | `space` | `GET /api/spaces/:id/members` | read; needs `agentMembers` |
| `list_actions` | `space` | `GET /api/spaces/:id/actions` | read |
| `ask_for_change` | `space`, `action`, `input?` | `POST /api/spaces/:id/action` | write; done at once, or refused with the reason |
| `request_status` | `space`, `request` (a whole number) | `GET /api/spaces/:id/action/:requestId` | read |
| `ask_to_delete` | `space`, `object` (a pointer), `reason?` | `POST /api/spaces/:id/delete-asks` | write; needs **Ask to delete** (`agentDelete`) |
| `ask_status` | `id` | `GET /api/agent/asks/:id` | read |
| `read_chat` | `space`, `before?` | `GET /api/spaces/:id/chat` | read |
| `post_chat` | `space`, `text` | `POST /api/spaces/:id/chat` | write; needs **Send chat messages** in the Agent column |
| `read_comments` | `space`, `module`, `object?` | `GET /api/spaces/:id/comments` | read; needs `comment` |
| `reply_comment` | `space`, `module`, `thread`, `text`, `mentions?` | `POST /api/spaces/:id/comments/:threadId` | write; needs `comment` |
| `resolve_comment` | `space`, `module`, `thread`, `resolved` | `PATCH /api/spaces/:id/comments/:threadId` | write; needs `comment`; only a thread the agent started |
| `edit_comment` | `space`, `module`, `thread`, `comment`, `text`, `rev`, `mentions?` | `PATCH /api/spaces/:id/comments/:threadId/:commentId` | write; needs `comment`; only its own comment |
| `add_file` | `space`, `name`, exactly one of `text` (Markdown; the name ends `.md`) or `data` (base64), `visibility?`, `people?` (keys from `list_members`) | `POST /api/modules/vault/library` | write; needs **Add files to the Vault** (`agentFiles`) |

`read_weather` takes the module whose days they are and names none itself; without a `module` it reads the space's own place and day (the strip's chip): a module without days answers that it has no weather, and `{ configured: false }` means weather is off, not accepted or not chosen. Its errors are the route's own sentences. `read_today` is the agent's own Today: `{ day, since, next, needs, on, changed }` for its own spaces only, with no asks, notices or space rows, and it never reads or writes a visits mark. `since` makes `changed` count what others did after it; without it `changed` is empty. The route's contract is in [api-today](api-today.md), "`GET /api/agent/today`". The comment tools work only when `permissions` in `me` includes `comment`; a thread is started by a module's own action (`list_actions`, `ask_for_change`), and a reply is at most 2,000 characters, with a daily cap for agent comments in a space. `ask_to_delete` is annotated destructive, since a person may delete what it names. A set-up agent is shown only its own tools (`me`, `list_templates`, `list_icons`, `list_people`, `make_space`, `change_space`, `ask_owner` and `ask_status`).

`add_file` sends the bytes to the route above as a raw body with the type (`text/markdown` for `text`, else `application/octet-stream`), so every check is the route's. A tool call is written by the model, so base64 suits a small file (about 2 MB at most through `/mcp`); a larger one goes to the route directly with the token. An agent connected by sign-in (see [plan-mcp-oauth](../plans/plan-mcp-oauth.md)) has no token for a direct call, so it adds only what fits the tool. The tool's answer is the route's `file` and `pointer`.

`tools/list` gives each tool's `name`, `title`, `description`, `inputSchema` and `annotations` (`readOnlyHint` true for the reads). Each wrapped route answers as in Part 1, with the same narrowing and refusals.

### How a tool call runs

A `tools/call` is run as one request to the wrapped route, sent through the app's own stack in the same process with the agent's `Authorization` header (never a cookie) and the headers that say where it came from, so the gate, the narrowing to the agent's spaces, the limits and the log apply exactly as to a direct call. A wrapped route has 30 seconds.

### Results and errors

A tool's answer is `result.content[0].text`: the route's JSON on success. A route that refuses is `isError: true` with the route's own sentence; a 429 adds ` Try again in N seconds.`. A route's answer over 1 MB is a tool error: `That answer is too big to send. Ask for less: one key, a prefix or an older page.` Arguments that don't fit the schema are an `isError` result with one sentence (`space is needed.`, `key is not an argument of this tool.`).

| HTTP | Code | Message | When |
|---|---|---|---|
| 400 | -32700 | `That is not JSON.` | The body can't be read as JSON. |
| 400 | -32700 | `Send one JSON-RPC message as application/json.` | The content type is not JSON. |
| 400 | -32600 | `Send one message at a time.` | The body is an array (a batch). |
| 400 | -32600 | `That is not a JSON-RPC 2.0 message.` | Not an object with `jsonrpc: "2.0"`, or a message with neither method nor result. |
| 400 | -32600 | `id is a number, or text of at most 200 characters.` | The `id` is another type or too long. |
| 400 | -32600 | `This server speaks MCP 2025-11-25, 2025-06-18 or 2025-03-26.` | An unsupported `MCP-Protocol-Version`. |
| 413 | -32600 | `The message is over 64 KB.` | The body is too large. A `tools/call` of `add_file` may be up to 3 MB: past that, or any other message past 64 KB, answers `The message is over 3 MB.` or this one. |
| 403 | none (`{ "error" }`) | `This request came from another site, so it was refused.` | A foreign `Origin`. |
| 200 | -32601 | `There is no such method.` | An unknown method. |
| 200 | -32602 | `There is no tool named <name>.` | An unknown tool. |
| 200 | -32603 | `server error` | The wrapped route threw or did not answer in 30 seconds. |

### Limits and log

A tool call costs one read or one write, as its tool column says, counted and logged by the gate as the wrapped route (so a log line reads `/api/spaces/:id/chat`, not `/mcp`). The `tools/call` message itself is let on uncounted, so a call is never counted twice. Every other message on `/mcp` costs one read and is logged with route `/mcp`: `initialize`, `ping`, `tools/list`, a notification, an unknown tool, arguments that don't fit, bad JSON and `GET /mcp`. The limits are those of Part 1.

## Checked

The rules of who may do what to an agent, its name and the cap are checked by `tools/check-agent-owners.mjs`.

`tools/check-agent-tokens.mjs`, `tools/check-agent-asker.mjs`, `tools/check-agent-pages.mjs`, `tools/check-agent-chat.mjs` and `tools/check-agent-chat-page.mjs`, and for Part 4 `tools/check-mcp.mjs` (see [the architecture](../architecture/architecture-agent-access.md), "Checks"). The Chat section was written from `server/index.js`, `server/chat-history.js` and `server/agent-log.js` on `4fb7b467`, read as code; the Chat checks did not run in the container used (the server would not start there: a template names Font Awesome icons that the installed set lacks), so none of it is seen to pass here. The earlier parts were checked on `67998604` (`check-agent-tokens`, 33 passed; `check-agent-asker`, 12 passed); `check-agent-pages` did not run to the end then either. A real call from a cloud session through a proxy to a hosted server was not tried, and the plan says so too.

Part 4 was written from `server/mcp.js` and the header of `tools/check-mcp.mjs`, read as code. `check-mcp` was not run for this page. No real MCP client (Claude Code or an app) was connected to a server.

The server-carried actions, delete asks, `read_weather` and the new tools were written on `fa5ea4bd` from the code's own comments and the descriptions of the pull requests that built them (#1065 to #1116), read as code. They are covered by `tools/check-module-actions.mjs`, `tools/check-agent-delete-asks.mjs`, `tools/check-agent-review.mjs`, `tools/check-weather.mjs` and `tools/check-mcp.mjs`, which the builders reported passing; none was run for this page. Not verified by anyone: a real MCP client, a hosted server with two environments, limits under real concurrent load, and a real Docker container's sandbox.

The changes of step 11d (uploaded modules carried on the server, `may` and `why`, no wait route, `read_weather` taking a `module`) were written from `server/index.js`, `server/mcp.js` and the plan's progress notes, read as code. The tools that cover them (`tools/check-module-actions.mjs`, `tools/check-mcp.mjs`, `tools/check-agent-tokens.mjs`, `tools/check-weather.mjs`) were not run for this page.

The Vault file section and `add_file` were written from `server/index.js`, `server/agent-routes.js`, `server/agent-log.js`, `server/agent-records.js` and `server/mcp.js` on `0f1a78af`, read as code. `tools/check-agent-vault.mjs` is the check built for them (the row off, a picture landing with the agent as `by`, the caps, the log line, Undo, `add_file`, the 3 MB message); it was not run for this page. No real Claude was connected to add a file.
