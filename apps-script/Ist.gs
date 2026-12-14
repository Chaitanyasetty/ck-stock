/**
 * CK Stock Check · IST (inter-store transfer) · Ist.gs · v2.2 · 14 Dec 2026
 * ---------------------------------------------------------------------------
 * REPLACES Ist.gs v2.0 in the SAME Apps Script project as Code.gs / PanIndia.gs / Api.gs / IstContacts.
 * Paste it over the file named "Ist" (Ist must sit BELOW Api, IstContacts BELOW Ist), then
 * Deploy → Manage deployments → edit the live-scan deployment → New version.
 *
 * v2.2 · SPEED: the sheet is read ONCE per save (v2.0 read it 3–4 times); pieces are written in one go.
 *        MISTAKE GUARDS: a barcode already sent OUT (or received IN) on an open ticket is flagged ·
 *        the IN bill number cannot be the same as the OUT bill number · a piece cannot be scanned on a
 *        closed / cancelled ticket · names, phones and sizes are cleaned before they are saved.
 *        Same calls, same tabs, same columns as v2.0 — the phone app needs no change for this file.
 *
 * Calls (all PIN-checked with pinGate_ from Code.gs; the live-scan door passes at most 4 values):
 *   istList(pin) · istRequest(pin, r) · istScan(pin, d) · istBill(pin, b) · istDrop(pin, x)
 *   istInfo(pin, x) · istPhone(pin, x) · istCancel(pin, id, by)
 * Tabs: "IST Tickets" (one row per ticket) · "IST Pieces" (one row per piece) · "IST Setup" (staff, stores, settings)
 * A ticket CLOSES when at least one piece went OUT and one came IN, nothing is waiting, and both bill numbers are in.
 */

var IST = {
  TICKETS: 'IST Tickets',
  PIECES: 'IST Pieces',
  SETUP: 'IST Setup',
  OLD_LOG: 'IST Log',
  SHEET_PROP: 'IST_SHEET_ID',
  RECENT_DAYS: 7,
  STAFF: ['Chaitu', 'Shameena', 'Poonam', 'Rohini', 'Sonam', 'Ravi', 'Anjali', 'Kalyan'],
  STORES: ['Banjara Hills'],
  SETTINGS: [
    ['Our store', 'CK Sarath City'],
    ['Bill prefix', 'K07'],
    ['SR code', 'HSR'],
    ['IV code', 'HIV'],
    ['Late after (days)', '2'],
    ['Default bill mode', 'BILLED']
  ],
  T_HEAD: ['Ticket', 'Opened', 'Store', 'Type', 'Bill mode', 'Status', 'Out pcs', 'In pcs', 'Waiting',
           'Out MRP', 'In MRP', 'Price check', 'IV no. (out)', 'In bill no.', 'Billed by', 'Billed at',
           'Customer', 'Customer phone', 'Their staff', 'Opened by', 'Closed at', 'Note'],
  P_HEAD: ['Ticket', 'Piece', 'Dir', 'State', 'Style', 'Barcode', 'Size', 'MRP', 'Description',
           'Requested by', 'Requested at', 'Scanned by', 'Scanned at', 'Their staff']
};
var IST_T = {}, IST_P = {};
IST.T_HEAD.forEach(function (h, i) { IST_T[h] = i; });
IST.P_HEAD.forEach(function (h, i) { IST_P[h] = i; });
var IST_DT = 'dd-mmm-yy hh:mm';
var IST_P_FMT = IST.P_HEAD.map(function (h) { return /^(Ticket|Barcode|Size|Style)$/.test(h) ? '@' : / at$/.test(h) ? IST_DT : h === 'MRP' ? '0' : 'General'; });
var IST_T_FMT = IST.T_HEAD.map(function (h) { return /^(Ticket|IV no\. \(out\)|In bill no\.|Customer phone)$/.test(h) ? '@' : /^(Opened|Billed at|Closed at)$/.test(h) ? IST_DT : 'General'; });
var IST_MEMO = {};                                   // per call: setup is read once

if (typeof API_CALLS !== 'undefined') {
  API_CALLS.istList    = function (a) { return istList.apply(null, a); };
  API_CALLS.istRequest = function (a) { return istRequest.apply(null, a); };
  API_CALLS.istScan    = function (a) { return istScan.apply(null, a); };
  API_CALLS.istBill    = function (a) { return istBill.apply(null, a); };
  API_CALLS.istDrop    = function (a) { return istDrop.apply(null, a); };
  API_CALLS.istInfo    = function (a) { return istInfo.apply(null, a); };
  API_CALLS.istPhone   = function (a) { return istPhone.apply(null, a); };
  API_CALLS.istCancel  = function (a) { return istCancel.apply(null, a); };
}

// ================================================================== phone calls
function istList(pin) {
  var g = istGate_(pin); if (!g.ok) return g;
  try {
    var db = istDb_(), cut = Date.now() - IST.RECENT_DAYS * 864e5, su = istSu_();
    var out = db.tickets.filter(function (t) { return t.status === 'OPEN' || t.openedMs >= cut || t.closedMs >= cut; }).map(istPublic_);
    return { ok: true, v: 2, now: Date.now(), tickets: out, staff: su.staff, stores: su.stores, phones: su.phones, settings: su.settings };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/** r = { id?, store, pieces:[{style, barcode, size, mrp, desc}], by, them, customer, phone, mode, note, storePhone } */
function istRequest(pin, r) {
  var g = istGate_(pin); if (!g.ok) return g;
  r = r || {};
  var pieces = (r.pieces || []).map(istCleanPiece_).filter(function (p) { return p.style || p.barcode; });
  if (!pieces.length) return { ok: false, error: 'No pieces in the request.' };
  if (pieces.some(function (p) { return !p.size; })) return { ok: false, error: 'Every piece needs a size.' };
  var by = istName_(r.by), them = istName_(r.them);
  if (!by) return { ok: false, error: 'Choose your name (Saving as).' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), id = String(r.id || '').trim(), now = new Date(), t;
    if (id) {
      t = istTicket_(db, id);
      if (!t) return { ok: false, error: 'Ticket ' + id + ' not found.' };
      if (t.status !== 'OPEN') return { ok: false, error: 'Ticket ' + id + ' is already ' + t.status.toLowerCase() + '.' };
    } else {
      if (!String(r.store || '').trim()) return { ok: false, error: 'Choose the store.' };
      t = istNewTicket_(db, { store: r.store, type: 'WE', by: by, them: them, customer: r.customer, phone: r.phone, mode: r.mode, note: r.note });
    }
    var n = istMaxPiece_(t), rows = [], fresh = [];
    pieces.forEach(function (p) {
      var q = { n: ++n, dir: 'IN', state: 'WAITING', style: p.style, barcode: p.barcode, size: p.size, mrp: p.mrp || 0, desc: p.desc,
        reqBy: by, reqAt: now.getTime(), by: '', at: 0, who: them };
      fresh.push(q); rows.push(istPieceRow_(t.id, q));
    });
    var r0 = istAppendRows_(db.ps, rows, IST_P_FMT);
    fresh.forEach(function (q, i) { q.row = r0 + i; t.pieces.push(q); });
    if (r.id) istInfoWrite_(db, t, { them: them, customer: r.customer, phone: r.phone });
    if (r.storePhone && r.store) istSavePhone_(r.store, r.storePhone);
    istAddStore_(t.store);
    return { ok: true, id: t.id, ticket: istRefresh_(db, t) };
  } finally { lock.releaseLock(); }
}

/** d = { dir:'OUT'|'IN', id?, n? (waiting piece to fill), store, type, style, barcode, size, mrp, desc, by, them, force } */
function istScan(pin, d) {
  var g = istGate_(pin); if (!g.ok) return g;
  d = d || {};
  var dir = d.dir === 'IN' ? 'IN' : d.dir === 'OUT' ? 'OUT' : '';
  if (!dir) return { ok: false, error: 'Choose OUT or IN.' };
  var p = istCleanPiece_(d), by = istName_(d.by), them = istName_(d.them);
  if (!p.barcode && !p.style) return { ok: false, error: 'No barcode.' };
  if (!p.size) return { ok: false, error: 'Type the size.' };
  if (!by) return { ok: false, error: 'Choose your name (Saving as).' };
  if (!them) return { ok: false, error: dir === 'OUT' ? 'Type who is receiving it at the other store.' : 'Type who sent it from the other store.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), now = new Date(), id = String(d.id || '').trim(), t = null;
    if (p.barcode && !d.force) {                     // the same piece already logged this way on an open ticket
      var dup = null;
      db.tickets.some(function (x) { if (x.status === 'OPEN' && x.pieces.some(function (q) { return q.state === 'DONE' && q.dir === dir && q.barcode === p.barcode; })) { dup = x; return true; } return false; });
      if (dup) return { ok: false, dup: dup.id, error: 'This barcode is already scanned ' + dir + ' on ' + dup.id + ' (' + dup.store + ').' };
    }
    if (id) {
      t = istTicket_(db, id);
      if (!t) return { ok: false, error: 'Ticket ' + id + ' not found.' };
      if (t.status !== 'OPEN') return { ok: false, error: 'Ticket ' + id + ' is already ' + t.status.toLowerCase() + '. Start a new one.' };
    } else {
      if (!String(d.store || '').trim()) return { ok: false, error: 'Choose the store.' };
      t = istNewTicket_(db, { store: d.store, type: d.type || (dir === 'IN' ? 'WE' : 'THEY'), by: by, them: them });
      istAddStore_(t.store);
    }
    var fill = null;
    if (dir === 'IN') {
      var wait = t.pieces.filter(function (q) { return q.dir === 'IN' && q.state === 'WAITING'; });
      if (d.n) fill = wait.filter(function (q) { return String(q.n) === String(d.n); })[0] || null;
      if (!fill && p.barcode) fill = wait.filter(function (q) { return q.barcode && q.barcode === p.barcode; })[0] || null;
      if (!fill) fill = wait.filter(function (q) { return q.style === p.style && q.size === p.size; })[0] || null;
    }
    if (fill) {
      fill.style = p.style || fill.style; fill.barcode = p.barcode || fill.barcode; fill.size = p.size || fill.size;
      fill.mrp = p.mrp || fill.mrp || 0; fill.desc = p.desc || fill.desc; fill.state = 'DONE'; fill.by = by; fill.at = now.getTime(); fill.who = them;
      db.ps.getRange(fill.row, 1, 1, IST.P_HEAD.length).setNumberFormats([IST_P_FMT]).setValues([istPieceRow_(t.id, fill)]);
    } else {
      var q = { n: istMaxPiece_(t) + 1, dir: dir, state: 'DONE', style: p.style, barcode: p.barcode, size: p.size, mrp: p.mrp || 0, desc: p.desc,
        reqBy: '', reqAt: 0, by: by, at: now.getTime(), who: them };
      q.row = istAppendRows_(db.ps, [istPieceRow_(t.id, q)], IST_P_FMT);
      t.pieces.push(q);
    }
    istInfoWrite_(db, t, { them: them });
    return { ok: true, id: t.id, filled: fill ? fill.n : 0, ticket: istRefresh_(db, t) };
  } finally { lock.releaseLock(); }
}

/** b = { id, mode:'BILLED'|'EXCHANGE', out, inn, by, force } — digits are enough; the full number is saved */
function istBill(pin, b, hsr, hiv, by) {
  var g = istGate_(pin); if (!g.ok) return g;
  if (!b || typeof b !== 'object') b = { id: b, inn: hsr, out: hiv, by: by };
  var id = String(b.id || '').trim();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), t = istTicket_(db, id), set = istSu_().settings;
    if (!t) return { ok: false, error: 'Ticket ' + id + ' not found.' };
    if (t.status === 'CANCELLED') return { ok: false, error: 'Ticket ' + id + ' was cancelled.' };
    var mode = b.mode === 'EXCHANGE' || b.mode === 'BILLED' ? b.mode : t.mode;
    var outNo = istBillNo_(b.out, set.iv, set.prefix), inNo = istBillNo_(b.inn, mode === 'BILLED' ? set.iv : set.sr, set.prefix);
    if (outNo === null) return { ok: false, error: 'IV no. looks wrong (e.g. 4626 or ' + set.prefix + set.iv + '004626).' };
    if (inNo === null) return { ok: false, error: (mode === 'BILLED' ? 'IV' : 'SR') + ' no. for the IN side looks wrong (e.g. 306 or ' + set.prefix + (mode === 'BILLED' ? set.iv : set.sr) + '000306).' };
    if (!istName_(b.by)) return { ok: false, error: 'Choose your name (Saving as).' };
    if (!outNo && !inNo && mode === t.mode) return { ok: false, error: 'Type a bill number.' };
    var o2 = outNo || t.outBill, i2 = inNo || (mode === t.mode ? t.inBill : '');
    if (o2 && i2 && o2 === i2) return { ok: false, error: 'The OUT and IN bill numbers are the same (' + o2 + '). Each side has its own bill.' };
    if (!b.force) {
      var clash = db.tickets.filter(function (x) { return x.id !== id && x.status !== 'CANCELLED' && ((outNo && (x.outBill === outNo || x.inBill === outNo)) || (inNo && (x.inBill === inNo || x.outBill === inNo))); })[0];
      if (clash) return { ok: false, clash: clash.id, error: (outNo && (clash.outBill === outNo || clash.inBill === outNo) ? outNo : inNo) + ' is already on ' + clash.id + ' (' + clash.store + ').' };
    }
    t.mode = mode; t.outBill = o2 || ''; t.inBill = i2 || ''; t.billedBy = istName_(b.by);
    db.ts.getRange(t.row, IST_T['Bill mode'] + 1).setValue(mode);
    db.ts.getRange(t.row, IST_T['IV no. (out)'] + 1, 1, 4).setNumberFormats([['@', '@', 'General', IST_DT]])
      .setValues([[t.outBill, t.inBill, t.billedBy, new Date()]]);
    return { ok: true, ticket: istRefresh_(db, t) };
  } finally { lock.releaseLock(); }
}

/** x = { id, n, by } — a piece logged by mistake, or a requested size the store does not have after all */
function istDrop(pin, x) {
  var g = istGate_(pin); if (!g.ok) return g;
  x = x || {};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), t = istTicket_(db, x.id);
    if (!t) return { ok: false, error: 'Ticket ' + x.id + ' not found.' };
    if (t.status !== 'OPEN') return { ok: false, error: 'Only open tickets can be changed.' };
    var p = t.pieces.filter(function (q) { return String(q.n) === String(x.n) && q.state !== 'CANCELLED'; })[0];
    if (!p) return { ok: false, error: 'Piece not found.' };
    p.state = 'CANCELLED';
    db.ps.getRange(p.row, IST_P['State'] + 1).setValue('CANCELLED');
    istNote_(db, t, 'piece ' + p.n + ' (' + p.dir + ' ' + p.style + ' ' + p.size + ') removed by ' + (istName_(x.by) || '?'));
    return { ok: true, ticket: istRefresh_(db, t) };
  } finally { lock.releaseLock(); }
}

/** x = { id, customer, phone, mode, note, them, by } — only the fields sent are changed */
function istInfo(pin, x) {
  var g = istGate_(pin); if (!g.ok) return g;
  x = x || {};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), t = istTicket_(db, x.id);
    if (!t) return { ok: false, error: 'Ticket ' + x.id + ' not found.' };
    istInfoWrite_(db, t, x, true);
    if (x.mode === 'BILLED' || x.mode === 'EXCHANGE') { t.mode = x.mode; db.ts.getRange(t.row, IST_T['Bill mode'] + 1).setValue(x.mode); }
    if (x.note) istNote_(db, t, String(x.note).slice(0, 200));
    return { ok: true, ticket: istRefresh_(db, t) };
  } finally { lock.releaseLock(); }
}

/** x = { store, phone } */
function istPhone(pin, x) {
  var g = istGate_(pin); if (!g.ok) return g;
  x = x || {};
  var ph = istCleanPhone_(x.phone);
  if (!ph) return { ok: false, error: 'Phone number looks wrong.' };
  if (!String(x.store || '').trim()) return { ok: false, error: 'No store.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { istAddStore_(x.store); istSavePhone_(x.store, ph); return { ok: true, store: String(x.store).trim(), phone: ph }; }
  finally { lock.releaseLock(); }
}

function istCancel(pin, id, by) {
  var g = istGate_(pin); if (!g.ok) return g;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var db = istDb_(), t = istTicket_(db, id);
    if (!t) return { ok: false, error: 'Ticket ' + id + ' not found.' };
    if (t.status !== 'OPEN') return { ok: false, error: 'Only open tickets can be cancelled.' };
    db.ts.getRange(t.row, IST_T['Status'] + 1).setValue('CANCELLED');
    db.ts.getRange(t.row, IST_T['Closed at'] + 1).setNumberFormat(IST_DT).setValue(new Date());
    istNote_(db, t, 'cancelled by ' + (istName_(by) || '?'));
    db.ts.getRange(t.row, 1, 1, IST.T_HEAD.length).setFontColor('#8a847c');
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ================================================================== reading (once per call)
function istDb_() {
  var ts = istSheet_(IST.TICKETS, IST.T_HEAD), ps = istSheet_(IST.PIECES, IST.P_HEAD);
  istMigrate_(ts, ps);
  var tl = ts.getLastRow(), pl = ps.getLastRow();
  var tv = tl > 1 ? ts.getRange(2, 1, tl - 1, IST.T_HEAD.length).getValues() : [];
  var pv = pl > 1 ? ps.getRange(2, 1, pl - 1, IST.P_HEAD.length).getValues() : [];
  var byId = {}, tickets = [];
  tv.forEach(function (r, i) {
    var id = String(r[IST_T['Ticket']] || ''); if (!id) return;
    var t = {
      id: id, row: i + 2, openedMs: istMs_(r[IST_T['Opened']]), store: String(r[IST_T['Store']] || ''),
      type: /they/i.test(String(r[IST_T['Type']])) ? 'They requested' : 'We requested',
      mode: String(r[IST_T['Bill mode']] || 'EXCHANGE') === 'BILLED' ? 'BILLED' : 'EXCHANGE',
      status: String(r[IST_T['Status']] || 'OPEN'), price: String(r[IST_T['Price check']] || ''),
      outBill: String(r[IST_T['IV no. (out)']] || ''), inBill: String(r[IST_T['In bill no.']] || ''),
      billedBy: String(r[IST_T['Billed by']] || ''), customer: String(r[IST_T['Customer']] || ''),
      phone: String(r[IST_T['Customer phone']] || ''), them: String(r[IST_T['Their staff']] || ''),
      openedBy: String(r[IST_T['Opened by']] || ''), closedMs: istMs_(r[IST_T['Closed at']]), note: String(r[IST_T['Note']] || ''),
      pieces: []
    };
    byId[id] = t; tickets.push(t);
  });
  pv.forEach(function (r, i) {
    var t = byId[String(r[IST_P['Ticket']] || '')]; if (!t) return;
    t.pieces.push({
      n: Number(r[IST_P['Piece']]) || 0, row: i + 2, dir: String(r[IST_P['Dir']]) === 'IN' ? 'IN' : 'OUT',
      state: String(r[IST_P['State']] || 'DONE'), style: String(r[IST_P['Style']] || ''), barcode: String(r[IST_P['Barcode']] || ''),
      size: String(r[IST_P['Size']] || ''), mrp: Number(r[IST_P['MRP']]) || 0, desc: String(r[IST_P['Description']] || ''),
      reqBy: String(r[IST_P['Requested by']] || ''), reqAt: istMs_(r[IST_P['Requested at']]),
      by: String(r[IST_P['Scanned by']] || ''), at: istMs_(r[IST_P['Scanned at']]), who: String(r[IST_P['Their staff']] || '')
    });
  });
  tickets.forEach(function (t) { t.pieces.sort(function (a, b) { return a.n - b.n; }); });
  return { ts: ts, ps: ps, tickets: tickets, byId: byId };
}
function istTicket_(db, id) { return db.byId[String(id || '').trim()] || null; }

/** totals / price check / status from the ticket in memory; ONE write for the summary cells */
function istRefresh_(db, t) {
  var live = t.pieces.filter(function (p) { return p.state !== 'CANCELLED'; });
  var out = live.filter(function (p) { return p.dir === 'OUT'; }), inn = live.filter(function (p) { return p.dir === 'IN'; });
  var outDone = out.filter(function (p) { return p.state === 'DONE'; }).length, inDone = inn.filter(function (p) { return p.state === 'DONE'; }).length;
  var waiting = inn.filter(function (p) { return p.state === 'WAITING'; }).length;
  var outMrp = out.reduce(function (a, p) { return a + (p.mrp || 0); }, 0), inMrp = inn.reduce(function (a, p) { return a + (p.mrp || 0); }, 0);
  var price = (out.length === inn.length || !waiting) ? istPriceText_(out, inn, outMrp, inMrp) : (out.length && inn.length ? 'pending' : '');
  var close = t.status === 'OPEN' && outDone >= 1 && inDone >= 1 && waiting === 0 && t.outBill && t.inBill;
  if (close) { t.status = 'CLOSED'; t.closedMs = Date.now(); }
  t.price = price;
  var sh = db.ts, row = t.row;
  sh.getRange(row, IST_T['Status'] + 1, 1, 7).setValues([[t.status, outDone, inDone, waiting, outMrp || '', inMrp || '', price]]);
  sh.getRange(row, IST_T['Price check'] + 1).setFontColor(/^DIFF/.test(price) ? '#8f2f36' : /^MRP/.test(price) ? '#7a6128' : '#2f6b4f').setFontWeight(/^DIFF/.test(price) ? 'bold' : 'normal');
  if (close) {
    sh.getRange(row, IST_T['Closed at'] + 1).setNumberFormat(IST_DT).setValue(new Date(t.closedMs));
    sh.getRange(row, 1, 1, IST_T['Price check']).setBackground('#f1f5f1');
  }
  return istPublic_(t);
}
function istPublic_(t) {
  if (!t) return null;
  var o = {}; for (var k in t) if (k !== 'row') o[k] = t[k];
  o.pieces = t.pieces.map(function (p) { var q = {}; for (var k2 in p) if (k2 !== 'row') q[k2] = p[k2]; return q; });
  return o;
}

// ================================================================== writing helpers
function istNewTicket_(db, x) {
  var id = istNextId_(db), set = istSu_().settings, now = new Date();
  var t = {
    id: id, openedMs: now.getTime(), store: String(x.store).trim().slice(0, 60), type: x.type === 'THEY' ? 'They requested' : 'We requested',
    mode: x.mode === 'EXCHANGE' || x.mode === 'BILLED' ? x.mode : set.mode, status: 'OPEN', price: '', outBill: '', inBill: '', billedBy: '',
    customer: String(x.customer || '').trim().slice(0, 60), phone: istCleanPhone_(x.phone) || '', them: istName_(x.them),
    openedBy: istName_(x.by), closedMs: 0, note: String(x.note || '').slice(0, 200), pieces: []
  };
  var row = IST.T_HEAD.map(function () { return ''; });
  row[IST_T['Ticket']] = id; row[IST_T['Opened']] = now; row[IST_T['Store']] = t.store; row[IST_T['Type']] = t.type;
  row[IST_T['Bill mode']] = t.mode; row[IST_T['Status']] = 'OPEN'; row[IST_T['Out pcs']] = 0; row[IST_T['In pcs']] = 0; row[IST_T['Waiting']] = 0;
  row[IST_T['Customer']] = t.customer; row[IST_T['Customer phone']] = t.phone; row[IST_T['Their staff']] = t.them;
  row[IST_T['Opened by']] = t.openedBy; row[IST_T['Note']] = t.note;
  t.row = istAppendRows_(db.ts, [row], IST_T_FMT);
  db.byId[id] = t; db.tickets.push(t);
  return t;
}
function istPieceRow_(id, q) {
  var r = IST.P_HEAD.map(function () { return ''; });
  r[IST_P['Ticket']] = id; r[IST_P['Piece']] = q.n; r[IST_P['Dir']] = q.dir; r[IST_P['State']] = q.state;
  r[IST_P['Style']] = q.style || ''; r[IST_P['Barcode']] = q.barcode || ''; r[IST_P['Size']] = q.size || ''; r[IST_P['MRP']] = q.mrp || '';
  r[IST_P['Description']] = q.desc || ''; r[IST_P['Requested by']] = q.reqBy || ''; r[IST_P['Requested at']] = q.reqAt ? new Date(q.reqAt) : '';
  r[IST_P['Scanned by']] = q.by || ''; r[IST_P['Scanned at']] = q.at ? new Date(q.at) : ''; r[IST_P['Their staff']] = q.who || '';
  return r;
}
/** rows written in one call; returns the first row number */
function istAppendRows_(sh, rows, fmt) {
  var r0 = sh.getLastRow() + 1, w = rows[0].length;
  if (r0 + rows.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 50);
  var rng = sh.getRange(r0, 1, rows.length, w);
  if (fmt) rng.setNumberFormats(rows.map(function () { return fmt; }));
  rng.setValues(rows);
  return r0;
}
function istInfoWrite_(db, t, x, explicit) {
  if (!t || !t.row) return;
  var sh = db.ts, nm = istName_(x.them);
  if (nm && t.them.toLowerCase().split(' · ').indexOf(nm.toLowerCase()) < 0) {
    t.them = t.them ? t.them + ' · ' + nm : nm;
    sh.getRange(t.row, IST_T['Their staff'] + 1).setValue(t.them);
  }
  if (x.customer != null && (explicit || String(x.customer).trim())) { t.customer = String(x.customer).trim().slice(0, 60); sh.getRange(t.row, IST_T['Customer'] + 1).setValue(t.customer); }
  if (x.phone != null && (explicit || String(x.phone).trim())) { t.phone = istCleanPhone_(x.phone) || ''; sh.getRange(t.row, IST_T['Customer phone'] + 1).setNumberFormat('@').setValue(t.phone); }
}
function istNote_(db, t, text) {
  t.note = (t.note ? t.note + ' · ' : '') + text;
  db.ts.getRange(t.row, IST_T['Note'] + 1).setValue(t.note);
}
function istNextId_(db) {
  var max = 0;
  db.tickets.forEach(function (t) { var m = /^IST-(\d+)$/.exec(t.id); if (m) max = Math.max(max, Number(m[1])); });
  return 'IST-' + ('0000' + (max + 1)).slice(-4);
}
function istMaxPiece_(t) { return t.pieces.reduce(function (a, p) { return Math.max(a, p.n || 0); }, 0); }
function istName_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/\b\w/g, function (c) { return c.toUpperCase(); }).slice(0, 60); }
function istCleanPiece_(p) {
  p = p || {};
  return {
    style: String(p.style || '').trim().toUpperCase().slice(0, 40), barcode: String(p.barcode || '').replace(/\s+/g, '').slice(0, 30),
    size: String(p.size || '').trim().toUpperCase().slice(0, 12), mrp: Math.round(Number(String(p.mrp == null ? '' : p.mrp).replace(/[^\d.]/g, '')) || 0),
    desc: String(p.desc || '').trim().slice(0, 80)
  };
}
function istCleanPhone_(v) {
  var d = String(v == null ? '' : v).replace(/[^\d+]/g, '');
  var digits = d.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  return d.charAt(0) === '+' ? '+' + digits : digits;
}
/** '' → '' ; '4626' → 'K07HIV004626' ; 'K07HIV004626' → same ; junk → null */
function istBillNo_(v, kind, prefix) {
  v = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
  if (!v) return '';
  if (/^\d{1,6}$/.test(v)) return prefix + kind + ('000000' + v).slice(-6);
  if (new RegExp('^[A-Z0-9]{1,5}' + kind + '\\d{3,8}$').test(v)) return v;
  return null;
}
function istPriceText_(out, inn, a, b) {
  if (!out.length || !inn.length) return '';
  if (out.some(function (p) { return !p.mrp; }) || inn.some(function (p) { return !p.mrp; })) return 'MRP missing';
  if (a === b) return 'OK';
  return 'DIFF ₹' + Math.abs(a - b).toLocaleString('en-IN') + ' (Out ₹' + a.toLocaleString('en-IN') + ' · In ₹' + b.toLocaleString('en-IN') + ')';
}

// ================================================================== sheets
function istGate_(pin) {
  IST_MEMO = {};                                     // fresh per call
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'Ist.gs must be in the same project as Code.gs.' };
  var g = pinGate_(pin);
  return g && g.ok ? { ok: true } : { ok: false, message: (g && g.message) || 'Wrong PIN.' };
}
function istBook_() {
  if (IST_MEMO.book) return IST_MEMO.book;
  var ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) {}
  if (!ss) {
    var p = PropertiesService.getScriptProperties(), id = p.getProperty(IST.SHEET_PROP);
    if (id) ss = SpreadsheetApp.openById(id);
    else { ss = SpreadsheetApp.create('IST Log'); p.setProperty(IST.SHEET_PROP, ss.getId()); }
  }
  return (IST_MEMO.book = ss);
}
function istSheet_(name, head) {
  var key = 'sh_' + name; if (IST_MEMO[key]) return IST_MEMO[key];
  var ss = istBook_(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#161514').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), 1).setNumberFormat('@');
  }
  return (IST_MEMO[key] = sh);
}
function istMs_(d) { return d instanceof Date ? d.getTime() : (d ? Date.parse(d) || 0 : 0); }

function istSu_() { return IST_MEMO.su || (IST_MEMO.su = istSetup_()); }
function istSetup_() {
  var ss = istBook_(), sh = ss.getSheetByName(IST.SETUP);
  if (!sh) {
    sh = ss.insertSheet(IST.SETUP);
    sh.getRange(1, 1, 1, 3).setValues([['Staff (edit freely)', 'Stores (edit freely)', 'Store phone']]).setFontWeight('bold');
    var n = Math.max(IST.STAFF.length, IST.STORES.length);
    sh.getRange(2, 1, n, 2).setValues(Array.apply(null, Array(n)).map(function (_, i) { return [IST.STAFF[i] || '', IST.STORES[i] || '']; }));
  }
  var last = Math.max(sh.getLastRow(), 2);
  var v = sh.getRange(1, 1, last, 6).getValues(), head = v.shift();
  if (String(head[2]) !== 'Store phone') sh.getRange(1, 3).setValue('Store phone').setFontWeight('bold');
  if (String(head[4]) !== 'Setting') {
    sh.getRange(1, 5, 1, 2).setValues([['Setting', 'Value (edit freely)']]).setFontWeight('bold');
    sh.getRange(2, 6, IST.SETTINGS.length, 1).setNumberFormat('@');
    sh.getRange(2, 5, IST.SETTINGS.length, 2).setValues(IST.SETTINGS);
    v = sh.getRange(2, 1, Math.max(sh.getLastRow(), 2) - 1, 6).getValues();
  }
  var kv = {}; v.forEach(function (r) { var k = String(r[4]).trim(); if (k) kv[k] = String(r[5]).trim(); });
  IST.SETTINGS.forEach(function (s) { if (!kv[s[0]]) kv[s[0]] = s[1]; });
  var phones = {};
  v.forEach(function (r) { var s = String(r[1]).trim(), p = String(r[2]).trim(); if (s && p) phones[s] = p; });
  return {
    sh: sh, col: v.map(function (r) { return String(r[1]).trim(); }),
    staff: v.map(function (r) { return String(r[0]).trim(); }).filter(String),
    stores: v.map(function (r) { return String(r[1]).trim(); }).filter(String),
    phones: phones,
    settings: {
      store: kv['Our store'], prefix: String(kv['Bill prefix']).toUpperCase(), sr: String(kv['SR code']).toUpperCase(),
      iv: String(kv['IV code']).toUpperCase(), late: Number(kv['Late after (days)']) || 2,
      mode: String(kv['Default bill mode']).toUpperCase() === 'EXCHANGE' ? 'EXCHANGE' : 'BILLED'
    }
  };
}
function istStoreRow_(su, name) {
  name = String(name || '').trim().toLowerCase(); if (!name) return 0;
  for (var i = 0; i < su.col.length; i++) if (su.col[i].toLowerCase() === name) return i + 2;
  return 0;
}
function istAddStore_(name) {
  name = String(name || '').trim(); if (!name) return;
  var su = istSu_(); if (istStoreRow_(su, name)) return;
  var r = 0; while (r < su.col.length && su.col[r]) r++;
  su.sh.getRange(2 + r, 2).setValue(name);
  if (r < su.col.length) su.col[r] = name; else su.col.push(name);
  su.stores.push(name);
}
function istSavePhone_(store, phone) {
  var ph = istCleanPhone_(phone); if (!ph) return;
  istAddStore_(store);
  var su = istSu_(), r = istStoreRow_(su, store);
  if (r) { su.sh.getRange(r, 3).setNumberFormat('@').setValue(ph); su.phones[String(store).trim()] = ph; }
}

/** v1 → v2: copy the old "IST Log" (one OUT + one IN per row) into the new tabs, once */
function istMigrate_(ts, ps) {
  if (IST_MEMO.migrated) return; IST_MEMO.migrated = true;
  if (ts.getLastRow() > 1) return;                   // already has tickets: nothing to copy
  var pp = PropertiesService.getScriptProperties();
  if (pp.getProperty('IST_V2_MIGRATED') === '1') return;
  var old = istBook_().getSheetByName(IST.OLD_LOG);
  if (!old || old.getLastRow() < 2) { pp.setProperty('IST_V2_MIGRATED', '1'); return; }
  var w = Math.min(old.getLastColumn(), 26), head = old.getRange(1, 1, 1, w).getValues()[0].map(String), C = {};
  head.forEach(function (h, i) { C[h] = i; });
  var rows = old.getRange(2, 1, old.getLastRow() - 1, w).getValues();
  var g = function (r, h) { return C[h] == null ? '' : r[C[h]]; };
  var T = [], P = [];
  rows.forEach(function (r) {
    var id = String(g(r, 'Ticket') || ''); if (!id) return;
    var tr = IST.T_HEAD.map(function () { return ''; }), n = 0;
    tr[IST_T['Ticket']] = id; tr[IST_T['Opened']] = g(r, 'Opened'); tr[IST_T['Store']] = g(r, 'Store'); tr[IST_T['Type']] = g(r, 'Type');
    tr[IST_T['Bill mode']] = 'EXCHANGE'; tr[IST_T['Status']] = g(r, 'Status') || 'OPEN';
    tr[IST_T['IV no. (out)']] = g(r, 'HIV no.'); tr[IST_T['In bill no.']] = g(r, 'HSR no.');
    tr[IST_T['Billed by']] = g(r, 'Billed by'); tr[IST_T['Billed at']] = g(r, 'Billed at'); tr[IST_T['Closed at']] = g(r, 'Closed at');
    tr[IST_T['Price check']] = g(r, 'Price check'); tr[IST_T['Note']] = String(g(r, 'Note') || '') + (g(r, 'Note') ? ' · ' : '') + 'from IST Log (v1)';
    tr[IST_T['Their staff']] = [g(r, 'Out to (their staff)'), g(r, 'In from (their staff)')].filter(function (x) { return String(x).trim(); }).join(' · ');
    ['Out', 'In'].forEach(function (d) {
      if (!g(r, d + ' barcode') && !g(r, d + ' style')) return;
      var pr = IST.P_HEAD.map(function () { return ''; });
      pr[IST_P['Ticket']] = id; pr[IST_P['Piece']] = ++n; pr[IST_P['Dir']] = d.toUpperCase(); pr[IST_P['State']] = 'DONE';
      pr[IST_P['Style']] = g(r, d + ' style'); pr[IST_P['Barcode']] = String(g(r, d + ' barcode')); pr[IST_P['Size']] = g(r, d + ' size');
      pr[IST_P['MRP']] = g(r, d + ' MRP'); pr[IST_P['Scanned by']] = g(r, d + ' by'); pr[IST_P['Scanned at']] = g(r, d + ' at');
      pr[IST_P['Their staff']] = d === 'Out' ? g(r, 'Out to (their staff)') : g(r, 'In from (their staff)');
      P.push(pr);
    });
    tr[IST_T['Out pcs']] = g(r, 'Out barcode') || g(r, 'Out style') ? 1 : 0;
    tr[IST_T['In pcs']] = g(r, 'In barcode') || g(r, 'In style') ? 1 : 0;
    tr[IST_T['Waiting']] = 0; tr[IST_T['Out MRP']] = g(r, 'Out MRP'); tr[IST_T['In MRP']] = g(r, 'In MRP');
    T.push(tr);
  });
  if (T.length) ts.getRange(2, 1, T.length, IST.T_HEAD.length).setValues(T);
  if (P.length) { ps.getRange(2, IST_P['Barcode'] + 1, P.length, 1).setNumberFormat('@'); ps.getRange(2, 1, P.length, IST.P_HEAD.length).setValues(P); }
  pp.setProperty('IST_V2_MIGRATED', '1');
}

/** Run once from the editor to check everything is wired (needs TEST_PIN in Script properties, as for testApi). */
function testIst() {
  IST_MEMO = {};
  Logger.log('door (Api.gs): ' + (typeof API_CALLS !== 'undefined' && API_CALLS.istRequest ? 'IST calls registered ✓' : 'NOT registered — move the Ist file below Api in the file list'));
  Logger.log('contacts (IstContacts): ' + (typeof API_CALLS !== 'undefined' && API_CALLS.istContact ? 'registered ✓' : 'missing — add IstContacts BELOW Ist'));
  var t0 = Date.now(), db = istDb_();
  Logger.log('sheets: ' + db.tickets.length + ' tickets read in ' + (Date.now() - t0) + ' ms ✓');
  var su = istSu_();
  Logger.log('setup: ' + su.staff.length + ' staff, ' + su.stores.length + ' stores · our store: ' + su.settings.store + ' · bills ' + su.settings.prefix + su.settings.iv + ' / ' + su.settings.prefix + su.settings.sr + ' ✓');
  var pin = PropertiesService.getScriptProperties().getProperty('TEST_PIN') || '';
  if (pin) { t0 = Date.now(); var r = istList(pin); Logger.log('istList: ' + (r.ok ? 'OK · ' + r.tickets.length + ' tickets · ' + (Date.now() - t0) + ' ms' : JSON.stringify(r))); }
  else Logger.log('istList: skipped (add TEST_PIN in Script properties to test it)');
}
