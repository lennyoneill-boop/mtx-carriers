import { useMemo, useState } from "react"
import { rateCad, rateFlags, rateKind } from "../lib/desk"
import type { Desk, Rate } from "../lib/desk"
import { Thumb } from "./machines"

const PROV = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"])
const end = (s: string) => { const m = s.trim().match(/,\s*([A-Z]{2})\s*$/); return m ? (PROV.has(m[1]) ? "Canada" : "US") : "Unknown" }
export const direction = (lane: string) => { const [a, b] = lane.split("→"); if (!b) return "Unknown"; const x = end(a), y = end(b); return x === y ? (x === "Unknown" ? "Unknown" : "Within " + x) : x + " → " + y }
const money = (n: number, cur = "CAD") => n.toLocaleString("en-CA", { style: "currency", currency: cur, maximumFractionDigits: 0 })
const uniq = (a: string[]) => [...new Set(a)].sort()

export function LaneRates({ d, now }: { d: Desk; now: number; add?: () => void }) {
  const [q, setQ] = useState(""), [dir, setDir] = useState(""), [eq, setEq] = useState(""), [kind, setKind] = useState(""), [src, setSrc] = useState(""), [cur, setCur] = useState(""), [svc, setSvc] = useState(""), [age, setAge] = useState(""), [since, setSince] = useState("")
  const rows = useMemo(() => d.rates.map(r => ({ r, dir: direction(r.lane), kind: rateKind(r), flags: rateFlags(r, now) })), [d.rates, now])
  const shown = rows.filter(({ r, dir: dd, kind: k, flags }) =>
    (!q || (r.lane + " " + r.model + " " + r.source + " " + r.terms + " " + (r.service || "")).toLowerCase().includes(q.toLowerCase())) &&
    (!dir || dd === dir) && (!eq || r.model === eq) && (!kind || k === kind) && (!src || r.source === src) &&
    (!cur || (r.currency || "CAD") === cur) && (!svc || (r.service || "Not stated") === svc) &&
    (!age || (age === "stale" ? flags.some(f => f.startsWith("Stale")) : !flags.some(f => f.startsWith("Stale")))) && (!since || r.when >= since))
  const kinds = uniq(shown.map(x => x.kind)), curs = uniq(shown.map(x => x.r.currency || "CAD")), stale = shown.filter(x => x.flags.some(f => f.startsWith("Stale"))).length, incomplete = shown.filter(x => x.flags.some(f => f.startsWith("Incomplete"))).length
  const notes: string[] = []
  if (kinds.length > 1) notes.push("Mixed record types: " + kinds.join(", "))
  if (curs.length > 1) notes.push("Mixed currencies: " + curs.join(", "))
  if (stale) notes.push(stale + " stale (over 90 days)")
  if (incomplete) notes.push(incomplete + " incomplete")
  const clear = () => { setQ(""); setDir(""); setEq(""); setKind(""); setSrc(""); setCur(""); setSvc(""); setAge(""); setSince("") }
  const active = [q, dir, eq, kind, src, cur, svc, age, since].some(Boolean)
  return <section className="card">
    <div className="padded"><input className="grow" aria-label="Search lane evidence" placeholder="Search lane, machine or terms" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="padded ratefilters" role="group" aria-label="Filter lane evidence">
      <label className="field">Direction<select value={dir} onChange={e => setDir(e.target.value)}><option value="">All</option>{uniq(rows.map(x => x.dir)).map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="field">Equipment<select value={eq} onChange={e => setEq(e.target.value)}><option value="">All</option>{uniq(d.rates.map(r => r.model)).map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="field">Record type<select value={kind} onChange={e => setKind(e.target.value)}><option value="">All</option>{uniq(rows.map(x => x.kind)).map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="field">Source<select value={src} onChange={e => setSrc(e.target.value)}><option value="">All</option>{uniq(d.rates.map(r => r.source)).map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="field">Service<select value={svc} onChange={e => setSvc(e.target.value)}><option value="">All</option>{uniq(d.rates.map(r => r.service || "Not stated")).map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="field">Currency<select value={cur} onChange={e => setCur(e.target.value)}><option value="">All</option><option>CAD</option><option>USD</option></select></label>
      <label className="field">Freshness<select value={age} onChange={e => setAge(e.target.value)}><option value="">Any</option><option value="fresh">Within 90 days</option><option value="stale">Stale</option></select></label>
      <label className="field">As of on or after<input type="date" value={since} onChange={e => setSince(e.target.value)} /></label>
    </div>
    <div className="padded between"><small role="status">{shown.length} of {d.rates.length} records · public context excluded from estimates</small>{active && <button className="text" onClick={clear}>Clear filters</button>}</div>
    {!!notes.length && <div className="inset" role="note"><strong>Read with care.</strong> <span>{notes.join(" · ")}. Check comparability before using any of these as a buy rate.</span></div>}
    {shown.map(({ r, dir: dd, kind: k, flags }, i) => <div key={i} className="dataRow rateRow">
      <div className="eq-name"><Thumb u={{ model: r.model }} /><strong>{r.model}<small>{r.when}{r.service ? " · " + r.service : ""}</small></strong></div>
      <span>{r.lane}<small>{dd}</small></span>
      <span>{k}{r.source !== k ? " · " + r.source : ""}<small>{r.terms}{r.inclusions ? " · " + r.inclusions : ""}</small>
        {!!flags.length && <span className="rateflags">{flags.map(f => <em key={f} className={f.startsWith("Context") ? "ctx" : "warn"}>{f}</em>)}</span>}</span>
      <strong>{rateAmount(r)}</strong>
    </div>)}
    {!shown.length && <p className="padded">No evidence matches. {active ? "Clear a filter, or " : ""}add a rate to start the lane.</p>}
  </section>
}
export function rateAmount(r: Rate) {
  const cad = rateCad(r)
  return r.currency === "USD" ? money(r.buy, "USD") + " USD" + (cad !== null ? " · " + money(cad) + " CAD" : "") : money(r.buy) + " CAD"
}
