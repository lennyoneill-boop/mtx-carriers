// Engine: one entry point for every command. Delegates the original Freight Desk rules to apply()
// and adds the simulated operations on top. Pure: (state, command, context) -> new state.
import { apply, sample, active, ref, lane, stages, total } from "./desk.ts"
import type { Desk } from "./desk.ts"
import * as O from "./ops.ts"
import * as B from "./book.ts"
import { startScenario } from "./scenarios.ts"
import { enrich } from "./match.ts"
import type { Ctx } from "./ops.ts"
export type { Ctx }

export function fresh(t: number): Desk {
  const d = sample(t)
  enrich(d.carriers, t)
  const x = O.emptyExt()
  // the first twelve dialler contacts are the twelve sample carriers
  d.carriers.forEach((c, i) => { const k = x.dial.contacts[i]; if (!k) return
    k.carrierId = c.id; k.company = c.name; k.phone = c.phone; k.name = c.dispatcher || k.name; k.ramps = c.ramps; k.partial = c.partial; k.state = "Ready"; k.attempts = 0 })
  d.ext = x
  return d
}

const OPS = /^(dial|mail|task|notice|doc|plan|scenario|feedback|clock|tick|review|carrier\.|equip\.|people)/
export function run(prev: Desk, cmd: any, ctx: Ctx): Desk {
  const type: string = cmd?.type
  if (typeof type !== "string") throw Error("Unknown command.")
  if (type === "reset") return fresh(ctx.t)
  if (type === "move" && cmd.to === "Booked") {
    const l0 = prev.loads.find(l => l.id === cmd.id)
    if (l0) { const probe = structuredClone(prev); probe.ext ||= O.emptyExt(); const why = B.guard(probe, probe.loads.find(l => l.id === cmd.id)!, ctx.t); if (why.length) throw Error("Booking is blocked: " + why.join(" ")) }
  }
  if (type === "move" && cmd.to === "Closed") {
    const l0 = prev.loads.find(l => l.id === cmd.id)
    if (l0 && prev.ext) { const why = O.reconcileIssues(prev.ext, l0); if (!prev.ext.reconciled?.[l0.id]) throw Error("Reconcile before closing" + (why.length ? ": " + why.join(" ") : ": press Reconcile on the Files tab.")) }
  }
  const base = OPS.test(type) ? structuredClone(prev) : apply(prev, cmd, ctx.t)
  const d = base
  const x = (d.ext ||= O.emptyExt())
  let summary = ""
  if (!OPS.test(type)) {
    // hooks on original commands
    if (type === "assign") O.assignTask(x, d.loads.find(l => l.id === cmd.id)!, cmd.owner, ctx)
    if (type === "save") {
      const id = cmd.id || d.loads[0].id, after = d.loads.find(l => l.id === id), before = prev.loads.find(l => l.id === id)
      if (after) {
        if (before && !x.revisions.some(r => r.request === id)) B.noteRevision(x, before, ctx, "Initial plan")
        const changed = B.noteRevision(x, after, ctx, "Plan revised by " + O.who(ctx.actor))
        if (changed) { // a material change expires everything that depended on the old plan
          const n = O.stopOutreach(x, id, "Plan revised"); B.retireApprovals(x, id); for (const r of x.quotes?.[id] || []) if (r.state === "Current") r.state = "Expired"
          after.events.unshift({ time: ctx.t, text: "Revision " + B.revOf(x, id) + " saved · release, award and acceptance retired" + (n ? " · " + n + " carrier message(s) stopped" : "") })
        }
      }
    }
    if (type === "quote") {
      const l = d.loads.find(l => l.id === cmd.id)!; B.noteRevision(x, l, ctx, "Initial plan")
      const list = ((x.quotes ||= {})[l.id] ||= []); for (const r of list) if (r.state === "Current") r.state = "Superseded"
      const o = l.offers[l.quote!.offer - 1]
      list.unshift({ n: list.length + 1, t: ctx.t, by: ctx.actor, plan: B.revOf(x, l.id), carrier: o?.carrier || 0, buy: l.quote!.buy, fees: l.quote!.fees, method: l.quote!.method, target: l.quote!.target, sell: total(l.quote!), basis: l.quote!.basis, state: "Current" })
    }
    if (type === "move" && cmd.to === "Lost") O.stopOutreach(x, cmd.id, "Request closed")
    summary = ((d.loads.find(l => l.id === cmd.id) && ref(cmd.id) + " ") || "") + type + (cmd.to ? " → " + cmd.to : "")
  } else if (type === "tick") {
    O.tickExt(x, d, ctx.t); summary = ""
  } else if (type === "clock") {
    summary = "" // handled by the store, which adds a tick
  } else if (type.startsWith("dial.")) {
    summary = O.dialCmd(x, cmd, ctx, d)
  } else if (type === "mail.inbound") {
    summary = O.inboundCmd(x, cmd, ctx, d)
  } else if (type === "mail.exception") {
    summary = O.resolveException(x, cmd, ctx, d)
  } else if (type === "mail.send") {
    summary = O.carrierMessages(x, cmd, ctx, d)
  } else if (type === "mail.inject") {
    summary = O.mailInject(x, cmd, ctx, d)
  } else if (type === "mail.hold") {
    const l = d.loads.find(l => l.id === cmd.id && active(l)); if (!l) throw Error("Select an active request.")
    if (cmd.on) { if (!x.mail.hold.includes(l.id)) x.mail.hold.push(l.id); const n = O.stopOutreach(x, l.id, "Hold"); summary = "Hold on · " + n + " message(s) stopped" }
    else { x.mail.hold = x.mail.hold.filter(i => i !== l.id); summary = "Hold released" }
  } else if (type.startsWith("task.") || type.startsWith("notice.")) {
    summary = O.taskCmd(x, cmd, ctx)
  } else if (type === "people") {
    summary = O.peopleCmd(x, cmd, ctx, d)
  } else if (type.startsWith("equip.")) {
    summary = O.equipCmd(x, cmd, ctx)
  } else if (type === "carrier.update") {
    const c = d.carriers.find(c => c.id === cmd.id); if (!c) throw Error("Select a carrier.")
    const p = cmd.patch || {}
    for (const k of ["dispatcher", "tz", "through", "frequency"]) if (typeof p[k] === "string") (c as any)[k] = p[k].trim().slice(0, 80)
    if (Array.isArray(p.trailers)) c.trailers = p.trailers.slice(0, 8).map((t: any) => ({ type: String(t.type).slice(0, 30), ramps: ["Confirmed", "No ramps"].includes(t.ramps) ? t.ramps : "Unknown", ramp: String(t.ramp || "Unknown").slice(0, 40), units: Math.max(0, Math.min(99, Number(t.units) || 0)) }))
    if (p.verified === null) delete c.verified
    else if (p.verified) { const by = ["Leonard", "John Moran"].includes(p.verified.by) ? p.verified.by : O.who(ctx.actor) === "Lead operator" ? "Leonard" : "John Moran"
      const src = ["Phone call", "Email", "Rate confirmation", "Dispatcher message (written)"].includes(p.verified.source) ? p.verified.source : "Phone call"
      c.verified = { by, at: ctx.t, source: src, expires: ctx.t + 90 * 86400000 }; c.ramps = "Confirmed" }
    if (Array.isArray(p.negative)) c.negative = p.negative.map((n: any) => String(n).slice(0, 120)).slice(0, 6)
    summary = c.name + " profile updated"
  } else if (type === "carrier.offered") {
    const l = d.loads.find(l => l.id === cmd.request && active(l)); if (!l) throw Error("Select an active request.")
    const c = d.carriers.find(c => c.id === cmd.carrier); if (!c) throw Error("Select a carrier.")
    ;(x as any).offered ||= {}; (x as any).offered[l.id + "-" + c.id] = { trailer: String(cmd.trailer || "").slice(0, 40), ramps: cmd.ramps === "Confirmed" ? "Confirmed" : cmd.ramps === "No ramps" ? "No ramps" : "Unknown", t: ctx.t, by: ctx.actor }
    l.events.unshift({ time: ctx.t, text: c.name + " offered " + (cmd.trailer || "a truck") + " · ramps " + String(cmd.ramps || "unknown").toLowerCase() + " (for this load)" }); summary = "Offered truck recorded"
  } else if (type.startsWith("doc.")) {
    summary = O.docCmd(x, cmd, ctx, d)
  } else if (type === "scenario") {
    const keep = prev.ext?.feedback || []
    const n = startScenario(String(cmd.name), ctx); n.ext!.feedback = keep; n.ext!.seq = (prev.ext?.seq || 0)
    O.logIt(n.ext!, ctx, "scenario", "Scenario · " + cmd.name); return n
  } else if (type.startsWith("plan.")) {
    summary = B.planCmd(x, cmd, ctx, d)
  } else if (type === "feedback") {
    const text = String(cmd.text || "").trim().slice(0, 600); if (!text) throw Error("Write a note first.")
    x.feedback.unshift(new Date(ctx.t).toISOString().slice(0, 16) + " · " + O.who(ctx.actor) + " · " + (cmd.context || "") + " · " + text); x.feedback.length = Math.min(x.feedback.length, 100); summary = "Feedback note saved"
  } else {
    throw Error("Unknown command: " + type)
  }
  if (!summary && (type === "dial.poll" || type === "dial.restore")) return prev
  if (summary && type !== "tick") O.logIt(x, ctx, type, summary)
  return d
}
export const lastSummary = (d: Desk): string => d.ext?.log[0]?.summary || ""
