# Address Check Plan

**Audience:** Thomas decides; server-development builds the lookup (core); experience-design builds the shared piece (core SDK); the Itinerary's module agent uses it; content-manager updates the privacy notice and the guide.

**Status:** Planned, 2027-01-02, from issue #2389. Thomas: help the user be accurate even if they don't know they need to; it is "not much of a travel tool if we don't deal with something as core as location". He is also worried it may spiral, so the first version has a fixed edge. He first chose Google's free amount, then switched to Geoapify the same day. Nothing is built. Terms were read on 2027-01-02 by software, not by a lawyer; no address service was asked and no account was made.

## What it is today

A stay or a stop keeps `address` as free text (200 characters, `modules/travel/src/travel-lib.js`). Nothing checks it, and nothing says so. [plan-weather-places](plan-weather-places.md) confirms the town only, so a wrong street or number in the right town passes.

## Decisions

Thomas's, 2027-01-02.

1. **Full addresses are checked with an address service.** Why: an invalid address on a trip would be horrible.
2. **The person picks the match; anything unconfirmed is marked "Not checked".**
3. **A small first version:** one service, stays and stops only, a map link, one shared core piece, no new map features. Why: so it does not spiral.
4. **The service is Geoapify, on its free plan.** It replaces Google. The standing rule holds: never a paid service (2026-11-25).
5. **A hard cap, and never ask for the same address twice.** Said when the choice was Google; kept.

## What Geoapify says

Read in its [pricing](https://www.geoapify.com/pricing/), [pricing details](https://www.geoapify.com/pricing-details/), [getting started](https://www.geoapify.com/get-started-with-maps-api/), [terms](https://www.geoapify.com/terms-and-conditions/), [privacy policy](https://www.geoapify.com/privacy-policy/) and [geocoding documentation](https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/).

- **Cost:** free, no payment card. 3,000 credits a day, and one address lookup is **one credit**. At most 5 lookups a second.
- **Over the limit:** lookups may be refused. "The Free plan is never charged." Their limit is soft, and an account that keeps going over may be blocked, so we hold our own.
- **Commercial use:** allowed on the free plan, in production. An older line in the terms (version 5, February 2024) adds "with some limitations"; the pricing and getting started pages name only the limits and the credit.
- **Credit:** a "Powered by Geoapify" link and "© OpenStreetMap contributors", near the results. OpenStreetMap's credit stays with kept answers too.
- **Keeping answers:** allowed, with no time limit given.
- **Maps:** nothing in the terms stops results showing on or near another service's map.
- **Personal data:** nothing in the terms forbids sending it, so a private home may be checked. They keep each request, generally no longer than 24 hours when it succeeds. Servers are in the EU; requests pass through Cloudflare. A data processing agreement can be asked for.
- **The key** can go in a header, `x-api-key`. Their specification advises this between servers, because web addresses get logged.
- **Accounts:** all free projects in one account share the 3,000. Making more accounts to get more is against the terms.

## The first version, and nothing more

- The **address** field of a stay and of a stop.
- One lookup when the person finishes typing it. Up to 5 matches; they pick one, or it stays "Not checked".
- The mark wherever that address shows, and **Open in maps**.

**Out of scope.** Each needs its own yes from Thomas:

- flights and other journeys (flights have exact airport codes), and the trip's main place
- suggestions while typing, and finding a hotel by name when there is no address
- checking that the hotel is really there, or matches the booking
- checking a trip's old addresses in bulk
- warning that an address is far from the rest of the trip
- Places, booking imports, Calendar and other modules
- pins, routes or anything new on a map, though the terms would allow it
- a second service, or paying for more
- weather using the checked address (see "Later")

**Build size:** four small try builds (steps 2 to 5), after a trial. One adapter, two small routes, one SDK piece, one stored field, two small server files. If a step needs more, it stops and comes back to Thomas.

## The hard cap

- **2,500 lookups in any 24 hours,** for the whole server, under the free 3,000. Counting any 24 hours means it does not matter when their day starts, which they don't say.
- The count goes up before each ask, so a failed ask counts. It is kept on disk, so a restart does not clear it. If it can't be read or written, nothing is asked.
- At most 4 a second for the server, and 50 a day for one person, so nobody uses it all.
- No setting raises it. Nothing else should use the same Geoapify account.

**When the cap is reached:** the address saves as always and says "Not checked". Opened, it says "No more address checks right now. Try again tomorrow." Nothing is sent later by itself.

## Never the same address twice

Geoapify lets us keep answers, so this holds fully:

- **On the stay or stop:** the pick, until the address changes. Showing it, printing it or opening the map link asks nobody.
- **In the environment:** every answer, "nothing found" included, under a keyed hash of the typed text. Closing the matches and coming back, a second person, or another trip with the same address all get the kept answer. Each person still picks for themselves.
- A failed ask has no answer, so it may be asked again.
- **Lean, not asked:** a kept answer nobody has used for 12 months is deleted, because it can hold a private address. That is the only way the same address could be asked again.

## What a person sees

| Case | What it shows | What they can do |
|---|---|---|
| Picked, exact building or named place | Their address; "Checked" and the matched address when opened | **Open in maps** opens the exact spot |
| Matches waiting | "Not checked", and the matches, each in full with its country | Pick one, or **Keep mine, not checked** |
| Only the street or town found | "Not checked", and "We found the street, not this number" | Correct it, or keep it |
| Nothing found | "Not checked", and "No match for this address" | The same |
| Off, down or at the cap | "Not checked" | Try later; saving is never stopped |

- "Checked" means the address is on the service's map and a person picked it, not that the hotel is there. Geoapify uses open data, which may lack some house numbers. The word is never "Verified".
- Their own words stay and are never replaced. Changing the address clears the check.
- The mark shows on the card, in print and on shared pages, and agents read it. It is in words, never colour alone.
- Only people confirm. An address an agent writes is "Not checked" and is not sent.
- The matches open in the shared dialog, with both credits under them. The credits show again wherever the matched address does.
- **Open in maps** for an unchecked address searches for the words, as today, with the mark beside it.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Asking an outside service safely | `getOnce` and `publicAddresses` (`server/link-preview.js`); it sends no extra headers today | Extend once: a header for the key. The key never follows a redirect |
| The adapter | The shape of `server/weather-providers/` | Use it: `server/address-providers/geoapify.js` |
| Counting asks | `AutoAsks` (`server/place-searches.js`), in memory, with fixed numbers | Extend once: its numbers and a file are handed in |
| Place search | `server/geocode.js` (Photon) | Not used: it does not say how sure it is, and its public server is for very occasional searches |
| Terms | `server/service-terms.js`, `public/service-terms.js` | Extend: an `addresses` kind beside `places` |
| The key | `server/connections.js`, `public/connections.js`: kept in compose, the console shows Set up or Not set up (Thomas, 2027-01-01) | Extend: one entry, `GEOAPIFY_API_KEY` |
| Limits | `server/module-limits.js` | Extend: an `address` limit |
| Map link | `host.util.geo.mapsLink` and `mapsSearch` | Use them |
| The mark and the matches | The shared dialog; no address piece | Extend core once: `host.ui.addressCheck`, with its Design System entry |
| Keeping the pick | The Itinerary's own stays and stops | Build in the module |

## The contract

**Check.** `POST /api/modules/:id/address-check` with `{ text }`, for a module that declares `"address": true`; the asker needs `write` and may not be an agent.

```text
{ configured, state, credit, matches: [{ key, line, country, lat, lng, exact }] }
```

`state` is `matches`, `none` or `capped`. `{ configured: false }` when off. 429 over 10 a minute per person. 502 when Geoapify fails.

**Confirm.** `POST /api/modules/:id/address-check/confirm` with `{ text, key }` answers the `addressCheck` to store. The server takes only an exact match from its kept answer for that text.

`exact` is true for a building or a named place that Geoapify calls a full match with high confidence. Their own example accepts 0.95; the trial sets ours.

**What is sent,** from our server to `https://api.geoapify.com/v1/geocode/search`: the address text, a limit of 5, and the key in `x-api-key`. Never the title, place name, dates, booking, trip or who asked. An address can still name someone ("c/o Anna Smith").

**What is kept:**

- On the stay or stop: `"addressCheck": { "key": "...", "line": "...", "lat": 0, "lng": 0, "credit": "© OpenStreetMap contributors", "at": "..." }`.
- `address-checks.json`, per environment: the keyed hash, the matches, when it was last used.
- `address-usage.json`, for the whole server: the times of the last 24 hours' asks.
- No log line holds an address or the key.

**Who turns it on.** Taken on the lean, not asked: the administrator sets the key and accepts Geoapify's terms under **Service terms**; each owner then turns on **Check addresses**, off at first because addresses leave the server. While it is off, addresses say "Not checked".

**Privacy notice,** new line (content-manager, in the same release):

> **Address checks.** If the owner turns this on, an address you type for a stay or a stop, including a private home, goes to Geoapify to look for a match. They get the address, not your account or your internet address. They say they generally keep it for no longer than 24 hours. We keep the matches so that we don't ask again, and delete them after a year without use.

## What Thomas does at Geoapify

1. Sign up at [myprojects.geoapify.com](https://myprojects.geoapify.com/) with an email, Google or GitHub. No card is asked for. One account only.
2. Press **Create project** and name it for the server. Its first API key is made with it.
3. Under **API keys**, restrict the key to the server's internet address, if the page offers it. Their guide mentions restrictions for server keys but does not show which.
4. Put the key in the server's compose file as `GEOAPIFY_API_KEY`, and restart. **Never paste it into a chat, an issue or a pull request.** Once step 2 is built, the admin console says Set up and never shows the key.
5. Once step 2 is built, read and accept the terms under **Service terms**.

If the key ever gets out, make a new one there, change the compose file, then remove the old one. Anyone else who runs their own server makes their own account.

## Left to build, in order

1. **Trial.** Server-development runs a small script on a server that has the key: 20 public addresses (hotels, restaurants) in the countries Thomas travels to, some with a wrong number put in on purpose. Count right, street only, wrong and missing, and whether wrong numbers are caught. Thomas sees the result before step 2.
2. **The adapter, routes, cap, kept answers, key and terms** (server-development, core).
3. **The shared piece** (experience-design, core SDK).
4. **The Itinerary** (module agent, patch bump).
5. **Privacy notice and guide** (content-manager), before anyone turns it on.

## Later

**Weather could use a checked address.** Geoapify's terms allow it: the checked address would give that day's position ahead of the town list, rounded to about 1 km, and a linked Place would still win. One small core change, only if Thomas asks. Until then weather uses its own town list.

## Verify

- Step 2, with a stand-in service: the request holds only the address, the limit and the key, and the key is in the header, never in the web address; ask 2,501 is never made, also after a restart; a counter that can't be read means no ask; the same text from a second person or trip makes no ask; an inexact match can't be confirmed.
- Steps 3 and 4: the Design System checks, `npm run check:module -- travel`, phone width, print and a shared page; changing an address clears the check; an agent cannot set it.
- Not checkable here: real answers, until there is a key. None of this needs a LiveKit call.

## What is not decided

Nothing blocks the trial but the key. Its result may change the confidence we ask for, or show that Geoapify is not good enough in some countries.

## Options not taken, read 2027-01-02

- **Google, free amount only** (Thomas's first choice, replaced). Its Geocoding API gives 10,000 free lookups a month but needs a billing account. Its [terms](https://cloud.google.com/maps-platform/terms) forbid giving it users' personal information, which a private home can be; forbid using results "with or near a non-Google Map"; and do not let its addresses be kept in place of a second ask. Its Address Validation API is stricter but covers about 40 countries.
- **Stadia Maps:** [$80 a month](https://stadiamaps.com/pricing/) to keep answers. Thomas: for that he would look for a service that also gives other data we need.
- **LocationIQ:** 5,000 a day free, but answers may be kept [only 48 hours](https://locationiq.com/tos).
