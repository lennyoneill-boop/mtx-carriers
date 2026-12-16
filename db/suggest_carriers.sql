CREATE OR REPLACE FUNCTION public.suggest_carriers(p_origin text, p_dest text DEFAULT NULL::text, p_ramps text DEFAULT 'Unknown'::text, p_per_group integer DEFAULT 6)
 RETURNS TABLE(grp text, carrier_id text, legal_name text, base_city text, base_region text, best_tier smallint, ramps text, match text, seen_on_lane integer, contact_name text, phone text, email text, email_ok boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
with base as (
  select v.carrier_id, v.legal_name, v.base_city, v.base_region, v.best_tier,
    (v.base_region = p_origin or exists (select 1 from service_area s where s.carrier_id = v.carrier_id and s.region_code = p_origin and not s.guessed)) as o_conf,
    (v.base_region = p_origin or exists (select 1 from service_area s where s.carrier_id = v.carrier_id and s.region_code = p_origin)) as o_any,
    (p_dest is not null and (v.base_region = p_dest or exists (select 1 from service_area s where s.carrier_id = v.carrier_id and s.region_code = p_dest and not s.guessed))) as d_conf,
    (p_dest is not null and (v.base_region = p_dest or exists (select 1 from service_area s where s.carrier_id = v.carrier_id and s.region_code = p_dest))) as d_any,
    (select count(*)::int from sighting g where g.carrier_id = v.carrier_id and (
        (g.origin_region = p_origin and (p_dest is null or g.dest_region = p_dest))
        or (p_dest is not null and g.origin_region = p_dest and g.dest_region = p_origin))) as seen,
    case
      when exists (select 1 from trailer t where t.carrier_id = v.carrier_id and t.ramp_status = 'Yes')
        or exists (select 1 from evidence e where e.carrier_id = v.carrier_id and e.claim = 'Step deck with ramps') then 'Yes'
      when exists (select 1 from trailer t where t.carrier_id = v.carrier_id)
        and not exists (select 1 from trailer t where t.carrier_id = v.carrier_id and t.ramp_status <> 'No') then 'No'
      else 'Unknown'
    end as ramps
  from v_carrier_status v
  where v.status not in ('Do not contact', 'Bad data / defunct')
),
ranked as (
  select b.*,
    case
      when b.seen > 0 then 1
      when b.o_conf and b.d_conf then 2
      when b.o_any and b.d_any then 3
      when b.o_conf then 4
      when b.o_any then 5
      when b.d_conf then 6
      when b.d_any then 7
    end as mr
  from base b
),
withcontact as (
  select r.*, k.contact_name, k.phone, k.email,
    (k.email is not null and not k.opt_out and k.email_status <> 'Bounced') as email_ok,
    case when r.mr <= 3 then '1 lane' when r.mr <= 5 then '2 pickup' else '3 delivery' end as g
  from ranked r
  left join lateral (
    select x.contact_name, x.phone, x.email, x.opt_out, x.email_status
    from contact x where x.carrier_id = r.carrier_id
    order by x.opt_out, x.is_primary desc, (x.phone is not null or x.email is not null) desc, x.contact_id
    limit 1
  ) k on true
  where r.mr is not null and not (p_ramps = 'Yes' and r.ramps = 'No')
),
numbered as (
  select w.*, row_number() over (partition by w.g order by
      (w.phone is not null or w.email_ok) desc, (w.ramps = 'Yes') desc, w.mr, w.best_tier nulls last, w.legal_name) as rn
  from withcontact w
)
select substr(n.g, 3), n.carrier_id, n.legal_name, n.base_city, n.base_region, n.best_tier, n.ramps,
  case n.mr
    when 1 then case when p_dest is null then 'Seen hauling from pickup area' else 'Seen running this lane' end
    when 2 then 'Covers both ends'
    when 3 then 'Covers both ends (service area guessed)'
    when 4 then 'Based at or runs pickup end'
    when 5 then 'Pickup end (service area guessed)'
    when 6 then 'Based at or runs delivery end'
    when 7 then 'Delivery end (service area guessed)'
  end,
  n.seen, n.contact_name, n.phone, n.email, n.email_ok
from numbered n
where n.rn <= p_per_group
order by n.g, n.rn;
$function$
