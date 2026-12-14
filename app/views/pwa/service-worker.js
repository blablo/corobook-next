// Keeps the musician chart usable when the church loses internet. Registered by the musician page
// for /m/ only (offline_copy_controller.js), which also saves its assets into CACHE. A musician
// page or asset comes from the network first; when the network fails, or is still silent after
// TIMEOUT_MS, the saved copy answers instead.
const CACHE = "corobook-offline-v1"
const TIMEOUT_MS = 4000

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  const page = request.mode === "navigate" && url.pathname.startsWith("/m/")
  if (page || url.pathname.startsWith("/assets/")) event.respondWith(networkFirst(request, page))
})

async function networkFirst(request, page) {
  const cache = await caches.open(CACHE)
  const network = fetch(request).then(async (response) => {
    if (page && response.ok) await cache.put(request, response.clone())
    return response
  })
  network.catch(() => {}) // when the saved copy answered, a later network failure is expected

  try {
    return await Promise.race([network, timeout(TIMEOUT_MS)])
  } catch {
    // A page opened with another key or capo still beats an error page.
    const saved = (await cache.match(request)) || (page && (await cache.match(request, { ignoreSearch: true })))
    return saved || network
  }
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))
}
