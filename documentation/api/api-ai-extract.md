# Read bookings from text API

**Audience:** a developer calling `POST /api/spaces/:id/ai/extract`, or a module that reads pasted text through `host.ai.extract`.

The route reads bookings (flights, stays, trains and the like) out of pasted text, such as an email, and answers them in the objects format. It is one call to the environment's AI service with no tools and no history. Nothing of the text is kept: not in Chat's history, not in the call record (counts only), not in a log line. How AI is switched on, who may use it and what it may see are in [architecture-ai](../architecture/architecture-ai.md); the plan is [plan-assistant-reboot](../plans/plan-assistant-reboot.md).

Read from `server/index.js`; not called live for this page.

## The request

**`POST /api/spaces/:id/ai/extract`**, JSON up to 256 KB. A signed-in person, never the access key.

| Field | Meaning |
|---|---|
| `text` | The pasted text. Required. It is cleaned and secrets are taken out before it is counted, and may be at most 30,000 characters after that. |
| `trip` | Optional `{ name, first, last, timeZone, currency }`: what the caller is reading for. `first` and `last` are days as `YYYY-MM-DD` (`last` not before `first`), `timeZone` a zone the server knows, `currency` a three-letter code. `name` defaults to the space's name. |
| `tz` | The asker's time zone, to work out today. |
| `kinds` | Optional list of kinds to read, narrowing the kinds the environment's modules can keep. |
| `from` | Optional: the module asking (`host.ai.extract`). It must be placed and readable in this space and have the approved `ai` hook. Its gate is then the module's own write access, else Chat's. |

## The answer

200 `{ objects, notes, unread, dropped, cut, tokens, prompt }`:

- `objects` are the bookings, in the objects format.
- `notes` is one list of sentences for each object: what its row says.
- `unread` is the sentences for what could not be read, the model's and the server's.
- `dropped` is how many objects were left out as not valid.
- `cut`, `tokens` and `prompt` say what was sent and used.

## Errors

| Status | When |
|---|---|
| 400 | `text` is not text or is empty (`Paste the text to read.`); `trip`, `kinds` or a day, zone or currency is wrong, with its sentence; no module here can keep bookings. |
| 401 | `Sign in first.` |
| 403 | The module did not ask for, or has not had approved, the `ai` hook; or AI is off or not allowed for this person here (the policy's sentence). |
| 404 or the space's own refusal | No such space, or one the person may not enter. |
| 413 | The text is over 30,000 characters. |
| 422 | The text holds no booking: `There is no booking in this text.` The body also carries `unread`, `tokens` and `prompt`. |
| 429 | The person has used their turns, or the environment its AI calls for the month (`Retry-After` when the wait is known). |
| Other | The AI service failed: the error carries its own status and sentence. The person's turn is given back when the call failed before it was paid for. |
