/* CK Stock Check, new design · final-sw.js · 24 Dec 2026 · used only by final.html (the team's app keeps its own sw.js)
 * Opens the app from the phone at once, then fetches the newest copy behind it for the next open. Also works with no signal.
 * No stock data here. Calls to Google and Firebase are never touched. */
var KEEP = 'sc-app-v1', PAGE = 'final.html';
var READER = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
function put(k, res) { if (res && (res.type === 'opaque' || (res.ok && !res.redirected))) { var c2 = res.clone(); return caches.open(KEEP).then(function (c) { return c.put(k, c2); }).catch(function () {}); } return Promise.resolve(); }
function got(k) { return caches.open(KEEP).then(function (c) { return c.match(k); }).catch(function () {}); }
self.addEventListener('install', function (e) {
  e.waitUntil(Promise.all([PAGE, READER].map(function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return put(u, r); }).catch(function () {}); })).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('sc-app-') === 0 && n !== KEEP; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (r.mode === 'navigate') {                                            // the page: the phone's copy now, the newest for next time
    var net = fetch(PAGE, { cache: 'no-cache' }).then(function (res) { return put(PAGE, res).then(function () { return res; }); });
    e.waitUntil(net.catch(function () {}));
    e.respondWith(got(PAGE).then(function (m) { return m || net; }));
    return;
  }
  if (/^fonts\.(googleapis|gstatic)\.com$|^cdn\.jsdelivr\.net$/.test(u.hostname) || (u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0)) {   // fixed versions: phone's copy first
    e.respondWith(got(r).then(function (m) { return m || fetch(r).then(function (res) { e.waitUntil(put(r, res)); return res; }); }));
    return;
  }
  if (u.origin === self.location.origin && /\/fb\.js$/.test(u.pathname) && u.search === '?v=2') {   // the page names the version it needs, so the phone's copy is right: no wait. RAISE v in final.html and here with every change to fb.js
    e.respondWith(got(r).then(function (m) { return m || fetch(r).then(function (res) { e.waitUntil(put(r, res)); return res; }); }));
    return;
  }
  if (u.origin === self.location.origin && /\.js$/.test(u.pathname)) {   // transfers code: newest first, phone's copy with no signal
    e.respondWith(fetch(r).then(function (res) { e.waitUntil(put(r, res)); return res; }, function (x) { return got(r).then(function (m) { if (m) return m; throw x; }); }));
  }
});
