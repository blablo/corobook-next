import { Controller } from "@hotwired/stimulus"
import { cable } from "@hotwired/turbo-rails"

// Throwaway spike (see WebrtcSpikesController). The host opens a WebRTC data channel to every
// peer, using WebrtcSpikeChannel only to exchange offers, answers and ICE candidates. Once the
// channel is open, pings, "slide" changes and "Next" presses travel device to device, so the
// table shows whether the link outlives the internet connection (and the server badge going red).
const STUN = [ { urls: "stun:stun.l.google.com:19302" } ]
const LIVE = [ "new", "connecting", "connected", "disconnected" ]

// "candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host ..." -> "host 192.168.1.20:54321 udp".
// A "host" address ending in .local is a browser-hidden name the other device must look up over mDNS.
function describeCandidate(candidate) {
  const parts = String(candidate?.candidate || "").split(" ")
  const type = parts[parts.indexOf("typ") + 1]
  if (parts.length < 8 || !type) return "(empty)"
  return `${type} ${parts[4]}:${parts[5]} ${parts[2].toLowerCase()}`
}

export default class extends Controller {
  static values = { room: String, role: String, stun: Boolean }
  static targets = [ "server", "peers", "log", "slide", "next" ]

  connect() {
    this.id = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join("")
    this.links = new Map()
    this.pending = []
    this.slide = 0
    this.lines = []
    this.log(`this device: ${this.roleValue} ${this.id}, STUN ${this.stunValue ? "on" : "off"}`)

    cable.subscribeTo({ channel: "WebrtcSpikeChannel", room: this.roomValue, peer: this.id }, {
      received: (message) => this.onSignal(message),
      connected: () => { this.setServer(true); this.announce() },
      disconnected: () => this.setServer(false),
      rejected: () => this.log("server refused this room code"),
    }).then((sub) => {
      if (this.gone) return sub.unsubscribe()
      this.sub = sub
      this.pending.splice(0).forEach((args) => sub.perform("signal", args))
    })

    this.timer = setInterval(() => this.tick(), 1000)
    this.statsTimer = setInterval(() => this.readStats(), 2000)
    this.onVisibility = () => this.log(`page ${document.visibilityState}`)
    this.onOnline = () => this.log("browser says: online")
    this.onOffline = () => this.log("browser says: offline")
    document.addEventListener("visibilitychange", this.onVisibility)
    window.addEventListener("online", this.onOnline)
    window.addEventListener("offline", this.onOffline)
    this.render()
  }

  disconnect() {
    this.gone = true
    this.sub?.unsubscribe()
    clearInterval(this.timer)
    clearInterval(this.statsTimer)
    document.removeEventListener("visibilitychange", this.onVisibility)
    window.removeEventListener("online", this.onOnline)
    window.removeEventListener("offline", this.onOffline)
    this.links.forEach((link) => link.pc.close())
  }

  get isHost() { return this.roleValue === "host" }

  // --- signaling over ActionCable -------------------------------------------------------------

  send(kind, to, payload = null) {
    const args = { kind, to, payload }
    if (this.sub) this.sub.perform("signal", args)
    else this.pending.push(args)
  }

  // On every (re)connect to the server: the host invites peers, a peer without a live link asks
  // to be connected. A link that is still alive is left alone.
  announce() {
    if (this.isHost) return this.send("host-hello", "*")
    if (![ ...this.links.values() ].some((l) => this.isLive(l))) this.send("hello", "*")
  }

  isLive(link) { return LIVE.includes(link.pc.connectionState) }

  async onSignal({ from, to, kind, payload }) {
    if (from === this.id || (to !== "*" && to !== this.id)) return
    try {
      if (this.isHost && kind === "hello") return this.offerTo(from)
      if (!this.isHost && kind === "host-hello") return this.announce()
      if (!this.isHost && kind === "offer") return this.answer(from, payload)

      const link = this.links.get(from)
      if (!link) return
      if (kind === "answer") {
        await link.pc.setRemoteDescription(payload)
        this.flushIce(link)
      } else if (kind === "ice") {
        this.log(`${from}: their address ${describeCandidate(payload)}`)
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(payload)
        else link.pendingIce.push(payload)
      }
    } catch (error) {
      this.log(`${from}: ${kind} failed: ${error.message}`)
    }
  }

  async offerTo(peerId) {
    const existing = this.links.get(peerId)
    if (existing && this.isLive(existing)) return
    existing?.pc.close()
    this.log(`${peerId}: asked to connect, sending offer`)
    const link = this.newLink(peerId)
    this.wireChannel(link, link.pc.createDataChannel("sync"))
    await link.pc.setLocalDescription(await link.pc.createOffer())
    this.send("offer", peerId, link.pc.localDescription.toJSON())
  }

  async answer(hostId, offer) {
    this.links.forEach((l) => l.pc.close())
    this.links.clear()
    this.log(`${hostId}: offer received, answering`)
    const link = this.newLink(hostId)
    link.pc.ondatachannel = (event) => this.wireChannel(link, event.channel)
    await link.pc.setRemoteDescription(offer)
    this.flushIce(link)
    await link.pc.setLocalDescription(await link.pc.createAnswer())
    this.send("answer", hostId, link.pc.localDescription.toJSON())
  }

  flushIce(link) {
    link.pendingIce.splice(0).forEach((c) => link.pc.addIceCandidate(c)
      .catch((error) => this.log(`${link.id}: could not use address ${describeCandidate(c)}: ${error.message}`)))
  }

  newLink(remoteId) {
    const pc = new RTCPeerConnection({ iceServers: this.stunValue ? STUN : [] })
    const link = { id: remoteId, pc, dc: null, received: 0, lastSeen: null, rtt: null, route: "—", pendingIce: [] }
    pc.onicecandidate = (event) => {
      if (!event.candidate) return this.log(`${remoteId}: done listing my addresses`)
      const candidate = event.candidate.toJSON()
      this.log(`${remoteId}: my address ${describeCandidate(candidate)}`)
      this.send("ice", remoteId, candidate)
    }
    pc.oniceconnectionstatechange = () => this.log(`${remoteId}: ICE ${pc.iceConnectionState}`)
    pc.onconnectionstatechange = () => { this.log(`${remoteId}: link ${pc.connectionState}`); this.render() }
    this.links.set(remoteId, link)
    return link
  }

  // --- the data channel: what would carry slide positions during an outage ------------------

  wireChannel(link, dc) {
    link.dc = dc
    dc.onopen = () => { this.log(`${link.id}: data channel open`); this.render() }
    dc.onclose = () => { this.log(`${link.id}: data channel closed`); this.render() }
    dc.onmessage = (event) => this.onMessage(link, JSON.parse(event.data))
  }

  onMessage(link, message) {
    link.received += 1
    link.lastSeen = Date.now()
    switch (message.t) {
      case "ping": return this.post(link, { t: "pong", at: message.at })
      case "pong": link.rtt = Math.round(performance.now() - message.at); return
      case "slide":
        this.slide = message.n
        this.log(`slide ${message.n} received`)
        this.post(link, { t: "ack", n: message.n })
        return this.render()
      case "ack": return this.log(`${link.id}: showed slide ${message.n}`)
      case "next":
        this.log(`${link.id}: pressed Next`)
        return this.sendSlide()
    }
  }

  post(link, message) {
    if (link.dc?.readyState === "open") { link.dc.send(JSON.stringify(message)); return true }
    return false
  }

  sendSlide() {
    this.slide += 1
    const reached = [ ...this.links.values() ].filter((l) => this.post(l, { t: "slide", n: this.slide })).length
    this.log(`sent slide ${this.slide} to ${reached} device(s)`)
    this.render()
  }

  pressNext() {
    const sent = [ ...this.links.values() ].some((l) => this.post(l, { t: "next" }))
    this.log(sent ? "pressed Next" : "Next not sent: no open link to the host")
  }

  tick() {
    if (this.isHost) this.links.forEach((l) => this.post(l, { t: "ping", at: performance.now() }))
    this.render()
  }

  // Which route the browser picked: "host" candidates are LAN addresses (survive an internet
  // drop), "srflx" goes through the router's public address, "relay" through a TURN server.
  async readStats() {
    for (const link of this.links.values()) {
      if (link.pc.connectionState === "closed") continue
      const stats = await link.pc.getStats()
      let pair = null
      stats.forEach((s) => {
        if (s.type === "transport" && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId)
      })
      if (!pair) stats.forEach((s) => { if (s.type === "candidate-pair" && s.nominated && s.state === "succeeded") pair = s })
      if (!pair) continue
      const describe = (c) => c ? `${c.candidateType} ${c.address || c.ip}:${c.port} ${c.protocol}` : "?"
      const route = `${describe(stats.get(pair.localCandidateId))} ⇄ ${describe(stats.get(pair.remoteCandidateId))}`
      if (route !== link.route) this.log(`${link.id}: route ${route}`)
      link.route = route
    }
  }

  // --- display -------------------------------------------------------------------------------

  setServer(online) {
    this.serverTarget.textContent = online ? "Server: connected" : "Server: disconnected"
    this.serverTarget.className = `badge ${online ? "badge-success" : "badge-error"}`
    this.log(online ? "server connected" : "server disconnected")
  }

  render() {
    if (this.hasSlideTarget) this.slideTarget.textContent = this.slide
    const anyOpen = [ ...this.links.values() ].some((l) => l.dc?.readyState === "open")
    if (this.hasNextTarget) this.nextTarget.disabled = !anyOpen

    const rows = [ ...this.links.values() ].map((link) => {
      const state = link.pc.connectionState
      const tone = state === "connected" ? "badge-success" : LIVE.includes(state) ? "badge-warning" : "badge-error"
      const heard = link.lastSeen ? `${Math.round((Date.now() - link.lastSeen) / 1000)} s ago` : "never"
      return this.row([
        link.id, this.badge(state, tone), link.dc?.readyState || "—", link.route, heard,
        link.rtt == null ? "—" : `${link.rtt} ms`, String(link.received),
      ])
    })
    if (rows.length === 0) rows.push(this.row([ this.isHost ? "Waiting for devices to join…" : "Waiting for the host…" ]))
    this.peersTarget.replaceChildren(...rows)
  }

  row(cells) {
    const tr = document.createElement("tr")
    cells.forEach((cell) => {
      const td = document.createElement("td")
      if (cells.length === 1) td.colSpan = 7
      if (cell instanceof Node) td.append(cell)
      else td.textContent = cell
      tr.append(td)
    })
    return tr
  }

  badge(text, tone) {
    const span = document.createElement("span")
    span.className = `badge badge-sm ${tone}`
    span.textContent = text
    return span
  }

  log(text) {
    const time = new Date().toLocaleTimeString([], { hour12: false })
    this.lines.unshift(`${time}  ${text}`)
    this.lines.length = Math.min(this.lines.length, 300)
    if (this.hasLogTarget) this.logTarget.textContent = this.lines.join("\n")
  }

  copyLog() {
    navigator.clipboard?.writeText(`${this.roleValue} ${this.id}\n${this.lines.join("\n")}`)
      .then(() => this.log("log copied"), () => this.log("could not copy the log"))
  }
}
