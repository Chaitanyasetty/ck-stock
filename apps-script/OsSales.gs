/**
 * CK Store OS · SALES door · OsSales.gs · v1.4.1 · 1 Jan 2027
 * ---------------------------------------------------------------------------
 * One file in the CK STOCK CHECK Apps Script project. Keep it LAST in the file list. No other file changes.
 * v1.3: older bills and online orders in the search (osOld). A copy of each month's bill lines is kept in a new tab, OLD BILLS (osKeep).
 *
 * v1.4: monthly summaries. The month in the closing is saved by itself in a new tab, MONTHS (osMonthKeep), twice a day and when the page is opened.
 *       It is renewed only while the closing still shows that month; after that it stays as it is. No customer details.
 *       A new device is allowed in the database after the right code (needs FbSync v1.1).
 *
 * Lets the CK Store OS page (os.html) SHOW five finished tabs: CLOSING, KPI, TARGET, WEEK PLAN, CHAMPS DAILY.
 * and lets its search use this month's bill lines and the product details (osFind).
 *   · Only the columns named in OS_LINE and OS_ITEM leave the sheet: no customer or remark column. Of the OMNI tabs only the columns
 *     in OS_OMNI (order, consignment, AWB, product and bill): never the contact number, the delivery person or the remarks.
 *   · It writes only in its own two tabs, OLD BILLS and MONTHS. It changes no other tab, runs no closing, and steps aside if the closing is running.
 *   · Needs the store PIN and the manager's code. The code is checked here, on Google's side, not on the page.
 *   · Five wrong codes: closed for 10 minutes. An opened page stays open for up to 6 hours.
 *   · No sales are saved anywhere else.
 *
 * From v1.3 to v1.4: paste over the old file → Save → run osKeepSetup → Deploy → Manage deployments → edit → New version → Deploy.
 * First setup: paste → Save → run osSetCode (the question opens in the Sheet) → run osTest → Deploy → Manage deployments →
 *        edit the live-scan deployment → New version → Deploy.
 * Undo:  delete this file and its two osKeep triggers, and deploy a new version. The OLD BILLS tab can be deleted.
 */
if (typeof API_CALLS !== 'undefined') {
  API_CALLS.osOpen  = function (a) { return osOpen.apply(null, a); };
  API_CALLS.osSales = function (a) { return osSales.apply(null, a); };
  API_CALLS.osFind  = function (a) { return osFind.apply(null, a); };
  API_CALLS.osOld   = function (a) { return osOld.apply(null, a); };
  API_CALLS.osMonths = function (a) { return osMonths.apply(null, a); };
  API_CALLS.osNote  = function (a) { return osNote.apply(null, a); };
}
var OS_TABS = { closing: ['CLOSING', 40, 8], kpi: ['KPI', 70, 14], target: ['TARGET', 80, 28], week: ['WEEK PLAN', 60, 14], champs: ['CHAMPS DAILY', 80, 17] };

function osPin_(pin) {
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'OsSales.gs must be in the Stock Check project.' };
  var g = pinGate_(pin);
  return g && g.ok ? null : { ok: false, message: (g && g.message) || 'Wrong PIN.' };
}
function osHex_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

/** the manager's code → a pass for this page */
function osOpen(pin, code, device, kind) {
  var no = osPin_(pin) || osCode_(code); if (no) return no;
  var p = PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE').split(':'), c = CacheService.getScriptCache();
  if (device && typeof fbBoss_ === 'function') fbBoss_(device, kind);   // a new Mac or phone of the manager: allowed in the database too
  var t = Utilities.getUuid() + Utilities.getUuid();
  c.put('os_pass_' + osHex_(t), p[1], 21600);
  var d = osRead_();                                       // the sales come with the first answer: one trip instead of two
  return { ok: true, pass: t, version: osHex_(JSON.stringify(d)).slice(0, 16), data: d };
}
/** null when the manager's code is right. Five wrong ones: closed for 10 minutes */
function osCode_(code) {
  var have = PropertiesService.getScriptProperties().getProperty('OS_SALES_CODE');
  if (!have) return { ok: false, setup: true, error: 'Run osSetCode once.' };
  var c = CacheService.getScriptCache(), n = Number(c.get('os_wrong') || 0), p = have.split(':');
  if (n >= 5) return { ok: false, code: true, error: 'Too many wrong codes. Try again in 10 minutes.' };
  if (osHex_(p[0] + String(code || '')) !== p[1]) { c.put('os_wrong', String(n + 1), 600); return { ok: false, code: true, error: 'That code isn’t right.' }; }
  c.remove('os_wrong');
  return null;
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

// ------------------------------------------------------------------ monthly summaries
var OS_MON = 'MONTHS', OS_MONH = ['month', 'part', 'name', 'this year', 'last year', 'target', 'pieces', 'pieces last year', 'stock', 'stock last year', 'other'];
var OS_MM = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function osNum_(v) { var s = String(v == null ? '' : v).replace(/[₹,%\s✎+]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : ''; }
function osPeriod_(k) { var m = String(((k || [])[4] || [])[0]).match(/^\d+ [A-Z]{3} - (\d+) ([A-Z]{3}) (\d{4})$/), i = m ? OS_MM.indexOf(m[2]) : -1; if (i < 0) return null;
  return { m: m[3] + '-' + ('0' + (i + 1)).slice(-2), day: Number(m[1]), last: new Date(Number(m[3]), i + 1, 0).getDate(), label: OS_MM[i] + ' ' + m[3] }; }

/** The finished tabs + the bill lines of one month → rows for MONTHS. Nothing is typed and nothing is guessed. Stops if the parts don't add up. */
function osMonthRows_(T, bills, out) {
  var K = T.kpi, P = osPeriod_(K); if (!P) throw new Error('KPI: the dates were not found.');
  var R = [], n = osNum_, add = function (part, name) { var r = [P.m, part, name].concat([].slice.call(arguments, 2)); while (r.length < OS_MONH.length) r.push(''); R.push(r.map(function (x) { return x == null ? '' : x; })); };
  var at = function (G, c, t) { for (var i = 0; i < G.length; i++) if (String(G[i][c]).trim() === t) return i; throw new Error('Not found: ' + t); };
  var a = at(K, 0, 'Offline+Online') + 2, o = at(K, 0, 'Offline') + 2, A = [K[a], K[a + 1]], S = [K[o], K[o + 1]];
  var two = function (part, name, B, c, t, q) { add(part, name, n(B[0][c]), n(B[1][c]), t ? n(B[0][t]) : '', q ? n(B[0][q]) : '', q ? n(B[1][q]) : ''); };
  add('about', 'Sales up to', P.day + ' ' + P.label);
  two('sale', 'All sales', A, 2, 1, 6); two('sale', 'Store', S, 2, 0, 6);
  add('sale', 'Online', n(A[0][2]) - n(S[0][2]), n(A[1][2]) - n(S[1][2]), '', n(A[0][6]) - n(S[0][6]), n(A[1][6]) - n(S[1][6]));
  add('sale', 'Achievement %', n(K[at(K, 0, 'ACH% (Omni @60%)')][2]));
  add('sale', 'Online sold', n(K[at(K, 0, 'OMNI SOLD')][2]), '', '', n(K[at(K, 0, 'OMNI SOLD')][6])); add('sale', 'Online returned', n(K[at(K, 0, 'OMNI RETURNS')][2]), '', '', n(K[at(K, 0, 'OMNI RETURNS')][6]));
  two('customers', 'Bills', S, 4); two('customers', 'Bill value', S, 10); two('customers', 'Pieces in a bill', S, 12); two('customers', 'Price of a piece', S, 8);
  // team
  var i = at(K, 0, 'NAME') + 1, ts = 0;
  for (; i < K.length && K[i][0] && K[i][0] !== 'STAFF TOTAL'; i++) { ts += n(K[i][2]) || 0; add('team', K[i][0], n(K[i][2]), '', n(K[i][1]), n(K[i][5]), '', '', '', 'bills ' + n(K[i][4]) + ' | value ' + n(K[i][7]) + ' | pieces ' + n(K[i][8]) + ' | days ' + n(K[i][10])); }
  // products
  var H = T.champs, cs = 0, who = '';
  for (i = at(H, 0, 'CHAMP') + 1; i < H.length && (H[i][0] || H[i][1]); i++) {
    if (H[i][0] === 'STORE') { add('stock', 'Pieces in stock', n(H[i][10]), n(H[i][11])); add('stock', 'Sizes sold out', n(H[i][14])); add('stock', 'Idle 60 days or more, %', n(H[i][13])); add('stock', 'Styles with sizes', '', '', '', '', '', '', '', H[i][12]); break; }
    if (H[i][0]) who = H[i][0];
    if (/ TOTAL$/.test(H[i][1])) continue;
    cs += n(H[i][4]) || 0; add('product', H[i][1], n(H[i][4]), n(H[i][7]), n(H[i][2]), n(H[i][9]), '', n(H[i][10]), n(H[i][11]), 'champ ' + who + ' | sold out ' + (n(H[i][14]) || 0) + ' | idle ' + (n(H[i][13]) || 0) + ' | sizes ' + H[i][12]);
  }
  // weeks and the best day
  var G = T.target, best = null, w = -1;
  G.slice(2).forEach(function (r) { if (/^\d\d-[A-Z][a-z]{2}-\d\d$/.test(r[8] || '') && r[11] !== 'LIVE' && n(r[12]) !== '' && (!best || n(r[12]) > n(best[12]))) best = r; });
  if (best) add('day', 'Best day', n(best[12]), '', n(best[10]), n(best[14]), '', '', '', best[8] + ' ' + best[9]);
  G.forEach(function (r, j) { if (r[0] === 'WEEK' && r[2] === 'STATUS') w = j + 1; });
  for (; w > 0 && G[w] && /^\d\d [A-Z]/.test(G[w][0] || ''); w++) if (n(G[w][15]) !== '') add('week', G[w][0], n(G[w][15]), n(G[w][6]), n(G[w][9]));
  // from the bill lines: OS_LINE order
  var L = bills.filter(function (r) { return osMon_(r[3]) === P.m; }), sum = function (X, c) { return X.reduce(function (t, r) { return t + (Number(r[c]) || 0); }, 0); };
  var no = {}; (out || []).forEach(function (x) { no[String(x).trim().toUpperCase()] = 1; });
  var st = L.filter(function (r) { return low_(r[9]) === 'brick and mortar'; }), ppl = st.filter(function (r) { return !no[String(r[11]).toUpperCase()]; }), sold = ppl.filter(function (r) { return low_(r[5]) === 'iv'; }), back = ppl.filter(function (r) { return low_(r[5]) !== 'iv'; });
  var by = {}, sty = {}, all = sum(sold, 7);
  sold.forEach(function (r) { by[r[4]] = (by[r[4]] || 0) + (Number(r[6]) || 0); });
  ppl.forEach(function (r) { var x = sty[r[0]] = sty[r[0]] || { v: 0, q: 0, d: r[12], c: r[13] }; x.v += Number(r[7]) || 0; x.q += Number(r[6]) || 0; });
  var bn = Object.keys(by), one = bn.filter(function (b) { return by[b] === 1; }).length;
  if (bn.length) add('customers', 'Bills with one piece, %', Math.round(one / bn.length * 1000) / 10);
  if (all) add('customers', 'Sold at a discount, %', Math.round(sum(sold.filter(function (r) { return Math.abs(Number(r[8]) || 0) >= 5; }), 7) / all * 1000) / 10);
  add('customers', 'Returned in the store', sum(back, 7), '', '', sum(back, 6));
  Object.keys(sty).sort(function (x, y) { return sty[y].v - sty[x].v; }).slice(0, 10).forEach(function (k) { add('style', k, Math.round(sty[k].v), '', '', sty[k].q, '', '', '', sty[k].d + ', ' + sty[k].c); });
  // everything must add up before it is kept
  var tot = n(A[0][2]), so = n(S[0][2]), off = function (x, y) { return Math.abs(x - y) > 5; };
  if (off(ts, so)) throw new Error('Team ' + ts + ' is not the store sale ' + so);
  if (off(cs, so)) throw new Error('Categories ' + cs + ' are not the store sale ' + so);
  if (off(sum(L, 7), tot)) throw new Error('Bills ' + Math.round(sum(L, 7)) + ' are not the total ' + tot);
  add('about', 'Checked', 'Team, categories and bills all add up to the closing.');
  return { p: P, rows: R };
}
function low_(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function osOut_() { var su = SpreadsheetApp.getActive().getSheetByName('SETUP'), o = []; if (su) su.getRange(1, 4, 40, 3).getDisplayValues().forEach(function (r) { if (String(r[0]).toUpperCase() === 'EXCLUDED POS NAMES') o = (r[1] + ',' + r[2]).split(',').filter(String); }); return o; }
function osMonthLive_() { return osMonthRows_(osRead_(), osCols_('Sales & Target Tracker', 101, 74, OS_LINE), osOut_()); }
/** a month whose tabs were kept by hand, for example "KPI Dec 2026", "TARGET Dec 2026", "CHAMPS DAILY Dec 2026" */
function osMonthCopy_(m) {
  var ss = SpreadsheetApp.getActive(), tail = ' ' + OS_MM[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4), T = {}, ok = true;
  ['kpi', 'target', 'champs'].forEach(function (k) { var o = OS_TABS[k], sh = ss.getSheets().filter(function (s) { return s.getName().trim().toUpperCase() === (o[0] + tail).toUpperCase(); })[0]; if (!sh) { ok = false; return; } T[k] = sh.getRange(1, 1, Math.min(o[1], sh.getLastRow()), Math.min(o[2], sh.getMaxColumns())).getDisplayValues(); });
  return ok ? osMonthRows_(T, osCols_(OS_KEEP, 1, OS_LINE.length, OS_LINE), osOut_()) : null;
}
function osMonthRead_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(OS_MON); if (!sh || sh.getLastRow() < 2) return [];
  var tz = ss.getSpreadsheetTimeZone(), txt = function (v, r) { return v && v.getTime ? (r[2] === 'Saved' ? Utilities.formatDate(v, tz, 'd MMM yyyy, h:mm a') : Utilities.formatDate(v, tz, 'd MMM yyyy').toUpperCase()) : String(v); };   // v1.4.1: Sheets turns '31 DEC 2026' into a date by itself; this turns it back
  return sh.getRange(2, 1, sh.getLastRow() - 1, OS_MONH.length).getValues().filter(function (r) { return r[0] !== ''; }).map(function (r) { return r.map(function (v) { return typeof v === 'number' ? v : txt(v, r); }); });
}
function osMonthWrite_(m, rows) {                               // replaces one month, every other month stays as it is
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(OS_MON), W = OS_MONH.length, old = osMonthRead_();
  var note = old.filter(function (r) { return r[0] === m && r[1] === 'note'; }), all = old.filter(function (r) { return r[0] !== m; }).concat(rows, rows.some(function (r) { return r[1] === 'note'; }) ? [] : note);
  all.sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0; });
  if (!sh) { sh = ss.insertSheet(OS_MON, ss.getSheets().length); sh.setFrozenRows(1); }
  if (sh.getMaxRows() < all.length + 1) sh.insertRowsAfter(sh.getMaxRows(), all.length + 101 - sh.getMaxRows());
  var was = sh.getLastRow();
  sh.getRange(1, 1, all.length + 1, 3).setNumberFormat('@'); sh.getRange(1, W, all.length + 1, 1).setNumberFormat('@');
  sh.getRange(2, 4, all.length, W - 4).setNumberFormats(all.map(function (r) { return r.slice(3, W - 1).map(function (v) { return typeof v === 'number' ? 'General' : '@'; }); }));   // v1.4.1: words stay words and numbers stay numbers, whatever was in the cell before
  sh.getRange(1, 1, 1, W).setValues([OS_MONH]).setFontWeight('bold');
  sh.getRange(2, 1, all.length, W).setValues(all);
  if (was > all.length + 1) sh.getRange(all.length + 2, 1, was - all.length - 1, W).clearContent();
  SpreadsheetApp.flush();
  var back = osMonthRead_(), f = function (L) { return L.length + '|' + Math.round(L.reduce(function (t, r) { return t + (typeof r[3] === 'number' ? r[3] : 0); }, 0)); };
  if (f(back) !== f(all)) throw new Error('MONTHS does not match what was saved. Tell Claude.');
}
/** Saves the month the closing shows now. Runs twice a day and when the Months page is opened. */
function osMonthKeep() {
  var lock = LockService.getDocumentLock(); if (!lock.tryLock(3000)) return 'busy, the next run does it';
  try {
    var said = [], old = osMonthRead_(), same = function (m, rows) { var x = old.filter(function (r) { return r[0] === m && r[1] !== 'note' && r[2] !== 'Saved'; }).map(function (r) { return r.map(String); }); return JSON.stringify(x) === JSON.stringify(rows.map(function (r) { return r.map(String); })); };
    var keep = function (b) { if (same(b.p.m, b.rows)) return said.push(b.p.label + ': already saved'); var r = [b.p.m, 'about', 'Saved', Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM yyyy, h:mm a')]; while (r.length < OS_MONH.length) r.push(''); osMonthWrite_(b.p.m, b.rows.concat([r])); said.push(b.p.label + ': saved, ' + b.rows.length + ' lines'); };
    var P = osPeriod_(osRead_().kpi); if (!P) return 'KPI: the dates were not found';
    keep(osMonthLive_());                                     // the open month is renewed each time; when the closing moves on, it stays as it was
    var y = Number(P.m.slice(0, 4)), q = Number(P.m.slice(5)), was = q > 1 ? y + '-' + ('0' + (q - 1)).slice(-2) : (y - 1) + '-12';
    var had = old.filter(function (r) { return r[0] === was && r[2] === 'Sales up to'; })[0];
    if (!had || parseInt(had[3], 10) < new Date(q > 1 ? y : y - 1, q > 1 ? q - 1 : 12, 0).getDate()) { var c = osMonthCopy_(was); if (c && c.p.m === was && (!had || c.p.day > parseInt(had[3], 10))) keep(c); }
    return said.join(' · ');
  } finally { lock.releaseLock(); }
}
/** every saved month, the open one included */
function osMonths(pin, pass, haveVersion) {
  var no = osPass_(pin, pass); if (no) return no;
  var err = ''; try { osMonthKeep(); } catch (e) { err = e.message; }
  var d = { rows: osMonthRead_(), err: err }, v = osHex_(JSON.stringify(d)).slice(0, 16);
  return haveVersion === v ? { ok: true, same: true, version: v } : { ok: true, version: v, data: d };
}
/** the manager's own words for a month. Plain text, up to 600 letters */
function osNote(pin, pass, m, text) {
  var no = osPass_(pin, pass); if (no) return no;
  if (!/^\d{4}-\d\d$/.test(String(m))) return { ok: false, error: 'Which month?' };
  var lock = LockService.getDocumentLock(); if (!lock.tryLock(15000)) return { ok: false, error: 'The Sheet is busy. Try again in a minute.' };
  try {
    var mine = osMonthRead_().filter(function (r) { return r[0] === m && r[1] !== 'note'; }); if (!mine.length) return { ok: false, error: 'That month is not saved yet.' };
    var r = [m, 'note', 'Manager', '']; while (r.length < OS_MONH.length) r.push(''); r[OS_MONH.length - 1] = String(text == null ? '' : text).replace(/^[=+@-]+/, '').slice(0, 600);
    osMonthWrite_(m, mine.concat([r])); return { ok: true };
  } finally { lock.releaseLock(); }
}

/** Runs by itself twice a day. Copies the bill lines now in the Sales & Target Tracker to OLD BILLS, month by month.
 *  A month that is no longer in the tracker is left as it is. A month is replaced only by a list that is as long or longer, so half a file can't remove bills. */
function osKeep() { try { return osKeep1_(); } finally { try { Logger.log('MONTHS: ' + osMonthKeep()); } catch (e) { Logger.log('MONTHS was not saved: ' + e.message); } } }
function osKeep1_() {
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
  try { Logger.log('month: ' + osMonthLive_().p.label + ' adds up ✓'); } catch (e) { Logger.log('month: ✗ ' + e.message); }
  Logger.log('read in ' + (Date.now() - t) / 1000 + ' s');
}
