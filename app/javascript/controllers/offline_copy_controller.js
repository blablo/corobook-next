import { Controller } from "@hotwired/stimulus"

// Saves the musician page and the assets it loads, so it still opens when the church loses
// internet. The service worker (app/views/pwa/service-worker.js) answers from this copy when the
// network fails. It saves visited pages itself; this covers the first visit, before the worker
// is in charge, and the assets, which that first load fetched without it.
const CACHE = "corobook-offline-v1" // same name as in the service worker
const MAX_PAGES = 10

export default class extends Controller {
  async connect() {
    if (!("serviceWorker" in navigator) || !window.caches) return
    try {
      await navigator.serviceWorker.register("/service-worker", { scope: "/m/" })
      await this.save()
    } catch {
      // Offline, or the browser refused (private mode): the page simply has no saved copy.
    }
  }

  async save() {
    const cache = await caches.open(CACHE)
    const assets = this.assetUrls()
    await cache.addAll(assets)
    if (!navigator.serviceWorker.controller) await cache.add(location.href)

    // Each deploy renames the assets, so drop the old ones, and keep only the latest pages.
    const keys = await cache.keys()
    const pages = keys.filter((r) => !new URL(r.url).pathname.startsWith("/assets/"))
    const stale = keys.filter((r) => new URL(r.url).pathname.startsWith("/assets/") && !assets.includes(r.url))
    await Promise.all([ ...stale, ...pages.slice(0, -MAX_PAGES) ].map((r) => cache.delete(r)))
  }

  // Stylesheets, scripts and every module in the import map (Stimulus loads all controllers).
  assetUrls() {
    const urls = [ ...document.querySelectorAll("link[rel=stylesheet][href], link[rel=modulepreload][href], script[src]") ]
      .map((el) => el.href || el.src)
    const importmap = document.querySelector("script[type=importmap]")
    if (importmap) urls.push(...Object.values(JSON.parse(importmap.textContent).imports || {}))
    return [ ...new Set(urls.map((u) => new URL(u, location.href).href)) ]
      .filter((u) => new URL(u).origin === location.origin && new URL(u).pathname.startsWith("/assets/"))
  }
}
