// Plan revisions, release / award / acceptance (kept separate; either confirmation can arrive first), and the booking guard.
import { eligibility, completePlan, valid, ref, lane, requiresRamps, active, stages } from "./desk.ts"
import type { Desk, Load } from "./desk.ts"
import { screen, defaultLayout } from "./measure.ts"
import { who } from "./ops.ts"
import type { Ext, Ctx } from "./ops.ts"

export const planHash = (l: Load) => JSON.stringify([l.code, l.border, l.layout, l.stops, l.units.map(u => [u.model, u.size, u.weight, u.drop, u.dimensions])])
export const snapOf = (l: Load, x?: Ext) => ({ code: l.code, border: l.border, layout: l.layout, stops: l.stops.map(s => s.city), units: l.units.map(u => ({ model: u.model, size: u.size, weight: u.weight, drop: u.drop })), legs: x?.legs?.[l.id]?.map(g => g.from + " → " + g.to).join(" | ") })
export const revOf = (x: Ext, id: number) => x.revisions.filter(r => r.request === id).length || 1
/** Record revision 1 lazily; record a new immutable revision whenever the plan content changed. */
export function noteRevision(x: Ext, l: Load, ctx: Ctx, summary: string) {
  const h = planHash(l), mine = x.revisions.filter(r => r.request === l.id), last = mine[mine.length - 1]
  if (last && last.hash === h) return false
  x.revisions.push({ request: l.id, rev: mine.length + 1, t: ctx.t, by: ctx.actor, summary, hash: h, snap: snapOf(l, x) })
  return !!last // true when this replaced an earlier revision (a material change)
}
export function retireApprovals(x: Ext, id: number) { delete x.releases[id]; delete x.awards[id]; delete x.accepts[id] }

export function guard(d: Desk, l: Load, t: number): string[] {
  const x = d.ext!, rev = revOf(x, l.id), out: string[] = []
  const rel = x.releases[l.id], aw = x.awards[l.id], ac = x.accepts[l.id]
  if (l.code !== "1/3") out.push("Priority is " + l.code + ". Only a 1/3 request is ready to book.")
  if (!rel || rel.rev !== rev) out.push(rel ? "The release was for an earlier plan revision." : "No 1/3 release recorded from Lyon.")
  if (!aw || aw.rev !== rev) out.push(aw ? "The award was for an earlier plan revision." : "Award not recorded.")
  if (!ac || ac.rev !== rev) out.push(ac ? "Carrier acceptance was for an earlier plan revision." : "Carrier acceptance not recorded.")
  if (!completePlan(l)) out.push("Dimensions, weight and ramps are not confirmed for every unit.")
  const scr = screen(l.units, { ...defaultLayout, ...(l.layout || {}) } as any)
  if (scr.blocked) out.push("The load does not fit the selected trailer" + (scr.spare !== null && scr.spare < 0 ? " (" + Math.abs(scr.spare) + " in short)." : "."))
  if (scr.space === null) out.push("A unit length is missing, so fit cannot be checked.")
  const q = l.quote && l.offers[l.quote.offer - 1]
  if (!q || !q.verified || !valid(q, t)) out.push("No current, verified cost behind the quote.")
  if (ac) { const c = d.carriers.find(c => c.id === ac.carrier); if (!c || c.blocked) out.push("The accepting carrier is on hold.")
    else { const off = (x as any).offered?.[l.id + "-" + c.id]
      if (requiresRamps(l) && c.ramps !== "Confirmed") out.push("Ramps are required and not confirmed for the accepting carrier.")
      else if (requiresRamps(l) && (!off || off.ramps !== "Confirmed")) out.push("The fleet claims ramps, but the truck offered for this load has not been confirmed with ramps."); if (l.border && !c.cross) out.push("This is a cross-border load and the carrier is not cleared for it.") } }
  if (l.border) { const b = (x as any).border?.[l.id]; if (!b || !b.scac || !b.pars || !b.poe) out.push("Border plan incomplete: SCAC, PARS and port of entry are needed."); else if (b.rev !== rev) out.push("The border plan was for an earlier plan revision.") }
  return out
}

export function planCmd(x: Ext, cmd: any, ctx: Ctx, d: Desk): string {
  const l = d.loads.find(l => l.id === cmd.id && active(l)); if (!l) throw Error("Select an active request.")
  noteRevision(x, l, ctx, "Initial plan")
  const rev = revOf(x, l.id)
  switch (cmd.type) {
    case "plan.release": {
      if (l.code !== "1/3") throw Error("Lyon has not marked this request 1/3.")
      x.releases[l.id] = { by: ctx.actor, t: ctx.t, rev }; l.events.unshift({ time: ctx.t, text: "1/3 release recorded · plan revision " + rev }); return "Release recorded for revision " + rev
    }
    case "plan.award": {
      if (l.stage !== "Quote sent") throw Error("Send a quote before recording an award.")
      x.awards[l.id] = { t: ctx.t, rev }; l.events.unshift({ time: ctx.t, text: "Lyon award recorded · revision " + rev }); return "Award recorded"
    }
    case "plan.accept": {
      const o = l.offers[(cmd.offer ?? (l.quote?.offer || 0)) - 1]; if (!o) throw Error("Choose the offer the carrier accepted.")
      const c = d.carriers.find(c => c.id === o.carrier)!; x.accepts[l.id] = { t: ctx.t, rev, carrier: c.id }
      l.events.unshift({ time: ctx.t, text: c.name + " accepted the load · revision " + rev }); return c.name + " acceptance recorded"
    }
    case "plan.border": {
      const f = (k: string) => String(cmd[k] || "").trim().slice(0, 40)
      if (!l.border) throw Error("This load does not cross the border.")
      if (!f("scac") || !f("pars") || !f("poe")) throw Error("Enter SCAC, PARS and the port of entry.")
      ;(x as any).border ||= {}; (x as any).border[l.id] = { scac: f("scac"), pars: f("pars"), poe: f("poe"), rev, by: ctx.actor }
      l.events.unshift({ time: ctx.t, text: "Border plan recorded · " + f("poe") }); return "Border plan recorded"
    }
    case "plan.bulkMove": {
      const moved: string[] = [], blocked: string[] = []
      for (const id of cmd.ids as number[]) { const k = d.loads.find(z => z.id === id); if (!k) continue
        const why = cmd.to === "Booked" ? guard(d, k, ctx.t) : []
        if (why.length) blocked.push(ref(id) + ": " + why[0]); else { k.stage = cmd.to; k.events.unshift({ time: ctx.t, text: "Stage · " + cmd.to + " (bulk)" }); moved.push(ref(id)) } }
      return moved.length + " moved" + (blocked.length ? " · " + blocked.length + " blocked (" + blocked.join("; ") + ")" : "")
    }
    case "plan.legs": {
      const legs = (cmd.legs || []) as { from: string; to: string; units: number[]; note?: string }[]
      if (!legs.length || legs.length > 4) throw Error("Use one to four legs.")
      for (let i = 0; i < legs.length; i++) {
        if (!legs[i].from?.trim() || !legs[i].to?.trim()) throw Error("Every leg needs a start and an end.")
        if (i && legs[i].from.trim().toLowerCase() !== legs[i - 1].to.trim().toLowerCase()) throw Error("Leg " + (i + 1) + " must start where leg " + i + " ends (the handoff point).")
      }
      if (legs[0].from.trim().toLowerCase() !== l.stops[0].city.toLowerCase() || legs.at(-1)!.to.trim().toLowerCase() !== l.stops.at(-1)!.city.toLowerCase()) throw Error("The legs must run from the pickup to the final delivery.")
      const all = new Set(legs.flatMap(g => g.units)); if (l.units.some((_, i) => !all.has(i))) throw Error("Every unit needs a leg.")
      ;(x.legs ||= {})[l.id] = legs.map(g => ({ from: g.from.trim(), to: g.to.trim(), units: [...g.units], note: String(g.note || "").slice(0, 120) }))
      const n = Object.keys(x.releases).includes(String(l.id)) || x.awards[l.id] || x.accepts[l.id] ? 1 : 0
      x.revisions.push({ request: l.id, rev: revOf(x, l.id) + 1, t: ctx.t, by: ctx.actor, summary: "Handoff legs: " + legs.map(g => g.from + " → " + g.to).join(", "), hash: planHash(l) + "legs" + JSON.stringify(legs), snap: snapOf(l, x) })
      retireApprovals(x, l.id); l.offers = n ? l.offers : l.offers
      l.events.unshift({ time: ctx.t, text: "Handoff legs saved (" + legs.length + ") · revision " + revOf(x, l.id) + (n ? " · release, award and acceptance retired" : "") }); return legs.length + " leg(s) saved"
    }
    case "plan.revision": return "Revision " + rev
  }
  throw Error("Unknown plan command.")
}
