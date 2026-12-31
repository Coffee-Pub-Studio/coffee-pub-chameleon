# Study Guide

**Audience:** a learner using Study Guide in a Coffee Pub Chameleon space, a parent or teacher who makes or approves what they study, and an owner setting it up.

Study Guide helps someone learn with decks of flash cards and tests. You can write them yourself, or ask an agent such as Claude to make them from notes or a worksheet. This page describes version 0.2.11.

## Set it up (owner)

1. Open **Manage**, then the **Modules** tab. Beside Study Guide, under **Available with this server**, choose **Install**, then **Approve and enable** (see [Modules](userguide-modules.md)).
2. Study Guide is then in every space. To show or hide it on your own Workspace, use its switch under **Open for you**, in the menu on the tab. It can't be turned off for one space.
3. Open the **Roles** tab and look at Study Guide's rows. They start like this:

| Permission | Members | Moderators | Guests |
|---|---|---|---|
| **See decks and tests** | Yes | Yes | No |
| **Study decks and take tests** | Yes | Yes | No |
| **Make decks and tests** | Yes | Yes | No |
| **Approve, change or delete what others made** | No | Yes | No |

Owners can always do all four.

## Let an agent make decks and tests (owner)

1. Add an agent to the space and connect it, if you haven't yet. See [Agents](userguide-agents.md) and [Connecting Claude](userguide-connecting-claude.md).
2. Open **Manage**, then the **Roles** tab.
3. Tick Study Guide's **Make decks and tests** in the **Agent** column. It starts off, and the agent is refused until you tick it. It applies to every agent in the environment.

**What the agent reads leaves your server.** Whatever an agent reads in a space goes to the company that runs its AI. That includes the scores here, with the names beside them. Add an agent only to a space where you are happy with that.

## Choose whether its work waits for approval

**Approve what an agent makes first** is on to begin with. An owner, or a moderator of the space, can change it for each space, on the **Study Guide** tab of the space's **Configuration** panel.

- **On:** what an agent makes waits until someone who may approve has read it.
- **Off:** what an agent makes can be studied at once. Anything already waiting still waits.

What a person makes by hand never waits.

## Ask an agent for a deck or a test

Tell the agent the space, what you want and what to make it from. For example:

> Make a deck of 15 flash cards and a test of 5 questions from these notes, in Study Guide in the Science space.

- An agent can read the space's documents, but not a file in the Vault. Give it a worksheet directly, or put its text in [Documents](userguide-documents.md).
- It can write multiple-choice flash cards and mix them with plain ones. Ask for them if you want them.
- It can add a flash card with a picture from the space's [Vault](userguide-vault.md). It goes by the file's name and what you tell it, so give the pictures clear names, such as `stop-sign.png`. It can't put a picture on a multiple-choice flash card; add that yourself in the form.
- It can put the space's tags on what it makes (see "Use tags").
- For a long deck or test, the agent sends a few at a time. That is normal.
- An agent can add to what it made until a person approves it. After that it can only change the tags; for anything else, ask it to make a new one.

## Find your way around

Study Guide shows one thing at a time:

- **The list:** anything **Waiting for you** first (only for people who may approve), then **Decks**, then **Tests**, each with how far you are. Press a heading to fold it. Above the list:
  - **List** or **Thumbnails**. A thumbnail shows the first flash card's front, or the first question, never the answer.
  - **Organise** sets the headings: by type, first letter, tag, author or edit date, or none.
  - **Search** looks in the titles.
  - **Filters** has **Sort by**, tags, and **Show** for only decks or only tests.
- **The page of a deck or test:** where you start or carry on, see what is in it and read the results.
- **Studying:** one flash card or question at a time.

The back arrow in the title bar goes from studying to the page, and from the page to the list. It never loses anything, because every answer is saved as you give it. The name in the title bar is a menu of the other decks or tests.

## Approve what an agent made

You need **Approve, change or delete what others made**.

1. Open Study Guide in the space. New work is at the top of the list, under **Waiting for you**.
2. Choose the deck or test, and read all of it. A test, or a multiple-choice flash card, shows which choice is marked **(right)**. An agent can be wrong, so check the answers.
3. To fix something, choose **Edit**, change it, and choose **Save**.
4. Choose **Approve** to let everyone study it, or **Delete** to remove it.

Until then the page doesn't show it to people who can't approve. Study Guide's page hides it, not the server, so don't count on it to keep an answer secret from someone determined.

## Study a deck

1. Choose a deck. Its page lists every flash card, front and back, with **Known** or **To learn** once you have begun.
2. Choose **Start**.
3. Think of the answer, then press the flash card, or **Show answer**, to turn it.
4. Choose **Knew it** or **Still learning**.

Some flash cards show a picture on the front. Others are multiple choice: pick an answer, and it says at once whether you were right and, if there is one, the reason. A right pick counts as known, and a wrong one as still learning. A pick can't be changed. Choose **Next** to go on. The choices are in a new order each time.

Flash cards you are still learning come round again until you know them all. The line at the top says how many are left.

On the deck's page:

| Button | What it does |
|---|---|
| **Continue** | Takes you back to the flash card you stopped on, on any device |
| **Shuffle** | Mixes the order, for you only, and starts. What you know stays known. **Shuffle again** mixes it once more |
| **Start over** | Asks first, then clears what you know and your shuffle, so the deck is back in the order it was written |

On a keyboard, **Space** turns the flash card. Once it is turned, the right arrow means **Knew it** and the left arrow means **Still learning**. On a multiple-choice one, the arrows move between the choices, and **Space** or **Enter** picks one.

## Take a test

1. Choose a test, then **Start**. The questions and their choices are in a new order each time.
2. Pick a choice. It says at once whether you were right and, if the test gives one, the reason. A pick can't be changed.
3. Choose **Next**. On the last question, choose **Finish**.
4. Read your score, and **Look at these again** for the ones you missed. **Retest missed** asks only those. **Try again** starts the whole test again.

You can stop part-way. The test's page then has **Continue**, which takes you to the question you stopped on, on any device, and **Start over**, which asks first and clears the answers you gave. Finished scores always stay.

On a keyboard, the arrows move between the choices, and **Space** or **Enter** picks one.

### Go over what you missed

Choose **Retest missed** on your result, or later on the test's page, which says how many are left. It asks each one once, and one you get right leaves the list. **Go again** asks what is still left. You can stop at any time, since every right answer is saved.

This is practice: it never changes your scores. Finishing the whole test again makes a new list from that score.

## See how it is going

A deck's page has **Results**: how many flash cards each person knows. A test's page has **Finished scores**, with the date. **Everyone in the space who can open Study Guide can see these**, not only the learner and a parent.

## Make one by hand

You need **Make decks and tests**.

1. Choose the **+** in Study Guide's titlebar, then **New deck** or **New test**.
2. Give it a title.
3. For a deck, fill in the **Front** and **Back** of each flash card. For a test, write the question and its choices, mark the right one, and add why it is right if you like.
4. Choose **Add another** for more, then **Save**.

Each flash card has two more buttons, and one deck can mix every kind:

- **Add a picture** picks one from the space's [Vault](userguide-vault.md) for the front. Add the file to the Vault first. The words on the front are then optional. **Remove picture** takes it off the flash card and leaves it in the Vault.
- **Use choices** makes it multiple choice. The **Back** becomes the first choice, marked right. Add the others, and why it is right if you like. **Use two sides** changes it back and keeps the right choice as the **Back**.

| | Most it can hold |
|---|---|
| Deck | 250 flash cards |
| Pictures in a deck | 250 different ones, one fewer if the deck shows what it was made from |
| Front, back | 200 and 400 characters |
| Choices on a flash card | 2 to 5, each 150 characters |
| Test | 250 questions, each with 2 to 5 choices |
| Question, choice, reason | 300, 150 and 300 characters |

## Use tags

Tags group decks and tests, such as `road-signs` or `week-1`. They are the space's shared tags, the same ones [Documents](userguide-documents.md) uses.

- **To tag one,** open its page and choose **Tags** in the toolbar. Tick the ones you want, or type a new name to make a tag. You can tag what you may change, up to 8 tags on each deck or test.
- **To find by tag,** open **Filters** above the list. If you choose two tags, you see only what has both.
- **An agent** can use only tags the space already has, and only on what it made. It can do so after you approve it. An owner or a moderator can undo that for 7 days (see [Agents](userguide-agents.md)).

## Change or delete one

Open its page, then choose **Edit** or **Delete** from the **...** menu in the title bar. You can change what you made; changing what others made needs **Approve, change or delete what others made**.

- **A test someone has taken** keeps its questions, so that scores stay true to them. Only its title can change. To change the questions, make a new test.
- **A test someone is part-way through** keeps its questions until they finish or start over. The form says so. If they never do, the only other way is to delete the test.
- **Deleting** a deck or a test deletes everyone's results for it too.

People who may change a test also see its questions and answers on its page. Other people don't.

## If something doesn't work

- **"Your role can't do that in this module." when an agent tries:** tick **Make decks and tests** in the **Agent** column (see "Let an agent make decks and tests").
- **The agent says it saved something and the learner can't see it:** it is waiting for approval.
- **"That is not whole JSON, so nothing was saved.":** the agent sent too much at once. Ask it to send fewer at a time.
- **A flash card says "File removed." or "Not available to you." where its picture was:** the file was taken out of the Vault, or isn't shared with that person. Add another picture, or change who can see the file in the Vault.
- **"That tag isn't in this space." when an agent tries:** make the tag first, or choose from the ones the message lists.
- **"A person has approved that, so it stays as it is.":** ask the agent to make a new one.
