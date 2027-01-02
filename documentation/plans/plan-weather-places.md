# Weather From Typed Places Plan

**Audience:** Thomas decided the main points below; server-development builds the lookup and the route (core); experience-design builds the day header's words (core SDK); the Itinerary's module agent builds the module's part; content-manager updates the privacy notice.

**Status:** Planned, 2027-01-02, from issue #2386. Thomas: the weather on a trip must not depend on adding Places to the map. Thomas decided the main points the same day ("Decisions"); one point is taken on the lean, and the contract's details are the planner's. Nothing is built. Read as code only; no weather or place service was asked.

## What it is today

- A day's place is its first stop linked to a Maps Place, else the trip's main place (`destination`), else none (`weatherStopPlaces` and `weatherMainPlace`, `server/index.js`). Typed stays, stops and flights are never read.
- The main place is found only when Maps is on and its owner has chosen a place search. The first result is taken, whatever it is, and nobody is told which place it was.
- **Typed words already leave the server in one case:** the main place goes to that place search by itself, without anyone pressing search. The place search has no entry under **Service terms**, and the privacy notice speaks only of "the words you search for".
- The trip on the sandbox has the stay "Highland, Indiana" and flights with SFO and ORD. All four days answer `noPlace`, and the page draws nothing and gives no reason.
- What a trip holds (`modules/travel/src/travel-lib.js`): a stay or stop has free-text `place` (120 characters) and `address` (200), and `placeRef` only when linked; a journey has `from` and `to` in words, and a flight usually has the exact airport codes `fromCode` and `toCode`. Nothing checks or completes the words.

## The providers' terms, read 2027-01-02

| Source | What it says | What it means here |
|---|---|---|
| Photon, `photon.komoot.io` (the one Maps offers), [README](https://github.com/komoot/photon/blob/master/README.md), "Demo server" | "It is okay to also use this server in projects where you have very occasional searches to make. For anything else, please set up your own instance of photon." No availability guarantee. | Looking up every stay and stop of every trip by itself is not "very occasional". This is stricter than the "reasonable limits" Maps' setting and the terms of service quote today; both need correcting. The service's own front page could not be opened from here, so a person should read it before accepting. |
| Nominatim, `nominatim.openstreetmap.org`, [usage policy](https://operations.osmfoundation.org/policies/nominatim/) | At most 1 request a second; results cached; "Please do not submit personal data or other confidential material". | Not a way out: a stay can hold a home address. |
| GeoNames town list, [download page](https://www.geonames.org/export/) and [readme](https://download.geonames.org/export/dump/readme.txt) | A file, not a service. CC BY 4.0, commercial use allowed, credit required, no guarantee of accuracy. | The server can look towns up itself, so nothing typed leaves. |

Measured on the GeoNames `cities500` file: 238,238 towns, about 6 MB compressed with their Latin-alphabet other names. Memory use on a small server is not measured.

## What could leave the server

"Mum's, 14 Elm Road, Leeds" is a fair thing to type as a stay. It holds a person and a private address. So titles, notes and names of people are never read for weather, and this plan sends no stay, stop or flight anywhere. The weather service still gets only a position rounded to about 1 km, and the days.

## Decisions

Thomas's, 2027-01-02 unless dated otherwise.

1. **Weather must not depend on adding Places to the map.**
2. **The server finds places in its own town list.** Maps' search is asked only for the trip's main place, when the list does not know it ("Tuscany", "Yellowstone"). Why: Photon's public server allows only very occasional searches, and private addresses stay on the server. Not taken: the town list alone; Maps' search for everything.
3. **Several places with the same name: use the trip's clues, else ask.** The list has 13 towns called Highland, two of them in Indiana (22,936 people near Chicago, 4,489 beside Evansville), so a state does not always settle it. Here the flight into ORD gives the one near Chicago. With no clue there is no weather and the day asks "Which Highland?". Not taken: always the biggest; always ask.
   **Added the same day (Thomas, 2027-01-02): the obvious one is used.** When the trip gives no clue and one town is far bigger than all the others of its name (Paris, France; Lisbon, Portugal), it is used and **Not this one?** offers the others. Comparable towns (the Highlands) still ask, and so do clues that disagree, unless one of them points at the obvious one (the flight to Paris and the flight home to Chicago, near Paris, Illinois).
4. **Addresses: keep what was typed, show the match, let people correct it.** The person sees "Highland, Lake County, Indiana" and can pick another. Their words are never changed. This checks the town, not the street; full addresses are [plan-address-check](plan-address-check.md) (#2389). Not taken: suggesting towns while typing; checking full addresses with an outside service; separate boxes.
5. **A day with no weather shows a short reason, to people who can edit the trip** ("Which Highland?", "No place found"). A day too far ahead still shows nothing. Not taken: one line for the trip; nothing, as today.
6. Standing: **never a paid service**, and a service's terms are read first and accepted by a person in authority (Thomas, 2026-11-25, [plan-weather-part](plan-weather-part.md)).

## Taken on the lean

Not asked of Thomas; the project manager took the planner's lean on 2027-01-02, and he can change it.

- **Who lets the main place go to Photon:** the administrator accepts Photon's terms under **Service terms**, and the owner chooses Photon in Maps. Until both are done, weather sends it nothing; searching by hand in Maps is unchanged. An owner's own search address needs no acceptance. The town list needs no switch: it follows the Weather module. The other options were the owner's choice alone, as today, and a separate switch in the Weather module.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Forecast, cache, limits, credit | `server/weather.js`, `server/weather-providers/` | Use it |
| Airport positions | `server/airports.json` has codes and cities, no positions; its source file has them | Extend core once: `tools/build-airports.mjs` keeps `lat` and `lon` |
| Words to a town | Only a search of saved places and Photon (`server/geocode.js`); no town list | Extend core once: a town list beside it, used by every weather user |
| Main place | `weatherMainPlace` | Extend: town list first. The story strip and the Calendar gain with no change of their own |
| Terms | `server/service-terms.js`, `public/service-terms.js` | Extend: a third kind, place search |
| Where a module's days are | `cleanWeather`, `server/modules.js` | Extend: `words` |
| The day's weather and its popover | `host.ui.dayWeather`, `host.menu.show` | Extend the piece, with its Design System entry |
| Which fields hold the words, and keeping a pick | The Itinerary's own data | Build in the module |

## The contract

### What the module hands over

The Itinerary declares its fields and the server reads them as the person asking, leaving out hidden fields. The page sends no words, so agents get the same answer. This differs from the issue, where the module passes text. In `modules/travel/module.json`, beside `stops` and `main`:

```json
"words": [
  { "kind": "stay", "day": "date", "until": "checkOut", "text": ["address", "place"], "key": "placeKey" },
  { "kind": "stop", "day": "date", "text": ["address", "place"], "key": "placeKey" },
  { "kind": "journey", "day": "arrives", "orDay": "date", "code": "toCode", "text": ["to"], "key": "placeKey" }
]
```

`main` may also name `"confirmed": "placeKey"`, so a main place ("Paris") can be corrected too; its row is then the main's own stored key.

`placeKey` is new and optional: the place a person confirmed (`geonames:<id>`), never coordinates. Changing the words clears it. Rows come from the `stops` prefix; the list's order is the order tried.

### Which place a day gets

1. The day's first stop linked to a Place, as today.
2. A stay, from check-in up to but not including check-out.
3. A stop's typed place, the earliest first.
4. The arrival of that day's last journey: the airport code, else the city.
5. The trip's main place. Never the trip's title, which may be anything ("Dad's 60th").

If a row's words are not found, the next is tried. If they fit several towns and no clue settles it, the day stops there and asks.

### Matching

- A confirmed key wins, then an airport code. Text is split at commas; postcodes and street parts are ignored. A part must match a whole town name or other name, so "Hotel Roma" is not Rome. State and country parts, full or short, narrow it.
- "Nearest" uses only places already certain (a linked Place, an airport, a confirmed key, a single match), and only within 300 km. The 300 km is a starting value to tune.
- "Far bigger" (the builder's threshold, 2027-01-02): at least 100,000 people and at least 10 times as many as any other town of the name. Paris has 30 times the next, Lisbon 55; the two Highlands in Indiana differ 5 times. A town that only has the name in another language or as a former name (Lomé for "Rome", Bordeaux for "Porto") does not count against a big one really called that, unless it is itself 10 times bigger. A town taken this way is not a clue for other names. `OBVIOUS_PEOPLE` and `OBVIOUS_TIMES` in `server/weather-places.js`.

### The answer

`GET /api/modules/:id/weather` keeps its shape. Each day may add:

- `place`: `{ name, key, from }`, `from` being `linked`, `stay`, `stop`, `journey` or `main`.
- `others`: up to 5 `{ key, name }` with the same name, for a correction.
- `why`, with `noPlace`: `noWords`, `notFound` or `several`.

`read_weather` returns the same. A day's popover says "For Highland, Lake County, Indiana" and offers **Not this one?** with the others, to people who can edit. The credit gains "Town names: GeoNames, CC BY 4.0".

### Keeping answers and limits

- Town and airport lookups cost nothing outside and are not stored. At most 8 different places per answer, as now.
- A main place sent to Photon is remembered in memory for 30 days, or a day when not found (now 24 hours and 10 minutes). It is not written to disk, so a restart asks again. A failed ask is tried again after 10 minutes and is not taken as "not found".
- At most one automatic ask a second and 50 a day for the whole server. Photon publishes no number; these are ours.
- The limit of 30 weather asks per person and minute stays. A picture map still turns weather off.

### The privacy notice

Replace the Weather line in `documentation/legal/legal-privacy-notice.md` (content-manager, in the same release as the build):

> **Weather.** Our server works out the town from the place typed for a stay, a stop, a journey or the trip. That town's position, rounded to about a kilometre, and the days go to the Norwegian Meteorological Institute (MET Norway). If our server doesn't know the trip's main place, the words typed for it can go to Photon (photon.komoot.io) or a service the owner chose. Weather doesn't send other addresses you type. Nothing says who you are, unless you typed it as the trip's main place.

## Left to build, in order

1. **Town list and airport positions** (server-development, core): the build tool, the data file with its licence notice, the matcher. Measure memory and load time first; if too heavy for a small server, use towns over 1,000 people (about 4 MB).
2. **The declaration and the route** (server-development, core): `words`, the order, the clues, `place`, `others`, `why`.
3. **Photon under Service terms, and the limits** (server-development, core). Corrects the quoted terms in Maps' setting.
4. **The day header** (experience-design, core SDK): the place, the reason and the correction, with the Design System entry.
5. **The Itinerary** (module agent, patch bump): declares `words`, keeps `placeKey`, and asks again when typed places change (today only linked ones count, `weatherPlaces`).
6. **Privacy notice and guides** (content-manager).

## Verify

- Steps 1 to 3: `tools/check-weather.mjs` and `tools/check-geocode.mjs` with stand-in services. Cases: this trip gives the Highland near Chicago; without the flight it asks; a stay with a private address sends nothing out; a hidden field is not read; nothing goes to Photon before acceptance.
- Steps 4 and 5: the Design System checks, `npm run check:module -- travel`, and a look at phone width.
- Not checkable here: real answers from MET Norway and Photon, and a real phone. None of this needs a LiveKit call.

## What is not decided

Nothing here blocks the build.

- Whether the story strip and the Calendar should use the day's typed places when a trip has no main place. Until then they gain only from a better main place.
- Town names typed in other alphabets: left out of the first file to keep it small.
