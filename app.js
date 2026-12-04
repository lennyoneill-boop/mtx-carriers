import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CONFIG } from "./config.js";

const sb = createClient(CONFIG.url, CONFIG.key);
const $app = document.getElementById("app");
const S = { carriers: [], contacts: [], trailers: [], service: [], evidence: [], regions: [], tiers: [], loaded: false };
const IDX = { contacts: {}, trailers: {}, service: {}, evidence: {} };
const UI = { q: "", f: {}, sel: new Set(), sort: "name" };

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
  { k: "phone", l: "Phone" },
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

function regionOptions(sel, blank = true) {
  const g = (c) => `<optgroup label="${c}">` + S.regions.filter((r) => r.country === c).map((r) => `<option value="${r.code}" ${r.code === sel ? "selected" : ""}>${r.code} - ${esc(r.name)}</option>`).join("") + "</optgroup>";
  return (blank ? `<option value=""></option>` : "") + g("Canada") + g("United States");
}
function fieldHTML(f, v, id) {
  const val = v ?? "";
  if (f.check) return `<div><label><input type="checkbox" data-k="${f.k}" ${v ? "checked" : ""}> ${esc(f.l)}</label></div>`;
  let inner;
  if (f.region) inner = `<select data-k="${f.k}">${regionOptions(val)}</select>`;
  else if (f.opts) inner = `<select data-k="${f.k}">${f.opts.map((o) => `<option ${String(o) === String(val) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  else if (f.area) inner = `<textarea data-k="${f.k}">${esc(val)}</textarea>`;
  else if (f.list) { const dl = "dl_" + f.k + "_" + id; inner = `<input type="text" data-k="${f.k}" list="${dl}" value="${esc(val)}"><datalist id="${dl}">${f.list.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>`; }
  else inner = `<input type="${f.type || "text"}" ${f.type === "number" ? 'step="any"' : ""} data-k="${f.k}" value="${esc(val)}">`;
  return `<div class="${f.wide ? "wide" : ""}"><label>${esc(f.l)}</label>${inner}</div>`;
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
function shell(active, body) {
  $app.innerHTML = `<header class="top"><span class="logo">MTX Carriers</span>
    <nav><a href="#/" class="${active === "home" ? "on" : ""}">Search</a><a href="#/new" class="${active === "new" ? "on" : ""}">Add</a><a href="#/data" class="${active === "data" ? "on" : ""}">Import / export</a></nav>
    <button class="small" id="signout">Sign out</button></header><main>${body}</main>`;
  $("#signout").onclick = async () => { await sb.auth.signOut(); };
}

// ---------- home ----------
function viewHome() {
  const f = UI.f;
  const sel = (id, label, opts) => `<div><label>${label}</label><select id="${id}">${opts}</select></div>`;
  const o = (arr, cur) => arr.map(([v, t]) => `<option value="${v}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("");
  shell("home", `
    <input class="search" type="search" id="q" placeholder="Search name, city, MC/DOT, contact, phone, email..." value="${esc(UI.q)}" autocomplete="off">
    <div class="card filters"><div class="grid">
      ${sel("f_from", "Lane: picks up in", `<option value=""></option>` + regionOptions(f.from, false))}
      ${sel("f_to", "Lane: delivers to", `<option value=""></option>` + regionOptions(f.to, false))}
      ${sel("f_base", "Base state / province", regionOptions(f.base))}
      ${sel("f_tier", "Evidence", o([["", "Any"], ["q", "Qualified (tier 1-4)"], ["1", "Tier 1"], ["2", "Tier 2"], ["3", "Tier 3"], ["4", "Tier 4"], ["5", "Tier 5"], ["none", "No evidence"]], f.tier))}
      ${sel("f_ramps", "Trailer ramps", o([["", "Any"], ["Yes", "Yes"], ["Unknown", "Unknown"], ["No", "No"]], f.ramps))}
      ${sel("f_status", "Status", o([["", "Any"], ["Prospect", "Prospect"], ["Active", "Active"], ["Dormant", "Dormant"], ["Do not contact", "Do not contact"], ["Bad data / defunct", "Bad data / defunct"]], f.status))}
      ${sel("f_load", "Load type", o([["", "Any"], ["partial_ltl", "Partial / LTL"], ["full_truckload", "Full truckload"], ["multi_pickup", "Multi-pickup"]], f.load))}
      ${sel("f_cross", "Crosses the border", o([["", "Any"], ["Yes", "Yes"], ["No", "No"], ["Unknown", "Unknown"]], f.cross))}
      ${sel("f_contact", "Has contact info", o([["", "Any"], ["email", "Email"], ["phone", "Phone"]], f.contact))}
      ${sel("f_stale", "Not verified in", o([["", "Any"], ["90", "90 days"], ["180", "180 days"], ["365", "1 year"]], f.stale))}
      ${sel("f_sort", "Sort", o([["name", "Name"], ["tier", "Best evidence"], ["verified", "Recently verified"]], UI.sort))}
      <div style="align-self:end"><button id="clear">Clear filters</button></div>
    </div></div>
    <div class="count" id="count"></div><div id="results"></div>
    <div class="bar" id="bulk" style="display:none"></div>`);
  const upd = () => { UI.q = $("#q").value; for (const k of ["from", "to", "base", "tier", "ramps", "status", "load", "cross", "contact", "stale"]) UI.f[k] = $("#f_" + k).value; UI.sort = $("#f_sort").value; renderResults(); };
  let t; $("#q").oninput = () => { clearTimeout(t); t = setTimeout(upd, 150); };
  $$(".filters select").forEach((s) => (s.onchange = upd));
  $("#clear").onclick = () => { UI.q = ""; UI.f = {}; UI.sel.clear(); viewHome(); };
  renderResults();
}
function renderResults() {
  const rows = filtered();
  $("#count").textContent = `${rows.length} of ${S.carriers.length} carriers` + (UI.f.from || UI.f.to ? " (carriers with no service area set are listed last and marked)" : "");
  const shown = rows.slice(0, 300);
  $("#results").innerHTML = `<table><thead><tr><th style="width:28px"><input type="checkbox" id="selall"></th><th>Carrier</th><th>Base</th><th>Evidence</th><th class="hide-m">Contact</th><th class="hide-m">Covers</th></tr></thead><tbody>` +
    shown.map(({ c, notSet }) => {
      const k = primaryContact(c.carrier_id); const sa = (IDX.service[c.carrier_id] || []).map((r) => r.region_code);
      return `<tr class="clickable" data-id="${c.carrier_id}"><td><input type="checkbox" class="sel" data-id="${c.carrier_id}" ${UI.sel.has(c.carrier_id) ? "checked" : ""}></td>
      <td><b>${esc(c.legal_name)}</b><div class="mute small">${esc(c.authority_ref || "")} ${c.status !== "Prospect" ? `<span class="badge">${esc(c.status)}</span>` : ""}</div></td>
      <td>${esc([c.base_city, c.base_region].filter(Boolean).join(", "))}</td>
      <td>${tierBadge(c.best_tier)}</td>
      <td class="hide-m small">${k ? `${k.phone ? `<a href="tel:${esc(k.phone)}">${esc(k.phone)}</a><br>` : ""}${k.email ? `<a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : ""}` : '<span class="mute">none</span>'}</td>
      <td class="hide-m small">${notSet ? '<span class="badge t4">service area not set</span>' : esc(sa.slice(0, 8).join(" ")) + (sa.length > 8 ? " +" + (sa.length - 8) : "")}</td></tr>`;
    }).join("") + `</tbody></table>` + (rows.length > shown.length ? `<div class="count">Showing the first 300. Narrow the search to see the rest.</div>` : "");
  $$("#results tr.clickable").forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("input,a")) return; location.hash = "#/carrier/" + tr.dataset.id; }));
  $$("#results .sel").forEach((cb) => (cb.onchange = () => { cb.checked ? UI.sel.add(cb.dataset.id) : UI.sel.delete(cb.dataset.id); renderBulk(); }));
  $("#selall").onchange = (e) => { shown.forEach(({ c }) => (e.target.checked ? UI.sel.add(c.carrier_id) : UI.sel.delete(c.carrier_id))); $$("#results .sel").forEach((cb) => (cb.checked = e.target.checked)); renderBulk(); };
  renderBulk();
}
function renderBulk() {
  const b = $("#bulk"); const n = UI.sel.size;
  if (!n) { b.style.display = "none"; return; }
  b.style.display = "flex";
  b.innerHTML = `<b>${n} selected</b>
    <select id="b_field"><option value="status">Set status</option><option value="cross_border">Set crosses border</option><option value="region">Add to service area</option></select>
    <select id="b_val"></select><button class="primary small" id="b_apply">Apply</button>
    <button class="small" id="b_export">Export selected</button><button class="small danger" id="b_del">Delete</button><button class="small" id="b_clear">Clear</button>`;
  const vals = () => {
    const f = $("#b_field").value;
    $("#b_val").innerHTML = f === "status" ? ["Prospect", "Active", "Dormant", "Do not contact", "Bad data / defunct"].map((x) => `<option>${x}</option>`).join("")
      : f === "cross_border" ? YNU.map((x) => `<option>${x}</option>`).join("") : regionOptions("", false);
  };
  vals(); $("#b_field").onchange = vals;
  $("#b_clear").onclick = () => { UI.sel.clear(); renderResults(); };
  $("#b_apply").onclick = async () => {
    const ids = [...UI.sel]; const f = $("#b_field").value, v = $("#b_val").value;
    try {
      if (f === "region") {
        const { error } = await sb.from("service_area").upsert(ids.map((id) => ({ carrier_id: id, region_code: v, guessed: false })), { onConflict: "carrier_id,region_code" });
        if (error) throw error; await loadAll(["service"]);
      } else {
        const { error } = await sb.from("carrier").update({ [f]: v }).in("carrier_id", ids);
        if (error) throw error; await loadAll(["carriers"]);
      }
      toast(`Updated ${ids.length} carriers`); renderResults();
    } catch (e) { toast(e.message, true); }
  };
  $("#b_export").onclick = () => exportCarriers([...UI.sel]);
  $("#b_del").onclick = async () => {
    const ids = [...UI.sel];
    if (!confirm(`Delete ${ids.length} carriers and all their contacts, trailers and evidence? This cannot be undone.`)) return;
    const { error } = await sb.from("carrier").delete().in("carrier_id", ids);
    if (error) return toast(error.message, true);
    UI.sel.clear(); await loadAll(); toast("Deleted"); renderResults();
  };
}

// ---------- carrier profile ----------
async function viewCarrier(id, isNew = false) {
  const c = isNew ? { carrier_id: "", legal_name: "", status: "Prospect", operating_type: "Unverified", cross_border: "Unknown", partial_ltl: "Unknown", full_truckload: "Unknown", multi_pickup: "Unknown", first_seen_date: today() } : S.carriers.find((x) => x.carrier_id === id);
  if (!c) { shell("home", `<p>Carrier not found. <a href="#/">Back to search</a></p>`); return; }
  const contacts = IDX.contacts[id] || [], trailers = IDX.trailers[id] || [], evidence = IDX.evidence[id] || [];
  const area = new Map((IDX.service[id] || []).map((r) => [r.region_code, r]));
  const chips = (country) => S.regions.filter((r) => r.country === country).map((r) => { const a = area.get(r.code); return `<span class="chip ${a ? "on" : ""} ${a && a.guessed ? "guess" : ""}" data-r="${r.code}" title="${esc(r.name)}">${r.code}</span>`; }).join("");
  const sub = (title, fields, rows, table, pk) => `<div class="card"><div class="row"><h2>${title}</h2><span class="spacer"></span><button class="small" data-add="${table}">+ Add</button></div><div id="list_${table}">${rows.map((r) => subForm(table, pk, fields, r)).join("") || '<div class="mute small">None yet.</div>'}</div></div>`;
  shell(isNew ? "new" : "home", `
    <div class="row"><a href="#/">&larr; Search</a><span class="spacer"></span>${isNew ? "" : `<span class="badge">${esc(c.carrier_id)}</span> ${tierBadge(c.best_tier)} <span class="badge">${esc(c.send_wave || "")}</span>`}</div>
    <h1>${isNew ? "Add carrier" : esc(c.legal_name)}</h1>
    <div class="card"><h2>Profile</h2><div class="grid" id="carrierForm">${CARRIER_FIELDS.map((f) => fieldHTML(f, c[f.k], "c")).join("")}</div>
      <div class="row" style="margin-top:10px"><button class="primary" id="saveCarrier">${isNew ? "Create carrier" : "Save profile"}</button>${isNew ? "" : `<span class="spacer"></span><button class="danger small" id="delCarrier">Delete carrier</button>`}</div></div>
    ${isNew ? "" : `
    <div class="card"><div class="row"><h2>Service area</h2><span class="spacer"></span><button class="small" id="confirmSA">Mark all confirmed</button></div>
      <div class="small mute" style="margin-bottom:8px">Where this carrier will run. Solid = confirmed, dashed outline = guessed from base location or past postings. Tap to add or remove. The base state is always counted.</div>
      <div class="small"><b>Canada</b></div><div class="chips" id="saCA" style="margin:4px 0 8px">${chips("Canada")}</div>
      <div class="small"><b>United States</b></div><div class="chips" id="saUS" style="margin-top:4px">${chips("United States")}</div></div>
    ${sub("Contacts", CONTACT_FIELDS, contacts, "contact", "contact_id")}
    ${sub("Trailers and ramps", TRAILER_FIELDS, trailers, "trailer", "trailer_id")}
    ${sub("Evidence", EVIDENCE_FIELDS, evidence, "evidence", "evidence_id")}
    <div class="card"><h2>History</h2><div id="hist" class="hist">Loading...</div></div>`}`);
  $("#saveCarrier").onclick = async () => {
    const o = collect($("#carrierForm"), CARRIER_FIELDS);
    if (!o.legal_name) return toast("Legal name is required", true);
    if (isNew) o.carrier_id = nextId("C", 4, S.carriers.map((x) => x.carrier_id));
    else o.carrier_id = id;
    const { error } = await sb.from("carrier").upsert(o);
    if (error) return toast(error.message, true);
    await loadAll(["carriers"]); toast("Saved");
    if (isNew) location.hash = "#/carrier/" + o.carrier_id; else viewCarrier(id);
  };
  if (isNew) return;
  $("#delCarrier").onclick = async () => {
    if (!confirm(`Delete ${c.legal_name} and all its contacts, trailers and evidence? This cannot be undone.`)) return;
    const { error } = await sb.from("carrier").delete().eq("carrier_id", id);
    if (error) return toast(error.message, true);
    await loadAll(); toast("Deleted"); location.hash = "#/";
  };
  $$(".chip").forEach((ch) => (ch.onclick = async () => {
    const r = ch.dataset.r; const has = area.has(r);
    const { error } = has ? await sb.from("service_area").delete().eq("carrier_id", id).eq("region_code", r)
      : await sb.from("service_area").insert({ carrier_id: id, region_code: r, guessed: false });
    if (error) return toast(error.message, true);
    await loadAll(["service"]); viewCarrier(id);
  }));
  $("#confirmSA").onclick = async () => {
    const { error } = await sb.from("service_area").update({ guessed: false }).eq("carrier_id", id);
    if (error) return toast(error.message, true); await loadAll(["service"]); viewCarrier(id);
  };
  wireSub(id, "contact", "contact_id", CONTACT_FIELDS, "K", 5, "contacts");
  wireSub(id, "trailer", "trailer_id", TRAILER_FIELDS, "T", 4, "trailers");
  wireSub(id, "evidence", "evidence_id", EVIDENCE_FIELDS, "E", 5, "evidence");
  loadHistory(id);
}
function subForm(table, pk, fields, r) {
  const title = table === "contact" ? (r.contact_name || r.email || r.phone || "Contact") : table === "trailer" ? (r.trailer_type || "Trailer") : `Tier ${r.evidence_tier ?? ""} - ${r.claim || ""}`;
  return `<div class="sub" data-pk="${esc(r[pk] || "")}"><div class="row"><b>${esc(title)}</b><span class="mute small">${esc(r[pk] || "new")}</span><span class="spacer"></span></div>
    <div class="grid" style="margin-top:8px">${fields.map((f) => fieldHTML(f, r[f.k], r[pk] || "new" + Math.random().toString(36).slice(2, 6))).join("")}</div>
    <div class="row" style="margin-top:8px"><button class="primary small" data-save>Save</button><button class="small danger" data-del>Delete</button></div></div>`;
}
function wireSub(carrierId, table, pk, fields, prefix, width, stateKey) {
  const list = $("#list_" + table);
  const bind = (root) => {
    $("[data-save]", root).onclick = async () => {
      const o = collect(root, fields); let rid = root.dataset.pk;
      if (!rid) rid = nextId(prefix, width, (S[stateKey] || []).map((x) => x[pk]));
      o[pk] = rid; o.carrier_id = carrierId;
      if (table === "contact" && o.email) o.email = o.email.toLowerCase();
      if (table === "evidence" && !o.source_type) return toast("Source type is required", true);
      if (table === "trailer" && !o.trailer_type) return toast("Trailer type is required", true);
      if (table === "contact" && o.is_primary) {
        const { error: e1 } = await sb.from("contact").update({ is_primary: false }).eq("carrier_id", carrierId).neq("contact_id", rid);
        if (e1) return toast(e1.message, true);
      }
      const { error } = await sb.from(table).upsert(o);
      if (error) return toast(error.message, true);
      await loadAll([stateKey, "carriers"]); toast("Saved"); viewCarrier(carrierId);
    };
    $("[data-del]", root).onclick = async () => {
      if (!root.dataset.pk) { root.remove(); return; }
      if (!confirm("Delete this entry?")) return;
      const { error } = await sb.from(table).delete().eq(pk, root.dataset.pk);
      if (error) return toast(error.message, true);
      await loadAll([stateKey, "carriers"]); toast("Deleted"); viewCarrier(carrierId);
    };
  };
  $$(".sub", list).forEach(bind);
  $(`[data-add="${table}"]`).onclick = () => {
    const defaults = table === "contact" ? { role: "Unknown", phone_type: "Unknown", email_status: "Unverified", preferred_channel: "Unknown", consent_basis: "Unknown - confirm", is_primary: !(IDX.contacts[carrierId] || []).length }
      : table === "trailer" ? { ramp_status: "Unknown", winch: "Unknown", ownership: "Unknown", assigned_truck_confirmed: "Unknown" }
      : { claim: "Step deck (ramps unknown)", evidence_tier: 4, observed_date: today(), observed_by: "" };
    const tmp = document.createElement("div"); tmp.innerHTML = subForm(table, pk, fields, defaults);
    const el = tmp.firstElementChild; if (list.querySelector(".mute.small:only-child")) list.innerHTML = "";
    list.prepend(el); bind(el);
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
let LOADING = null;
async function route() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return viewLogin();
  if (!S.loaded) { $app.innerHTML = `<main><p class="mute">Loading carriers...</p></main>`; try { await (LOADING ||= loadAll()); LOADING = null; } catch (e) { $app.innerHTML = `<main><p>Could not load data: ${esc(e.message)}</p></main>`; return; } }
  const h = location.hash || "#/";
  if (h.startsWith("#/carrier/")) return viewCarrier(decodeURIComponent(h.slice(10)));
  if (h === "#/new") return viewCarrier(null, true);
  if (h === "#/data") return viewData();
  viewHome();
}
window.addEventListener("hashchange", route);
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { S.loaded = false; viewLogin(); } else if (ev === "SIGNED_IN") route(); });
route();
