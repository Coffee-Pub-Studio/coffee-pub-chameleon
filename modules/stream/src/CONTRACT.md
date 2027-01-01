# Stream: the module's contract

**Audience:** whoever changes the Stream module, or the host conduits it stands on.

## What it is

Every player as a browser source for a streaming program: one box per player on a transparent background, the camera or their pictures, the talking and muted borders, the name plate, dimmed or tinted while they are away. Two surfaces:

- **The keyed page** (`surfaces.keyed`, path `view`): `/view/<key>?s=<access key>&kind=player|character`, one player's box. Opened by the streaming program, never by a person who is signed in; the access key stands in for the sign-in. Runs in the page, because the host draws the media into it.
- **The module's own page** (`surfaces.page`): the links for every player (Player and Character, each carrying the access key), and the key itself with show, copy and regenerate. Behind the `view_page` permission ("See the Stream page", off by default for members, moderators and guests; owners and the admin always have it; it `replaces` the old `links` permission, so each role keeps the choice it had). The links and the key show only for an owner or the admin, the only people the server hands the key to; anyone else sees "Only an owner or the admin sees the links, since each one carries the access key."

The link's shape, its query options and which pictures a box draws are the contract Coffee Pub Studio and every existing browser source rely on; they are documented in `documentation/api/api-obs-view.md` and must not change without that document changing.

## What it takes from the host

- `host.settings.get()` and `onChange`: the box settings (borders, plate, picture background, dim and tint), all environment-scope, declared in `module.json`. Portrait size is not one of them. It is the conference's, and arrives on `host.presence` as `pictureScale`.
- `host.presence.get()` and `onChange`: who is online, in which space (`space`, an aside's id while they are in one), whether an owner is online (`ownerOnline`) and which space the stream follows (`activeSpace`), the asides (each with its `origin` space and whether it is `private`), the reaction glyphs, and `pictureScale` (the conference's portrait size, which the participant box uses).
  That is what the access key reads (the keyed page, OBS). A signed-in page's `host.presence` is filtered by the viewer's spaces (server/presence-view.js): someone in an aside the viewer is not in, from a space they belong to, shows as that parent space with `aside: true`; `asidePrivate` says whether the aside is private; someone anywhere the viewer cannot see has `space: null` and `elsewhere: true`; and `activeSpace` is null when the stream follows a place the viewer cannot see. For the access key it is null only when no owner is in a space: the stream then follows nothing. While the person of a box is in no space, the box is on no call (`host.media.watch` with no space, `follow(null)`).
- `host.images.get(key, slot, { space })`: the pictures, per space set.
- `host.media.watch(key, { video, audio, space }, handlers)`: the read-only viewer connection the host keeps; `follow(spaceId)` when the roster says they moved.
- `host.access.key()` and `regenerate()` on the links page (the host asks before a new key is made).

Nothing here reaches the server directly; a keyed page has no session, and its api calls carry the key because the host's page put it there.

## Behaviour that must stay

- A private conversation is never watched: the box is not on its call (`host.media.watch` with no space; the server gives no viewer's token for one), so no camera, sound, talking or reactions, and it always reads as online and muted, whatever the settings.
- Aside dim and tint apply relative to the stream (`activeSpace`) only while an owner is online; the Aside overlay picture applies to whoever stepped away themselves.
- Dim and tint are independent and are not gated on a picture being there.
- The Character box never plays audio and never shows video; it subscribes to the microphone only to know who is talking.
- Which picture: the Participant box shows the Online picture (or the Offline one away from the call) from the space's own set, then the person's own, then the environment's Default Images, and only when none of those is set the person's profile photo (the real photo, never the initials plate). The Character box shows Character pictures only and never a profile photo.
- Older links with `mode=` keep working.
