# Address Check Plan

**Audience:** Thomas decides; server-development builds the lookup (core); experience-design builds the shared piece (core SDK); the Itinerary's module agent uses it; content-manager updates the privacy notice, the terms and the guide.

**Status:** Planned, 2027-01-02, from issue #2389. Thomas: help the user be accurate even if they don't know they need to; it is "not much of a travel tool if we don't deal with something as core as location". He is also worried it may spiral, so the first version has a fixed edge. Nothing is built. Google's terms were read on 2027-01-02 by software, not by a lawyer; no address service was asked and no account was made.

## What it is today

A stay or a stop keeps `address` as free text (200 characters, `modules/travel/src/travel-lib.js`). Nothing checks it, and nothing says so. [plan-weather-places](plan-weather-places.md) confirms the town only, so a wrong street or number in the right town passes.

## Decisions

Thomas's, 2027-01-02.

1. **Full addresses are checked with an address service.** Why: an invalid address on a trip would be horrible.
2. **The person picks the match; anything unconfirmed is marked "Not checked".**
3. **A small first version:** one service, stays and stops only, a map link, one shared core piece, no new map features. Why: so it does not spiral.
4. **Start with Google, its free amount only, with a hard cap.** This fits the standing rule "never a paid service" (2026-11-25) only while nothing past the free amount is ever asked.
5. **Never ask for the same address twice.**
6. **Not Stadia Maps.** For $80 a month he would look for a service that also gives other data we need.

## Google's terms against these decisions

Read in Google's [terms](https://cloud.google.com/maps-platform/terms), [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) and [geocoding policies](https://developers.google.com/maps/documentation/geocoding/policies). A billing address in the European Economic Area has [different terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms).

1. **Private homes may not be allowed.** Terms 4.4(c): the customer "will not provide to Google (1) any End User's personally identifiable information; or (2) any European End User's Personal Data". A hotel's address is neither. Someone's own home can be. We send less (see "What is sent"), but software can't tell a home from a hotel for certain. **Get Google's or a lawyer's answer before step 2.**
2. **"Never twice" holds, with two gaps.** The place id may be kept for good, so a checked address is never asked again. Google's addresses may not be kept in place of a second call, nor shown to other users. So:
   - someone who closes the matches without picking can't get them back without a second ask;
   - a second person typing an address nobody has confirmed causes a new ask.
3. **Google's results may not be used "with or near a non-Google Map".** Our Maps module is one. See "On our screens".

## Which Google service

**The Geocoding API (version 4), not Address Validation.** This is the planner's choice, on these facts:

| | Geocoding | Address Validation |
|---|---|---|
| Free each month | 10,000 | 5,000 |
| After that, per 1,000 | $5 | $17 |
| Countries | No country list found; the trial tests this | [About 40](https://developers.google.com/maps/documentation/address-validation/coverage); India and Japan in preview. Greece, Turkey and Thailand are not listed |
| Answer | Usually one match, sometimes several | One corrected address |
| How sure it is | Exact building or not, and whether only part matched | Each part of the address |
| US postal service | Nothing in its terms | May get our name and address, and the address typed, if a made-up US address is sent |

Address Validation is the stricter check. It loses because a trip goes anywhere, and because people do type wrong US addresses. Places (autocomplete) is for suggestions while typing, which are out of scope.

## The first version, and nothing more

- The **address** field of a stay and of a stop.
- One lookup when the person finishes typing it. They pick a match, or it stays "Not checked".
- The mark wherever that address shows, and **Open in maps**.

**Out of scope.** Each needs its own yes from Thomas:

- flights and other journeys (flights have exact airport codes), and the trip's main place
- suggestions while typing, and finding a hotel by name when there is no address
- checking that the hotel is really there, or matches the booking
- checking a trip's old addresses in bulk
- warning that an address is far from the rest of the trip
- Places, booking imports, Calendar and other modules
- pins, routes or anything new on a map
- a second service, or paying for more
- weather using the checked address: it stays on our own town list, and we keep no position from Google

**Build size:** four small try builds (steps 2 to 5), after a trial. One server folder, one route, one SDK piece, one stored field, two small server files. If a step needs more, it stops and comes back to Thomas.

## The hard cap

Two locks, either of which alone keeps us inside the free 10,000 a month:

1. **Our own counter: 250 a day,** at most 7,750 in a month, for the whole server. It is raised before each ask, so a failed ask counts too. Days change at midnight Pacific time, as Google's do. It is kept on disk; if it can't be read or written, nothing is asked. One person may ask 30 a day, so nobody uses it all.
2. **Google's own daily limit: 300,** set in their console, at most 9,300 in a month. Google then refuses, even if our counter is wrong. Google advises this method, and a limit slightly under the free amount because its limit and its billing can differ.

There is no setting to raise ours. Google can change the free amount, so the administrator checks it now and then. The free amount appears to be counted per billing account, so nothing else should use Geocoding on that account.

**When the cap is reached:** the address saves as always and says "Not checked". Opened, it says "No more address checks today. Try again tomorrow." Nothing is queued or sent later by itself.

**A billing account is required,** even for free use. Expect Google to ask for a payment card. Budget alerts only send a message; they stop nothing.

## Never the same address twice

- **Checked** is our own record: this person confirmed this text on this day, and Google's place id. It lasts until the address changes. Showing it, printing it or opening the map link never asks Google.
- **The same text again in this environment** (another trip, a copied stay): if someone confirmed it before, it is "Checked" at once, with the same place id. The server looks it up by a keyed hash, not the text.
- **Asked but not picked:** kept on the stay as "asked". It is not asked again until the address changes.
- **Google's answer is not stored at all,** though some of it may be kept for 30 days. It is on the person's screen while they choose, then gone.
- **Their own words are always kept** and are what everyone sees. Google's spelling is not copied in, so there is no "use this address" button; the person fixes the words themselves, and that is a new address.

## What a person sees

| Case | What it shows | What they can do |
|---|---|---|
| Picked, exact building | Their address; "Checked" when opened | **Open in maps** opens that exact place |
| Matches waiting | The matches, each in full with its country | Pick one, or **Keep mine, not checked** |
| Only part matched, or only the street | "Not checked", and "Google found the street, not this number" | Correct it, or keep it |
| Nothing found | "Not checked", and "No match for this address" | The same |
| Closed without picking | "Not checked" | Change the address to check it again |
| Off, down or at the cap | "Not checked" | Saving is never stopped |

- "Checked" means Google's map has the address and a person picked it, not that the hotel is there. The word is never "Verified".
- The mark shows on the card, in print and on shared pages, and agents read it. It is in words, never colour alone.
- Only people confirm. An address an agent writes is "Not checked" and is not sent.

### On our screens

- **The matches open in a dialog over the page,** with the Google Maps logo beside them (16 to 19 px high, unchanged, readable on light and dark themes). No map of ours is in it.
- **No Google result is ever drawn on, listed beside or saved into our Maps module or Places.** Turning a checked stay into a Place uses the person's own words.
- **Once picked, nothing of Google's stays on the page,** so the trip needs no logo and can sit beside our map. Whether a dialog over a canvas that has our map counts as "near" is a second question for Google.
- **Open in maps** for a checked address is a [Google Maps link](https://developers.google.com/maps/documentation/urls/get-started) with the person's words and the place id. It needs no key and costs nothing. An unchecked address uses today's search link, with the mark beside it.

## Reuse check

| Piece | What core has | Which |
|---|---|---|
| Asking an outside service safely | `getOnce` and `publicAddresses` (`server/link-preview.js`); the adapter shape of `server/weather-providers/` | Use them: `server/address-providers/`, one adapter |
| Place search | `server/geocode.js` (Photon) | Not used: it does not say how sure it is, and it keeps what it finds, which Google forbids |
| Terms | `server/service-terms.js`, `public/service-terms.js` | Extend once, with the place kind plan-weather-places also needs |
| The key | `server/connections.js`, `public/connections.js`: kept in compose, the console shows Set up or Not set up (Thomas, 2027-01-01) | Extend: one entry, `ADDRESS_SERVICE_KEY` |
| Limits | `server/module-limits.js` (per minute) | Extend for the minute limit; the daily cap is new, in core |
| Map link | `host.util.geo.mapsSearch` | Use it, and add a place id link beside it |
| The mark and the matches | The shared dialog; no address piece | Extend core once: `host.ui.addressCheck`, with its Design System entry |
| Keeping the pick | The Itinerary's own stays and stops | Build in the module |

## The contract

**Route.** `POST /api/modules/:id/address-check` with `{ text }`, for a module that declares `"address": true`; the asker needs `write` and may not be an agent.

```text
{ configured, state, credit, placeId, matches: [{ placeId, line, country, exact }] }
```

`state` is `checked` (confirmed here before; `placeId` is given), `matches`, `none` or `capped`. `exact` is true only for an exact building with no partial match; only those can become "Checked". `{ configured: false }` when off. 429 over 10 a minute per person. 502 when Google fails.

`POST /api/modules/:id/address-check/confirm` with `{ text, placeId }` records the pick. The server takes it only for a match it has just given that person, held in memory for 30 minutes.

**What is sent.** The address text and our key, from our server. Never the title, place name, dates, booking, trip or who asked. An address can still name someone ("c/o Anna Smith").

- **By itself:** a stay marked hotel, rental, hostel or camp, and a stop with a type such as restaurant or museum.
- **Only when pressed:** anything with no type or "other", which is where a friend's home would be. The button says "Check with Google", and beside it: "Don't send a private home."

**What is kept:**

- On the stay or stop: `"addressCheck": { "state": "checked", "placeId": "...", "at": "..." }`, or `"state": "asked"`. Changing the address clears it.
- `address-checks.json`, per environment: keyed hash, place id, date. Confirmed addresses only.
- `address-usage.json`, for the whole server: today's count. The server logs no address.

**Who turns it on.** Taken on the lean, not asked: the administrator sets the key and accepts Google's terms under **Service terms**; each owner then turns on **Check addresses**, off at first. While it is off, addresses say "Not checked".

**Privacy notice,** new line (content-manager, in the same release):

> **Address checks.** If the owner turns this on, the address you type for a hotel, a restaurant or another stop goes to Google to look for a match. Other addresses go only if you press **Check with Google**. Google gets the address, not your account or your internet address. It may keep it and use it to improve its services, under the [Google Privacy Policy](https://policies.google.com/privacy). Please don't send a private home.

There is no US postal service line, because that applies only to Address Validation. If we ever switch, the notice must say that addresses in the US can be passed to it.

**Terms of service,** which Google requires: say that Chameleon includes Google Maps features, and that using them is under the [Google Maps terms](https://maps.google.com/help/terms_maps/) and the Google Privacy Policy.

## What Thomas does at Google

**For the trial** (no card):

1. Signed in with a personal Google account, get a [Maps Demo Key](https://developers.google.com/maps/demo-key). It is free, allows 100 asks a day, and is for testing only.
2. Put it in the sandbox server's compose file as `ADDRESS_SERVICE_KEY`. Don't paste it into a chat or an issue.

**For real use,** in the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project only for this.
2. Create a billing account and link it.
3. Turn on the **Geocoding API** and no other.
4. Create an API key. Restrict it to the Geocoding API and to the server's internet address.
5. Under **Google Maps Platform**, **Quotas**, **Geocoding API**, set the requests per day to **300**. Do this before the key goes on the server.
6. Add a budget of $1 with an email alert, as a warning only.
7. Put the key in compose and restart. Read and accept the terms under **Service terms**.

Anyone else who runs their own server needs their own key.

## Left to build, in order

1. **Trial and the two questions.** With the demo key, server-development tries 20 public addresses (hotels, restaurants) in the countries Thomas travels to, some with a wrong number put in on purpose. Count right, wrong and missing, and whether wrong numbers are caught. Thomas asks Google about private homes and about "near". He sees both results before step 2.
2. **The adapter, routes, cap, key and terms** (server-development, core).
3. **The shared piece** (experience-design, core SDK).
4. **The Itinerary** (module agent, patch bump).
5. **Privacy notice, terms and guide** (content-manager), before anyone turns it on.

## Verify

- Step 2, with a stand-in service: the request holds only the address and the key; ask 251 is never made, also after a restart; a counter that can't be read means no ask; a confirmed address typed again makes no ask; no file holds Google's text or a position.
- Steps 3 and 4: the Design System checks, `npm run check:module -- travel`, phone width, print and a shared page; changing an address clears the check; an agent cannot set it.
- Not checkable here: real answers until there is a key, and Google's own limit, which Thomas sets. None of this needs a LiveKit call.

## What is not decided

- **Private homes** (blocks step 2). If Google says no, the "Check with Google" button for untyped places goes, and only typed hotels and stops are checked.
- **Closed without picking:** the plan follows "never twice", so the person must change the address to check again. The other choice is to allow one more ask when they press it.

## Services not chosen, read 2027-01-02

- **Geoapify:** 3,000 a day free, and answers may be kept for good. The way out if Google's terms don't fit. Its [pricing page](https://www.geoapify.com/pricing/) allows commercial use on the free plan; its [terms](https://www.geoapify.com/terms-and-conditions/) say "with some limitations".
- **LocationIQ:** 5,000 a day free, but answers may be kept [only 48 hours](https://locationiq.com/tos).
- **Stadia Maps:** [$80 a month](https://stadiamaps.com/pricing/) to keep answers.
