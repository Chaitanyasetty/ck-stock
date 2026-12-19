/*
 * CK Stock Check · IST PHOTOS · photos.js · v1.0 · 16 Dec 2026
 * Loaded by the loader at the end of ist.js (same pattern as trips.js). ist.js itself is not changed.
 * Talks to IstPhotos.gs (istPhoto / istPhotoGet) and Ist.gs (istList / istInfo) through the live-scan door.
 *
 *  ONE SCAN, TWO PICTURES, ONE IMAGE
 *   · Every camera read keeps the TAG picture (the frame the scanner read) — no extra tap.
 *   · After ↑ Send / ↓ Receive is saved: 📸 Whole piece (phone camera) → one image: the piece + the tag in a corner
 *     + a strip (OUT/IN · store · who · time). Skip keeps the tag picture alone. A save is never blocked.
 *   · Ask (Search bar / IST Ask card): 📷 Photo → the same image with "NEED SIZE 42 · photo shows our 44",
 *     shared to the other store's person with the caption filled in.
 *   · They asked us: after ↑ Send, "Send photo to <store>".
 *   · Photos are saved in Drive (CK IST Photos › yyyy-MM) and linked on the IST as a Note:  Photo <ms> <OUT|IN|ASK> <key> <driveId>
 *     Weak signal: kept on the phone (IndexedDB) and sent by itself.
 *   · Not right? Flag it (on a piece received) → Note:  Flag <ms> <key> <reason> by <name>
 *   · IST tab: 🔎 Find a piece (barcode / style → history + photos) · 📋 Evening report (share) · photo count on each line.
 *   · Until 30 Dec: Post to group (IST CK SARATH) in the team's caption format, with the image.
 * Undo: delete the photos loader lines at the end of ist.js (raise ist.js?v= in index.html). Photos stay in Drive.
 */
(function () {
  if (window.__photosLoaded) return; window.__photosLoaded = true;
  var GROUP_UNTIL = new Date(2026, 11, 31, 0, 0, 0).getTime();     // "Post to group" shows until 30 Dec (inclusive)
  var STORE_NAME = 'CK Sarath City';
  var $ = function (id) { return document.getElementById(id); };
  var MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

  // ---------- helpers (same as ist.js / trips.js)
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function me() { return ls('ck_ist_me'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function first(n) { return String(n || '').trim().split(' ')[0]; }
  function hm(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function sameDay(ms) { return !!ms && new Date(ms).toDateString() === new Date().toDateString(); }
  function dmy(ms) { var d = new Date(ms); return ('0' + d.getDate()).slice(-2) + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + String(d.getFullYear()).slice(-2); }
  function when(ms) { if (!ms) return ''; if (sameDay(ms)) return hm(ms); var d = new Date(ms); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + hm(ms); }
  function rs(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : 0; }
  function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function ms(v) { var n = Number(v); if (n > 0) return n; var d = Date.parse(v); return d > 0 ? d : 0; }
  function keyOf(code, style, size) { return String(code || ((style || '') + '/' + (size || ''))).replace(/\s+/g, '_').toUpperCase(); }
  function live(t) { return (t.pieces || []).filter(function (p) { return p.state !== 'CANCELLED'; }); }
  function isWe(t) { return t.type !== 'They requested'; }
  function themOf(t) { var a = String(t && t.them || '').split(' · ').filter(Boolean); return a[a.length - 1] || ''; }
  function lookup(code) { try { var r = window.__ck && window.__ck.lookup ? window.__ck.lookup(code) : null; return r && r.state === 'FOUND' && r.item ? r : null; } catch (e) { return null; } }
  function styleInfo(style) {
    try { var I = window.__ck && window.__ck.idx ? window.__ck.idx() : null, s = I && I.styles[String(style).toUpperCase()]; return s ? { desc: [s.desc, s.colour].filter(Boolean).join(' · '), mrp: rs(s.mrp) } : null; } catch (e) { return null; }
  }

  // ---------- IST data (own copy: istList, at most every 20 s)
  var L = { t: [], contacts: null, phones: {}, set: {}, at: 0, loading: null };
  function list(force) {
    if (L.loading) return L.loading;
    if (!force && Date.now() - L.at < 20000) return Promise.resolve(L);
    var p = pin(); if (!p) return Promise.resolve(L);
    L.loading = call('istList', [p]).then(function (r) {
      L.loading = null;
      if (r && r.ok) { L.t = r.tickets || []; L.contacts = r.contacts || null; L.phones = r.phones || {}; L.set = r.settings || {}; L.at = Date.now(); }
      return L;
    }, function () { L.loading = null; return L; });
    return L.loading;
  }
  window.addEventListener('ck-ist-live', function () { L.at = 0; });   // Firebase: next look reads the fresh list
  function contactsOf(store) {
    var out = [], seen = {}, k;
    if (L.contacts) for (k in L.contacts) if (norm(k) === norm(store)) L.contacts[k].forEach(function (c) { var d = String(c.phone).replace(/\D/g, '').slice(-10); if (!seen[d]) { seen[d] = 1; out.push(c); } });
    for (k in L.phones) if (norm(k) === norm(store)) { var d2 = String(L.phones[k]).replace(/\D/g, '').slice(-10); if (!seen[d2]) out.push({ name: '', phone: L.phones[k] }); }
    return out;
  }
  /** Photo / Flag tokens in an IST note */
  function marks(t) {
    if (t.__ph && t.__ph.note === t.note) return t.__ph;
    var o = { note: t.note, photos: [], flags: [] };
    String(t.note || '').split(' · ').forEach(function (seg) {
      seg = seg.trim(); var m;
      if ((m = /^Photo (\d{12,14}) (OUT|IN|ASK) (\S+) ([\w-]{10,})$/.exec(seg))) o.photos.push({ at: +m[1], kind: m[2], key: m[3], id: m[4] });
      else if ((m = /^Flag (\d{12,14}) (\S+) (.+) by (.+)$/.exec(seg))) o.flags.push({ at: +m[1], key: m[2], reason: m[3], by: m[4] });
    });
    t.__ph = o; return o;
  }

  // =====================================================================================
  // 1 · the TAG picture: the frame the live scanner was looking at when it read the code
  // =====================================================================================
  var FR = { a: null, b: null, at: 0, use: 'a' };         // two canvases: the last good frame is never half-drawn
  var TAG = null;                                        // { code, blob, url, at, ist }
  var PEND = null, ASKTAG = null;                        // tag of the IST scan in progress · tag of the last Search scan
  function grab() {
    var v = document.querySelector('.cam-ov:not(.hide) video');
    if (!v || v.paused || v.readyState < 2 || !v.videoWidth) return;
    var next = FR.use === 'a' ? 'b' : 'a', c = FR[next] || (FR[next] = document.createElement('canvas'));
    var s = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    var w = Math.round(v.videoWidth * s), h = Math.round(v.videoHeight * s);
    if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    try { c.getContext('2d').drawImage(v, 0, 0, w, h); FR.use = next; FR.at = Date.now(); } catch (e) {}
  }
  setInterval(function () { if (!document.hidden) grab(); }, 300);
  function tagFromFrame() {
    if (!FR.at || Date.now() - FR.at > 2500) return Promise.resolve(null);
    var c = FR[FR.use];
    return new Promise(function (ok) { try { c.toBlob(function (b) { ok(b); }, 'image/jpeg', 0.85); } catch (e) { ok(null); } });
  }
  // the app's Photo fallback (phone camera → #cam): that picture is the tag picture
  var CAMFILE = null;
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || t.id !== 'cam' || !t.files || !t.files[0]) return;
    CAMFILE = { blob: t.files[0], at: Date.now() };
  }, true);
  function hookTake() {
    var orig = window.__istTake;
    if (typeof orig !== 'function' || orig.__ph) return false;
    var wrapped = function (code) {
      var taken = false;
      try { taken = orig(code); } finally {
        var at = Date.now(), cf = CAMFILE && at - CAMFILE.at < 60000 ? CAMFILE.blob : null; CAMFILE = null;
        (cf ? Promise.resolve(cf) : tagFromFrame()).then(function (b) {
          var t = { code: String(code || '').trim(), blob: b, at: at, ist: !!taken };
          if (taken) PEND = t; else ASKTAG = t;
        });
      }
      return taken;
    };
    wrapped.__ph = true; window.__istTake = wrapped; return true;
  }
  (function wait(n) { if (!hookTake() && n < 200) setTimeout(function () { wait(n + 1); }, 150); })(0);
  setInterval(hookTake, 3000);                           // ist.js reloaded? wrap again

  // =====================================================================================
  // 2 · images: shrink, compose (whole piece + tag in a corner + strip)
  // =====================================================================================
  function loadImg(blob) {
    if (window.createImageBitmap) return createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(viaImg);
    return viaImg();
    function viaImg() { return new Promise(function (ok, no) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { ok(im); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); }; im.onerror = function () { no(new Error('Could not read that photo')); }; im.src = u; }); }
  }
  function dims(im) { return { w: im.naturalWidth || im.width, h: im.naturalHeight || im.height }; }
  /** main = whole piece (or null), tag = tag picture (or null), strip = text line → JPEG blob */
  function compose(main, tag, strip) {
    return Promise.all([main ? loadImg(main) : null, tag ? loadImg(tag) : null]).then(function (im) {
      var base = im[0] || im[1]; if (!base) throw new Error('No picture');
      var d = dims(base), s = Math.min(1, 1600 / Math.max(d.w, d.h)), W = Math.round(d.w * s), H = Math.round(d.h * s);
      var band = Math.max(44, Math.round(Math.min(W, H) * 0.075));
      var c = document.createElement('canvas'); c.width = W; c.height = H + band;
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H + band);
      g.drawImage(base, 0, 0, W, H);
      if (im[0] && im[1]) {                              // tag in the bottom-right corner, readable
        var t = dims(im[1]), box = Math.round(Math.min(W, H) * 0.46), ts = Math.min(box / t.w, box / t.h);
        var tw = Math.round(t.w * ts), th = Math.round(t.h * ts), m = Math.round(Math.min(W, H) * 0.025), x = W - tw - m, y = H - th - m;
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 4, y - 2, tw + 12, th + 12);
        g.fillStyle = '#fff'; g.fillRect(x - 6, y - 6, tw + 12, th + 12);
        g.drawImage(im[1], x, y, tw, th);
      }
      g.fillStyle = '#161514'; g.fillRect(0, H, W, band);
      g.fillStyle = '#fff'; g.textBaseline = 'middle';
      var fs = Math.round(band * 0.42); g.font = '600 ' + fs + 'px -apple-system, Helvetica, Arial, sans-serif';
      var txt = String(strip || ''); while (txt.length > 8 && g.measureText(txt).width > W - band * 0.6) txt = txt.slice(0, -2);
      if (txt !== String(strip || '')) txt += '…';
      g.fillText(txt, Math.round(band * 0.3), H + band / 2);
      return new Promise(function (ok, no) { c.toBlob(function (b) { b ? ok(b) : no(new Error('Could not make the picture')); }, 'image/jpeg', 0.84); });
    });
  }
  function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = no; r.readAsDataURL(blob); }); }

  // =====================================================================================
  // 3 · the photo queue (IndexedDB · survives a closed app · sends when there is signal)
  // =====================================================================================
  var DBP = null, MEMQ = {}, PUMPING = false;
  function db() {
    if (DBP) return DBP;
    DBP = new Promise(function (ok) {
      try {
        var rq = indexedDB.open('ck_ist_photos', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('q', { keyPath: 'id' }); };
        rq.onsuccess = function () { ok(rq.result); }; rq.onerror = function () { ok(null); };
      } catch (e) { ok(null); }
    });
    return DBP;
  }
  function qAll() {
    return db().then(function (d) {
      if (!d) return Object.keys(MEMQ).map(function (k) { return MEMQ[k]; });
      return new Promise(function (ok) { try { var r = d.transaction('q').objectStore('q').getAll(); r.onsuccess = function () { ok(r.result || []); }; r.onerror = function () { ok([]); }; } catch (e) { ok([]); } });
    });
  }
  function qPut(j) {
    return db().then(function (d) {
      if (!d) { MEMQ[j.id] = j; return; }
      return new Promise(function (ok) { try { var tx = d.transaction('q', 'readwrite'); tx.objectStore('q').put(j); tx.oncomplete = ok; tx.onerror = function () { MEMQ[j.id] = j; ok(); }; } catch (e) { MEMQ[j.id] = j; ok(); } });
    });
  }
  function qDel(id) {
    delete MEMQ[id];
    return db().then(function (d) {
      if (!d) return;
      return new Promise(function (ok) { try { var tx = d.transaction('q', 'readwrite'); tx.objectStore('q').delete(id); tx.oncomplete = ok; tx.onerror = ok; } catch (e) { ok(); } });
    });
  }
  var QN = 0;                                            // jobs still on this phone (shown on the IST tab)
  function enqueue(j) { j.id = j.id || 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); return qPut(j).then(function () { pump(); return j; }); }
  /** the IST line a job belongs to (null = not in the sheet yet) */
  function match(j) {
    var best = null, bd = 1e15;
    L.t.forEach(function (t) {
      if (j.store && norm(t.store) !== norm(j.store)) return;
      live(t).forEach(function (p) {
        var d;
        if (j.kind === 'ASK') {
          if (p.dir !== 'IN' || norm(p.reqBy || t.openedBy) !== norm(j.by) || (j.styles || []).indexOf(p.style) < 0) return;
          var ra = ms(p.reqAt) || ms(t.openedMs); if (ra < j.at - 5 * 60000 || ra > j.at + 120 * 60000) return; d = Math.abs(ra - j.at);
        } else {
          if (p.dir !== j.dir || p.state !== 'DONE' || norm(p.by) !== norm(j.by)) return;
          if (j.code ? String(p.barcode) !== String(j.code) : !(p.style === j.style && String(p.size) === String(j.size))) return;
          d = Math.abs(ms(p.at) - j.at); if (d > 30 * 60000) return;
        }
        if (d < bd) { bd = d; best = t; }
      });
    });
    return best;
  }
  function pump() {
    if (PUMPING || !pin()) return;
    PUMPING = true;
    qAll().then(function (jobs) {
      QN = jobs.length; paint();
      if (!jobs.length) return;
      jobs.sort(function (a, b) { return a.at - b.at; });
      return list(true).then(function () {
        return jobs.reduce(function (pr, j) { return pr.then(function () { return step(j); }); }, Promise.resolve());
      });
    }).then(function () { PUMPING = false; return qAll(); }, function () { PUMPING = false; return qAll(); }).then(function (jobs) {
      QN = (jobs || []).length; paint();
      if (QN) setTimeout(pump, 30000);
    });
  }
  function step(j) {
    var p = pin();
    var up = (j.blob && !j.file) ? b64(j.blob).then(function (data) {
      return call('istPhoto', [p, { mime: 'image/jpeg', data: data, ms: j.at, kind: j.kind, store: j.store, by: j.by, style: j.style || (j.styles || []).join(' '), size: j.size || '' }]);
    }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && (r.error || r.message)) || 'Photo not saved');
      j.file = r.id; j.blob = null; return qPut(j);
    }) : Promise.resolve();
    return up.then(function () {
      var t = match(j);
      if (!t) { if (Date.now() - j.at > 48 * 3600e3) return qDel(j.id); return; }          // not in the sheet yet — next round
      var note = j.kind === 'FLAG' ? 'Flag ' + j.at + ' ' + j.key + ' ' + j.reason + ' by ' + j.by : j.file ? 'Photo ' + j.at + ' ' + j.kind + ' ' + j.key + ' ' + j.file : '';
      if (!note) return qDel(j.id);
      if (String(t.note || '').indexOf(note) >= 0) return qDel(j.id);                         // already linked
      return call('istInfo', [p, { id: t.id, note: note, by: j.by }]).then(function (r) {
        if (r && r.ok) { t.note = (t.note ? t.note + ' · ' : '') + note; t.__ph = null; return qDel(j.id); }
      });
    }).catch(function () {});
  }
  window.addEventListener('online', pump);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pump(); });
  setTimeout(pump, 4000);

  // =====================================================================================
  // 4 · the photo sheet (bottom sheet over the app)
  // =====================================================================================
  var css = document.createElement('style');
  css.textContent =
    '#phSheet{position:fixed;inset:0;z-index:40;display:flex;align-items:flex-end;justify-content:center;background:rgba(22,21,20,.32)}' +
    '#phSheet.hide{display:none}' +
    '#phSheet .bx{width:min(100%,520px);max-height:92vh;overflow:auto;box-sizing:border-box;background:#faf8f4;border-radius:26px 26px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -10px 40px rgba(0,0,0,.18)}' +
    '#phSheet .k{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#6b6860)}' +
    '#phSheet .h{font-size:20px;font-weight:600;letter-spacing:-.01em;margin:4px 0 2px;color:var(--ink,#161514)}' +
    '#phSheet .m{font-size:13px;color:var(--muted,#6b6860);line-height:1.45}' +
    '#phSheet .pv{display:block;width:100%;border-radius:16px;margin:12px 0 4px;background:#e9e5de}' +
    '#phSheet .tg{display:flex;gap:12px;align-items:center;margin-top:12px;padding:10px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 .5px rgba(22,21,20,.12)}' +
    '#phSheet .tg img{width:64px;height:64px;object-fit:cover;border-radius:10px;flex:none;background:#eee}' +
    '#phSheet .cta{display:block;width:100%;min-height:52px;border:0;border-radius:999px;background:var(--ink,#161514);color:#fff;font:inherit;font-size:16px;font-weight:600;margin-top:10px;cursor:pointer;touch-action:manipulation}' +
    '#phSheet .cta.grn{background:var(--ok,#2f6b4f)} #phSheet .cta.alt{background:#fff;color:var(--ink,#161514);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.16)}' +
    '#phSheet .cta:active{transform:scale(.98)} #phSheet .cta[disabled]{opacity:.5}' +
    '#phSheet .row{display:grid;grid-template-columns:1fr 1fr;gap:8px} #phSheet .row .cta{margin-top:10px}' +
    '#phSheet .lk{display:block;width:100%;border:0;background:none;font:inherit;font-size:14px;color:var(--muted,#6b6860);padding:12px 0 2px;cursor:pointer}' +
    '#phSheet .lk.red{color:var(--bad,#8f2f36);font-weight:600}' +
    '#phSheet .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}' +
    '#phSheet .chip{border:0;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 .5px rgba(22,21,20,.14);font:inherit;font-size:14px;font-weight:500;padding:10px 14px;color:var(--ink,#161514);cursor:pointer}' +
    '#phSheet .note{margin-top:10px;padding:10px 12px;border-radius:14px;font-size:13px;line-height:1.45;background:var(--pot-bg,#fbf0dc);color:var(--pot,#7a5212)}' +
    '#phSheet .note.ok{background:var(--ok-bg,#e2efe6);color:var(--ok,#24603f)} #phSheet .note.bad{background:var(--bad-bg,#f7e4e4);color:var(--bad,#8e2a33)}' +
    '#phSheet input.f{width:100%;box-sizing:border-box;height:48px;border:0;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 .5px rgba(22,21,20,.16);padding:0 14px;font:inherit;font-size:16px;margin-top:10px}' +
    '#phSheet .tl{margin-top:12px;padding:12px 14px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 .5px rgba(22,21,20,.1)}' +
    '#phSheet .tl b{font-size:15px} #phSheet .ev{font-size:13px;line-height:1.5;padding:3px 0;border-top:1px solid rgba(22,21,20,.06)} #phSheet .ev:first-of-type{border-top:0}' +
    '#phSheet .ev span{color:var(--muted,#6b6860)} #phSheet .ev button{border:0;background:none;padding:0 0 0 4px;font:inherit;font-size:13px;color:var(--ok,#24603f);font-weight:600;cursor:pointer}' +
    '#phSheet .grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:12px}' +
    '#phSheet .grid4 div{background:#fff;border-radius:14px;padding:10px 8px;text-align:center;box-shadow:inset 0 0 0 .5px rgba(22,21,20,.1)}' +
    '#phSheet .grid4 b{display:block;font-size:20px} #phSheet .grid4 small{font-size:11px;color:var(--muted,#6b6860)}' +
    '#phSheet .grid4 div.red{background:var(--bad-bg,#f7e4e4)} #phSheet .grid4 div.red b,#phSheet .grid4 div.red small{color:var(--bad,#8e2a33)}' +
    '.ph-ask{flex:none;border:0;border-radius:999px;background:var(--ok,#2f6b4f);color:#fff;font:inherit;font-size:13px;font-weight:600;padding:11px 14px;cursor:pointer;touch-action:manipulation}' +
    '#vIst .ph-links{display:flex;gap:8px;margin:0 0 12px} #vIst .ph-links button{flex:1;border:0;border-radius:18px;padding:12px 8px;font:inherit;font-size:13.5px;font-weight:600;background:rgba(255,255,255,.8);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.1);color:var(--ink,#161514);cursor:pointer}' +
    '#vIst .ph-q{font-size:12.5px;color:var(--pot,#7a5212);margin:-4px 6px 10px}' +
    '#vIst .ph-n{display:inline-block;border:0;background:var(--ok-bg,#e2efe6);color:var(--ok,#24603f);border-radius:999px;font:inherit;font-size:11.5px;font-weight:600;padding:5px 10px;margin-top:8px;cursor:pointer}' +
    '#vIst .ph-n.red{background:var(--bad-bg,#f7e4e4);color:var(--bad,#8e2a33)}' +
    '#vIst .ph-askrow{margin-top:10px}';
  document.head.appendChild(css);

  var SH = null;                                         // what the sheet shows: { mode, ... }
  var fileIn = document.createElement('input');
  fileIn.type = 'file'; fileIn.accept = 'image/*'; fileIn.setAttribute('capture', 'environment'); fileIn.style.display = 'none';
  fileIn.addEventListener('change', function () { var f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (f && SH && SH.onPhoto) SH.onPhoto(f); });
  function sheetEl() {
    var el = $('phSheet'); if (el) return el;
    el = document.createElement('div'); el.id = 'phSheet'; el.className = 'hide';
    el.innerHTML = '<div class="bx"></div>';
    document.body.appendChild(el); document.body.appendChild(fileIn);
    el.addEventListener('click', function (e) {
      if (e.target === el) return close();
      var b = e.target.closest('[data-p]'); if (!b) return;
      onSheet(b.getAttribute('data-p'), b.getAttribute('data-v'));
    });
    el.addEventListener('input', function (e) { if (SH && e.target.id === 'ph-find') { SH.q = e.target.value; clearTimeout(SH.tq); SH.tq = setTimeout(function () { drawFindResults(); }, 250); } });
    return el;
  }
  function open(s) { if (SH && SH.url) revoke(SH); SH = s; draw(); }
  function close() { if (SH) revoke(SH); SH = null; var el = $('phSheet'); if (el) el.className = 'hide'; }
  function revoke(s) { ['url', 'tagUrl', 'viewUrl'].forEach(function (k) { if (s[k]) try { URL.revokeObjectURL(s[k]); } catch (e) {} }); }
  function shot() { fileIn.value = ''; fileIn.click(); }
  function draw() {
    var el = sheetEl(); if (!SH) { el.className = 'hide'; return; }
    el.className = '';
    var h = SH.mode === 'piece' ? pieceHtml() : SH.mode === 'ask' ? askHtml() : SH.mode === 'find' ? findHtml() : SH.mode === 'report' ? reportHtml() : SH.mode === 'view' ? viewHtml() : '';
    el.querySelector('.bx').innerHTML = h;
    if (SH.mode === 'find') { drawFindResults(); var i = $('ph-find'); if (i && !SH.focused) { SH.focused = true; setTimeout(function () { try { i.focus(); } catch (e) {} }, 60); } }
  }
  function tagThumb(s) {
    if (!s.tagUrl && s.tag) s.tagUrl = URL.createObjectURL(s.tag);
    return s.tagUrl ? '<div class="tg"><img alt="Tag picture" src="' + esc(s.tagUrl) + '"><div><b style="font-size:14px">Tag picture ✓</b><div class="m">Kept from the scan</div></div></div>'
      : '<div class="tg"><div class="m" style="padding:6px">No tag picture (typed, not scanned). Take one photo of the piece with its tag.</div></div>';
  }

  // ---------- after ↑ Send / ↓ Receive was saved
  function pieceHtml() {
    var s = SH, arrow = s.dir === 'OUT' ? '↑ Sent' : '↓ Received';
    var h = '<div class="k">' + arrow + ' · ' + esc(s.store || '') + '</div><div class="h">' + esc(s.style || s.code || 'Piece') + (s.size ? ' · ' + esc(s.size) : '') + '</div>' +
      '<div class="m">' + esc([s.desc, rs(s.mrp) ? inr(rs(s.mrp)) : ''].filter(Boolean).join(' · ')) + '</div>';
    if (!s.url) {
      h += tagThumb(s);
      h += '<button class="cta grn" data-p="shot">📸 ' + (s.tag ? 'Whole piece' : 'Photo of the piece') + '</button>';
      h += s.tag ? '<button class="lk" data-p="skip">Skip · keep the tag picture</button>' : '<button class="lk" data-p="close">Skip · no photo</button>';
      if (s.busy) h += '<div class="note">Making the picture…</div>';
      if (s.dir === 'IN') h += s.flagging ? flagChips() : '<button class="lk red" data-p="flag">Not right? Flag it</button>';
      if (s.flagged) h += '<div class="note bad">Flagged: ' + esc(s.flagged) + ' · shows in the evening report</div>';
      return h;
    }
    h += '<img class="pv" alt="Photo" src="' + esc(s.url) + '"><div class="note ok">✓ Saved with the IST' + (navigator.onLine === false ? ' · no signal: kept on this phone, sends by itself' : '') + '</div>';
    if (s.dir === 'OUT') h += '<button class="cta grn" data-p="sendstore">Send photo to ' + esc(s.store) + '</button>';
    if (Date.now() < GROUP_UNTIL) h += '<button class="cta alt" data-p="group">Post to IST group</button>';
    if (s.dir === 'IN') h += s.flagging ? flagChips() : '<button class="lk red" data-p="flag">Not right? Flag it</button>';
    if (s.flagged) h += '<div class="note bad">Flagged: ' + esc(s.flagged) + ' · shows in the evening report</div>';
    h += '<button class="cta" data-p="close">Done</button>';
    return h;
  }
  function flagChips() {
    return '<div class="k" style="margin-top:14px">What is wrong?</div><div class="chips">' + ['Wrong size', 'Damaged', 'Different style', 'Price differs', 'Not what was asked'].map(function (r) {
      return '<button class="chip" data-p="flagit" data-v="' + esc(r) + '">' + esc(r) + '</button>'; }).join('') + '</div>';
  }
  function stripFor(s) {
    if (s.mode === 'ask') return 'NEED ' + s.need + (s.ourSize ? ' · photo shows our ' + s.ourSize : '') + ' · ' + first(me()) + ' ' + hm(s.at);
    return (s.dir === 'OUT' ? 'OUT to ' : 'IN from ') + (s.store || '?') + (s.size ? ' · size ' + s.size : '') + ' · ' + first(me()) + ' · ' + dmy(s.at) + ' ' + hm(s.at);
  }
  function makeImage(main) {
    var s = SH; s.busy = true; draw();
    return compose(main, main ? s.tag : s.tag, stripFor(s)).then(function (blob) {
      if (SH !== s) return;
      s.busy = false; s.img = blob; s.url = URL.createObjectURL(blob);
      return save(s, blob).then(draw);
    }, function (e) { s.busy = false; draw(); toast('⚠ ' + (e && e.message || 'Could not make the picture')); });
  }
  function save(s, blob) {
    if (s.saved) return Promise.resolve();
    s.saved = true;
    var j = s.mode === 'ask'
      ? { kind: 'ASK', store: s.store, by: me(), at: s.at, styles: s.items.map(function (i) { return i.style; }), key: keyOf('', s.items[0].style, s.items.map(function (i) { return i.size; }).join('+')), blob: blob }
      : { kind: s.dir, dir: s.dir, store: s.store, by: me(), at: s.at, code: s.code, style: s.style, size: s.size, key: keyOf(s.code, s.style, s.size), blob: blob };
    return enqueue(j);
  }

  // ---------- read the scan card the moment ↑/↓ Save is tapped (before ist.js draws again)
  function readCard(card) {
    var kick = (card.querySelector('.kick') || {}).textContent || '', dir = /Sending/.test(kick) ? 'OUT' : /Receiving/.test(kick) ? 'IN' : '';
    var m = /(?:to|from) (.+)$/.exec(kick), store = m ? m[1].trim() : '';
    var chip = card.querySelector('.chip.on[data-a=store]'); if (!store && chip) store = chip.getAttribute('data-v');
    var si = card.querySelector('#ist-store'); if (!store && si) store = si.value.trim();
    var it = ((card.querySelector('.it') || {}).textContent || '').split(' · ');
    var style = String(((card.querySelector('#ist-style') || {}).value) || it[0] || '').trim().toUpperCase();
    var size = String(((card.querySelector('#ist-size') || {}).value) || it[1] || '').trim().toUpperCase();
    var meta = (card.querySelector('.meta') || {}).textContent || '', mm = /₹\s?([\d,]+)/.exec(meta);
    var mrp = rs(((card.querySelector('#ist-mrp') || {}).value) || (mm ? mm[1] : ''));
    var them = card.querySelector('.chip.on[data-a=dthem]'); them = them ? them.getAttribute('data-v') : String(((card.querySelector('#ist-them') || {}).value) || '').trim();
    var desc = meta.replace(/Edit\s*$/, '').replace(/\s*·?\s*₹\s?[\d,]+\s*$/, '').trim(); if (/Not in our stock list|Checking/.test(desc)) desc = '';
    var ours = !!card.querySelector('.pchk.ok');          // attached to a line (we asked, or a later piece)
    return { dir: dir, store: store, style: style, size: size, mrp: mrp, them: them, desc: desc, ours: ours };
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#vIst [data-a]') : null; if (!b) return;
    var a = b.getAttribute('data-a');
    if (a === 'x') { PEND = null; return; }
    if (a !== 'save') return;
    var card = b.closest('.card'); if (!card) return;
    var info = readCard(card), tag = PEND && Date.now() - PEND.at < 15 * 60000 ? PEND : null;
    if (tag) { var lk = lookup(tag.code); if (lk && (String(lk.item.style).toUpperCase() !== info.style || String(lk.scannedSize || '').toUpperCase() !== info.size)) tag = null; }   // typed another piece after the scan
    setTimeout(function () {
      if (document.querySelector('#vIst [data-a=save]')) return;                       // not saved (a question is still open)
      if (!info.dir) return;
      PEND = null;
      open({ mode: 'piece', dir: info.dir, store: info.store, style: info.style, size: info.size, mrp: info.mrp, them: info.them, desc: info.desc, ours: info.ours,
        code: tag ? tag.code : '', tag: tag ? tag.blob : null, at: Date.now(), onPhoto: function (f) { makeImage(f); } });
    }, 80);
  }, true);

  // ---------- Ask: 📷 Photo on the Search bar and on the IST Ask card
  function bask() { try { var b = JSON.parse(ls('ck_ist_basket') || 'null'); return b && b.store && b.items && b.items.length ? b : null; } catch (e) { return null; } }
  function startAsk() {
    var B = bask(); if (!B) return toast('Tap Ask next to the store first');
    var t = ASKTAG && Date.now() - ASKTAG.at < 30 * 60000 ? ASKTAG : null, lk = t && t.code ? lookup(t.code) : null;
    var styles = B.items.map(function (i) { return String(i.style).toUpperCase(); });
    if (lk && styles.indexOf(String(lk.item.style).toUpperCase()) < 0) { t = null; lk = null; }   // tag of another style: not this one
    var need = B.items.map(function (i) { return (B.items.length > 1 || styles.length > 1 ? i.style + ' ' : '') + 'SIZE ' + i.size; }).join(', ');
    if (B.items.every(function (i) { return i.style === B.items[0].style; })) need = 'SIZE ' + B.items.map(function (i) { return i.size; }).join(', ');
    list();
    open({ mode: 'ask', store: B.store, items: B.items, need: need, tag: t ? t.blob : null, ourSize: lk ? String(lk.scannedSize || '').toUpperCase() : '', at: Date.now(),
      onPhoto: function (f) { makeImage(f); } });
  }
  function askHtml() {
    var s = SH, i0 = s.items[0], info = styleInfo(i0.style) || {};
    var h = '<div class="k">Ask · ' + esc(s.store) + '</div><div class="h">Need ' + esc(s.need) + '</div><div class="m">' + esc([i0.desc || info.desc, i0.style, rs(i0.mrp || info.mrp) ? inr(rs(i0.mrp || info.mrp)) : ''].filter(Boolean).join(' · ')) + '</div>';
    if (!s.url) {
      h += tagThumb(s);
      if (s.ourSize) h += '<div class="note">The picture is our ' + esc(s.ourSize) + '. The caption says clearly: NEED ' + esc(s.need) + '.</div>';
      h += '<button class="cta grn" data-p="shot">📸 Whole piece</button>';
      h += s.tag ? '<button class="cta alt" data-p="asktag">Send the tag picture only</button>' : '';
      h += '<button class="lk" data-p="asktext">No piece here · send the text only</button>';
      if (s.busy) h += '<div class="note">Making the picture…</div>';
      return h + '<button class="lk" data-p="close">Close</button>';
    }
    h += '<img class="pv" alt="Photo for ' + esc(s.store) + '" src="' + esc(s.url) + '">';
    h += '<button class="cta grn" data-p="askshare">Send to ' + esc(s.store) + '</button><div class="m" style="text-align:center;margin-top:6px">Pick ' + esc(contactNames(s.store) || 'their person') + ' in WhatsApp</div>';
    return h + '<button class="cta" data-p="close">Done · now Call / Next</button>';
  }
  function contactNames(store) { return contactsOf(store).map(function (c) { return c.name; }).filter(Boolean).slice(0, 3).join(' / '); }
  function askCaption(s) {
    var i0 = s.items[0], info = styleInfo(i0.style) || {};
    var lines = ['Hi from ' + (L.set.store || STORE_NAME) + ' (' + (me() || '') + ')'];
    var same = s.items.every(function (i) { return i.style === i0.style; });
    if (same) {
      lines.push((i0.desc || info.desc || 'Style') + ' · ' + i0.style + (rs(i0.mrp || info.mrp) ? ' · ' + inr(rs(i0.mrp || info.mrp)) : ''));
      lines.push('NEED ' + s.need + (s.ourSize && s.url ? ' (photo is our ' + s.ourSize + ')' : ''));
    } else {
      s.items.forEach(function (i) { lines.push('NEED ' + i.style + ' size ' + i.size + (rs(i.mrp) ? ' · ' + inr(rs(i.mrp)) : '')); });
    }
    lines.push('Can you check it is there and reply with a photo of the piece you will send?');
    return lines.join('\n');
  }

  // ---------- sharing
  function shareImage(blob, text, name, phone) {
    var file = null;
    try { file = blob ? new File([blob], name || 'IST.jpg', { type: 'image/jpeg' }) : null; } catch (e) { file = null; }
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file], text: text }).catch(function (e) { if (e && e.name !== 'AbortError') fallback(); });
      }
      if (!file && navigator.share) return navigator.share({ text: text }).catch(function (e) { if (e && e.name !== 'AbortError') fallback(); });
    } catch (e) {}
    fallback();
    function fallback() {
      if (blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name || 'IST.jpg'; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); }, 500); }
      var d = String(phone || '').replace(/\D/g, ''); if (d.length === 10) d = '91' + d;
      window.open('https://wa.me/' + (d.length >= 12 ? d : '') + '?text=' + encodeURIComponent(text), '_blank');
      if (blob) toast('Photo saved to the phone: attach it in WhatsApp');
    }
    return Promise.resolve();
  }
  function storePhone(store) { var c = contactsOf(store)[0]; return c ? c.phone : ''; }
  function groupCaption(s) {
    var cat = (s.desc || '').split(' · ')[0] || 'Piece';
    return ['DATE - ' + dmy(s.at),
      (s.dir === 'OUT' ? 'TO - ' + s.store + '\nFROM - ' + (L.set.store || STORE_NAME) : 'TO - ' + (L.set.store || STORE_NAME) + '\nFROM - ' + s.store),
      'BY - ' + (me() || ''),
      'CAT & QTY - ' + cat + ' (01)',
      'BARCODE - ' + (s.code || '-'),
      'STYLE CODE - ' + (s.style || '-'),
      'SIZE - ' + (s.size || '-'),
      '(' + (s.dir === 'OUT' ? 'Out' : 'In') + ')' + (s.them ? ' · their staff ' + s.them : ''),
      'ENTRY IN REG - write it too (till 30 Dec)'].join('\n');
  }
  function storeCaption(s) {
    return 'Hi from ' + (L.set.store || STORE_NAME) + ' (' + (me() || '') + '): sending ' + [s.desc, s.style, s.size ? 'size ' + s.size : '', rs(s.mrp) ? inr(rs(s.mrp)) : ''].filter(Boolean).join(' · ') + '. Photo attached.';
  }

  function onSheet(a, v) {
    var s = SH; if (!s) return;
    switch (a) {
      case 'close': return close();
      case 'shot': return shot();
      case 'skip': if (s.tag) return compose(null, s.tag, stripFor(s)).then(function (blob) { return save(s, blob); }).then(function () { toast('✓ Tag picture saved with the IST'); close(); }, function () { close(); });
        return close();
      case 'asktag': return makeImage(null);
      case 'asktext': return shareImage(null, askCaption(s), '', storePhone(s.store)).then(function () { close(); });
      case 'askshare': return shareImage(s.img, askCaption(s), 'Ask-' + s.store.replace(/\W+/g, '-') + '.jpg', storePhone(s.store));
      case 'sendstore': return shareImage(s.img, storeCaption(s), 'IST-' + s.store.replace(/\W+/g, '-') + '.jpg', storePhone(s.store));
      case 'group': return shareImage(s.img, groupCaption(s), 'IST-' + dmy(s.at) + '.jpg', '');
      case 'flag': s.flagging = true; return draw();
      case 'flagit': s.flagging = false; s.flagged = v;
        enqueue({ kind: 'FLAG', dir: 'IN', store: s.store, by: me(), at: s.at, code: s.code, style: s.style, size: s.size, key: keyOf(s.code, s.style, s.size), reason: v });
        return draw();
      case 'view': return view(v);
      case 'back': SH = s.prev || null; return draw();
      case 'sharereport': return shareImage(null, reportText(), '', '');
      case 'find': return find();
      case 'report': return report();
    }
  }

  // =====================================================================================
  // 5 · IST tab: links, photo counts, Find a piece, Evening report
  // =====================================================================================
  function paint() {
    var v = $('vIst'); if (!v || v.classList.contains('hide')) return;
    var strip = v.querySelector('.today');
    if (strip && !v.querySelector('.ph-links')) {
      var d = document.createElement('div'); d.className = 'ph-links';
      d.innerHTML = '<button type="button" data-ph="find">🔎 Find a piece</button><button type="button" data-ph="report">📋 Evening report</button>';
      strip.parentNode.insertBefore(d, strip.nextSibling);
    }
    var q = v.querySelector('.ph-q');
    if (QN && !q && strip) { q = document.createElement('div'); q.className = 'ph-q'; strip.parentNode.insertBefore(q, strip); }
    if (q) { if (QN) q.textContent = '📷 ' + QN + ' photo' + (QN > 1 ? 's' : '') + ' waiting for signal · kept on this phone, sends by itself'; else q.parentNode.removeChild(q); }
    Array.prototype.forEach.call(v.querySelectorAll('.tk'), function (tk) {
      var num = tk.querySelector('.num'), id = num ? num.textContent.trim() : ''; if (!/^IST-\d+/.test(id)) return;
      var t = L.t.filter(function (x) { return x.id === id; })[0]; if (!t) return;
      var mk = marks(t), n = mk.photos.length, f = mk.flags.length, want = n || f ? (n ? '📷 ' + n : '') + (f ? (n ? ' · ' : '') + '⚑ ' + f : '') : '';
      var b = tk.querySelector('.ph-n');
      if (!want) { if (b) b.parentNode.removeChild(b); return; }
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-ph', 'line'); num.parentNode.insertBefore(b, num); }
      var cn = 'ph-n' + (f ? ' red' : ''); if (b.className !== cn) b.className = cn; if (b.getAttribute('data-id') !== id) b.setAttribute('data-id', id); if (b.textContent !== want) b.textContent = want;
    });
    // IST Ask card: 📷 Photo under "1 · Call"
    var askK = Array.prototype.filter.call(v.querySelectorAll('.card .kick'), function (k) { return /Ask another store/.test(k.textContent); })[0];
    if (askK && !askK.parentNode.querySelector('.ph-askrow')) {
      var qs = askK.parentNode.querySelectorAll('.q'), anchor = qs.length > 1 ? qs[1] : null;
      var r = document.createElement('div'); r.className = 'ph-askrow';
      r.innerHTML = '<button type="button" class="ph-ask" data-ph="ask">📷 Photo to ' + esc((bask() || {}).store || 'them') + '</button>';
      if (anchor) anchor.parentNode.insertBefore(r, anchor); else askK.parentNode.appendChild(r);
    }
  }
  function paintBar() {
    var bar = $('istBar'); if (!bar || bar.classList.contains('hide')) return;
    if (bar.querySelector('.ph-ask')) return;
    var nx = bar.querySelector('[data-b=next]'); if (!nx) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ph-ask'; b.setAttribute('data-ph', 'ask'); b.textContent = '📷 Photo';
    bar.insertBefore(b, nx);
  }
  var RAF = false;
  try { new MutationObserver(function () { if (RAF) return; RAF = true; requestAnimationFrame(function () { RAF = false; paint(); paintBar(); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); } catch (e) {}
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-ph]') : null; if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var a = b.getAttribute('data-ph');
    if (a === 'ask') return startAsk();
    if (a === 'find') return find();
    if (a === 'report') return report();
    if (a === 'line') return lineView(b.getAttribute('data-id'));
  }, true);
  setInterval(function () { var v = $('vIst'); if (v && !v.classList.contains('hide') && !document.hidden) list().then(paint); }, 30000);

  // ---------- one IST: its photos + flags
  function lineView(id) {
    list().then(function () {
      var t = L.t.filter(function (x) { return x.id === id; })[0]; if (!t) return;
      open({ mode: 'find', q: id, one: t });
    });
  }
  function view(id) {
    var prev = SH; open({ mode: 'view', id: id, prev: prev, loading: true });
    call('istPhotoGet', [pin(), id]).then(function (r) {
      if (!SH || SH.id !== id) return;
      SH.loading = false;
      if (r && r.ok) { SH.src = 'data:' + (r.mime || 'image/jpeg') + ';base64,' + r.data; SH.name = r.name || ''; } else SH.err = (r && (r.error || r.message)) || 'Photo not found';
      draw();
    }, function () { if (SH && SH.id === id) { SH.loading = false; SH.err = 'No signal: try again'; draw(); } });
  }
  function viewHtml() {
    var s = SH;
    return '<div class="k">Photo</div>' + (s.loading ? '<div class="note">Loading…</div>' : s.err ? '<div class="note bad">' + esc(s.err) + '</div>' : '<img class="pv" alt="IST photo" src="' + esc(s.src) + '"><div class="m">' + esc(s.name) + '</div>') +
      (s.prev ? '<button class="cta alt" data-p="back">‹ Back</button>' : '') + '<button class="cta" data-p="close">Close</button>';
  }

  // ---------- Find a piece
  function find() { open({ mode: 'find', q: '' }); list(true).then(function () { if (SH && SH.mode === 'find') drawFindResults(); }); }
  function findHtml() {
    var s = SH;
    return '<div class="k">IST · Find a piece</div><div class="h">Where did it go?</div>' +
      (s.one ? '' : '<input class="f" id="ph-find" inputmode="text" autocapitalize="characters" placeholder="Barcode, last 5 digits or style" value="' + esc(s.q || '') + '">') +
      '<div id="ph-res"></div><div class="m" style="margin-top:10px">Open ISTs and the last 7 days. Older: Google Sheet → “IST Pieces”.</div>' +
      '<button class="cta" data-p="close">Close</button>';
  }
  function hits(q) {
    q = String(q || '').trim().toUpperCase(); if (!q) return [];
    var digits = /^\d{4,}$/.test(q);
    return L.t.filter(function (t) {
      return live(t).some(function (p) { var bc = String(p.barcode || ''); return digits ? (bc === q || (q.length <= 8 && bc.slice(-q.length) === q) || bc.indexOf(q) >= 0) : String(p.style || '').toUpperCase().indexOf(q) >= 0; });
    }).sort(function (a, b) { return ms(b.openedMs) - ms(a.openedMs); }).slice(0, 12);
  }
  function drawFindResults() {
    var box = $('ph-res'); if (!box || !SH || SH.mode !== 'find') return;
    var ts = SH.one ? [SH.one] : hits(SH.q);
    if (!SH.one && !String(SH.q || '').trim()) { box.innerHTML = ''; return; }
    if (!ts.length) { box.innerHTML = '<div class="note">' + (L.at ? 'Nothing found in the open ISTs or the last 7 days.' : 'Loading…') + '</div>'; return; }
    box.innerHTML = ts.map(timeline).join('');
  }
  function timeline(t) {
    var mk = marks(t), ev = [];
    ev.push({ at: t.openedMs, h: '<b>' + esc(isWe(t) ? 'We asked ' + t.store : t.store + ' asked us') + '</b> <span>· ' + esc(first(t.openedBy) || '?') + (themOf(t) ? ' ↔ ' + esc(themOf(t)) : '') + '</span>' });
    live(t).forEach(function (p) {
      var key = keyOf(p.barcode, p.style, p.size), ph = mk.photos.filter(function (x) { return x.kind === p.dir && x.key === key; });
      var fl = mk.flags.filter(function (x) { return x.key === key; });
      var txt = (p.dir === 'OUT' ? '↑ Sent ' : p.state === 'WAITING' ? '↓ Coming ' : '↓ Received ') + esc(p.style) + ' · ' + esc(p.size) + (rs(p.mrp) ? ' · ' + inr(rs(p.mrp)) : '');
      var who = p.state === 'WAITING' ? 'asked by ' + first(p.reqBy || t.openedBy) : (p.dir === 'IN' ? (p.who ? 'sent by ' + p.who + ' · ' : '') + 'got by ' + first(p.by) : 'by ' + first(p.by) + (p.who ? ' · to ' + p.who : ''));
      ev.push({ at: p.state === 'WAITING' ? (p.reqAt || t.openedMs) : p.at, h: txt + ' <span>· ' + esc(who) + '</span>' +
        ph.map(function (x) { return '<button data-p="view" data-v="' + esc(x.id) + '">📷 photo</button>'; }).join('') +
        fl.map(function (x) { return '<div style="color:var(--bad,#8e2a33);font-weight:600">⚑ ' + esc(x.reason) + ' · ' + esc(first(x.by)) + ' ' + esc(when(x.at)) + '</div>'; }).join('') });
    });
    mk.photos.filter(function (x) { return x.kind === 'ASK'; }).forEach(function (x) { ev.push({ at: x.at, h: '📷 Ask photo sent <button data-p="view" data-v="' + esc(x.id) + '">view</button>' }); });
    if (t.outBill || t.inBill) ev.push({ at: t.closedMs || Date.now(), h: 'Bills <span>· IV ' + esc(t.outBill || '—') + ' / ' + esc(t.mode === 'BILLED' ? 'IV ' : 'SR ') + esc(t.inBill || '—') + '</span>' });
    ev.sort(function (a, b) { return ms(a.at) - ms(b.at); });
    var st = t.status === 'CLOSED' ? '✓ Closed' : t.status === 'CANCELLED' ? 'Cancelled' : 'Open';
    return '<div class="tl"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>' + esc(t.store) + '</b><span class="m">' + esc(t.id) + ' · ' + st + '</span></div>' +
      ev.map(function (e) { return '<div class="ev"><span>' + esc(when(e.at)) + '</span> · ' + e.h + '</div>'; }).join('') + '</div>';
  }

  // ---------- Evening report
  function report() { open({ mode: 'report', loading: true }); list(true).then(function () { if (SH && SH.mode === 'report') { SH.loading = false; draw(); } }); }
  function facts() {
    var late = Number(L.set.late) || 2, today = [], open = [], lateL = [], noPhoto = [], priceOff = [], billMiss = [], flags = [];
    L.t.forEach(function (t) {
      if (t.status === 'CANCELLED') return;
      var mk = marks(t), age = Math.floor((Date.now() - (ms(t.openedMs) || Date.now())) / 864e5);
      var touched = sameDay(t.openedMs) || sameDay(t.closedMs) || live(t).some(function (p) { return sameDay(p.at) || sameDay(p.reqAt); });
      if (t.status === 'OPEN') { open.push(t); if (age >= late) lateL.push(t); }
      if (touched || t.status === 'OPEN') today.push(t);
      live(t).forEach(function (p) {
        if (p.state !== 'DONE' || !sameDay(p.at)) return;
        var key = keyOf(p.barcode, p.style, p.size);
        if (!mk.photos.some(function (x) { return x.kind === p.dir && x.key === key; })) noPhoto.push({ t: t, p: p });
      });
      if (/^DIFF/.test(String(t.price || ''))) priceOff.push(t);
      var o = live(t).filter(function (p) { return p.dir === 'OUT' && p.state === 'DONE'; }).length, i = live(t).filter(function (p) { return p.dir === 'IN' && p.state === 'DONE'; }).length;
      if (t.status === 'OPEN' && o && i && !(t.outBill && t.inBill)) billMiss.push(t);
      mk.flags.forEach(function (f) { if (t.status === 'OPEN' || sameDay(f.at)) flags.push({ t: t, f: f }); });
    });
    var outN = 0, inN = 0;
    L.t.forEach(function (t) { if (t.status !== 'CANCELLED') live(t).forEach(function (p) { if (p.state === 'DONE' && sameDay(p.at)) { if (p.dir === 'OUT') outN++; else inN++; } }); });
    var tr = []; try { tr = window.__trips && window.__trips.trips ? window.__trips.trips() : []; } catch (e) { tr = []; }
    var porter = { n: tr.length, bills: tr.filter(function (x) { return x.bills && x.bills.length; }).length, fare: tr.reduce(function (s, x) { return s + (x.fare || 0); }, 0) };
    return { today: today, open: open, late: lateL, lateDays: late, noPhoto: noPhoto, priceOff: priceOff, billMiss: billMiss, flags: flags, outN: outN, inN: inN, porter: porter };
  }
  function lineState(t, f) {
    if (t.status === 'CLOSED') return ['✓ Closed', 'ok'];
    var age = Math.floor((Date.now() - (ms(t.openedMs) || Date.now())) / 864e5);
    if (age >= f.lateDays) return ['Late · ' + age + ' days', 'bad'];
    if (live(t).some(function (p) { return p.state === 'WAITING'; })) return ['Coming', ''];
    if (isWe(t) && !live(t).some(function (p) { return p.dir === 'OUT'; })) return ['Send ours', ''];
    if (!(t.outBill && t.inBill)) return ['Bill pending', 'bad'];
    return ['Open', ''];
  }
  function reportHtml() {
    var s = SH; if (s.loading && !L.at) return '<div class="k">Evening IST report</div><div class="note">Loading…</div><button class="cta" data-p="close">Close</button>';
    var f = facts(), d = new Date();
    var h = '<div class="k">IST report · ' + esc(d.getDate() + ' ' + MON[d.getMonth()] + ' · ' + hm(Date.now())) + '</div><div class="h">' + esc(L.set.store || STORE_NAME) + '</div>' +
      '<div class="grid4"><div><b>' + f.outN + '</b><small>Out</small></div><div><b>' + f.inN + '</b><small>In</small></div><div><b>' + f.open.length + '</b><small>Open</small></div><div class="' + (f.late.length ? 'red' : '') + '"><b>' + f.late.length + '</b><small>Late</small></div></div>';
    h += '<div class="tl">' + (f.today.length ? f.today.map(function (t) {
      var st = lineState(t, f), mk = marks(t);
      return '<div class="ev"><b style="font-size:14px">' + esc(t.store) + '</b> <span>· ' + esc(first(t.openedBy)) + ' · ' + esc(live(t).map(function (p) { return (p.dir === 'OUT' ? '↑' : '↓') + p.size; }).join(' ')) + (mk.photos.length ? ' · 📷 ' + mk.photos.length : '') + '</span>' +
        '<span style="float:right;font-weight:600;color:' + (st[1] === 'ok' ? 'var(--ok,#24603f)' : st[1] === 'bad' ? 'var(--bad,#8e2a33)' : 'var(--pot,#7a5212)') + '">' + esc(st[0]) + '</span></div>';
    }).join('') : '<div class="m">No IST today.</div>') + '</div>';
    h += '<div class="tl"><b style="font-size:14px">Today\'s checks</b>' + checks(f).map(function (c) { return '<div class="ev" style="color:' + (c[0] ? 'inherit' : 'var(--bad,#8e2a33)') + '">' + (c[0] ? '✓ ' : '! ') + esc(c[1]) + '</div>'; }).join('') + '</div>';
    h += '<button class="cta" data-p="sharereport">Share report</button><button class="cta alt" data-p="close">Close</button>';
    return h;
  }
  function checks(f) {
    var c = [];
    c.push([!f.noPhoto.length, f.noPhoto.length ? f.noPhoto.length + ' piece' + (f.noPhoto.length > 1 ? 's' : '') + ' today without a photo: ' + f.noPhoto.slice(0, 4).map(function (x) { return x.t.store + ' ' + x.p.size; }).join(', ') : 'Every piece today has a photo']);
    c.push([!f.priceOff.length, f.priceOff.length ? 'Value differs: ' + f.priceOff.map(function (t) { return t.id + ' ' + t.store; }).join(', ') : 'Out and in are the same value on every IST']);
    c.push([!f.billMiss.length, f.billMiss.length ? 'Bill number missing: ' + f.billMiss.map(function (t) { return t.store; }).join(', ') : 'No bill numbers missing']);
    if (f.flags.length) c.push([false, 'Flagged: ' + f.flags.map(function (x) { return x.t.store + ' · ' + x.f.reason; }).join(', ')]);
    if (f.late.length) c.push([false, 'Late (' + f.lateDays + '+ days): ' + f.late.map(function (t) { return t.store; }).join(', ') + ' · WhatsApp them from the IST line']);
    if (f.porter.n) c.push([f.porter.bills === f.porter.n, 'Porter we booked: ' + f.porter.n + ' trip' + (f.porter.n > 1 ? 's' : '') + ' · bills ' + f.porter.bills + ' of ' + f.porter.n + (f.porter.fare ? ' · ' + inr(f.porter.fare) + ' to claim' : '')]);
    if (Date.now() < GROUP_UNTIL) c.push([true, 'Until 30 Dec: tick each IST above against the paper register']);
    return c;
  }
  function reportText() {
    var f = facts(), d = new Date();
    var out = ['IST report · ' + (L.set.store || STORE_NAME) + ' · ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + hm(Date.now()),
      'Out ' + f.outN + ' · In ' + f.inN + ' · Open ' + f.open.length + ' · Late ' + f.late.length, ''];
    f.today.forEach(function (t) { var st = lineState(t, f); out.push('• ' + t.store + ' · ' + first(t.openedBy) + ' · ' + live(t).map(function (p) { return (p.dir === 'OUT' ? 'OUT ' : 'IN ') + p.style + ' ' + p.size; }).join(', ') + ' · ' + st[0] + (t.id ? ' (' + t.id + ')' : '')); });
    out.push(''); checks(f).forEach(function (c) { out.push((c[0] ? '✓ ' : '! ') + c[1]); });
    return out.join('\n');
  }

  // ---------- toast (small, above the tab bar)
  function toast(text) {
    var el = $('phToast');
    if (!el) { el = document.createElement('div'); el.id = 'phToast'; el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));width:min(92%,440px);box-sizing:border-box;z-index:45;padding:13px 18px;border-radius:22px;font-size:13px;line-height:1.4;background:rgba(22,21,20,.92);color:#fff;text-align:center;pointer-events:none;transition:opacity .2s'; document.body.appendChild(el); }
    el.textContent = text; el.style.opacity = '1'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.opacity = '0'; }, 4000);
  }

  window.__photos = { marks: marks, match: match, facts: facts, reportText: reportText, groupCaption: groupCaption, askCaption: askCaption, keyOf: keyOf, hits: hits, readCard: readCard, L: L, state: function () { return { SH: SH, PEND: PEND, ASKTAG: ASKTAG }; }, open: open, startAsk: startAsk, pump: pump, qAll: qAll, makeImage: function (f) { return makeImage(f); } };   // for testing
})();
