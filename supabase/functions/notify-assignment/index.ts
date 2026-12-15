// notify-assignment: called by the board app after a load is assigned to a rep.
// Emails the customer's contact (set per customer in app_setting) to say who is handling the load,
// and logs that in the load's tracking log. Signed-in app users only.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: CORS });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const parseJson = <T,>(s: string | undefined, fb: T): T => { try { return s ? JSON.parse(s) as T : fb; } catch { return fb; } };
type Rep = { name: string; title?: string; email?: string; phone?: string };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // Only a signed-in user of the app may trigger an email
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "Sign in first." }, 401);

    const { request_id } = await req.json().catch(() => ({}));
    if (!request_id) return json({ error: "request_id is required" }, 400);
    const { data: q } = await sb.from("load_request")
      .select("request_id,customer,owner,equipment_description,origin_city,origin_region,dest_city,dest_region")
      .eq("request_id", request_id).maybeSingle();
    if (!q) return json({ error: "No such request" }, 404);

    const { data: rows } = await sb.from("app_setting").select("name,value");
    const S: Record<string, string> = Object.fromEntries((rows ?? []).map((r) => [r.name, r.value]));
    const rep = parseJson<Rep | null>(S[`rep:${q.owner}`], null);
    if (!rep) return json({ sent: false, reason: `No rep details for ${q.owner}` });
    const to = (S[`assign_notify_to:${q.customer}`] || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!to.length) return json({ sent: false, reason: `No assignment contact set for ${q.customer ?? "this customer"}` });
    const fromAddr = (S.notify_from || "").match(/<([^>]+)>/)?.[1] || S.notify_from;
    if (!fromAddr) return json({ error: "notify_from is not set" }, 500);
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return json({ error: "RESEND_API_KEY is not set" }, 500);

    const greet = S[`assign_greeting:${q.customer}`] || "there";
    const testMode = S.assign_test_mode === "true";
    const place = (c: string | null, r: string | null) => [c, r].filter(Boolean).join(", ");
    const lane = [place(q.origin_city, q.origin_region), place(q.dest_city, q.dest_region)].filter(Boolean).join(" to ");
    const what = [q.equipment_description ? `the ${q.equipment_description}` : "your load", lane && `from ${lane}`].filter(Boolean).join(" ");
    const contact = [rep.email, rep.phone].filter(Boolean).join(" or ");
    const subject = `${rep.name} is handling your request ${q.request_id}${q.equipment_description ? `: ${q.equipment_description}` : ""}`;
    const lines = [
      `Hi ${greet},`,
      `${rep.name}${rep.title ? `, ${rep.title},` : ""} will be handling your request to move ${what}. Our reference is ${q.request_id}.`,
      contact ? `You can reach ${rep.name.split(" ")[0]} at ${contact}.` : "",
      "Thanks,",
      "Matrix Transportation",
    ].filter(Boolean);
    const banner = testMode ? `Test copy: once switched on, this email goes to ${greet} at ${q.customer}.` : "";
    const text = [banner, ...lines].filter(Boolean).join("\n\n");
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111">` +
      (banner ? `<p style="color:#b45309;font-size:12px">${esc(banner)}</p>` : "") +
      lines.map((l) => `<p>${esc(l)}</p>`).join("") + `</div>`;

    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `assign-${q.request_id}-${q.owner}-${new Date().toISOString().slice(0, 10)}` },
      body: JSON.stringify({
        from: `${rep.name} via Matrix Transportation <${fromAddr}>`, to, subject, html, text,
        ...(rep.email ? { reply_to: rep.email } : {}),
      }),
    });
    if (!r.ok) return json({ error: `Email failed (${r.status}): ${(await r.text()).slice(0, 200)}` }, 502);

    // Note it in the load's tracking log
    for (let i = 0; i < 5; i++) {
      const { data: last } = await sb.from("load_update").select("update_id").like("update_id", "U%").order("update_id", { ascending: false }).limit(1);
      const n = last?.[0] ? parseInt(last[0].update_id.slice(1), 10) + 1 : 1;
      const { error } = await sb.from("load_update").insert({
        update_id: "U" + String(n).padStart(5, "0"), request_id: q.request_id, kind: "Other",
        note: `Assigned to ${rep.name}. Email sent to ${to.join(", ")}.`, logged_by: "Email robot",
      });
      if (!error || error.code !== "23505") break;
    }
    return json({ sent: true, to });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
