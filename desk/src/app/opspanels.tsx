import { Strip } from "./machines"
import { useState } from "react"
import { Check, Copy, RotateCcw, Send, Inbox, FastForward, TriangleAlert, ShieldCheck, Timer, FlaskConical, Clock3 } from "lucide-react"
import { ref, names, lane } from "../lib/desk"
import type { Desk, Load } from "../lib/desk"
import { scenarios } from "../lib/scenarios"
import { guard, revOf } from "../lib/book"
import { leakAudit, SENDERS, previews } from "../lib/ops"
import { fmtTime, ago, until } from "../lib/time"

type Send = (cmd: any, msg?: string) => Promise<boolean>
const hrs = (n: number) => n * 3600000

/* ---------------- Review controls ---------------- */
export function ReviewControls({ d, now, who, send, setWho, focus, detail, view, close }: { d: Desk; now: number; who: number; send: Send; setWho: (n: number) => void; focus: number; detail: number; view: string; close: () => void }) {
  const x = d.ext!, [done, setDone] = useState<Record<string, boolean>>({}), [note, setNote] = useState(""), [copied, setCopied] = useState(false), [msg, setMsg] = useState(x.mail.outbox[0]?.id || "")
  const step = (view + (focus ? " · " + ref(focus) + " tab " + ["Overview", "Sourcing", "Pricing", "Activity", "Machines & deck", "Files", "Check calls"][detail] : ""))
  const report = ["Scenario: " + x.scenario, "Request: " + (focus ? ref(focus) : "none open"), "Step: " + step, "Operator: " + names[who], "Simulated time: " + fmtTime(now), "Note: " + (note || "(none)")].join("\n")
  const copy = async () => { try { await navigator.clipboard.writeText(report) } catch {} setCopied(true); setTimeout(() => setCopied(false), 1800) }
  const bad = x.mail.outbox.filter(m => ["Bounced", "Uncertain", "Failed"].includes(m.state))
  return <>
    <div className="inset"><FlaskConical size={15} /> <span>Everything here is synthetic. Phones, mailboxes, carriers and customs are simulated; no message, call, booking or post leaves this browser.</span></div>
    <h3>Scenario</h3>
    <div className="scn">{scenarios.map(s => <button key={s.name} className={"row" + (x.scenario === s.name ? " highlight" : "")} onClick={async () => { if (await send({ type: "scenario", name: s.name }, "Scenario loaded · " + s.name)) close() }}>
      <span><strong>{s.name}</strong><small>{s.blurb}</small></span><ShieldCheck size={15} /></button>)}</div>
    {(() => { const sc = scenarios.find(z => z.name === x.scenario); if (!sc?.steps) return null
      return <div className="walk" aria-label="Walkthrough"><strong>Walkthrough · {sc.name}</strong>
        <ol>{sc.steps.map((t, i) => <li key={i}><label><input type="checkbox" checked={!!done[sc.name + i]} onChange={e => setDone({ ...done, [sc.name + i]: e.target.checked })} /><span>{t}</span></label></li>)}</ol>
        <small>Expected: {sc.expect}</small></div> })()}
    <h3>Operator</h3>
    <div className="seg wide">{[1, 2].map(n => <button key={n} className={who === n ? "on" : ""} onClick={() => setWho(n)}>{names[n]}</button>)}</div>
    <small>Each browser tab is its own operator. Open a second tab and pick the other one to test two people at once.</small>
    <h3>Simulated time · {fmtTime(now)}</h3>
    <div className="sim-actions">{[["+15 min", 0.25], ["+1 hour", 1], ["+4 hours", 4], ["+1 day", 24], ["+3 days", 72]].map(([l, h]) => <button key={l as string} className="btn" onClick={() => send({ type: "clock", ms: hrs(h as number) }, "Time advanced " + l)}><FastForward size={14} />{l}</button>)}</div>
    <small>Advancing time expires offers and holds, escalates unacknowledged assignments and makes callbacks due. It never starts a call.</small>
    <h3>Inject a failure</h3>
    {x.mail.outbox.length ? <div className="sim-actions">
      <select value={msg} onChange={e => setMsg(e.target.value)} aria-label="Message">{x.mail.outbox.map(m => <option key={m.id} value={m.id}>{m.id} · {ref(m.request)} · {d.carriers.find(c => c.id === m.carrier)?.name} · {m.state}</option>)}</select>
      {["Bounced", "Uncertain", "Failed"].map(a => <button key={a} className="btn" onClick={() => send({ type: "mail.inject", id: msg, action: a }, "auto")}>{a}</button>)}
      <button className="btn" onClick={() => send({ type: "mail.inject", id: msg, action: "retry" }, "auto")}><RotateCcw size={14} />Retry</button></div>
      : <small>Send carrier messages from a request's Sourcing tab first.</small>}
    {!!bad.length && <small>{bad.length} message(s) need attention.</small>}
    <h3>Report this step</h3>
    <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={600} placeholder="What felt right or wrong here?" aria-label="Feedback note" />
    <div className="sim-actions"><button className="btn" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy scenario, request and note"}</button>
      <button className="btn" disabled={!note.trim()} onClick={async () => { if (await send({ type: "feedback", text: note, context: x.scenario + " · " + step }, "Feedback note saved")) setNote("") }}>Save note in this sample</button></div>
    {!!x.feedback.length && <details><summary>{x.feedback.length} saved note(s)</summary><ul className="why">{x.feedback.slice(0, 8).map((f, i) => <li key={i}><span>{f}</span></li>)}</ul></details>}
    <div className="sim-actions"><button className="btn" onClick={() => send({ type: "scenario", name: x.scenario }, "Scenario restarted")}><RotateCcw size={14} />Restart scenario</button>
      <button className="text" onClick={() => send({ type: "reset" }, "Sample records reset")}>Reset everything</button></div>
  </>
}

/* ---------------- Automation: email, outbox, activity ---------------- */
const samples = [
  { label: "Andrew · 1/3 request", from: "andrew@lyon-sample.invalid", subject: "Quote request 1/3 · JLG 600S", body: "Please quote one JLG 600S from Erie, PA to Edmonton, AB. 1/3, ready to go." },
  { label: "Andrew · 2/3 request", from: "andrew@lyon-sample.invalid", subject: "Quote 2/3 · Skyjack SJ7135RT", body: "Need a price on one Skyjack SJ7135RT from Buffalo, NY to Regina, SK. 2/3, waiting on payment." },
  { label: "Unknown sender", from: "someone@unknown-sample.invalid", subject: "Machine move", body: "from Dayton, OH to Toronto, ON" },
  { label: "No route in body", from: "andrew@lyon-sample.invalid", subject: "Question about a move", body: "Can you call me when you get a chance?" },
]
export function Automation({ d, now, send, open }: { d: Desk; now: number; send: Send; open: (id: number) => void }) {
  const x = d.ext!, [tab, setTab] = useState(0), [s, setS] = useState(0), [from, setFrom] = useState(samples[0].from), [subject, setSubject] = useState(samples[0].subject), [body, setBody] = useState(samples[0].body)
  const [mid, setMid] = useState("<sim-" + (x.mail.inbox.length + 1) + "@lyon-sample.invalid>"), [attach, setAttach] = useState(0)
  const pick = (i: number) => { setS(i); setFrom(samples[i].from); setSubject(samples[i].subject); setBody(samples[i].body) }
  const leaks = leakAudit(x, d), exc = x.mail.inbox.filter(m => m.kind === "Exception")
  const live = d.loads.filter(l => !["Closed", "Lost"].includes(l.stage))
  return <>
    <div className="tabs" role="tablist">{["Inbound email", "Carrier outbox", "Activity", "People"].map((v, i) => <button key={v} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{v}{i === 0 && !!exc.length && <b>{exc.length}</b>}{i === 1 && !!x.mail.outbox.length && <b>{x.mail.outbox.length}</b>}</button>)}</div>
    {tab === 0 && <>
      <div className="inset"><Inbox size={15} /> <span>Simulated mailbox. Andrew's requests would arrive at the Lyon address; here you write them yourself. Messages are matched by ID, so sending the same ID twice creates one draft.</span></div>
      <label className="field">Start from<select value={s} onChange={e => pick(+e.target.value)}>{samples.map((v, i) => <option key={v.label} value={i}>{v.label}</option>)}</select></label>
      <div className="two"><label className="field">From<input value={from} onChange={e => setFrom(e.target.value)} /></label><label className="field">Message ID<input value={mid} onChange={e => setMid(e.target.value)} /></label></div>
      <label className="field">Subject<input value={subject} onChange={e => setSubject(e.target.value)} /></label>
      <label className="field">Body<textarea value={body} onChange={e => setBody(e.target.value)} /></label>
      <div className="sim-actions"><button className="primary" onClick={async () => { if (await send({ type: "mail.inbound", messageId: mid, from, subject, body }, "auto")) setMid("<sim-" + (x.mail.inbox.length + 2) + "@lyon-sample.invalid>") }}><Send size={14} />Simulate arrival</button>
        <button className="btn" onClick={() => send({ type: "mail.inbound", messageId: mid, from, subject, body }, "auto")}>Send the same ID again</button></div>
      <h3>Received</h3>
      {!x.mail.inbox.length && <small>No messages yet.</small>}
      {x.mail.inbox.slice(0, 12).map(m => <div className="row static" key={m.id}><span><strong>{m.subject}</strong><small>{m.from} · {ago(m.t, now)} · {m.kind}{m.request ? " · " + ref(m.request) : ""}{m.dupes ? " · " + m.dupes + " duplicate(s) ignored" : ""}{m.reason ? " · " + m.reason : ""}</small></span>
        {m.request ? <button className="text" onClick={() => open(m.request!)}>Open</button> : m.kind === "Exception" ? <span className="exc">
          <select value={attach || ""} onChange={e => setAttach(+e.target.value)} aria-label="Attach to request"><option value="">Attach to…</option>{live.map(l => <option key={l.id} value={l.id}>{ref(l.id)}</option>)}</select>
          <button className="text" disabled={!attach} onClick={() => send({ type: "mail.exception", messageId: m.id, action: "attach", request: attach }, "auto")}>Attach</button>
          <button className="text" onClick={() => send({ type: "mail.exception", messageId: m.id, action: "dismiss" }, "auto")}>Dismiss</button></span> : null}</div>)}
    </>}
    {tab === 1 && <>
      <div className={"inset"}>{leaks.length ? <><TriangleAlert size={15} /> {leaks.join("; ")}</> : <><ShieldCheck size={15} /> Recipient check passed: every message has one recipient and names no other carrier.</>}</div>
      {!x.mail.outbox.length && <small>No carrier messages yet. Open a request, go to Sourcing and choose carriers to message.</small>}
      {x.mail.outbox.map(m => { const c = d.carriers.find(c => c.id === m.carrier); return <div className="row static" key={m.id}><span><strong>{m.id} · {c?.name}</strong><small>To {m.to} · {m.thread} · attempt {m.attempts} · {ago(m.t, now)}{m.note ? " · " + m.note : ""}{m.reply ? " · Reply: " + m.reply : ""}</small></span>
        <span className="exc"><b className={"pill " + m.state}>{m.state}</b>
          {["Bounced", "Uncertain", "Failed"].includes(m.state) && <button className="text" onClick={() => send({ type: "mail.inject", id: m.id, action: "retry" }, "auto")}>Retry</button>}
          {m.state === "Uncertain" && <button className="text" onClick={() => send({ type: "mail.inject", id: m.id, action: "reconcile", result: "delivered" }, "auto")}>Mark delivered</button>}
          {["Sent", "Delivered"].includes(m.state) && <button className="text" onClick={() => send({ type: "mail.inject", id: m.id, action: "reply", text: "We can do it. Ramps confirmed. $3,400 CAD, pickup Thursday." }, "auto")}>Simulate reply</button>}
          {["Sent", "Delivered", "Queued"].includes(m.state) && <button className="text" onClick={() => send({ type: "mail.inject", id: m.id, action: "optout" }, "auto")}>Simulate opt-out</button>}</span></div> })}
    </>}
    {tab === 2 && <>
      <div className="inset"><Timer size={15} /> <span>Every command is recorded here with the simulated time it ran. Nothing in this list left the browser.</span></div>
      {x.log.slice(0, 40).map(e => <div className="row static" key={e.n}><span><strong>{e.summary}</strong><small>{fmtTime(e.t)} · {names[e.actor]} · {e.type}</small></span></div>)}
      {!x.log.length && <small>Nothing yet.</small>}
    </>}
    {tab === 3 && <>
      <h3>Matrix</h3>
      {[1, 2].map(n => <div className="row static" key={n}><span><strong>{names[n]}</strong><small>{n === 1 ? "Leonard · freight broker · owns quotes and bookings" : "John · carrier sourcing · owns calls and carrier outreach"}</small></span></div>)}
      <h3>Known senders (sample)</h3>
      {Object.entries(SENDERS).map(([a, n]) => <div className="row static" key={a}><span><strong>{n}</strong><small>{a}</small></span></div>)}
      <small>Real Lyon and Andrew accounts are not part of this review build.</small>
    </>}
  </>
}

/* ---------------- Booking readiness (Pricing tab) ---------------- */
export function BookingPanel({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const x = d.ext!, rev = revOf(x, l.id), why = guard(d, l, now)
  const rel = x.releases[l.id], aw = x.awards[l.id], ac = x.accepts[l.id], bd = (x as any).border?.[l.id]
  const [f, setF] = useState({ scac: "", pars: "", poe: "" })
  const cur = (r?: { rev: number }) => (r && r.rev === rev ? "Recorded" : r ? "Out of date" : "Not recorded")
  const mine = x.revisions.filter(r => r.request === l.id)
  return <div className="card padded">
    <div className="between"><h3>Booking readiness</h3><small>Plan revision {rev}</small></div>
    <div className="gate">
      <div><span>1/3 release</span><b>{cur(rel)}</b><button className="text" disabled={l.code !== "1/3"} onClick={() => send({ type: "plan.release", id: l.id }, "auto")}>Record</button></div>
      <div><span>Lyon award</span><b>{cur(aw)}</b><button className="text" disabled={l.stage !== "Quote sent"} onClick={() => send({ type: "plan.award", id: l.id }, "auto")}>Record</button></div>
      <div><span>Carrier acceptance</span><b>{cur(ac)}</b><button className="text" disabled={!l.quote} onClick={() => send({ type: "plan.accept", id: l.id }, "auto")}>Record</button></div>
      {l.border && <div><span>Border plan</span><b>{bd ? cur(bd) : "Not recorded"}</b></div>}
    </div>
    <small>Release, award and acceptance are separate and can arrive in any order. Changing the plan retires all three.</small>
    {l.border && <div className="two"><label className="field">SCAC<input value={f.scac} onChange={e => setF({ ...f, scac: e.target.value })} /></label><label className="field">PARS<input value={f.pars} onChange={e => setF({ ...f, pars: e.target.value })} /></label>
      <label className="field">Port of entry<input value={f.poe} onChange={e => setF({ ...f, poe: e.target.value })} /></label><button className="btn" onClick={() => send({ type: "plan.border", id: l.id, ...f }, "auto")}>Save border plan</button></div>}
    {why.length ? <div className="inset"><strong>Booking is blocked</strong><ul className="why">{why.map(w => <li key={w}><span>{w}</span></li>)}</ul></div> : <div className="inset"><Check size={15} /> Every booking check passes for revision {rev}.</div>}
    {mine.length > 0 && <details><summary>Plan revisions ({mine.length})</summary><ul className="why">{mine.map(r => <li key={r.rev}><span>Revision {r.rev} · {r.summary}</span><small>{fmtTime(r.t)}</small></li>)}</ul></details>}
  </div>
}

/* ---------------- Carrier messaging (Sourcing tab) ---------------- */
export function CarrierMessages({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const x = d.ext!, hold = x.mail.hold.includes(l.id), sent = x.mail.outbox.filter(m => m.request === l.id)
  return <div className="card padded">
    <div className="between"><h3>Carrier messages</h3><label className="check"><input type="checkbox" checked={hold} onChange={e => send({ type: "mail.hold", id: l.id, on: e.target.checked }, "auto")} />Hold outreach</label></div>
    <small>One private message and thread per dispatcher. Nobody sees another carrier's name. Simulated only.</small>
    {!sent.length && <small>Choose carriers in the list above, then send.</small>}
    {sent.map(m => <div className="row static" key={m.id}><span><strong>{d.carriers.find(c => c.id === m.carrier)?.name}</strong><small>{m.id} · attempt {m.attempts} · {ago(m.t, now)}{m.note ? " · " + m.note : ""}</small></span><b className={"pill " + m.state}>{m.state}</b></div>)}
  </div>
}

/* ---------------- Notices ---------------- */
export function Notices({ d, now, who, send, open }: { d: Desk; now: number; who: number; send: Send; open: (id: number) => void }) {
  const x = d.ext!, mine = x.notices.filter(n => n.to === who), tasks = x.tasks.filter(t => (t.owner === who && ["Open", "Escalated"].includes(t.state)) || (t.escalatedTo === who && t.state === "Escalated"))
  return <>
    {tasks.map(t => <div className="row static" key={t.id}>{d.loads.find(l => l.id === t.request) && <Strip units={d.loads.find(l => l.id === t.request)!.units} mini />}<span><strong>{t.text}</strong><small>{t.state === "Escalated" ? (t.escalatedTo === who ? "Escalated to you" : "Overdue · escalated to " + names[t.escalatedTo!]) : "Due " + until(t.due, now)} · {names[t.owner]}</small></span>
      <span className="exc"><button className="text" onClick={() => open(t.request)}>Open</button><button className="text" onClick={() => send({ type: "task.ack", id: t.id }, "Acknowledged")}>Acknowledge</button></span></div>)}
    {mine.slice(0, 8).map(n => <div className="row static" key={n.id}><span><strong>{n.text}</strong><small>{ago(n.t, now)}{n.read ? "" : " · new"}</small></span></div>)}
    {!tasks.length && !mine.length && <small>No tasks or notifications for you.</small>}
    {!!mine.some(n => !n.read) && <button className="text" onClick={() => send({ type: "notice.read" }, "")}>Mark all read</button>}
  </>
}

/* ---------------- Quote history and plan compare ---------------- */
const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 })
export function RevisionPanel({ l, d, now }: { l: Load; d: Desk; now: number }) {
  const x = d.ext!, qs = x.quotes?.[l.id] || [], revs = x.revisions.filter(r => r.request === l.id)
  const [a, setA] = useState(0), [b, setB] = useState(Math.max(0, revs.length - 1))
  const A = revs[a]?.snap, B = revs[b]?.snap
  const row = (k: string, f: (s: any) => string) => { const u = A ? f(A) : "", v = B ? f(B) : ""; return { k, u, v, diff: u !== v } }
  const rows = A && B ? [row("Priority", s => s.code), row("Cross-border", s => s.border ? "Yes" : "No"), row("Route", s => s.stops.join(" → ")), row("Units", s => s.units.map((u: any) => u.model + (u.size ? " " + u.size.length + " in" : " (length unknown)")).join(" + ")), row("Weight (lb)", s => s.units.map((u: any) => u.weight || "—").join(" + ")), row("Trailer", s => s.layout ? s.layout.profile + " · " + s.layout.usable + " in usable" : "Not set"), row("Legs", s => s.legs || "Single truck")] : []
  return <div className="card padded">
    <div className="between"><h3>Quote history · {qs.length}</h3><small>Every quote is kept</small></div>
    {!qs.length && <small>No quote recorded yet.</small>}
    {qs.map(q => <div className="row static" key={q.n}><span><strong>Quote {q.n} · {money(q.sell)} CAD</strong><small>Buy {money(q.buy)} + extras {money(q.fees)} · {q.method === "Margin %" ? q.target + "% margin" : money(q.target) + " GP"} · {d.carriers.find(c => c.id === q.carrier)?.name || "carrier"} · plan revision {q.plan} · {ago(q.t, now)} · {q.basis}</small></span>
      <b className={"pill " + (q.state === "Current" ? "Delivered" : q.state === "Expired" ? "Failed" : "")}>{q.state === "Expired" ? "Expired: plan changed" : q.state}</b></div>)}
    {revs.length > 1 && <>
      <h3>Compare plan revisions</h3>
      <div className="two"><label className="field">From<select value={a} onChange={e => setA(+e.target.value)}>{revs.map((r, i) => <option key={i} value={i}>Rev {r.rev} · {r.summary.slice(0, 40)}</option>)}</select></label>
        <label className="field">To<select value={b} onChange={e => setB(+e.target.value)}>{revs.map((r, i) => <option key={i} value={i}>Rev {r.rev} · {r.summary.slice(0, 40)}</option>)}</select></label></div>
      <table className="cmp"><thead><tr><th></th><th>Rev {revs[a]?.rev}</th><th>Rev {revs[b]?.rev}</th></tr></thead><tbody>{rows.map(r => <tr key={r.k} className={r.diff ? "diff" : ""}><th>{r.k}</th><td>{r.u}</td><td>{r.v}</td></tr>)}</tbody></table>
      <small>Changed rows are highlighted. Revisions are never edited after they are saved.</small></>}
  </div>
}

/* ---------------- People and previews (Overview tab) ---------------- */
export function PeoplePreviews({ l, d, now, send }: { l: Load; d: Desk; now: number; send: Send }) {
  const x = d.ext!, pe = x.people?.[l.id] || { backup: 0, client: "", andrew: "andrew@lyon-sample.invalid", lyonRep: "" }
  const [client, setClient] = useState(pe.client), [rep, setRep] = useState(pe.lyonRep), [k, setK] = useState(0)
  const P = previews(d, l, now), keys = Object.keys(P), cur = P[keys[Math.min(k, keys.length - 1)]]
  return <div className="card padded">
    <h3>People on this request</h3>
    <div className="two">
      <label className="field">Owner<input value={l.owner ? names[l.owner] : "Unassigned"} readOnly /></label>
      <label className="field">Backup<select value={pe.backup} onChange={e => send({ type: "people", id: l.id, backup: +e.target.value }, "auto")}><option value={0}>None</option>{[1, 2].filter(n => n !== l.owner).map(n => <option key={n} value={n}>{names[n]}</option>)}</select></label>
      <label className="field">Lyon logistics (Andrew)<input value={pe.andrew} readOnly /></label>
      <label className="field">Lyon sales rep<input value={rep} placeholder="Name" onChange={e => setRep(e.target.value)} onBlur={() => rep !== pe.lyonRep && send({ type: "people", id: l.id, lyonRep: rep }, "auto")} /></label>
      <label className="field">Client contact<input value={client} placeholder="name@client-sample.invalid" onChange={e => setClient(e.target.value)} onBlur={() => client !== pe.client && send({ type: "people", id: l.id, client }, "auto")} /></label>
    </div>
    <small>Andrew, the requester and the client contact are separate people. Only sample addresses are accepted in this build.</small>
    <h3>What each person would receive</h3>
    <div className="seg wrapseg">{keys.map((n, i) => <button key={n} className={i === k ? "on" : ""} onClick={() => setK(i)}>{n}</button>)}</div>
    <div className="mailprev"><div><small>To</small> {cur.to}</div><div><small>Subject</small> {cur.subject}</div><pre>{cur.body}</pre><small>{cur.note}</small></div>
  </div>
}
