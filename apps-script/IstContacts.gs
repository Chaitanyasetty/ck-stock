/**
 * CK Stock Check · IST named contacts · IstContacts.gs · v2.1 · 14 Dec 2026
 * NEW file in the CK STOCK CHECK Apps Script project. It must sit BELOW "Ist" in the file list.
 * Ist.gs, Api.gs and Code.gs are not touched.
 *
 * Each store can now hold many named contacts (Sachin, Mohini …), not one number.
 * Saved only after the person said yes; who asked and when is logged.
 * Tab "IST Contacts" (made by itself): Store | Name | Phone | Consent | Consent asked by | Saved at
 * Same number at the same store again = that row is updated (no duplicates).
 * Old numbers from IST Setup column C still show as "Name not saved" until someone adds the name.
 * To remove someone: delete their row in "IST Contacts".
 */
var ISTC_TAB = 'IST Contacts';
var ISTC_HEAD = ['Store', 'Name', 'Phone', 'Consent', 'Consent asked by', 'Saved at'];

if (typeof API_CALLS !== 'undefined') {
  API_CALLS.istContact = function (a) { return istContact.apply(null, a); };
  var istListV2_ = API_CALLS.istList;
  API_CALLS.istList = function (a) {
    var r = istListV2_(a);
    if (r && r.ok) { try { r.contacts = istContactsAll_(); } catch (e) { r.contacts = {}; } }
    return r;
  };
}

/** c = { store, name, phone, consent:true, by } */
function istContact(pin, c) {
  var g = istGate_(pin); if (!g.ok) return g;
  c = c || {};
  var store = String(c.store || '').trim(), name = String(c.name || '').trim().slice(0, 40);
  var ph = istCleanPhone_(c.phone), by = String(c.by || '').trim();
  if (!store || !name) return { ok: false, error: 'Store and name are needed.' };
  if (!ph || ph.replace(/\D/g, '').length < 10) return { ok: false, error: 'Mobile needs 10 digits.' };
  if (c.consent !== true) return { ok: false, error: 'Ask them first, then tick the box.' };
  if (!by) return { ok: false, error: 'Choose your name (Saving as).' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = istSheet_(ISTC_TAB, ISTC_HEAD), last = sh.getLastRow(), row = last + 1, key = istcKey_(ph);
    var v = last > 1 ? sh.getRange(2, 1, last - 1, 3).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0]).trim().toLowerCase() === store.toLowerCase() && istcKey_(v[i][2]) === key) { row = i + 2; break; }
    }
    sh.getRange(row, 1, 1, 6).setNumberFormats([['@', '@', '@', '@', '@', 'dd-mmm-yy hh:mm']])
      .setValues([[store, name, ph, 'YES', by, new Date()]]);
    istAddStore_(store);
    return { ok: true, contacts: istContactsAll_() };
  } finally { lock.releaseLock(); }
}

/** { 'Banjara Hills': [{ name, phone, consent }] } — named contacts first, then old IST Setup numbers */
function istContactsAll_() {
  var sh = istSheet_(ISTC_TAB, ISTC_HEAD), last = sh.getLastRow(), out = {}, keys = {};
  function add(store, c) {
    var k = store.toLowerCase(); if (!keys[k]) { keys[k] = store; out[store] = []; }
    var list = out[keys[k]], d = istcKey_(c.phone);
    if (!list.some(function (x) { return istcKey_(x.phone) === d; })) list.push(c);
  }
  (last > 1 ? sh.getRange(2, 1, last - 1, 4).getValues() : []).forEach(function (r) {
    var s = String(r[0]).trim(), p = String(r[2]).trim();
    if (s && p) add(s, { name: String(r[1]).trim(), phone: p, consent: String(r[3]).trim() });
  });
  var ph = istSetup_().phones;
  Object.keys(ph).forEach(function (s) { add(s, { name: '', phone: String(ph[s]), consent: '' }); });
  return out;
}
function istcKey_(p) { return String(p == null ? '' : p).replace(/\D/g, '').slice(-10); }
