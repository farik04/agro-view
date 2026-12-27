// Страница открывается и без интернета. Данные сюда не попадают: они лежат зашифрованными отдельно (cloud.js).
const C = "page-v8", F = ["./", "index.html", "m.css", "cloud.css", "cloud.js", "m.js", "icon.png"];
addEventListener("install", (e) => { skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(F))); });
addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("page-") && x !== C).map((x) => caches.delete(x)))).then(() => clients.claim())));
addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    try {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 6000); // слабая связь — не ждать вечно
      const r = await fetch(e.request, { cache: "no-cache", signal: stop.signal });
      clearTimeout(t);
      if (r.ok) c.put(e.request, r.clone()).catch(() => {});
      return r;
    } catch (x) { return (await c.match(e.request, { ignoreSearch: true })) || (await c.match("index.html")) || Promise.reject(x); }
  })());
});
