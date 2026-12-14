import { Controller } from "@hotwired/stimulus"
import { Turbo } from "@hotwired/turbo-rails"

// Survives a dropped internet connection on the live screens.
//
// Followers (url value set): broadcasts sent while a screen is offline are lost, so it re-fetches
// the current frame when the cable reconnects, the network returns or the tab is shown again, and
// every POLL_MS as a backstop. The server answers 204 when the frame is unchanged, and the
// follower guard drops anything not newer, so a resync never moves a screen backward.
//
// Operator (no url): Next/Back/Blank/Go are sent with fetch (send), so a press with no internet
// keeps the page and shows the press-failed message.
//
// The status targets show while offline and the online targets hide. The projector has neither,
// so the congregation never sees a connection message.
const POLL_MS = 15000
const TIMEOUT_MS = 5000
const GRACE_MS = 3000 // a cable blip shorter than this shows nothing
const PRESS_TIMEOUT_MS = 10000

export default class extends Controller {
  static targets = ["status", "online", "pressFailed"]
  static values = { url: String }

  connect() {
    this.resync = this.resync.bind(this)
    this.onVisible = () => { if (document.visibilityState === "visible") this.resync() }
    this.onOffline = () => this.setOnline(false)

    window.addEventListener("online", this.resync)
    window.addEventListener("offline", this.onOffline)
    document.addEventListener("visibilitychange", this.onVisible)
    if (this.urlValue) this.timer = setInterval(this.resync, POLL_MS)
    this.watchCable()
  }

  disconnect() {
    window.removeEventListener("online", this.resync)
    window.removeEventListener("offline", this.onOffline)
    document.removeEventListener("visibilitychange", this.onVisible)
    clearInterval(this.timer)
    clearTimeout(this.graceTimer)
    this.observer?.disconnect()
  }

  // turbo-rails sets `connected` on each <turbo-cable-stream-source> while it is subscribed.
  watchCable() {
    const sources = [...document.querySelectorAll("turbo-cable-stream-source")]
    if (sources.length === 0) return
    this.observer = new MutationObserver(() => {
      if (sources.every((s) => s.hasAttribute("connected"))) this.resync()
      else this.setOnline(false)
    })
    sources.forEach((s) => this.observer.observe(s, { attributes: true, attributeFilter: ["connected"] }))
  }

  async resync() {
    if (!this.urlValue) return navigator.onLine && this.setOnline(true)
    // No versioned frame means not live, or the service already ended: nothing to catch up on.
    const version = document.getElementById("live-frame")?.dataset.followerVersionValue
    if (version == null || this.inFlight) return

    this.inFlight = true
    const url = new URL(this.urlValue, location.href)
    url.searchParams.set("v", version)
    try {
      const res = await fetch(url, {
        headers: { Accept: "text/vnd.turbo-stream.html" },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (!res.ok) throw new Error(`frame ${res.status}`)
      if (res.status === 200) Turbo.renderStreamMessage(await res.text())
      this.setOnline(true)
    } catch {
      this.setOnline(false)
    } finally {
      this.inFlight = false
    }
  }

  setOnline(online) {
    if (online) {
      clearTimeout(this.graceTimer)
      this.graceTimer = null
      this.show(false)
    } else if (!this.graceTimer && !this.offline) {
      this.graceTimer = setTimeout(() => { this.graceTimer = null; this.show(true) }, GRACE_MS)
    }
  }

  // Operator presses (submit->connection#send). A plain form submit with no internet swaps the
  // operator page for the browser's offline error page. Sending it with fetch keeps the page: any
  // answer from the server reloads it, as the plain submit would; no answer shows press-failed.
  async send(event) {
    event.preventDefault()
    if (this.sending) return
    this.sending = true
    const form = event.target
    try {
      await fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        redirect: "manual",
        signal: AbortSignal.timeout(PRESS_TIMEOUT_MS)
      })
      window.location.reload()
    } catch {
      this.pressFailed(true)
      this.sending = false
    }
  }

  pressFailed(failed) {
    this.pressFailedTargets.forEach((el) => { el.hidden = !failed })
    if (failed) this.show(true)
    else this.setOnline(true)
  }

  show(offline) {
    this.offline = offline
    this.statusTargets.forEach((el) => { el.hidden = !offline })
    this.onlineTargets.forEach((el) => { el.hidden = offline })
  }
}
