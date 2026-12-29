/**
 * CK Store OS · PEOPLE door · People.gs · v1.1 · 29 Dec 2026
 * ---------------------------------------------------------------------------
 * Goes in its OWN private Google Sheet (not STORE OS, not Stock Check). Never share that Sheet with anyone, the store account included.
 *
 * Keeps the scorecards and one-on-ones that os.html shows:
 *   NUMBERS         each person's month: target, sale, bills, UPT, ATV (from the KPI tab, sent by the page)
 *   PEOPLE          who is left out, and the points that are not part of a person's job
 *   BENCHMARK       the store's Benchmark Planning sheet: one row for each person and point, with training date, given by, follow-up dates
 *   CERTIFICATES, ROUNDS, ROUTINES, ACTIONS, COUNTS, ROSTER   the Manage page: certificates, daily rounds, routines, jobs, counts, shifts
 *   ONE ON ONE      the talk: focus, action, date, the manager's promise, the person's answer
 * Never write here: salary, PAN, bank, health, reasons for leave, family matters.
 *
 *   · Its own code of 6 to 8 digits, checked here on Google's side. Five wrong codes close it for 10 minutes, twenty for the day.
 *   · It can open only the Sheet it lives in (OnlyCurrentDoc).
 *
 * Setup: see INSTALL_People.md.   Undo: Deploy → Manage deployments → Archive. The Sheet and its notes stay.
 * @OnlyCurrentDoc
 */
var PP_TABS = {
  num:  ['NUMBERS', ['id', 'month', 'name', 'upto', 'pace', 'target', 'sales', 'bills', 'upt', 'atv', 'days', 'storeupt', 'storeatv']],
  role: ['PEOPLE', ['id', 'type', 'skip']],
  bench: ['BENCHMARK', ['id', 'name', 'agenda', 'point', 'trained', 'by', 'follow']],
  talk: ['ONE ON ONE', ['id', 'month', 'name', 'date', 'said', 'focus', 'action', 'by', 'promise', 'answer', 'done']],
  cert: ['CERTIFICATES', ['id', 'month', 'name', 'strength', 'words', 'signed', 'date']],
  round: ['ROUNDS', ['id', 'date', 'round', 'missed']],
  tick: ['ROUTINES', ['id', 'period', 'task', 'date']],
  todo: ['ACTIONS', ['id', 'text', 'owner', 'by', 'src', 'made', 'done']],
  count: ['COUNTS', ['id', 'date', 'kind', 'what', 'a', 'b', 'note']],
  roster: ['ROSTER', ['id', 'week', 'name', 'shifts']]
};
var PP_NUM = { pace: 1, target: 1, sales: 1, bills: 1, upt: 1, atv: 1, days: 1, storeupt: 1, storeatv: 1, a: 1, b: 1 };
var PP_CALLS = { ppOpen: ppOpen, ppAll: ppAll, ppSave: ppSave };

function doGet() { return ContentService.createTextOutput('CK People is on.'); }
function doPost(e) {
  var out;
  try {
    var q = JSON.parse(e.postData.contents), f = PP_CALLS.hasOwnProperty(q.fn) && PP_CALLS[q.fn];
    out = f ? f.apply(null, q.args || []) : { ok: false, error: 'Unknown call' };
  } catch (x) { out = { ok: false, error: String((x && x.message) || x).slice(0, 200) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function ppHex_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function ppLocked_(fn) { var l = LockService.getScriptLock(); l.waitLock(15000); try { return fn(); } finally { l.releaseLock(); } }

function ppOpen(code) {
  return ppLocked_(function () {
    var pr = PropertiesService.getScriptProperties(), have = pr.getProperty('PP_CODE'), c = CacheService.getScriptCache();
    if (!have) return { ok: false, setup: true, error: 'Run setupPeople once in the private Sheet.' };
    var day = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'), w = (pr.getProperty('PP_WRONG') || '').split(':'), today = w[0] === day ? Number(w[1]) : 0, n = Number(c.get('pp_wrong') || 0);
    if (today >= 20) return { ok: false, code: true, error: 'Too many wrong codes today. Run setupPeople again, or wait until tomorrow.' };
    if (n >= 5) return { ok: false, code: true, error: 'Too many wrong codes. Try again in 10 minutes.' };
    var p = have.split(':');
    if (ppHex_(p[0] + String(code || '')) !== p[1]) {
      c.put('pp_wrong', String(n + 1), 600); pr.setProperty('PP_WRONG', day + ':' + (today + 1));
      return { ok: false, code: true, error: 'That code isn’t right.' };
    }
    c.remove('pp_wrong');
    var t = Utilities.getUuid() + Utilities.getUuid();
    c.put('pp_pass_' + ppHex_(t), p[1], 21600);
    return { ok: true, pass: t, data: ppRead_() };
  });
}
function ppNo_(pass) {
  var have = PropertiesService.getScriptProperties().getProperty('PP_CODE');
  var ok = pass && have && CacheService.getScriptCache().get('pp_pass_' + ppHex_(String(pass))) === have.split(':')[1];
  return ok ? null : { ok: false, code: true, error: 'Type your code again.' };
}
function ppAll(pass) { return ppNo_(pass) || { ok: true, data: ppRead_() }; }

function ppTab_(k) {
  var t = PP_TABS[k], ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(t[0]);
  if (!sh) {
    sh = ss.insertSheet(t[0]);
    sh.getRange(1, 1, 1, t[1].length).setValues([t[1]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function ppRead_() {
  var out = {};
  Object.keys(PP_TABS).forEach(function (k) {
    var h = PP_TABS[k][1], sh = ppTab_(k), n = sh.getLastRow() - 1;
    out[k] = n < 1 ? [] : sh.getRange(2, 1, n, h.length).getValues().filter(function (r) { return r[0] !== ''; }).map(function (r) {
      var o = {};
      h.forEach(function (f, i) {
        var v = r[i];
        if (v instanceof Date) v = Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), f === 'month' ? 'yyyy-MM' : 'yyyy-MM-dd');
        o[f] = PP_NUM[f] ? Number(v) || 0 : String(v);
      });
      return o;
    });
  });
  return out;
}
/** Add or replace rows by id. rows: a list of objects; only the columns named in PP_TABS are kept. */
function ppSave(pass, k, rows) {
  var no = ppNo_(pass); if (no) return no;
  if (!PP_TABS.hasOwnProperty(k) || !Array.isArray(rows) || !rows.length || rows.length > 40) return { ok: false, error: 'Nothing was saved.' };
  return ppLocked_(function () {
    var h = PP_TABS[k][1], sh = ppTab_(k), n = Math.max(0, sh.getLastRow() - 1), at = {};
    if (n) sh.getRange(2, 1, n, 1).getValues().forEach(function (r, i) { at[String(r[0])] = i + 2; });
    rows.forEach(function (o) {
      var id = String(o.id || '').slice(0, 80); if (!id) throw new Error('A row has no id.');
      var line = h.map(function (f) {
        var v = f === 'id' ? id : o[f];
        if (PP_NUM[f]) return Number(v) || 0;
        v = String(v == null ? '' : v).slice(0, 1000);
        return v === '' ? '' : "'" + v;                    // always plain text: never a formula, never turned into a date
      });
      var r = at[id] || sh.getLastRow() + 1; at[id] = r;
      sh.getRange(r, 1, 1, h.length).setValues([line]);
    });
    SpreadsheetApp.flush();
    return { ok: true };
  });
}
/** Run once, and again to change the code. The question opens in the Sheet. */
function setupPeople() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt('CK People', 'Choose a code of 6 to 8 digits. Not the store PIN, and not your Stock Check code:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var c = r.getResponseText().trim();
  if (!/^\d{6,8}$/.test(c)) { ui.alert('Use 6 to 8 digits. Nothing was saved.'); return; }
  Object.keys(PP_TABS).forEach(ppTab_);
  var salt = Utilities.getUuid(), pr = PropertiesService.getScriptProperties();
  pr.setProperty('PP_CODE', salt + ':' + ppHex_(salt + c)); pr.deleteProperty('PP_WRONG');
  CacheService.getScriptCache().remove('pp_wrong');
  var others = 0; try { var ss = SpreadsheetApp.getActive(); others = ss.getEditors().length + ss.getViewers().length; } catch (e) {}
  ui.alert('Saved.' + (others > 2 ? ' But other people can open this Sheet. Remove them in Share.' : '') + ' Next: Deploy, New deployment.');
}
