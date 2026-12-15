// inbound-email: receives Resend "email.received" webhooks and files each email.
//   calls@...            forwarded RingCentral call logs  -> interaction on the matched carrier
//   requests@... (alias loads@)  load requests from Andrew -> draft load_request + spec-sheet dimensions
//                        + carrier suggestions + notification email to Len and John
//   quotes@... / quotes+R0042@...  carrier replies         -> interaction on load R0042 with the quote
// Anything it cannot match is kept in inbound_email with status needs_review. Nothing is ever deleted.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Webhook } from "npm:svix@1";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const MODEL = "claude-sonnet-5-5";
// Only requests@ (and its alias loads@) is switched on for now. Add "calls" or "quotes" here to switch those on later;
// until then, mail to any other address is kept with status needs_review and nothing else happens.
const MAILBOXES = ["requests", "loads"]; // loads@ is an alias for requests@

// ---------- prompts ----------
const CALL_SYSTEM = `You extract structured facts from call notes between Matrix Transportation (a company that books heavy-equipment hauls) and a trucking carrier. The notes are an emailed call log or AI-written call summary, possibly forwarded.

Return ONLY one JSON object, no prose, no code fences, with exactly these keys:
{
  "carrier_hint": {"name": string|null, "phone": string|null, "email": string|null},
  "call_date": "YYYY-MM-DD"|null,
  "direction": "Outbound"|"Inbound",
  "caller": string|null,
  "contact": {"name": string|null, "role": string|null, "phone": string|null, "email": string|null},
  "other_party_phones": [string],
  "outcome": string,
  "summary": string,
  "next_steps": string|null,
  "uncertainties": [string]
}
"other_party_phones" lists every phone number in the log that belongs to the carrier side (not Matrix). "outcome" is under 80 characters. "summary" is 2-4 sentences. Use only what the text says; use null or [] when not stated. Never invent phone numbers, emails or rates.`;

const LOAD_SYSTEM = `You read an email that asks Matrix Transportation to move a piece of heavy equipment, and pull out the load details. The email may have been forwarded by Leonard or John; read the forwarded message, and treat its original sender as the requester.

Return ONLY one JSON object, no prose, no code fences, with exactly these keys:
{
  "is_load_request": true|false,
  "customer": string|null,
  "origin_city": string|null, "origin_region": string|null,
  "dest_city": string|null, "dest_region": string|null,
  "machine": string|null,
  "dimensions": string|null,
  "weight": string|null,
  "ready_date": "YYYY-MM-DD"|null,
  "ramps_required": "Yes"|"No"|"Unknown",
  "pickup_address": string|null,
  "delivery_address": string|null,
  "cross_border": true|false|null,
  "notes": string|null,
  "uncertainties": [string]
}
"is_load_request" is true only if the email asks for a NEW move of equipment (a pickup and a delivery). It is false for chit-chat, invoices, follow-ups or updates on a load already being worked, and anything else.
Regions are 2-letter US state or Canadian province codes (e.g. PA, MB, AB). Use only what the email says; null when not stated. Never invent dates, sizes or weights.`;

const QUOTE_SYSTEM = `You read a carrier's email reply to Matrix Transportation about a load. Ignore quoted earlier messages and signatures.

Return ONLY one JSON object, no prose, no code fences, with exactly these keys:
{
  "is_quote": true|false,
  "amount": number|null,
  "currency": "CAD"|"USD"|null,
  "equipment_offered": string|null,
  "ramps_confirmed": "yes"|"no"|"unknown",
  "availability": string|null,
  "declined": true|false,
  "opt_out_request": true|false,
  "summary": string,
  "uncertainties": [string]
}
"opt_out_request" is true only if the sender asks to stop receiving emails or to be removed. Use only what the reply says. Never invent an amount or currency.`;

// ---------- helpers ----------
const today = () => new Date().toISOString().slice(0, 10);
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const addr = (s: string | null | undefined) => {
  const m = String(s ?? "").match(/[^\s<>"']+@[^\s<>"']+/);
  return m ? m[0].toLowerCase() : "";
};
const digits10 = (p: string | null | undefined) => {
  const d = String(p ?? "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
};
const CA_CODES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);
const regionCountry = (code: string) => (CA_CODES.has(code) ? "CA" : "US");
const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;

function htmlToText(html: string): string {
  let h = html;
  if (h.startsWith("data:")) {
    const [meta, data] = h.split(",", 2);
    h = meta.includes(";base64") ? new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))) : decodeURIComponent(data);
  }
  return h
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function askClaude(system: string, content: string): Promise<Record<string, any>> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1500,
      system: system + `\nToday is ${today()}.`,
      messages: [{ role: "user", content: content.slice(0, 20000) }],
    }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Anthropic API error ${r.status}: ${t.slice(0, 300)}`);
  const msg = JSON.parse(t);
  const text: string = (msg.content || []).map((c: { text?: string }) => c.text || "").join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Model answer was not JSON");
  return JSON.parse(m[0]);
}

// Next text id such as I00082 or R0047; retries if two emails race for the same id.
async function insertWithId(table: string, col: string, prefix: string, width: number, row: Record<string, unknown>) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data } = await sb.from(table).select(col).like(col, `${prefix}%`).order(col, { ascending: false }).limit(1);
    const last = (data?.[0] as Record<string, string> | undefined)?.[col];
    const n = last ? parseInt(last.slice(prefix.length), 10) + 1 : 1;
    const id = prefix + String(n).padStart(width, "0");
    const { error } = await sb.from(table).insert({ ...row, [col]: id });
    if (!error) return id;
    if (error.code !== "23505") throw new Error(`${table} insert failed: ${error.message}`);
  }
  throw new Error(`${table}: could not allocate an id`);
}

async function finish(rowId: number, patch: Record<string, unknown>) {
  await sb.from("inbound_email").update(patch).eq("id", rowId);
}

const joinNotes = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join("\n");
const uncert = (p: Record<string, any>) =>
  Array.isArray(p.uncertainties) && p.uncertainties.length ? "Unclear: " + p.uncertainties.join("; ") : null;

async function contactsByCarrier() {
  const { data, error } = await sb.from("contact").select("contact_id,carrier_id,phone,email,opt_out");
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ---------- handlers ----------
async function handleCall(rowId: number, from: string, subject: string, text: string) {
  const p = await askClaude(CALL_SYSTEM, `From: ${from}\nSubject: ${subject}\n\n${text}`);
  const phones = new Set<string>();
  for (const s of [p.contact?.phone, p.carrier_hint?.phone, ...(p.other_party_phones ?? []), ...(text.match(PHONE_RE) ?? [])]) {
    const d = digits10(s);
    if (d) phones.add(d);
  }
  const emails = new Set([addr(p.contact?.email), addr(p.carrier_hint?.email)].filter(Boolean));
  const contacts = await contactsByCarrier();
  const hits = contacts.filter((c) => (digits10(c.phone) && phones.has(digits10(c.phone))) || (c.email && emails.has(addr(c.email))));
  const carriers = [...new Set(hits.map((c) => c.carrier_id))];
  if (carriers.length !== 1) {
    return finish(rowId, {
      status: "needs_review", parsed: p,
      note: carriers.length ? `Phone/email matches ${carriers.length} carriers: ${carriers.join(", ")}` : "No carrier matched the phone numbers or emails in this call log",
    });
  }
  const contact = hits.find((c) => c.carrier_id === carriers[0])!;
  const interactionId = await insertWithId("interaction", "interaction_id", "I", 5, {
    carrier_id: carriers[0],
    contact_id: contact.contact_id,
    interaction_date: isDate(p.call_date) ? `${p.call_date}T12:00:00Z` : new Date().toISOString(),
    channel: "Phone",
    direction: p.direction === "Inbound" ? "Inbound" : "Outbound",
    outcome: String(p.outcome ?? "Call logged").slice(0, 200),
    logged_by: `Email robot (${p.caller || from})`,
    notes: joinNotes(p.summary, p.next_steps && `Next: ${p.next_steps}`, uncert(p)),
  });
  return finish(rowId, { status: "processed", parsed: p, carrier_id: carriers[0], interaction_id: interactionId, note: uncert(p) });
}

// ---------- new-request pipeline: parse -> spec-sheet dimensions -> create load -> carriers -> notify ----------
const DIMS_SYSTEM = `You find the transport (shipping) dimensions and weight of a machine for a trucking broker who must book a step-deck trailer.
Search the manufacturer's spec sheet first (for example genielift.com, jlg.com, skyjack.com, cat.com, jcb.com, volvoce.com, bobcat.com, deere.com), then dealer or rental spec pages. Use stowed/transport-position dimensions. If the model number is written oddly (e.g. "50866" for a JCB 508-66), use the closest real model.

When done, reply with ONLY one JSON object, no prose, no code fences:
{"found": true|false, "model_matched": string|null,
 "length": string|null, "width": string|null, "height": string|null, "weight": string|null,
 "source_url": string|null, "source_name": string|null}
"model_matched" is the model name only, a few words. Write length, width and height as feet-inches with metric, e.g. "25 ft 9 in (7.85 m)", and weight as lb with kg. Give the best figures you find, from one source, and put that source's link in source_url. If you find nothing for this machine, set found to false. Never make up a number.`;

type Dims = {
  found?: boolean; model_matched?: string | null; length?: string | null; width?: string | null; height?: string | null;
  weight?: string | null; source_url?: string | null; source_name?: string | null; caveats?: string | null;
};

async function lookupDimensions(machine: string): Promise<Dims | null> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key || !machine) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  try {
    const messages: unknown[] = [{ role: "user", content: `Machine: ${machine}` }];
    for (let turn = 0; turn < 4; turn++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: MODEL, max_tokens: 2000, system: DIMS_SYSTEM, messages,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }],
        }),
      });
      if (!r.ok) throw new Error(`dimension lookup ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const msg = await r.json();
      if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); continue; }
      const blocks = (msg.content ?? []) as { type: string; text?: string; citations?: { url?: string; title?: string }[] }[];
      const text = blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) return { found: false, caveats: "Lookup gave no readable answer" };
      const d = JSON.parse(m[0]) as Dims;
      if (d.found && !d.source_url) {
        const cite = blocks.flatMap((b) => b.citations ?? []).find((c) => c.url);
        if (cite) { d.source_url = cite.url!; d.source_name = d.source_name ?? cite.title ?? null; }
      }
      if (d.found && !d.source_url) return { found: false, caveats: "No source found for the numbers, so they were not used" };
      return d;
    }
    return { found: false, caveats: "Lookup did not finish" };
  } catch (e) {
    return { found: false, caveats: `Lookup failed: ${String(e).slice(0, 150)}` };
  } finally {
    clearTimeout(timer);
  }
}

async function getSettings(): Promise<Record<string, string>> {
  const { data } = await sb.from("app_setting").select("name,value");
  return Object.fromEntries((data ?? []).map((r) => [r.name, r.value]));
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Carrier = {
  grp: string; legal_name: string; base_city: string | null; base_region: string | null; best_tier: number | null;
  ramps: string; match: string; seen_on_lane: number; contact_name: string | null; phone: string | null;
  email: string | null; email_ok: boolean;
};

async function sendEmail(from: string, to: string[], subject: string, html: string, text: string, idem: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idem },
    body: JSON.stringify({ from, to, subject, html, text }),
  });
  if (!r.ok) throw new Error(`Resend send ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

type Code = { priority: string; meaning: string };
const parseJson = <T,>(s: string | undefined, fallback: T): T => { try { return s ? JSON.parse(s) as T : fallback; } catch { return fallback; } };

async function handleRequest(rowId: number, from: string, subject: string, text: string, receivedAt: string, domain: string) {
  const settings = await getSettings();
  const p = await askClaude(LOAD_SYSTEM, `From: ${from}\nSubject: ${subject}\n\n${text}`);
  if (p.is_load_request !== true) {
    return finish(rowId, { status: "ignored", parsed: p, note: "Not a new load request, so no load was created" });
  }
  const { data: regionRows } = await sb.from("region").select("code,name");
  const regionName = new Map((regionRows ?? []).map((r) => [r.code, r.name]));
  const reg = (v: unknown) => (typeof v === "string" && regionName.has(v.toUpperCase()) ? v.toUpperCase() : null);
  const origin = reg(p.origin_region), dest = reg(p.dest_region);
  const customer = settings[`customer:${domain}`] || p.customer || null;
  const machine = String(p.machine ?? "").trim();
  const crossBorder = p.cross_border === true || (!!origin && !!dest && regionCountry(origin) !== regionCountry(dest));

  // Andrew's readiness code (1/3, 2/3, 3/3) from the subject, else the body
  const codes = parseJson<Record<string, Code>>(settings[`codes:${domain}`], {});
  const codeKey = (subject.match(/\b([123])\s*\/\s*3\b/) ?? text.slice(0, 1500).match(/\b([123])\s*\/\s*3\b/))?.[1];
  const code = codeKey ? codes[`${codeKey}/3`] : undefined;
  const codeLabel = code ? `${codeKey}/3: ${code.meaning}` : null;
  const priority = code && ["Urgent", "High", "Normal", "Low"].includes(code.priority) ? code.priority : "Normal";

  // Spec-sheet dimensions: best figures found, with the source link. The customer's own numbers come first.
  const dims = machine ? await lookupDimensions(machine) : null;
  const specFound = !!dims?.found;
  const dimParts = (d: Dims) => [d.length && `L ${d.length}`, d.width && `W ${d.width}`, d.height && `H ${d.height}`, d.weight && `Weight ${d.weight}`].filter(Boolean).join(" · ");
  const fromEmail = [p.dimensions, p.weight && `Weight: ${p.weight}`].filter(Boolean).join(" · ");

  const missing: string[] = [];
  if (!p.origin_city || !origin) missing.push("pickup location");
  if (!p.dest_city || !dest) missing.push("delivery location");
  if (!machine) missing.push("machine");
  if (!p.dimensions && !specFound) missing.push("dimensions");
  if (!p.weight && !(specFound && dims?.weight)) missing.push("weight");
  if (!isDate(p.ready_date) && codeKey !== "3") missing.push("ready date");
  if (crossBorder) missing.push("port of entry", "customs broker");

  const requestId = await insertWithId("load_request", "request_id", "R", 4, {
    customer,
    received_date: receivedAt.slice(0, 10),
    origin_city: p.origin_city, origin_region: origin,
    dest_city: p.dest_city, dest_region: dest,
    equipment_description: machine || null,
    dimensions: fromEmail || (specFound ? dimParts(dims!) : null),
    ramps_required: ["Yes", "No"].includes(p.ramps_required) ? p.ramps_required : "Unknown",
    ready_date: isDate(p.ready_date) ? p.ready_date : null,
    pickup_address: p.pickup_address,
    delivery_address: p.delivery_address,
    external_ref: subject ? subject.slice(0, 200) : null,
    status: "Open",
    priority,
    owner: "Unassigned",
    notes: joinNotes(
      codeLabel,
      `From email: ${from} on ${receivedAt.slice(0, 10)}.`,
      missing.length && `Missing: ${missing.join(", ")}.`,
      specFound && `Dimensions (spec sheet${dims!.model_matched ? `, ${dims!.model_matched}` : ""}): ${dimParts(dims!)}. Source: ${dims!.source_url}`,
      p.notes,
    ),
  });

  // Carriers from the database
  let carriers: Carrier[] = [];
  if (origin) {
    const { data, error } = await sb.rpc("suggest_carriers", {
      p_origin: origin, p_dest: dest, p_ramps: p.ramps_required === "No" ? "Unknown" : "Yes", p_per_group: 6,
    });
    if (error) console.error("suggest_carriers", error);
    carriers = (data ?? []) as Carrier[];
  }

  // Carrier note, with the customer's terms
  const place = (city: unknown, code: string | null) => [city, code].filter(Boolean).join(" ") || "TBC";
  const lane = `${place(p.origin_city, origin)} → ${place(p.dest_city, dest)}`;
  const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const ready = isDate(p.ready_date) ? `ready ${nice(p.ready_date)}` : "ready date TBC";
  const dimForCarrier = p.dimensions
    ? [p.dimensions, p.weight].filter(Boolean).join(", ")
    : specFound
      ? `${[dims!.length && `${dims!.length} L`, dims!.width && `${dims!.width} W`, dims!.height && `${dims!.height} H`].filter(Boolean).join(" × ")}${dims!.weight ? `, ${dims!.weight}` : ""}`
      : "";
  const trailer = p.ramps_required === "No" ? "a step deck" : "a step deck with ramps";
  const terms = parseJson<string[]>(settings[`terms:${domain}`], []);
  const termsCross = parseJson<string[]>(settings[`terms_cross_border:${domain}`], []);
  const allTerms = [...terms, ...(crossBorder ? termsCross : [])];
  const carrierNote =
    `Hi, I'm looking for ${trailer} for a ${machine || "machine"}, ${lane.replace("→", "to")}, ${isDate(p.ready_date) ? `ready ${nice(p.ready_date)}` : "ready date to be confirmed"}.` +
    (dimForCarrier ? ` ${dimForCarrier}.` : "") +
    (allTerms.length ? `\n\nTerms for this load:\n${allTerms.map((t) => `- ${t}`).join("\n")}` : "") +
    `\n\nCan you quote a rate and let me know your availability? Ref ${requestId}. Thanks`;

  const groups: [string, string][] = [["lane", "Run this lane"], ["pickup", "Near pickup"], ["delivery", "Near delivery (return trips)"]];
  const carrierLine = (c: Carrier) =>
    `${c.legal_name}${c.base_region ? ` (${[c.base_city, c.base_region].filter(Boolean).join(", ")})` : ""} · ${c.best_tier ? `Tier ${c.best_tier}` : "no tier"} · ramps ${c.ramps === "Yes" ? "confirmed" : c.ramps.toLowerCase()} · ${c.match}` +
    `${c.contact_name ? ` · ${c.contact_name}` : ""}${c.phone ? ` · ${c.phone}` : ""}${c.email ? ` · ${c.email}${c.email_ok ? "" : " (do not email)"}` : ""}`;

  const boardUrl = settings.board_url || "";
  const title = `${codeKey ? `[${codeKey}/3] ` : ""}New ${customer ?? "customer"} request ${requestId}: ${machine || "machine"}, ${lane}`;
  const priColor: Record<string, string> = { High: "#b45309", Normal: "#1d4ed8", Low: "#555" };
  const dimsHtml = p.dimensions || p.weight
    ? `<b>Dimensions (from the email):</b> ${esc([p.dimensions, p.weight].filter(Boolean).join(", "))}` +
      (specFound ? `<br><b>Spec sheet:</b> ${esc(dimParts(dims!))}${dims!.source_url ? ` <a href="${esc(dims!.source_url)}">source</a>` : ""}` : "")
    : specFound
      ? `<b>Dimensions${dims!.model_matched ? ` (${esc(dims!.model_matched)})` : ""}:</b> ${esc(dimParts(dims!))}${dims!.source_url ? ` <a href="${esc(dims!.source_url)}">source</a>` : ""}`
      : `<b>Dimensions:</b> not found`;
  const carriersHtml = carriers.length
    ? groups.map(([g, label]) => {
        const list = carriers.filter((c) => c.grp === g);
        return list.length ? `<p style="margin:12px 0 4px"><b>${label}</b></p><ol style="margin:0;padding-left:20px">${list.map((c) => `<li>${esc(carrierLine(c))}</li>`).join("")}</ol>` : "";
      }).join("")
    : `<p>No carriers matched${origin ? "" : " (pickup location unclear)"}. Search the carrier database by hand.</p>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#111">
<p style="font-size:16px;margin:0 0 8px"><b>${esc(title)}</b></p>
${codeLabel ? `<p style="margin:0 0 6px;font-weight:bold;color:${priColor[priority] ?? "#111"}">${esc(codeLabel)} · ${esc(priority)} priority</p>` : ""}
<p style="margin:0">${esc(lane)} · ${esc(ready)} · ${esc(trailer.replace("a ", ""))}${customer ? ` · ${esc(customer)}` : ""}${crossBorder ? " · cross-border" : ""}</p>
${missing.length ? `<p style="color:#b91c1c"><b>Missing from the email:</b> ${esc(missing.join(", "))}</p>` : ""}
<p>${dimsHtml}</p>
<p style="margin:16px 0 4px"><b>Copy to carriers</b></p>
<div style="border-left:3px solid #2563eb;padding:8px 12px;background:#f3f6fb;white-space:pre-wrap">${esc(carrierNote)}</div>
<p style="margin:16px 0 4px"><b>Carriers from the database</b> <span style="color:#555">(best first in each group)</span></p>
${carriersHtml}
${boardUrl ? `<p style="margin-top:16px"><a href="${esc(boardUrl)}">Open the requests board</a> · ${requestId}</p>` : ""}
<hr style="border:none;border-top:1px solid #ddd;margin:16px 0">
<p style="color:#555;font-size:12px">Original email from ${esc(from)}, subject “${esc(subject)}”:</p>
<pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;color:#555">${esc(text.slice(0, 3000))}</pre>
</div>`;

  const textBody = [
    title,
    codeLabel ? `${codeLabel} · ${priority} priority` : "",
    `${lane} · ${ready} · ${trailer.replace("a ", "")}${crossBorder ? " · cross-border" : ""}`,
    missing.length ? `Missing from the email: ${missing.join(", ")}` : "",
    p.dimensions || p.weight ? `Dimensions (from the email): ${[p.dimensions, p.weight].filter(Boolean).join(", ")}` : "",
    specFound ? `Dimensions (spec sheet): ${dimParts(dims!)}${dims!.source_url ? ` (source: ${dims!.source_url})` : ""}` : (p.dimensions ? "" : "Dimensions: not found"),
    "", "COPY TO CARRIERS:", carrierNote, "",
    "CARRIERS FROM THE DATABASE:",
    ...groups.flatMap(([g, label]) => {
      const list = carriers.filter((c) => c.grp === g);
      return list.length ? [label + ":", ...list.map((c, i) => `${i + 1}. ${carrierLine(c)}`)] : [];
    }),
    "", boardUrl ? `Board: ${boardUrl} (${requestId})` : "",
  ].join("\n");

  const to = (settings.notify_to || "").split(",").map((s) => s.trim()).filter(Boolean);
  let notifyNote: string | null = null;
  if (to.length && settings.notify_from) {
    try {
      await sendEmail(settings.notify_from, to, title, html, textBody, `notify-${rowId}`);
      notifyNote = `Notified ${to.join(", ")}`;
    } catch (e) {
      notifyNote = `Notification failed: ${String(e).slice(0, 300)}`;
    }
  } else {
    notifyNote = "No notify_to / notify_from setting, so no email was sent";
  }

  return finish(rowId, {
    status: "processed", parsed: { ...p, code: codeKey ? `${codeKey}/3` : null, priority, dims, carriers_suggested: carriers.length },
    request_id: requestId, note: joinNotes(notifyNote, uncert(p)),
  });
}

async function handleQuote(rowId: number, from: string, subject: string, text: string, tag: string | null) {
  const p = await askClaude(QUOTE_SYSTEM, `From: ${from}\nSubject: ${subject}\n\n${text}`);
  const ref = (tag && /^r\d+$/i.test(tag) ? tag : subject.match(/\bR\d{4,}\b/i)?.[0])?.toUpperCase() ?? null;
  let requestId: string | null = null;
  if (ref) {
    const { data } = await sb.from("load_request").select("request_id").eq("request_id", ref).maybeSingle();
    requestId = data?.request_id ?? null;
  }
  const contacts = (await contactsByCarrier()).filter((c) => c.email && addr(c.email) === from);
  const carriers = [...new Set(contacts.map((c) => c.carrier_id))];

  // CASL: honour an unsubscribe request from a known contact straight away.
  if (p.opt_out_request && contacts.length) {
    await sb.from("contact").update({ opt_out: true, opt_out_date: today() }).in("contact_id", contacts.map((c) => c.contact_id));
  }
  if (carriers.length !== 1 || !requestId) {
    return finish(rowId, {
      status: "needs_review", parsed: p, request_id: requestId,
      note: joinNotes(
        carriers.length === 0 && `Sender ${from} is not a contact on any carrier`,
        carriers.length > 1 && `Sender matches ${carriers.length} carriers: ${carriers.join(", ")}`,
        !requestId && "No load reference (R0000) found in the address or subject",
        p.opt_out_request && "Sender asked to opt out",
      ),
    });
  }
  const interactionId = await insertWithId("interaction", "interaction_id", "I", 5, {
    carrier_id: carriers[0],
    contact_id: contacts[0].contact_id,
    request_id: requestId,
    interaction_date: new Date().toISOString(),
    channel: "Email",
    direction: "Inbound",
    outcome: p.opt_out_request ? "Opted out" : p.declined ? "Declined" : p.is_quote ? "Quote received" : "Reply",
    quote_amount: typeof p.amount === "number" ? p.amount : null,
    currency: p.currency === "CAD" || p.currency === "USD" ? p.currency : "Unknown",
    logged_by: "Email robot",
    notes: joinNotes(
      p.summary,
      p.equipment_offered && `Equipment: ${p.equipment_offered}`,
      p.ramps_confirmed !== "unknown" && `Ramps: ${p.ramps_confirmed}`,
      p.availability && `Availability: ${p.availability}`,
      uncert(p),
    ),
  });
  return finish(rowId, { status: "processed", parsed: p, carrier_id: carriers[0], request_id: requestId, interaction_id: interactionId, note: uncert(p) });
}

// ---------- main processing ----------
async function processEmail(rowId: number, emailId: string) {
  try {
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) throw new Error("RESEND_API_KEY is not set");
    const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`Resend API ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const e = await r.json();

    const from = addr(e.from);
    const to: string[] = [...(e.to ?? []), ...(e.received_for ?? [])].map(addr).filter(Boolean);
    const subject = String(e.subject ?? "");
    const text = (e.text && String(e.text).trim()) || (e.html ? htmlToText(String(e.html)) : "");
    const receivedAt = e.created_at ?? new Date().toISOString();

    let mailbox = "other";
    let tag: string | null = null;
    let domain = "";
    for (const a of to) {
      const [local, dom] = a.split("@");
      const [base, t] = local.split("+");
      if (MAILBOXES.includes(base)) { mailbox = base === "loads" ? "requests" : base; tag = t ?? null; domain = dom ?? ""; break; }
    }
    await finish(rowId, { mailbox, tag, from_addr: from, to_addr: to, subject, text_body: text.slice(0, 50000), received_at: receivedAt });

    if (mailbox === "other") return finish(rowId, { status: "needs_review", note: "Sent to an address this system does not handle" });
    if (!text) return finish(rowId, { status: "needs_review", note: "Email has no readable text" });

    if (mailbox === "calls" || mailbox === "requests") {
      const { data: ok } = await sb.from("inbound_allowed_sender").select("email").eq("email", from).in("mailbox", [mailbox, "any"]).maybeSingle();
      if (!ok) return finish(rowId, { status: "ignored", note: `${from} is not on the allowed-sender list for ${mailbox}@` });
    }
    if (mailbox === "calls") return await handleCall(rowId, from, subject, text);
    if (mailbox === "requests") return await handleRequest(rowId, from, subject, text, receivedAt, domain);
    return await handleQuote(rowId, from, subject, text, tag);
  } catch (err) {
    console.error("inbound-email", emailId, err);
    await finish(rowId, { status: "error", note: String(err).slice(0, 1000) });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("inbound-email is running", { status: 200 });
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  if (!secret) return new Response("RESEND_WEBHOOK_SECRET is not set", { status: 500 });

  const raw = await req.text();
  let evt: { type?: string; data?: { email_id?: string } };
  try {
    evt = new Webhook(secret).verify(raw, {
      "svix-id": req.headers.get("svix-id") ?? "",
      "svix-timestamp": req.headers.get("svix-timestamp") ?? "",
      "svix-signature": req.headers.get("svix-signature") ?? "",
    }) as typeof evt;
  } catch {
    return new Response("invalid signature", { status: 401 });
  }
  if (evt.type !== "email.received") return new Response("ignored", { status: 200 });
  const emailId = evt.data?.email_id;
  if (!emailId) return new Response("missing email_id", { status: 400 });

  // One row per Resend email; a retried webhook for the same email is a no-op.
  const { data: row, error } = await sb
    .from("inbound_email")
    .upsert({ resend_email_id: emailId }, { onConflict: "resend_email_id", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();
  if (error) return new Response(`db error: ${error.message}`, { status: 500 });
  if (!row) return new Response("duplicate", { status: 200 });

  EdgeRuntime.waitUntil(processEmail(row.id, emailId));
  return new Response("accepted", { status: 200 });
});
