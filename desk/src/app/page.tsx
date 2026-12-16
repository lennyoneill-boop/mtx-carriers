"use client"
import { useState, useEffect, useRef, ReactNode } from "react"
import {
  PanelLeft,
  BookOpen,
  Search,
  Bell,
  Plus,
  List,
  Columns3,
  SlidersHorizontal,
  ClipboardList,
  Truck,
  PhoneCall,
  Files,
  ChartNoAxesCombined,
  ChartColumn,
  Settings,
  ChevronRight,
  ChevronDown,
  X,
  Check,
  MapPin,
  ArrowRight,
  Ellipsis,
  UserPlus,
  Phone,
  Mail,
  Clock3,
  Flag,
  FileCheck2,
  Sun,
  Moon,
  Download,
  RefreshCw,
  Trash2,
  Pencil,
  CircleHelp,
  AlertCircle,
  ChevronsUpDown,
  ArrowUpDown,
  Building2,
  Calculator,
  Route,
  CircleCheck,
} from "lucide-react"
import { exchange, subscribe, announce, operator, clock, prefs } from "../lib/store"
import type { Snapshot } from "../lib/store"
import { lastSummary } from "../lib/engine"
import {
  active,
  apply,
  Carrier,
  Command,
  Desk,
  Load,
  Plan,
  Profile,
  Offer,
  Rate,
  Quote,
  stages,
  names,
  codes,
  meanings,
  ref,
  ramps,
  checks,
  preflight,
  deliveryCheck,
  missing,
  next,
  eligibility,
  needed,
  ranked,
  extract,
  outcomes,
  cad,
  lane,
  total,
  sample,
  hour,
  valid,
  completePlan,
  rateKind,
  rateCad,
  rateFlags,
} from "../lib/desk"
import Dialler from "./dialler"
import { CarrierTimeline, CarrierCapabilities, Matches, OfferedTruck, EvidenceBadge, Legs } from "./carrierpanels"
import { PerformanceDrill } from "./perfpanel"
import { FilesRegistry, PhoneTask, Obligations, DocumentsWorklist } from "./docspanels"
import { ReviewControls, Automation, BookingPanel, RevisionPanel, PeoplePreviews, CarrierMessages, Notices } from "./opspanels"
import { Machine } from "./equipment"
import { LaneRates } from "./ratespanel"
import {Thumb, Strip, CompactRig, MachineEditor, Library, PlanPreview, DetailEquipment, DeckTool, ServicePanel, IntegrationPanel,PairExample} from "./machines"
import {norm} from "../lib/measure"

const views = [
  "Requests",
  "Carriers",
  "Call queue",
  "Documents",
  "Lane rates",
  "Performance",
]
const icons = [
  ClipboardList,
  Truck,
  PhoneCall,
  Files,
  ChartNoAxesCombined,
  ChartColumn,
]
const colors = ["orange", "blue", "purple", "green", "teal", "gray", "gray"]
const money = (n: number) =>
  Number.isFinite(n)
    ? "$" + n.toLocaleString("en-CA", { maximumFractionDigits: 2 })
    : "—"
const stamp = (t: number) =>
  new Date(t).toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
const age = (t: number, now: number) => {
  const m = Math.floor((now - t) / 60000)
  return m < 1
    ? "just now"
    : (m < 60
        ? m + "m"
        : m < 1440
          ? Math.floor(m / 60) + "h"
          : Math.floor(m / 1440) + "d") + " ago"
}
type Change = (cmd: Command, message?: string) => Promise<boolean>
function Avatar({ n }: { n: number }) {
  return (
    <span className={"avatar a" + n} title={names[n]} aria-label={names[n]}>
      {n === 1 ? "LO" : n === 2 ? "J" : <UserPlus size={15} />}
    </span>
  )
}
function Status({ l }: { l: Load }) {
  return (
    <span className={"pill " + colors[stages.indexOf(l.stage)]}>
      <i />
      {l.stage}
    </span>
  )
}
function Code({ l }: { l: Plan }) {
  return (
    <span
      title={meanings[codes.indexOf(l.code)]}
      className={"code c" + l.code[0]}
    >
      {l.code}
    </span>
  )
}
function Lane({ l }: { l: Load }) {
  return (
    <div className="lane">
      <span>
        <i />
        {l.stops[0].city}
      </span>
      <span>
        <MapPin size={13} />
        {l.stops.at(-1)?.city}
        {l.stops.length > 2 && <small>+{l.stops.length - 2}</small>}
      </span>
    </div>
  )
}
function Unit({ l, now }: { l: Load; now: number }) {
  return (
    <div className="eq-name">
      <Strip units={l.units}/>
      <div className="unit">
      <strong>
        {l.units[0].model}
        {l.units.length > 1 && (l.units.every(u=>u.model===l.units[0].model)?" ×"+l.units.length:" +"+(l.units.length - 1))}
      </strong>
      <small>
        {ref(l.id)} <b>·</b> {age(l.created, now)}
        {l.urgent && <em>Urgent</em>}
      </small>
      {l.units.length>1&&<small className="eq-multi">{l.units.length} units · {l.layout?.split?"Split trucks":"Deck view"}</small>}
      </div>
    </div>
  )
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <CircleCheck size={24} />
      {children}
    </div>
  )
}
function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{title}</span>
      {children}
    </label>
  )
}
function Overlay({
  title,
  sub,
  children,
  close,
  wide = false,
}: {
  title: string
  sub?: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className={wide ? "wide" : ""}
      aria-label={title}
    >
      <div className="modalhead">
        <div>
          {sub && <small>{sub}</small>}
          <h2>{title}</h2>
        </div>
        <button title="Close" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      <div className="body">{children}</div>
    </dialog>
  )
}
const store = {
  getItem: (k: string) => prefs.get(k),
  setItem: (k: string, v: string) => prefs.set(k, v),
}
export default function App() {
  const [snap, setSnap] = useState<Snapshot>(),
    [error, err] = useState(""),
    [busy, setBusy] = useState(false),
    [now, tick] = useState(clock.now()),
    [toast, say] = useState("")
  const [view, sv] = useState(0),
    [modal, m] = useState(""),
    [starter,setStarter]=useState<Plan>(),
    [focus, setFocus] = useState(0),
    [cid, setCid] = useState(0),
    [detail, sd] = useState(0),
    [query, sq] = useState(""),
    [theme, dark] = useState(false),
    [who, setWho] = useState(operator.get())
  const [tab, st] = useState(0),
    [stage, ss] = useState(""),
    [code, sc] = useState(""),
    [order, so] = useState("Newest"),
    [board, sb] = useState(false),
    [filters, sf] = useState(false),
    [collapse, scol] = useState(false),
    [menu, sm] = useState(false),
    [contact, contactSearch] = useState(""),
    [callId, setCall] = useState(0)
  const [dial, session] = useState(false)
  const lock = useRef(false)
  const open = (s: string) => {
    m(s)
    err("")
    sm(false)
    sq("")
  }
  const reload = async () => {
    try {
      setSnap(await exchange({ open: true }))
      tick(clock.now())
    } catch {
      err(
        "The private workspace couldn’t open. Check your connection and retry.",
      )
    }
  }
  useEffect(() => {
    exchange({ command: { type: "dial.restore" }, actor: operator.get() }).then(()=>reload()).catch(()=>reload())
    const off = subscribe(() => { exchange({ open: true }).then(setSnap).catch(() => {}) })
    const sections=()=>{
      if(location.hash==="#deck")open("deck")
      if(location.hash==="#equipment")open("library")
    }
    sections()
    window.addEventListener("hashchange",sections)
    dark(store.getItem("mtx-ui-export-theme-v2") === "dark")
    const key = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault()
        open("search")
      }
    }
    window.addEventListener("keydown", key)
    const timer = setInterval(() => tick(clock.now()), 30000)
    return () => {
      off()
      clearInterval(timer)
      window.removeEventListener("keydown", key)
      window.removeEventListener("hashchange",sections)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme ? "dark" : "light"
  }, [theme])
  useEffect(() => {
    const timer = setTimeout(() => say(""), 2600)
    return () => clearTimeout(timer)
  }, [toast])
  const change: Change = async (command, msg = "Changes saved") => {
    if (lock.current || !snap) return false
    try {
      lock.current = true
      setBusy(true)
      err("")
      const t = String((command as any).type || "")
      const key = (globalThis.crypto?.randomUUID?.() ?? String(Math.random()))
      const s = await exchange({ revision: /^(dial|mail|task|notice|feedback|clock)/.test(t) ? undefined : snap.revision, command, actor: who, key })
      setSnap(s); announce()
      if (msg === "auto") msg = lastSummary(s.state) || "Saved"
      tick(clock.now())
      say(msg)
      return true
    } catch (e: any) {
      if (e.status === 409) {
        await reload()
        m("")
      }
      err(e.message || "Unable to save. Please retry.")
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const quiet = async (command: any) => {
    try { const s = await exchange({ command, actor: who }); setSnap(s); tick(clock.now()); announce() } catch {}
  }
  if (!snap)
    return (
      <main className="loading">
        <Logo />
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn" onClick={reload}>
              Retry
            </button>
          </>
        ) : (
          <span>Opening freight desk…</span>
        )}
      </main>
    )
  const d = snap.state,
    l = d.loads.find((l) => l.id === focus)!,
    carrier = d.carriers.find((c) => c.id === cid)
  const go = (i: number) => {
    session(false)
    sv(i)
    open("")
    contactSearch("")
    window.scrollTo(0, 0)
  }
  const request = (id: number, j = 0) => {
    setFocus(id)
    sd(j)
    open("detail")
  }
  const editCarrier = (id = 0) => {
    setCid(id)
    open("carrier")
  }
  const reset = () => {
    sc("")
    ss("")
    st(0)
    so("Newest")
  }
  const show = (s: string) => {
    ss(stage === s ? "" : s)
    st(0)
  }
  const docLoads = d.loads.filter((l) => l.stage === "Delivered")
  const tasks = d.loads.filter(
    (l) =>
      active(l) &&
      (!l.owner ||
        l.urgent ||
        l.stage === "Delivered" ||
        (l.code === "1/3" && l.stage === "Sourcing")),
  )
  const live = d.loads.filter(active)
  const queue = d.carriers
    .filter((c) => !c.blocked && c.phone && c.due <= now)
    .sort((a, b) => Number(b.due > 0) - Number(a.due > 0))
  const list = d.loads
    .filter(
      (l) =>
        (tab === 3
          ? !active(l)
          : active(l) && (!tab || l.owner === (tab === 1 ? who : 0))) &&
        (!stage || l.stage === stage) &&
        (!code || l.code === code),
    )
    .sort(
      (a, b) =>
        Number(!!b.urgent) - Number(!!a.urgent) ||
        (order === "Newest"
          ? b.created - a.created
          : order === "Oldest"
            ? a.created - b.created
            : a.code.localeCompare(b.code)),
    )
  const found = (s: string, term = query) =>
    s.toLowerCase().includes(term.trim().toLowerCase())
  const foundLoads = d.loads.filter((l) =>
    found([ref(l.id), lane(l), ...l.units.flatMap(u=>[u.model,u.stock,u.serial])].join(" ")) ||
    (!!norm(query)&&l.units.some(u=>[u.model,u.stock,u.serial].some(x=>x&&norm(x).includes(norm(query))))),
  )
  const foundC = d.carriers.filter((c) =>
    found([c.name, c.lane, c.email, c.phone].join(" ")),
  )
  const themeToggle = () => {
    dark(!theme)
    store.setItem("mtx-ui-export-theme-v2", theme ? "light" : "dark")
  }
  const exportFile = () => {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }),
    )
    a.download = "MTX-sample-desk.json"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const add = () => {
    setStarter(undefined)
    setFocus(0)
    open("edit")
  }
  const banner = (
    <>
      {error && (
        <div role="alert" className="warning">
          <AlertCircle />
          {error}
          <button className="icon" title="Dismiss" onClick={() => err("")}>
            <X />
          </button>
        </div>
      )}
      {busy && (
        <div role="status" className="saving">
          Saving…
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
    </>
  )
  const dismiss = () => {
    if (!busy) {
      open("")
      if(["#equipment","#deck"].includes(location.hash))history.replaceState(null,"",location.pathname+location.search)
    }
  }
  return (
    <div
      className={
        "shell" + (collapse ? " compact" : "") + (menu ? " mobile" : "")
      }
    >
      {menu && (
        <button
          aria-label="Close menu"
          className="shade"
          onClick={() => sm(false)}
        />
      )}
      <aside>
        <button
          className="logo"
          aria-label="MTX Carriers home"
          onClick={() => {
            go(0)
            reset()
          }}
        >
          <Logo />
        </button>
        <nav aria-label="Workspace">
          {views.map((name, i) => {
            const I = icons[i]
            return (
              <div key={i}>
                {(i === 0 || i === 4) && (
                  <div className="group">
                    {i === 0 ? "Workspace" : "Insights"}
                  </div>
                )}
                <button
                  title={name}
                  className={view === i ? "selected" : ""}
                  aria-current={view === i ? "page" : undefined}
                  onClick={() => go(i)}
                >
                  <I />
                  <span>{name}</span>
                  {i === 0 && <b>{live.length}</b>}
                </button>
              </div>
            )
          })}
        </nav>
        <div className="bottom">
          <button title="Desk guide" onClick={() => open("guide")}>
            <CircleHelp />
            <span>Desk guide</span>
          </button>
          <button title="Settings" onClick={() => open("settings")}>
            <Settings />
            <span>Settings</span>
          </button>
          <button
            className="account"
            onClick={() => open("settings")}
            title="Change operator view"
          >
            <Avatar n={who} />
            <span>
              {names[who]}
              <small>{who === 1 ? "Freight broker" : "Carrier sourcing"}</small>
            </span>
            <ChevronsUpDown size={16} />
          </button>
        </div>
      </aside>
      <section className="main">
        <header>
          <button
            className="icon panel"
            onClick={() => {
              if (matchMedia("(max-width: 980px)").matches) sm(true)
              else scol(!collapse)
            }}
            title="Toggle navigation"
          >
            <PanelLeft />
          </button>
          <span className="divider" />
          <div className="client">
            <Building2 />
            Lyon Lifts
          </div>
          <div className="tools">
            <button
              className="search"
              onClick={() => open("search")}
              aria-label="Search requests and carriers"
            >
              <Search />
              <span>Search anything...</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="sample" onClick={() => open("review")}>
              Sample data
            </button>
            <button
              className="icon theme"
              title="Toggle theme"
              onClick={themeToggle}
            >
              {theme ? <Sun /> : <Moon />}
            </button>
            <button
              className="icon bell"
              title="Attention needed"
              onClick={() => open("alerts")}
            >
              <Bell />
              {!!tasks.length && <i />}
            </button>
          </div>
        </header>
        <main>
          {!modal && banner}
          <div className="pagehead">
            <h1>{views[view]}</h1>
            {view === 0 ? (
              <div className="eq-heading">
              <button className="btn" title="Equipment library" aria-label="Equipment library" onClick={()=>open("library")}><BookOpen/><span>Equipment library</span></button>
              <button className="primary" onClick={add}>
                <Plus />
                New request
              </button></div>
            ) : view === 1 ? (
              <button className="primary" onClick={() => editCarrier()}>
                <Plus />
                Add carrier
              </button>
            ) : view === 2 ? (
              <button className={dial?"btn":"primary"} onClick={()=>session(!dial)}>
                <PhoneCall />{dial?"Exit dialler":"Open dialler"}
              </button>
            ) : view === 4 ? (
              <button className="primary" onClick={() => open("rate")}>
                <Plus />
                Add rate
              </button>
            ) : (
              <button className="btn" onClick={() => open("guide")}>
                <CircleHelp />
                Desk guide
              </button>
            )}
          </div>
          {view === 0 && (
            <>
              <div className="metrics">
                {stages.slice(0, 4).map((v, i) => (
                  <button
                    key={v}
                    aria-pressed={stage === v}
                    className={"metric " + colors[i]}
                    onClick={() => show(v)}
                  >
                    <span>
                      <i />
                      {v}
                    </span>
                    <strong>
                      {d.loads.filter((r) => r.stage === v).length}
                    </strong>
                    <Machine n={i} />
                  </button>
                ))}
              </div>
              <section className="card">
                <div className="toolbar">
                  <div className="tabs">
                    {["Active", "My requests", "Unassigned", "Closed"].map(
                      (v, i) => (
                        <button
                          key={i}
                          className={i === tab ? "on" : ""}
                          onClick={() => {
                            st(i)
                            ss("")
                          }}
                        >
                          {v}
                          {!i && <b>{live.length}</b>}
                        </button>
                      ),
                    )}
                  </div>
                  <div className="right">
                    <button
                      className={
                        "btn " +
                        (filters || stage || code || order !== "Newest"
                          ? "chosen"
                          : "")
                      }
                      aria-expanded={filters}
                      onClick={() => sf(!filters)}
                    >
                      <SlidersHorizontal />
                      Filters{(stage || code || order !== "Newest") && " •"}
                    </button>
                    <div className="segment">
                      <button
                        title="List view"
                        aria-pressed={!board}
                        onClick={() => sb(false)}
                      >
                        <List />
                      </button>
                      <button
                        title="Board view"
                        aria-pressed={board}
                        onClick={() => sb(true)}
                      >
                        <Columns3 />
                      </button>
                    </div>
                  </div>
                </div>
                {(filters || stage || code || order !== "Newest") && (
                  <div className="filters">
                    <select
                      aria-label="Readiness"
                      value={code}
                      onChange={(e) => sc(e.target.value)}
                    >
                      <option value="">All codes</option>
                      {codes.map((c, i) => (
                        <option key={c} value={c}>
                          {c} · {meanings[i]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Stage"
                      value={stage}
                      onChange={(e) => ss(e.target.value)}
                    >
                      <option value="">All stages</option>
                      {(tab === 3 ? stages.slice(5) : stages.slice(0, 5)).map(
                        (v) => (
                          <option key={v}>{v}</option>
                        ),
                      )}
                    </select>
                    <select
                      aria-label="Sort order"
                      value={order}
                      onChange={(e) => so(e.target.value)}
                    >
                      <option>Newest</option>
                      <option>Oldest</option>
                      <option>Readiness</option>
                    </select>
                    <button
                      className="text"
                      onClick={() => {
                        reset()
                        sf(false)
                      }}
                    >
                      Reset
                    </button>
                  </div>
                )}
                {!list.length ? (
                  <Empty>
                    No requests match this view.{" "}
                    <button className="text" onClick={reset}>
                      Show active requests
                    </button>
                  </Empty>
                ) : board ? (
                  <div className="board">
                    {stages
                      .filter((s) => list.some((l) => l.stage === s))
                      .map((s) => (
                        <section key={s}>
                          <h3>
                            {s} · {list.filter((l) => l.stage === s).length}
                          </h3>
                          {list
                            .filter((l) => l.stage === s)
                            .map((l) => (
                              <button
                                key={l.id}
                                className="tile"
                                onClick={() => request(l.id)}
                              >
                                <div className="between">
                                  <Code l={l} />
                                  <Avatar n={l.owner} />
                                </div>
                                <Unit l={l} now={now} />
                                {l.units.length>1&&<CompactRig p={l}/>}
                                <Lane l={l} />
                                <small>{next(l, d, now)[0]}</small>
                              </button>
                            ))}
                        </section>
                      ))}
                  </div>
                ) : (
                  <>
                    <div className="gridrow headrow">
                      <span>Readiness</span>
                      <span>
                        Equipment{" "}
                        <button
                          title="Change time order"
                          onClick={() =>
                            so(order === "Newest" ? "Oldest" : "Newest")
                          }
                        >
                          <ArrowUpDown size={13} />
                        </button>
                      </span>
                      <span>Route</span>
                      <span>Status</span>
                      <span>Next action</span>
                      <span>Owner</span>
                      <span />
                    </div>
                    {list.map((l) => {
                      const [action, sub] = next(l, d, now)
                      return (
                        <div
                          key={l.id}
                          className="gridrow item"
                          onClick={() => request(l.id)}
                        >
                          <Code l={l} />
                          <button
                            className="unitbutton"
                            onClick={(e) => {
                              e.stopPropagation()
                              request(l.id)
                            }}
                          >
                            <Unit l={l} now={now} />
                          </button>
                          <Lane l={l} />
                          <Status l={l} />
                          <div className="next">
                            <strong>{action}</strong>
                            <small>{sub}</small>
                          </div>
                          <button
                            title={"Owner · " + names[l.owner]}
                            disabled={!active(l)}
                            className="owner"
                            onClick={(e) => {
                              e.stopPropagation()
                              setFocus(l.id)
                              open("owner")
                            }}
                          >
                            <Avatar n={l.owner} />
                          </button>
                          <button
                            title={"Actions for " + ref(l.id)}
                            className="icon more"
                            onClick={(e) => {
                              e.stopPropagation()
                              setFocus(l.id)
                              open("actions")
                            }}
                          >
                            <Ellipsis />
                          </button>
                        </div>
                      )
                    })}
                    <footer>
                      {list.length} requests{" "}
                      <button className="text" onClick={() => open("guide")}>
                        Readiness guide
                      </button>
                    </footer>
                  </>
                )}
              </section>
            </>
          )}

          {view === 1 && (
            <section className="card">
              <div className="padded between">
                <input
                  className="grow"
                  placeholder="Find a carrier, lane or email"
                  aria-label="Find a carrier"
                  value={contact}
                  onChange={(e) => contactSearch(e.target.value)}
                />
                <small>
                  {d.carriers.filter((c) => c.ramps === "Confirmed").length}{" "}
                  ramp confirmations · {d.carriers.length} carriers
                </small>
              </div>
              {d.carriers
                .filter((c) =>
                  found([c.name, c.lane, c.phone, c.email].join(" "), contact),
                )
                .map((c) => (
                  <button
                    className="dataRow"
                    key={c.id}
                    onClick={() => editCarrier(c.id)}
                  >
                    <strong>
                      {c.name} <EvidenceBadge c={c} now={now} />
                      <small>{c.dispatcher ? c.dispatcher + " · " : ""}{c.phone || "No phone"}</small>
                    </strong>
                    <span>
                      {c.lane || "Lane unknown"}
                      <small>
                        {c.cross ? "Cross-border" : "Domestic / unverified"}
                      </small>
                    </span>
                    <span>
                      {c.ramps}{" "}
                      <small>
                        {c.ramps !== "No ramps"
                          ? "Ramp availability"
                          : "Equipment"}{" "}
                        · Partial {c.partial.toLowerCase()}
                      </small>
                    </span>
                    <span>
                      {c.blocked
                        ? "Do not contact"
                        : c.history.length
                          ? c.history[0].outcome
                          : "No calls logged"}
                    </span>
                    <ChevronRight />
                  </button>
                ))}
              {!d.carriers.some((c) =>
                found([c.name, c.lane, c.phone, c.email].join(" "), contact),
              ) && <Empty>No matching carriers.</Empty>}
            </section>
          )}
          {view === 2 && dial && <Dialler d={d} now={now} actor={who} send={change} quiet={quiet} back={()=>session(false)}/>}
          {view === 2 && !dial && (
            <div className="split">
              <section className="card">
                <h3 className="padded">Ready to call · {queue.length}</h3>
                {queue.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCall(c.id)}
                    className={
                      "row " +
                      ((queue.find((x) => x.id === callId) || queue[0]) === c
                        ? "highlight"
                        : "")
                    }
                  >
                    <span>
                      {c.name}
                      <small>
                        {c.lane || "Verify lane"} ·{" "}
                        {c.ramps === "Confirmed"
                          ? "Ramps confirmed"
                          : "Check ramps"}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
                {!queue.length && <Empty>Queue cleared.</Empty>}
                <div className="padded">
                  <h3>Follow-up</h3>
                  {d.carriers
                    .filter((c) => c.due > now && !c.blocked)
                    .map((c) => (
                      <small key={c.id}>
                        {c.name} · {stamp(c.due)}
                      </small>
                    ))}
                  <small>
                    Callbacks return in 2 hours, unanswered calls in 24 hours
                    and conversations in 30 days.
                  </small>
                </div>
              </section>
              {queue.length > 0 && (
                <Call
                  key={(queue.find((x) => x.id === callId) || queue[0]).id}
                  c={queue.find((x) => x.id === callId) || queue[0]}
                  change={change}
                  loads={live}
                  finish={() => setCall(0)}
                />
              )}
            </div>
          )}
          {view === 3 && <DocumentsWorklist d={d} now={now} send={change} open={(id,j)=>request(id,j)} />}
          {view === 4 && <LaneRates d={d} now={now} add={() => open("rate")} />}
          {view === 5 && <PerformanceDrill d={d} now={now} open={(id)=>request(id)} />}
        </main>
      </section>
      {modal && (
        <Overlay
          key={modal + focus + cid}
          wide={["detail","edit","library","deck","automation","review"].includes(modal)}
          sub={
            modal === "detail"
              ? ref(focus) + " · " + meanings[codes.indexOf(l.code)]
              : undefined
          }
          title={
            {
              detail:
                l?.units[0].model +
                (l?.units.length > 1 ? " +" + (l.units.length - 1) : ""),
              edit: focus ? "Edit request" : "New request",
              actions: ref(focus) + " actions",
              owner: "Assign " + ref(focus),
              search: "Search",
              alerts: "Needs attention",
              settings: "Workspace settings",
              library:"Equipment library",
              deck:"Two machines on a step deck",
              integration:"Email integrations",
              review:"Review controls",
              automation:"Automation activity",
              guide: "Lyon Lifts desk guide",
              carrier: carrier?.name || "Add carrier",
              rate: "Add rate evidence",
              reset: "Reset sample data?",
              lost: "Mark as lost?",
              call: "Log carrier call",
            }[modal] || "MTX"
          }
          close={dismiss}
        >
          {banner}
          {modal==="library"&&<Library d={d} send={change} preview={()=>open("deck")} pick={plan=>{setFocus(0);setStarter(plan);open("edit")}}/>}
          {modal==="deck"&&<PairExample choose={plan=>{setFocus(0);setStarter(plan);open("edit")}}/>}
          {modal==="integration"&&<IntegrationPanel d={d} change={change}/>}
          {modal==="review"&&<ReviewControls d={d} now={now} who={who} send={change} setWho={n=>{operator.set(n);setWho(n)}} focus={focus} detail={detail} view={views[view]} close={dismiss}/>}
          {modal==="automation"&&<Automation d={d} now={now} send={change} open={id=>request(id)}/>}
          {modal === "search" && (
            <>
              <input
                autoFocus
                aria-label="Search"
                placeholder="Request ID, lane, machine, carrier…"
                value={query}
                onChange={(e) => sq(e.target.value)}
              />
              <h3>Requests</h3>
              {foundLoads.slice(0, 7).map((l) => (
                <button
                  key={l.id}
                  className="row"
                  onClick={() => request(l.id)}
                >
                  <div>
                    <div className="eq-name"><Strip units={l.units} mini/><div>{ref(l.id)} · {l.units[0].model}<small>{lane(l)}</small></div></div>
                  </div>
                  <ChevronRight />
                </button>
              ))}
              <h3>Carriers</h3>
              {foundC.slice(0, 7).map((c) => (
                <button
                  key={c.id}
                  className="row"
                  onClick={() => editCarrier(c.id)}
                >
                  {c.name}
                  <ChevronRight />
                </button>
              ))}
              {!foundC.length && !foundLoads.length && (
                <Empty>No results.</Empty>
              )}
            </>
          )}
          {modal === "alerts" && (
            <>
              <Notices d={d} now={now} who={who} send={change} open={id=>request(id)} />
              {tasks.map((l) => (
                <button
                  key={l.id}
                  className="row"
                  onClick={() => request(l.id)}
                >
                  <div>
                    <Strip units={l.units} mini/> {ref(l.id)} · {l.units[0].model}
                    <small>
                      {!l.owner ? "Unassigned · " : ""}
                      {next(l, d, now)[0]} {l.urgent}
                    </small>
                  </div>
                  <Code l={l} />
                </button>
              ))}
              {!tasks.length && <Empty>Nothing outstanding.</Empty>}
            </>
          )}
          {modal === "settings" && (
            <>
              <Field title="Operator view · affects My requests only">
                <select value={who} onChange={(e) => { operator.set(+e.target.value); setWho(+e.target.value) }}>
                  <option value="1">Lead operator</option>
                  <option value="2">Sourcing rep</option>
                </select>
              </Field>
              <p>
                This private sample uses one account. Switching views does not
                sign in as another user.
              </p>
              <button className="row" onClick={()=>open("library")}><BookOpen/> Equipment library <ChevronRight/></button>
              <button className="row" onClick={()=>open("integration")}><Mail/> Email integrations <ChevronRight/></button>
              <button className="row" onClick={()=>open("automation")}><Clock3/> Automation activity <ChevronRight/></button>
              <button className="row" onClick={themeToggle}>
                {theme ? "Light" : "Dark"} theme {theme ? <Sun /> : <Moon />}
              </button>
              <button className="row" onClick={exportFile}>
                Export sample JSON <Download />
              </button>
              <button className="row red" onClick={() => open("reset")}>
                Reset sample records <RefreshCw />
              </button>
            </>
          )}
          {modal === "reset" && (
            <>
              <p>
                All changes to this sample workspace will be replaced by the
                original example records.
              </p>
              <button
                className="primary"
                onClick={async () => {
                  if (await change({ type: "reset" })) {
                    reset()
                    go(0)
                  }
                }}
              >
                Replace sample records
              </button>
            </>
          )}
          {modal === "guide" && (
            <>
              <p>
                This is an isolated practice desk with illustrative rates,
                specifications and carriers. Keep live customer data out.
                Nothing here emails, calls, posts or dispatches.
              </p>
              {codes.map((v, i) => (
                <div className="row" key={v}>
                  <span className={"code c" + (i + 1)}>{v}</span>
                  <div className="grow">
                    {meanings[i]}
                    <small>
                      {
                        [
                          "Confirm capacity, award and carrier acceptance.",
                          "Quote only. Wait for clearance and a fresh offer.",
                          "Prepare an indicative estimate.",
                        ][i]
                      }
                    </small>
                  </div>
                </div>
              ))}
              <h3>Check a two-machine load</h3>
              <p>Open Equipment library, choose Try two machines and compare the 43 ft and 42 ft lower decks. Look up LL27-030 in New request for a stock example. Confirm all dimensions with the actual unit.</p>
              <button className="btn" onClick={()=>open("library")}>Browse equipment</button>
              <h3>Try a handoff</h3>
              <p>
                Open R1049 and compare the two offers. Record a quote and
                confirm the mock award. Switch to Sourcing rep’s view in Settings to see
                his requests. Open Documents to finish R1038.
              </p>
              <button className="btn" onClick={() => request(1049)}>
                Open R1049 <ArrowRight />
              </button>
            </>
          )}
          {modal === "owner" &&
            names.map((name, i) => (
              <button
                className="row"
                key={i}
                onClick={async () => {
                  if (
                    await change(
                      { type: "assign", id: l.id, owner: i },
                      "Owner updated",
                    )
                  )
                    dismiss()
                }}
              >
                <Avatar n={i} />
                <span className="grow">{name}</span>
                {l.owner === i && <Check />}
              </button>
            ))}
          {modal === "actions" && (
            <>
              <button className="row" onClick={() => request(focus)}>
                Open request
                <ChevronRight />
              </button>
              {active(l) && (
                <button className="row" onClick={() => open("owner")}>
                  Change owner
                  <UserPlus />
                </button>
              )}
              {stages.indexOf(l.stage) < 2 && (
                <>
                  <button className="row" onClick={() => open("edit")}>
                    Edit load plan
                    <Pencil />
                  </button>
                  <button className="row" onClick={() => request(focus, 2)}>
                    Price request
                    <Calculator />
                  </button>
                  <button className="row red" onClick={() => open("lost")}>
                    Mark lost
                    <X />
                  </button>
                </>
              )}
            </>
          )}
          {modal === "lost" && (
            <>
              <p>
                Remove {ref(l.id)} from active work and keep the history in
                Closed.
              </p>
              <button
                className="primary"
                onClick={async () => {
                  if (
                    await change({
                      type: "move",
                      to: "Lost",
                      id: l.id,
                      confirmed: true,
                    })
                  )
                    dismiss()
                }}
              >
                Confirm lost
              </button>
            </>
          )}
          {modal === "edit" && (
            <Editor
              original={l}
              starter={starter}
              d={d}
              change={change}
              finish={() => {
                reset()
                dismiss()
              }}
            />
          )}
          {modal === "detail" && (
            <Detail
              {...{ l, d, now, detail, sd, change, open, setCid, editCarrier }}
            />
          )}
          {modal === "carrier" && (
            <>
              <CarrierForm c={carrier} change={change} finish={dismiss} />
              {carrier && <CarrierCapabilities c={carrier} d={d} now={now} send={change} />}
              {carrier && <CarrierTimeline c={carrier} d={d} now={now} open={(id) => request(id)} />}
            </>
          )}
          {modal === "call" && carrier && (
            <Call
              c={carrier}
              change={change}
              loads={live}
              load={l}
              finish={() => request(l.id, 1)}
            />
          )}
          {modal === "rate" && <RateForm change={change} finish={dismiss} />}
        </Overlay>
      )}
    </div>
  )
}
function Logo() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 109 32" fill="currentColor" aria-hidden="true">
        <path d="M6 2h14l3 15L34 2h14l-7 28H31l4-16-12 16h-7l-3-16-4 16H0ZM51 2h31l-2 8H70l-5 20H54l5-20H49Z" />
        <path
          fill="#ef432e"
          d="M78 2h12l4 8 7-8h8L98 16l8 14H94l-4-8-8 8H70l15-15Z"
        />
      </svg>
      <span>Carriers</span>
    </span>
  )
}
function Performance({ d }: { d: Desk }) {
  const booked = d.loads.filter(
    (l) => stages.indexOf(l.stage) >= 2 && l.stage !== "Lost",
  )
  const gp = booked.reduce(
    (sum, l) =>
      sum + (l.quote ? total(l.quote) - l.quote.buy - l.quote.fees : 0),
    0,
  )
  const counts = codes.map((c) => d.loads.filter((l) => l.code === c))
  return (
    <>
      <div className="stats">
        {[
          ["Booked or later", booked.length],
          ["Projected GP", money(gp) + " CAD"],
          ["Files closed", d.loads.filter((l) => l.stage === "Closed").length],
          [
            "Calls logged",
            d.carriers.reduce((s, c) => s + c.history.length, 0),
          ],
        ].map(([k, v]) => (
          <div className="card padded" key={k}>
            {k}
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <section className="card padded">
        <h2>Quotes by readiness</h2>
        <p>
          Requests with a current quote record, including closed work. Projected
          gross profit uses recorded sell less buy and extras. Paid costs are
          unreconciled.
        </p>
        {counts.map((a, i) => (
          <div key={i} className="progress">
            <div className="between">
              <span>
                {codes[i]} · {meanings[i]}
              </span>
              <strong>
                {a.filter((l) => l.quote).length} / {a.length}
              </strong>
            </div>
            <progress
              max={a.length || 1}
              value={a.filter((l) => l.quote).length}
            />
          </div>
        ))}
      </section>
    </>
  )
}

type FormProps = { change: Change; finish: () => void }
const blank = (): Plan["units"][0] => ({
  model: "",
  dimensions: "",
  weight: 0,
  drop: 1,
})
function Editor({
  original: o,starter,d,
  change,
  finish,
}: FormProps & { original?: Load; starter?:Plan; d:Desk }) {
  const [p, set] = useState<Plan>(
    o || starter || {
      code: "3/3",
      owner: 0,
      units: [blank()],
      stops: [
        { city: "", ramp: "Unknown" },
        { city: "", ramp: "Unknown" },
      ],
      urgent: "",
      border: false,
      notes: "",
    },
  )
  const update = (diff: Partial<Plan>) => set({ ...p, ...diff })
  function stop(i: number, d: Partial<Plan["stops"][number]>) {
    update({ stops: p.stops.map((x, j) => (i === j ? { ...x, ...d } : x)) })
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          await change(
            { type: "save", plan: p, id: o?.id },
            o ? "Request updated" : "Request created",
          )
        )
          finish()
      }}
    >
      <div className="two">
        <Field title="Readiness">
          <select
            value={p.code}
            onChange={(e) => update({ code: e.target.value as Plan["code"] })}
          >
            {codes.map((c, i) => (
              <option key={c} value={c}>
                {c} · {meanings[i]}
              </option>
            ))}
          </select>
        </Field>
        <Field title="Owner">
          <select
            value={p.owner}
            onChange={(e) => update({ owner: +e.target.value })}
          >
            {names.map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <MachineEditor d={d} p={p} update={update}/>
      <div className="between">
        <h3>Route</h3>
        <button
          type="button"
          className="text"
          disabled={p.stops.length >= 10}
          onClick={() =>
            update({ stops: [...p.stops, { city: "", ramp: "Unknown" }] })
          }
        >
          <Plus />
          Add drop
        </button>
      </div>
      {p.stops.map((s, i) => (
        <div className="line" key={i}>
          <Field title={i ? "Drop " + i : "Pickup"}>
            <input
              required
              maxLength={90}
              value={s.city}
              placeholder="City, state or province"
              onChange={(e) => stop(i, { city: e.target.value })}
            />
          </Field>
          <Field title="Ramp access">
            <select
              value={s.ramp}
              onChange={(e) =>
                stop(i, { ramp: e.target.value as typeof s.ramp })
              }
            >
              <option>Unknown</option>
              <option>On site</option>
              <option>Bring ramps</option>
            </select>
          </Field>
          {i > 1 && (
            <button
              className="icon"
              title="Remove drop"
              type="button"
              onClick={() =>
                update({
                  stops: p.stops.filter((_, j) => i !== j),
                  units: p.units.map((u) => ({
                    ...u,
                    drop: u.drop === i ? 1 : u.drop > i ? u.drop - 1 : u.drop,
                  })),
                })
              }
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      <label className="check">
        <input
          type="checkbox"
          checked={p.border}
          onChange={(e) => update({ border: e.target.checked })}
        />
        Cross-border shipment
      </label>
      <details className="eq-limits"><summary>Truck ramps and handling by stop</summary>
      {p.stops.map((s,i)=><div key={i}><small>{i?"Drop "+i:"Pickup"} · {s.city}</small><div className="two">
       <Field title="Truck-supplied ramps"><select value={s.truckRamps||"Confirm"} onChange={e=>stop(i,{truckRamps:e.target.value as typeof s.truckRamps})}><option>Confirm</option><option>Required</option><option>Not required</option></select></Field>
       <Field title={i?"Unloaded by":"Loaded by"}><select value={s.handling||"Confirm"} onChange={e=>stop(i,{handling:e.target.value as typeof s.handling})}><option>Confirm</option><option>Driver</option><option>Site</option><option>Other</option></select></Field>
      </div></div>)}</details>
      {p.units.some(u=>u.model)&&<DeckTool p={p} update={update}/>}
      <Field title="Urgent exception · optional">
        <input
          value={p.urgent}
          maxLength={200}
          placeholder="Enter the deadline and reason to flag as urgent"
          onChange={(e) => update({ urgent: e.target.value })}
        />
      </Field>
      <Field title="Internal notes">
        <textarea
          value={p.notes}
          maxLength={1000}
          onChange={(e) => update({ notes: e.target.value })}
        />
      </Field>
      {o && (
        <p>
          Changing readiness, equipment, stops or border requirements retires
          current pricing and restarts sourcing.
        </p>
      )}
      <button className="primary">
        {o ? "Save changes" : "Create request"}
      </button>
    </form>
  )
}
function CarrierForm({ c, change, finish }: FormProps & { c?: Carrier }) {
  const [p, set] = useState<Profile>(
    c || {
      name: "",
      phone: "",
      email: "",
      lane: "",
      ramps: "Unknown",
      partial: "Unknown",
      cross: false,
    },
  )
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (await change({ type: "carrier", profile: p, id: c?.id })) finish()
      }}
    >
      {c?.blocked && <div className="warning">Do not contact · suppressed</div>}
      {(["name", "phone", "email", "lane"] as const).map((k, i) => (
        <Field
          key={k}
          title={
            [
              "Carrier name",
              "Phone",
              "Dispatch email",
              "Primary direction · e.g. PA → AB",
            ][i]
          }
        >
          <input
            required={!i}
            maxLength={i ? 150 : 90}
            type={i === 2 ? "email" : "text"}
            value={p[k]}
            onChange={(e) => set({ ...p, [k]: e.target.value })}
          />
        </Field>
      ))}
      <div className="two">
        <Field title="Step deck ramps">
          <select
            value={p.ramps}
            onChange={(e) =>
              set({ ...p, ramps: e.target.value as Profile["ramps"] })
            }
          >
            {ramps.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
        <Field title="Takes partials">
          <select
            value={p.partial}
            onChange={(e) =>
              set({ ...p, partial: e.target.value as Profile["partial"] })
            }
          >
            <option>Unknown</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        </Field>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={p.cross}
          onChange={(e) => set({ ...p, cross: e.target.checked })}
        />
        Cross-border capability
      </label>
      <button className="primary">Save carrier</button>
      {c?.history.map((h, i) => (
        <div key={i} className="inset">
          {h.outcome} · {stamp(h.time)}
          <small>{h.note}</small>
        </div>
      ))}
    </form>
  )
}
function Call({
  c,
  change,
  loads,
  load,
  finish,
}: FormProps & { c: Carrier; loads: Load[]; load?: Load }) {
  const [note, sn] = useState(""),
    [outcome, so] = useState<(typeof outcomes)[number]>("Spoke"),
    [confirm, sc] = useState(false),
    [id, si] = useState(load?.id || 0)
  const patch = extract(note)
  return (
    <form
      className="card padded"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          await change(
            {
              type: "call",
              id: c.id,
              outcome,
              note,
              apply: confirm,
              request: id || undefined,
            },
            "Call logged",
          )
        )
          finish()
      }}
    >
      <h2>{c.name}</h2>
      {c.history[0] && (
        <div className="inset">
          Last contact · {stamp(c.history[0].time)} · {c.history[0].outcome}
          <small>{c.history[0].note}</small>
        </div>
      )}
      <div className="flex">
        <Phone />
        {c.phone || "Phone unavailable"}
      </div>
      <small>
        {c.lane} · Ramps {c.ramps.toLowerCase()} · Partial{" "}
        {c.partial.toLowerCase()}
      </small>
      <div className="inset">
        Confirm the truck, ramps, partial policy, lane frequency and next
        available date. This practice queue never dials.
      </div>
      <Field title="Purpose">
        <select
          disabled={!!load}
          value={id}
          onChange={(e) => si(+e.target.value)}
        >
          <option value="0">Carrier development</option>
          {loads.map((l) => (
            <option value={l.id} key={l.id}>
              {ref(l.id)} · {l.units[0].model}
            </option>
          ))}
        </select>
      </Field>
      <Field title="Outcome">
        <select
          value={outcome}
          onChange={(e) => {
            so(e.target.value as typeof outcome)
            sc(false)
          }}
        >
          {outcomes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </Field>
      <Field title="Call notes">
        <textarea
          required
          maxLength={1000}
          value={note}
          onChange={(e) => {
            sn(e.target.value)
            sc(false)
          }}
          placeholder="e.g. Has ramps, takes partials. Runs this lane weekly."
        />
      </Field>
      {outcome === "Spoke" && Object.keys(patch).length > 0 && (
        <label className="check inset">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => sc(e.target.checked)}
          />
          Apply reviewed changes ·{" "}
          {Object.entries(patch)
            .map(([k, v]) => k + " = " + v)
            .join(", ")}
        </label>
      )}
      {outcome === "Do not contact" && (
        <p>This suppresses the carrier from calls and new offers.</p>
      )}
      <button className="primary">
        {load ? "Log call" : "Save & next"}
        <ArrowRight />
      </button>
    </form>
  )
}
function RateForm({ change, finish }: FormProps) {
  const [r, set] = useState<Rate>({
    lane: "",
    model: "",
    when: new Date().toISOString().slice(0, 10),
    source: "RFP",
    kind: "Planning rate",
    currency: "CAD",
    buy: 0,
    terms: "",
  })
  const kind = r.kind || "Paid buy"
  const lockedSource = kind === "Planning rate" ? "RFP" : kind === "Public context" ? "Public context" : null
  const clean = (): Rate => {
    const row: Rate = { ...r, source: (lockedSource || r.source) as Rate["source"] }
    if (!row.service?.trim()) delete row.service
    if (!row.inclusions?.trim()) delete row.inclusions
    if (row.currency !== "USD") { delete row.fx; delete row.fxSource }
    return row
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (await change({ type: "rate", row: clean() })) finish()
      }}
    >
      <div className="two">
        <Field title="Record type">
          <select
            value={kind}
            onChange={(e) => {
              const k = e.target.value as NonNullable<Rate["kind"]>
              set({ ...r, kind: k, source: k === "Planning rate" ? "RFP" : k === "Public context" ? "Public context" : r.source === "RFP" || r.source === "Public context" ? "Paid buy" : r.source })
            }}
          >
            <option>Planning rate</option>
            <option>Paid buy</option>
            <option>Bid</option>
            <option>Public context</option>
          </select>
        </Field>
        <Field title={lockedSource ? "Source · fixed for this type" : "Source"}>
          <select
            value={lockedSource || r.source}
            disabled={!!lockedSource}
            onChange={(e) => set({ ...r, source: e.target.value as Rate["source"] })}
          >
            {lockedSource ? <option>{lockedSource}</option> : <>
              <option>Paid buy</option>
              <option>Bid</option>
              <option>RFP</option>
            </>}
          </select>
        </Field>
      </div>
      <Field title="Lane · use City, ST → City, ST">
        <input
          required
          value={r.lane}
          onChange={(e) =>
            set({ ...r, lane: e.target.value.replace("->", "→") })
          }
        />
      </Field>
      <div className="two">
        <Field title="Machine">
          <input required value={r.model} onChange={(e) => set({ ...r, model: e.target.value })} />
        </Field>
        <Field title="Service (optional)">
          <input value={r.service || ""} maxLength={90} placeholder="Step deck, ramps" onChange={(e) => set({ ...r, service: e.target.value })} />
        </Field>
      </div>
      <div className="two">
        <Field title="Amount">
          <input required type="number" min="1" step=".01" value={r.buy || ""} onChange={(e) => set({ ...r, buy: +e.target.value })} />
        </Field>
        <Field title="Currency">
          <select value={r.currency || "CAD"} onChange={(e) => set({ ...r, currency: e.target.value as "CAD" | "USD" })}>
            <option>CAD</option>
            <option>USD</option>
          </select>
        </Field>
      </div>
      {r.currency === "USD" && (
        <div className="two">
          <Field title="CAD per USD">
            <input required type="number" min="0.5" max="3" step=".0001" value={r.fx || ""} onChange={(e) => set({ ...r, fx: +e.target.value })} />
          </Field>
          <Field title="Exchange rate source and date">
            <input required maxLength={90} value={r.fxSource || ""} placeholder="Sample rate, Dec 16" onChange={(e) => set({ ...r, fxSource: e.target.value })} />
          </Field>
        </div>
      )}
      <div className="two">
        <Field title="As of">
          <input required type="date" value={r.when} onChange={(e) => set({ ...r, when: e.target.value })} />
        </Field>
        <Field title="Inclusions (fuel, tolls, duties)">
          <input value={r.inclusions || ""} maxLength={90} placeholder="Fuel included" onChange={(e) => set({ ...r, inclusions: e.target.value })} />
        </Field>
      </div>
      <Field title="Terms and source reference">
        <input required maxLength={90} value={r.terms} onChange={(e) => set({ ...r, terms: e.target.value })} />
      </Field>
      <button className="primary">Save evidence</button>
    </form>
  )
}

type DetailProps = {
  l: Load
  d: Desk
  now: number
  detail: number
  sd: (n: number) => void
  change: Change
  open: (s: string) => void
  setCid: (id: number) => void
  editCarrier: (id: number) => void
}
function Detail({
  l,
  d,
  now,
  detail,
  sd,
  change,
  open,
  setCid,
  editCarrier,
}: DetailProps) {
  const [memo, sn] = useState(""),
    [ok, accept] = useState(false),
    [draft, choose] = useState(0)
  const early = stages.indexOf(l.stage) < 2
  const required =
    l.stage === "Booked"
      ? preflight(l)
      : l.stage === "In transit"
        ? [deliveryCheck]
        : l.stage === "Delivered"
          ? needed(l)
          : []
  const advance = stages[stages.indexOf(l.stage) + 1]
  const blocked =
    l.stage === "Quote sent"
      ? eligibility(l, d, now)
      : missing(l, required).length
        ? "Complete the checks first"
        : ""
  const c = d.carriers.find((c) => c.id === draft && !c.blocked)
  const offer = l.quote && l.offers[l.quote.offer - 1]
  const draftText = (recipient: Carrier) =>
    [
      "Hello " + recipient.name + ",",
      "Please confirm " +
        (l.code === "1/3" ? "live availability" : "indicative pricing only") +
        " for " +
        ref(l.id) +
        " on " +
        lane(l) +
        ".",
      ...l.units.map(
        (u) =>
          u.model +
          " · " +
          (u.dimensions || "Dimensions pending") +
          " · " +
          (u.weight ? u.weight + " lb" : "Weight pending") +
          " · Drop " +
          u.drop,
      ),
      ...l.stops.map((s, i) => (i ? "Drop " + i : "Pickup") + " · " + s.ramp),
      "Driver loads and unloads. Please confirm the trailer, ramp fit, dates, transit, all-in price, currency and expiry. Blind shipment terms apply. No award is implied.",
      "Matrix Transportation Solutions",
    ].join("\n\n")
  const body = c ? draftText(c) : ""
  return (
    <>
      <div className="between">
        <div className="flex">
          <Code l={l} />
          <Status l={l} />
        </div>
        <button
          className="btn"
          aria-label={"Change owner · " + names[l.owner]}
          disabled={!active(l)}
          onClick={() => open("owner")}
        >
          <Avatar n={l.owner} />
          {names[l.owner]}
          <ChevronDown />
        </button>
      </div>
      <div className="tabs detail">
        {([["Overview",0],["Machines & deck",4],["Sourcing",1],["Pricing",2],["Files",5],["Check calls",6],["Activity",3]] as const).map(([v,i]) => (
          <button
            key={v}
            aria-pressed={detail===i}
            className={detail === i ? "on" : ""}
            onClick={() => sd(i)}
          >
            {v}
          </button>
        ))}
      </div>
      {detail===4&&<><DetailEquipment l={l} d={d} change={change} edit={()=>open("edit")}/><Legs l={l} d={d} send={change}/></>}
      {(detail===5||detail===6)&&<ServicePanel key={detail} l={l} change={change} files={detail===5}/>}
      {detail===5&&<><FilesRegistry l={l} d={d} now={now} send={change}/><details className="card padded"><summary><b>Carrier task · phone preview</b></summary><PhoneTask l={l} d={d} send={change}/></details></>}
      {detail===6&&<Obligations l={l} d={d} now={now} send={change}/>}
      {detail === 0 && (
        <>
          {l.urgent && (
            <div className="warning">
              <Flag />
              {l.urgent}
            </div>
          )}
          <div className="inset between">
            <div>
              <strong>{next(l, d, now)[0]}</strong>
              <small>{next(l, d, now)[1]}</small>
            </div>
            {l.stage === "Sourcing" && (
              <button
                className="primary"
                onClick={() =>
                  !completePlan(l)
                    ? open("edit")
                    : sd(
                        l.code === "1/3" &&
                          !l.offers.some((o) => o.verified && valid(o, now))
                          ? 1
                          : 2,
                      )
                }
              >
                Continue
                <ArrowRight />
              </button>
            )}
          </div>
          <PlanPreview l={l} open={()=>sd(4)}/>
          <div className="between">
            <h3>Load plan</h3>
            {early && (
              <button className="text" onClick={() => open("edit")}>
                <Pencil />
                Edit plan
              </button>
            )}
          </div>
          {l.stops.map((s, i) => (
            <div className="row" key={i}>
              <MapPin />
              <span className="grow">
                {s.city}
                <small>{i ? "Drop " + i : "Pickup"}</small>
              </span>
              <span>{s.ramp}<small>{s.truckRamps&&"Truck ramps · "+s.truckRamps}{s.handling&&" · "+s.handling}</small></span>
            </div>
          ))}
          {l.units.map((u, i) => (
            <div className="row" key={i}>
              <Thumb u={u}/>
              <div className="grow">
                {u.model} {u.stock}
                {u.confirmed===false&&<small>Check actual measurements</small>}
                <small>
                  {u.dimensions || "Dimensions needed"} ·{" "}
                  {u.weight
                    ? u.weight.toLocaleString() + " lb"
                    : "Weight needed"}
                </small>
              </div>
              Drop {u.drop}
            </div>
          ))}
          <small>
            {l.border ? "Cross-border" : "Domestic"} ·{" "}
            {l.units.every(u=>u.weight>0)?l.units.reduce((s, u) => s + u.weight, 0).toLocaleString()+" lb":"Weight incomplete"} · Fit requires carrier confirmation
          </small>
          {l.notes && <p>{l.notes}</p>}
          {l.quote && (
            <div className="inset">
              Quoted {money(total(l.quote))} CAD ·{" "}
              {offer
                ? d.carriers.find((c) => c.id === offer.carrier)?.name
                : l.quote.basis}
              <small>{offer?.timing}</small>
            </div>
          )}
          {required.length > 0 && (
            <>
              <h3>
                {l.stage === "Delivered"
                  ? "Document verification"
                  : "Shipment checks"}
              </h3>
              {required.map((k) => (
                <label key={k} className="check">
                  <input
                    type="checkbox"
                    checked={l.done.includes(k)}
                    onChange={() => change({ type: "check", id: l.id, key: k })}
                  />
                  {k}
                </label>
              ))}
            </>
          )}
          {!early && l.stage === "Closed" && (
            <p>Closed with all required documents checked.</p>
          )}
          {active(l) &&
            l.stage !== "Sourcing" &&
            (blocked ? (
              <p>{blocked}</p>
            ) : (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={ok}
                    onChange={(e) => accept(e.target.checked)}
                  />
                  {
                    {
                      Booked:
                        "Lyon awarded this quote and the carrier accepted",
                      "In transit": "Pickup confirmed",
                      Delivered: "Delivery confirmed",
                      Closed: "Paperwork returned and reviewed",
                      Lost: "",
                      Sourcing: "",
                      "Quote sent": "",
                    }[advance]
                  }
                </label>
                <button
                  disabled={!ok}
                  className="primary"
                  onClick={async () => {
                    if (
                      await change(
                        {
                          type: "move",
                          id: l.id,
                          to: advance,
                          confirmed: true,
                        },
                        "Stage updated",
                      )
                    )
                      accept(false)
                  }}
                >
                  Mark {advance.toLowerCase()}
                </button>
              </>
            ))}
        </>
      )}
      {(detail===1||detail===2)&&<button className="eq-summary" onClick={()=>sd(4)}><Strip units={l.units}/><div className="grow"><strong>{l.units.map(u=>u.model).join(" + ")}</strong><small>Review equipment and deck</small></div><ChevronRight/></button>}
      {detail === 0 && <PeoplePreviews l={l} d={d} now={now} send={change} />}
      {detail === 1 && (
        <>
          {early && <OfferForm {...{ l, d, change, now }} />}
          {l.offers.length > 0 && (
            <>
              <h3>Carrier offers</h3>
              {l.offers.map((o, i) => (
                <div key={i} className="row">
                  <span>
                    {d.carriers.find((c) => c.id === o.carrier)?.name}
                    <small>
                      {o.timing} ·{" "}
                      {valid(o, now)
                        ? "Expires " + stamp(o.time + o.hours * hour)
                        : "Expired"}
                    </small>
                  </span>
                  <strong>
                    {money(o.buy)} {o.currency}
                    <small>{o.verified ? "Verified" : "Indicative"}</small>
                  </strong>
                </div>
              ))}
            </>
          )}
          {early && (
            <>
              <h3>Carrier shortlist</h3>
              <small>
                Direction first, then confirmed ramps and partials. Verify
                availability before quoting.
              </small>
              <Drafts
                list={ranked(d, l).map((r) => r.c)}
                build={draftText}
                id={l.id}
              />
              {c && (
                <section className="inset">
                  <div className="between">
                    <h3>Private draft · {c.name}</h3>
                    <button
                      className="icon"
                      title="Close draft"
                      onClick={() => choose(0)}
                    >
                      <X />
                    </button>
                  </div>
                  <small>
                    {c.email || "No email on file"} · Review recipient and
                    permission before any send.
                  </small>
                  <textarea
                    readOnly
                    rows={9}
                    value={body}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <small>For practice only. Select text to copy.</small>
                </section>
              )}
              {ranked(d, l).map(({ c, match }) => (
                <div key={c.id} className="row">
                  <button className="grow" onClick={() => editCarrier(c.id)}>
                    {c.name}
                    <small>
                      {match ? "Lane match · " : ""}
                      {c.lane} ·{" "}
                      {c.ramps === "Confirmed"
                        ? "Ramps confirmed"
                        : "Verify ramps"}{" "}
                      ·{" "}
                      {c.history.length
                        ? c.history[0].outcome +
                          " " +
                          age(c.history[0].time, now)
                        : "No prior calls"}
                    </small>
                  </button>
                  <button
                    className="btn"
                    title="Log call"
                    onClick={() => {
                      setCid(c.id)
                      open("call")
                    }}
                  >
                    <Phone />
                    Log
                  </button>
                  <button
                    className="btn"
                    title="Preview private email"
                    onClick={() => {
                      choose(c.id)
                      setTimeout(
                        () =>
                          document
                            .querySelector("dialog textarea[readonly]")
                            ?.scrollIntoView({ block: "center" }),
                        0,
                      )
                    }}
                  >
                    <Mail />
                    Draft
                  </button>
                </div>
              ))}
            </>
          )}
          <Matches l={l} d={d} now={now} send={change} /><CarrierMessages l={l} d={d} now={now} send={change} />
        </>
      )}
      {detail === 2 && <><Pricing {...{ l, d, now, change, sd }} /><BookingPanel l={l} d={d} now={now} send={change} /><RevisionPanel l={l} d={d} now={now} /><OfferedTruck l={l} d={d} send={change} /></>}
      {detail === 3 && (
        <>
          {active(l) && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (await change({ type: "note", id: l.id, text: memo })) sn("")
              }}
            >
              <textarea
                required
                value={memo}
                onChange={(e) => sn(e.target.value)}
                placeholder="Add a tracking update or handoff note"
                aria-label="Activity note"
                maxLength={1000}
              />
              <button className="btn">Add note</button>
            </form>
          )}
          {l.events.map((e, i) => (
            <div className="row" key={i}>
              <Clock3 />
              <div className="grow">
                {e.text}
                <small>{stamp(e.time)}</small>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  )
}
function OfferForm({
  l,
  d,
  change,
  now,
}: Pick<DetailProps, "l" | "d" | "change" | "now">) {
  const matches = ranked(d, l)
  const [o, set] = useState<Omit<Offer, "time">>({
    carrier: matches[0]?.c.id || 0,
    buy: 0,
    currency: "CAD",
    fx: 1,
    fxRef: "",
    hours: 24,
    timing: "",
    verified: false,
  })
  return (
    <details open={!l.offers.length}>
      <summary>Add carrier offer</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            await change({ type: "offer", offer: o, id: l.id }, "Offer added")
          )
            set({ ...o, buy: 0, timing: "", verified: false })
        }}
      >
        <Field title="Carrier">
          <select
            required
            value={o.carrier}
            onChange={(e) =>
              set({ ...o, carrier: +e.target.value, verified: false })
            }
          >
            {matches.map(({ c }) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="line">
          <Field title="All-in buy">
            <input
              required
              min={1}
              type="number"
              step=".01"
              value={o.buy || ""}
              onChange={(e) => set({ ...o, buy: +e.target.value })}
            />
          </Field>
          <Field title="Currency">
            <select
              value={o.currency}
              onChange={(e) =>
                set({
                  ...o,
                  currency: e.target.value as "CAD" | "USD",
                  fx: e.target.value === "CAD" ? 1 : 0,
                  fxRef: "",
                })
              }
            >
              <option>CAD</option>
              <option>USD</option>
            </select>
          </Field>
          <Field title="Hold · hours">
            <input
              required
              min={1}
              max={720}
              type="number"
              value={o.hours || ""}
              onChange={(e) => set({ ...o, hours: +e.target.value })}
            />
          </Field>
        </div>
        {o.currency === "USD" && (
          <div className="two">
            <Field title="CAD per USD">
              <input
                required
                type="number"
                step=".00001"
                min=".1"
                value={o.fx || ""}
                onChange={(e) => set({ ...o, fx: +e.target.value })}
              />
            </Field>
            <Field title="FX source and date">
              <input
                required
                value={o.fxRef}
                onChange={(e) => set({ ...o, fxRef: e.target.value })}
              />
            </Field>
          </div>
        )}
        <Field title="Pickup and transit">
          <input
            required
            maxLength={90}
            value={o.timing}
            onChange={(e) => set({ ...o, timing: e.target.value })}
          />
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={o.verified}
            onChange={(e) => set({ ...o, verified: e.target.checked })}
          />
          Live truck, trailer fit, loading, ramps and timing verified
        </label>
        <button className="primary">Save offer</button>
      </form>
    </details>
  )
}
function Pricing({
  l,
  d,
  now,
  change,
  sd,
}: Pick<DetailProps, "l" | "d" | "change" | "now" | "sd">) {
  const rates = d.rates.filter(
    (r) =>
      r.lane.toLowerCase() === lane(l).toLowerCase() &&
      r.model.toLowerCase() === l.units[0].model.toLowerCase() &&
      l.units.length === 1,
  )
  const references = rates
    .filter((r) => rateKind(r) !== "Public context")
    .map((r) => rateCad(r))
    .filter((v): v is number => v !== null)
  const [q, set] = useState<Omit<Quote, "time">>({
    offer: 0,
    buy: 0,
    fees: 0,
    target: 0,
    method: "Fixed GP",
    basis: "",
  })
  const sell = total(q),
    gp = sell - q.buy - q.fees
  return (
    <>
      {l.quote && (
        <div className="inset">
          Recorded sell · {money(total(l.quote))} CAD
          <small>
            {l.quote.basis} · {stamp(l.quote.time)}
          </small>
        </div>
      )}
      {stages.indexOf(l.stage) < 2 && (
        <>
          <div className="between">
            <h3>
              {l.code === "1/3"
                ? "Choose a verified offer"
                : "Compare buy evidence"}
            </h3>
            <button className="text" onClick={() => sd(1)}>
              <Plus />
              Offer
            </button>
          </div>
          {l.offers.map((o, i) => {
            const c = d.carriers.find((c) => c.id === o.carrier)!
            return (
              <button
                key={i}
                className={"row " + (q.offer === i + 1 ? "highlight" : "")}
                disabled={
                  c.blocked ||
                  !valid(o, now) ||
                  (l.code === "1/3" && !o.verified)
                }
                onClick={() =>
                  set({ ...q, offer: i + 1, buy: cad(o), basis: c.name })
                }
              >
                <div>
                  {c.name}
                  <small>
                    {valid(o, now)
                      ? o.verified
                        ? "Verified"
                        : "Indicative"
                      : "Expired"}{" "}
                    · {o.timing} ·{" "}
                    {o.currency === "USD"
                      ? money(o.buy) + " USD"
                      : "Hold to " + stamp(o.time + o.hours * hour)}
                  </small>
                </div>
                <strong>{money(cad(o))} CAD</strong>
              </button>
            )
          })}
          {l.code !== "1/3" && !!references.length && (
            <div className="inset">
              <strong>
                {references.length === 1
                  ? "Single observation · "
                  : "Observed range · "}
                {money(Math.min(...references))}
                {references.length > 1
                  ? " – " + money(Math.max(...references))
                  : ""}{" "}
                CAD
              </strong>
              <small>
                {references.length} planning or paid records match the route and
                model. Check comparability manually.
              </small>
            </div>
          )}
          {l.code !== "1/3" &&
            rates.map((r, i) => (
              <button
                key={i}
                className={
                  "row " +
                  (q.basis === r.source + " " + r.when && q.buy === rateCad(r)
                    ? "highlight"
                    : "")
                }
                disabled={rateKind(r) === "Public context" || rateCad(r) === null}
                onClick={() =>
                  set({
                    ...q,
                    offer: 0,
                    buy: rateCad(r) || 0,
                    basis: r.source + " " + r.when,
                  })
                }
              >
                <span>
                  {rateKind(r)}{r.source !== rateKind(r) ? " · " + r.source : ""} · {r.when}
                  <small>{r.terms}{rateFlags(r, now).length ? " · " + rateFlags(r, now).join(" · ") : ""}</small>
                </span>
                <strong>{rateCad(r) === null ? "No CAD value" : money(rateCad(r) as number) + " CAD"}</strong>
              </button>
            ))}
          {!l.offers.length && (l.code === "1/3" || !references.length) && (
            <p>
              No applicable evidence. Collect an offer before relying on a
              price.
            </p>
          )}
          {l.code !== "1/3" && (
            <p>
              Compare terms and date before selecting a planning cost. Budget
              and pending requests cannot be booked.
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await change(
                  { type: "quote", id: l.id, quote: q },
                  "Quote recorded",
                )
              )
                sd(0)
            }}
          >
            <div className="two">
              <Field title="Buy · CAD">
                <input
                  type="number"
                  min={1}
                  step=".01"
                  required
                  readOnly={l.code === "1/3" || !!q.offer}
                  value={q.buy || ""}
                  onChange={(e) =>
                    set({ ...q, buy: +e.target.value, basis: "" })
                  }
                />
              </Field>
              <Field title="Extra cost · CAD">
                <input
                  type="number"
                  min={0}
                  step=".01"
                  required
                  value={q.fees}
                  onChange={(e) => set({ ...q, fees: +e.target.value })}
                />
              </Field>
            </div>
            {!q.offer && l.code !== "1/3" && (
              <Field title="Basis and assumptions">
                <input
                  required
                  value={q.basis}
                  maxLength={90}
                  onChange={(e) => set({ ...q, basis: e.target.value })}
                />
              </Field>
            )}
            <div className="two">
              <Field title="Profit method">
                <select
                  value={q.method}
                  onChange={(e) =>
                    set({
                      ...q,
                      method: e.target.value as Quote["method"],
                      target: 0,
                    })
                  }
                >
                  <option>Fixed GP</option>
                  <option>Margin %</option>
                </select>
              </Field>
              <Field
                title={
                  q.method === "Fixed GP"
                    ? "Gross profit · CAD"
                    : "Margin on sell · %"
                }
              >
                <input
                  required
                  type="number"
                  min={0.01}
                  max={q.method === "Fixed GP" ? 100000 : 99}
                  step=".01"
                  value={q.target}
                  onChange={(e) => set({ ...q, target: +e.target.value })}
                />
              </Field>
            </div>
            <div className="inset between">
              <strong>Sell {money(sell)} CAD</strong>
              <span>
                {money(gp)} GP · {sell ? ((100 * gp) / sell).toFixed(1) : 0}%
              </span>
            </div>
            <small>
              Enter a positive GP or margin for this exercise. Before taxes,
              rounded up to a dollar. Recording a sent quote will only change
              the sample file.
            </small>
            <button
              className="primary"
              disabled={!q.buy || !q.target || !completePlan(l)}
            >
              Record quote as sent
            </button>
            {!completePlan(l) && (
              <small>Confirm dimensions, weights and ramp access first.</small>
            )}
          </form>
        </>
      )}
    </>
  )
}

function Drafts({
  list,
  build,
  id,
}: {
  list: Carrier[]
  build: (c: Carrier) => string
  id: number
}) {
  const [ids, select] = useState<number[]>([])
  const [review, show] = useState(false)
  const choices = list.filter((c) => c.email && !c.blocked)
  const selected = choices.filter((c) => ids.includes(c.id))
  return (
    <details className="inset">
      <summary>Prepare separate drafts</summary>
      <p>
        Only practice drafts. A saved address does not establish permission to
        send.
      </p>
      {!review && (
        <>
          {choices.map((c) => (
            <label className="check" key={c.id}>
              <input
                type="checkbox"
                checked={ids.includes(c.id)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...ids, c.id]
                      : ids.filter((i) => i !== c.id),
                  )
                }
              />
              {c.name}
            </label>
          ))}
          <button
            className="btn"
            disabled={!selected.length}
            onClick={() => show(true)}
          >
            Preview {selected.length} individual drafts
          </button>
        </>
      )}
      {review && (
        <>
          <button className="text" onClick={() => show(false)}>
            Edit recipients
          </button>
          {selected.map((c) => (
            <section key={c.id} className="card padded">
              <strong>{c.email}</strong>
              <small>
                Rate request · {ref(id)} · C{c.id}
              </small>
              <textarea
                aria-label={"Draft for " + c.name}
                rows={5}
                value={build(c)}
                readOnly
                onFocus={(e) => e.target.select()}
              />
            </section>
          ))}
        </>
      )}
    </details>
  )
}
