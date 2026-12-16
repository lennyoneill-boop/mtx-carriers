// Simulated operations: sequential dialler, email routing, outbox, tasks and the replay log.
// Pure functions over plain data. Nothing here reaches a network, phone or mailbox.
import { extract, ref, lane, active, names } from "./desk.ts"
import type { Desk, Load } from "./desk.ts"
import { parts, isWeekday } from "./time.ts"

export const MIN = 60000, HOUR = 3600000

/* ---------------- types ---------------- */
export type ContactState = "Ready" | "Callback" | "Done" | "Do not contact" | "Wrong number" | "Unavailable"
export type Contact = {
  id: number; carrierId?: number; name: string; company: string; phone: string; tz: string
  ramps: "Unknown" | "Confirmed" | "No ramps"; partial: "Unknown" | "Yes" | "No"
  state: ContactState; callbackAt?: number; callbackTz?: string; attempts: number; last?: string; note?: string
}
export type Phase = "ready" | "reserved" | "ringing" | "connected" | "wrap-up" | "saved"
export type SessionStatus = "idle" | "running" | "paused" | "stopped" | "finished"
export type DialSession = {
  owner: number; status: SessionStatus; phase: Phase; current?: number; phaseAt: number
  scenario: string; auto: boolean; saved: number; request?: number; lastResult?: string; sysOutcome?: string
}
export type CallRec = { n: number; t: number; contact: number; by: number; outcome: string; note: string; fields: string[]; request?: number }
export type Dial = { contacts: Contact[]; reservations: Record<number, { by: number; until: number }>; sessions: Record<number, DialSession>; calls: CallRec[] }

export type Inbound = { id: string; from: string; subject: string; body: string; t: number; kind: "Draft created" | "Added to request" | "Exception" | "Duplicate ignored"; request?: number; reason?: string; dupes: number }
export type MsgState = "Queued" | "Sent" | "Delivered" | "Bounced" | "Uncertain" | "Failed" | "Stopped" | "Replied"
export type OutMsg = { id: string; thread: string; request: number; carrier: number; to: string; subject: string; body: string; state: MsgState; t: number; attempts: number; note?: string; reply?: string }
export type Mail = { inbox: Inbound[]; seen: string[]; outbox: OutMsg[]; hold: number[]; optOut: string[] }

export type Task = { id: string; request: number; owner: number; kind: "Assignment" | "Check call" | "Documents"; text: string; due: number; state: "Open" | "Acknowledged" | "Escalated" | "Done"; created: number; escalatedTo?: number }
export type Notice = { id: string; t: number; to: number; text: string; request?: number; read: boolean }
export type Doc = { id: string; request: number; kind: string; unit?: number; stop?: number; leg?: string; versions: { v: number; name: string; t: number; by: number; amount?: number }[]; state: "Missing" | "Received" | "Under review" | "Approved" | "Rejected" | "Replaced" }
export type Snap = { code: string; border: boolean; layout?: any; stops: string[]; units: { model: string; size?: any; weight: number; drop: number }[]; legs?: string }
export type Planned = { request: number; rev: number; t: number; by: number; summary: string; hash: string; snap?: Snap }
export type QuoteRev = { n: number; t: number; by: number; plan: number; carrier: number; buy: number; fees: number; method: string; target: number; sell: number; basis: string; state: "Current" | "Superseded" | "Expired" }
export type CustomModel = { key: string; label: string; make: string; model: string; kind: string; base?: string; spec?: { lengthIn: number; widthIn: number; heightIn: number; weightLb: number; title: string; note: string }; by: number; t: number; corrections: { t: number; by: number; field: string; old: string; next: string; reason: string }[] }
export type Variance = { amount: number; expected: number; note: string; by: number; t: number }
export type Ext = {
  variance?: Record<number, Variance>
  seq: number; log: { n: number; t: number; actor: number; type: string; summary: string }[]
  dial: Dial; mail: Mail; tasks: Task[]; notices: Notice[]; docs: Doc[]; revisions: Planned[]
  models?: Record<string, CustomModel>; people?: Record<number, { backup: number; client: string; andrew: string; lyonRep: string }>; quotes?: Record<number, QuoteRev[]>; legs?: Record<number, { from: string; to: string; units: number[]; note: string }[]>; scenario: string; feedback: string[]; arrivals?: Record<string, number>; reconciled?: Record<number, number>; schedule?: Record<number, number>; releases: Record<number, { by: number; t: number; rev: number }>; awards: Record<number, { t: number; rev: number }>; accepts: Record<number, { t: number; rev: number; carrier: number }>
}

/* ---------------- synthetic contacts ---------------- */
const first = ["Alex","Sam","Jordan","Casey","Morgan","Taylor","Riley","Avery","Quinn","Jamie","Drew","Cameron","Reese","Parker","Skyler","Rowan","Devon","Harper","Logan","Blake"]
const last = ["Hart","Voss","Lindqvist","Okafor","Moreau","Tanaka","Brandt","Silva","Kowalski","Reyes","Novak","Fraser","Dube","Petrov","Ng","Walsh","Ibarra","Sato","Mercer","Lund"]
const co = ["Ridge","Prairie","Summit","Harbour","Granite","Cedar","Lakeshore","Northern","Coastal","Timber","Iron","Blue Heron","Cobalt","Stonegate","Redwood"]
const sfx = ["Haulage","Freight","Carriers","Transport","Logistics","Flatbeds","Heavy Haul"]
const zones = ["ET","ET","CT","CT","MT","PT","AT"]
export function seedContacts(n = 120): Contact[] {
  const out: Contact[] = []
  for (let i = 0; i < n; i++) {
    const c: Contact = {
      id: 5000 + i, name: first[i % 20] + " " + last[(i * 7) % 20],
      company: co[(i * 3) % 15] + " " + sfx[(i * 5) % 7],
      phone: "(555) 01" + String(10 + (i % 90)).padStart(2, "0") + "-" + String(2000 + i * 13).slice(-4),
      tz: zones[i % 7], ramps: i % 5 === 0 ? "Confirmed" : i % 11 === 0 ? "No ramps" : "Unknown",
      partial: i % 4 === 0 ? "Yes" : "Unknown", state: "Ready", attempts: 0,
    }
    if (i % 17 === 3) c.state = "Do not contact"
    if (i % 23 === 5) c.state = "Wrong number"
    out.push(c)
  }
  return out
}
export const dedupe = (cs: Contact[]) => { const s = new Set<string>(); return cs.filter(c => { const k = c.phone.replace(/\D/g, ""); if (s.has(k)) return false; s.add(k); return true }) }

export const SCENARIOS = ["Dispatcher answers", "No answer", "Busy", "Voicemail", "Wrong number", "Callback requested", "Connection error"] as const
export const WRAP_OUTCOMES = ["Spoke", "No answer", "Busy", "Voicemail", "Callback", "Wrong number", "Unavailable", "Do not contact", "Failed"] as const
export const RING_MS = 1500, LEAD_MS = 800, HOLD_MS = 10 * MIN

export const emptyMail = (): Mail => ({ inbox: [], seen: [], outbox: [], hold: [], optOut: [] })
export const emptyDial = (): Dial => ({ contacts: dedupe(seedContacts()), reservations: {}, sessions: {}, calls: [] })
export const emptyExt = (): Ext => ({ seq: 0, log: [], dial: emptyDial(), mail: emptyMail(), tasks: [], notices: [], docs: [], revisions: [], scenario: "Fresh sample desk", feedback: [], releases: {}, awards: {}, accepts: {} })

export type Ctx = { t: number; actor: number; key?: string }
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
export const who = (n: number) => names[n] || "Operator"

/* ---------------- calling windows and eligibility ---------------- */
export function inWindow(c: Contact, t: number) {
  if (!isWeekday(t, c.tz)) return false
  const { h } = parts(t, c.tz); return h >= 8 && h < 17
}
export function eligible(c: Contact, t: number, d: Dial, actor: number, bypassWindow = false) {
  if (!["Ready", "Callback"].includes(c.state)) return false
  const r = d.reservations[c.id]; if (r && r.by !== actor && r.until > t) return false
  if (c.state === "Callback" && c.callbackAt && c.callbackAt > t) return false
  return bypassWindow || inWindow(c, t)
}
export function whyNot(c: Contact, t: number, d: Dial, actor: number) {
  if (c.state === "Do not contact") return "Do not contact"
  if (c.state === "Wrong number") return "Wrong number"
  if (c.state === "Unavailable") return "Marked unavailable"
  if (c.state === "Done") return "Already reached"
  const r = d.reservations[c.id]; if (r && r.by !== actor && r.until > t) return "Reserved by " + who(r.by)
  if (c.state === "Callback" && c.callbackAt && c.callbackAt > t) return "Callback not due"
  if (!inWindow(c, t)) return "Outside calling hours (" + c.tz + ")"
  return ""
}
export function queueFor(d: Dial, t: number, actor: number) {
  return d.contacts.filter(c => eligible(c, t, d, actor)).sort((a, b) => Number(b.state === "Callback") - Number(a.state === "Callback") || a.attempts - b.attempts || a.id - b.id)
}

/* ---------------- call-note review ---------------- */
export type Proposal = { field: "ramps" | "partial"; old: string; next: string; phrase: string }
export function proposals(note: string, c: Pick<Contact, "ramps" | "partial">): Proposal[] {
  const patch = extract(note), out: Proposal[] = []
  const phrase = (re: RegExp) => note.match(re)?.[0] || ""
  if (patch.ramps && patch.ramps !== c.ramps) out.push({ field: "ramps", old: c.ramps, next: patch.ramps, phrase: phrase(/no ramps|without ramps|do(?:es)? not have ramps|has ramps|have ramps|ramps confirmed|carries ramps/i) })
  if (patch.partial && patch.partial !== c.partial) out.push({ field: "partial", old: c.partial, next: patch.partial, phrase: phrase(/no partials|dedicated only|do(?:es)? not take partials|takes? partials|accepts? partials/i) })
  return out
}

/* ---------------- dialler reducer ---------------- */
function session(x: Ext, actor: number, t: number): DialSession {
  return x.dial.sessions[actor] ||= { owner: actor, status: "idle", phase: "ready", phaseAt: t, scenario: "Dispatcher answers", auto: true, saved: 0 }
}
function release(x: Ext, s: DialSession) {
  if (s.current !== undefined && x.dial.reservations[s.current]?.by === s.owner) delete x.dial.reservations[s.current]
  s.current = undefined
}
function claimNext(x: Ext, s: DialSession, t: number) {
  const q = queueFor(x.dial, t, s.owner)
  const c = q.find(c => !x.dial.reservations[c.id] || x.dial.reservations[c.id].until <= t || x.dial.reservations[c.id].by === s.owner)
  if (!c) { s.phase = "ready"; s.status = "finished"; s.current = undefined; s.lastResult = "Queue finished · " + s.saved + " calls saved"; return false }
  x.dial.reservations[c.id] = { by: s.owner, until: t + HOLD_MS }
  s.current = c.id; s.phase = "reserved"; s.phaseAt = t; s.sysOutcome = undefined
  return true
}
const sysFor: Record<string, string> = { "No answer": "No answer", Busy: "Busy", Voicemail: "Voicemail", "Wrong number": "Wrong number", "Connection error": "Failed" }

export function dialCmd(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const { t, actor } = ctx, s = session(x, actor, t)
  const cur = () => x.dial.contacts.find(c => c.id === s.current)
  switch (cmd.type) {
    case "dial.start": {
      if (["reserved", "ringing", "connected", "wrap-up"].includes(s.phase) && s.status === "running") throw Error("A call is already in progress.")
      release(x, s); s.status = "running"; s.saved = 0; s.request = cmd.request; s.lastResult = undefined
      if (cmd.scenario) s.scenario = cmd.scenario
      const ok = claimNext(x, s, t)
      return ok ? "Session started · next contact reserved" : "Nobody is eligible right now"
    }
    case "dial.scenario": { if (!SCENARIOS.includes(cmd.value)) throw Error("Unknown call scenario."); s.scenario = cmd.value; return "Next call: " + cmd.value }
    case "dial.auto": { s.auto = !!cmd.value; return "Auto-advance " + (s.auto ? "on" : "off") }
    case "dial.ring": {
      if (s.status !== "running") throw Error("Start or resume the session first.")
      if (s.phase !== "reserved" || !cur()) throw Error("Reserve a contact first.")
      const r = x.dial.reservations[s.current!]; if (!r || r.by !== actor) throw Error("This contact is held by someone else.")
      s.phase = "ringing"; s.phaseAt = t; cur()!.attempts++; return "Ringing " + cur()!.name
    }
    case "dial.poll": { // advances timers only while a person has the dialler open
      if (s.status !== "running") return ""
      if (s.phase === "reserved" && s.auto && t - s.phaseAt >= LEAD_MS) { s.phase = "ringing"; s.phaseAt = t; cur()!.attempts++; return "Ringing " + cur()!.name }
      if (s.phase === "ringing" && t - s.phaseAt >= RING_MS) {
        if (s.scenario === "Dispatcher answers" || s.scenario === "Callback requested") { s.phase = "connected"; s.phaseAt = t; return "Connected" }
        s.phase = "wrap-up"; s.phaseAt = t; s.sysOutcome = sysFor[s.scenario] || "No answer"; return s.sysOutcome
      }
      if (x.dial.reservations[s.current ?? -1]) x.dial.reservations[s.current!].until = Math.max(x.dial.reservations[s.current!].until, t + HOLD_MS)
      return ""
    }
    case "dial.wrap": {
      if (!["connected", "wrap-up"].includes(s.phase)) throw Error("There is no call to save.")
      const c = cur()!; const o = cmd.outcome as string
      if (!WRAP_OUTCOMES.includes(o as any)) throw Error("Choose an outcome.")
      const note = String(cmd.note || "").trim()
      if (o === "Spoke" && !note) throw Error("Add a note about what the dispatcher said.")
      if (o === "Callback" && !(cmd.callbackAt > t)) throw Error("Choose a callback time in the future, with its time zone.")
      const props = o === "Spoke" ? proposals(note, c) : []
      const accepted: string[] = (cmd.accept || []).filter((f: string) => props.some(p => p.field === f))
      for (const p of props) if (accepted.includes(p.field)) (c as any)[p.field] = p.next
      c.last = o; c.note = note || c.note
      if (o === "Do not contact") c.state = "Do not contact"
      else if (o === "Wrong number") c.state = "Wrong number"
      else if (o === "Unavailable") c.state = "Unavailable"
      else if (o === "Callback") { c.state = "Callback"; c.callbackAt = cmd.callbackAt; c.callbackTz = cmd.callbackTz || c.tz }
      else if (o === "Spoke") c.state = "Done"
      else { c.state = "Ready"; c.callbackAt = t + (o === "No answer" || o === "Failed" ? 24 : 4) * HOUR; c.state = "Callback" }
      x.dial.calls.unshift({ n: x.dial.calls.length + 1, t, contact: c.id, by: actor, outcome: o, note, fields: accepted, request: s.request })
      if (c.carrierId) {
        const k = d.carriers.find(k => k.id === c.carrierId)
        if (k) { k.history.unshift({ time: t, note: note || o, outcome: o === "Spoke" ? "Spoke" : o === "Do not contact" ? "Do not contact" : o === "Callback" ? "Callback" : "No answer", request: s.request }); if (o === "Do not contact") k.blocked = true; for (const f of accepted) (k as any)[f] = props.find(p => p.field === f)!.next }
      }
      const l = d.loads.find(l => l.id === s.request); if (l && active(l)) l.events.unshift({ time: t, text: c.company + " · " + o + (note ? " · " + note : "") })
      release(x, s); s.phase = "saved"; s.saved++; s.lastResult = c.name + " · " + o
      if (o === "Do not contact") { s.status = "paused"; return "Do not contact recorded · session paused" }
      if (s.status === "running" && s.auto) { const ok = claimNext(x, s, t); return "Call saved" + (ok ? " · next contact reserved" : " · queue finished") }
      s.phase = "ready"; return "Call saved"
    }
    case "dial.next": {
      if (s.status !== "running") throw Error("Start or resume the session first.")
      if (["reserved", "ringing", "connected", "wrap-up"].includes(s.phase)) throw Error("Finish the current contact first.")
      return claimNext(x, s, t) ? "Next contact reserved" : "Queue finished"
    }
    case "dial.pause": case "dial.stop": {
      const stop = cmd.type === "dial.stop"
      if (["reserved", "ringing"].includes(s.phase)) { release(x, s); s.phase = "ready" }
      s.status = stop ? "stopped" : "paused"; s.phaseAt = t
      return (stop ? "Session stopped" : "Session paused") + (["connected", "wrap-up"].includes(s.phase) ? " · save the current call" : "")
    }
    case "dial.resume": {
      if (s.status !== "paused" && s.status !== "stopped") throw Error("Nothing to resume.")
      s.status = "running"; s.phaseAt = t
      if (["connected", "wrap-up"].includes(s.phase)) return "Resumed · save the call"
      return claimNext(x, s, t) ? "Resumed · next contact reserved" : "Queue finished"
    }
    case "dial.restore": { // a reload never starts or continues a call
      let n = 0
      for (const k of Object.keys(x.dial.sessions)) { const z = x.dial.sessions[+k]
        if (["reserved", "ringing"].includes(z.phase)) { release(x, z); z.phase = "ready"; z.status = "paused"; n++ }
        else if (z.status === "running" && !["connected", "wrap-up"].includes(z.phase)) { z.status = "paused"; n++ } }
      return n ? "Session paused after reload" : ""
    }
    case "dial.reset": { x.dial = emptyDial(); return "Contacts reset" }
  }
  throw Error("Unknown dialler command.")
}

/* ---------------- time: reservations, tasks, callbacks, mail ---------------- */
export function tickExt(x: Ext, d: Desk, t: number) {
  for (const k of Object.keys(x.dial.reservations)) { const r = x.dial.reservations[+k]; if (r.until <= t) { delete x.dial.reservations[+k]
    for (const z of Object.values(x.dial.sessions)) if (z.current === +k && z.owner === r.by && ["reserved", "ringing"].includes(z.phase)) { z.current = undefined; z.phase = "ready"; z.status = "paused" } } }
  for (const tk of x.tasks) if (tk.state === "Open" && tk.due <= t) {
    tk.state = "Escalated"; tk.escalatedTo = x.people?.[tk.request]?.backup || (tk.owner === 1 ? 2 : 1)
    x.notices.unshift({ id: "N" + (x.seq + x.notices.length + 1), t, to: tk.escalatedTo, request: tk.request, text: "Overdue: " + tk.text + " (not acknowledged by " + who(tk.owner) + ")", read: false })
  }
  for (const m of x.mail.outbox) if (m.state === "Queued" && t - m.t >= 1000) m.state = "Sent"
  for (const o of obligations(x, d, t)) if (o.state === "Overdue" && t - o.due >= 2 * HOUR) {
    const id = "OB-" + o.request + "-" + o.stop + "-" + o.party
    if (x.tasks.some(k => k.id === id)) continue
    const l = d.loads.find(l => l.id === o.request)!, to = l.owner || 1
    x.tasks.unshift({ id, request: o.request, owner: to, kind: "Check call", text: o.party + " call at " + l.stops[o.stop].city + " for " + ref(o.request) + " was missed", due: o.due, state: "Escalated", created: t, escalatedTo: to === 1 ? 2 : 1 })
    x.notices.unshift({ id: "N" + (x.notices.length + 1), t, to: to === 1 ? 2 : 1, request: o.request, text: "Missed call escalated: " + o.party + " · " + l.stops[o.stop].city + " · " + ref(o.request), read: false })
  }
}
export const unreadFor = (x: Ext, who: number) => x.notices.filter(n => n.to === who && !n.read).length

/* ---------------- email ---------------- */
export const SENDERS: Record<string, string> = {
  "andrew@lyon-sample.invalid": "Andrew (Lyon logistics)", "rep@lyon-sample.invalid": "Lyon sales rep", "buyer@client-sample.invalid": "Client contact",
}
const routeRe = /from\s+([A-Za-z .'-]+,\s*[A-Z]{2})\s+to\s+([A-Za-z .'-]+,\s*[A-Z]{2})/i
export function parseInbound(body: string, subject: string) {
  const text = subject + "\n" + body
  const route = text.match(routeRe)
  const code = (text.match(/\b([123])\/3\b/) || [])[0] as "1/3" | "2/3" | "3/3" | undefined
  const model = text.match(/\b([A-Z]{1,4}[- ]?\d{2,4}[A-Z]{0,3}(?:\s?[A-Z]{0,2})?)\b/)?.[1]
  return { from: route?.[1]?.trim(), to: route?.[2]?.trim(), code, model }
}
export function inboundCmd(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const { t } = ctx, id = String(cmd.messageId || "").trim()
  if (!id) throw Error("A message ID is required.")
  const prior = x.mail.inbox.find(m => m.id === id)
  if (x.mail.seen.includes(id) && prior) { prior.dupes++; return "Duplicate message ignored · no second draft" }
  x.mail.seen.push(id)
  const from = String(cmd.from || "").toLowerCase(), subject = String(cmd.subject || ""), body = String(cmd.body || "")
  const rec: Inbound = { id, from, subject, body, t, kind: "Exception", dupes: 0 }
  x.mail.inbox.unshift(rec)
  if (!SENDERS[from]) { rec.reason = "Sender is not on the allowed list"; return "Held in the exception queue · unknown sender" }
  const thread = subject.match(/\bR(\d{4})\b/)
  const reply = cmd.inReplyTo && x.mail.inbox.find(m => m.id === cmd.inReplyTo && m.request)
  const target = d.loads.find(l => (thread && l.id === +thread[1]) || (reply && l.id === reply.request))
  if (target) { target.events.unshift({ time: t, text: "Email from " + SENDERS[from] + " · " + (body.trim().split("\n")[0] || subject).slice(0, 140) }); rec.kind = "Added to request"; rec.request = target.id; return "Matched " + ref(target.id) + " by thread" }
  const p = parseInbound(body, subject)
  if (!p.from || !p.to) { rec.reason = "No pickup and delivery city found"; return "Held in the exception queue · route missing" }
  const priority = p.code || "3/3"
  const id2 = Math.max(0, ...d.loads.map(l => l.id)) + 1
  const l: Load = {
    id: id2, code: priority, owner: 0, urgent: "", border: /\b(canada|canadian|border|ON|AB|SK|BC|QC|MB)\b/.test((p.to || "").split(",").pop() || "") !== /\b(ON|AB|SK|BC|QC|MB)\b/.test((p.from || "").split(",").pop() || ""),
    units: [{ model: p.model || "Model to confirm", dimensions: "", weight: 0, drop: 1, size: undefined, evidence: "" }],
    stops: [{ city: p.from, ramp: "Unknown" }, { city: p.to, ramp: "Unknown" }], notes: "Draft created from email " + id + ". Check every field before quoting.",
    created: t, stage: "Sourcing", offers: [], done: [], events: [{ time: t, text: "Draft created from email · " + SENDERS[from] + " · priority " + priority }], service: { photos: [""].map(() => "Missing" as const), packet: false, calls: [], requester: SENDERS[from] },
  }
  d.loads.unshift(l); rec.kind = "Draft created"; rec.request = l.id
  x.tasks.unshift({ id: "T" + (x.tasks.length + 1), request: l.id, owner: 1, kind: "Assignment", text: ref(l.id) + " needs an owner", due: t + 30 * MIN, state: "Open", created: t })
  return "Draft " + ref(l.id) + " created · priority " + priority
}

export function resolveException(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const m = x.mail.inbox.find(m => m.id === cmd.messageId && m.kind === "Exception")
  if (!m) throw Error("That message is not in the exception queue.")
  if (cmd.action === "dismiss") { m.kind = "Duplicate ignored"; m.reason = "Dismissed by " + who(ctx.actor); return "Dismissed" }
  const l = d.loads.find(l => l.id === cmd.request && active(l)); if (!l) throw Error("Choose an active request.")
  l.events.unshift({ time: ctx.t, text: "Email attached by " + who(ctx.actor) + " · " + m.subject }); m.kind = "Added to request"; m.request = l.id; m.reason = undefined
  return "Attached to " + ref(l.id)
}

/* ---- outbound carrier messages: one private message and one thread per dispatcher ---- */
export function carrierMessages(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const l = d.loads.find(l => l.id === cmd.request && active(l)); if (!l) throw Error("Select an active request.")
  if (x.mail.hold.includes(l.id)) throw Error("Outreach is on hold for this request.")
  const ids: number[] = cmd.carriers || []; if (!ids.length) throw Error("Choose at least one carrier.")
  let n = 0
  for (const cid of ids) {
    const c = d.carriers.find(k => k.id === cid); if (!c || c.blocked || !c.email) continue
    if (x.mail.optOut.includes(c.email.toLowerCase())) continue
    if (x.mail.outbox.some(m => m.request === l.id && m.carrier === cid && !["Stopped", "Bounced", "Failed"].includes(m.state))) continue
    const seq = x.mail.outbox.length + 1
    x.mail.outbox.unshift({ id: "M" + String(seq).padStart(4, "0"), thread: "TH-" + ref(l.id) + "-" + cid, request: l.id, carrier: cid, to: c.email,
      subject: "Quote request " + ref(l.id) + " · " + lane(l), t: ctx.t, state: "Queued", attempts: 1,
      body: "Hello " + (c.dispatcher || "dispatch") + ",\n\nWe are looking for a rate on " + l.units.length + " unit(s) from " + l.stops[0].city + " to " + l.stops.at(-1)!.city + (l.border ? " (cross-border)" : "") +
        ".\nTerms: driver loads and unloads; blind shipment; BOL and stamped border documents required; dispatch and driver call both sites before arrival.\nPlease reply with your rate, equipment and ramp details.\n\nMatrix Transportation" })
    n++
  }
  if (n) l.events.unshift({ time: ctx.t, text: n + " private carrier message(s) simulated" })
  return n ? n + " private message(s) queued, one thread each" : "No new messages: carriers were blocked, opted out or already contacted"
}
export function mailInject(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const m = x.mail.outbox.find(m => m.id === cmd.id); if (!m) throw Error("Unknown message.")
  if (cmd.action === "retry") { if (!["Bounced", "Uncertain", "Failed"].includes(m.state)) throw Error("Only failed, bounced or uncertain messages can be retried."); m.attempts++; m.state = "Queued"; m.t = ctx.t; return "Retry queued (attempt " + m.attempts + ")" }
  if (cmd.action === "reconcile") { if (m.state !== "Uncertain") throw Error("Nothing to reconcile."); m.state = cmd.result === "delivered" ? "Delivered" : "Failed"; return "Reconciled as " + m.state }
  if (cmd.action === "reply") {
    if (["Stopped", "Bounced", "Failed"].includes(m.state)) throw Error("This thread is closed.")
    m.state = "Replied"; m.reply = String(cmd.text || "Rate to follow"); const l = d.loads.find(l => l.id === m.request); const c = d.carriers.find(k => k.id === m.carrier)
    l?.events.unshift({ time: ctx.t, text: (c?.name || "Carrier") + " replied in its own thread · " + m.reply.slice(0, 120) }); return "Reply recorded in this carrier's thread only"
  }
  if (cmd.action === "optout") { const c = d.carriers.find(k => k.id === m.carrier); if (c) { x.mail.optOut.push(c.email.toLowerCase()); for (const o of x.mail.outbox) if (o.carrier === m.carrier && ["Queued", "Sent", "Delivered", "Uncertain"].includes(o.state)) o.state = "Stopped" } return "Opt-out recorded · outreach to this carrier stopped" }
  if (["Bounced", "Uncertain", "Failed", "Delivered"].includes(cmd.action)) { if (m.state === "Replied") throw Error("Already replied."); m.state = cmd.action; m.note = cmd.action === "Bounced" ? "Mailbox rejected the message (simulated)" : cmd.action === "Uncertain" ? "Provider did not confirm delivery (simulated)" : undefined; return "Marked " + cmd.action }
  throw Error("Unknown action.")
}
/** Stops live outreach when a request is held, cancelled or its plan changes. */
export function stopOutreach(x: Ext, request: number, why: string): number {
  let n = 0
  for (const m of x.mail.outbox) if (m.request === request && ["Queued", "Sent", "Delivered", "Uncertain"].includes(m.state)) { m.state = "Stopped"; m.note = why; n++ }
  return n
}
/** Leak audit: every message has exactly one recipient and mentions no other carrier. */
export function leakAudit(x: Ext, d: Desk): string[] {
  const bad: string[] = []
  for (const m of x.mail.outbox) {
    if (m.to.includes(",") || m.to.includes(";")) bad.push(m.id + " has more than one recipient")
    for (const c of d.carriers) if (c.id !== m.carrier && (m.body.includes(c.name) || m.subject.includes(c.name))) bad.push(m.id + " names " + c.name)
  }
  return bad
}

/* ---------------- tasks and notices ---------------- */
export function assignTask(x: Ext, l: Load, owner: number, ctx: Ctx) {
  for (const k of x.tasks) if (k.request === l.id && k.kind === "Assignment" && ["Open", "Escalated"].includes(k.state)) k.state = "Done"
  if (!owner) return
  x.tasks.unshift({ id: "T" + (x.tasks.length + 1), request: l.id, owner, kind: "Assignment", text: ref(l.id) + " " + lane(l) + " is assigned to " + who(owner), due: ctx.t + 2 * HOUR, state: "Open", created: ctx.t })
  x.notices.unshift({ id: "N" + (x.notices.length + 1), t: ctx.t, to: owner, request: l.id, text: "Assigned to you · " + ref(l.id) + " · " + lane(l) + ". Please acknowledge within 2 hours.", read: false })
}
export function taskCmd(x: Ext, cmd: any, ctx: Ctx): string {
  if (cmd.type === "task.ack") {
    const k = x.tasks.find(k => k.id === cmd.id); if (!k) throw Error("Unknown task.")
    if (!["Open", "Escalated"].includes(k.state)) throw Error("Already handled.")
    k.state = "Acknowledged"; return "Acknowledged"
  }
  if (cmd.type === "notice.read") { for (const n of x.notices) if (n.to === ctx.actor && (!cmd.id || n.id === cmd.id)) n.read = true; return "" }
  throw Error("Unknown task command.")
}

/* ---------------- log ---------------- */
export function logIt(x: Ext, ctx: Ctx, type: string, summary: string) {
  x.seq++; x.log.unshift({ n: x.seq, t: ctx.t, actor: ctx.actor, type, summary }); if (x.log.length > 500) x.log.length = 500
}
export { clone }


/* ---------------- files, call obligations, reconcile ---------------- */
export const REQUIRED = (l: Load) => ["Freight agreement", "Signed BOL", "Proof of delivery", ...(l.border ? ["Stamped border documents", "Commercial invoice", "Certificate of origin", "ID plate and customs packet"] : []), "Carrier invoice"]
export const docKey = (d: { request: number; kind: string; unit?: number; stop?: number }) => [d.request, d.kind, d.unit ?? "", d.stop ?? ""].join("|")
export function docCmd(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const l = d.loads.find(l => l.id === cmd.request || l.id === cmd.id)
  if (cmd.type === "doc.add") {
    if (!l || !active(l)) throw Error("Select an active request.")
    const name = String(cmd.name || "").trim().slice(0, 80); if (!name) throw Error("Name the file.")
    const kind = String(cmd.kind || "").trim().slice(0, 60); if (!kind) throw Error("Choose what kind of file this is.")
    let amount: number | undefined
    if (kind === "Carrier invoice") { amount = Number(cmd.amount); if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) throw Error("Enter the invoice total in CAD from the carrier invoice."); amount = Math.round(amount * 100) / 100 }
    const key = docKey({ request: l.id, kind, unit: cmd.unit, stop: cmd.stop })
    let f = x.docs.find(f => docKey(f) === key)
    if (f) {
      if (f.state === "Approved" || f.state === "Rejected" || f.state === "Received" || f.state === "Under review") { f.versions.push({ v: f.versions.length + 1, name, t: ctx.t, by: ctx.actor, ...(amount !== undefined ? { amount } : {}) }); const was = f.state; f.state = "Received"
        l.done = l.done.filter(k => k !== kind)
        let extra = ""; if (l.service?.packet && ["ID plate and customs packet", "Commercial invoice", "Certificate of origin"].includes(kind)) { l.service.packet = false; extra = " · the packet to the client lead is invalid and must be rebuilt" }
        l.events.unshift({ time: ctx.t, text: kind + " replaced (version " + f.versions.length + ", was " + was + ")" + extra }); return kind + " replaced · version " + f.versions.length + extra }
    }
    x.docs.unshift({ id: "F" + String(x.docs.length + 1).padStart(4, "0"), request: l.id, kind, unit: cmd.unit, stop: cmd.stop, leg: cmd.leg, versions: [{ v: 1, name, t: ctx.t, by: ctx.actor, ...(amount !== undefined ? { amount } : {}) }], state: "Received" })
    l.events.unshift({ time: ctx.t, text: kind + " received · " + name }); return kind + " received"
  }
  if (cmd.type === "doc.review") {
    const f = x.docs.find(f => f.id === cmd.id); if (!f) throw Error("Unknown file.")
    const lo = d.loads.find(l => l.id === f.request); if (!lo || !active(lo)) throw Error("Request is closed.")
    if (!["Approved", "Rejected", "Under review"].includes(cmd.state)) throw Error("Choose a review result.")
    if (f.state === "Replaced") throw Error("This version was replaced.")
    f.state = cmd.state
    if (cmd.state === "Approved" && !lo.done.includes(f.kind) && ["Signed BOL", "Proof of delivery", "Stamped border documents"].includes(f.kind)) lo.done.push(f.kind)
    if (cmd.state !== "Approved") lo.done = lo.done.filter(k => k !== f.kind)
    lo.events.unshift({ time: ctx.t, text: f.kind + " · " + cmd.state }); return f.kind + " " + cmd.state.toLowerCase()
  }
  if (cmd.type === "doc.variance") {
    if (!l || l.stage !== "Delivered") throw Error("Record a variance after delivery.")
    const inv = invoiceCheck(x, l); if (!inv || inv.ok) throw Error("The invoice matches the accepted buy. No variance to record.")
    const note = String(cmd.note || "").trim().slice(0, 300); if (note.length < 10) throw Error("Explain the difference in a sentence, for example a fuel or wait-time charge you agreed.")
    ;(x.variance ||= {})[l.id] = { amount: inv.amount, expected: inv.expected, note, by: ctx.actor, t: ctx.t }
    l.events.unshift({ time: ctx.t, text: "Invoice variance accepted · CAD " + inv.amount + " vs CAD " + inv.expected + " · " + note }); return "Variance recorded"
  }
  if (cmd.type === "doc.arrival") {
    if (!l || !active(l) || !l.stops[cmd.stop]) throw Error("Choose a stop.")
    ;(x.arrivals ||= {})[l.id + "-" + cmd.stop] = ctx.t; l.events.unshift({ time: ctx.t, text: "Actual arrival · " + l.stops[cmd.stop].city }); return "Arrival recorded at " + l.stops[cmd.stop].city
  }
  if (cmd.type === "doc.reconcile") {
    if (!l) throw Error("Select a request."); if (l.stage !== "Delivered") throw Error("Reconcile after delivery.")
    const why = reconcileIssues(x, l); if (why.length) throw Error("Not ready to reconcile: " + why.join(" "))
    ;(x.reconciled ||= {})[l.id] = ctx.t; l.events.unshift({ time: ctx.t, text: "Reconciled · files, calls and arrivals match" }); return "Reconciled"
  }
  throw Error("Unknown document command.")
}
/** Compare the latest approved carrier invoice with the accepted buy. Tolerance: the larger of CAD 25 or 1%. */
export function invoiceCheck(x: Ext, l: Load): { amount: number; expected: number; ok: boolean } | undefined {
  const f = x.docs.find(f => f.request === l.id && f.kind === "Carrier invoice" && f.state === "Approved"); if (!f) return undefined
  const amount = f.versions[f.versions.length - 1]?.amount, expected = l.quote?.buy; if (amount === undefined) return { amount: undefined as any, expected: expected || 0, ok: false }
  if (expected === undefined) return { amount, expected: 0, ok: false }
  return { amount, expected, ok: Math.abs(amount - expected) <= Math.max(25, expected * 0.01) }
}
export function reconcileIssues(x: Ext, l: Load): string[] {
  const out: string[] = []
  for (const k of ["Signed BOL", "Proof of delivery", ...(l.border ? ["Stamped border documents"] : [])]) { const f = x.docs.find(f => f.request === l.id && f.kind === k && f.state === "Approved"); if (!f && !l.done.includes(k)) out.push(k + " is not approved.") }
  const inv = invoiceCheck(x, l)
  if (!inv) out.push("Carrier invoice is not received and approved.")
  else if (inv.amount === undefined) out.push("Carrier invoice total is not recorded.")
  else if (!inv.ok && !(x.variance?.[l.id] && x.variance[l.id].amount === inv.amount)) out.push("Carrier invoice is CAD " + inv.amount.toLocaleString("en-CA") + ", the accepted buy was CAD " + inv.expected.toLocaleString("en-CA") + " (difference CAD " + Math.abs(inv.amount - inv.expected).toLocaleString("en-CA") + "). Ask the carrier to reissue, or record why you accept it.")
  const calls = l.service?.calls.length || 0; if (calls < l.stops.length * 2) out.push((l.stops.length * 2 - calls) + " site call(s) outstanding.")
  l.stops.forEach((_, i) => { if (!(x.arrivals || {})[l.id + "-" + i]) out.push("No actual arrival at " + l.stops[i].city + ".") })
  return out
}
export type Oblig = { request: number; stop: number; party: "Dispatch" | "Driver"; due: number; done: boolean; state: "Done" | "Upcoming" | "Due soon" | "Overdue" }
export function obligations(x: Ext, d: Desk, t: number): Oblig[] {
  const out: Oblig[] = []
  for (const l of d.loads) {
    if (!["Booked", "In transit"].includes(l.stage)) continue
    const base = x.schedule?.[l.id] ?? l.created + 24 * HOUR
    l.stops.forEach((_, i) => (["Dispatch", "Driver"] as const).forEach(party => {
      const due = base + i * 24 * HOUR - 2 * HOUR, done = !!l.service?.calls.includes(i + "-" + party)
      out.push({ request: l.id, stop: i, party, due, done, state: done ? "Done" : t > due ? "Overdue" : due - t < 4 * HOUR ? "Due soon" : "Upcoming" })
    }))
  }
  return out
}


/* ---------------- equipment: controlled add and correct ---------------- */
const nk = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "")
export function equipCmd(x: Ext, cmd: any, ctx: Ctx): string {
  const num = (v: any) => (v === "" || v === undefined || v === null ? 0 : Number(v))
  const models = (x.models ||= {})
  if (cmd.type === "equip.model") {
    const make = String(cmd.make || "").trim().slice(0, 30), model = String(cmd.model || "").trim().slice(0, 40)
    if (!make || !model) throw Error("Enter the make and model.")
    const key = nk(make + model); if (models[key]) throw Error("That model is already in the library.")
    const L = num(cmd.length), W = num(cmd.width), H = num(cmd.height), kg = num(cmd.weight)
    if ([L, W, H, kg].some(v => !Number.isFinite(v) || v < 0 || v > 99999)) throw Error("Measurements must be positive numbers.")
    const any = L || W || H || kg, src = String(cmd.source || "").trim().slice(0, 160)
    if (any && src.length < 3) throw Error("Say where these measurements came from. Leave them blank if you do not have a source.")
    if (any && !(L && W && H)) throw Error("Enter length, width and height together, or leave all three blank.")
    models[key] = { key, label: make + " " + model, make, model, kind: String(cmd.kind || "unknown").slice(0, 20), spec: any ? { lengthIn: L, widthIn: W, heightIn: H, weightLb: kg, title: src, note: "Entered by " + who(ctx.actor) + ". Confirm on the actual unit." } : undefined, by: ctx.actor, t: ctx.t, corrections: [] }
    return make + " " + model + " added" + (any ? "" : " without measurements")
  }
  if (cmd.type === "equip.correct") {
    const key = String(cmd.key || ""), field = String(cmd.field || ""), reason = String(cmd.reason || "").trim().slice(0, 160)
    const map: Record<string, keyof NonNullable<CustomModel["spec"]>> = { length: "lengthIn", width: "widthIn", height: "heightIn", weight: "weightLb" }
    if (!map[field]) throw Error("Choose a measurement to correct.")
    if (reason.length < 3) throw Error("Give the reason and source for the correction.")
    const v = num(cmd.value); if (!(v > 0) || v > 99999) throw Error("Enter a positive number.")
    const m = (models[key] ||= { key, label: String(cmd.label || key).slice(0, 80), make: "", model: "", kind: "unknown", base: key, by: ctx.actor, t: ctx.t, corrections: [] })
    m.spec ||= { lengthIn: Number(cmd.current?.lengthIn) || 0, widthIn: Number(cmd.current?.widthIn) || 0, heightIn: Number(cmd.current?.heightIn) || 0, weightLb: Number(cmd.current?.weightLb) || 0, title: "Corrected by " + who(ctx.actor), note: reason }
    const f = map[field]; const old = String((m.spec as any)[f] || ""); (m.spec as any)[f] = v; m.spec.note = reason
    m.corrections.unshift({ t: ctx.t, by: ctx.actor, field, old, next: String(v), reason })
    return field + " corrected to " + v + " in"
  }
  throw Error("Unknown equipment command.")
}


/* ---------------- people on a request, and rendered previews ---------------- */
const sink = (e: string) => !e || /^[^\s@]+@[^\s@]+\.(invalid|test|example)$/i.test(e)
export function peopleCmd(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const l = d.loads.find(l => l.id === cmd.id && active(l)); if (!l) throw Error("Select an active request.")
  const p = (x.people ||= {}); const cur = p[l.id] || { backup: 0, client: "", andrew: "andrew@lyon-sample.invalid", lyonRep: "" }
  const backup = cmd.backup === undefined ? cur.backup : Number(cmd.backup)
  if (![0, 1, 2].includes(backup)) throw Error("Choose a backup.")
  if (backup && backup === l.owner) throw Error("The backup must be a different person from the owner.")
  const client = String(cmd.client ?? cur.client).trim().slice(0, 80), andrew = String(cmd.andrew ?? cur.andrew).trim().slice(0, 80), lyonRep = String(cmd.lyonRep ?? cur.lyonRep).trim().slice(0, 60)
  if (!sink(client.includes("<") ? (client.match(/<([^>]+)>/)?.[1] || "") : client.includes("@") ? client : "") ) throw Error("This review build only accepts sample addresses ending in .invalid, .test or .example.")
  if (!sink(andrew)) throw Error("This review build only accepts sample addresses ending in .invalid, .test or .example.")
  p[l.id] = { backup, client, andrew, lyonRep }
  l.events.unshift({ time: ctx.t, text: "People updated · backup " + (backup ? who(backup) : "none") + (client ? " · client contact " + client : "") }); return "People saved"
}
export type Preview = { to: string; subject: string; body: string; note: string }
export function previews(d: Desk, l: Load, now: number): Record<string, Preview> {
  const x = d.ext!, pe = x.people?.[l.id], q = l.quote, o = q && l.offers[q.offer - 1]
  const sell = q ? Math.round(((q.method === "Margin %" ? (q.buy + q.fees) / (1 - q.target / 100) : q.buy + q.fees + q.target)) / 25 + 0.999999) * 25 : 0
  const route = lane(l), units = l.units.map(u => u.model).join(" + ")
  const terms = "Driver loads and unloads. Blind shipment: pickup, delivery and seller names must not reach the delivery site. BOL and stamped border documents required. Dispatch and driver call both sites before arrival."
  const out: Record<string, Preview> = {}
  out["Andrew · quote"] = { to: pe?.andrew || "andrew@lyon-sample.invalid", subject: ref(l.id) + " · quote · " + route, note: "Sent only after a person presses send. This preview does not send.",
    body: q ? "Hi Andrew,\n\n" + ref(l.id) + " " + units + ", " + route + ".\nQuote: CAD " + sell.toLocaleString("en-CA") + ".\n" + (o ? "Valid for " + o.hours + " hours from " + new Date(o.time).toISOString().slice(0, 10) + ".\n" : "") + terms + "\n\nThanks,\nMatrix Transportation" : "No quote has been recorded yet. Record a quote on the Pricing tab and this message fills in."}
  out["Andrew · assignment"] = { to: pe?.andrew || "andrew@lyon-sample.invalid", subject: ref(l.id) + " · " + (l.owner ? who(l.owner) : "unassigned") + " is handling this", note: "Goes to Lyon's logistics contact when someone is assigned.",
    body: "Hi Andrew,\n\n" + (l.owner ? who(l.owner) : "Our desk") + " is handling " + ref(l.id) + " (" + route + ").\nYour contact is " + (l.service?.rep ? who(l.service.rep) : l.owner ? who(l.owner) : "to be confirmed") + (pe?.backup ? ", with " + who(pe.backup) + " as backup" : "") + "."}
  out["Requester · introduction"] = { to: pe?.client || "(no client contact set)", subject: "Your equipment move " + ref(l.id), note: "Goes to the client contact, not to Andrew.",
    body: "Hello" + (l.service?.requester ? " " + l.service.requester : "") + ",\n\nWe will handle the move of " + units + " from " + l.stops[0].city + " to " + l.stops.at(-1)!.city + ".\nWe will confirm pickup and delivery times once the carrier is booked."}
  const c = d.carriers[0]
  out["Carrier · quote request"] = { to: c?.email || "dispatch@example.invalid", subject: "Quote request " + ref(l.id) + " · " + route, note: "One private message per dispatcher. No other carrier is named.",
    body: "Hello " + (c?.dispatcher || "dispatch") + ",\n\nWe need a rate on " + l.units.length + " unit(s) from " + l.stops[0].city + " to " + l.stops.at(-1)!.city + (l.border ? " (cross-border)" : "") + ".\n" + terms + "\nPlease reply with your rate, equipment and ramp details."}
  if (l.border) out["Border broker · intake"] = { to: "broker@example.invalid", subject: ref(l.id) + " · customs intake", note: "Sample address. The real broker is not contacted.", body: "Planned crossing for " + route + ".\nSCAC, PARS and port of entry: " + ((x as any).border?.[l.id] ? (x as any).border[l.id].scac + " / " + (x as any).border[l.id].pars + " / " + (x as any).border[l.id].poe : "not yet recorded") + ".\nAttach: EPA tag, certificate of origin, commercial invoice, spec plate."}
  return out
}
