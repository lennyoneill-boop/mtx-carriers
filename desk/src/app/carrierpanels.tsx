import { useState } from "react"
import { Check, TriangleAlert, ShieldCheck, Send } from "lucide-react"
import { ref, lane } from "../lib/desk"
import type { Carrier, Desk, Load } from "../lib/desk"
import { matchCarriers, tierOf, TIER, expired } from "../lib/match"
import { fmtTime, until } from "../lib/time"
import { LegDecks } from "./machines"
import { carrierTimeline } from "../lib/timeline"

type Send = (cmd: any, msg?: string) => Promise<boolean>
export const EvidenceBadge = ({ c, now }: { c: Carrier; now: number }) => {
  if (c.negative?.length) return <b className="pill Failed">Negative evidence</b>
  if (!c.verified) return <b className="pill">{c.ramps === "Confirmed" ? "Tier 3 · spec" : "No evidence"}</b>
  return expired(c, now) ? <b className="pill Uncertain">Expired</b> : <b className="pill Delivered">Tier {tierOf(c, now)} · {until(c.verified.expires, now).replace("in ", "")} left</b>
}

export function CarrierCapabilities({ c, d, now, send }: { c: Carrier; d: Desk; now: number; send: Send }) {
  const [src, setSrc] = useState("Phone call"), [neg, setNeg] = useState(""), [t, setT] = useState("Step deck"), [r, setR] = useState("Unknown")
  const patch = (p: any, msg = "auto") => send({ type: "carrier.update", id: c.id, patch: p }, msg)
  return <div className="card padded">
    <h3>Equipment and evidence</h3>
    <div className="two">
      <label className="field">Dispatcher<input defaultValue={c.dispatcher || ""} onBlur={e => e.target.value !== (c.dispatcher || "") && patch({ dispatcher: e.target.value })} /></label>
      <label className="field">Time zone<select value={c.tz || "ET"} onChange={e => patch({ tz: e.target.value })}>{["AT", "ET", "CT", "MT", "PT"].map(z => <option key={z}>{z}</option>)}</select></label>
      <label className="field">Runs through to<input defaultValue={c.through || ""} placeholder="City, ST" onBlur={e => e.target.value !== (c.through || "") && patch({ through: e.target.value })} /></label>
      <label className="field">Frequency<input defaultValue={c.frequency || ""} onBlur={e => e.target.value !== (c.frequency || "") && patch({ frequency: e.target.value })} /></label>
    </div>
    <h4>Fleet claims</h4><small>What the carrier says it owns. A specific load still needs the truck it offers confirmed.</small>
    {(c.trailers || []).map((tr, i) => <div className="row static" key={i}><span><strong>{tr.type}</strong><small>Ramps {tr.ramps.toLowerCase()} · {tr.units} unit(s)</small></span><button className="text" onClick={() => patch({ trailers: (c.trailers || []).filter((_, k) => k !== i) })}>Remove</button></div>)}
    <div className="sim-actions"><select value={t} onChange={e => setT(e.target.value)} aria-label="Trailer type">{["Step deck", "RGN", "Landoll", "Flatbed", "Double drop"].map(z => <option key={z}>{z}</option>)}</select>
      <select value={r} onChange={e => setR(e.target.value)} aria-label="Ramps">{["Unknown", "Confirmed", "No ramps"].map(z => <option key={z}>{z}</option>)}</select>
      <button className="btn" onClick={() => patch({ trailers: [...(c.trailers || []), { type: t, ramps: r, ramp: r === "Confirmed" ? "Ramps carried" : r, units: 1 }] })}>Add trailer</button></div>
    <h4>Ramp evidence</h4>
    {c.verified ? <div className="inset">{expired(c, now) ? <TriangleAlert size={15} /> : <ShieldCheck size={15} />} Tier {tierOf(c, now)} · {TIER[tierOf(c, now)]}<small>Seen by {c.verified.by} on {fmtTime(c.verified.at)} · {c.verified.source} · {expired(c, now) ? "expired" : "expires " + until(c.verified.expires, now)}</small></div> : <small>No recorded confirmation. Ramps are not assumed.</small>}
    <div className="sim-actions"><select value={src} onChange={e => setSrc(e.target.value)} aria-label="Evidence source">{["Phone call", "Email", "Dispatcher message (written)", "Rate confirmation"].map(z => <option key={z}>{z}</option>)}</select>
      <button className="btn" onClick={() => patch({ verified: { source: src } })}><Check size={14} />Record ramp confirmation</button>{c.verified && <button className="text" onClick={() => patch({ verified: null })}>Clear</button>}</div>
    <h4>Negative evidence</h4>
    {(c.negative || []).map((n, i) => <div className="row static" key={i}><span>{n}</span><button className="text" onClick={() => patch({ negative: (c.negative || []).filter((_, k) => k !== i) })}>Remove</button></div>)}
    <div className="sim-actions"><input value={neg} onChange={e => setNeg(e.target.value)} placeholder="e.g. Ramps not on this lane (dispatcher)" aria-label="Negative evidence" /><button className="btn" disabled={!neg.trim()} onClick={async () => { if (await patch({ negative: [...(c.negative || []), neg.trim()] })) setNeg("") }}>Add</button></div>
  </div>
}

/* Matches for a request, with the reason for each */
export function Matches({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const all = matchCarriers(d, l, now), ok = all.filter(m => !m.excluded), no = all.filter(m => m.excluded)
  const [pick, setPick] = useState<number[]>([]), hold = d.ext!.mail.hold.includes(l.id)
  return <div className="card padded">
    <div className="between"><h3>Carriers that fit · {ok.length}</h3><small>{ref(l.id)} · {lane(l)}</small></div>
    {ok.slice(0, 8).map(m => <label className="matchRow" key={m.c.id}><input type="checkbox" checked={pick.includes(m.c.id)} onChange={e => setPick(e.target.checked ? [...pick, m.c.id] : pick.filter(i => i !== m.c.id))} />
      <span><strong>{m.c.name}</strong> <EvidenceBadge c={m.c} now={now} /><small>{m.reasons.join(" · ")}</small>{m.cautions.map(z => <small className="caution" key={z}>⚠ {z}</small>)}</span><b>{m.score}</b></label>)}
    <div className="sim-actions"><button className="primary" disabled={!pick.length || hold} onClick={async () => { if (await send({ type: "mail.send", request: l.id, carriers: pick }, "auto")) setPick([]) }}><Send size={14} />Send {pick.length || ""} private message{pick.length === 1 ? "" : "s"}</button>
      <button className="btn" onClick={() => setPick(ok.slice(0, 4).map(m => m.c.id))}>Pick the top 4</button></div>
    {!!no.length && <details><summary>{no.length} excluded, with the reason</summary><ul className="why">{no.map(m => <li key={m.c.id}><span>{m.c.name}</span><small>{m.excluded}</small></li>)}</ul></details>}
  </div>
}

/* The truck actually offered for this load, kept apart from the fleet claim */
export function OfferedTruck({ l, d, send }: { l: Load; d: Desk; send: Send }) {
  const x = d.ext!, ac = x.accepts[l.id], c = ac && d.carriers.find(k => k.id === ac.carrier), off = c && (x as any).offered?.[l.id + "-" + c.id]
  const [t, setT] = useState("Step deck"), [r, setR] = useState("Confirmed")
  if (!c) return null
  return <div className="inset"><strong>Truck offered by {c.name}</strong>
    <small>Fleet claim: {(c.trailers || []).map(z => z.type + " (ramps " + z.ramps.toLowerCase() + ")").join(", ") || "none on file"}</small>
    {off ? <small>Offered for this load: {off.trailer} · ramps {String(off.ramps).toLowerCase()}</small> : <small>Not yet confirmed for this load.</small>}
    <div className="sim-actions"><select value={t} onChange={e => setT(e.target.value)} aria-label="Offered trailer">{["Step deck", "RGN", "Landoll", "Flatbed"].map(z => <option key={z}>{z}</option>)}</select>
      <select value={r} onChange={e => setR(e.target.value)} aria-label="Offered ramps">{["Confirmed", "Unknown", "No ramps"].map(z => <option key={z}>{z}</option>)}</select>
      <button className="btn" onClick={() => send({ type: "carrier.offered", request: l.id, carrier: c.id, trailer: t, ramps: r }, "auto")}>Record offered truck</button></div></div>
}

/* Handoff legs: one load, more than one truck */
export function Legs({ l, d, send }: { l: Load; d: Desk; send: Send }) {
  const legs = d.ext!.legs?.[l.id], [city, setCity] = useState(""), a = l.stops[0].city, z = l.stops.at(-1)!.city
  const all = l.units.map((_, i) => i), [edit, setEdit] = useState<Record<number, number[]>>({})
  const shown = legs || [{ from: a, to: z, units: all }]
  const unitsOf = (i: number) => edit[i] || shown[i].units
  const toggle = (i: number, u: number) => setEdit({ ...edit, [i]: unitsOf(i).includes(u) ? unitsOf(i).filter(k => k !== u) : [...unitsOf(i), u].sort() })
  const dirty = Object.keys(edit).length > 0
  return <div className="card padded"><h3>Truck legs</h3>
    <small>One truck by default. Add a handoff city when two carriers split the route. Changing legs creates a new plan revision and retires release, award and acceptance.</small>
    <LegDecks l={l} legs={shown.map((g, i) => ({ ...g, units: unitsOf(i) }))} />
    {legs && l.units.length > 1 && <div role="group" aria-label="Units on each leg">{legs.map((g, i) => <div className="row static" key={i}><span><strong>Leg {i + 1} carries</strong><small>{g.from} → {g.to}</small></span>
      <span className="exc unitpick">{l.units.map((u, k) => <label className="check" key={k}><input type="checkbox" checked={unitsOf(i).includes(k)} onChange={() => toggle(i, k)} />{k + 1} · {u.model}</label>)}</span></div>)}
      {dirty && <div className="sim-actions"><button className="btn" onClick={async () => { if (await send({ type: "plan.legs", id: l.id, legs: legs.map((g, i) => ({ ...g, units: unitsOf(i) })) }, "auto")) setEdit({}) }}>Save units on each leg</button><button className="text" onClick={() => setEdit({})}>Undo</button></div>}</div>}
    <div className="sim-actions"><input value={city} onChange={e => setCity(e.target.value)} placeholder="Handoff city, ST" aria-label="Handoff city" />
      <button className="btn" disabled={!city.trim()} onClick={() => send({ type: "plan.legs", id: l.id, legs: [{ from: a, to: city.trim(), units: all }, { from: city.trim(), to: z, units: all }] }, "auto")}>Split at handoff</button>
      {legs && <button className="text" onClick={() => send({ type: "plan.legs", id: l.id, legs: [{ from: a, to: z, units: all }] }, "auto")}>Back to one truck</button>}</div>
  </div>
}

export function CarrierTimeline({ c, d, now, open }: { c: Carrier; d: Desk; now: number; open?: (id: number) => void }) {
  const [all, setAll] = useState(false), items = carrierTimeline(c, d), shown = all ? items : items.slice(0, 8)
  return <div className="card padded"><div className="between"><h3>History · {items.length}</h3><small>Calls, offers, messages and evidence, newest first</small></div>
    {!items.length && <small>Nothing recorded for this carrier yet. The first call, offer or message will appear here.</small>}
    <ol className="carrierTl">{shown.map((i, k) => <li key={k}><b className="pill">{i.kind}</b><span>{i.text}<small>{fmtTime(i.t)}{i.request ? " · " : ""}{i.request && open ? <button className="text" onClick={() => open(i.request!)}>{ref(i.request)}</button> : i.request ? ref(i.request) : ""}</small></span></li>)}</ol>
    {items.length > 8 && <button className="text" onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all " + items.length}</button>}
  </div>
}
