/* CK Stock Check · practice.js · used only by final.html in Practice mode.
 * A small stand-in for the Firebase database that lives on this phone only (localStorage "sc_practice").
 * fb.js runs on top of it unchanged, so Practice follows exactly the same rules as the real transfers. Nothing leaves the phone. */
(function () {
  var K = 'sc_practice', D = {}, W = [], Q = Promise.resolve();
  try { D = JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) {}
  function cp(o) { return JSON.parse(JSON.stringify(o)); }
  function put(p, d, o) { D[p] = o && o.merge ? Object.assign({}, D[p], cp(d)) : cp(d); try { localStorage.setItem(K, JSON.stringify(D)); } catch (e) {} setTimeout(function () { W.forEach(function (w) { if (w) w(p); }); }, 0); }
  function snap(p) { return { id: p.split('/').pop(), exists: !!D[p], data: function () { return D[p] ? cp(D[p]) : undefined; } }; }
  function watch(f) { var i = W.push(f) - 1; return function () { W[i] = null; }; }
  function doc(p) {
    return { path: p, collection: function (n) { return col(p + '/' + n); }, get: function () { return Promise.resolve(snap(p)); }, set: function (d, o) { put(p, d, o); return Promise.resolve(); },
      onSnapshot: function (cb) { setTimeout(function () { cb(snap(p)); }, 0); return watch(function (x) { if (x === p) cb(snap(p)); }); } };
  }
  function col(p) {
    function query(f, op, v) {
      return { onSnapshot: function (cb) {
        function go() { cb({ forEach: function (fn) { Object.keys(D).forEach(function (k) { if (k.indexOf(p + '/') || k.slice(p.length + 1).indexOf('/') >= 0) return; var x = D[k][f]; if (op === '==' ? x === v : x >= v) fn(snap(k)); }); } }); }
        setTimeout(go, 0); return watch(function (x) { if (x.indexOf(p + '/') === 0) go(); });
      } };
    }
    return { doc: function (id) { return doc(p + '/' + id); }, where: query };
  }
  var db = { enablePersistence: function () { return Promise.resolve(); }, collection: col,
    runTransaction: function (fn) {
      var r = Q.then(function () { var w = []; return Promise.resolve(fn({ get: function (d) { return d.get(); }, set: function (d, v, o) { w.push([d.path, v, o]); } })).then(function (x) { w.forEach(function (y) { put(y[0], y[1], y[2]); }); return x; }); });
      Q = r.catch(function () {}); return r;
    } };
  window.firebase = { apps: [], initializeApp: function () { this.apps.push(1); }, firestore: function () { return db; },
    auth: function () { return { onAuthStateChanged: function (cb) { setTimeout(function () { cb({ uid: 'practice' }); }, 0); return function () {}; }, signInAnonymously: function () { return Promise.resolve({ user: {} }); } }; } };
})();
