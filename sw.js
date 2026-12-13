/* 서비스 워커: 오프라인 사용. 정적 파일을 고치면 CACHE_VERSION 을 올려 주세요. */
const CACHE_VERSION = 'nv-v5';
const ASSETS = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'manual.html', 'js/sample.js', 'js/analyzer.js', 'js/engine.js', 'js/readers.js', 'js/zipread.js', 'js/bg-audio.js', 'js/app.js', 'js/cloud.js',
  'js/readers-pdf.js', 'js/readers-hwp.js', 'js/vendor/fflate.min.js', 'js/vendor/pdfjs/pdf.min.js', 'js/vendor/pdfjs/pdf.worker.min.js',
  'manual-img/series.png', 'manual-img/player.png', 'manual-img/input.png', 'manual-img/cast.png',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match('index.html'));
      return hit || net;
    })
  );
});
