/* SaloneFarm service worker — offline shell for field agents (module 02) and the market cart (module 14).
 *  - Static assets (/_next/static, icons): cache-first (they are content-hashed).
 *  - Page navigations: network-first, falling back to a saved copy if the page may be kept, then /offline.
 *  - API calls are never cached here (registrations queue in IndexedDB instead).
 */
const VERSION = "salonefarm-v1";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const AGENT_PAGES = ["/agent", "/agent/farmers/new", "/agent/farmers", "/agent/sync"];

/** Save fresh copies of pages; one that fails or sends to sign-in is skipped. */
async function keep(urls) {
  const cache = await caches.open(PAGE_CACHE);
  await Promise.all(
    urls.map((url) =>
      fetch(url, { credentials: "same-origin" })
        .then((res) => (res.ok && !res.redirected ? cache.put(url, res) : undefined))
        .catch(() => undefined),
    ),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(keep(["/offline"]).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * Every visitor gets this worker, also on shared phones. So only pages made for offline use are kept:
 * the field agent's, the market home page and the cart. Payments, loans, orders and addresses are not.
 */
function mayKeep(pathname) {
  return (
    pathname === "/agent" ||
    pathname.startsWith("/agent/") ||
    pathname === "/market" ||
    pathname === "/market/cart"
  );
}

// Sent by the agent portal, and by the cart after every change (both are often reached without a page load).
self.addEventListener("message", (event) => {
  if (event.data === "keep-cart") event.waitUntil(keep(["/market/cart"]));
  if (event.data === "keep-agent") event.waitUntil(keep(["/offline", ...AGENT_PAGES]));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) cache.put(request, res.clone());
        return res;
      }),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        try {
          const res = await fetch(request);
          // Don't cache redirects to /login or error pages.
          if (res.ok && !res.redirected && mayKeep(url.pathname))
            cache.put(url.pathname, res.clone());
          return res;
        } catch {
          // The installed app starts at /open, which needs the server; agents can go straight to work.
          if (url.pathname === "/open" && (await cache.match("/agent")))
            return Response.redirect("/agent");
          return (
            (await cache.match(url.pathname)) || (await cache.match("/offline")) || Response.error()
          );
        }
      })(),
    );
  }
});
