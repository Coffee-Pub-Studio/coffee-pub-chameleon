# Pictures API

**Audience:** a developer calling the routes that set, remove and read the pictures: a person's photo and call background, the pictures OBS shows, the environment's icons and sign-in background.

Each route was read from `server/index.js` and `server/studio.js`. None was called live for this page. The slot names and sets are in `server/store.js`.

## Slots

A person's pictures are kept in slots:

| Slot | Is |
|---|---|
| `profile` | The person's photo. |
| `background` | A still behind their own camera in a call. |
| `player`, `playerOffline`, `playerTalking`, `playerMuted`, `playerAside`, `playerPrivate` | The pictures for the Participant box in OBS. |
| `character`, `characterOffline`, `talking`, `muted`, `characterAside`, `characterPrivate` | The pictures for the Character box. |

The environment keeps three sets of its own: the site images (`icon`, `icon-dark`, `background`: the light and dark icon and the sign-in background), the guest set and the default set (each the six Participant slots).

Every upload is the raw image as the request body, with `Content-Type` `image/png`, `image/jpeg`, `image/gif` or `image/webp`, at most 20 MB. The write is also refused when the environment has used its storage (403 `This environment has used its <size> of storage.`). A wrong type, an empty body or an unknown slot is a 400 with the sentence (`PNG, JPEG, GIF or WebP only`, `empty upload`, `unknown image slot`). A new picture replaces the old one in that slot.

What is kept is read from the bytes, never from the declared type: a file that is not a whole PNG, JPEG, GIF or WebP is a 400 with a sentence (`that kind of file is not accepted here`, `this is not a whole JPEG picture`). What rides along in a picture is taken out (the camera, the time, where it was taken, comments, anything after the picture's end); a turned photo keeps its turn, and its colour profile stays. One made of more than 100,000 parts is refused (400 `that picture is made of too many parts`). One person may have 4 pictures being checked at once; one more is a 429 (`You sent too many pictures at once; try again in a moment.`).

## A person's own pictures

Needs a session (401 `sign in first`) and the **Images** permission for that slot in the person's role (Manage, Roles). By default the profile photo and call background are on.

| Route | What it does |
|---|---|
| `PUT /api/me/images/:slot` | Sets the picture. 200 `{ ok: true }`. 400 `unknown image slot`, 403 `your role can't change that image`. |
| `DELETE /api/me/images/:slot` | Removes it. 200 `{ ok: true }`. Same refusals. |
| `PUT /api/me/spaces/:spaceId/images/:slot` | Sets the person's picture for one space they are in, which stands in for their own there. 200 `{ user }` (the person as they see themselves). 403 `not a member of that space`, and the refusals above. |
| `DELETE /api/me/spaces/:spaceId/images/:slot` | Removes it. 200 `{ user }`. |

## Another person's pictures

Owners and the admin set these for someone else. They are not limited by the role's Images permission.

| Route | What it does |
|---|---|
| `PUT /api/users/:key/images/:slot` | Sets the picture. 200 `{ user }`. 404 `no such user`, 400 as above. |
| `DELETE /api/users/:key/images/:slot` | Removes it. 200 `{ user }`. |
| `PUT /api/users/:key/spaces/:spaceId/images/:slot` | Sets the person's picture for one space. 200 `{ user }`. 404 `no such space` or `no such user`. |
| `DELETE /api/users/:key/spaces/:spaceId/images/:slot` | Removes it. 200 `{ user }`. |

Owners and the admin get 401 `sign in first` without a session and 403 `owners only` without the role.

## The environment's pictures

Owners and the admin only, with the same refusals as above.

| Route | What it does |
|---|---|
| `PUT /api/settings/:image` | `:image` is `icon`, `icon-dark` or `background`. Sets it. 200 `{ settings }` (the environment's branding). 404 `unknown image`. |
| `DELETE /api/settings/:image` | Removes it. 200 `{ settings }`. |
| `PUT /api/settings/guest-images/:slot` | `:slot` is one of the six Participant slots (404 `unknown image slot` otherwise). The picture every guest shows, since a guest has none of their own. 200 `{ ok: true }`. |
| `DELETE /api/settings/guest-images/:slot` | Removes it. 200 `{ ok: true }`. |
| `PUT /api/settings/default-images/:slot` | The Default Images set: what a member shows when they and their space have set nothing. 200 `{ ok: true }`. |
| `DELETE /api/settings/default-images/:slot` | Removes it. 200 `{ ok: true }`. |

## Reading a picture

| Route | Who | What it does |
|---|---|---|
| `GET /img/site/icon` (and `/favicon.ico`) | Anyone | The environment's icon, else the product's mark. Not cached. |
| `GET /img/site/icon-dark` | Anyone | The dark icon, for a dark page. 404 until one is set. |
| `GET /img/site/background` | Anyone | The sign-in background. 404 until one is set. |
| `GET /img/guest/:slot` | A signed-in person, a stream key or a guest | The guest set's picture. Without one, the `player` slot answers a plain generic picture (not with `?fallback=none`); any other slot is 404. An unknown slot is read as `player`. 403 for anyone else. |
| `GET /img/default/:slot` | The same | The default set's picture, for previewing it. 404 when unset or the slot is unknown. |
| `GET /about/studio-logo` and `/about/studio-logo-dark` | Anyone | The studio's logo for the About page, from the files the server's `STUDIO_LOGO_FILE` and `STUDIO_LOGO_DARK_FILE` settings name (one stands in for the other). 404 `There is no studio logo.` when none is set. Cached for an hour. |
