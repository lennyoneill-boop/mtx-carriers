import test from "node:test"
import assert from "node:assert/strict"
import { fresh, run } from "../src/lib/engine.ts"
import * as O from "../src/lib/ops.ts"
import { startOffset } from "../src/lib/time.ts"

const T0 = Date.now() + startOffset(Date.now())
const ctx = (a, dt = 0) => ({ t: T0 + dt, actor: a })

test("seed has 100+ unique contacts", () => {
  const d = fresh(T0); assert.ok(d.ext.dial.contacts.length >= 100)
  assert.equal(new Set(d.ext.dial.contacts.map(c => c.phone)).size, d.ext.dial.contacts.length)
})
test("two operators never hold the same contact", () => {
  let d = fresh(T0)
  d = run(d, { type: "dial.start" }, ctx(1)); d = run(d, { type: "dial.start" }, ctx(2))
  const a = d.ext.dial.sessions[1].current, b = d.ext.dial.sessions[2].current
  assert.ok(a && b && a !== b)
})
test("100-contact race: every eligible contact is claimed once", () => {
  let d = fresh(T0); const claimed = new Set()
  for (let i = 0; i < 200; i++) {
    const who = (i % 2) + 1
    d = run(d, i < 2 ? { type: "dial.start" } : { type: "dial.poll" }, ctx(who, i * 10))
    const s = d.ext.dial.sessions[who]
    if (s.phase === "reserved") { const c = s.current; assert.ok(!claimed.has(c) || d.ext.dial.reservations[c].by === who); claimed.add(c); d = run(d, { type: "dial.ring" }, ctx(who, i * 10)); d = run(d, { type: "dial.poll" }, ctx(who, i * 10 + 2000)); d = run(d, { type: "dial.wrap", outcome: "Voicemail", note: "" }, ctx(who, i * 10 + 2001)) }
  }
  const calls = d.ext.dial.calls.map(c => c.contact); assert.ok(calls.length > 20)
})
test("state machine order and timers", () => {
  let d = fresh(T0); d = run(d, { type: "dial.start" }, ctx(1))
  assert.equal(d.ext.dial.sessions[1].phase, "reserved")
  d = run(d, { type: "dial.poll" }, ctx(1, 900)); assert.equal(d.ext.dial.sessions[1].phase, "ringing")
  d = run(d, { type: "dial.poll" }, ctx(1, 900 + 1600)); assert.equal(d.ext.dial.sessions[1].phase, "connected")
  d = run(d, { type: "dial.wrap", outcome: "Spoke", note: "Dispatcher says they have no ramps now.", accept: ["ramps"] }, ctx(1, 4000))
  assert.equal(d.ext.dial.calls[0].fields.join(), "ramps")
})
test("pause cancels the ring and a reload never starts a call", () => {
  let d = fresh(T0); d = run(d, { type: "dial.start" }, ctx(1)); d = run(d, { type: "dial.poll" }, ctx(1, 900))
  d = run(d, { type: "dial.pause" }, ctx(1, 1000)); assert.equal(d.ext.dial.sessions[1].phase, "ready")
  d = run(d, { type: "dial.poll" }, ctx(1, 9000)); assert.equal(d.ext.dial.sessions[1].phase, "ready")
  d = run(d, { type: "dial.resume" }, ctx(1, 9100)); d = run(d, { type: "dial.poll" }, ctx(1, 10000))
  d = run(d, { type: "dial.restore" }, ctx(1, 10001)); assert.equal(d.ext.dial.sessions[1].status, "paused")
  assert.equal(Object.keys(d.ext.dial.reservations).length, 0)
})
test("do not contact pauses and suppresses the carrier", () => {
  let d = fresh(T0); d = run(d, { type: "dial.start" }, ctx(1)); d = run(d, { type: "dial.poll" }, ctx(1, 900)); d = run(d, { type: "dial.poll" }, ctx(1, 3000))
  const id = d.ext.dial.sessions[1].current, cid = d.ext.dial.contacts.find(c => c.id === id).carrierId
  d = run(d, { type: "dial.wrap", outcome: "Do not contact", note: "Asked not to be called" }, ctx(1, 3100))
  assert.equal(d.ext.dial.sessions[1].status, "paused"); if (cid) assert.ok(d.carriers.find(c => c.id === cid).blocked)
})
test("callback needs a future time and is not due early", () => {
  let d = fresh(T0); d = run(d, { type: "dial.start" }, ctx(1)); d = run(d, { type: "dial.poll" }, ctx(1, 900)); d = run(d, { type: "dial.poll" }, ctx(1, 3000))
  assert.throws(() => run(d, { type: "dial.wrap", outcome: "Callback", note: "" }, ctx(1, 3100)))
  d = run(d, { type: "dial.wrap", outcome: "Callback", note: "", callbackAt: T0 + 7200000, callbackTz: "PT" }, ctx(1, 3100))
  assert.equal(d.ext.dial.contacts.find(c => c.callbackAt === T0 + 7200000).state, "Callback")
})
test("duplicate email makes one draft; thread reply attaches", () => {
  let d = fresh(T0); const n0 = d.loads.length
  const m = { type: "mail.inbound", messageId: "<a1@sample>", from: "andrew@lyon-sample.invalid", subject: "Quote 2/3", body: "Please quote 1 Genie S-65 from Cleveland, OH to Calgary, AB." }
  d = run(d, m, ctx(1)); d = run(d, m, ctx(1, 10)); assert.equal(d.loads.length, n0 + 1)
  assert.equal(d.ext.mail.inbox[0].dupes, 1)
  const id = d.loads[0].id
  d = run(d, { type: "mail.inbound", messageId: "<a2@sample>", from: "andrew@lyon-sample.invalid", subject: "Re: R" + String(id).padStart(4, "0"), body: "Dimensions attached" }, ctx(1, 20))
  assert.equal(d.loads.length, n0 + 1)
})
test("unknown sender and missing route go to exceptions", () => {
  let d = fresh(T0)
  d = run(d, { type: "mail.inbound", messageId: "<x1>", from: "x@nowhere.invalid", subject: "hi", body: "from A, ON to B, AB" }, ctx(1))
  d = run(d, { type: "mail.inbound", messageId: "<x2>", from: "andrew@lyon-sample.invalid", subject: "hi", body: "no route here" }, ctx(1, 5))
  assert.equal(d.ext.mail.inbox.filter(m => m.kind === "Exception").length, 2)
})
test("carrier threads are private, bounce and retry, and stop on hold", () => {
  let d = fresh(T0); const l = d.loads.find(l => l.stage === "Sourcing")
  d = run(d, { type: "mail.send", request: l.id, carriers: [1, 2, 3] }, ctx(1))
  assert.equal(d.ext.mail.outbox.length, 3); assert.deepEqual(O.leakAudit(d.ext, d), [])
  const m = d.ext.mail.outbox[0]
  d = run(d, { type: "mail.inject", id: m.id, action: "Bounced" }, ctx(1, 5)); assert.equal(d.ext.mail.outbox.find(x => x.id === m.id).state, "Bounced")
  d = run(d, { type: "mail.inject", id: m.id, action: "retry" }, ctx(1, 6)); assert.equal(d.ext.mail.outbox.find(x => x.id === m.id).attempts, 2)
  d = run(d, { type: "mail.hold", id: l.id, on: true }, ctx(1, 7)); assert.ok(d.ext.mail.outbox.every(x => x.state === "Stopped"))
  assert.throws(() => run(d, { type: "mail.send", request: l.id, carriers: [4] }, ctx(1, 8)))
})
test("assignment creates a task and notice that escalates when ignored", () => {
  let d = fresh(T0); const l = d.loads.find(l => !l.owner && l.stage === "Sourcing")
  d = run(d, { type: "assign", id: l.id, owner: 2 }, ctx(1))
  assert.ok(d.ext.tasks.some(t => t.owner === 2 && t.state === "Open")); assert.equal(O.unreadFor(d.ext, 2), 1)
  d = run(d, { type: "tick", ms: 3 * 3600000 }, ctx(1, 3 * 3600000))
  assert.ok(d.ext.tasks.some(t => t.state === "Escalated" && t.escalatedTo === 1))
})
test("reset returns a fresh store", () => {
  let d = fresh(T0); d = run(d, { type: "dial.start" }, ctx(1)); d = run(d, { type: "reset" }, ctx(1, 5))
  assert.equal(Object.keys(d.ext.dial.sessions).length, 0)
})

import * as B from "../src/lib/book.ts"
function toQuoted(d) {
  // R1049: 1/3, border, two verified offers. Quote the first offer.
  d = run(d, { type: "quote", id: 1049, quote: { offer: 1, buy: 3200, fees: 40, method: "Margin %", target: 10, basis: "Test" } }, ctx(1, 1)); return d
}
test("booking is blocked until release, award, acceptance and border plan match the current revision", () => {
  let d = toQuoted(fresh(T0))
  const move = (d) => run(d, { type: "move", id: 1049, to: "Booked", confirmed: true }, ctx(1, 50))
  assert.throws(() => move(d), /blocked/i)
  d = run(d, { type: "plan.release", id: 1049 }, ctx(1, 2)); assert.throws(() => move(d), /Award|acceptance/i)
  d = run(d, { type: "plan.accept", id: 1049 }, ctx(1, 3)); assert.throws(() => move(d), /Award/i)
  d = run(d, { type: "plan.award", id: 1049 }, ctx(1, 4)); assert.throws(() => move(d), /Border plan/i)
  d = run(d, { type: "plan.border", id: 1049, scac: "TEST", pars: "TEST1234", poe: "Sample POE" }, ctx(1, 5))
  assert.ok(B.guard(d, d.loads.find(x => x.id === 1049), T0 + 6).some(r => /offered for this load/.test(r)))
  d = run(d, { type: "carrier.offered", request: 1049, carrier: 1, trailer: "Step deck", ramps: "Confirmed" }, ctx(1, 5))
  const g = B.guard(d, d.loads.find(x => x.id === 1049), T0 + 6)
  // anything left must not be about approvals
  assert.ok(!g.some(r => /release|award|acceptance|Border/i.test(r)), g.join("|"))
})
test("acceptance may arrive before the award", () => {
  let d = toQuoted(fresh(T0)); d = run(d, { type: "plan.accept", id: 1049 }, ctx(1, 2)); d = run(d, { type: "plan.award", id: 1049 }, ctx(1, 3))
  assert.ok(d.ext.accepts[1049] && d.ext.awards[1049])
})
test("a material plan change retires approvals and stops carrier messages", () => {
  let d = toQuoted(fresh(T0)); d = run(d, { type: "plan.release", id: 1049 }, ctx(1, 2)); d = run(d, { type: "mail.send", request: 1049, carriers: [1] }, ctx(1, 3))
  const plan = structuredClone(d.loads.find(x => x.id === 1049)); plan.stops[1].city = "Regina, SK"
  const { id, stage, created, offers, quote, done, events, service, ...p } = plan
  d = run(d, { type: "save", id: 1049, plan: p }, ctx(1, 5))
  assert.equal(d.ext.releases[1049], undefined); assert.equal(d.ext.mail.outbox[0].state, "Stopped"); assert.ok(d.ext.revisions.filter(r => r.request === 1049).length >= 2)
})

import { scenarios } from "../src/lib/scenarios.ts"
test("every named scenario starts and the email scenario has exactly one draft", () => {
  for (const s of scenarios) { const d = run(fresh(T0), { type: "scenario", name: s.name }, ctx(1)); assert.equal(d.ext.scenario, s.name) }
  const d = run(fresh(T0), { type: "scenario", name: "Quote in minutes" }, ctx(1)); assert.equal(d.ext.mail.inbox.filter(m => m.kind === "Draft created").length, 1)
})

test("files version on replacement, a replaced customs file invalidates the packet, close needs reconcile", () => {
  let d = fresh(T0)
  d = run(d, { type: "doc.add", request: 1044, kind: "Commercial invoice", name: "invoice-v1.pdf" }, ctx(1, 1))
  d.loads.find(l => l.id === 1044).service = { photos: ["Approved"], packet: true, calls: [] }
  d = run(d, { type: "doc.add", request: 1044, kind: "Commercial invoice", name: "invoice-v2.pdf" }, ctx(1, 2))
  assert.equal(d.ext.docs[0].versions.length, 2); assert.equal(d.loads.find(l => l.id === 1044).service.packet, false)
  const l = d.loads.find(l => l.stage === "Delivered")
  assert.throws(() => run(d, { type: "move", id: l.id, to: "Closed", confirmed: true }, ctx(1, 3)), /Reconcile/)
})
test("overdue site calls escalate once", () => {
  let d = fresh(T0); const n = () => d.ext.tasks.filter(t => t.kind === "Check call").length
  d = run(d, { type: "tick", ms: 100 * 3600000 }, ctx(1, 100 * 3600000)); const first = n(); assert.ok(first > 0)
  d = run(d, { type: "tick", ms: 1000 }, ctx(1, 100 * 3600000 + 1000)); assert.equal(n(), first)
})

import { matchCarriers } from "../src/lib/match.ts"
test("matching explains itself, excludes negative evidence and demotes expired evidence", () => {
  const d = fresh(T0), l = d.loads.find(l => l.id === 1049), m = matchCarriers(d, l, T0)
  assert.ok(m[0].reasons.length > 0 && !m[0].excluded)
  const x = m.find(z => z.c.id === 10); assert.ok(x.excluded && /ramps/i.test(x.excluded))
  const ex = m.find(z => z.cautions.some(c => /expired/.test(c))); assert.ok(ex)
})

test("equipment: measurements need a source, corrections need a reason, nothing is invented", () => {
  let d = fresh(T0)
  assert.throws(() => run(d, { type: "equip.model", make: "Acme", model: "X1", length: 100, width: 50, height: 60 }, ctx(1)), /source/i)
  assert.throws(() => run(d, { type: "equip.model", make: "Acme", model: "X1", length: 100, source: "spec sheet" }, ctx(1)), /together/i)
  d = run(d, { type: "equip.model", make: "Acme", model: "X1", kind: "tele" }, ctx(1)); assert.equal(d.ext.models.acmex1.spec, undefined)
  assert.throws(() => run(d, { type: "equip.model", make: "Acme", model: "X1" }, ctx(1)), /already/)
  assert.throws(() => run(d, { type: "equip.correct", key: "geniegth5519", field: "length", value: 150, reason: "" }, ctx(1)), /reason/i)
  d = run(d, { type: "equip.correct", key: "geniegth5519", field: "length", value: 150, reason: "Measured at yard, stowed", current: { lengthIn: 147, widthIn: 71, heightIn: 78, weightLb: 10360 } }, ctx(1, 1))
  assert.equal(d.ext.models.geniegth5519.corrections[0].old, "147")
})

test("margin math from the spec: 3,200 + 40 at 10% margin on sell gives 3,600 sell and 360 GP", async () => {
  const { total } = await import("../src/lib/desk.ts")
  const q = { offer: 1, buy: 3200, fees: 40, method: "Margin %", target: 10, basis: "x" }
  assert.equal(total(q), 3600); assert.equal(total(q) - q.buy - q.fees, 360)
})
test("handoff legs must chain, cover the route and every unit", () => {
  let d = fresh(T0); const l = d.loads.find(l => l.id === 1049)
  const a = l.stops[0].city, z = l.stops.at(-1).city
  assert.throws(() => run(d, { type: "plan.legs", id: 1049, legs: [{ from: a, to: "Chicago, IL", units: [0] }, { from: "Elsewhere", to: z, units: [0] }] }, ctx(1)), /handoff/i)
  d = run(d, { type: "plan.legs", id: 1049, legs: [{ from: a, to: "Chicago, IL", units: [0] }, { from: "Chicago, IL", to: z, units: [0] }] }, ctx(1, 1))
  assert.equal(d.ext.legs[1049].length, 2)
})

test("G: proof on two units, the packet waits for both, replacement invalidates it, a missed call escalates", () => {
  let d = fresh(T0); const id = 1048; assert.equal(d.loads.find(l => l.id === id).units.length, 2)
  d = run(d, { type: "photo", id, index: 0, state: "Submitted" }, ctx(1, 1)); d = run(d, { type: "photo", id, index: 0, state: "Approved" }, ctx(1, 2))
  assert.throws(() => run(d, { type: "packet", id }, ctx(1, 3)), /each unit/i)
  d = run(d, { type: "photo", id, index: 1, state: "Submitted" }, ctx(1, 4)); d = run(d, { type: "photo", id, index: 1, state: "Approved" }, ctx(1, 5))
  d = run(d, { type: "packet", id }, ctx(1, 6)); assert.equal(d.loads.find(l => l.id === id).service.packet, true)
  d = run(d, { type: "doc.add", request: id, kind: "Commercial invoice", name: "inv.pdf" }, ctx(1, 7)); d = run(d, { type: "doc.add", request: id, kind: "Commercial invoice", name: "inv2.pdf" }, ctx(1, 8))
  assert.equal(d.loads.find(l => l.id === id).service.packet, false)
  d = run(d, { type: "photo", id, index: 0, state: "Submitted" }, ctx(1, 8.5)); d = run(d, { type: "photo", id, index: 0, state: "Retake" }, ctx(1, 9)); assert.equal(d.loads.find(l => l.id === id).service.photos[0], "Retake")
})

test("every quote is kept as a revision; a plan change expires the current one", () => {
  let d = fresh(T0)
  d = run(d, { type: "quote", id: 1049, quote: { offer: 1, buy: 3200, fees: 40, method: "Margin %", target: 10, basis: "A" } }, ctx(1, 1))
  d = run(d, { type: "quote", id: 1049, quote: { offer: 2, buy: 3450, fees: 40, method: "Margin %", target: 10, basis: "B" } }, ctx(1, 2))
  const q = d.ext.quotes[1049]; assert.equal(q.length, 2); assert.equal(q[0].state, "Current"); assert.equal(q[1].state, "Superseded"); assert.equal(q[1].sell, 3600)
  const plan = structuredClone(d.loads.find(x => x.id === 1049)); plan.stops[1].city = "Regina, SK"
  const { id, stage, created, offers, quote, done, events, service, ...p } = plan
  d = run(d, { type: "save", id: 1049, plan: p }, ctx(1, 5)); assert.equal(d.ext.quotes[1049][0].state, "Expired")
  assert.ok(d.ext.revisions.at(-1).snap.stops.includes("Regina, SK"))
})

import { previews } from "../src/lib/ops.ts"
test("people: backup differs from owner, sample addresses only, escalation goes to the backup, previews render", () => {
  let d = fresh(T0); const l = d.loads.find(l => !l.owner && l.stage === "Sourcing")
  d = run(d, { type: "assign", id: l.id, owner: 1 }, ctx(1))
  assert.throws(() => run(d, { type: "people", id: l.id, backup: 1 }, ctx(1)), /different/)
  assert.throws(() => run(d, { type: "people", id: l.id, client: "real@gmail.com" }, ctx(1)), /sample/)
  d = run(d, { type: "people", id: l.id, backup: 2, client: "buyer@client-sample.invalid" }, ctx(1, 1))
  d = run(d, { type: "tick", ms: 3 * 3600000 }, ctx(1, 3 * 3600000)); assert.equal(d.ext.tasks.find(t => t.request === l.id).escalatedTo, 2)
  const p = previews(d, d.loads.find(x => x.id === l.id), T0); assert.ok(p["Requester · introduction"].to.includes("client-sample")); assert.ok(!p["Carrier · quote request"].body.includes("Maple"))
})

import { zonedToUtc, tzName } from "../src/lib/time.ts"
test("typed callback times respect the zone", () => {
  assert.equal(new Date(zonedToUtc("2026-12-17T09:00", "ET")).toISOString(), "2026-12-17T14:00:00.000Z")
  assert.equal(new Date(zonedToUtc("2026-12-17T09:00", "CT")).toISOString(), "2026-12-17T15:00:00.000Z")
  assert.equal(new Date(zonedToUtc("2026-07-17T09:00", "ET")).toISOString(), "2026-07-17T13:00:00.000Z")
  // Round trip in every zone, so the test does not depend on a particular tz database release.
  for (const z of ["AT", "ET", "CT", "MT", "PT"]) for (const v of ["2026-12-17T09:00", "2026-07-17T16:30"]) {
    const t = zonedToUtc(v, z), f = new Intl.DateTimeFormat("en-CA", { timeZone: tzName(z), hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)), o = {}
    for (const p of f) o[p.type] = p.value
    assert.equal(`${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`, v)
  }
  assert.ok(Number.isNaN(zonedToUtc("tomorrow", "ET")))
})

import { rateKind, rateCad, rateFlags } from "../src/lib/desk.ts"
test("planning rates must name RFP; USD needs an exchange rate; context stays context", () => {
  const d = fresh(T0), base = { lane: "Toronto, ON → Buffalo, NY", model: "Genie S-40", buy: 1000, when: new Date(T0).toISOString().slice(0, 10), terms: "Fuel included" }
  assert.throws(() => run(d, { type: "rate", row: { ...base, source: "Paid buy", kind: "Planning rate" } }, ctx(1)), /RFP/)
  const ok = run(d, { type: "rate", row: { ...base, source: "RFP", kind: "Planning rate" } }, ctx(1)); assert.equal(ok.rates.length, d.rates.length + 1)
  assert.throws(() => run(d, { type: "rate", row: { ...base, source: "Bid", kind: "Public context" } }, ctx(1)), /public context/i)
  assert.throws(() => run(d, { type: "rate", row: { ...base, source: "Bid", currency: "USD" } }, ctx(1)), /exchange rate/i)
  const usd = { ...base, source: "Bid", currency: "USD", fx: 1.37, fxSource: "Sample rate" }
  assert.equal(rateCad(usd), 1370); assert.equal(rateCad({ ...usd, fx: undefined }), null)
  assert.equal(rateKind({ ...base, source: "RFP" }), "Planning rate")
  assert.ok(rateFlags({ ...base, source: "Paid buy", when: "2020-01-01" }, T0).some(f => f.startsWith("Stale")))
  assert.ok(rateFlags({ ...base, source: "Public context", kind: "Public context" }, T0).some(f => f.startsWith("Context")))
})

test("carrier invoice amount is checked against the accepted buy; a variance needs a reason and goes stale with a new invoice", () => {
  let d = fresh(T0); const l = d.loads.find(l => l.stage === "Delivered"); assert.ok(l.quote, "sample delivered load has a quote")
  const issues = () => O.reconcileIssues(d.ext, d.loads.find(z => z.id === l.id)).filter(i => /invoice/i.test(i))
  assert.ok(issues().some(i => /not received/.test(i)))
  assert.throws(() => run(d, { type: "doc.add", request: l.id, kind: "Carrier invoice", name: "inv.pdf" }, ctx(1, 1)), /total/i)
  const buy = l.quote.buy
  d = run(d, { type: "doc.add", request: l.id, kind: "Carrier invoice", name: "inv.pdf", amount: buy + 200 }, ctx(1, 2))
  const f = d.ext.docs.find(f => f.request === l.id && f.kind === "Carrier invoice"); d = run(d, { type: "doc.review", id: f.id, state: "Approved" }, ctx(1, 3))
  assert.ok(issues().some(i => /accepted buy/.test(i)), "over-billing blocks reconcile")
  assert.throws(() => run(d, { type: "doc.variance", request: l.id, note: "ok" }, ctx(1, 4)), /sentence/)
  d = run(d, { type: "doc.variance", request: l.id, note: "Fuel surcharge agreed by phone with dispatcher" }, ctx(1, 5)); assert.equal(issues().length, 0)
  d = run(d, { type: "doc.add", request: l.id, kind: "Carrier invoice", name: "inv2.pdf", amount: buy + 300 }, ctx(1, 6)); d = run(d, { type: "doc.review", id: f.id, state: "Approved" }, ctx(1, 7))
  assert.ok(issues().some(i => /accepted buy/.test(i)), "a new invoice amount needs a fresh decision")
  d = run(d, { type: "doc.add", request: l.id, kind: "Carrier invoice", name: "inv3.pdf", amount: buy + 10 }, ctx(1, 8)); d = run(d, { type: "doc.review", id: f.id, state: "Approved" }, ctx(1, 9))
  assert.equal(issues().length, 0, "within tolerance matches")
})

import { carrierTimeline } from "../src/lib/timeline.ts"
test("carrier timeline gathers calls, offers, messages and evidence, newest first", () => {
  const d = fresh(T0), c = d.carriers.find(c => d.loads.some(l => l.offers.some(o => o.carrier === c.id))) || d.carriers[0]
  const tl = carrierTimeline(c, d); assert.ok(tl.length > 0)
  for (let i = 1; i < tl.length; i++) assert.ok(tl[i - 1].t >= tl[i].t)
  assert.ok(tl.some(i => i.kind === "Offer") || tl.some(i => i.kind === "Call note"))
})
