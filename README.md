# MTX Carriers

Carrier database for MTX / Lyon Lifts hauling. A static web app (no build step) on top of Supabase.

- **Data:** Supabase project `mtx-carriers` (schema in `db/schema.sql`, already applied)
- **App:** `index.html`, `app.js`, `style.css`, `config.js` (public URL and publishable key only)
- **Hosting:** Vercel, deployed from this repo (no build command, output directory is the repo root)
- **Starting data:** `import_csv/` holds the 8 files from the original workbook. Load them with the app's Import / export page.

## v1 scope
Search (name, city, MC/DOT, contact, phone, email), lane filter by state/province, profile editing, contacts with consent fields, trailers and ramps, evidence tiers, service areas (guessed vs confirmed), bulk edit, CSV import/export, change history. Matching, sightings, requests, interactions and email are in the database but hidden until later phases.

## Access
Only signed-in users can read or write (row level security). Add users in Supabase under Authentication, Users. Keep public sign-ups off.

## Later phases
Research agent writing to `review_queue` with a limited key, hygiene routine, daily digest, Gmail/calendar logging, load board import, matching and bulk email. See the spec doc.
