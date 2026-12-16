import { z } from "zod"

export const stages = [
  "Sourcing",
  "Quote sent",
  "Booked",
  "In transit",
  "Delivered",
  "Closed",
  "Lost",
] as const
export const codes = ["1/3", "2/3", "3/3"] as const
export const meanings = [
  "Ready to move",
  "Pending documents or payment",
  "Budget only",
]
export const names = ["Unassigned", "Lead operator", "Sourcing rep"]
export const outcomes = [
  "Spoke",
  "No answer",
  "Callback",
  "Do not contact",
] as const
export const ramps = ["Unknown", "Confirmed", "No ramps"] as const
export const docs = [
  "Signed BOL",
  "Proof of delivery",
  "Stamped border documents",
]
export const checks = [
  "Machine dimensions match agreement",
  "Driver loading and unloading agreed",
  "Blind shipment terms acknowledged",
  "Dispatch and driver called pickup",
  "Border plan and timing confirmed",
]
export const deliveryCheck = "Dispatch and driver called delivery"
const label = z.string().trim().min(1).max(90),
  short = z.string().trim().max(200),
  note = z.string().trim().max(1000)
const id = z.number().int().positive(),
  owner = z.number().int().min(0).max(2)
const amount = z.number().finite().positive().max(1000000)
const unit = z.object({
  model: label,
  dimensions: short,
  weight: z.number().min(0).max(999999),
  drop: id,
  kind: short.optional(),
  stock: short.optional(), serial: short.optional(), year: short.optional(),
  options: short.optional(), runs: z.enum(["Unknown","Runs","Non-running"]).optional(),
  size: z.object({length:z.number().min(0).max(3600),width:z.number().min(0).max(1200),height:z.number().min(0).max(1200)}).optional(),
  evidence: short.optional(), confirmed: z.boolean().optional(), yardPending:z.boolean().optional(),
})
const layout=z.object({
 profile:z.enum(["Step deck","RGN","Landoll"]), usable:z.number().min(0).max(1800),gap:z.number().min(0).max(240),
 ends:z.number().min(0).max(240),width:z.number().min(0).max(500),payload:z.number().min(0).max(999999),split:z.boolean()
})
const photo = z.enum(["Missing","Submitted","Retake","Approved"])
const rules = z.object({inbox:z.boolean(), internal:z.boolean(),intro:z.boolean()})
export type MailRules=z.infer<typeof rules>
export type Picture=z.infer<typeof photo>
export type Service={photos: Picture[]; packet:boolean; calls:string[]; response?:string; rep?:number; requester?:string; reminded?:boolean}

const stop = z.object({
  city: label,
  ramp: z.enum(["Unknown", "On site", "Bring ramps"]),
  handling:z.enum(["Confirm","Driver","Site","Other"]).optional(),
  truckRamps:z.enum(["Confirm","Required","Not required"]).optional(),
})
const plan = z.object({
  code: z.enum(codes),
  owner,
  urgent: short,
  units: z.array(unit).min(1).max(10),
  stops: z.array(stop).min(2).max(10),
  border: z.boolean(),
  notes: note,
  layout:layout.optional(),
})
const profile = z.object({
  name: label,
  phone: short,
  email: z.union([z.string().email().max(150), z.literal("")]),
  lane: short,
  ramps: z.enum(ramps),
  partial: z.enum(["Unknown", "Yes", "No"]),
  cross: z.boolean(),
})
const cash = z.enum(["CAD", "USD"])
const offer = z.object({
  carrier: id,
  buy: amount,
  currency: cash,
  fx: z.number().min(0.1).max(10),
  fxRef: short,
  hours: z.number().int().min(1).max(720),
  timing: label,
  verified: z.boolean(),
})
const quote = z.object({
  offer: z.number().int().nonnegative(),
  buy: amount,
  fees: z.number().nonnegative().max(100000),
  method: z.enum(["Fixed GP", "Margin %"]),
  target: z.number().positive().max(100000),
  basis: label,
})
const evidence = z.object({
  lane: label,
  model: label,
  source: z.enum(["Paid buy", "Bid", "Planning rate", "RFP", "Public context"]),
  buy: amount,
  when: z.string().date(),
  terms: label,
  kind: z.enum(["Paid buy", "Bid", "Planning rate", "Public context"]).optional(),
  service: label.optional(),
  currency: z.enum(["CAD", "USD"]).optional(),
  fx: z.number().positive().max(10).optional(),
  fxSource: label.optional(),
  inclusions: z.string().trim().max(90).optional(),
})
export const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("save"), id: id.optional(), plan }),
  z.object({ type: z.literal("assign"), id, owner }),
  z.object({ type: z.literal("offer"), id, offer }),
  z.object({ type: z.literal("quote"), id, quote }),
  z.object({
    type: z.literal("move"),
    id,
    to: z.enum(stages),
    confirmed: z.boolean(),
  }),
  z.object({ type: z.literal("check"), id, key: label }),
  z.object({ type: z.literal("note"), id, text: note.min(1) }),
  z.object({ type: z.literal("carrier"), id: id.optional(), profile }),
  z.object({
    type: z.literal("call"),
    id,
    request: id.optional(),
    outcome: z.enum(outcomes),
    note: note.min(1),
    apply: z.boolean(),
  }),
  z.object({ type: z.literal("rate"), row: evidence }),
  z.object({type:z.literal("photo"),id,index:z.number().int().nonnegative(),state:photo}),
  z.object({type:z.literal("packet"),id}),
  z.object({type:z.literal("sitecall"),id,index:z.number().int().nonnegative(),party:z.enum(["Driver","Dispatch"])}),
  z.object({type:z.literal("reply"),id,text:note.min(1)}),
  z.object({type:z.literal("remind"),id}),
  z.object({type:z.literal("rules"),rules}),
  z.object({type:z.literal("rep"),id,rep:id.max(2),requester:label}),
  z.object({ type: z.literal("reset") }),
])
export type Command = z.infer<typeof command>
export type Plan = z.infer<typeof plan>
export type Profile = z.infer<typeof profile>
export type Carrier = Profile & {
  id: number
  blocked: boolean
  dispatcher?: string
  tz?: string
  truckRamps?: "Unknown" | "Confirmed" | "No ramps"
  through?: string
  frequency?: string
  trailers?: { type: string; ramps: string; ramp: string; units: number }[]
  verified?: { by: string; at: number; source: string; expires: number }
  negative?: string[]
  dedicatedOnly?: boolean
  history: { time: number; note: string; outcome: string; request?: number }[]
  due: number
}
export type Offer = z.infer<typeof offer> & { time: number }
export type Quote = z.infer<typeof quote> & { time: number }
export type Rate = z.infer<typeof evidence>
export const rateKind = (r: Rate): NonNullable<Rate["kind"]> =>
  r.kind || (r.source === "Public context" ? "Public context" : r.source === "Planning rate" ? "Planning rate" : r.source === "Bid" ? "Bid" : r.source === "Paid buy" ? "Paid buy" : "Planning rate")
/** Amount in CAD, or null when a foreign-currency rate has no exchange rate recorded. */
export const rateCad = (r: Rate): number | null => (r.currency === "USD" ? (r.fx ? Math.round(r.buy * r.fx * 100) / 100 : null) : r.buy)
export function rateFlags(r: Rate, now: number): string[] {
  const out: string[] = [], age = (now - Date.parse(r.when + "T12:00:00Z")) / 86400000
  if (age > 90) out.push("Stale · " + Math.round(age) + " days old")
  if (rateKind(r) === "Public context") out.push("Context only · never a carrier offer")
  if (r.currency === "USD" && !r.fx) out.push("Incomplete · no exchange rate")
  if (rateKind(r) !== "Public context" && !r.inclusions && !/fuel|incl|excl|ramps/i.test(r.terms)) out.push("Incomplete · inclusions not stated")
  return out
}
export type Load = Plan & {
  id: number
  service?: Service
  stage: (typeof stages)[number]
  created: number
  offers: Offer[]
  quote?: Quote
  done: string[]
  events: { time: number; text: string }[]
}
export type Desk = { loads: Load[]; carriers: Carrier[]; rates: Rate[]; mail?:MailRules; ext?: import("./ops").Ext }
export const serviceFor=(l:Load):Service=>l.service||{photos:l.units.map(()=>"Missing" as const),packet:false,calls:[]}
export const mailFor=(d:Desk):MailRules=>d.mail||{inbox:true,internal:true,intro:false}
export const requiresRamps=(l:Plan)=>l.stops.some(s=>s.ramp==="Bring ramps"||s.truckRamps==="Required")

export const hour = 3600000
export const ref = (n: number) => "R" + String(n).padStart(4, "0")
export const lane = (l: Plan) => l.stops.map((s) => s.city).join(" → ")
export const cad = (o: Offer) => Math.round(o.buy * o.fx * 100) / 100
export const total = (q: z.infer<typeof quote>) =>
  Math.max(
    0,
    Math.ceil(
      (q.method === "Fixed GP"
        ? q.buy + q.fees + q.target
        : (q.buy + q.fees) / (1 - q.target / 100)) - 1e-7,
    ),
  )
export const valid = (o: Offer, now: number) => o.time + o.hours * hour > now
export const needed = (l: Plan) => docs.slice(0, l.border ? 3 : 2)
export const preflight = (l: Plan) => checks.slice(0, l.border ? 5 : 4)
export const missing = (l: Load, items = needed(l)) =>
  items.filter((k) => !l.done.includes(k))
export const completePlan = (l: Plan) =>
  l.units.every((u) => u.weight > 0 && u.dimensions && !u.yardPending &&
    u.confirmed!==false && (!u.size || (u.size.length>0 && u.size.width>0 && u.size.height>0 && !!u.confirmed))) &&
  l.stops.every((s) => s.ramp !== "Unknown")
export const active = (l: Load) => !["Closed", "Lost"].includes(l.stage)
export function eligibility(l: Load, d: Desk, now: number) {
  const o = l.quote && l.offers[l.quote.offer - 1]
  if (l.code !== "1/3") return "Wait for 1/3 authorization"
  if (!completePlan(l)) return "Confirm dimensions, weight and ramps"
  if (!o?.verified || !valid(o, now))
    return "Get a current, verified offer and re-quote"
  const c = d.carriers.find((c) => c.id === o.carrier)
  if (!c || c.blocked) return "Selected carrier is on hold"
  if (
    (l.border && !c.cross) ||
    (requiresRamps(l) && c.ramps !== "Confirmed")
  )
    return "Recheck carrier eligibility"
  return ""
}
export function next(l: Load, d: Desk, now: number): [string, string] {
  let n = l.offers.filter((o) => valid(o, now)).length
  if (l.stage === "Sourcing") {
    if (!completePlan(l))
      return ["Confirm load details", "Missing weight, size or ramps"]
    if (n) return ["Review offers", n + " current offer" + (n === 1 ? "" : "s")]
    if (l.code === "1/3")
      return [
        "Find a truck",
        l.offers.length ? "Offers expired" : "Confirm live capacity",
      ]
    return [
      "Prepare estimate",
      l.code === "2/3" ? "Payment pending" : "Budget request",
    ]
  }
  if (l.stage === "Quote sent")
    return l.code !== "1/3"
      ? ["Follow up", l.code === "2/3" ? "Awaiting clearance" : "Budget sent"]
      : eligibility(l, d, now)
        ? ["Refresh quote", eligibility(l, d, now)]
        : ["Confirm award", "Awaiting Lyon & carrier"]
  if (l.stage === "Booked")
    return [
      "Confirm pickup",
      missing(l, preflight(l)).length + " checks remaining",
    ]
  if (l.stage === "In transit")
    return [
      "Track delivery",
      l.done.includes(deliveryCheck)
        ? "Awaiting proof of arrival"
        : "Confirm site calls",
    ]
  if (l.stage === "Delivered")
    return missing(l).length
      ? ["Collect documents", missing(l).length + " outstanding"]
      : ["Close file", "All documents checked"]
  return [l.stage, "File inactive"]
}
export function extract(note: string): Partial<Profile> {
  const patch: Partial<Profile> = {}
  if (
    /\b(no ramps|without ramps|do not have ramps|does not have ramps)\b/i.test(
      note,
    )
  )
    patch.ramps = "No ramps"
  else if (
    !/not |never |no |don.t |doesn.t |\?/i.test(note) &&
    /\b(has ramps|have ramps|ramps confirmed|carries ramps)\b/i.test(note)
  )
    patch.ramps = "Confirmed"
  if (
    /no partials|dedicated only|do not take partials|does not take partials/i.test(
      note,
    )
  )
    patch.partial = "No"
  else if (
    !/not |never |no |don.t |doesn.t |\?/i.test(note) &&
    /takes? partials|accepts? partials/i.test(note)
  )
    patch.partial = "Yes"
  return patch
}
export function ranked(d: Desk, l: Load) {
  const direction = l.stops.map(
    (s) => s.city.split(",").pop()?.trim().toUpperCase() || "",
  )
  return d.carriers
    .filter(
      (c) =>
        !c.blocked &&
        (!l.border || c.cross) &&
        (!requiresRamps(l) ||
          c.ramps !== "No ramps"),
    )
    .map((c) => {
      let areas = c.lane
        .toUpperCase()
        .split(/→|->/)
        .map((x) => x.trim())
      let match =
        areas.length === 2 &&
        direction[0] === areas[0] &&
        direction.at(-1) === areas[1]
      return {
        c,
        match,
        points:
          Number(match) * 5 +
          Number(c.ramps === "Confirmed") * 2 +
          Number(c.partial === "Yes"),
      }
    })
    .sort((a, b) => b.points - a.points)
}
export function sample(t: number): Desk {
  const carriers: Carrier[] = [
    "Maple Ridge Transport",
    "Bluebird Open Deck",
    "Atlas Prairie Freight",
    "Summit Haulage",
    "Westline Logistics",
    "Ironstone Express",
    "Northway Carriers",
    "Harbour Freightways",
    "Evergreen Decks",
    "Canyon Road Transport",
    "Sterling Cargo",
    "Prairie Sky Transit",
  ].map((name, i) => ({
    id: i + 1,
    name,
    phone: "(555) 010-" + String(1100 + i),
    email: "dispatch" + (i + 1) + "@example.invalid",
    ramps: i === 6 ? "No ramps" : i < 7 ? "Confirmed" : "Unknown",
    lane: [
      "ME → SK",
      "PA → AB",
      "BC → AB",
      "AL → NM",
      "TX → QC",
      "IL → MB",
      "QC → ON",
      "CA → BC",
      "NY → ON",
      "BC → AB",
      "ON → AB",
      "PA → SK",
    ][i],
    partial: i === 3 ? "No" : i < 6 ? "Yes" : "Unknown",
    cross: ![2, 3, 6, 9, 10].includes(i),
    history: [],
    blocked: false,
    due: 0,
  }))
  const rows: [
    string,
    string,
    string,
    number,
    number,
    number,
    number,
    number,
    boolean,
    number?,
  ][] = [
    [
      "Genie S-40",
      "Scarborough, ME",
      "Saskatoon, SK",
      1,
      0,
      2,
      12,
      12351,
      true,
      3200,
    ],
    ["JLG G10-55A", "New Holland, PA", "Calgary, AB", 1, 0, 0, 26, 34400, true],
    [
      "Genie GTH-1256",
      "Theodore, AL",
      "Carlsbad, NM",
      2,
      0,
      1,
      42,
      35800,
      false,
    ],
    [
      "Skyjack SJ46 AJ",
      "Abbotsford, BC",
      "Edmonton, AB",
      2,
      1,
      1,
      76,
      14930,
      false,
      1840,
    ],
    [
      "Genie GTH-5519",
      "Pittsburgh, PA",
      "Wembley, AB",
      3,
      0,
      2,
      114,
      10420,
      true,
    ],
    ["JLG 600S", "Buffalo, NY", "London, ON", 1, 2, 2, 181, 24500, true, 2100],
    [
      "Genie S-65",
      "Kenedy, TX",
      "Saint-Colomban, QC",
      1,
      3,
      2,
      255,
      22100,
      true,
      6000,
    ],
    [
      "CAT TL1055",
      "Nashville, TN",
      "Calgary, AB",
      2,
      1,
      1,
      315,
      34500,
      true,
      4900,
    ],
    [
      "Skyjack SJIII 3219",
      "Guelph, ON",
      "Ottawa, ON",
      3,
      0,
      0,
      439,
      2580,
      false,
    ],
    [
      "JLG G12-55A",
      "Stockton, CA",
      "Prince George, BC",
      1,
      2,
      2,
      649,
      35000,
      true,
      5550,
    ],
    [
      "Genie Z-45",
      "Chicago, IL",
      "Red Deer, AB",
      2,
      1,
      1,
      730,
      14300,
      true,
      4100,
    ],
    [
      "Genie GTH-5519",
      "Sugar Grove, IL",
      "Brandon, MB",
      1,
      4,
      1,
      1720,
      10420,
      true,
      3000,
    ],
    [
      "JLG 450AJ",
      "Kelowna, BC",
      "Calgary, AB",
      1,
      5,
      2,
      3050,
      16600,
      false,
      1950,
    ],
    [
      "Genie S-60",
      "Toronto, ON",
      "Montréal, QC",
      1,
      5,
      1,
      6120,
      21000,
      false,
      1200,
    ],
    ["JLG 800S", "Austin, TX", "Denver, CO", 3, 6, 1, 7420, 34500, false],
  ]
  const loads = rows.map(
    ([model, a, b, code, stage, owner, age, weight, border, buy], i): Load => {
      const created = t - 60000 * age
      const stops: Plan["stops"] = [
        { city: a, ramp: "On site" },
        { city: b, ramp: "Bring ramps" },
      ]
      const units = [
        {
          model,
          dimensions:
            i === 1 ? "" : i === 0 ? "24′3″ × 7′6″ × 8′2″" : "20′ × 8′ × 8′",
          weight,
          drop: 1,
        },
      ]
      if (i === 1) {
        stops.splice(1, 0, { city: "Saskatoon, SK", ramp: "Bring ramps" })
        units[0].drop = 2
        units.push({
          model: "Genie S-40",
          dimensions: "24′3″ × 7′6″ × 8′2″",
          weight: 12351,
          drop: 1,
        })
      }
      const offers: Offer[] = buy
        ? [
            {
              carrier: [1, 2, 4, 3, 2, 1, 5, 2, 7, 1, 6, 6, 3, 4][i],
              buy,
              currency: "CAD",
              fx: 1,
              fxRef: "",
              hours: 72,
              timing: "Pickup within 2 days · 4 days transit",
              verified: code === 1,
              time: created + 60000,
            },
          ]
        : []
      if (!i)
        offers.push({
          ...offers[0],
          carrier: 2,
          buy: 3450,
          timing: "Tomorrow · 5 days transit",
        })
      return {
        id: 1049 - i,
        stage: stages[stage],
        owner,
        code: codes[code - 1],
        created,
        offers,
        urgent: "",
        stops,
        units,
        notes:
          i === 1
            ? "Check combined fit and unloading sequence. Get a split-truck alternative."
            : "",
        border,
        done:
          stage === 3
            ? checks
            : stage === 4
              ? [...checks, deliveryCheck, ...docs.slice(0, 2)]
              : stage === 5
                ? [...checks, deliveryCheck, ...docs]
                : [],
        events: [{ time: created, text: "Sample request received" }],
        quote:
          stage && buy
            ? {
                offer: 1,
                buy,
                method: "Fixed GP",
                target: Math.round(buy * 0.1),
                fees: 0,
                basis: "Sample carrier offer",
                time: created + 120000,
              }
            : undefined,
      }
    },
  )
  const when = new Date(t - 7 * 24 * hour).toISOString().slice(0, 10)
  const rates: Rate[] = [2, 2, 4, 3, 8, 0].map((i, j) => ({
    lane: lane(loads[i]),
    model: loads[i].units[0].model,
    source:
      j === 1 || j === 3 ? "Paid buy" : j === 4 ? "Public context" : "RFP",
    buy: [2850, 3100, 4400, 1790, 900, 3300][j],
    when,
    terms:
      j === 4 ? "General flatbed benchmark" : "Partial · ramps · fuel included",
  }))
  return { loads, carriers, rates }
}

export function apply(previous: Desk, input: unknown, t: number): Desk {
  const parsed = command.safeParse(input)
  if (!parsed.success) throw Error("Check the required fields and amounts.")
  const a = parsed.data
  if (a.type === "reset") return sample(t)
  const d = structuredClone(previous)
  const carrier = (id: number) => {
    const c = d.carriers.find((r) => r.id === id)
    if (!c) throw Error("Select a carrier.")
    return c
  }
  if(a.type==="rules"){ d.mail=a.rules; return d }
  if (a.type === "rate") {
    if (a.row.when > new Date(t).toISOString().slice(0, 10))
      throw Error("A rate observation cannot be in the future.")
    if (a.row.kind === "Planning rate" && a.row.source !== "RFP")
      throw Error("A planning rate must name RFP as its source.")
    if (a.row.kind === "Public context" && a.row.source !== "Public context")
      throw Error("Public context must be recorded as public context.")
    if (a.row.currency === "USD" && !a.row.fx)
      throw Error("A USD rate needs the exchange rate used, with its source.")
    if (d.rates.some((r) => JSON.stringify(r) === JSON.stringify(a.row)))
      throw Error("Evidence already recorded.")
    d.rates.unshift(a.row)
    return d
  }
  if (a.type === "carrier") {
    if (
      d.carriers.some(
        (c) =>
          c.id !== a.id &&
          (c.name.toLowerCase() === a.profile.name.toLowerCase() ||
            (a.profile.email &&
              a.profile.email.toLowerCase() === c.email.toLowerCase())),
      )
    )
      throw Error("That carrier name or email already exists.")
    if (a.id) Object.assign(carrier(a.id), a.profile)
    else
      d.carriers.unshift({
        ...a.profile,
        id: Math.max(0, ...d.carriers.map((c) => c.id)) + 1,
        history: [],
        blocked: false,
        due: 0,
      })
    return d
  }
  if (a.type === "call") {
    const c = carrier(a.id)
    if (c.blocked) throw Error("Do not contact this carrier.")
    if (a.request) {
      const l = d.loads.find((x) => x.id === a.request && active(x))
      if (!l) throw Error("Select an active request.")
      l.events.unshift({
        time: t,
        text: c.name + " · " + a.outcome + " · " + a.note,
      })
    }
    c.history.unshift({
      note: a.note,
      outcome: a.outcome,
      time: t,
      request: a.request,
    })
    c.blocked = a.outcome === "Do not contact"
    c.due =
      t +
      hour *
        { Callback: 2, "No answer": 24, Spoke: 720, "Do not contact": 0 }[
          a.outcome
        ]
    if (a.apply && a.outcome === "Spoke") Object.assign(c, extract(a.note))
    return d
  }
  if (a.type === "save") {
    if(a.plan.layout?.profile==="Step deck" && a.plan.layout.usable>=636) throw Error("Enter the usable lower segment, shorter than the trailer.")
    if(a.plan.units.some(u=>u.size && u.confirmed && (!u.size.length||!u.size.width||!u.size.height||!u.weight||!u.evidence?.trim()||u.yardPending)))
      throw Error("Confirm each unit, its source, pickup and complete shipping measurements.")
    if (
      a.plan.units.some((u) => !a.plan.stops[u.drop]) ||
      a.plan.stops
        .slice(1)
        .some((s, k) => !a.plan.units.some((u) => u.drop === k + 1))
    )
      throw Error("Assign a machine to every delivery.")
    if (
      a.plan.stops.some(
        (s, i, ss) =>
          i && s.city.toLowerCase() === ss[i - 1].city.toLowerCase(),
      )
    )
      throw Error("Check consecutive stops.")
    if (!a.id) {
      d.loads.unshift({
        ...a.plan,
        id: Math.max(...d.loads.map((l) => l.id)) + 1,
        created: t,
        stage: "Sourcing",
        offers: [],
        done: [],
        events: [{ time: t, text: "Request created" }],
      })
      return d
    }
  }
  const l = d.loads.find((r) => r.id === a.id)
  if (!l || !active(l)) throw Error("Request is closed or unavailable.")
  function log(text: string) {
    l!.events.unshift({ time: t, text })
  }
  const early = ["Sourcing", "Quote sent"].includes(l.stage)
  if (a.type === "assign") {
    if(l.owner===a.owner)return d
    l.owner = a.owner
    log("Owner · " + names[a.owner]+(a.owner&&mailFor(d).internal?" · Assignment notice simulated":""))
  }
  if(["photo","packet","sitecall","reply","remind","rep"].includes(a.type)){
    const svc=l.service=serviceFor(l)
    if(a.type==="photo"){
      if(!l.units[a.index])throw Error("Unknown unit.")
      const before=svc.photos[a.index]
      if(a.state!=="Submitted" && before!=="Submitted")throw Error("Review a submitted photo set first.")
      svc.photos[a.index]=a.state;svc.packet=false
      log("Unit "+(a.index+1)+" · "+l.units[a.index].model+" · Sample photos · "+a.state)
    }
    if(a.type==="packet"){
      if(svc.packet||!l.units.every((_,i)=>svc.photos[i]==="Approved"))throw Error("Check each unit first.")
      svc.packet=true;log("Client lead · Pickup packet simulated for "+l.units.length+" unit(s)")
    }
    if(a.type==="sitecall"){
      if(!l.stops[a.index])throw Error("Unknown stop.")
      const k=a.index+"-"+a.party
      const done=svc.calls.includes(k)
      svc.calls=done?svc.calls.filter(c=>c!==k):[...svc.calls,k]
      log(a.party+" · "+l.stops[a.index].city+" · "+(done?"Reopened":"Call confirmed"))
    }
    if(a.type==="reply"){svc.response=a.text; svc.reminded=false; log("Check-in reply · "+a.text)}
    if(a.type==="remind"){
      if(svc.reminded||svc.response)throw Error("Follow-up already handled.")
      svc.reminded=true;log("Dispatch reminder simulated")
    }
    if(a.type==="rep"){
      const changed=(svc.rep||1)!==a.rep
      svc.rep=a.rep;svc.requester=a.requester
      log("Request from "+a.requester+" · Matrix contact "+names[a.rep]+(changed&&mailFor(d).intro?" · Introduction previewed":""))
    }
    return d
  }
  if (a.type === "note") log(a.text)
  if (a.type === "save") {
    if (!early) throw Error("The confirmed plan is locked.")
    if (
      l.code !== a.plan.code ||
      l.border !== a.plan.border ||
      JSON.stringify(l.layout)!==JSON.stringify(a.plan.layout) ||
      JSON.stringify(l.stops) !== JSON.stringify(a.plan.stops) ||
      JSON.stringify(l.units) !== JSON.stringify(a.plan.units)
    ) {
      log(
        "Plan revised from " +
          l.code +
          " · " +
          lane(l) +
          " · " +
          l.offers.length +
          " offers retired" +
          (l.quote ? " · prior sell CAD " + total(l.quote) : ""),
      )
      if (l.service && (JSON.stringify(l.units)!==JSON.stringify(a.plan.units)|| JSON.stringify(l.stops)!==JSON.stringify(a.plan.stops))){
        l.service={photos:a.plan.units.map(()=>"Missing"),packet:false,calls:[],rep:l.service.rep,requester:l.service.requester}
      }
      l.offers = []
      delete l.quote
      l.stage = "Sourcing"
    }
    Object.assign(l, a.plan)
    log("Request updated · " + l.code)
  }
  if (a.type === "offer") {
    const c = carrier(a.offer.carrier)
    if (!early || c.blocked) throw Error("Cannot add this offer.")
    if (a.offer.currency === "USD" ? !a.offer.fxRef : a.offer.fx !== 1)
      throw Error("Check the FX rate, source and date.")
    if (
      a.offer.verified &&
      (!completePlan(l) ||
        (l.border && !c.cross) ||
        (requiresRamps(l) &&
          c.ramps !== "Confirmed"))
    )
      throw Error(
        "Confirm ramps, cross-border eligibility and machine details first.",
      )
    l.offers.push({ ...a.offer, time: t })
    log(
      c.name +
        " · " +
        a.offer.currency +
        " " +
        a.offer.buy +
        " · " +
        a.offer.timing,
    )
  }
  if (a.type === "quote") {
    if (!early || !completePlan(l))
      throw Error("Confirm the load plan before quoting.")
    const q = a.quote,
      o = l.offers[q.offer - 1]
    if (q.method === "Margin %" && q.target >= 100)
      throw Error("Margin must be below 100%.")
    if (
      q.offer &&
      (!o || !valid(o, t) || cad(o) !== q.buy || carrier(o.carrier).blocked)
    )
      throw Error("Select a current offer and its converted cost.")
    if (l.code === "1/3") {
      const reason = eligibility({ ...l, quote: { ...q, time: t } }, d, t)
      if (reason) throw Error(reason)
    }
    l.quote = { ...q, time: t }
    l.stage = "Quote sent"
    log("Quote recorded · CAD " + total(q) + " · " + q.basis)
  }
  if (a.type === "check") {
    const allowed =
      l.stage === "Booked"
        ? preflight(l)
        : l.stage === "In transit"
          ? [deliveryCheck]
          : l.stage === "Delivered"
            ? needed(l)
            : []
    if (!allowed.includes(a.key))
      throw Error("This check is unavailable at this stage.")
    const has = l.done.includes(a.key)
    l.done = has ? l.done.filter((k) => k !== a.key) : [...l.done, a.key]
    log((has ? "Reopened · " : "Verified · ") + a.key)
  }
  if (a.type === "move") {
    if (!a.confirmed) throw Error("Confirm this action first.")
    if (
      a.to === "Lost"
        ? !early
        : stages.indexOf(a.to) !== stages.indexOf(l.stage) + 1 ||
          a.to === "Quote sent"
    )
      throw Error("Invalid stage change.")
    if (a.to === "Booked") {
      const reason = eligibility(l, d, t)
      if (reason) throw Error(reason)
      log("Lyon award and carrier acceptance confirmed")
    }
    if (a.to === "In transit" && missing(l, preflight(l)).length)
      throw Error("Finish pickup checks.")
    if (a.to === "Delivered" && !l.done.includes(deliveryCheck))
      throw Error("Confirm delivery site calls.")
    if (a.to === "Closed" && missing(l).length)
      throw Error("Missing required documents.")
    l.stage = a.to
    log("Stage · " + a.to)
  }
  return d
}
