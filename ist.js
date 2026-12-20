/*
 * CK Stock Check · IST tab · ist.js · v3.3.0 · 18 Dec 2026
 * v3.3.0: a done IST stops showing on Search once it is no longer news: the stock list already counts it (ours for
 *         a sent piece, Pan-India for a received one), or it cancels out (36 sent to GVK + 36 back from GVK), or 3 days.
 *         Tab bar more solid; the page scrolls far enough that the last Ask button clears the bar.
 * v3.2.0: HOW MANY? On Send / Receive, tap 1 · 2 · 3 · 4 under the piece — one scan saves that many of the same barcode
 *         (3 asked → 3 sent in one go). A line that got more than it sent now says “Send 2 more” before the bill.
 * v3.1.0: MORE THAN ONE PIECE OF A SIZE. Search → Ask: each tap adds one more piece (✓ ×2, ✓ ×3), up to what that
 *         store shows; one more tap clears it (Undo). The Ask card has − / + per size. The line shows "42 ×3 coming".
 *         Receiving / sending the 2nd and 3rd piece with the SAME barcode on that line no longer stops at
 *         "already scanned" — only a real double scan (more pieces than the line needs) still asks.
 * v3.0.5: a piece already RECEIVED from a store (even on a Done IST) now shows on Search for 3 days — the Ask button
 *         reads "Received", the Ask card warns, and the hold note says it is with us — because that store's stock
 *         list still counts it until the next upload. Warned, never blocked.
 * v3.0.4: any order works — a replacement of another style/size fills the piece that was asked for (line no longer
 *         stuck on “coming”); no dead end when the “For whom?” choice is skipped.
 * v3.0.3: error-proofing — a retried save keeps its line; Remove also clears saves stuck behind it; no Try again on a
 *         line the sheet never got; no remove/cancel while a line is still saving.
 * v3.0.2: after a reopen with a save still waiting, the list now loads from the sheet (was blank).
 * v3.0.1: fix "Ticket tmp… not found" — a piece saved while its line is still saving keeps its line.
 * Talks to Ist.gs v2.2 + IstContacts.gs + IstExtra.gs (v2.3 add-on) through the live-scan door (Api.gs).
 *
 * v3 = "done in seconds". Built around the paper register: every IST is a line — WHO · STORE · PIECE · next step.
 *   · No tickets to pick. A scan finds its request by itself; if it can't, ONE plain question: "Rohini's S from Banjara?"
 *   · Instant save: ✓ shows at once, the sheet is written in the background; weak signal = kept on the phone, sent later.
 *   · No double taps: mistakes are undone with the 5-second Undo bar.
 *   · Your name once per phone (chip at the top to switch). "Yours" first.
 *   · Call the store's people by name; tapping Call also fills "confirmed by".
 *   · Live hold on Search: "coming for Rohini's customer" · "sent out" · "Rohini already asked Banjara for this".
 *   · Replacement: any style / any category; only the TOTAL value must match (warned, never blocked).
 *   · Book Porter: copies the trip line and opens Porter.  · Today strip = the evening check (+ copy for the register).
 *   · Customer name/phone dropped.  · Manager: fresh start (clear all open).
 */
(function () {
  if (window.__istLoaded) return; window.__istLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var ME_KEY = 'ck_ist_me', BASK_KEY = 'ck_ist_basket', Q_KEY = 'ck_ist_q3', TMP_KEY = 'ck_ist_tmp3';
  var PORTER_URL = 'https://porter.in/';
  var S = { t: [], staff: [], stores: [], phones: {}, contacts: null, v23: false,
    set: { store: 'our store', prefix: 'K07', sr: 'HSR', iv: 'HIV', late: 2, mode: 'BILLED', manager: '' }, at: 0, loading: false, err: '' };
  var D = null, R = null, BASK = readBask(), Q = readJ(Q_KEY, []), TMP = readJ(TMP_KEY, {});
  var WAIT = false, VIEW = false, OPEN_ID = '', BV = {}, PICKME = false, TODAY = false, ADDC = null, PUMP = false, TOAST = null;

  // ---------- small helpers
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return ''; } }
  function readJ(k, d) { try { var v = JSON.parse(ls(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }
  function me() { return ls(ME_KEY); }
  function hm(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function day(ms) { var d = new Date(ms); return d.getDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()]; }
  function when(ms) { return !ms ? '' : sameDay(ms) ? hm(ms) : day(ms); }
  function sameDay(ms) { return !!ms && new Date(ms).toDateString() === new Date().toDateString(); }
  function ageDays(t) { return Math.floor((Date.now() - (t.openedMs || Date.now())) / 864e5); }
  function rs(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : 0; }
  function inr(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function tail(b) { b = String(b || ''); return b ? '…' + b.slice(-5) : ''; }
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function tel(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
  function idx() { try { return window.__ck && window.__ck.idx ? window.__ck.idx() : null; } catch (e) { return null; } }
  function find(id) { id = TMP[id] || id; for (var i = 0; i < S.t.length; i++) if (S.t[i].id === id) return S.t[i]; return null; }
  function first(n) { return String(n || '').trim().split(' ')[0]; }
  function fresh(at) { var ms = Number(at) || Date.parse(at) || 0; return ms > 0 && Date.now() - ms < 3 * 864e5; }   // before the next stock upload

  // ---------- v3.3.0 · is a done IST piece still news? (Search hold note + "Received" on Ask)
  // A done piece stops showing as soon as ANY of these is true:
  //   · the stock list that counts it is newer than the scan (ours for a sent piece, Pan-India for a received one)
  //   · it is cancelled out: a piece of the same style + size went the other way with the same store (36 sent, 36 back)
  //   · 3 days have passed (the old rule — the safety net)
  var MON3 = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  function msOf(at) { return Number(at) || Date.parse(at) || 0; }
  function day0(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dateIn(s) {                                  // "14 Dec", "16-Dec-2026", "16/12/2026" → ms, else 0
    s = String(s || ''); var m = s.match(/\b(\d{1,2})[\s\-\/.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:[\s\-,']*(\d{4}|\d{2})\b)?/i), y, d;
    if (m) { y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000; d = new Date(y, MON3.indexOf(m[2].toLowerCase()), +m[1]); if (!m[3] && d.getTime() > Date.now() + 864e5) d.setFullYear(y - 1); return d.getTime(); }
    m = s.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/);
    if (m) { y = +m[3]; if (y < 100) y += 2000; d = new Date(y, +m[2] - 1, +m[1]); return isNaN(d.getTime()) ? 0 : d.getTime(); }
    return 0;
  }
  var FP = { ix: null, since: 0, day: 0 };
  function ourList() {                                  // when did THIS phone's stock list last change, and the report's own date
    var I = idx(); if (!I || !I.skus) return FP;
    if (I === FP.ix) return FP;
    var n = 0; for (var i = 0; i < I.skus.length; i++) n += Number(I.skus[i][4]) || 0;
    var fp = I.skus.length + ':' + n + ':' + String(I.status || ''), was = readJ('ck_ist_stockfp', null), since = 0;
    if (was && was.fp === fp) since = was.since || 0;
    else { since = was ? Date.now() : 0; ls('ck_ist_stockfp', JSON.stringify({ fp: fp, since: since })); }   // first ever look: unknown (0)
    FP = { ix: I, since: since, day: dateIn(I.status) };
    return FP;
  }
  function panDay() { var h = document.querySelector('#out #pan'); var m = h && /PAN[\s-]*INDIA[^0-9A-Za-z]*([0-9]{1,2}\s*[A-Za-z]{3}[A-Za-z]*\s*[0-9]{0,4})/i.exec(h.textContent || ''); return m ? dateIn(m[1]) : 0; }
  function counted(p) {                                 // true = the stock list that matters already shows this move
    var at = msOf(p.at); if (!at) return false;
    if (p.dir === 'IN') { var pd = panDay(); return !!pd && day0(pd) > day0(at); }
    var o = ourList(); return (o.since > at) || (!!o.day && day0(o.day) > day0(at));
  }
  function evened() {                                   // done pieces cancelled out by the same style + size going the other way
    var by = {}, hide = [];
    S.t.forEach(function (t) {
      if (t.status === 'CANCELLED') return;
      live(t).forEach(function (p) {
        if (p.dir === 'IN' ? p.state !== 'DONE' : t.status === 'OPEN') return;   // only pieces that really moved
        var k = norm(t.store) + '|' + p.style + '|' + String(p.size).toUpperCase();
        (by[k] = by[k] || { IN: [], OUT: [] })[p.dir === 'IN' ? 'IN' : 'OUT'].push(p);
      });
    });
    Object.keys(by).forEach(function (k) { var g = by[k], n = Math.min(g.IN.length, g.OUT.length); hide = hide.concat(g.IN.slice(0, n), g.OUT.slice(0, n)); });
    return hide;
  }

  // ---------- one IST = one register line
  function live(t) { return (t.pieces || []).filter(function (p) { return p.state !== 'CANCELLED'; }); }
  function outs(t) { return live(t).filter(function (p) { return p.dir === 'OUT'; }); }
  function ins(t) { return live(t).filter(function (p) { return p.dir === 'IN'; }); }
  function got(t) { return ins(t).filter(function (p) { return p.state === 'DONE'; }); }
  function waiting(t) { return ins(t).filter(function (p) { return p.state === 'WAITING'; }); }
  function isWe(t) { return t.type !== 'They requested'; }
  function open() { return S.t.filter(function (t) { return t.status === 'OPEN'; }); }
  function themOf(t) { var a = String(t && t.them || '').split(' · ').filter(Boolean); return a[a.length - 1] || ''; }
  function ownerOf(t) { return isWe(t) ? (t.openedBy || '') : (t.openedBy || ''); }
  function needsOut(t) { return t.status === 'OPEN' && isWe(t) && outs(t).length < Math.max(1, ins(t).length) && !gapOver(t); }
  function needsIn(t) { return t.status === 'OPEN' && (waiting(t).length > 0 || (!isWe(t) && ins(t).length < 1)); }
  function billsDone(t) { return !!(t.outBill && t.inBill); }
  function totals(t, extra) {
    var o = outs(t).slice(), i = ins(t).slice();
    if (extra) { if (extra.fill) i = i.filter(function (p) { return String(p.n) !== String(extra.fill); }); (extra.dir === 'OUT' ? o : i).push(extra); }
    var sum = function (a) { return a.reduce(function (s, p) { return s + rs(p.mrp); }, 0); };
    return { no: o.length, ni: i.length, out: sum(o), inn: sum(i), unknown: o.concat(i).some(function (p) { return !rs(p.mrp); }) };
  }
  /** we asked for more pieces than we have sent, and the value is not matched yet → how many still to send */
  function short(t) { return t.status === 'OPEN' && isWe(t) && outs(t).length && !gapOver(t) ? Math.max(0, ins(t).length - outs(t).length) : 0; }
  function gapOver(t) { var x = totals(t); return x.no && x.ni && !x.unknown && x.out >= x.inn; }
  function priceGap(t) { var x = totals(t); return x.no && x.ni && !x.unknown && !waiting(t).length && x.out !== x.inn ? x : null; }
  function next(t) {                                   // the ONE next step of a line
    if (t.status !== 'OPEN') return null;
    if (isWe(t) && !outs(t).length) return { a: 'out', label: '↑ Send our piece' };
    if (waiting(t).length) return { a: 'in', label: '↓ Receive', soft: true };
    if (short(t)) return { a: 'out', label: '↑ Send ' + short(t) + ' more' };
    if (!isWe(t) && !ins(t).length) return { a: 'in', label: '↓ Receive their piece', soft: true };
    if (!billsDone(t)) return { a: 'bill', label: 'Add bill no.' };
    return null;
  }
  function stateText(t) {
    if (t.status === 'CLOSED') return ['Done', 'ok'];
    if (t.status === 'CANCELLED') return ['Cancelled', 'grey'];
    if (t.pending) return ['Saving…', 'grey'];
    var a = ageDays(t), late = a >= (S.set.late || 2);
    if (isWe(t) && !outs(t).length) return [late ? a + ' days · send' : 'Send ours', late ? 'red' : ''];
    if (waiting(t).length) return [late ? a + ' days · coming' : 'Coming', late ? 'red' : ''];
    if (short(t)) return ['Send ' + short(t) + ' more', 'red'];
    if (!isWe(t) && !ins(t).length) return [late ? a + ' days · theirs due' : 'Theirs due', late ? 'red' : ''];
    if (!billsDone(t)) return ['Bill pending', 'red'];
    return ['Open', ''];
  }

  // ---------- people at other stores (IstContacts) — Call by name
  function contactsOf(store) {
    var out = [], k, seen = {};
    if (S.contacts) for (k in S.contacts) if (norm(k) === norm(store)) S.contacts[k].forEach(function (c) { var d = String(c.phone).replace(/\D/g, '').slice(-10); if (!seen[d]) { seen[d] = 1; out.push(c); } });
    for (k in S.phones) if (norm(k) === norm(store)) { var d2 = String(S.phones[k]).replace(/\D/g, '').slice(-10); if (!seen[d2]) out.push({ name: '', phone: S.phones[k] }); }
    return out;
  }
  function namesAt(store) {
    var n = {}, list = [];
    contactsOf(store).forEach(function (c) { if (c.name) n[c.name] = 1; });
    S.t.forEach(function (t) { if (norm(t.store) === norm(store)) String(t.them || '').split(' · ').forEach(function (x) { x = x.trim(); if (x) n[x] = 1; }); });
    for (var k in n) list.push(k);
    return list.slice(0, 8);
  }
  function callChips(store, setThem) {
    var cs = contactsOf(store);
    if (!cs.length) return '';
    return '<div class="chips">' + cs.map(function (c) {
      return '<a class="chip call" href="' + esc(tel(c.phone)) + '"' + (setThem && c.name ? ' data-a="callset" data-v="' + esc(c.name) + '"' : '') + '>📞 ' + esc(c.name || 'Store') + '</a>';
    }).join('') + '</div>';
  }
  function storesByUse() {
    var n = {}; S.stores.forEach(function (s) { n[s] = 0; });
    S.t.forEach(function (t) { n[t.store] = (n[t.store] || 0) + 1; });
    return Object.keys(n).filter(Boolean).sort(function (a, b) { return n[b] - n[a]; });
  }

  // ---------- basket (sizes asked from another store, from Search)
  function readBask() { var b = readJ(BASK_KEY, null); return b && b.store && b.items && b.items.length ? b : { store: '', items: [] }; }
  function saveBask() { ls(BASK_KEY, BASK.items.length ? JSON.stringify(BASK) : null); bar(); markAsks(); }
  function inBask(store, style, size) { return nBask(store, style, size) > 0; }
  function nBask(store, style, size) { return norm(BASK.store) !== norm(store) ? 0 : BASK.items.filter(function (x) { return x.style === style && String(x.size) === String(size); }).length; }
  /** ["42","42","44"] → "42 ×2, 44" */
  function sizesTxt(a) { var c = {}, o = []; a.forEach(function (z) { z = String(z); if (!c[z]) { c[z] = 0; o.push(z); } c[z]++; }); return o.map(function (z) { return c[z] > 1 ? z + ' ×' + c[z] : z; }).join(', '); }
  function itemFor(style, size) {
    var I = idx(), it = { style: style, size: size, barcode: '', mrp: '', desc: '' };
    if (I) {
      var s = I.styles[String(style).toUpperCase()];
      if (s) { it.mrp = rs(s.mrp) || ''; it.desc = [s.desc, s.colour].filter(Boolean).join(' · '); }
      for (var i = 0; i < I.skus.length; i++) if (I.skus[i][0] === style && String(I.skus[i][1]) === String(size)) { it.barcode = String(I.skus[i][2]); break; }
    }
    return it;
  }
  /** open requests (any teammate) already waiting for this style + size at this store */
  function askedFor(store, style, size) {
    var hits = [];
    open().forEach(function (t) {
      if (norm(t.store) !== norm(store)) return;
      waiting(t).forEach(function (p) { if (p.style === style && String(p.size) === String(size)) hits.push({ id: t.id, by: p.reqBy || t.openedBy, at: p.reqAt || t.openedMs }); });
    });
    var even = evened();
    S.t.forEach(function (t) {                         // already received from this store — their stock list still counts it
      if (t.status === 'CANCELLED' || norm(t.store) !== norm(store)) return;
      got(t).forEach(function (p) { if (p.style === style && String(p.size) === String(size) && fresh(p.at) && !counted(p) && even.indexOf(p) < 0) hits.push({ id: t.id, by: p.by || t.openedBy, at: p.at, got: true }); });
    });
    return hits;
  }

  // ---------- keep the bottom tab bar reachable (kept from v2)
  function typingBox() { var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'cam'); }
  function barBack() { if (!typingBox()) document.body.classList.remove('typing'); }
  function letGo() { var a = document.activeElement, el = $('vIst'); if (a && el && el.contains(a) && a.blur) a.blur(); }
  document.addEventListener('focusout', function () { setTimeout(barBack, 350); }, true);
  document.addEventListener('touchstart', barBack, { passive: true, capture: true });
  window.addEventListener('scroll', barBack, { passive: true });
  window.addEventListener('pageshow', barBack);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { setTimeout(barBack, 300); pump(); } });
  window.addEventListener('online', function () { pump(); });
  setInterval(function () { if (VIEW) barBack(); }, 1500);

  // ---------- styles
  var css = document.createElement('style');
  css.textContent =
    '#vIst{--gl:rgba(255,255,255,.58);--gl2:rgba(255,255,255,.8);--edge:rgba(255,255,255,.95);--hair:rgba(22,21,20,.08)}' +
    '#vIst .glass,#istBar,#istToast{background:var(--gl,rgba(255,255,255,.62));-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border-radius:24px;box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.08)}' +
    '#vIst .back{display:inline-block;background:none;border:0;padding:0 0 8px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer}' +
    '#vIst .hd{display:flex;justify-content:space-between;align-items:center;margin:0 4px 12px}' +
    '#vIst .hd b{font-size:28px;font-weight:600;letter-spacing:-.03em;line-height:1}' +
    '#vIst .who{border:0;border-radius:999px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);font:inherit;font-size:14px;font-weight:600;padding:9px 14px;color:var(--ink);cursor:pointer}' +
    '#vIst .who small{font-weight:400;color:var(--muted)}' +
    '#vIst .today{display:flex;gap:4px;padding:6px;margin-bottom:10px;cursor:pointer}' +
    '#vIst .today div{flex:1;text-align:center;padding:8px 0;border-radius:18px}' +
    '#vIst .today div.red{background:var(--bad-bg)} #vIst .today div.red b{color:var(--bad)}' +
    '#vIst .today b{display:block;font-size:21px;font-weight:600;letter-spacing:-.02em} #vIst .today small{font-size:10.5px;color:var(--muted)}' +
    '#vIst .two{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}' +
    '#vIst .big{border:0;border-radius:22px;padding:18px 10px;font:inherit;font-size:16px;font-weight:600;background:var(--ink);color:#fff;cursor:pointer;touch-action:manipulation}' +
    '#vIst .big.alt{background:var(--gl2);color:var(--ink);box-shadow:inset 0 0 0 .5px var(--hair)}' +
    '#vIst .big small{display:block;font-size:11px;font-weight:400;opacity:.7;margin-top:2px}' +
    '#vIst .card{padding:18px;margin-bottom:10px}' +
    '#vIst .kick{font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--muted);text-transform:uppercase}' +
    '#vIst .it{font-size:21px;font-weight:600;letter-spacing:-.01em;margin-top:6px}' +
    '#vIst .meta{font-size:13px;color:var(--muted);margin-top:2px;line-height:1.45}' +
    '#vIst .edit{border:0;background:none;color:var(--ink);font:inherit;font-size:13px;font-weight:500;text-decoration:underline;text-underline-offset:3px;padding:0 0 0 6px;cursor:pointer}' +
    '#vIst .q{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:14px 0 6px}' +
    '#vIst .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}' +
    '#vIst .chip{border:0;border-radius:999px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);font:inherit;font-size:14px;font-weight:500;padding:10px 14px;color:var(--ink);cursor:pointer;text-decoration:none;touch-action:manipulation;line-height:1.2}' +
    '#vIst .chip.on{background:var(--ink);color:#fff;box-shadow:none}' +
    '#vIst .chip.call{background:var(--ok-bg);color:var(--ok);box-shadow:none;font-weight:600}' +
    '#vIst .chip.wide{display:block;width:100%;text-align:left;border-radius:16px;padding:13px 14px}' +
    '#vIst .chip.wide span{color:var(--muted);font-weight:400}' +
    '#vIst input.f{width:100%;box-sizing:border-box;height:46px;border:0;border-radius:16px;background:var(--gl2);box-shadow:inset 0 0 0 .5px var(--hair);padding:0 14px;font:inherit;font-size:16px;margin-top:8px;color:var(--ink)}' +
    '#vIst input.f:focus{outline:0;box-shadow:inset 0 0 0 1.5px var(--ink)}' +
    '#vIst .row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '#vIst .lab{font-size:11px;color:var(--muted);margin:8px 0 -4px 4px}' +
    '#vIst .tog{display:inline-flex;padding:3px;border-radius:999px;background:rgba(22,21,20,.05);margin-top:10px}' +
    '#vIst .tog button{border:0;background:none;font:inherit;font-size:13px;font-weight:500;padding:8px 13px;border-radius:999px;color:var(--muted);cursor:pointer;white-space:nowrap}' +
    '#vIst .tog button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '#vIst .pchk{margin-top:12px;padding:11px 14px;border-radius:16px;font-size:13px;line-height:1.45}' +
    '#vIst .pchk.ok{background:var(--ok-bg);color:var(--ok)} #vIst .pchk.amb{background:var(--pot-bg);color:var(--pot)} #vIst .pchk.bad{background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .cta{display:block;width:100%;height:56px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:16px;font-weight:600;margin-top:16px;cursor:pointer;text-align:center;line-height:56px;text-decoration:none;touch-action:manipulation}' +
    '#vIst .cta:active,#vIst .big:active,#vIst .chip:active{transform:scale(.97)}' +
    '#vIst .ghost{display:block;width:100%;border:0;background:none;color:var(--muted);font:inherit;font-size:14px;font-weight:500;padding:12px 0 2px;cursor:pointer}' +
    '#vIst .err{margin:0 0 12px;padding:11px 14px;border-radius:16px;font-size:13px;background:var(--bad-bg);color:var(--bad)}' +
    '#vIst .err button{border:0;border-radius:999px;background:var(--bad);color:#fff;font:inherit;font-size:12px;font-weight:600;padding:8px 12px;margin:8px 6px 0 0;cursor:pointer}' +
    '#vIst .err button.l{background:none;color:var(--bad);text-decoration:underline}' +
    '#vIst .manual{display:flex;gap:8px}#vIst .manual input{flex:1}' +
    '#vIst .manual button{flex:none;height:46px;margin-top:8px;border:0;border-radius:16px;padding:0 18px;background:var(--ink);color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
    '#vIst .sh{display:flex;justify-content:space-between;align-items:baseline;margin:22px 6px 8px}' +
    '#vIst .sh b{font-size:17px;font-weight:600;letter-spacing:-.01em} #vIst .sh span{font-size:12px;color:var(--muted)}' +
    '#vIst .tk{padding:14px 16px;margin-bottom:8px}' +
    '#vIst .tk .h{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}' +
    '#vIst .tk .h b{font-size:16px;font-weight:600} #vIst .tk .h b span{font-weight:400;color:var(--muted)}' +
    '#vIst .pc{display:flex;gap:6px;align-items:baseline;font-size:13px;line-height:1.5;padding:2px 0}' +
    '#vIst .pc i{font-style:normal;flex:none;width:14px;color:var(--muted)}' +
    '#vIst .pc .x{flex:1;min-width:0} #vIst .pc span{color:var(--muted)} #vIst .pc.wait b{color:var(--pot)}' +
    '#vIst .pc .rm{flex:none;border:0;background:none;color:var(--muted);font:inherit;font-size:16px;padding:0 4px;cursor:pointer}' +
    '#vIst .tag2{font-size:11px;font-weight:600;border-radius:999px;padding:4px 10px;white-space:nowrap;background:var(--pot-bg);color:var(--pot)}' +
    '#vIst .tag2.red{background:var(--bad-bg);color:var(--bad)} #vIst .tag2.ok{background:var(--ok-bg);color:var(--ok)} #vIst .tag2.grey{background:rgba(22,21,20,.05);color:var(--muted)}' +
    '#vIst .nact{display:inline-block;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:13px;font-weight:600;padding:10px 16px;margin-top:10px;cursor:pointer;touch-action:manipulation}' +
    '#vIst .nact.soft{background:var(--gl2);color:var(--ink);box-shadow:inset 0 0 0 .5px var(--hair)}' +
    '#vIst .num{font-size:11px;color:var(--muted);margin-top:6px}' +
    '#vIst .miss{color:var(--bad);font-weight:500}' +
    '#vIst .links{display:flex;flex-wrap:wrap;gap:2px;justify-content:center;padding-top:8px}' +
    '#vIst .lnk{background:none;border:0;padding:8px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;text-decoration:none}' +
    '#vIst .lnk.red{color:var(--bad)} #vIst .lnk.grn{color:var(--ok);font-weight:600} #vIst .lnk.ink{color:var(--ink);font-weight:600}' +
    '#vIst .foot{font-size:12px;color:var(--muted);margin:18px 6px 0;line-height:1.5}' +
    '#vIst details.dtl{margin-top:14px} #vIst details.dtl summary{font-size:14px;font-weight:600;margin:0 6px 8px;cursor:pointer}' +
    // Search screen: Ask buttons, hold note
    '.ist-ask{flex:none;margin-left:10px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-size:11px;font-weight:600;letter-spacing:.04em;padding:7px 12px;cursor:pointer;touch-action:manipulation}' +
    '.ist-ask.on{background:var(--ok)} .ist-ask.sw{background:var(--pot)}' +
    '#istHold{margin:10px 0;padding:11px 14px;border-radius:16px;background:var(--pot-bg);color:var(--pot);font-size:13px;line-height:1.5}' +
    '#istHold b{color:var(--ink)}' +
    // request bar + toast (fixed, above the tab bar)
    '#istBar,#istToast{position:fixed;left:50%;transform:translateX(-50%);width:min(92%,440px);z-index:21;display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-radius:999px;font-size:13px;color:var(--ink);box-sizing:border-box}' +
    '#istBar{bottom:calc(84px + env(safe-area-inset-bottom))} #istToast{bottom:calc(142px + env(safe-area-inset-bottom));z-index:22}' +
    '#istBar.hide,#istToast.hide,body.typing #istBar{display:none}' +
    '#istBar .t,#istToast .t{flex:1;min-width:0;line-height:1.25} #istBar .t b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} #istBar .t small{color:var(--muted)}' +
    '#istBar a,#istBar button,#istToast button{flex:none;border:0;border-radius:999px;font:inherit;font-size:13px;font-weight:600;padding:11px 14px;cursor:pointer;text-decoration:none;touch-action:manipulation}' +
    '#istBar a{background:var(--ok);color:#fff} #istBar button,#istToast button{background:var(--ink);color:#fff}' +
    '#istToast button.u{background:none;color:var(--ink);text-decoration:underline}' +
    '#istToast.bad{color:var(--bad)}' +
    // the app's bottom tab bar as a floating glass pill
    '.seg{left:50%!important;right:auto!important;transform:translateX(-50%);width:min(92%,440px);bottom:calc(12px + env(safe-area-inset-bottom))!important;padding:6px!important;border-radius:999px;background:rgba(255,255,255,.6)!important;-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 0 0 .5px rgba(255,255,255,.6),0 10px 30px rgba(22,21,20,.10)}' +
    '.seg button{border-radius:999px!important;padding:8px 4px 6px!important}' +
    '.seg{background:rgba(250,248,244,.86)!important}' +                                   // v3.3.0: dark cards no longer show through the bar
    '.wrap{padding-bottom:calc(150px + env(safe-area-inset-bottom))!important}' +          // v3.3.0: last row scrolls clear of the bar
    'body.istbar .wrap{padding-bottom:calc(210px + env(safe-area-inset-bottom))!important}' +
    '.seg button.on{background:rgba(255,255,255,.85)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.95)!important}';
  document.head.appendChild(css);

  // ---------- tab + section + bar + toast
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
      draw(); load(true);
    });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', onInput);
    var rb = document.createElement('div'); rb.id = 'istBar'; rb.className = 'hide'; document.body.appendChild(rb);
    rb.addEventListener('click', function (e) { var a = e.target.closest('[data-b]'); if (a && a.getAttribute('data-b') === 'next') goIst(); });
    var tb = document.createElement('div'); tb.id = 'istToast'; tb.className = 'hide'; document.body.appendChild(tb);
    tb.addEventListener('click', onToast);
    document.addEventListener('click', onAsk, true);
    try { new MutationObserver(function () { if (!mount.q) { mount.q = true; requestAnimationFrame(function () { mount.q = false; markAsks(); }); } }).observe($('out') || document.body, { childList: true, subtree: true }); } catch (e) {}
    markAsks(); bar(); load(true); pump();
    return true;
  }
  var tries = 0; (function wait() { if (!mount() && tries++ < 100) setTimeout(wait, 150); })();
  function goIst() { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); else draw(); try { window.scrollTo(0, 0); } catch (e) {} }
  function goSearch() { letGo(); document.body.classList.remove('typing'); var sb = document.querySelector('#seg [data-v=vStyle]'); if (sb) sb.click(); }

  // ---------- data (read)
  function load(quiet) {
    var p = pin(); if (!p) { S.err = 'Open Stock Check with the store PIN first.'; if (VIEW) draw(); return; }
    if (S.loading) return; S.loading = true;
    call('istList', [p]).then(function (r) {
      S.loading = false;
      if (!r || !r.ok) { S.err = (r && (r.message || r.error)) || 'No answer'; if (/unknown call/i.test(S.err)) S.err = 'The IST backend is not switched on (Ist.gs + new deployment version).'; if (VIEW) draw(); return; }
      S.err = r.v !== 2 ? 'The sheet runs an old IST — paste Ist.gs v2.2 and deploy a new version.' : '';
      if (!Q.length || !S.t.length) {                   // never let the sheet overwrite what is still being sent (but fill an empty list after a reopen)
        var tmp = S.t.filter(function (t) { return /^tmp/.test(t.id); });
        S.t = (r.tickets || []).concat(tmp);
      }
      S.staff = r.staff || []; S.stores = r.stores || []; S.phones = r.phones || {}; S.contacts = r.contacts || null; S.v23 = !!r.v23;
      if (r.settings) for (var k in r.settings) S.set[k] = r.settings[k];
      S.at = Date.now();
      if (VIEW && !typingBox()) draw(); bar(); markAsks();
    }, function (e) {
      S.loading = false; S.err = /unknown call/i.test(String(e && e.message)) ? 'The IST backend is not switched on (Ist.gs + new deployment version).' : '';
      if (VIEW && !typingBox()) draw();
    });
  }
  setInterval(function () { if (!document.hidden && !typingBox() && Date.now() - S.at > (VIEW ? 30000 : 60000)) load(true); }, 15000);
  window.addEventListener('ck-ist-live', function () { if (!typingBox()) load(true); });   // Firebase: another phone saved → redraw now

  // ---------- data (write): instant on the phone, sent in order in the background
  function saveQ() { ls(Q_KEY, Q.length ? JSON.stringify(Q) : null); ls(TMP_KEY, JSON.stringify(TMP)); }
  function enqueue(job) { Q.push(job); saveQ(); pump(); }
  function fix(args) { return args.map(function (a) { if (typeof a === 'string' && TMP[a]) return TMP[a]; if (a && typeof a === 'object') { a = JSON.parse(JSON.stringify(a)); if (a.id && TMP[a.id]) a.id = TMP[a.id]; } return a; }); }
  function pump() {
    if (PUMP || !Q.length) return;
    var j = Q[0]; if (j.err) return;
    var p = pin(); if (!p) return;
    PUMP = true;
    call(j.fn, [p].concat(fix(j.args))).then(function (r) {
      PUMP = false;
      if (!r || !r.ok) {
        var again = (j.tries || 0) > 0;
        if (again && ((r && r.dup) || (r && r.asked && norm(r.asked.by) === norm(j.by)))) return done(j, { id: r.dup || (r.asked && r.asked.id) || '' });   // it did save before the signal dropped
        j.err = (r && (r.message || r.error)) || 'Not saved.'; j.asked = r && r.asked || null; j.dup = !!(r && (r.dup || r.clash));
        saveQ(); if (VIEW) draw(); toast({ text: '⚠ Not saved — open IST to fix', bad: true }); return;
      }
      done(j, r);
    }, function () {
      PUMP = false; j.tries = (j.tries || 0) + 1; saveQ(); if (VIEW && !typingBox()) draw();
      setTimeout(pump, Math.min(30000, 4000 * j.tries));
    });
  }
  function done(j, r) {
    if (r && j.tmp && r.id) { TMP[j.tmp] = r.id; if (OPEN_ID === j.tmp) OPEN_ID = r.id; }
    if (r && r.ticket) keep(r.ticket, j.tmp);
    Q.shift(); saveQ();
    if (!Q.length) load(true); else pump();
    if (VIEW && !typingBox()) draw(); markAsks();
  }
  function keep(t, tmp) {
    S.t = S.t.filter(function (x) { return x.id !== t.id && (!tmp || x.id !== tmp); });
    S.t.unshift(t);
  }
  function qFix(a, i) {                                 // a stuck save: retry, send anyway, or drop
    var j = Q[i]; if (!j) return;
    if (a === 'retry') { j.err = ''; j.tries = 0; }
    else if (a === 'force') { j.err = ''; j.args[0].force = true; }
    else if (a === 'drop') {
      Q.splice(i, 1);
      if (j.tmp) {                                     // saves still waiting on this line can never go through either
        S.t = S.t.filter(function (t) { return t.id !== j.tmp; });
        Q = Q.filter(function (x) { return !x.args.some(function (a) { return a === j.tmp || (a && a.id === j.tmp); }); });
      }
      saveQ(); load(true);
    }
    saveQ(); draw(); pump();
  }

  // ---------- toast (+ Undo)
  function toast(t) {
    var el = $('istToast'); if (!el) return;
    if (TOAST && TOAST.timer) clearTimeout(TOAST.timer);
    TOAST = t;
    if (!t) { el.className = 'hide'; return; }
    el.className = t.bad ? 'bad' : '';
    el.innerHTML = '<div class="t">' + esc(t.text) + '</div>' + (t.btns || []).map(function (b, i) { return '<button type="button" class="' + (b.u ? 'u' : '') + '" data-t="' + i + '">' + esc(b.label) + '</button>'; }).join('');
    t.timer = setTimeout(function () { if (TOAST === t) { if (t.after) t.after(); toast(null); } }, t.ms || 5000);
  }
  function onToast(e) {
    var b = e.target.closest('[data-t]'); if (!b || !TOAST) return;
    var t = TOAST, act = t.btns[Number(b.getAttribute('data-t'))];
    clearTimeout(t.timer); TOAST = null; $('istToast').className = 'hide';
    if (act && act.u) { if (t.undo) t.undo(); }       // Undo: the delayed save never happens
    else { if (t.after) t.after(); if (act && act.go) act.go(); }
  }
  /** apply now, save after 5 s unless Undo */
  function undoable(text, apply, undo, job) {
    apply(); draw();
    toast({ text: text, btns: [{ label: 'Undo', u: true }], undo: function () { undo(); draw(); }, after: function () { enqueue(job); } });
  }

  // =====================================================================================
  // SEARCH screen: Ask buttons + the live hold note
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
    var lines = out.querySelectorAll('#pan .pl, #panfind .pl');
    if (lines.length && !S.loading && Date.now() - S.at > 20000) load(true);        // fresh "already asked" before anyone taps
    Array.prototype.forEach.call(lines, function (pl) {
      var x = lineInfo(pl); if (!x) return;
      var b = pl.querySelector('.ist-ask');
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'ist-ask'; pl.appendChild(b); }
      var k = nBask(x.store, x.style, x.size), on = k > 0, a = askedFor(x.store, x.style, x.size), taken = !on && a.length && a.length >= Math.max(1, x.qty);
      var cls = 'ist-ask' + (on ? ' on' : taken ? ' sw' : ''), txt = on ? '✓ ' + (k > 1 ? '×' + k : 'Asked') + (k < x.qty ? ' +' : '') : taken ? (a[0].got ? 'Received' : first(a[0].by) + ' asked') : 'Ask';
      if (b.className !== cls) b.className = cls;
      if (b.textContent !== txt) b.textContent = txt;
    });
    hold();
  }
  /** above "Other stores": what IST already knows about this style that the stock list doesn't yet */
  function hold() {
    var out = $('out'), pan = out && out.querySelector('#pan'), sb = out && out.querySelector('.ptl b');
    var old = $('istHold'), style = sb ? sb.textContent.trim().toUpperCase() : '';
    var lines = [], even = style ? evened() : [];
    if (style) S.t.forEach(function (t) {
      var shut = t.status !== 'OPEN';
      if (t.status === 'CANCELLED' || (shut && !fresh(t.closedMs || t.openedMs))) return;
      var who = first(t.openedBy) || 'a teammate';
      live(t).forEach(function (p) {
        if (p.style !== style) return;
        var moved = p.dir === 'IN' ? p.state === 'DONE' : shut;
        if (moved && (even.indexOf(p) >= 0 || counted(p))) return;   // v3.3.0: no longer news
        if (p.dir === 'IN' && p.state === 'WAITING') lines.push('<b>' + esc(p.size) + '</b> · coming from ' + esc(t.store) + ' for ' + esc(who) + '’s customer');
        else if (p.dir === 'IN' && shut) lines.push('<b>' + esc(p.size) + '</b> · received from ' + esc(t.store) + ' ' + esc(when(p.at)) + ' — with us now; ' + esc(t.store) + '’s count still shows it until the next upload');
        else if (p.dir === 'IN') lines.push('<b>' + esc(p.size) + '</b> · arrived for ' + esc(who) + '’s customer — keep it aside');
        else lines.push('<b>' + esc(p.size) + '</b> · sent to ' + esc(t.store) + ' — still in our count until the next stock upload');
      });
    });
    var cnt = {}, uniq = []; lines.forEach(function (l) { if (!cnt[l]) { cnt[l] = 0; uniq.push(l); } cnt[l]++; });
    lines = uniq.map(function (l) { return cnt[l] > 1 ? l.replace('</b> · ', ' ×' + cnt[l] + '</b> · ') : l; });
    var html = lines.length ? 'IST · ' + lines.join('<br>') : '';
    if (!html) { if (old) old.parentNode.removeChild(old); return; }
    if (!pan) return;
    if (!old) { old = document.createElement('div'); old.id = 'istHold'; pan.parentNode.insertBefore(old, pan); }
    if (old.innerHTML !== html) old.innerHTML = html;
  }
  function onAsk(e) {
    var b = e.target.closest && e.target.closest('.ist-ask'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var x = lineInfo(b.closest('.pl')); if (!x) return;
    var k = nBask(x.store, x.style, x.size);
    if (k && k >= Math.max(1, x.qty)) {                // past what that store has: clear this size (Undo)
      var keep = JSON.parse(JSON.stringify(BASK)), keepR = R;
      BASK.items = BASK.items.filter(function (i) { return !(i.style === x.style && String(i.size) === String(x.size)); });
      if (!BASK.items.length) BASK.store = '';
      if (k > 1) toast({ text: 'Size ' + x.size + ' removed (' + k + ' pcs)', btns: [{ label: 'Undo', u: true }], undo: function () { BASK = keep; R = keepR; saveBask(); if (VIEW) draw(); } });
    } else if (k) {                                    // one more piece of the same size
      BASK.items.push(itemFor(x.style, x.size));
      toast({ text: 'Size ' + x.size + ' ×' + (k + 1) + ' from ' + x.store + (k + 1 >= x.qty ? ' · that is all they have' : ' · tap again for one more') });
    } else {
      if (BASK.items.length && norm(BASK.store) !== norm(x.store)) toast({ text: 'New request with ' + x.store + ' (the ' + BASK.store + ' one was cleared)' });
      if (norm(BASK.store) !== norm(x.store)) { BASK = { store: x.store, items: [] }; R = null; }
      BASK.items.push(itemFor(x.style, x.size));
    }
    saveBask();
  }
  function bar() {
    var el = $('istBar'); if (!el) return;
    var shown = !(VIEW || !BASK.items.length); document.body.classList.toggle('istbar', shown);
    if (!shown) { el.className = 'hide'; return; }
    var c = contactsOf(BASK.store)[0], n = BASK.items.length;
    el.className = '';
    el.innerHTML = '<div class="t"><b>Ask ' + esc(BASK.store) + '</b><small>' + n + ' pc' + (n > 1 ? 's' : '') + ' · ' + esc(sizesTxt(BASK.items.map(function (i) { return i.size; }))) + '</small></div>' +
      (c ? '<a href="' + esc(tel(c.phone)) + '">📞 ' + esc(c.name || 'Call') + '</a>' : '') + '<button type="button" data-b="next">Next ›</button>';
  }

  // =====================================================================================
  // scanning (the app's own camera; its read comes here while WAIT is on)
  // =====================================================================================
  window.__istTake = function (code) { if (!WAIT || !VIEW) return false; WAIT = false; take(code); return true; };
  function openCam() { var l = document.querySelector('label[for=cam]'); if (l) { WAIT = true; l.click(); } else WAIT = false; }
  function scan(dir, id, n) {
    var t = id ? find(id) : null;
    D = { dir: dir, id: t ? t.id : null, store: t ? t.store : '', them: t ? themOf(t) : '', n: n || '', fromLine: !!t };
    R = null; OPEN_ID = ''; draw(); openCam();
  }
  function waitMatch(t) {
    if (!D || D.dir !== 'IN') return null;
    var w = waiting(t);
    return w.filter(function (p) { return D.code && p.barcode && p.barcode === D.code; })[0] ||
      w.filter(function (p) { return D.style && p.style === D.style && String(p.size) === String(D.size); })[0] || null;
  }
  function cands() {
    if (!D) return [];
    return open().filter(function (t) { return (!D.store || norm(t.store) === norm(D.store)) && (D.dir === 'OUT' ? needsOut(t) : needsIn(t)); });
  }
  function setT(t) { D.id = t.id; D.store = t.store; if (!D.them) D.them = themOf(t); }
  function attach() {                                   // find the line this piece belongs to, by itself
    if (!D || !D.style) return;
    // a different style / size than asked is a normal replacement: it fills the oldest piece still coming
    if (D.id) { var t0 = find(D.id); if (t0 && D.dir === 'IN' && !D.n) { var p0 = waitMatch(t0) || waiting(t0)[0]; if (p0) D.n = p0.n; } return; }
    if (D.dir === 'IN') {
      var hits = [];
      open().forEach(function (t) { if (D.store && norm(t.store) !== norm(D.store)) return; var p = waitMatch(t); if (p) hits.push([t, p]); });
      if (hits.length === 1) { setT(hits[0][0]); D.n = hits[0][1].n; return; }
    }
    var c = cands(); if (c.length === 1) { setT(c[0]); if (D.dir === 'IN' && !D.n && waiting(c[0])[0]) D.n = waiting(c[0])[0].n; }
  }
  function take(code) {
    code = String(code || '').trim(); if (!code) return;
    if (!D) D = { dir: 'OUT', id: null };
    D.code = code; D.qty = 1; D.style = ''; D.size = ''; D.mrp = ''; D.desc = ''; D.found = false; D.pan = false; D.amb = null; D.looking = false; D.msg = '';
    if (!D.fromLine) { D.n = ''; }
    var r = null;
    try { r = window.__ck && window.__ck.lookup ? window.__ck.lookup(code) : null; } catch (e) {}
    if (r && r.state === 'FOUND' && r.item) {
      D.found = true; D.style = r.item.style || ''; D.size = r.scannedSize || ''; D.mrp = rs(r.item.mrp) || ''; D.desc = [r.item.desc, r.item.colour].filter(Boolean).join(' · '); D.code = r.barcode || code;
    } else if (r && r.state === 'AMBIG' && r.matches && r.matches.length) {
      D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size }; });
    } else if (/^\d{6,}$/.test(code)) panLook(code);
    attach();
    if ($('vIst')) { var sb = document.querySelector('#seg [data-v=vIst]'); if (sb && !VIEW) sb.click(); }
    draw();
  }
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
        attach();
      } else if (r && r.ok && r.matches && r.matches.length > 1) {
        D.amb = r.matches.map(function (m) { return { barcode: m.barcode, style: m.style, size: m.size }; });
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
    h += '<div class="hd"><b>IST</b>' + (me() ? '<button class="who" data-a="who"><small>You · </small>' + esc(me()) + ' ▾</button>' : '') + '</div>';
    if (!me() || PICKME) { el.innerHTML = h + whoCard(); return; }
    if (S.err) h += '<div class="err">' + esc(S.err) + '</div>';
    h += queueBox();
    h += todayStrip();
    if (TODAY) h += todayList();
    if (D) h += scanCard();
    else if (BASK.items.length) h += askCard();
    else h += '<div class="two"><button class="big" data-a="scan" data-dir="OUT">↑ Send<small>piece leaving</small></button><button class="big alt" data-a="scan" data-dir="IN">↓ Receive<small>piece arriving</small></button></div>';
    h += lists();
    el.innerHTML = h;
    setTimeout(barBack, 350);
  }
  function whoCard() {
    return '<div class="glass card"><div class="kick">Who is using this phone?</div><div class="meta">Tap your name once — the phone remembers it.</div><div class="chips">' +
      S.staff.map(function (n) { return '<button class="chip' + (n === me() ? ' on' : '') + '" data-a="me" data-v="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') +
      '</div>' + (S.staff.length ? '' : '<div class="meta" style="margin-top:10px">' + (S.loading ? 'Loading names…' : 'No staff list yet (IST Setup, column A).') + '</div>') +
      (me() ? '<button class="ghost" data-a="whoclose">Keep ' + esc(me()) + '</button>' : '') + '</div>';
  }
  function queueBox() {
    if (!Q.length) return '';
    var bad = Q.map(function (j, i) { return [j, i]; }).filter(function (x) { return x[0].err; });
    if (!bad.length) return '<div class="meta" style="margin:0 6px 10px">' + (Q.some(function (j) { return j.tries; }) ? '⟳ ' + Q.length + ' waiting for signal — kept on this phone, sends by itself' : '⟳ Saving ' + Q.length + '…') + '</div>';
    var j = bad[0][0], i = bad[0][1];
    return '<div class="err"><b>Not saved:</b> ' + esc(j.label || '') + '<br>' + esc(j.err) +
      (j.asked ? '<br>Ask again only if ' + esc(j.args[0].store) + ' confirmed another piece.' : '') +
      '<br>' + (/ticket tmp\w* not found/i.test(j.err) ? '' : j.asked || j.dup ? '<button data-a="qf" data-v="force" data-i="' + i + '">' + (j.asked ? 'Ask anyway' : 'Save anyway') + '</button>' : '<button data-a="qf" data-v="retry" data-i="' + i + '">Try again</button>') +
      '<button class="l" data-a="qf" data-v="drop" data-i="' + i + '">Remove it</button></div>';
  }
  function todayStrip() {
    var all = [], op = open();
    S.t.forEach(function (t) { if (t.status !== 'CANCELLED') live(t).forEach(function (p) { if (p.state === 'DONE') all.push(p); }); });
    var o = all.filter(function (p) { return p.dir === 'OUT' && sameDay(p.at); }).length, i = all.filter(function (p) { return p.dir === 'IN' && sameDay(p.at); }).length;
    var bills = op.filter(function (t) { return !next(t) || next(t).a === 'bill'; }).filter(function (t) { return !billsDone(t); }).length;
    var late = op.filter(function (t) { return ageDays(t) >= (S.set.late || 2); }).length;
    return '<div class="glass today" data-a="today"><div><b>' + o + '</b><small>Sent today</small></div><div><b>' + i + '</b><small>Received</small></div>' +
      '<div class="' + (bills ? 'red' : '') + '"><b>' + bills + '</b><small>Bill pending</small></div><div class="' + (late ? 'red' : '') + '"><b>' + late + '</b><small>Late</small></div></div>';
  }
  function regLine(t) {
    return t.id + ' · ' + (t.openedBy || '?') + ' · ' + t.store + ' · ' + live(t).map(function (p) { return (p.dir === 'OUT' ? 'OUT ' : 'IN ') + p.style + ' ' + p.size + (p.state === 'WAITING' ? ' (coming)' : ''); }).join(', ') +
      ' · ' + (t.outBill ? 'IV ' + t.outBill : 'IV —') + ' / ' + (t.inBill ? (t.mode === 'BILLED' ? 'IV ' : 'SR ') + t.inBill : (t.mode === 'BILLED' ? 'IV' : 'SR') + ' —') + ' · ' + stateText(t)[0];
  }
  function todayList() {
    var rows = S.t.filter(function (t) { return t.status === 'OPEN' || sameDay(t.openedMs) || sameDay(t.closedMs); });
    return '<div class="glass card"><div class="kick">Evening check · ' + day(Date.now()) + '</div>' +
      (rows.length ? rows.map(function (t) { var s = stateText(t); return '<div class="pc"><i>•</i><div class="x"><b>' + esc(first(t.openedBy) || '?') + ' · ' + esc(t.store) + '</b> <span>' + esc(live(t).map(function (p) { return p.size; }).join(', ')) + '</span></div><span class="tag2 ' + s[1] + '">' + esc(s[0]) + '</span></div>'; }).join('') : '<div class="meta">Nothing today.</div>') +
      '<div class="links"><button class="lnk ink" data-a="copyreg">Copy for the register</button><button class="lnk" data-a="today">Close</button></div></div>';
  }

  // ---------- Ask card (from Search → Ask)
  function askCard() {
    R = R || { mode: S.set.mode || 'BILLED', them: '' };
    var st = BASK.store, cs = contactsOf(st);
    var h = '<div class="glass card"><div class="kick">Ask another store</div><div class="it">' + esc(st) + '</div>';
    var grp = [], seenG = {};
    BASK.items.forEach(function (i) { var g = i.style + '|' + i.size; if (!seenG[g]) { seenG[g] = { i: i, n: 0 }; grp.push(seenG[g]); } seenG[g].n++; });
    grp.forEach(function (g) {
      var i = g.i, key = esc(i.style + '|' + i.size), a = askedFor(st, i.style, i.size);
      h += '<div class="pc"><i>↓</i><div class="x"><b>' + esc(i.style) + '</b> · ' + esc(i.size) + (g.n > 1 ? ' <b>×' + g.n + '</b>' : '') + (rs(i.mrp) ? ' · ' + inr(rs(i.mrp) * g.n) : '') + '</div>' +
        '<button class="rm" data-a="unask" data-v="' + key + '" aria-label="One less">' + (g.n > 1 ? '−' : '×') + '</button><button class="rm" data-a="moreask" data-v="' + key + '" aria-label="One more">+</button></div>';
      if (a.length) h += '<div class="pchk amb" style="margin:4px 0 6px">' + (a[0].got
        ? esc(first(a[0].by)) + ' already received this from ' + esc(st) + ' at ' + esc(when(a[0].at)) + ' — their stock list still shows it until the next upload'
        : esc(first(a[0].by)) + ' already asked ' + esc(st) + ' for this at ' + esc(when(a[0].at))) + '. Ask only if they confirm one more piece.</div>';
    });
    h += '<div class="meta" style="margin:4px 0 0 20px">More sizes? <button class="edit" data-a="home">Search → Ask</button></div>';
    h += '<div class="q">1 · Call</div>' + (cs.length ? callChips(st, true) : '<div class="manual"><input class="f" id="ist-sphone" inputmode="tel" placeholder="Store phone (saved for everyone)"><button data-a="sphone">Call</button></div>');
    if (S.contacts !== null) h += addContact(st);
    var names = namesAt(st);
    h += '<div class="q">2 · Who confirmed it’s there?</div><div class="chips">' + names.map(function (n) { return '<button class="chip' + (norm(R.them) === norm(n) ? ' on' : '') + '" data-a="them" data-v="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') +
      '<button class="chip' + (R.typing ? ' on' : '') + '" data-a="themtype">+ Other</button></div>';
    if (R.typing || (!names.length && !R.them)) h += '<input class="f" id="ist-them" placeholder="Their name" autocapitalize="words" value="' + esc(R.them || '') + '">';
    h += '<div><span class="tog"><button type="button" data-a="rmode" data-v="BILLED" class="' + (R.mode === 'BILLED' ? 'on' : '') + '">Billed already</button><button type="button" data-a="rmode" data-v="EXCHANGE" class="' + (R.mode === 'EXCHANGE' ? 'on' : '') + '">Exchange first</button></span></div>';
    h += '<button class="cta" data-a="rsave">' + (R.them ? 'Save · ' + esc(R.them) + ' confirmed' : 'Save request') + '</button>' + (R.msg ? '<div class="pchk bad">' + esc(R.msg) + '</div>' : '') +
      '<button class="ghost" data-a="rclear">Clear</button></div>';
    return h;
  }
  function addContact(st) {
    if (!ADDC || norm(ADDC.store) !== norm(st)) return '<button class="lnk" data-a="addc" data-v="' + esc(st) + '" style="padding:8px 0 0">+ Add a person at ' + esc(st) + '</button>';
    return '<div class="row2"><input class="f" id="ist-cn" placeholder="Name" autocapitalize="words" value="' + esc(ADDC.name || '') + '"><input class="f" id="ist-cp" inputmode="tel" placeholder="Mobile" value="' + esc(ADDC.phone || '') + '"></div>' +
      '<div class="chips"><button class="chip' + (ADDC.ok ? ' on' : '') + '" data-a="cok">' + (ADDC.ok ? '✓ ' : '') + 'They said OK to save it</button><button class="chip" data-a="csave">Save</button><button class="chip" data-a="cx">×</button></div>' +
      (ADDC.msg ? '<div class="pchk bad">' + esc(ADDC.msg) + '</div>' : '');
  }

  // ---------- Scan card
  function scanCard() {
    var h = '<div class="glass card"><div class="kick">' + (D.dir === 'OUT' ? '↑ Sending' : '↓ Receiving') + (D.store ? (D.dir === 'OUT' ? ' to ' : ' from ') + esc(D.store) : '') + '</div>';
    if (!D.code) {
      return h + '<div class="meta" style="margin-top:8px">' + (WAIT ? 'Camera open… or type the barcode:' : 'Scan, or type the barcode:') + '</div>' +
        '<div class="manual"><input class="f" id="ist-code" inputmode="numeric" placeholder="Full barcode or last 5"><button data-a="code">OK</button></div>' +
        '<button class="cta" data-a="rescan">Scan</button><button class="ghost" data-a="x">Cancel</button></div>';
    }
    if (D.amb) {
      h += '<div class="meta" style="margin-top:8px">Tap the one in your hand:</div><div class="chips">';
      D.amb.forEach(function (m) { h += '<button class="chip wide" data-a="amb" data-v="' + esc(m.barcode) + '">' + esc(m.style) + ' · ' + esc(m.size) + ' <span>' + esc(tail(m.barcode)) + '</span></button>'; });
      return h + '</div><button class="ghost" data-a="x">Cancel</button></div>';
    }
    var known = (D.found || D.pan) && D.style && D.size, editing = D.edit || !known;
    h += '<div class="it">' + esc(D.style || D.code) + (D.size ? ' · ' + esc(D.size) : '') + '</div><div class="meta">' + (D.looking ? '<span class="spin"></span>Checking Pan-India… ' : '') +
      esc(D.desc || (known ? '' : 'Not in our stock list')) + (rs(D.mrp) ? ' · ' + inr(rs(D.mrp)) : '') + (editing ? '' : '<button class="edit" data-a="edit">Edit</button>') + '</div>';
    if (editing) h += '<div class="row2"><input class="f" id="ist-style" placeholder="Style code" autocapitalize="characters" value="' + esc(D.style) + '"><input class="f" id="ist-size" placeholder="Size" autocapitalize="characters" value="' + esc(D.size) + '"></div>' +
      '<input class="f" id="ist-mrp" inputmode="numeric" placeholder="MRP on the tag" value="' + esc(rs(D.mrp) || '') + '">';
    var t = D.id ? find(D.id) : null;
    if (t && !D.pick) {
      var asked = D.n ? waiting(t).filter(function (p) { return String(p.n) === String(D.n); })[0] : null;
      h += '<div class="pchk ok">✓ ' + (asked ? 'The piece ' + esc(first(t.openedBy)) + ' asked for' : D.dir === 'OUT' && isWe(t) ? 'Replacement for ' + esc(first(t.openedBy)) + '’s request' : esc(first(t.openedBy)) + ' · ' + esc(t.store)) +
        ' <button class="edit" data-a="pick">Not this?</button></div>';
    } else {
      var c = open().filter(function (x) { return (!D.store || norm(x.store) === norm(D.store)) && (D.pick ? true : (D.dir === 'OUT' ? needsOut(x) : needsIn(x))); });
      if (c.length) {
        h += '<div class="q">For whom?</div><div class="chips">' + c.slice(0, 6).map(function (x) {
          return '<button class="chip wide' + (D.id === x.id ? ' on' : '') + '" data-a="att" data-v="' + esc(x.id) + '">' + esc(first(x.openedBy) || '?') + ' · ' + esc(x.store) + ' <span>· ' + esc(live(x).map(function (p) { return p.size; }).join(', ') || '—') + ' · ' + esc(when(x.openedMs)) + '</span></button>';
        }).join('') + '<button class="chip wide' + (D.id === '' ? ' on' : '') + '" data-a="att" data-v="">New · ' + (D.dir === 'OUT' ? 'another store is asking us' : 'nothing asked') + '</button></div>';
      }
      if (D.id === '' || !c.length) {
        h += '<div class="q">Which store?</div><div class="chips">' + storesByUse().map(function (s) { return '<button class="chip' + (norm(D.store) === norm(s) ? ' on' : '') + '" data-a="store" data-v="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
          '<button class="chip' + (D.other ? ' on' : '') + '" data-a="otherstore">+ Other</button></div>';
        if (D.other) h += '<input class="f" id="ist-store" placeholder="Store name" value="' + esc(D.store || '') + '">';
        if (D.id === null) D.id = '';
      }
    }
    if (D.store) {
      var names = namesAt(D.store);
      h += '<div class="q">' + (D.dir === 'OUT' ? 'Who receives it there?' : 'Who sent it?') + '</div><div class="chips">' + names.map(function (n) { return '<button class="chip' + (norm(D.them) === norm(n) ? ' on' : '') + '" data-a="dthem" data-v="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') +
        '<button class="chip' + (D.typing ? ' on' : '') + '" data-a="dthemtype">+ Other</button></div>';
      if (D.typing || (!names.length && !D.them)) h += '<input class="f" id="ist-them" placeholder="Their name" autocapitalize="words" value="' + esc(D.them || '') + '">';
    }
    if (D.style && D.size) h += '<div class="q">How many of this piece?</div><span class="tog" style="margin-top:0">' + [1, 2, 3, 4].map(function (n) { return '<button type="button" data-a="qty" data-v="' + n + '" class="' + ((D.qty || 1) === n ? 'on' : '') + '">' + n + '</button>'; }).join('') + '</span>';
    var v = valueLine(); if (v) h += '<div class="pchk ' + v.cls + '">' + v.text + '</div>';
    h += '<button class="cta" data-a="save">' + (D.dir === 'OUT' ? 'Save · sent' : 'Save · received') + ((D.qty || 1) > 1 ? ' ×' + D.qty : '') + '</button>' + (D.msg ? '<div class="pchk bad">' + esc(D.msg) + '</div>' : '') +
      '<button class="ghost" data-a="x">Cancel</button></div>';
    return h;
  }
  /** only the TOTAL value must match (any style / category may be the replacement) — warned, never blocked */
  function valueLine() {
    var t = D && D.id ? find(D.id) : null; if (!t) return null;
    var x = totals(t, { dir: D.dir, mrp: rs(D.mrp) * (D.qty || 1), fill: D.dir === 'IN' ? D.n : '' });
    if (!x.no || !x.ni) return null;
    if (x.unknown) return { cls: 'amb', text: 'MRP missing on a piece — check the tag.' };
    if (x.out === x.inn) return { cls: 'ok', text: '✓ Same value both ways · ' + inr(x.out) };
    var less = x.out < x.inn ? 'Sent' : 'Received';
    return { cls: 'amb', text: 'Sent ' + inr(x.out) + ' · Received ' + inr(x.inn) + ' — ' + less + ' is ' + inr(Math.abs(x.out - x.inn)) + ' short. Add another piece to match, or check with ' + esc(t.store) + '.' };
  }

  // ---------- the lists (yours first, then the team by store)
  function lists() {
    var op = open().sort(function (a, b) { return ageDays(b) - ageDays(a) || b.openedMs - a.openedMs; });
    var mine = op.filter(function (t) { return norm(t.openedBy) === norm(me()); }), rest = op.filter(function (t) { return norm(t.openedBy) !== norm(me()); });
    var h = '';
    if (mine.length) h += '<div class="sh"><b>Yours</b><span>' + mine.length + ' open</span></div>' + mine.map(tk).join('');
    if (rest.length) h += '<div class="sh"><b>Team</b><span>' + rest.length + ' open</span></div>' + rest.map(tk).join('');
    if (!op.length && S.at && !D && !BASK.items.length) h += '<div class="foot" style="text-align:center">No open IST — all clear ✓<br>To ask another store: Search → <b>Ask</b> next to their size.</div>';
    var closed = S.t.filter(function (t) { return t.status !== 'OPEN'; }).sort(function (a, b) { return (b.closedMs || 0) - (a.closedMs || 0); });
    if (closed.length) h += '<details class="dtl"><summary>Done · last 7 days (' + closed.length + ')</summary>' + closed.map(tk).join('') + '</details>';
    if (S.set.manager && norm(me()) === norm(S.set.manager) && op.length) h += '<div class="links"><button class="lnk red" data-a="clearall">Fresh start · clear all ' + op.length + ' open</button></div>';
    h += '<div class="foot">Keep the paper register too for now. Full list: Google Sheet → “IST Tickets”.</div>';
    return h;
  }
  function pline(p, t, exp) {
    var w = p.state === 'WAITING';
    return '<div class="pc' + (w ? ' wait' : '') + '"><i>' + (p.dir === 'OUT' ? '↑' : '↓') + '</i><div class="x"><b>' + esc(p.style || p.barcode) + '</b> · ' + esc(p.size || '?') +
      (rs(p.mrp) ? ' · ' + inr(rs(p.mrp)) : '') + ' <span>' + (w ? 'coming' : p.dir === 'OUT' ? 'sent' : 'received') + (exp && !w ? ' · ' + esc(first(p.by)) + ' ' + esc(when(p.at)) : '') + '</span></div>' +
      (exp && t.status === 'OPEN' ? '<button class="rm" data-a="drop" data-id="' + esc(t.id) + '" data-n="' + p.n + '">×</button>' : '') + '</div>';
  }
  function tk(t) {
    var exp = OPEN_ID === t.id, s = stateText(t), g = priceGap(t), nx = next(t);
    var h = '<div class="glass tk"><div class="h" data-a="tk" data-id="' + esc(t.id) + '"><b>' + esc(first(t.openedBy) || '?') + ' <span>↔ ' + esc(themOf(t) || t.store) + '</span></b><span class="tag2 ' + s[1] + '">' + esc(s[0]) + '</span></div>';
    h += '<div class="meta">' + esc(t.store) + (isWe(t) ? '' : ' asked us') + ' · ' + esc(when(t.openedMs)) + '</div>';
    h += live(t).map(function (p) { return pline(p, t, exp); }).join('');
    if (g) h += '<div class="pc miss">⚠ Value differs: sent ' + inr(g.out) + ' · received ' + inr(g.inn) + '</div>';
    if (!exp && nx) h += '<button class="nact' + (nx.soft ? ' soft' : '') + '" data-a="nx" data-id="' + esc(t.id) + '" data-v="' + nx.a + '">' + nx.label + '</button>';
    if (exp && t.status === 'OPEN') h += billBox(t) + '<div class="links">' +
      (nx && nx.a !== 'bill' ? '<button class="lnk ink" data-a="nx" data-id="' + esc(t.id) + '" data-v="' + nx.a + '">' + nx.label + '</button>' : '') +
      '<button class="lnk ink" data-a="porter" data-id="' + esc(t.id) + '">🛵 Book Porter</button>' +
      '<button class="lnk" data-a="wa" data-id="' + esc(t.id) + '">WhatsApp ' + esc(t.store) + '</button>' +
      '<button class="lnk" data-a="nx" data-id="' + esc(t.id) + '" data-v="' + (isWe(t) ? 'out' : 'in') + '">+ piece</button>' +
      '<button class="lnk red" data-a="cancel" data-id="' + esc(t.id) + '">Cancel IST</button></div>' + callChips(t.store, false);
    h += '<div class="num">' + esc(/^tmp/.test(t.id) ? 'saving…' : t.id) + '</div>';
    return h + '</div>';
  }
  function billBox(t) {
    var bv = BV[t.id] = BV[t.id] || {}, mode = bv.mode || t.mode, billed = mode === 'BILLED';
    var h = '<div class="q">Bill</div><span class="tog" style="margin-top:0"><button type="button" data-a="bmode" data-id="' + esc(t.id) + '" data-v="BILLED" class="' + (billed ? 'on' : '') + '">Billed already</button><button type="button" data-a="bmode" data-id="' + esc(t.id) + '" data-v="EXCHANGE" class="' + (!billed ? 'on' : '') + '">Exchange first</button></span>';
    if (billed) h += '<div class="lab">IV no. (one bill covers both pieces)</div><input class="f" id="ist-out" inputmode="numeric" placeholder="e.g. 4626" value="' + esc(bv.out != null ? bv.out : t.outBill) + '">';
    else h += '<div class="row2"><div><div class="lab">IV · sent</div><input class="f" id="ist-out" inputmode="numeric" placeholder="e.g. 4626" value="' + esc(bv.out != null ? bv.out : t.outBill) + '"></div><div><div class="lab">SR · received</div><input class="f" id="ist-in" inputmode="numeric" placeholder="e.g. 306" value="' + esc(bv.inn != null ? bv.inn : (t.mode === mode ? t.inBill : '')) + '"></div></div>';
    return h + '<button class="cta" data-a="bill" data-id="' + esc(t.id) + '">Save bill</button>' + (bv.msg ? '<div class="pchk bad">' + esc(bv.msg) + '</div>' : '');
  }

  // =====================================================================================
  // taps and typing
  // =====================================================================================
  function onInput(e) {
    var id = e.target.id, v = e.target.value;
    if (D) {
      if (id === 'ist-style') D.style = v.trim().toUpperCase();
      else if (id === 'ist-size') D.size = v.trim().toUpperCase();
      else if (id === 'ist-mrp') D.mrp = rs(v) || '';
      else if (id === 'ist-store') D.store = v.trim();
      else if (id === 'ist-them') D.them = v.trim();
    } else if (R && id === 'ist-them') R.them = v.trim();
    if (id === 'ist-sphone' && R) R.sphone = v;
    if (ADDC && id === 'ist-cn') ADDC.name = v;
    if (ADDC && id === 'ist-cp') ADDC.phone = v;
    if ((id === 'ist-out' || id === 'ist-in') && OPEN_ID) { var b = BV[OPEN_ID] = BV[OPEN_ID] || {}; b[id === 'ist-out' ? 'out' : 'inn'] = v; b.msg = ''; }
  }
  function onClick(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), v = b.getAttribute('data-v'), id = b.getAttribute('data-id');
    switch (a) {
      case 'home': return goSearch();
      case 'who': PICKME = true; return draw();
      case 'whoclose': PICKME = false; return draw();
      case 'me': ls(ME_KEY, v); PICKME = false; return draw();
      case 'today': TODAY = !TODAY; return draw();
      case 'copyreg': return copy(S.t.filter(function (t) { return t.status === 'OPEN' || sameDay(t.openedMs) || sameDay(t.closedMs); }).map(regLine).join('\n'), 'Copied — paste it in WhatsApp or notes');
      case 'qf': return qFix(v, Number(b.getAttribute('data-i')));
      case 'scan': return scan(b.getAttribute('data-dir'));
      case 'rescan': if (D) { D.code = ''; D.amb = null; } draw(); return openCam();
      case 'code': var c = $('ist-code'); if (c && c.value.trim()) { WAIT = false; take(c.value.trim()); } return;
      case 'amb': WAIT = false; return take(v);
      case 'edit': D.edit = true; return draw();
      case 'x': D = null; WAIT = false; return draw();
      case 'pick': D.pick = true; D.id = null; D.n = ''; return draw();
      case 'att': if (v) { var t = find(v); setT(t); D.n = ''; attach(); } else { D.id = ''; } D.pick = false; return draw();
      case 'store': D.store = v; D.other = false; D.them = ''; return draw();
      case 'otherstore': D.other = true; D.store = ''; draw(); var si = $('ist-store'); if (si) si.focus(); return;
      case 'dthem': D.them = v; D.typing = false; return draw();
      case 'dthemtype': D.typing = true; D.them = ''; draw(); var ti = $('ist-them'); if (ti) ti.focus(); return;
      case 'qty': D.qty = Number(v) || 1; return draw();
      case 'save': return saveScan();
      case 'unask': for (var ui = BASK.items.length - 1; ui >= 0; ui--) if (BASK.items[ui].style + '|' + BASK.items[ui].size === v) { BASK.items.splice(ui, 1); break; }
        if (!BASK.items.length) { BASK.store = ''; R = null; } saveBask(); return draw();
      case 'moreask': var mi = BASK.items.filter(function (x) { return x.style + '|' + x.size === v; })[0]; if (mi) BASK.items.push(JSON.parse(JSON.stringify(mi))); saveBask(); return draw();
      case 'callset': if (R) { R.them = v; R.typing = false; setTimeout(draw, 300); } return;     // the tel: link dials
      case 'sphone': return storePhone();
      case 'them': R.them = v; R.typing = false; R.msg = ''; return draw();
      case 'themtype': R.typing = true; R.them = ''; draw(); var ri = $('ist-them'); if (ri) ri.focus(); return;
      case 'rmode': R.mode = v; return draw();
      case 'rsave': return saveRequest();
      case 'rclear': var keepB = BASK, keepR = R; BASK = { store: '', items: [] }; R = null; saveBask(); draw();
        return toast({ text: 'Request cleared', btns: [{ label: 'Undo', u: true }], undo: function () { BASK = keepB; R = keepR; saveBask(); draw(); } });
      case 'addc': ADDC = { store: v, name: '', phone: '', ok: false }; return draw();
      case 'cok': ADDC.ok = !ADDC.ok; return draw();
      case 'cx': ADDC = null; return draw();
      case 'csave': return saveContact();
      case 'tk': OPEN_ID = OPEN_ID === id ? '' : id; return draw();
      case 'nx': if (v === 'bill') { OPEN_ID = id; return draw(); } return scan(v === 'out' ? 'OUT' : 'IN', id);
      case 'bmode': var bv = BV[id] = BV[id] || {}; bv.mode = v; bv.inn = null; bv.msg = ''; return draw();
      case 'bill': return saveBill(id);
      case 'drop': return dropPiece(id, b.getAttribute('data-n'));
      case 'cancel': return cancelIst(id);
      case 'porter': return porter(id);
      case 'wa': return remind(id);
      case 'clearall': return clearAll();
    }
  }

  // ---------- saves (all instant on the phone)
  function localTicket(store, type, them, mode) {
    var t = { id: 'tmp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), openedMs: Date.now(), store: store, type: type, mode: mode || S.set.mode, status: 'OPEN',
      outBill: '', inBill: '', them: them || '', openedBy: me(), closedMs: 0, note: '', pieces: [], pending: true };
    S.t.unshift(t); return t;
  }
  function saveRequest() {
    R.msg = '';
    if (!String(R.them || '').trim()) { R.msg = 'Tap who confirmed it at ' + BASK.store + '.'; return draw(); }
    var st = BASK.store, items = BASK.items.slice(), seen = items.some(function (i) { return askedFor(st, i.style, i.size).length; });
    var t = localTicket(st, 'We requested', R.them, R.mode);
    items.forEach(function (i, k) { t.pieces.push({ n: k + 1, dir: 'IN', state: 'WAITING', style: i.style, barcode: i.barcode, size: i.size, mrp: i.mrp, desc: i.desc, reqBy: me(), reqAt: Date.now() }); });
    enqueue({ fn: 'istRequest', by: me(), tmp: t.id, label: 'Ask ' + st + ' · ' + sizesTxt(items.map(function (i) { return i.size; })),
      args: [{ id: '', store: st, pieces: items, by: me(), them: R.them, mode: R.mode, force: seen }] });
    BASK = { store: '', items: [] }; R = null; saveBask(); draw();
    toast({ text: '✓ Asked ' + st, ms: 9000, btns: [{ label: '🛵 Porter', go: function () { porter(t.id); } }, { label: '↑ Send ours', go: function () { scan('OUT', TMP[t.id] || t.id); } }] });
  }
  function saveScan() {
    D.msg = '';
    if (D.id === null && cands().length) D.msg = 'Tap whose piece this is — or “New”.';
    else if (!D.store) D.msg = 'Tap the store.';
    else if (!String(D.style || '').trim()) D.msg = 'Type the style code.';
    else if (!String(D.size || '').trim()) D.msg = 'Type the size.';
    else if (!String(D.them || '').trim()) D.msg = D.dir === 'OUT' ? 'Tap who receives it there.' : 'Tap who sent it.';
    if (D.msg) return draw();
    var t = D.id ? find(D.id) : null, type = D.dir === 'IN' ? 'WE' : 'THEY';
    var isNew = !t; if (isNew) t = localTicket(D.store, type === 'THEY' ? 'They requested' : 'We requested', D.them);
    var qty = Math.max(1, Math.min(4, D.qty || 1)), saved = 0;
    for (var c = 0; c < qty; c++) {
      var piece = { n: 0, dir: D.dir, state: 'DONE', style: D.style, barcode: D.code, size: D.size, mrp: rs(D.mrp) || '', desc: D.desc || '', by: me(), at: Date.now(), who: D.them };
      var w = c === 0 && D.n ? waiting(t).filter(function (p) { return String(p.n) === String(D.n); })[0] : null;
      if (!w && c > 0 && D.dir === 'IN') { var ww = waiting(t); w = ww.filter(function (p) { return D.code && p.barcode === D.code; })[0] || ww.filter(function (p) { return p.style === D.style && String(p.size) === String(D.size); })[0] || ww[0] || null; }
      // same barcode again on THIS line is normal when it holds more than one piece (fills a waiting one, or OUT still short) — and always for the 2nd, 3rd… of one save
      var more = c > 0 || (!isNew && (!!w || (D.dir === 'OUT' && isWe(t) && outs(t).length < ins(t).length)));
      if (w) { for (var k in piece) if (k !== 'n') w[k] = piece[k] || w[k]; }
      else { piece.n = live(t).length + 100 + c; t.pieces.push(piece); }
      enqueue({ fn: 'istScan', by: me(), tmp: isNew && c === 0 ? t.id : '', label: (D.dir === 'OUT' ? 'Sent ' : 'Received ') + D.style + ' · ' + D.size + (qty > 1 ? ' (' + (c + 1) + ' of ' + qty + ')' : ''),
        args: [{ dir: D.dir, id: isNew && c === 0 ? '' : t.id, n: w ? w.n : '', store: D.store, type: type, style: D.style, barcode: D.code, size: D.size, mrp: rs(D.mrp) || '', desc: D.desc || '', by: me(), them: D.them, force: more }] });
      saved++;
    }
    if (D.them && String(t.them).indexOf(D.them) < 0) t.them = t.them ? t.them + ' · ' + D.them : D.them;
    var dir = D.dir, tid = t.id; D = null; WAIT = false; draw();
    var nx = next(t);
    toast({ text: '✓ ' + (dir === 'OUT' ? 'Sent' : 'Received') + (saved > 1 ? ' ×' + saved : '') + (nx && nx.a === 'bill' ? ' · add the bill' : ''), ms: 7000,
      btns: [{ label: 'Scan another', go: function () { scan(dir, TMP[tid] || tid); } }].concat(nx && nx.a === 'bill' ? [{ label: 'Bill', go: function () { OPEN_ID = TMP[tid] || tid; draw(); } }] : []) });
  }
  function saveBill(id) {
    var t = find(id); if (!t) return;
    var bv = BV[id] = BV[id] || {}, mode = bv.mode || t.mode, out = String(($('ist-out') || {}).value || '').trim(), inn = mode === 'BILLED' ? out : String(($('ist-in') || {}).value || '').trim();
    if (!out && !inn) { bv.msg = 'Type the bill number.'; return draw(); }
    if (out && !/^(\d{1,6}|[A-Z0-9]{1,5}[A-Z]{2,4}\d{3,8})$/i.test(out)) { bv.msg = 'IV number looks wrong — digits are enough (e.g. 4626).'; return draw(); }
    var pad = function (v, k) { return /^\d+$/.test(v) ? S.set.prefix + k + ('000000' + v).slice(-6) : v.toUpperCase(); };
    t.mode = mode; if (out) t.outBill = pad(out, S.set.iv); if (inn) t.inBill = pad(inn, mode === 'BILLED' ? S.set.iv : S.set.sr);
    if (billsDone(t) && !waiting(t).length && outs(t).length && ins(t).length) { t.status = 'CLOSED'; t.closedMs = Date.now(); }
    delete BV[id]; OPEN_ID = '';
    enqueue({ fn: 'istBill', by: me(), label: 'Bill ' + (out || inn), args: [{ id: id, mode: mode, out: out, inn: inn, by: me(), force: false }] });
    draw(); toast({ text: t.status === 'CLOSED' ? '✓ Done · ' + first(t.openedBy) + ' · ' + t.store : '✓ Bill saved' });
  }
  function dropPiece(id, n) {
    if (/^tmp/.test((find(id) || {}).id || '')) return toast({ text: 'Still saving — try again in a moment' });
    var t = find(id), p = t && t.pieces.filter(function (q) { return String(q.n) === String(n); })[0]; if (!p) return;
    var was = p.state;
    undoable('Piece removed', function () { p.state = 'CANCELLED'; }, function () { p.state = was; },
      { fn: 'istDrop', by: me(), label: 'Remove ' + p.style + ' ' + p.size, args: [{ id: id, n: n, by: me() }] });
  }
  function cancelIst(id) {
    var t = find(id); if (!t) return;
    if (/^tmp/.test(t.id)) return toast({ text: 'Still saving — try again in a moment' });
    undoable('IST cancelled', function () { t.status = 'CANCELLED'; OPEN_ID = ''; }, function () { t.status = 'OPEN'; },
      { fn: 'istCancel', by: me(), label: 'Cancel ' + id, args: [id, me()] });
  }
  function clearAll() {
    var op = open(); if (!op.length) return;
    undoable('Cleared ' + op.length + ' open — fresh start', function () { op.forEach(function (t) { t.status = 'CANCELLED'; }); }, function () { op.forEach(function (t) { t.status = 'OPEN'; }); },
      { fn: 'istClear', by: me(), label: 'Clear all open', args: [{ by: me() }] });
  }
  function storePhone() {
    var ph = String(R && R.sphone || '').replace(/[^\d+]/g, ''); if (ph.replace(/\D/g, '').length < 8) { R.msg = 'Type the store number.'; return draw(); }
    S.phones[BASK.store] = ph; enqueue({ fn: 'istPhone', by: me(), label: 'Store phone', args: [{ store: BASK.store, phone: ph }] });
    location.href = tel(ph); draw();
  }
  function saveContact() {
    var c = ADDC; c.msg = '';
    if (!String(c.name || '').trim()) c.msg = 'Type the name.';
    else if (String(c.phone || '').replace(/\D/g, '').length < 10) c.msg = 'Mobile needs 10 digits.';
    else if (!c.ok) c.msg = 'Ask them first, then tap “They said OK”.';
    if (c.msg) return draw();
    var p = pin(), my = c;
    call('istContact', [p, { store: c.store, name: c.name.trim(), phone: c.phone, consent: true, by: me() }]).then(function (r) {
      if (r && r.ok) { S.contacts = r.contacts; ADDC = null; toast({ text: '✓ ' + my.name.trim() + ' saved for ' + my.store }); }
      else toast({ text: '⚠ ' + ((r && (r.message || r.error)) || 'Contact not saved.'), bad: true });
      draw();
    }, function () { toast({ text: '⚠ No signal — contact not saved, add it again', bad: true }); });
    (S.contacts[c.store] = S.contacts[c.store] || []).push({ name: c.name.trim(), phone: c.phone });
    ADDC = null; draw();
  }

  // ---------- Porter, WhatsApp, copy
  function copy(text, msg) {
    var ok = function () { toast({ text: msg || 'Copied' }); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, function () { fallback(); }); return; } } catch (e) {}
    fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) {} document.body.removeChild(ta); }
  }
  function porter(id) {
    var t = find(TMP[id] || id) || find(id); if (!t) return;
    var c = contactsOf(t.store).filter(function (x) { return norm(x.name) === norm(themOf(t)); })[0] || contactsOf(t.store)[0];
    var line = 'CK IST ' + (/^tmp/.test(t.id) ? '' : t.id + ' ') + '· ' + (S.set.store || 'CK') + ' → ' + t.store + ' · ' + Math.max(1, live(t).length) + ' pc' + (live(t).length > 1 ? 's' : '') +
      ' · ask for ' + (themOf(t) || 'the store manager') + (c ? ' ' + String(c.phone).replace(/\D/g, '').slice(-10) : '') + ' · exchange, handle with care';
    var a = function () { try { if (window.__openPorter) window.__openPorter(); else window.location.href = S.set.porter || PORTER_URL; } catch (e) {} };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(line).then(function () { toast({ text: '✓ Trip note copied — paste it in Porter' }); setTimeout(a, 400); }, a); return; } } catch (e) {}
    copy(line); setTimeout(a, 400);
  }
  function plist(a) { return a.map(function (p) { return p.style + ' size ' + p.size + (rs(p.mrp) ? ' (MRP ' + inr(rs(p.mrp)) + ')' : ''); }).join(', '); }
  function remind(id) {
    var t = find(id); if (!t) return;
    var o = outs(t).filter(function (p) { return p.state === 'DONE'; }), g = got(t), w = waiting(t), gap = priceGap(t);
    var msg = 'Hi ' + (themOf(t) || 'Team ' + t.store) + ', ' + (S.set.store || 'CK') + ' here (' + (me() || '') + '). IST ' + t.id + ':\n';
    if (o.length) msg += '• We sent: ' + plist(o) + '.\n';
    if (g.length) msg += '• We received: ' + plist(g) + '.\n';
    if (w.length) msg += '• Still waiting for: ' + plist(w) + '. Please send.\n';
    if (gap) msg += '• Values differ (' + inr(gap.out) + ' sent · ' + inr(gap.inn) + ' received) — please check.\n';
    if (!w.length && o.length && g.length) msg += '• Please complete the exchange in the system.\n';
    var c = contactsOf(t.store).filter(function (x) { return norm(x.name) === norm(themOf(t)); })[0] || contactsOf(t.store)[0];
    var d = c ? String(c.phone).replace(/\D/g, '') : ''; if (d.length === 10) d = '91' + d;
    window.open('https://wa.me/' + (d.length >= 12 ? d : '') + '?text=' + encodeURIComponent(msg + 'Thanks!'), '_blank');
  }
})();

/* PORTER TAB LOADER · 15 Dec 2026 · loads trips.js (Porter tab + Health/Transfers switch). Delete these 2 lines to undo. */
(function () { if (document.getElementById('tripsJs')) return; var s = document.createElement('script'); s.id = 'tripsJs'; s.src = 'trips.js?v=13'; document.body.appendChild(s); })();

/* OFFLINE NOTE · 15 Dec 2026 · when the phone has no internet, "Other stores" says so instead of staying blank.
 * Touches nothing else; with signal on it does nothing. Delete this block to undo. */
(function () {
  var MSG = '<div class="ph"><b>Other stores</b></div><div class="pfoot">📵 No internet. Other stores need signal. Turn on mobile data or Wi-Fi, then scan again.</div>';
  var busy = false;
  function mark() {
    busy = false;
    if (navigator.onLine !== false) return;
    ['pan', 'panfind'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.getAttribute('data-off') === '1') return;
      if (el.querySelector('.prow, .pl, .match')) return;          // a real other-store result is already showing
      el.setAttribute('data-off', '1'); el.innerHTML = MSG; el.classList.add('pshow');
    });
  }
  function soon() { if (!busy) { busy = true; requestAnimationFrame(mark); } }
  new MutationObserver(function () {
    ['pan', 'panfind'].forEach(function (id) {                     // the app redrew the box: allow the note again
      var el = document.getElementById(id);
      if (el && el.getAttribute('data-off') === '1' && el.innerHTML.indexOf('No internet') < 0) el.removeAttribute('data-off');
    });
    soon();
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('offline', soon);
  window.addEventListener('online', function () {                  // signal back: clear the note
    ['pan', 'panfind'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getAttribute('data-off') === '1') { el.removeAttribute('data-off'); el.innerHTML = '<div class="pfoot">Back online. Scan again to see other stores.</div>'; }
    });
  });
})();

/* IST PHOTOS LOADER · 16 Dec 2026 · loads photos.js (tag + whole-piece photos, Ask photo, Find, Evening report). Delete these 2 lines to undo. */
(function () { if (document.getElementById('photosJs')) return; var s = document.createElement('script'); s.id = 'photosJs'; s.src = 'photos.js?v=2'; document.body.appendChild(s); })();

/* REOPEN LOADER · 17 Dec 2026 · loads reopen.js (Reopen a Done IST). Delete these 2 lines to undo. */
(function () { if (document.getElementById('reopenJs')) return; var s = document.createElement('script'); s.id = 'reopenJs'; s.src = 'reopen.js?v=2'; document.body.appendChild(s); })();

/* EOSS DISCOUNT LOADER · 18 Dec 2026 · loads disc.js (discount line on every scan + EOSS sticker list). Delete these 2 lines to undo. */
(function () { if (document.getElementById('discJs')) return; var s = document.createElement('script'); s.id = 'discJs'; s.src = 'disc.js?v=3'; document.body.appendChild(s); })();
