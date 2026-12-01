// 여행 다트 서비스 워커 — 앱 설치와 오프라인 화면
// 화면 파일: 네트워크 먼저(늘 최신), 안 되면 저장해 둔 것. 예보·서버(/api) 요청은 저장하지 않는다(늘 실제 데이터).

const CACHE = "travel-dart-v8";
const SHELL = [
  "/", "/about", "/style.css", "/app.js", "/manifest.webmanifest",
  "/lib/rules.js", "/lib/dates.js", "/lib/conditions.js", "/lib/card-image.js", "/lib/store.js",
  "/icons/icon-192.png", "/icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname === "/" ? "/" : e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? caches.match("/"))),
  );
});
