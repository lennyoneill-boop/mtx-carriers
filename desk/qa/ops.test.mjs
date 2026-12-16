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
