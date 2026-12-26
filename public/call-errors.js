// Why a call could not start, in words a person can act on. One place turns what the call service's library throws (and
// the address the server gave) into a sentence; the call, the OBS viewer and the guest door all ask here
// (tools/check-call-errors.mjs). Pure: no page, no library import, so a check can run it.
//
// The classes, from what livekit-client throws (ConnectionError: reason, reasonName, status, message):
//   insecure     the page is https but the call address is ws:// (found before connecting; the browser would block it)
//   refused      NotAllowed, or a 401/403 answer: the call service did not accept the key the token was signed with
//   noanswer     ServerUnreachable, WebSocket, Timeout, "failed to fetch": nothing answered (DNS, certificate, proxy, network)
//   notservice   ServiceNotFound or a 404: the address answered but is not the call service (a wrong proxy route)
//   media        the service answered but the sound and video link failed ("could not establish pc connection")
//   other        anything else: the library's own message, short

const HOW = 'Ask whoever runs this server';

// The address is the part a person can check: the host of the call address, never the token.
function hostOf(url) {
  try { return new URL(url).host; } catch { return ''; }
}

// The library's facts in one short plain line, for a person to copy: the reason, the status and a cut message. Never a
// token or a URL: a link in the message is cut to its host (no path, no query string) and a long token-like run is dropped.
function cleanMessage(raw, max) {
  return String(raw || '')
    .replace(/\b(?:wss?|https?):\/\/([^\s/?#'")]+)[^\s'")]*/gi, '$1')
    .replace(/\b(access_token|token|authorization)=\S+/gi, '$1=removed')
    .replace(/\beyJ[\w-]*\.[\w.-]+/g, 'removed')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, 'removed')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}
export function callDetail(err) {
  const reason = String(err?.reasonName || '');
  const status = Number(err?.status) || 0;
  const message = cleanMessage(err?.message, 100);
  const parts = [reason, status ? `status ${status}` : '', message].filter(Boolean);
  return parts.length ? `Detail: ${parts.join(', ')}` : '';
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
  const detail = callDetail(err);
  if (reason === 'Cancelled' || reason === 'LeaveRequest') return { kind: 'stopped', say: '', detail: '' };
  if (reason === 'NotAllowed' || status === 401 || status === 403 || /invalid token|not allowed|unauthori[sz]ed|permission denied/i.test(message)) {
    return { kind: 'refused', detail, say: `Call not started: the call service did not accept this server's key. ${HOW} to make the call service and this server use the same key and secret.` };
  }
  if (/pc connection|peer connection|ice connection|dtls/i.test(message)) {
    return { kind: 'media', detail, say: `Call not started: the call service answered, but sound and video could not connect. ${HOW} to open port 7881 (TCP) and the call service's UDP ports.` };
  }
  if (reason === 'ServiceNotFound' || status === 404) {
    return { kind: 'notservice', detail, say: `Call not started: ${host ? `${host} answered` : 'the address answered'}, but it is not the call service. ${HOW} to check that the proxy sends this address to the call service.` };
  }
  if (['ServerUnreachable', 'WebSocket', 'Timeout'].includes(reason) || /signal connection|websocket|timed out|failed to fetch/i.test(message)) {
    return { kind: 'noanswer', detail, say: `Call not started: the call service${host ? ` at ${host}` : ''} did not answer. ${HOW} to check the address, the certificate and that the proxy passes WebSockets.` };
  }
  const short = cleanMessage(message, 120);
  return { kind: 'other', detail, say: `Call not started: ${short || 'the call service gave no reason'}.`.replace(/\.\.$/, '.') };
}
