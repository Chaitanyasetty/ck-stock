/*
 * CK Stock Check · IST tab (inter-store transfers)   · ist.js · v2.2 · 14 Dec 2026
 * Added to the app by index.html as it opens. Talks to Ist.gs v2.0 through the live-scan door (Api.gs).
 * The store search, Health and Transfers tabs are not changed — v2 only ADDS to the search screen:
 *
 *   ASK → CALL → REQUEST → SCAN OUT → SCAN IN → BILL
 *   1. Search a style. Under "Other stores" every store line has an ASK button. Tap it for each size you want
 *      (any styles, one store per request). A bar appears: "Request · Banjara Hills · 2 pcs · Call · Next".
 *   2. CALL the store from the bar (the number is saved the first time it is typed), confirm the piece is there.
 *   3. NEXT → IST tab: who confirmed it, customer (optional), "Billed already" or "Exchange first" → Save request.
 *      The ticket opens with the pieces WAITING.
 *   4. Scan OUT the replacement you send. 5. Scan IN when their pieces arrive — the app finds the waiting piece
 *      by itself. 6. Bill numbers: IV for OUT; SR for IN (or IV when the customer was already billed).
 *   A ticket closes when nothing is waiting and both bill numbers are there.
 *
 * v2.0 · one ticket = many pieces (out and in) · Ask/Call/Request from Other stores · bill mode BILLED / EXCHANGE ·
 *   store phone numbers · customer name/phone + WhatsApp when it arrives · open tickets grouped by store with
 *   style, size and barcode · settings (our store, bill codes) from the sheet, nothing store-specific in this file.
 * v1.x notes (tab bar fix, price check, Pan-India fill-in, double-scan guard, other store's staff) all kept.
 */
(function () {
  if (window.__istLoaded) return; window.__istLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var ME_KEY = 'ck_ist_me', BASK_KEY = 'ck_ist_basket';
  var S = { t: [], staff: [], stores: [], phones: {}, set: { store: 'our store', prefix: 'K07', sr: 'HSR', iv: 'HIV', late: 2, mode: 'BILLED' }, at: 0, loading: false, err: '' };
  var D = null;            // piece being scanned: { dir, code, style, size, mrp, desc, store, id, n, type, by, them … }
  var R = null;            // request being written (fields beside the basket): { them, customer, phone, storePhone, mode, id, msg, saving }
  var BASK = readBask();   // { store, items:[{ style, size, barcode, mrp, desc }] } — kept on the phone
  var WAIT = false, OPEN_ID = '', BV = {}, VIEW = false, FLASH = null, DROP = '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return ''; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }
  function day(ms) { var d = new Date(ms); return d.getDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()]; }
  function hm(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function ageDays(t) { return Math.floor((Date.now() - (t.openedMs || Date.now())) / 864e5); }
  function sameDay(ms) { return !!ms && new Date(ms).toDateString() === new Date().toDateString(); }
  function find(id) { for (var i = 0; i < S.t.length; i++) if (S.t[i].id === id) return S.t[i]; return null; }
  function idx() { try { return window.__ck && window.__ck.idx ? window.__ck.idx() : null; } catch (e) { return null; } }
  function rs(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : 0; }
  function inr(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function tail(b) { b = String(b || ''); return b ? '…' + b.slice(-5) : ''; }
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function phoneOf(store) { var k, n = norm(store); for (k in S.phones) if (norm(k) === n) return S.phones[k]; return ''; }
  function tel(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
  function wa(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return d; }

  // ---------- ticket helpers (v2: a ticket holds many pieces)
  function live(t) { return (t.pieces || []).filter(function (p) { return p.state !== 'CANCELLED'; }); }
  function outs(t) { return live(t).filter(function (p) { return p.dir === 'OUT'; }); }
  function ins(t) { return live(t).filter(function (p) { return p.dir === 'IN'; }); }
  function waiting(t) { return ins(t).filter(function (p) { return p.state === 'WAITING'; }); }
  function inLabel(t) { return (t && t.mode === 'BILLED') ? 'IV' : 'SR'; }
  function missing(t) {
    var m = [], w = waiting(t).length;
    if (!outs(t).length) m.push('Out piece');
    if (!ins(t).filter(function (p) { return p.state === 'DONE'; }).length && !w) m.push('In piece');
    if (w) m.push(w + ' waiting');
    if (!t.outBill) m.push('IV (out)');
    if (!t.inBill) m.push(inLabel(t) + ' (in)');
    return m;
  }
  function totals(t, extra) {
    var o = outs(t).slice(), i = ins(t).slice();
    if (extra) (extra.dir === 'OUT' ? o : i).push(extra);
    var sum = function (a) { return a.reduce(function (s, p) { return s + rs(p.mrp); }, 0); };
    return { no: o.length, ni: i.length, out: sum(o), inn: sum(i), unknown: o.concat(i).some(function (p) { return !rs(p.mrp); }) };
  }
  function gap(t) { var x = totals(t); return x.no && x.ni && !x.unknown && (x.no === x.ni || !waiting(t).length) && x.out !== x.inn ? x : null; }   // only once both sides are complete

  // ---------- basket (what we are asking another store for)
  function readBask() { try { var b = JSON.parse(ls(BASK_KEY) || 'null'); if (b && b.store && b.items && b.items.length) return b; } catch (e) {} return { store: '', items: [] }; }
  function saveBask() { ls(BASK_KEY, BASK.items.length ? JSON.stringify(BASK) : null); bar(); markAsks(); }
  function inBask(store, style, size) { return norm(BASK.store) === norm(store) && BASK.items.some(function (x) { return x.style === style && x.size === size; }); }
  function itemFor(style, size) {
    var I = idx(), it = { style: style, size: size, barcode: '', mrp: '', desc: '' };
    if (I) {
      var s = I.styles[String(style).toUpperCase()];
      if (s) { it.mrp = rs(s.mrp) || ''; it.desc = [s.desc, s.colour].filter(Boolean).join(' · '); }
      for (var i = 0; i < I.skus.length; i++) if (I.skus[i][0] === style && String(I.skus[i][1]) === String(size)) { it.barcode = String(I.skus[i][2]); break; }
    }
    return it;
  }

  // ---------- keep the bottom tab bar reachable
  function typingBox() { var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'cam'); }
  function barBack() { if (!typingBox()) document.body.classList.remove('typing'); }
  function letGo() { var a = document.activeElement, el = $('vIst'); if (a && el && el.contains(a) && a.blur) a.blur(); }
  document.addEventListener('focusout', function () { setTimeout(barBack, 350); }, true);
  document.addEventListener('touchstart', barBack, { passive: true, capture: true });
  window.addEventListener('scroll', barBack, { passive: true });
  window.addEventListener('pageshow', barBack);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(barBack, 300); });
  setInterval(function () { if (VIEW) barBack(); }, 1500);

  // ---------- styles (the app's own colours; v1.4 liquid glass)
  var css = document.createElement('style');
  css.textContent =
    '#vIst{--gl:rgba(255,255,255,.58);--gl2:rgba(255,255,255,.78);--edge:rgba(255,255,255,.95);--hair:rgba(22,21,20,.08)}' +
    '#vIst .glass,#istBar{background:var(--gl,rgba(255,255,255,.58));-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border-radius:24px;box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.07)}' +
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
    '#vIst input.inl{margin:0;height:40px;border-radius:999px;text-align:right}' +
    '#vIst .q{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:10px 0 8px}' +
    '#vIst .att{display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;text-align:left;border:0;border-radius:16px;padding:12px 14px;margin-top:6px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);font:inherit;font-size:14px;color:var(--ink);cursor:pointer}' +
    '#vIst .att.on{box-shadow:inset 0 0 0 2px var(--ink);font-weight:600}' +
    '#vIst .att .pr{flex:none;color:var(--muted);font-weight:500;font-size:13px}' +
    '#vIst .att .pr.bad{color:var(--bad)}' +
    '#vIst .newt{font-size:13px;color:var(--muted)}' +
    '#vIst .tog{display:flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.05)}' +
    '#vIst .tog button{border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:7px 12px;border-radius:999px;color:var(--muted);cursor:pointer;white-space:nowrap}' +
    '#vIst .tog button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#vIst .pchk{margin-top:12px;padding:11px 14px;border-radius:16px;font-size:13px;line-height:1.45}' +
    '#vIst .pchk.ok{background:var(--ok-bg);color:var(--ok)}' +
    '#vIst .pchk.bad{background:var(--bad-bg);color:var(--bad);font-weight:500}' +
    '#vIst .pchk.amb{background:var(--pot-bg);color:var(--pot)}' +
    '#vIst .cta{display:block;width:100%;height:54px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:15px;font-weight:600;margin-top:16px;cursor:pointer;text-align:center;line-height:54px;text-decoration:none}' +
    '#vIst .cta.warn{background:var(--bad)} #vIst .cta:active{transform:scale(.98)}' +
    '#vIst .cta.call{background:var(--ok);margin-top:12px}' +
    '#vIst .ghost{display:block;width:100%;border:0;background:none;color:var(--muted);font:inherit;font-size:14px;font-weight:500;padding:12px 0 2px;cursor:pointer}' +
    '#vIst .err{margin-top:10px;padding:11px 14px;border-radius:16px;font-size:13px;background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .okm{margin:0 0 12px;padding:11px 14px;border-radius:16px;font-size:13px;background:var(--ok-bg);color:var(--ok)}' +
    '#vIst .okm.bad{background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .okm button{display:block;margin-top:8px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:13px;font-weight:600;padding:10px 16px;cursor:pointer}' +
    '#vIst .manual{display:flex;gap:8px}#vIst .manual input{flex:1}' +
    '#vIst .manual button,#vIst .manual a{flex:none;height:46px;margin-top:8px;border:0;border-radius:16px;padding:0 18px;background:var(--ink);color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer;line-height:46px;text-decoration:none}' +
    '#vIst .manual a{background:var(--ok)}' +
    '#vIst .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '#vIst .lab{font-size:11px;color:var(--muted);margin:2px 0 -4px 4px}' +
    '#vIst .sh{display:flex;justify-content:space-between;align-items:baseline;margin:24px 6px 10px}' +
    '#vIst .sh b{font-size:17px;font-weight:600;letter-spacing:-.01em} #vIst .sh span{font-size:12px;color:var(--muted)}' +
    '#vIst .grp{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ink);margin:16px 8px 8px}' +
    '#vIst .grp a{font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;color:var(--ok);text-decoration:none}' +
    '#vIst .tk{padding:14px 16px;margin-bottom:8px}' +
    '#vIst .tk .h{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}' +
    '#vIst .tk .h b{font-size:15px;font-weight:600}' +
    '#vIst .tk.old .h b{color:var(--bad)}' +
    '#vIst .ln{font-size:13px;line-height:1.6;margin-top:6px}' +
    '#vIst .pc{display:flex;gap:6px;align-items:baseline;font-size:13px;line-height:1.5;padding:3px 0}' +
    '#vIst .pc i{font-style:normal;flex:none;width:16px;color:var(--muted)}' +
    '#vIst .pc .x{flex:1;min-width:0} #vIst .pc span{color:var(--muted)}' +
    '#vIst .pc .rm{flex:none;border:0;background:none;color:var(--muted);font:inherit;font-size:15px;padding:0 4px;cursor:pointer}' +
    '#vIst .pc .rm.sure{color:var(--bad);font-size:12px;font-weight:600}' +
    '#vIst .pc.wait .x b{color:var(--pot)}' +
    '#vIst .ln span{color:var(--muted)} #vIst .miss{color:var(--bad);font-weight:500}' +
    '#vIst .tag2{font-size:10.5px;font-weight:600;letter-spacing:.06em;border-radius:999px;padding:4px 9px;white-space:nowrap;background:var(--pot-bg);color:var(--pot)}' +
    '#vIst .tag2.red{background:var(--bad-bg);color:var(--bad)} #vIst .tag2.ok{background:var(--ok-bg);color:var(--ok)} #vIst .tag2.grey{background:rgba(22,21,20,.05);color:var(--muted)}' +
    '#vIst .bill{margin-top:12px;padding-top:12px;border-top:.5px solid var(--hair)}' +
    '#vIst .links{text-align:center;padding-top:10px;display:flex;flex-wrap:wrap;justify-content:center}' +
    '#vIst .lnk{background:none;border:0;padding:6px 8px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;text-decoration:none}' +
    '#vIst .lnk.red{color:var(--bad)} #vIst .lnk.ink{color:var(--ink);text-decoration:underline;text-underline-offset:3px} #vIst .lnk.grn{color:var(--ok);font-weight:600}' +
    '#vIst details.dtl{margin-top:18px}' +
    // Ask buttons on the search screen's "Other stores" lines
    '.ist-ask{flex:none;margin-left:10px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:11px;font-weight:600;letter-spacing:.06em;padding:6px 11px;cursor:pointer;touch-action:manipulation}' +
    '.ist-ask.on{background:var(--ok)} .ist-ask.sw{background:var(--pot)}' +
    // the request bar (above the tab bar, search screen only)
    '#istBar{position:fixed;left:50%;transform:translateX(-50%);width:min(92%,440px);bottom:calc(84px + env(safe-area-inset-bottom));z-index:21;display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-radius:999px;font-size:13px;color:var(--ink);box-sizing:border-box}' +
    '#istBar.hide,body.typing #istBar{display:none}' +
    '#istBar .t{flex:1;min-width:0;line-height:1.25} #istBar .t b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} #istBar .t small{color:var(--muted)}' +
    '#istBar a,#istBar button{flex:none;border:0;border-radius:999px;font:inherit;font-size:13px;font-weight:600;padding:11px 14px;cursor:pointer;text-decoration:none}' +
    '#istBar a{background:var(--ok);color:#fff} #istBar button{background:var(--ink);color:#fff}' +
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
    seg.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      VIEW = t.getAttribute('data-v') === 'vIst';
      sec.classList.toggle('hide', !VIEW);
      bar();
      if (!VIEW) { WAIT = false; return; }
      ['vStyle', 'vHealth', 'vTransfers'].forEach(function (id) { var x = $(id); if (x) x.classList.add('hide'); });
      Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === t); });
      draw(); load();
    });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', onInput);
    sec.addEventListener('change', onChange);
    // request bar
    var rb = document.createElement('div'); rb.id = 'istBar'; rb.className = 'hide'; document.body.appendChild(rb);
    rb.addEventListener('click', function (e) {
      var a = e.target.closest('[data-b]'); if (!a) return;
      if (a.getAttribute('data-b') === 'next') goIst();
    });
    // Ask buttons on "Other stores"
    document.addEventListener('click', onAsk, true);
    try { new MutationObserver(function () { if (!mount.q) { mount.q = true; requestAnimationFrame(function () { mount.q = false; markAsks(); }); } }).observe($('out') || document.body, { childList: true, subtree: true }); } catch (e) {}
    markAsks(); bar();
    if (!S.at) load(true);                               // phone numbers + open tickets for the Ask / Call flow
    return true;
  }
  var tries = 0; (function wait() { if (!mount() && tries++ < 100) setTimeout(wait, 150); })();
  function goIst() { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); else draw(); try { window.scrollTo(0, 0); } catch (e) {} }

  // ---------- data
  function load(quiet) {
    var p = pin(); if (!p) { S.err = 'Open Stock Check with the store PIN first.'; if (VIEW) draw(); return; }
    if (S.loading) return; S.loading = true; if (!quiet && VIEW) draw();
    call('istList', [p]).then(function (r) {
      S.loading = false;
      if (!r || !r.ok) { S.err = (r && (r.message || r.error)) || 'No answer'; if (/unknown call/i.test(S.err)) S.err = 'The IST backend is not switched on yet (Ist.gs + new deployment version).'; if (VIEW) draw(); return; }
      if (r.v !== 2) { S.err = 'The sheet still runs IST v1 — paste Ist.gs v2.0 and deploy a new version.'; }
      else S.err = '';
      S.t = r.tickets || []; S.staff = r.staff || []; S.stores = r.stores || []; S.phones = r.phones || {}; S.contacts = r.contacts || {}; if (r.settings) S.set = r.settings; S.at = Date.now();
      if (VIEW) draw(); bar();
    }, function (e) {
      S.loading = false; S.err = /unknown call/i.test(String(e && e.message)) ? 'The IST backend is not switched on yet (Ist.gs + new deployment version).' : 'Could not reach the sheet: ' + (e && e.message || e); if (VIEW) draw();
    });
  }
  setInterval(function () { if (VIEW && !document.hidden && !D && !R && !typingBox() && Date.now() - S.at > 60000) load(true); }, 30000);

  // =====================================================================================
  // ASK on the search screen: one button per store line under "Other stores"
  // =====================================================================================
  function lineInfo(pl) {
    var prow = pl.closest('.prow'), host = pl.closest('#pan, #panfind'); if (!prow || !host) return null;
    var sz = prow.querySelector('.psz'), pn = pl.querySelector('.pn'); if (!sz || !pn) return null;
    var store = ''; for (var i = 0; i < pn.childNodes.length; i++) if (pn.childNodes[i].nodeType === 3) store += pn.childNodes[i].nodeValue;
    store = store.trim();
    var sb = host.id === 'pan' ? document.querySelector('#out .ptl b') : host.querySelector('.proj b');
    var style = sb ? sb.textContent.trim().toUpperCase() : '';
    var q = pl.querySelector('.pq');
    return store && style ? { store: store, style: style, size: sz.textContent.trim().toUpperCase(), qty: q ? parseInt(q.textContent, 10) || 0 : 0 } : null;
  }
  function markAsks() {
    var out = $('out'); if (!out) return;
    Array.prototype.forEach.call(out.querySelectorAll('#pan .pl, #panfind .pl'), function (pl) {
      var x = lineInfo(pl); if (!x) return;
      var b = pl.querySelector('.ist-ask');
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'ist-ask'; pl.appendChild(b); }
      var on = inBask(x.store, x.style, x.size), sw = b.getAttribute('data-sw') === '1';
      var cls = 'ist-ask' + (on ? ' on' : sw ? ' sw' : ''), txt = on ? '✓ Asked' : sw ? 'New request?' : 'Ask';
      if (b.className !== cls) b.className = cls;          // only real changes: the observer must not loop
      if (b.textContent !== txt) b.textContent = txt;
    });
  }
  function onAsk(e) {
    var b = e.target.closest && e.target.closest('.ist-ask'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var x = lineInfo(b.closest('.pl')); if (!x) return;
    if (inBask(x.store, x.style, x.size)) {
      BASK.items = BASK.items.filter(function (i) { return !(i.style === x.style && i.size === x.size); });
      if (!BASK.items.length) BASK.store = '';
    } else if (BASK.items.length && norm(BASK.store) !== norm(x.store) && b.getAttribute('data-sw') !== '1') {
      Array.prototype.forEach.call(document.querySelectorAll('.ist-ask[data-sw]'), function (o) { o.removeAttribute('data-sw'); });
      b.setAttribute('data-sw', '1');                    // one store per request: second tap starts a new one
      markAsks(); bar('Asking ' + BASK.store + ' already — tap again to start a new request with ' + x.store + '.'); return;
    } else {
      if (norm(BASK.store) !== norm(x.store)) { BASK = { store: x.store, items: [] }; R = null; }
      BASK.items.push(itemFor(x.style, x.size));
    }
    Array.prototype.forEach.call(document.querySelectorAll('.ist-ask[data-sw]'), function (o) { o.removeAttribute('data-sw'); });
    saveBask();
  }
  function bar(note) {
    var el = $('istBar'); if (!el) return;
    if (VIEW || !BASK.items.length) { el.className = 'hide'; return; }
    var ph = phoneOf(BASK.store), n = BASK.items.length;
    el.className = '';
    el.innerHTML = '<div class="t"><b>Request · ' + esc(BASK.store) + '</b><small>' + (note ? esc(note) : n + ' pc' + (n > 1 ? 's' : '') + ' · ' + esc(BASK.items.map(function (i) { return i.size; }).join(', '))) + '</small></div>' +
      (function (cs) { return cs.length === 1 ? '<a href="' + esc(tel(cs[0].phone)) + '">Call' + (cs[0].name ? ' ' + esc(cs[0].name.split(' ')[0]) : '') + '</a>' : cs.length > 1 ? '<button type="button" data-b="next">Call · ' + cs.length + '</button>' : ''; })(contactsOf(BASK.store)) + '<button type="button" data-b="next">Next ›</button>';
  }

  // =====================================================================================
  // scanning: the app's own camera; its read comes here while WAIT is on
  // =====================================================================================
  window.__istTake = function (code) { if (!WAIT || !VIEW) return false; WAIT = false; take(code); return true; };
  function openCam() { var l = document.querySelector('label[for=cam]'); if (l) { WAIT = true; l.click(); } else WAIT = false; }
  function scan(dir, id) { var t = id ? find(id) : null; D = { dir: dir, by: ls(ME_KEY), id: t ? t.id : null, store: t ? t.store : '' }; R = null; draw(); openCam(); draw(); }
  function cands() { return D && D.store ? S.t.filter(function (t) { return t.status === 'OPEN' && norm(t.store) === norm(D.store); }) : []; }
  function waitMatch(t) {                                // the waiting piece of ticket t that this scan is
    if (!D || D.dir !== 'IN') return null;
    var w = waiting(t);
    return w.filter(function (p) { return D.code && p.barcode && p.barcode === D.code; })[0] ||
      w.filter(function (p) { return D.style && p.style === D.style && p.size === D.size; })[0] || null;
  }
  function autoAttach() {
    if (!D || D.id || !D.style) return;
    if (D.dir === 'IN') {                                // a piece we asked for: find its ticket by itself
      var hits = [];
      S.t.forEach(function (t) { if (t.status === 'OPEN' && (!D.store || norm(t.store) === norm(D.store))) { var p = waitMatch(t); if (p) hits.push([t, p]); } });
      if (hits.length === 1) { D.id = hits[0][0].id; D.store = hits[0][0].store; D.n = hits[0][1].n; D.auto = true; }
    }
  }
  function take(code) {
    code = String(code || '').trim(); if (!code) return;
    if (!D) D = { dir: 'OUT', by: ls(ME_KEY), id: null };
    if (D.id === undefined) D.id = null;
    D.code = code; D.style = ''; D.size = ''; D.mrp = ''; D.desc = ''; D.found = false; D.pan = false; D.amb = null; D.looking = false;
    D.sure = false; D.force = false; D.msg = ''; D.n = D.n || '';
    var r = null;
    try { r = window.__ck && window.__ck.lookup ? window.__ck.lookup(code) : null; } catch (e) {}
    if (r && r.state === 'FOUND' && r.item) {
      D.found = true; D.style = r.item.style || ''; D.size = r.scannedSize || ''; D.mrp = rs(r.item.mrp) || ''; D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · '); D.code = r.barcode || code;
    } else if (r && r.state === 'AMBIG' && r.matches && r.matches.length) {
      D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size }; });
    } else if (/^\d{6,}$/.test(code)) panLook(code);
    autoAttach(); pickWaiting();
    if ($('vIst')) { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); }
    draw();
  }
  function pickWaiting() { if (D && D.id && D.dir === 'IN' && !D.n) { var t = find(D.id), p = t && waitMatch(t); if (p) D.n = p.n; } }
  function panLook(code) {
    var p = pin(); if (!p) return;
    D.looking = true; var my = D;
    call('panFind', [p, code]).then(function (r) {
      if (D !== my || D.code !== code) return;
      D.looking = false;
      if (r && r.ok && r.item) {
        D.style = String(r.item.style || '').toUpperCase(); D.size = String(r.scannedSize || '').toUpperCase(); D.pan = true;
        D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · ');
        if (!rs(D.mrp)) { var I = idx(), s = I && I.styles[D.style]; D.mrp = s ? rs(s.mrp) || '' : ''; }
        autoAttach(); pickWaiting();
      } else if (r && r.ok && r.matches && r.matches.length > 1) {
        D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size, pan: true }; });
      }
      draw();
    }, function () { if (D === my) { D.looking = false; draw(); } });
  }

  // =====================================================================================
  // drawing
  // =====================================================================================
  function draw() {
    var el = $('vIst'); if (!el) return;
    letGo();
    var h = '<button class="back" type="button" data-a="home">‹ Search</button>';
    h += '<div class="hd"><b>IST</b><span>' + (S.loading ? '<span class="spin"></span>' : S.at ? 'Inter-store · updated ' + hm(S.at) : 'Inter-store') + '</span></div>';
    if (S.err) h += '<div class="err" style="margin:0 0 12px">' + esc(S.err) + '</div>';
    var open = S.t.filter(function (t) { return t.status === 'OPEN'; });
    var old = open.filter(function (t) { return ageDays(t) >= (S.set.late || 2); });
    var all = []; S.t.forEach(function (t) { if (t.status !== 'CANCELLED') live(t).forEach(function (p) { if (p.state === 'DONE') all.push(p); }); });
    var outT = all.filter(function (p) { return p.dir === 'OUT' && sameDay(p.at); }).length, inT = all.filter(function (p) { return p.dir === 'IN' && sameDay(p.at); }).length;
    var waitN = open.reduce(function (a, t) { return a + waiting(t).length; }, 0);
    h += '<div class="glass stats"><div><b>' + outT + '</b><small>Out today</small></div><div><b>' + inT + '</b><small>In today</small></div><div><b>' + waitN + '</b><small>Waiting</small></div><div class="' + (old.length ? 'red' : '') + '"><b>' + open.length + '</b><small>Open' + (old.length ? ' · ' + old.length + ' late' : '') + '</small></div></div>';
    h += '<div class="glass seg2"><button type="button" class="' + (D && D.dir === 'OUT' ? 'on' : '') + '" data-a="scan" data-dir="OUT">↑ Scan out</button><button type="button" class="' + (D && D.dir === 'IN' ? 'on' : '') + '" data-a="scan" data-dir="IN">↓ Scan in</button></div>';
    if (FLASH) h += '<div class="okm' + (FLASH.bad ? ' bad' : '') + '">' + esc(FLASH.text) + (FLASH.next ? '<button type="button" data-a="addp" data-id="' + esc(FLASH.next) + '" data-dir="OUT">↑ Scan out our piece for ' + esc(FLASH.next) + '</button>' : '') + '</div>';
    if (D) h += draft();
    else if (BASK.items.length) h += request();
    else if (!open.length) h += '<div class="note" style="margin:0 6px">To ask another store for a size: Search → Other stores → <b>Ask</b>. OUT = a piece leaving our store · IN = a piece arriving.</div>';
    if (open.length) {
      h += '<div class="sh"><b>Open</b><span>Tap a ticket for bills, call, WhatsApp</span></div>';
      var by = {}; open.forEach(function (t) { (by[t.store] = by[t.store] || []).push(t); });
      Object.keys(by).sort().forEach(function (st) {
        var ph = phoneOf(st);
        h += '<div class="grp"><span>' + esc(st) + ' · ' + by[st].length + '</span>' + (ph ? '<a href="' + esc(tel(ph)) + '">Call</a>' : '') + '</div>';
        by[st].sort(function (a, b) { return ageDays(b) - ageDays(a); }).forEach(function (t) { h += tk(t); });
      });
    } else if (S.at && !S.err && !D && !BASK.items.length) h += '<div class="empty">No open tickets — all transfers are closed. ✓</div>';
    var closed = S.t.filter(function (t) { return t.status !== 'OPEN'; }).sort(function (a, b) { return b.closedMs - a.closedMs; });
    if (closed.length) h += '<details class="dtl"><summary>Closed · last 7 days <span>' + closed.length + '</span></summary>' + closed.map(tk).join('') + '</details>';
    h += '<div class="foot">A ticket closes by itself once the pieces are in and both bill numbers are saved.</div>';
    el.innerHTML = h;
    setTimeout(barBack, 350);
  }
  function pline(p, t, open) {
    var w = p.state === 'WAITING';
    var who = w ? (p.reqBy ? '<span> · asked by ' + esc(p.reqBy) + (p.reqAt ? ' ' + day(p.reqAt) : '') + '</span>' : '')
      : '<span> · ' + esc(p.by) + (p.at ? ' ' + day(p.at) + ' ' + hm(p.at) : '') + (p.who ? (p.dir === 'OUT' ? ' → ' : ' ← ') + esc(p.who) : '') + '</span>';
    var key = t.id + '#' + p.n;
    return '<div class="pc' + (w ? ' wait' : '') + '"><i>' + (p.dir === 'OUT' ? '↑' : '↓') + '</i><div class="x">' + (w ? '<b>waiting</b> · ' : '') + '<b>' + esc(p.style || p.barcode) + '</b> · ' + esc(p.size || '?') +
      (p.barcode ? ' <span>' + esc(tail(p.barcode)) + '</span>' : '') + (rs(p.mrp) ? ' · ' + inr(rs(p.mrp)) : '') + who + '</div>' +
      (open ? '<button class="rm' + (DROP === key ? ' sure' : '') + '" data-a="drop" data-id="' + esc(t.id) + '" data-n="' + p.n + '">' + (DROP === key ? 'Remove?' : '×') + '</button>' : '') + '</div>';
  }
  function pshort(p) {
    var w = p.state === 'WAITING';
    return '<div class="pc' + (w ? ' wait' : '') + '"><i>' + (p.dir === 'OUT' ? '↑' : '↓') + '</i><div class="x">' + (w ? '<b>Waiting</b>' : p.dir === 'OUT' ? 'Sent' : 'Received') + ' · <b>' + esc(p.style || p.barcode) + '</b> · ' + esc(p.size || '?') + '</div></div>';
  }
  function nextStep(t) {
    var w = waiting(t);
    if (!outs(t).length) return 'Next: scan out our piece';
    if (w.length) return 'Next: scan in size ' + w.map(function (p) { return p.size; }).join(', ') + ' when it arrives';
    if (!ins(t).length) return 'Next: scan in their piece';
    if (!t.outBill || !t.inBill) return 'Next: tap here and add bill numbers';
    return '';
  }
  function tk(t) {
    var openT = t.status === 'OPEN', a = ageDays(t), g = gap(t), exp = openT && OPEN_ID === t.id;
    var tag = t.status === 'CLOSED' ? '<span class="tag2 ok">CLOSED</span>' : t.status === 'CANCELLED' ? '<span class="tag2 grey">CANCELLED</span>' : a >= (S.set.late || 2) ? '<span class="tag2 red">' + a + ' DAYS</span>' : '<span class="tag2">OPEN</span>';
    if (g && t.status !== 'CANCELLED') tag = '<span class="tag2 red">PRICE ≠</span> ' + tag;
    var h = '<div class="glass tk' + (openT && a >= (S.set.late || 2) ? ' old' : '') + '"><div class="h" data-a="tk" data-id="' + esc(t.id) + '"><b>' + esc(t.id) + ' · ' + (openT ? esc(t.type === 'They requested' ? 'They asked' : 'We asked') : esc(t.store)) + '</b><span>' + tag + '</span></div>';
    var ps = live(t).sort(function (x, y) { return (x.dir === y.dir ? 0 : x.dir === 'OUT' ? -1 : 1) || x.n - y.n; });
    h += '<div class="ln">' + (ps.length ? ps.map(function (p) { return exp ? pline(p, t, exp) : pshort(p); }).join('') : '<span class="miss">No pieces yet</span>') + '</div>';
    if ((exp || !openT) && (t.customer || t.phone)) h += '<div class="ln"><span>Customer</span> ' + esc(t.customer || '') + (t.phone ? ' · ' + esc(t.phone) : '') + '</div>';
    if (exp || !openT) h += '<div class="ln"><span>' + (t.mode === 'BILLED' ? 'Billed already' : 'Exchange first') + ' ·</span> IV out ' + (t.outBill ? esc(t.outBill) : '<span class="miss">—</span>') + ' &nbsp;·&nbsp; ' + inLabel(t) + ' in ' + (t.inBill ? esc(t.inBill) : '<span class="miss">—</span>') + '</div>';
    if (g) h += '<div class="ln miss">⚠ Price differs: out ' + inr(g.out) + ' · in ' + inr(g.inn) + ' (' + inr(Math.abs(g.out - g.inn)) + ' gap) — check with ' + esc(t.store) + ' before billing.</div>';
    if (exp) {
      var bv = BV[t.id] || {}, mode = bv.mode || t.mode, ph = phoneOf(t.store), arrived = ins(t).some(function (p) { return p.state === 'DONE'; });
      h += '<div class="bill"><div class="row first"><label>Customer bill</label><span class="tog"><button type="button" data-a="bmode" data-id="' + esc(t.id) + '" data-v="BILLED" class="' + (mode === 'BILLED' ? 'on' : '') + '">Billed already</button><button type="button" data-a="bmode" data-id="' + esc(t.id) + '" data-v="EXCHANGE" class="' + (mode === 'EXCHANGE' ? 'on' : '') + '">Exchange first</button></span></div>' +
        '<div class="two"><div class="lab">IV · OUT piece' + (outs(t).length > 1 ? 's' : '') + '</div><div class="lab">' + (mode === 'BILLED' ? 'IV' : 'SR') + ' · IN piece' + (ins(t).length > 1 ? 's' : '') + '</div></div>' +
        '<div class="two"><input class="f" id="ist-out" inputmode="numeric" placeholder="e.g. 4626" value="' + esc(bv.out != null ? bv.out : t.outBill) + '"><input class="f" id="ist-in" inputmode="numeric" placeholder="e.g. 306" value="' + esc(bv.inn != null ? bv.inn : (mode === t.mode ? t.inBill : '')) + '"></div>' +
        '<div class="meta" style="margin:8px 4px 0">Digits are enough — the full ' + esc(S.set.prefix + S.set.iv) + ' / ' + esc(S.set.prefix + (mode === 'BILLED' ? S.set.iv : S.set.sr)) + ' number is saved.</div>' +
        '<div class="row first">' + me() + '</div>' +
        '<button class="cta' + (bv.force ? ' warn' : '') + '" data-a="bill" data-id="' + esc(t.id) + '">' + (bv.force ? 'Save anyway' : 'Save bill numbers') + '</button>' +
        (bv.msg ? '<div class="err">' + esc(bv.msg) + '</div>' : '') +
        '<div class="links"><button class="lnk ink" data-a="addp" data-id="' + esc(t.id) + '" data-dir="OUT">↑ Scan out a piece</button><button class="lnk ink" data-a="addp" data-id="' + esc(t.id) + '" data-dir="IN">↓ Scan in a piece</button></div>' +
        '<div class="links">' + (ph ? '<a class="lnk grn" href="' + esc(tel(ph)) + '">Call ' + esc(t.store) + '</a>' : '') +
        '<button class="lnk" data-a="wa" data-id="' + esc(t.id) + '">WhatsApp store</button>' +
        (t.phone ? '<button class="lnk' + (arrived ? ' grn' : '') + '" data-a="wac" data-id="' + esc(t.id) + '">WhatsApp customer</button>' : '') +
        '<button class="lnk red" data-a="cancel" data-id="' + esc(t.id) + '">Cancel ticket</button></div></div>';
    } else if (openT && nextStep(t)) h += '<div class="ln" style="font-weight:600;color:var(--pot)">→ ' + esc(nextStep(t)) + '</div>';
    return h + '</div>';
  }
  function me(cur) {
    cur = cur || (D && D.by) || ls(ME_KEY);
    return '<label>Saving as</label><span class="pick' + (cur ? '' : ' empty') + '"><span>' + esc(cur || 'Your name') + '</span><select data-c="me" aria-label="Your name"><option value=""' + (cur ? '' : ' selected') + ' disabled>Your name</option>' +
      S.staff.map(function (n) { return '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></span>';
  }
  function namesAt(store) { var n = {}; S.t.forEach(function (t) { if (norm(t.store) === norm(store)) { String(t.them || '').split(' · ').forEach(function (x) { if (x.trim()) n[x.trim()] = 1; }); live(t).forEach(function (p) { if (p.who) n[p.who] = 1; }); } }); return Object.keys(n); }
  function themRow(label, val, store) {
    return '<div class="row"><label>' + label + '</label><span style="flex:1;max-width:62%"><input class="f inl" id="ist-them" list="ist-names" placeholder="Their staff name" autocapitalize="words" value="' + esc(val || '') + '"></span></div>' +
      '<datalist id="ist-names">' + namesAt(store).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
  }

  // ---------- v2.1 named contacts per store (consent logged)
  var ADD = null;
  function contactsOf(store) { var k, n = norm(store), c = S.contacts || {}; for (k in c) if (norm(k) === n) return c[k]; var p = phoneOf(store); return p ? [{ name: '', phone: p }] : []; }
  function people(store) {
    var h = '<div class="q">Call first · whoever picks up</div>';
    contactsOf(store).forEach(function (c) {
      h += '<div class="row"><span><b>' + esc(c.name || 'Name not saved') + '</b> <span class="newt">' + esc(c.phone) + '</span>' + (c.consent === 'YES' ? '' : ' <button class="edit" data-a="cadd" data-v="' + esc(c.phone) + '">Add name &amp; consent</button>') + '</span>' +
        '<a class="lnk grn" href="' + esc(tel(c.phone)) + '" data-a="dial" data-v="' + esc(c.name || '') + '">Call</a></div>';
    });
    if (!ADD || norm(ADD.store) !== norm(store)) return h + '<button class="lnk ink" data-a="cadd">+ Add a contact</button>';
    return h + '<div class="two"><input class="f" id="ist-cn" placeholder="Name" autocapitalize="words" value="' + esc(ADD.name) + '"><input class="f" id="ist-cp" inputmode="tel" placeholder="Mobile" value="' + esc(ADD.phone) + '"></div>' +
      '<label class="meta" style="display:flex;gap:10px;align-items:flex-start;margin:12px 4px 0"><input type="checkbox" id="ist-cok"' + (ADD.ok ? ' checked' : '') + '><span>They said yes to saving this number for store calls.</span></label>' +
      '<button class="cta" data-a="csave">' + (ADD.saving ? 'Saving…' : 'Save contact') + '</button>' +
      (ADD.msg ? '<div class="err">' + esc(ADD.msg) + '</div>' : '') + '<button class="ghost" data-a="cx">Cancel</button>';
  }
  function contactInput(el) {
    if (!ADD) return false;
    if (el.id === 'ist-cn') ADD.name = el.value; else if (el.id === 'ist-cp') ADD.phone = el.value; else if (el.id === 'ist-cok') ADD.ok = el.checked; else return false;
    return true;
  }
  function contactClick(a, v) {
    if (a === 'dial') { if (R && !R.them && v) { R.them = v; var t = $('ist-them'); if (t) t.value = v; } return true; }
    if (a === 'cadd') { ADD = { store: BASK.store, name: '', phone: v || '', ok: false }; draw(); return true; }
    if (a === 'cx') { ADD = null; draw(); return true; }
    if (a !== 'csave') return false;
    if (!ADD || ADD.saving) return true;
    var x = ADD, by = (R && R.by) || ls(ME_KEY), n = $('ist-cn'), p = $('ist-cp'), k = $('ist-cok');
    if (n) x.name = n.value; if (p) x.phone = p.value; if (k) x.ok = k.checked;
    x.msg = !x.name.trim() ? 'Type their name.' : x.phone.replace(/\D/g, '').length < 10 ? 'Mobile needs 10 digits.' : !x.ok ? 'Ask them first, then tick the box.' : !by ? 'Choose your name (Saving as) first.' : '';
    if (x.msg) { draw(); return true; }
    x.saving = true; draw();
    call('istContact', [pin(), { store: x.store, name: x.name.trim(), phone: x.phone, consent: true, by: by }]).then(function (r) {
      x.saving = false;
      if (!r || !r.ok) { x.msg = (r && (r.message || r.error)) || 'Not saved.'; draw(); return; }
      S.contacts = r.contacts || {}; ADD = null; draw();
    }, function (e) { x.saving = false; x.msg = 'Not saved — ' + (e && e.message || e); draw(); });
    return true;
  }

  // ---------- the request card (from Ask on the search screen)
  function request() {
    R = R || { mode: S.set.mode || 'BILLED', id: '' };
    var ph = phoneOf(BASK.store), open = S.t.filter(function (t) { return t.status === 'OPEN' && norm(t.store) === norm(BASK.store); });
    var h = '<div class="glass card"><div class="kick">Request from another store</div><div class="it">' + esc(BASK.store) + '</div>';
    h += '<div class="meta">' + BASK.items.length + ' piece' + (BASK.items.length > 1 ? 's' : '') + ' — call first and check each one is physically there.</div>';
    h += people(BASK.store);
    h += '<div class="q">Asking for</div>';
    BASK.items.forEach(function (i, k) {
      h += '<div class="pc"><i>↓</i><div class="x"><b>' + esc(i.style) + '</b> · ' + esc(i.size) + (i.barcode ? ' <span>' + esc(tail(i.barcode)) + '</span>' : '') + (rs(i.mrp) ? ' · ' + inr(rs(i.mrp)) : '') + (i.desc ? '<span> · ' + esc(i.desc) + '</span>' : '') + '</div><button class="rm" data-a="unask" data-v="' + k + '">×</button></div>';
    });
    h += '<div class="meta" style="margin:4px 0 0 22px">More sizes or styles from ' + esc(BASK.store) + '? <button class="edit" data-a="home">Search → Ask</button></div>';
    if (!R.them) { var nc = contactsOf(BASK.store).filter(function (c) { return c.name; }); if (nc.length === 1) R.them = nc[0].name; }
    h += themRow('Confirmed by', R.them, BASK.store);
    h += '<div class="row"><label>Customer bill</label><span class="tog"><button type="button" data-a="rmode" data-v="BILLED" class="' + (R.mode === 'BILLED' ? 'on' : '') + '">Billed already</button><button type="button" data-a="rmode" data-v="EXCHANGE" class="' + (R.mode === 'EXCHANGE' ? 'on' : '') + '">Exchange first</button></span></div>';
    if (R.cust || R.customer || R.phone) h += '<div class="two"><input class="f" id="ist-cust" placeholder="Customer name" autocapitalize="words" value="' + esc(R.customer || '') + '"><input class="f" id="ist-cph" inputmode="tel" placeholder="Customer phone" value="' + esc(R.phone || '') + '"></div>';
    else h += '<div class="meta" style="margin:8px 4px 0"><button class="edit" style="padding:0" data-a="rcust">+ Customer name &amp; phone</button> <span>(optional · to WhatsApp them when it arrives)</span></div>';
    if (open.length) {
      h += '<div class="q">Ticket</div><button class="att' + (!R.id ? ' on' : '') + '" data-a="rid" data-v=""><span>New ticket</span></button>';
      open.forEach(function (t) { h += '<button class="att' + (R.id === t.id ? ' on' : '') + '" data-a="rid" data-v="' + esc(t.id) + '"><span>Add to ' + esc(t.id) + ' · ' + live(t).length + ' pcs so far</span><span class="pr">' + day(t.openedMs) + '</span></button>'; });
    }
    h += '<div class="row">' + me(R.by) + '</div>';
    h += '<button class="cta" data-a="rsave"' + (R.saving ? ' disabled' : '') + '>' + (R.saving ? '<span class="spin"></span>Saving' : 'Save request · ' + BASK.items.length + ' pc' + (BASK.items.length > 1 ? 's' : '')) + '</button>' +
      (R.msg ? '<div class="err">' + esc(R.msg) + '</div>' : '') + '<button class="ghost" data-a="rclear">Clear request</button></div>';
    return h;
  }

  // ---------- the scan card
  function draft() {
    var h = '<div class="glass card"><div class="kick">' + (D.dir === 'OUT' ? 'Leaving our store' : 'Arriving at our store') + (D.id ? ' · ' + esc(D.id) : '') + '</div>';
    if (!D.code) {
      h += '<div class="meta" style="margin-top:8px">' + (WAIT ? 'Scanning… if nothing comes, type the barcode:' : 'Scan, or type the barcode:') + '</div>' +
        '<div class="manual"><input class="f" id="ist-code" inputmode="numeric" placeholder="Full barcode or last 5"><button data-a="code">OK</button></div>' +
        '<button class="cta" data-a="rescan">Scan</button><button class="ghost" data-a="x">Cancel</button></div>';
      return h;
    }
    if (D.amb) {
      h += '<div class="meta" style="margin-top:8px">' + D.amb.length + ' items match ' + esc(D.code) + ' — tap the one in your hand:</div>';
      D.amb.forEach(function (m) { h += '<button class="att" data-a="amb" data-v="' + esc(m.barcode) + '">' + esc(m.style) + ' · size ' + esc(m.size) + '<span class="pr">' + esc(m.barcode) + '</span></button>'; });
      return h + '<button class="cta" data-a="rescan">Scan again</button><button class="ghost" data-a="x">Cancel</button></div>';
    }
    var known = D.found || D.pan, editing = D.edit || !known || !D.size || !D.style;
    var sub = D.found ? (D.desc || '') + (rs(D.mrp) ? ' · ' + inr(rs(D.mrp)) : '')
      : D.pan ? (D.desc ? D.desc + ' · ' : '') + 'from Pan-India' + (rs(D.mrp) ? ' · ' + inr(rs(D.mrp)) : '')
      : D.looking ? 'Not in our stock list — checking Pan-India…' : 'Not in our stock list · ' + D.code;
    h += '<div class="it">' + esc(D.style || D.code) + (D.size ? ' · ' + esc(D.size) : '') + '</div><div class="meta">' + (D.looking ? '<span class="spin"></span>' : '') + esc(sub) + (editing ? '' : '<button class="edit" data-a="edit">Edit</button>') + '</div>';
    if (D.auto) h += '<div class="pchk ok">✓ This is the piece we asked ' + esc(D.store) + ' for · ' + esc(D.id) + '</div>';
    if (editing) h += '<div class="two"><input class="f" id="ist-style" placeholder="Style code" autocapitalize="characters" value="' + esc(D.style) + '"><input class="f" id="ist-size" placeholder="Size" autocapitalize="characters" value="' + esc(D.size) + '"></div>' +
      '<input class="f" id="ist-mrp" inputmode="numeric" placeholder="MRP on the tag (e.g. 7999)" value="' + esc(rs(D.mrp) || '') + '">';
    h += '<div class="row first"><label>Store</label><span class="pick' + (D.store || D.other ? '' : ' empty') + '"><span>' + esc(D.other ? (D.store || 'Typed store') : (D.store || 'Choose')) + '</span><select data-c="store" aria-label="Store"><option value=""' + (D.store || D.other ? '' : ' selected') + ' disabled>Choose</option>' +
      S.stores.map(function (s) { return '<option' + (s === D.store && !D.other ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
      '<option value="__type"' + (D.other ? ' selected' : '') + '>Type another store…</option></select></span></div>';
    if (D.other) h += '<input class="f" id="ist-store" placeholder="Store name" value="' + esc(D.store || '') + '" style="margin:-4px 0 8px">';
    if (!D.them && D.id) { var tt = find(D.id), nm = tt && String(tt.them || '').split(' · ').filter(Boolean); if (nm && nm.length) D.them = nm[nm.length - 1]; }
    h += themRow(D.dir === 'OUT' ? 'Received by' : 'Sent by', D.them, D.store);
    h += '<div class="row">' + me() + '</div>';
    if (D.store || D.other) {
      var cand = D.other ? [] : cands();
      if (cand.length) {
        h += '<div class="q">Which ticket' + (D.id === null ? ' <span style="color:var(--bad)">· pick one</span>' : '') + '</div>';
        cand.forEach(function (t) {
          var wm = waitMatch(t), w = waiting(t);
          h += '<button class="att' + (D.id === t.id ? ' on' : '') + '" data-a="att" data-v="' + esc(t.id) + '"><span>' + esc(t.id) + ' · ' + live(t).length + ' pcs' + (w.length ? ' · waiting ' + esc(w.map(function (p) { return p.size; }).join(', ')) : '') + '</span>' +
            (wm ? '<span class="pr" style="color:var(--ok)">✓ asked</span>' : '<span class="pr">' + day(t.openedMs) + '</span>') + '</button>';
        });
        h += '<button class="att' + (D.id === '' ? ' on' : '') + '" data-a="att" data-v=""><span>New ticket instead</span></button>';
      } else h += '<div class="row"><span class="newt">New ticket' + (D.other ? '' : ' — nothing open with ' + esc(D.store)) + '</span></div>';
      var t0 = D.id ? find(D.id) : null;
      if (t0 && D.dir === 'IN' && waiting(t0).length) {
        h += '<div class="q">Which piece arrived</div>';
        waiting(t0).forEach(function (p) { h += '<button class="att' + (String(D.n) === String(p.n) ? ' on' : '') + '" data-a="wp" data-v="' + p.n + '"><span>' + esc(p.style) + ' · ' + esc(p.size) + (p.barcode ? ' · ' + esc(tail(p.barcode)) : '') + '</span>' + (rs(p.mrp) ? '<span class="pr">' + inr(rs(p.mrp)) + '</span>' : '') + '</button>'; });
        h += '<button class="att' + (!D.n ? ' on' : '') + '" data-a="wp" data-v=""><span>A different piece (not asked for)</span></button>';
      }
      if (!D.id) {
        var ty = D.type || (D.dir === 'IN' ? 'WE' : 'THEY');
        h += '<div class="row"><label>Who asked</label><span class="tog"><button type="button" class="' + (ty === 'WE' ? 'on' : '') + '" data-a="type" data-v="WE">We</button><button type="button" class="' + (ty === 'THEY' ? 'on' : '') + '" data-a="type" data-v="THEY">They</button></span></div>';
      }
    }
    var pc = priceCheck(), bad = pc && pc.bad;
    if (pc) h += '<div class="pchk ' + (pc.bad ? 'bad' : pc.ok ? 'ok' : 'amb') + '">' + pc.text + '</div>';
    var anyway = (bad && D.sure) || D.force;
    h += '<button class="cta' + (anyway ? ' warn' : '') + '" data-a="save"' + (D.saving ? ' disabled' : '') + '>' + (D.saving ? '<span class="spin"></span>Saving' : anyway ? 'Save anyway' : D.dir === 'OUT' ? 'Save out' : 'Save in') + '</button>' +
      (D.msg ? '<div class="err">' + esc(D.msg) + '</div>' : '') + '<button class="ghost" data-a="x">Cancel</button></div>';
    return h;
  }
  /** the piece being scanned against its ticket: same MRP as the piece asked for; totals level once both sides are even */
  function priceCheck() {
    if (!D || !D.id) return null;
    var t = find(D.id); if (!t) return null;
    var mine = rs(D.mrp);
    if (D.dir === 'IN' && D.n) {
      var w = waiting(t).filter(function (p) { return String(p.n) === String(D.n); })[0], want = w ? rs(w.mrp) : 0;
      if (mine && want && mine !== want) return { bad: true, text: '⚠ Price doesn’t match what we asked for: this piece ' + inr(mine) + ', asked ' + inr(want) + '. Check it’s the right piece.' };
    }
    var x = totals(t, { dir: D.dir, mrp: mine, n: D.n });
    if (D.dir === 'IN' && D.n) x.ni -= 1, x.inn -= rs((waiting(t).filter(function (p) { return String(p.n) === String(D.n); })[0] || {}).mrp);   // filling, not adding
    if (!x.no || !x.ni) return null;
    if (x.unknown) return { text: 'Price not known for every piece — check the tags.' };
    if (x.no === x.ni && x.out !== x.inn) return { bad: true, text: '⚠ Totals don’t match: out ' + inr(x.out) + ' · in ' + inr(x.inn) + ' (' + inr(Math.abs(x.out - x.inn)) + ' gap). Check before saving.' };
    if (x.out === x.inn) return { ok: true, text: '✓ Same value both ways · ' + inr(x.out) };
    return { text: 'So far: out ' + inr(x.out) + ' (' + x.no + ' pc) · in ' + inr(x.inn) + ' (' + x.ni + ' pc)' };
  }

  // =====================================================================================
  // typing, lists, taps
  // =====================================================================================
  function onInput(e) {
    var el = e.target, id = el.id, v = el.value;
    if (contactInput(el)) return;
    if (D) {
      if (id === 'ist-style') D.style = v.trim().toUpperCase();
      else if (id === 'ist-size') D.size = v.trim().toUpperCase();
      else if (id === 'ist-store' && D.other) { D.store = v.trim(); D.id = ''; }
      else if (id === 'ist-mrp') { var n = rs(v); if (n !== rs(D.mrp)) D.sure = false; D.mrp = n || ''; }
      else if (id === 'ist-them') D.them = v.trim();
    } else if (R) {
      if (id === 'ist-them') R.them = v.trim();
      else if (id === 'ist-cust') R.customer = v;
      else if (id === 'ist-cph') R.phone = v;
      else if (id === 'ist-sphone') { R.storePhone = v.replace(/[^\d+ ]/g, ''); var c = document.querySelector('#vIst [data-a=callnew]'); if (c) c.href = tel(R.storePhone); }
    }
    if ((id === 'ist-out' || id === 'ist-in') && OPEN_ID) { var b = BV[OPEN_ID] = BV[OPEN_ID] || {}; b[id === 'ist-out' ? 'out' : 'inn'] = v; b.force = false; b.msg = ''; }
  }
  function onChange(e) {
    var c = e.target.getAttribute && e.target.getAttribute('data-c'), v = e.target.value;
    if (e.target.id === 'ist-sphone' && R && String(R.storePhone || '').replace(/\D/g, '').length >= 8) { draw(); return; }   // show the Call button
    if (!c) return;
    if (c === 'me') { ls(ME_KEY, v); if (D) D.by = v; if (R) R.by = v; draw(); return; }
    if (c === 'store' && D) {
      D.sure = false; D.msg = ''; D.n = ''; D.auto = false;
      if (v === '__type') { D.other = true; D.store = ''; D.id = ''; draw(); setTimeout(function () { var s = $('ist-store'); if (s) s.focus(); }, 30); return; }
      D.store = v; D.other = false; D.id = null;
      var c1 = cands();
      if (!c1.length) D.id = '';
      else { var hit = c1.filter(function (t) { return waitMatch(t); }); if (hit.length === 1) { D.id = hit[0].id; pickWaiting(); } else if (c1.length === 1 && D.dir === 'OUT') D.id = c1[0].id; }
      draw();
    }
  }
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id');
    if (contactClick(a, v)) return;
    if (a !== 'drop') DROP = '';
    if (a === 'home') { letGo(); document.body.classList.remove('typing'); var sb = document.querySelector('#seg [data-v=vStyle]'); if (sb) sb.click(); return; }
    if (a === 'scan') { FLASH = null; return scan(b.getAttribute('data-dir')); }
    if (a === 'rescan') { if (D) { D.code = ''; D.amb = null; } draw(); openCam(); draw(); return; }
    if (a === 'code') { var c = $('ist-code'); if (c && c.value.trim()) { WAIT = false; take(c.value.trim()); } return; }
    if (a === 'amb') { WAIT = false; take(v); return; }
    if (a === 'edit') { D.edit = true; draw(); return; }
    if (a === 'x') { D = null; WAIT = false; draw(); return; }
    if (a === 'att') { D.id = v; D.n = ''; D.auto = false; D.sure = false; D.force = false; D.msg = ''; pickWaiting(); draw(); return; }
    if (a === 'wp') { D.n = v; D.sure = false; draw(); return; }
    if (a === 'type') { D.type = v; draw(); return; }
    if (a === 'save') return save();
    if (a === 'tk') { OPEN_ID = OPEN_ID === id ? '' : id; draw(); return; }
    if (a === 'bill') return bill(id, b);
    if (a === 'bmode') { var bv = BV[id] = BV[id] || {}; bv.mode = v; bv.inn = null; bv.msg = ''; draw(); return; }
    if (a === 'addp') { var t = find(id); FLASH = null; OPEN_ID = ''; D = { dir: b.getAttribute('data-dir'), by: ls(ME_KEY), store: t && t.store, id: id }; R = null; draw(); openCam(); draw(); return; }
    if (a === 'drop') return drop(id, b.getAttribute('data-n'));
    if (a === 'wa') return remind(id);
    if (a === 'wac') return tellCustomer(id);
    if (a === 'unask') { BASK.items.splice(Number(v), 1); if (!BASK.items.length) { BASK.store = ''; R = null; } saveBask(); draw(); return; }
    if (a === 'rcust') { R.cust = true; draw(); setTimeout(function () { var c = $('ist-cust'); if (c) c.focus(); }, 30); return; }
    if (a === 'rmode') { R.mode = v; draw(); return; }
    if (a === 'rid') { R.id = v; draw(); return; }
    if (a === 'rclear') { if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to clear the request'; return; } BASK = { store: '', items: [] }; R = null; saveBask(); draw(); return; }
    if (a === 'rsave') return saveRequest();
    if (a === 'callnew') { if (R && R.storePhone) call('istPhone', [pin(), { store: BASK.store, phone: R.storePhone }]).then(function (r) { if (r && r.ok) S.phones[r.store] = r.phone; }, function () {}); return; }   // the tel: link dials
    if (a === 'cancel') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to cancel ' + id; return; }
      call('istCancel', [pin(), id, ls(ME_KEY)]).then(function (r) { if (r && r.ok) { OPEN_ID = ''; load(true); } else alertMsg(r); }, function (e) { alertMsg({ error: e && e.message }); });
    }
  }
  function alertMsg(r) { S.err = (r && (r.message || r.error)) || 'Could not save — try again.'; draw(); }
  function keep(t) { var i = S.t.map(function (x) { return x.id; }).indexOf(t.id); if (i >= 0) S.t[i] = t; else S.t.unshift(t); }
  function flash(f) { FLASH = f; setTimeout(function () { if (FLASH === f) { FLASH = null; if (!D && !typingBox()) draw(); } }, f.next ? 20000 : 6000); }

  function saveRequest() {
    R.msg = '';
    var by = R.by || ls(ME_KEY);
    if (!String(R.them || '').trim()) R.msg = 'Type who confirmed it on the call at ' + BASK.store + '.';
    else if (!by) R.msg = 'Choose your name (Saving as).';
    else if (R.phone && String(R.phone).replace(/\D/g, '').length < 10) R.msg = 'Customer phone looks short — 10 digits, or leave it empty.';
    if (R.msg) { draw(); return; }
    var my = R, sp = String(R.storePhone || '').replace(/\D/g, '').length >= 8 ? R.storePhone : '';
    var bk = BASK, n = BASK.items.length, st = BASK.store;
    var args = [pin(), { id: R.id || '', store: st, pieces: bk.items, by: by, them: R.them, customer: R.customer || '', phone: R.phone || '', mode: R.mode, storePhone: sp }];
    BASK = { store: '', items: [] }; R = null; saveBask();
    flash({ text: 'Saving request to ' + st + '…' }); draw();
    function back(msg) { if (!BASK.items.length && !D) { BASK = bk; R = my; my.saving = false; my.msg = msg; saveBask(); FLASH = null; draw(); } else flash({ bad: true, text: 'Request to ' + st + ' NOT saved: ' + msg }); }
    call('istRequest', args).then(function (r) {
      if (!r || !r.ok) { back((r && (r.message || r.error)) || 'Not saved.'); load(true); return; }
      keep(r.ticket); if (sp) S.phones[st] = sp.replace(/[^\d+]/g, '');
      flash({ text: '✓ ' + r.id + ' · asked ' + st + ' for ' + n + ' pc' + (n > 1 ? 's' : '') + '. Now scan out the piece we send in return.', next: r.id });
      if (!D) draw(); load(true);
    }, function (e) { back('Not saved — ' + (e && e.message || e) + '. Try again.'); S.loading = false; load(true); });
  }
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
    var pc = priceCheck();
    if (pc && pc.bad && !D.sure) { D.sure = true; D.msg = 'Prices don’t match. Tap “Save anyway” only if you’ve checked it’s the right piece.'; draw(); return; }
    var my = D, p = { dir: D.dir, id: D.id || '', n: D.n || '', store: D.store, type: D.type || (D.dir === 'IN' ? 'WE' : 'THEY'), style: D.style, barcode: D.code, size: D.size, mrp: rs(D.mrp) || '', desc: D.desc || '', by: D.by, them: String(D.them || '').trim(), force: !!D.force };
    var dir = D.dir; D = null; WAIT = false;
    flash({ text: 'Saving ' + dir + '…' }); draw();
    call('istScan', [pin(), p]).then(function (r) {
      if (!r || !r.ok) {
        var m = (r && (r.message || r.error)) || 'Not saved.';
        if (!D) { D = my; D.saving = false; D.msg = m; if (r && r.dup) { D.force = true; D.msg += ' Tap “Save anyway” only if this is a second piece.'; } FLASH = null; draw(); }
        else flash({ bad: true, text: dir + ' NOT saved: ' + m });
        load(true); return;
      }
      var t = r.ticket; keep(t);
      if (!D) OPEN_ID = t.status === 'OPEN' && !waiting(t).length && outs(t).length && ins(t).length ? t.id : OPEN_ID;
      var g = gap(t), mm = missing(t);
      flash({ bad: !!g, text: '✓ Saved ' + dir + ' · ' + t.id + (r.filled ? ' · asked piece arrived' : '') + (t.status === 'CLOSED' ? ' · CLOSED' : mm.length ? ' · still needs: ' + mm.join(', ') : '') + (g ? ' · ⚠ price differs' : '') + (r.filled && t.phone ? ' · tap the ticket → WhatsApp customer' : '') });
      S.err = ''; if (!D) draw(); load(true);
    }, function (e) {
      var m = 'Not saved — ' + (e && e.message || e) + '. Try again.';
      if (!D) { D = my; D.saving = false; D.msg = m; FLASH = null; draw(); } else flash({ bad: true, text: dir + ' NOT saved: ' + m });
      S.loading = false; load(true);
    });
  }
  function bill(id, btn) {
    var bv = BV[id] = BV[id] || {}, me = ls(ME_KEY), t = find(id);
    var out = ($('ist-out') || {}).value || '', inn = ($('ist-in') || {}).value || '', mode = bv.mode || (t && t.mode);
    if (mode === 'BILLED' && out.trim() && !inn.trim()) inn = out;   // billed already: one IV for both sides
    bv.out = out; bv.inn = inn; bv.msg = '';
    if (!me) { bv.msg = 'Choose your name (Saving as).'; draw(); return; }
    if (!out.trim() && !inn.trim() && (!t || mode === t.mode)) { bv.msg = 'Type the IV or ' + (mode === 'BILLED' ? 'IV' : 'SR') + ' number.'; draw(); return; }
    letGo();
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Saving';
    call('istBill', [pin(), { id: id, mode: mode, out: out, inn: inn, by: me, force: !!bv.force }]).then(function (r) {
      if (!r || !r.ok) {
        bv.msg = (r && (r.message || r.error)) || 'Not saved — try again.';
        if (r && r.clash) { bv.force = true; bv.msg += ' Same bill for two swaps? Tap “Save anyway”. Otherwise check the number.'; }
        draw(); return;
      }
      keep(r.ticket); delete BV[id];
      if (r.ticket.status === 'CLOSED') { OPEN_ID = ''; flash({ text: '✓ ' + id + ' closed.' }); }
      S.err = ''; draw();
    }, function (e) { bv.msg = 'Not saved — ' + (e && e.message || e); draw(); });
  }
  function drop(id, n) {
    var key = id + '#' + n;
    if (DROP !== key) { DROP = key; draw(); return; }
    DROP = '';
    call('istDrop', [pin(), { id: id, n: n, by: ls(ME_KEY) }]).then(function (r) { if (r && r.ok) { keep(r.ticket); draw(); } else alertMsg(r); }, function (e) { alertMsg({ error: e && e.message }); });
  }
  function plist(a) { return a.map(function (p) { return p.style + ' size ' + p.size + (rs(p.mrp) ? ' (MRP ' + inr(rs(p.mrp)) + ')' : ''); }).join(', '); }
  function remind(id) {
    var t = find(id); if (!t) return;
    var o = outs(t).filter(function (p) { return p.state === 'DONE'; }), got = ins(t).filter(function (p) { return p.state === 'DONE'; }), w = waiting(t), g = gap(t);
    var msg = 'Hi Team ' + t.store + ', this is ' + (S.set.store || 'us') + '. About our transfer ' + t.id + ':\n';
    if (o.length) msg += '• We sent: ' + plist(o) + '.\n';
    if (got.length) msg += '• We received: ' + plist(got) + '.\n';
    if (w.length) msg += '• Still waiting for: ' + plist(w) + '. Please send.\n';
    if (!o.length) msg += '• Our replacement piece is on the way from our side.\n';
    if (g) msg += '• The values don’t match (' + inr(g.out) + ' out · ' + inr(g.inn) + ' in) — please check before billing.\n';
    if (!w.length && o.length && got.length) msg += '• Please complete the exchange in the system.\n';
    window.open('https://wa.me/?text=' + encodeURIComponent(msg + 'Thanks!'), '_blank');
  }
  function tellCustomer(id) {
    var t = find(id); if (!t || !t.phone) return;
    var got = ins(t).filter(function (p) { return p.state === 'DONE'; }), w = waiting(t);
    var msg = 'Hello' + (t.customer ? ' ' + t.customer : '') + ', this is ' + (S.set.store || 'the store') + '. ' +
      (got.length ? 'Good news — your ' + plist(got).replace(/ \(MRP[^)]*\)/g, '') + (got.length > 1 ? ' have' : ' has') + ' arrived. You can collect ' + (got.length > 1 ? 'them' : 'it') + ' any time today.'
        : 'We are getting ' + plist(w).replace(/ \(MRP[^)]*\)/g, '') + ' for you from our ' + t.store + ' store. We will message you as soon as it arrives.') + ' Thank you!';
    window.open('https://wa.me/' + wa(t.phone) + '?text=' + encodeURIComponent(msg), '_blank');
  }
})();
