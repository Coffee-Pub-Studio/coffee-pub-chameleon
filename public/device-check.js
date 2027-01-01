// "Test your camera and microphone", outside any call (Get started, get-started.js): your own picture, the mic's meter, which
// devices to use and the speaker's tone, in the shared dialog. Nothing leaves the browser. Either one is enough: someone with no camera
// finishes on the microphone.
//
//   checkDevices() -> resolves true once the person says it works (possible only after their picture showed or the meter moved), false
//   when the dialog is closed any other way. The camera and microphone are let go either way.
import { confirmDialog } from '/confirm.js';
import { storedPrefs, saveDevices, micConstraints, fillDeviceSelects, testSpeaker, rmsOf, showLevel } from '/devices.js';

const HEARD = 0.1; // a meter level that is someone speaking, not the room
const KINDS = {
  video: { name: 'camera', key: 'camId', kind: 'videoinput' },
  audio: { name: 'microphone', key: 'micId', kind: 'audioinput' },
};

const markup = `
  <div class="device-check-view">
    <video class="device-check-video" autoplay muted playsinline aria-label="Your camera" hidden></video>
    <span class="device-check-none">No camera picture yet.</span>
  </div>
  <div class="device-check-mic">
    <span class="sdk-mic device-check-meter" role="progressbar" aria-label="Microphone level" aria-valuemin="0" aria-valuemax="5" aria-valuenow="0" aria-valuetext="Silent"><i class="fa-solid fa-microphone fa-fw" aria-hidden="true"></i></span>
    <span class="device-check-say" role="status">Say something, and watch the microphone.</span>
  </div>
  <p class="sdk-error" role="alert" hidden></p>
  <button class="btn btn-small device-check-again" type="button" hidden>Try again</button>
  <label class="sdk-field"><span class="sdk-label">Camera</span><select data-device="videoinput"></select></label>
  <label class="sdk-field"><span class="sdk-label">Microphone</span><select data-device="audioinput" data-focus></select></label>
  <label class="sdk-field" data-speaker hidden><span class="sdk-label">Speaker</span><select data-device="audiooutput"></select></label>
  <button class="btn btn-small device-check-tone" type="button"><i class="fa-solid fa-play fa-fw" aria-hidden="true"></i> Test speaker</button>`;

// What to say when `names` could not be opened, by the error's name.
function trouble(errors) {
  const of = (test) => errors.filter(([, e]) => test.includes(e.name)).map(([n]) => n);
  const words = (list) => list.join(' and ');
  const blocked = of(['NotAllowedError', 'SecurityError']);
  if (blocked.length) return `Your browser is blocking the ${words(blocked)}. Allow ${blocked.length > 1 ? 'them' : 'it'} from the icon beside the address, then press Try again.`;
  const missing = of(['NotFoundError', 'OverconstrainedError']);
  if (missing.length === 2) return 'No camera or microphone was found. Plug one in, then press Try again.';
  if (missing.length) return missing[0] === 'camera' ? 'No camera found. Your microphone is enough.' : 'No microphone found. Your camera is enough.';
  return `The ${words(errors.map(([n]) => n))} did not start. Close other apps that use it, then press Try again.`;
}

export function checkDevices() {
  const body = document.createElement('div');
  body.className = 'device-check';
  body.innerHTML = markup;
  const q = (sel) => body.querySelector(sel);
  const video = q('video');
  const meter = q('.device-check-meter');
  const error = q('.sdk-error');
  const again = q('.device-check-again');
  const selects = Object.fromEntries([...body.querySelectorAll('select')].map((s) => [s.dataset.device, s]));
  const streams = { video: null, audio: null };
  let ctx = null;
  let analyser = null;
  let timer = 0;
  let shown = 0;
  let closed = false;
  let works = () => {};
  const say = (text) => { error.textContent = text; error.hidden = !text; };

  const stop = (kind) => {
    streams[kind]?.getTracks().forEach((t) => t.stop());
    streams[kind] = null;
    if (kind === 'video') { video.srcObject = null; video.hidden = true; q('.device-check-none').hidden = false; }
    else { clearInterval(timer); analyser = null; showLevel(meter, 0); }
  };

  async function open(kind) {
    const prefs = storedPrefs();
    const want = () => (kind === 'audio' ? micConstraints(prefs) : prefs.camId ? { deviceId: { exact: prefs.camId } } : true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ [kind]: want() });
    } catch (err) {
      if (!prefs[KINDS[kind].key]) throw err;
      prefs[KINDS[kind].key] = ''; // the remembered device is gone
      stream = await navigator.mediaDevices.getUserMedia({ [kind]: want() });
    }
    if (closed) { stream.getTracks().forEach((t) => t.stop()); return; }
    stop(kind);
    streams[kind] = stream;
    if (kind === 'video') { video.srcObject = stream; video.hidden = false; q('.device-check-none').hidden = true; return; }
    ctx ||= new AudioContext();
    await ctx.resume();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    shown = 0;
    timer = setInterval(() => {
      shown = Math.max(Math.min(1, rmsOf(analyser) * 4), shown * 0.85);
      showLevel(meter, shown);
      if (shown >= HEARD) { q('.device-check-say').textContent = 'Your microphone works.'; works(); }
    }, 50);
  }

  async function list() {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.deviceId);
    if (closed) return;
    const prefs = storedPrefs();
    const live = (kind) => streams[kind]?.getTracks()[0]?.getSettings().deviceId;
    fillDeviceSelects(devices, selects, { videoinput: live('video') || prefs.camId, audioinput: live('audio') || prefs.micId, audiooutput: prefs.speakerId });
    for (const s of Object.values(selects)) s.disabled = !s.options.length;
    q('[data-speaker]').hidden = !('setSinkId' in HTMLMediaElement.prototype) || !selects.audiooutput.options.length;
  }

  // Each on its own, so one that is missing or blocked does not take the other with it.
  async function start() {
    say('');
    again.hidden = true;
    if (!navigator.mediaDevices?.getUserMedia) { say('This browser can\'t reach a camera or microphone from here.'); return; }
    const errors = [];
    for (const kind of ['audio', 'video']) {
      if (closed) return;
      try { await open(kind); } catch (err) { errors.push([KINDS[kind].name, err]); }
    }
    await list().catch(() => {});
    if (errors.length && !closed) { say(trouble(errors)); again.hidden = false; }
  }

  video.addEventListener('playing', () => works());
  again.addEventListener('click', start);
  for (const [kind, { key, kind: device }] of Object.entries(KINDS)) {
    selects[device].addEventListener('change', async () => {
      saveDevices({ [key]: selects[device].value });
      say('');
      try { await open(kind); } catch (err) { say(trouble([[KINDS[kind].name, err]])); }
    });
  }
  selects.audiooutput.addEventListener('change', () => saveDevices({ speakerId: selects.audiooutput.value }));
  q('.device-check-tone').addEventListener('click', () => testSpeaker(selects.audiooutput.value).catch(() => say('The speaker did not play.')));

  const answered = confirmDialog({
    title: 'Test your camera and microphone', action: 'It works', cancel: 'Not now', body,
    ready: (enable) => { works = enable; },
  });
  start();
  return answered.finally(() => {
    closed = true;
    stop('video');
    stop('audio');
    ctx?.close();
  });
}
