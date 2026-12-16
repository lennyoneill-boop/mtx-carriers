import test from "node:test"
import assert from "node:assert/strict"
import {
  sample,
  apply,
  total,
  cad,
  valid,
  active,
  missing,
  docs,
  preflight,
  extract,
  ranked,
  eligibility,
  hour,
  deliveryCheck,
} from "../src/lib/desk.ts"

const t = Date.UTC(2026, 11, 16, 14),
  initial = sample(t),
  get = (d, id = 1049) => d.loads.find((x) => x.id === id)
const send = (d, a, at = t) => apply(d, { id: 1049, ...a }, at)
const q = {
  offer: 1,
  buy: 3200,
  target: 375,
  method: "Fixed GP",
  fees: 0,
  basis: "Sample carrier offer",
}
const quoted = send(initial, { type: "quote", quote: q }),
  move = (to, id = 1049) => ({ type: "move", id, to, confirmed: true })
const booked = send(quoted, move("Booked"))
test("1/3 ready is not an award", () =>
  assert.throws(() => send(initial, move("Booked")), /Invalid/))
test("can't skip confirmation", () =>
  assert.throws(() => send(quoted, { ...move("Booked"), confirmed: false })))
test("accepted award locks the dated buy", () => {
  assert.equal(get(booked).stage, "Booked")
  assert.throws(() => send(booked, { type: "quote", quote: q }))
})
test("quote amount is checked against the carrier offer", () =>
  assert.throws(() =>
    send(initial, { type: "quote", quote: { ...q, buy: 2000 } }),
  ))
test("expiry is exclusive and rechecked at booking", () => {
  const o = get(quoted).offers[0],
    end = o.time + o.hours * hour
  assert.equal(valid(o, end), false)
  assert.throws(() => send(quoted, move("Booked"), end), /verified offer/)
})
test("revised readiness retires offers and quote without changing the original", () => {
  const d = send(quoted, {
    type: "save",
    plan: { ...get(quoted), code: "2/3" },
  })
  assert.deepEqual(get(d).offers, [])
  assert.equal(get(d).quote, undefined)
  assert.equal(get(quoted).offers.length, 2)
})
test("2/3 quote cannot be booked", () =>
  assert.throws(() => send(initial, move("Booked", 1046)), /1\/3/))
test("3/3 allows supported planning and blocks booking", () => {
  const d = send(initial, {
    type: "quote",
    id: 1045,
    quote: { ...q, offer: 0, basis: "RFP" },
  })
  assert.throws(() => send(d, move("Booked", 1045)), /1\/3/)
})
test("an unverified manual buy cannot quote 1/3", () =>
  assert.throws(() =>
    send(initial, { type: "quote", quote: { ...q, offer: 0 } }),
  ))
test("New Holland maps both units to separate drops", () => {
  const l = get(initial, 1048)
  assert.equal(l.stops[l.units[0].drop].city, "Calgary, AB")
  assert.equal(l.stops[l.units[1].drop].city, "Saskatoon, SK")
  assert.throws(() =>
    send(initial, {
      type: "save",
      id: 1048,
      plan: { ...l, units: [l.units[0]] },
    }),
  )
})
test("unknown dimensions hold quote", () =>
  assert.throws(
    () => send(initial, { type: "quote", id: 1048, quote: q }),
    /load plan/,
  ))
test("booking cannot bypass site checks", () =>
  assert.throws(() => send(booked, move("In transit")), /pickup checks/))
test("full checked cross-border workflow retains delivered file until docs verified", () => {
  let d = booked
  for (const key of preflight(get(d))) d = send(d, { type: "check", key })
  d = send(d, move("In transit"))
  assert.throws(() => send(d, move("Delivered")), /site calls/)
  d = send(d, { type: "check", key: deliveryCheck })
  d = send(d, move("Delivered"))
  assert.equal(active(get(d)), true)
  for (const key of docs.slice(0, 2)) d = send(d, { type: "check", key })
  assert.deepEqual(missing(get(d)), [docs[2]])
  assert.throws(() => send(d, move("Closed")), /documents/)
  d = send(d, { type: "check", key: docs[2] })
  d = send(d, move("Closed"))
  assert.equal(active(get(d)), false)
  assert.throws(() => send(d, { type: "assign", owner: 1 }))
})
test("domestic freight omits border documents", () =>
  assert.deepEqual(
    missing({ ...get(initial), border: false }),
    docs.slice(0, 2),
  ))
test("zero GP, scale errors and invalid margin are rejected", () => {
  for (const target of [0, -10, 100, Infinity])
    assert.throws(() =>
      send(initial, {
        type: "quote",
        quote: { ...q, target, method: "Margin %" },
      }),
    )
})
test("margin uses sell as denominator and includes extras", () => {
  assert.equal(total(q), 3575)
  assert.equal(
    total({ ...q, buy: 3200, fees: 40, method: "Margin %", target: 10 }),
    3600,
  )
})
test("USD offer requires explicit dated conversion reference", () => {
  const o = { ...get(initial).offers[0], currency: "USD", fx: 1.4, buy: 1000 }
  assert.equal(cad(o), 1400)
  assert.throws(() => send(initial, { type: "offer", offer: o }), /FX/)
  assert.equal(
    get(
      send(initial, {
        type: "offer",
        offer: { ...o, fxRef: "Fixture 2026-12-16" },
      }),
    ).offers.length,
    3,
  )
})
test("calls persist suggestions only on review and link to request", () => {
  const a = {
    type: "call",
    outcome: "Spoke",
    id: 8,
    note: "Has ramps, takes partials",
    request: 1049,
  }
  const untouched = send(initial, { ...a, apply: false })
  assert.equal(untouched.carriers[7].ramps, "Unknown")
  const d = send(initial, { ...a, apply: true })
  assert.equal(d.carriers[7].ramps, "Confirmed")
  assert.equal(d.carriers[7].partial, "Yes")
  assert.match(get(d).events[0].text, /Has ramps/)
})
test("ambiguous and negated phrases are not promoted", () => {
  assert.deepEqual(extract("Doesn't have ramps, takes partials?"), {})
  assert.equal(extract("No ramps").ramps, "No ramps")
})
test("suppression blocks contact, shortlisting and award", () => {
  const a = {
    type: "call",
    id: 1,
    outcome: "Do not contact",
    note: "Requested removal",
    apply: false,
  }
  const d = send(quoted, a)
  assert.throws(() => send(d, a))
  assert.ok(!ranked(d, get(d)).some((x) => x.c.id === 1))
  assert.throws(() => send(d, move("Booked")), /hold/)
})
test("changed ramp evidence blocks formerly eligible award", () => {
  let d = send(quoted, {
    type: "carrier",
    id: 1,
    profile: { ...initial.carriers[0], ramps: "No ramps" },
  })
  assert.ok(eligibility(get(d), d, t))
  assert.throws(() => send(d, move("Booked")))
})
test("direction takes priority, domestic-only carrier filtered", () => {
  const list = ranked(initial, get(initial))
  assert.equal(list[0].c.id, 1)
  assert.ok(list.every((x) => x.c.cross))
})
test("duplicate and future-dated rates are rejected", () => {
  assert.throws(() => send(initial, { type: "rate", row: initial.rates[0] }))
  assert.throws(() =>
    send(initial, {
      type: "rate",
      row: { ...initial.rates[0], when: "2028-01-01" },
    }),
  )
})
test("unknown state mutations and invalid operators are rejected", () => {
  assert.throws(() => send(initial, { type: "assign", owner: 99 }))
  assert.throws(() => send(initial, { type: "patch", stage: "Closed" }))
})
