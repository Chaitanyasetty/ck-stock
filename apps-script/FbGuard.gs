/**
 * CK Stock Check · THE DATABASE CHECKS EVERY PHONE · FbGuard.gs · v1.0 · 31 Dec 2026
 * ---------------------------------------------------------------------------
 * NEW file in the CK STOCK CHECK Apps Script project. Keep it LAST in the file list. FbSync.gs is not changed.
 * Works with OsSales v1.4 (it checks the manager's code) and the Firestore rules v2.
 *
 *   fbGuard      run once BEFORE the new rules are published: marks this script and the manager's own devices.
 *   fbGuardTest  run AFTER publishing: a stranger tries to get in and must be refused.
 *   fbMgr        the manager's new phone: store PIN + manager's code, checked here on Google's side.
 */
/** Changes only the fields given, in one record. */
function fbPatch_(path, o, tok) {
  var f = {}; Object.keys(o).forEach(function (k) { f[k] = typeof o[k] === 'number' ? { integerValue: String(Math.round(o[k])) } : { stringValue: String(o[k]) }; });
  var r = UrlFetchApp.fetch(fbBase_() + '/' + path + '?' + Object.keys(o).map(function (k) { return 'updateMask.fieldPaths=' + k; }).join('&'),
    { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: f }), headers: { Authorization: 'Bearer ' + (tok || fbToken_()) }, muteHttpExceptions: true });
  return r.getResponseCode();
}
function fbGet_(path, tok) {
  var r = UrlFetchApp.fetch(fbBase_() + '/' + path, { headers: { Authorization: 'Bearer ' + (tok || fbToken_()) }, muteHttpExceptions: true });
  var j = null; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  return { code: r.getResponseCode(), j: j };
}
/** the id of this script's own Firebase user */
function fbMe_() { return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(fbToken_().split('.')[1])).getDataAsString()).user_id; }
function fbMgrName_() { var r = fbGet_('meta/lead'), d = r.j && r.j.fields ? fbDec_({ mapValue: { fields: r.j.fields } }) : {}; return (d.mgr && d.mgr.n) || 'Chaitu'; }
/** Allows one device as the manager's. Only called after the manager's code was right. */
function fbBoss_(uid, kind) {
  uid = String(uid || ''); if (!/^[A-Za-z0-9]{10,64}$/.test(uid)) throw new Error('This device is not known. Close the page and open it again.');
  var t = Date.now(), c = fbPatch_('phones/' + uid, { n: fbMgrName_(), s: 'ok', r: 'mgr', why: '', ok: t, at: t, seen: t, tries: 0, m: String(kind || 'Phone').slice(0, 30) });
  if (c !== 200) throw new Error('The database did not accept this device (' + c + '). Run fbGuard once.');
}
if (typeof API_CALLS !== 'undefined') { API_CALLS.fbMgr = function (a) { return fbMgr.apply(null, a); }; }
/** the manager's new phone: store PIN + manager's code, both checked here on Google's side */
function fbMgr(pin, code, uid, kind) {
  var g = typeof pinGate_ === 'function' ? pinGate_(pin) : null; if (!g || !g.ok) return { ok: false, message: (g && g.message) || 'Wrong PIN.' };
  if (typeof osCode_ !== 'function') return { ok: false, error: 'OsSales v1.4 is missing.' };
  var no = osCode_(code); if (no) return no;
  fbBoss_(uid, kind); return { ok: true };
}
/** STEP 1, before publishing the new rules. Marks this script and the manager's own devices, and lists every allowed phone. Safe to run again. */
function fbGuard() {
  var me = fbMe_(), t = Date.now(), c = fbPatch_('phones/' + me, { n: 'Google Sheet copy', s: 'ok', r: 'script', why: '', at: t, seen: t, m: 'Apps Script' });
  if (c !== 200) throw new Error('Not saved (' + c + ').');
  var mgr = fbMgrName_(), r = fbGet_('phones?pageSize=300'), n = 0, L = [];
  if (r.code !== 200) throw new Error('The phones were not read (' + r.code + ').');
  (r.j.documents || []).forEach(function (d) {
    var id = d.name.split('/').pop(), x = fbDec_({ mapValue: { fields: d.fields || {} } }); if (id === me || x.s !== 'ok') return;
    if (String(x.n).toLowerCase() === mgr.toLowerCase()) { if (fbPatch_('phones/' + id, { r: 'mgr' }) !== 200) throw new Error('Not saved for ' + x.n); n++; }
    L.push((x.n || '?') + ' · ' + (x.m || 'phone') + ' · last opened ' + (x.seen ? Utilities.formatDate(new Date(x.seen), 'Asia/Kolkata', 'd MMM, h:mm a') : 'not known'));
  });
  Logger.log('Google Sheet copy: marked ✓'); Logger.log(mgr + ', manager: ' + n + ' device' + (n === 1 ? '' : 's') + ' ✓');
  Logger.log('Allowed now:\n' + L.sort().join('\n'));
  Logger.log(n ? 'If you know every line above, publish the new rules. Then run fbGuardTest.' : 'STOP: no device of ' + mgr + ' was found. Open Stock Check on your phone first, then run this again.');
}
/** STEP 2, after publishing. A stranger with the store key tries to get in. Changes nothing if the rules are right. */
function fbGuardTest() {
  var j = fbPost_('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + FB.API_KEY, JSON.stringify({ returnSecureToken: true }), 'application/json'), tk = j.idToken, id = j.localId, bad = 0;
  var say = function (what, ok, code) { if (!ok) bad++; Logger.log((ok ? '✓ ' : '✗ ') + what + ' (' + code + ')'); }, c;
  c = fbGet_('tickets?pageSize=1', tk).code; say('a stranger cannot read transfers', c === 403, c);
  c = fbGet_('phones?pageSize=1', tk).code; say('a stranger cannot read the list of phones', c === 403, c);
  c = fbGet_('meta/lead', tk).code; say('a stranger cannot read the codes', c === 403, c);
  c = fbPatch_('phones/' + id, { n: 'Test', s: 'ok' }, tk); say('a stranger cannot allow himself', c === 403, c);
  c = fbPatch_('phones/' + id, { n: 'Test', s: 'ask', r: 'mgr' }, tk); say('a stranger cannot become the manager', c === 403, c);
  c = fbGet_('tickets?pageSize=1').code; say('the Google Sheet copy still reads transfers', c === 200, c);
  c = fbGet_('phones?pageSize=1').code; say('the Google Sheet copy still reads the phones', c === 200, c);
  fbPost_('https://identitytoolkit.googleapis.com/v1/accounts:delete?key=' + FB.API_KEY, JSON.stringify({ idToken: tk }), 'application/json');
  Logger.log(bad ? 'NOT RIGHT: ' + bad + ' failed. In Firebase, Rules, History, choose the version before. Then tell Claude.' : 'All right. Every phone is now checked by the database.');
}
