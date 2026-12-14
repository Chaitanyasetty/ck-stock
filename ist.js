/*
 * CK Stock Check · IST tab (inter-store transfers)   · ist.js · v1.4 · 13 Dec 2026
 * Added to the app by index.html as it opens. Talks to Ist.gs (v1.1) through the live-scan door (Api.gs).
 * One ticket = one piece OUT + one piece IN + HSR no. + HIV no. It closes only when all four are there.
 * The store search, Health and Transfers tabs are not touched.
 *
 * v1.1 · TAB BAR FIX: the bottom tab bar hides while the keyboard is open (body.typing). The box in use is
 *   let go of before every redraw, and any tap / scroll / return to the app brings the tab bar back.
 *   Plus a "‹ Search" link at the top of IST as a way out.
 * v1.2 · "WHICH TICKET?" only when there is an open ticket with that store to attach to.
 *   PRICE CHECK: Out and In should be the same MRP — compared before saving; different → red warning and
 *   "Save anyway" (second tap). Tickets show both MRPs and a red PRICE ≠ tag when they differ.
 * v1.4 · liquid-glass look; store and your name are one pill each (list + "Type another store…");
 *   Edit link to correct style / size / MRP; bill numbers shown as SR / IV; the other store's staff name
 *   (received by / sent by) is required and saved — needs Ist.gs v1.2.
 * v1.3 · full check before going live
 *   · FIX: "Save bill numbers" always failed with "Choose your name." (the door passes at most 4 values;
 *     the bill call had 5). Now sent as one object — needs Ist.gs v1.1.
 *   · A piece NOT in our stock list (the usual case for a size coming IN) is looked up in Pan-India:
 *     style, size and description fill in by themselves; MRP comes from our list when we carry the style.
 *   · "Several items end in these digits" now shows the list to tap (before it said "not in our stock list").
 *   · Size and style are required. When an open ticket with that store is waiting for this piece, you must
 *     pick it or "New ticket instead" — no more half-tickets that never close by mistake.
 *   · Double scan guard: the same piece logged the same way in the last 30 min asks before saving again.
 *   · Bill numbers: labelled HSR = IN piece, HIV = OUT piece; the same number on another ticket asks first;
 *     what you typed is kept if saving fails or the list refreshes.
 *   · After a failed save the list is refreshed, so a save that did reach the sheet is never made twice.
 *   · Out today / In today no longer count cancelled tickets.
 */
(function () {
  if (window.__istLoaded) return; window.__istLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var ME_KEY = 'ck_ist_me', OLD_DAYS = 2;
  var S = { t: [], staff: [], stores: [], at: 0, loading: false, err: '' };
  var D = null;            // the piece being logged: { dir, code, style, size, mrp, desc, store, id, type, by, … }
  var WAIT = false;        // waiting for a camera read for IST
  var OPEN_ID = '';        // ticket opened for billing
  var BV = {};             // bill numbers typed, per ticket: { hsr, hiv, msg, force }
  var VIEW = false;
  var FLASH = null;        // last save result shown at the top: { text, bad }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) { return ''; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }
  function day(ms) { var d = new Date(ms); return d.getDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()]; }
  function hm(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function ageDays(t) { var a = Math.min.apply(null, [t.out && t.out.at, t.inn && t.inn.at, t.openedMs].filter(Boolean)); return Math.floor((Date.now() - a) / 864e5); }
  function sameDay(ms) { if (!ms) return false; var a = new Date(ms), b = new Date(); return a.toDateString() === b.toDateString(); }
  function missing(t) { var m = []; if (!t.out) m.push('Out piece'); if (!t.inn) m.push('In piece'); if (!t.hsr) m.push('HSR'); if (!t.hiv) m.push('HIV'); return m; }
  function find(id) { for (var i = 0; i < S.t.length; i++) if (S.t[i].id === id) return S.t[i]; return null; }
  function idx() { try { return window.__ck && window.__ck.idx ? window.__ck.idx() : null; } catch (e) { return null; } }

  // ---------- price helpers
  function rs(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : 0; }
  function inr(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function gap(t) { var a = t.out && rs(t.out.mrp), b = t.inn && rs(t.inn.mrp); return a && b && a !== b ? { out: a, inn: b } : null; }
  function priceCheck() {                                // the piece being logged vs the piece already on the chosen ticket
    if (!D || !D.id) return null;
    var t = find(D.id), o = t ? (t.out || t.inn) : null; if (!o) return null;
    var mine = rs(D.mrp), theirs = rs(o.mrp), side = D.dir === 'OUT' ? 'IN' : 'OUT';
    if (mine && theirs) return mine === theirs ? { ok: true, side: side, theirs: theirs } : { ok: false, side: side, mine: mine, theirs: theirs };
    return { unknown: true, side: side, mine: mine, theirs: theirs };
  }
  function styleMrp(style) { var I = idx(), s = I && style ? I.styles[String(style).toUpperCase()] : null; return s && s.mrp ? rs(s.mrp) : 0; }

  // ---------- keep the bottom tab bar reachable (v1.1)
  function typingBox() { var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'cam'); }
  function barBack() { if (!typingBox()) document.body.classList.remove('typing'); }
  function letGo() { var a = document.activeElement, el = $('vIst'); if (a && el && el.contains(a) && a.blur) a.blur(); }
  document.addEventListener('focusout', function () { setTimeout(barBack, 350); }, true);
  document.addEventListener('touchstart', barBack, { passive: true, capture: true });
  window.addEventListener('scroll', barBack, { passive: true });
  window.addEventListener('pageshow', barBack);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(barBack, 300); });
  setInterval(function () { if (VIEW) barBack(); }, 1500);

  // ---------- styles (the app's own look and colours)
  var css = document.createElement('style');
  css.textContent =
    // v1.4 · liquid glass: frosted cards over the app's ivory paper, pill controls, floating tab bar
    '#vIst{--gl:rgba(255,255,255,.58);--gl2:rgba(255,255,255,.78);--edge:rgba(255,255,255,.95);--hair:rgba(22,21,20,.08)}' +
    '#vIst .glass{background:var(--gl);-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border-radius:24px;box-shadow:inset 0 1px 0 var(--edge),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.07)}' +
    '#vIst .back{display:inline-block;background:none;border:0;padding:0 0 8px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer}' +
    '#vIst .hd{display:flex;justify-content:space-between;align-items:flex-end;margin:0 4px 14px}' +
    '#vIst .hd b{font-size:28px;font-weight:600;letter-spacing:-.03em;line-height:1}' +
    '#vIst .hd span{font-size:12.5px;color:var(--muted)}' +
    '#vIst .stats{display:flex;gap:4px;padding:6px;margin-bottom:12px}' +
    '#vIst .stats div{flex:1;text-align:center;padding:9px 0;border-radius:18px}' +
    '#vIst .stats div.red{background:var(--bad-bg)} #vIst .stats div.red b{color:var(--bad)}' +
    '#vIst .stats b{display:block;font-size:22px;font-weight:600;letter-spacing:-.02em}' +
    '#vIst .stats small{font-size:10.5px;color:var(--muted)}' +
    '#vIst .seg2{display:flex;padding:4px;border-radius:999px;margin-bottom:12px}' +
    '#vIst .seg2 button{flex:1;border:0;background:none;font:inherit;font-size:14px;font-weight:600;padding:13px 0;border-radius:999px;color:var(--ink);cursor:pointer}' +
    '#vIst .seg2 button.on{background:var(--ink);color:#fff}' +
    '#vIst .card{padding:18px;margin-bottom:6px}' +
    '#vIst .kick{font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--muted);text-transform:uppercase}' +
    '#vIst .it{font-size:21px;font-weight:600;letter-spacing:-.01em;margin-top:6px}' +
    '#vIst .meta{font-size:13px;color:var(--muted);margin-top:2px;line-height:1.45}' +
    '#vIst .edit{border:0;background:none;color:var(--ink);font:inherit;font-size:13px;font-weight:500;text-decoration:underline;text-underline-offset:3px;padding:0 0 0 6px;cursor:pointer}' +
    '#vIst .row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 2px;border-top:.5px solid var(--hair)}' +
    '#vIst .row.first{border-top:0;margin-top:6px}' +
    '#vIst .row>label{font-size:13px;color:var(--muted);flex:none}' +
    '#vIst .pick{position:relative;display:inline-flex;align-items:center;gap:6px;max-width:68%;font-size:15px;font-weight:500;color:var(--ink);background:var(--gl2);border-radius:999px;padding:9px 14px 9px 16px;box-shadow:inset 0 1px 0 var(--edge),inset 0 0 0 .5px var(--hair)}' +
    '#vIst .pick span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#vIst .pick.empty span{color:var(--muted);font-weight:400}' +
    '#vIst .pick select{position:absolute;inset:0;width:100%;opacity:0;font-size:16px;cursor:pointer}' +
    '#vIst .pick:after{content:"";flex:none;width:7px;height:7px;border-right:1.6px solid var(--muted);border-bottom:1.6px solid var(--muted);transform:rotate(45deg) translateY(-2px);margin-left:4px}' +
    '#vIst input.f{width:100%;box-sizing:border-box;height:46px;border:0;border-radius:16px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);padding:0 14px;font:inherit;font-size:16px;margin-top:8px;color:var(--ink)}' +
    '#vIst input.f:focus{outline:0;box-shadow:inset 0 0 0 1.5px var(--ink)}' +
    '#vIst .q{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:10px 0 8px}' +
    '#vIst .att{display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;text-align:left;border:0;border-radius:16px;padding:12px 14px;margin-top:6px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);font:inherit;font-size:14px;color:var(--ink);cursor:pointer}' +
    '#vIst .att.on{box-shadow:inset 0 0 0 2px var(--ink);font-weight:600}' +
    '#vIst .att .pr{flex:none;color:var(--muted);font-weight:500;font-size:13px}' +
    '#vIst .att .pr.bad{color:var(--bad)}' +
    '#vIst .newt{font-size:13px;color:var(--muted)}' +
    '#vIst .tog{display:flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.05)}' +
    '#vIst .tog button{border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:7px 14px;border-radius:999px;color:var(--muted);cursor:pointer}' +
    '#vIst .tog button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#vIst .pchk{margin-top:12px;padding:11px 14px;border-radius:16px;font-size:13px;line-height:1.45}' +
    '#vIst .pchk.ok{background:var(--ok-bg);color:var(--ok)}' +
    '#vIst .pchk.bad{background:var(--bad-bg);color:var(--bad);font-weight:500}' +
    '#vIst .pchk.amb{background:var(--pot-bg);color:var(--pot)}' +
    '#vIst .cta{display:block;width:100%;height:54px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:15px;font-weight:600;margin-top:16px;cursor:pointer}' +
    '#vIst .cta.warn{background:var(--bad)} #vIst .cta:active{transform:scale(.98)}' +
    '#vIst .ghost{display:block;width:100%;border:0;background:none;color:var(--muted);font:inherit;font-size:14px;font-weight:500;padding:12px 0 2px;cursor:pointer}' +
    '#vIst .err{margin-top:10px;padding:11px 14px;border-radius:16px;font-size:13px;background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .okm{margin:0 0 12px;padding:11px 14px;border-radius:16px;font-size:13px;background:var(--ok-bg);color:var(--ok)}' +
    '#vIst .okm.bad{background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .manual{display:flex;gap:8px}#vIst .manual input{flex:1}' +
    '#vIst .manual button{flex:none;height:46px;margin-top:8px;border:0;border-radius:16px;padding:0 18px;background:var(--ink);color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
    '#vIst .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '#vIst .lab{font-size:11px;color:var(--muted);margin:2px 0 -4px 4px}' +
    '#vIst .sh{display:flex;justify-content:space-between;align-items:baseline;margin:24px 6px 10px}' +
    '#vIst .sh b{font-size:17px;font-weight:600;letter-spacing:-.01em} #vIst .sh span{font-size:12px;color:var(--muted)}' +
    '#vIst .grp{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:14px 8px 8px}' +
    '#vIst .tk{padding:14px 16px;margin-bottom:8px}' +
    '#vIst .tk .h{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}' +
    '#vIst .tk .h b{font-size:15px;font-weight:600}' +
    '#vIst .tk.old .h b{color:var(--bad)}' +
    '#vIst .ln{font-size:13px;line-height:1.6;margin-top:6px}' +
    '#vIst .ln span{color:var(--muted)} #vIst .miss{color:var(--bad);font-weight:500}' +
    '#vIst .tag2{font-size:10.5px;font-weight:600;letter-spacing:.06em;border-radius:999px;padding:4px 9px;white-space:nowrap;background:var(--pot-bg);color:var(--pot)}' +
    '#vIst .tag2.red{background:var(--bad-bg);color:var(--bad)} #vIst .tag2.ok{background:var(--ok-bg);color:var(--ok)} #vIst .tag2.grey{background:rgba(22,21,20,.05);color:var(--muted)}' +
    '#vIst .bill{margin-top:12px;padding-top:12px;border-top:.5px solid var(--hair)}' +
    '#vIst .links{text-align:center;padding-top:10px}' +
    '#vIst .lnk{background:none;border:0;padding:6px 8px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer}' +
    '#vIst .lnk.red{color:var(--bad)} #vIst .lnk.ink{color:var(--ink);text-decoration:underline;text-underline-offset:3px}' +
    '#vIst details.dtl{margin-top:18px}' +
    // the app's bottom tab bar becomes a floating glass pill (all tabs)
    '.seg{left:50%!important;right:auto!important;transform:translateX(-50%);width:min(92%,440px);bottom:calc(12px + env(safe-area-inset-bottom))!important;padding:6px!important;border-radius:999px;background:rgba(255,255,255,.6)!important;-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.10)}' +
    '.seg button{border-radius:999px!important;padding:8px 4px 6px!important}' +
    '.seg button.on{background:rgba(255,255,255,.85)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.95)!important}';
  document.head.appendChild(css);

  // ---------- tab + section (added to the app's bottom bar)
  function mount() {
    var seg = $('seg'), app = $('app');
    if (!seg || !app || $('vIst')) return !!$('vIst');
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-v', 'vIst');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="13" rx="2"/><path d="M8 6V4.5M16 6V4.5M8 11h8M8 15h5"/></svg>IST';
    seg.querySelector('div').appendChild(b);
    var sec = document.createElement('section'); sec.id = 'vIst'; sec.className = 'hide';
    var last = $('vTransfers') || $('vStyle'); last.parentNode.insertBefore(sec, last.nextSibling);
    // the app's own tab code hides its three views and marks this button; this shows / hides ours
    seg.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      VIEW = t.getAttribute('data-v') === 'vIst';
      sec.classList.toggle('hide', !VIEW);
      if (!VIEW) { WAIT = false; return; }              // a camera read on another tab is never taken by IST
      ['vStyle', 'vHealth', 'vTransfers'].forEach(function (id) { var x = $(id); if (x) x.classList.add('hide'); });
      Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === t); });
      draw(); load();
    });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', onInput);
    sec.addEventListener('change', onChange);
    return true;
  }
  var tries = 0; (function wait() { if (!mount() && tries++ < 100) setTimeout(wait, 150); })();

  // ---------- data
  function load(quiet) {
    var p = pin(); if (!p) { S.err = 'Open Stock Check with the store PIN first.'; draw(); return; }
    if (S.loading) return; S.loading = true; if (!quiet) draw();
    call('istList', [p]).then(function (r) {
      S.loading = false;
      if (!r || !r.ok) { S.err = (r && (r.message || r.error)) || 'No answer'; if (/unknown call/i.test(S.err)) S.err = 'The IST backend is not switched on yet (Ist.gs + new deployment version).'; draw(); return; }
      S.err = ''; S.t = r.tickets || []; S.staff = r.staff || []; S.stores = r.stores || []; S.at = Date.now(); draw();
    }, function (e) {
      S.loading = false; S.err = /unknown call/i.test(String(e && e.message)) ? 'The IST backend is not switched on yet (Ist.gs + new deployment version).' : 'Could not reach the sheet: ' + (e && e.message || e); draw();
    });
  }
  setInterval(function () { if (VIEW && !document.hidden && !D && !typingBox() && Date.now() - S.at > 60000) load(true); }, 30000);

  // ---------- scanning: the app's own camera; its read comes here while WAIT is on
  window.__istTake = function (code) {
    if (!WAIT || !VIEW) return false;
    WAIT = false; take(code); return true;
  };
  function openCam() { var l = document.querySelector('label[for=cam]'); if (l) { WAIT = true; l.click(); } else WAIT = false; }
  function scan(dir) { D = { dir: dir, by: ls(ME_KEY), id: null }; draw(); openCam(); draw(); }
  function want() { return D && D.dir === 'OUT' ? 'out' : 'inn'; }
  function cands() { var w = want(); return D && D.store ? S.t.filter(function (t) { return t.status === 'OPEN' && t.store === D.store && !t[w]; }) : []; }
  function take(code) {
    code = String(code || '').trim(); if (!code) return;
    if (!D) D = { dir: 'OUT', by: ls(ME_KEY), id: null };
    if (D.id === undefined) D.id = null;
    D.code = code; D.style = ''; D.size = ''; D.mrp = ''; D.desc = ''; D.found = false; D.pan = false; D.amb = null; D.looking = false;
    D.sure = false; D.force = false; D.msg = '';
    var r = null;
    try { r = window.__ck && window.__ck.lookup ? window.__ck.lookup(code) : null; } catch (e) {}
    if (r && r.state === 'FOUND' && r.item) {
      D.found = true; D.style = r.item.style || ''; D.size = r.scannedSize || ''; D.mrp = rs(r.item.mrp) || ''; D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · '); D.code = r.barcode || code;
    } else if (r && r.state === 'AMBIG' && r.matches && r.matches.length) {
      D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size }; });
    } else if (/^\d{6,}$/.test(code)) {
      panLook(code);                                    // not in our list: ask Pan-India what it is
    }
    // a ticket of the same style waiting for this direction: offer it first
    if (!D.id && D.style) {
      var w = want(), same = S.t.filter(function (t) { var o = t.out || t.inn; return t.status === 'OPEN' && !t[w] && o && o.style === D.style && (!D.store || t.store === D.store); });
      if (same.length === 1) { D.id = same[0].id; D.store = same[0].store; }
    }
    if ($('vIst')) { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); }
    draw();
  }
  function panLook(code) {
    var p = pin(); if (!p) return;
    D.looking = true;
    var my = D;
    call('panFind', [p, code]).then(function (r) {
      if (D !== my || D.code !== code) return;          // moved on
      D.looking = false;
      if (r && r.ok && r.item) {
        D.style = String(r.item.style || '').toUpperCase(); D.size = String(r.scannedSize || '').toUpperCase(); D.pan = true;
        D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · ');
        if (!rs(D.mrp)) D.mrp = styleMrp(D.style) || '';
        if (!D.id && D.style) {
          var w = want(), same = S.t.filter(function (t) { var o = t.out || t.inn; return t.status === 'OPEN' && !t[w] && o && o.style === D.style && (!D.store || t.store === D.store); });
          if (same.length === 1) { D.id = same[0].id; D.store = same[0].store; }
        }
      } else if (r && r.ok && r.matches && r.matches.length > 1) {
        D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size, pan: true }; });
      }
      draw();
    }, function () { if (D === my) { D.looking = false; draw(); } });
  }

  // ---------- drawing
  function draw() {
    var el = $('vIst'); if (!el) return;
    letGo();                                            // never redraw under an open keyboard
    var h = '<button class="back" type="button" data-a="home">‹ Search</button>';
    h += '<div class="hd"><b>IST</b><span>' + (S.loading ? '<span class="spin"></span>' : S.at ? 'Inter-store · updated ' + hm(S.at) : 'Inter-store') + '</span></div>';
    if (S.err) h += '<div class="err" style="margin:0 0 12px">' + esc(S.err) + '</div>';
    var live = S.t.filter(function (t) { return t.status !== 'CANCELLED'; });
    var open = S.t.filter(function (t) { return t.status === 'OPEN'; });
    var old = open.filter(function (t) { return ageDays(t) >= OLD_DAYS; });
    var outT = live.filter(function (t) { return t.out && sameDay(t.out.at); }).length, inT = live.filter(function (t) { return t.inn && sameDay(t.inn.at); }).length;
    h += '<div class="glass stats"><div><b>' + outT + '</b><small>Out today</small></div><div><b>' + inT + '</b><small>In today</small></div><div class="' + (old.length ? 'red' : '') + '"><b>' + open.length + '</b><small>Open' + (old.length ? ' · ' + old.length + ' late' : '') + '</small></div></div>';
    h += '<div class="glass seg2"><button type="button" class="' + (D && D.dir === 'OUT' ? 'on' : '') + '" data-a="scan" data-dir="OUT">↑ Scan out</button><button type="button" class="' + (D && D.dir === 'IN' ? 'on' : '') + '" data-a="scan" data-dir="IN">↓ Scan in</button></div>';
    if (FLASH) h += '<div class="okm' + (FLASH.bad ? ' bad' : '') + '">' + esc(FLASH.text) + '</div>';
    if (D) h += draft();
    else if (!open.length) h += '<div class="note" style="margin:0 6px">OUT = a piece leaving our store. IN = a piece arriving. Scan before handing over / after receiving.</div>';
    if (open.length) {
      h += '<div class="sh"><b>Open</b><span>Tap to add SR / IV</span></div>';
      var by = {}; open.forEach(function (t) { (by[t.store] = by[t.store] || []).push(t); });
      Object.keys(by).sort().forEach(function (st) {
        h += '<div class="grp">' + esc(st) + ' · ' + by[st].length + '</div>';
        by[st].sort(function (a, b) { return ageDays(b) - ageDays(a); }).forEach(function (t) { h += tk(t); });
      });
    } else if (S.at && !S.err) h += '<div class="empty">No open tickets — all transfers are closed. ✓</div>';
    var closed = S.t.filter(function (t) { return t.status !== 'OPEN'; }).sort(function (a, b) { return b.closedMs - a.closedMs; });
    if (closed.length) h += '<details class="dtl"><summary>Closed · last 7 days <span>' + closed.length + '</span></summary>' + closed.map(tk).join('') + '</details>';
    h += '<div class="foot">A ticket closes only with: Out scan · In scan · SR no. · IV no. Out and In should be the same MRP. Full log: Google Sheet → tab “IST Log”.</div>';
    el.innerHTML = h;
    setTimeout(barBack, 350);
  }
  function piece(p, dir) {
    if (!p) return '';
    return '<b>' + esc(p.style || p.barcode) + '</b> · ' + esc(p.size || '?') + (rs(p.mrp) ? ' · ' + inr(rs(p.mrp)) : '') +
      ' <span>· ' + esc(p.by) + ' ' + day(p.at) + ' ' + hm(p.at) + (p.who ? (dir === 'OUT' ? ' → ' : ' ← ') + esc(p.who) : '') + '</span>';
  }
  function tk(t) {
    var openT = t.status === 'OPEN', a = ageDays(t), miss = missing(t), g = gap(t);
    var tag = t.status === 'CLOSED' ? '<span class="tag2 ok">CLOSED</span>' : t.status === 'CANCELLED' ? '<span class="tag2 grey">CANCELLED</span>' : a >= OLD_DAYS ? '<span class="tag2 red">' + a + ' DAYS</span>' : '<span class="tag2">OPEN</span>';
    if (g && t.status !== 'CANCELLED') tag = '<span class="tag2 red">PRICE ≠</span> ' + tag;
    var h = '<div class="glass tk' + (openT && a >= OLD_DAYS ? ' old' : '') + '"><div class="h" data-a="tk" data-id="' + esc(t.id) + '"><b>' + esc(t.id) + (openT ? ' · ' + esc(t.type) : ' · ' + esc(t.store)) + '</b><span>' + tag + '</span></div>';
    h += '<div class="ln">↑ Out &nbsp;' + (t.out ? piece(t.out, 'OUT') : '<span class="miss">waiting</span>') + '<br>↓ In &nbsp;&nbsp;&nbsp;' + (t.inn ? piece(t.inn, 'IN') : '<span class="miss">waiting</span>') +
      '<br>SR ' + (t.hsr ? esc(t.hsr) : '<span class="miss">—</span>') + ' &nbsp;·&nbsp; IV ' + (t.hiv ? esc(t.hiv) : '<span class="miss">—</span>') + '</div>';
    if (g) h += '<div class="ln miss">⚠ Price differs: Out ' + inr(g.out) + ' · In ' + inr(g.inn) + ' (' + inr(Math.abs(g.out - g.inn)) + ' gap) — check with ' + esc(t.store) + ' before billing.</div>';
    if (openT && OPEN_ID === t.id) {
      var bv = BV[t.id] || {};
      h += '<div class="bill"><div class="two"><div class="lab">SR · IN piece</div><div class="lab">IV · OUT piece</div></div>' +
        '<div class="two"><input class="f" id="ist-hsr" inputmode="numeric" placeholder="e.g. 306" value="' + esc(bv.hsr != null ? bv.hsr : t.hsr) + '"><input class="f" id="ist-hiv" inputmode="numeric" placeholder="e.g. 4626" value="' + esc(bv.hiv != null ? bv.hiv : t.hiv) + '"></div>' +
        '<div class="meta" style="margin:8px 4px 0">Digits only — the full K07HSR / K07HIV number is saved.</div>' +
        '<div class="row first">' + me() + '</div>' +
        '<button class="cta' + (bv.force ? ' warn' : '') + '" data-a="bill" data-id="' + esc(t.id) + '">' + (bv.force ? 'Save anyway' : 'Save bill numbers') + '</button>' +
        (bv.msg ? '<div class="err">' + esc(bv.msg) + '</div>' : '') +
        '<div class="links">' + (!t.out || !t.inn ? '<button class="lnk ink" data-a="addp" data-id="' + esc(t.id) + '" data-dir="' + (t.out ? 'IN' : 'OUT') + '">Scan the ' + (t.out ? 'IN' : 'OUT') + ' piece</button>' : '') +
        '<button class="lnk" data-a="wa" data-id="' + esc(t.id) + '">WhatsApp reminder</button>' +
        '<button class="lnk red" data-a="cancel" data-id="' + esc(t.id) + '">Cancel ticket</button></div></div>';
    } else if (openT) h += '<div class="ln miss">Missing: ' + miss.join(' · ').replace('HSR', 'SR').replace('HIV', 'IV') + '</div>';
    return h + '</div>';
  }
  function me() {                                        // "Saving as" — one pill with the staff list
    var cur = (D && D.by) || ls(ME_KEY);
    return '<label>Saving as</label><span class="pick' + (cur ? '' : ' empty') + '"><span>' + esc(cur || 'Your name') + '</span><select data-c="me" aria-label="Your name"><option value=""' + (cur ? '' : ' selected') + ' disabled>Your name</option>' +
      S.staff.map(function (n) { return '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></span>';
  }
  function draft() {
    var h = '<div class="glass card"><div class="kick">' + (D.dir === 'OUT' ? 'Leaving our store' : 'Arriving at our store') + '</div>';
    if (!D.code) {
      h += '<div class="meta" style="margin-top:8px">' + (WAIT ? 'Scanning… if nothing comes, type the barcode:' : 'Scan, or type the barcode:') + '</div>' +
        '<div class="manual"><input class="f" id="ist-code" inputmode="numeric" placeholder="Full barcode or last 5"><button data-a="code">OK</button></div>' +
        '<button class="cta" data-a="rescan">Scan</button><button class="ghost" data-a="x">Cancel</button></div>';
      return h;
    }
    if (D.amb) {
      h += '<div class="meta" style="margin-top:8px">' + D.amb.length + ' items match ' + esc(D.code) + ' — tap the one in your hand:</div>';
      D.amb.forEach(function (m) { h += '<button class="att" data-a="amb" data-v="' + esc(m.barcode) + '">' + esc(m.style) + ' · size ' + esc(m.size) + '<span class="pr">' + esc(m.barcode) + '</span></button>'; });
      h += '<button class="cta" data-a="rescan">Scan again</button><button class="ghost" data-a="x">Cancel</button></div>';
      return h;
    }
    var known = D.found || D.pan, open = D.edit || !known || !D.size || !D.style;
    var sub = D.found ? (D.desc || '') + (rs(D.mrp) ? ' · ' + inr(rs(D.mrp)) : '')
      : D.pan ? (D.desc ? D.desc + ' · ' : '') + 'from Pan-India' + (rs(D.mrp) ? ' · ' + inr(rs(D.mrp)) : '')
      : D.looking ? 'Not in our stock list — checking Pan-India…' : 'Not in our stock list · ' + D.code;
    h += '<div class="it">' + esc(D.style || D.code) + (D.size ? ' · ' + esc(D.size) : '') + '</div><div class="meta">' + (D.looking ? '<span class="spin"></span>' : '') + esc(sub) +
      (open ? '' : '<button class="edit" data-a="edit">Edit</button>') + '</div>';
    if (open) h += '<div class="two"><input class="f" id="ist-style" placeholder="Style code" autocapitalize="characters" value="' + esc(D.style) + '"><input class="f" id="ist-size" placeholder="Size" autocapitalize="characters" value="' + esc(D.size) + '"></div>' +
      '<input class="f" id="ist-mrp" inputmode="numeric" placeholder="MRP on the tag (e.g. 7999)" value="' + esc(rs(D.mrp) || '') + '">';
    // store: one pill with the list, last option = type a store
    h += '<div class="row first"><label>Store</label><span class="pick' + (D.store || D.other ? '' : ' empty') + '"><span>' + esc(D.other ? (D.store || 'Typed store') : (D.store || 'Choose')) + '</span><select data-c="store" aria-label="Store"><option value=""' + (D.store || D.other ? '' : ' selected') + ' disabled>Choose</option>' +
      S.stores.map(function (s) { return '<option' + (s === D.store && !D.other ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
      '<option value="__type"' + (D.other ? ' selected' : '') + '>Type another store…</option></select></span></div>';
    if (D.other) h += '<input class="f" id="ist-store" placeholder="Store name" value="' + esc(D.store || '') + '" style="margin:-4px 0 8px">';
    // the person at the other store
    var names = {}; S.t.forEach(function (t) { if (t.store === D.store) [t.out, t.inn].forEach(function (p) { if (p && p.who) names[p.who] = 1; }); });
    h += '<div class="row"><label>' + (D.dir === 'OUT' ? 'Received by' : 'Sent by') + '</label><span style="flex:1;max-width:62%"><input class="f" id="ist-them" list="ist-names" placeholder="Their staff name" autocapitalize="words" value="' + esc(D.them || '') + '" style="margin:0;height:40px;border-radius:999px;text-align:right"></span></div>' +
      '<datalist id="ist-names">' + Object.keys(names).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    h += '<div class="row">' + me() + '</div>';
    if (D.store || D.other) {
      var cand = D.other ? [] : cands(), mine = rs(D.mrp);
      if (cand.length) {
        h += '<div class="q">Which ticket' + (D.id === null ? ' <span style="color:var(--bad)">· pick one</span>' : '') + '</div>';
        cand.forEach(function (t) {
          var o = t.out || t.inn, p = o ? rs(o.mrp) : 0;
          h += '<button class="att' + (D.id === t.id ? ' on' : '') + '" data-a="att" data-v="' + esc(t.id) + '"><span>' + esc(t.id) + ' · ' + (o ? (t.out ? 'our ' : 'their ') + esc(o.style) + ' ' + esc(o.size) + (t.out ? ' went out ' : ' came in ') + day(o.at) : esc(t.type)) + '</span>' +
            (p ? '<span class="pr' + (mine && mine !== p ? ' bad' : '') + '">' + inr(p) + (mine && mine !== p ? ' ≠' : '') + '</span>' : '') + '</button>';
        });
        h += '<button class="att' + (D.id === '' ? ' on' : '') + '" data-a="att" data-v=""><span>New ticket instead</span></button>';
      } else h += '<div class="row"><span class="newt">New ticket' + (D.other ? '' : ' — nothing open with ' + esc(D.store) + ' is waiting for this') + '</span></div>';
      if (!D.id) {
        var ty = D.type || (D.dir === 'IN' ? 'WE' : 'THEY');
        h += '<div class="row"><label>Who asked</label><span class="tog"><button type="button" class="' + (ty === 'WE' ? 'on' : '') + '" data-a="type" data-v="WE">We</button><button type="button" class="' + (ty === 'THEY' ? 'on' : '') + '" data-a="type" data-v="THEY">They</button></span></div>';
      }
    }
    var pc = priceCheck(), bad = pc && pc.ok === false;
    if (pc) {
      if (pc.ok) h += '<div class="pchk ok">✓ Same price as the ' + pc.side + ' piece · ' + inr(pc.theirs) + '</div>';
      else if (bad) h += '<div class="pchk bad">⚠ Price doesn’t match. This piece ' + inr(pc.mine) + ', the ' + pc.side + ' piece ' + inr(pc.theirs) + ' (' + inr(Math.abs(pc.mine - pc.theirs)) + ' gap). Check it’s the right piece.</div>';
      else h += '<div class="pchk amb">Price not known for ' + (pc.mine ? 'the ' + pc.side + ' piece' : 'this piece') + ' — check the tag' + (pc.theirs ? ' matches ' + inr(pc.theirs) : '') + '.</div>';
    }
    var anyway = (bad && D.sure) || D.force;
    h += '<button class="cta' + (anyway ? ' warn' : '') + '" data-a="save"' + (D.saving ? ' disabled' : '') + '>' + (D.saving ? '<span class="spin"></span>Saving' : anyway ? 'Save anyway' : D.dir === 'OUT' ? 'Save out' : 'Save in') + '</button>' +
      (D.msg ? '<div class="err">' + esc(D.msg) + '</div>' : '') + '<button class="ghost" data-a="x">Cancel</button></div>';
    return h;
  }

  // ---------- typing: kept as you type, so a redraw never loses it
  function onInput(e) {
    var el = e.target, id = el.id, v = el.value;
    if (D) {
      if (id === 'ist-style') D.style = v.trim().toUpperCase();
      else if (id === 'ist-size') D.size = v.trim().toUpperCase();
      else if (id === 'ist-store' && D.other) { D.store = v.trim(); D.id = ''; }
      else if (id === 'ist-mrp') { var n = rs(v); if (n !== rs(D.mrp)) D.sure = false; D.mrp = n || ''; }
      else if (id === 'ist-them') D.them = v.trim();
    }
    if ((id === 'ist-hsr' || id === 'ist-hiv') && OPEN_ID) { var b = BV[OPEN_ID] = BV[OPEN_ID] || {}; b[id === 'ist-hsr' ? 'hsr' : 'hiv'] = v; b.force = false; b.msg = ''; }
  }
  // ---------- the two list pills (store, your name)
  function onChange(e) {
    var c = e.target.getAttribute && e.target.getAttribute('data-c'), v = e.target.value; if (!c) return;
    if (c === 'me') { ls(ME_KEY, v); if (D) D.by = v; draw(); return; }
    if (c === 'store' && D) {
      D.sure = false; D.msg = '';
      if (v === '__type') { D.other = true; D.store = ''; D.id = ''; draw(); setTimeout(function () { var s = $('ist-store'); if (s) s.focus(); }, 30); return; }
      D.store = v; D.other = false; D.id = null;
      var c1 = cands(), same = c1.filter(function (t) { var o = t.out || t.inn; return o && D.style && o.style === D.style; });
      if (!c1.length) D.id = ''; else if (same.length === 1) D.id = same[0].id;
      draw();
    }
  }

  // ---------- taps
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id');
    if (a === 'home') { letGo(); document.body.classList.remove('typing'); var sb = document.querySelector('#seg [data-v=vStyle]'); if (sb) sb.click(); return; }
    if (a === 'scan') { FLASH = null; return scan(b.getAttribute('data-dir')); }
    if (a === 'rescan') { if (D) { D.code = ''; D.amb = null; } draw(); openCam(); draw(); return; }
    if (a === 'code') { var c = $('ist-code'); if (c && c.value.trim()) { WAIT = false; take(c.value.trim()); } return; }
    if (a === 'amb') { WAIT = false; take(v); return; }
    if (a === 'edit') { D.edit = true; draw(); return; }
    if (a === 'x') { D = null; WAIT = false; draw(); return; }
    if (a === 'att') { D.id = v; D.sure = false; D.force = false; D.msg = ''; draw(); return; }
    if (a === 'type') { D.type = v; draw(); return; }
    if (a === 'save') return save();
    if (a === 'tk') { OPEN_ID = OPEN_ID === id ? '' : id; draw(); return; }
    if (a === 'bill') return bill(id, b);
    if (a === 'addp') { var t = find(id); D = { dir: b.getAttribute('data-dir'), by: ls(ME_KEY), store: t && t.store, id: id }; OPEN_ID = ''; FLASH = null; draw(); openCam(); draw(); return; }
    if (a === 'wa') return remind(id);
    if (a === 'cancel') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to cancel ' + id; return; }
      call('istCancel', [pin(), id, ls(ME_KEY)]).then(function (r) { if (r && r.ok) { OPEN_ID = ''; load(true); } else alertMsg(r); }, function (e) { alertMsg({ error: e && e.message }); });
    }
  }
  function alertMsg(r) { S.err = (r && (r.message || r.error)) || 'Could not save — try again.'; draw(); }
  function save() {
    D.msg = '';
    var cand = cands();
    if (!D.store) D.msg = 'Choose the store.';
    else if (!String(D.style || '').trim() && !D.found) D.msg = 'Type the style code.';
    else if (!String(D.size || '').trim()) D.msg = 'Type the size.';
    else if (cand.length && D.id === null) D.msg = 'Pick the ticket this piece belongs to — or “New ticket instead”.';
    else if (!String(D.them || '').trim()) D.msg = D.dir === 'OUT' ? 'Type who is receiving it at ' + D.store + '.' : 'Type who sent it from ' + D.store + '.';
    else if (!D.by) D.msg = 'Choose your name (Saving as).';
    if (D.msg) { draw(); return; }
    var pc = priceCheck();                               // different MRP: first tap only warns
    if (pc && pc.ok === false && !D.sure) { D.sure = true; D.msg = 'Prices don’t match. Tap “Save anyway” only if you’ve checked it’s the right piece.'; draw(); return; }
    D.saving = true; draw();
    var my = D, p = { dir: D.dir, id: D.id || '', store: D.store, type: D.type || (D.dir === 'IN' ? 'WE' : 'THEY'), style: D.style, barcode: D.code, size: D.size, mrp: rs(D.mrp) || '', by: D.by, them: String(D.them || '').trim(), force: !!D.force };
    call('istScan', [pin(), p]).then(function (r) {
      if (D !== my) return;
      if (!r || !r.ok) {
        D.saving = false; D.msg = (r && (r.message || r.error)) || 'Not saved.';
        if (r && r.dup) { D.force = true; D.msg += ' Tap “Save anyway” only if this is a second piece.'; }
        draw(); load(true); return;
      }
      var t = r.ticket; D = null;
      var i = S.t.map(function (x) { return x.id; }).indexOf(t.id); if (i >= 0) S.t[i] = t; else S.t.unshift(t);
      OPEN_ID = t.status === 'OPEN' && t.out && t.inn ? t.id : '';
      var g = gap(t), fl = FLASH = { bad: !!g, text: '✓ Saved · ' + t.id + (t.status === 'CLOSED' ? ' · CLOSED' : ' · still needs: ' + missing(t).join(', ').replace('HSR', 'SR').replace('HIV', 'IV')) + (g ? ' · ⚠ price differs' : '') };
      S.err = ''; draw();
      setTimeout(function () { if (FLASH === fl) { FLASH = null; if (!D && !typingBox()) draw(); } }, 6000);
      load(true);
    }, function (e) {
      if (D !== my) return;
      D.saving = false; D.msg = 'Not saved — ' + (e && e.message || e) + '. Checking the list before you try again…'; draw();
      S.loading = false; load(true);
    });
  }
  function bill(id, btn) {
    var bv = BV[id] = BV[id] || {}, me = ls(ME_KEY);
    var hsr = ($('ist-hsr') || {}).value || '', hiv = ($('ist-hiv') || {}).value || '';
    bv.hsr = hsr; bv.hiv = hiv; bv.msg = '';
    var t = find(id);
    if (!me) { bv.msg = 'Choose your name (Saving as).'; draw(); return; }
    if (!hsr.trim() && !hiv.trim()) { bv.msg = 'Type the SR or IV number.'; draw(); return; }
    if (t && t.hsr && t.hiv && hsr === t.hsr && hiv === t.hiv) { bv.msg = 'Nothing new to save.'; draw(); return; }
    letGo();                                            // close the keyboard before saving
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Saving';
    call('istBill', [pin(), { id: id, hsr: hsr, hiv: hiv, by: me, force: !!bv.force }]).then(function (r) {
      if (!r || !r.ok) {
        bv.msg = (r && (r.message || r.error)) || 'Not saved — try again.';
        if (r && r.clash) { bv.force = true; bv.msg += ' Same bill for two swaps? Tap “Save anyway”. Otherwise check the number.'; }
        draw(); return;
      }
      var t2 = r.ticket, i = S.t.map(function (x) { return x.id; }).indexOf(t2.id); if (i >= 0) S.t[i] = t2;
      delete BV[id];
      if (t2.status === 'CLOSED') OPEN_ID = ''; S.err = ''; draw();
    }, function (e) { bv.msg = 'Not saved — ' + (e && e.message || e); draw(); });
  }
  function remind(id) {
    var t = find(id); if (!t) return;
    var o = t.out, i = t.inn, g = gap(t), msg = 'Hi Team ' + t.store + ', this is CK Sarath City. Following up on our transfer ' + t.id + ':\n';
    if (o) msg += '• We sent ' + o.style + ' size ' + o.size + (rs(o.mrp) ? ' (MRP ' + inr(rs(o.mrp)) + ')' : '') + ' on ' + day(o.at) + '.\n';
    if (i) msg += '• We received ' + i.style + ' size ' + i.size + (rs(i.mrp) ? ' (MRP ' + inr(rs(i.mrp)) + ')' : '') + ' on ' + day(i.at) + '.\n';
    if (g) msg += '• The two MRPs don’t match — please check before we bill.\n';
    msg += !o ? '• Our replacement piece is pending from our side — will send shortly.\n' : !i ? '• Still waiting for the replacement piece from your side. Please send it.\n' : '• Please complete the exchange in the system.\n';
    msg += 'Thanks!';
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
  }
})();
