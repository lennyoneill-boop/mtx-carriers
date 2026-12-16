import type { Carrier, Desk } from "./desk.ts"

export type TimelineItem = { t: number; kind: string; text: string; request?: number }
export function carrierTimeline(c: Carrier, d: Desk): TimelineItem[] {
  const x = d.ext!, out: TimelineItem[] = []
  for (const h of c.history) out.push({ t: h.time, kind: "Call note", text: h.outcome + (h.note ? " · " + h.note : ""), request: h.request })
  for (const l of d.loads) {
    for (const o of l.offers) if (o.carrier === c.id) out.push({ t: o.time, kind: "Offer", text: "CAD " + Math.round(o.buy * (o.currency === "USD" ? o.fx : 1)).toLocaleString("en-CA") + (o.currency === "USD" ? " (from USD " + o.buy + ")" : "") + " · " + o.timing + (o.verified ? " · verified" : " · not verified"), request: l.id })
    for (const q of (x.quotes?.[l.id] || [])) if (q.carrier === c.id) out.push({ t: q.t, kind: "Quote basis", text: "Quote v" + q.n + " built on this carrier's CAD " + q.buy.toLocaleString("en-CA") + " · " + q.state, request: l.id })
    const aw = x.awards?.[l.id], ac = x.accepts?.[l.id]
    if (ac && (ac as any).carrier === c.id) out.push({ t: (ac as any).t, kind: "Acceptance", text: "Accepted the load in writing", request: l.id })
    if (aw && (aw as any).carrier === c.id) out.push({ t: (aw as any).t, kind: "Award", text: "Named as the carrier on the award", request: l.id })
  }
  for (const m of x.mail.outbox) if (m.carrier === c.id) out.push({ t: m.t, kind: "Message", text: m.subject + " · " + m.state + (m.reply ? " · replied" : ""), request: m.request })
  const ids = new Set(x.dial.contacts.filter(k => k.carrierId === c.id).map(k => k.id))
  for (const r of x.dial.calls) if (ids.has(r.contact)) out.push({ t: r.t, kind: "Dialler call", text: r.outcome + (r.fields.length ? " · changed " + r.fields.join(", ") : ""), request: r.request })
  if (c.verified) out.push({ t: c.verified.at, kind: "Evidence", text: "Ramps evidence recorded · " + c.verified.source + " · by " + c.verified.by })
  return out.sort((a, b) => b.t - a.t)
}
