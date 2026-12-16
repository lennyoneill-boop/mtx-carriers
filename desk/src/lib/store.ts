// Durable review store: one shared snapshot for every tab in this browser.
// Atomic read-modify-write (Web Locks where available), a revision for optimistic concurrency,
// a controllable clock, an idempotency window and a replayable command log. No network access.
import type { Desk } from "./desk.ts"
import { fresh, run, type Ctx } from "./engine.ts"
import { startOffset } from "./time.ts"

export type Snapshot = { revision: number; state: Desk; clock: number; keys: string[] }
export type Body = { open: true } | { revision?: number; command: unknown; actor: number; key?: string }
const KEY = "mtx-desk-review-v3"
const WHO = "mtx-desk-review-who"
const memory = new Map<string, string>()
let disk: Storage | undefined
try { disk = window.localStorage; disk.setItem("mtx-chk", "1"); disk.removeItem("mtx-chk") } catch { disk = undefined }
let session: Storage | undefined
try { session = window.sessionStorage } catch { session = undefined }
const read = (k: string) => { try { if (disk) return disk.getItem(k) } catch {} return memory.get(k) ?? null }
const write = (k: string, v: string) => { try { if (disk) { disk.setItem(k, v); return } } catch {} memory.set(k, v) }

export const prefs = {
  get: (k: string) => read("mtx-desk-pref-" + k),
  set: (k: string, v: string) => write("mtx-desk-pref-" + k, v),
}
/** Each tab is one operator. Open two tabs and pick a different operator in each. */
export const operator = {
  get(): number { const v = Number(session?.getItem(WHO) ?? read(WHO + "-default")); return v === 2 ? 2 : 1 },
  set(n: number) { try { session?.setItem(WHO, String(n)) } catch {} },
}
export const clock = { offset: 0, now: () => Date.now() + clock.offset }

function load(): Snapshot {
  const raw = read(KEY)
  if (raw) {
    try { const s = JSON.parse(raw) as Snapshot; if (s && s.state) { clock.offset = s.clock || 0; return s } } catch {}
  }
  const off = startOffset(Date.now())
  clock.offset = off
  const s: Snapshot = { revision: 0, state: fresh(Date.now() + off), clock: off, keys: [] }
  return s
}
function save(s: Snapshot) { write(KEY, JSON.stringify(s)) }

let chain: Promise<unknown> = Promise.resolve()
async function locked<T>(fn: () => T): Promise<T> {
  const lm = (typeof navigator !== "undefined" ? (navigator as any).locks : undefined)
  if (lm?.request) return lm.request("mtx-desk-review", () => fn())
  const p = chain.then(fn); chain = p.catch(() => {}); return p
}

export async function exchange(body: Body): Promise<Snapshot> {
  return locked(() => {
    const old = load()
    if ("command" in body) {
      if (body.revision !== undefined && old.revision !== body.revision) {
        const e: any = new Error("Another change landed first. The latest version is now showing."); e.status = 409; throw e
      }
      if (body.key && old.keys.includes(body.key)) return old // replay of the same operation: nothing happens twice
      const t = clock.now()
      const ctx: Ctx = { t, actor: body.actor, key: body.key }
      const type = (body.command as any)?.type
      if (type === "clock") {
        const ms = Number((body.command as any).ms)
        if (!(ms >= 0)) throw new Error("Choose a time to advance.")
        old.clock = (old.clock || 0) + ms; clock.offset = old.clock
        old.state = run(old.state, { type: "tick", ms }, { ...ctx, t: clock.now() })
      } else {
        const next = run(old.state, body.command, ctx)
        if (next === old.state) return old // nothing changed: no new revision, no write
        old.state = next
      }
      old.revision++
      if (body.key) old.keys = [...old.keys, body.key].slice(-400)
      if (type === "reset") { old.clock = startOffset(Date.now()); clock.offset = old.clock; old.keys = [] }
      save(old)
    }
    return old
  })
}

/** Subscribe to changes made by any other tab. */
export function subscribe(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) fn() }
  window.addEventListener("storage", onStorage)
  let bc: BroadcastChannel | undefined
  try { bc = new BroadcastChannel("mtx-desk-review"); bc.onmessage = () => fn() } catch {}
  return () => { window.removeEventListener("storage", onStorage); bc?.close() }
}
export function announce() { try { const bc = new BroadcastChannel("mtx-desk-review"); bc.postMessage("changed"); bc.close() } catch {} }
export const storeKey = KEY
