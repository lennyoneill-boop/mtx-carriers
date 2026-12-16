// Named review scenarios. Each one rebuilds the synthetic desk and plays a few commands so a reviewer lands mid-story.
import { run, fresh } from "./engine.ts"
import type { Desk } from "./desk.ts"
import type { Ctx } from "./ops.ts"

export type Scenario = { name: string; blurb: string; request?: number; start: (d: Desk, c: Ctx) => Desk }
const go = (d: Desk, c: Ctx, cmd: any, dt = 0) => run(d, cmd, { ...c, t: c.t + dt })
const MAIL = (id: string) => ({ type: "mail.inbound", messageId: id, from: "andrew@lyon-sample.invalid", subject: "Quote request 1/3 · Genie S-65", body: "Please quote one Genie S-65 from Cleveland, OH to Calgary, AB. 1/3, ready to go." })

export const scenarios: Scenario[] = [
  { name: "Fresh sample desk", blurb: "The standard synthetic desk. Nothing has happened yet.", start: (d) => d },
  { name: "Quote in minutes", blurb: "Andrew's email arrives twice; one draft appears. Assign it, price it, quote it.", start: (d, c) => { d = go(d, c, MAIL("<qm-1@lyon-sample.invalid>")); d = go(d, c, MAIL("<qm-1@lyon-sample.invalid>"), 5000); return d } },
  { name: "R1048 missing length", blurb: "New Holland load with an unresolved length. Fit stays unknown; nothing is invented.", request: 1048, start: (d) => d },
  { name: "100-contact campaign", blurb: "120 synthetic contacts. Open the dialler in two tabs, one operator each, and race.", start: (d) => d },
  { name: "Private threads and a bounce", blurb: "Four carriers get separate private messages on R1049. One bounces.", request: 1049, start: (d, c) => { d = go(d, c, { type: "mail.send", request: 1049, carriers: [1, 2, 4, 5] }); const m = d.ext!.mail.outbox.find(m => m.carrier === 2)!; return go(d, c, { type: "mail.inject", id: m.id, action: "Bounced" }, 2000) } },
  { name: "Booking guard", blurb: "R1049 is quoted and released, but not awarded, accepted or border-planned. Try to book it.", request: 1049, start: (d, c) => { d = go(d, c, { type: "quote", id: 1049, quote: { offer: 1, buy: 3200, fees: 40, method: "Margin %", target: 10, basis: "Scenario" } }); return go(d, c, { type: "plan.release", id: 1049 }, 1000) } },
  { name: "Proof and a missed call", blurb: "A booked load with photos waiting and a site call overdue.", request: 1044, start: (d) => d },
  { name: "Operational review", blurb: "A mixed day: a few calls logged, an inbound email, an unacknowledged assignment.", start: (d, c) => { d = go(d, c, MAIL("<or-1@lyon-sample.invalid>")); const id = d.loads[0].id; return go(d, c, { type: "assign", id, owner: 2 }, 1000) } },
]
export function startScenario(name: string, c: Ctx): Desk {
  const s = scenarios.find(s => s.name === name); if (!s) throw Error("Unknown scenario.")
  let d = fresh(c.t); d = s.start(d, c); d.ext!.scenario = name; return d
}
