import { useState } from "react"
import { Check, Upload, Smartphone, Camera, Clock3, ShieldCheck, TriangleAlert, ChevronRight } from "lucide-react"
import { ref, lane, names, missing, active } from "../lib/desk"
import type { Desk, Load } from "../lib/desk"
import { REQUIRED, reconcileIssues, obligations, invoiceCheck } from "../lib/ops"
import { fmtTime, ago, until } from "../lib/time"
import { Strip, Thumb } from "./machines"

type Send = (cmd: any, msg?: string) => Promise<boolean>
const KINDS = (l: Load) => [...new Set([...REQUIRED(l), "Photo set", "Delivery slip", "Other"])]

/* Files for one request: by load, unit and stop, with versions and review */
export function FilesRegistry({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const x = d.ext!, files = x.docs.filter(f => f.request === l.id)
  const [kind, setKind] = useState(KINDS(l)[0]), [target, setTarget] = useState("load"), [amount, setAmount] = useState(""), [vnote, setVnote] = useState("")
  const open = active(l), issues = l.stage === "Delivered" ? reconcileIssues(x, l) : []
  const name = (k: string) => k.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + ref(l.id) + "-v" + ((files.find(f => f.kind === k)?.versions.length || 0) + 1) + ".pdf"
  const tgt = target.startsWith("u") ? { unit: +target.slice(1) } : target.startsWith("s") ? { stop: +target.slice(1) } : {}
  const required = REQUIRED(l)
  return <div className="card padded">
    <div className="between"><h3>Files · {files.length}</h3><small>Sample files. Nothing is uploaded.</small></div>
    <div className="two"><label className="field">Kind<select value={kind} onChange={e => setKind(e.target.value)}>{KINDS(l).map(k => <option key={k}>{k}</option>)}</select></label>
      <label className="field">Belongs to<select value={target} onChange={e => setTarget(e.target.value)}><option value="load">Whole load</option>{l.units.map((u, i) => <option key={i} value={"u" + i}>Unit {i + 1} · {u.model}</option>)}{l.stops.map((s, i) => <option key={i} value={"s" + i}>{i ? "Drop " + i : "Pickup"} · {s.city}</option>)}</select></label></div>
    {kind === "Carrier invoice" && <label className="field">Invoice total (CAD)<input type="number" min="1" step=".01" value={amount} placeholder={l.quote ? "Accepted buy is " + l.quote.buy : "Total on the invoice"} onChange={e => setAmount(e.target.value)} /></label>}
    <div className="sim-actions"><button className="btn" disabled={!open || (kind === "Carrier invoice" && !(+amount > 0))} onClick={async () => { if (await send({ type: "doc.add", request: l.id, kind, name: name(kind), ...(kind === "Carrier invoice" ? { amount: +amount } : {}), ...tgt }, "auto") && kind === "Carrier invoice") setAmount("") }}><Upload size={14} />Simulate receiving a file</button></div>
    {required.map(k => { const f = files.filter(f => f.kind === k)
      return <div className="row static" key={k}><span><strong>{k}</strong><small>{f.length ? f.map(z => "v" + z.versions.length + " · " + z.state + (z.versions[z.versions.length - 1]?.amount !== undefined ? " · CAD " + z.versions[z.versions.length - 1].amount : "")).join(" · ") : l.done.includes(k) ? "Verified" : "Missing"}</small></span>
        <span className="exc">{f.some(z => z.state === "Received" || z.state === "Under review") && f.filter(z => ["Received", "Under review"].includes(z.state)).slice(0, 1).map(z => <span key={z.id} className="exc"><button className="text" onClick={() => send({ type: "doc.review", id: z.id, state: "Approved" }, "auto")}>Approve</button><button className="text" onClick={() => send({ type: "doc.review", id: z.id, state: "Rejected" }, "auto")}>Reject</button></span>)}</span></div> })}
    {files.filter(f => !required.includes(f.kind)).map(f => <div className="row static" key={f.id}>{f.unit !== undefined && l.units[f.unit] ? <Thumb u={l.units[f.unit]} /> : null}<span><strong>{f.kind}{f.unit !== undefined ? " · unit " + (f.unit + 1) : ""}{f.stop !== undefined ? " · stop " + (f.stop + 1) : ""}</strong><small>v{f.versions.length} · {f.versions.at(-1)!.name} · {ago(f.versions.at(-1)!.t, now)} · {f.state}</small></span>
      {["Received", "Under review"].includes(f.state) && <span className="exc"><button className="text" onClick={() => send({ type: "doc.review", id: f.id, state: "Approved" }, "auto")}>Approve</button><button className="text" onClick={() => send({ type: "doc.review", id: f.id, state: "Rejected" }, "auto")}>Reject</button></span>}</div>)}
    {["Booked", "In transit", "Delivered"].includes(l.stage) && <>
      <h3>Actual arrivals</h3>
      {l.stops.map((s, i) => { const t = (x.arrivals || {})[l.id + "-" + i]; return <div className="row static" key={i}><span><strong>{i ? "Drop " + i : "Pickup"} · {s.city}</strong><small>{t ? "Arrived " + fmtTime(t) : "Not recorded"}</small></span>{!t && open && <button className="text" onClick={() => send({ type: "doc.arrival", request: l.id, stop: i }, "auto")}>Record arrival now</button>}</div> })}</>}
    {l.stage === "Delivered" && <>
      <div className="inset">{issues.length ? <><TriangleAlert size={15} /> <ul className="why">{issues.map(i => <li key={i}><span>{i}</span></li>)}</ul></> : x.reconciled?.[l.id] ? <><ShieldCheck size={15} /> Reconciled {ago(x.reconciled[l.id], now)}. You can close the request.</> : <><Check size={15} /> Everything matches. Reconcile to unlock closing.</>}</div>
      {(() => { const iv = invoiceCheck(x, l), v = x.variance?.[l.id]; if (!iv || iv.amount === undefined) return null
        if (iv.ok) return <small>Carrier invoice CAD {iv.amount} matches the accepted buy CAD {iv.expected}.</small>
        if (v && v.amount === iv.amount) return <small><ShieldCheck size={13} /> Difference accepted: {v.note}</small>
        return <div className="inset"><strong>Invoice differs from the accepted buy by CAD {Math.abs(iv.amount - iv.expected)}.</strong>
          <label className="field">Why do you accept it?<input maxLength={300} value={vnote} placeholder="For example, fuel surcharge agreed by phone" onChange={e => setVnote(e.target.value)} /></label>
          <button className="btn" disabled={vnote.trim().length < 10} onClick={async () => { if (await send({ type: "doc.variance", request: l.id, note: vnote }, "auto")) setVnote("") }}>Accept the difference</button></div> })()}
      <button className="primary" disabled={!!issues.length || !!x.reconciled?.[l.id]} onClick={() => send({ type: "doc.reconcile", request: l.id }, "auto")}>Reconcile before close</button></>}
  </div>
}

/* Phone-sized preview of what the carrier would receive. Simulated: nothing is sent. */
export function PhoneTask({ l, d, send }: { l: Load; d: Desk; send: Send }) {
  const s = l.service || { photos: l.units.map(() => "Missing" as const), packet: false, calls: [] }, [i, setI] = useState(0), u = l.units[i]
  const st = s.photos[i] || "Missing"
  return <div className="phoneWrap"><div className="phone" role="group" aria-label="Carrier task preview, phone size">
    <div className="phoneBar"><span>MTX · Carrier task</span><small>Preview</small></div>
    <div className="phoneBody">
      <strong>{ref(l.id)} · {lane(l)}</strong>
      <small>Driver loads and unloads. Blind shipment: do not share pickup, delivery or seller names with the delivery site.</small>
      <div className="phoneUnit"><Thumb u={u} large /><div><b>{i + 1} of {l.units.length} · {u.model}</b><small>{u.stock || "Stock to confirm"} · {u.serial || "Serial to confirm"}</small></div></div>
      <ol className="shots">{["ID plate", "Condition", "Attachments", "Damage", "Loaded on truck"].map(k => <li key={k}><Camera size={14} />{k}</li>)}</ol>
      <button className="primary" disabled={!["Missing", "Retake"].includes(st)} onClick={() => send({ type: "photo", id: l.id, index: i, state: "Submitted" }, "Photo set submitted (sample)")}>{st === "Missing" ? "Submit photo set" : st === "Retake" ? "Retake and submit" : st === "Submitted" ? "Sent · waiting for Matrix" : "Approved"}</button>
      <div className="phoneNav">{l.units.map((_, k) => <button key={k} aria-label={"Unit " + (k + 1)} className={k === i ? "on" : ""} onClick={() => setI(k)}>{k + 1}</button>)}</div>
      <small>Each unit has its own photo set. A retake request lands here.</small>
    </div></div></div>
}

/* Check-call obligations for one request */
export function Obligations({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const list = obligations(d.ext!, d, now).filter(o => o.request === l.id)
  if (!list.length) return <small>Call obligations start once the request is booked.</small>
  return <div className="card padded"><div className="between"><h3>Call obligations · {list.filter(o => o.done).length}/{list.length}</h3><small>Dispatch and driver are called separately for every stop.</small></div>
    {list.map(o => <div className="row static" key={o.stop + o.party}><Strip units={l.units.filter(u => !o.stop || u.drop === o.stop)} mini /><span><strong>{o.party} · {o.stop ? "Drop " + o.stop : "Pickup"} · {l.stops[o.stop].city}</strong><small>{o.done ? "Confirmed" : "Due " + fmtTime(o.due) + " · " + (o.state === "Overdue" ? "overdue" : until(o.due, now))}</small></span>
      <b className={"pill " + (o.state === "Overdue" ? "Failed" : o.done ? "Delivered" : o.state === "Due soon" ? "Uncertain" : "Sent")}>{o.state}</b></div>)}
  </div>
}

/* Cross-request Documents worklist */
export function DocumentsWorklist({ d, now, send, open }: { d: Desk; now: number; send: Send; open: (id: number, tab?: number) => void }) {
  const x = d.ext!, [f, setF] = useState(0)
  const review = x.docs.filter(z => ["Received", "Under review"].includes(z.state))
  const rows = d.loads.filter(l => ["Booked", "In transit", "Delivered"].includes(l.stage)).map(l => ({ l, miss: missing(l), pend: x.docs.filter(z => z.request === l.id && ["Received", "Under review"].includes(z.state)).length, rej: x.docs.filter(z => z.request === l.id && z.state === "Rejected").length, issues: l.stage === "Delivered" ? reconcileIssues(x, l) : [] }))
  const shown = rows.filter(r => f === 0 || (f === 1 && r.pend) || (f === 2 && r.miss.length) || (f === 3 && r.rej))
  return <>
    <div className="tabs">{[["All", rows.length], ["Needs review", rows.filter(r => r.pend).length], ["Missing", rows.filter(r => r.miss.length).length], ["Rejected", rows.filter(r => r.rej).length]].map(([v, n], i) => <button key={v as string} className={i === f ? "on" : ""} onClick={() => setF(i)}>{v}<b>{n}</b></button>)}</div>
    <section className="card">
      {review.slice(0, 6).map(z => { const l = d.loads.find(l => l.id === z.request)!; return <div className="row static" key={z.id}><span><strong>{z.kind} · {ref(z.request)}</strong><small>{z.versions.at(-1)!.name} · v{z.versions.length} · {ago(z.versions.at(-1)!.t, now)}</small></span><span className="exc"><button className="text" onClick={() => send({ type: "doc.review", id: z.id, state: "Approved" }, "auto")}>Approve</button><button className="text" onClick={() => send({ type: "doc.review", id: z.id, state: "Rejected" }, "auto")}>Reject</button></span></div> })}
      {shown.map(({ l, miss, pend, rej, issues }) => <button className="row" key={l.id} onClick={() => open(l.id, 5)}>
        <Strip units={l.units} mini /><div className="grow">{ref(l.id)} · {l.units[0].model}<small>{lane(l)} · {l.stage}</small></div>
        <span>{pend ? pend + " to review" : miss.length ? "Missing: " + miss.join(", ") : issues.length ? issues[0] : x.reconciled?.[l.id] ? "Reconciled" : "Ready to reconcile"}</span><ChevronRight /></button>)}
      {!shown.length && <p className="padded">Nothing in this view.</p>}
    </section>
  </>
}
