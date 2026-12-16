# MTX carriers: project memory

Read this first. It is the working context for any new session on this repo.

## What this is
- Matrix Transportation Solutions ("Ship MTX"). Niche: used-equipment hauling for Lyon Lifts (logistics contact: Andrew Farberman), mostly US to Canada machinery moves on tandem or tridem step decks with ramps.
- People: Leonard O'Neill (account executive, main user) and John Moran. Goal: a database of about 500 qualified carriers, and a Requests board that tracks every quote request and shipment from Andrew.
- Stack: static vanilla-JS app (index.html, app.js, style.css, config.js) on Vercel, over Supabase. No build step.
- Supabase project id: `wtuxvechmlwhsnlzopse`. Vercel auto-deploys from GitHub `lennyoneill-boop/mtx-carriers`, branch `main`. Live site: https://mtx-carriers.vercel.app
- Schema lives in `db/schema.sql`. Apply schema changes as Supabase migrations, then update that file.
- Never commit passwords, keys or temporary logins. `config.js` holds only the public Supabase URL and publishable key.

## Andrew's priority rules (Lyon Lifts)
- 1/3 = ready to book. 2/3 = pending documents or payment: quote, but do not dispatch. 3/3 = quote request only.
- App priority mapping: 1/3 High, 2/3 Normal, 3/3 Low. Urgent is set by hand.
- Lyon terms apply to every load: driver loads and unloads; blind shipment (pickup, delivery and seller name must not reach the delivery site, or payment is cut 50%); a BOL and stamped border documents are required, or payment is cut 50%; dispatch and driver call both sites before arrival; the quoted dimensions must appear in the freight agreement.
- Cross-border loads need a 72-hour notice, and SCAC, PARS and POE details. Matrix enters won loads into ITS by hand (out of scope).
- Won-load flow (seen on R0046): Matrix sends Andrew the SCAC, PARS, POE and carrier name; Andrew submits the customs broker's (BorderBuddy: vehicles@borderbuddy.com, gbold@borderbuddy.com) ITN intake form with the EPA tag, certificate of origin, commercial invoice and spec plate, cc'ing the broker. Matrix must then email Andrew and the broker the planned pickup, border-crossing and delivery times.

## Data model and conventions
- Tables: carrier, contact, trailer, evidence, interaction, service_area, region, load_request, load_update. View `v_carrier_status` gives status, best_tier and qualified.
- IDs are text with a prefix: C#### carrier, K##### contact, T#### trailer, E##### evidence, I##### interaction, R#### request, U##### load_update. Take the next number from `max(id)`. Check the live database for the latest, since this file goes stale.
- Evidence ladder (best tier 4 or lower = qualified):
  - Tier 1: "Confirmed on completed move" (a rate confirmation naming step deck and ramps). Claim "Step deck with ramps".
  - Tier 2: dispatcher-confirmed ramps by phone or in writing. Claim "Step deck with ramps".
  - Tier 3: published spec.
  - Tier 4: "Step deck (ramps unknown)".
  - Tier 5: "Lead only".
- Common values:
  - carrier.status 'Prospect'. operating_type 'Unverified' or 'Asset carrier'. cross_border 'Yes', 'No' or 'Unknown'. full_truckload and partial_ltl are text, not booleans.
  - base_region must be a code in `region` or null, never an empty string.
  - contact: consent_basis 'Implied (published business address)', phone_type 'Office / main', email_status 'Unverified', preferred_channel 'Unknown'.
  - interaction.logged_by and evidence.observed_by are 'Leonard' or 'John Moran'. Channels used so far: 'Phone', 'Email'. source_type examples: 'Phone call', 'Email', 'Dispatcher message (written)'.
  - load_update.kind must be one of: Check call, Picked up, Delayed, Border, Delivered, Issue, Other.
- load_request statuses: Open (shown as Sourcing), Quoted (Quote sent), Booked, In transit, Delivered, Lost, Cancelled. `sort_order` is the manual order inside a board column (null sorts first). `gross_profit` is generated. Changing priority or status resets sort_order to null.
- Always check for an existing carrier before adding one (name, USDOT or MC number, phone, email). Duplicates happen.
- `execute_sql` runs multi-statement calls as one transaction and returns only the last statement's result. A failed statement rolls back the whole call.

## Working rules
- New carriers are verified on SAFER before adding. Firecrawl scrape of a SAFER page costs 1 credit; the Alexandria `carriers/search_carriers` costs 5; `firecrawl_search` costs 2. Prefer a direct SAFER scrape when the USDOT number is known.
- Do not claim ramps or a step deck without evidence. Record what was actually said and at which tier.
- Dates in the app are real received dates, not import dates.
- Every commit ends with:
  ```
  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
  Claude-Session: <session link>
  ```
- Test UI changes in a browser at 390, 820 and 1440 px, light and dark. Drag and drop does not work on touch; the card ••• menu and the stage stepper are the touch alternatives.

## Where things stand
Built: carrier search, carrier page, add carrier with SAFER lookup, Call notes page, and the Requests workspace (board and list views, five stages, priority and owner, shipment details, tracking log, drag between stages and reorder within a column). Apple-style design.

Email automation (Dec 2026): Andrew's requests reach `requests@lyonlifts.shipmtx.com` (Resend) and the edge function `inbound-email` creates the card (priority from his 1/3, 2/3, 3/3 code), looks up spec-sheet dimensions, picks carriers with `suggest_carriers`, and emails Leonard and John a summary with a carrier note that carries Lyon's terms. Assigning a card (owner circle on the board, or the owner field) calls `notify-assignment`, which emails the customer contact in `app_setting` (for now lennyoneill@gmail.com) and logs it in the tracking log. Function sources are in `supabase/functions/` (inbound-email, notify-assignment, parse-call-notes, safer-lookup; settings in `supabase/config.toml`); deploy them to Supabase after editing. `db/suggest_carriers.sql` holds the live `suggest_carriers` function. The `inbound-email` copy in the repo was not re-compared with the deployed v8. Settings, codes and terms live in `app_setting`; allowed senders in `inbound_allowed_sender`; every received email in `inbound_email`.

Open items:
- Call notes needs the `ANTHROPIC_API_KEY` Supabase secret.
- Temporary passwords must be changed. John should confirm his sign-in.
- Make the repo private or remove `import_csv/` and `db/` from it. They may hold business contact data, and it stays in git history.
- Some older Outlook-derived requests have truncated destinations.
- Dark-mode primary-button contrast and the phone list view are unchecked.

Request page additions (Dec 16 2026): offers carry `interaction.quote_tax` (Included, Excluded, Unknown) and `quote_valid_until`; a Quote helper card turns the best logged rate into a sell price (sell = buy / (1 - margin), rounded up to 25, margin is typed by Len and never defaulted) and copies the quote text for Andrew; moving a Normal (2/3) or Low (3/3) request to Booked or In transit asks for confirmation first.

Live counts (Dec 16 2026): 655 carriers, 318 qualified, 247 in the send pool, 795 contacts, 49 requests. Check the live database, since this goes stale.

Roadmap: see `ROADMAP.md`. The longer design spec is the Claude Doc "Carrier Database UI: v1 Spec".
