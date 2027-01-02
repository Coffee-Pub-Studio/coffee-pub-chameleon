# Weather From Typed Places Plan

**Audience:** Thomas decides the five questions below; server-development builds the lookup and the route (core); experience-design builds the day header's words (core SDK); the Itinerary's module agent builds the module's part; content-manager updates the privacy notice.

**Status:** Draft, 2027-01-02, from issue #2386. Thomas: the weather on a trip must not depend on adding Places to the map. Everything except "Decisions" is a suggestion. Read as code only; no weather or place service was asked.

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

"Mum's, 14 Elm Road, Leeds" is a fair thing to type as a stay. It holds a person and a private address. So titles, notes and names of people are never read for weather, and the lean below sends no stay, stop or flight anywhere. The weather service still gets only a position rounded to about 1 km, and the days.

## Decisions

1. **Weather must not depend on adding Places to the map** (Thomas, 2027-01-02).
2. Standing: **never a paid service**, and a service's terms are read first and accepted by a person in authority (Thomas, 2026-11-25, [plan-weather-part](plan-weather-part.md)).

## Questions for Thomas

### 1. How should the server find the place?

- **Our own town list, then Maps' search for the trip's main place only (lean).** Towns and airports are found on the server. Only a main place the list does not know ("Tuscany", "Yellowstone") goes out, as it does today. Costs a 6 MB file to refresh now and then.
- **Our own town list only.** Nothing typed ever leaves. Regions and parks get no weather until someone types a town, which some main places get today.
- **Maps' search for everything.** Least to build and knows street addresses. Private addresses leave, it goes past what Photon's public server allows, and it works only where Maps' search is on.

### 2. Who turns it on?

The town list needs no switch of its own: it follows the Weather module. This question is about the main place going out.

- **The administrator accepts Photon's terms, and the owner chooses it in Maps (lean).** Photon joins the **Service terms** list. Until it is accepted, weather sends it nothing; searching by hand in Maps is unchanged. An owner's own search address needs no acceptance.
- **The owner's choice in Maps is enough,** as today.
- **A separate switch in the Weather module,** off at first. Clearest to an owner, one more setting.

### 3. What if several places have the same name?

The list has 13 towns called Highland, and two of them are in Indiana (22,936 people near Chicago, 4,489 beside Evansville). So a state alone does not always settle it.

- **Use the trip's clues, else ask (lean).** The state or country typed, then the town nearest to where the trip is otherwise known to be (here, the flight into ORD gives the one near Chicago). With no clue, no weather, and the day says "Which Highland?".
- **Always take the biggest.** Always an answer, sometimes the wrong town's weather.
- **Always ask** when there is more than one. Never wrong, more work for people.

### 4. How should addresses be checked and completed?

- **Keep what was typed, show what we took it for (lean).** The person sees "Highland, Lake County, Indiana" and can pick another. Their words are never changed; a pick is kept as a place key. Checks the town, not the street.
- **Suggest towns while typing,** from the same list, never forced. Fewer wrong matches from the start; more to build, in the shared SDK. It can follow the first option later.
- **Check the full street address with an outside service.** The only one that proves an address is real. Every address leaves the server, and Photon's public server does not allow this much use, so it needs a service of our own (about 95 GB of disk and 64 GB of memory for the world, by Photon's README).
- **Separate boxes for street, town, state and country.** Exact, but slower to fill in and awkward for pasted bookings.

### 5. What should a day with no weather show?

- **A short reason on that day, only when someone can fix it (lean).** "Which Highland?" or "No place found", shown to people who can edit the trip. A day too far ahead still shows nothing.
- **One line at the top of the trip.** Quieter; less clear which day it means.
- **Nothing,** as today.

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

This follows the leans; a different answer above changes the part it names.

### What the module hands over

The Itinerary declares its fields and the server reads them as the person asking, leaving out hidden fields. The page sends no words, so agents get the same answer. This differs from the issue, where the module passes text. In `modules/travel/module.json`, beside `stops` and `main`:

```json
"words": [
  { "kind": "stay", "day": "date", "until": "checkOut", "text": ["address", "place"], "key": "placeKey" },
  { "kind": "stop", "day": "date", "text": ["address", "place"], "key": "placeKey" },
  { "kind": "journey", "day": "arrives", "orDay": "date", "code": "toCode", "text": ["to"], "key": "placeKey" }
]
```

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

> **Weather.** Our server works out the town from the place typed for a stay, a stop, a journey or the trip. That town's position, rounded to about a kilometre, and the days go to the Norwegian Meteorological Institute (MET Norway). If our server doesn't know the trip's main place, the words typed for it can go to Photon (photon.komoot.io) or a service the owner chose. Other addresses you type are not sent. Nothing says who you are, unless you typed it as the trip's main place.

## Left to build, in order

1. **Town list and airport positions** (server-development, core): the build tool, the data file with its licence notice, the matcher. Measure memory and load time first; if too heavy for a small server, use towns over 1,000 people (about 4 MB).
2. **The declaration and the route** (server-development, core): `words`, the order, the clues, `place`, `others`, `why`.
3. **Photon under Service terms, and the limits** (server-development, core). Needs questions 1 and 2. Corrects the quoted terms in Maps' setting.
4. **The day header** (experience-design, core SDK): the place, the reason and the correction, with the Design System entry.
5. **The Itinerary** (module agent, patch bump): declares `words`, keeps `placeKey`, and asks again when typed places change (today only linked ones count, `weatherPlaces`).
6. **Privacy notice and guides** (content-manager).

## Verify

- Steps 1 to 3: `tools/check-weather.mjs` and `tools/check-geocode.mjs` with stand-in services. Cases: this trip gives the Highland near Chicago; without the flight it asks; a stay with a private address sends nothing out; a hidden field is not read; nothing goes to Photon before acceptance.
- Steps 4 and 5: the Design System checks, `npm run check:module -- travel`, and a look at phone width.
- Not checkable here: real answers from MET Norway and Photon, and a real phone. None of this needs a LiveKit call.

## What is not decided

- The five questions. 1 and 3 block step 2; 2 blocks step 3; 4 and 5 block steps 4 and 5. Step 1 is needed unless question 1 goes to Maps' search for everything.
- Whether the story strip and the Calendar should use the day's typed places when a trip has no main place. Until then they gain only from a better main place.
- Town names typed in other alphabets: left out of the first file to keep it small.
