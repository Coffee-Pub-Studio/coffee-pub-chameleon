// The public place search the server may ask by itself (documentation/plans/plan-weather-places.md, step 3), and how often. Only
// the weather asks by itself, and only for a trip's main place that the server's own town list does not know; a person searching
// by hand in Maps is not held here (server/index.js, GET /api/modules/:id/geocode).
//
// A public service is asked by itself only after a person in authority has accepted its terms (server/service-terms.js). It is
// known by its address, not by the name a module gives it: an owner who types Photon's address as their own is still asking
// Photon. An owner's own address needs no acceptance.
//
// Photon's terms, read 2027-01-02 (github.com/komoot/photon, README, "Demo server"): "It is okay to also use this server in
// projects where you have very occasional searches to make. For anything else, please set up your own instance of photon." No
// number is given, so the limits below are ours: at most one ask a second and 50 a day, for the whole server.
'use strict';

const photon = {
  id: 'photon',
  name: 'Photon',
  host: 'photon.komoot.io',
  credit: 'Search by Photon · © OpenStreetMap contributors',
  terms: 'https://github.com/komoot/photon#demo-server',
};
const registered = [photon];
// Only tools/check-weather.mjs sets this, to the host and port of its own fake service.
if (process.env.PLACE_SEARCH_TEST_STANDIN) registered.push({ id: 'places-standin', name: 'Test stand-in (not a place search)', host: process.env.PLACE_SEARCH_TEST_STANDIN, credit: '', terms: '' });

const providers = Object.fromEntries(registered.map((p) => [p.id, p]));

// The public service an address belongs to, or null.
function serviceAt(address) {
  let u;
  try { u = new URL(address); } catch { return null; }
  const bare = u.hostname.replace(/\.$/, '');
  return registered.find((p) => u.host === p.host || bare === p.host) || null;
}

const GAP_MS = 1000;
const PER_DAY = 50;
const LONGEST_WAIT_MS = 3000;
const DAY_MS = 24 * 3600 * 1000;

// When the server may ask by itself. take() answers how long to wait first, in ms, or -1: not now.
class AutoAsks {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.asked = []; // the times of the last day's asks
    this.next = 0;
  }

  take() {
    const now = this.now();
    this.asked = this.asked.filter((t) => t > now - DAY_MS);
    const at = Math.max(now, this.next);
    if (this.asked.length >= PER_DAY || at - now > LONGEST_WAIT_MS) return -1;
    this.asked.push(at);
    this.next = at + GAP_MS;
    return at - now;
  }
}

module.exports = { providers, list: () => registered, serviceAt, AutoAsks, GAP_MS, PER_DAY };
