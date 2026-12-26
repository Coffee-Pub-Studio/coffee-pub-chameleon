# Call Hotkeys Plan: keys that fire only when meant

**Audience:** Thomas, who decides; experience-design (the key handler in the space, the Profile section); server-development (the stored preferences and their check); bug-fixes (the first step, if Thomas runs it as a fix); content-manager (the user guides once built).

**Status:** Direction decided, 2026-12-20; the open questions below are not answered, and nothing is built. Thomas: "We need to revisit the single key hotkeys like M." Asked what is wrong with them, he chose **fire by accident**; asked for the direction, he chose **off by default, a list of every key, each one remappable** (the recommended option). Facts below are read as code only unless they say otherwise; nothing here was tried in a browser or a real call.

## What it is today

- **One handler.** `onKey()` in `public/space.js` (about line 9031) listens on the page's `document`, and on the document of the conference's own window and of the whole-app pop-out (`onWindow` and the pop-out code attach the same `onKey` and `onKeyUp`). It runs only while `body.in-space` is set, and returns when `typing(event)` says the key went to an `input`, `textarea`, `select` or a contenteditable element (it reads `composedPath()[0]`, so a field inside a module's shadow root counts).
- **The keys.** With no Ctrl, Cmd or Alt held: **M** microphone, **V** camera, **D** deafen, **C** the chat or the column, **L** the next tile view, **R** the reaction tray, **S** screen share (when the button shows), **F** full screen, **1** to **6** the first six reactions in the tray (`REACTION_KEYS`). Shift is not checked, so Shift+M also mutes.
- **The keys a person sets.** `prefs.muteKey` (Cmd or Ctrl+D), `prefs.camKey` (Cmd or Ctrl+E) and `prefs.pttKey` (Space, used only when Talk mode is Push to talk). They are checked before the letters and work alongside them. Push to talk is skipped while Space or Enter presses a focused control (`pressesControl`), and does nothing out of the call or while away.
- **Where they are stored.** On the account, as `callPrefs` (`server/store.js`: `DEFAULT_CALL_PREFS`, `sanitizeCallPrefs`, `HOTKEY_RE`), changed with `PATCH /api/me/call-prefs` (and `PATCH /api/users/:key/call-prefs` for an owner). The space copies `me.callPrefs` into `prefs` when it loads and also keeps `prefs` in the browser (`localStorage` key `app.call`); a guest has only the browser copy.
- **Where they are set.** Profile > Conference: three buttons of class `hotkey-input` (`cp-mute-key`, `cp-ptt-key`, `cp-cam-key`) in `public/profile.html`. `startHotkeyCapture()` in `public/profile.js` records the next key (Escape cancels) and saves it with `patchCallPrefs`. An owner looking at someone else's profile does not see these fields.
- **The shared helper.** `public/hotkeys.js`: `comboFromEvent`, `hotkeyMatches` and `formatHotkey`, with keys stored as strings like `Mod+KeyD` (Mod is Cmd on a Mac, Ctrl elsewhere).
- **Where the letters are named.** The tooltips "Full screen (F)", "Reactions (R, or keys 1 to 6)" and the microphone's "Push to talk: hold Space (M toggles)"; the call user guide's "Keys:" line (`userguide-call.md`); `plan-editor-window.md` and `userguide-modules.md` (the call's keys still work while an editor window is open).
- **Modules.** A bundled module runs in the page by default, inside a shadow root (`runModeOf` in `server/modules.js`, `startInPage` in `public/module-host.js`), so its key presses go on up to the page's `document`. A module in a sandboxed frame keeps its keys inside the frame; the page never hears them. The SDK has no way for a module to claim a key.
- **The Whiteboard's own keys.** About twenty single letters for its tools (V Select, R Rectangle, C Connector, D Diamond, S Frame, L Line, F Fill, M Marker, and more), active only while the board has the keyboard (`surface.addEventListener('keydown', ...)` in `modules/whiteboard/src/whiteboard.js`, listed in `userguide-whiteboard.md`, "Keyboard shortcuts").

## Why they fire by accident

Each cause, with the fix this plan proposes. All are read as code only.

1. **A module's own letter also reaches the call.** The Whiteboard calls `preventDefault()` on its tool letters but does not stop them, and `onKey()` never looks at `event.defaultPrevented`. So, as the code reads, picking the Select tool with **V** on a Whiteboard in the page also turns the camera on or off; **R** (Rectangle) opens the reaction tray, **D** (Diamond) deafens, **M** (Marker) mutes, **S** (Frame) starts a screen share, **F** (Fill) goes full screen. Any in-page module with letter keys does the same. Fix: the call ignores a key a module has already handled, and a single-character key whose path goes through a module is the module's (rule 2 under "Who gets a key").
2. **Focus is somewhere that takes typing but is not a field.** A map's canvas, the Whiteboard's surface, a list or a grid with type-ahead, a custom search box marked `role="combobox"` or `role="textbox"`. `typing()` sees none of these. Fix: `typing()` also counts the roles `textbox`, `searchbox` and `combobox`, and the module rule above covers the canvases.
3. **Focus is on nothing.** After a click on a blank part of the page, focus is on the page itself; a person who thinks they are in the chat's box and types "hello" cycles the tile view twice. No rule can tell this from a meant key. Fix: single-character keys are off by default (decided).
4. **A held key repeats.** `onKey()` does not check `event.repeat` for the toggles, so holding **M** flips the microphone on and off. Fix: a repeat does nothing except for push to talk (which already ignores it).
5. **Typing with an input method.** While a word is being composed (Japanese, Chinese, Korean), the key events carry `isComposing`. Inside a field `typing()` already stops them; the check is cheap and covers custom editors too. Fix: `isComposing` or `key === 'Process'` does nothing.

A module in a sandboxed frame cannot cause any of these, because its keys never leave the frame. The same holds the other way: the call's keys do nothing while such a module has the keyboard (see open question 5).

## Decisions

1. **The problem is that the keys fire by accident** (Thomas, 2026-12-20, chosen from the options).
2. **Off by default, a list of every key, each one remappable** (Thomas, 2026-12-20, the recommended option). The single-character keys do nothing until a person turns them on; the keys with Ctrl, Cmd or Alt keep working as they do; every key the call and the space use shows in one list where it can be changed or reset.

## Reuse check

What core has for each piece, and which of the three (CLAUDE.md, Reuse before building):

| Piece | What core has | Which | Why |
| --- | --- | --- | --- |
| Reading, matching and naming a key | `public/hotkeys.js` (`comboFromEvent`, `hotkeyMatches`, `formatHotkey`) | Use it, and extend it once | It is already the one format the page, the profile and the server share. It gains the list of actions and a matcher (below) so the space and the profile read one list instead of each keeping its own. |
| Storing the keys | `callPrefs` on the account, `sanitizeCallPrefs`, `HOTKEY_RE`, `PATCH /api/me/call-prefs`; the space's `prefs` and `syncCallPrefs` | Use it | The keys are already call preferences that follow the account. Two fields are added; no new route and no new store. `HOTKEY_RE` already accepts `Digit1` and `Space`. |
| Recording a key in Profile | `startHotkeyCapture()` and the `.hotkey-input` button in `public/profile.js` | Use it | It is on the same page. It takes an action id instead of a stored field name; no new widget. |
| The Profile section | `createSettingsPlace` (`public/settings-place.js`), the `sdk-section` and `sdk-field` pieces, the switch and segmented pieces | Use it | A new section in the existing settings place, drawn like the others. |
| Deciding whether a key went to a field | `typing()` and `pressesControl()` in `public/space.js` | Extend in place | Only the space page has call keys; nothing else would use it. |
| Knowing the key went through a module | The module's container (the shadow host `startInPage` makes) | Extend core once | The page marks every in-page module's container with one attribute so the key handler can see it on the event's path. If the container already carries a usable marker, the builder uses that instead. |
| A module claiming a key | Nothing in the SDK | Not built | On the lean for question 4, the module that has the keyboard wins without asking, so no `host.*` call is needed. If two modules later need remappable keys, that is filed as a `Core:` issue and planned, not copied. |
| The Whiteboard's tool keys | The Whiteboard's own handler | Not touched | See open question 6. |

## The contract (on the leans)

Everything below follows the leans in the open questions; a different answer changes the marked parts.

### The actions

One list, in `public/hotkeys.js` as `KEY_ACTIONS`, in this order, with the server keeping the same ids and defaults (a check holds the two equal). Each action has an id, the words a person reads, a group and up to two keys (question 2).

| Id | Words | Group | Default keys |
| --- | --- | --- | --- |
| `mic` | Microphone on or off | Call | Cmd or Ctrl+D, M |
| `camera` | Camera on or off | Call | Cmd or Ctrl+E, V |
| `pushToTalk` | Push to talk (hold) | Call | Space |
| `deafen` | Deafen | Call | D |
| `share` | Share your screen | Call | S |
| `reactions` | Open the reactions | Reactions | R |
| `react1` to `react6` | Send reaction 1 to 6 | Reactions | 1 to 6 |
| `column` | Collapse or open the column (the chat) | Layout | C |
| `view` | Next tile view | Layout | L |
| `fullscreen` | Full screen | Layout | F |

A **single-character key** is one with no Ctrl, Cmd or Alt (Shift alone does not count: Shift+M is still a letter). Push to talk is the exception: it is a single key on purpose, and it already works only when Talk mode is Push to talk, so it is not under the switch.

### The server half (server-development)

- `callPrefs.singleKeys`: a boolean, default `false`. False means a single-character key does nothing, whatever the list holds.
- `callPrefs.keys`: an object from action id to a list of 0 to 2 keys, each matching `HOTKEY_RE`. Sent whole: an action left out has its default; `[]` means no key. An unknown id, a third key or a bad key is dropped, as `sanitizeCallPrefs` drops a bad field today.
- Two actions may not share a key. A map that gives one key to two actions answers 400 with "That key is used twice." (The page never sends one; this guards the store.)
- `muteKey`, `camKey` and `pttKey` go: their keys move into `keys.mic`, `keys.camera` and `keys.pushToTalk` (question 1). No migration; stored test data falls back to the defaults.
- `DEFAULT_CALL_PREFS` carries both new fields, so `GET` of the person returns them like the rest.

### The space page (experience-design)

`onKey()` decides in this order, in every document it listens on (the page, the conference's own window, the whole-app pop-out):

1. Not in a space: nothing.
2. Typing: a field, a contenteditable element, `role` `textbox`, `searchbox` or `combobox`, or a key being composed (`isComposing`, `key === 'Process'`): nothing.
3. Push to talk, as today (in the call, Talk mode is Push to talk, not pressing a focused control).
4. The key already handled (`event.defaultPrevented`): nothing. A module's own keys win when it has the keyboard, including its Ctrl and Cmd keys (the Whiteboard's Cmd+D duplicates; it must not also mute).
5. Find the action whose keys match (`hotkeyMatches`). None: nothing.
6. A single-character key, and `singleKeys` is off: nothing. A single-character key whose path goes through a module's container: nothing (the module has the keyboard, even if it did not use that key).
7. A repeat (`event.repeat`): nothing.
8. Do the action and `preventDefault()`.

What a person sees:

- Each control names its current key, or none: the tooltip ("Full screen (Ctrl+Shift+F)", "Full screen" with no key) and `aria-keyshortcuts`, read from the list with `formatHotkey`. A key that is off because the switch is off is not named.
- A changed key takes effect the next time the space opens or reloads (question 8).
- A guest has no Profile: the defaults, so letters off, Cmd or Ctrl+D and +E on.

### Profile > Keys (experience-design)

- A new section in the Profile settings place: id `keys`, address `#keys`, label **Keys**, icon `keyboard`, lede "Keys for the call and the space." (question 7). Shown for the person's own profile; hidden when an owner opens someone else's (as their microphone settings are). When the conference is off for the environment, the Call and Reactions groups hide and Layout stays.
- At the top, a switch **Single-key shortcuts**, off, with the hint "Off: only keys with Ctrl (Cmd on a Mac) or Alt work, so a letter typed by mistake does nothing."
- Then the actions, in their three groups. Each row: the words, its keys (each a `.hotkey-input` button: click, then press a key; Escape cancels), a remove button beside each key, **Add a key** while it has fewer than two, and **Reset** (back to its defaults). At the foot, **Reset all keys**.
- While the switch is off, a single-character key in a row is shown dimmed, with "off" after it, so the list still says what it would be.
- **A key another action has:** taking it moves it, and the row says so: "Ctrl+D was Camera's. Camera has no key now." Nothing asks first.
- **A key the browser keeps:** refused in the field with "The browser keeps that key." The list: Tab, Shift+Tab, Escape, Enter, F5, F11, F12, and Cmd or Ctrl with W, T, N, Q, R, L, Tab, 0 to 9 (tabs), plus Alt+F4. (Page side only.)
- The three key fields leave Profile > Conference; Talk mode stays there, with one line under it: "Change the push-to-talk key in Keys." linking to `#keys`.

### Accessibility

WCAG 2.1 success criterion 2.1.4 (Character Key Shortcuts) asks that a single-character shortcut can be turned off, can be remapped to use Ctrl or Alt, or works only while its control has focus. The call's keys meet the first two (the switch, the list); a module's own letters meet the third (they work only while the module has the keyboard, enforced by step 6 above).

## Left to build, in order

1. **Stop the accidental keys (S; bug-fixes or experience-design; core).** In `onKey()`: steps 2, 4, 6 (the module part) and 7 of the order above, before any setting exists. The letters stay on for now. This is useful alone and fixes the Whiteboard clash. Checks: extend the stand-in in `tools/check-module-host.mjs` (it already runs push to talk) with a key from inside a shadow root that a handler marked handled, a letter from inside a module's container, a repeat, a composed key and a `role="combobox"` target; keep the `check-canvas.mjs` assertion on push to talk true.
2. **Store the keys (S; server-development; core).** `singleKeys` and `keys` in `callPrefs`, the defaults, the validation and the 400, and the three old fields removed. Check: the call-prefs cases in the server's existing checks, plus a check that the server's ids and defaults equal `KEY_ACTIONS`.
3. **Read the list (M; experience-design; core).** `KEY_ACTIONS` and a matcher in `public/hotkeys.js`; `onKey()` takes its keys from `prefs.keys` and `prefs.singleKeys` (step 5 and the switch half of step 6); the tooltips and `aria-keyshortcuts` from the list. From here letters are off by default. Checks: the stand-in again, with the switch on and off and a remapped key.
4. **Profile > Keys (M; experience-design; core, `public/profile.*`).** The section, the switch, the rows, the move-on-clash note, the browser's keys, Reset and Reset all; the fields leave Conference. Check: by hand in a browser on the local server (no call needed), and `npm run check:docs` is not affected.
5. **The words (S; content-manager).** The call guide's "Keys:" line, a Profile guide entry for Keys, the two editor-window lines that say "M to mute", the architecture note on `onKey()`, and the API note on `callPrefs`.

Steps 1 and 2 can be built in either order; 3 needs 2; 4 needs 3.

## Verify

- Step 1: by the stand-in check (key events dispatched through a shadow root on a stand-in page), and by hand on the local server: a Whiteboard on the canvas, press V on the board, the camera button does not change. Without LiveKit the camera and microphone do not really turn on, so only the button's state and the handler's call can be seen.
- Steps 2 and 3: by the checks, and by hand: switch off, M does nothing, Ctrl+D still changes the microphone button; switch on, M works; a key moved to another action works there.
- Step 4: by hand in the browser.
- Not checkable here: the keys in a real call (the microphone and camera really changing, push to talk heard by others), in the conference's own window and in the whole-app pop-out with real media, and on a tablet with a hardware keyboard. Those wait for a real LiveKit call.

## Not in scope

- **The Whiteboard's tool keys** (on the lean for question 6). They already work only while the board has the keyboard, which is what WCAG accepts for single-character keys, and step 1 stops them reaching the call. Making them remappable is the Whiteboard's own work, through its module agent.
- **A module in its own window** (`public/module.js`): it has no call keys today and gets none.

## Open questions

Each with a lean, marked as the planner's suggestion, not a decision.

1. **The three existing key fields.** (a) Fold `muteKey`, `camKey` and `pttKey` into the one `keys` map, no migration. (b) Keep them and add the rest beside them. *Lean (a): one list, one store; the product is not released, so the stored names may change.* Blocks step 2.
2. **Keys per action.** (a) Up to two (Ctrl+D and M for the microphone, as today). (b) One. *Lean (a): it keeps today's pairs, and a person can have one key that always works and one letter.* Blocks step 2.
3. **What "off" means.** (a) One switch, Single-key shortcuts, off by default; the letters stay in the list, dimmed. (b) No switch; the letter rows start empty and a person adds the letters they want. *Lean (a): one choice turns today's keys back on, and the list still shows what they would be.* Blocks step 3.
4. **Keys a module wants.** (a) The module with the keyboard wins, with no SDK call (steps 4 and 6). (b) A `host.keys` call so a module declares its keys and Profile > Keys lists them. *Lean (a): it fixes the clash with nothing new in the SDK; (b) only when a module asks for it.* Blocks step 1 only if (b).
5. **A module in a sandboxed frame.** Its keys never reach the page, so the call's keys do nothing while it has the keyboard. (a) Leave it. (b) The SDK passes Ctrl, Cmd and Alt keys from the frame up to the page. *Lean (a): bundled modules run in the page; revisit if someone misses it.* Does not block.
6. **The Whiteboard's tool keys.** (a) Out of scope. (b) In scope: remappable in the same list. *Lean (a), for the reasons under Not in scope.* Does not block.
7. **Where the list lives.** (a) Its own Profile section, Keys. (b) Inside Profile > Conference. (c) (a), and a **Keys** entry in the call's menu that opens it. *Lean (a): Layout keys are not the conference's, and the section shows when the conference is off.* Blocks step 4.
8. **When a change takes effect.** (a) The next time the space opens or reloads. (b) At once in every open tab. *Lean (a): it is how the other call preferences behave today.* Does not block.
