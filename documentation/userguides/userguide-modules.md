# Modules

**Audience:** an owner adding, approving and removing add-on modules on a Coffee Pub Chameleon server, and the people who use them.

A module is a zip file that adds a feature to Chameleon, such as the [Calendar](userguide-calendar.md). The **Modules** tab on the Manage page installs them. Modules that come with Chameleon run in the page. A module you upload runs in a sandbox, so it can only reach Chameleon through what it asks for; it never runs code on your server. Each card says "In the page" or "Sandboxed". You can switch an uploaded module to run in the page, which lets it work with drag and drop between modules, but such a module can read and change everything on the page and act as you, so do it only for a module you trust. The tab also lists recent activity, which is kept when the server restarts, and shows when a module was slowed for doing something too often (the limits are generous; only a module that loops or floods reaches them). If you are writing one, read [api-module-sdk](../api/api-module-sdk.md).

Chat and Conference are listed first on the Modules tab as built-in modules; they cannot be removed, and their permissions are the ones already on the Roles tab. Chat is always on. Conference has a switch: **Disable** stops video and audio for everyone in every space (chat, presence and modules keep working), and **Approve and enable** turns it back on. It needs a LiveKit server while it is on. Turned off, nobody has the "See and join the conference" permission, whatever the Roles tab says, owners and the admin included: the conference is not offered in a space, and entering a space does not open it. The Roles tab keeps their ticks for when it is turned on again.

## Modules that come with Chameleon

A module can need another: Maps needs Places. Its card says what it needs and its Enable button waits until that is installed and on; turning off a module others need asks first and turns them off too, and uninstalling one turns them off as well.

The Calendar, To-do, Polls, Planner - Itinerary, Places, Maps, Research, Budget, Vault, Whiteboard, Assistant and Stream modules ship with the server, so there is no zip to upload. The Assistant has no window and a new install leaves it out; install it only to limit `/ai` by role (see [Assistant](userguide-assistant.md)). The Whiteboard is a shared board for a space (see [Whiteboard](userguide-whiteboard.md)). Stream (the browser sources for a streaming program, see [Chameleon in OBS](userguide-obs.md)) is installed and turned on by itself the first time a server starts with it, so no stream goes dark on an update; the others wait for you. The Modules tab lists the ones you have not installed under **Available with this server**, each with an **Install** button. When you update the server and a module it carries has a newer version than the one you have installed, the module's card shows **Update available** with an **Update to** button, the Modules tab itself shows the count in a small bubble, and the bell in the top bar counts them on every page (owners and the admin only), with a line in its list, "2 module updates available", that opens this tab. The count goes away once the updates are applied. The update keeps the module's data, keeps the old version so you can switch back, and, if it asks for anything new (a permission, a hook, a link to another module), stays off until you approve it. A module you upload yourself is updated by uploading a newer zip.

## A module that needs an update

Chameleon renamed rooms to spaces and the server to the environment, and a module written for the old names can't run on this version. On the Modules tab its card says **Needs an update**, with the reason ("This module was built for an older version of Coffee Pub Chameleon and needs an update from its author." and the old name its `module.json` uses), and it offers no **Enable**. In its version list, any version in the old names is marked "(needs an update)" and can't be rolled back to. A module that needs one of these can't run either, and its card says which. Neither kind shows a **Module Configuration** link or counts under **Configurable**. In general a module runs only while everything it needs is running; it stays on in your choice, and comes back by itself when what it needs does. Nothing is deleted: when the author sends a version in the new names, install it as usual and the module comes back as it was, on or off, with its spaces and data.

The modules that ship with Chameleon update themselves on the first start after the upgrade, the ones others need first, keeping their on or off, their spaces and their data. If one can't be turned back on, the server's log says "It is off for now" and why. If an update asks for something new beyond a permission that is off for every role, it waits for your approval, as any update does.

## Install a module

1. On the Modules tab, choose the zip file and click **Install**.
2. Read the card that appears. It lists what the module asks for: permissions that will appear on the Roles tab, and whether it wants to run things on a schedule or send notifications.
3. Click **Enable** (or **Approve and enable**), which records that you approved exactly what is listed. A new module always starts disabled.

The zip can be up to 10 MB. Chameleon refuses a zip that holds files it does not allow, links, unsafe paths, too many or too large files, or a missing or invalid `module.json`, and says which. (The modules that ship with Chameleon can also be built into a zip with `node tools/build-module.mjs modules/<name>`, which writes it to `modules/dist/`.) The Calendar zip, if you build it, is at `modules/dist/calendar-1.5.0.zip`.

## Where a module shows up

- **On Home.** A module with a card adds it to the **Modules** column on Home (see "Home" in [Spaces](userguide-spaces.md)), and its heading opens the module's own page. Opened while you are in a space, the page appears over the space, so the call keeps running. The environment's own **Global Calendar** (the Calendar and the To-do) and **Global Map** (Maps and Places) and **Global To-do** are in the profile menu under your picture, when an owner turns them on with **Show in the menu** on the module's configuration page (see [Manage](userguide-environment-settings.md), "Menu"). While one is shown, its modules' pages and card headings lead to it.
- **In a space.** An enabled module that opens on a space's Workspace is on in every space, and gets a switch on the **Modules** tab of the space's **Set up** panel (the first tab; the button is in the top bar). That is the one place to show or hide modules; each switch shows an unread count for module notifications, and the **Set up** button shows the total. The call and the chat are not in the list: they are in the column beside the Workspace, always on (see [The call](userguide-call.md), "The column: the call and the chat, always on"). The Calendar and the To-do are one switch in a space, **Calendar**, and Maps and Places are one, **Maps**; the same pages are the **Calendar** and **Map** tabs in the top bar. The menu's **Arrange** section chooses **Panel Mode** (modules docked as columns) or **Window Mode** (floating windows, with **Snap to grid** and **Clean up**), and **Layouts** saves and loads named layouts (see "The Layout menu" and "Saved layouts" in [The call](userguide-call.md)). Switch one on and it opens docked as a column on the Workspace when the module supports that, or floating over it. Drag a docked column's left edge to change its width. The Workspace holds only so many columns; a module that has none floats until there is room (see "When the Workspace is too narrow for another column" in [The call](userguide-call.md)). A module's titlebar has its own tools, a **+** where it has something to add, a **⋮** menu (**Clear**, **Open as a window** or **Dock as a panel**, **Open in its own window**) and an x. Several can be open at once, and each remembers how you had it. On a narrow window, one module fills the screen at a time, and the modules become a row of tabs at the bottom. A module's own tools in the top bar fold into its **…** button when the bar is too narrow for them (see "The top bar" in [Spaces](userguide-spaces.md)). If you pop the whole app out into its own window, the modules come with it.
- **With a line about what it does.** A module that gives a one-line description shows it beside its name on Set up's **Modules** tab (two lines at most, the whole on hover).
- **Notifications.** A module can notify you, for example a reminder. It appears as a toast, on the bell in the top bar (open the bell to read it; see "The bell" and "Toasts and notices" in [Spaces](userguide-spaces.md)), and as a number on its card heading on Home and on the **Modules** tab until you open the module or the bell.

### Switches

A module's view or filter switch, such as the Calendar's **Month | Week | Day | Agenda** or the To-do's **Open | Done | All**, shows an icon beside each word. When the module is too narrow for the words, it shows the icons only: hover over one to see its word, and a screen reader reads it.

## Add and edit forms

In To-do, Calendar, Polls, Research, Places and the Planner, the form for adding or changing something opens in a window over the whole page, not inside the module, so it is the same size wherever the module is: docked, floating or on its own page. In the narrow layout it fills the screen. A module someone uploaded, which runs in a frame of its own, gets the same window when it uses it: the whole frame is lifted over the page for as long as the form is open, the same size and over the same tinted page, and goes back when the form closes. In a module popped out into its own window, the form fills that window.

- **Save** and **Cancel** stay at the bottom while the form scrolls, and a **Close** button sits in the form's top right corner.
- **Cancel**, **Close** or Escape closes the form at once when you have changed nothing. When you have, it asks "Discard your changes?": **Keep editing** (or Escape again) goes back to the form, **Discard** closes it and loses what you typed. **Save** and **Delete** never ask.
- A click outside the form does nothing, and the page behind it waits until the form closes. In a call, the keyboard shortcuts still work: M to mute, your mute and camera keys, push to talk.
- A date picker or a menu opened from the form opens inside it; Escape closes only that.
- When the form closes you are back where you were: on the thing you saved, or on the button that opened the form.
- Something you may only read opens with no **Save** or **Cancel** and takes no typing: its fields are greyed, and the corner **Close** or Escape just closes it.

## Which modules a space has

There is no switch per space. A module is **installed** and **enabled** here, on the Modules tab, and then a space has it only if the **template the space reads offers it** (Manage > **Template**, **Modules**; see [Templates](userguide-templates.md)). Under the Default template every module you have enabled is in every space. A space on the Projects template has that template's modules, and so on. A space can't turn a module off on its own: for different modules, pick another template for it. A module that a space's template leaves out is off there, and its data is kept; it comes back as it was if a template brings it back. To take a module out of every space, choose **Disable**. A space's **Set up** panel lists the modules that are on there, on its **Modules** tab; it does not turn them on or off.

The Lobby is Home's backing record: it has the chat, the call, and only the modules made for it (the Calendar is one), from the template the environment uses. Other modules are never on there. Manage says so beside such a module's **Enable** button: "(not in <Lobby>)", with the Lobby's own name.

A module can have **settings** that a template sets. A setting the template **drives** is shown read-only with "Set by the <template> template."; nobody changes it in that space, so to change it copy the template and edit your copy. One the template **seeds** shows "From the template" with **Reset**: you may change it, and **Reset** goes back to the template's value. A setting the module marks as its own is never touched by a template. A module also lists the words a template may rename (an event read as a meeting, say); those follow the template.

## Show a module under another name

Every module, the built-in Conference and Chat included, has **Shown as**: an icon and a name this environment
shows the module as, everywhere: the top bar, the module buttons on Home's cards, the
Roles grid ("Tool: Itinerary"), Set up's **Modules** tab and each module's header, the line in Set up that says what the Workspace opens with, pop-out windows,
Module Configuration, notifications and messages. Only an owner can change it.

1. On Manage > **Template**, under **Module names and icons**, find the module's row. (On the Modules tab, each
   card's **Shown as** line has a **Change** link to it.)
2. Choose an icon: **Its own icon** first, then the environment's icons and every module's own icon.
3. Type a name, up to 40 characters, or leave it blank for the module's own name.
4. Click **Save**. The line says "Saved. Shown as <name>", and the card's title changes, with the module's own
   name, version and author beside it ("Chat, built in" for a built-in module).

**Reset** puts back its own name and icon. A refused name or icon is explained and nothing is saved.
Uninstalling a module and deleting its data clears its display name and icon; uninstalling and keeping the data
keeps them.

## Clear a module in a space, and undo it

**Clear** removes everything a module holds in the space at once: every task, every event, every note. It is the last entry of a module's titlebar menu, in red. It is not for every module and not for everyone, so you will not always see it.

1. Open the module's menu in its titlebar and choose **Clear**.
2. The window reads "Clear <name>?" and "Everything <name> holds here goes, for everyone. You can undo it for 30 seconds, until you leave this page." Type the module's name to confirm, then choose **Clear**. If the clear is refused, the reason shows in this window and you can close it or try again.
3. A note reads "Cleared <name>." with **Undo**. Choose **Undo** within the time and everything comes back as it was, with who added each thing and when. The **Undo** note belongs to the page you cleared from: if you close or reload that page, the note is gone and so is the chance to undo, even though the server still holds what was cleared until the time is over. Other people with the module open see it empty at once, and full again if you undo. When the time is over the clear is final: the files the things named go, and so do their copies in other modules, such as a Calendar copy of an Itinerary stop.

Who can: a person with the module's permission to change it (and, where the module asks for it, a permission of its own: the Planner's is **Clear the whole trip**, on for moderators and off for members). **Clear** is shown only while the module holds something in the space, and it is not shown for a module that holds files, such as the Vault, which has nothing to clear (remove files from the Vault itself). If someone else clears it while an earlier clear can still be undone, you are told "<name> was just cleared. You can undo that for N more seconds, or clear it again after that." A module can be cleared at most five times a minute in an environment, by everyone together; one person can use three of those, and members and guests together three, so two are always left for a moderator or an owner. Past that you read "<name> was cleared too often just now. Try again in N seconds." If a module is turned off while a clear can still be undone (for example an update that needs approval turns it off), the clear becomes final at that moment.

**Undo** puts back what was cleared; if something new was saved in the same place meanwhile, the new thing is kept and the note says how many could not come back ("Restored 11 objects. 2 could not come back: something new is in their place."). The operator can change the 30 seconds with `CLEAR_UNDO_SECONDS` (1 to 600).

## Settings

A module can offer settings. There are three kinds. **Environment** settings, for everyone, are chosen by an owner on the module's own page: choose **Module Configuration** on its card on the Modules tab. The same page also holds switches Chameleon draws for some modules, above the module's own settings: **Calendar sharing** for a module that offers its events to calendar apps or shows people's other calendars (the Calendar; see "Calendar sharing (owner)" in [Calendar](userguide-calendar.md)), and **Top bar**, with **Show in the menu**, for a module that is a page of its own in the menu (the Calendar, Maps and To-do; see "Menu" in [Manage](userguide-environment-settings.md)). A module with none of these shows the button greyed out, with "No settings." beside it. The module's configuration page has the top bar's search box like any other page, so you can look up an object in any project without leaving it (see [Search](userguide-search.md)). **Space** settings, for one space, are chosen by an owner or by a member ticked as a moderator in that space, on the **Modules** tab of the space's **Set up** panel (see "Set up" in [Spaces](userguide-spaces.md)); a moderator sees only these module settings there. **Your own** settings, how a module behaves for you, are on your profile page under Module settings. Every setting has a default, so nothing needs setting. A change to the environment's or a space's settings shows in the Modules tab's recent activity.

### Choosing a colour

Some settings are a colour: a module's colour setting, and the colour of each row in a list setting (the Planner's marker types, Research's well-known tags). Anyone who may change the setting there can choose it: an owner on **Module Configuration** and in Manage's template pages, an owner or a moderator in a space's **Set up**, and you for your own settings on your profile.

1. Choose the colour field. It shows a swatch, the colour's hex code (such as `#2f6cbf`) and an arrow. The colour picker opens under it.
2. Choose a colour in one of these ways:
   - Choose a swatch under **Light**, **Dark** or **Strong**, or under **Recent** for one you chose before in this browser. This chooses it and closes the picker.
   - Drag in the large square (from grey on the left to the full colour on the right, from bright at the top to black at the bottom) and along **Hue**, then press outside the picker to keep it.
   - Type a hex code in **Hex** and press Enter. Six hex digits, with or without the `#`; anything else shows "Type six hex digits, like #2f6cbf".
   - Choose **Pick from the screen** (the eyedropper) and click anywhere on the screen. It shows only in browsers that have one (Chrome and Edge).
3. Save as you would any other setting: **Save** on the setting's card, or the page's or panel's own **Save** (in **Set up** and on a template's pages). The colour is not kept until you save.

Press Escape to close the picker without changing the colour. **Opacity** is shown but switched off, with "Opacity isn't kept here.": these settings keep the colour only. Every part of the picker works from the keyboard: Tab moves between its parts, and the arrow keys move the square, the sliders and the swatches.

A new row in a list starts with one of the **Strong** colours, by its place in the list: red for the first row, then orange, gold, green and so on, so rows added in a run do not look alike.

## What the check says about an uploaded module

When you upload a zip, Chameleon checks it first. If the check finds a problem it can't accept, the upload is refused and the message says what to fix; nothing is installed. Anything else is only advice: the module installs, and its card on the Modules page lists what the check found, grouped by the kind of check (colours, words, reuse of the shared pieces). The first 12 show, and **Show all** opens the rest. Advice never stops a module from running. It is there so you can see, for example, that a module draws a colour of its own instead of following the theme.

The module's author can see the same lines before you do by running the checker on their own computer ([Writing a module](../api/api-writing-modules.md)).

## Let an uploaded module act for agents

A module can have its actions run on the server, so an agent such as Claude can ask it for a change without anyone having the module open. The modules that come with Chameleon do this already. For a module you uploaded, nothing runs until the admin allows it, because it is someone else's code running on your server. Only the admin can do this: the account that runs the server, or on a server with several environments the host's administrator, signed in to this environment. An owner sees that the module is waiting and has no button.

1. Open **Manage**, then **Modules**, and find the uploaded module's card. If it has actions for agents, the card has an **Actions for agents on the server** part with the first 12 characters of its library's hash and its version.
2. Read the warning. The module's code runs on the server, inside a sandbox: a process with no network, files or settings. You approve this version and this exact library. A new version needs approving again.
3. Choose **Let agents run this module's actions on the server**, then **Approve** to confirm. The card then says **Approved to run on the server**, by whom and when.
4. To take it back, choose **Withdraw**. The next request an agent makes to the module is refused at once.

The approval is for the exact files you saw. Uploading a new version, switching to another version, turning the module off or uninstalling it removes the approval, and an agent's request is refused with "Needs the admin's approval to run on the server." until you approve again.

Turning the module off and uninstalling it ask first when it has an approval. **Turn off** asks "Turn off <module>?" and says "This takes back its approval to run actions on the server. Turning it on again needs approving again." **Uninstall** adds "This also takes back its approval to run actions on the server." to its question. On the module's own tab the approval, or the wait for it, is at the top, under its name, so it is seen before the module's other settings. If another admin approves, withdraws, installs or turns a module on or off while you have **Modules** open, the list draws again by itself.

The module also needs the server itself to allow it. If the card shows a line such as "This server doesn't run uploaded modules' actions for agents: ACTION_RUNNER_NETWORK is not namespace." or "...: it can't make a network namespace (see the seccomp profile in deploy/).", approving is still allowed and is kept, but nothing runs until whoever runs the server changes the deploy ([Getting Started](userguide-getting-started.md), "Let uploaded modules act for agents (optional)"). There is no wall around this beyond the sandbox and your approval, so approve only code you trust.

## Who can use it

An enabled module adds its permissions to the **Roles** tab, in a group named for the module. Untick one to take that ability from a role. Owners can always do everything, and a member marked Moderator in a space gets the Moderator role's permissions for a space module there. A module's data is stored per environment or per space, and a person only sees a space's module data if they are in that space.

## Upgrade and roll back

Upload a newer version of the same module and it replaces the active one. Chameleon keeps the newest three versions. The card has a version picker with the running one selected; choose another and **Switch to this version** goes back, or forward again. The module's saved data stays as it is either way. A module that was on stays on after an upgrade or a switch, with its data, layouts and Roles ticks, and runs with exactly what you approved before. If the new version asks for more, the card shows **Approve**: a new permission is in nobody's Roles and a new hook is refused until you approve it.

## Disable and uninstall

**Disable** hides a module without losing anything, and takes its permissions off the Roles tab. **Uninstall** removes it and asks whether to keep its saved data, so a later reinstall picks up where it left off. Choosing to delete the data also removes its schedules and notifications. For a module that keeps files, such as the Vault, keeping the data leaves the files on the server's disk (they still count against storage), and deleting it removes them. Turning such a module off or uninstalling it ends every share link it made, for good.

## Search in a module's toolbar

A module with a search box in its toolbar shows it at the right of the row. When the row is narrow, as on a phone, the box folds to a magnifier.

1. Tap the magnifier. The box opens across the whole row.
2. Type. The list narrows as you type.
3. To empty the box, tap the cross (**Clear**), which shows only while there is text.
4. To fold the box away again, tap the back arrow at its left (**Close search**). It does not clear what you typed.

Both buttons are 44 px targets. On a wide toolbar nothing changes.

## Filters

At the top of the Modules tab, **All**, **Updates available**, **Available** and **Configurable** choose which modules are listed. Updates available shows only the modules with a newer version waiting; Available shows only the modules that ship with the server and are not installed; Configurable shows only the modules with an enabled **Module Configuration** button: settings you can choose for the environment, Calendar sharing, or Show in the menu. Each chip shows how many modules it holds. The counts on **Updates available** and **Available** are green while they are above zero, and the same green count sits on **Manage** (in the profile menu, the narrow-layout  and a page's bar) and on the Modules tab, adding the updates waiting to the modules not yet installed.

## Notices about new modules and updates

When a module that ships with the server is new to your environment, or a newer version of one you have installed is waiting, owners and the admin get a notice on the bell, such as "Budget is available" or "Budget has an update (0.1.2)", from **Modules**. Choose it to open **Manage** on the Modules tab. You are told once for each module and each version, so a notice does not come back after you have read it, and members and guests are never told. The first time a new environment starts, its bundled modules are listed on the Modules tab but not announced.

## Recent activity

Under the filters, **Recent activity** lists what modules have done lately, newest first, in a box that scrolls: the time, the module, what it did and who for. A line about something Chameleon refused or slowed is tinted and has a warning mark.

## Weather

Some modules show the weather on their days, such as the Itinerary on each day of a trip ([Planner - Itinerary](userguide-planner.md)). The weather has its own module, **Weather**, with no window of its own: its tab, **Modules**, then **Weather**, holds three settings for the environment.

- **Service:** where the weather comes from. **None** is the default: no weather is shown and nothing is sent out. Only services that are free for commercial use are offered; Chameleon never uses a paid one. Today that is **MET Norway**.
- **Temperatures:** **Celsius** or **Fahrenheit**.
- **Icon style:** a note only. There is one style, and a choice appears when a second exists.

The module's own switch on its card turns weather on and off for the whole environment. A module that has days cannot hide weather on its own while it is on, and a space cannot turn it off by itself.

**Where it shows.** On each day of a trip in the Itinerary, on the days of a space's Calendar, and as one chip on the space's status strip (the day's icon, its high and the place's name; press it for the words, the high and low, the chance of rain and the credit). The place is the destination of the first module in the space that has one, such as the Itinerary's destination. A person who may not see that module sees no weather for the space, and the destination never leaves the server. See [Planner - Itinerary](userguide-planner.md), [Calendar](userguide-calendar.md) and [Spaces](userguide-spaces.md), "The status strip".

**The terms.** A service's terms are a legal agreement, so a person accepts them, once for the whole server, and Chameleon never accepts for you and no agent can. Until they are accepted, nothing is asked of that service, whatever **Service** says. On **Manage**, **Modules**, below the modules list, the **Service terms** section lists each outside service the server can ask, with its credit, a link to read its terms, and **Accepted by** the administrator's name and the date, or **Not accepted**. The same list holds GitHub, for a space that follows a repository ([Planner - Projects](userguide-planner-projects.md), "Follow a GitHub repository"). Under GitHub, the administrator also sees one line about the GitHub app: "GitHub app: <name>, working.", "GitHub app: not set up. Spaces can follow public repositories read only.", "GitHub app: not working. Check its settings on the server." or "GitHub app: set up, not checked yet.", and the one address to enter on GitHub as both the Redirect URI and the Setup URL, with **Copy** ([Settings reference](userguide-settings-reference.md), "Register the GitHub app"). It never shows a key or a secret. Weather terms accepted before this section was renamed are not carried over: accept them once more.

1. Sign in as the admin, the account that runs the server. On a server with several environments, the host's administrator signs in to the host console instead (below).
2. Open **Manage**, then **Modules**, and find **Service terms**.
3. Follow the **Read MET Norway's terms** link (or the service's own) and read them.
4. Tick **I have read the terms and accept them for this server.** and choose **Accept**.
5. To take it back, choose **Withdraw** and confirm. The service stops being asked at once.

On a server with several environments, the host's administrator does this on the host console, on the **Server** page, under **Service terms**. An owner there sees the status and a line that the host's administrator accepts, with no buttons. If a service moves its terms, they have to be accepted again.

MET Norway's data is shown with its credit, and it gives forecasts only: a day that has passed shows no weather, and the chance of rain is not shown. What leaves the server is only a position rounded to two decimals and the days, under the product's name and address as MET Norway asks. [Weather architecture](../architecture/architecture-weather.md) has the rest. Chameleon has not been tried against the real service from a server with a route out.

## The AI Assistant

Some modules can ask an AI to summarise, answer a question, or write a card from what a person selects, and Chat's `/ai` does the same. All of it is the **AI Assistant** module's: it is an ordinary module on the Modules tab, with no window of its own (its answers show in Chat's Assistant tab), and its own tab, **Modules**, then **AI Assistant**, holds the setup, once for the whole environment. A module that needs AI says it needs the AI Assistant, and cannot be turned on while that is off; a module that only can use it (Research) works without it. Turning the AI Assistant off asks first when another module needs it, and turns those off with it. Without the AI Assistant turned on, Chat says "AI Assistant is not turned on." (for an owner with a link to its tab), `/ai` is not offered and Research's AI controls are hidden. Nothing works until you set it up and turn it on, and Chameleon ships no model and no key. The Travel and Gaming templates offer the AI Assistant; a space on a template that leaves it out has no AI, whatever the environment has on.

- **Source:** one **Managed** entry per company the host offers (its own key, a model chosen for it), or **Custom**, a service and key of this environment's own with the fields below. The host offers a company when its key is saved on the host console's **AI** tab; nothing else needs setting, and the model can be changed there. A single server has no host console, so it offers no managed entry: set up **Custom**. Changing the source or the company switches AI off until you enable it again, since a different company would receive what people select. The monthly allowance and this month's use are this environment's own either way.
- **Service** (custom): None (the default), **OpenAI**, **Anthropic**, or **Other (OpenAI-compatible)**. For OpenAI and Anthropic you only choose the company: Chameleon knows where to send the request. Other is for a model you run yourself (Ollama, LM Studio, llama.cpp, vLLM) or another company's service that speaks the OpenAI interface, and asks for its address. Each choice says under it what is sent and to whom: with a hosted service, the objects a person selects and their question go to that company under its terms; with your own model, nothing leaves your network. Only what a person selects is sent, never another space.
- **Workspace id** (Anthropic only): needed for a key made at the organisation level in the Anthropic console, which Anthropic then asks to name a workspace; a key made inside a workspace needs nothing here. The host sets the same for its managed Anthropic service on the console's **AI** tab.
- **Model:** chosen from a list, not typed. Once the key is set (or the address, for Other), the panel asks the company which models it offers and lists them; **Refresh** asks again. If the list can't be loaded, the panel says why and offers **Type a model name instead**.
- **Enable:** the AI Assistant's own switch is the only on and off for AI. The switch at the top of the tab (its card, as on any module) turns the module on and the AI with it, once a service is chosen and, for your own service, has a key, after saying what will be sent and to whom; turning it off again keeps your setup. A line at the top of the setup says what is happening: in red, why the AI cannot answer yet (it points at the fields below) (no service chosen, the host no longer offers the one you chose (the tab still shows it as chosen, with a note, until you pick another), your own service has no key, or the saved key can't be read), with where to fix it; otherwise, what is in use, for example "AI is on: Managed OpenAI gpt-4o-mini." While the module is off the setup fields are greyed out under the note "AI Assistant is not turned on. Turn it on with the switch at the top of this tab to use this setup."
- **Key** (custom): the AI Assistant module's own secret, kept on the server, encrypted, and never shown again: it is not in the page, the address or a download, and not in a copy of the environment. If the environment's data was restored onto another server, the saved key can't be read there: the panel says "the saved AI key can't be read on this server; enter the key again", and everything else still saves. The panel says only whether one is set, and its key box is empty each time you open the tab. **Set a key** or **Replace the key** takes a new one; **Remove the key** deletes it. The host's own keys, for the managed services, are on the host console's **AI** tab.
- **Monthly allowance:** a number of tokens for the month, or 0 for no limit. The panel shows how many were used this month, in how many calls and for which tasks. Before each call the server checks that it would fit in what is left, counting questions already on their way, so several people asking at once cannot pass the allowance together.
- **AI use this month:** under the settings on the same page, a report for owners: tokens and calls by kind of request (questions, summaries, tags), by person and by space; the asks that were refused and why; the failures at the service (the key refused, too busy, too slow); how many answers were cut short; and the last 50 calls. It holds counts and names only, never a question or an answer.
- **What AI may see:** also on that page, a list of switches for what goes to the AI with a question. **The objects a person picks**, **objects that fit the question** and **objects linked to those** are on by default, as are **Let AI look things up in this space** (it may search and read that space's objects while it answers, only those the person asking may open, and only in Chat) and **Earlier questions** (the person's own recent questions and answers there). **The space's chat** (recent messages everyone there can read) and **Who is in the space** (names and roles) are off by default. A choice says what to do with objects from the environment outside any space (**Never sent**, **Only the ones a person picks**, the default, or **Any the person may read**), and another limits the modules whose objects are sent (**All of them** or **Only these**). **Save** keeps it; **Back to the usual** returns to the defaults. Turn **Let AI look things up** off here and no space can turn it back on. This only narrows what is sent: the AI is never sent what the person asking could not open, or anything from another space.
- **Who may use it:** one rule covers `/ai` in Chat and every module that asks the AI. The person must be signed in (a guest never can), the space must have **Use AI in this space** on, and their role must have **Use AI in modules**, under AI on the Roles tab. Owners always may. It starts on for moderators and members and off for guests (the tick is greyed out for guests). Then the AI Assistant module must be on, in a space its template must offer it, and the service itself must be ready: set up, its key readable, and the month's allowance not used up.
- **A key stays with its address:** changing the service, or the address of an Other service, drops the saved key, so a key is never sent somewhere you did not give it. Type the key again with the new address.
- **On a host with environments**, the address of an Other service must start with `https://` and must not point at a private or internal address (the host's own network, a home network, a cloud metadata address). It is checked when you save and again at every request, and a refused address says only "That address cannot be used." A host's operator who runs everything on one machine can relax both checks (see [Architecture: AI](../architecture/architecture-ai.md)). A single server's owner is trusted with their own network and is not limited.
- **Per space:** in a space's **Set up** panel, on the **Settings** tab under **AI**, switching off **Use AI in this space** stops it there whatever the roles say. It is on by default. Below it, **What AI may see** can follow the environment's choice (**Same as the environment's choice**, on by default) or be set for that space alone. In a space, **Let AI look things up** can only be turned off: when the environment has it off, the switch there is shown off and greyed, with "Off for the whole <environment>.".

## The flight schedule

The Planner's **Look up a flight** fills a flight from the same flight number saved before on this server (see "Look up a flight" in [Planner](userguide-planner.md)). The server learns those flights from the trips people save. It keeps the airline, the airports, the times and the terminal, never who flew. The **Flight schedule** section shows how much it has learned and lets you forget a flight or clear it all.

Where it is:

- **On a single server,** on the Manage page's **Modules** tab, for owners and the admin.
- **On a server with environments,** the schedule is shared by every environment, so it is in the host console's **Server** section, for host admins only. An environment's owner has no section and can't clear it. To keep one environment's flights out, its owner turns off the Planner's **Suggest flights from earlier trips**.

The section says "This server has learned N flights from saved trips."

To forget one flight:

1. Under **Flight number**, enter it, such as WN 2483.
2. Choose **Forget a flight**. It says "Forgot WN 2483." If the server has no such flight it says "No flight WN 2483 is saved on this server.", and a number that can't be one gets "That is not a flight number; enter the airline code and number, like WN 2483."

To forget them all:

1. Choose **Clear all**. It is greyed out while nothing has been learned.
2. Confirm "Clear all learned flights? Lookups will find nothing until people save flights again." It says how many it cleared, such as "Cleared 12 flights."

Lookups then find nothing until people save those flights again. An environment's backup or copy never includes the schedule.

If the schedule's file on the server was damaged, the server moves it aside at its next start and starts with an empty schedule. If the file is far larger than it should be (over 40 MB), the server leaves it as it is and keeps nothing new until you choose **Clear all**, which replaces it; if that fails, the section says "The flight schedule could not be cleared; the server log says why."
