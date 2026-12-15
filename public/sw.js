// Caches the app itself so it opens instantly and offline.
// Discord's API, gateway and CDN are never cached.
const CACHE = "driftcord-v1";

self.addEventListener("install", e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "./index.html", "./manifest.webmanifest"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("driftcord-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
    const url = new URL(e.request.url);
    if (e.request.method !== "GET" || url.origin !== location.origin) return;
    // Drift (the AI app under ai/) has its own worker and cache.
    if (url.pathname.startsWith(new URL("./ai/", self.registration.scope).pathname)) return;
    // Network first for the page, so updates show up; cache first for hashed assets.
    if (e.request.mode === "navigate") {
        e.respondWith(fetch(e.request).then(res => {
            caches.open(CACHE).then(c => c.put("./index.html", res.clone()));
            return res;
        }).catch(() => caches.match("./index.html")));
        return;
    }
    e.respondWith(caches.match(e.request).then(hit => hit ?? fetch(e.request).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return res;
    })));
});
