// The airlines a flight can link to (documentation/plans/plan-flight-airline-links.md, step 2): about 50 major airlines, each with
// the address of its own check-in page and its own flight-status page, which airline a flight is (its number's prefix first, then
// the airline's name as typed), and the links to offer. Pure: no page, no host and no network, so the module's test runs it on its
// own. It expects `flightNumberOf` (travel-lib-object.js) in scope when airlineOf is called.
//
// Where the list comes from: written by hand from each airline's own public website, never copied from a dataset. A person must
// open both addresses of every entry and set `checked` to the month (`YYYY-MM`) before release; until then it is `null` and the
// module's test lists them. An airline with no flight-status address needs only the addresses it has (Thomas, 2026-12-20); a
// real browser session run by a person counts as a person's check (Thomas, 2026-12-20). An airline not in the list gives no links.
//
// What a link carries: by default nothing, the airline's plain page. An entry with `statusLink` (a template using only {number},
// the flight number's digits, and {date}, the departure day as YYYY-MM-DD) gets its flight-status link filled in. Never a
// passenger's name, a booking reference or a seat; a check-in link never carries anything.
const AIRLINES = Object.freeze([
  { code: 'WN', icao: 'SWA', name: 'Southwest Airlines', aliases: ['Southwest'], checkIn: 'https://www.southwest.com/air/check-in/', status: 'https://www.southwest.com/air/flight-status/', checked: '2026-12' },
  { code: 'AA', icao: 'AAL', name: 'American Airlines', aliases: ['American'], checkIn: 'https://www.aa.com/homePage.do#aa-viewReservations', status: 'https://www.aa.com/travelInformation/flights/status' },
  { code: 'DL', icao: 'DAL', name: 'Delta Air Lines', aliases: ['Delta', 'Delta Airlines'], checkIn: 'https://www.delta.com/us/en/check-in-security/overview', status: 'https://www.delta.com/flightstatus/search', checked: '2026-12' },
  { code: 'UA', icao: 'UAL', name: 'United Airlines', aliases: ['United'], checkIn: 'https://www.united.com/en/us/checkin', status: 'https://www.united.com/en/us/flightstatus', checked: '2026-12' },
  { code: 'AS', icao: 'ASA', name: 'Alaska Airlines', aliases: ['Alaska'], checkIn: 'https://reservations.alaskaair.com/checkin', status: 'https://www.alaskaair.com/flightstatus', checked: '2026-12' },
  { code: 'B6', icao: 'JBU', name: 'JetBlue Airways', aliases: ['JetBlue'], checkIn: 'https://www.jetblue.com/help/checking-in/check-in-online', status: 'https://www.jetblue.com/flight-tracker-and-status', checked: '2026-12' },
  { code: 'F9', icao: 'FFT', name: 'Frontier Airlines', aliases: ['Frontier'], checkIn: 'https://www.flyfrontier.com/travel/my-trips/check-in/', status: 'https://booking.flyfrontier.com/Flight/Status', checked: '2026-12' },
  { code: 'G4', icao: 'AAY', name: 'Allegiant Air', aliases: ['Allegiant'], checkIn: 'https://www.allegiantair.com/checkin', status: 'https://www.allegiantair.com/flight-status', checked: '2026-12' },
  { code: 'HA', icao: 'HAL', name: 'Hawaiian Airlines', aliases: ['Hawaiian'], checkIn: 'https://www.hawaiianairlines.com/content/ha/travel-info/at-the-airport/airport-check-in-options', checked: '2026-12' },
  { code: 'AC', icao: 'ACA', name: 'Air Canada', checkIn: 'https://res.aircanada.com/oci/start', status: 'https://www.aircanada.com/us/en/aco/home/fly/flight-information.html', checked: '2026-12' },
  { code: 'WS', icao: 'WJA', name: 'WestJet', checkIn: 'https://www.westjet.com/en-us/manage/check-in', status: 'https://www.westjet.com/en-us/flights/status', checked: '2026-12' },
  { code: 'BA', icao: 'BAW', name: 'British Airways', aliases: ['BA'], checkIn: 'https://www.britishairways.com/travel/olcilandingpageauthreq/public/en_gb', status: 'https://www.britishairways.com/travel/flightstatus/public/en_us/search', checked: '2026-12' },
  { code: 'VS', icao: 'VIR', name: 'Virgin Atlantic', checkIn: 'https://www.virginatlantic.com/PCCOciWeb/findBy', status: 'https://www.virginatlantic.com/flightinfo/viewFlightStatusByOrigin' },
  { code: 'LH', icao: 'DLH', name: 'Lufthansa', aliases: ['Lufthansa German Airlines'], checkIn: 'https://www.lufthansa.com/xx/en/online-check-in', status: 'https://www.lufthansa.com/us/en/timetable-and-flight-status', checked: '2026-12' },
  { code: 'AF', icao: 'AFR', name: 'Air France', checkIn: 'https://wwws.airfrance.us/check-in', status: 'https://wwws.airfrance.us/flight-status', checked: '2026-12' },
  { code: 'KL', icao: 'KLM', name: 'KLM Royal Dutch Airlines', aliases: ['KLM'], checkIn: 'https://www.klm.com/check-in', status: 'https://www.klm.com/flight-status', checked: '2026-12' },
  { code: 'IB', icao: 'IBE', name: 'Iberia', checkIn: 'https://www.iberia.com/us/checkin-information/', status: 'https://www.iberia.com/us/flight-status/', checked: '2026-12' },
  { code: 'VY', icao: 'VLG', name: 'Vueling', aliases: ['Vueling Airlines'], checkIn: 'https://www.vueling.com/en/vueling-services/check-in-online', status: 'https://www.vueling.com/en/flights-status', checked: '2026-12' },
  { code: 'FR', icao: 'RYR', name: 'Ryanair', checkIn: 'https://www.ryanair.com/gb/en/lp/check-in', checked: '2026-12' },
  { code: 'U2', icao: 'EZY', name: 'easyJet', aliases: ['easy jet'], checkIn: 'https://www.easyjet.com/en/help/booking-and-check-in/check-in', status: 'https://www.easyjet.com/en/flight-tracker', checked: '2026-12' },
  { code: 'W6', icao: 'WZZ', name: 'Wizz Air', aliases: ['Wizzair'], checkIn: 'https://www.wizzair.com/en-gb/booking/check-in', status: 'https://www.wizzair.com/en-gb/flights/flight-status' },
  { code: 'DY', icao: 'NOZ', name: 'Norwegian', aliases: ['Norwegian Air Shuttle'], checkIn: 'https://www.norwegian.com/en/travel-info/check-in-and-boarding/', status: 'https://www.norwegian.com/en/flight-status/', checked: '2026-12' },
  { code: 'TP', icao: 'TAP', name: 'TAP Air Portugal', aliases: ['TAP'], checkIn: 'https://www.flytap.com/en-us/check-in-information', status: 'https://www.flytap.com/en-us/tools/flight-information-tool' },
  { code: 'LX', icao: 'SWR', name: 'Swiss International Air Lines', aliases: ['Swiss', 'Swiss Air'], checkIn: 'https://www.swiss.com/us/en/fly/check-in', status: 'https://www.swiss.com/us/en/fly/flight-information', checked: '2026-12' },
  { code: 'OS', icao: 'AUA', name: 'Austrian Airlines', aliases: ['Austrian'], checkIn: 'https://www.austrian.com/us/en/check-in', status: 'https://www.austrian.com/us/en/flight-status-and-timetable', checked: '2026-12' },
  { code: 'SK', icao: 'SAS', name: 'Scandinavian Airlines', aliases: ['SAS'], checkIn: 'https://www.flysas.com/us-en/checkin', status: 'https://www.flysas.com/en/flight-status/', checked: '2026-12' },
  { code: 'AY', icao: 'FIN', name: 'Finnair', checkIn: 'https://www.finnair.com/en/check-in', status: 'https://www.finnair.com/us-en/flight-information', checked: '2026-12' },
  { code: 'EI', icao: 'EIN', name: 'Aer Lingus', checkIn: 'https://www.aerlingus.com/prepare/check-in-options/', status: 'https://www.aerlingus.com/html/trip-mgmt.html', checked: '2026-12' },
  { code: 'TK', icao: 'THY', name: 'Turkish Airlines', aliases: ['Turkish'], checkIn: 'https://www.turkishairlines.com/en-us/any-questions/check-in/', status: 'https://www.turkishairlines.com/en-int/flights/flight-status/', checked: '2026-12' },
  { code: 'EK', icao: 'UAE', name: 'Emirates', checkIn: 'https://www.emirates.com/english/manage-booking/online-check-in/', status: 'https://www.emirates.com/english/manage-booking/flight-status/', checked: '2026-12' },
  { code: 'QR', icao: 'QTR', name: 'Qatar Airways', aliases: ['Qatar'], checkIn: 'https://www.qatarairways.com/en-us/services-checking-in.html', status: 'https://fs.qatarairways.com/flightstatus/search', checked: '2026-12' },
  { code: 'EY', icao: 'ETD', name: 'Etihad Airways', aliases: ['Etihad'], checkIn: 'https://www.etihad.com/en/manage/check-in', status: 'https://www.etihad.com/en/manage/flight-status', checked: '2026-12' },
  { code: 'SV', icao: 'SVA', name: 'Saudia', aliases: ['Saudi Arabian Airlines'], checkIn: 'https://www.saudia.com/checkIn/checkInoverview/checkInStandAlone', status: 'https://mobile.saudia.com/en-SA/flightstatus', checked: '2026-12' },
  { code: 'ET', icao: 'ETH', name: 'Ethiopian Airlines', aliases: ['Ethiopian'], checkIn: 'https://www.ethiopianairlines.com/us/book/check-in/web-check-in', status: 'https://www.ethiopianairlines.com/et/book/booking/flight-status', checked: '2026-12' },
  { code: 'KQ', icao: 'KQA', name: 'Kenya Airways', checkIn: 'https://www.kenya-airways.com/en/book-manage/post-booking/check-in/', status: 'https://www.kenya-airways.com/en/book-manage/flight-status/', checked: '2026-12' },
  { code: 'SQ', icao: 'SIA', name: 'Singapore Airlines', checkIn: 'https://www.singaporeair.com/en_UK/us/travel-info/check-in/', checked: '2026-12' },
  { code: 'CX', icao: 'CPA', name: 'Cathay Pacific', aliases: ['Cathay Pacific Airways'], checkIn: 'https://www.cathaypacific.com/mb/', status: 'https://www.cathaypacific.com/cx/en_US/prepare-trip/flight-status.html', checked: '2026-12' },
  { code: 'QF', icao: 'QFA', name: 'Qantas', aliases: ['Qantas Airways'], checkIn: 'https://www.qantas.com/en-au/manage-booking/check-in', status: 'https://www.qantas.com/en-au/travel-information/flight-status', checked: '2026-12' },
  { code: 'NZ', icao: 'ANZ', name: 'Air New Zealand', checkIn: 'https://www.airnewzealand.com/en-nz/online-check-in', status: 'https://www.airnewzealand.com/en-nz/travel-info/arrivals-and-departures', checked: '2026-12' },
  { code: 'JL', icao: 'JAL', name: 'Japan Airlines', aliases: ['JAL'], checkIn: 'https://www.jal.co.jp/jp/en/inter/boarding/online-checkin/', status: 'https://www.jal.co.jp/jp/en/inter/serviceinfo/', checked: '2026-12' },
  { code: 'NH', icao: 'ANA', name: 'All Nippon Airways', aliases: ['ANA'], checkIn: 'https://www.ana.co.jp/en/us/guide/boarding-procedures/checkin/online-checkin/', checked: '2026-12' },
  { code: 'KE', icao: 'KAL', name: 'Korean Air', checkIn: 'https://www.koreanair.com/check-in', status: 'https://www.koreanair.com/flight-status', checked: '2026-12' },
  { code: 'CI', icao: 'CAL', name: 'China Airlines', checkIn: 'https://www.china-airlines.com/us/en/prepare-for-the-fly/information/check-in/online-check-in', status: 'https://www.china-airlines.com/us/en/fly/flight-status/index', checked: '2026-12' },
  { code: 'BR', icao: 'EVA', name: 'EVA Air', checkIn: 'https://www.evaair.com/en-us/fly-prepare/at-the-airport/check-in/online-check-in/', status: 'https://www.evaair.com/en-us/fly-prepare/flight-status-inquiry/', checked: '2026-12' },
  { code: 'AI', icao: 'AIC', name: 'Air India', checkIn: 'https://www.airindia.com/in/en/manage/web-checkin.html', status: 'https://www.airindia.com/in/en/manage/flight-status.html', checked: '2026-12' },
  { code: '6E', icao: 'IGO', name: 'IndiGo', aliases: ['Indigo Airlines'], checkIn: 'https://www.goindigo.in/web-check-in.html', status: 'https://www.goindigo.in/flight-status.html', checked: '2026-12' },
  { code: 'AK', icao: 'AXM', name: 'AirAsia', aliases: ['Air Asia'], checkIn: 'https://www.airasia.com/check-in/en/gb', status: 'https://www.airasia.com/flightstatus/en/gb', checked: '2026-12' },
  { code: 'MH', icao: 'MAS', name: 'Malaysia Airlines', checkIn: 'https://www.malaysiaairlines.com/us/en/travel-info/check-in.html', checked: '2026-12' },
  { code: 'TG', icao: 'THA', name: 'Thai Airways', aliases: ['Thai Airways International', 'Thai'], checkIn: 'https://www.thaiairways.com/en-us/content/check-in/', status: 'https://www.thaiairways.com/en-th/book/flight-status/', checked: '2026-12' },
  { code: 'LA', icao: 'LAN', name: 'LATAM Airlines', aliases: ['LATAM'], checkIn: 'https://www.latamairlines.com/us/en/check-in', status: 'https://www.latamairlines.com/us/en/flight-status', checked: '2026-12' },
  { code: 'AV', icao: 'AVA', name: 'Avianca', checkIn: 'https://www.avianca.com/en/my-booking/services/online-check-in', status: 'https://informacionvuelo.avianca.com/en/flight-status', checked: '2026-12' },
  { code: 'CM', icao: 'CMP', name: 'Copa Airlines', aliases: ['Copa'], checkIn: 'https://www.copaair.com/en-us/discover-copa-airlines/digital-experience/web-checkin/', status: 'https://www.copaair.com/en-us/flight-status/', checked: '2026-12' },
  { code: 'AM', icao: 'AMX', name: 'Aeromexico', aliases: ['Aero Mexico'], checkIn: 'https://aeromexico.com/en-us/check-in', status: 'https://aeromexico.com/en-us/flight-status', checked: '2026-12' },
  { code: 'Y4', icao: 'VOI', name: 'Volaris', status: 'https://www.volaris.com/flightstatus', checked: '2026-12' },
  { code: 'G3', icao: 'GLO', name: 'GOL Linhas Aereas', aliases: ['GOL'], checkIn: 'https://www.voegol.com.br/en/informacoes/como-fazer-check-in', status: 'https://www.voegol.com.br/en/informacoes', checked: '2026-12' },
  { code: 'AD', icao: 'AZU', name: 'Azul Brazilian Airlines', aliases: ['Azul'], checkIn: 'https://www.voeazul.com.br/us/en/home/azulwebcheckin', checked: '2026-12' },
].map((a) => Object.freeze({ checked: null, ...a, aliases: Object.freeze(a.aliases || []) })));

// A name as it is compared: lower case, accents and punctuation dropped, spaces kept single.
function airlineText(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// The airline a flight is, or null. The flight number's prefix first (two characters against `code`, three letters against
// `icao`); the prefix is the airline that sold the ticket, so it wins when the typed airline is another. Then the airline as
// typed against each name and alias: the whole text, else the longest name or alias (of six characters or more) that stands in
// it as whole words ("Southwest Airlines Co"). A tie or no match is null. `list` is the airlines to look in (the checks hand in
// their own).
function airlineOf(number, operator, list = AIRLINES) {
  const clean = flightNumberOf(typeof number === 'string' ? number : '');
  if (clean) {
    const prefix = clean.split(' ')[0];
    const hit = list.find((a) => (prefix.length === 3 ? a.icao === prefix : a.code === prefix));
    if (hit) return hit;
  }
  const typed = airlineText(operator);
  if (!typed) return null;
  const names = (a) => [a.name, ...(a.aliases || [])].map(airlineText);
  const whole = list.find((a) => names(a).includes(typed));
  if (whole) return whole;
  let best = null;
  let bestLength = 0;
  let tied = false;
  for (const a of list) {
    for (const n of names(a)) {
      if (n.length < 6 || !` ${typed} `.includes(` ${n} `)) continue;
      if (n.length > bestLength) { best = a; bestLength = n.length; tied = false; } else if (n.length === bestLength && a !== best) tied = true;
    }
  }
  return best && !tied ? best : null;
}

// Whether an address is one a link may use: https, a host, no sign-in in it.
function airlineAddressOk(address) {
  try {
    const u = new URL(address);
    return u.protocol === 'https:' && u.hostname !== '' && u.username === '' && u.password === '';
  } catch { return false; }
}

// Which links are on offer at `now` (a Date, the device's clock) for a flight: check-in from 48 hours before departure until it
// departs, flight status from 48 hours before departure until the day it lands ends. The times are local wall times, as the
// plan keeps them; the airport's zone is not known here, which a 48-hour window absorbs. A flight with no date offers neither.
function flightWindow(item, now) {
  const none = { checkIn: false, status: false };
  const at = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(typeof s === 'string' ? s : '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null;
  };
  if (!item || !(now instanceof Date) || Number.isNaN(now.getTime())) return none;
  const leaves = at(item.date && item.time ? `${item.date}T${item.time}` : item.date);
  if (!leaves) return none;
  const lands = at(item.arrives) || leaves;
  const from = new Date(leaves.getTime() - 48 * 60 * 60 * 1000);
  const dayEnds = new Date(lands.getFullYear(), lands.getMonth(), lands.getDate() + 1);
  return { checkIn: now >= from && now < leaves, status: now >= from && now < dayEnds };
}

// The links for a flight (an entry of kind journey, mode flight) at `now`: null when it is not a flight or its airline is not in
// the list, else { name, checkIn, status, soon: { checkIn, status } } with each address built (null where the airline has none)
// and `soon` saying which belong on the card now. Nothing of the flight goes in an address except, for an entry with a
// `statusLink`, the number's digits and the departure day.
function airlineLinks(item, now, list = AIRLINES) {
  if (!item || item.kind !== 'journey' || item.mode !== 'flight') return null;
  const a = airlineOf(item.number, item.operator, list);
  if (!a) return null;
  let status = a.status || null;
  const digits = /(\d+)[A-Z]?\s*$/i.exec(String(item.number || ''));
  if (a.statusLink && digits && /^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) {
    const built = a.statusLink.replace('{number}', digits[1]).replace('{date}', item.date);
    if (airlineAddressOk(built)) status = built;
  }
  const checkIn = a.checkIn || null;
  if (!checkIn && !status) return null;
  const open = flightWindow(item, now);
  return { name: a.name, checkIn, status, soon: { checkIn: !!checkIn && open.checkIn, status: !!status && open.status } };
}

// The flight number to put on the clipboard when Flight status opens: the number as an airline writes it, code and number ("AA 1615"),
// else the number as stored; '' when there is none.
function flightNumberToCopy(item) {
  const raw = item && typeof item.number === 'string' ? item.number.trim() : '';
  return flightNumberOf(raw) || raw;
}

// The list a flight is looked up in: the built-in airlines with the environment's own changes on top (rows of { label, code, checkIn,
// status, hidden }, made by airlineRowsFrom from what the Airlines screen stores). A row names an airline by its two-character `code`.
// For a built-in airline it replaces the check-in and flight-status addresses it fills in (an empty one keeps the built-in), and
// `hidden` takes the airline out so its flights have no links; for a code the list does not have it adds an airline, named by the
// row's label, that has at least one address. An address that is not https (airlineAddressOk) is ignored, and a changed airline keeps
// its own status template only while the status address is left alone. Pure; the built-in list is never changed.
function airlineListWith(rows, base = AIRLINES) {
  if (!Array.isArray(rows) || !rows.length) return base;
  const list = base.slice();
  const good = (a) => (typeof a === 'string' && airlineAddressOk(a.trim()) ? a.trim() : '');
  for (const row of rows) {
    const code = String((row && row.code) || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2}$/.test(code)) continue;
    const at = list.findIndex((a) => a.code === code);
    if (row.hidden === true) { if (at >= 0) list.splice(at, 1); continue; }
    const checkIn = good(row.checkIn);
    const status = good(row.status);
    if (at >= 0) {
      if (!checkIn && !status) continue;
      const built = list[at];
      const changed = { ...built, checkIn: checkIn || built.checkIn };
      if (status) { changed.status = status; delete changed.statusLink; }
      list[at] = Object.freeze(changed);
    } else if (checkIn || status) {
      const name = String(row.label || '').trim() || code;
      list.push(Object.freeze({ code, name, aliases: Object.freeze([]), checked: null, ...(checkIn ? { checkIn } : {}), ...(status ? { status } : {}) }));
    }
  }
  return list;
}

// --- the Airlines screen (what an owner changes) ----------------------------------------------------------------
// The environment's own changes are module data, environment scope, one key per airline: "airline:WN" holding
// { label?, checkIn?, status?, hidden? }. The server holds the writes to the `airlines` permission (module.json, guards.keys).
// Everything below is pure: the page does the reading and writing.
const AIRLINE_KEY = 'airline:';
const AIRLINE_NAME_MAX = 60;
const AIRLINE_ADDRESS_MAX = 300;
const AIRLINE_ROWS_MAX = 200;
const AIRLINE_FIELDS = ['label', 'code', 'checkIn', 'status', 'hidden'];

// A code as typed: trimmed, upper case. Valid when it is two letters or digits.
const airlineCodeOf = (text) => String(text === null || text === undefined ? '' : text).trim().toUpperCase();
const airlineCodeOk = (code) => /^[A-Z0-9]{2}$/.test(code);
const airlineKeyOf = (code) => AIRLINE_KEY + code;

// The rows airlineListWith reads, from stored items ({ key, value }): the code comes from the key, a key or value that is not an
// airline's is left out, and so is a field of the wrong kind.
function airlineRowsFrom(items) {
  const rows = [];
  for (const item of Array.isArray(items) ? items : []) {
    const key = item && typeof item.key === 'string' ? item.key : '';
    if (!key.startsWith(AIRLINE_KEY)) continue;
    const code = key.slice(AIRLINE_KEY.length);
    const v = item.value;
    if (!airlineCodeOk(code) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const row = { code };
    for (const f of ['label', 'checkIn', 'status']) if (typeof v[f] === 'string' && v[f].trim()) row[f] = v[f].trim();
    if (v.hidden === true) row.hidden = true;
    rows.push(row);
  }
  return rows;
}

// What the screen lists: every built-in airline and every added one, by name. Each has { code, name, kind, hidden, checked,
// checkIn, status, built, row, words }: `kind` is 'built-in' (nothing changed), 'changed' (a stored row on a built-in airline) or
// 'added' (a stored row for a code the built-in list does not have); `built` is the built-in entry (null for an added one), `row`
// the stored row (null for an untouched one), `checked` the month a person confirmed the built-in addresses ('' when not yet, and
// for an added airline), and `words` what a search looks in. `checkIn` and `status` are the addresses in use now ('' for none).
function airlineEntries(rows, base = AIRLINES) {
  const stored = new Map();
  for (const r of Array.isArray(rows) ? rows : []) if (r && airlineCodeOk(airlineCodeOf(r.code))) stored.set(airlineCodeOf(r.code), r);
  const out = base.map((a) => {
    const row = stored.get(a.code) || null;
    stored.delete(a.code);
    const changed = airlineListWith(row ? [row] : [], [a])[0];
    return {
      code: a.code, name: a.name, kind: row ? 'changed' : 'built-in', hidden: !!(row && row.hidden === true), checked: typeof a.checked === 'string' ? a.checked : '',
      checkIn: (changed && changed.checkIn) || '', status: (changed && changed.status) || '', built: a, row, words: [a.name, a.code, a.icao, ...a.aliases],
    };
  });
  for (const [code, row] of stored) {
    const name = String(row.label || '').trim() || code;
    const good = (x) => (typeof x === 'string' && airlineAddressOk(x.trim()) ? x.trim() : '');
    out.push({ code, name, kind: 'added', hidden: row.hidden === true, checked: '', checkIn: good(row.checkIn), status: good(row.status), built: null, row, words: [name, code] });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.code.localeCompare(b.code));
}

// What a row says about an address typed in a box: { value } ('' for an empty box), or { error } in plain words.
function airlineAddressIn(text, what) {
  const t = String(text === null || text === undefined ? '' : text).trim();
  if (!t) return { value: '' };
  if (t.length > AIRLINE_ADDRESS_MAX) return { error: `The ${what} page is too long (${AIRLINE_ADDRESS_MAX} characters at most).` };
  if (!airlineAddressOk(t)) return { error: `The ${what} page must start with https:// and have no sign-in in it.` };
  return { value: t };
}

// The value to store for one airline from what the editor holds ({ label, checkIn, status, hidden }), or { error, field } in plain
// words, or { value: null } when nothing is changed (a built-in airline with its own addresses and its links on): that airline has
// no key. `built` is the built-in entry (null for an added airline). A built-in airline's name is never stored.
function airlineValueFrom(input, built) {
  const label = String((input && input.label) || '').trim();
  if (!built) {
    if (!label) return { error: 'Give the airline a name.', field: 'label' };
    if (label.length > AIRLINE_NAME_MAX) return { error: `The name is too long (${AIRLINE_NAME_MAX} characters at most).`, field: 'label' };
  }
  const checkIn = airlineAddressIn(input && input.checkIn, 'check-in');
  if (checkIn.error) return { error: checkIn.error, field: 'checkIn' };
  const status = airlineAddressIn(input && input.status, 'flight-status');
  if (status.error) return { error: status.error, field: 'status' };
  const hidden = !!(input && input.hidden === true);
  if (!built && !checkIn.value && !status.value) return { error: 'Give a check-in page or a flight-status page.', field: 'checkIn' };
  const value = {};
  if (!built) value.label = label;
  if (checkIn.value && !(built && checkIn.value === built.checkIn)) value.checkIn = checkIn.value;
  if (status.value && !(built && status.value === built.status)) value.status = status.value;
  if (hidden) value.hidden = true;
  return { value: Object.keys(value).length ? value : null };
}

// The rows of an environment's changes as text to copy: [{ label?, code, checkIn?, status?, hidden? }], by code.
function airlineJsonOf(rows) {
  const list = (Array.isArray(rows) ? rows : []).map((r) => {
    const out = {};
    if (r.label) out.label = r.label;
    out.code = r.code;
    if (r.checkIn) out.checkIn = r.checkIn;
    if (r.status) out.status = r.status;
    if (r.hidden === true) out.hidden = true;
    return out;
  }).sort((a, b) => a.code.localeCompare(b.code));
  return JSON.stringify(list, null, 2);
}

// Pasted text read as rows: { rows: [{ code, value }] } (each value as it would be stored, a built-in airline's name left out), or
// { error } in a plain sentence that names the row. Nothing is partly accepted: one bad row refuses all. `base` is the built-in list.
function airlineRowsFromJson(text, base = AIRLINES) {
  let data;
  try { data = JSON.parse(String(text || '')); } catch { return { error: 'That is not JSON. Paste the text Copy as JSON made.' }; }
  if (!Array.isArray(data)) return { error: 'The JSON must be a list of airlines, between [ and ].' };
  if (!data.length) return { error: 'The list is empty.' };
  if (data.length > AIRLINE_ROWS_MAX) return { error: `That is too many airlines (${AIRLINE_ROWS_MAX} at most).` };
  const rows = [];
  const seen = new Set();
  for (const [i, raw] of data.entries()) {
    const at = `Airline ${i + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: `${at} must look like { "code": "WN" }.` };
    const extra = Object.keys(raw).find((k) => !AIRLINE_FIELDS.includes(k));
    if (extra) return { error: `${at} has a field "${extra}" that is not used. The fields are ${AIRLINE_FIELDS.join(', ')}.` };
    for (const f of ['label', 'code', 'checkIn', 'status']) if (raw[f] !== undefined && typeof raw[f] !== 'string') return { error: `${at}: ${f} must be text.` };
    if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') return { error: `${at}: hidden must be true or false.` };
    const code = airlineCodeOf(raw.code);
    if (!airlineCodeOk(code)) return { error: `${at}: the code must be two letters or digits, such as WN.` };
    if (seen.has(code)) return { error: `${at}: ${code} is in the list twice.` };
    seen.add(code);
    const built = base.find((a) => a.code === code) || null;
    const got = airlineValueFrom({ label: raw.label, checkIn: raw.checkIn, status: raw.status, hidden: raw.hidden }, built);
    if (got.error) return { error: `${at} (${code}): ${got.error}` };
    if (!got.value) return { error: `${at} (${code}) changes nothing.` };
    rows.push({ code, value: got.value, added: !built });
  }
  return { rows };
}

// Whether a typed search finds an entry (every word, any case, in its name, code or aliases); `match` is the SDK's matcher
// (host.util.text.matchAll). With no match function the plain text is looked for.
function airlineFits(entry, query, match) {
  if (!String(query || '').trim()) return true;
  if (match) return match(query, entry.words);
  const q = airlineText(query);
  return entry.words.some((w) => airlineText(w).includes(q));
}
