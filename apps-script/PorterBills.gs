/**
 * CK Stock Check · Porter bills · PorterBills.gs · v1 · 15 Dec 2026
 * ---------------------------------------------------------------------------
 * NEW file in the CK STOCK CHECK Apps Script project. Put it LAST in the file list (below Api, Ist, IstContacts, IstExtra).
 * Nothing else is changed.
 *
 * What it does: keeps the Porter bill copies (photo, screenshot or PDF) that the team attaches to a trip in the
 * Porter tab, in ONE Google Drive folder "CK Porter Bills", a sub-folder per month (2026-12 …).
 * File name: "2026-12-15 2105 · GVK One · Chaitu · Rs 186.jpg" — the folder itself is a clean claim record.
 *
 * Calls (PIN-checked with pinGate_ from Code.gs, through the live-scan door in Api.gs):
 *   porterBill(pin, { mime, data (base64), ms, store, by, fare })  → { ok, id }
 *   porterBillGet(pin, id)                                       → { ok, mime, data (base64) }  (only files in this folder)
 * First run: choose testPorterBills → Run → allow Google Drive when asked. Then Deploy → New version.
 */
if (typeof API_CALLS !== 'undefined') {
  API_CALLS.porterBill = function (a) { return porterBill.apply(null, a); };
  API_CALLS.porterBillGet = function (a) { return porterBillGet.apply(null, a); };
}
var PB = { ROOT: 'CK Porter Bills', PROP: 'PORTER_BILLS_FOLDER', MAX: 11 * 1024 * 1024, TZ: 'Asia/Kolkata' };

function pbGate_(pin) {
  if (typeof pinGate_ !== 'function') return { ok: false, error: 'PorterBills.gs must be in the Stock Check project.' };
  var g = pinGate_(pin);
  return g && g.ok ? { ok: true } : { ok: false, message: (g && g.message) || 'Wrong PIN.' };
}
function pbRoot_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty(PB.PROP);
  if (id) { try { var f0 = DriveApp.getFolderById(id); if (!f0.isTrashed()) return f0; } catch (e) {} }
  var it = DriveApp.getFoldersByName(PB.ROOT), f = it.hasNext() ? it.next() : DriveApp.createFolder(PB.ROOT);
  p.setProperty(PB.PROP, f.getId());
  return f;
}
function pbMonth_(root, d) {
  var name = Utilities.formatDate(d, PB.TZ, 'yyyy-MM'), it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}
function pbClean_(s, n) { return String(s == null ? '' : s).replace(/[\\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 40); }

/** x = { mime, data, ms, store, by, fare } */
function porterBill(pin, x) {
  var g = pbGate_(pin); if (!g.ok) return g;
  x = x || {};
  var mime = String(x.mime || '');
  if (!/^(image\/jpeg|image\/png|application\/pdf)$/.test(mime)) return { ok: false, error: 'The bill must be a photo, screenshot or PDF.' };
  var data = String(x.data || '');
  if (!data) return { ok: false, error: 'No file received.' };
  if (data.length > PB.MAX * 1.37) return { ok: false, error: 'File too large (max 10 MB).' };
  try {
    var bytes = Utilities.base64Decode(data), d = new Date(Number(x.ms) || Date.now());
    var fare = Math.round(Number(String(x.fare || '').replace(/[^\d.]/g, '')) || 0);
    var name = Utilities.formatDate(d, PB.TZ, 'yyyy-MM-dd HHmm') + ' · ' + (pbClean_(x.store) || 'Store') + ' · ' + (pbClean_(x.by, 20) || '?') +
      (fare ? ' · Rs ' + fare : '') + (mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg');
    var f = pbMonth_(pbRoot_(), d).createFile(Utilities.newBlob(bytes, mime, name));
    return { ok: true, id: f.getId() };
  } catch (e) { return { ok: false, error: 'Could not save the bill: ' + String(e && e.message || e) }; }
}

/** a bill back (for the claim PDF) — only files inside "CK Porter Bills" */
function porterBillGet(pin, id) {
  var g = pbGate_(pin); if (!g.ok) return g;
  try {
    var root = pbRoot_().getId(), f = DriveApp.getFileById(String(id || '')), ok = false, ps = f.getParents();
    while (ps.hasNext() && !ok) { var m = ps.next(); if (m.getId() === root) ok = true; var pp = m.getParents(); while (pp.hasNext()) if (pp.next().getId() === root) ok = true; }
    if (!ok) return { ok: false, error: 'Not a Porter bill.' };
    var b = f.getBlob();
    return { ok: true, mime: b.getContentType(), name: f.getName(), data: Utilities.base64Encode(b.getBytes()) };
  } catch (e) { return { ok: false, error: 'Bill not found.' }; }
}

/** Run once from the editor: allows Drive, checks the door, shows the folder. */
function testPorterBills() {
  Logger.log('door (Api.gs): ' + (typeof API_CALLS !== 'undefined' && API_CALLS.porterBill ? 'registered ✓' : 'NOT registered — PorterBills must sit BELOW Api'));
  var r = pbRoot_();
  Logger.log('folder: ' + r.getName() + ' ✓ ' + r.getUrl());
}
