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

## Next: views, card styles and tags (decided in part, 2026-12-29)

**Status:** decided by Thomas on 2026-12-29 and 2026-12-30. Decisions 8 to 11 on shuffle, continue and the deck page were added on the 29th. On the 30th he picked the look (Page, with the Bold card back), asked for right or wrong after each answer, and settled where a run is kept and who edits `module.json` (decisions 12 to 14), and later that day corrected what Start over does on a shuffled deck (decision 15). Three smaller questions are still open (see the end), and none blocks step 2. Nothing here is built. Thomas asked for five things on 2026-12-29, after trying the module:

| Ask | Issue | His words |
|---|---|---|
| Card styles | #2116 | "We also need different card styles at some point." |
| Views | #2117 | "We need a 'dedicated' views for the study guide module... more like documents. I do not like the additional left nav that has been added." |
| Tags | #2118 | "Cards need to support tags for organizing and filtering." |
| Leaving and coming back | #2119 | "There needs to be a way to exit, continue later, start over." |
| A nicer look | #2120 | "We need some nicer design options too." |

What this section says about today was read in the code of Study Guide 0.1.0; nothing was run. In the reuse checks, kinds 1, 2 and 3 mean what they do in "Reuse check" above. A "lean" is still the planner's; a numbered decision below is Thomas's.

### Decisions of 2026-12-29

1. **The module's own left column of decks and tests goes entirely.** One full view at a time, as Documents does. (Answers the old question on the column.)
2. **The options page draws all three looks** (Index card, Page and Bold) for a card, a deck, a test and the result.
3. **Start over.** In a deck it clears the person's own known marks, so every card comes round again. In a test it clears only the unfinished run; finished scores stay.
4. **Tags go on decks and tests, not on cards.** A deck's or test's tags sit on the parent of its cards or questions. Thomas: "tagging every card would not add much value unless we want to do dynamic decks, and we aren't there yet." This replaces the planner's lean of cards and decks. Dynamic decks (a deck built at run time from the cards that share a tag) are a later idea and are not planned here. With tags on the parent only, each deck or test holds one small list, so the earlier 27 KB size concern no longer applies.
5. **"Card styles" means both** the kinds of card and the looks of a card. The first new kinds are **picture** and **multiple choice**. Type the answer and fill in the blank come later.
6. **Whoever may change a deck or test may tag it.**
7. **An agent may add or remove tags on a deck or test a person has already approved.** Tags only, never the words, with **Undo** for 7 days.
8. **A deck can be shuffled like a deck of cards** (#2127). A shuffled order is kept when the person continues later. Only **Shuffle**, or **Shuffle again**, makes a new order; **Start over** does not (decision 15). The order is the person's own and never changes the deck.
9. **Tests shuffle too.** The questions and the order of the choices each run.
10. **Continue puts the person at the card they stopped on,** with how far through they are, plus **Continue** and **Start over** (#2119). This applies to decks as well as tests, so the saved place in a deck (a per-person record: the shuffled order and the position) sits beside the known marks and the test run.
11. **A deck opens as a full page** with **Start**, **Continue**, **Shuffle** and **Start over** at the top, not straight into the first card. This closes the old question on how a deck opens.

### Decisions of 2026-12-30

12. **The look is Page** (option B on `public/design-system/options-study-guide.html`, merged in pull request 2129), **with the card back from option C (Bold).** The answer side is a tinted filled card with a small **Answer** label and the answer in large bold type. The front of the card stays as Page draws it. **A test says right or wrong straight after each answer**; today it says so only at the end. The chosen look is built into the Design System pages (`public/design-system/` and `documentation/designsystem/`) in the views build, in the same pull request, as `CLAUDE.md` requires. This answers #2120.
13. **A test in progress is kept in the space** (`run:{test}:{person}`), so it continues on any device. The catch: an unfinished run stops that test's questions being edited until the person finishes or starts over. This closes open question 1.
14. **The Study Guide module agent may edit the module's `module.json` for the views, tags and card styles steps,** so it builds them end to end. This extends decision 6 of the first plan to those steps, for this module only. This closes open question 2.
15. **On a shuffled deck, Start over clears the known marks and the shuffle,** so the deck is back in its written order; only **Shuffle** (or **Shuffle again**) makes a new order. Thomas, 2026-12-30: "Back to the written order." The reason: a shuffled deck would otherwise have no way back to the written order. This corrects decision 8, which said Start over makes a new order. Step 2 (pull request 2135) builds it.
16. **A multiple-choice card's choices shuffle inside a deck, each time** (Thomas, 2026-12-30), the same as in a test (decision 9). Reason: the same as for tests; a child should not learn the answer by its place. This closes the old open question on it.
17. **A card's style is set per card, not per deck** (Thomas, 2026-12-30). A deck can mix plain, picture and multiple-choice cards. A card with no style is the plain two-sided card, so nothing needs migrating. This closes the old open question on it.

### How the five fit together

- **Views come first in the thinking.** They decide where the tag filter, **Continue** and **Start over** sit.
- **Tags and card styles are now separate.** Tags sit on the deck or test; styles sit on the card.
- **The look is chosen from drawings that show all of it,** so the drawings come before the build.

### Views (#2117)

**The problem.** The module draws its own column of decks and tests, 200 to 260 pixels wide, at the left of its window (`<nav id="list">` in `studyguide.html`, `.split` in `studyguide.css`). It stands beside the app's own left column, so there are two. This is the "additional left nav": it is the only navigation the module adds. The first contract asked for it ("Desktop: the list beside the open deck or test"), and that line is replaced (decision 1).

**How Documents does it.** The list fills the window. Opening a document replaces the list. The title bar then has a **Back** arrow and the document's name, which is a menu of the others. There is no column.

**What is built (decision 1).** Three full views, one at a time:

1. **All:** decks and tests across the full width, with **Waiting for you** first. The toolbar has a **Decks | Tests** switch, search and **Filters**.
2. **The deck or test, as a page.** A deck reads like a document: title, what it was made from, then every card with its front and back. A test's page shows its length, your last scores and the buttons. It shows the questions and answers only to people who may change the test, so a learner does not see them first. Tags show on the page of a deck or test.
3. **Studying:** one card or question fills the window, as today.

*Cost:* module work only. *Rules out:* seeing the list and a deck side by side.

**Reuse check**

| Piece | Core has | Kind |
|---|---|---|
| Back, and the name as a menu | `host.header.set`, with its `select` | 1 |
| Decks and Tests switch | `host.ui.viewSwitch` | 1 |
| Search and Filters | `host.toolbar.set` (`search`, `chips`) | 1 |
| List rows | the shared row, `.sdk-row` | 1 |
| The deck's page and the study view | nothing | 3 |

### Exit, continue and start over (#2119)

**The problem.** What is kept today differs:

- **A deck** saves each answer as it is given, in `progress:{deck}:{person}`: known or not, and when. Leaving loses almost nothing, but nothing on the page says so.
- **A test** saves nothing until **Finish**. `attempt:{test}:{person}:{n}` is written once, with the answers, score and total. Leaving at question 90 of 120 loses all 90 answers.
- There is no **Exit** and no **Start over**. **Try again** and **Go through them all again** show only at the end.

**Where a test in progress is kept (open, question 1 below)**

- **A. A new record in the space, `run:{test}:{person}` (lean),** with the answers so far and the place reached. It is saved after each answer and removed on **Finish**, when the attempt is written. It works from another device, and only that person can write it. Core's guard already stops a test's questions changing once anything belongs to it, so the test would not change under someone halfway through. The catch: a test started and never finished holds its questions too, until that person finishes or starts over.
- **B. In that person's private data.** Nobody else could read it. The questions would not be held, so an edit could break the run.
- **C. In the browser only.** Nothing new is stored, but it is lost on another device.

**Where a deck's place is kept (decisions 8 and 10).** A deck's place is a per-person record: the card order (shuffled or as written) and the position reached. Proposal: it joins the existing per-person record, `progress:{deck}:{person}`, as two new fields, `order` (a list of card ids, absent when not shuffled) and `position` (a number). That record is already written by that person only, saved after each answer, and read when the deck opens, so it needs no new guard. The size is small: a 250-card order is 250 ids, a few kilobytes at most, which is far under what a record may hold. A test's run, `run:{test}:{person}` (open, question 1), carries the same two fields for its questions, plus the order of the choices in each question. A shuffled order is stored only for the person who made it, so it never changes the deck or anyone else's view. **Shuffle again** replaces `order`; **Start over** clears the marks and removes `order`, so the deck runs as written again (decisions 3 and 15).

**What a person sees**

| | Deck | Test |
|---|---|---|
| In the list | "82 of 120 known" and a bar | "Question 43 of 120" and a bar |
| **Continue** | the card they stopped on, in the kept order (decision 10) | the question they stopped on, in the kept order |
| **Shuffle** | a new random order of the cards, kept (decision 8) | none as a button: each run shuffles the questions and the choices (decision 9) |
| **Start over** clears (decision 3) | your own known marks for this deck and any shuffle, so the cards run as written | the unfinished run only; finished scores stay |

- **Exit** is the title bar's **Back** arrow while studying. It asks nothing, because everything is saved. It goes to the deck's or test's page.
- **Start**, **Continue**, **Shuffle** and **Start over** sit at the top of that page (decision 11). Before anything is started there is **Start** and **Shuffle**; **Continue** and **Start over** show once there is a place to return to. The page shows how far through the person is.
- **Start over** asks first and says what it clears. It never touches anyone else's results.
- An unfinished run shows only to its own person on the page. If it is kept in the space (A), it is still space data, so an agent that reads the module can read it, as it can the scores (decision 4 of the first plan).

**Reuse check**

| Piece | Core has | Kind |
|---|---|---|
| Storage, and only you write your own | module data, `guards` with `{person}` and `parent` | 1 |
| Exit | the title bar's Back, `host.header.set` | 1 |
| How far through | `host.ui.progress` | 1 |
| The question before Start over | `host.ui.confirm` | 1 |
| Working out the next card or question | nothing; `sgQueue` in the module does it for decks | 3 |
| Shuffling, and keeping the order and position | nothing; no other module shuffles | 3 |
| Storing the order and position | the existing per-person progress record, with two fields | 1 |

### Shuffle (#2127)

Decisions 8, 9 and 10 set what it does; this is how it reads.

- **Deck:** **Shuffle** on the deck's page makes a random order of its cards and starts at the first. **Continue** later keeps that order and returns to the card the person stopped on. **Shuffle again** makes a new order; **Start over** clears the shuffle and the marks, so the cards run as written. Without a shuffle the cards run as written.
- **Test:** each run shuffles the questions and, within each, the order of the choices. The run keeps both, so **Continue** returns to the same question with the choices where they were. A new run, after **Finish** or **Start over**, shuffles again.
- **Never changes the deck:** the order is the person's own. The deck's or test's words and order stay as written, and nobody else sees it.
- **Choices in a deck:** a multiple-choice card's choices shuffle each time it is shown, as in a test (decision 16).
- **Not decided:** nothing here concerns tags or an agent.

**Later.** #2125 (retest only what I missed) has its own section now, "Next: retest only what you missed". #2126 (spaced repetition) is filed as an issue; nothing is decided or proposed for it.

### Tags (#2118)

**The problem.** There are many decks and tests, and nothing groups them or finds the ones about, say, road signs.

**What core has.** Each space has one shared list of tags, with a picker, chips and a filter (`host.tags`). Documents uses it. Study Guide does not ask for it yet (`"tags": true` in `module.json`).

**What carries tags (decision 4).** Decks and tests only. Tags sit on the deck or test, not on its cards or questions. Cards and questions are not tagged. Dynamic decks, which would need tags on cards, are a later idea.

**Who may tag (decision 6).** Whoever may change the deck or test.

**What an agent has.** `list_tags`, `add_tag`, `change_tag` and `delete_tag` work on the space's list only, and the last three need the agent's tag permission. None of them puts a tag on an object. In Documents that is the module's own action, `setTags`. Study Guide needs its own:

- `createDeck` (and the action that makes a test) takes an optional `tags`, by name.
- A new action puts tags on a deck or test already there, or takes them off. An agent may do this on a deck or test a person already approved: tags only, never the words, with **Undo** for 7 days (decision 7).
- A name that is not a tag in the space is refused with a sentence that lists the ones there are, as Documents does.

**Where the filter lives (lean).** In the toolbar's **Filters** menu, as in Documents. In the list it picks decks or tests. Studying one tag across every deck is not planned (it is the dynamic-deck idea).

**How it is stored.** Each deck and each test gains `tags`, a list of up to 8 tag ids, which is core's rule. A renamed tag then changes everywhere, and a deleted one is not shown. It is one small list per deck or test, so it adds nothing to the size one deck may be (#2114).

**Reuse check**

| Piece | Core has | Kind |
|---|---|---|
| The list, picker, chips, filter choices | `host.tags`, the toolbar's Filters | 1 |
| Making and renaming tags by agent | the four tag tools | 1 |
| Counting, matching and dropping deleted tags | only Documents' own copy (`documents-lib-i-tags.js`) | 2: move it to `host.tags`; Documents uses it too |
| Turning tag names into ids in an agent's action | only Documents' own copy (`setTags`) | 2: give it to every module's action; Documents uses it too |
| Tags on a deck or test | nothing | 3 |

### Card styles (#2116)

**What it means (decision 5).** Both the kinds of card and the looks of a card. Kinds are here; looks are in "A nicer look".

**The kinds**

| Style | What a person does | What it adds to the card | When |
|---|---|---|---|
| Two sides (today) | flips it | nothing | now |
| Picture | sees a picture, such as a road sign, then flips | a pointer to a picture in the Vault | first |
| Multiple choice | picks one answer from the choices | the choices and which one is right | first |
| Type the answer | types, then sees if it matches | nothing but the style | later |
| Fill in the blank | reads a sentence with a gap, then flips | nothing but the style; the gap is `___` in the front | later |

**Three choices.** The real driver's test has three choices for each question. The DMV's pages say: "one correct answer and the other two answer choices will be either obviously wrong..." So multiple-choice cards, and the tests, should support 3 choices. The module accepts 2 to 5 today, which already covers it; the plan only requires that 3 works and is what an agent is told to write for a driver's test.

**A style on each card (decision 17).** The style is set per card, so one deck can mix a picture of a sign with a plain question and a multiple-choice card. A multiple-choice card's choices shuffle each time it is shown, in a deck as in a test (decision 16).

**How it is stored.** A card gains an optional `style`, and a picture card also a `picture`; a multiple-choice card gains its choices. A card without a `style` is the plain two-sided card (decision 17), so the decks there now need no migration. Progress is kept by the card's id, so it is untouched. The server's guard checks only that each card is an object with its own id; the module's library checks the rest. An agent sends `style` in the same JSON, and a style it does not know is refused. An agent can point only to a picture already in the Vault, or one it is allowed to add there.

**Reuse check**

| Piece | Core has | Kind |
|---|---|---|
| Choosing a picture | `host.files.pick`, `host.files.take` | 1 |
| Choosing a style in the form | the shared choice rows | 1 |
| Drawing each style | nothing | 3 |
| Multiple choice | the module already draws a test question with choices; check whether the card can reuse it | 3 |

### A nicer look (#2120)

**The problem.** The module looks plain: a bordered box for a card, and stacked buttons.

**What is built (decision 2).** One page of drawings for Thomas to choose from, `public/design-system/options-study-guide.html`, made as `options-chat-layout.html` was. It is not the design system until he picks.

- **What each option draws:** the list; a deck's page; a card, front and back, in each style; a test question; the page with **Start**, **Continue**, **Shuffle** and **Start over**, shown before and after a place is kept, with how far through; and the result. Tags show wherever they would sit, on the deck and the test.
- **How:** phone and desktop widths, light and dark, theme tokens only, with the shared buttons, chips, bars and rows as they are. Today's look stands beside them to compare.
- **Looks drawn, all three, for a card, a deck, a test and the result:**
  - **A. Index card:** a paper card with depth that turns over. Warm, and closest to the real thing.
  - **B. Page:** a deck and a test read as a sheet, as in Documents; the card is a calm, large panel. It fits "more like documents" best.
  - **C. Bold:** large words on a panel in the module's colour, with a strong result. The most fun for a child.

**After he picks.** The pull request that builds the look also adds it to the Design System pages in `public/design-system/` and to `documentation/designsystem/design-theme.md`. The options page stays as the record. Anything another module could use goes into the shared stylesheet once. The flash card itself stays the module's own, and the Design System page reads its styles from the module at run time.

**Reuse check**

| Piece | Core has | Kind |
|---|---|---|
| Buttons, chips, bars, rows, colours | the shared pieces and the theme tokens | 1 |
| The options page | the way the Chat options page was made | 1 |
| The sheet a deck reads on | Documents draws its own | 2 if look B is picked: one shared sheet; else not needed |
| The flash card and the result | nothing | 3 |

### Steps

1. **The options page** (#2120): all three looks (decision 2). No product code changes. *Experience-design.* Thomas picks.
2. **Views, exit, continue, start over and shuffle** (#2117, #2119, #2127), in the Page look with the Bold card back (decision 12), with the deck's full page (decision 11), the saved place and order (decisions 8 to 10), right or wrong after each answer, and the look's entry in the Design System pages and `documentation/designsystem/` in the same pull request. The column goes (decision 1). The `run:{test}:{person}` record (decision 13) is a new rule in the manifest's `guards`, and a rule that stops a test's questions being edited while a run is unfinished. The same build fixes the two Study Guide check-buttons offenders, `.answers .btn` in `studyguide.css` and the `.sdk-more` button at `studyguide.js:148` (#2130). *Module agent, who edits `module.json` (decision 14); the project manager adds the shared sheet for the Page look if the reuse check calls for it.*
3. **Tags in core** (#2118): the two shared pieces, with Documents moved onto them. *Server-development and experience-design.*
4. **Tags in Study Guide** (#2118): on decks and tests, the filter, then the agent's action with Undo. *Module agent.*
5. **Card styles** (#2116): picture first, then multiple choice. Type the answer and fill in the blank come later. Per card (decision 17), and a multiple-choice card's choices shuffle in a deck (decision 16). *Module agent.*

Steps 4 and 5 are for the Study Guide module agent (Thomas decided builds move to it after the views step, 2026-12-30). Step 3 is core, so it stays with the project manager's server-development and experience-design builders; a module agent may not change core.

Steps 2, 4 and 5 change `module.json` (`guards`, `tags`, `actions`), which the module agent's fence normally keeps it out of. Decision 14 lets the Study Guide module agent make those edits for these steps, for this module only. Step 3 is core and stays with the others.

**Verify.** By a tool, in the module's own tests: a run saved in the space, continued and started over; an unfinished run refusing edits to its test's questions until it is finished or started over; right or wrong shown after each answer; finished scores kept; a deck's marks cleared by Start over; a shuffled order kept across a Continue and replaced by Shuffle again and cleared by Start over, which returns the deck to its written order; a test's questions and choices shuffled each run and kept on Continue; Continue landing on the card stopped on; the order never written to the deck; a 250-card order saved and read back; an unknown tag refused; a tag change undone; a card without a style read as two-sided; a three-choice question. By a tool, in the views build: the check for the check-buttons offenders (#2130) passes for Study Guide with its allow-list entries gone. By hand: every view at 390 and 1280 wide, light and dark, with a deck of 250 cards, the Bold card back included, and the new Design System entry beside the module's own styles. Only Thomas can check it on his daughter's phone with his own agent. No call is involved.

### Open questions for this section

The two earlier questions are closed (decisions 13 and 14). What is still open does not block step 2; each is settled by the time its step starts.

1. **When does the internal option's timing come?** The same question as "Open question" above; it blocks nothing here.

## Next: retest only what you missed (2026-12-30)

**Status:** the three main choices are Thomas's, 2026-12-30 (decisions 18 to 20). The rest is the planner's lean. Thomas gave his go on 2026-12-30, and step 1 is a try build, Study Guide 0.2.10; step 2 is not done. The issue is #2125, from his question on 2026-12-29 about how someone learns beyond reading: study again only the cards marked not known, and retest only the questions they got wrong. What this section says about today was read in the code of Study Guide 0.2.7.

### What it is today

- **A deck already does its half.** **Continue** skips the cards the person knows, and a card marked **Still learning** comes round again until it is known (`sgNextAt` in `studyguide-lib.js`). Cards not reached yet are mixed in with them.
- **A test does not.** The result lists the wrong answers under **Look at these again**, but the only way to be asked them again is **Try again**, which asks every question. Once the person leaves the result, the list is gone from view.
- The wrong answers are already saved: each `attempt:{test}:{person}:{n}` holds the answer to every question, in the test's own order.

### Decisions on the retest

18. **Decks stay as they are** (Thomas, 2026-12-30). Reason: nothing marked **Still learning** is lost today, and the deck's page stays simple. This plan covers tests only.
19. **A question leaves the missed list once the person gets it right** (Thomas, 2026-12-30). Finishing the whole test again makes a fresh list. Reason: the list shrinks as they learn, instead of asking again what they have since got right.
20. **Going over the missed questions is practice, not a score** (Thomas, 2026-12-30). Reason: finished scores stay whole tests only, so they can be compared, and practising never looks like a bad or an easy score.

### What a person does

Everything in this part is a lean.

- **Where it starts.** A **Retest missed** button is on the result, and on the test's page while anything is missed. It is the main button in both places; **Try again** (on the result) and **Start** (on the test's page) stay beside it. The test's page says how many are left, such as "6 to look at again", next to the last score. With nothing missed there is no button.
- **An unfinished test comes first.** While the person is partway through the whole test, **Continue** stays the main button and **Retest missed** sits after it. The two do not touch each other.
- **Going through them.** One question at a time on the page a test uses now, with the questions and their choices shuffled, and right or wrong straight after each answer. The top says how many are to go.
- **Each missed question is asked once in a go.** A wrong one stays on the list for the next go. Asking it again straight away would test whether they remember the answer they just read.
- **The end.** It says how many they got right and how many are left. With some left, the main button is **Go again**; with none left, it is **Take the whole test**. Both ends have **Back to the test**.
- **Leaving partway loses nothing.** Each right answer is saved as it is given, so the button comes back with what is left. There is no place to continue from.
- **Start over** clears the unfinished test only, as it does now (decision 3). The missed list stays.

### The contract for the retest

One new record for each learner and test:

| Key | Fields | Written |
|---|---|---|
| `retest:{test}:{person}` | `attempt`, the `{n}` of the finished test it belongs to; `right`, the ids of the questions got right since; `name` | after each right answer in a retest |

- **The missed list is worked out, not stored:** the questions wrong in the person's latest finished attempt, less the ones in `right` when `attempt` names that same attempt. A newer finished test therefore starts a fresh list by itself, with nothing to clear, and tests finished before this is built have a list from the first day.
- **The rule in the manifest's `guards`** follows the one for `run`: `personName` is `name`, `need` is `study`, `parent` is `test:{test}`; `attempt` is required text, and `right` is a required list of text, up to 250, no entry twice. Only the learner writes their own, and deleting the test deletes it.
- **It holds nothing new still.** A test's questions already cannot change once someone has finished it, and there is no retest before that.
- **Nothing is written to `attempt` or `run`,** so the finished scores, the last score in the list and **Your best so far** do not move.
- **An agent** gets no new action. Like a run, the record is space data, so an agent that may read the module can read it (decision 4).
- The page shows nobody else's missed list.

### Reuse check for the retest

| Piece | What there is | Kind |
|---|---|---|
| The question, its choices, right or wrong, the progress bar | the module's own test page and core's `.sdk-choice-boxed` and `.sdk-progress` | 1 |
| Saving, and who may write | `host.storage` and the manifest's `guards` | 1 |
| Shuffling | the module's `sgShuffle` | 1 |
| Working out what was missed | nothing in core: Polls has votes, not right answers, and no other module asks questions with one right answer | 3 |

No core change. The Study Guide entry in the Design System gains the button on the test's page and the retest's end page. That is outside the module agent's fence, so the project manager's builder adds it.

### Steps for the retest

1. **Retest missed in tests** (#2125), as one try build, with the user guide's words on tests. *Module agent.* It adds one rule to `guards` in `module.json`. Decision 14 names the views, tags and card styles steps only, so Thomas's go for this step also allows that edit.
2. **The Design System's Study Guide entry.** *Project manager's builder.*

**Verify.** By a tool, in the module's own tests: the list from the latest attempt; a right answer taking a question off and a wrong one leaving it; a newer attempt making a fresh list; an attempt saved before this build having a list; no attempt written by a retest; another person's record refused, and more than 250 ids refused. By hand in a browser: a retest from the result and from the test's page, left halfway and opened again, down to none left, and beside an unfinished test, at 390 and 1280 wide, light and dark. Only Thomas can check it on his daughter's phone. No call is involved.

### Open for the retest

Nothing blocks the build but his go. He can change any lean above when he gives it, or after trying it.
