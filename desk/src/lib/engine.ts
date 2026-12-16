// Engine: one entry point for every command. Delegates the original Freight Desk rules to apply()
// and adds the simulated operations on top. Pure: (state, command, context) -> new state.
import { apply, sample, active, ref, lane, stages } from "./desk.ts"
import type { Desk } from "./desk.ts"
import * as O from "./ops.ts"
import type { Ctx } from "./ops.ts"
export type { Ctx }

export function fresh(t: number): Desk {
  const d = sample(t)
  const x = O.emptyExt()
  // the first twelve dialler contacts are the twelve sample carriers
  d.carriers.forEach((c, i) => { const k = x.dial.contacts[i]; if (!k) return
    k.carrierId = c.id; k.company = c.name; k.phone = c.phone; k.name = c.dispatcher || k.name; k.ramps = c.ramps; k.partial = c.partial; k.state = "Ready"; k.attempts = 0 })
  d.ext = x
  return d
}

const OPS = /^(dial|mail|task|notice|doc|plan|scenario|feedback|clock|tick|review)\b/
export function run(prev: Desk, cmd: any, ctx: Ctx): Desk {
  const type: string = cmd?.type
  if (typeof type !== "string") throw Error("Unknown command.")
  if (type === "reset") return fresh(ctx.t)
  const base = OPS.test(type) ? structuredClone(prev) : apply(prev, cmd, ctx.t)
  const d = base
  const x = (d.ext ||= O.emptyExt())
  let summary = ""
  if (!OPS.test(type)) {
    // hooks on original commands
    if (type === "assign") O.assignTask(x, d.loads.find(l => l.id === cmd.id)!, cmd.owner, ctx)
    if (type === "save" && cmd.id) {
      const before = prev.loads.find(l => l.id === cmd.id), after = d.loads.find(l => l.id === cmd.id)
      if (before && after && before.offers.length && !after.offers.length) {
        O.stopOutreach(x, cmd.id, "Plan revised")
        delete x.releases[cmd.id]; delete x.awards[cmd.id]; delete x.accepts[cmd.id]
      }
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
