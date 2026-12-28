/**
 * CK Store OS · SALES door · OsSales.gs · v1.0 · 29 Dec 2026
 * ---------------------------------------------------------------------------
 * NEW file in the CK STOCK CHECK Apps Script project. Put it LAST in the file list. No other file changes.
 *
 * Lets the CK Store OS page (os.html) SHOW five finished tabs: CLOSING, KPI, TARGET, WEEK PLAN, CHAMPS DAILY.
 *   · Read only. It writes nothing in the sheet, runs no closing and takes no lock, so it can't slow or stop the closing.
 *   · Needs the store PIN and the manager's code. The code is checked here, on Google's side, not on the page.
 *   · Five wrong codes: closed for 10 minutes. An opened page stays open for up to 6 hours.
 *   · No sales are saved anywhere else.
 *
 * Setup: paste → Save → run osSetCode (the question opens in the Sheet) → run osTest → Deploy → Manage deployments →
 *        edit the live-scan deployment → New version → Deploy.
 * Undo:  delete this file and deploy a new version.
 */
if (typeof API_CALLS !== 'undefined') {
  API_CALLS.osOpen  = function (a) { return osOpen.apply(null, a); };
  API_CALLS.osSales = function (a) { return osSales.apply(null, a); };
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
  return { ok: true, pass: t };
}

/** the five tabs, as they look in the sheet */
function osSales(pin, pass, haveVersion) {
  var no = osPin_(pin); if (no) return no;
  var have = PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE');
  var ok = pass && have && CacheService.getScriptCache().get('os_pass_' + osHex_(String(pass))) === have.split(':')[1];
  if (!ok) return { ok: false, code: true, error: 'Type your code again.' };
  var d = osRead_(), v = osHex_(JSON.stringify(d)).slice(0, 16);
  return haveVersion === v ? { ok: true, same: true, version: v } : { ok: true, version: v, data: d };
}
function osRead_() {
  var ss = SpreadsheetApp.getActive(), out = {};
  Object.keys(OS_TABS).forEach(function (k) {
    var o = OS_TABS[k], sh = ss.getSheetByName(o[0]);
    out[k] = sh && sh.getLastRow() ? sh.getRange(1, 1, Math.min(o[1], sh.getLastRow()), Math.min(o[2], sh.getMaxColumns())).getDisplayValues() : [];
  });
  return out;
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
  Logger.log('read in ' + (Date.now() - t) / 1000 + ' s');
}
