import { useEffect, useRef, useState } from "react"
import { PhoneCall, Pause, Play, Check, Square, PhoneOff, Users, FlaskConical } from "lucide-react"
import { ref, names } from "../lib/desk"
import type { Desk, Command } from "../lib/desk"
import { SCENARIOS, WRAP_OUTCOMES, proposals, queueFor, whyNot, inWindow, who as whoName, HOUR } from "../lib/ops"
import type { Contact } from "../lib/ops"
import { localLabel, zonedToUtc, fmtTime } from "../lib/time"

type Send = (cmd: any, msg?: string) => Promise<boolean>
type Props = { d: Desk; now: number; actor: number; send: Send; quiet: (cmd: any) => Promise<void>; back: () => void }
const PHASES = ["ready", "reserved", "ringing", "connected", "wrap-up", "saved"]
const label: Record<string, string> = { ready: "Ready", reserved: "Reserved", ringing: "Ringing", connected: "Connected", "wrap-up": "Wrap-up", saved: "Saved" }

export default function Dialler({ d, now, actor, send, quiet, back }: Props) {
  const x = d.ext!, dial = x.dial, s = dial.sessions[actor]
  const other = dial.sessions[actor === 1 ? 2 : 1]
  const c = s?.current !== undefined ? dial.contacts.find(k => k.id === s.current) : undefined
  const [out, setOut] = useState("Spoke"), [note, setNote] = useState(""), [acc, setAcc] = useState<Record<string, boolean>>({})
  const [cbWhen, setCbWhen] = useState(""), [cbTz, setCbTz] = useState("ET"), [saving, wait] = useState(false), [request, setRequest] = useState(0)
  const phase = s?.phase || "ready", status = s?.status || "idle"
  const sendRef = useRef(quiet); sendRef.current = quiet
  // Timers only run while this view is open and visible. Leaving pauses the session.
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) sendRef.current({ type: "dial.poll" }) }, 450)
    return () => clearInterval(id)
  }, [])
  const live = useRef<any>(null); live.current = { status, phase }
  useEffect(() => () => { const v = live.current; if (v.status === "running" && ["ready", "reserved", "ringing", "saved"].includes(v.phase)) sendRef.current({ type: "dial.pause" }) }, [])
  useEffect(() => { if (phase === "wrap-up" && s?.sysOutcome) setOut(s.sysOutcome === "Failed" ? "Failed" : s.sysOutcome) ; if (phase === "connected") setOut("Spoke") }, [phase, c?.id, s?.sysOutcome])
  useEffect(() => { setNote(""); setAcc({}); if (c) setCbTz(c.tz) }, [c?.id])

  const q = queueFor(dial, now, actor)
  const reasons: Record<string, number> = {}
  for (const k of dial.contacts) if (!q.includes(k)) { const r = whyNot(k, now, dial, actor) || "Other"; const g = r.startsWith("Reserved") ? "Held by the other operator" : r.startsWith("Outside") ? "Outside calling hours" : r; reasons[g] = (reasons[g] || 0) + 1 }
  const props = c && out === "Spoke" ? proposals(note, c) : []
  const run = async (cmd: any, msg: string) => { wait(true); const ok = await send(cmd, msg); wait(false); return ok }
  const wrap = async (outcome = out) => {
    const cbAt = outcome === "Callback" ? zonedToUtc(cbWhen, cbTz) : 0
    const ok = await run({ type: "dial.wrap", outcome, note, accept: props.filter(p => acc[p.field]).map(p => p.field), callbackAt: cbAt, callbackTz: cbTz }, "auto")
    if (ok) { setNote(""); setAcc({}) }
  }
  const total = dial.contacts.length, done = s?.saved || 0
  const inCall = ["reserved", "ringing", "connected", "wrap-up"].includes(phase)
  const needsSave = ["connected", "wrap-up"].includes(phase)
  const loads = d.loads.filter(l => l.code === "1/3" && l.stage === "Sourcing")

  return <div className="split sim">
    <section className="card">
      <div className="padded sim-body">
        <div className="between"><h3>Session queue</h3><strong>{done} saved</strong></div>
        <progress value={Math.min(done, total)} max={Math.max(q.length + done, 1)} aria-label="Calls saved" />
        <small>{q.length} eligible now · {total} contacts in the practice database</small>
        <details><summary>Why {total - q.length} are not eligible</summary>
          <ul className="why">{Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}><span>{k}</span><strong>{v}</strong></li>)}</ul></details>
        {other && other.status !== "idle" && <div className="inset"><Users size={15} /> <span>{whoName(other.owner)} is {other.status}{other.current ? " · holding " + (dial.contacts.find(k => k.id === other.current)?.company || "") : ""}</span></div>}
      </div>
      <div className="sim-list">{q.slice(0, 40).map((k, i) => <div className={"row " + (c?.id === k.id ? "highlight" : "")} key={k.id}>
        <span><strong>{k.company}</strong><small>{k.name} · {localLabel(now, k.tz)} · {k.state === "Callback" ? "Callback due" : k.attempts ? k.attempts + " attempt(s)" : "Not called"}</small></span>
        {c?.id === k.id ? <PhoneCall size={17} /> : i === 0 && !c ? <small>Next</small> : null}</div>)}
        {!q.length && <p className="padded">Nobody is eligible. Advance simulated time from Review controls, or reset contacts.</p>}</div>
    </section>
    <section className="card padded sim-body">
      <div className="between"><span className="sim-mode"><FlaskConical size={13} /> Simulated calls · no telephone</span>
        <span className="sim-phase" aria-live="polite"><i className={phase === "connected" ? "green" : ""} />{status === "running" || inCall ? label[phase] : status === "idle" ? "Not started" : status[0].toUpperCase() + status.slice(1)}</span></div>
      <ol className="phases" aria-label="Call state">{PHASES.map(p => <li key={p} className={p === phase && status !== "idle" ? "on" : ""}>{label[p]}</li>)}</ol>
      {s?.lastResult && !c && <p role="status">{s.lastResult}</p>}
      <Handset c={c} phase={phase} status={status} now={now} since={s?.phaseAt || now} sys={s?.sysOutcome} />
      {c ? <>
        <div><h2>{c.company}</h2><small>{c.name} · {c.phone} · {localLabel(now, c.tz)} local {inWindow(c, now) ? "" : "· outside hours"}</small></div>
        <div className="inset"><strong>Can you take a single lift as a partial?</strong>
          <span>Confirm a step deck with ramps, driver handling, the last city served directly and the next available truck.</span>
          <small>On file · Ramps {c.ramps.toLowerCase()} · Partials {c.partial.toLowerCase()} · {c.attempts} attempt(s)</small></div>
      </> : <div><h2>{status === "idle" ? "Ready to start" : status === "finished" ? "Queue finished" : "No contact reserved"}</h2><small>Each contact is reserved for one operator at a time. Nothing dials in the background.</small></div>}
      <div className="two">
        <label className="field">Purpose<select value={request} disabled={inCall || status === "running"} onChange={e => setRequest(+e.target.value)}>
          <option value={0}>Carrier development</option>{loads.map(l => <option key={l.id} value={l.id}>{ref(l.id)} · {l.units[0].model}</option>)}</select></label>
        <label className="field">Practice outcome for the next call<select value={s?.scenario || "Dispatcher answers"} disabled={phase === "ringing"} onChange={e => send({ type: "dial.scenario", value: e.target.value }, "")}>
          {SCENARIOS.map(v => <option key={v}>{v}</option>)}</select></label>
      </div>
      {!inCall && <div className="sim-actions">
        {status === "paused" || status === "stopped" ? <button className="primary" onClick={() => run({ type: "dial.resume" }, "auto")}><Play />Resume session</button>
          : <button className="primary" disabled={saving || !q.length} onClick={() => run({ type: "dial.start", request: request || undefined }, "auto")}><Play />{done ? "Start another session" : "Start session"}</button>}
        {status === "running" && <button className="btn" onClick={() => run({ type: "dial.next" }, "auto")}>Reserve next</button>}
      </div>}
      {phase === "reserved" && <div className="sim-actions"><button className="primary" onClick={() => run({ type: "dial.ring" }, "auto")}><PhoneCall />Call now</button>
        <button className="btn" onClick={() => run({ type: "dial.pause" }, "auto")}><Pause />Pause</button><button className="text" onClick={() => run({ type: "dial.stop" }, "auto")}><Square size={13} />Stop</button></div>}
      {phase === "ringing" && <div className="sim-actions"><span>Ringing…</span><button className="btn" onClick={() => run({ type: "dial.pause" }, "auto")}><Pause />Pause</button><button className="text" onClick={() => run({ type: "dial.stop" }, "auto")}>Stop</button></div>}
      {needsSave && c && <>
        {phase === "wrap-up" && s?.sysOutcome && <p role="status"><PhoneOff size={14} /> The simulator reports: {s.sysOutcome}. Confirm and save.</p>}
        <label className="field">Outcome<select value={out} onChange={e => { setOut(e.target.value); setAcc({}) }}>{WRAP_OUTCOMES.map(v => <option key={v}>{v}</option>)}</select></label>
        <div className="between"><strong>Call notes</strong><button className="text" onClick={() => setNote("Has no ramps now. Takes partials. Runs this lane weekly. Confirm trailer and timing per load.")}>Use sample notes</button></div>
        <textarea value={note} maxLength={1000} aria-label="Call notes" placeholder="What did the dispatcher say?" onChange={e => { setNote(e.target.value); setAcc({}) }} />
        {out === "Callback" && <div className="two"><label className="field">Call back on<input type="datetime-local" value={cbWhen} onChange={e => setCbWhen(e.target.value)} /></label>
          <label className="field">Time zone<select value={cbTz} onChange={e => setCbTz(e.target.value)}>{["AT", "ET", "CT", "MT", "PT"].map(z => <option key={z}>{z}</option>)}</select></label>
          <small>{Number.isNaN(zonedToUtc(cbWhen, cbTz)) ? "Pick a date and time in the dispatcher's zone." : zonedToUtc(cbWhen, cbTz) <= now ? "That time has passed." : "Due " + fmtTime(zonedToUtc(cbWhen, cbTz)) + (cbTz === c.tz ? "" : " · " + localLabel(zonedToUtc(cbWhen, cbTz), c.tz) + " for them")}</small></div>}
        {out === "Spoke" && <div className="inset"><strong>Suggested profile changes</strong>
          {!props.length && <small>No ramp or partial statement found in the note. Nothing will change.</small>}
          {props.map(p => <div key={p.field} className="review"><span><b>{p.field === "partial" ? "Partials" : "Ramps"}</b> {p.old} → <b>{p.next}</b><small>Heard: “{p.phrase}”</small></span>
            <span className="seg"><button className={acc[p.field] === true ? "on" : ""} onClick={() => setAcc({ ...acc, [p.field]: true })}>Accept</button><button className={acc[p.field] !== true ? "on" : ""} onClick={() => setAcc({ ...acc, [p.field]: false })}>Reject</button></span></div>)}</div>}
        {out === "Do not contact" && <strong>Saving suppresses this carrier everywhere and pauses the session.</strong>}
        <div className="sim-actions"><button className="primary" disabled={saving || (out === "Spoke" && !note.trim()) || (out === "Callback" && !(zonedToUtc(cbWhen, cbTz) > now))} onClick={() => wrap()}><Check />{out === "Do not contact" ? "Suppress & pause" : s?.auto ? "Save & call next" : "Save call"}</button>
          <button className="btn" onClick={() => run({ type: "dial.pause" }, "auto")}><Pause />Pause</button>
          {phase === "connected" && out !== "Do not contact" && <button className="text" onClick={() => { setOut("Do not contact"); if (!note) setNote("Dispatcher asked not to be contacted.") }}>Do not contact</button>}</div></>}
      <label className="check"><input type="checkbox" checked={s?.auto ?? true} onChange={e => send({ type: "dial.auto", value: e.target.checked }, "")} />Reserve the next contact after saving</label>
      {!!x.dial.calls.length && <details open><summary>Recent calls</summary><ul className="why">{x.dial.calls.slice(0, 6).map(k => {
        const kc = dial.contacts.find(z => z.id === k.contact); return <li key={k.n}><span>{kc?.company} · {k.outcome}{k.fields.length ? " · updated " + k.fields.join(", ") : ""}</span><small>{names[k.by]}</small></li> })}</ul></details>}
      <small>No telephone connection. Only practice records change. A reload pauses the session and never starts a call.</small>
      <button className="text" onClick={back}>Back to queue</button>
    </section></div>
}

function Handset({ c, phase, status, now, since, sys }: { c?: Contact; phase: string; status: string; now: number; since: number; sys?: string }) {
  const secs = Math.max(0, Math.floor((now - since) / 1000)), mm = String(Math.floor(secs / 60)).padStart(2, "0") + ":" + String(secs % 60).padStart(2, "0")
  const screen = !c ? (status === "idle" ? "Ready" : status === "finished" ? "Queue finished" : "Paused") : phase === "reserved" ? "Ready to call" : phase === "ringing" ? "Calling…" : phase === "connected" ? "Connected " + mm : phase === "wrap-up" ? (sys || "Call ended") : "Saved"
  return <div className="handset" aria-label="Simulated handset"><div className="hsScreen"><small>{c ? c.phone : "No contact"}</small><strong>{c ? c.name : "—"}</strong><span className={phase === "connected" ? "on" : phase === "ringing" ? "ring" : ""}>{screen}</span></div>
    <div className="hsKeys">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map(k => <i key={k}>{k}</i>)}</div><small>Practice handset. It cannot place a real call.</small></div>
}
