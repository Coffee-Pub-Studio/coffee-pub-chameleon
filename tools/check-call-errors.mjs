#!/usr/bin/env node
// check-call-errors.mjs -- why a call could not start, in words a person can act on (public/call-errors.js).
// Pure cases for each class, and a source assertion that the one fixed sentence is gone and every call.connect asks the helper.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callAddressProblem, callConnectProblem, callDetail } from '../public/call-errors.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const ok = (cond, what) => { if (!cond) { failed++; console.error(`FAIL ${what}`); } };
const lk = (reasonName, status, message) => Object.assign(new Error(message), { reasonName, status });

// Before connecting.
ok(callAddressProblem('ws://live.example.com', 'https:')?.kind === 'insecure', 'https page, ws:// address: insecure');
ok(/X-Forwarded-Proto/.test(callAddressProblem('ws://live.example.com', 'https:').say), 'the insecure sentence names the proxy header');
ok(callAddressProblem('wss://live.example.com', 'https:') === null, 'https page, wss:// address: fine');
ok(callAddressProblem('ws://localhost:7880', 'http:') === null, 'http page, ws:// address: fine');
ok(callAddressProblem(undefined, 'https:')?.kind === 'address', 'no address: said');
ok(callAddressProblem('http://x', 'http:')?.kind === 'address', 'a non-websocket address: said');

// After a failed connect (messages as livekit-client 2.x builds them).
const cases = [
  ['refused', lk('NotAllowed', 401, 'could not establish signal connection: invalid token')],
  ['refused', lk('NotAllowed', 403, 'could not establish signal connection: permissions denied')],
  ['refused', lk('InternalError', 401, 'x')],
  ['noanswer', lk('ServerUnreachable', undefined, 'could not establish signal connection')],
  ['noanswer', lk('WebSocket', undefined, 'could not establish signal connection: WS closed unexpectedly with code 1006')],
  ['noanswer', lk('Timeout', undefined, 'could not establish signal connection: connection has timed out (signal)')],
  ['notservice', lk('ServiceNotFound', 404, 'v1 RTC path not found')],
  ['notservice', lk('InternalError', 404, 'x')],
  ['noanswer', new TypeError('Failed to fetch')],
  ['media', lk('InternalError', undefined, 'could not establish signal connection: could not establish pc connection')],
  ['media', lk('InternalError', undefined, 'could not establish PC connection, boom')],
  ['other', lk('InternalError', undefined, 'something odd happened')],
  ['other', new Error('')],
  ['stopped', lk('Cancelled', undefined, 'Signal connection aborted')],
];
for (const [kind, err] of cases) {
  const got = callConnectProblem(err, 'wss://live.example.com');
  ok(got.kind === kind, `${err.reasonName || 'plain'} "${err.message}" is ${kind}, got ${got.kind}`);
  if (kind !== 'stopped') ok(got.say.startsWith('Call not started: ') && got.say.length < 260, `${kind}: plain, short`);
}
ok(callConnectProblem(lk('Timeout'), 'wss://live.example.com').say.includes('live.example.com'), 'noanswer names the address');
ok(callConnectProblem(lk('InternalError', 0, 'something odd happened'), '').say.includes('something odd happened'), 'other keeps the library message');

// The detail line: the library's facts, never a token or a URL query.
ok(callDetail(lk('WebSocket', 404, 'WS closed')) === 'Detail: WebSocket, status 404, WS closed', 'detail: reason, status, message');
ok(callDetail(new Error('')) === '', 'detail: nothing to say, no line');
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJ2aWRlbyI6e30.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const leaky = [
  lk('WebSocket', 0, `failed wss://live.example.com/rtc?access_token=${JWT}&protocol=15 now`),
  lk('Timeout', 0, `GET https://live.example.com/rtc/validate?token=${JWT} 404`),
  lk('InternalError', 0, `bad ${JWT} here`),
  lk('InternalError', 0, 'x'.repeat(300)),
];
for (const e of leaky) {
  const d = callDetail(e);
  const said = callConnectProblem(e, `wss://live.example.com/?access_token=${JWT}`);
  ok(!d.includes(JWT) && !/access_token|token=|eyJ|\?|protocol=15/.test(d), `detail leaks nothing: ${d}`);
  ok(d.length <= 'Detail: InternalError, '.length + 100 + 12, 'detail is short');
  ok(!(said.say + said.detail).includes(JWT) && !/[?]/.test(said.say), 'sentence and detail never carry the token or a query');
}
ok(callDetail(leaky[0]).includes('live.example.com'), 'a link is cut to its host');
ok(/^Detail: /.test(callConnectProblem(lk('Timeout'), 'wss://live.example.com').detail), 'a connect problem carries its detail');
ok(callConnectProblem(lk('Timeout'), 'wss://h').say !== callConnectProblem(lk('ServiceNotFound', 404), 'wss://h').say, 'no answer and not a call service read differently');

// Source: the fixed sentence is gone and each connect goes through the helper.
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
for (const f of ['public/space.js', 'public/module-host.js']) {
  const src = read(f);
  ok(!/voice and video are unreachable/.test(src), `${f}: the fixed sentence is gone`);
  ok(/callConnectProblem\(/.test(src) && /callAddressProblem\(/.test(src), `${f}: asks call-errors.js`);
}
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('check-call-errors: ok');
