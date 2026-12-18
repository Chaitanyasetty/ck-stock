/*
 * CK Stock Check · EOSS DISCOUNT · disc.js · v1.1 · 18 Dec 2026
 * v1.1: the discount line and the sticker list use the sticker colours
 *       (20% yellow · 30% blue · 40% purple); any other % stays black.
 * Loaded by the 2 loader lines at the end of ist.js. Talks to Disc.gs (call discList).
 *
 * 1. Every search / scan result gets one line under the product name:
 *      30% OFF  ₹7,999 → ₹5,599      or      FULL PRICE  ₹7,999
 *    The discount list is kept on the phone (like the stock list), so it adds no wait to a scan.
 *    Barcode first, then style code. No DISCOUNT tab in the sheet = no line at all.
 * 2. "EOSS sticker list" (bottom of Search): every style in stock that is on the list,
 *    by discount → category, with pieces in store. Tap a style to open it.
 * Undo: delete the 2 loader lines at the end of ist.js. Nothing in the sheet is written.
 */
(function () {
  if (window.__discLoaded) return; window.__discLoaded = true;
  var KEY = 'ck_disc_v1', EVERY = 120000;
  var $ = function (id) { return document.getElementById(id); };
  var D = null, busy = false, lastOk = 0;

  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return ''; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rs(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function tc(s) { return String(s || '').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }
  function idx() { try { return window.__ck && window.__ck.idx ? window.__ck.idx() : null; } catch (e) { return null; } }
  function has() { return !!(D && !D.none && D.n > 0); }
  // sticker colours on the sheets in store (EOSS Dec 2026). Add a line here if a new % comes in.
  var STK = { 20: ['y', 'Yellow'], 30: ['b', 'Blue'], 40: ['p', 'Purple'] };
  function stk(p) { return STK[p] || null; }

  (function () { var s = ls(KEY); if (s) { try { D = JSON.parse(s); } catch (e) { D = null; } } })();

  // ---------- keep the list fresh (in the background, never during a scan)
  function sync() {
    var p = pin(); if (busy || !p) return;
    busy = true;
    call('discList', [p, D && D.version || '']).then(function (r) {
      busy = false;
      if (!r || !r.ok) return;
      lastOk = Date.now();
      if (r.same) return;
      if (r.data) { D = r.data; ls(KEY, JSON.stringify(D)); redo(); }
    }, function () { busy = false; });
  }

  // ---------- discount for one result
  function pctFor(res) {
    if (!has() || !res || res.state !== 'FOUND' || !res.item) return null;
    var bc = String(res.barcode || '').replace(/^0+/, ''), st = String(res.item.style || '').toUpperCase().replace(/\s+/g, '');
    if (bc && D.b[bc] != null) return { p: D.b[bc] };
    if (D.s[st] != null && D.mixed.indexOf(st) < 0) return { p: D.s[st] };
    // style searched (no barcode) and the list has barcodes only: use them if they agree
    var I = idx(), seen = {};
    if (I) I.skus.forEach(function (k) { if (String(k[0]).toUpperCase().replace(/\s+/g, '') === st && D.b[k[2]] != null) seen[D.b[k[2]]] = 1; });
    var ps = Object.keys(seen);
    if (ps.length === 1) return { p: Number(ps[0]) };
    if (ps.length > 1 || D.mixed.indexOf(st) >= 0) return { mixed: true };
    return { p: 0 };
  }
  function line(res) {
    var d = pctFor(res); if (!d) return '';
    var mrp = Number(res.item.mrp) || 0;
    if (d.mixed) return '<div class="dsc mx"><b>DISCOUNT VARIES</b><span>Scan the tag for this size</span></div>';
    if (!d.p) return '<div class="dsc fp"><b>FULL PRICE</b><span>' + (mrp ? rs(mrp) : '') + '</span></div>';
    var k = stk(d.p);
    return '<div class="dsc on' + (k ? ' k' + k[0] : '') + '"><b>' + d.p + '% OFF' + (k ? '<small>' + k[1] + ' sticker</small>' : '') + '</b><span>' + (mrp ? '<s>' + rs(mrp) + '</s>' + rs(mrp * (100 - d.p) / 100) : '') + '</span></div>';
  }

  // ---------- put the line under the product name (the app redraws #out on every search)
  function mark() {
    var out = $('out'); if (!out) return;
    var ptl = out.querySelector('.ptl'), old = out.querySelector('.dsc');
    if (!ptl || !has()) { if (old) old.parentNode.removeChild(old); return; }
    var q = ($('q') && $('q').value) || '', res = null;
    try { res = window.__ck && window.__ck.lookup ? window.__ck.lookup(q) : null; } catch (e) {}
    if (!res || res.state !== 'FOUND' || String(res.item.style) !== String((ptl.querySelector('b') || {}).textContent || '')) { if (old) old.parentNode.removeChild(old); return; }
    var k = D.version + '|' + q;
    if (old && old.getAttribute('data-k') === k) return;
    var h = line(res); if (old) old.parentNode.removeChild(old);
    if (!h) return;
    var w = document.createElement('div'); w.innerHTML = h; var el = w.firstChild;
    el.setAttribute('data-k', k);
    ptl.parentNode.insertBefore(el, ptl.nextSibling);
  }
  var qd = false;
  function soon() { if (qd) return; qd = true; requestAnimationFrame(function () { qd = false; mark(); link(); }); }
  function redo() { var o = $('out') && $('out').querySelector('.dsc'); if (o) o.removeAttribute('data-k'); soon(); }

  // ---------- sticker list
  function link() {
    var v = $('vStyle'); if (!v) return;
    var a = $('dscLink');
    if (!has()) { if (a) a.parentNode.removeChild(a); return; }
    if (!a) { a = document.createElement('button'); a.type = 'button'; a.id = 'dscLink'; a.className = 'dscl'; v.appendChild(a); }
    var t = 'EOSS sticker list · ' + Object.keys(D.s).length + ' styles' + (D.at ? ' · list of ' + D.at : '');
    if (a.textContent !== t) a.textContent = t;
  }
  var F = { p: 'all' };
  function list() {
    var I = idx(); if (!I || !has()) return null;
    var st = {};                                                       // style → pieces by discount (barcode first, then style)
    I.skus.forEach(function (k) {
      var key = String(k[0]).toUpperCase(), nk = key.replace(/\s+/g, ''), o = st[key] = st[key] || { by: {}, on: false };
      var p = D.b[k[2]] != null ? D.b[k[2]] : (D.s[nk] != null ? D.s[nk] : null);
      if (p == null) return;
      o.on = true; o.by[p] = (o.by[p] || 0) + (Number(k[4]) || 0);
    });
    var rows = [], hit = {};
    Object.keys(st).forEach(function (key) {
      var o = st[key], nk = key.replace(/\s+/g, ''), ps = Object.keys(o.by);
      if (!o.on) return;
      hit[nk] = 1;
      var it = I.styles[key] || {};
      ps.forEach(function (p) {
        if (o.by[p] <= 0) return;
        rows.push({ st: it.style || key, p: Number(p), pcs: o.by[p], mixed: ps.length > 1, cat: [tc(it.gender), tc(it.cat)].filter(Boolean).join(' · ') || 'Other', d: [tc(it.desc), tc(it.colour)].filter(Boolean).join(' · ') });
      });
    });
    var miss = Object.keys(D.s).filter(function (k) { return !hit[k]; }).length;
    return { rows: rows, miss: miss };
  }
  function openList() {
    var L = list(); if (!L) return;
    var ov = $('dscOv');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'dscOv'; ov.className = 'dsco';
      document.body.appendChild(ov);
      ov.addEventListener('click', function (e) {
        var t = e.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-x')) { close(); return; }
        if (t.hasAttribute('data-p')) { F.p = t.getAttribute('data-p'); openList(); return; }
        if (t.hasAttribute('data-st')) { var s = t.getAttribute('data-st'); close(); var q = $('q'), f = $('searchForm'); if (q && f) { q.value = s; f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); } }
      });
    }
    var ps = {}; L.rows.forEach(function (r) { ps[r.p] = (ps[r.p] || 0) + r.pcs; });
    var keys = Object.keys(ps).map(Number).sort(function (a, b) { return a - b; });
    if (F.p !== 'all' && !ps[F.p]) F.p = 'all';
    var h = '<div class="dsch"><b>EOSS sticker list</b><button type="button" data-x="1" aria-label="Close">×</button></div>';
    h += '<div class="dscc"><button type="button" data-p="all" class="' + (F.p === 'all' ? 'on' : '') + '">All</button>' + keys.map(function (p) { return '<button type="button" data-p="' + p + '" class="' + (String(F.p) === String(p) ? 'on' : '') + (stk(p) ? ' k' + stk(p)[0] : '') + '">' + p + '% · ' + ps[p] + ' pcs</button>'; }).join('') + '</div>';
    keys.filter(function (p) { return F.p === 'all' || String(F.p) === String(p); }).forEach(function (p) {
      var rs_ = L.rows.filter(function (r) { return r.p === p; }), cats = {};
      rs_.forEach(function (r) { (cats[r.cat] = cats[r.cat] || []).push(r); });
      var k = stk(p);
      h += '<div class="dscp' + (k ? ' k' + k[0] : '') + '"><b>' + p + '% OFF' + (k ? '<small>' + k[1] + ' sticker</small>' : '') + '</b><span>' + rs_.length + (rs_.length === 1 ? ' style · ' : ' styles · ') + ps[p] + ' pcs</span></div>';
      Object.keys(cats).sort().forEach(function (c) {
        var cr = cats[c].sort(function (a, b) { return b.pcs - a.pcs; });
        h += '<div class="dscg">' + esc(c) + ' · ' + cr.reduce(function (a, r) { return a + r.pcs; }, 0) + ' pcs</div>';
        h += cr.map(function (r) { return '<button type="button" class="dscr" data-st="' + esc(r.st) + '"><span><b>' + esc(r.st) + '</b>' + (r.mixed ? ' <i>varies by size</i>' : '') + '<small>' + esc(r.d) + '</small></span><em>' + r.pcs + '</em></button>'; }).join('');
      });
    });
    if (!L.rows.length) h += '<div class="dscn">No style on the discount list is in stock in this store.</div>';
    if (L.miss) h += '<div class="dscn">' + (L.miss === 1 ? '1 style on the head office list is' : L.miss + ' styles on the head office list are') + ' not in our stock report.</div>';
    ov.innerHTML = h; ov.classList.add('on'); document.documentElement.style.overflow = 'hidden';
  }
  function close() { var ov = $('dscOv'); if (ov) ov.classList.remove('on'); document.documentElement.style.overflow = ''; }
  document.addEventListener('click', function (e) { if (e.target && e.target.id === 'dscLink') openList(); });

  var css = document.createElement('style');
  css.textContent =
    '.dsc{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-top:12px;padding:14px 16px;border-radius:14px}' +
    '.dsc b{font-size:22px;font-weight:700;letter-spacing:.02em;white-space:nowrap}' +
    '.dsc span{font-size:18px;font-weight:600;text-align:right;white-space:nowrap}' +
    '.dsc s{font-size:14px;font-weight:400;opacity:.65;margin-right:8px}' +
    '.dsc.on{background:var(--ink,#161514);color:#fff}' +
    '.dsc b small,.dscp b small{display:block;font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;opacity:.75;margin-top:3px}' +
    '.dsc.ky,.dscp.ky{background:#ffe014;color:#161514}.dsc.kb,.dscp.kb{background:#1f9de2;color:#161514}.dsc.kp,.dscp.kp{background:#9a6ee0;color:#161514}' +
    '.dscc button.ky::before,.dscc button.kb::before,.dscc button.kp::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:-1px;box-shadow:0 0 0 1px rgba(0,0,0,.15)}' +
    '.dscc button.ky::before{background:#ffe014}.dscc button.kb::before{background:#1f9de2}.dscc button.kp::before{background:#9a6ee0}' +
    '.dsc.fp{background:var(--soft,#f3efe9);color:var(--ink,#161514)}.dsc.fp b{font-size:15px;letter-spacing:.16em}.dsc.fp span{font-size:15px;font-weight:500}' +
    '.dsc.mx{background:var(--amb-bg,#fbf1dc);color:var(--amb,#7a5200)}.dsc.mx b{font-size:15px;letter-spacing:.12em}.dsc.mx span{font-size:13px;font-weight:500}' +
    '.dscl{display:block;width:100%;margin:18px 0 0;height:48px;border:0;border-radius:12px;background:transparent;box-shadow:inset 0 0 0 1px var(--line,#e8e2d9);color:var(--ink,#161514);font:inherit;font-size:12px;font-weight:600;letter-spacing:.08em;cursor:pointer;touch-action:manipulation}' +
    '.dsco{position:fixed;inset:0;z-index:70;background:var(--paper,#faf8f4);overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 16px calc(40px + env(safe-area-inset-bottom));display:none}.dsco.on{display:block}' +
    '.dsch{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:calc(12px + env(safe-area-inset-top)) 0 10px;background:var(--paper,#faf8f4);z-index:1}' +
    '.dsch b{font-size:13px;letter-spacing:.2em;text-transform:uppercase}.dsch button{width:44px;height:44px;border:0;border-radius:50%;background:var(--soft,#f3efe9);font-size:24px;line-height:1;color:var(--ink,#161514);cursor:pointer}' +
    '.dscc{display:flex;gap:6px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}.dscc::-webkit-scrollbar{display:none}' +
    '.dscc button{flex:none;border:0;border-radius:999px;padding:10px 14px;background:transparent;box-shadow:inset 0 0 0 1px var(--line,#e8e2d9);font:inherit;font-size:12px;font-weight:600;color:var(--ink,#161514);cursor:pointer}.dscc button.on{background:var(--ink,#161514);color:#fff;box-shadow:none}' +
    '.dscp{display:flex;justify-content:space-between;align-items:baseline;margin-top:18px;padding:12px 14px;border-radius:12px;background:var(--ink,#161514);color:#fff}.dscp b{font-size:18px}.dscp span{font-size:12px;opacity:.8}' +
    '.dscg{font-size:10px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--muted,#8a847c);margin:16px 0 4px}' +
    '.dscr{display:flex;width:100%;justify-content:space-between;align-items:center;gap:10px;text-align:left;border:0;border-bottom:1px solid var(--line,#e8e2d9);background:transparent;padding:11px 2px;font:inherit;color:var(--ink,#161514);cursor:pointer}' +
    '.dscr b{font-size:15px;font-weight:600}.dscr i{font-style:normal;font-size:10px;font-weight:600;color:var(--amb,#7a5200)}.dscr small{display:block;font-size:12px;color:var(--muted,#8a847c);margin-top:2px}.dscr em{font-style:normal;font-size:20px;font-weight:600}' +
    '.dscn{font-size:13px;color:var(--muted,#8a847c);margin-top:18px}';
  document.head.appendChild(css);

  var tries = 0;
  (function wait() {
    var out = $('out');
    if (!out) { if (tries++ < 120) setTimeout(wait, 150); return; }
    try { new MutationObserver(soon).observe(out, { childList: true, subtree: true }); } catch (e) {}
    soon(); sync();
    setInterval(function () { if (!document.hidden) sync(); }, EVERY);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastOk > 30000) sync(); });
  })();
  window.__disc = { data: function () { return D; }, pct: pctFor, list: list };   // for testing
})();
