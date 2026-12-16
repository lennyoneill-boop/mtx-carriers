// Carrier matching with reasons. Evidence tiers follow the MTX ladder; nothing is claimed without evidence.
import { requiresRamps } from "./desk.ts"
import type { Carrier, Desk, Load } from "./desk.ts"
const DAY = 86400000
export const TIER: Record<number, string> = { 1: "Confirmed on a completed move", 2: "Dispatcher-confirmed", 3: "Published spec", 4: "Ramps unknown", 5: "Lead only" }
export const tierOf = (c: Carrier, now: number) => !c.verified ? (c.ramps === "Confirmed" ? 3 : 5) : c.verified.source === "Rate confirmation" ? 1 : 2
export const expired = (c: Carrier, now: number) => !!c.verified && c.verified.expires < now
export const st = (city: string) => (city.split(",").pop() || "").trim().toUpperCase()
export type Match = { c: Carrier; score: number; reasons: string[]; cautions: string[]; excluded?: string }
export function matchCarriers(d: Desk, l: Load, now: number): Match[] {
  const from = st(l.stops[0].city), to = st(l.stops.at(-1)!.city), dest = l.stops.at(-1)!.city.toLowerCase()
  const ramps = requiresRamps(l)
  return d.carriers.map(c => {
    const m: Match = { c, score: 0, reasons: [], cautions: [] }
    if (c.blocked) { m.excluded = "Do not contact"; return m }
    if (ramps && c.ramps === "No ramps") { m.excluded = "Confirmed without ramps"; return m }
    if (ramps && (c.negative || []).some(n => /ramp/i.test(n))) { m.excluded = "Negative evidence on ramps: " + (c.negative || []).find(n => /ramp/i.test(n)); return m }
    if (l.border && !c.cross) { m.excluded = "Not cleared for cross-border loads"; return m }
    const [a, b] = c.lane.toUpperCase().split(/→|->/).map(x => x.trim())
    if (a === from && b === to) { m.score += 5; m.reasons.push("Runs " + from + " → " + to + " (" + (c.frequency || "lane on file") + ")") }
    else if (a === from) { m.score += 2; m.reasons.push("Departs from " + from) }
    else if (b === to) { m.score += 2; m.reasons.push("Delivers into " + to) }
    if (c.through) { const th = c.through.toLowerCase(); if (th === dest || dest.startsWith(th.split(",")[0])) { m.score += 4; m.reasons.push("Runs all the way through to " + l.stops.at(-1)!.city) } else if (st(c.through) === to) { m.score += 1; m.reasons.push("Through " + c.through + ", not the delivery city") } }
    const sd = (c.trailers || []).find(t => t.type === "Step deck" && t.ramps === "Confirmed")
    if (c.ramps === "Confirmed" && sd) { const x = expired(c, now); m.score += x ? 1 : 4; m.reasons.push((x ? "Step deck with ramps (confirmation expired)" : "Verified step deck with ramps") + " · tier " + tierOf(c, now)); if (x) m.cautions.push("Ramp evidence expired " + Math.round((now - c.verified!.expires) / DAY) + " days ago. Reconfirm before quoting.") }
    else if (c.ramps === "Confirmed") { m.score += 2; m.reasons.push("Ramps confirmed, trailer type not recorded") }
    else if (ramps) m.cautions.push("Ramps not confirmed. Ask before quoting.")
    if (c.partial === "Yes") { m.score += 1; m.reasons.push("Takes partials") }
    if (c.partial === "No") m.cautions.push("Does not take partials")
    if ((c.negative || []).length) m.cautions.push((c.negative || []).join("; "))
    if (!m.reasons.length) m.reasons.push("No lane or equipment evidence on file")
    return m
  }).sort((x, y) => Number(!!x.excluded) - Number(!!y.excluded) || y.score - x.score)
}
export function enrich(cs: Carrier[], t: number) {
  const names = ["Pat Ellis", "Robin Cole", "Chris Dunn", "Alex Moss", "Sam Roy", "Lee Ward", "Jo Hale", "Kim Park", "Dana Cruz", "Ray Shaw", "Ash Webb", "Bo Lane"]
  cs.forEach((c, i) => {
    c.dispatcher = names[i]; c.tz = ["ET", "CT", "MT", "PT", "ET", "CT", "MT", "AT", "PT", "ET", "CT", "MT"][i]
    const dest = c.lane.split("→")[1]?.trim()
    c.through = dest ? ({ SK: "Saskatoon, SK", AB: "Calgary, AB", NM: "Carlsbad, NM", QC: "Montreal, QC", ON: "Toronto, ON", MB: "Winnipeg, MB" } as any)[dest] : undefined
    c.frequency = ["weekly", "twice a week", "monthly", "weekly", "ad hoc"][i % 5]
    c.trailers = c.ramps === "No ramps" ? [{ type: "Flatbed", ramps: "No ramps", ramp: "none", units: 3 }] : [{ type: "Step deck", ramps: c.ramps === "Confirmed" ? "Confirmed" : "Unknown", ramp: c.ramps === "Confirmed" ? "Ramps carried" : "Unknown", units: 2 + (i % 3) }, ...(i % 4 === 0 ? [{ type: "RGN", ramps: "Unknown", ramp: "Unknown", units: 1 }] : [])]
    if (c.ramps === "Confirmed") c.verified = { by: i % 2 ? "John Moran" : "Leonard", at: t - (i === 4 ? 120 : 10) * DAY, source: i % 3 === 0 ? "Rate confirmation" : "Phone call", expires: t - (i === 4 ? 120 : 10) * DAY + 90 * DAY }
    if (i === 9) c.negative = ["Ramps not on this lane (dispatcher, last month)"]
  })
}
