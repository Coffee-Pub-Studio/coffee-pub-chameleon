/* Sizes a booking page's frame on your own website to fit its content (plan-booking-pages.md, step 8). Optional: the frame works
   without it. Put it after the frame: <script src="https://<this server>/embed.js" async></script>. It listens for one message,
   { type: 'booking-height', height }, accepted only from this server's own origin and only from a frame on the page, and sets that
   frame's height (200 to 4000 pixels). It sends nothing, reads nothing else and keeps nothing. Plain enough to copy inline: then put
   this server's origin on the tag, <script data-origin="https://<this server>">...</script>. */
(function () {
  var me = document.currentScript;
  var origin = me && (me.getAttribute('data-origin') || (me.src ? new URL(me.src).origin : ''));
  if (!origin) return;
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.origin !== origin || !d || d.type !== 'booking-height' || typeof d.height !== 'number' || !isFinite(d.height)) return;
    var frames = document.getElementsByTagName('iframe');
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) { frames[i].style.height = Math.max(200, Math.min(4000, Math.ceil(d.height))) + 'px'; return; }
    }
  });
})();
