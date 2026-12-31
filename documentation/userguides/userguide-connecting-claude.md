# Connecting Claude

**Audience:** anyone with an account who wants Claude to work in their spaces through an agent. You don't need to be a developer; Claude Code needs a few lines in a terminal.

An agent on its own does nothing. Claude has to be told where the server is, then given a token or signed in. Chameleon has an address for this, `/mcp`, that Claude Code, the Claude apps (and other tools that speak MCP) can connect to. Once connected, Claude gets a short list of tools: look at the spaces, read a module's objects, read Chat, ask a module for a change and, if you allow it, post in Chat. It can do nothing an agent can't do; see [Agents](userguide-agents.md), "What an agent can and can't do".

## What you need first

All of this is in [Agents](userguide-agents.md). Check each one before you connect, because a missing one often only shows up as "token not valid".

1. The person who runs the server has set `AGENT_TOKENS` to `true` and recreated the container.
2. An owner or the admin has turned agents on for your environment (**Manage**, **Agents**).

Claude must also be able to reach the server's address. For Claude Code on your own computer, any address your computer can open will do. The Claude apps need a server that is public on port 443.

## The steps in Chameleon

You don't have to build a command yourself. Choose **Add agent** (your profile, **Connections**; or **Manage**, **Agents**), pick what you are connecting, and follow [Agents](userguide-agents.md), "Add an agent".

- **Claude Code**: the window that shows the token once has these steps with your server's address and token filled in: tick the spaces, copy the command, paste it in a terminal and press Enter, start the app, then ask the first question. **Use a project file instead** shows the `.mcp.json` form.
- **Codex or another app with a form**: the steps give the name, the address and the header to paste. **Keep the token out of the settings file** shows how to use a variable, `CHAMELEON_TOKEN`, instead.
- **A script or other tool**: the address and the header.

The window says "Not used yet", then "Connected" with how long ago, once the token has been used. The token is shown only there. To get the steps again with a new token, open the agent's page and choose **Reconnect**.

## Connect Claude Code

Claude Code worked against a real server, proven by Thomas on 2026-11-20: after the command below, `claude mcp list` showed `chameleon` as Connected.

To do it by hand, put the token in an environment variable, so it isn't typed into the command or saved in a file you might share. Name it `CHAMELEON_TOKEN`. Don't use a name Claude Code treats as its own credential, such as `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`.

1. In your terminal, set the variable to the token. For example: `export CHAMELEON_TOKEN=agt_...`
2. Add the server. Replace `YOUR-SERVER` with your server's address:

   `claude mcp add --transport http chameleon https://YOUR-SERVER/mcp --header "Authorization: Bearer $CHAMELEON_TOKEN"`

3. Check it: `claude mcp list` should show `chameleon` as Connected.
4. Start Claude Code in the usual way, with `claude`.

The command stores the header with the token's value in Claude Code's own settings on your computer. If you would rather keep the token out of that file, add the server to a `.mcp.json` file in your project instead, which reads the variable each time:

```json
{
  "mcpServers": {
    "chameleon": {
      "type": "http",
      "url": "https://YOUR-SERVER/mcp",
      "headers": { "Authorization": "Bearer ${CHAMELEON_TOKEN}" }
    }
  }
}
```

The variable must be set in the terminal where you start Claude Code. Don't commit a token into `.mcp.json`; the `${CHAMELEON_TOKEN}` form keeps it out.

## Check that it worked

The agent reads **Active** once it has been used, and its page shows when it was last used. You can also ask Claude: "Run the `me` tool." It should answer with the agent's name and the spaces it is a member of. If it names the spaces you added it to, you are connected.

If it names no spaces, the agent isn't in any. On its page, tick one under **Works in** and ask again.

## What to ask Claude to do

Say what you want in plain words and name the space. Claude finds the space and module ids itself with `me`. For example:

- "What is on the plan in the Moving house space?"
- "Read the Chat in Moving house and tell me what people still need to decide."
- "Add a milestone called Book the van to the plan in Moving house, for the 14th."
- "Tick off the milestone Pack the kitchen."
- "What changes can you ask for in Moving house?"

## What it can't do

The same as any agent: it can't delete anything unless an owner has allowed it, and can't change settings, roles or members, join a call, use a private message, or see a space it isn't in. It has a member's rights and no more. The full list is in [Agents](userguide-agents.md).

## Reading and writing

Reading is at once: Claude reads what a member of those spaces can read.

A change is made at once. When Claude asks a module for one, the server carries it out under the module's own rules and Claude's rights, with no page open, and tells Claude how it went. If a rule refuses it, Claude is told in one sentence and nothing changes. The one exception is a module that was uploaded to this server: it is refused, with the reason, until the admin has approved it to run on the server ([Modules](userguide-modules.md), "Let an uploaded module act for agents"). Claude can ask how a request went with the `request_status` tool.

Posting in Chat is off until an owner ticks **Send chat messages** in the **Agent** column on the **Roles** tab. Until then Claude can read Chat but can't post.

## Limits

The agent may make 60 reads and 20 changes a minute, and 3,000 reads and 300 changes a day. A change is asking a module for something or posting in Chat. Every tool call counts as one read or one change. Opening a connection also costs about 4 reads before Claude uses any tool. When a limit is reached, Claude is told to try again in some seconds. The count starts again at midnight (UTC). Everything Claude does is in **What it did** on the agent's page.

## When the connection ends

A token works for as long as you chose when you made it (30 days unless you picked another). After that Claude is refused until you reconnect: on the agent's page, choose **Reconnect**, then **Make new token**, and give Claude Code the new one (set `CHAMELEON_TOKEN` to it, or run the new command), then start it again. An app that signs in is reconnected from inside the app. The new connection ends the old one.

## Stop it

To stop Claude at once, open the agent's page and choose **Turn off**. You can also **Delete** the agent. See [Agents](userguide-agents.md), "Turn an agent off".

## The Claude apps (web, desktop, phone)

The apps connect from Anthropic's cloud, not from your computer. So your server must be reachable from the internet on port 443 (HTTPS). A server that is only on your own network can't be reached this way.

### Sign in (no token to paste)

1. In Chameleon, choose **Add agent**, then **An app that signs in (Claude app)**, and copy the **Address**.
2. In the app, add a connector (**Customize**, then **Connectors**, then **Add custom connector**) and paste the address. Leave any token empty. If it asks how to authenticate, choose to sign in.
3. A Chameleon page opens. Sign in if asked. Under **Connect as** choose a new agent, or one you have. Check the **Name** and, under **Works in**, tick the spaces. Choose **How long should it work?**
4. Press **Allow**. **Don't allow** adds nothing.
5. Start a new chat, turn the connector on and ask, for example: "Use the chameleon tools. Which spaces can you see, and what is in the to-do list?"

The sign-in pages were written from the code and are covered by checks. This guide has not tried them with a real Claude app, so the app's own labels may differ.

### With a token

Thomas proved this way in a Claude app on 2026-11-20 against his own server: Claude used the Chameleon tools to read to-dos and add a calendar event.

1. In Chameleon, choose **Add agent**, then **Codex or another app with a form**, and **Make token**. Copy the token and tick a space.
2. In the Claude app, open **Customize**, then **Connectors**, and choose **Add custom connector**.
3. For the address, enter `https://YOUR-SERVER/mcp`.
4. For **Authentication**, choose **No sign-in**.
5. Open **Request headers** and choose **Add header**. For the name, type `Authorization`. For the value, type the word `Bearer`, a space, and then the token, for example `Bearer agt_...`.
6. Save the connector.
7. Start a new chat and turn the connector on for it.

The value must start with `Bearer` and a space. With the token alone, the app shows "Connection issue: Couldn't connect to the server."

A connector is read when a chat starts, so turn it on in a new chat, not one that was already open.

### Claude in the cloud

A Claude Code session that runs in the cloud does not see a `claude mcp add` you made on your own computer. Connectors are read when a session starts. To use Chameleon from a cloud session, add it as a connector in your Claude account as above, then start a new session.

## Other ways in

These are pointers only. They have not been tried against Chameleon.

- **The Claude API.** Its `mcp_servers` parameter takes the server's `url` and an `authorization_token`.
- **The Agent SDK.** An MCP server of `type: "http"` takes a `url` and `headers`, the same header as above.

For the exact fields, follow Anthropic's documentation. The messages the server speaks are in [Agents API](../api/api-agents.md), Part 4.

## If it doesn't work

- **"401" or "That agent token is not valid."** One of these: `AGENT_TOKENS` is off on the server; **Agents** is off for your environment; the token has ended or been replaced by a newer connection; the agent is turned off or deleted; or the token was copied wrongly. Check each in [Agents](userguide-agents.md) and reconnect if unsure.
- **401 although the token is right.** Something between Claude and the server may be dropping the `Authorization` header: some hosts and proxies do. Ask whoever runs the server to check that the header reaches it.
- **`me` names no spaces.** The agent isn't in any. Tick one under **Works in** on its page.
- **"This request came from another site, so it was refused."** The request carried an `Origin` for a different site. Claude Code doesn't send one; a browser page does.
- **A change was asked for and nothing happened.** The agent was told why, in one sentence, and nothing was made. The usual cause is an uploaded module the admin has not approved to run on the server; see "Reading and writing" above.
- **The Claude app says "Connection issue: Couldn't connect to the server."** The header value most likely lacks the word `Bearer` and a space before the token. Edit the header so it reads `Bearer agt_...`. Also check that the server is public on port 443.
- **You are using a token and the form marks "Sign in now" as "Detected".** That is expected: the server's refusal names Bearer. Choose **No sign-in** and add the header, or sign in instead; see "The Claude apps".
- **A cloud Claude Code session can't see Chameleon.** A `claude mcp add` on your computer isn't seen by a cloud session. Add a connector in your account and start a new session.
