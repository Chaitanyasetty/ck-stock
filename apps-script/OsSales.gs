/**
 * CK Store OS · SALES door · OsSales.gs · v1.3 · 31 Dec 2026
 * ---------------------------------------------------------------------------
 * One file in the CK STOCK CHECK Apps Script project. Keep it LAST in the file list. No other file changes.
 * v1.3: older bills and online orders in the search (osOld). A copy of each month's bill lines is kept in a new tab, OLD BILLS (osKeep).
 *
 * Lets the CK Store OS page (os.html) SHOW five finished tabs: CLOSING, KPI, TARGET, WEEK PLAN, CHAMPS DAILY.
 * and lets its search use this month's bill lines and the product details (osFind).
 *   · Only the columns named in OS_LINE and OS_ITEM leave the sheet: no customer or remark column. Of the OMNI tabs only the columns
 *     in OS_OMNI (order, consignment, AWB, product and bill): never the contact number, the delivery person or the remarks.
 *   · It writes only in its own tab, OLD BILLS. It changes no other tab, runs no closing and takes no lock, so it can't slow or stop the closing.
 *   · Needs the store PIN and the manager's code. The code is checked here, on Google's side, not on the page.
 *   · Five wrong codes: closed for 10 minutes. An opened page stays open for up to 6 hours.
 *   · No sales are saved anywhere else.
 *
 * From v1.2 to v1.3: paste over the old file → Save → run osKeepSetup → Deploy → Manage deployments → edit → New version → Deploy.
 * First setup: paste → Save → run osSetCode (the question opens in the Sheet) → run osTest → Deploy → Manage deployments →
 *        edit the live-scan deployment → New version → Deploy.
 * Undo:  delete this file and its two osKeep triggers, and deploy a new version. The OLD BILLS tab can be deleted.
 */
if (typeof API_CALLS !== 'undefined') {
  API_CALLS.osOpen  = function (a) { return osOpen.apply(null, a); };
  API_CALLS.osSales = function (a) { return osSales.apply(null, a); };
  API_CALLS.osFind  = function (a) { return osFind.apply(null, a); };
  API_CALLS.osOld   = function (a) { return osOld.apply(null, a); };
}
var OS_TABS = { closing: ['CLOSING', 40, 8], kpi: ['KPI', 70, 14], target: ['TARGET', 80, 28], week: ['WEEK PLAN', 60, 14], champs: ['CHAMPS DAILY', 80, 17] };

function osPin_(pin) {
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'OsSales.gs must be in the Stock Check project.' };
  var g = pinGate_(pin);
  return g && g.ok ? null : { ok: false, message: (g && g.message) || 'Wrong PIN.' };
}
function osHex_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

/** the manager's code → a pass for this page */
function osOpen(pin, code) {
  var no = osPin_(pin); if (no) return no;
  var have = PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE');
  if (!have) return { ok: false, setup: true, error: 'Run osSetCode once.' };
  var c = CacheService.getScriptCache(), n = Number(c.get('os_wrong') || 0), p = have.split(':');
  if (n >= 5) return { ok: false, code: true, error: 'Too many wrong codes. Try again in 10 minutes.' };
  if (osHex_(p[0] + String(code || '')) !== p[1]) { c.put('os_wrong', String(n + 1), 600); return { ok: false, code: true, error: 'That code isn’t right.' }; }
  c.remove('os_wrong');
  var t = Utilities.getUuid() + Utilities.getUuid();
  c.put('os_pass_' + osHex_(t), p[1], 21600);
  var d = osRead_();                                       // the sales come with the first answer: one trip instead of two
  return { ok: true, pass: t, version: osHex_(JSON.stringify(d)).slice(0, 16), data: d };
}

/** the five tabs, as they look in the sheet */
function osSales(pin, pass, haveVersion) {
  var no = osPass_(pin, pass); if (no) return no;
  var d = osRead_(), v = osHex_(JSON.stringify(d)).slice(0, 16);
  return haveVersion === v ? { ok: true, same: true, version: v } : { ok: true, version: v, data: d };
}
function osPass_(pin, pass) {
  var no = osPin_(pin); if (no) return no;
  var have = PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE');
  var ok = pass && have && CacheService.getScriptCache().get('os_pass_' + osHex_(String(pass))) === have.split(':')[1];
  return ok ? null : { ok: false, code: true, error: 'Type your code again.' };
}
function osRead_() {
  var ss = SpreadsheetApp.getActive(), out = {};
  Object.keys(OS_TABS).forEach(function (k) {
    var o = OS_TABS[k], sh = ss.getSheetByName(o[0]);
    out[k] = sh && sh.getLastRow() ? sh.getRange(1, 1, Math.min(o[1], sh.getLastRow()), Math.min(o[2], sh.getMaxColumns())).getDisplayValues() : [];
  });
  return out;
}

// ------------------------------------------------------------------ search: bill lines of the month + product details
var OS_LINE = ['product code', 'variant2 value', 'barcode', 'invoice date', 'invoice no', 'sales transaction type (iv/sr/ir)', 'total sales qty', 'nett invoice value',
  'invoice discount percentage', 'order business channel name', 'order associate name', 'sales person name', 'product sku desc', 'variant1 value', 'mh4 description',
  'mh5 description', 'attribute1 value', 'attribute4 value', 'attribute5 value', 'unit mrp'];
var OS_ITEM = ['product code', 'principal code', 'season code', 'season description', 'mh3 description', 'attribute 1 value', 'attribute 2 value', 'attribute 4 value', 'attribute 5 value'];

function osCols_(tab, row, maxCol, names) {
  var sh = SpreadsheetApp.getActive().getSheetByName(tab);
  if (!sh || sh.getLastRow() <= row) return [];
  var g = sh.getRange(row, 1, sh.getLastRow() - row + 1, maxCol).getValues(), tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  var head = g[0].map(function (h) { return String(h == null ? '' : h).toLowerCase().replace(/\s+/g, ' ').trim(); });
  var at = names.map(function (n) { return head.indexOf(n); });
  if (at[0] < 0) throw new Error(tab + ': the product code column was not found.');
  return g.slice(1).filter(function (r) { return String(r[at[0]]).trim() !== ''; }).map(function (r) {
    return at.map(function (j) {
      var v = j < 0 ? '' : r[j];
      if (v instanceof Date) return Utilities.formatDate(v, tz, 'dd/MM/yyyy');
      return typeof v === 'number' ? v : String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    });
  });
}
function osFind(pin, pass, haveVersion) {
  var no = osPass_(pin, pass); if (no) return no;
  var d = osFindRead_(), v = osHex_(JSON.stringify(d)).slice(0, 16);
  return haveVersion === v ? { ok: true, same: true, version: v } : { ok: true, version: v, data: d };
}
function osFindRead_() {
  var lines = osCols_('Sales & Target Tracker', 101, 74, OS_LINE), items = {}, who = {};
  osCols_('Master Data', 5, 78, OS_ITEM).forEach(function (r) { if (!items[r[0]]) items[r[0]] = r.slice(1); });
  var su = SpreadsheetApp.getActive().getSheetByName('SETUP');                  // the name each person bills under
  if (su) su.getRange(1, 4, 40, 3).getDisplayValues().forEach(function (r, i) {
    if (i > 1 && r[0] && r[2] && r[0].toUpperCase() !== 'EXCLUDED POS NAMES') r[2].split(',').forEach(function (p) { if (p.trim()) who[p.trim().toUpperCase()] = r[0].trim().toUpperCase(); });
  });
  return { lines: lines, items: items, who: who };
}

// ------------------------------------------------------------------ older months + online orders
var OS_KEEP = 'OLD BILLS', OS_MONTHS = 6;                       // the tab keeps everything; the page gets the last 6 months
var OS_OMNI = ['style code', 'barcode', 'invoice no', 'platform', 'date', 'consignment id', 'order id', 'awb no', 'category', 'qty', 'retail price', 'olabi bill value'];

function osOld(pin, pass, haveVersion) {
  var no = osPass_(pin, pass); if (no) return no;
  var d = osOldRead_(), v = osHex_(JSON.stringify(d)).slice(0, 16);
  return haveVersion === v ? { ok: true, same: true, version: v } : { ok: true, version: v, data: d };
}
function osMon_(d) { var m = String(d).match(/^(\d\d)\/(\d\d)\/(\d{4})$/); return m ? m[3] + '-' + m[2] : ''; }
function osOldRead_() {
  var n = new Date(), from = Utilities.formatDate(new Date(n.getFullYear(), n.getMonth() - OS_MONTHS, 15), 'Asia/Kolkata', 'yyyy-MM');
  var omni = function (tab, date) { return osCols_(tab, 1, 26, OS_OMNI.map(function (c) { return c === 'date' ? date : c; })).filter(function (r) { return r[2]; }); };
  return { lines: osCols_(OS_KEEP, 1, OS_LINE.length, OS_LINE).filter(function (r) { return osMon_(r[3]) >= from; }),
    orders: omni('OMNI ORDERS', 'date'), returns: omni('OMNI RETURNS', 'return date') };
}

/** Runs by itself twice a day. Copies the bill lines now in the Sales & Target Tracker to OLD BILLS, month by month.
 *  A month that is no longer in the tracker is left as it is. A month is replaced only by a list that is as long or longer, so half a file can't remove bills. */
function osKeep() {
  var lock = LockService.getDocumentLock(); if (!lock.tryLock(5000)) return 'busy, the next run does it';
  try {
    var now = osCols_('Sales & Target Tracker', 101, 74, OS_LINE), old = osCols_(OS_KEEP, 1, OS_LINE.length, OS_LINE), by = {}, had = {}, said = [];
    now.forEach(function (r) { var m = osMon_(r[3]); if (m && r[4]) (by[m] = by[m] || []).push(r); });
    old.forEach(function (r) { var m = osMon_(r[3]); had[m] = (had[m] || 0) + 1; });
    Object.keys(by).forEach(function (m) { if (by[m].length < (had[m] || 0)) { said.push(m + ': kept ' + had[m] + ' lines, the tracker has only ' + by[m].length); delete by[m]; } else said.push(m + ': ' + by[m].length + ' lines'); });
    var all = old.filter(function (r) { return !by[osMon_(r[3])]; }); Object.keys(by).sort().forEach(function (m) { all = all.concat(by[m]); });
    all = all.map(function (r) { return r.map(String); });
    if (!all.length || JSON.stringify(all) === JSON.stringify(old.map(function (r) { return r.map(String); }))) return 'nothing new · ' + said.join(' · ');
    var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(OS_KEEP), W = OS_LINE.length, was;
    if (!sh) sh = ss.insertSheet(OS_KEEP, ss.getSheets().length);
    was = sh.getLastRow();
    if (sh.getMaxRows() < all.length + 1) sh.insertRowsAfter(sh.getMaxRows(), all.length + 1 - sh.getMaxRows() + 500);
    sh.getRange(1, 1, all.length + 1, W).setNumberFormat('@').setValues([OS_LINE].concat(all));
    if (was > all.length + 1) sh.getRange(all.length + 2, 1, was - all.length - 1, W).clearContent();
    sh.setFrozenRows(1); SpreadsheetApp.flush();
    var sum = function (L) { return L.reduce(function (a, r) { return a + (Number(r[7]) || 0); }, 0); }, back = osCols_(OS_KEEP, 1, W, OS_LINE);
    if (back.length !== all.length || Math.abs(sum(back) - sum(all)) > 1) throw new Error('OLD BILLS does not match what was copied. Tell Claude.');
    return 'saved ' + back.length + ' lines · ' + said.join(' · ');
  } finally { lock.releaseLock(); }
}
/** Run once: makes the tab now and sets the two daily copies (about 1 pm and 11 pm). Running it again is safe. */
function osKeepSetup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'osKeep') ScriptApp.deleteTrigger(t); });
  var r = osKeep();
  [13, 23].forEach(function (h) { ScriptApp.newTrigger('osKeep').timeBased().everyDays(1).atHour(h).inTimezone('Asia/Kolkata').create(); });
  var d = osOldRead_();
  Logger.log('OLD BILLS: ' + r + ' ✓'); Logger.log('online: ' + d.orders.length + ' orders, ' + d.returns.length + ' returns ✓'); Logger.log('Next: Deploy a new version.');
}

/** Run once (and again to change the code). Use the same 4 to 6 digits as your code in Stock Check. */
function osSetCode() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt('CK Store OS', 'Type your manager code from Stock Check (4 to 6 digits, not the store PIN):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var c = r.getResponseText().trim();
  if (!/^\d{4,6}$/.test(c)) { ui.alert('Use 4 to 6 digits. Nothing was saved.'); return; }
  var salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('OS_SALES_CODE', salt + ':' + osHex_(salt + c));
  CacheService.getScriptCache().remove('os_wrong');
  ui.alert('Saved. Next: run osTest, then deploy a new version.');
}
/** Check any time. Changes nothing, and logs no sales figures. */
function osTest() {
  Logger.log('door (Api.gs): ' + (typeof API_CALLS !== 'undefined' && API_CALLS.osSales ? 'registered ✓' : 'NOT registered: move OsSales to the bottom of the file list'));
  Logger.log('PIN check: ' + (typeof pinGate_ === 'function' ? 'found ✓' : 'MISSING'));
  Logger.log('your code: ' + (PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE') ? 'set ✓' : 'NOT set: run osSetCode'));
  var t = Date.now(), d = osRead_();
  Object.keys(OS_TABS).forEach(function (k) { Logger.log(OS_TABS[k][0] + ': ' + (d[k].length ? d[k].length + ' rows ✓' : 'EMPTY or missing')); });
  var f = osFindRead_();
  Logger.log('search: ' + f.lines.length + ' bill lines · ' + Object.keys(f.items).length + ' styles ✓');
  Logger.log('read in ' + (Date.now() - t) / 1000 + ' s');
}
