import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const clean = (s: string) =>
  s.replace(/<br\s*\/?>/gi, " | ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ").replace(/(\s*\|\s*)+$/, "").trim();

function field(html: string, label: string): string {
  const i = html.search(new RegExp(label.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&") + ":", "i"));
  if (i < 0) return "";
  const rest = html.slice(i);
  const m = rest.match(/<td[^>]*>([\s\S]*?)<\/td>/i);
  return m ? clean(m[1]) : "";
}

function parseAddress(a: string) {
  const last = a.split("|").pop()!.trim();
  const m = last.match(/^(.*?),\s*([A-Z]{2})\s+([A-Z0-9 -]+)$/i);
  return m ? { city: m[1].trim(), region: m[2].toUpperCase(), postal: m[3].trim() } : { city: "", region: "", postal: "" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = new URL(req.url);
    let body: Record<string, string> = {};
    if (req.method === "POST") body = await req.json().catch(() => ({}));
    const raw = String(body.number ?? url.searchParams.get("number") ?? "").trim();
    let kind = String(body.kind ?? url.searchParams.get("kind") ?? "MC").toUpperCase();
    const digits = raw.replace(/\D/g, "");
    if (!digits) return new Response(JSON.stringify({ error: "Enter an MC or USDOT number" }), { status: 400, headers: CORS });
    if (/dot/i.test(raw)) kind = "DOT";
    const param = kind === "DOT" ? "USDOT" : "MC_MX";
    const src = `https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=${param}&query_string=${digits}`;
    const r = await fetch(src, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MTX-Carriers/1.0)" } });
    if (!r.ok) return new Response(JSON.stringify({ error: `SAFER returned ${r.status}` }), { status: 502, headers: CORS });
    const html = await r.text();
    const legal = field(html, "Legal Name");
    if (!legal) {
      if (/Record Not Found|No records matching|not found/i.test(html))
        return new Response(JSON.stringify({ found: false, source_url: src }), { headers: CORS });
      return new Response(JSON.stringify({ error: "Could not read the SAFER page (layout changed or blocked)", source_url: src }), { status: 502, headers: CORS });
    }
    const entity = field(html, "Entity Type");
    const authRaw = field(html, "Operating Authority Status");
    const status = /^NOT AUTHORIZED/i.test(authRaw) ? "NOT AUTHORIZED" : /^AUTHORIZED/i.test(authRaw) ? "AUTHORIZED" : authRaw.split("*")[0].trim();
    const dot = (html.match(/USDOT Number:\s*(\d+)/i) || [])[1] || "";
    const mcs = (field(html, "MC/MX/FF Number(s)").match(/(MC|MX|FF)-?\d+/gi) || []).map((x) => x.toUpperCase().replace(/^(MC|MX|FF)-?(\d)/, "$1-$2"));
    const phys = field(html, "Physical Address");
    const addr = parseAddress(phys);
    const out = {
      found: true,
      legal_name: legal,
      dba_name: field(html, "DBA Name"),
      entity_type: entity,
      is_broker: /BROKER/i.test(entity),
      carrier_and_broker: /CARRIER/i.test(entity) && /BROKER/i.test(entity),
      usdot: dot,
      mc_numbers: mcs,
      usdot_status: field(html, "USDOT Status"),
      authority_status: status,
      phone: field(html, "Phone"),
      physical_address: phys.replace(/ \| /g, ", "),
      base_city: addr.city,
      base_region: addr.region,
      power_units: field(html, "Power Units").replace(/\D/g, ""),
      drivers: field(html, "Drivers").replace(/\D/g, ""),
      source_url: src,
    };
    return new Response(JSON.stringify(out), { headers: CORS });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: CORS });
  }
});

