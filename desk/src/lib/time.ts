// Time helpers. The review desk runs on a controllable clock, so nothing here reads Date.now() directly.
export const TZ: Record<string, string> = {
  ET: "America/Toronto", CT: "America/Chicago", MT: "America/Edmonton", PT: "America/Vancouver", AT: "America/Halifax",
}
export const tzName = (tz: string) => TZ[tz] || tz
export function parts(t: number, tz = "ET") {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tzName(tz), hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false })
  const o: Record<string, string> = {}
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value
  const h = Number(o.hour) % 24
  return { h, m: Number(o.minute), day: o.weekday, label: String(h).padStart(2, "0") + ":" + o.minute + " " + tz }
}
export const localLabel = (t: number, tz = "ET") => parts(t, tz).label
export const isWeekday = (t: number, tz = "ET") => !["Sat", "Sun"].includes(parts(t, tz).day)
/** Offset (ms) that puts the simulated clock at a weekday 10:30 Eastern, so calling windows make sense on first open. */
export function startOffset(now: number): number {
  let { h, m, day } = parts(now, "ET")
  let shift = ((10 * 60 + 30) - (h * 60 + m)) * 60000
  if (day === "Sat") shift -= 24 * 3600000
  if (day === "Sun") shift -= 48 * 3600000
  return shift
}
export const fmtTime = (t: number) =>
  new Date(t).toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) + " ET"
export const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60000))
  return m < 1 ? "just now" : m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"
}
export const until = (t: number, now: number) => {
  const m = Math.round((t - now) / 60000)
  return m <= 0 ? "now" : m < 60 ? "in " + m + "m" : m < 1440 ? "in " + Math.round(m / 60) + "h" : "in " + Math.round(m / 1440) + "d"
}
/** Interpret a wall-clock "YYYY-MM-DDTHH:mm" in the given zone and return the instant (ms). */
export function zonedToUtc(value: string, tz = "ET"): number {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/); if (!m) return NaN
  const [Y, Mo, D, H, Mi] = m.slice(1).map(Number)
  const wall = Date.UTC(Y, Mo - 1, D, H, Mi)
  const off = (t: number) => { const f = new Intl.DateTimeFormat("en-CA", { timeZone: tzName(tz), hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)); const o: any = {}; for (const p of f) o[p.type] = p.value; return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute) - t }
  let t = wall - off(wall); t = wall - off(t); return t
}
