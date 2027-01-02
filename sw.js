// Service worker: az app fájljai offline is elérhetők; az API hívásai mindig hálózatra mennek.
var CACHE = 'edzeskoveto-v0.20.0';
var FAJLOK = ['./', 'index.html', 'app.css?v=40', 'test.js?v=40', 'app.js?v=40', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FAJLOK); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (x) { return x !== CACHE; }).map(function (x) { return caches.delete(x); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;   // API: nem cache-eljük
  // hálózat először (friss verzió), offline esetén a tárolt példány
  e.respondWith(fetch(e.request).then(function (r) {
    var m = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, m); }); return r;
  }).catch(function () { return caches.match(e.request).then(function (r) { return r || caches.match('index.html'); }); }));
});
