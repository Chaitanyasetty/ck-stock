/**
 * CK Stock Check · EOSS DISCOUNT · Disc.gs · v1.0 · 18 Dec 2026
 * ---------------------------------------------------------------------------
 * NEW file in the CK STOCK CHECK Apps Script project. Put it LAST in the file list.
 * Nothing else is changed.
 *
 * Adds one call to the live-scan door (Api.gs):  discList(pin, haveVersion)
 *   · reads the DISCOUNT tab (the head office discount file pasted as it is)
 *   · finds the columns by name: barcode / style code / discount %
 *     (or MRP + sale price, then the % is worked out)
 *   · the header row may be anywhere in the first 15 rows (title rows above it are fine)
 *   · sends the list to the phones only when it has changed, so scans stay instant
 *   · read-only: nothing in the sheet is written
 */

if (typeof API_CALLS !== 'undefined') {
  API_CALLS.discList = function (a) { return discList.apply(null, a); };
}

var DISC_TAB = 'DISCOUNT';

function discList(pin, have) {
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'Disc.gs must be in the same project as Code.gs.' };
  var g = pinGate_(pin);
  if (!g || !g.ok) return { ok: false, message: (g && g.message) || 'Wrong PIN.' };
  var c = CacheService.getScriptCache(), pack = null, hit = c.get('disc_v1');
  if (hit) { try { pack = JSON.parse(hit); } catch (e) { pack = null; } }
  if (!pack) {
    pack = discBuild_();
    try { c.put('disc_v1', JSON.stringify(pack), 60); } catch (e) {}   // too big for the cache: simply rebuilt each time
  }
  if (have && have === pack.version) return { ok: true, same: true, version: pack.version };
  return { ok: true, data: pack };
}

function discKey_(h) { return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9%]/g, ''); }
function discNum_(v) {
  var s = String(v == null ? '' : v).replace(/[₹,\s]/g, '').replace(/rs\.?/i, '');
  var pc = /%$/.test(s); s = s.replace(/%$/, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  var n = Number(s);
  return { n: n, pc: pc };
}

/** which column is which (first match wins) */
function discCols_(row) {
  var k = row.map(discKey_), col = { bc: -1, st: -1, pct: -1, price: -1, mrp: -1 };
  var priceWord = /(price|mrp|value|amt|amount|rs|rate|inr)/;
  k.forEach(function (h, i) {
    if (!h) return;
    if (col.bc < 0 && /(barcode|ean|upc|gtin)/.test(h)) col.bc = i;
    else if (col.st < 0 && (/^(style|stylecode|styleno|stylenumber|article|articleno|articlecode|productcode|itemcode)$/.test(h) || (/^style/.test(h) && !/(desc|name|colou?r)/.test(h)))) col.st = i;
    else if (col.pct < 0 && /(disc|markdown|off|%)/.test(h) && !priceWord.test(h)) col.pct = i;
    else if (col.mrp < 0 && /^(mrp|unitmrp|mrprs|mrpinr|originalprice)$/.test(h)) col.mrp = i;
    else if (col.price < 0 && /price/.test(h) && /(sale|offer|disc|eoss|net|selling|final|new)/.test(h)) col.price = i;
  });
  return col;
}

function discBuild_() {
  var empty = { version: 'none', none: true, b: {}, s: {}, n: 0 };
  var sh = SpreadsheetApp.getActive().getSheetByName(DISC_TAB);
  if (!sh || sh.getLastRow() < 2) return empty;
  var v = sh.getDataRange().getDisplayValues(), hr = -1, col = null;
  for (var r = 0; r < Math.min(15, v.length); r++) {
    var c = discCols_(v[r]);
    if ((c.bc >= 0 || c.st >= 0) && (c.pct >= 0 || (c.price >= 0 && c.mrp >= 0))) { hr = r; col = c; break; }
  }
  if (hr < 0) { empty.error = 'No header row with a barcode / style column and a discount column in the first 15 rows.'; empty.version = 'bad'; return empty; }
  var b = {}, s = {}, n = 0, skip = 0, mixed = {};
  for (r = hr + 1; r < v.length; r++) {
    var row = v[r], pct = null;
    if (col.pct >= 0) {
      var p = discNum_(row[col.pct]);
      if (p) pct = (!p.pc && p.n > 0 && p.n < 1) ? p.n * 100 : p.n;      // 0.3 → 30 %
    }
    if (pct == null && col.price >= 0 && col.mrp >= 0) {
      var pr = discNum_(row[col.price]), mr = discNum_(row[col.mrp]);
      if (pr && mr && mr.n > 0 && pr.n > 0 && pr.n < mr.n) pct = (1 - pr.n / mr.n) * 100;
    }
    var bc = col.bc >= 0 ? String(row[col.bc]).replace(/\D/g, '').replace(/^0+/, '') : '';
    var st = col.st >= 0 ? String(row[col.st]).toUpperCase().replace(/\s+/g, '') : '';
    if (!bc && !st) continue;
    if (pct == null || pct <= 0 || pct >= 95) { skip++; continue; }
    pct = Math.round(pct);
    if (bc) b[bc] = pct;
    if (st) { if (s[st] != null && s[st] !== pct) mixed[st] = 1; if (s[st] == null) s[st] = pct; }
    n++;
  }
  var pack = { b: b, s: s, n: n, skipped: skip, mixed: Object.keys(mixed),
    at: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MMM HH:mm'),
    cols: { header: hr + 1, barcode: col.bc >= 0 ? v[hr][col.bc] : '', style: col.st >= 0 ? v[hr][col.st] : '', discount: col.pct >= 0 ? v[hr][col.pct] : (v[hr][col.price] + ' vs ' + v[hr][col.mrp]) } };
  var raw = JSON.stringify([b, s]);
  pack.version = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw)).slice(0, 12);
  return pack;
}

/** Run once from the editor: shows what the phones will get. Changes nothing. */
function testDisc() {
  Logger.log('discList: ' + (typeof API_CALLS !== 'undefined' && API_CALLS.discList ? 'registered ✓' : 'NOT registered — move Disc to the bottom of the file list'));
  Logger.log('PIN check: ' + (typeof pinGate_ === 'function' ? 'found ✓' : 'missing — Disc.gs must be in the CK STOCK CHECK project'));
  CacheService.getScriptCache().remove('disc_v1');
  var p = discBuild_();
  if (p.none) { Logger.log((p.error || 'DISCOUNT tab missing or empty') + ' — phones show no discount line (that is fine before the sale).'); return; }
  Logger.log('Header row ' + p.cols.header + ' · barcode: "' + p.cols.barcode + '" · style: "' + p.cols.style + '" · discount: "' + p.cols.discount + '"');
  var by = {}; Object.keys(p.s).forEach(function (k) { by[p.s[k]] = (by[p.s[k]] || 0) + 1; });
  Logger.log(p.n + ' rows read · ' + Object.keys(p.b).length + ' barcodes · ' + Object.keys(p.s).length + ' styles · by discount (styles): ' + JSON.stringify(by));
  if (p.skipped) Logger.log(p.skipped + ' rows skipped (no usable discount).');
  if (p.mixed.length) Logger.log('Styles with more than one discount (barcode decides on the phone): ' + p.mixed.slice(0, 20).join(', '));
}

/** Makes a small sample DISCOUNT tab to try the phones with (only if the tab does not exist yet). */
function makeSampleDiscountTab() {
  var ss = SpreadsheetApp.getActive();
  if (ss.getSheetByName(DISC_TAB)) { Logger.log('DISCOUNT tab already exists — not touched.'); return; }
  var sh = ss.insertSheet(DISC_TAB);
  sh.getRange(1, 1, 1, 3).setValues([['Style Code', 'Barcode', 'Discount %']]);
  Logger.log('DISCOUNT tab made. Type 2–3 style codes you have in stock with 30 / 40 in column C, then scan them.');
}
