/**
 * CK Stock Check · IST (inter-store transfer) log   · Ist.gs · v1 · 13 Dec 2026
 * ---------------------------------------------------------------------------
 * NEW FILE in the SAME Apps Script project as Code.gs / PanIndia.gs / Api.gs.
 * Paste it as a new script file named "Ist" (it must sit BELOW Api in the file list),
 * then Deploy → Manage deployments → edit the live-scan deployment → New version.
 *
 * It changes nothing in Code.gs, PanIndia.gs, Api.gs or Index.html.
 * It adds four calls to the live-scan door (Api.gs), all PIN-checked with pinGate_ (Code.gs):
 *   istList(pin)                 → open tickets + last 7 days, staff and store names
 *   istScan(pin, d)              → a piece scanned OUT or IN (new ticket, or added to an open one)
 *   istBill(pin, id, hsr, hiv, by) → HSR / HIV numbers for a ticket
 *   istCancel(pin, id, by)       → a ticket opened by mistake
 *
 * Sheet tabs it creates by itself on first use (in the spreadsheet this script belongs to):
 *   "IST Log"   one row per ticket (one piece out + one piece in + HSR + HIV)
 *   "IST Setup" column A = staff names, column B = store names (edit freely)
 * A ticket is CLOSED only when it has the Out scan, the In scan, the HSR no. and the HIV no.
 */

var IST = {
  LOG: 'IST Log',
  SETUP: 'IST Setup',
  SHEET_PROP: 'IST_SHEET_ID',      // used only if this script is not bound to a spreadsheet
  RECENT_DAYS: 7,
  STAFF: ['Chaitanya', 'Sachita', 'Ravi', 'Mohini', 'Rohini', 'Aditya', 'Poonam', 'Arpita', 'Diya', 'Sachin', 'Anjali'],
  STORES: ['Banjara Hills'],
  HEAD: ['Ticket', 'Opened', 'Store', 'Type',
         'Out style', 'Out barcode', 'Out size', 'Out MRP', 'Out by', 'Out at',
         'In style', 'In barcode', 'In size', 'In MRP', 'In by', 'In at',
         'HSR no.', 'HIV no.', 'Billed by', 'Billed at', 'Status', 'Closed at', 'Note']
};
var IST_C = {}; IST.HEAD.forEach(function (h, i) { IST_C[h] = i; });

// register the four calls with the live-scan door (Api.gs)
if (typeof API_CALLS !== 'undefined') {
  API_CALLS.istList   = function (a) { return istList.apply(null, a); };
  API_CALLS.istScan   = function (a) { return istScan.apply(null, a); };
  API_CALLS.istBill   = function (a) { return istBill.apply(null, a); };
  API_CALLS.istCancel = function (a) { return istCancel.apply(null, a); };
}

// ------------------------------------------------------------------ phone calls
function istList(pin) {
  var g = istGate_(pin); if (!g.ok) return g;
  try {
    var sh = istLog_(), rows = istRows_(sh), cut = Date.now() - IST.RECENT_DAYS * 864e5, out = [];
    rows.forEach(function (r) { if (r.status === 'OPEN' || r.openedMs >= cut || r.closedMs >= cut) out.push(r); });
    var su = istSetup_();
    return { ok: true, now: Date.now(), tickets: out, staff: su.staff, stores: su.stores };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/** d = { dir:'OUT'|'IN', id:'' or ticket to add to, store, type, style, barcode, size, mrp, by, note } */
function istScan(pin, d) {
  var g = istGate_(pin); if (!g.ok) return g;
  d = d || {};
  var dir = d.dir === 'IN' ? 'In' : d.dir === 'OUT' ? 'Out' : '';
  if (!dir) return { ok: false, error: 'Choose OUT or IN.' };
  if (!String(d.barcode || d.style || '').trim()) return { ok: false, error: 'No barcode.' };
  if (!String(d.by || '').trim()) return { ok: false, error: 'Choose your name.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = istLog_(), now = new Date(), row, id = String(d.id || '').trim();
    if (id) {
      row = istFind_(sh, id);
      if (!row) return { ok: false, error: 'Ticket ' + id + ' not found.' };
      var cur = sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0];
      if (cur[IST_C['Status']] !== 'OPEN') return { ok: false, error: 'Ticket ' + id + ' is already ' + String(cur[IST_C['Status']]).toLowerCase() + '.' };
      if (cur[IST_C[dir + ' barcode']] || cur[IST_C[dir + ' style']]) return { ok: false, error: 'Ticket ' + id + ' already has its ' + dir.toUpperCase() + ' piece.' };
    } else {
      if (!String(d.store || '').trim()) return { ok: false, error: 'Choose the store.' };
      id = istNextId_(sh);
      var blank = IST.HEAD.map(function () { return ''; });
      blank[IST_C['Ticket']] = id; blank[IST_C['Opened']] = now; blank[IST_C['Store']] = String(d.store).trim();
      blank[IST_C['Type']] = d.type === 'THEY' ? 'They requested' : 'We requested';
      blank[IST_C['Status']] = 'OPEN'; blank[IST_C['Note']] = String(d.note || '').slice(0, 200);
      sh.appendRow(blank);
      row = sh.getLastRow();
      istAddStore_(d.store);
    }
    var v = [String(d.style || ''), String(d.barcode || ''), String(d.size || ''), Number(d.mrp) || '', String(d.by).trim(), now];
    var rg = sh.getRange(row, IST_C[dir + ' style'] + 1, 1, 6);
    rg.setNumberFormats([['@', '@', '@', '0', '@', 'dd-mmm-yy hh:mm']]); rg.setValues([v]);
    istMaybeClose_(sh, row);
    return { ok: true, id: id, ticket: istRowObj_(sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0]) };
  } finally { lock.releaseLock(); }
}

function istBill(pin, id, hsr, hiv, by) {
  var g = istGate_(pin); if (!g.ok) return g;
  hsr = istBillNo_(hsr, 'HSR'); hiv = istBillNo_(hiv, 'HIV');
  if (hsr === null) return { ok: false, error: 'HSR no. looks wrong (e.g. K07HSR000306).' };
  if (hiv === null) return { ok: false, error: 'HIV no. looks wrong (e.g. K07HIV004626).' };
  if (!hsr && !hiv) return { ok: false, error: 'Type the HSR or HIV number.' };
  if (!String(by || '').trim()) return { ok: false, error: 'Choose your name.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = istLog_(), row = istFind_(sh, id);
    if (!row) return { ok: false, error: 'Ticket ' + id + ' not found.' };
    var cur = sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0];
    if (cur[IST_C['Status']] === 'CANCELLED') return { ok: false, error: 'Ticket ' + id + ' was cancelled.' };
    if (hsr) sh.getRange(row, IST_C['HSR no.'] + 1).setNumberFormat('@').setValue(hsr);
    if (hiv) sh.getRange(row, IST_C['HIV no.'] + 1).setNumberFormat('@').setValue(hiv);
    sh.getRange(row, IST_C['Billed by'] + 1, 1, 2).setValues([[String(by).trim(), new Date()]]);
    istMaybeClose_(sh, row);
    return { ok: true, ticket: istRowObj_(sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0]) };
  } finally { lock.releaseLock(); }
}

function istCancel(pin, id, by) {
  var g = istGate_(pin); if (!g.ok) return g;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = istLog_(), row = istFind_(sh, id);
    if (!row) return { ok: false, error: 'Ticket ' + id + ' not found.' };
    var cur = sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0];
    if (cur[IST_C['Status']] !== 'OPEN') return { ok: false, error: 'Only open tickets can be cancelled.' };
    sh.getRange(row, IST_C['Status'] + 1).setValue('CANCELLED');
    sh.getRange(row, IST_C['Closed at'] + 1).setValue(new Date());
    sh.getRange(row, IST_C['Note'] + 1).setValue(String(cur[IST_C['Note']] || '') + (cur[IST_C['Note']] ? ' · ' : '') + 'cancelled by ' + String(by || '?'));
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ------------------------------------------------------------------ internals
function istGate_(pin) {
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'Ist.gs must be in the same project as Code.gs.' };
  var g = pinGate_(pin);
  return g && g.ok ? { ok: true } : { ok: false, message: (g && g.message) || 'Wrong PIN.' };
}
function istBook_() {
  var ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) {}
  if (ss) return ss;
  var p = PropertiesService.getScriptProperties(), id = p.getProperty(IST.SHEET_PROP);
  if (id) return SpreadsheetApp.openById(id);
  ss = SpreadsheetApp.create('CK Sarath City · IST Log');
  p.setProperty(IST.SHEET_PROP, ss.getId());
  return ss;
}
function istLog_() {
  var ss = istBook_(), sh = ss.getSheetByName(IST.LOG);
  if (!sh) {
    sh = ss.insertSheet(IST.LOG);
    sh.getRange(1, 1, 1, IST.HEAD.length).setValues([IST.HEAD]).setFontWeight('bold').setBackground('#161514').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('B:B').setNumberFormat('dd-mmm-yy hh:mm');
  }
  return sh;
}
function istSetup_() {
  var ss = istBook_(), sh = ss.getSheetByName(IST.SETUP);
  if (!sh) {
    sh = ss.insertSheet(IST.SETUP);
    sh.getRange(1, 1, 1, 2).setValues([['Staff (edit freely)', 'Stores (edit freely)']]).setFontWeight('bold');
    var n = Math.max(IST.STAFF.length, IST.STORES.length);
    sh.getRange(2, 1, n, 2).setValues(Array.apply(null, Array(n)).map(function (_, i) { return [IST.STAFF[i] || '', IST.STORES[i] || '']; }));
  }
  var v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
  return {
    sh: sh,
    staff: v.map(function (r) { return String(r[0]).trim(); }).filter(String),
    stores: v.map(function (r) { return String(r[1]).trim(); }).filter(String)
  };
}
function istAddStore_(name) {
  name = String(name || '').trim(); if (!name) return;
  var su = istSetup_();
  if (su.stores.some(function (s) { return s.toLowerCase() === name.toLowerCase(); })) return;
  var col = su.sh.getRange(2, 2, Math.max(1, su.sh.getLastRow()), 1).getValues(), r = 0;
  while (r < col.length && String(col[r][0]).trim()) r++;
  su.sh.getRange(2 + r, 2).setValue(name);
}
function istRows_(sh) {
  var n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, IST.HEAD.length).getValues().map(istRowObj_).filter(function (r) { return r.id; });
}
function istMs_(d) { return d instanceof Date ? d.getTime() : (d ? Date.parse(d) || 0 : 0); }
function istRowObj_(r) {
  return {
    id: String(r[IST_C['Ticket']] || ''), openedMs: istMs_(r[IST_C['Opened']]), store: String(r[IST_C['Store']] || ''), type: String(r[IST_C['Type']] || ''),
    out: r[IST_C['Out barcode']] || r[IST_C['Out style']] ? { style: String(r[IST_C['Out style']]), barcode: String(r[IST_C['Out barcode']]), size: String(r[IST_C['Out size']]), mrp: r[IST_C['Out MRP']], by: String(r[IST_C['Out by']]), at: istMs_(r[IST_C['Out at']]) } : null,
    inn: r[IST_C['In barcode']] || r[IST_C['In style']] ? { style: String(r[IST_C['In style']]), barcode: String(r[IST_C['In barcode']]), size: String(r[IST_C['In size']]), mrp: r[IST_C['In MRP']], by: String(r[IST_C['In by']]), at: istMs_(r[IST_C['In at']]) } : null,
    hsr: String(r[IST_C['HSR no.']] || ''), hiv: String(r[IST_C['HIV no.']] || ''), billedBy: String(r[IST_C['Billed by']] || ''),
    status: String(r[IST_C['Status']] || ''), closedMs: istMs_(r[IST_C['Closed at']]), note: String(r[IST_C['Note']] || '')
  };
}
function istFind_(sh, id) {
  id = String(id || '').trim(); var n = sh.getLastRow() - 1; if (!id || n < 1) return 0;
  var ids = sh.getRange(2, 1, n, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}
function istNextId_(sh) {
  var n = sh.getLastRow() - 1, max = 0;
  if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(function (r) { var m = /^IST-(\d+)$/.exec(String(r[0])); if (m) max = Math.max(max, Number(m[1])); });
  return 'IST-' + ('0000' + (max + 1)).slice(-4);
}
/** '' → '' ; '4626' → 'K07HIV004626' ; 'K07HIV004626' → same ; junk → null */
function istBillNo_(v, kind) {
  v = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
  if (!v) return '';
  if (/^\d{1,6}$/.test(v)) return 'K07' + kind + ('000000' + v).slice(-6);
  if (new RegExp('^K\\d{2}' + kind + '\\d{3,8}$').test(v)) return v;
  return null;
}
function istMaybeClose_(sh, row) {
  var r = sh.getRange(row, 1, 1, IST.HEAD.length).getValues()[0];
  var done = (r[IST_C['Out barcode']] || r[IST_C['Out style']]) && (r[IST_C['In barcode']] || r[IST_C['In style']]) && r[IST_C['HSR no.']] && r[IST_C['HIV no.']];
  if (done && r[IST_C['Status']] === 'OPEN') {
    sh.getRange(row, IST_C['Status'] + 1, 1, 2).setValues([['CLOSED', new Date()]]);
    sh.getRange(row, 1, 1, IST.HEAD.length).setBackground('#f1f5f1');
  }
}

/** Run once from the editor to check everything is wired (needs TEST_PIN in Script properties, as for testApi). */
function testIst() {
  Logger.log('door (Api.gs): ' + (typeof API_CALLS !== 'undefined' && API_CALLS.istList ? 'IST calls registered ✓' : 'NOT registered — move the Ist file below Api in the file list'));
  Logger.log('sheet: ' + istLog_().getParent().getName() + ' → tab "' + IST.LOG + '" ready ✓');
  var su = istSetup_(); Logger.log('setup: ' + su.staff.length + ' staff, ' + su.stores.length + ' stores ✓');
  var pin = PropertiesService.getScriptProperties().getProperty('TEST_PIN') || '';
  if (pin) { var r = istList(pin); Logger.log('istList: ' + (r.ok ? 'OK · ' + r.tickets.length + ' tickets' : JSON.stringify(r))); }
}
