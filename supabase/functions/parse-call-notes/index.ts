import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: CORS });

const SYSTEM = `You extract structured facts from call notes between Matrix Transportation (a company that books heavy-equipment hauls) and a trucking carrier. The notes are AI-written call summaries or a person's own notes.

Return ONLY one JSON object, no prose, no code fences, with exactly these keys:
{
  "carrier_hint": {"name": string|null, "phone": string|null, "email": string|null},
  "call_date": "YYYY-MM-DD"|null,
  "direction": "Outbound"|"Inbound",
  "caller": string|null,            // the Matrix person who made or took the call
  "contact": {"name": string|null, "role": string|null, "phone": string|null, "email": string|null},  // the carrier person spoken to, with any email or phone THEY GAVE
  "ramps": "yes"|"no"|"unknown",   // does the carrier have step decks WITH RAMPS, as stated on this call
  "ramps_detail": string|null,      // one sentence quoting what was said about ramps and unit counts
  "trailers": [{"type": "Step deck - axle unknown"|"Step deck - quad"|"Step deck - tridem"|"Low-profile step"|"RGN"|"Roll-tite trailer"|"Flatbed"|"Other", "units": number|null, "ramps": "yes"|"no"|"unknown", "note": string|null}],
  "service_regions": [string],      // 2-letter state or province codes the carrier said it runs to or from, only if stated
  "outcome": string,                // under 80 characters
  "summary": string,                // 2-4 sentences: what was asked, what was said, any rate talk (include unit and currency only if stated)
  "next_steps": string|null,
  "carrier_note": string|null,      // one or two sentences worth keeping on the carrier record
  "uncertainties": [string]         // anything unclear, contradictory or possibly mis-transcribed, e.g. unclear carrier name, an odd word, unit of a rate
}

Rules: Use only what the notes say. Use null or [] when not stated. Never invent emails, phone numbers, MC or DOT numbers, unit counts or rates. Phone numbers: copy as written. 'ramps' is "yes" only if the carrier said it has step decks with ramps, "no" only if it said it does not. Do not output carrier ratings or tiers.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "ANTHROPIC_API_KEY is not set on the server yet." }, 500);
    const body = await req.json().catch(() => ({}));
    const notes = String(body.notes ?? "").trim();
    if (notes.length < 20) return json({ error: "Paste the call notes first." }, 400);
    if (notes.length > 20000) return json({ error: "Notes are too long (20,000 characters max)." }, 400);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 2000, system: SYSTEM + `\nToday is ${new Date().toISOString().slice(0, 10)}.`, messages: [{ role: "user", content: notes }] }),
    });
    const t = await r.text();
    if (!r.ok) return json({ error: `Anthropic API error ${r.status}: ${t.slice(0, 300)}` }, 502);
    const msg = JSON.parse(t);
    const text: string = (msg.content || []).map((c: { text?: string }) => c.text || "").join("").trim();
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return json({ error: "Could not read the model's answer.", raw: text.slice(0, 500) }, 502);
    return json({ result: JSON.parse(m[0]) });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

