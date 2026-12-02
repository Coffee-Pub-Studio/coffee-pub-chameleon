  // The editor's layout for a journey (issue #215): a flight, a train, a ferry or a bus is edited as three sections, the same on
  // a desktop and a phone: what it is (its info: the company, the number, the seat, the class, the reference), then Depart (the
  // day, the time, where from, terminal, gate, platform), then Arrive (where to, its terminal, the arrival day and time). A round
  // trip's return has its own Depart and Arrive under the Return section. The other journeys (a rental car, a taxi, a ride share,
  // a shuttle) keep one Journey section. The way to a stop ("Getting to this stop": travelMode and travelMinutes, stored on the
  // object the way leads to) is no longer fields in this form: a button opens its own window. The fields keep their ids and their
  // stored keys (the arrival terminal, arrivalTerminal, is new). This file is the layout only; travel.js calls it.

  // The journeys drawn as info, Depart and Arrive.
  const TV_SPLIT_MODES = ['flight', 'train', 'ferry', 'bus'];
  const tvSplit = (key) => TV_SPLIT_MODES.includes(key);

  // The first section's title: "Flight info", else "Journey".
  const TV_INFO_TITLES = { flight: 'Flight info', train: 'Train info', ferry: 'Ferry info', bus: 'Bus info' };
  const tvInfoTitle = (key) => TV_INFO_TITLES[key] || 'Journey';

  // The word for where it leaves from and arrives at inside Depart and Arrive, where the section already says which end it is
  // (the day and the time keep their own words: Departure day, Arrival time).
  const TV_PLACE_WORDS = { flight: 'Airport', train: 'Station', ferry: 'Port', bus: 'Station' };
  function tvSectionWords(key) {
    if (!tvSplit(key)) return null;
    const place = TV_PLACE_WORDS[key];
    return { from: place, to: place };
  }

  // The way to a stop as the button says it: "Taxi, 45 min", "Walk", or what to press when none is set.
  const TV_LEG_NAMES = { walk: 'Walk', drive: 'Drive', transit: 'Transit', bike: 'Bike', taxi: 'Taxi', rideshare: 'Ride share' };
  function tvLegText(mode, minutes, lengthText) {
    const name = TV_LEG_NAMES[mode] || '';
    const len = minutes && typeof lengthText === 'function' ? lengthText(minutes) : '';
    if (!name && !len) return 'Add how you get here';
    return [name, len].filter(Boolean).join(', ');
  }

  // Where the shared pieces go for a journey drawn in three sections: the day and time row into Depart, From beside the
  // departure code, To beside the arrival code, the worked-out arrival under the arrival's own fields and the reference into the
  // info. Any other kind puts each back where the form has it. `form` is the open form; ids are looked up inside it.
  const TV_MOVES = [
    // [the piece, where it goes for a split journey (appended last)]
    ['f-timing', 'f-depart-when'],
    ['f-from-field', 'f-depart-place'],
    ['f-to-field', 'f-arrive-place'],
    ['f-arrives', 'f-arrive-after'],
    ['f-confirm-field', 'f-info-more'],
    // a round trip's return: its own Depart and Arrive, under the Return section (its number and seat stay there)
    ['f-back-timing', 'f-back-depart-when'],
    ['f-back-from-field', 'f-back-depart-place'],
    ['f-back-to-field', 'f-back-arrive-place'],
    ['f-back-arrives', 'f-back-arrive-after'],
  ];
  function tvPlaceJourneyFields(form, key) {
    if (!form) return;
    const byId = (id) => form.querySelector(`#${id}`);
    const split = tvSplit(key);
    for (const [id, to] of TV_MOVES) {
      const el = byId(id);
      const target = byId(to);
      if (!el || !target) continue;
      // Where it sits in the form as written: a marker left in its place the first time it moves.
      let home = form.querySelector(`[data-home="${id}"]`);
      if (!home) {
        const mark = document.createElement('template'); // an inert, invisible marker that holds no field
        mark.dataset.home = id;
        el.before(mark);
        home = mark;
      }
      if (split) { if (el.parentNode !== target) target.append(el); } else if (home.nextSibling !== el) home.after(el);
    }
  }
