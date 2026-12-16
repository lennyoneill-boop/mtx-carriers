-- Carrier database schema (PostgreSQL). Mirrors Carrier_Database_v1.xlsx tab for tab.
-- Spreadsheet IDs (C0001, K00001, ...) load straight into the text primary keys.
-- Regions are ISO-style 2-letter state/province codes; country is derived, not stored on child rows.

CREATE TABLE region (
  code    text PRIMARY KEY,
  name    text NOT NULL,
  country text NOT NULL CHECK (country IN ('Canada','United States'))
);

INSERT INTO region VALUES
('AB','Alberta','Canada'),
('BC','British Columbia','Canada'),
('MB','Manitoba','Canada'),
('NB','New Brunswick','Canada'),
('NL','Newfoundland and Labrador','Canada'),
('NS','Nova Scotia','Canada'),
('NT','Northwest Territories','Canada'),
('NU','Nunavut','Canada'),
('ON','Ontario','Canada'),
('PE','Prince Edward Island','Canada'),
('QC','Quebec','Canada'),
('SK','Saskatchewan','Canada'),
('YT','Yukon','Canada'),
('AL','Alabama','United States'),
('AK','Alaska','United States'),
('AZ','Arizona','United States'),
('AR','Arkansas','United States'),
('CA','California','United States'),
('CO','Colorado','United States'),
('CT','Connecticut','United States'),
('DE','Delaware','United States'),
('FL','Florida','United States'),
('GA','Georgia','United States'),
('HI','Hawaii','United States'),
('ID','Idaho','United States'),
('IL','Illinois','United States'),
('IN','Indiana','United States'),
('IA','Iowa','United States'),
('KS','Kansas','United States'),
('KY','Kentucky','United States'),
('LA','Louisiana','United States'),
('ME','Maine','United States'),
('MD','Maryland','United States'),
('MA','Massachusetts','United States'),
('MI','Michigan','United States'),
('MN','Minnesota','United States'),
('MS','Mississippi','United States'),
('MO','Missouri','United States'),
('MT','Montana','United States'),
('NE','Nebraska','United States'),
('NV','Nevada','United States'),
('NH','New Hampshire','United States'),
('NJ','New Jersey','United States'),
('NM','New Mexico','United States'),
('NY','New York','United States'),
('NC','North Carolina','United States'),
('ND','North Dakota','United States'),
('OH','Ohio','United States'),
('OK','Oklahoma','United States'),
('OR','Oregon','United States'),
('PA','Pennsylvania','United States'),
('RI','Rhode Island','United States'),
('SC','South Carolina','United States'),
('SD','South Dakota','United States'),
('TN','Tennessee','United States'),
('TX','Texas','United States'),
('UT','Utah','United States'),
('VT','Vermont','United States'),
('VA','Virginia','United States'),
('WA','Washington','United States'),
('WV','West Virginia','United States'),
('WI','Wisconsin','United States'),
('WY','Wyoming','United States'),
('DC','District of Columbia','United States');

CREATE TABLE evidence_tier (
  tier        smallint PRIMARY KEY CHECK (tier BETWEEN 1 AND 5),
  label       text NOT NULL,
  definition  text NOT NULL
);
INSERT INTO evidence_tier VALUES
 (1,'Confirmed on completed move','Completed move with a rate confirmation naming step deck and ramps'),
 (2,'Carrier explicitly confirmed','Dispatcher said in writing or on a call that they have ramps'),
 (3,'Published spec','Carrier site or equipment list shows ramps; not verified by us'),
 (4,'Step deck only','Step deck confirmed (own site or load-board posting); ramps unknown'),
 (5,'Unverified lead','No trailer detail, third-party listing or old internal list');

-- Editable thresholds (same as the parameters on the Lists tab)
CREATE TABLE app_param (name text PRIMARY KEY, value integer NOT NULL);
INSERT INTO app_param VALUES ('wave1_max_tier',2),('wave2_max_tier',3),('wave3_max_tier',4),('qualified_max_tier',4),('carrier_goal',500);

CREATE TABLE carrier (
  carrier_id        text PRIMARY KEY,
  legal_name        text NOT NULL,
  operating_type    text NOT NULL DEFAULT 'Unverified',
  authority_ref     text,                       -- MC / DOT / NSC / CVOR as available
  base_city         text,
  base_region       text REFERENCES region(code),
  website           text,
  status            text NOT NULL DEFAULT 'Prospect'
                    CHECK (status IN ('Prospect','Active','Dormant','Do not contact','Bad data / defunct')),
  partial_ltl       text NOT NULL DEFAULT 'Unknown' CHECK (partial_ltl IN ('Yes','No','Unknown')),
  full_truckload    text NOT NULL DEFAULT 'Unknown' CHECK (full_truckload IN ('Yes','No','Unknown')),
  multi_pickup      text NOT NULL DEFAULT 'Unknown' CHECK (multi_pickup IN ('Yes','No','Unknown')),
  first_seen_date   date,
  source_notes      text,
  last_verified_date date,
  notes             text,
  cross_border      text NOT NULL DEFAULT 'Unknown' CHECK (cross_border IN ('Yes','No','Unknown')),
  legacy_id         text UNIQUE,                -- MTX-xxxxxxxx ids from the Matrix directory
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX carrier_region_idx ON carrier(base_region);

CREATE TABLE contact (
  contact_id      text PRIMARY KEY,
  carrier_id      text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  contact_name    text,
  role            text NOT NULL DEFAULT 'Unknown',
  phone           text,
  phone_type      text NOT NULL DEFAULT 'Unknown',
  email           text,
  email_status    text NOT NULL DEFAULT 'Unverified' CHECK (email_status IN ('Unverified','Valid (replied)','Bounced')),
  is_primary      boolean NOT NULL DEFAULT false,
  preferred_channel text NOT NULL DEFAULT 'Unknown',
  consent_basis   text NOT NULL DEFAULT 'Unknown - confirm',
  opt_out         boolean NOT NULL DEFAULT false,
  opt_out_date    date,
  last_verified_date date,
  notes           text
);
CREATE UNIQUE INDEX contact_email_uq ON contact (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX contact_one_primary_uq ON contact (carrier_id) WHERE is_primary;

CREATE TABLE trailer (
  trailer_id      text PRIMARY KEY,
  carrier_id      text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  trailer_type    text NOT NULL,
  length_ft       numeric,
  ramp_status     text NOT NULL DEFAULT 'Unknown' CHECK (ramp_status IN ('Yes','No','Unknown')),
  ramp_type       text,
  ramp_length_ft  numeric,
  ramp_rating_lbs integer,
  winch           text DEFAULT 'Unknown',
  ownership       text DEFAULT 'Unknown',
  unit_count      integer,
  assigned_truck_confirmed text DEFAULT 'Unknown',
  last_verified_date date,
  notes           text
);

CREATE TABLE load_request (
  request_id      text PRIMARY KEY,
  external_ref    text,                         -- Lyon quote / load number
  customer        text,
  received_date   date,
  origin_city     text, origin_region text REFERENCES region(code),
  dest_city       text, dest_region   text REFERENCES region(code),
  lane_group      text,
  equipment_description text,
  ramps_required  text DEFAULT 'Unknown' CHECK (ramps_required IN ('Yes','No','Unknown')),
  status          text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Quoted','Booked','In transit','Delivered','Lost','Cancelled')),
  booked_carrier_id text REFERENCES carrier(carrier_id),
  carrier_buy     numeric(12,2),
  customer_sell   numeric(12,2),
  currency        text DEFAULT 'Unknown' CHECK (currency IN ('CAD','USD','Unknown')),
  gross_profit    numeric(12,2) GENERATED ALWAYS AS (customer_sell - carrier_buy) STORED,
  notes           text,
  -- Requests workspace (migration load_request_workspace_fields)
  priority        text NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Urgent','High','Normal','Low')),
  owner           text NOT NULL DEFAULT 'Unassigned' CHECK (owner IN ('Leonard','John','Unassigned')),
  posted          boolean NOT NULL DEFAULT false,
  quote_sent_date date,
  ready_date      date,
  dimensions      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sort_order      numeric, -- manual order within a board column; null sorts to the top
  -- Shipment tracking (migration load_request_shipment_tracking)
  pickup_date date, pickup_window text, pickup_address text, pickup_contact text, pickup_phone text,
  delivery_date_est date, delivery_window text, delivery_address text, delivery_contact text, delivery_phone text,
  driver_name text, driver_phone text, truck_ref text, bol_ref text, border_ref text,
  picked_up_date date, delivered_date date
);

CREATE TABLE load_update (
  update_id  text PRIMARY KEY,
  request_id text NOT NULL REFERENCES load_request(request_id) ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  kind       text NOT NULL DEFAULT 'Check call' CHECK (kind IN ('Check call','Picked up','Delayed','Border','Delivered','Issue','Other')),
  note       text,
  logged_by  text
);
CREATE INDEX load_update_request_idx ON load_update(request_id, at);
ALTER TABLE load_update ENABLE ROW LEVEL SECURITY;
CREATE POLICY load_update_all ON load_update FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE evidence (
  evidence_id     text PRIMARY KEY,
  carrier_id      text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  trailer_id      text REFERENCES trailer(trailer_id) ON DELETE SET NULL,
  claim           text NOT NULL CHECK (claim IN ('Step deck with ramps','Step deck (ramps unknown)','Lead only')),
  evidence_tier   smallint NOT NULL REFERENCES evidence_tier(tier),
  source_type     text NOT NULL,
  source_ref      text,
  observed_date   date,
  observed_by     text,
  contact_id      text REFERENCES contact(contact_id) ON DELETE SET NULL,
  detail          text
);
CREATE INDEX evidence_carrier_idx ON evidence(carrier_id, evidence_tier);

CREATE TABLE sighting (
  sighting_id     text PRIMARY KEY,
  carrier_id      text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  sighting_date   date,
  observation_type text NOT NULL,
  platform        text,
  origin_city     text, origin_region text REFERENCES region(code),
  dest_city       text, dest_region   text REFERENCES region(code),
  lane_group      text,
  trailer_posted  text,
  load_type       text DEFAULT 'Unknown' CHECK (load_type IN ('Partial / LTL','Full','Unknown')),
  pickup_window   text,
  contact_id      text REFERENCES contact(contact_id) ON DELETE SET NULL,
  request_id      text REFERENCES load_request(request_id) ON DELETE SET NULL,
  source_ref      text,
  notes           text
);
CREATE INDEX sighting_carrier_idx ON sighting(carrier_id, sighting_date);
CREATE INDEX sighting_lane_idx ON sighting(origin_region, dest_region);

CREATE TABLE interaction (
  interaction_id  text PRIMARY KEY,
  carrier_id      text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  interaction_date timestamptz,
  contact_id      text REFERENCES contact(contact_id) ON DELETE SET NULL,
  request_id      text REFERENCES load_request(request_id) ON DELETE SET NULL,
  channel         text NOT NULL,
  direction       text NOT NULL DEFAULT 'Outbound' CHECK (direction IN ('Outbound','Inbound')),
  outcome         text,
  quote_amount    numeric(12,2),
  currency        text DEFAULT 'Unknown',
  logged_by       text,
  notes           text
);
CREATE INDEX interaction_carrier_idx ON interaction(carrier_id, interaction_date);
CREATE INDEX interaction_request_idx ON interaction(request_id);


-- v1 additions
CREATE TABLE service_area (
  carrier_id  text NOT NULL REFERENCES carrier(carrier_id) ON DELETE CASCADE,
  region_code text NOT NULL REFERENCES region(code),
  guessed     boolean NOT NULL DEFAULT true,   -- true until someone confirms it
  PRIMARY KEY (carrier_id, region_code)
);
CREATE INDEX service_area_region_idx ON service_area(region_code);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id uuid DEFAULT auth.uid(),
  table_name text NOT NULL,
  row_id text,
  action text NOT NULL,
  old_row jsonb,
  new_row jsonb
);

CREATE TABLE review_queue (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL DEFAULT 'new_carrier' CHECK (kind IN ('new_carrier','change')),
  proposed jsonb NOT NULL,
  source_url text,
  proposed_tier smallint REFERENCES evidence_tier(tier),
  possible_duplicate_of text REFERENCES carrier(carrier_id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz
);

CREATE TABLE agent_run_log (
  id bigserial PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  routine text NOT NULL,
  assumptions text,
  summary text,
  items_proposed integer DEFAULT 0
);

-- Generic audit trigger on the editable tables
CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid text;
BEGIN
  IF TG_OP = 'DELETE' THEN rid := to_jsonb(OLD)->>TG_ARGV[0];
  ELSE rid := to_jsonb(NEW)->>TG_ARGV[0]; END IF;
  INSERT INTO audit_log(table_name,row_id,action,old_row,new_row)
  VALUES (TG_TABLE_NAME, rid, TG_OP,
          CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;
CREATE TRIGGER carrier_audit  AFTER INSERT OR UPDATE OR DELETE ON carrier  FOR EACH ROW EXECUTE FUNCTION audit_row('carrier_id');
CREATE TRIGGER contact_audit  AFTER INSERT OR UPDATE OR DELETE ON contact  FOR EACH ROW EXECUTE FUNCTION audit_row('contact_id');
CREATE TRIGGER trailer_audit  AFTER INSERT OR UPDATE OR DELETE ON trailer  FOR EACH ROW EXECUTE FUNCTION audit_row('trailer_id');
CREATE TRIGGER evidence_audit AFTER INSERT OR UPDATE OR DELETE ON evidence FOR EACH ROW EXECUTE FUNCTION audit_row('evidence_id');

-- Best evidence per carrier, wave and qualification (same rules as the spreadsheet)
CREATE VIEW v_carrier_status WITH (security_invoker = true) AS
SELECT c.*,
       b.best_tier,
       CASE
         WHEN c.status IN ('Do not contact','Bad data / defunct') OR b.best_tier IS NULL THEN 'Hold'
         WHEN b.best_tier <= (SELECT value FROM app_param WHERE name='wave1_max_tier') THEN 'Wave 1'
         WHEN b.best_tier <= (SELECT value FROM app_param WHERE name='wave2_max_tier') THEN 'Wave 2'
         WHEN b.best_tier <= (SELECT value FROM app_param WHERE name='wave3_max_tier') THEN 'Wave 3'
         ELSE 'Hold'
       END AS send_wave,
       COALESCE(b.best_tier <= (SELECT value FROM app_param WHERE name='qualified_max_tier'), false) AS qualified
FROM carrier c
LEFT JOIN (SELECT carrier_id, MIN(evidence_tier) AS best_tier FROM evidence GROUP BY carrier_id) b USING (carrier_id);

-- The one-to-many send pool: every usable address, with its carrier's wave and base region.
-- Narrow by lane at send time, e.g. WHERE send_wave = 'Wave 1' AND carrier_id IN (SELECT carrier_id FROM sighting WHERE origin_region='PA')
CREATE VIEW v_send_pool WITH (security_invoker = true) AS
SELECT k.contact_id, k.carrier_id, c.legal_name, k.contact_name, k.email, c.base_region, c.send_wave, c.best_tier
FROM contact k
JOIN v_carrier_status c USING (carrier_id)
WHERE k.email IS NOT NULL
  AND k.email_status <> 'Bounced'
  AND NOT k.opt_out
  AND c.send_wave <> 'Hold';

-- Row level security: only signed-in users (you and John) can read or write.
ALTER TABLE region ENABLE ROW LEVEL SECURITY;
CREATE POLICY region_all ON region FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE evidence_tier ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_tier_all ON evidence_tier FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE app_param ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_param_all ON app_param FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE carrier ENABLE ROW LEVEL SECURITY;
CREATE POLICY carrier_all ON carrier FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE contact ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_all ON contact FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE trailer ENABLE ROW LEVEL SECURITY;
CREATE POLICY trailer_all ON trailer FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE load_request ENABLE ROW LEVEL SECURITY;
CREATE POLICY load_request_all ON load_request FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_all ON evidence FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE sighting ENABLE ROW LEVEL SECURITY;
CREATE POLICY sighting_all ON sighting FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE interaction ENABLE ROW LEVEL SECURITY;
CREATE POLICY interaction_all ON interaction FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE service_area ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_area_all ON service_area FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_read ON audit_log FOR SELECT TO authenticated USING (true);
ALTER TABLE review_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_queue_all ON review_queue FOR ALL TO authenticated USING (true) WITH CHECK (true);
ALTER TABLE agent_run_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY agent_run_log_all ON agent_run_log FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ---------- Inbound email (Resend -> edge function inbound-email) ----------
-- Every email received at requests@<customer>.shipmtx.com, and what was done with it.
CREATE TABLE inbound_email (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now(),
  resend_email_id text NOT NULL UNIQUE,
  mailbox text, tag text, from_addr text, to_addr text[], subject text, text_body text,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','needs_review','ignored','error')),
  carrier_id text REFERENCES carrier(carrier_id),
  request_id text REFERENCES load_request(request_id),
  interaction_id text REFERENCES interaction(interaction_id),
  parsed jsonb, note text, reviewed_by uuid, reviewed_at timestamptz
);
CREATE INDEX inbound_email_status_idx ON inbound_email(status, received_at DESC);
ALTER TABLE inbound_email ENABLE ROW LEVEL SECURITY;
CREATE POLICY inbound_email_read ON inbound_email FOR SELECT TO authenticated USING (true);
CREATE POLICY inbound_email_update ON inbound_email FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Who may send to each mailbox. Anyone else's email is logged and ignored.
CREATE TABLE inbound_allowed_sender (
  email text PRIMARY KEY CHECK (email = lower(email)),
  mailbox text NOT NULL CHECK (mailbox IN ('calls','loads','requests','any')),
  note text
);
ALTER TABLE inbound_allowed_sender ENABLE ROW LEVEL SECURITY;
CREATE POLICY inbound_allowed_sender_all ON inbound_allowed_sender FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER audit_inbound_allowed_sender AFTER INSERT OR UPDATE OR DELETE ON inbound_allowed_sender FOR EACH ROW EXECUTE FUNCTION audit_row('email');

-- Text settings for the email automation (app_param holds integers only). Keys in use:
--   notify_to, notify_from, board_url, customer:<domain>, codes:<domain>, terms:<domain>,
--   terms_cross_border:<domain>, rep:<owner>, assign_notify_to:<customer>, assign_greeting:<customer>, assign_test_mode
CREATE TABLE app_setting (name text PRIMARY KEY, value text NOT NULL, note text);
ALTER TABLE app_setting ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_setting_all ON app_setting FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER audit_app_setting AFTER INSERT OR UPDATE OR DELETE ON app_setting FOR EACH ROW EXECUTE FUNCTION audit_row('name');

-- suggest_carriers(origin, dest, ramps, per_group): ranked carriers in three groups
-- ('lane', 'pickup', 'delivery'), used by the new-request email. Full definition is in the
-- Supabase migration "suggest_carriers_groups".

-- Quote terms on an interaction (migration interaction_quote_terms, 2026-12-16)
ALTER TABLE interaction
  ADD COLUMN IF NOT EXISTS quote_tax text CHECK (quote_tax IN ('Included','Excluded','Unknown')),
  ADD COLUMN IF NOT EXISTS quote_valid_until date;

-- suggest_carriers(): see db/suggest_carriers.sql (copied from the live function, checked by md5).
