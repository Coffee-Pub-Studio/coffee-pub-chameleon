# Study Guide Plan

**Audience:** Thomas, who decides it and has one question left at the end. Then the Study Guide module agent, whose contract this is, and the project manager, who owns the core pieces.

**Status:** decided by Thomas, 2026-12-28 (decisions 3 to 6 chosen from the offered options and relayed by the project manager); nothing built; the size limits changed 2026-12-29 and that change is a try build tracked as #2114. One question is open, and it does not block the first try. Thomas, 2026-12-28: "Given my daughter's struggling, I am fast tracking a new module we will use in the learning template... 'Study Guide'... it will generate flash cards, practice tests and other things to help a kid learn content." And: "We can do a short plan, but the idea will likely be an external agent with access to the space and content with an option for internal." Whatever in "The contract" is not one of the decisions is the planner's lean.

**Related plans:** [plan-agent-access](plan-agent-access.md), [plan-agent-owners](plan-agent-owners.md), [plan-ai-integration](plan-ai-integration.md), [plan-module-agents](plan-module-agents.md).

## Decisions

1. **A new module, Study Guide, used in the learning template.** Reason: his daughter needs it now.
2. **An external agent is the likely way the study material gets made; an internal way is an option.** Reason: the agent can already reach the space and its content.
3. **Approval is a switch for each space, starting on approve-first** (Thomas, 2026-12-28). Reason: a wrong answer is caught before a child learns it, and a space that wants speed can turn it off. See "The approval switch".
4. **Everyone in the space sees the results, for the first try** (Thomas, 2026-12-28). Reason: nothing in core to build, and a parent can help. Whatever the agent can read in the space, scores included, goes to the AI company behind it. Private results stay a later core step.
5. **The learning template is Education only,** `templates/learning.json` (Thomas, 2026-12-28). School and Mentoring do not get the module.
6. **The module agent writes the new `module.json`, this once, following this plan** (Thomas, 2026-12-28). Reason: one builder and one pull request. This is a recorded exception to its fence; "How the module agent starts" says what it covers.
7. **A deck holds up to 250 cards and a practice test up to 250 questions** (Thomas, 2026-12-29, issue #2114): "my daughter has had tests with far more than 100 questions... the drivers test is over 100." Reason: real tests are longer than the first limits (80 cards, 30 questions). The sizes of one AI call and the field lengths stay as they are.

## What exists today

Read as code and documentation, except where it says a tool ran.

- **An agent can do its half already.** Over MCP it reads a space's Documents, To-do, Goals and Research (`read_data`, `search_objects`), sees what a module offers (`list_actions`) and asks for it (`ask_for_change`). A bundled module's action runs on the server at once.
- **Nothing in core holds a generated object for approval.** An agent's add is live at once, with an Undo. Only a delete waits for a person. So approve-first is the module's job.
- **An agent cannot read a Vault file's contents.** A worksheet as a PDF or a photo has to be given to Claude directly, or its text put in Documents.
- **Data has two levels of privacy.** Space data is readable by everyone who can read the module there, agents included. Personal data (`scope: "person"`) is readable by that person only: no owner, no agent. There is nothing between.
- **The internal AI is not ready for this.** `host.ai.extract` reads bookings only. `host.ai.ask` takes a 1,000-character question and has no task for tests. It is not given a Document's full text, because Documents names no `summary.text`.
- **Education** (`templates/learning.json`) already has the Learning Plan (Goals), Exercises (To-do) and a learning journal to study from.

## The contract

### The objects

Id `studyguide`, shown as **Study Guide**, scope `space`. The guards make the server enforce the limits below.

| Object | Stored key | Holds |
|---|---|---|
| Deck | `deck:{id}` | title, up to 250 `pairs` (`id`, `front` up to 200 characters, `back` up to 400), `source` (a pointer to what it was made from), `draft`, `approvedBy`, who made it |
| Practice test | `test:{id}` | title, up to 250 `questions` (`id`, `ask` up to 300, 2 to 5 `choices` up to 150, `right`, `why` up to 300), `source`, `draft`, `approvedBy`, who made it |
| Progress | `progress:{deck}:{person}` | for each pair: known or not, and when |
| Attempt | `attempt:{test}:{person}:{n}` | answers, score, when |

- Only the learner can write their own progress and attempts. Deleting a deck or test deletes them too. A test's questions cannot change once someone has taken it.
- **The word "card".** `CLAUDE.md` keeps "card" out of code and out of words for an object. Here a flash card is the real thing's name, so a person reads **flash card**, through the module's `labels`, and the code says `pairs`. `check-names` refuses the word even in `labels` (seen by running it), so it needs one narrow entry in `tools/check-names-allow.json`.

### What a person does

- **Decks:** tap to flip, then **Knew it** or **Still learning**. Cards still being learned come round first, and again until known. Timed repetition waits.
- **Tests:** one question at a time, then the score, each wrong answer with its why, and **Try again**.
- **Phone:** one card or question fills the screen, with large buttons at the bottom. **Desktop:** the list beside the open deck or test, with the space bar and arrow keys.
- **By hand:** a deck or test can be written and changed in a plain form, so the module works with no AI.
- The answers are in the space's data, so someone determined could look them up. This is practice, not an exam.

### Permissions

| Permission | Lets a person | On by default for |
|---|---|---|
| `view` | see decks and tests | moderators, members |
| `study` | flip cards and take tests | moderators, members |
| `create` | make decks and tests | moderators, members |
| `approve` | approve, change or delete what others made | moderators |

Owners have all four. Guests have none.

### What the external agent does

- **Actions:** `createDeck` and `createTest` (each takes a title, the content as JSON text and an optional `source`), then `addPairs` and `addQuestions` for more. All are `effect: "write"` and carried by the server.
- **Limits:** one call's text is cut at 8,000 characters. JSON cut short does not parse, so the action refuses it with a sentence instead of saving half. `list_actions` tells the agent to send about 20 short cards, or five questions, a call. Core allows an agent 20 writes a minute and 300 a day.

### The approval switch

- **What it is:** a yes-or-no setting in the module's own manifest, `approveFirst`, scope `space`, on by default, shown as **Approve what an agent makes first**. Core already draws, stores and guards such a setting, and gives it to the server's action; the behaviour is built in the module.
- **Where and who:** in the space's Set up, with Study Guide's other settings. An owner or that space's moderators change it. An agent and a member cannot.
- **On (the start):** an agent's deck or test is saved as a draft. A person with `approve` sees **Waiting for you**, reads it, fixes it, and presses **Approve** or **Delete**. A draft is hidden from the learner by the page, not by the server.
- **Off:** an agent's deck or test is live at once. It shows in the agent's **What it changed** list, where an owner or a moderator can press **Undo** for 7 days.
- **Turning it off** publishes nothing that is already waiting; each draft still needs a person. **Turning it on** hides nothing already live.
- **Either way,** the agent has no action to approve, to change the switch, or to change what a person approved. It may add to its own draft, or, with the switch off, to its own live deck or test.

### Privacy

- Progress and scores are a child's learning record. The module sends nothing outside the server.
- **What the agent reads goes to the AI company behind it.** Study Guide's data is part of that, scores included, wherever the agent may read the module.
- No score goes to Chat, Today or a notification.
- Everyone in the space sees every learner's results (decision 4), and the page says so beside them.
- For the first try, use a space holding only the family and the parent's own agent. The parent has to be an owner or that space's moderator to approve.

### The internal option

Later, and only for people with `approve`. It needs two core pieces: a study task in `host.ai` that answers checked cards and questions, and a Document's text readable by the internal AI. The module then declares the `ai` hook as `"optional"`, which an owner approves, and shows **Make with AI** only when AI is on. Its results follow the approval switch too.

## Reuse check

Kinds: 1 use what core has, 2 extend core once, 3 build in the module.

| Piece | Core has | Kind |
|---|---|---|
| Agent reading and writing | MCP, the gate, limits, log, `actions.server` | 1 |
| Storage and who may write | module data, `guards` | 1 |
| Links to a Document, task or goal | `refs`, `host.objects` | 1 |
| Study sessions, exercises | Calendar's `createEvent`, To-do's `createTask` | 1, later |
| Forms, menus, toolbar, view switch | the SDK's shared pieces | 1 |
| Flip, test and score | Polls has votes, not right answers | 3 |
| The approval switch | module settings for each space, and Undo of an agent's change | 1 |
| Drafts waiting for approval | only delete asks | 3 now; 2 if a second module wants it |
| Results for the learner and a parent only | space or person, nothing between | 2, later |
| Internal generation | `host.ai.ask`, bookings-only `extract` | 2, later |

## Left to build, in order

1. **The first try (try build).** Decks and tests, both screens, the by-hand form, the four agent actions, and approval with its switch. Its checks go in `modules/studyguide/test/`: the library's rules, the limits, cut JSON refused, an agent's work a draft with the switch on and live with it off, and a waiting draft still waiting after the switch goes off. *Module agent.*
2. **The core pieces for step 1,** in the same pull request so `main` stays green. *Project manager.*
   - `studyguide` in the `modules` and `tabs` of `templates/learning.json` only, with the template's version raised.
   - The `check-names` allow-list entry.
   - The checks that list every module: `check-template-seed`, `check-layouts`, `check-layout-tabs`, `check-pinned-workspaces` and `tools/golden/catalog.json`.
3. **After his daughter has used it:** timed repetition, typed answers, study sessions in Calendar, other study aids (a summary sheet, matching).
4. **Before anyone outside a family uses it:** results only the learner and people with `approve` can read (core).
5. **The internal option** (core, then module), when the open question is answered.

Step 1 is a module-lane change once the module exists. Its manifest and step 2 are core, so the project manager merges the first pull request.

### How the module agent starts

Thomas starts it with `/module studyguide`. Its usual rules assume the module exists and keep it out of most of `module.json`. Decision 6 is the exception:

- **Covers:** creating `modules/studyguide/`, with every key of `modules/studyguide/module.json` as this plan sets them, `src/` and `test/`, and the module's new entry in `tools/module-versions.json`.
- **Does not cover:** step 2's files (`templates/learning.json`, `tools/check-names-allow.json` and the listed checks), which stay the project manager's, or anything in `server/` or `public/`. A manifest key this plan does not name is a question for Thomas.
- **Ends** when the first pull request merges. After that the usual fence in `.claude/agents/module-agent.md` applies.

It reads, in order: `CLAUDE.md`, `.claude/agents/module-agent.md`, this plan, [api-writing-modules](../api/api-writing-modules.md), [api-modules](../api/api-modules.md) ("Data guards" and "Actions the server carries"), [api-module-sdk](../api/api-module-sdk.md), [api-agents](../api/api-agents.md), then `modules/polls/`, the closest in shape.

## Verify

- **Done for this plan:** a throwaway manifest close to this one passed `tools/validate-module.mjs`.
- **By a tool, in step 1:** `npm run check:module -- studyguide`, then the checks named in step 2, one at a time.
- **By hand, in step 1:** both screens at 390 and 1280 wide, light and dark, on a throwaway server.
- **Only Thomas can check:** a real Claude connection reading his space and drafting a deck, and his daughter using it on her phone. No call is involved, so LiveKit does not matter.

## Open question

It does not block the first try.

1. **When does the internal option come?**
   - A. After the first try (recommended). The external agent covers it, and two core pieces are needed.
   - B. Flash cards only, soon, through today's `host.ai.ask`. No core work, but no tests, and it cannot read a whole Document. Untried.
   - C. Not at all, unless someone without an agent asks.
