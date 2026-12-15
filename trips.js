/*
 * CK Stock Check · PORTER tab + Health/Transfers merged · trips.js · v1.2 · 15 Dec 2026
 * v1.2: Book opens the Porter APP, not the website — Android app link; iPhone one-time Shortcut "Porter" (App Store page until then).
 * v1.1: a piece scanned OUT stays on Porter until a trip is booked after the scan, even if the IST already closed
 *       (scanned in + billed). New: "No trip needed" for when the other store collects or it's handed over in person.
 * Loaded by the small loader at the end of ist.js. Needs NOTHING new in Apps Script or the sheet:
 * it reads the same IST list (istList) and saves a booking as a note on each IST (istInfo, already live).
 *
 *  · Porter tab: every open IST that still has a piece to move, grouped by store → one trip per store.
 *    Book = trip note copied (pickup, drop, pieces, who to ask for) + Porter opens.
 *    Paste the Porter tracking link (optional) → Save · booked → every IST of that store shows "Booked 18:40 · Ravi".
 *    Strip at the top = the evening check: sent today · received today · trips today · still to book.
 *  · Bottom bar: Transfers no longer has its own tab — Health has a Health | Transfers switch at the top.
 * Undo: delete the loader lines at the end of ist.js (the app is exactly as before).
 */
(function () {
  if (window.__tripsLoaded) return; window.__tripsLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var PORTER_URL = 'https://porter.in/';
  var T = { t: [], contacts: null, phones: {}, set: {}, at: 0, loading: false, err: '' };
  var VIEW = false, BOOK = {}, LINK = {}, SAVING = {};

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
  function when(ms) { if (!ms) return ''; if (sameDay(ms)) return hm(ms); var d = new Date(ms); return d.getDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()] + ' ' + hm(ms); }
  function tel(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
  function live(t) { return (t.pieces || []).filter(function (p) { return p.state !== 'CANCELLED'; }); }
  function isWe(t) { return t.type !== 'They requested'; }
  function themOf(t) { var a = String(t.them || '').split(' · ').filter(Boolean); return a[a.length - 1] || ''; }

  // ---------- a booking is kept as a note on the IST: "Porter booked <ms> by <name> [link]"
  function booking(t) {
    var re = /Porter booked (\d{12,14}) by ([^·]+?)(?: (https?:\/\/[^\s·]+))?\s*(?=·|$)/g, m, last = null;
    while ((m = re.exec(String(t.note || '')))) last = { at: Number(m[1]), by: m[2].trim(), link: m[3] || '' };
    return last;
  }
  // what still has to travel on this IST.
  // v1.1: a piece scanned OUT stays here until a Porter trip is booked AFTER that scan — even when the IST
  // is already closed (scanned in + billed) — because scanning is not the same as the piece leaving the store.
  function move(t) {
    var b = booking(t), bt = b ? b.at : 0, open = t.status === 'OPEN';
    var L = live(t), outs = L.filter(function (p) { return p.dir === 'OUT'; }), ins = L.filter(function (p) { return p.dir === 'IN'; });
    var wait = ins.filter(function (p) { return p.state === 'WAITING'; });
    var drop = outs.filter(function (p) { return p.state === 'DONE'; }).map(function (p) {
      return { txt: p.style + ' · ' + p.size, state: (p.at || 0) > bt ? 'ready' : 'booked' };
    });
    if (open && isWe(t) && !outs.length) drop.push({ txt: 'Replacement (any style, same value)', state: 'to scan' });
    var pick = open ? wait.map(function (p) { return { txt: p.style + ' · ' + p.size, state: 'coming' }; }) : [];
    if (open && !isWe(t) && !ins.length) pick.push({ txt: 'Their replacement', state: 'coming' });
    var ready = drop.some(function (d) { return d.state === 'ready'; });
    var pending = pick.length > 0 || drop.some(function (d) { return d.state === 'to scan'; });
    var need = ready || (!b && pending);
    var shown = !!b && ((open && pending) || (sameDay(b.at) && !/\(no trip\)/.test(b.by)));   // booked today: keep it on screen to track
    return { drop: drop, pick: pick, need: need, any: need || shown, booked: b };
  }
  function recent(t) {                                 // open, or closed in the last 2 days (piece may still be on the counter)
    if (t.status === 'OPEN') return true;
    return t.status === 'CLOSED' && Date.now() - (t.closedMs || 0) < 2 * 864e5;
  }
  function contactsOf(store) {
    var out = [], seen = {}, k;
    if (T.contacts) for (k in T.contacts) if (norm(k) === norm(store)) T.contacts[k].forEach(function (c) { var d = String(c.phone).replace(/\D/g, '').slice(-10); if (!seen[d]) { seen[d] = 1; out.push(c); } });
    for (k in T.phones) if (norm(k) === norm(store)) { var d2 = String(T.phones[k]).replace(/\D/g, '').slice(-10); if (!seen[d2]) out.push({ name: '', phone: T.phones[k] }); }
    return out;
  }
  function groups() {
    var g = {}, order = [];
    T.t.forEach(function (t) {
      if (!recent(t) || /^tmp/.test(t.id)) return;
      var mv = move(t); if (!mv.any) return;
      var k = norm(t.store);
      if (!g[k]) { g[k] = { store: t.store, ts: [], booked: null }; order.push(k); }
      g[k].ts.push({ t: t, mv: mv });
    });
    order.forEach(function (k) {                      // booked = nothing on this store's card still needs a trip
      var need = g[k].ts.filter(function (x) { return x.mv.need; });
      var bs = g[k].ts.map(function (x) { return x.mv.booked; }).filter(Boolean).sort(function (a, b) { return b.at - a.at; });
      g[k].booked = !need.length ? bs[0] || null : null;
      g[k].part = !!need.length && bs.length > 0;
      if (need.length) g[k].ts = need;                 // book only what still needs a trip
    });
    return order.map(function (k) { return g[k]; }).sort(function (a, b) { return (a.booked ? 1 : 0) - (b.booked ? 1 : 0); });
  }

  // ---------- styles
  var css = document.createElement('style');
  css.textContent =
    '#vTrips .hd{display:flex;justify-content:space-between;align-items:center;margin:0 4px 12px}' +
    '#vTrips .hd b{font-size:28px;font-weight:600;letter-spacing:-.03em;line-height:1}' +
    '#vTrips .hd button{border:0;background:none;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;padding:8px}' +
    '#vTrips .gl{background:rgba(255,255,255,.62);-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border-radius:24px;box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.08)}' +
    '#vTrips .day{display:flex;gap:4px;padding:6px;margin-bottom:14px}' +
    '#vTrips .day div{flex:1;text-align:center;padding:8px 0;border-radius:18px}' +
    '#vTrips .day b{display:block;font-size:21px;font-weight:600;letter-spacing:-.02em}#vTrips .day small{font-size:10.5px;color:var(--muted)}' +
    '#vTrips .day div.red{background:var(--bad-bg)}#vTrips .day div.red b{color:var(--bad)}' +
    '#vTrips .card{padding:18px;margin-bottom:10px}' +
    '#vTrips .top{display:flex;justify-content:space-between;align-items:center;gap:8px}' +
    '#vTrips .top b{font-size:20px;font-weight:600;letter-spacing:-.01em}' +
    '#vTrips .tag{font-size:11px;font-weight:600;border-radius:999px;padding:4px 10px;white-space:nowrap;background:var(--pot-bg);color:var(--pot)}' +
    '#vTrips .tag.ok{background:var(--ok-bg);color:var(--ok)}' +
    '#vTrips .k{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:14px 0 4px}' +
    '#vTrips .ln{display:flex;gap:6px;font-size:14px;line-height:1.5;padding:1px 0}#vTrips .ln i{font-style:normal;width:14px;flex:none;color:var(--muted)}' +
    '#vTrips .ln span{color:var(--muted)}#vTrips .ln .w{color:var(--pot);font-weight:500}' +
    '#vTrips .who{font-size:13px;color:var(--muted);margin-top:10px;line-height:1.5}' +
    '#vTrips .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}' +
    '#vTrips .chip{border:0;border-radius:999px;background:var(--ok-bg);color:var(--ok);font:inherit;font-size:14px;font-weight:600;padding:10px 14px;text-decoration:none;line-height:1.2}' +
    '#vTrips .cta{display:block;width:100%;height:52px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:15px;font-weight:600;margin-top:14px;cursor:pointer;text-align:center;line-height:52px;text-decoration:none;touch-action:manipulation}' +
    '#vTrips .cta.alt{background:rgba(255,255,255,.85);color:var(--ink);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.12)}' +
    '#vTrips .cta:active{transform:scale(.97)}' +
    '#vTrips input{width:100%;box-sizing:border-box;height:46px;border:0;border-radius:16px;background:rgba(255,255,255,.85);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.12);padding:0 14px;font:inherit;font-size:15px;margin-top:10px;color:var(--ink)}' +
    '#vTrips .row{display:flex;gap:16px;justify-content:center;margin-top:6px}' +
    '#vTrips .lk{background:none;border:0;padding:8px 0;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;text-decoration:none}' +
    '#vTrips .lk.ink{color:var(--ink);font-weight:600}' +
    '#vTrips .note{margin:0 0 12px;padding:11px 14px;border-radius:16px;font-size:13px;line-height:1.45;background:var(--pot-bg);color:var(--pot)}' +
    '#vTrips .note.bad{background:var(--bad-bg);color:var(--bad)}' +
    '#vTrips .empty{text-align:center;color:var(--muted);font-size:14px;padding:30px 10px;line-height:1.6}' +
    '#vTrips .foot{font-size:12px;color:var(--muted);margin:16px 6px 0;line-height:1.5}' +
    '#hxSeg{display:flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.05);margin:0 0 6px}' +
    '#hxSeg button{flex:1;border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:9px 0;border-radius:999px;color:var(--muted);cursor:pointer}' +
    '#hxSeg button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#seg [data-v=vTransfers]{display:none!important}';
  document.head.appendChild(css);

  // ---------- mount: Porter tab + Health | Transfers switch
  function mount() {
    var seg = $('seg'), anchor = $('vIst') || $('vTransfers');
    if (!seg || !anchor) return false;
    if ($('vTrips')) return true;
    if (!$('vIst') && !mount.late) return false;      // give the IST tab the chance to go in first
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-v', 'vTrips');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>Porter';
    seg.querySelector('div').appendChild(b);
    var sec = document.createElement('section'); sec.id = 'vTrips'; sec.className = 'hide';
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    seg.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      VIEW = t.getAttribute('data-v') === 'vTrips';
      sec.classList.toggle('hide', !VIEW);
      if (VIEW) {
        ['vStyle', 'vHealth', 'vTransfers', 'vIst'].forEach(function (id) { var x = $(id); if (x) x.classList.add('hide'); });
        Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === t); });
        var bar = $('istBar'); if (bar) bar.className = 'hide';
        draw(); load();
        try { window.scrollTo(0, 0); } catch (e2) {}
      }
      setTimeout(hx, 0);
    });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', function (e) { var s = e.target.getAttribute('data-s'); if (s != null) LINK[s] = e.target.value; });
    // Health | Transfers switch (Transfers keeps its own screen, reached from Health)
    var hs = document.createElement('div'); hs.id = 'hxSeg'; hs.className = 'hide';
    hs.innerHTML = '<button type="button" data-x="vHealth">Health</button><button type="button" data-x="vTransfers">Transfers</button>';
    var vh = $('vHealth'); if (vh) vh.parentNode.insertBefore(hs, vh);
    hs.addEventListener('click', function (e) {
      var x = e.target.closest('[data-x]'); if (!x) return;
      var tb = seg.querySelector('[data-v=' + x.getAttribute('data-x') + ']'); if (tb) tb.click();
    });
    ['vHealth', 'vTransfers'].forEach(function (id) { var el = $(id); if (el) try { new MutationObserver(hx).observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (e) {} });
    hx();
    return true;
  }
  function hx() {                                     // keep the Health tab lit while Transfers shows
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
    if (T.loading) return; T.loading = true;
    call('istList', [p]).then(function (r) {
      T.loading = false;
      if (!r || !r.ok) { T.err = (r && (r.message || r.error)) || 'No answer from the sheet.'; if (VIEW) draw(); return; }
      T.err = ''; T.t = r.tickets || []; T.contacts = r.contacts || null; T.phones = r.phones || {}; T.set = r.settings || {}; T.at = Date.now();
      if (VIEW && !typing()) draw();
    }, function () { T.loading = false; T.err = navigator.onLine === false ? '📵 No internet. Porter needs signal.' : 'Could not reach the sheet. Pull down or tap Refresh.'; if (VIEW) draw(); });
  }
  function typing() { var a = document.activeElement; return !!(a && a.tagName === 'INPUT' && $('vTrips') && $('vTrips').contains(a)); }
  setInterval(function () { if (VIEW && !document.hidden && !typing() && Date.now() - T.at > 30000) load(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && VIEW) load(); });

  // ---------- drawing
  function dayStrip() {
    var sent = 0, got = 0, trips = {}, open = 0;
    T.t.forEach(function (t) {
      if (t.status === 'CANCELLED') return;
      live(t).forEach(function (p) { if (p.state === 'DONE' && sameDay(p.at)) { if (p.dir === 'OUT') sent++; else got++; } });
      var re = /Porter booked (\d{12,14}) by [^·]*?(\(no trip\))?\s*(?=·|https?:|$)/g, m; while ((m = re.exec(String(t.note || '')))) if (!m[2] && sameDay(Number(m[1]))) trips[norm(t.store) + m[1].slice(0, 9)] = 1;
    });
    groups().forEach(function (g) { if (!g.booked) open++; });
    return '<div class="gl day"><div><b>' + sent + '</b><small>Sent today</small></div><div><b>' + got + '</b><small>Received</small></div>' +
      '<div><b>' + Object.keys(trips).length + '</b><small>Trips today</small></div><div class="' + (open ? 'red' : '') + '"><b>' + open + '</b><small>To book</small></div></div>';
  }
  function draw() {
    var el = $('vTrips'); if (!el) return;
    var h = '<div class="hd"><b>Porter</b><button type="button" data-a="refresh">' + (T.loading ? 'Loading…' : 'Refresh') + '</button></div>';
    if (T.err) h += '<div class="note bad">' + esc(T.err) + '</div>';
    if (!me()) h += '<div class="note">Open <b>IST</b> once and tap your name — bookings are saved under it.</div>';
    h += scTip();
    h += dayStrip();
    var gs = groups();
    if (!gs.length) h += '<div class="empty">' + (T.at ? 'Nothing to move right now ✓<br>An IST appears here as soon as a size is asked or a piece is due.' : '<span class="spin"></span>Loading…') + '</div>';
    gs.forEach(function (g) { h += card(g); });
    if (IOS && ls(SC_KEY) === '1') h += '<div class="row"><button class="lk" data-a="screset">Porter not opening? Reset the shortcut</button></div>';
    h += '<div class="foot">One trip per store: everything for that store goes in the same Porter. Pickup and drop happen in one trip. Keep the paper register too for now.</div>';
    el.innerHTML = h;
  }
  function card(g) {
    var k = norm(g.store), drop = [], pick = [], who = {}, them = {};
    g.ts.forEach(function (x) {
      x.mv.drop.forEach(function (d) { drop.push([d, x.t]); });
      x.mv.pick.forEach(function (p) { pick.push([p, x.t]); });
      if (x.t.openedBy) who[first(x.t.openedBy)] = 1;
      if (themOf(x.t)) them[themOf(x.t)] = 1;
    });
    var h = '<div class="gl card"><div class="top"><b>' + esc(g.store) + '</b>' +
      (g.booked ? '<span class="tag ok">' + (/\(no trip\)/.test(g.booked.by) ? 'No trip · ' : 'Booked ') + esc(when(g.booked.at)) + ' · ' + esc(first(g.booked.by)) + '</span>' : '<span class="tag">' + (g.part ? 'New piece · book again' : 'To book') + '</span>') + '</div>';
    if (drop.length) h += '<div class="k">Drop at ' + esc(g.store) + '</div>' + drop.map(function (x) { return '<div class="ln"><i>↑</i><div>' + esc(x[0].txt) + ' <span class="' + (x[0].state === 'booked' ? '' : 'w') + '">· ' + ({ ready: 'scanned out · waiting for Porter', booked: 'on Porter', 'to scan': 'scan in IST before handing over' }[x[0].state]) + '</span></div></div>'; }).join('');
    if (pick.length) h += '<div class="k">Pick up for us</div>' + pick.map(function (x) { return '<div class="ln"><i>↓</i><div>' + esc(x[0].txt) + ' <span class="w">· ' + esc(x[0].state) + '</span></div></div>'; }).join('');
    h += '<div class="who">For ' + esc(Object.keys(who).join(', ') || '—') + (Object.keys(them).length ? ' · ask for ' + esc(Object.keys(them).join(', ')) : '') + ' · ' + g.ts.length + ' IST</div>';
    var cs = contactsOf(g.store);
    if (cs.length) h += '<div class="chips">' + cs.slice(0, 4).map(function (c) { return '<a class="chip" href="' + esc(tel(c.phone)) + '">📞 ' + esc(c.name || 'Store') + '</a>'; }).join('') + '</div>';
    if (g.booked) {
      h += (g.booked.link ? '<a class="cta alt" href="' + esc(g.booked.link) + '" target="_blank" rel="noopener">Track Porter</a>' : '') +
        '<div class="row"><button class="lk" data-a="book" data-s="' + esc(k) + '">Book again</button>' + (g.booked.link ? '' : '<button class="lk" data-a="addlink" data-s="' + esc(k) + '">+ Add tracking link</button>') + '</div>';
      if (BOOK[k]) h += linkBox(k);
    } else if (BOOK[k]) {
      h += linkBox(k);
    } else {
      h += '<button class="cta" data-a="book" data-s="' + esc(k) + '">🛵 Book Porter</button>' +
        '<div class="row"><button class="lk" data-a="notrip" data-s="' + esc(k) + '">No trip needed (they collected / handed over)</button></div>';
    }
    return h + '</div>';
  }
  function linkBox(k) {
    return '<input data-s="' + esc(k) + '" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="Paste Porter tracking link (optional)" value="' + esc(LINK[k] || '') + '">' +
      '<button class="cta" data-a="save" data-s="' + esc(k) + '">' + (SAVING[k] ? 'Saving…' : 'Save · booked') + '</button>' +
      '<div class="row"><button class="lk ink" data-a="reopen" data-s="' + esc(k) + '">Open Porter again</button><button class="lk" data-a="nobook" data-s="' + esc(k) + '">Not booked</button></div>';
  }

  // ---------- taps
  function find(k) { var gs = groups(); for (var i = 0; i < gs.length; i++) if (norm(gs[i].store) === k) return gs[i]; return null; }
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), k = b.getAttribute('data-s'), g = k != null ? find(k) : null;
    if (a === 'refresh') { load(); return draw(); }
    if (a === 'sc') { SCOPEN = true; return draw(); }
    if (a === 'scx') { SCOPEN = false; return draw(); }
    if (a === 'sctest') { try { window.location.href = 'shortcuts://run-shortcut?name=Porter'; } catch (e2) {} return; }
    if (a === 'scok') { lsw(SC_KEY, '1'); SCOPEN = false; toast('✓ Book now opens the Porter app directly'); return draw(); }
    if (a === 'screset') { lsw(SC_KEY, null); return draw(); }
    if (!g) return;
    if (a === 'book') { BOOK[k] = true; draw(); return porter(g); }
    if (a === 'reopen') return porter(g);
    if (a === 'addlink') { BOOK[k] = true; return draw(); }
    if (a === 'nobook') { BOOK[k] = false; return draw(); }
    if (a === 'save') return save(g, k);
    if (a === 'notrip') { LINK[k] = ''; return save(g, k, true); }
  }
  function tripNote(g) {
    var ours = T.set.store || 'CK Sarath City', drop = [], pick = [], them = {};
    g.ts.forEach(function (x) {
      x.mv.drop.forEach(function (d) { if (d.state !== 'booked') drop.push(d.txt); });
      x.mv.pick.forEach(function (p) { pick.push(p.txt); });
      if (themOf(x.t)) them[themOf(x.t)] = 1;
    });
    var c = contactsOf(g.store).filter(function (x) { return them[x.name]; })[0] || contactsOf(g.store)[0];
    return 'CK IST · ' + ours + ' ⇄ ' + g.store + '\n' +
      (drop.length ? 'Drop: ' + drop.length + ' pc' + (drop.length > 1 ? 's' : '') + '\n' : '') +
      (pick.length ? 'Pick up & bring back: ' + pick.length + ' pc' + (pick.length > 1 ? 's' : '') + '\n' : '') +
      'Ask for ' + (Object.keys(them).join(' / ') || 'the store manager') + (c ? ' ' + String(c.phone).replace(/\D/g, '').slice(-10) : '') + '\n' +
      'Garments for exchange — handle with care. ' + g.ts.map(function (x) { return x.t.id; }).join(', ');
  }
  // ---------- open the Porter APP (not the website)
  //  Android: app link straight into the Porter app (Play Store if not installed)
  //  iPhone : the one-time Shortcut "Porter" opens the app directly; until it is set up, Porter's App Store page (tap Open)
  var UA = navigator.userAgent || '';
  var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), ANDROID = /Android/i.test(UA);
  var SC_KEY = 'ck_porter_sc', AND_PKG = 'com.theporter.android.customerapp', IOS_ID = '1109398410';
  function lsw(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function openPorter() {
    var url = PORTER_URL;
    if (ANDROID) url = 'intent://porter.in/#Intent;scheme=https;package=' + AND_PKG + ';S.browser_fallback_url=' + encodeURIComponent('https://play.google.com/store/apps/details?id=' + AND_PKG) + ';end';
    else if (IOS) url = ls(SC_KEY) === '1' ? 'shortcuts://run-shortcut?name=Porter' : 'itms-apps://apps.apple.com/app/id' + IOS_ID;
    try { window.location.href = url; } catch (e) {}
  }
  window.__openPorter = openPorter;
  var SCOPEN = false;
  function scTip() {
    if (!IOS) return '';
    if (ls(SC_KEY) === '1') return '';
    if (!SCOPEN) return '<div class="note" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Book opens the App Store first. Make it <b>open the Porter app directly</b>, one time per phone.</span><button class="lk ink" data-a="sc" style="flex:none">Set up</button></div>';
    return '<div class="gl card"><div class="k" style="margin-top:0">One-time setup · this iPhone</div>' +
      '<div class="ln"><i>1</i><div>Open the <b>Shortcuts</b> app → tap <b>+</b></div></div>' +
      '<div class="ln"><i>2</i><div><b>Add Action</b> → search <b>Open App</b> → tap it → choose <b>Porter</b></div></div>' +
      '<div class="ln"><i>3</i><div>Tap the name at the top → rename it exactly <b>Porter</b> → Done</div></div>' +
      '<div class="ln"><i>4</i><div>Come back here → <b>Test</b>. If Porter opens, tap <b>It works</b></div></div>' +
      '<div style="display:flex;gap:8px"><button class="cta alt" data-a="sctest" style="flex:1">Test</button><button class="cta" data-a="scok" style="flex:1">It works</button></div>' +
      '<div class="row"><button class="lk" data-a="scx">Later</button></div></div>';
  }
  function porter(g) {
    var text = tripNote(g), go = function () { openPorter(); };
    var done = function () { toast('✓ Trip note copied — paste it in Porter'); setTimeout(go, 500); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, function () { fallback(); done(); }); return; } } catch (e) {}
    fallback(); done();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); }
  }
  function save(g, k, noTrip) {
    if (SAVING[k]) return;
    var by = me(); if (!by) return toast('Open IST once and tap your name first');
    var link = String(LINK[k] || '').trim().match(/https?:\/\/[^\s·]+/); link = link ? link[0].slice(0, 150) : '';
    if (String(LINK[k] || '').trim() && !link) return toast('That is not a link — paste the Porter tracking link, or leave it empty');
    var p = pin(), ms = Date.now(), note = 'Porter booked ' + ms + ' by ' + by + (noTrip ? ' (no trip)' : link ? ' ' + link : '');
    var ids = g.ts.map(function (x) { return x.t; });
    ids.forEach(function (t) { t.note = (t.note ? t.note + ' · ' : '') + note; });      // shows at once
    SAVING[k] = true; BOOK[k] = false; LINK[k] = ''; draw();
    var fails = 0;
    ids.reduce(function (pr, t) {
      return pr.then(function () { return call('istInfo', [p, { id: t.id, note: note, by: by }]).then(function (r) { if (!r || !r.ok) fails++; }, function () { fails++; }); });
    }, Promise.resolve()).then(function () {
      SAVING[k] = false;
      toast(fails ? '⚠ ' + fails + ' not saved — check signal and try again' : (noTrip ? '✓ Marked · no trip · ' : '✓ Booked · ') + g.store);
      load();
    });
  }
  function toast(text) {
    var el = $('tripToast');
    if (!el) { el = document.createElement('div'); el.id = 'tripToast'; el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));width:min(92%,440px);box-sizing:border-box;z-index:30;padding:13px 18px;border-radius:999px;font-size:13px;background:rgba(22,21,20,.92);color:#fff;text-align:center;pointer-events:none;transition:opacity .2s'; document.body.appendChild(el); }
    el.textContent = text; el.style.opacity = '1'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.opacity = '0'; }, 3500);
  }
  window.__trips = { load: load, groups: groups, booking: booking };   // for testing
})();
