/* 리뷰 장부 PWA — 서비스 워커
 *  · 화면 파일(index.html · 아이콘 · manifest)만 캐시한다.
 *  · 웹앱 API(POST)와 script.google.com 요청은 절대 가로채지 않고 그대로 네트워크로 보낸다.
 *  · 주문상세 OCR 용 Tesseract.js(cdn.jsdelivr.net) 같은 외부 CDN 요청도 가로채지 않고 그대로 통과시킨다.
 *    (언어 데이터는 Tesseract 가 자체 IndexedDB 에 캐시하므로 서비스 워커 캐시는 필요 없다)
 *  · index.html 은 네트워크 우선 → 새 버전이 바로 반영되고, 오프라인이면 캐시로 연다.
 */
var CACHE_NAME = 'review-ledger-v4';
var CACHE_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(CACHE_FILES).catch(function () { /* 하나 실패해도 설치 진행 */ });
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          return (key === CACHE_NAME) ? null : caches.delete(key);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;

  /* 1) POST(웹앱 API) · GET 이 아닌 요청은 손대지 않는다 */
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* 2) 다른 주소(script.google.com · cdn.jsdelivr.net 등)는 그대로 통과 */
  if (url.origin !== self.location.origin) return;

  /* 3) 화면 이동은 네트워크 우선 (HTTP 캐시도 건너뛰어 새 버전이 바로 보이게) */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'reload' })
        .then(function (res) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put('./index.html', copy);
          }).catch(function () {});
          return res;
        })
        .catch(function () {
          return caches.match('./index.html').then(function (hit) {
            return hit || caches.match('./');
          });
        })
    );
    return;
  }

  /* 4) 정적 파일은 캐시 우선 + 뒤에서 갱신 */
  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) {
        fetch(req).then(function (res) {
          if (res && res.ok && res.type === 'basic') {
            caches.open(CACHE_NAME).then(function (cache) { cache.put(req, res.clone()); });
          }
        }).catch(function () {});
        return hit;
      }
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});
