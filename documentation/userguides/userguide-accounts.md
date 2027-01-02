# Accounts, Roles and Permissions

**Audience:** a game master or owner adding players to a Coffee Pub Chameleon environment and deciding what
each of them can do.

## Add people

On the Manage page, **Users** lists everyone. Choose **Add user**, give them a login, display name
and password (or turn on a personal link), and open their profile to set up their pictures. Only an
owner adds people. **Role** is **Member** or **Owner**.

Each account can sign in either way, or both:

- **Login and password.** The owner picks both and tells the player.
- **Personal link.** Turn it on for a player and copy the link, something like
  `https://host.<domain>/j/2f3kd...`. Opening it signs them in and lands them on the list of spaces, ready to join.
  Regenerate it to make the old one stop working; turn it off to require a password.

Nobody changes their own password; an owner sets it. Sessions last 30 days. Changing someone's
password or regenerating their link signs them out everywhere.

Owners are made here, in Manage: give someone the **Owner** role. An environment can have any number of owners,
or none. An owner cannot change their own role or delete themselves; another owner (or the admin) has to. Owners
are called **Owner** on every install, single or hosted (see [Your environment](userguide-environments.md)).

Every server also has an **admin**, who has every right and is not an owner:

- **On a single server**, the admin is the account in the server's compose file (`ADMIN_LOGIN` and
  `ADMIN_PASSWORD`; see the getting-started guide). Its profile shows "Admin: runs this server", and its
  password "Set in the server's configuration." Its role, login, password, personal link and two-step sign-in can't be
  changed or reset from Manage, and it can't be deleted ("The server's admin. It signs in with the settings in
  the server's configuration, so its role and sign-in can't be changed here."). Its password is changed in the
  compose file.
- **On a hosted server**, the host admin can sign in to any environment. Their account there shows as **Host
  admin**, has every right, and its role and sign-in can't be changed there ("The host admin's own account. It
  signs in through the host console, so its role and sign-in can't be changed here.").

Every account has a **key**, eight letters and digits made when the account is created. It never
changes. Images, OBS view links and OBS source names use the key, so an owner can rename a login or
a display name without touching anything in OBS.

A player with no camera and no microphone still joins: they sit in the call with their picture, use
chat and reactions, and can be published to OBS like anyone else.

## Let people sign themselves up

Off by default. On the **Environment** tab, under **Sign-up**, turn on **Let anyone at /register sign themselves up** and anyone
who finds that link can make their own account, as a member. They are in no space until they join one or are added to one.

Without opening it up, an owner can still **invite** someone straight into specific spaces: pick the
spaces and choose **Generate invite link**, then send the link. It works whether or not general
sign-up is on, expires after 7 days, and works once.

## Guests

A guest has no account, for someone dropping in once. While in a call, open the call's **⋮**
menu, choose **Settings** (shown to people who can manage the space) and, under **Guests**, turn on that space's link. Anyone with it
lands on a page headed "Enter <space>" that asks only for a name; **Enter** (a door) takes them into that space.
The heading and the button read **Enter**: the word for entering a space no longer changes with a template or an owner (see "Words" in [Manage](userguide-environment-settings.md)). A guest's first visit shows the chat and the call's column,
unless the space's **First visit** setting in **Configuration** says otherwise. Entering does
not put a guest in the call: the guest joins with **Start call** (or **Join call**), and the browser asks for the
microphone then (see [The call](userguide-call.md)).

Anyone in the call with the right permission can turn the link on, copy it, or turn it off. It is a
standing door rather than single-use: it works for as many guests as show up until someone turns it
off or generates a new one. Nothing about a guest is kept once they leave. A guest with their camera
off shows the shared **Guest images** picture set (see
[Manage](userguide-environment-settings.md)). A space can turn guests off entirely with **Allow
Guests** on the **People** tab of its **Configuration** panel, which also turns off any link already in use there.

A guest who comes in on a space's guest link reads that space's chat live and can post in it, but has
no Assistant. To keep one link from flooding the chat, a guest link may post 20 messages a minute (one address, half of
that) and hold 25 live chat streams open; past that the chat says to try again in a number of seconds. The chat stops
for a guest the moment the link is turned off or replaced. An operator can change these numbers (see
[Getting started](userguide-getting-started.md), "Behind a proxy, and the limits").

Guests can't install Chameleon as an app. On a guest link there is no install hint, and the browser does not
offer to install; see "Install it as an app, and pop it out" in
[The call](userguide-call.md).

### Guests without a link: the guest door

A guest can also come in from the sign-in page, with no link. One switch makes it available, and each space then decides for itself. There is no switch for it in Manage.

**To make the door available (the host):** set `ENABLE_GUEST_DOOR` on a single-environment install, or tick **Allow guest sign-in on this environment** in the host console for the environment (the words follow the template). With it off, **Continue as guest** is not shown, and a guest already in is signed out.

**To let guests into a space (owner):** open that space's Configuration, and on the **People** tab, under **Who can enter**, turn on **Visiting guests** (see [Spaces](userguide-spaces.md), "Who can enter"). A guest can enter only the spaces that allow it. With the door available and no space open to guests, **Continue as guest** still shows, and the guest lands on a Home that says "No spaces are open to guests at this time."

**In Manage:** the **Users** tab has its own **Guests** section (the word follows the template), separate from **Sign-up** and from the invite link. With the door available it says that guests come in from the sign-in page with a name and no account, for 24 hours (the server's setting), and only into spaces set to **Anyone, including guests**, and it tells you the next step: open a space and set **Who can enter** to that. **End all guest sessions now** is in it. With the door not available, the section says guests cannot come in from the sign-in page here and that the host turns that on.

**To come in as a guest:** on the sign-in page choose **Continue as guest**, read and agree to the terms if the server has any, type a name, and choose the button. A guest lands on a page that says "You are in as <name>.", lists what a guest cannot do, and has a primary **Continue** and a small **Leave**. **Continue** goes to a Home that lists the spaces the guest may enter, each with **Open**, and the spaces they may only ask for. This page reads again about every 12 seconds while it is on screen, so an approval or a refusal shows without a reload. Inside a space a banner says "You are in as <name>." with **Leave**.

- **The name carries the word for guest, once.** Whatever is typed, it is stored and shown as "Thomas (Guest)" in the chat, the banner, who is here and the pointer labels, so a guest can't pass as a member. A name typed with the mark on it is not given a second one. The word follows the environment's template. Names are the same for a guest link and for the door.
- A guest session lasts 24 hours by default, then they come in again.
- A name is at most 40 characters (the mark does not count) and cannot mix alphabets (Latin letters with Cyrillic ones, say). It may match a member's name; the mark tells them apart. A member's display name may not end in the mark, so nobody can pass as a guest either.
- A guest can ask to enter a space that allows requests (see [Spaces](userguide-spaces.md), "Ask to come in"). It shows as **Requested** with **Withdraw**, or **Not this time** for a day after a refusal. If an owner approves, the space shows with **Open**, and the guest can enter it until their session ends.
- A guest has the rights of the guest role on the **Roles** tab. A guest has no bell, status line, profile or layouts, no Assistant, and no Calendar or Map page that gathers every space.
- **End all guest sessions now** (in the **Guests** section) signs every guest out at once, the door's and the links'.
- A person who is signed in must sign out first.

Read from the code and its checks; not tried by a person in a browser, on a phone or on a server with several environments.

The limits (how many guests at once, how many new sessions from one address) are the server's, in the [Settings reference](userguide-settings-reference.md), "Agreements, guests and entering".

### Terms, privacy and the beta NDA

If the host has set any of three texts (**Terms of service**, **Privacy**, **Beta NDA**), everyone agrees after signing in, or before coming in as a guest:

1. Read the text. It is formatted, and you see one at a time, marked "1 of 2" and so on. Choose **Continue** for the next, or **Back**.
2. With the last one, type your first and last name (a guest types any name) and choose **Agree**. With one text there are no steps.

You must agree before going further. When any of the texts changes, everyone is asked again. Until you agree, every page sends you back to it. To read them again later, open your profile menu and choose **Legal** (see "Your profile and signing out"). Who agreed, and to which version, is kept with the account; an owner's copy of an environment does not carry it, so a copy restored on another server asks again. An [agent](userguide-agents.md) is not a person and is not asked; whether it should be is not decided.

## Roles and what they can do

Open **Roles** on the Manage page to see a grid of checkboxes: one row per permission, and the columns
**Owner**, **Moderator**, **Member**, **Visitor** and **Guest** (the headings use the environment's words, and an **Agent** column shows when agents are on). Changes save as you click.

An account can also be an **agent**, for an assistant such as Claude: it has a member's rights, can't sign in, and is never a moderator or an owner. See [Agents](userguide-agents.md).

- **Owner** can do everything, and its column is locked ("Owners can always do this"). The admin can too. Owners run the
  environment: they add people, set passwords and change settings. An owner also has every permission a
  module adds.
- **Moderator** is what someone gets in any space where they are marked **Moderator** on their
  profile's **Spaces** tab, on top of their ordinary role there.
- **Member** is an ordinary account.
- **Visitor** is someone who only looks, in one space. See "Levels in a space" below.
- **Guest** is everyone who comes in from a space's guest link.

The permissions are grouped:

- **Modules** (the environment's word for it): see and join the conference, open and read the chat. Everyone has both by default. Without
  the first, a person enters a space for its chat and modules only and cannot send or receive audio or video.
- **In the Space**: send chat messages, send pictures in chat, use reactions, share their screen.
- **Asides**: start a private conversation, step aside with someone (recorded).
- **Moderation**: mute other people, kick other people, manage a space's guest link.
- **Images**: change their own profile photo, call background, and each of the Participant and
  Character pictures. By default only owners change the OBS pictures; everyone else can change their
  own profile photo and call background.
- **A module's own permissions** follow, under the module's name. The Vault's **See every file** lets a role open files that were not shared with it (the row says so under its name). It is off for every role to start with. The **Owner** box is locked on and the **Guest** box is locked off, because owners always see every file and a guest never can. Turning it on for **Moderator** lets moderators see files other people chose not to share with them; it does not let them change who sees a file. See [Vault](userguide-vault.md), "Who can see a file".

A permission that is off for a role hides the control for that person, and the server refuses it even
if someone tries the request by hand.

## Levels in a space

Each person in a space has one level there: **moderator**, **member** (the usual one) or **visitor**. A template may
show other words: Travel calls them trip leader, planner and viewer inside a trip, and accounts outside one stay
"member". Owners and the admin can do everything in every space whatever their level.

A visitor reads what the modules let them read, posts text in Chat, reacts, comments and joins the call. By default
they cannot send pictures, share their screen, step aside, moderate, use AI or manage tags. They never change anything
in a module: those rows have no box in the **Visitor** column. In the Vault they can open and download files shared
with them, and nothing else (see [Vault](userguide-vault.md)). A refused change says, in the space's words,
"Visitors can't change this space."

- People who join a space by themselves, or come by an invite link, get the level the space gives new people, which is
  member unless it has been changed.
- Someone who was a visitor when they left a space is still one when they come back, until an owner gives them another
  level.

No page yet offers to make someone a visitor, or to set the level new people get. The profile's **Spaces** tab sets
**Moderator** only.

## Per-space settings for a member

An owner opens someone's profile and chooses the **Spaces** tab to see one section for each space they
belong to. In each, **Moderator** makes them a moderator in that space only, so they get everything
the Moderator role has there and nothing extra elsewhere. **Use Default Profile Images** decides
whether the space's own pictures replace their defaults, and **Remove** takes them out of the space.

## Your profile and signing out

Your picture and name are at the right end of the top bar on every page. Anyone with an account can use them; a
guest has no picture there and no profile menu.

1. Click your picture. A menu opens under it.
2. Choose what you need:
   - **View profile** opens your profile page. In a space it opens over the call, which keeps running.
   - **Dark mode** switches between light and dark (see "Light or dark" below). A tick shows while it is on.
   - **Manage** (owners and the admin) opens the Manage page; in a space it opens over the call. See
     [Manage](userguide-environment-settings.md).
   - **Host console** (a host admin signed in to one of the environments on a hosted server) opens the host
     console. From a space it opens in a new tab, so the call keeps running.
   - **Legal** opens a list of the texts the server asks people to agree to (**Terms of service**, **Privacy**,
     **Beta NDA**); choose one to read it. It is there only when the server has at least one.
   - **Install as an app** runs Chameleon in its own window, without browser bars. It is there only while your
     browser offers to install (Chrome and Edge, before Chameleon is installed), and never for a guest; see
     "Install it as an app, and pop it out" in [The call](userguide-call.md).
   - **Sign out**, last. It also forgets the light or dark choice made in this browser, so the next person here
     starts from the default.

The menu also works from the keyboard: the arrow keys move, Enter picks, and Escape closes it.

In the narrow layout your picture is not in the top bar. It is in the top bar's menu instead:

1. Tap the menu button (**Menu**, three lines) at the right of the top bar.
2. Near the end of the menu, after a line, are your picture and name. They are only a label; tapping them does
   nothing.
3. Tap an entry under them: the same ones as on a wider screen, with a switch for dark mode.

From the keyboard, opening the menu puts you on its first entry, Tab moves through the entries and back to the menu
button, and Escape closes it.

To change your photo, open your profile and click the photo at the top, or paste a picture you have copied into it
(Tab to it and press Ctrl+V, Cmd+V on a Mac, or choose its **Paste** button). Your other pictures on the profile
work the same way; see "Set a picture" in [Participant and Character Images](userguide-images.md).

## What you are told about your access

When something changes about what you can reach, a notice appears in the bell (it also shows among Home's notices) and nobody has to tell you in person. The notices are:

- **You were added to <space>** ("<name> added you."). Choosing it opens that space.
- **You were taken off <space>** ("<name> took you off it."). It opens nothing, since you may no longer enter.
- **You are now a moderator in <space>** or **You are no longer a moderator in <space>**.
- **You are now an owner of <environment>** or **You are now a member of <environment>**, when an owner or the admin changes your role.

The words follow your environment's own: its word for a space, a moderator, an owner and a member. You are not told about what you did yourself. Adding many people at once gives each one their own notice. A newer notice about the same space or role replaces an older one that is still unread, and a notice goes away by itself when it is no longer true (you were added, then taken off; or the role is no longer the one it says). Guests and demo accounts get none, and an agent gets none.

Email is not part of this yet. A server can be set up to send one kind of email, the message that asks you to confirm your own email address, but no page offers to set the address, and no notice goes by email. The email switches that are kept for each kind of notice have no effect until that is built ([plan-added-notices](../plans/plan-added-notices.md)).

## Link your GitHub account

When a space follows a GitHub repository in Planner - Projects ([Planner - Projects](userguide-planner-projects.md), "Follow a GitHub repository"), the issues assigned to you on GitHub can show as yours there. They do that once you link your GitHub account. It is optional, and it is yours alone: nobody else sees your link, not an owner and not an agent, and no one can link an account for you.

**Who:** a member, moderator or owner on their own profile. A guest and an agent cannot link. **What it needs:** the server's administrator has set up the GitHub app and accepted GitHub's terms ([Settings reference](userguide-settings-reference.md), "Following a GitHub repository").

1. Open your profile and find the **GitHub** row, which reads "not linked".
2. Choose **Link your GitHub account**. GitHub opens in the same tab. Sign in if asked, and authorize the app if it asks.
3. GitHub sends you back to your profile, and the row reads "linked" with "Linked as <your GitHub login>. Your GitHub assignments show as you in plans that follow GitHub."

To remove it, choose **Unlink** and confirm "Unlink your GitHub account?". Unlink takes you off as Owner of the work GitHub assigned you; your login shows instead. An Owner a space set for you stays.

What linking does:

- **GitHub decides which issues are yours.** In a plan that follows GitHub, you are an Owner of an issue exactly while you are assigned to it on GitHub. If you were an Owner of an issue before you linked and you are not assigned to it on GitHub, you stop being its Owner at the next pull. The row says so before you link: "Once linked, GitHub decides which issues are yours in plans that follow GitHub: an issue is yours exactly while you are assigned to it there."
- **Adding or removing you as an Owner changes GitHub** (assigns or unassigns your login), for someone allowed to change GitHub. An account you have not linked is never assigned from here.
- **One account, one person.** A GitHub account links to one person in an environment: "That GitHub account is linked to someone else here." If you rename your GitHub account, the link stays.
- **Chameleon keeps only your GitHub login and account number**, never your name, picture or e-mail address there, and it keeps nothing of the sign-in itself: it reads who you are once and lets the sign-in go. Your comments made in Chameleon are posted by the app with no name of yours in them.

If the row says "This server has no GitHub app, so a GitHub account can't be linked.", the administrator has not set the app up. Other sentences you may see on the page GitHub sends you back to: "This link has run out. Go back to Profile and press Link your GitHub account again." (it lasts 15 minutes), "GitHub was not given access. Go back to Profile and press Link your GitHub account again." (you declined), "GitHub did not finish linking. Go back to Profile and press Link your GitHub account again." and "Sign in here as the person who pressed Link your GitHub account, then press it again."

## The Calendars tab

Your profile has a **Calendars** tab, between **Profile** and **Spaces**, with everything about your calendars in one place. It shows when the Calendar is on and an owner has turned on **Private addresses** or **Other calendars and busy times** (on the Calendar's configuration page; see "Calendar sharing (owner)" in [Calendar](userguide-calendar.md)); owners see it whenever the Calendar is on, so they can read where to turn a switch on; and anyone keeps it while they still hold an address or an other calendar. Guests have no profile. One line at the top says which way each section goes: "Calendars coming in are only for you. Addresses going out let your calendar app show events from here." Then two sections:

1. **Your calendars, coming in**: your own Google, Apple or other calendars, shown in the Calendar for you alone. See "Your other calendars in Chameleon" below.
2. **Addresses, going out**: private addresses your calendar app reads to show events from here. See "Your calendar in a calendar app" below.

Sharing when you are busy with a space's members is not built yet; it will be a third section here.

When something can't be used, the section says why, in place, rather than disappearing. For addresses: "Owners have not turned on private addresses in <environment>." (an owner reads "Turn it on in Calendar's configuration." after it, with **Calendar** as the link to the page), "Calendar is off in <environment>.", or "No module here has events to add to a calendar app." Other calendars have their own reasons, listed below. The names in these lines are the ones your environment uses. The tab reads its state again whenever you come back to the page, so a change an owner makes (in another tab, or in this one before going back) shows without a reload. `/profile#calendars` opens the tab; `/profile#calendars&space=<id>` opens it on that space's row.

## Your calendar in a calendar app

When an owner has turned on **Private addresses**, members and owners can add events to Google Calendar, Apple Calendar or Outlook through a private address. It is one way: changes in the calendar app don't come back. There are two kinds of address, under **Addresses, going out** on the **Calendars** tab:

- **Everything**, the first row: every event you can see in the environment, its own and those of your spaces, in one calendar.
- One row per space you belong to, with the space's icon and name: that space's events only, as a calendar of its own named after the space, for a trip you want as its own calendar in Google. When you also have an everything address, the row says "Your everything address already holds this <space>, so you only need one of them."

Each row shows **on** or **off**, and, when on, "Made <date>. Last read <time ago>." (or "Not read yet."; the time can lag by up to an hour).

1. Open your profile and choose **Calendars**. The section's line reads "Add events from <environment> to Google Calendar, Apple Calendar or Outlook. Anyone with an address can see its events, so keep each private."
2. On the row you want, choose **Make an address**. The address is shown once, in that row, with **Copy**. Anyone with the address can see those events, so keep it private.
3. Add it to your calendar app, following the steps under the address:
   - Google Calendar: choose **Other calendars**, then **From URL**, and paste it. The steps end "Google can take 8 to 24 hours to show a change.": Google reads the address on its own schedule, so new events, changes and deletions show there later. Apple Calendar is usually quicker.
   - Apple Calendar on a Mac: **File**, then **New Calendar Subscription**. On an iPhone: **Settings**, **Calendar**, **Accounts**, **Add Account**, **Other**, **Add Subscribed Calendar**.

**New address** replaces an address, so the old one stops working and you add the new one in your calendar app again; **Turn off** stops it. Both ask first. The address is shown only until you leave the page; after that, **New address** is the only way to get one.

A space's row can be used only while you are a member of that space and can see its Calendar; an owner or the admin who is not a member gets no address for it. Leaving a space, or being taken out of it, ends your address for it, and so does deleting the space. When a space's Calendar is off, or you may not see it, its row says "Calendar is off in this <space>." The **Everything** row says "There are no events here you can add to a calendar app." while nothing you can see offers any.

If an owner turns **Private addresses** off while you have an address, its row reads "Private addresses are off in <environment> for now, so this address does not work.", with **Turn off** still offered. The address is kept, and works again when the owner turns the switch back on. A kept address that stopped working for another reason (the Calendar off in that space, say) shows that reason followed by "This address does not work for now."

An everything address holds the environment's events and those of the spaces you belong to, as you may see them each time it is read; a space's address holds that space's, as you may see them there. Events more than 90 days past are left out. Repeating events repeat, a Planner object with a date appears once (as its Calendar event), and each event links back to the Calendar.

**For owners:** a person's profile has the **Calendars** tab too, showing each of their addresses on or off with "Made … Last read …" and **Turn off**: "<name>'s private addresses: whether each is on and when their calendar app last read it. You can turn one off; they can make a new one." Manage > **Users** also marks who has an everything address, with **Turn off feed**. You never see anyone's address.

## Your other calendars in Chameleon

The other way round: show events from your own Google, Apple or other calendar in the Calendar, for you alone. It is
the first section of your profile's **Calendars** tab, **Your calendars, coming in**, while the owner has **Other calendars and busy
times** on (on the Calendar's configuration page) and the Calendar can show them. Members and owners have it; guests don't. Its line reads "Their events show in your Calendar, only to you. In a <space>, you can share when you are busy, never what you are doing." (sharing busy times is not built yet).

1. Find your calendar's private address. In Google Calendar: open **Settings**, pick the calendar, choose
   **Integrate calendar**, and copy the **Secret address in iCal format**. A `webcal://` address works too.
2. Under **Your calendars, coming in**, type a **Name** and paste the **Address**.
3. Add it. The address is read first, which can take up to 15 seconds; one that can't be read is refused with the
   reason.

You can add up to five. Each row shows its name, its host and "Read <time ago>" or what went wrong, with
**Refresh** (once a minute; sooner, the row says to try again in a minute) and **Remove** (which asks first). A calendar too complex to read is refused with "The calendar is too complex to read." The address is never shown again. They are read
again every 30 minutes.

When other calendars can't be used, the section says why, and what to do:

- **Other calendars and busy times** is off: "Other calendars are off in <environment>.", then where to turn it on
  (Manage > **Modules**, in the Calendar's configuration).
- The Calendar needs to be approved, turned on, updated or installed in Manage > **Modules**. When it needs to be
  installed, updated or approved and the switch is also off, the section names that step first, then the switch,
  since the switch can't be turned on until the step is done.
- The Calendar can't run: it was built for an older version of Chameleon and needs an update (from a newer copy on
  this server, or from its author), or a module it needs is off or needs an update itself.

An owner is told to do it; anyone else is told their owner needs to. Calendars you already added stay listed with
**Remove**. If your calendars can't be loaded at all, the section says "Your other calendars could not be loaded", with the reason (such as "the server didn't answer"), and asks you to reload the page.

The section reads its state again whenever you come back to the page, so after an owner approves or turns on the
Calendar in Manage (in another tab, or in this one before going back), the form appears without a reload. Your
calendars keep their rows, and the button you were on keeps its place, while it does.

## Light or dark

**Dark mode** in the menu under your picture (in the narrow layout, the sun and moon switch in the top bar's menu) changes
between light and dark at once, with no refresh. Your choice is kept on your account and follows you to your other
devices. Once you have used it, you keep your choice even when the owner changes the environment's default. A guest
has no switch and always sees the environment's default.

## Two-step sign-in

A second step after the password, if you or your owner want one: a six-digit code from an authenticator app on your phone, the standard kind that any such app makes.

- **Turning it on.** On your profile, under **Two-step sign-in**, choose **Turn on**: scan the square with the app (or type the key under it into the app), then type the six digits the app shows. The page then shows ten **recovery codes**, once: keep them somewhere safe. Each one signs you in a single time if the app is ever gone.
- **Signing in.** After your password, a page asks for the app's code. Tick **Remember this browser for 30 days** and that browser is not asked again for a month. **Use a recovery code instead** takes one of the saved codes, which is then spent.
- **A personal link** still gets the code step once you have one; it is the first step, not a way around the second.
- **Turning it off** asks for a code. If the environment requires it (below), it cannot be turned off.
- **Locked out.** Ask an owner: on your profile they can **Reset your second factor**, which signs you out everywhere and lets you set it up again. An owner locked out of their own account on a hosted server asks the host; on a single server, the operator turns on the lockout bypass (`ADMIN_MFA_LOCKOUT_BYPASS`) in the compose file, signs in on the password, and presses **Reset my second factor** on their profile (see the getting-started guide).
- **The rule for the whole environment** is one switch on Manage > Environment, under the sign-in page: **Require two-step sign-in for everyone**. Off (the default), anyone may set it up and is then asked; on, everyone must, from their next sign-in, which lands on the set-up page first; a session already open keeps working. Whether the server offers two-step sign-in at all is the operator's compose setting; when it does not, none of this appears.
