import { useState } from "react"
import { ref, lane, total, names, stages, codes, meanings } from "../lib/desk"
import type { Desk, Load } from "../lib/desk"
import { obligations } from "../lib/ops"
import { ago, fmtTime } from "../lib/time"
import { Strip } from "./machines"

const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 })
const gp = (l: Load) => (l.quote ? total(l.quote) - l.quote.buy - l.quote.fees : 0)
export function PerformanceDrill({ d, now, open }: { d: Desk; now: number; open: (id: number) => void }) {
  const x = d.ext!, [sel, setSel] = useState("booked")
  const booked = d.loads.filter(l => stages.indexOf(l.stage) >= 2 && l.stage !== "Lost")
  const closed = d.loads.filter(l => l.stage === "Closed")
  const quoted = d.loads.filter(l => l.quote)
  const out = x.mail.outbox, calls = x.dial.calls
  const missed = obligations(x, d, now).filter(o => o.state === "Overdue")
  const esc = x.tasks.filter(t => t.state === "Escalated")
  const tiles: [string, string, string, string][] = [
    ["booked", "Booked or later", String(booked.length), "Quoted work that moved on"],
    ["gp", "Projected GP", money(booked.reduce((s, l) => s + gp(l), 0)) + " CAD", "Sell less buy and extras. Unreconciled."],
    ["closed", "Files closed", String(closed.length), "Reconciled and closed"],
    ["calls", "Calls logged", String(calls.length + d.carriers.reduce((s, c) => s + c.history.length, 0)), "Dialler and carrier history"],
    ["mail", "Carrier messages", String(out.length), out.filter(m => m.state === "Replied").length + " replied · " + out.filter(m => ["Bounced", "Failed"].includes(m.state)).length + " failed"],
    ["inbox", "Inbound email", String(x.mail.inbox.length), x.mail.inbox.filter(m => m.kind === "Exception").length + " in exceptions"],
    ["late", "Needs follow-up", String(missed.length + esc.length), missed.length + " missed calls · " + esc.length + " escalations"],
  ]
  const Row = ({ l, extra }: { l: Load; extra?: string }) => <button className="row" onClick={() => open(l.id)}><Strip units={l.units} mini /><div className="grow">{ref(l.id)} · {l.units[0].model}<small>{lane(l)} · {l.stage}</small></div><span>{extra}</span></button>
  return <>
    <TrendChart d={d} now={now} />
    <div className="stats">{tiles.map(([k, t, v, s]) => <button key={k} className={"card padded stat" + (sel === k ? " on" : "")} aria-pressed={sel === k} onClick={() => setSel(k)}>{t}<h2>{v}</h2><small>{s}</small></button>)}</div>
    <section className="card padded">
      <h2>{tiles.find(t => t[0] === sel)![1]}</h2>
      {sel === "booked" && booked.map(l => <Row key={l.id} l={l} extra={l.quote ? money(total(l.quote)) : ""} />)}
      {sel === "gp" && booked.filter(l => l.quote).map(l => <Row key={l.id} l={l} extra={money(gp(l)) + " GP"} />)}
      {sel === "closed" && closed.map(l => <Row key={l.id} l={l} extra={x.reconciled?.[l.id] ? "Reconciled" : "Closed"} />)}
      {sel === "calls" && <>{calls.slice(0, 30).map(c => { const k = x.dial.contacts.find(z => z.id === c.contact); return <div className="row static" key={c.n}><span><strong>{k?.company} · {c.outcome}</strong><small>{names[c.by]} · {ago(c.t, now)}{c.fields.length ? " · updated " + c.fields.join(", ") : ""}</small></span></div> })}
        {!calls.length && <small>No dialler calls yet. Open the dialler and run a session.</small>}</>}
      {sel === "mail" && out.map(m => <div className="row static" key={m.id}><span><strong>{m.id} · {d.carriers.find(c => c.id === m.carrier)?.name}</strong><small>{ref(m.request)} · {ago(m.t, now)}</small></span><b className={"pill " + m.state}>{m.state}</b></div>)}
      {sel === "inbox" && x.mail.inbox.map(m => <div className="row static" key={m.id}><span><strong>{m.subject}</strong><small>{m.from} · {m.kind}{m.dupes ? " · " + m.dupes + " duplicate(s)" : ""}</small></span></div>)}
      {sel === "late" && <>{missed.map(o => <div className="row static" key={o.request + "-" + o.stop + o.party}><Strip units={(d.loads.find(z => z.id === o.request)?.units || []).filter(u => !o.stop || u.drop === o.stop)} mini /><span><strong>{ref(o.request)} · {o.party} call</strong><small>Due {fmtTime(o.due)}</small></span></div>)}{esc.map(t => <div className="row static" key={t.id}><span><strong>{t.text}</strong><small>{names[t.owner]} → {names[t.escalatedTo || 0]}</small></span></div>)}{!missed.length && !esc.length && <small>Nothing is overdue.</small>}</>}
      {["booked", "gp", "closed", "mail", "inbox", "calls"].includes(sel) && false}
    </section>
    <section className="card padded"><h2>Quotes by readiness</h2>
      {codes.map((c, i) => { const a = d.loads.filter(l => l.code === c); return <div key={c} className="progress"><div className="between"><span>{c} · {meanings[i]}</span><strong>{a.filter(l => l.quote).length} / {a.length}</strong></div><progress max={a.length || 1} value={a.filter(l => l.quote).length} /></div> })}
    </section>
  </>
}

/* Requests received and quotes sent per day. Two counts on one axis; slots 1 and 2 of the validated palette. */
const DAY = 86400000
export function TrendChart({ d, now }: { d: Desk; now: number }) {
  const [table, setTable] = useState(false), [hover, setHover] = useState<number | null>(null)
  const days = 14, start = new Date(now); start.setHours(0, 0, 0, 0); const t0 = start.getTime() - (days - 1) * DAY
  const bucket = (t?: number) => (t && t >= t0 && t < t0 + days * DAY ? Math.floor((t - t0) / DAY) : -1)
  const recv = Array(days).fill(0), quoted = Array(days).fill(0)
  for (const l of d.loads) { const a = bucket(l.created), b = bucket(l.quote?.time); if (a >= 0) recv[a]++; if (b >= 0) quoted[b]++ }
  const max = Math.max(4, ...recv, ...quoted), top = Math.ceil(max / 2) * 2, W = 640, H = 210, L = 28, B = 26, T = 10, pw = W - L - 6, ph = H - B - T, gw = pw / days, bw = Math.min(14, gw / 2 - 3)
  const y = (v: number) => T + ph - (v / top) * ph, label = (i: number) => new Date(t0 + i * DAY).toLocaleDateString("en-CA", { month: "short", day: "numeric" })
  const total = recv.reduce((a, b) => a + b, 0), totalQ = quoted.reduce((a, b) => a + b, 0)
  return <section className="card padded trend">
    <div className="between"><h2>Last 14 days</h2><button className="text" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show as table"}</button></div>
    <div className="legend"><span><i className="sw s1" />Requests received · {total}</span><span><i className="sw s2" />Quotes sent · {totalQ}</span></div>
    {table ? <table className="cmp"><thead><tr><th>Day</th><th>Received</th><th>Quoted</th></tr></thead><tbody>{recv.map((v, i) => <tr key={i}><td>{label(i)}</td><td>{v}</td><td>{quoted[i]}</td></tr>)}</tbody></table>
    : <div className="plot"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Requests received and quotes sent per day over the last 14 days. ${total} received, ${totalQ} quoted.`} onMouseLeave={() => setHover(null)}>
      {Array.from({ length: top / 2 + 1 }, (_, k) => k * 2).map(v => <g key={v}><line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 6} y={y(v) + 4} textAnchor="end" className="tick">{v}</text></g>)}
      {recv.map((v, i) => { const x0 = L + i * gw + gw / 2; return <g key={i}>
        {v > 0 && <path className="s1" d={`M${x0 - bw - 1},${y(0)} v${-(y(0) - y(v))} h${bw} v${y(0) - y(v)} z`} />}
        {quoted[i] > 0 && <path className="s2" d={`M${x0 + 1},${y(0)} v${-(y(0) - y(quoted[i]))} h${bw} v${y(0) - y(quoted[i])} z`} />}
        {(i % 2 === 0 || i === days - 1) && <text x={x0} y={H - 8} textAnchor="middle" className="tick">{label(i)}</text>}
        <rect x={L + i * gw} y={T} width={gw} height={ph} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${label(i)}: ${v} received, ${quoted[i]} quoted`} /></g> })}
    </svg>
      {hover !== null && <div className="tip" style={{ left: `${((L + hover * gw + gw / 2) / W) * 100}%` }}><strong>{label(hover)}</strong><span>{recv[hover]} received</span><span>{quoted[hover]} quoted</span></div>}</div>}
    <small>Counts of sample requests by the day they were received and the day a quote was sent. Real received dates once connected.</small>
  </section>
}
