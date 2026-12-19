/*
 * CK Stock Check · PORTER tab + Health/Transfers merged · trips.js · v2.4 · 17 Dec 2026
 * v2.5 · 19 Dec 2026: easier tapping, booking and planning.
 *       · ONE way into the Porter app: the black "Book in Porter" button (tapping the card no longer opens Porter).
 *         IST tab "Book Porter" and the "Porter" button after Ask now bring you to that store's card here.
 *       · Ask (IST): new step "3 · Porter" — Customer waiting (urgent) or Evening run. Must pick one; saved on the IST
 *         as "Porter plan …", so the store lands in the right list (no more "everything urgent for 90 min").
 *       · After Book: card stays in "Booked? Save it" mode for 3 h, even if the app reloads while you are in Porter.
 *         One green "Booked · save trip"; fare optional; tracking link hidden until tapped; no Urgent/Evening toggle.
 *       · Big buttons: Move to evening run / Customer waiting, No trip needed (tap twice). Evening cards always open,
 *         countdown to the cut-off.
 * v2.5.2: messages and pull-to-refresh are small light capsules at the top (no black banner over the buttons).
 * v2.5.1: buttons no longer cropped (the app's own button style is overridden); pull down refreshes only the
 *         current tab's lists instead of the phone reloading the whole app.
 * v2.4: Delete trip = ONE tap with 5-second Undo; a saved change stays on screen until the sheet list shows it.
 * v2.3: speed + no flicker. Opens instantly from the last list kept on the phone, then updates in the background.
 *       Taps (No trip needed, Save trip, Delete, fare, make urgent) show at once; the sheet is written in parallel behind.
 *       A background refresh can no longer bring back something you just cleared. Screen redraws only when it changed.
 *       "No trip needed" now removes the store from Porter completely (until a new piece is scanned out).
 *       Refresh is a bold icon (spins while loading). "1 pc" / "₹0".
 * v2.2: Delete trip (Done today + On the way, tap twice). Writes "Porter cancel <bookedMs> <ms>" on each IST of the trip;
 *       that booking is then ignored everywhere (trips, spent, claim, on the way). Undo = delete that note part in the sheet.
 * v2.1: only OUR requests (We requested) go to Porter. When another store asks us, THEY book and pay:
 *       no card, no red count, no Book — and IST's "Book Porter" on their line says so instead of opening Porter.
 * Loaded by the loader at the end of ist.js. Reads the IST list (istList); saves trips as notes on each IST (istInfo);
 * bill copies go to Google Drive through PorterBills.gs (porterBill / porterBillGet).
 *
 *  URGENT (customer waiting): on top, with a timer — book within 10 min.
 *  EVENING RUN: everything else, ONE trip per store, before the cut-off (start 8:30 pm · book by 9:00 pm).
 *  A piece scanned OUT stays here until a trip is booked after the scan, even if its IST already closed.
 *  TRIP = booking + fare + bill copy. DONE TODAY lists every trip; each needs its Porter bill (photo / screenshot / PDF).
 *  CLAIM: one PDF — summary page + every bill copy — shared to the manager on WhatsApp.
 *  Book in Porter opens the Porter APP (Android app link · iPhone one-time Shortcut "Porter", App Store page until then).
 *  Bottom bar: Search · Health (Health | Transfers switch) · IST · Porter.
 *
 * Note tokens on an IST (one per " · " part of the Note):
 *   Porter booked <ms> by <name> [U|E] ₹<fare> <link>      (older: "… by <name> <link>" / "… by <name> (no trip)")
 *   Porter fare <ms> <rupees>  ·  Porter bill <ms> <driveId>  ·  Porter plan urgent|evening <ms>
 * Undo: delete the loader lines at the end of ist.js.
 */
(function () {
  if (window.__tripsLoaded) return; window.__tripsLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var PORTER_URL = 'https://porter.in/';
  var START = '20:30', CUT = '21:00';                 // evening run window (24 h clock)
  var URGENT_MIN = 90;                                 // a fresh "we asked" for a customer counts as urgent for this long
  var PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
  var T = { t: [], contacts: null, phones: {}, set: {}, at: 0, loading: false, err: '' };
  var VIEW = false, F = {}, SAVING = {}, TRIP = '', BUSY = '', CLAIM = null, PEND = null, FOCUS = '', FOCUS_DONE = false;
  var BK_KEY = 'ck_porter_booking_v1', PL_KEY = 'ck_porter_plans_v1', PK_KEY = 'ck_porter_pick_v1', LASTASK = '';
  var BOOK = readJ(BK_KEY, {}), PLANS = readJ(PL_KEY, []), PICK = readJ(PK_KEY, null);
  var PW = {}, PS = {}, DEL = {}, WS = 0, LAST = '', CACHE_KEY = 'ck_trips_cache_v1';      // PW: notes still being written, per IST id
  (function () { try { var c = JSON.parse(ls(CACHE_KEY) || 'null'); if (c && c.t && Date.now() - c.at < 3 * 864e5) { T.t = c.t; T.contacts = c.contacts || null; T.phones = c.phones || {}; T.set = c.set || {}; T.at = 1; } } catch (e) {} })();

  // ---------- helpers
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsw(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function readJ(k, d) { try { var v = JSON.parse(ls(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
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
  var MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  function dayName(ms) { var d = new Date(ms); return 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
  function when(ms) { if (!ms) return ''; if (sameDay(ms)) return hm(ms); var d = new Date(ms); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + hm(ms); }
  function inr(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function rs(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : 0; }
  function tel(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
  function clock(s) { var p = s.split(':'), d = new Date(); d.setHours(+p[0], +p[1], 0, 0); return d.getTime(); }
  function ampm(s) { var p = s.split(':'), h = +p[0]; return ((h + 11) % 12 + 1) + ':' + p[1] + (h < 12 ? ' am' : ' pm'); }
  function live(t) { return (t.pieces || []).filter(function (p) { return p.state !== 'CANCELLED'; }); }
  function isWe(t) { return t.type !== 'They requested'; }
  function themOf(t) { var a = String(t.them || '').split(' · ').filter(Boolean); return a[a.length - 1] || ''; }
  function waiting(t) { return live(t).filter(function (p) { return p.dir === 'IN' && p.state === 'WAITING'; }); }
  function dur(ms) { var m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; }
  function armed(key) { return Date.now() - (F[key] || 0) < 6000; }

  // ---------- "Book in Porter" state, kept on the phone (survives the app reloading while you are in Porter)
  function bookOn(k) { return !!BOOK[k] && Date.now() - BOOK[k] < 3 * 3600e3; }
  function setBook(k, on) { if (on) BOOK[k] = Date.now(); else delete BOOK[k]; lsw(BK_KEY, JSON.stringify(BOOK)); }

  // ---------- urgent / evening chosen at Ask (IST), written on the IST once the sheet has it
  function savePlans() { lsw(PL_KEY, PLANS.length ? JSON.stringify(PLANS) : null); }
  function planFor(t) {
    for (var i = PLANS.length - 1; i >= 0; i--) { var pl = PLANS[i]; if (norm(pl.store) === norm(t.store) && (t.openedMs || 0) >= pl.at - 120000) return pl.p; }
    return '';
  }
  function applyPlans() {
    var now = Date.now(), n0 = PLANS.length;
    PLANS = PLANS.filter(function (pl) { return now - pl.at < 3600e3; });
    PLANS = PLANS.filter(function (pl) {
      var c = T.t.filter(function (t) { return t.status === 'OPEN' && isWe(t) && !/^tmp/.test(t.id) && norm(t.store) === norm(pl.store) && (t.openedMs || 0) >= pl.at - 120000 && !tokens(t).plan.length; });
      if (!c.length) return true;
      c.sort(function (a, b) { return (b.openedMs || 0) - (a.openedMs || 0); });
      noteAll([c[0].id], 'Porter plan ' + pl.p + ' ' + Date.now());
      return false;
    });
    if (PLANS.length !== n0) savePlans();
  }


  // ---------- the note on an IST, read as tokens
  function tokens(t) {
    if (t.__tk && t.__tk.note === t.note) return t.__tk;
    var o = { note: t.note, book: [], bill: [], fare: [], plan: [], cancel: {} };
    String(t.note || '').split(' · ').forEach(function (seg) {
      seg = seg.trim(); var m;
      if ((m = /^Porter booked (\d{12,14}) by (.+)$/.exec(seg))) {
        var b = { at: +m[1], by: '', type: 'E', fare: 0, link: '', none: false }, r = ' ' + m[2] + ' ';
        r = r.replace(/\s\(no trip\)\s/, function () { b.none = true; return ' '; });
        r = r.replace(/\s(https?:\/\/\S+)\s/, function (_, l) { b.link = l; return ' '; });
        r = r.replace(/\s₹(\d+)\s/, function (_, f) { b.fare = +f; return ' '; });
        r = r.replace(/\s\[(U|E)\]\s/, function (_, y) { b.type = y; return ' '; });
        b.by = r.trim(); o.book.push(b);
      } else if ((m = /^Porter bill (\d{12,14}) ([\w-]{10,})$/.exec(seg))) o.bill.push({ at: +m[1], id: m[2] });
      else if ((m = /^Porter fare (\d{12,14}) (\d+)$/.exec(seg))) o.fare.push({ at: +m[1], fare: +m[2] });
      else if ((m = /^Porter plan (urgent|evening) (\d{12,14})$/.exec(seg))) o.plan.push({ p: m[1], at: +m[2] });
      else if ((m = /^Porter cancel (\d{12,14}) (\d{12,14})$/.exec(seg))) o.cancel[m[1]] = +m[2];
    });
    o.book = o.book.filter(function (b) { return !o.cancel[String(b.at)]; });   // deleted trips count nowhere
    t.__tk = o; return o;
  }
  function booking(t) { var b = tokens(t).book; return b.length ? b.slice().sort(function (x, y) { return y.at - x.at; })[0] : null; }
  function urgent(t) {
    var pl = tokens(t).plan.slice().sort(function (x, y) { return y.at - x.at; })[0];
    if (pl) return pl.p === 'urgent';
    var pp = planFor(t); if (pp) return pp === 'urgent';           // picked at Ask, still being written
    return t.status === 'OPEN' && isWe(t) && waiting(t).length > 0 && Date.now() - (t.openedMs || 0) < URGENT_MIN * 60000;
  }
  // what still has to travel on this IST (a piece scanned OUT needs a trip booked after its scan, even if the IST closed)
  function move(t) {
    if (!isWe(t)) return { drop: [], pick: [], need: false, any: false, booked: null };   // they asked → their Porter, their bill
    var b = booking(t), bt = b ? b.at : 0, open = t.status === 'OPEN';
    var L = live(t), outs = L.filter(function (p) { return p.dir === 'OUT'; }), ins = L.filter(function (p) { return p.dir === 'IN'; });
    var drop = outs.filter(function (p) { return p.state === 'DONE'; }).map(function (p) { return { txt: p.style + ' · ' + p.size, state: (p.at || 0) > bt ? 'ready' : 'booked' }; });
    if (open && isWe(t) && !outs.length) drop.push({ txt: 'Replacement (any style, same value)', state: 'to scan' });
    var pick = open ? waiting(t).map(function (p) { return { txt: p.style + ' · ' + p.size, state: 'coming' }; }) : [];
    if (open && !isWe(t) && !ins.length) pick.push({ txt: 'Their replacement', state: 'coming' });
    var ready = drop.some(function (d) { return d.state === 'ready'; }), pending = pick.length > 0 || drop.some(function (d) { return d.state === 'to scan'; });
    var need = ready || (!b && pending);
    var shown = !!b && !b.none && open && pending;          // "No trip needed" = gone from Porter
    return { drop: drop, pick: pick, need: need, any: need || shown, booked: b };
  }
  function recent(t) { return t.status === 'OPEN' || (t.status === 'CLOSED' && Date.now() - (t.closedMs || 0) < 2 * 864e5); }

  // stores with something to move: { store, ts:[{t,mv}], urgent, since, booked }
  function groups() {
    var g = {}, order = [];
    T.t.forEach(function (t) {
      if (!recent(t) || /^tmp/.test(t.id)) return;
      var mv = move(t); if (!mv.any) return;
      var k = norm(t.store);
      if (!g[k]) { g[k] = { k: k, store: t.store, ts: [] }; order.push(k); }
      g[k].ts.push({ t: t, mv: mv });
    });
    return order.map(function (k) {
      var x = g[k], need = x.ts.filter(function (y) { return y.mv.need; });
      x.booked = need.length ? null : x.ts.map(function (y) { return y.mv.booked; }).filter(Boolean).sort(function (a, b) { return b.at - a.at; })[0] || null;
      if (need.length) x.ts = need;
      var u = x.ts.filter(function (y) { return urgent(y.t); });
      x.urgent = !x.booked && u.length > 0;
      x.since = u.length ? Math.min.apply(null, u.map(function (y) { return y.t.openedMs || Date.now(); })) : 0;
      x.drops = 0; x.picks = 0; x.them = {};
      x.ts.forEach(function (y) { x.drops += y.mv.drop.filter(function (d) { return d.state !== 'booked'; }).length; x.picks += y.mv.pick.length; if (themOf(y.t)) x.them[themOf(y.t)] = 1; });
      return x;
    });
  }
  // today's trips (from every IST that carries a booking today)
  function trips() {
    var by = {}, list = [];
    T.t.forEach(function (t) {
      if (t.status === 'CANCELLED') return;
      var tk = tokens(t);
      tk.book.forEach(function (b) {
        if (b.none || !sameDay(b.at)) return;
        var key = norm(t.store) + '|' + b.at, x = by[key];
        if (!x) { x = by[key] = { key: key, at: b.at, store: t.store, by: b.by, type: b.type, fare: 0, link: '', bills: [], ids: [] }; list.push(x); }
        if (b.fare) x.fare = b.fare; if (b.link) x.link = b.link;
        if (x.ids.indexOf(t.id) < 0) x.ids.push(t.id);
        tk.fare.forEach(function (f) { if (f.at === b.at) x.fare = f.fare; });
        tk.bill.forEach(function (f) { if (f.at === b.at && x.bills.indexOf(f.id) < 0) x.bills.push(f.id); });
      });
    });
    return list.sort(function (a, b) { return a.at - b.at; });
  }
  function contactsOf(store) {
    var out = [], seen = {}, k;
    if (T.contacts) for (k in T.contacts) if (norm(k) === norm(store)) T.contacts[k].forEach(function (c) { var d = String(c.phone).replace(/\D/g, '').slice(-10); if (!seen[d]) { seen[d] = 1; out.push(c); } });
    for (k in T.phones) if (norm(k) === norm(store)) { var d2 = String(T.phones[k]).replace(/\D/g, '').slice(-10); if (!seen[d2]) out.push({ name: '', phone: T.phones[k] }); }
    return out;
  }

  // ---------- styles
  var css = document.createElement('style');
  css.textContent =
    '#vTrips .hd{display:flex;justify-content:space-between;align-items:center;margin:0 4px 12px}' +
    '#vTrips .hd b{font-size:28px;font-weight:600;letter-spacing:-.03em;line-height:1}#vTrips .hd span{font-size:12px;color:var(--muted)}' +
    '#vTrips .hd span{display:flex;align-items:center}' +
    '#vTrips .hd .rf{flex:none;display:grid;place-items:center;width:34px;height:34px;min-width:0;margin:0 0 0 10px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.78);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.1),0 2px 8px rgba(22,21,20,.06);color:var(--ink);cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .15s}' +
    '#vTrips .hd .rf svg{display:block;width:16px;height:16px;margin:0;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '#vTrips .hd .rf.spin svg{animation:trSpin .8s linear infinite}@keyframes trSpin{to{transform:rotate(360deg)}}' +
    '#vTrips .hd .rf:active{transform:scale(.9)}' +
    '#vTrips .gl{background:rgba(255,255,255,.66);-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border-radius:22px;box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.07)}' +
    '#vTrips .day{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:5px;margin-bottom:6px}' +
    '#vTrips .day div{text-align:center;padding:8px 0;border-radius:17px}' +
    '#vTrips .day b{display:block;font-size:20px;font-weight:600;letter-spacing:-.02em}#vTrips .day small{font-size:10.5px;color:var(--muted)}' +
    '#vTrips .day div.red{background:var(--bad-bg)}#vTrips .day div.red b,#vTrips .day div.red small{color:var(--bad)}' +
    '#vTrips .day div.amb{background:var(--pot-bg)}#vTrips .day div.amb b,#vTrips .day div.amb small{color:var(--pot)}' +
    '#vTrips .sh{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:18px 6px 8px}' +
    '#vTrips .sh b{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}#vTrips .sh b.red{color:var(--bad)}' +
    '#vTrips .sh span{font-size:12px;color:var(--muted)}' +
    '#vTrips .card{padding:16px;margin-bottom:10px}' +
    '#vTrips .top{display:flex;justify-content:space-between;align-items:center;gap:8px}' +
    '#vTrips .top b{font-size:18px;font-weight:600;letter-spacing:-.01em}' +
    '#vTrips .tag{font-size:11px;font-weight:600;border-radius:999px;padding:4px 10px;white-space:nowrap;background:var(--pot-bg);color:var(--pot)}' +
    '#vTrips .tag.ok{background:var(--ok-bg);color:var(--ok)}#vTrips .tag.red{background:var(--bad-bg);color:var(--bad)}' +
    '#vTrips .k{font-size:10.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:12px 0 4px}' +
    '#vTrips .ln{display:flex;gap:6px;font-size:13.5px;line-height:1.5;padding:1px 0}#vTrips .ln i{font-style:normal;width:14px;flex:none;color:var(--muted)}' +
    '#vTrips .ln span{color:var(--muted)}#vTrips .ln .w{color:var(--pot);font-weight:500}' +
    '#vTrips .who{font-size:12.5px;color:var(--muted);margin-top:8px;line-height:1.5}' +
    '#vTrips .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}' +
    '#vTrips .chip{border:0;border-radius:999px;background:var(--ok-bg);color:var(--ok);font:inherit;font-size:13px;font-weight:600;padding:10px 14px;text-decoration:none;line-height:1.2}' +
    '#vTrips .btns{display:flex;gap:6px;margin-top:12px}' +
    '#vTrips .cta{display:block;width:100%;height:50px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;text-align:center;line-height:50px;text-decoration:none;touch-action:manipulation}' +
    '#vTrips .cta.alt{background:rgba(255,255,255,.9);color:var(--ink);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.14)}' +
    '#vTrips .cta.grn{background:var(--ok)}#vTrips .cta[disabled]{opacity:.45}' +
    '#vTrips .cta:active,#vTrips .sm:active{transform:scale(.97)}' +
    '#vTrips .card{transition:box-shadow .3s}#vTrips .card.bk{box-shadow:inset 0 0 0 1.5px var(--ok),0 10px 30px rgba(22,21,20,.07)}#vTrips .card.hot{box-shadow:inset 0 0 0 2px var(--ink),0 10px 30px rgba(22,21,20,.12)}' +
    '#vTrips .tag.ev{background:rgba(22,21,20,.06);color:var(--ink)}#vTrips .sh span.red{color:var(--bad);font-weight:600}' +
    '#vTrips .acts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}' +
    '#vTrips .acts .pill{display:block;box-sizing:border-box!important;width:100%!important;min-width:0;height:50px!important;margin:0!important;padding:0 12px!important;border:0!important;outline:0;border-radius:999px!important;background:rgba(22,21,20,.06)!important;color:var(--ink)!important;box-shadow:none!important;font:inherit;font-size:14px!important;font-weight:600!important;letter-spacing:0!important;text-transform:none!important;line-height:50px!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;cursor:pointer;touch-action:manipulation}' +
    '#vTrips .acts .pill.red{background:var(--bad-bg)!important;color:var(--bad)!important}#vTrips .acts .pill.warn{background:var(--bad)!important;color:#fff!important}#vTrips .acts .pill:active{transform:scale(.97)}' +
    '#vTrips .cta{box-sizing:border-box;margin:0;letter-spacing:0;text-transform:none}' +
    'html,body{overscroll-behavior-y:none}' +
    '.ckcap{position:fixed;left:50%;top:calc(8px + env(safe-area-inset-top));z-index:40;box-sizing:border-box;width:max-content;max-width:calc(100% - 40px);display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.10),0 4px 16px rgba(22,21,20,.10);color:#161514;font:500 12.5px/1.3 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;letter-spacing:0;text-transform:none;white-space:nowrap;pointer-events:none;opacity:0;transform:translate(-50%,-14px) scale(.96);transition:opacity .18s ease,transform .22s cubic-bezier(.2,.8,.2,1)}' +
    '.ckcap.on{opacity:1;transform:translate(-50%,0) scale(1)}.ckcap span{overflow:hidden;text-overflow:ellipsis}' +
    '.ckcap.act{pointer-events:auto;padding:4px 4px 4px 14px}' +
    '.ckcap button{flex:none;width:auto!important;height:28px!important;margin:0!important;padding:0 12px!important;border:0!important;border-radius:999px!important;background:#161514!important;color:#fff!important;font:600 12px/28px inherit!important;font-family:inherit!important;letter-spacing:0!important;text-transform:none!important;cursor:pointer}' +
    '.ckcap i{flex:none;width:12px;height:12px;border-radius:50%;border:1.6px solid rgba(22,21,20,.2);border-top-color:#161514;animation:trSpin .7s linear infinite}' +
    '.ckcap b{flex:none;font-weight:600;transition:transform .15s}' +
    '#pPlan .chip{min-height:46px}#pPlan .chip.on.u{background:var(--bad);color:#fff}#pPlan .chip.on.e{background:var(--ink);color:#fff}' +
    '#pPlan .meta{margin-top:6px}#pPlan.need .q,#pPlan.need .meta{color:var(--bad);font-weight:600}' +
    '#vTrips .row{display:flex;justify-content:space-between;align-items:center;gap:10px}' +
    '#vTrips .lst{padding:2px 14px}#vTrips .it{padding:12px 0;border-bottom:1px solid rgba(22,21,20,.07)}#vTrips .it:last-child{border-bottom:0}' +
    '#vTrips .it .n{font-size:14.5px;font-weight:600}#vTrips .it small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}' +
    '#vTrips .sm{flex:none;height:38px;border:0;border-radius:19px;padding:0 16px;background:var(--ink);color:#fff;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;touch-action:manipulation}' +
    '#vTrips .sm.soft{background:var(--ok-bg);color:var(--ok)}#vTrips .sm.amb{background:var(--pot-bg);color:var(--pot)}' +
    '#vTrips .amt{text-align:right;flex:none}#vTrips .amt b{display:block;font-size:14.5px}#vTrips .amt small{font-size:11px;font-weight:600;color:var(--ok)}#vTrips .amt small.no{color:var(--pot)}' +
    '#vTrips .tog{display:flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.06);margin-top:12px}' +
    '#vTrips .tog button{flex:1;border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:9px 0;border-radius:999px;color:var(--muted);cursor:pointer}' +
    '#vTrips .tog button.on{background:#fff;color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#vTrips label.l{display:block;font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:12px 0 0 4px}' +
    '#vTrips input.f{width:100%;box-sizing:border-box;height:46px;border:0;border-radius:15px;background:rgba(255,255,255,.92);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.14);padding:0 14px;font:inherit;font-size:16px;margin-top:6px;color:var(--ink)}' +
    '#vTrips input.f:focus{outline:0;box-shadow:inset 0 0 0 1.5px var(--ink)}' +
    '#vTrips .lks{display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:center;margin-top:8px}' +
    '#vTrips .lk{background:none;border:0;padding:12px 2px;touch-action:manipulation;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;text-decoration:none}' +
    '#vTrips .lk.ink{color:var(--ink);font-weight:600}' +
    '#vTrips .note{margin:0 0 10px;padding:11px 14px;border-radius:16px;font-size:13px;line-height:1.45;background:var(--pot-bg);color:var(--pot)}' +
    '#vTrips .note.bad{background:var(--bad-bg);color:var(--bad)}#vTrips .note.ok{background:var(--ok-bg);color:var(--ok)}' +
    '#vTrips .empty{text-align:center;color:var(--muted);font-size:13.5px;padding:18px 10px;line-height:1.6}' +
    '#vTrips .tot{display:flex;justify-content:space-between;align-items:baseline;padding:12px 14px 2px}#vTrips .tot b{font-size:18px}' +
    '#vTrips .foot{font-size:12px;color:var(--muted);margin:16px 6px 0;line-height:1.5}' +
    '#hxSeg{display:flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.05);margin:0 0 6px}' +
    '#hxSeg button{flex:1;border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:9px 0;border-radius:999px;color:var(--muted);cursor:pointer}' +
    '#hxSeg button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#seg [data-v=vTransfers]{display:none!important}' +
    '#seg [data-v=vTrips]{position:relative}#seg [data-v=vTrips][data-n]:after{content:attr(data-n);position:absolute;top:2px;left:calc(50% + 6px);min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:var(--bad);color:#fff;font-size:10px;font-weight:600;line-height:16px;letter-spacing:0;text-align:center}';
  document.head.appendChild(css);

  // ---------- mount: Porter tab + Health | Transfers switch
  function mount() {
    var seg = $('seg'), anchor = $('vIst') || $('vTransfers');
    if (!seg || !anchor) return false;
    if ($('vTrips')) return true;
    if (!$('vIst') && !mount.late) return false;
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-v', 'vTrips');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>Porter';
    seg.querySelector('div').appendChild(b);
    var sec = document.createElement('section'); sec.id = 'vTrips'; sec.className = 'hide';
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    var fi = document.createElement('input'); fi.type = 'file'; fi.id = 'tripFile'; fi.accept = 'image/*,application/pdf'; fi.style.display = 'none';
    document.body.appendChild(fi); fi.addEventListener('change', onFile);
    seg.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      VIEW = t.getAttribute('data-v') === 'vTrips';
      sec.classList.toggle('hide', !VIEW);
      if (VIEW) {
        ['vStyle', 'vHealth', 'vTransfers', 'vIst'].forEach(function (id) { var x = $(id); if (x) x.classList.add('hide'); });
        Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === t); });
        var bar = $('istBar'); if (bar) bar.className = 'hide';
        draw(); load();
        if (!FOCUS) try { window.scrollTo(0, 0); } catch (e2) {}
      }
      setTimeout(hx, 0);
    });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', function (e) { var f = e.target.getAttribute('data-f'); if (f) { F[f] = e.target.value; liveSaveLabel(f); } });
    var hs = document.createElement('div'); hs.id = 'hxSeg'; hs.className = 'hide';
    hs.innerHTML = '<button type="button" data-x="vHealth">Health</button><button type="button" data-x="vTransfers">Transfers</button>';
    var vh = $('vHealth'); if (vh) vh.parentNode.insertBefore(hs, vh);
    hs.addEventListener('click', function (e) { var x = e.target.closest('[data-x]'); if (!x) return; var tb = seg.querySelector('[data-v=' + x.getAttribute('data-x') + ']'); if (tb) tb.click(); });
    ['vHealth', 'vTransfers'].forEach(function (id) { var el = $(id); if (el) try { new MutationObserver(hx).observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (e) {} });
    var vi = $('vIst'); if (vi) try { new MutationObserver(decorate).observe(vi, { childList: true, subtree: true }); } catch (e) {}
    hx(); load();
    return true;
  }
  function hx() {
    var hs = $('hxSeg'), h = $('vHealth'), t = $('vTransfers'), seg = $('seg'); if (!hs || !h || !t || !seg) return;
    var onH = !h.classList.contains('hide'), onT = !t.classList.contains('hide');
    hs.classList.toggle('hide', !(onH || onT));
    Array.prototype.forEach.call(hs.querySelectorAll('[data-x]'), function (b) { b.classList.toggle('on', b.getAttribute('data-x') === (onT ? 'vTransfers' : 'vHealth')); });
    if (onT) { var hb = seg.querySelector('[data-v=vHealth]'); if (hb) hb.classList.add('on'); }
  }
  var tries = 0; (function wait() { if (tries > 30) mount.late = true; if (!mount() && tries++ < 120) setTimeout(wait, 150); })();

  // ---------- data
  function load() {
    var p = pin(); if (!p) { T.err = 'Open Stock Check with the store PIN first.'; if (VIEW) draw(); return; }
    if (T.loading) return; T.loading = true; if (VIEW) draw();
    var w0 = WS;
    call('istList', [p]).then(function (r) {
      T.loading = false;
      if (WS !== w0) { setTimeout(load, 250); return; }   // a tap was saved meanwhile: this list may be older than it, fetch again
      if (!r || !r.ok) { T.err = (r && (r.message || r.error)) || 'No answer from the sheet.'; if (VIEW) draw(); return; }
      T.err = ''; T.t = keepPending(r.tickets || []); T.contacts = r.contacts || null; T.phones = r.phones || {}; T.set = r.settings || {}; T.at = Date.now();
      try { lsw(CACHE_KEY, JSON.stringify({ at: T.at, t: r.tickets || [], contacts: T.contacts, phones: T.phones, set: T.set })); } catch (e) {}
      applyPlans();
      badge(); if (VIEW && !typing()) draw();
    }, function () { T.loading = false; T.err = navigator.onLine === false ? '📵 No internet. Showing the last list; changes need signal.' : 'Could not reach the sheet. Tap ↻ to try again.'; if (VIEW) draw(); });
  }
  function keepPending(list) {                       // a note we are writing (or just wrote) stays on screen, whatever an older list says
    var now = Date.now();
    list.forEach(function (t) {
      var has = function (n) { return String(t.note || '').indexOf(n) >= 0; };
      if (PS[t.id]) { PS[t.id] = PS[t.id].filter(function (x) { return !has(x.n) && now - x.at < 180000; }); if (!PS[t.id].length) delete PS[t.id]; }
      (PW[t.id] || []).concat((PS[t.id] || []).map(function (x) { return x.n; })).forEach(function (n) { if (!has(n)) { t.note = (t.note ? t.note + ' · ' : '') + n; t.__tk = null; } });
    });
    return list;
  }
  function typing() { var a = document.activeElement; return !!(a && a.tagName === 'INPUT' && $('vTrips') && $('vTrips').contains(a)); }
  setInterval(function () { if (document.hidden || typing() || BUSY) return; if (Date.now() - T.at > (VIEW || PLANS.length ? 30000 : 120000)) load(); else if (VIEW) draw(); }, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { load(); if (VIEW) draw(); } });
  window.addEventListener('ck-ist-live', function () { if (!typing() && !BUSY) load(); });   // Firebase: live update
  function badge() {                                   // red count on the Porter tab: urgent now, or the evening run once it is due
    var b = document.querySelector('#seg [data-v=vTrips]'); if (!b) return;
    var gs = groups(), u = gs.filter(function (g) { return g.urgent; }).length, ev = gs.filter(function (g) { return !g.urgent && !g.booked; }).length;
    var n = u + (Date.now() >= clock(START) ? ev : 0);
    if (n) b.setAttribute('data-n', n > 9 ? '9+' : String(n)); else b.removeAttribute('data-n');
  }

  // ---------- drawing
  function draw() {
    var el = $('vTrips'); if (!el) return;
    var gs = groups(), urg = gs.filter(function (g) { return g.urgent; }), eve = gs.filter(function (g) { return !g.urgent && !g.booked; }), way = gs.filter(function (g) { return g.booked; });
    if (T.at > 1) Object.keys(BOOK).forEach(function (k) { if (!gs.some(function (g) { return g.k === k && !g.booked; })) setBook(k, false); });   // tidy old "booking" marks
    var tr = trips(), spent = tr.reduce(function (s, x) { return s + (x.fare || 0); }, 0), now = Date.now();
    var h = '<div class="hd"><b>Porter</b><span>' + esc(dayName(now)) + ' · ' + hm(now) + '<button type="button" class="rf' + (T.loading ? ' spin' : '') + '" data-a="refresh" aria-label="Refresh"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button></span></div>';
    if (T.err) h += '<div class="note bad">' + esc(T.err) + '</div>';
    if (!me()) h += '<div class="note">Open <b>IST</b> once and tap your name. Trips are saved under it.</div>';
    h += scTip();
    var late = now >= clock(CUT), due = now >= clock(START);
    h += '<div class="gl day"><div class="' + (urg.length ? 'red' : '') + '"><b>' + urg.length + '</b><small>Urgent</small></div>' +
      '<div class="' + (eve.length && late ? 'red' : eve.length && due ? 'amb' : '') + '"><b>' + eve.length + '</b><small>Evening run</small></div>' +
      '<div><b>' + tr.length + '</b><small>Trips today</small></div><div><b>' + inr(spent) + '</b><small>Spent</small></div></div>';
    if (urg.length) {
      h += '<div class="sh"><b class="red">Urgent · customer waiting</b><span>book within 10 min</span></div>';
      urg.forEach(function (g) { h += card(g, true); });
    }
    h += '<div class="sh"><b>Evening run · book by ' + ampm(CUT) + '</b><span class="' + (eve.length && late ? 'red' : '') + '">' +
      (eve.length ? eve.length + ' store' + (eve.length > 1 ? 's' : '') + ' · ' + (late ? 'late' : dur(clock(CUT) - now) + ' left') : '') + '</span></div>';
    if (eve.length && late) h += '<div class="note bad">Past ' + ampm(CUT) + ': book the evening run now, one trip per store.</div>';
    else if (eve.length && due) h += '<div class="note">Evening run time: book one Porter per store before ' + ampm(CUT) + '.</div>';
    if (eve.length) h += eve.map(function (g) { return card(g, false); }).join('');
    else h += '<div class="gl empty">' + (T.at ? 'Nothing waiting for the evening run ✓' : 'Loading…') + '</div>';
    if (way.length) {
      h += '<div class="sh"><b>On the way</b><span>booked · waiting to arrive</span></div>';
      h += '<div class="gl lst">' + way.map(function (g) {
        return '<div class="it row"><div><span class="n">' + esc(g.store) + '</span><small>Booked ' + esc(when(g.booked.at)) + ' · ' + esc(first(g.booked.by)) + ' · ' + (g.picks ? g.picks + ' pc coming back' : 'on the way') + '</small></div>' +
          '<div style="display:flex;align-items:center;gap:10px;flex:none">' + delBtn(g.k + '|' + g.booked.at) +
          (g.booked.link ? '<a class="sm soft" style="line-height:38px;text-decoration:none" href="' + esc(g.booked.link) + '" target="_blank" rel="noopener">Track</a>' : '') + '</div></div>';
      }).join('') + '</div>';
    }
    h += doneToday(tr);
    h += '<div class="foot">Only our requests are here; when another store asks us, they book and pay. Only <b>Book in Porter</b> opens the Porter app. Urgent: book within 10 min. Evening run: one Porter per store. No bill copy, no claim.</div>';
    if (IOS && ls(SC_KEY) === '1') h += '<div class="lks"><button class="lk" data-a="screset">Porter not opening? Reset the shortcut</button></div>';
    if (h !== LAST || !el.innerHTML) { LAST = h; el.innerHTML = h; }
    focusCard(el);
    badge();
  }
  function focusCard(el) {                             // came here from IST: scroll to that store once
    if (!FOCUS || !VIEW) return;
    if (FOCUS_DONE) return;
    var c = null; Array.prototype.forEach.call(el.querySelectorAll('[data-card]'), function (x) { if (x.getAttribute('data-card') === FOCUS) c = x; });
    if (!c) return;
    FOCUS_DONE = true;
    try { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { c.scrollIntoView(); }
    setTimeout(function () { FOCUS = ''; FOCUS_DONE = false; draw(); }, 2200);
  }
  function pcs(list) { return list.reduce(function (s, g) { return s + g.drops + g.picks; }, 0); }
  function delBtn(key) { return '<button class="lk" data-a="deltrip" data-v="' + esc(key) + '">Delete trip</button>'; }
  function card(g, isUrg) {
    var k = g.k, bk = bookOn(k), mins = isUrg ? Math.max(0, Math.round((Date.now() - g.since) / 60000)) : 0;
    var h = '<div class="gl card' + (bk ? ' bk' : '') + (FOCUS === k ? ' hot' : '') + '" data-card="' + esc(k) + '"><div class="top"><b>' + esc(g.store) + '</b>' +
      (bk ? '<span class="tag ok">Booking…</span>' : isUrg ? '<span class="tag red">Waiting ' + dur(mins * 60000) + '</span>' : '<span class="tag ev">🌙 Evening run</span>') + '</div>';
    var drop = [], pick = [];
    g.ts.forEach(function (x) {
      x.mv.drop.forEach(function (d) { if (d.state !== 'booked') drop.push(d); });
      x.mv.pick.forEach(function (p) { pick.push([p, x.t]); });
    });
    if (drop.length) h += '<div class="k">Drop at ' + esc(g.store) + '</div>' + drop.map(function (d) { return '<div class="ln"><i>↑</i><div>' + esc(d.txt) + ' <span class="w">· ' + (d.state === 'ready' ? 'scanned out, waiting for Porter' : 'scan in IST before handing over') + '</span></div></div>'; }).join('');
    if (pick.length) h += '<div class="k">Pick up for us</div>' + pick.map(function (x) { return '<div class="ln"><i>↓</i><div>' + esc(x[0].txt) + ' <span>· for ' + esc(first(x[1].openedBy) || 'us') + '’s customer</span></div></div>'; }).join('');
    var th = Object.keys(g.them);
    h += '<div class="who">' + (th.length ? 'Ask for ' + esc(th.join(', ')) + ' · ' : '') + g.ts.length + ' IST · ' + esc(g.ts.map(function (x) { return x.t.id; }).join(', ')) + '</div>';
    var cs = contactsOf(g.store);
    if (cs.length) h += '<div class="chips">' + cs.slice(0, 4).map(function (c) { return '<a class="chip" href="' + esc(tel(c.phone)) + '">📞 ' + esc(c.name || 'Store') + '</a>'; }).join('') + '</div>';
    if (bk) return h + bookBox(g) + '</div>';
    var nt = armed('nt' + k);
    h += '<div class="btns"><button class="cta" data-a="book" data-k="' + esc(k) + '">🛵 Book in Porter</button></div>' +
      '<div class="acts"><button class="pill' + (isUrg ? '' : ' red') + '" data-a="plan" data-v="' + (isUrg ? 'evening' : 'urgent') + '" data-k="' + esc(k) + '">' + (isUrg ? '🌙 Evening run' : '🔴 Make urgent') + '</button>' +
      '<button class="pill' + (nt ? ' warn' : '') + '" data-a="notrip" data-k="' + esc(k) + '">' + (nt ? 'Tap again' : 'No trip needed') + '</button></div>';
    return h + '</div>';
  }
  function saveLabel(k) { return SAVING[k] ? 'Saving…' : '✓ Booked · save trip' + (rs(F['fa' + k]) ? ' · ' + inr(rs(F['fa' + k])) : ''); }
  function liveSaveLabel(f) {                          // update the green button while typing the fare, without redrawing the box
    if (f.indexOf('fa') !== 0) return;
    var k = f.slice(2), b = null;
    Array.prototype.forEach.call(document.querySelectorAll('#vTrips [data-a=save]'), function (x) { if (x.getAttribute('data-k') === k) b = x; });
    if (b) b.textContent = saveLabel(k);
  }
  function bookBox(g) {
    var k = g.k, showLk = F['slk' + k] || F['lk' + k];
    return '<div class="note ok" style="margin:12px 0 0">Porter opened · trip note copied, paste it there. Booked? Save it here.</div>' +
      '<div class="btns"><button class="cta grn" data-a="save" data-k="' + esc(k) + '">' + saveLabel(k) + '</button></div>' +
      '<label class="l" for="fa' + esc(k) + '">Fare · optional, add later with the bill</label><input class="f" id="fa' + esc(k) + '" data-f="fa' + esc(k) + '" inputmode="numeric" placeholder="₹" value="' + esc(F['fa' + k] || '') + '">' +
      (showLk ? '<label class="l" for="lk' + esc(k) + '">Tracking link · optional</label><input class="f" id="lk' + esc(k) + '" data-f="lk' + esc(k) + '" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="Paste Porter tracking link" value="' + esc(F['lk' + k] || '') + '">'
        : '<div class="lks"><button class="lk" data-a="slk" data-k="' + esc(k) + '">+ Tracking link</button></div>') +
      '<div class="acts"><button class="pill" data-a="reopen" data-k="' + esc(k) + '">Open Porter again</button><button class="pill" data-a="unbook" data-k="' + esc(k) + '">Not booked</button></div>';
  }
  function doneToday(tr) {
    var h = '<div class="sh"><b>Done today · for claim</b><span>' + (tr.length ? tr.length + ' trip' + (tr.length > 1 ? 's' : '') : '') + '</span></div>';
    if (!tr.length) return h + '<div class="gl empty">No trips yet today.</div>';
    var missB = tr.filter(function (x) { return !x.bills.length; }).length, missF = tr.filter(function (x) { return !x.fare; }).length;
    h += '<div class="gl lst">' + tr.map(function (x) {
      var open = TRIP === x.key, busy = BUSY === x.key;
      var s = '<div class="it"><div class="row" data-a="trip" data-v="' + esc(x.key) + '" style="cursor:pointer"><div style="min-width:0"><span class="n">' + esc(x.store) + '</span><small>' + hm(x.at) + ' · ' + (x.type === 'U' ? 'Urgent' : 'Evening') + ' · ' + esc(first(x.by)) + '</small></div>' +
        '<div class="amt"><b>' + (x.fare ? inr(x.fare) : '<span style="color:var(--pot)">₹ —</span>') + '</b><small class="' + (x.bills.length ? '' : 'no') + '">' + (busy ? 'Uploading…' : x.bills.length ? 'Bill ✓' + (x.bills.length > 1 ? ' ×' + x.bills.length : '') : '+ Add bill') + '</small></div></div>';
      if (open) {
        s += (!x.fare ? '<label class="l" for="tf' + esc(x.key) + '">Fare (from the Porter bill)</label><div class="row" style="gap:6px"><input class="f" id="tf' + esc(x.key) + '" data-f="tf' + esc(x.key) + '" inputmode="numeric" placeholder="₹" value="' + esc(F['tf' + x.key] || '') + '" style="flex:1"><button class="sm" data-a="fare" data-v="' + esc(x.key) + '" style="height:46px;margin-top:6px">Save</button></div>' : '') +
          '<div class="btns"><button class="cta ' + (x.bills.length ? 'alt' : '') + '" data-a="bill" data-v="' + esc(x.key) + '">' + (busy ? 'Uploading…' : x.bills.length ? '+ Add another page' : 'Attach Porter bill') + '</button></div>' +
          '<div class="lks">' + (x.link ? '<a class="lk ink" href="' + esc(x.link) + '" target="_blank" rel="noopener">Track</a>' : '') + (x.fare ? '<button class="lk" data-a="refare" data-v="' + esc(x.key) + '">Change fare</button>' : '') + '<span class="lk" style="cursor:default">' + esc(x.ids.join(', ')) + '</span>' + delBtn(x.key) + '</div>';
        if (x.fare && F['refare' + x.key]) s += '<div class="row" style="gap:6px"><input class="f" data-f="tf' + esc(x.key) + '" inputmode="numeric" placeholder="₹" value="' + esc(F['tf' + x.key] || x.fare) + '" style="flex:1"><button class="sm" data-a="fare" data-v="' + esc(x.key) + '" style="height:46px;margin-top:6px">Save</button></div>';
      }
      return s + '</div>';
    }).join('') + '<div class="tot"><span style="font-size:13px;font-weight:600">' + tr.length + ' trip' + (tr.length > 1 ? 's' : '') + ' · ' + (tr.length - missB) + ' of ' + tr.length + ' bills</span><b>' + inr(tr.reduce(function (s, x) { return s + (x.fare || 0); }, 0)) + '</b></div></div>';
    if (missB || missF) h += '<div class="note" style="margin-top:10px">' + (missB ? missB + ' bill' + (missB > 1 ? 's' : '') + ' missing' : '') + (missB && missF ? ' · ' : '') + (missF ? missF + ' fare' + (missF > 1 ? 's' : '') + ' missing' : '') + ' — tap the trip to add. The claim PDF needs every bill.</div>';
    if (CLAIM && CLAIM.day === new Date().toDateString() && CLAIM.n === tr.length) {
      h += '<div class="note ok" style="margin-top:10px">✓ ' + esc(CLAIM.file.name) + ' · ' + CLAIM.pages + ' pages ready</div>' +
        '<div class="btns"><button class="cta grn" data-a="share">Send to manager</button><a class="cta alt" style="flex:none;width:auto;padding:0 18px" href="' + esc(CLAIM.url) + '" download="' + esc(CLAIM.file.name) + '" target="_blank">Save PDF</a></div>';
    } else {
      h += '<div class="btns"><button class="cta" data-a="claim"' + (missB || missF || BUSY ? ' disabled' : '') + '>' + (BUSY === 'claim' ? 'Making the PDF…' : 'Make claim PDF · ' + tr.length + ' bill' + (tr.length > 1 ? 's' : '')) + '</button></div>';
    }
    return h;
  }

  // ---------- open the Porter APP
  var UA = navigator.userAgent || '';
  var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), ANDROID = /Android/i.test(UA);
  var SC_KEY = 'ck_porter_sc', AND_PKG = 'com.theporter.android.customerapp', IOS_ID = '1109398410', SCOPEN = false;
  function openPorter() {
    var url = PORTER_URL;
    if (ANDROID) url = 'intent://porter.in/#Intent;scheme=https;package=' + AND_PKG + ';S.browser_fallback_url=' + encodeURIComponent('https://play.google.com/store/apps/details?id=' + AND_PKG) + ';end';
    else if (IOS) url = ls(SC_KEY) === '1' ? 'shortcuts://run-shortcut?name=Porter' : 'itms-apps://apps.apple.com/app/id' + IOS_ID;
    try { window.location.href = url; } catch (e) {}
  }
  window.__openPorter = openPorter;
  function scTip() {
    if (!IOS || ls(SC_KEY) === '1') return '';
    if (!SCOPEN) return '<div class="note row"><span>Book opens the App Store first. Make it <b>open the Porter app directly</b> (once per phone).</span><button class="lk ink" data-a="sc" style="flex:none">Set up</button></div>';
    return '<div class="gl card"><div class="k" style="margin-top:0">One-time setup · this iPhone</div>' +
      '<div class="ln"><i>1</i><div>Open the <b>Shortcuts</b> app → tap <b>+</b></div></div>' +
      '<div class="ln"><i>2</i><div><b>Add Action</b> → search <b>Open App</b> → tap it → choose <b>Porter</b></div></div>' +
      '<div class="ln"><i>3</i><div>Tap the name at the top → rename it exactly <b>Porter</b> → Done</div></div>' +
      '<div class="ln"><i>4</i><div>Back here → <b>Test</b>. If Porter opens, tap <b>It works</b></div></div>' +
      '<div class="btns"><button class="cta alt" data-a="sctest">Test</button><button class="cta" data-a="scok">It works</button></div>' +
      '<div class="lks"><button class="lk" data-a="scx">Later</button></div></div>';
  }

  // ---------- taps
  function findG(k) { var gs = groups(); for (var i = 0; i < gs.length; i++) if (gs[i].k === k) return gs[i]; return null; }
  function findTrip(key) { var tr = trips(); for (var i = 0; i < tr.length; i++) if (tr[i].key === key) return tr[i]; return null; }
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var own = e.target.closest('a[href],input,textarea,select,label'); if (own && own !== b && b.contains(own)) return;   // 📞 chip, link, box: not the card
    var a = b.getAttribute('data-a'), k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
    switch (a) {
      case 'refresh': load(); return draw();
      case 'sc': SCOPEN = true; return draw();
      case 'scx': SCOPEN = false; return draw();
      case 'sctest': try { window.location.href = 'shortcuts://run-shortcut?name=Porter'; } catch (e2) {} return;
      case 'scok': lsw(SC_KEY, '1'); SCOPEN = false; toast('✓ Book in Porter now opens the Porter app directly'); return draw();
      case 'screset': lsw(SC_KEY, null); return draw();
      case 'book': { var g = findG(k); if (!g) return; setBook(k, true); draw(); return porter(g); }
      case 'reopen': { var g2 = findG(k); if (g2) porter(g2); return; }
      case 'unbook': setBook(k, false); return draw();
      case 'slk': F['slk' + k] = true; draw(); var li = $('lk' + k); if (li) li.focus(); return;
      case 'save': { var g3 = findG(k); if (g3) saveTrip(g3, false); return; }
      case 'notrip': {
        if (!armed('nt' + k)) { F['nt' + k] = Date.now(); draw(); setTimeout(draw, 6100); return; }
        F['nt' + k] = 0; var g4 = findG(k); if (g4) saveTrip(g4, true); return;
      }
      case 'plan': { var g5 = findG(k); if (g5) plan(g5, v); return; }
      case 'trip': TRIP = TRIP === v ? '' : v; return draw();
      case 'fare': return saveFare(v);
      case 'refare': F['refare' + v] = !F['refare' + v]; return draw();
      case 'bill': if (BUSY) return; PEND = v; var fi = $('tripFile'); if (fi) { fi.value = ''; fi.click(); } return;
      case 'claim': return makeClaim();
      case 'share': return shareClaim();
      case 'deltrip': return delTrip(v);
    }
  }

  // ---------- saving (each change = a note on every IST of the trip, through istInfo)
  function noteAll(ids, note) {                        // shows at once; writes every IST in parallel; nothing flickers back
    var p = pin(), fails = 0; WS++;
    T.t.forEach(function (t) { if (ids.indexOf(t.id) >= 0) { t.note = (t.note ? t.note + ' · ' : '') + note; t.__tk = null; } });
    ids.forEach(function (id) { (PW[id] = PW[id] || []).push(note); });
    draw();
    function done(id) { PW[id] = (PW[id] || []).filter(function (n) { return n !== note; }); if (!PW[id].length) delete PW[id]; }
    function saved(id) { (PS[id] = PS[id] || []).push({ n: note, at: Date.now() }); done(id); }
    return Promise.all(ids.map(function (id) {
      return call('istInfo', [p, { id: id, note: note, by: me() }]).then(function (r) {
        if (!r || !r.ok) throw 0;
        if (r.ticket && r.ticket.note != null) T.t.forEach(function (t) { if (t.id === id) { t.note = r.ticket.note; t.__tk = null; } });
        saved(id); keepPending(T.t);
      }).catch(function () {
        fails++; done(id);
        T.t.forEach(function (t) { if (t.id === id) { t.note = String(t.note || '').split(' · ').filter(function (x) { return x !== note; }).join(' · '); t.__tk = null; } });
      });
    })).then(function () { WS++; draw(); return fails; });
  }
  function saveTrip(g, none) {
    var k = g.k; if (SAVING[k]) return;
    var by = me(); if (!by) return toast('Open IST once and tap your name first');
    var fare = rs(F['fa' + k]), raw = String(F['lk' + k] || '').trim(), m = raw.match(/https?:\/\/[^\s·]+/), link = m ? m[0].slice(0, 140) : '';
    if (!none && raw && !link) return toast('That is not a link: paste the Porter tracking link, or leave it empty');
    var ty = g.urgent ? 'U' : 'E';                    // the list the card is in decides
    var note = 'Porter booked ' + Date.now() + ' by ' + by + (none ? ' (no trip)' : ' [' + ty + ']' + (fare ? ' ₹' + fare : '') + (link ? ' ' + link : ''));
    SAVING[k] = true; setBook(k, false); F['fa' + k] = ''; F['lk' + k] = ''; F['slk' + k] = false; draw();
    noteAll(g.ts.map(function (x) { return x.t.id; }), note).then(function (fails) {
      SAVING[k] = false;
      if (fails && !none) setBook(k, true);            // keep the green button so it can be saved again
      toast(fails ? '⚠ ' + fails + ' not saved: check signal and tap again' : none ? '✓ Removed · no trip · ' + g.store : '✓ Trip saved · ' + g.store);
      load();
    });
  }
  function plan(g, p) {
    noteAll(g.ts.map(function (x) { return x.t.id; }), 'Porter plan ' + p + ' ' + Date.now()).then(function (f) { if (f) toast('⚠ Not saved: check signal'); load(); });
    toast(p === 'urgent' ? g.store + ' · moved to Urgent' : g.store + ' · moved to Evening run');
  }
  function saveFare(key) {
    var x = findTrip(key); if (!x) return;
    var f = rs(F['tf' + key]); if (!f) return toast('Type the fare from the Porter bill');
    F['tf' + key] = ''; F['refare' + key] = false;
    noteAll(x.ids, 'Porter fare ' + x.at + ' ' + f).then(function (n) { toast(n ? '⚠ Fare not saved: check signal' : '✓ Fare ' + inr(f) + ' · ' + x.store); load(); });
    CLAIM = null; draw();
  }

  function delTrip(key) {                             // one tap: gone at once · 5 s Undo · then written to the sheet
    var i = String(key || '').lastIndexOf('|'); if (i < 0 || DEL[key]) return;
    var k = key.slice(0, i), at = +key.slice(i + 1);
    if (!me()) return toast('Open IST once and tap your name first');
    var ids = [], store = '';
    T.t.forEach(function (t) { if (norm(t.store) === k && tokens(t).book.some(function (b) { return b.at === at; })) { ids.push(t.id); store = t.store; } });
    if (!ids.length) return draw();
    var note = 'Porter cancel ' + at + ' ' + Date.now();
    ids.forEach(function (id) { (PW[id] = PW[id] || []).push(note); });          // hide now (also through any refresh)
    T.t.forEach(function (t) { if (ids.indexOf(t.id) >= 0) { t.note = (t.note ? t.note + ' · ' : '') + note; t.__tk = null; } });
    function unhide() {
      ids.forEach(function (id) { PW[id] = (PW[id] || []).filter(function (n) { return n !== note; }); if (!PW[id].length) delete PW[id]; });
      T.t.forEach(function (t) { if (ids.indexOf(t.id) >= 0) { t.note = String(t.note || '').split(' · ').filter(function (x) { return x !== note; }).join(' · '); t.__tk = null; } });
    }
    TRIP = ''; CLAIM = null; WS++; draw();
    DEL[key] = setTimeout(function () {
      delete DEL[key]; unhide();                        // noteAll adds it back and writes it
      noteAll(ids, note).then(function (n) { if (n) toast('⚠ Not deleted on every IST: check signal and try again'); load(); });
    }, 5000);
    undoToast('✓ Trip deleted · ' + store, function () { clearTimeout(DEL[key]); delete DEL[key]; unhide(); WS++; draw(); toast('Trip kept · ' + store); });
  }
  function undoToast(text, undo) {
    var el = $('tripUndo');
    if (!el) {
      el = cap('tripUndo');
      el.addEventListener('click', function (e) { if (e.target.closest('button') && el.__u) { var u = el.__u; el.__u = null; el.className = 'ckcap act'; u(); } });
    }
    var t0 = $('tripToast'); if (t0) t0.className = 'ckcap';
    el.innerHTML = '<span>' + esc(text) + '</span><button type="button">Undo</button>';
    el.__u = undo; el.className = 'ckcap act on';
    clearTimeout(undoToast.t); undoToast.t = setTimeout(function () { el.__u = null; el.className = 'ckcap act'; }, 5000);
  }


  // ---------- bill copies → Drive (PorterBills.gs)
  function onFile(e) {
    var file = e.target.files && e.target.files[0], key = PEND; PEND = null;
    if (!file || !key) return;
    var x = findTrip(key); if (!x) return;
    var isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (isPdf && file.size > 8 * 1024 * 1024) return toast('PDF too large (max 8 MB). Take a screenshot instead.');
    BUSY = key; draw();
    (isPdf ? b64(file).then(function (d) { return { mime: 'application/pdf', data: d }; }) : shrink(file)).then(function (f) {
      return call('porterBill', [pin(), { mime: f.mime, data: f.data, ms: x.at, store: x.store, by: x.by, fare: x.fare }]);
    }).then(function (r) {
      if (!r || !r.ok) throw new Error(/unknown call/i.test(String(r && r.error)) ? 'Bill storage is not switched on yet (PorterBills.gs + new deployment).' : (r && (r.error || r.message)) || 'Bill not saved.');
      return noteAll(x.ids, 'Porter bill ' + x.at + ' ' + r.id);
    }).then(function (n) {
      BUSY = ''; CLAIM = null; toast(n ? '⚠ Bill saved, but not linked to every IST: tap Refresh' : '✓ Bill attached · ' + x.store); load(); draw();
    }, function (err) { BUSY = ''; draw(); toast('⚠ ' + (err && err.message || 'Bill not saved: check signal and try again')); });
  }
  function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = no; r.readAsDataURL(blob); }); }
  function shrink(file) {                              // photo → JPEG, max 1800 px, ~200–400 KB
    function draw2(img, w, h) {
      var s = Math.min(1, 1800 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.round(w * s); c.height = Math.round(h * s);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(function (bl) { ok(bl); }, 'image/jpeg', 0.82); });
    }
    var p = window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bm) { return draw2(bm, bm.width, bm.height); }) : Promise.reject();
    return p.catch(function () {
      return new Promise(function (ok, no) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { draw2(im, im.naturalWidth, im.naturalHeight).then(ok); URL.revokeObjectURL(u); }; im.onerror = function () { no(new Error('Could not read that photo')); }; im.src = u; });
    }).then(function (bl) { if (!bl) throw new Error('Could not read that photo'); return b64(bl).then(function (d) { return { mime: 'image/jpeg', data: d }; }); });
  }

  // ---------- the claim PDF (summary page + every bill copy), shared to WhatsApp
  function loadLib() {
    if (window.PDFLib) return Promise.resolve();
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = PDFLIB; s.onload = function () { ok(); }; s.onerror = function () { no(new Error('PDF tool did not load: check signal')); }; document.head.appendChild(s); });
  }
  function safe(s) { return String(s == null ? '' : s).replace(/₹/g, 'Rs ').replace(/[·•]/g, '-').replace(/[⇄↑↓→]/g, '-').replace(/[^\x20-\x7E]/g, ''); }
  function bytesOf(d) { var bin = atob(d), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function makeClaim() {
    var tr = trips(); if (!tr.length || BUSY) return;
    if (tr.some(function (x) { return !x.bills.length || !x.fare; })) return toast('Every trip needs its bill and fare first');
    BUSY = 'claim'; draw();
    var P, doc, font, bold, pages = 0, total = tr.reduce(function (s, x) { return s + x.fare; }, 0), store = T.set.store || 'CK Sarath City', d = new Date();
    var dayTxt = d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
    loadLib().then(function () {
      P = window.PDFLib; return P.PDFDocument.create();
    }).then(function (dd) {
      doc = dd; return Promise.all([doc.embedFont(P.StandardFonts.Helvetica), doc.embedFont(P.StandardFonts.HelveticaBold)]);
    }).then(function (f) {
      font = f[0]; bold = f[1];
      var pg = doc.addPage([595, 842]), y = 790, ink = P.rgb(0.09, 0.08, 0.08), grey = P.rgb(0.42, 0.4, 0.37);
      var tx = function (s, x, yy, sz, b, c) { pg.drawText(safe(s), { x: x, y: yy, size: sz, font: b ? bold : font, color: c || ink }); };
      tx('PORTER CLAIM', 40, y, 11, true, grey); y -= 30;
      tx(store + ' - ' + dayTxt, 40, y, 22, true); y -= 22;
      tx(tr.length + ' trips - Total Rs ' + total.toLocaleString('en-IN') + ' - ' + tr.length + ' bill copies attached', 40, y, 11, false, grey); y -= 34;
      var cols = [40, 70, 120, 290, 355, 440, 500];
      ['#', 'Time', 'Store', 'Type', 'Booked by', 'Fare', 'Bill'].forEach(function (h, i) { tx(h, cols[i], y, 9, true, grey); });
      y -= 8; pg.drawLine({ start: { x: 40, y: y }, end: { x: 555, y: y }, thickness: 0.5, color: grey }); y -= 18;
      tr.forEach(function (x, i) {
        tx(String(i + 1), cols[0], y, 10.5); tx(hm(x.at), cols[1], y, 10.5); tx(x.store.slice(0, 26), cols[2], y, 10.5, true);
        tx(x.type === 'U' ? 'Urgent' : 'Evening', cols[3], y, 10.5); tx(first(x.by), cols[4], y, 10.5); tx('Rs ' + x.fare, cols[5], y, 10.5, true); tx('Bill ' + (i + 1), cols[6], y, 10.5, false, grey);
        y -= 14; tx(x.ids.join(', '), cols[2], y, 8.5, false, grey); y -= 20;
      });
      pg.drawLine({ start: { x: 40, y: y + 6 }, end: { x: 555, y: y + 6 }, thickness: 0.5, color: grey }); y -= 12;
      tx('Total', cols[2], y, 12, true); tx('Rs ' + total.toLocaleString('en-IN'), cols[5], y, 12, true); y -= 40;
      tx('Prepared by ' + (me() || '-') + ' in Stock Check - ' + hm(Date.now()) + ', ' + dayTxt, 40, y, 9, false, grey);
      pages = 1;
      // bills, in trip order
      return tr.reduce(function (pr, x, i) {
        return x.bills.reduce(function (p2, id, j) {
          return p2.then(function () { return call('porterBillGet', [pin(), id]); }).then(function (r) {
            if (!r || !r.ok) throw new Error('Could not fetch the bill for ' + x.store + ': ' + ((r && (r.error || r.message)) || 'no answer'));
            var bytes = bytesOf(r.data), label = 'Bill ' + (i + 1) + (x.bills.length > 1 ? '.' + (j + 1) : '') + ' - ' + x.store + ' - ' + hm(x.at) + ' - ' + (x.type === 'U' ? 'Urgent' : 'Evening') + ' - Rs ' + x.fare;
            if (/pdf/.test(r.mime)) {
              return P.PDFDocument.load(bytes, { ignoreEncryption: true }).then(function (src) { return doc.copyPages(src, src.getPageIndices()); }).then(function (cp) { cp.forEach(function (p) { doc.addPage(p); pages++; }); });
            }
            return (/png/.test(r.mime) ? doc.embedPng(bytes) : doc.embedJpg(bytes)).then(function (img) {
              var pg2 = doc.addPage([595, 842]); pages++;
              pg2.drawText(safe(label), { x: 40, y: 805, size: 11, font: bold, color: P.rgb(0.09, 0.08, 0.08) });
              var s = Math.min(515 / img.width, 740 / img.height);
              pg2.drawImage(img, { x: 40 + (515 - img.width * s) / 2, y: 40 + (740 - img.height * s), width: img.width * s, height: img.height * s });
            });
          });
        }, pr);
      }, Promise.resolve());
    }).then(function () { return doc.save(); }).then(function (u8) {
      var name = 'Porter-claim-' + d.getDate() + '-' + MON[d.getMonth()] + '-' + d.getFullYear() + '.pdf';
      var file = new File([u8], name, { type: 'application/pdf' });
      if (CLAIM && CLAIM.url) try { URL.revokeObjectURL(CLAIM.url); } catch (e) {}
      CLAIM = { file: file, url: URL.createObjectURL(file), pages: pages, n: tr.length, day: d.toDateString(),
        text: 'Porter claim · ' + store + ' · ' + dayTxt + '\n' + tr.map(function (x, i) { return (i + 1) + '. ' + hm(x.at) + ' ' + x.store + ' · ' + (x.type === 'U' ? 'Urgent' : 'Evening') + ' · ' + first(x.by) + ' · ' + inr(x.fare); }).join('\n') + '\nTotal ' + inr(total) + ' · ' + tr.length + ' trips · bill copies in the PDF' };
      BUSY = ''; draw(); toast('✓ Claim PDF ready · tap Send to manager');
    }, function (err) { BUSY = ''; draw(); toast('⚠ ' + (err && err.message || 'Could not make the PDF')); });
  }
  function shareClaim() {
    if (!CLAIM) return;
    var data = { files: [CLAIM.file], title: CLAIM.file.name, text: CLAIM.text };
    try {
      if (navigator.canShare && navigator.canShare({ files: [CLAIM.file] }) && navigator.share) {
        navigator.share(data).then(function () { toast('✓ Claim shared'); }, function (e) { if (e && e.name !== 'AbortError') fallback(); });
        return;
      }
    } catch (e) {}
    fallback();
    function fallback() {
      try { navigator.clipboard.writeText(CLAIM.text); } catch (e) {}
      toast('This phone cannot share files from here: tap Save PDF, then send it on WhatsApp (summary copied)');
    }
  }

  // ---------- trip note + Porter
  function tripNote(g) {
    var ours = T.set.store || 'CK Sarath City', c = contactsOf(g.store).filter(function (x) { return g.them[x.name]; })[0] || contactsOf(g.store)[0];
    var th = Object.keys(g.them);
    return 'CK IST · ' + ours + ' ⇄ ' + g.store + '\n' +
      (g.drops ? 'Drop: ' + g.drops + ' pc' + (g.drops > 1 ? 's' : '') + '\n' : '') +
      (g.picks ? 'Pick up & bring back: ' + g.picks + ' pc' + (g.picks > 1 ? 's' : '') + '\n' : '') +
      'Ask for ' + (th.join(' / ') || 'the store manager') + (c ? ' ' + String(c.phone).replace(/\D/g, '').slice(-10) : '') + '\n' +
      'Garments for exchange: handle with care. ' + g.ts.map(function (x) { return x.t.id; }).join(', ');
  }
  function porter(g) {
    var text = tripNote(g), done = function () { toast('Trip note copied · paste in Porter'); setTimeout(openPorter, 500); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, function () { fb(); done(); }); return; } } catch (e) {}
    fb(); done();
    function fb() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
  }
  function cap(id) { var el = $(id); if (!el) { el = document.createElement('div'); el.id = id; el.className = 'ckcap'; document.body.appendChild(el); } return el; }
  function toast(text) {                               // small glass capsule at the top: never covers the buttons
    var u = $('tripUndo'); if (u) { u.className = 'ckcap act'; u.__u = null; }
    var el = cap('tripToast'); el.innerHTML = '<span>' + esc(text) + '</span>'; el.className = 'ckcap on';
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = 'ckcap'; }, 2200);
  }

  // ---------- from IST: go to that store's Porter card (never straight into the Porter app)
  function goPorter(store) {
    FOCUS = norm(store || ''); FOCUS_DONE = false;
    var tb = document.querySelector('#seg [data-v=vTrips]'); if (!tb) return;
    tb.click(); load();
    if (FOCUS && !findG(FOCUS)) toast('Request is saving · ' + store + ' shows here in a few seconds');
    setTimeout(function () { if (FOCUS && !FOCUS_DONE) { FOCUS = ''; draw(); } }, 30000);
  }
  window.__tripsGo = goPorter;

  // ---------- IST Ask card: step "3 · Porter" (Customer waiting / Evening run)
  function askStore() { var v = $('vIst'), sv = v && v.querySelector('[data-a=rsave]'), c = sv && sv.closest('.card'), it = c && c.querySelector('.it'); return it ? it.textContent.trim() : ''; }
  function pickOf(st) { return PICK && PICK.store === norm(st) && Date.now() - PICK.at < 3600e3 ? PICK.p : ''; }
  function paintPick() {
    var box = $('pPlan'); if (!box) return;
    var p = pickOf(askStore());
    Array.prototype.forEach.call(box.querySelectorAll('[data-pp]'), function (b) {
      var on = b.getAttribute('data-pp') === p, cls = 'chip ' + (b.getAttribute('data-pp') === 'urgent' ? 'u' : 'e') + (on ? ' on' : '');
      if (b.className !== cls) b.className = cls;
    });
    var m = $('pPlanMsg'), txt = p === 'urgent' ? 'Shows on top in Porter · book within 10 min' : p === 'evening' ? 'Waits for tonight’s run · one Porter per store, by ' + ampm(CUT) : 'Pick one · it decides when Porter is booked';
    if (m && m.textContent !== txt) m.textContent = txt;
    if (p && box.classList.contains('need')) box.classList.remove('need');
  }
  function decorate() {
    var v = $('vIst'); if (!v) return;
    var sv = v.querySelector('[data-a=rsave]'); if (!sv) return;
    if ($('pPlan')) return paintPick();
    var d = document.createElement('div'); d.id = 'pPlan';
    d.innerHTML = '<div class="q">3 · Porter</div><div class="chips"><button type="button" class="chip u" data-pp="urgent">🔴 Customer waiting · urgent</button><button type="button" class="chip e" data-pp="evening">🌙 Evening run</button></div><div class="meta" id="pPlanMsg"></div>';
    var tog = sv.previousElementSibling; sv.parentNode.insertBefore(d, tog && tog.querySelector && tog.querySelector('.tog') ? tog : sv);
    paintPick();
  }

  // ---------- taps that start in the IST tab (caught before the IST code sees them)
  document.addEventListener('click', function (e) {
    var tg = e.target; if (!tg || !tg.closest) return;
    var pp = tg.closest('#pPlan [data-pp]');
    if (pp) { e.preventDefault(); e.stopPropagation(); PICK = { store: norm(askStore()), p: pp.getAttribute('data-pp'), at: Date.now() }; lsw(PK_KEY, JSON.stringify(PICK)); return paintPick(); }
    var rsave = tg.closest('#vIst [data-a=rsave]');
    if (rsave) {
      var st = askStore(), p = pickOf(st);
      if (!p) { e.preventDefault(); e.stopPropagation(); var box = $('pPlan'); if (box) { box.classList.add('need'); try { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e2) {} } return; }
      PLANS = PLANS.filter(function (x) { return norm(x.store) !== norm(st); });      // newest pick for this store wins
      PLANS.push({ store: st, p: p, at: Date.now(), by: me() }); savePlans(); LASTASK = st;
      [6000, 15000, 30000, 60000].forEach(function (ms) { setTimeout(load, ms); });
      return;                                          // the IST code saves the request as before
    }
    var tb = tg.closest('#istToast button');
    if (tb && /porter/i.test(tb.textContent || '')) { e.preventDefault(); e.stopPropagation(); var el = $('istToast'); if (el) el.className = 'hide'; return goPorter(LASTASK); }
    var b = tg.closest('#vIst [data-a=porter]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute('data-id'), t = null, line = b.closest('.tk'), meta = line ? line.querySelector('.meta') : null;
    T.t.forEach(function (x) { if (x.id === id) t = x; });
    var theyAsked = (t && !isWe(t)) || (meta && / asked us/.test(meta.textContent || ''));   // the line itself says "<store> asked us"
    if (theyAsked) return toast('They asked: their Porter picks up, they pay. We do not book.');
    var store = t ? t.store : meta ? String(meta.textContent || '').split(' · ')[0].replace(/ asked us$/, '').trim() : '';
    goPorter(store);
  }, true);

  // ---------- pull down = refresh THIS tab's lists only (the phone's own pull-to-refresh reloaded the whole app)
  (function () {
    var y0 = -1, dy = 0, el = null, TH = 110;
    function tab() { var ids = ['vTrips', 'vIst', 'vHealth', 'vTransfers', 'vStyle']; for (var i = 0; i < ids.length; i++) { var x = $(ids[i]); if (x && !x.classList.contains('hide')) return ids[i]; } return ''; }
    function name(t) { return { vTrips: 'Porter', vIst: 'IST', vHealth: 'Health', vTransfers: 'Transfers', vStyle: 'Search' }[t] || 'this tab'; }
    function pill() { if (!el) { el = document.createElement('div'); el.id = 'ptr'; el.className = 'ckcap'; document.body.appendChild(el); } return el; }
    function show(html) { var p = pill(); if (p.__h !== html) { p.innerHTML = html; p.__h = html; } p.className = 'ckcap on'; }
    function hide(ms) { clearTimeout(hide.t); hide.t = setTimeout(function () { if (el) el.className = 'ckcap'; }, ms || 0); }
    document.addEventListener('touchstart', function (e) {
      y0 = -1; dy = 0;
      if (e.touches.length !== 1 || (window.scrollY || document.documentElement.scrollTop) > 0) return;
      var t = e.target; if (t && t.closest && t.closest('input,textarea,select,video,canvas,#ptr')) return;
      if (document.body.classList.contains('typing')) return;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (y0 < 0) return;
      dy = e.touches[0].clientY - y0;
      if (dy < 24) { if (el && /\bon\b/.test(el.className)) hide(); return; }
      show(dy > TH ? '<b>↻</b><span>Release to refresh</span>' : '<b>↓</b><span>Pull to refresh ' + name(tab()) + '</span>');
    }, { passive: true });
    document.addEventListener('touchend', function () {
      if (y0 < 0) return; y0 = -1;
      if (dy <= TH) { hide(); return; }
      var t = tab();
      show('<i></i><span>Refreshing</span>');
      if (t === 'vTrips') load();
      else if (t === 'vIst') { try { window.dispatchEvent(new Event('ck-ist-live')); } catch (e) {} }
      else { try { window.dispatchEvent(new Event('ck-ist-live')); } catch (e) {} }
      setTimeout(function () { show('<b>✓</b><span>' + name(t) + ' updated</span>'); hide(1100); }, 900);
    }, { passive: true });
  })();
  window.__trips = { load: load, groups: groups, trips: trips, tokens: tokens };   // for testing
})();
