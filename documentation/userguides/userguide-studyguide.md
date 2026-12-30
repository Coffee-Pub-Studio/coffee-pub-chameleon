# Study Guide

**Audience:** a learner using Study Guide in a Coffee Pub Chameleon space, a parent or teacher who makes or approves what they study, and an owner setting it up.

Study Guide helps someone learn with decks of flash cards and practice tests. You can write them yourself, or ask an agent such as Claude to make them from notes or a worksheet. This page describes version 0.1.1.

## Set it up (owner)

1. Open **Manage**, then the **Modules** tab. Beside Study Guide, under **Available with this server**, choose **Install**, then **Approve and enable** (see [Modules](userguide-modules.md)).
2. Study Guide is then in every space. To hide it in a space, use its switch on the **Modules** tab of that space's **Set up** panel.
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

**Approve what an agent makes first** is on to begin with. An owner, or a moderator of the space, can change it for each space, on the **Modules** tab of the space's **Set up** panel.

- **On:** what an agent makes waits until someone who may approve has read it.
- **Off:** what an agent makes can be studied at once. Anything already waiting still waits.

What a person makes by hand never waits.

## Ask an agent for a deck or a test

Tell the agent the space, what you want and what to make it from. For example:

> Make a deck of 15 flash cards and a practice test of 5 questions from these notes, in Study Guide in the Science space.

- An agent can read the space's documents, but not a file in the Vault. Give it a worksheet directly, or put its text in [Documents](userguide-documents.md).
- For a long deck or test, the agent sends a few at a time. That is normal.
- An agent can add to what it made until a person approves it. After that, ask it to make a new one.

## Approve what an agent made

You need **Approve, change or delete what others made**.

1. Open Study Guide in the space. New work is at the top of the list, under **Waiting for you**.
2. Choose the deck or test, and read all of it. A test shows which choice is marked **(right)**. An agent can be wrong, so check the answers.
3. To fix something, choose **Edit**, change it, and choose **Save**.
4. Choose **Approve** to let everyone study it, or **Delete** to remove it.

Until then the page doesn't show it to people who can't approve. Study Guide's page hides it, not the server, so don't count on it to keep an answer secret from someone determined.

## Study a deck

1. Choose a deck. The first flash card shows its front.
2. Think of the answer, then tap the flash card to flip it.
3. Choose **Knew it** or **Still learning**.

Flash cards you are still learning come back until you know them, and the line above says how many are left. What you know is saved, so you can stop and come back later. When you know them all, **Go through them all again** starts over.

On a keyboard, **Space** flips the flash card. Once it is flipped, the right arrow means **Knew it** and the left arrow means **Still learning**.

## Take a practice test

1. Choose a test, then **Start**.
2. Pick a choice and choose **Next**. On the last question, choose **Finish**.
3. Read your score. Each question you missed shows what you chose, the right answer and, if the test gives one, the reason.
4. Choose **Try again** to take it again. Every score is kept.

Finish a test in one go. If you leave before the end, your answers so far are not kept.

## See how it is going

Under **Results**, a deck shows how many flash cards each person knows, and a test shows each person's scores with the date. **Everyone in the space who can open Study Guide can see these**, not only the learner and a parent.

## Make one by hand

You need **Make decks and tests**.

1. Choose the **+** in Study Guide's titlebar, then **New deck** or **New practice test**.
2. Give it a title.
3. For a deck, fill in the **Front** and **Back** of each flash card. For a test, write the question and its choices, mark the right one, and add why it is right if you like.
4. Choose **Add another** for more, then **Save**.

| | Most it can hold |
|---|---|
| Deck | 250 flash cards |
| Front, back | 200 and 400 characters |
| Practice test | 250 questions, each with 2 to 5 choices |
| Question, choice, reason | 300, 150 and 300 characters |

## Change or delete one

Open it, choose the **...** button, then **Edit** or **Delete**. You can change what you made; changing what others made needs **Approve, change or delete what others made**.

- Once someone has taken a test, only its title can change, so that scores stay true to the questions. To change the questions, make a new test.
- Deleting a deck or a test deletes everyone's results for it too.

## If something doesn't work

- **"Your role can't do that in this module." when an agent tries:** tick **Make decks and tests** in the **Agent** column (see "Let an agent make decks and tests").
- **The agent says it saved something and the learner can't see it:** it is waiting for approval.
- **"That is not whole JSON, so nothing was saved.":** the agent sent too much at once. Ask it to send fewer at a time.
- **"A person has approved that, so it stays as it is.":** ask the agent to make a new one.
