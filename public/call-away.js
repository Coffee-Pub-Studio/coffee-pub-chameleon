// Away on a call while somewhere else (GitHub #1929): the words of its questions, and its entry in the top bar beside your picture.
// Being Away is one state (space.js, setAway); this file holds no state of its own beyond what it is told to draw. The questions are
// asked with confirmDialog and the entry's menu is the shared one (openHostMenu); space.js does what is picked.
import { callTime, callDuration } from '/call-toolbar.js';
import { openHostMenu } from '/host-menu.js';

const AWAY_MEANS = 'Away, you stay on it: your microphone and camera are off and you hear nothing.';
const STAY = 'Stay here';
const GO_AWAY = { id: 'away', label: 'Go and be Away', kind: 'plain' };
const LEAVE = { id: 'leave', label: 'Leave the call', kind: 'destructive' };

// On a call and moving to another space: what confirmDialog is asked. `join` is moveCallOffer's ('join', 'start' or '' when they may
// not), `runJoin` asks the server for the call there while the question is still open.
export function moveQuestion({ to, here, join = '', runJoin }) {
  const there = join ? [{ id: 'join', label: join === 'join' ? 'Join the call there' : 'Start a call there', kind: 'plain', run: runJoin }] : [];
  return {
    title: `Move to ${to}?`,
    message: `You're on the call in ${here}. ${AWAY_MEANS}${join ? ' Joining a call there hangs this one up.' : ''}`,
    cancel: STAY,
    choices: [GO_AWAY, ...there, LEAVE],
  };
}
// The same to a place that is not a space: its own question is the title ("Go to Trips?", "Open Manage?").
export function placeQuestion({ title, here }) {
  return { title, message: `You're on the call in ${here}. ${AWAY_MEANS}`, cancel: STAY, choices: [GO_AWAY, LEAVE] };
}
// Starting or joining a call while on another: Away on it here, or (`device`) on it on another device. `verb` is 'start' or 'join',
// `here` whether the call is the one of the space being shown (a private conversation is not).
export function hangUpQuestion({ on, verb, here = true, device = false, run }) {
  return {
    title: `Hang up the call in ${on}?`,
    message: device ? "You're on it on another device, and you can be on only one call." : "You're Away on it, and you can be on only one call. The others there are told you left.",
    cancel: device ? 'Cancel' : 'Stay Away',
    choices: [{ id: 'go', label: `Hang up and ${verb}${here ? ' here' : ''}`, kind: 'destructive', run }],
  };
}

// The entry: "Away · <space> · 4:12", on a phone "Away 4:12" (its menu names the space). `at()` answers { name, short, since } (`short`: the name alone, where `name` is a sentence's) while it is
// to show, else null. paint() draws it again; the time ticks by itself while it shows.
export function createAwayEntry({ at, onBack, onHangUp, doc = document }) {
  const el = doc.createElement('button');
  el.type = 'button';
  el.id = 'call-away';
  el.className = 'btn btn-small nav-text call-away-entry';
  el.setAttribute('aria-haspopup', 'menu');
  el.innerHTML = '<i class="fa-solid fa-moon fa-fw call-away-moon" aria-hidden="true"></i><span>Away</span><span class="call-away-dot" aria-hidden="true">·</span><span class="call-away-name"></span><span class="call-away-dot" aria-hidden="true">·</span><time class="call-away-time"></time>';
  const name = el.querySelector('.call-away-name');
  const time = el.querySelector('.call-away-time');
  let timer = null;
  const tick = () => {
    const now = at();
    if (!now) return;
    const seconds = (Date.now() - now.since) / 1000;
    time.textContent = callTime(seconds).replace(/^0/, '');
    time.dateTime = callDuration(seconds);
  };
  el.addEventListener('click', (event) => {
    event.stopPropagation(); // not a click "elsewhere" for the phone's menu
    const now = at();
    if (!now) return;
    openHostMenu(el, [
      { heading: `Away on the call in ${now.name}` },
      { icon: 'circle-left', label: `Back to ${now.short || now.name}`, onPick: onBack },
      { icon: 'phone-slash', label: 'Hang up', danger: true, onPick: onHangUp },
    ]);
  });
  return {
    el,
    shown: () => Boolean(at()),
    paint() {
      const now = at();
      if (now) {
        name.textContent = now.short || now.name;
        el.setAttribute('aria-label', `Away on the call in ${now.name}`); // the time is not read out every second
        tick();
        if (!timer) timer = setInterval(tick, 1000);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
