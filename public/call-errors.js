// Why a call could not start, in words a person can act on. One place turns what the call service's library throws (and
// the address the server gave) into a sentence; the call, the OBS viewer and the guest door all ask here
// (tools/check-call-errors.mjs). Pure: no page, no library import, so a check can run it.
//
// The classes, from what livekit-client throws (ConnectionError: reason, reasonName, status, message):
//   insecure     the page is https but the call address is ws:// (found before connecting; the browser would block it)
//   refused      NotAllowed, or a 401/403 answer: the call service did not accept the key the token was signed with
//   unreachable  ServerUnreachable, WebSocket, Timeout, ServiceNotFound: the address did not answer as a call service
//   media        the service answered but the sound and video link failed ("could not establish pc connection")
//   other        anything else: the library's own message, short

const HOW = 'Ask whoever runs this server';

// The address is the part a person can check: the host of the call address, never the token.
function hostOf(url) {
  try { return new URL(url).host; } catch { return ''; }
}

// Before connecting: a secure page cannot open an insecure call address. Null when the address is fine.
export function callAddressProblem(url, pageProtocol) {
  if (typeof url !== 'string' || !/^wss?:\/\//i.test(url)) {
    return { kind: 'address', say: `Call not started: the server gave no usable call address. ${HOW} to check LIVEKIT_HOST.` };
  }
  if (pageProtocol === 'https:' && /^ws:\/\//i.test(url)) {
    return {
      kind: 'insecure',
      say: `Call not started: this page is secure but the call address (${hostOf(url)}) is not. ${HOW} to make the proxy send the X-Forwarded-Proto: https header.`,
    };
  }
  return null;
}

// After a failed connect: { kind, say } for what the library threw.
export function callConnectProblem(err, url) {
  const reason = String(err?.reasonName || '');
  const status = Number(err?.status) || 0;
  const message = String(err?.message || '');
  const host = hostOf(url);
  if (reason === 'Cancelled' || reason === 'LeaveRequest') return { kind: 'stopped', say: '' };
  if (reason === 'NotAllowed' || status === 401 || status === 403 || /invalid token|not allowed|unauthori[sz]ed|permission denied/i.test(message)) {
    return { kind: 'refused', say: `Call not started: the call service did not accept this server's key. ${HOW} to make the call service and this server use the same key and secret.` };
  }
  if (/pc connection|peer connection|ice connection|dtls/i.test(message)) {
    return { kind: 'media', say: `Call not started: the call service answered, but sound and video could not connect. ${HOW} to open port 7881 (TCP) and the call service's UDP ports.` };
  }
  if (['ServerUnreachable', 'WebSocket', 'Timeout', 'ServiceNotFound'].includes(reason) || /signal connection|websocket|timed out|failed to fetch/i.test(message)) {
    return { kind: 'unreachable', say: `Call not started: the call service${host ? ` at ${host}` : ''} did not answer. ${HOW} to check its address and certificate, and that the proxy passes WebSockets.` };
  }
  const short = message.replace(/\s+/g, ' ').trim().slice(0, 120);
  return { kind: 'other', say: `Call not started: ${short || 'the call service gave no reason'}.`.replace(/\.\.$/, '.') };
}
