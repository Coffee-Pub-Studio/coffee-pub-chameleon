// The camera, microphone and speaker as a page picks and tries them, shared by the call (space.js) and the check outside it
// (device-check.js, opened from Get started): the saved choice, the device lists, the speaker's test tone and the mic's level.
//
// The choice is kept in this browser with the call's other settings (localStorage `app.call`: micId, camId, speakerId). A change made
// outside the call is said with the document event `app:devices` ({ micId?, camId?, speakerId? }), so a page holding those settings
// takes it in.

export const CALL_PREFS_KEY = 'app.call';

export function storedPrefs() {
  try {
    return JSON.parse(localStorage.getItem(CALL_PREFS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}
export function saveDevices(patch) {
  try {
    localStorage.setItem(CALL_PREFS_KEY, JSON.stringify({ ...storedPrefs(), ...patch }));
  } catch {
    // private mode or storage off: this visit still uses it
  }
  document.dispatchEvent(new CustomEvent('app:devices', { detail: patch }));
}

export function micConstraints(prefs) {
  const c = { noiseSuppression: prefs.noise !== false, echoCancellation: prefs.echo !== false, autoGainControl: prefs.agc !== false };
  if (prefs.micId) c.deviceId = { exact: prefs.micId };
  return c;
}

// Fills the <select> of each kind from a device list, the wanted one picked when it is still there. `selects` and `wanted` are
// { audioinput?, videoinput?, audiooutput? }.
export function fillDeviceSelects(devices, selects, wanted) {
  for (const [kind, select] of Object.entries(selects)) {
    select.textContent = '';
    for (const d of devices.filter((d) => d.kind === kind)) {
      const option = document.createElement('option');
      option.value = d.deviceId;
      option.textContent = d.label || kind;
      select.appendChild(option);
    }
    if (wanted[kind] && [...select.options].some((o) => o.value === wanted[kind])) select.value = wanted[kind];
  }
}

// A short tone through the picked speaker: by way of an <audio> element, since setSinkId is how an output device is chosen.
export async function testSpeaker(speakerId) {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 440;
  osc.connect(gain);
  const dest = ctx.createMediaStreamDestination();
  gain.connect(dest);
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.25, now + 0.05); // fade in/out so it doesn't click
  gain.gain.setValueAtTime(0.25, now + 0.55);
  gain.gain.linearRampToValueAtTime(0, now + 0.65);
  const audio = new Audio();
  audio.srcObject = dest.stream;
  if (speakerId && audio.setSinkId) await audio.setSinkId(speakerId).catch(() => {});
  await audio.play();
  osc.start(now);
  osc.stop(now + 0.7);
  osc.onended = () => {
    audio.pause();
    ctx.close();
  };
}

// The loudness of what an AnalyserNode has just heard (its samples' root mean square, 0 to 1).
const samples = new Float32Array(512);
export function rmsOf(analyser) {
  analyser.getFloatTimeDomainData(samples);
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

// Draws a level (0 to 1) on a `.sdk-mic` meter (role="progressbar", 0 to 5): the fill, and the step in words.
export function showLevel(el, level) {
  const n = Math.min(5, Math.round(level * 5));
  el.style.setProperty('--pct', `${Math.max(0, Math.min(100, Math.round(level * 100)))}%`);
  el.setAttribute('aria-valuenow', String(n));
  el.setAttribute('aria-valuetext', ['Silent', 'Quiet', 'Quiet', 'Medium', 'Loud', 'Loud'][n]);
}
