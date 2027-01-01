// Share links for a library module's files (documentation/plans/plan-attachments-vault.md, sections 7 and 12, step 5).
// The records are kept by server/vault-store.js (createShare, findShareByToken...) on the shared link piece
// (server/share-links.js, LinkRecords); this file holds the signed-in routes and the files kind of link: how one opens,
// its answer and its file routes. The public door itself (the page, the answer's route, the unlock and its cookie, the
// limits, the headers and "This link has ended.") is the shared piece's mountSharedDoor, for every kind of link.
//
// --- The seam, for the share sheet, the list of share links and the public page -----------------------------------------
// Signed in (the Vault's own frame; `:id` is the module's id, `?space=` the space), each needs the module's `share`
// permission (owners and moderators by default; never a guest pass or the access key). JSON bodies.
//   GET    /api/modules/:id/library/shares?space=          200 { shares: [share] }  (ended ones are gone from the list)
//   POST   /api/modules/:id/library/shares?space=          { name, files: [fid], days: 1|7|30, download?: bool, password?: string }
//                                                           201 { share, token, url: "/shared/<token>" }
//   PATCH  /api/modules/:id/library/shares/:sid?space=     { name?, files? }  its maker or an owner; 200 { share }
//   DELETE /api/modules/:id/library/shares/:sid?space=     Turn off (its maker, an owner or a moderator of the space); 200 { ok: true }
//   GET    /api/modules/:id/library/shares/:sid/address?space=   Copy link: its maker only, while it opens; 200 { url: "/shared/<token>" }
//   In the list each share also has `canTurnOff`, and `canCopy` (this person made it and its address can be copied again).
//   share: { id, name, files: [fid], by: <person key>, at, ends, download, hasPassword, opened }  (`opened`: how many times
//   its list was read; no address or person is kept). `files` holds only the files the person asking may see
//   (plan-vault-privacy.md); a file they can't see, named in POST or PATCH, is refused as one that is not there. A share
//   whose files are all hidden from them answers as not there (404), except that its maker still lists it (its `files`
//   then empty) and may turn it off. GET /api/modules/:id/library adds `shared: true|false` to each file
//   for someone with `share` only.
// Public (no session; a session cookie that comes along is never read; on a hosted install only on the environment's own
// host, where only that environment's links open):
//   GET  /shared/<token>                    the page (public/shared.html), the same page for every token, good or not
//   GET  /api/shared/<token>                200 { kind: "files", name, by: <first name>, ends, download, files: [file] }
//                                           401 { error: "This link needs its password.", password: true }
//                                           404 { error: "This link has ended.", ended: true }  for an unknown, wrong,
//                                               ended, turned off or emptied link, the Vault turned off or the space gone,
//                                               or a maker who can no longer see any of its files
//      `files` holds only the files its maker can still see, checked on every open; one they can't is left out as a removed
//      one is, and its routes below answer as for a file outside the set.
//                                           429 { error: "Too many tries. Wait a few minutes." }  (Retry-After)
//      file: { id, name, type, group, size, hasThumb, viewable?: false, uncheckedWhy?, content: <url>, thumb?: <url>, download?: <url> }
//            or { id, removed: true } for a file of the set no longer there ("File removed")
//   POST /api/shared/<token>/unlock         { password }  200 { ok: true } and the cookie; 401 { error: "That password isn't right." };
//                                           404 ended; 429 too many tries
//   GET  /api/shared/<token>/files/<fid>/content[?download=1]   the bytes, with ranges (206, 416), as the library sends them
//   GET  /api/shared/<token>/files/<fid>/thumb                  the small picture
//      404 { error: "There is no such file." } for a file outside the set, a download the link doesn't allow, a missing
//      thumbnail; 404 { error: "This PDF can't be opened here. Download it." } (or "...here." when download is off) for a
//      PDF kept as download only asked inline; 401 locked; 404 ended; 429 { error: "Too many files are open at once. Close some and try again." }
// The password cookie: `share_unlock`, HttpOnly, SameSite=Strict, Secure on https, Path=/api/shared/<token> (so it goes
// only with that link's own requests), Max-Age one hour or to the link's end if sooner; signed with the environment's
// secret over the link, its token's hash and its end. The page sends nothing itself: fetch() from the page carries it.
// A PDF reaches the page's viewer (/viewer/pdf, framed sandboxed) as bytes the page fetched and handed over.
'use strict';

const fs = require('fs');
const { API_HEADERS, answerAddress } = require('./share-links');
const { downloadOnly } = require('./vault-store');

const NO_SUCH_FILE = 'There is no such file.';
const NO_SUCH_SHARE = 'There is no such share link.';
const PDF_DOWNLOAD_ONLY = 'This PDF can\'t be opened here. Download it.';
const PDF_NOT_HERE = 'This PDF can\'t be opened here.';
const BUSY = 'Too many files are open at once. Close some and try again.';
const STREAMS_PER_ADDRESS = 12;

// Mounts the signed-in routes and answers the files kind of link for the public door (mountSharedDoor).
function mountVaultShares(app, deps) {
  const { express, vault, modules, store, word, libraryAccess, libraryHeaders, dropUploadBody, noteActivity, slugOf, makerCan, firstName } = deps;
  // The server log's line for a 5xx this answers (server/index.js serverFaultLine): its ref, or null.
  const faultLine = typeof deps.faultLine === 'function' ? deps.faultLine : () => null;
  const streams = new Map(); // "<slug>|<address>" -> open streams

  // --- signed in: make, list, change and turn off ------------------------------------------------------------------
  const refuseShare = (res, err) => {
    if (err && err.status && err.message) return res.status(err.status).json({ error: err.message });
    console.error(`A share link could not be saved: ${err && err.message}`);
    const ref = faultLine(res.req, 500, 'share', err);
    return res.status(500).json({ error: 'The share link could not be saved. Try again, or ask the admin if it keeps happening.', ...(ref ? { ref } : {}) });
  };
  // The access check before any of the body is read, then the small JSON body.
  const shareAccess = (req, res, next) => {
    const ctx = libraryAccess(req, res, 'share');
    if (!ctx) return dropUploadBody(req);
    req.shareCtx = ctx;
    next();
  };
  const smallJson = express.json({ limit: '64kb' });
  const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

  const mayTurnOff = (ctx, s) => s.by === ctx.by || ctx.owner || ctx.moderator;
  // A share as this person is shown it: without the ids of files hidden from them (ctx.sees, the library's one rule).
  // A share whose files are all hidden from this person is not theirs to see, change or turn off: it answers as one that is not there.
  // Its maker is the exception for seeing and turning it off: they made it, so it tells them nothing, and a file narrowed
  // after they made the link must not leave them unable to end it. Its `files` still holds only the files they can see.
  const shareHidden = (ctx, s) => s.files.length > 0 && s.files.every((fid) => { const r = vault.get(ctx.manifest.id, ctx.spaceId, fid); return Boolean(r) && !ctx.sees(r); });
  const ownShare = (ctx, s) => s.by === ctx.by;
  const seenShare = (ctx, s) => ({ ...s, files: s.files.filter((fid) => ctx.sees(vault.get(ctx.manifest.id, ctx.spaceId, fid))) });

  app.get('/api/modules/:id/library/shares', (req, res) => {
    const ctx = libraryAccess(req, res, 'share');
    if (!ctx) return;
    // `canTurnOff`: this person may turn that link off (its maker, an owner or this space's moderator). `canCopy`: they made it
    // and its address can be copied again; the address itself is never in the list.
    res.json({ shares: vault.listShares(ctx.manifest.id, ctx.spaceId).filter((s) => ownShare(ctx, s) || !shareHidden(ctx, s)).map((s) => ({ ...seenShare(ctx, s), canTurnOff: mayTurnOff(ctx, s), canCopy: vault.links.canCopy(vault.getShare(ctx.manifest.id, ctx.spaceId, s.id), ctx.by) })) });
  });

  // Copy link. A link whose files are all hidden from someone else answers them as one that is not there, as everywhere here.
  app.get('/api/modules/:id/library/shares/:sid/address', (req, res) => {
    const ctx = libraryAccess(req, res, 'share');
    if (!ctx) return;
    const s = vault.getShare(ctx.manifest.id, ctx.spaceId, req.params.sid);
    if (!s || (!ownShare(ctx, s) && shareHidden(ctx, s))) return res.status(404).json({ error: NO_SUCH_SHARE });
    answerAddress(res, { records: vault.links, moduleId: ctx.manifest.id, holderId: ctx.spaceId, id: s.id, by: ctx.by, opens: (token) => Boolean(openShare(token)), missing: NO_SUCH_SHARE });
  });

  app.post('/api/modules/:id/library/shares', shareAccess, smallJson, (req, res) => {
    const ctx = req.shareCtx;
    const b = body(req);
    if (b.days !== undefined && typeof b.days !== 'number') return res.status(400).json({ error: 'A share link ends after 1, 7 or 30 days.' });
    if (b.download !== undefined && typeof b.download !== 'boolean') return res.status(400).json({ error: 'Allow download is on or off.' });
    if (b.password !== undefined && b.password !== null && typeof b.password !== 'string') return res.status(400).json({ error: 'A password is text.' });
    if (b.download === true && !ctx.can('download')) return res.status(403).json({ error: `Your role can't download from ${ctx.name}, so its share links can't allow it.` });
    vault.dropEndedShares(ctx.manifest.id, ctx.spaceId);
    try {
      const made = vault.createShare(ctx.manifest.id, ctx.spaceId, { name: b.name, files: b.files, by: ctx.by, days: b.days === undefined ? 7 : b.days, download: b.download === true, password: b.password || '', visible: ctx.sees });
      noteActivity(ctx.manifest.id, 'made a share link', ctx.by, `space:${ctx.spaceId}`);
      res.status(201).json({ share: made.share, token: made.token, url: `/shared/${made.token}` });
    } catch (err) {
      refuseShare(res, err);
    }
  });

  app.patch('/api/modules/:id/library/shares/:sid', shareAccess, smallJson, (req, res) => {
    const ctx = req.shareCtx;
    const s = vault.getShare(ctx.manifest.id, ctx.spaceId, req.params.sid);
    if (!s || shareHidden(ctx, s)) return res.status(404).json({ error: NO_SUCH_SHARE });
    if (s.by !== ctx.by && !ctx.owner) return res.status(403).json({ error: `Only the person who made this share link, or ${word('owner', { a: true })}, can change it.` });
    const b = body(req);
    if (b.files !== undefined && s.download && !ctx.can('download')) return res.status(403).json({ error: `Your role can't download from ${ctx.name}, so you can't change the files of a link that allows it.` });
    // A file the link's maker can't see is not one it can hold (openShare would never serve it): refused only when the change ADDS it (a file already on the link stays as it is) and the person changing it can see it, so the
    // answer tells them nothing new; a file they can't see, or an unknown id, still gets the store's own "no such file".
    if (Array.isArray(b.files) && b.files.length) {
      const makerSees = makerCan(s.by, ctx.spaceId, ctx.manifest.id, s.download ? ['share', 'download'] : ['share']);
      if (b.files.some((fid) => { if (s.files.includes(String(fid))) return false; const r = vault.get(ctx.manifest.id, ctx.spaceId, String(fid)); return Boolean(r) && ctx.sees(r) && !(makerSees && makerSees(r)); })) return res.status(400).json({ error: "The person who made this link can't see that file." });
    }
    try {
      res.json({ share: seenShare(ctx, vault.updateShare(ctx.manifest.id, ctx.spaceId, s.id, { name: b.name, files: b.files, visible: ctx.sees })) });
    } catch (err) {
      refuseShare(res, err);
    }
  });

  app.delete('/api/modules/:id/library/shares/:sid', (req, res) => {
    const ctx = libraryAccess(req, res, 'share');
    if (!ctx) return;
    const s = vault.getShare(ctx.manifest.id, ctx.spaceId, req.params.sid);
    if (!s || (!ownShare(ctx, s) && shareHidden(ctx, s))) return res.status(404).json({ error: NO_SUCH_SHARE });
    if (!mayTurnOff(ctx, s)) return res.status(403).json({ error: `Only the person who made this share link, ${word('owner', { a: true })} or a ${word('moderator')} of this ${word('space')} can turn it off.` });
    if (!vault.revokeShare(ctx.manifest.id, ctx.spaceId, req.params.sid)) return res.status(404).json({ error: NO_SUCH_SHARE });
    noteActivity(ctx.manifest.id, 'turned off a share link', ctx.by, `space:${ctx.spaceId}`);
    res.json({ ok: true });
  });

  // --- the files kind of link, for the public door ---------------------------------------------------------------------
  const address = (req) => `${slugOf()}|${req.ip || 'unknown'}`;

  // The share a token opens here, with its module and space: { moduleId, spaceId, link, share, manifest } or null. Every
  // library module's links are looked through (each compared in constant time), and a link opens only while its module
  // is on in its space and the space is there.
  function openShare(token) {
    let found = null;
    for (const moduleId of vault.libraryModules()) {
      const f = vault.findShareByToken(moduleId, token);
      if (f && !found) found = { moduleId, ...f };
    }
    if (!found) return null;
    const on = modules.enabled(found.moduleId);
    if (!on || !on.manifest.library || !modules.isOnIn(found.moduleId, found.spaceId) || !store.spaceById(found.spaceId)) return null;
    // The link is its maker's: it ends when they are gone, out of the space, or no longer allowed to share (or to download).
    const sees = makerCan(found.share.by, found.spaceId, found.moduleId, found.share.download ? ['share', 'download'] : ['share']);
    if (!sees) return null;
    // And it holds only the files its maker can still see, rechecked on every open (plan-vault-privacy.md, decision 8): one
    // they can't drops out, as a removed file does (dropFromShares), and a link with no such file left has ended, as an
    // emptied one has. A record gone but still listed stays as { removed: true }, as before. The stored link is untouched,
    // so a file shown to the maker again comes back.
    let open = 0;
    const files = found.share.files.filter((fid) => {
      const r = vault.get(found.moduleId, found.spaceId, fid);
      if (!r) return true;
      if (!sees(r)) return false;
      open += 1;
      return true;
    });
    if (!open) return null;
    const share = { ...found.share, files };
    return { moduleId: found.moduleId, spaceId: found.spaceId, link: share, share, manifest: on.manifest };
  }

  function answer(req, res, found) {
    const { moduleId, spaceId, share } = found;
    const base = `/api/shared/${req.params.token}/files`;
    const files = share.files.map((fid) => {
      const r = vault.get(moduleId, spaceId, fid);
      if (!r) return { id: fid, removed: true };
      return {
        id: r.id, name: r.name, type: r.type, group: r.group, size: r.size, hasThumb: Boolean(r.thumb),
        ...downloadOnly(r),
        content: `${base}/${r.id}/content`,
        ...(r.thumb ? { thumb: `${base}/${r.id}/thumb` } : {}),
        ...(share.download ? { download: `${base}/${r.id}/content?download=1` } : {}),
      };
    });
    vault.noteShareOpened(moduleId, spaceId, share.id);
    res.json({ kind: 'files', name: share.name, by: firstName(share.by), ends: share.ends, download: Boolean(share.download), files });
  }

  function sendSharedFile(req, res, thumb, access) {
    const found = access(req, res);
    if (!found) return;
    const { moduleId, spaceId, share } = found;
    const download = !thumb && req.query.download === '1';
    const fid = String(req.params.fid);
    const r = share.files.includes(fid) ? vault.get(moduleId, spaceId, fid) : null;
    if (!r || (thumb && !r.thumb) || (download && !share.download)) return res.status(404).json({ error: NO_SUCH_FILE });
    if (!thumb && !download && r.viewable === false) return res.status(404).json({ error: share.download ? PDF_DOWNLOAD_ONLY : PDF_NOT_HERE });
    const file = vault.filePath(spaceId, r.id, thumb);
    const key = address(req);
    if (!thumb) {
      if ((streams.get(key) || 0) >= STREAMS_PER_ADDRESS) return res.status(429).set('Retry-After', '2').json({ error: BUSY });
      streams.set(key, (streams.get(key) || 0) + 1);
      let freed = false;
      res.once('close', () => {
        if (freed) return;
        freed = true;
        const v = (streams.get(key) || 0) - 1;
        if (v > 0) streams.set(key, v); else streams.delete(key);
      });
    }
    const headers = { ...(thumb ? libraryHeaders(r.thumb.type, r.name, 'inline') : libraryHeaders(r.type, r.name, download ? 'attachment' : 'inline')), ...API_HEADERS };
    res.sendFile(file, { acceptRanges: true, etag: true, lastModified: true, cacheControl: false, dotfiles: 'allow', headers }, (err) => {
      if (!err || res.headersSent) return;
      res.removeHeader('Content-Disposition');
      res.type('application/json');
      if (err.status === 416) {
        let size = 0;
        try { size = fs.statSync(file).size; } catch { /* gone */ }
        res.removeHeader('Content-Range');
        return res.status(416).set('Content-Range', `bytes */${size}`).json({ error: 'That part of the file is out of range.' });
      }
      if (err.status === 404 || err.code === 'ENOENT') return res.status(404).json({ error: NO_SUCH_FILE });
      if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The file could not be read.' });
      const status = err.status >= 500 && err.status < 600 ? err.status : 500;
      const ref = faultLine(req, status, 'read', err);
      return res.status(status).json({ error: 'The file could not be read.', ...(ref && status === 500 ? { ref } : {}) });
    });
  }
  // A file of the link and its small picture, opened through the door's access (the headers, the token, the password).
  function routes(door, access) {
    door.get('/api/shared/:token/files/:fid/content', (req, res) => sendSharedFile(req, res, false, access));
    door.get('/api/shared/:token/files/:fid/thumb', (req, res) => sendSharedFile(req, res, true, access));
  }

  return { name: 'files', open: openShare, answer, routes };
}

module.exports = { mountVaultShares };
