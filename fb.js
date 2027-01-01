/*
 * CK Stock Check · FIREBASE layer for IST + Porter · fb.js · v1.1 · 31 Dec 2026
 * ---------------------------------------------------------------------------
 * ON for every phone by default since v1.6 (one phone off: ?fb=0, back on: ?fb=1).
 * With it ON, the IST calls below are answered by Firebase (project ck-store-os, Mumbai) instead of the sheet:
 *   istList · istRequest · istScan · istBill · istDrop · istInfo · istCancel · istClear · istReopen
 * Same answers, same shapes as Ist.gs / IstExtra.gs / IstReopen.gs, so ist.js, trips.js, photos.js, reopen.js need no change.
 * Every phone sees a change the moment it is saved (live listener) — no 30-second refresh.
 * Still on Apps Script (unchanged): staff / stores / settings / contacts (read from IST Setup, cached 3 min),
 *   istPhone, istContact, photos + Porter bills (Google Drive), Pan-India, stock list.
 * The sheet copy: FbSync.gs copies every ticket into "IST Tickets (live)" + "IST Pieces (live)" every 5 minutes.
 * Fresh start: numbering starts at IST-1001. No customer name or phone is stored.
 * Access: the store key (from Apps Script, only after the store PIN) is part of the database path; the rules allow nothing else.
 */
(function () {
  if (window.__ckFbLoaded) return; window.__ckFbLoaded = true;
  var CFG = {
    apiKey: 'AIzaSyAEFskZVGDVD09eBlRPe0dCwYd1IV3O0Q4',
    authDomain: 'ck-store-os.firebaseapp.com',
    projectId: 'ck-store-os',
    storageBucket: 'ck-store-os.firebasestorage.app',
    messagingSenderId: '106833858144',
    appId: '1:106833858144:web:b12fca5153da4920353d05'
  };
  var STORE = '101087', SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var KEY_LS = 'ck_fb_key', SETUP_LS = 'ck_fb_setup', RECENT = 7 * 864e5, SETUP_AGE = 180000, FIRST_ID = 1000;
  var FNS = { istList: 1, istRequest: 1, istScan: 1, istBill: 1, istDrop: 1, istInfo: 1, istCancel: 1, istClear: 1, istReopen: 1 };
  var DEF = {
    staff: ['Chaitu', 'Shameena', 'Poonam', 'Rohini', 'Sonam', 'Ravi', 'Anjali', 'Kalyan'], stores: ['Banjara Hills'], phones: {}, contacts: null,
    settings: { store: 'CK Sarath City', prefix: 'K07', sr: 'HSR', iv: 'HIV', late: 2, mode: 'BILLED', manager: 'Chaitu' }
  };

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsw(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function apps(fn, args) {                             // straight to Apps Script (never back into this file)
    return window.__ckLive.apps(fn, args).then(function (j) { return j.result; });
  }
  function script(src) {
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = function () { no(new Error('Could not load Firebase (check the connection)')); };
      document.head.appendChild(s);
    });
  }

  // ======================================================================== start-up
  var db = null, base = null, ready = null, firstDone = null, M = { open: {}, recent: {} }, GOT = { open: false, recent: false }, UNSUB = [];
  var ERR = '';
  function init(pin) {
    if (ready) return ready;
    ready = script(SDK + 'firebase-app-compat.js')
      .then(function () { return script(SDK + 'firebase-auth-compat.js'); })
      .then(function () { return script(SDK + 'firebase-firestore-compat.js'); })
      .then(function () {
        if (!firebase.apps.length) firebase.initializeApp(CFG);
        db = firebase.firestore();
        try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}
        return new Promise(function (ok, no) {          // reuse this phone's sign-in (no new user on every open)
          var off = firebase.auth().onAuthStateChanged(function (u) {
            off();
            if (u) ok(u); else firebase.auth().signInAnonymously().then(function (c) { ok(c.user); }, no);
          }, no);
        });
      })
      .then(function () { return storeKey(pin); })
      .then(function (k) {
        base = db.collection('stores').doc(STORE).collection('k').doc(k);
        listen();
        return firstDone;
      });
    ready.catch(function () { ready = null; });         // next call tries again
    return ready;
  }
  function storeKey(pin) {
    var k = ls(KEY_LS); if (k) return Promise.resolve(k);
    return apps('fbKey', [pin]).then(function (r) {
      if (r && r.ok && r.key) { lsw(KEY_LS, r.key); return r.key; }
      throw new Error((r && (r.message || r.error)) || 'No store key');
    }, function (e) {
      if (/unknown call/i.test(String(e && e.message))) throw new Error('Firebase is not switched on in Apps Script yet (FbSync.gs + new deployment version).');
      throw e;
    });
  }
  function listen() {
    UNSUB.forEach(function (u) { try { u(); } catch (e) {} }); UNSUB = [];
    GOT = { open: false, recent: false }; M = { open: {}, recent: {} };
    var res; firstDone = new Promise(function (ok) { res = ok; });
    var col = base.collection('tickets');
    function on(which, q) {
      UNSUB.push(q.onSnapshot(function (snap) {
        var m = {}; snap.forEach(function (d) { m[d.id] = d.data(); });
        M[which] = m; GOT[which] = true; ERR = '';
        if (GOT.open && GOT.recent) { res(); changed(); }
      }, function (e) {
        ERR = denied(e) ? 'Firebase refused this phone — close and reopen Stock Check.' : 'Firebase: ' + (e && e.message || e);
        if (denied(e)) { lsw(KEY_LS, null); ready = null; }
        res(); changed();
      }));
    }
    on('open', col.where('status', '==', 'OPEN'));
    on('recent', col.where('touched', '>=', Date.now() - RECENT - 864e5));
  }
  function denied(e) { return e && (e.code === 'permission-denied' || /permission/i.test(String(e.message))); }
  var CT = 0;
  function changed() {                                   // tell IST / Porter / Photos to redraw (once per burst)
    clearTimeout(CT);
    CT = setTimeout(function () { try { window.dispatchEvent(new Event('ck-ist-live')); } catch (e) {} }, 60);
  }

  /* v1.1 · 31 Dec 2026: quick(). The same rules run on this phone's own copy first, so the answer shows at once; run() then saves it for real.
   * HOLD = tickets changed here and not yet back from the database. LAST = what the database really saved. */
  var HOLD = {}, LAST = {}, TRY = false, RAW = false;
  /** every ticket in memory (open + recent), newest version of each */
  function all() {
    var o = {}, k;
    [M.recent, M.open].forEach(function (m) { for (k in m) if (!o[k] || (m[k].touched || 0) >= (o[k].touched || 0)) o[k] = m[k]; });
    if (!RAW) for (k in HOLD) {                         // a change this phone just made is shown at once, until the database sends it back
      var h = HOLD[k];
      if (h.done && ((o[k] && (o[k].touched || 0) >= h.at) || Date.now() - h.done > 15000)) delete HOLD[k]; else o[k] = h.t;
    }
    return Object.keys(o).map(function (id) { return o[id]; });
  }
  function shown() {                                      // same rule as Ist.gs istList: open, or opened / closed in the last 7 days
    var cut = Date.now() - RECENT;
    return all().filter(function (t) { return t.status === 'OPEN' || t.openedMs >= cut || t.closedMs >= cut; })
      .sort(function (a, b) { return (a.openedMs || 0) - (b.openedMs || 0); }).map(pub);
  }
  function openTickets() { return all().filter(function (t) { return t.status === 'OPEN'; }); }

  // ======================================================================== setup (staff, stores, settings, contacts) from IST Setup
  var SU = null, SU_LOADING = null;
  (function () { try { var c = JSON.parse(ls(SETUP_LS) || 'null'); if (c && c.settings) SU = c; } catch (e) {} })();
  function setup(pin, force) {
    var fresh = SU && !force && Date.now() - (SU.at || 0) < SETUP_AGE;
    if (fresh) return Promise.resolve(SU);
    if (!SU_LOADING) {
      SU_LOADING = apps('istList', [pin]).then(function (r) {
        SU_LOADING = null;
        if (r && r.ok) {
          SU = { at: Date.now(), staff: r.staff || DEF.staff, stores: r.stores || DEF.stores, phones: r.phones || {}, contacts: r.contacts || null, settings: r.settings || DEF.settings };
          lsw(SETUP_LS, JSON.stringify(SU)); changed();
        }
        return SU || DEF;
      }, function () { SU_LOADING = null; return SU || DEF; });
    }
    return SU ? Promise.resolve(SU) : SU_LOADING;          // old copy now, newer one in the background
  }
  function set_() { var s = clone(DEF.settings), x = (SU && SU.settings) || {}; for (var k in x) if (x[k] !== '' && x[k] != null) s[k] = x[k]; return s; }
  function addStore(name) {
    name = String(name || '').trim(); if (!name || !SU) return;
    if (!SU.stores.some(function (s) { return s.toLowerCase() === name.toLowerCase(); })) { SU.stores.push(name); lsw(SETUP_LS, JSON.stringify(SU)); }
  }

  // ======================================================================== same helpers as Ist.gs
  function name_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/\b\w/g, function (c) { return c.toUpperCase(); }).slice(0, 60); }
  function piece_(p) {
    p = p || {};
    return {
      style: String(p.style || '').trim().toUpperCase().slice(0, 40), barcode: String(p.barcode || '').replace(/\s+/g, '').slice(0, 30),
      size: String(p.size || '').trim().toUpperCase().slice(0, 12), mrp: Math.round(Number(String(p.mrp == null ? '' : p.mrp).replace(/[^\d.]/g, '')) || 0),
      desc: String(p.desc || '').trim().slice(0, 80)
    };
  }
  function billNo_(v, kind, prefix) {
    v = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
    if (!v) return '';
    if (/^\d{1,6}$/.test(v)) return prefix + kind + ('000000' + v).slice(-6);
    if (new RegExp('^[A-Z0-9]{1,5}' + kind + '\\d{3,8}$').test(v)) return v;
    return null;
  }
  function inr(n) { return Number(n).toLocaleString('en-IN'); }
  function price_(out, inn, a, b) {
    if (!out.length || !inn.length) return '';
    if (out.some(function (p) { return !p.mrp; }) || inn.some(function (p) { return !p.mrp; })) return 'MRP missing';
    if (a === b) return 'OK';
    return 'DIFF ₹' + inr(Math.abs(a - b)) + ' (Out ₹' + inr(a) + ' · In ₹' + inr(b) + ')';
  }
  function maxPiece_(t) { return (t.pieces || []).reduce(function (a, p) { return Math.max(a, p.n || 0); }, 0); }
  function note_(t, text) { t.note = (t.note ? t.note + ' · ' : '') + text; }
  function them_(t, v) {
    var nm = name_(v); if (!nm) return;
    if (String(t.them || '').toLowerCase().split(' · ').indexOf(nm.toLowerCase()) < 0) t.them = t.them ? t.them + ' · ' + nm : nm;
  }
  /** totals, price check, and CLOSE when out ≥1, in ≥1, nothing waiting, both bills in (Ist.gs istRefresh_) */
  function refresh_(t) {
    var live = t.pieces.filter(function (p) { return p.state !== 'CANCELLED'; });
    var out = live.filter(function (p) { return p.dir === 'OUT'; }), inn = live.filter(function (p) { return p.dir === 'IN'; });
    var outDone = out.filter(function (p) { return p.state === 'DONE'; }).length, inDone = inn.filter(function (p) { return p.state === 'DONE'; }).length;
    var waiting = inn.filter(function (p) { return p.state === 'WAITING'; }).length;
    var outMrp = out.reduce(function (a, p) { return a + (p.mrp || 0); }, 0), inMrp = inn.reduce(function (a, p) { return a + (p.mrp || 0); }, 0);
    t.price = (out.length === inn.length || !waiting) ? price_(out, inn, outMrp, inMrp) : (out.length && inn.length ? 'pending' : '');
    t.outPcs = outDone; t.inPcs = inDone; t.waiting = waiting; t.outMrp = outMrp; t.inMrp = inMrp;
    if (t.status === 'OPEN' && outDone >= 1 && inDone >= 1 && waiting === 0 && t.outBill && t.inBill) { t.status = 'CLOSED'; t.closedMs = Date.now(); }
    return t;
  }
  function pub(t) {
    var o = clone(t); delete o.touched; delete o.outPcs; delete o.inPcs; delete o.waiting; delete o.outMrp; delete o.inMrp;
    o.customer = ''; o.phone = '';
    return o;
  }
  function newTicket_(n, x) {
    var set = set_();
    return {
      id: 'IST-' + ('0000' + n).slice(-4), openedMs: Date.now(), store: String(x.store).trim().slice(0, 60),
      type: x.type === 'THEY' ? 'They requested' : 'We requested',
      mode: x.mode === 'EXCHANGE' || x.mode === 'BILLED' ? x.mode : set.mode, status: 'OPEN', price: '', outBill: '', inBill: '',
      billedBy: '', billedMs: 0, them: name_(x.them), openedBy: name_(x.by), closedMs: 0, note: String(x.note || '').slice(0, 200), pieces: []
    };
  }

  // ======================================================================== writes (one transaction each: two phones can never overwrite each other)
  function write(ref, t) { t.touched = Date.now(); return clone(t); }
  /** a NEW ticket: next number from the counter + the ticket, in one go. build(t) adds its pieces (or returns {ok:false}) */
  function txNew(x, build) {
    if (TRY) return null;                               // a new number can only come from the database
    var cref = base.collection('meta').doc('counter');
    return db.runTransaction(function (tx) {
      return tx.get(cref).then(function (c) {
        var n = Math.max(FIRST_ID, Number(c.exists && c.data().n) || FIRST_ID) + 1;
        var t = newTicket_(n, x), r = build(t);
        if (r && r.ok === false) return r;
        refresh_(t);
        var ref = base.collection('tickets').doc(t.id);
        tx.set(cref, { n: n }, { merge: true });
        tx.set(ref, write(ref, t));
        r = r || {}; r.ok = true; r.id = t.id; r.ticket = pub(t);
        return r;
      });
    });
  }
  /** change one ticket. fn(t) returns { ok:false, … } to stop, or the answer (write:false = nothing to save) */
  function txEdit(id, fn) {
    id = String(id || '').trim();
    if (!id) return Promise.resolve({ ok: false, error: 'Ticket  not found.' });
    if (TRY) {
      var m = all().filter(function (y) { return y.id === id; })[0]; if (!m) return null;
      var c = clone(m); c.pieces = c.pieces || [];
      var q = fn(c); if (!q || q.ok === false) return null;
      delete q.write; c.touched = Date.now();
      HOLD[id] = { t: c, n: ((HOLD[id] && !HOLD[id].done && HOLD[id].n) || 0) + 1 };
      return q;
    }
    var ref = base.collection('tickets').doc(id), wrote = null;
    return db.runTransaction(function (tx) {
      return tx.get(ref).then(function (s) {
        if (!s.exists) return { ok: false, error: 'Ticket ' + id + ' not found.' };
        var t = s.data(); t.pieces = t.pieces || [];
        var r = fn(t);
        if (!r || r.ok === false) return r || { ok: false, error: 'Not saved.' };
        var w = r.write !== false; delete r.write;
        if (w) tx.set(ref, wrote = write(ref, t));
        return r;
      });
    }).then(function (r) { if (r && r.ok && wrote) LAST[id] = wrote; return r; });
  }

  // ======================================================================== the calls
  var API = {};
  API.istList = function (pin) {
    return setup(pin).then(function (su) {
      if (ERR && !GOT.open) return { ok: false, error: ERR };
      return { ok: true, v: 2, v23: true, fb: true, now: Date.now(), tickets: shown(), staff: su.staff, stores: su.stores, phones: su.phones, contacts: su.contacts, settings: set_() };
    });
  };

  /** r = { id?, store, pieces:[…], by, them, mode, note, force, storePhone } — no customer details are kept */
  API.istRequest = function (pin, r) {
    r = r || {};
    var pieces = (r.pieces || []).map(piece_).filter(function (p) { return p.style || p.barcode; });
    if (!pieces.length) return { ok: false, error: 'No pieces in the request.' };
    if (pieces.some(function (p) { return !p.size; })) return { ok: false, error: 'Every piece needs a size.' };
    var by = name_(r.by), them = name_(r.them), id = String(r.id || '').trim(), now = Date.now();
    if (!by) return { ok: false, error: 'Choose your name (Saving as).' };
    if (!r.force) {                                      // IstExtra: a teammate already asked this store for the same style + size
      var store = String(r.store || '').trim().toLowerCase(), hit = null;
      pieces.some(function (p) {
        openTickets().some(function (t) {
          if (t.id === id || String(t.store).toLowerCase() !== store) return false;
          var q = (t.pieces || []).filter(function (x) { return x.dir === 'IN' && x.state === 'WAITING' && x.style === p.style && x.size === p.size; })[0];
          if (q) hit = { id: t.id, by: q.reqBy || t.openedBy, at: q.reqAt || t.openedMs, style: p.style, size: p.size };
          return !!hit;
        });
        return !!hit;
      });
      if (hit) return { ok: false, asked: hit, error: (hit.by || 'A teammate') + ' already asked ' + String(r.store).trim() + ' for ' + hit.style + ' · ' + hit.size + ' (' + hit.id + ').' };
    }
    function add(t) {
      var n = maxPiece_(t);
      pieces.forEach(function (p) {
        t.pieces.push({ n: ++n, dir: 'IN', state: 'WAITING', style: p.style, barcode: p.barcode, size: p.size, mrp: p.mrp || 0, desc: p.desc, reqBy: by, reqAt: now, by: '', at: 0, who: them });
      });
    }
    if (r.storePhone && r.store) apps('istPhone', [pin, { store: r.store, phone: r.storePhone }]).then(function () { SU && (SU.at = 0); }, function () {});
    if (id) return txEdit(id, function (t) {
      if (t.status !== 'OPEN') return { ok: false, error: 'Ticket ' + id + ' is already ' + String(t.status).toLowerCase() + '.' };
      add(t); them_(t, them); refresh_(t);
      return { ok: true, id: t.id, ticket: pub(t) };
    });
    if (!String(r.store || '').trim()) return { ok: false, error: 'Choose the store.' };
    addStore(r.store);
    return txNew({ store: r.store, type: 'WE', by: by, them: them, mode: r.mode, note: r.note }, function (t) { add(t); });
  };

  /** d = { dir, id?, n?, store, type, style, barcode, size, mrp, desc, by, them, force } */
  API.istScan = function (pin, d) {
    d = d || {};
    var dir = d.dir === 'IN' ? 'IN' : d.dir === 'OUT' ? 'OUT' : '';
    if (!dir) return { ok: false, error: 'Choose OUT or IN.' };
    var p = piece_(d), by = name_(d.by), them = name_(d.them), id = String(d.id || '').trim();
    if (!p.barcode && !p.style) return { ok: false, error: 'No barcode.' };
    if (!p.size) return { ok: false, error: 'Type the size.' };
    if (!by) return { ok: false, error: 'Choose your name (Saving as).' };
    if (!them) return { ok: false, error: dir === 'OUT' ? 'Type who is receiving it at the other store.' : 'Type who sent it from the other store.' };
    if (p.barcode && !d.force) {
      var dup = openTickets().filter(function (x) { return (x.pieces || []).some(function (q) { return q.state === 'DONE' && q.dir === dir && q.barcode === p.barcode; }); })[0];
      if (dup) return { ok: false, dup: dup.id, error: 'This barcode is already scanned ' + dir + ' on ' + dup.id + ' (' + dup.store + ').' };
    }
    function put(t) {
      var now = Date.now(), fill = null;
      if (dir === 'IN') {
        var wait = t.pieces.filter(function (q) { return q.dir === 'IN' && q.state === 'WAITING'; });
        if (d.n) fill = wait.filter(function (q) { return String(q.n) === String(d.n); })[0] || null;
        if (!fill && p.barcode) fill = wait.filter(function (q) { return q.barcode && q.barcode === p.barcode; })[0] || null;
        if (!fill) fill = wait.filter(function (q) { return q.style === p.style && q.size === p.size; })[0] || null;
      }
      if (fill) {
        fill.style = p.style || fill.style; fill.barcode = p.barcode || fill.barcode; fill.size = p.size || fill.size;
        fill.mrp = p.mrp || fill.mrp || 0; fill.desc = p.desc || fill.desc; fill.state = 'DONE'; fill.by = by; fill.at = now; fill.who = them;
      } else {
        t.pieces.push({ n: maxPiece_(t) + 1, dir: dir, state: 'DONE', style: p.style, barcode: p.barcode, size: p.size, mrp: p.mrp || 0, desc: p.desc, reqBy: '', reqAt: 0, by: by, at: now, who: them });
      }
      them_(t, them);
      return { filled: fill ? fill.n : 0 };
    }
    if (id) return txEdit(id, function (t) {
      if (t.status !== 'OPEN') return { ok: false, error: 'Ticket ' + id + ' is already ' + String(t.status).toLowerCase() + '. Start a new one.' };
      var r = put(t); refresh_(t);
      return { ok: true, id: t.id, filled: r.filled, ticket: pub(t) };
    });
    if (!String(d.store || '').trim()) return { ok: false, error: 'Choose the store.' };
    addStore(d.store);
    return txNew({ store: d.store, type: d.type || (dir === 'IN' ? 'WE' : 'THEY'), by: by, them: them }, put);
  };

  /** b = { id, mode, out, inn, by, force } — digits are enough; the full number is saved */
  API.istBill = function (pin, b, hsr, hiv, by) {
    if (!b || typeof b !== 'object') b = { id: b, inn: hsr, out: hiv, by: by };
    var id = String(b.id || '').trim(), set = set_();
    return txEdit(id, function (t) {
      if (t.status === 'CANCELLED') return { ok: false, error: 'Ticket ' + id + ' was cancelled.' };
      var mode = b.mode === 'EXCHANGE' || b.mode === 'BILLED' ? b.mode : t.mode;
      var outNo = billNo_(b.out, set.iv, set.prefix), inNo = billNo_(b.inn, mode === 'BILLED' ? set.iv : set.sr, set.prefix);
      if (outNo === null) return { ok: false, error: 'IV no. looks wrong (e.g. 4626 or ' + set.prefix + set.iv + '004626).' };
      if (inNo === null) return { ok: false, error: (mode === 'BILLED' ? 'IV' : 'SR') + ' no. for the IN side looks wrong (e.g. 306 or ' + set.prefix + (mode === 'BILLED' ? set.iv : set.sr) + '000306).' };
      if (!name_(b.by)) return { ok: false, error: 'Choose your name (Saving as).' };
      if (!outNo && !inNo && mode === t.mode) return { ok: false, error: 'Type a bill number.' };
      if (!b.force) {
        var clash = all().filter(function (x) { return x.id !== id && x.status !== 'CANCELLED' && ((outNo && (x.outBill === outNo || x.inBill === outNo)) || (inNo && (x.inBill === inNo || x.outBill === inNo))); })[0];
        if (clash) return { ok: false, clash: clash.id, error: (outNo && (clash.outBill === outNo || clash.inBill === outNo) ? outNo : inNo) + ' is already on ' + clash.id + ' (' + clash.store + ').' };
      }
      var o2 = outNo || t.outBill, i2 = inNo || (mode === t.mode ? t.inBill : '');
      t.mode = mode; t.outBill = o2 || ''; t.inBill = i2 || ''; t.billedBy = name_(b.by); t.billedMs = Date.now();
      refresh_(t);
      return { ok: true, ticket: pub(t) };
    });
  };

  /** x = { id, n, by } */
  API.istDrop = function (pin, x) {
    x = x || {};
    return txEdit(x.id, function (t) {
      if (t.status !== 'OPEN') return { ok: false, error: 'Only open tickets can be changed.' };
      var p = t.pieces.filter(function (q) { return String(q.n) === String(x.n) && q.state !== 'CANCELLED'; })[0];
      if (!p) return { ok: false, error: 'Piece not found.' };
      if (x.is && x.is !== p.style + '|' + p.size) return { ok: false, error: 'That transfer has changed. Open it and look again.' };
      p.state = 'CANCELLED';
      note_(t, 'piece ' + p.n + ' (' + p.dir + ' ' + p.style + ' ' + p.size + ') removed by ' + (name_(x.by) || '?'));
      refresh_(t);
      return { ok: true, ticket: pub(t) };
    });
  };

  /** x = { id, mode, note, them, by } — notes carry Porter trips, fares, bills, photos, flags. Customer / phone are ignored. */
  API.istInfo = function (pin, x) {
    x = x || {};
    return txEdit(x.id, function (t) {
      them_(t, x.them);
      if (x.mode === 'BILLED' || x.mode === 'EXCHANGE') t.mode = x.mode;
      if (x.note) note_(t, String(x.note).slice(0, 200));
      refresh_(t);
      return { ok: true, ticket: pub(t) };
    });
  };

  API.istCancel = function (pin, id, by) {
    return txEdit(id, function (t) {
      if (t.status !== 'OPEN') return { ok: false, error: 'Only open tickets can be cancelled.' };
      t.status = 'CANCELLED'; t.closedMs = Date.now();
      note_(t, 'cancelled by ' + (name_(by) || '?'));
      return { ok: true };
    });
  };

  /** x = { by } — manager only: every OPEN ticket → CANCELLED (kept, nothing deleted) */
  API.istClear = function (pin, x) {
    x = x || {};
    var by = name_(x.by), mgr = set_().manager;
    if (!by || by.toLowerCase() !== String(mgr || '').toLowerCase()) return { ok: false, error: 'Only ' + (mgr || 'the manager') + ' can clear open tickets.' };
    var ids = openTickets().map(function (t) { return t.id; }), n = 0;
    return Promise.all(ids.map(function (id) {
      return txEdit(id, function (t) {
        if (t.status !== 'OPEN') return { ok: true, write: false };
        t.status = 'CANCELLED'; t.closedMs = Date.now(); note_(t, 'cleared (fresh start) by ' + by); n++;
        return { ok: true };
      });
    })).then(function () { return { ok: true, n: n }; });
  };

  /** x = { id, by } — a Done IST back to OPEN; its bill numbers move to the note */
  API.istReopen = function (pin, x) {
    x = x || {};
    var by = name_(x.by);
    if (!by) return { ok: false, error: 'Choose your name (tap it at the top of IST).' };
    return txEdit(x.id, function (t) {
      if (t.status === 'OPEN') return { ok: true, write: false, ticket: pub(t) };
      if (t.status !== 'CLOSED') return { ok: false, error: t.id + ' was cancelled. Only a Done IST can be reopened.' };
      var old = [t.outBill, t.inBill].filter(function (b, i, a) { return b && a.indexOf(b) === i; }).join(' / ');
      var d = new Date(), MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
      var when = ('0' + d.getDate()).slice(-2) + '-' + MON[d.getMonth()] + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      t.status = 'OPEN'; t.closedMs = 0; t.outBill = ''; t.inBill = '';
      note_(t, 'reopened by ' + by + ' ' + when + (old ? ' (was bill ' + old + ')' : ''));
      refresh_(t);
      return { ok: true, ticket: pub(t) };
    });
  };

  // ======================================================================== the door used by index.html
  /** → Promise of { ok:true, result } (the same envelope as the Apps Script door).
   *  A refused save (wrong bill no., duplicate …) resolves with result.ok === false.
   *  No signal rejects, so the IST queue keeps it on the phone and sends it again later. */
  function run(fn, args, behind) {                      // behind: this phone already shows it, so its own copy is not a duplicate
    args = args || [];
    var pin = args[0];
    return init(pin).then(function () {
      if (!base) throw new Error('Firebase not ready');
      RAW = !!behind; try { return API[fn].apply(null, args); } finally { RAW = false; }
    }).then(function (result) {
      return { ok: true, result: result };
    }, function (e) {
      if (denied(e)) { lsw(KEY_LS, null); ready = null; return { ok: true, result: { ok: false, error: 'Firebase refused this phone — close and reopen Stock Check.' } }; }
      if (fn === 'istList') return { ok: true, result: { ok: false, error: String(e && e.message || e) } };
      throw e;                                          // offline / timeout → retried by the queue
    });
  }
  var QUICK = { istRequest: 1, istScan: 1, istBill: 1, istDrop: 1, istInfo: 1, istCancel: 1 };
  /** → the answer now, from this phone's own copy, or null when it has to come from the database (a new transfer, a refusal, not loaded yet) */
  function quick(fn, args) {
    if (!base || !SU || !GOT.open || !GOT.recent || ERR || !QUICK[fn]) return null;
    var x = args[1]; if (!(fn === 'istCancel' ? x : x && x.id)) return null;
    TRY = true; var r = null; try { r = API[fn].apply(null, args); } catch (e) { r = null; } finally { TRY = false; }
    return r && r.ok && !r.then ? r : null;
  }
  /** the real save has answered. Refused: the database's own version shows again */
  function settle(id, ok) {
    var h = HOLD[id]; if (!h) return;
    if (!ok) delete HOLD[id];
    else if (--h.n <= 0) { if (LAST[id]) h.t = LAST[id]; h.at = h.t.touched || 0; h.done = Date.now(); setTimeout(changed, 15500); }
    changed();
  }
  /** what the database has, without this phone's unsent changes */
  function raw() { RAW = true; try { return all().map(pub); } finally { RAW = false; } }
  /** a new connection after the phone slept, then one real answer to prove it works */
  function again(reconnect) {
    if (!base) return Promise.reject(new Error('Firebase not ready'));
    var p = reconnect && db.disableNetwork ? db.disableNetwork().then(function () { return db.enableNetwork(); }, function () { return db.enableNetwork(); }) : Promise.resolve();
    return p.then(function () { return base.collection('meta').doc('counter').get({ source: 'server' }); });
  }
  var api = { quick: quick, settle: settle, raw: raw, again: again, held: function (id) { return !!(HOLD[id] && !HOLD[id].done); }, run: run, has: function (fn) { return !!FNS[fn]; }, dirty: function () { if (SU) SU.at = 0; }, state: function () { return { ready: !!base, err: ERR, tickets: all().length }; } };
  window.__ckFb = api;
  if (window.__ckFbReg) window.__ckFbReg(api);
})();
