import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CONFIG } from "./config.js";

const sb = createClient(CONFIG.url, CONFIG.key);
const $app = document.getElementById("app");
const S = { carriers: [], contacts: [], trailers: [], service: [], evidence: [], regions: [], tiers: [], requests: [], reqInt: [], updates: [], loaded: false };
const IDX = { contacts: {}, trailers: {}, service: {}, evidence: {}, reqInt: {}, upd: {} };
const UI = { q: "", f: {}, sel: new Set(), sort: "name", limit: 300, fopen: false, bopen: false };
try { const sv = JSON.parse(localStorage.getItem("mtx_filters") || "null"); if (sv) { UI.f = sv.f || {}; UI.sort = sv.sort || "name"; } } catch (e) { /* storage unavailable */ }
const saveFilters = () => { try { localStorage.setItem("mtx_filters", JSON.stringify({ f: UI.f, sort: UI.sort })); } catch (e) { /* ignore */ } };

// ---------- helpers ----------
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let toastTimer;
function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ""), err ? 6000 : 2500);
}
const today = () => new Date().toISOString().slice(0, 10);
function confirmDlg(msg, okLabel = "Delete") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.setAttribute("aria-label", "Confirm");
    d.innerHTML = `<p>${esc(msg)}</p><div class="row"><button type="button" data-no>Cancel</button><button type="button" class="danger solid" data-yes>${esc(okLabel)}</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    $("[data-no]", d).onclick = () => done(false);
    $("[data-yes]", d).onclick = () => done(true);
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    d.showModal(); $("[data-no]", d).focus();
  });
}
const copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast("Copied " + t); } catch (e) { toast("Could not copy", true); } };
const ICO = {
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  truck: '<path d="M2 6h11v10H2zM13 9h4l4 3v4h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  down: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
};
const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;
const THEMES = ["auto", "light", "dark"];
const getTheme = () => { try { return localStorage.getItem("mtx_theme") || "auto"; } catch (e) { return "auto"; } };
function setTheme(t) { try { localStorage.setItem("mtx_theme", t); } catch (e) { /* ignore */ } if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }
const fmtShort = (d) => { if (!d) return ""; const t = new Date(String(d).slice(0, 10) + "T12:00:00"); if (isNaN(t)) return String(d); const o = { month: "short", day: "numeric" }; if (t.getFullYear() !== new Date().getFullYear()) o.year = "numeric"; return t.toLocaleDateString("en-US", o); };
const fmtD = (d) => (d ? String(d).slice(0, 10) : "");
const titleCase = (t) => (t || "").toLowerCase().replace(/(^|[\s(&\-/'.])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Ltd|Inc|Llc|Llp|Corp|Co)\b/g, (w) => ({ Ltd: "Ltd", Inc: "Inc", Llc: "LLC", Llp: "LLP", Corp: "Corp", Co: "Co" })[w]).replace(/'S\b/g, "'s");
function nextId(prefix, width, ids) {
  let max = 0;
  for (const id of ids) { const n = parseInt(String(id).slice(prefix.length), 10); if (!isNaN(n) && n > max) max = n; }
  return prefix + String(max + 1).padStart(width, "0");
}
async function fetchAll(table, select = "*", order) {
  const out = []; const size = 1000;
  for (let from = 0; ; from += size) {
    let q = sb.from(table).select(select).range(from, from + size - 1);
    if (order) q = q.order(order);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}
const group = (arr, key) => arr.reduce((m, r) => ((m[r[key]] ||= []).push(r), m), {});

async function loadAll(which) {
  const all = !which;
  const want = (n) => all || which.includes(n);
  const jobs = [];
  if (want("carriers")) jobs.push(fetchAll("v_carrier_status", "*", "legal_name").then((d) => (S.carriers = d)));
  if (want("contacts")) jobs.push(fetchAll("contact", "*", "contact_id").then((d) => { S.contacts = d; IDX.contacts = group(d, "carrier_id"); }));
  if (want("trailers")) jobs.push(fetchAll("trailer", "*", "trailer_id").then((d) => { S.trailers = d; IDX.trailers = group(d, "carrier_id"); }));
  if (want("service")) jobs.push(fetchAll("service_area", "*", "carrier_id").then((d) => { S.service = d; IDX.service = group(d, "carrier_id"); }));
  if (want("evidence")) jobs.push(fetchAll("evidence", "*", "evidence_id").then((d) => { S.evidence = d; IDX.evidence = group(d, "carrier_id"); }));
  if (want("requests")) {
    jobs.push(fetchAll("load_request", "*", "request_id").then((d) => (S.requests = d)));
    jobs.push(fetchAll("load_update", "*", "update_id").then((d) => { S.updates = d; IDX.upd = group(d, "request_id"); }));
    jobs.push(fetchAll("interaction", "*", "interaction_id").then((d) => { S.reqInt = d.filter((x) => x.request_id); IDX.reqInt = group(S.reqInt, "request_id"); }));
  }
  if (all) {
    jobs.push(fetchAll("region", "*", "code").then((d) => (S.regions = d)));
    jobs.push(fetchAll("evidence_tier", "*", "tier").then((d) => (S.tiers = d)));
  }
  await Promise.all(jobs);
  S.loaded = true;
}

// ---------- CSV ----------
function parseCSV(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c === "\r") { /* skip */ }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] ?? "") !== "");
}
function toCSV(rows, cols) {
  const e = (v) => { if (v == null) return ""; const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => e(r[c])).join(","))].join("\r\n");
}
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- field definitions ----------
const YNU = ["Yes", "No", "Unknown"];
const CARRIER_FIELDS = [
  { k: "legal_name", l: "Legal name", wide: 1 },
  { k: "operating_type", l: "Operating type", list: ["Unverified", "Asset carrier", "Owner-operator / own fleet", "Carrier/broker (dual authority)", "Broker / arranger only", "Partner representative"] },
  { k: "authority_ref", l: "Authority (MC / DOT / NSC / CVOR)" },
  { k: "base_city", l: "Base city" },
  { k: "base_region", l: "Base state / province", region: 1 },
  { k: "website", l: "Website" },
  { k: "status", l: "Status", opts: ["Prospect", "Active", "Dormant", "Do not contact", "Bad data / defunct"] },
  { k: "cross_border", l: "Crosses the border", opts: YNU },
  { k: "partial_ltl", l: "Partial / LTL", opts: YNU },
  { k: "full_truckload", l: "Full truckload", opts: YNU },
  { k: "multi_pickup", l: "Multi-pickup", opts: YNU },
  { k: "first_seen_date", l: "First seen", type: "date" },
  { k: "last_verified_date", l: "Last verified", type: "date" },
  { k: "source_notes", l: "Source notes", area: 1, wide: 1 },
  { k: "notes", l: "Notes", area: 1, wide: 1 },
];
const CONTACT_FIELDS = [
  { k: "contact_name", l: "Name" },
  { k: "role", l: "Role", list: ["Dispatcher", "Dispatch mailbox / office", "Owner / manager", "Unknown"] },
  { k: "phone", l: "Phone", type: "tel" },
  { k: "phone_type", l: "Phone type", list: ["Office / main", "Mobile", "Unknown"] },
  { k: "email", l: "Email", type: "email" },
  { k: "email_status", l: "Email status", opts: ["Unverified", "Valid (replied)", "Bounced"] },
  { k: "preferred_channel", l: "Preferred channel", list: ["Email", "Phone", "Text", "Unknown"] },
  { k: "consent_basis", l: "Consent basis", list: ["Unknown - confirm", "Express consent", "Implied (published business address)", "Existing relationship"] },
  { k: "opt_out_date", l: "Opt-out date", type: "date" },
  { k: "last_verified_date", l: "Last verified", type: "date" },
  { k: "is_primary", l: "Primary contact", check: 1 },
  { k: "opt_out", l: "Opted out (do not email)", check: 1 },
  { k: "notes", l: "Notes", area: 1, wide: 1 },
];
const TRAILER_FIELDS = [
  { k: "trailer_type", l: "Trailer type", list: ["Step deck - axle unknown", "Step deck - tandem", "Step deck - tridem", "Low-profile step", "Double drop", "RGN"] },
  { k: "length_ft", l: "Length (ft)", type: "number" },
  { k: "ramp_status", l: "Ramps", opts: YNU },
  { k: "ramp_type", l: "Ramp type" },
  { k: "ramp_length_ft", l: "Ramp length (ft)", type: "number" },
  { k: "ramp_rating_lbs", l: "Ramp rating (lbs)", type: "number" },
  { k: "winch", l: "Winch", opts: YNU },
  { k: "ownership", l: "Ownership", list: ["Unknown", "Owned", "Leased", "Owner-operator"] },
  { k: "unit_count", l: "Units", type: "number" },
  { k: "assigned_truck_confirmed", l: "Truck assigned", opts: YNU },
  { k: "last_verified_date", l: "Last verified", type: "date" },
  { k: "notes", l: "Notes", area: 1, wide: 1 },
];
const EVIDENCE_FIELDS = [
  { k: "claim", l: "Claim", opts: ["Step deck with ramps", "Step deck (ramps unknown)", "Lead only"] },
  { k: "evidence_tier", l: "Tier (1 best, 5 lead)", opts: ["1", "2", "3", "4", "5"], num: 1 },
  { k: "source_type", l: "Source type", list: ["Rate confirmation", "Dispatcher message (written)", "Dispatcher call", "Carrier website / profile", "Load-board posting", "Third-party directory", "Internal prior list"] },
  { k: "source_ref", l: "Source link / reference", wide: 1 },
  { k: "observed_date", l: "Observed", type: "date" },
  { k: "observed_by", l: "Observed by" },
  { k: "detail", l: "Detail", area: 1, wide: 1 },
];

function regionOptions(sel, blank = true, blankLabel = "") {
  const g = (c) => `<optgroup label="${c}">` + S.regions.filter((r) => r.country === c).map((r) => `<option value="${r.code}" ${r.code === sel ? "selected" : ""}>${r.code} - ${esc(r.name)}</option>`).join("") + "</optgroup>";
  return (blank ? `<option value="">${esc(blankLabel)}</option>` : "") + g("Canada") + g("United States");
}
function fieldHTML(f, v, id) {
  const val = v ?? "";
  if (f.check) return `<div><label class="check"><input type="checkbox" data-k="${f.k}" ${v ? "checked" : ""}> ${esc(f.l)}</label></div>`;
  let inner;
  if (f.region) inner = `<select data-k="${f.k}">${regionOptions(val)}</select>`;
  else if (f.opts) inner = `<select data-k="${f.k}">${f.opts.map((o) => `<option ${String(o) === String(val) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  else if (f.area) inner = `<textarea data-k="${f.k}">${esc(val)}</textarea>`;
  else if (f.list) { const dl = "dl_" + f.k + "_" + id; inner = `<input type="text" data-k="${f.k}" list="${dl}" value="${esc(val)}"><datalist id="${dl}">${f.list.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>`; }
  else inner = `<input type="${f.type || "text"}" ${f.type === "number" ? 'step="any"' : ""} data-k="${f.k}" value="${esc(val)}">`;
  const lid = "f_" + f.k + "_" + id;
  inner = inner.replace(/^<(select|textarea|input)/, `<$1 id="${lid}"`);
  return `<div class="${f.wide ? "wide" : ""}"><label for="${lid}">${esc(f.l)}</label>${inner}</div>`;
}
function collect(root, fields) {
  const o = {};
  for (const f of fields) {
    const el = $(`[data-k="${f.k}"]`, root); if (!el) continue;
    if (f.check) { o[f.k] = el.checked; continue; }
    let v = el.value.trim();
    if (v === "") v = null;
    else if (f.type === "number" || f.num) v = Number(v);
    o[f.k] = v;
  }
  return o;
}

// ---------- derived ----------
const coverSet = (c) => { const s = new Set((IDX.service[c.carrier_id] || []).map((r) => r.region_code)); if (c.base_region) s.add(c.base_region); return s; };
const primaryContact = (id) => { const l = IDX.contacts[id] || []; return l.find((k) => k.is_primary) || l[0]; };
const tierBadge = (t) => (t ? `<span class="badge t${t}">Tier ${t}</span>` : `<span class="badge t0">No evidence</span>`);
const hasEmail = (id) => (IDX.contacts[id] || []).some((k) => k.email);
const hasPhone = (id) => (IDX.contacts[id] || []).some((k) => k.phone);

function filtered() {
  const q = UI.q.trim().toLowerCase(); const f = UI.f;
  const terms = q ? q.split(/\s+/) : [];
  const out = [];
  for (const c of S.carriers) {
    const ct = IDX.contacts[c.carrier_id] || [];
    if (terms.length) {
      const hay = [c.legal_name, c.carrier_id, c.authority_ref, c.base_city, c.base_region, c.website, c.notes, c.source_notes, ...ct.flatMap((k) => [k.contact_name, k.email, k.phone])].join(" ").toLowerCase();
      if (!terms.every((t) => hay.includes(t))) continue;
    }
    if (f.base && c.base_region !== f.base) continue;
    if (f.status && c.status !== f.status) continue;
    if (f.tier) { if (f.tier === "q") { if (!c.qualified) continue; } else if (f.tier === "none") { if (c.best_tier) continue; } else if (c.best_tier !== Number(f.tier)) continue; }
    if (f.ramps) { const tr = IDX.trailers[c.carrier_id] || []; if (!tr.some((t) => t.ramp_status === f.ramps)) continue; }
    if (f.load && c[f.load] !== "Yes") continue;
    if (f.cross && c.cross_border !== f.cross) continue;
    if (f.contact === "email" && !hasEmail(c.carrier_id)) continue;
    if (f.contact === "phone" && !hasPhone(c.carrier_id)) continue;
    if (f.stale) { const d = c.last_verified_date; const cut = new Date(Date.now() - Number(f.stale) * 864e5).toISOString().slice(0, 10); if (d && d >= cut) continue; }
    let notSet = false;
    if (f.from || f.to) {
      const set = coverSet(c); const hasSA = (IDX.service[c.carrier_id] || []).length > 0;
      const ok = (!f.from || set.has(f.from)) && (!f.to || set.has(f.to));
      if (!ok) { if (hasSA) continue; notSet = true; } else if (!hasSA) notSet = true;
    }
    out.push({ c, notSet });
  }
  const key = UI.sort;
  out.sort((a, b) => (a.notSet - b.notSet) ||
    (key === "tier" ? (a.c.best_tier || 9) - (b.c.best_tier || 9) || a.c.legal_name.localeCompare(b.c.legal_name)
      : key === "verified" ? String(b.c.last_verified_date || "").localeCompare(String(a.c.last_verified_date || ""))
      : a.c.legal_name.localeCompare(b.c.legal_name)));
  return out;
}

// ---------- shell ----------
document.addEventListener("click", (e) => { document.querySelectorAll("details.menu[open]").forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
const NAV = [["requests", "#/requests", "Requests", "list"], ["home", "#/", "Carriers", "truck"], ["new", "#/new", "Add", "plus"], ["notes", "#/notes", "Call notes", "note"], ["data", "#/data", "Import", "down"]];
function shell(active, body) {
  const cur = (k) => (active === k ? ' aria-current="page"' : "");
  $app.innerHTML = `<a class="skip" href="#main" onclick="event.preventDefault();document.getElementById('main').focus()">Skip to content</a><header class="top"><span class="logo">MTX</span>
    <nav aria-label="Main">${NAV.map(([k, h, l]) => `<a href="${h}" class="${active === k ? "on" : ""}"${cur(k)}>${l}</a>`).join("")}</nav>
    <button class="small icon" id="theme"></button><button class="small" id="signout">Sign out</button></header><main id="main" tabindex="-1">${body}</main><nav class="tabbar" aria-label="Main (tabs)">${NAV.map(([k, h, l, i]) => `<a href="${h}" class="${active === k ? "on" : ""}"${cur(k)}>${ico(i)}<span>${l}</span></a>`).join("")}</nav>`;
  const paintTheme = () => { const t = getTheme(); const b = $("#theme"); b.innerHTML = ico(t === "auto" ? "auto" : t === "light" ? "sun" : "moon"); b.setAttribute("aria-label", `Theme: ${t}. Click to change.`); b.title = `Theme: ${t}`; };
  paintTheme(); $("#theme").onclick = () => { setTheme(THEMES[(THEMES.indexOf(getTheme()) + 1) % 3]); paintTheme(); toast("Theme: " + getTheme()); };
  $("#signout").onclick = async () => { await sb.auth.signOut(); };
}


// ---------- call notes ----------
const d10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);
function matchCarrier(h) {
  const out = new Map();
  const bump = (id, sc, why) => { const o = out.get(id) || { id, sc: 0, why: [] }; o.sc += sc; o.why.push(why); out.set(id, o); };
  const ph = d10(h.phone);
  if (ph.length === 10) S.contacts.forEach((k) => { if (d10(k.phone) === ph) bump(k.carrier_id, 5, "phone number"); });
  const em = String(h.email || "").toLowerCase();
  if (em) S.contacts.forEach((k) => { if (String(k.email || "").toLowerCase() === em) bump(k.carrier_id, 5, "email"); });
  const norm = (t) => String(t || "").toLowerCase().replace(/&/g, " and ").replace(/\b(ltd|inc|llc|corp|co|limited|transport|transportation|trucking|logistics|the)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  const n = norm(h.name);
  if (n.length > 2) S.carriers.forEach((c) => { const m = norm(c.legal_name); if (!m) return; if (m === n) bump(c.carrier_id, 4, "name"); else if (m.includes(n) || n.includes(m)) bump(c.carrier_id, 2, "similar name"); });
  return [...out.values()].sort((a, b) => b.sc - a.sc).slice(0, 5);
}
let NOTE_REQ = null;
const STEP_CLAIMS = ["Step deck with ramps", "Step deck (ramps unknown)"];
function buildProposals(c, r, notesText) {
  const items = [];
  const id = c.carrier_id, d = /^\d{4}-\d{2}-\d{2}$/.test(r.call_date || "") ? r.call_date : today();
  const ct = r.contact || {};
  const known = S.contacts.filter((k) => k.carrier_id === id);
  let contact = known.find((k) => (ct.email && String(k.email || "").toLowerCase() === ct.email.toLowerCase()) || (ct.phone && d10(k.phone) === d10(ct.phone))) || null;
  if (ct.email && !contact) {
    items.push({ label: `Add contact: ${esc(ct.name || "(no name)")} &lt;${esc(ct.email)}&gt;${ct.phone ? " " + esc(ct.phone) : ""}`, on: true, key: "newContact", run: async (ctx) => {
      const cid = nextId("K", 5, ctx.k); ctx.k.push(cid);
      const { error } = await sb.from("contact").insert({ contact_id: cid, carrier_id: id, contact_name: ct.name || null, role: ct.role || "Unknown", phone: ct.phone || null, phone_type: "Unknown", email: ct.email, email_status: "Unverified", is_primary: !known.some((k) => k.is_primary), preferred_channel: "Email", consent_basis: "Implied (published business address)", opt_out: false, notes: `Given on call ${d}.` });
      if (error) throw error; ctx.contactId = cid;
    } });
  } else if (contact && ct.name && !contact.contact_name) {
    items.push({ label: `Set contact name on ${esc(contact.email || contact.phone)}: ${esc(ct.name)}`, on: true, run: async () => { const { error } = await sb.from("contact").update({ contact_name: ct.name }).eq("contact_id", contact.contact_id); if (error) throw error; } });
  } else if (!contact && ct.phone && !known.some((k) => d10(k.phone) === d10(ct.phone))) {
    items.push({ label: `Add phone contact: ${esc(ct.name || "(no name)")} ${esc(ct.phone)}`, on: true, key: "newContact", run: async (ctx) => {
      const cid = nextId("K", 5, ctx.k); ctx.k.push(cid);
      const { error } = await sb.from("contact").insert({ contact_id: cid, carrier_id: id, contact_name: ct.name || null, role: ct.role || "Unknown", phone: ct.phone, phone_type: "Unknown", email_status: "Unverified", is_primary: !known.some((k) => k.is_primary), preferred_channel: "Phone", consent_basis: "Implied (published business address)", opt_out: false, notes: `Given on call ${d}.` });
      if (error) throw error; ctx.contactId = cid;
    } });
  }
  if (r.ramps === "yes") {
    items.push({ label: `Evidence: <b>Step deck with ramps</b>, tier 2 (said on a call). ${esc(r.ramps_detail || "")}`, on: true, run: async (ctx) => {
      const eid = nextId("E", 5, ctx.e); ctx.e.push(eid);
      const { error } = await sb.from("evidence").insert({ evidence_id: eid, carrier_id: id, claim: "Step deck with ramps", evidence_tier: 2, source_type: "Phone call", source_ref: `Phone call, ${r.caller || "Matrix"}, ${d}`, observed_date: d, observed_by: r.caller || null, detail: r.ramps_detail || null });
      if (error) throw error;
    } });
  } else if (r.ramps === "no") {
    const rows = (IDX.evidence[id] || []).filter((e) => STEP_CLAIMS.includes(e.claim) && e.evidence_tier >= 3);
    const strong = (IDX.evidence[id] || []).some((e) => e.evidence_tier <= 2 && e.claim === "Step deck with ramps");
    items.push({ label: `Evidence: they said <b>no ramps</b>. Downgrade ${rows.length} step-deck record(s) to Lead only (tier 5) so they stop qualifying.${strong ? " <b>Warning: they already have tier 1-2 ramp evidence; those are left alone.</b>" : ""}`, on: !strong, run: async () => {
      for (const e of rows) { const { error } = await sb.from("evidence").update({ claim: "Lead only", evidence_tier: 5, source_type: "Phone call", source_ref: `Phone call, ${r.caller || "Matrix"}, ${d}`, detail: `Carrier said no ramps on call ${d}. ${r.ramps_detail || ""}`.trim() }).eq("evidence_id", e.evidence_id); if (error) throw error; }
    } });
  }
  (r.trailers || []).forEach((t) => {
    const rs = t.ramps === "yes" ? "Yes" : t.ramps === "no" ? "No" : "Unknown";
    items.push({ label: `Trailer: ${esc(t.type)} x${t.units ?? "?"}, ramps ${rs}${t.note ? " (" + esc(t.note) + ")" : ""}`, on: true, run: async (ctx) => {
      const tid = nextId("T", 4, ctx.t); ctx.t.push(tid);
      const { error } = await sb.from("trailer").insert({ trailer_id: tid, carrier_id: id, trailer_type: t.type === "Other" ? "Other" : t.type, ramp_status: rs, ownership: "Unknown", unit_count: t.units ?? null, last_verified_date: d, notes: `${t.note ? t.note + ". " : ""}From call ${d}.` });
      if (error) throw error;
    } });
  });
  const have = new Set((IDX.service[id] || []).map((x) => x.region_code));
  const regs = (r.service_regions || []).map((x) => String(x).toUpperCase()).filter((x) => S.regions.some((g) => g.code === x));
  if (regs.length) items.push({ label: `Service area: confirm ${regs.map((x) => esc(x) + (have.has(x) ? "" : " (new)")).join(", ")}`, on: true, run: async () => { const { error } = await sb.from("service_area").upsert(regs.map((x) => ({ carrier_id: id, region_code: x, guessed: false })), { onConflict: "carrier_id,region_code" }); if (error) throw error; } });
  if (r.carrier_note) items.push({ label: `Add to carrier notes: ${esc(r.carrier_note)}`, on: true, run: async () => { const { error } = await sb.from("carrier").update({ notes: `${c.notes || ""} Call ${d}: ${r.carrier_note}`.trim(), last_verified_date: d }).eq("carrier_id", id); if (error) throw error; } });
  else items.push({ label: `Set last verified to ${d}`, on: true, run: async () => { const { error } = await sb.from("carrier").update({ last_verified_date: d }).eq("carrier_id", id); if (error) throw error; } });
  items.unshift({ label: `Log the call: <b>${esc(r.outcome || "Call")}</b>. ${esc(r.summary || "")}${r.next_steps ? " Next: " + esc(r.next_steps) : ""}`, on: true, run: async (ctx) => {
    const { data: last, error: e0 } = await sb.from("interaction").select("interaction_id").order("interaction_id", { ascending: false }).limit(1);
    if (e0) throw e0;
    const iid = nextId("I", 5, (last || []).map((x) => x.interaction_id));
    const { error } = await sb.from("interaction").insert({ interaction_id: iid, carrier_id: id, interaction_date: d, contact_id: (contact && contact.contact_id) || ctx.contactId || null, channel: "Phone", direction: r.direction === "Inbound" ? "Inbound" : "Outbound", outcome: (r.outcome || "Call").slice(0, 120), request_id: NOTE_REQ || null, logged_by: r.caller || null, notes: `${r.summary || ""}${r.next_steps ? " Next: " + r.next_steps : ""}`.trim() });
    if (error) throw error;
  } });
  return items;
}
function viewNotes() {
  shell("notes", `<h1>Call notes</h1>
    <div class="card"><div class="small mute" style="margin-bottom:8px">Paste a call summary. Claude reads it and suggests updates to the carrier. Nothing is saved until you review and apply.</div>
      <label for="cn">Call notes</label><textarea id="cn" rows="10" placeholder="Paste the call notes here"></textarea>
      <div class="row" style="margin-top:10px"><button class="primary" id="cnGo" type="button">Read notes</button><span id="cnSt" class="small mute" role="status"></span></div></div>
    <div id="cnOut"></div>`);
  const out = $("#cnOut");
  NOTE_REQ = null;
  const state = { r: null, carrier: null };
  const renderProps = () => {
    const box = $("#props"); if (!box) return;
    if (!state.carrier) { box.innerHTML = `<div class="small mute">Pick a carrier above to see the suggested updates.</div>`; return; }
    const items = (state.items = buildProposals(state.carrier, state.r, $("#cn").value));
    box.innerHTML = `<h2 style="margin:0 0 8px">Suggested updates for ${esc(state.carrier.legal_name)} <span class="badge">${esc(state.carrier.carrier_id)}</span></h2>
      ${items.map((it, i) => `<label class="check" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0"><input type="checkbox" data-i="${i}" ${it.on ? "checked" : ""}><span>${it.label}</span></label>`).join("")}
      <div class="row" style="margin-top:10px"><button class="primary" id="cnApply" type="button">Apply selected</button><a class="btn" href="#/carrier/${esc(state.carrier.carrier_id)}">Open carrier</a></div>`;
    $("#cnApply").onclick = async () => {
      const chosen = items.filter((_, i) => $(`#props input[data-i="${i}"]`).checked);
      if (!chosen.length) return toast("Nothing selected", true);
      const btn = $("#cnApply"); btn.disabled = true;
      const ctx = { k: S.contacts.map((x) => x.contact_id), e: S.evidence.map((x) => x.evidence_id), t: S.trailers.map((x) => x.trailer_id), contactId: null };
      let done = 0;
      // contact changes first so the call log can link to the new contact
      const ordered = [...chosen].sort((a, b) => (b.key === "newContact") - (a.key === "newContact") || (/Log the call/.test(a.label) ? 1 : 0) - (/Log the call/.test(b.label) ? 1 : 0));
      for (const it of ordered) { try { await it.run(ctx); done++; } catch (e) { toast(`Stopped after ${done} of ${chosen.length}: ${e.message}`, true); break; } }
      await loadAll();
      if (done === chosen.length) { toast(`Applied ${done} update${done === 1 ? "" : "s"}`); location.hash = "#/carrier/" + state.carrier.carrier_id; } else { btn.disabled = false; state.carrier = S.carriers.find((x) => x.carrier_id === state.carrier.carrier_id); renderProps(); }
    };
  };
  $("#cnGo").onclick = async () => {
    const notes = $("#cn").value.trim();
    if (notes.length < 20) return toast("Paste the call notes first", true);
    const btn = $("#cnGo"), st = $("#cnSt"); btn.disabled = true; st.innerHTML = `<span class="spinner"></span>Reading...`; out.innerHTML = "";
    const { data, error } = await sb.functions.invoke("parse-call-notes", { body: { notes } });
    btn.disabled = false; st.textContent = "";
    if (error || !data || data.error) { out.innerHTML = `<div class="card"><b>Could not read the notes.</b> ${esc((data && data.error) || (error && error.message) || "Unknown error")}</div>`; return; }
    const r = (state.r = data.result); state.carrier = null;
    const cands = matchCarrier(r.carrier_hint || {});
    const ctt = r.contact || {};
    out.innerHTML = `<div class="card"><h2 style="margin:0 0 6px">What I understood</h2>
      <div class="small">${esc(r.summary || "")}</div>
      <div class="small mute" style="margin-top:6px">Caller: ${esc(r.caller || "?")} &middot; Spoke with: ${esc(ctt.name || "?")} &middot; Ramps: <b>${esc(r.ramps)}</b> &middot; Call date: ${esc(r.call_date || "today")}</div>
      ${(r.uncertainties || []).length ? `<div class="small" style="margin-top:8px"><b>Unclear:</b> ${(r.uncertainties || []).map(esc).join("; ")}</div>` : ""}</div>
      <div class="card"><h2 style="margin:0 0 6px">Which carrier?</h2>
      ${cands.length ? `<div class="small mute" style="margin-bottom:6px">Matches found${r.carrier_hint && r.carrier_hint.name ? ` for "${esc(r.carrier_hint.name)}"` : ""}:</div><div class="chips" id="cands">${cands.map((m) => { const c = S.carriers.find((x) => x.carrier_id === m.id); return c ? `<button type="button" class="chip" data-id="${esc(c.carrier_id)}" title="matched on ${esc(m.why.join(", "))}">${esc(c.legal_name)} (${esc(c.carrier_id)})</button>` : ""; }).join("")}</div>` : `<div class="small mute" style="margin-bottom:6px">No match found automatically. Search below.</div>`}
      <label for="rpick" style="margin-top:8px">Attach this call to a request (optional)</label><select id="rpick"><option value="">No request</option>${S.requests.filter((q) => !["Delivered", "Lost", "Cancelled"].includes(q.status)).map((q) => `<option value="${esc(q.request_id)}" ${NOTE_REQ === q.request_id ? "selected" : ""}>${esc(q.request_id)}: ${esc(reqTitle(q))}</option>`).join("")}</select>
      <label for="cpick" style="margin-top:8px">Or search by name</label><input type="text" id="cpick" list="cpl" placeholder="Start typing a carrier name"><datalist id="cpl">${S.carriers.map((c) => `<option value="${esc(c.legal_name)} [${esc(c.carrier_id)}]">`).join("")}</datalist></div>
      <div class="card" id="props"><div class="small mute">Pick a carrier above to see the suggested updates.</div></div>`;
    const pick = (cid) => { state.carrier = S.carriers.find((x) => x.carrier_id === cid) || null; $$("#cands .chip").forEach((b) => b.classList.toggle("on", b.dataset.id === cid)); renderProps(); };
    $$("#cands .chip").forEach((b) => (b.onclick = () => pick(b.dataset.id)));
    $("#rpick").onchange = (e) => { NOTE_REQ = e.target.value || null; };
    $("#cpick").onchange = (e) => { const m = String(e.target.value).match(/\[(C\d+)\]\s*$/); if (m) pick(m[1]); };
    if (cands.length && cands[0].sc >= 5 && (cands.length === 1 || cands[0].sc > cands[1].sc)) pick(cands[0].id);
  };
}

// ---------- home ----------
function activeFilterCount() { return ["from", "to", "base", "tier", "ramps", "status", "load", "cross", "contact", "stale"].filter((k) => UI.f[k]).length; }
function viewHome() {
  const f = UI.f;
  const sel = (id, label, opts, sec) => `<div class="${sec ? "sec" : ""}"><label for="${id}">${label}</label><select id="${id}">${opts}</select></div>`;
  const o = (arr, cur) => arr.map(([v, t]) => `<option value="${v}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("");
  const nTot = S.carriers.length, nQ = S.carriers.filter((c) => c.qualified).length, nEm = S.carriers.filter((c) => hasEmail(c.carrier_id)).length, nRamp = S.carriers.filter((c) => c.best_tier && c.best_tier <= 3).length;
  const GOAL = 500;
  shell("home", `
    <div class="stats">
      <div class="stat"><div class="v">${nTot}</div><div class="l">carriers of ${GOAL} goal</div><div class="pbar" role="progressbar" aria-valuenow="${nTot}" aria-valuemax="${GOAL}"><i style="width:${Math.min(100, Math.round((nTot / GOAL) * 100))}%"></i></div></div>
      <button class="stat" data-stat="q"><div class="v">${nQ}</div><div class="l">qualified (tier 1-4)</div></button>
      <button class="stat" data-stat="email"><div class="v">${nEm}</div><div class="l">with an email</div></button>
      <div class="stat"><div class="v">${nRamp}</div><div class="l">ramps confirmed (tier 1-3)</div></div>
    </div>
    <input class="search" type="search" id="q" aria-label="Search carriers" placeholder="Search name, city, MC/DOT, phone, email" value="${esc(UI.q)}" autocomplete="off">
    <div class="card filters ${UI.fopen ? "open" : ""}" id="filters">
      <div class="fhead"><button id="ftoggle" aria-expanded="${UI.fopen}"><span class="d-only">More filters</span><span class="m-only">Filters</span> <span class="fcount" id="fcount"></span></button><span class="spacer"></span><button class="small" id="clear">Clear filters</button></div>
      <div class="grid fgrid">
      ${sel("f_from", "Lane: picks up in", regionOptions(f.from, true, "Any"))}
      ${sel("f_to", "Lane: delivers to", regionOptions(f.to, true, "Any"))}
      ${sel("f_tier", "Evidence", o([["", "Any"], ["q", "Qualified (tier 1-4)"], ["1", "Tier 1"], ["2", "Tier 2"], ["3", "Tier 3"], ["4", "Tier 4"], ["5", "Tier 5"], ["none", "No evidence"]], f.tier))}
      ${sel("f_ramps", "Trailer ramps", o([["", "Any"], ["Yes", "Yes"], ["Unknown", "Unknown"], ["No", "No"]], f.ramps))}
      ${sel("f_base", "Base state / province", regionOptions(f.base, true, "Any"), 1)}
      ${sel("f_status", "Status", o([["", "Any"], ["Prospect", "Prospect"], ["Active", "Active"], ["Dormant", "Dormant"], ["Do not contact", "Do not contact"], ["Bad data / defunct", "Bad data / defunct"]], f.status), 1)}
      ${sel("f_load", "Load type", o([["", "Any"], ["partial_ltl", "Partial / LTL"], ["full_truckload", "Full truckload"], ["multi_pickup", "Multi-pickup"]], f.load), 1)}
      ${sel("f_cross", "Crosses the border", o([["", "Any"], ["Yes", "Yes"], ["No", "No"], ["Unknown", "Unknown"]], f.cross), 1)}
      ${sel("f_contact", "Has contact info", o([["", "Any"], ["email", "Email"], ["phone", "Phone"]], f.contact), 1)}
      ${sel("f_stale", "Not verified in", o([["", "Any"], ["90", "90 days"], ["180", "180 days"], ["365", "1 year"]], f.stale), 1)}
      ${sel("f_sort", "Sort by", o([["name", "Name"], ["tier", "Best evidence"], ["verified", "Recently verified"]], UI.sort))}
      </div></div>
    <div class="count" id="count" aria-live="polite"></div><div id="results"></div>
    <div class="bar" id="bulk" style="display:none"></div>`);
  const upd = () => { UI.q = $("#q").value; for (const k of ["from", "to", "base", "tier", "ramps", "status", "load", "cross", "contact", "stale"]) UI.f[k] = $("#f_" + k).value; UI.sort = $("#f_sort").value; UI.limit = 300; saveFilters(); renderResults(); };
  let t; $("#q").oninput = () => { clearTimeout(t); t = setTimeout(upd, 150); };
  $$(".filters select").forEach((s) => (s.onchange = upd));
  $$("[data-stat]").forEach((b) => (b.onclick = () => { UI.f = {}; if (b.dataset.stat === "q") UI.f.tier = "q"; else UI.f.contact = "email"; UI.q = ""; saveFilters(); viewHome(); }));
  $("#ftoggle").onclick = () => { UI.fopen = !UI.fopen; $("#filters").classList.toggle("open", UI.fopen); $("#ftoggle").setAttribute("aria-expanded", UI.fopen); };
  $("#clear").onclick = () => { UI.q = ""; UI.f = {}; UI.sel.clear(); UI.limit = 300; saveFilters(); viewHome(); };
  renderResults();
}
function renderResults() {
  const rows = filtered();
  const n = activeFilterCount(); const fc = $("#fcount"); if (fc) { fc.textContent = n || ""; fc.style.display = n ? "" : "none"; }
  $("#count").textContent = `${rows.length} of ${S.carriers.length} carriers` + (UI.f.from || UI.f.to ? " (carriers with no service area set are listed last and marked)" : "");
  if (!rows.length) {
    $("#results").innerHTML = `<div class="empty"><b>${S.carriers.length ? "No carriers match" : "No carriers yet"}</b>${S.carriers.length ? "Try fewer filters or a different search." : "Add your first carrier to get started."}<div class="row">${S.carriers.length ? `<button id="emptyclear">Clear search and filters</button>` : `<a class="btn primary" href="#/new">Add carrier</a>`}</div></div>`;
    const b = $("#emptyclear"); if (b) b.onclick = () => $("#clear").click();
    renderBulk(); return;
  }
  const shown = rows.slice(0, UI.limit);
  const anyCov = shown.some(({ c, notSet }) => notSet || (IDX.service[c.carrier_id] || []).length);
  $("#results").innerHTML = `<table><thead><tr><th class="selc"><label class="sr"><input type="checkbox" id="selall" aria-label="Select all shown"></label></th><th>Carrier</th><th>Base</th><th>Evidence</th><th>Contact</th>${anyCov ? "<th class=\"cov\">Covers</th>" : ""}</tr></thead><tbody>` +
    shown.map(({ c, notSet }) => {
      const k = primaryContact(c.carrier_id); const sa = (IDX.service[c.carrier_id] || []).map((r) => r.region_code);
      const em = hasEmail(c.carrier_id);
      const ver = c.last_verified_date ? `verified ${fmtD(c.last_verified_date)}` : "not verified";
      return `<tr class="clickable" data-id="${c.carrier_id}" data-tier="${c.best_tier || 0}"><td class="selc"><label><input type="checkbox" class="sel" data-id="${c.carrier_id}" aria-label="Select ${esc(c.legal_name)}" ${UI.sel.has(c.carrier_id) ? "checked" : ""}></label></td>
      <td class="nm"><a href="#/carrier/${esc(c.carrier_id)}" style="color:inherit"><b>${esc(c.legal_name)}</b></a><div class="mute small"><span class="mono">${esc(c.authority_ref || "")}</span> ${c.status !== "Prospect" ? `<span class="badge">${esc(c.status)}</span>` : ""}</div><div class="mute small ic">${ico("check")}${esc(ver)}</div></td>
      <td class="base"><span class="ic">${ico("pin")}${esc([c.base_city, c.base_region].filter(Boolean).join(", ") || "-")}</span></td>
      <td class="tier">${tierBadge(c.best_tier)}</td>
      <td class="ct small">${k ? `${k.phone ? `<a class="ic" href="tel:${esc(k.phone)}">${ico("phone")}${esc(k.phone)}</a>` : ""}${k.email ? `<a class="ic" href="mailto:${esc(k.email)}">${ico("mail")}${esc(k.email)}</a>` : ""}${!em ? '<span class="mute">no email</span>' : ""}${!k.phone && !k.email ? '<span class="mute">no phone or email</span>' : ""}` : '<span class="mute">no contact</span>'}</td>
      ${anyCov ? `<td class="cov small">${notSet ? '<span class="badge t4">service area not set</span>' : esc(sa.slice(0, 8).join(" ")) + (sa.length > 8 ? " +" + (sa.length - 8) : "")}</td>` : ""}</tr>`;
    }).join("") + `</tbody></table>` + (rows.length > shown.length ? `<div class="count">Showing ${shown.length} of ${rows.length}. <button class="small" id="more">Show 300 more</button></div>` : "");
  const more = $("#more"); if (more) more.onclick = () => { UI.limit += 300; renderResults(); };
  $$("#results tr.clickable").forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("input,a,label")) return; location.hash = "#/carrier/" + tr.dataset.id; }));
  $$("#results .sel").forEach((cb) => (cb.onchange = () => { cb.checked ? UI.sel.add(cb.dataset.id) : UI.sel.delete(cb.dataset.id); renderBulk(); }));
  $("#selall").onchange = (e) => { shown.forEach(({ c }) => (e.target.checked ? UI.sel.add(c.carrier_id) : UI.sel.delete(c.carrier_id))); $$("#results .sel").forEach((cb) => (cb.checked = e.target.checked)); renderBulk(); };
  renderBulk();
}
function renderBulk() {
  const b = $("#bulk"); const n = UI.sel.size;
  if (!n) { b.style.display = "none"; return; }
  b.style.display = ""; b.classList.toggle("open", UI.bopen);
  b.innerHTML = `<div class="bhead"><b>${n} selected</b><span class="spacer"></span><button class="small m-only" id="b_more" aria-expanded="${UI.bopen}">Actions &#9662;</button><button class="small" id="b_clear">Clear</button></div>
    <div class="bpanel"><select id="b_field" aria-label="Field to change"><option value="status">Set status</option><option value="cross_border">Set crosses border</option><option value="region">Add to service area</option></select>
    <select id="b_val" aria-label="New value"></select><button class="primary small" id="b_apply">Apply</button>
    <button class="small" id="b_export">Export selected</button><span class="spacer"></span><button class="small danger" id="b_del">Delete selected</button></div>`;
  const vals = () => {
    const f = $("#b_field").value;
    $("#b_val").innerHTML = f === "status" ? ["Prospect", "Active", "Dormant", "Do not contact", "Bad data / defunct"].map((x) => `<option>${x}</option>`).join("")
      : f === "cross_border" ? YNU.map((x) => `<option>${x}</option>`).join("") : regionOptions("", false);
  };
  vals(); $("#b_field").onchange = vals;
  $("#b_more").onclick = () => { UI.bopen = !UI.bopen; b.classList.toggle("open", UI.bopen); $("#b_more").setAttribute("aria-expanded", UI.bopen); };
  $("#b_clear").onclick = () => { UI.sel.clear(); UI.bopen = false; renderResults(); };
  $("#b_apply").onclick = async () => {
    const ids = [...UI.sel]; const f = $("#b_field").value, v = $("#b_val").value;
    $("#b_apply").disabled = true;
    try {
      if (f === "region") {
        const { error } = await sb.from("service_area").upsert(ids.map((id) => ({ carrier_id: id, region_code: v, guessed: false })), { onConflict: "carrier_id,region_code" });
        if (error) throw error; await loadAll(["service"]);
      } else {
        const { error } = await sb.from("carrier").update({ [f]: v }).in("carrier_id", ids);
        if (error) throw error; await loadAll(["carriers"]);
      }
      toast(`Updated ${ids.length} carriers`); renderResults();
    } catch (e) { toast(e.message, true); const a = $("#b_apply"); if (a) a.disabled = false; }
  };
  $("#b_export").onclick = () => exportCarriers([...UI.sel]);
  $("#b_del").onclick = async () => {
    const ids = [...UI.sel];
    if (!(await confirmDlg(`Delete ${ids.length} carriers and all their contacts, trailers and evidence? This cannot be undone.`, `Delete ${ids.length}`))) return;
    const { error } = await sb.from("carrier").delete().in("carrier_id", ids);
    if (error) return toast(error.message, true);
    UI.sel.clear(); await loadAll(); toast("Deleted"); renderResults();
  };
}

// ---------- carrier profile ----------
const desktop = () => matchMedia("(min-width:761px)").matches;
function refresh(id) { const y = window.scrollY; viewCarrier(id); window.scrollTo(0, y); }
async function viewCarrier(id, isNew = false) {
  const c = isNew ? { carrier_id: "", legal_name: "", status: "Prospect", operating_type: "Unverified", cross_border: "Unknown", partial_ltl: "Unknown", full_truckload: "Unknown", multi_pickup: "Unknown", first_seen_date: today() } : S.carriers.find((x) => x.carrier_id === id);
  if (!c) { shell("home", `<div class="empty"><b>Carrier not found</b>It may have been deleted.<div class="row"><a class="btn primary" href="#/">Back to search</a></div></div>`); return; }
  const contacts = IDX.contacts[id] || [], trailers = IDX.trailers[id] || [], evidence = IDX.evidence[id] || [];
  const area = new Map((IDX.service[id] || []).map((r) => [r.region_code, r]));
  const chips = (country) => S.regions.filter((r) => r.country === country).map((r) => { const a = area.get(r.code); return `<button type="button" class="chip ${a ? "on" : ""} ${a && a.guessed ? "guess" : ""}" data-r="${r.code}" title="${esc(r.name)}" aria-pressed="${!!a}" aria-label="${esc(r.name)}${a ? (a.guessed ? ", guessed" : ", confirmed") : ""}">${r.code}</button>`; }).join("");
  const sub = (title, fields, rows, table, pk) => `<div class="card"><div class="row"><h2 style="margin:0">${title}</h2><span class="spacer"></span><button class="small" data-add="${table}">+ Add</button></div><div id="list_${table}" style="margin-top:10px">${rows.map((r) => subForm(table, pk, fields, r)).join("") || '<div class="mute small" data-empty>None yet.</div>'}</div></div>`;
  const pk0 = isNew ? null : primaryContact(id);
  const callBtns = !isNew && pk0 ? `${pk0.phone ? `<a class="btn primary" href="tel:${esc(pk0.phone)}">Call ${esc(pk0.phone)}</a>` : ""}${pk0.email ? `<a class="btn" href="mailto:${esc(pk0.email)}">Email</a>` : ""}` : "";
  const open = desktop() || isNew ? "open" : "";
  shell(isNew ? "new" : "home", `
    <div class="row" style="margin-bottom:6px"><a href="#/" class="btn small">&lsaquo; Carriers</a><span class="spacer"></span>${isNew ? "" : `<span class="badge">${esc(c.carrier_id)}</span> ${tierBadge(c.best_tier)} ${c.send_wave ? `<span class="badge">${esc(c.send_wave)}</span>` : ""}`}</div>
    <h1>${isNew ? "Add carrier" : esc(c.legal_name)}</h1>
    ${isNew ? "" : `<div class="mute small" style="margin:-6px 0 10px">${esc([c.base_city, c.base_region].filter(Boolean).join(", "))}${c.authority_ref ? ` &middot; <span class="mono">${esc(c.authority_ref)}</span> <button class="small" id="copyAuth" aria-label="Copy authority number">Copy</button>` : ""}</div>
    <div class="actions">${callBtns}<span class="spacer"></span>
      <details class="menu"><summary aria-label="More actions">&hellip;</summary><div class="pop"><button class="danger small" id="delCarrier">Delete carrier</button></div></details></div>`}
    ${isNew ? "" : `
    ${sub("Contacts", CONTACT_FIELDS, contacts, "contact", "contact_id")}
    ${sub("Evidence", EVIDENCE_FIELDS, evidence, "evidence", "evidence_id")}
    ${sub("Trailers and ramps", TRAILER_FIELDS, trailers, "trailer", "trailer_id")}
    <div class="card"><div class="row"><h2 style="margin:0">Service area</h2><span class="spacer"></span><button class="small" id="confirmSA">Mark all confirmed</button></div>
      <div class="small mute" style="margin:8px 0">Where this carrier will run. Solid = confirmed, dashed outline = guessed from base location or past postings. Tap to add or remove. The base state is always counted.</div>
      <div class="small"><b>Canada</b></div><div class="chips" id="saCA" style="margin:4px 0 8px">${chips("Canada")}</div>
      <div class="small"><b>United States</b></div><div class="chips" id="saUS" style="margin-top:4px">${chips("United States")}</div></div>`}
    ${isNew ? `<div class="card"><h2 style="margin:0 0 6px">Look up in SAFER</h2><div class="small mute" style="margin-bottom:8px">Enter an MC or USDOT number to fill in the profile from the FMCSA registry. Review it, then create the carrier.</div>
      <div class="row"><select id="lkKind" aria-label="Number type" style="max-width:110px"><option value="MC">MC</option><option value="DOT">USDOT</option></select><input type="text" id="lkNum" inputmode="numeric" placeholder="e.g. 493203" aria-label="MC or USDOT number" style="max-width:200px"><button class="primary" id="lkGo" type="button">Look up</button></div>
      <div id="lkOut" class="small" role="status" style="margin-top:8px"></div></div>` : ""}
    <details class="card" ${open}><summary>Profile</summary><div class="grid" id="carrierForm">${CARRIER_FIELDS.map((f) => fieldHTML(f, c[f.k], "c")).join("")}</div>
      <div class="row" style="margin-top:10px"><button class="primary" id="saveCarrier">${isNew ? "Create carrier" : "Save profile"}</button></div></details>
    ${isNew ? "" : `<details class="card"><summary>History</summary><div id="hist" class="hist">Loading...</div></details>`}`);
  let LOOKUP = null;
  if (isNew) {
    const setF = (k, v) => { const el = $(`#carrierForm [data-k="${k}"]`); if (el && v !== undefined && v !== null && v !== "") el.value = v; };
    const doLookup = async () => {
      const out = $("#lkOut"), num = $("#lkNum").value.trim();
      if (!num) { out.textContent = "Enter a number first."; return; }
      const btn = $("#lkGo"); btn.disabled = true; out.innerHTML = `<span class="spinner"></span>Looking up SAFER...`;
      const { data: d, error } = await sb.functions.invoke("safer-lookup", { body: { kind: $("#lkKind").value, number: num } });
      btn.disabled = false;
      if (error || !d || d.error) { out.textContent = "Lookup failed: " + ((d && d.error) || (error && error.message) || "unknown error") + ". You can still fill the form by hand."; return; }
      if (!d.found) { out.textContent = "Nothing found in SAFER for that number."; return; }
      LOOKUP = d;
      const mc = (d.mc_numbers || [])[0] || "";
      const auth = [mc, d.usdot ? "USDOT " + d.usdot : ""].filter(Boolean).join(" / ");
      const dup = S.carriers.find((x) => { const a = (x.authority_ref || "").replace(/\D/g, " "); return (mc && new RegExp("(^| )" + mc.replace(/\D/g, "") + "( |$)").test(a)) || (d.usdot && new RegExp("(^| )" + d.usdot + "( |$)").test(a)); });
      const type = d.carrier_and_broker ? "Carrier/broker (dual authority)" : d.is_broker ? "Broker / arranger only" : "Asset carrier";
      const region = S.regions.find((r) => r.code === d.base_region);
      setF("legal_name", d.dba_name && d.dba_name !== d.legal_name ? `${titleCase(d.legal_name)} (dba ${titleCase(d.dba_name)})` : titleCase(d.legal_name));
      setF("operating_type", type); setF("authority_ref", auth); setF("base_city", titleCase(d.base_city));
      if (region) { setF("base_region", region.code); if (region.country === "Canada") setF("cross_border", "Yes"); }
      setF("last_verified_date", today());
      setF("source_notes", `SAFER lookup ${today()}: ${d.source_url}`);
      setF("notes", `SAFER ${today()}: ${d.authority_status || "status unknown"}, ${d.entity_type || "entity unknown"}, ${d.power_units || "?"} power units, ${d.drivers || "?"} drivers.${d.phone ? " Phone " + d.phone + "." : ""}${d.is_broker ? " Has broker authority; review before sending." : ""}${d.authority_status === "NOT AUTHORIZED" ? " Operating authority NOT AUTHORIZED; confirm before sending." : ""}`);
      const warn = [dup ? `<b>Already in the database:</b> <a href="#/carrier/${esc(dup.carrier_id)}">${esc(dup.legal_name)} (${esc(dup.carrier_id)})</a>.` : "", d.is_broker ? "Broker authority on file." : "", d.authority_status === "NOT AUTHORIZED" ? "Authority NOT AUTHORIZED." : "", !region && d.base_region ? `Base region ${esc(d.base_region)} is not in the region list; set it by hand.` : ""].filter(Boolean).join(" ");
      out.innerHTML = `Found <b>${esc(d.legal_name)}</b>, ${esc(d.physical_address || "")}. ${esc(d.authority_status || "")}. Profile filled in below${d.phone ? "; the phone will be saved as a contact" : ""}. ${warn}`;
      $("#carrierForm").closest("details").open = true;
    };
    $("#lkGo").onclick = doLookup;
    $("#lkNum").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); doLookup(); } };
  }
  $("#saveCarrier").onclick = async () => {
    const o = collect($("#carrierForm"), CARRIER_FIELDS);
    if (!o.legal_name) return toast("Legal name is required", true);
    if (isNew) o.carrier_id = nextId("C", 4, S.carriers.map((x) => x.carrier_id));
    else o.carrier_id = id;
    const btn = $("#saveCarrier"); btn.disabled = true;
    const { error } = await sb.from("carrier").upsert(o);
    if (error) { btn.disabled = false; return toast(error.message, true); }
    if (isNew && LOOKUP && LOOKUP.phone) {
      const cid = nextId("K", 5, S.contacts.map((x) => x.contact_id));
      const { error: ce } = await sb.from("contact").insert({ contact_id: cid, carrier_id: o.carrier_id, contact_name: null, role: "Dispatch mailbox / office", phone: LOOKUP.phone, phone_type: "Office / main", email_status: "Unverified", is_primary: true, preferred_channel: "Phone", consent_basis: "Implied (published business address)", opt_out: false, notes: "Phone from SAFER registry " + today() });
      if (ce) toast("Carrier saved, but the phone contact failed: " + ce.message, true);
      await loadAll(["contacts"]);
    }
    await loadAll(["carriers"]); toast("Saved");
    if (isNew) location.hash = "#/carrier/" + o.carrier_id; else refresh(id);
  };
  if (isNew) return;
  const ca = $("#copyAuth"); if (ca) ca.onclick = () => copyText(c.authority_ref);
  $("#delCarrier").onclick = async () => {
    if (!(await confirmDlg(`Delete ${c.legal_name} and all its contacts, trailers and evidence? This cannot be undone.`, "Delete carrier"))) return;
    const { error } = await sb.from("carrier").delete().eq("carrier_id", id);
    if (error) return toast(error.message, true);
    await loadAll(); toast("Deleted"); location.hash = "#/";
  };
  $$(".chip").forEach((ch) => (ch.onclick = async () => {
    const r = ch.dataset.r; const has = area.has(r);
    ch.disabled = true;
    const { error } = has ? await sb.from("service_area").delete().eq("carrier_id", id).eq("region_code", r)
      : await sb.from("service_area").insert({ carrier_id: id, region_code: r, guessed: false });
    if (error) { ch.disabled = false; return toast(error.message, true); }
    await loadAll(["service"]); refresh(id);
  }));
  $("#confirmSA").onclick = async () => {
    const { error } = await sb.from("service_area").update({ guessed: false }).eq("carrier_id", id);
    if (error) return toast(error.message, true); await loadAll(["service"]); refresh(id);
  };
  wireSub(id, "contact", "contact_id", CONTACT_FIELDS, "K", 5, "contacts");
  wireSub(id, "trailer", "trailer_id", TRAILER_FIELDS, "T", 4, "trailers");
  wireSub(id, "evidence", "evidence_id", EVIDENCE_FIELDS, "E", 5, "evidence");
  loadHistory(id);
}
function summaryHTML(table, r) {
  const link = (v) => (/^https?:\/\//i.test(v || "") ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 40))}</a>` : esc(v || ""));
  if (table === "contact") {
    const nm = r.contact_name || (r.role && r.role !== "Unknown" ? r.role : "") || "Contact";
    return `<div class="main"><b>${esc(nm)}</b> ${r.is_primary ? '<span class="badge t3">Primary</span>' : ""} ${r.opt_out ? '<span class="badge t4">Opted out</span>' : ""}
      <div class="l2">${r.role && r.contact_name ? `<span class="mute">${esc(r.role)}</span>` : ""}${r.phone ? `<a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ""}${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a> <span class="mute">${esc(r.email_status || "")}</span>` : ""}${!r.phone && !r.email ? '<span class="mute">no phone or email</span>' : ""}</div></div>`;
  }
  if (table === "trailer") {
    return `<div class="main"><b>${esc(r.trailer_type || "Trailer")}</b>${r.length_ft ? ` <span class="mute">${esc(r.length_ft)} ft</span>` : ""}
      <div class="l2"><span>Ramps: ${esc(r.ramp_status || "Unknown")}</span>${r.unit_count ? `<span>${esc(r.unit_count)} units</span>` : ""}${r.winch && r.winch !== "Unknown" ? `<span>Winch: ${esc(r.winch)}</span>` : ""}</div></div>`;
  }
  return `<div class="main">${tierBadge(r.evidence_tier)} <b>${esc(r.claim || "")}</b>
    <div class="l2"><span class="mute">${esc(r.source_type || "")}${r.observed_date ? " &middot; " + esc(fmtD(r.observed_date)) : ""}</span>${r.source_ref ? `<span>${link(r.source_ref)}</span>` : ""}</div>${r.detail ? `<div class="small mute">${esc(String(r.detail).slice(0, 160))}</div>` : ""}</div>`;
}
function subForm(table, pk, fields, r, editing = false) {
  const id = r[pk] || "new" + Math.random().toString(36).slice(2, 6);
  return `<div class="sub" data-pk="${esc(r[pk] || "")}">
    <div class="summ" ${editing ? "hidden" : ""}>${summaryHTML(table, r)}<button class="small" data-edit>Edit</button></div>
    <div class="edit" ${editing ? "" : "hidden"}><div class="mute small">${esc(r[pk] || "New entry")}</div>
    <div class="grid" style="margin-top:8px">${fields.map((f) => fieldHTML(f, r[f.k], id)).join("")}</div>
    <div class="row" style="margin-top:10px"><button class="primary small" data-save>Save</button><button class="small" data-cancel>Cancel</button><span class="spacer"></span>${r[pk] ? `<button class="small danger" data-del>Delete</button>` : ""}</div></div></div>`;
}
function wireSub(carrierId, table, pk, fields, prefix, width, stateKey) {
  const list = $("#list_" + table);
  const bind = (root) => {
    const toEdit = (on) => { $(".summ", root).hidden = on; $(".edit", root).hidden = !on; if (on) { const f = $("input,select,textarea", $(".edit", root)); if (f) f.focus(); } };
    $("[data-edit]", root).onclick = () => toEdit(true);
    $("[data-cancel]", root).onclick = () => { if (!root.dataset.pk) { root.remove(); if (!$(".sub", list)) list.innerHTML = '<div class="mute small" data-empty>None yet.</div>'; return; } refresh(carrierId); };
    $("[data-save]", root).onclick = async () => {
      const o = collect(root, fields); let rid = root.dataset.pk;
      if (!rid) rid = nextId(prefix, width, (S[stateKey] || []).map((x) => x[pk]));
      o[pk] = rid; o.carrier_id = carrierId;
      if (table === "contact" && o.email) o.email = o.email.toLowerCase();
      if (table === "evidence" && !o.source_type) return toast("Source type is required", true);
      if (table === "trailer" && !o.trailer_type) return toast("Trailer type is required", true);
      const sv = $("[data-save]", root); sv.disabled = true;
      if (table === "contact" && o.is_primary) {
        const { error: e1 } = await sb.from("contact").update({ is_primary: false }).eq("carrier_id", carrierId).neq("contact_id", rid);
        if (e1) { sv.disabled = false; return toast(e1.message, true); }
      }
      const { error } = await sb.from(table).upsert(o);
      if (error) { sv.disabled = false; return toast(error.message, true); }
      await loadAll([stateKey, "carriers"]); toast("Saved"); refresh(carrierId);
    };
    const del = $("[data-del]", root);
    if (del) del.onclick = async () => {
      if (!(await confirmDlg("Delete this entry?"))) return;
      const { error } = await sb.from(table).delete().eq(pk, root.dataset.pk);
      if (error) return toast(error.message, true);
      await loadAll([stateKey, "carriers"]); toast("Deleted"); refresh(carrierId);
    };
  };
  $$(".sub", list).forEach(bind);
  $(`[data-add="${table}"]`).onclick = () => {
    const defaults = table === "contact" ? { role: "Unknown", phone_type: "Unknown", email_status: "Unverified", preferred_channel: "Unknown", consent_basis: "Unknown - confirm", is_primary: !(IDX.contacts[carrierId] || []).length }
      : table === "trailer" ? { ramp_status: "Unknown", winch: "Unknown", ownership: "Unknown", assigned_truck_confirmed: "Unknown" }
      : { claim: "Step deck (ramps unknown)", evidence_tier: 4, observed_date: today(), observed_by: "" };
    const tmp = document.createElement("div"); tmp.innerHTML = subForm(table, pk, fields, defaults, true);
    const el = tmp.firstElementChild; const em = $("[data-empty]", list); if (em) em.remove();
    list.prepend(el); bind(el); const f0 = $("input,select,textarea", el); if (f0) f0.focus();
  };
}
async function loadHistory(id) {
  const { data, error } = await sb.from("audit_log").select("at,table_name,action,old_row,new_row").eq("row_id", id).order("at", { ascending: false }).limit(15);
  const el = $("#hist"); if (!el) return;
  if (error) { el.textContent = "History unavailable."; return; }
  if (!data.length) { el.textContent = "No edits recorded yet."; return; }
  el.innerHTML = data.map((h) => {
    let what = h.action;
    if (h.action === "UPDATE" && h.old_row && h.new_row) { const ch = Object.keys(h.new_row).filter((k) => JSON.stringify(h.new_row[k]) !== JSON.stringify(h.old_row[k])); what = "changed " + ch.join(", "); }
    return `<div>${esc(new Date(h.at).toLocaleString())} - ${esc(h.table_name)} ${esc(what)}</div>`;
  }).join("");
}

// ---------- import / export ----------
const TABLES = { carrier: "carrier_id", contact: "contact_id", trailer: "trailer_id", load_request: "request_id", evidence: "evidence_id", sighting: "sighting_id", interaction: "interaction_id", service_area: "carrier_id,region_code" };
const IMPORT_ORDER = ["carrier", "contact", "trailer", "load_request", "evidence", "sighting", "interaction", "service_area"];
function exportCarriers(ids) {
  const rows = S.carriers.filter((c) => !ids || ids.includes(c.carrier_id)).map((c) => {
    const k = primaryContact(c.carrier_id) || {};
    return { ...c, primary_contact: k.contact_name, primary_phone: k.phone, primary_email: k.email, service_area: (IDX.service[c.carrier_id] || []).map((r) => r.region_code).join(" "), ramps: (IDX.trailers[c.carrier_id] || []).map((t) => t.ramp_status).join(" ") };
  });
  const cols = ["carrier_id", "legal_name", "operating_type", "authority_ref", "base_city", "base_region", "website", "status", "cross_border", "partial_ltl", "full_truckload", "multi_pickup", "best_tier", "send_wave", "qualified", "primary_contact", "primary_phone", "primary_email", "service_area", "ramps", "last_verified_date", "notes"];
  download(`carriers_${today()}.csv`, toCSV(rows, cols));
}
function viewData() {
  shell("data", `
    <h1>Import / export</h1>
    <div class="card"><h2>Export</h2><div class="row">
      <button id="x_car">Carriers (search view with primary contact)</button>
      ${Object.keys(TABLES).map((t) => `<button class="small" data-x="${t}">${t}</button>`).join("")}</div>
      <div class="small mute" style="margin-top:6px">Full-table exports are backups you can re-import.</div></div>
    <div class="card"><h2>Import CSV files</h2>
      <div class="small mute" style="margin-bottom:8px">Pick one or several files. Names must look like <code>01_carrier.csv</code>, <code>02_contact.csv</code> (the part after the number is the table). Existing IDs are updated, new IDs are added, nothing is deleted. Files load in table order.</div>
      <input type="file" id="files" accept=".csv" multiple><div id="importLog" class="small" style="margin-top:10px;white-space:pre-wrap"></div>
      <div class="row" style="margin-top:10px"><button class="primary" id="doImport">Import</button></div></div>`);
  $("#x_car").onclick = () => exportCarriers();
  $$("[data-x]").forEach((b) => (b.onclick = async () => { try { const t = b.dataset.x; const d = await fetchAll(t); const cols = d.length ? Object.keys(d[0]).filter((c) => c !== "gross_profit") : []; download(`${t}_${today()}.csv`, toCSV(d, cols)); } catch (e) { toast(e.message, true); } }));
  $("#doImport").onclick = async () => {
    const files = [...$("#files").files]; const log = $("#importLog"); log.textContent = "";
    if (!files.length) return toast("Choose files first", true);
    const jobs = [];
    for (const f of files) {
      const m = f.name.toLowerCase().match(/^(?:\d+_)?([a-z_]+)(?:_\d{4}-\d{2}-\d{2})?\.csv$/);
      if (!m || !TABLES[m[1]]) { log.textContent += `Skipped ${f.name}: cannot tell which table it is\n`; continue; }
      jobs.push({ f, table: m[1] });
    }
    jobs.sort((a, b) => IMPORT_ORDER.indexOf(a.table) - IMPORT_ORDER.indexOf(b.table));
    for (const { f, table } of jobs) {
      try {
        const rows = parseCSV(await f.text()); const head = rows.shift().map((h) => h.trim());
        const recs = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim() === "" ? null : r[i].trim()])));
        for (let i = 0; i < recs.length; i += 200) {
          const { error } = await sb.from(table).upsert(recs.slice(i, i + 200), { onConflict: TABLES[table] });
          if (error) throw error;
        }
        log.textContent += `${table}: ${recs.length} rows imported\n`;
      } catch (e) { log.textContent += `${table}: FAILED - ${e.message}\n`; toast(`${table} failed: ${e.message}`, true); break; }
    }
    await loadAll(); log.textContent += "Done.\n";
  };
}

// ---------- auth + router ----------
function viewLogin(msg = "") {
  $app.innerHTML = `<form class="login card" id="loginForm" autocomplete="on"><h1>MTX Carriers</h1><div class="small mute" style="margin-bottom:10px">Sign in to continue.</div>
    <label for="em">Email</label><input type="email" id="em" name="email" autocomplete="username" required autofocus><div style="height:8px"></div>
    <label for="pw">Password</label><input type="password" id="pw" name="password" autocomplete="current-password" required>
    <div class="small" style="color:var(--bad);margin:8px 0" id="err">${esc(msg)}</div><button class="primary" id="go" type="submit" style="width:100%">Sign in</button></form>`;
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    $("#err").textContent = ""; $("#go").disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $("#em").value.trim(), password: $("#pw").value });
    $("#go").disabled = false;
    if (error) $("#err").textContent = error.message;
  };
}
// ---------- requests ----------
const REQ_STATUS = ["Open", "Quoted", "Booked", "In transit", "Delivered", "Lost", "Cancelled"];
const REQ_LABEL = { Open: "Sourcing", Quoted: "Quote sent", Booked: "Booked", "In transit": "In transit", Delivered: "Delivered", Lost: "Lost", Cancelled: "Cancelled" };
const PRIORITIES = ["Urgent", "High", "Normal", "Low"];
const OWNERS = ["Leonard", "John", "Unassigned"];
const PRI_RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
const money = (n, cur) => (n == null || n === "" ? "-" : Number(n).toLocaleString("en-CA", { maximumFractionDigits: 0 }) + (cur && cur !== "Unknown" ? " " + cur : ""));
function reqTitle(q) {
  const lane = [[q.origin_city, q.origin_region].filter(Boolean).join(" "), [q.dest_city, q.dest_region].filter(Boolean).join(" ")].filter(Boolean).join(" to ");
  return [q.customer, lane, q.equipment_description].filter(Boolean).join(" / ") || q.request_id;
}
// one row per carrier contacted: latest touch, best (lowest) rate seen
function reqCarriers(rid) {
  const by = {};
  for (const i of IDX.reqInt[rid] || []) {
    const o = (by[i.carrier_id] ||= { carrier_id: i.carrier_id, last: i, n: 0, rate: null, cur: null });
    o.n++;
    if (String(i.interaction_date || "") >= String(o.last.interaction_date || "")) o.last = i;
    if (i.quote_amount != null && (o.rate == null || Number(i.quote_amount) < o.rate)) { o.rate = Number(i.quote_amount); o.cur = i.currency; o.tax = i.quote_tax; o.until = i.quote_valid_until; }
  }
  return Object.values(by).sort((a, b) => (a.rate == null) - (b.rate == null) || a.rate - b.rate || String(b.last.interaction_date).localeCompare(String(a.last.interaction_date)));
}
const reqBest = (rid) => reqCarriers(rid).find((x) => x.rate != null) || null;
const priBadge = (p) => `<span class="badge ${p === "Urgent" ? "t4" : p === "High" ? "t3" : ""}">${esc(p)}</span>`;

const STEPS = ["Open", "Quoted", "Booked", "In transit", "Delivered"];
function reqStepper(q) {
  if (["Lost", "Cancelled"].includes(q.status)) return `<div class="closedbar"><b>${esc(REQ_LABEL[q.status])}</b><span class="spacer"></span><button type="button" class="closebtn" data-st="Open">Reopen</button></div>`;
  const i = STEPS.indexOf(q.status);
  return `<div class="stepper" role="group" aria-label="Stage">${STEPS.map((st, k) => `<button type="button" class="step ${k < i ? "past" : k === i ? "cur" : ""}" data-st="${st}" ${k === i ? 'aria-current="step"' : ""}>${esc(REQ_LABEL[st])}</button>`).join("")}</div><div class="row endrow"><button type="button" class="closebtn linkbtn" data-st="Lost">Mark lost</button><button type="button" class="closebtn linkbtn" data-st="Cancelled">Cancel request</button></div>`;
}
const NEXT_ST = { Open: "Quoted", Quoted: "Booked", Booked: "In transit", "In transit": "Delivered" };
const DONE_OPTS = [["Quoted", "Quote sent to customer"], ["Booked", "Booked with a carrier"], ["In transit", "In transit (picked up)"], ["Delivered", "Delivered"], ["Lost", "Lost (went elsewhere)"], ["Cancelled", "Cancelled / no longer needed"]];
const reqAge = (q) => (q.received_date ? Math.floor((Date.now() - new Date(q.received_date + "T12:00:00").getTime()) / 864e5) : null);
async function moveReq(id, status, beforeId) {
  const q = S.requests.find((x) => x.request_id === id); if (!q) return;
  const col = $(`.col[data-st="${status}"]`);
  const orig = [...col.querySelectorAll(".rcard")].map((c) => c.dataset.id);
  const ids = orig.filter((x) => x !== id);
  const at = beforeId && ids.includes(beforeId) ? ids.indexOf(beforeId) : ids.length;
  ids.splice(at, 0, id);
  const statusChanged = q.status !== status;
  if (!statusChanged && ids.join() === orig.join()) return;
  if (statusChanged && ["Booked", "In transit"].includes(status) && !(await bookGuard(q))) return viewRequests();
  const extra = statusChanged ? { Quoted: { quote_sent_date: today() }, "In transit": { picked_up_date: today() }, Delivered: { delivered_date: today() } }[status] || {} : {};
  const jobs = [];
  ids.forEach((rid, k) => {
    const r = S.requests.find((x) => x.request_id === rid), order = (k + 1) * 10, patch = {};
    if (!r || (r.sort_order !== order)) patch.sort_order = order;
    if (rid === id && statusChanged) Object.assign(patch, { status }, extra);
    if (Object.keys(patch).length) jobs.push(sb.from("load_request").update(patch).eq("request_id", rid));
  });
  const res = await Promise.all(jobs); const bad = res.find((r) => r.error);
  if (bad) toast(bad.error.message, true);
  await loadAll(["requests"]);
  toast(statusChanged ? `${id} moved to ${REQ_LABEL[status]}` : "Order saved");
  viewRequests();
}
const REP_LABEL = { Leonard: "Len", John: "John" };
// Tell the customer which rep has the load. Only for a real rep, and only when the owner changed.
async function notifyAssign(id, owner, prev) {
  if (!REP_LABEL[owner] || owner === prev) return;
  const { data, error } = await sb.functions.invoke("notify-assignment", { body: { request_id: id } });
  if (error || (data && data.error)) return toast(`Assigned, but the email failed: ${(data && data.error) || error.message}`, true);
  if (data && data.sent) toast(`${id} assigned to ${REP_LABEL[owner]}. Emailed ${data.to.join(", ")}`);
}
async function assignReq(id, owner) {
  const q = S.requests.find((x) => x.request_id === id); if (!q || q.owner === owner) return;
  const prev = q.owner;
  const { error } = await sb.from("load_request").update({ owner }).eq("request_id", id);
  if (error) return toast(error.message, true);
  await loadAll(["requests"]);
  toast(owner === "Unassigned" ? `${id} unassigned` : `${id} assigned to ${REP_LABEL[owner] || owner}`);
  viewRequests();
  notifyAssign(id, owner, prev);
}
async function closeReqs(ids, status) {
  if (!ids.length) return;
  if (["Booked", "In transit"].includes(status)) { for (const rid of ids) { if (!(await bookGuard(S.requests.find((x) => x.request_id === rid)))) return; } }
  const extra = { Quoted: { quote_sent_date: today() }, "In transit": { picked_up_date: today() }, Delivered: { delivered_date: today() } }[status] || {};
  const { error } = await sb.from("load_request").update({ status, sort_order: null, ...extra }).in("request_id", ids);
  if (error) return toast(error.message, true);
  await loadAll(["requests"]);
  toast(ids.length === 1 ? `${ids[0]} marked ${status}` : `${ids.length} requests marked ${status}`);
  const onReq = location.hash.startsWith("#/request/");
  if (onReq && ids.length === 1 && !["Lost", "Cancelled"].includes(status)) viewRequest(ids[0]);
  else if (onReq) location.hash = "#/requests";
  else viewRequests();
}
function viewRequests() {
  const V = (UI.rv ||= { mode: "board", owner: "", done: false });
  const recentDelivered = (q) => q.status !== "Delivered" || !q.delivered_date || Date.now() - new Date(q.delivered_date + "T12:00:00").getTime() < 14 * 864e5;
  const live = S.requests.filter((q) => V.done || (!["Lost", "Cancelled"].includes(q.status) && recentDelivered(q))).filter((q) => !V.owner || q.owner === V.owner);
  const sorted = (arr) => [...arr].sort((a, b) => (a.sort_order == null ? (b.sort_order == null ? 0 : -1) : b.sort_order == null ? 1 : a.sort_order - b.sort_order) || PRI_RANK[a.priority] - PRI_RANK[b.priority] || String(b.received_date || "").localeCompare(String(a.received_date || "")) || b.request_id.localeCompare(a.request_id));
  const ageTxt = (q) => { const a = reqAge(q); if (a == null) return ""; const stale = a >= 7 && ["Open", "Quoted"].includes(q.status); return `<span class="${stale ? "stale" : ""}">${esc(fmtShort(q.received_date))} &middot; ${a === 0 ? "today" : a + "d ago"}</span>`; };
  const avatar = (o) => `<span class="avatar${o === "Unassigned" ? " none" : ""}" title="${esc(o)}">${o === "Unassigned" ? "" : esc(o[0])}</span>`;
  const assignMenu = (q) => {
    const it = (o) => `<button type="button" class="menuitem assignitem${q.owner === o ? " on" : ""}" data-id="${esc(q.request_id)}" data-owner="${o}">${avatar(o)}<span>${esc(REP_LABEL[o])}</span></button>`;
    const label = q.owner === "Unassigned" ? `Assign ${q.request_id}` : `${q.request_id} is with ${REP_LABEL[q.owner] || q.owner}. Change`;
    return `<details class="menu amenu"><summary aria-label="${esc(label)}" title="${esc(q.owner === "Unassigned" ? "Assign" : REP_LABEL[q.owner] || q.owner)}">${avatar(q.owner)}</summary><div class="pop"><div class="pophead">Assign to</div>${it("Leonard")}${it("John")}${q.owner !== "Unassigned" ? `<div class="popsep"></div><button type="button" class="menuitem assignitem" data-id="${esc(q.request_id)}" data-owner="Unassigned">Unassign</button>` : ""}</div></details>`;
  };
  const priTag = (p) => (PRIORITIES.includes(p) ? `<span class="pri" data-pri="${esc(p)}">${esc(p)}</span>` : "");
  const doneSel = (q) => { if (!["Open", "Quoted", "Booked", "In transit"].includes(q.status)) return ""; const opts = DONE_OPTS.filter(([v]) => v !== q.status), mv = opts.filter(([v]) => !["Lost", "Cancelled"].includes(v)), en = opts.filter(([v]) => ["Lost", "Cancelled"].includes(v)); const it = (v, l, neg) => `<button type="button" class="menuitem ${neg ? "neg" : ""}" data-id="${esc(q.request_id)}" data-st="${v}">${esc(l)}</button>`; return `<details class="menu cmenu"><summary aria-label="Actions for ${esc(q.request_id)}">&bull;&bull;&bull;</summary><div class="pop"><div class="pophead">Move to</div>${mv.map(([v, l]) => it(v, l)).join("")}<div class="popsep"></div>${en.map(([v, l]) => it(v, l, 1)).join("")}</div></details>`; };
  const shipLine = (q) => {
    if (!["Booked", "In transit", "Delivered"].includes(q.status)) return "";
    const car = q.booked_carrier_id ? (S.carriers.find((c) => c.carrier_id === q.booked_carrier_id) || {}).legal_name : "";
    const late = q.status === "In transit" && q.delivery_date_est && q.delivery_date_est < today();
    const bits = [car ? `<b>${esc(car)}</b>` : "", q.status === "Delivered" ? (q.delivered_date ? "delivered " + esc(fmtShort(q.delivered_date)) : "") : [q.pickup_date ? "pickup " + esc(fmtShort(q.pickup_date)) : "", q.delivery_date_est ? `<span class="${late ? "stale" : ""}">ETA ${esc(fmtShort(q.delivery_date_est))}${late ? " (late)" : ""}</span>` : ""].filter(Boolean).join(" &middot; "), q.status !== "Delivered" && q.driver_phone ? `<a href="tel:${esc(q.driver_phone)}">${esc(q.driver_phone)}</a>` : ""].filter(Boolean);
    return bits.length ? `<div class="small" style="margin-top:2px">${bits.join(" &middot; ")}</div>` : "";
  };
  const card = (q) => {
    const cs = reqCarriers(q.request_id), best = reqBest(q.request_id);
    return `<div class="rcard" draggable="true" data-pri="${esc(q.priority)}" data-id="${esc(q.request_id)}"><div class="rtop">${priTag(q.priority)}<span class="mute small">${esc(q.request_id)}</span><span class="spacer"></span>${assignMenu(q)}${doneSel(q)}</div>
      <a class="rtitle" draggable="false" href="#/request/${esc(q.request_id)}">${esc(reqTitle(q))}</a>
      <div class="small mute">${cs.length ? `${cs.length} carrier${cs.length === 1 ? "" : "s"} contacted` : "No carriers contacted"}${best ? ` &middot; best <b>${esc(money(best.rate, best.cur))}</b>` : ""}</div>
      <div class="small mute">${[q.ramps_required === "Yes" ? "Ramps needed" : "", q.posted ? "posted" : "", q.customer_sell != null ? `sell ${esc(money(q.customer_sell, q.currency))}` : "", ageTxt(q)].filter(Boolean).join(" &middot; ")}</div>
      ${shipLine(q)}</div>`;
  };
  const cols = (V.done ? REQ_STATUS : ["Open", "Quoted", "Booked", "In transit", "Delivered"]);
  const body = V.mode === "board"
    ? `<div class="board">${cols.map((st) => { const items = sorted(live.filter((q) => q.status === st)); return `<section class="col" data-st="${st}" aria-label="${esc(REQ_LABEL[st])}"><h2>${esc(REQ_LABEL[st])} <span class="badge">${items.length}</span></h2>${items.map(card).join("") || '<div class="small mute">Nothing here</div>'}</section>`; }).join("")}</div>`
    : `<div class="row bulkbar" style="margin-bottom:8px"><span class="small mute">Tick requests, then move or close them together:</span><select id="bulksel" aria-label="Close selected as" style="width:auto"><option value="">Move selected to...</option>${DONE_OPTS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select><button id="bulkgo" type="button">Apply</button></div><table><thead><tr><th style="width:32px"><input type="checkbox" id="selall" aria-label="Select all"></th><th>Request</th><th>Priority</th><th>Owner</th><th>Status</th><th>Contacted</th><th>Best rate</th><th>Sell</th></tr></thead><tbody>${sorted(live).map((q) => { const b = reqBest(q.request_id); return `<tr class="clickable" data-id="${esc(q.request_id)}"><td><input type="checkbox" class="rsel" value="${esc(q.request_id)}" aria-label="Select ${esc(q.request_id)}"></td><td><a href="#/request/${esc(q.request_id)}" style="color:inherit"><b>${esc(reqTitle(q))}</b></a><div class="small mute">${esc(q.request_id)}${q.received_date ? " &middot; " + ageTxt(q) : ""}</div></td><td>${priBadge(q.priority)}</td><td>${esc(q.owner)}</td><td>${esc(REQ_LABEL[q.status])}</td><td>${reqCarriers(q.request_id).length}</td><td>${b ? esc(money(b.rate, b.cur)) : "-"}</td><td>${esc(money(q.customer_sell, q.currency))}</td></tr>`; }).join("")}</tbody></table>`;
  shell("requests", `<div class="row" style="margin-bottom:10px"><h1 style="margin:0">Requests</h1><span class="spacer"></span><a class="btn primary" href="#/request-new">New request</a></div>
    <div class="row" style="margin-bottom:12px"><div class="seg" role="group" aria-label="View"><button class="${V.mode === "board" ? "on" : ""}" data-m="board">Board</button><button class="${V.mode === "list" ? "on" : ""}" data-m="list">List</button></div>
      <select id="rowner" aria-label="Owner" style="width:auto"><option value="">Everyone</option>${OWNERS.map((o) => `<option ${V.owner === o ? "selected" : ""}>${o}</option>`).join("")}</select>
      <label class="check" style="margin:0"><input type="checkbox" id="rdone" ${V.done ? "checked" : ""}>Show finished</label></div>
    ${live.length || V.mode === "board" ? body : '<div class="empty"><b>No requests</b>Add the first one.</div>'}`);
  $$("[data-m]").forEach((b) => (b.onclick = () => { V.mode = b.dataset.m; viewRequests(); }));
  $("#rowner").onchange = (e) => { V.owner = e.target.value; viewRequests(); };
  $("#rdone").onchange = (e) => { V.done = e.target.checked; viewRequests(); };
  $$(".menuitem[data-st]").forEach((b) => (b.onclick = () => closeReqs([b.dataset.id], b.dataset.st)));
  $$(".assignitem").forEach((b) => (b.onclick = (e) => { e.preventDefault(); b.closest("details").open = false; assignReq(b.dataset.id, b.dataset.owner); }));
  $$(".rcard").forEach((c) => {
    c.ondragstart = (e) => { e.dataTransfer.setData("text/plain", c.dataset.id); e.dataTransfer.effectAllowed = "move"; setTimeout(() => c.classList.add("dragging"), 0); };
    c.ondragend = () => { c.classList.remove("dragging"); $$(".dropline").forEach((x) => x.remove()); $$(".col.over").forEach((x) => x.classList.remove("over")); };
  });
  $$(".board .col").forEach((col) => {
    const clearLine = () => col.querySelectorAll(".dropline").forEach((x) => x.remove());
    col.ondragover = (e) => {
      e.preventDefault(); e.dataTransfer.dropEffect = "move"; col.classList.add("over");
      const before = [...col.querySelectorAll(".rcard:not(.dragging)")].find((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
      col._before = before ? before.dataset.id : null;
      let line = col.querySelector(".dropline");
      if (!line) { line = document.createElement("div"); line.className = "dropline"; }
      if (before) { if (line.nextElementSibling !== before) before.before(line); } else if (line !== col.lastElementChild) col.append(line);
    };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) { col.classList.remove("over"); clearLine(); } };
    col.ondrop = (e) => { e.preventDefault(); col.classList.remove("over"); clearLine(); const id = e.dataTransfer.getData("text/plain"); if (id) moveReq(id, col.dataset.st, col._before); };
  });
  $$(".rcard").forEach((c) => (c.onclick = (e) => { if (e.target.closest("a,button,summary,details")) return; location.hash = "#/request/" + c.dataset.id; }));
  if ($("#selall")) {
    $("#selall").onchange = (e) => $$(".rsel").forEach((c) => (c.checked = e.target.checked));
    $("#bulkgo").onclick = () => { const ids = $$(".rsel").filter((c) => c.checked).map((c) => c.value), st = $("#bulksel").value; if (!ids.length || !st) return toast("Tick some requests and choose an outcome", true); closeReqs(ids, st); };
  }
  $$("tr.clickable").forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("a,input")) return; location.hash = "#/request/" + tr.dataset.id; }));
}

// Quote helper: sell = buy / (1 - margin), rounded up to $25. Margin is Len's call, so it starts empty.
function quoteCard(q, best) {
  const warn = [];
  if (best) {
    if (!best.cur || best.cur === "Unknown") warn.push("The rate has no currency.");
    if (!best.tax || best.tax === "Unknown") warn.push("It is not recorded whether the rate includes tax.");
    if (best.until && best.until < today()) warn.push("This quote has expired. Reconfirm before using it.");
  }
  const note = { Low: "Budget estimate. No truck reserved.", Normal: "Conditional on documents or payment. Not authority to dispatch." }[q.priority] || "";
  return `<div class="card c-quote"><h2>Quote helper</h2><div class="small mute" style="margin-bottom:8px">${best ? "Starts from the lowest rate logged on this request." : "No rate logged yet. Enter the carrier's buy price."} Margin is your call, so it starts empty.</div>
    <div class="grid"><div><label for="qh_buy">Carrier buy</label><input id="qh_buy" type="number" step="any" value="${best ? esc(best.rate) : ""}"></div>
    <div><label for="qh_cur">Currency</label><select id="qh_cur">${["CAD", "USD", "Unknown"].map((c) => `<option ${((best && best.cur) || q.currency) === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
    <div><label for="qh_m">Margin on sell (%)</label><input id="qh_m" type="number" step="any" min="0" max="99" placeholder="e.g. 10"></div></div>
    <div id="qh_out" class="small" style="margin-top:8px"></div>${warn.length ? `<ul class="small stale" style="margin:8px 0 0 18px">${warn.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
    <div class="row" style="margin-top:8px"><button type="button" id="qh_use" disabled>Use as price quoted</button><button type="button" id="qh_copy" disabled>Copy quote text</button></div>
    <input type="hidden" id="qh_note" value="${esc(note)}"></div>`;
}
// Andrew only releases 1/3 loads. Booking a Normal or Low priority request needs a deliberate yes.
async function bookGuard(q) {
  if (!q || !["Low", "Normal"].includes(q.priority)) return true;
  const code = q.priority === "Low" ? "3/3 (quote request only)" : "2/3 (documents or payment pending)";
  return confirmDlg(`${q.request_id} is ${code}. Andrew has not released it for dispatch. Move it forward anyway?`, "Move anyway");
}
async function viewRequest(id) {
  const isNew = !id;
  const q = isNew ? { request_id: "", status: "Open", priority: "Normal", owner: "Unassigned", ramps_required: "Unknown", currency: "Unknown", posted: false, received_date: today(), customer: "" } : S.requests.find((x) => x.request_id === id);
  if (!q) { shell("requests", `<div class="empty"><b>Request not found</b><a class="btn" href="#/requests">Back to requests</a></div>`); return; }
  const inp = (k, l, type = "text", extra = "") => `<div><label for="r_${k}">${l}</label><input id="r_${k}" type="${type}" value="${esc(q[k] ?? "")}" ${extra}></div>`;
  const sel = (k, l, arr, lab = {}) => `<div><label for="r_${k}">${l}</label><select id="r_${k}">${arr.map((v) => `<option value="${esc(v)}" ${q[k] === v ? "selected" : ""}>${esc(lab[v] || v)}</option>`).join("")}</select></div>`;
  const cs = isNew ? [] : reqCarriers(q.request_id), best = isNew ? null : reqBest(q.request_id);
  const contacted = new Set(cs.map((x) => x.carrier_id));
  const margin = best && q.customer_sell != null && best.cur === q.currency && q.currency !== "Unknown" ? Number(q.customer_sell) - best.rate : null;
  const sugg = isNew ? [] : S.carriers.filter((c) => c.qualified && !contacted.has(c.carrier_id) && c.status !== "Do not contact").map((c) => {
    const sa = IDX.service[c.carrier_id] || [];
    const hit = (r) => sa.find((x) => x.region_code === r);
    const o = hit(q.origin_region), d = hit(q.dest_region);
    const sc = (o ? (o.guessed ? 1 : 2) : 0) + (d ? (d.guessed ? 1 : 2) : 0);
    return { c, sc, o: !!o, d: !!d };
  }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc || (a.c.best_tier || 9) - (b.c.best_tier || 9)).slice(0, 12);
  const carrierName = (cid) => (S.carriers.find((x) => x.carrier_id === cid) || {}).legal_name || cid;
  const bookedName = q.booked_carrier_id ? `${carrierName(q.booked_carrier_id)} [${q.booked_carrier_id}]` : "";
  const dl = `<datalist id="cpl">${S.carriers.map((c) => `<option value="${esc(c.legal_name)} [${esc(c.carrier_id)}]">`).join("")}</datalist>`;
  shell("requests", `<p><a href="#/requests">&larr; Requests</a></p>
    <h1 style="margin:0 0 4px">${isNew ? "New request" : esc(reqTitle(q))}</h1>${isNew ? "" : `<div class="small mute" style="margin-bottom:14px">${esc(q.request_id)} &middot; ${esc(REQ_LABEL[q.status])} &middot; ${esc(q.owner)} &middot; ${cs.length} carrier${cs.length === 1 ? "" : "s"} contacted${best ? ` &middot; best rate ${esc(money(best.rate, best.cur))}` : ""}${margin != null ? ` &middot; margin ${esc(money(margin, q.currency))}` : ""}</div>${reqStepper(q)}`}
    <div class="rpage" data-live="${["Booked", "In transit", "Delivered"].includes(q.status) ? 1 : 0}">
    ${isNew ? "" : `<div class="card c-car"><h2>Carriers contacted</h2>${cs.length ? `<table><thead><tr><th>Carrier</th><th>Last contact</th><th>Outcome</th><th>Rate</th><th>Ramps</th></tr></thead><tbody>${cs.map((x) => { const c = S.carriers.find((k) => k.carrier_id === x.carrier_id); return `<tr><td><a href="#/carrier/${esc(x.carrier_id)}"><b>${esc(carrierName(x.carrier_id))}</b></a>${x.n > 1 ? `<div class="small mute">${x.n} contacts</div>` : ""}</td><td class="small">${esc(fmtD(x.last.interaction_date))}<div class="mute">${esc(x.last.channel)}, ${esc(x.last.logged_by || "")}</div></td><td class="small">${esc(x.last.outcome || "")}</td><td>${x.rate != null ? `<b>${esc(money(x.rate, x.cur))}</b>${x.tax && x.tax !== "Unknown" ? `<div class="small mute">tax ${x.tax === "Included" ? "incl." : "extra"}</div>` : ""}${x.until ? `<div class="small ${x.until < today() ? "stale" : "mute"}">${x.until < today() ? "expired " : "valid to "}${esc(fmtShort(x.until))}</div>` : ""}` : '<span class="mute">-</span>'}</td><td>${tierBadge(c && c.best_tier)}</td></tr>`; }).join("")}</tbody></table>` : '<div class="small mute">No one contacted yet.</div>'}</div>
    <div class="card c-log"><h2>Log a contact</h2><div class="small mute" style="margin-bottom:8px">Add a call, email or rate for this request. Calls pasted on the Call notes page can also be attached here.</div><div class="grid">
      <div><label for="l_c">Carrier</label><input type="text" id="l_c" list="cpl" placeholder="Search a carrier"></div>
      <div><label for="l_ch">How</label><select id="l_ch"><option>Phone</option><option>Email</option><option>Load board</option><option>Text</option></select></div>
      <div><label for="l_dir">Direction</label><select id="l_dir"><option>Outbound</option><option>Inbound</option></select></div>
      <div><label for="l_who">Logged by</label><select id="l_who">${["John", "Leonard"].map((o) => `<option ${q.owner === o ? "selected" : ""}>${o}</option>`).join("")}</select></div>
      <div><label for="l_out">Outcome</label><input type="text" id="l_out" placeholder="Quote received, no capacity, waiting..."></div>
      <div><label for="l_amt">Rate</label><input id="l_amt" type="number" step="any"></div>
      <div><label for="l_cur">Currency</label><select id="l_cur"><option>CAD</option><option>USD</option><option>Unknown</option></select></div>
      <div><label for="l_tax">Tax on that rate</label><select id="l_tax"><option>Unknown</option><option>Included</option><option>Excluded</option></select></div>
      <div><label for="l_until">Quote valid until</label><input id="l_until" type="date"></div></div>
      <label for="l_n" style="margin-top:8px">Notes</label><textarea id="l_n" rows="2"></textarea>
      <div class="row" style="margin-top:8px"><button class="primary" id="l_go">Log contact</button></div></div>
    ${quoteCard(q, best)}
    <div class="card c-sug"><h2>Suggested carriers not yet contacted</h2><div class="small mute" style="margin-bottom:8px">Qualified carriers whose service area covers the pickup or delivery ${esc([q.origin_region, q.dest_region].filter(Boolean).join(" / ") || "region")}. Guessed coverage ranks lower.</div>
      ${sugg.length ? `<table><tbody>${sugg.map(({ c, o, d }) => `<tr><td><a href="#/carrier/${esc(c.carrier_id)}"><b>${esc(c.legal_name)}</b></a><div class="small mute">${esc([c.base_city, c.base_region].filter(Boolean).join(", "))}</div></td><td>${tierBadge(c.best_tier)}</td><td class="small">${o ? "pickup " : ""}${d ? "delivery" : ""}</td><td class="small">${(() => { const k = primaryContact(c.carrier_id); return k ? [k.phone, k.email].filter(Boolean).map(esc).join("<br>") : '<span class="mute">no contact</span>'; })()}</td></tr>`).join("")}</tbody></table>` : '<div class="small mute">No matches. Set service areas on carriers to improve this.</div>'}</div>`}
    ${isNew ? "" : `<details class="card c-ship" ${["Booked", "In transit", "Delivered"].includes(q.status) || ["pickup_date", "pickup_contact", "pickup_phone", "delivery_date_est", "delivery_contact", "delivery_phone", "driver_name", "driver_phone", "truck_ref", "bol_ref", "border_ref"].some((k) => q[k]) ? "open" : ""}><summary><h2 style="display:inline">Shipment details</h2> <span class="small mute">pickup, delivery, driver, border</span></summary><div class="grid" style="margin-top:10px">
      ${inp("pickup_date", "Pickup date", "date")}${inp("pickup_window", "Pickup window or appointment")}${inp("pickup_contact", "Pickup contact name")}${inp("pickup_phone", "Pickup contact phone", "tel")}${inp("pickup_address", "Pickup address")}
      ${inp("delivery_date_est", "Estimated delivery date", "date")}${inp("delivery_window", "Delivery window or appointment")}${inp("delivery_contact", "Delivery contact name")}${inp("delivery_phone", "Delivery contact phone", "tel")}${inp("delivery_address", "Delivery address")}
      ${inp("driver_name", "Driver")}${inp("driver_phone", "Driver phone", "tel")}${inp("truck_ref", "Truck or trailer number")}${inp("bol_ref", "BOL or PRO number")}${inp("border_ref", "Border / ITN reference")}
      ${inp("picked_up_date", "Picked up on", "date")}${inp("delivered_date", "Delivered on", "date")}</div>
      <div class="row" style="margin-top:10px"><button class="primary" id="s_save">Save shipment details</button></div></details>
    <div class="card c-trk"><h2>Tracking log</h2>${(IDX.upd[q.request_id] || []).length ? `<table><tbody>${[...(IDX.upd[q.request_id] || [])].sort((a, b) => String(b.at).localeCompare(String(a.at))).map((u) => `<tr><td class="small" style="white-space:nowrap">${esc(String(u.at).slice(0, 16).replace("T", " "))}<div class="mute">${esc(u.logged_by || "")}</div></td><td><span class="badge">${esc(u.kind)}</span></td><td>${esc(u.note || "")}</td></tr>`).join("")}</tbody></table>` : '<div class="small mute">No updates yet.</div>'}
      <div class="grid" style="margin-top:10px"><div><label for="u_kind">Type</label><select id="u_kind">${["Check call", "Picked up", "Delayed", "Border", "Delivered", "Issue", "Other"].map((k) => `<option>${k}</option>`).join("")}</select></div><div><label for="u_who">Logged by</label><select id="u_who">${["Leonard", "John"].map((o) => `<option>${o}</option>`).join("")}</select></div><div class="wide"><label for="u_note">Update</label><input type="text" id="u_note" placeholder="Driver says on time, crossing the border at 2pm..."></div></div>
      <div class="row" style="margin-top:10px"><button class="primary" id="u_go" type="button">Add update</button><span class="small mute">"Picked up" moves the load to In transit; "Delivered" moves it to Delivered.</span></div></div>`}
    <details class="card c-req" ${isNew || q.status === "Open" ? "open" : ""}><summary><h2 style="display:inline">Request details</h2></summary><div class="grid" style="margin-top:12px">
      ${inp("customer", "Customer")}${inp("external_ref", "Reference (quote or load number)")}
      ${inp("origin_city", "Pickup city")}<div><label for="r_origin_region">Pickup state / province</label><select id="r_origin_region">${regionOptions(q.origin_region)}</select></div>
      ${inp("dest_city", "Delivery city")}<div><label for="r_dest_region">Delivery state / province</label><select id="r_dest_region">${regionOptions(q.dest_region)}</select></div>
      ${inp("equipment_description", "Machine")}${inp("dimensions", "Dimensions and weight")}
      ${sel("ramps_required", "Ramps needed", YNU)}${inp("ready_date", "Ready date", "date")}
      ${sel("status", "Status", REQ_STATUS, REQ_LABEL)}${sel("priority", "Priority", PRIORITIES)}
      ${sel("owner", "Who is working on it", OWNERS)}${inp("received_date", "Received", "date")}
      ${inp("customer_sell", "Price quoted to customer", "number", 'step="any"')}${sel("currency", "Currency", ["Unknown", "CAD", "USD"])}
      ${inp("quote_sent_date", "Quote sent to customer on", "date")}
      <div><label for="r_booked">Booked carrier</label><input type="text" id="r_booked" list="cpl" value="${esc(bookedName)}" placeholder="Search a carrier">${dl}</div>
      ${inp("carrier_buy", "Carrier rate booked", "number", 'step="any"')}
      <label class="check"><input type="checkbox" id="r_posted" ${q.posted ? "checked" : ""}>Posted on the load boards</label></div>
      <label for="r_notes" style="margin-top:10px">Notes</label><textarea id="r_notes" rows="4">${esc(q.notes || "")}</textarea>
      <div class="row" style="margin-top:10px"><button class="primary" id="r_save">${isNew ? "Create request" : "Save"}</button>${isNew ? "" : '<button class="danger" id="r_del">Delete</button>'}</div></details></div>`);
  const curStep = $(".step.cur"); if (curStep) curStep.scrollIntoView({ inline: "center", block: "nearest" });
  const val = (k) => { const v = $("#r_" + k).value.trim(); return v === "" ? null : v; };
  $("#r_save").onclick = async () => {
    const bm = String($("#r_booked").value).match(/\[(C\d+)\]\s*$/);
    const row = { customer: val("customer"), external_ref: val("external_ref"), origin_city: val("origin_city"), origin_region: val("origin_region"), dest_city: val("dest_city"), dest_region: val("dest_region"), equipment_description: val("equipment_description"), dimensions: val("dimensions"), ramps_required: val("ramps_required"), ready_date: val("ready_date"), status: val("status"), priority: val("priority"), owner: val("owner"), received_date: val("received_date"), customer_sell: val("customer_sell"), currency: val("currency"), quote_sent_date: val("quote_sent_date"), booked_carrier_id: bm ? bm[1] : null, carrier_buy: val("carrier_buy"), posted: $("#r_posted").checked, notes: val("notes") };
    if (!row.customer && !row.equipment_description && !row.dest_city) return toast("Add at least a customer, machine or delivery city", true);
    if (row.status === "Quoted" && !row.quote_sent_date) row.quote_sent_date = today();
    if (!isNew && row.status !== q.status && ["Booked", "In transit"].includes(row.status) && !(await bookGuard({ ...q, priority: row.priority }))) return;
    if (!isNew && (row.priority !== q.priority || row.status !== q.status)) row.sort_order = null;
    $("#r_save").disabled = true;
    const rid = isNew ? nextId("R", 4, S.requests.map((x) => x.request_id)) : q.request_id;
    const { error } = isNew ? await sb.from("load_request").insert({ request_id: rid, ...row }) : await sb.from("load_request").update(row).eq("request_id", rid);
    if (error) { $("#r_save").disabled = false; return toast(error.message, true); }
    await loadAll(["requests"]); toast("Saved"); location.hash = "#/request/" + rid;
    if (!isNew) viewRequest(rid);
    notifyAssign(rid, row.owner, isNew ? "Unassigned" : q.owner);
  };
  if (isNew) return;
  $("#s_save").onclick = async () => {
    const keys = ["pickup_date", "pickup_window", "pickup_contact", "pickup_phone", "pickup_address", "delivery_date_est", "delivery_window", "delivery_contact", "delivery_phone", "delivery_address", "driver_name", "driver_phone", "truck_ref", "bol_ref", "border_ref", "picked_up_date", "delivered_date"];
    const row = {}; keys.forEach((k) => (row[k] = val(k)));
    const { error } = await sb.from("load_request").update(row).eq("request_id", q.request_id);
    if (error) return toast(error.message, true);
    await loadAll(["requests"]); toast("Saved"); viewRequest(q.request_id);
  };
  $("#u_go").onclick = async () => {
    const note = $("#u_note").value.trim(), kind = $("#u_kind").value;
    if (!note && !["Picked up", "Delivered"].includes(kind)) return toast("Add a short note", true);
    const uid = nextId("U", 5, S.updates.map((x) => x.update_id));
    const { error } = await sb.from("load_update").insert({ update_id: uid, request_id: q.request_id, kind, note: note || null, logged_by: $("#u_who").value });
    if (error) return toast(error.message, true);
    if (kind === "Picked up" && ["Open", "Quoted", "Booked"].includes(q.status)) await sb.from("load_request").update({ status: "In transit", picked_up_date: q.picked_up_date || today() }).eq("request_id", q.request_id);
    if (kind === "Delivered") await sb.from("load_request").update({ status: "Delivered", delivered_date: q.delivered_date || today() }).eq("request_id", q.request_id);
    await loadAll(["requests"]); toast("Update added"); viewRequest(q.request_id);
  };
  $$(".step, .closebtn").forEach((b) => (b.onclick = () => { if (b.dataset.st !== q.status) closeReqs([q.request_id], b.dataset.st); }));
  $("#r_del").onclick = async () => {
    if (!(await confirmDlg("Delete this request? Logged contacts stay on the carriers but lose the link."))) return;
    const { error } = await sb.from("load_request").delete().eq("request_id", q.request_id);
    if (error) return toast(error.message, true);
    await loadAll(["requests"]); toast("Deleted"); location.hash = "#/requests";
  };
  const qhCalc = () => {
    const buy = parseFloat($("#qh_buy").value), m = parseFloat($("#qh_m").value), out = $("#qh_out");
    $("#qh_use").disabled = $("#qh_copy").disabled = true;
    if (!(buy > 0) || !(m >= 0 && m < 100)) { out.textContent = ""; return null; }
    const sell = Math.ceil(buy / (1 - m / 100) / 25) * 25, cur = $("#qh_cur").value;
    out.innerHTML = `Sell <b>${esc(money(sell, cur))}</b> &middot; gross profit ${esc(money(sell - buy, cur))} &middot; ${((sell - buy) / sell * 100).toFixed(1)}% of sell`;
    $("#qh_use").disabled = $("#qh_copy").disabled = false;
    return { sell, cur };
  };
  ["#qh_buy", "#qh_m", "#qh_cur"].forEach((k) => ($(k).oninput = qhCalc));
  $("#qh_use").onclick = () => { const r = qhCalc(); if (!r) return; $("#r_customer_sell").value = r.sell; $("#r_currency").value = r.cur; $("#r_customer_sell").scrollIntoView({ block: "center" }); toast("Filled in the price. Press Save on Request details to keep it."); };
  $("#qh_copy").onclick = async () => {
    const r = qhCalc(); if (!r) return;
    const lane = [[q.origin_city, q.origin_region].filter(Boolean).join(" "), [q.dest_city, q.dest_region].filter(Boolean).join(" ")].filter(Boolean).join(" to ");
    const tax = best && best.tax === "Included" ? " Taxes included." : best && best.tax === "Excluded" ? " Plus applicable taxes." : "";
    const lines = [`${q.request_id}${q.external_ref ? " (" + q.external_ref + ")" : ""}: ${[q.equipment_description, lane].filter(Boolean).join(", ")}`, `Price: ${money(r.sell, r.cur)}${tax}`, q.dimensions ? `Dimensions used: ${q.dimensions}` : "", best && best.until ? `Valid until ${fmtD(best.until)}.` : "", $("#qh_note").value].filter(Boolean);
    try { await navigator.clipboard.writeText(lines.join("\n")); toast("Quote text copied"); } catch (e) { toast("Could not copy. Select the text yourself.", true); }
  };
  $("#l_go").onclick = async () => {
    const m = String($("#l_c").value).match(/\[(C\d+)\]\s*$/);
    if (!m) return toast("Pick a carrier from the list", true);
    const amt = $("#l_amt").value;
    $("#l_go").disabled = true;
    const { data: last, error: e0 } = await sb.from("interaction").select("interaction_id").order("interaction_id", { ascending: false }).limit(1);
    if (e0) { $("#l_go").disabled = false; return toast(e0.message, true); }
    const iid = nextId("I", 5, (last || []).map((x) => x.interaction_id));
    const prim = primaryContact(m[1]);
    const { error } = await sb.from("interaction").insert({ interaction_id: iid, carrier_id: m[1], interaction_date: today(), contact_id: prim ? prim.contact_id : null, request_id: q.request_id, channel: $("#l_ch").value, direction: $("#l_dir").value, outcome: $("#l_out").value.trim() || null, quote_amount: amt === "" ? null : amt, currency: amt === "" ? "Unknown" : $("#l_cur").value, quote_tax: amt === "" ? null : $("#l_tax").value, quote_valid_until: amt === "" ? null : ($("#l_until").value || null), logged_by: $("#l_who").value, notes: $("#l_n").value.trim() || null });
    if (error) { $("#l_go").disabled = false; return toast(error.message, true); }
    await loadAll(["requests"]); toast("Contact logged"); viewRequest(q.request_id);
  };
}

let LOADING = null;
async function route() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return viewLogin();
  if (!S.loaded) {
    $app.innerHTML = `<main><p class="mute" role="status"><span class="spinner"></span>Loading carriers...</p></main>`;
    try { await (LOADING ||= loadAll()); LOADING = null; }
    catch (e) { LOADING = null; $app.innerHTML = `<main><div class="empty"><b>Could not load carriers</b>${esc(e.message)}<div class="row"><button class="primary" id="retry">Try again</button><button id="so">Sign out</button></div></div></main>`; $("#retry").onclick = route; $("#so").onclick = () => sb.auth.signOut(); return; }
  }
  const h = location.hash || "#/";
  if (h.startsWith("#/carrier/")) return viewCarrier(decodeURIComponent(h.slice(10)));
  if (h === "#/new") return viewCarrier(null, true);
  if (h === "#/requests") return viewRequests();
  if (h === "#/request-new") return viewRequest(null);
  if (h.startsWith("#/request/")) return viewRequest(decodeURIComponent(h.slice(10)));
  if (h === "#/notes") return viewNotes();
  if (h === "#/data") return viewData();
  viewHome();
}
window.addEventListener("hashchange", route);
let AUTH_UID = null;
sb.auth.onAuthStateChange((ev, session) => {
  if (ev === "SIGNED_OUT") { AUTH_UID = null; S.loaded = false; viewLogin(); }
  else if (ev === "SIGNED_IN") {
    // supabase-js re-fires SIGNED_IN whenever the tab regains focus; re-rendering then wiped open forms.
    const uid = session && session.user && session.user.id;
    if (uid && uid === AUTH_UID) return;
    AUTH_UID = uid || null; route();
  }
});
route();
