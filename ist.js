/*
 * CK Stock Check · IST tab (inter-store transfers)   · ist.js · v1 · 13 Dec 2026
 * Added to the app by index.html as it opens. Talks to Ist.gs through the live-scan door (Api.gs).
 * One ticket = one piece OUT + one piece IN + HSR no. + HIV no. It closes only when all four are there.
 * The store search, Health and Transfers tabs are not touched.
 */
(function () {
  if (window.__istLoaded) return; window.__istLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var ME_KEY = 'ck_ist_me', OLD_DAYS = 2;
  var S = { t: [], staff: [], stores: [], at: 0, loading: false, err: '' };
  var D = null;            // the piece being logged: { dir, code, style, size, mrp, desc, store, id, type, by }
  var WAIT = false;        // waiting for a camera read for IST
  var OPEN_ID = '';        // ticket opened for billing
  var VIEW = false;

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

  // ---------- styles (reuses the app's look)
  var css = document.createElement('style');
  css.textContent =
    '#vIst .actions{margin-top:4px}' +
    '#vIst .ist-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:4px 0 6px}' +
    '#vIst .ist-sum div{background:var(--soft);border-radius:12px;padding:10px 6px;text-align:center}' +
    '#vIst .ist-sum b{display:block;font-size:24px;font-weight:600;letter-spacing:-.02em}' +
    '#vIst .ist-sum small{font-size:9.5px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}' +
    '#vIst .ist-sum .red b{color:var(--bad)}' +
    '#vIst .card{margin-top:14px;padding:14px;border-radius:14px;box-shadow:inset 0 0 0 1.5px var(--ink);background:var(--card)}' +
    '#vIst .card h3{margin:0;font-size:12px;font-weight:700;letter-spacing:.2em}' +
    '#vIst .card .it{font-size:18px;font-weight:600;margin-top:6px}' +
    '#vIst .card .sub{font-size:12.5px;color:var(--muted);margin-top:2px}' +
    '#vIst .q{font-size:10px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:var(--muted);margin:14px 0 6px}' +
    '#vIst .chips{flex-wrap:wrap;overflow:visible;padding-bottom:0}' +
    '#vIst .chip-b{padding:11px 14px}' +
    '#vIst .att{display:block;width:100%;text-align:left;border:0;border-radius:10px;padding:11px 12px;margin-top:6px;background:var(--soft);font:inherit;font-size:13px;color:var(--ink);cursor:pointer}' +
    '#vIst .att.on{background:var(--ink);color:#fff}' +
    '#vIst input.f{width:100%;box-sizing:border-box;height:46px;border:0;border-radius:10px;background:var(--soft);padding:0 12px;font:inherit;font-size:16px;margin-top:6px}' +
    '#vIst .tk{border-bottom:1px solid var(--line);padding:12px 2px}' +
    '#vIst .tk .h{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}' +
    '#vIst .tk .h b{font-size:14px;font-weight:600;letter-spacing:.04em}' +
    '#vIst .tk .ln{font-size:13px;line-height:1.55;margin-top:4px}' +
    '#vIst .tk .ln span{color:var(--muted)}' +
    '#vIst .tk .miss{color:var(--bad);font-weight:600}' +
    '#vIst .tk.old .h b{color:var(--bad)}' +
    '#vIst .tag2{font-size:9px;font-weight:700;letter-spacing:.14em;border-radius:999px;padding:4px 8px;box-shadow:inset 0 0 0 1px currentColor;white-space:nowrap}' +
    '#vIst .tag2.red{color:var(--bad)} #vIst .tag2.ok{color:var(--ok)} #vIst .tag2.amb{color:var(--pot)}' +
    '#vIst .bill{margin-top:10px;padding:12px;border-radius:12px;background:var(--soft)}' +
    '#vIst .bill input.f{background:#fff}' +
    '#vIst .row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '#vIst .lnk{background:none;border:0;padding:10px 0 0;font:inherit;font-size:12.5px;text-decoration:underline;text-underline-offset:3px;color:var(--ink);cursor:pointer;margin-right:16px}' +
    '#vIst .lnk.red{color:var(--bad)}' +
    '#vIst .manual{display:flex;gap:8px;margin-top:8px}#vIst .manual input{flex:1}' +
    '#vIst .manual button{flex:none;height:46px;margin-top:6px;border:0;border-radius:10px;padding:0 14px;background:var(--soft);font:inherit;font-size:11px;font-weight:600;letter-spacing:.14em;cursor:pointer}';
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
      if (VIEW) { ['vStyle', 'vHealth', 'vTransfers'].forEach(function (id) { var x = $(id); if (x) x.classList.add('hide'); }); Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === t); }); draw(); load(); }
    });
    sec.addEventListener('click', onClick);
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
  setInterval(function () { if (VIEW && !document.hidden && !D && Date.now() - S.at > 60000) load(true); }, 30000);

  // ---------- scanning: the app's own camera; its read comes here while WAIT is on
  window.__istTake = function (code) {
    if (!WAIT || !VIEW) return false;
    WAIT = false; take(code); return true;
  };
  function scan(dir) {
    D = { dir: dir, by: ls(ME_KEY) }; WAIT = true; draw();
    var lbl = document.querySelector('label[for=cam]');
    if (lbl) lbl.click(); else { WAIT = false; draw(); }
  }
  function take(code) {
    code = String(code || '').trim(); if (!code) return;
    if (!D) D = { dir: 'OUT', by: ls(ME_KEY) };
    D.code = code; D.style = ''; D.size = ''; D.mrp = ''; D.desc = ''; D.found = false;
    try {
      var r = window.__ck && window.__ck.lookup ? window.__ck.lookup(code) : null;
      if (r && r.state === 'FOUND') { D.found = true; D.style = r.item.style; D.size = r.scannedSize || ''; D.mrp = r.item.mrp || ''; D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · '); D.code = r.barcode || code; }
      else if (r && r.state === 'AMBIG' && r.matches && r.matches.length) { D.amb = r.matches; }
    } catch (e) {}
    // a ticket of the same style waiting for this direction: offer it first
    var want = D.dir === 'OUT' ? 'out' : 'inn';
    var cand = S.t.filter(function (t) { return t.status === 'OPEN' && !t[want]; });
    var same = cand.filter(function (t) { var o = t.out || t.inn; return o && D.style && o.style === D.style; });
    if (same.length === 1) { D.id = same[0].id; D.store = same[0].store; }
    if ($('vIst')) { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); }
    draw();
  }

  // ---------- drawing
  function draw() {
    var el = $('vIst'); if (!el) return;
    var h = '<div class="sec">IST · inter-store<span>' + (S.loading ? '<span class="spin"></span>' : S.at ? 'updated ' + hm(S.at) : '') + '</span></div>';
    if (S.err) h += '<div class="msg bad">' + esc(S.err) + '</div>';
    var open = S.t.filter(function (t) { return t.status === 'OPEN'; });
    var old = open.filter(function (t) { return ageDays(t) >= OLD_DAYS; });
    var outT = S.t.filter(function (t) { return t.out && sameDay(t.out.at); }).length, inT = S.t.filter(function (t) { return t.inn && sameDay(t.inn.at); }).length;
    h += '<div class="ist-sum"><div><b>' + outT + '</b><small>Out today</small></div><div><b>' + inT + '</b><small>In today</small></div><div class="' + (old.length ? 'red' : '') + '"><b>' + open.length + '</b><small>Open' + (old.length ? ' · ' + old.length + ' late' : '') + '</small></div></div>';
    if (D) h += draft(); else {
      h += '<div class="actions"><button class="btn" data-a="scan" data-dir="OUT">↑ SCAN OUT</button><button class="btn" data-a="scan" data-dir="IN">↓ SCAN IN</button></div>';
      h += '<div class="note">OUT = a piece leaving our store. IN = a piece arriving. Scan before handing over / after receiving.</div>';
    }
    // open tickets by store, late first
    if (open.length) {
      h += '<div class="sec">Open tickets<span>tap to add HSR / HIV</span></div>';
      var by = {}; open.forEach(function (t) { (by[t.store] = by[t.store] || []).push(t); });
      Object.keys(by).sort().forEach(function (st) {
        h += '<div class="q">' + esc(st) + ' · ' + by[st].length + '</div>';
        by[st].sort(function (a, b) { return ageDays(b) - ageDays(a); }).forEach(function (t) { h += tk(t); });
      });
    } else if (S.at && !S.err) h += '<div class="empty">No open tickets — all transfers are closed. ✓</div>';
    var closed = S.t.filter(function (t) { return t.status !== 'OPEN'; }).sort(function (a, b) { return b.closedMs - a.closedMs; });
    if (closed.length) h += '<details class="dtl"><summary>Closed · last 7 days <span>' + closed.length + '</span></summary>' + closed.map(tk).join('') + '</details>';
    h += '<div class="foot">Every ticket closes only with: Out scan · In scan · HSR no. · HIV no. Full log: Google Sheet → tab “IST Log”.</div>';
    el.innerHTML = h;
  }
  function piece(p) { return p ? '<b>' + esc(p.style || p.barcode) + '</b> · ' + esc(p.size || '?') + ' <span>· ' + esc(p.by) + ', ' + day(p.at) + ' ' + hm(p.at) + '</span>' : ''; }
  function tk(t) {
    var openT = t.status === 'OPEN', a = ageDays(t), miss = missing(t);
    var tag = t.status === 'CLOSED' ? '<span class="tag2 ok">CLOSED</span>' : t.status === 'CANCELLED' ? '<span class="tag2">CANCELLED</span>' : a >= OLD_DAYS ? '<span class="tag2 red">' + a + ' DAYS</span>' : '<span class="tag2 amb">OPEN</span>';
    var h = '<div class="tk' + (openT && a >= OLD_DAYS ? ' old' : '') + '"><div class="h" data-a="tk" data-id="' + esc(t.id) + '"><b>' + esc(t.id) + ' · ' + esc(t.type) + (openT ? '' : ' · ' + esc(t.store)) + '</b>' + tag + '</div>';
    h += '<div class="ln">↑ Out: ' + (t.out ? piece(t.out) : '<span class="miss">waiting</span>') + '<br>↓ In: ' + (t.inn ? piece(t.inn) : '<span class="miss">waiting</span>') +
      '<br>HSR: ' + (t.hsr ? esc(t.hsr) : '<span class="miss">—</span>') + ' &nbsp;·&nbsp; HIV: ' + (t.hiv ? esc(t.hiv) : '<span class="miss">—</span>') + '</div>';
    if (openT && OPEN_ID === t.id) {
      h += '<div class="bill"><div class="row2"><input class="f" id="ist-hsr" inputmode="numeric" placeholder="HSR (e.g. 306)" value="' + esc(t.hsr) + '"><input class="f" id="ist-hiv" inputmode="numeric" placeholder="HIV (e.g. 4626)" value="' + esc(t.hiv) + '"></div>' +
        '<div class="note">Type only the digits — K07HSR / K07HIV is added.</div>' + who() +
        '<button class="pbtn" data-a="bill" data-id="' + esc(t.id) + '">Save bill numbers</button>' +
        (!t.out || !t.inn ? '<button class="lnk" data-a="addp" data-id="' + esc(t.id) + '" data-dir="' + (t.out ? 'IN' : 'OUT') + '">Scan the ' + (t.out ? 'IN' : 'OUT') + ' piece</button>' : '') +
        '<button class="lnk" data-a="wa" data-id="' + esc(t.id) + '">WhatsApp reminder</button>' +
        '<button class="lnk red" data-a="cancel" data-id="' + esc(t.id) + '">Cancel ticket</button></div>';
    } else if (openT) h += '<div class="ln miss" style="font-weight:500">Missing: ' + miss.join(' · ') + '</div>';
    return h + '</div>';
  }
  function who() {
    var me = (D && D.by) || ls(ME_KEY);
    return '<div class="q">Your name</div><div class="chips">' + S.staff.map(function (n) { return '<button class="chip-b' + (n === me ? ' on' : '') + '" data-a="me" data-v="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>';
  }
  function draft() {
    var h = '<div class="card"><h3>' + (D.dir === 'OUT' ? '↑ OUT · leaving our store' : '↓ IN · arriving at our store') + '</h3>';
    if (!D.code) {
      h += '<div class="sub" style="margin-top:8px">' + (WAIT ? 'Scanner open — point at the barcode.' : 'Scan, or type the barcode:') + '</div>' +
        '<div class="manual"><input class="f" id="ist-code" inputmode="numeric" placeholder="Full barcode"><button data-a="code">OK</button></div>' +
        '<div class="actions"><button class="btn" data-a="rescan">SCAN</button><button class="btn ghost" data-a="x">CANCEL</button></div></div>';
      return h;
    }
    h += '<div class="it">' + esc(D.style || D.code) + (D.size ? ' · ' + esc(D.size) : '') + '</div><div class="sub">' + esc(D.found ? (D.desc || '') + (D.mrp ? ' · ₹' + Number(D.mrp).toLocaleString('en-IN') : '') + ' · ' + D.code : 'Not in our stock list · barcode ' + D.code) + '</div>';
    if (!D.found) h += '<div class="row2"><input class="f" id="ist-style" placeholder="Style code" value="' + esc(D.style) + '"><input class="f" id="ist-size" placeholder="Size" value="' + esc(D.size) + '"></div>';
    var want = D.dir === 'OUT' ? 'out' : 'inn';
    h += '<div class="q">Store</div><div class="chips">' + S.stores.map(function (s) { return '<button class="chip-b' + (s === D.store ? ' on' : '') + '" data-a="store" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
      '<button class="chip-b' + (D.other ? ' on' : '') + '" data-a="other">+ Other</button></div>';
    if (D.other) h += '<input class="f" id="ist-store" placeholder="Store name" value="' + esc(D.store && S.stores.indexOf(D.store) < 0 ? D.store : '') + '">';
    if (D.store) {
      var cand = S.t.filter(function (t) { return t.status === 'OPEN' && t.store === D.store && !t[want]; });
      h += '<div class="q">Which ticket?</div>';
      cand.forEach(function (t) { var o = t.out || t.inn; h += '<button class="att' + (D.id === t.id ? ' on' : '') + '" data-a="att" data-v="' + esc(t.id) + '">' + esc(t.id) + ' · ' + (o ? (t.out ? 'our ' : 'their ') + esc(o.style) + ' ' + esc(o.size) + (t.out ? ' went out ' : ' came in ') + day(o.at) : esc(t.type)) + '</button>'; });
      h += '<button class="att' + (!D.id ? ' on' : '') + '" data-a="att" data-v="">+ New ticket</button>';
      if (!D.id) {
        var ty = D.type || (D.dir === 'IN' ? 'WE' : 'THEY');
        h += '<div class="q">Who asked?</div><div class="chips"><button class="chip-b' + (ty === 'WE' ? ' on' : '') + '" data-a="type" data-v="WE">We requested</button><button class="chip-b' + (ty === 'THEY' ? ' on' : '') + '" data-a="type" data-v="THEY">They requested</button></div>';
      }
    }
    h += who();
    h += '<button class="pbtn" data-a="save"' + (D.saving ? ' disabled' : '') + '>' + (D.saving ? '<span class="spin"></span>Saving' : 'Save ' + D.dir) + '</button>' +
      '<button class="lnk" data-a="x">Cancel</button>' + (D.msg ? '<div class="msg bad">' + esc(D.msg) + '</div>' : '') + '</div>';
    return h;
  }

  // ---------- taps
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id');
    if (a === 'scan') return scan(b.getAttribute('data-dir'));
    if (a === 'rescan') { WAIT = true; var l = document.querySelector('label[for=cam]'); if (l) l.click(); return; }
    if (a === 'code') { var c = $('ist-code'); if (c && c.value.trim()) { WAIT = false; take(c.value.trim()); } return; }
    if (a === 'x') { D = null; WAIT = false; draw(); return; }
    if (a === 'store') { keep(); D.store = v; D.other = false; D.id = ''; draw(); return; }
    if (a === 'other') { keep(); D.other = true; D.store = ''; D.id = ''; draw(); setTimeout(function () { var s = $('ist-store'); if (s) s.focus(); }, 30); return; }
    if (a === 'att') { keep(); D.id = v; draw(); return; }
    if (a === 'type') { keep(); D.type = v; draw(); return; }
    if (a === 'me') { ls(ME_KEY, v); if (D) { keep(); D.by = v; } Array.prototype.forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); return; }
    if (a === 'save') return save();
    if (a === 'tk') { OPEN_ID = OPEN_ID === id ? '' : id; draw(); return; }
    if (a === 'bill') return bill(id, b);
    if (a === 'addp') { var t = find(id); D = { dir: b.getAttribute('data-dir'), by: ls(ME_KEY), store: t && t.store, id: id }; WAIT = true; OPEN_ID = ''; draw(); var l2 = document.querySelector('label[for=cam]'); if (l2) l2.click(); return; }
    if (a === 'wa') return remind(id);
    if (a === 'cancel') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to cancel ' + id; return; }
      call('istCancel', [pin(), id, ls(ME_KEY)]).then(function (r) { if (r && r.ok) { OPEN_ID = ''; load(true); } else alertMsg(r); }, alertMsg);
    }
  }
  function keep() {                                     // keep typed values across redraws
    if (!D) return;
    var s = $('ist-style'), z = $('ist-size'), st = $('ist-store');
    if (s) D.style = s.value.trim().toUpperCase(); if (z) D.size = z.value.trim().toUpperCase(); if (st && D.other) D.store = st.value.trim();
  }
  function find(id) { for (var i = 0; i < S.t.length; i++) if (S.t[i].id === id) return S.t[i]; return null; }
  function alertMsg(r) { S.err = (r && (r.message || r.error)) || 'Could not save — try again.'; draw(); }
  function save() {
    keep(); D.msg = '';
    if (!D.store) D.msg = 'Choose the store.'; else if (!D.by) D.msg = 'Tap your name.';
    if (D.msg) { draw(); return; }
    D.saving = true; draw();
    var p = { dir: D.dir, id: D.id || '', store: D.store, type: D.type || (D.dir === 'IN' ? 'WE' : 'THEY'), style: D.style, barcode: D.code, size: D.size, mrp: D.mrp, by: D.by };
    call('istScan', [pin(), p]).then(function (r) {
      if (!r || !r.ok) { D.saving = false; D.msg = (r && (r.message || r.error)) || 'Not saved.'; draw(); return; }
      var t = r.ticket; D = null;
      var i = S.t.map(function (x) { return x.id; }).indexOf(t.id); if (i >= 0) S.t[i] = t; else S.t.unshift(t);
      OPEN_ID = t.status === 'OPEN' && t.out && t.inn ? t.id : '';
      S.err = ''; draw();
      var el = $('vIst'), m = document.createElement('div'); m.className = 'msg ok'; m.style.display = 'block';
      m.textContent = '✓ Saved · ' + t.id + (t.status === 'CLOSED' ? ' · CLOSED' : ' · still needs: ' + missing(t).join(', '));
      el.insertBefore(m, el.children[2]); setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 6000);
      load(true);
    }, function (e) { D.saving = false; D.msg = 'Not saved — ' + (e && e.message || e); draw(); });
  }
  function bill(id, btn) {
    var hsr = ($('ist-hsr') || {}).value || '', hiv = ($('ist-hiv') || {}).value || '', me = ls(ME_KEY);
    if (!me) { S.err = 'Tap your name first.'; draw(); return; }
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Saving';
    call('istBill', [pin(), id, hsr, hiv, me]).then(function (r) {
      if (!r || !r.ok) { btn.disabled = false; btn.textContent = 'Save bill numbers'; alertMsg(r); return; }
      var t = r.ticket, i = S.t.map(function (x) { return x.id; }).indexOf(t.id); if (i >= 0) S.t[i] = t;
      if (t.status === 'CLOSED') OPEN_ID = ''; S.err = ''; draw();
    }, function (e) { btn.disabled = false; alertMsg({ error: e && e.message }); });
  }
  function remind(id) {
    var t = find(id); if (!t) return;
    var o = t.out, i = t.inn, msg = 'Hi Team ' + t.store + ', this is CK Sarath City. Following up on our transfer ' + t.id + ':\n';
    if (o) msg += '• We sent ' + o.style + ' size ' + o.size + ' on ' + day(o.at) + '.\n';
    if (i) msg += '• We received ' + i.style + ' size ' + i.size + ' on ' + day(i.at) + '.\n';
    msg += !o ? '• Our replacement piece is pending from our side — will send shortly.\n' : !i ? '• Still waiting for the replacement piece from your side. Please send it.\n' : '• Please complete the exchange in the system.\n';
    msg += 'Thanks!';
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
  }
})();
