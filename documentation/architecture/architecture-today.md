# Today

**Audience:** a developer changing how Today is worked out, how Brief me asks the AI, or what an agent may read of it.

Today is the top of Home, and the one read behind each space's card and overview there. The contract, field by field, is in [api-today](../api/api-today.md); what a person sees is in [Spaces](../userguides/userguide-spaces.md), "Today". The plan is [plan-today](../plans/plan-today.md). This page is the shape and the reasons.

## One answer, worked out once

`server/today.js` holds `todayOf(user, tz, now, options)`. It reads the objects the person may see, runs the rules in `server/today-rules.js` and returns one answer. Three routes use it, so they cannot disagree:

- `GET /api/today` draws the page. It adds `brief`, whether Brief me is offered.
- `POST /api/today/brief` says the same answer in a paragraph.
- `GET /api/agent/today` gives an agent its own, narrower answer (`agent: true`).

`week` and each space row's `doors` come out of the same pass as `needs` and `on` (`gather` in `server/today.js` fills `weekPool` and the per-space module list as it reads each module's rows), so they follow the same spaces, roles and permissions and a second read is never made for them. They are for the person's own answer only: an agent's has neither. The read carries no space-level buckets; they were added and then removed (#1799, #1806).

The reading of the objects is the shared walk (`server/today-walk.js`), which Search and a project's Dashboard use too; how a module's kind joins it by its manifest, how the rows are kept and how each person's scope is applied are in [architecture-walk](architecture-walk.md).

`todayOf` writes nothing. The visits marks are written only by `POST /api/today/seen`.

## Brief me

The route turns the answer into row-level facts (`briefFacts`), sends them to the environment's AI service and returns the paragraph. It adds no AI machinery of its own.

- **Facts, not words.** Only what a row already carries: titles, space and module names, when in words, and counts. A chat message, an object's body or a person's name is never sent, so a brief cannot say more than Today does. A row is sent only when the AI may see it in that space: the space's AI switch, the person's **Use AI** there and the owner's **What AI may see** for the module (`brief.sees` in `server/index.js`). Text is redacted with the same list as every other AI call ([architecture-ai](architecture-ai.md), "What is sent").
- **One policy.** The AI purpose `today` goes through `check` in `server/ai-policy.js`, with no space and no door of its own: the role's **Use AI** is the door. The rate limit, the month's allowance, the host's calls cap and the call record are the ones every AI route uses. A failure that did no billed work gives its turn back.
- **One brief every 30 seconds** for a person, kept in memory by environment and person (`briefWait`).
- **The prompt** is `brief@1` in `server/prompts/brief.js`: no tools, no history, plain text out, read back by `readBrief` in `server/prompts/parse.js` (Markdown taken out, one paragraph, at most 700 characters). Its inputs are checked in `server/prompts/inputs.js` (at most 15 rows a list). Golden files are in `tools/golden/prompts/brief@1/`.
- **The button is honest.** `brief` is `true` only when `check` says yes now, so no environment without an AI service sees the button. The page (`public/today.js`) never waits on a brief to draw Today.

## An agent's Today

`GET /api/agent/today` is on the agent gate's list (`server/agent-routes.js`) as a read that needs the module, and the MCP tool `read_today` wraps it ([architecture-agent-access](architecture-agent-access.md), "The MCP door"). It runs `todayOf` with `agent: true`, which:

- reads only the agent's own spaces (`gather` takes the set of space ids), never the Lobby or a closed space, and only the modules its Agent column may read;
- leaves out ask rows, notices and space rows;
- counts `changed` from an optional `since` that the agent sends, since an agent has no visits marks; and never reads or writes a mark.

It counts as one read, and the owner's log says "Read its Today" (`public/agent-page.js`).

## Checked

`tools/check-today.mjs` (the rules, the routes, Brief me and `read_today` on throwaway servers), `tools/check-today-page.mjs` (the page), `tools/check-prompts.mjs` (`brief@1` and its golden files), `tools/check-agent-tokens.mjs` and `tools/check-mcp.mjs` (the gate's list and the tool). This page was written from the diff of #1792 (`efd8a309`), and the week and doors paragraph from `server/today.js` on `16ebe1eb`, read as code. None of the checks was run for it, and no brief was made by a real AI service.
