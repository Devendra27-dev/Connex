-- Read models, Today, reports, search, imports, public form, API and quote sharing.

-- ---------------------------------------------------------------- lead_cards view (RLS of underlying tables applies)
create or replace view public.lead_cards with (security_invoker = true) as
select l.id, l.org_id, l.name, l.phone_e164, l.alt_phone_e164, l.email, l.source_id, src.name as source_name,
       l.stage_id, s.key as stage_key, s.label as stage_label, s.kind as stage_kind, s.color as stage_color, s.position as stage_position,
       l.owner_id, coalesce(nullif(op.name, ''), op.email) as owner_name,
       l.is_hot, l.purpose, l.property_type, l.bhk, l.budget_min, l.budget_max, l.currency, l.preferred_location_ids,
       l.timeline, l.tags, l.consent_status, l.is_invalid, l.first_response_at, l.last_contacted_at, l.last_contacted_by,
       coalesce(nullif(cp.name, ''), cp.email) as last_contacted_by_name, l.next_followup_at, l.dormant_since, l.revive_at,
       l.notes, l.import_id, l.won_price, l.won_listed_price, l.won_property_type, l.won_location_id, l.won_at,
       l.lost_reason_id, l.lost_note, l.duplicate_of, l.created_at, l.updated_at, l.deleted_at
from public.leads l
join public.pipeline_stages s on s.id = l.stage_id
left join public.lead_sources src on src.id = l.source_id
left join public.profiles op on op.id = l.owner_id
left join public.profiles cp on cp.id = l.last_contacted_by;

-- ---------------------------------------------------------------- the one lead filter (list, kanban, KPIs, exports)
-- Filters (all optional): q, stage_ids[], stage_kinds[], owner ('me'|'unassigned'|uuid), owner_ids[], source_ids[],
-- hot, location_ids[], property_types[], budget_min, budget_max, created_from, created_to, last_contact_from,
-- last_contact_to, consent[], has_followup, tags[], view ('active'|'hot'|'not_contacted'|'awaiting_contact'|
-- 'dormant'|'visit_week'|'created_week').
create or replace function public.lead_ids_matching(p_org uuid, p_f jsonb default '{}'::jsonb)
returns table (id uuid) language plpgsql stable security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  o public.orgs; v_sla interval; v_nocontact interval; v_dormant interval; v_today timestamptz;
  v_q text := nullif(btrim(coalesce(p_f ->> 'q', '')), '');
  v_digits text; v_owner text := nullif(p_f ->> 'owner', ''); v_view text := nullif(p_f ->> 'view', '');
begin
  select * into o from public.orgs where orgs.id = p_org;
  if o.id is null then return; end if;
  v_sla := make_interval(hours => coalesce((o.settings ->> 'sla_hours')::int, 2));
  v_nocontact := make_interval(days => coalesce((o.settings ->> 'no_contact_days')::int, 7));
  v_dormant := make_interval(days => coalesce((o.settings ->> 'dormant_days')::int, 30));
  v_today := date_trunc('day', now() at time zone o.timezone) at time zone o.timezone;
  v_digits := regexp_replace(coalesce(v_q, ''), '[^0-9]', '', 'g');
  if char_length(v_digits) < 3 then v_digits := null; end if;

  return query
  select l.id from public.leads l join public.pipeline_stages s on s.id = l.stage_id
  where l.org_id = p_org and l.deleted_at is null
    and (v_q is null or l.name ilike '%' || v_q || '%' or (v_digits is not null and l.phone_e164 like '%' || v_digits || '%')
         or l.email ilike '%' || v_q || '%')
    and (p_f -> 'stage_ids' is null or jsonb_array_length(p_f -> 'stage_ids') = 0 or l.stage_id::text in (select jsonb_array_elements_text(p_f -> 'stage_ids')))
    and (p_f -> 'stage_kinds' is null or jsonb_array_length(p_f -> 'stage_kinds') = 0 or s.kind in (select jsonb_array_elements_text(p_f -> 'stage_kinds')))
    and (v_owner is null or (v_owner = 'me' and l.owner_id = auth.uid()) or (v_owner = 'unassigned' and l.owner_id is null)
         or (v_owner not in ('me','unassigned') and l.owner_id::text = v_owner))
    and (p_f -> 'owner_ids' is null or jsonb_array_length(p_f -> 'owner_ids') = 0 or l.owner_id::text in (select jsonb_array_elements_text(p_f -> 'owner_ids')))
    and (p_f -> 'source_ids' is null or jsonb_array_length(p_f -> 'source_ids') = 0 or l.source_id::text in (select jsonb_array_elements_text(p_f -> 'source_ids')))
    and (p_f -> 'hot' is null or jsonb_typeof(p_f -> 'hot') = 'null' or (p_f ->> 'hot')::boolean = (s.kind = 'open' and (l.is_hot or s.key = 'negotiation')))
    and (p_f -> 'location_ids' is null or jsonb_array_length(p_f -> 'location_ids') = 0
         or l.preferred_location_ids && array(select jsonb_array_elements_text(p_f -> 'location_ids'))::uuid[])
    and (p_f -> 'property_types' is null or jsonb_array_length(p_f -> 'property_types') = 0 or l.property_type in (select jsonb_array_elements_text(p_f -> 'property_types')))
    and (p_f ->> 'budget_min' is null or coalesce(l.budget_max, l.budget_min) >= (p_f ->> 'budget_min')::bigint)
    and (p_f ->> 'budget_max' is null or coalesce(l.budget_min, l.budget_max) <= (p_f ->> 'budget_max')::bigint)
    and (p_f ->> 'created_from' is null or l.created_at >= (p_f ->> 'created_from')::timestamptz)
    and (p_f ->> 'created_to' is null or l.created_at < (p_f ->> 'created_to')::timestamptz)
    and (p_f ->> 'last_contact_from' is null or l.last_contacted_at >= (p_f ->> 'last_contact_from')::timestamptz)
    and (p_f ->> 'last_contact_to' is null or l.last_contacted_at < (p_f ->> 'last_contact_to')::timestamptz)
    and (p_f -> 'consent' is null or jsonb_array_length(p_f -> 'consent') = 0 or l.consent_status in (select jsonb_array_elements_text(p_f -> 'consent')))
    and (p_f -> 'has_followup' is null or jsonb_typeof(p_f -> 'has_followup') = 'null'
         or (p_f ->> 'has_followup')::boolean = exists (select 1 from public.tasks t where t.lead_id = l.id and t.status = 'open'))
    and (p_f -> 'tags' is null or jsonb_array_length(p_f -> 'tags') = 0 or l.tags && array(select jsonb_array_elements_text(p_f -> 'tags')))
    and (v_view is null
      or (v_view = 'active' and s.kind = 'open')
      or (v_view = 'hot' and s.kind = 'open' and (l.is_hot or s.key = 'negotiation'))
      or (v_view = 'not_contacted' and s.kind = 'open' and not l.is_invalid and (
            (l.last_contacted_at is null and l.created_at < now() - v_sla)
         or (l.last_contacted_at is not null and l.last_contacted_at < now() - v_nocontact)))
      or (v_view = 'awaiting_contact' and s.kind = 'open' and not l.is_invalid and l.last_contacted_at is null and l.created_at >= now() - v_sla)
      or (v_view = 'dormant' and ((s.kind = 'open' and coalesce(l.last_contacted_at, l.created_at) < now() - v_dormant) or s.kind = 'dormant'))
      or (v_view = 'visit_week' and exists (select 1 from public.site_visits v where v.lead_id = l.id
            and v.status in ('scheduled','confirmed','rescheduled') and v.scheduled_at >= v_today and v.scheduled_at < v_today + interval '7 days'))
      or (v_view = 'created_week' and l.created_at >= now() - interval '7 days'));
end $$;

create or replace function public.count_leads(p_org uuid, p_f jsonb default '{}'::jsonb) returns bigint
language sql stable security invoker set search_path = '' as $$
  select count(*) from public.lead_ids_matching(p_org, p_f);
$$;

create or replace function public.search_leads(p_org uuid, p_f jsonb default '{}'::jsonb, p_sort text default 'created_at',
  p_desc boolean default true, p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with ids as (select id from public.lead_ids_matching(p_org, p_f)),
  rows as (
    select c.*, count(*) over () as total_count from public.lead_cards c join ids on ids.id = c.id
    order by
      case when not p_desc then case p_sort when 'name' then lower(c.name) end end asc nulls last,
      case when p_desc then case p_sort when 'name' then lower(c.name) end end desc nulls last,
      case when not p_desc then case p_sort when 'created_at' then c.created_at when 'last_contacted_at' then c.last_contacted_at
                                             when 'next_followup_at' then c.next_followup_at when 'updated_at' then c.updated_at end end asc nulls last,
      case when p_desc then case p_sort when 'created_at' then c.created_at when 'last_contacted_at' then c.last_contacted_at
                                         when 'next_followup_at' then c.next_followup_at when 'updated_at' then c.updated_at end end desc nulls last,
      case when not p_desc then case p_sort when 'budget' then c.budget_max when 'stage' then c.stage_position end end asc nulls last,
      case when p_desc then case p_sort when 'budget' then c.budget_max when 'stage' then c.stage_position end end desc nulls last,
      c.created_at desc, c.id
    limit least(greatest(p_limit, 0), 5000) offset greatest(p_offset, 0))
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'total_count') from rows r), '[]'::jsonb),
    'total', coalesce((select max(total_count) from rows), (select count(*) from ids)));
$$;

-- ---------------------------------------------------------------- Today
create or replace function public.today_feed(p_org uuid, p_scope text default 'me', p_agent uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  o public.orgs; v_uid uuid := auth.uid(); v_owner uuid; v_team boolean;
  v_today timestamptz; v_tomorrow_end timestamptz; v_f jsonb; v_res jsonb;
begin
  select * into o from public.orgs where id = p_org;
  if o.id is null or not public.is_member(p_org) then raise exception 'Not a member' using errcode = '42501'; end if;
  v_team := public.perm_scope(p_org, 'leads', 'view') = 'all';
  v_owner := case when p_scope = 'agent' and v_team then p_agent when p_scope = 'team' and v_team then null else v_uid end;
  v_f := case when v_owner is null then '{}'::jsonb else jsonb_build_object('owner', v_owner::text) end;
  v_today := date_trunc('day', now() at time zone o.timezone) at time zone o.timezone;
  v_tomorrow_end := v_today + interval '2 days';

  select jsonb_build_object(
    'generated_at', now(),
    'sla_hours', coalesce((o.settings ->> 'sla_hours')::int, 2),
    'not_contacted', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from (
        select c.* from public.lead_cards c join public.lead_ids_matching(p_org, v_f || '{"view":"not_contacted"}') m on m.id = c.id
        order by c.created_at limit 100) c), '[]'::jsonb),
    'not_contacted_count', public.count_leads(p_org, v_f || '{"view":"not_contacted"}'),
    'awaiting_contact', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from (
        select c.* from public.lead_cards c join public.lead_ids_matching(p_org, v_f || '{"view":"awaiting_contact"}') m on m.id = c.id
        order by c.created_at limit 100) c), '[]'::jsonb),
    'followups', coalesce((select jsonb_agg(x order by (x ->> 'due_at')) from (
        select to_jsonb(c) || jsonb_build_object('task_id', t.id, 'due_at', t.due_at, 'task_type', t.type, 'task_title', t.title,
                                                 'overdue', t.due_at <= now()) as x
        from public.tasks t join public.lead_cards c on c.id = t.lead_id
        where t.org_id = p_org and t.status = 'open' and t.due_at < v_today + interval '1 day' and c.deleted_at is null
          and (v_owner is null or t.assignee_id = v_owner)
        order by t.due_at limit 100) q), '[]'::jsonb),
    'visits', coalesce((select jsonb_agg(x order by (x ->> 'scheduled_at')) from (
        select to_jsonb(c) || jsonb_build_object('visit_id', v.id, 'scheduled_at', v.scheduled_at, 'property_text', v.property_text,
               'visit_status', v.status, 'visit_location', (select name from public.locations where id = v.location_id)) as x
        from public.site_visits v join public.lead_cards c on c.id = v.lead_id
        where v.org_id = p_org and v.status in ('scheduled','confirmed','rescheduled')
          and v.scheduled_at >= v_today and v.scheduled_at < v_tomorrow_end and c.deleted_at is null
          and (v_owner is null or v.agent_id = v_owner or (v.agent_id is null and c.owner_id = v_owner))
        order by v.scheduled_at limit 50) q), '[]'::jsonb),
    'dormant', coalesce((select jsonb_agg(to_jsonb(c) order by coalesce(c.last_contacted_at, c.created_at)) from (
        select c.* from public.lead_cards c join public.lead_ids_matching(p_org, v_f || '{"view":"dormant"}') m on m.id = c.id
        order by coalesce(c.last_contacted_at, c.created_at) limit 5) c), '[]'::jsonb),
    'dormant_count', public.count_leads(p_org, v_f || '{"view":"dormant"}'),
    'rivals', coalesce((select jsonb_agg(x order by (x ->> 'updated_at') desc) from (
        select jsonb_build_object('id', r.id, 'agency', a.name, 'property_type', r.property_type, 'bhk', r.bhk, 'area_sqft', r.area_sqft,
               'location', loc.name, 'location_id', r.location_id, 'price', r.price, 'currency', r.currency, 'observed_at', r.observed_at,
               'source_type', r.source_type, 'updated_at', r.updated_at, 'created_at', r.created_at,
               'matching_leads', (select count(*) from public.lead_cards c join public.lead_ids_matching(p_org, v_f || '{"view":"active"}') m on m.id = c.id
                                  where r.location_id = any (c.preferred_location_ids))) as x
        from public.rival_listings r join public.agencies a on a.id = r.agency_id join public.locations loc on loc.id = r.location_id
        where r.org_id = p_org and r.deleted_at is null and r.status = 'active'
          and greatest(r.created_at, r.updated_at) >= now() - interval '7 days'
          and r.location_id in (select unnest(c.preferred_location_ids) from public.lead_cards c
                                join public.lead_ids_matching(p_org, v_f || '{"view":"active"}') m on m.id = c.id)
        order by r.updated_at desc limit 20) q), '[]'::jsonb)
  ) into v_res;
  return v_res;
end $$;

-- ---------------------------------------------------------------- Overview dashboard
create or replace function public.dashboard(p_org uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare o public.orgs; v_today timestamptz; v_active bigint; v_contacted_today bigint; v_sla interval;
begin
  select * into o from public.orgs where id = p_org;
  if o.id is null or not public.is_member(p_org) then raise exception 'Not a member' using errcode = '42501'; end if;
  v_today := date_trunc('day', now() at time zone o.timezone) at time zone o.timezone;
  v_sla := make_interval(hours => coalesce((o.settings ->> 'sla_hours')::int, 2));
  v_active := public.count_leads(p_org, '{"view":"active"}');
  select count(*) into v_contacted_today from public.leads l join public.lead_ids_matching(p_org, '{"view":"active"}') m on m.id = l.id
   where l.last_contacted_at >= v_today;
  return jsonb_build_object(
    'kpis', jsonb_build_object(
      'total', public.count_leads(p_org, '{}'),
      'active', v_active,
      'hot', public.count_leads(p_org, '{"view":"hot"}'),
      'new_week', public.count_leads(p_org, '{"view":"created_week"}'),
      'not_contacted', public.count_leads(p_org, '{"view":"not_contacted"}'),
      'contacted_today', v_contacted_today,
      'contacted_today_pct', case when v_active = 0 then null else round(100.0 * v_contacted_today / v_active, 1) end),
    'pipeline', coalesce((select jsonb_agg(jsonb_build_object('stage_id', s.id, 'key', s.key, 'label', s.label, 'kind', s.kind, 'color', s.color,
               'count', public.count_leads(p_org, jsonb_build_object('stage_ids', jsonb_build_array(s.id))),
               'budget', (select coalesce(sum(coalesce(l.budget_max, l.budget_min)), 0) from public.leads l
                          join public.lead_ids_matching(p_org, jsonb_build_object('stage_ids', jsonb_build_array(s.id))) m on m.id = l.id))
               order by s.position) from public.pipeline_stages s where s.org_id = p_org), '[]'::jsonb),
    'gap_by_agent', coalesce((select jsonb_agg(g order by g ->> 'name') from (
        select jsonb_build_object('user_id', m.user_id, 'name', coalesce(nullif(p.name, ''), p.email),
          'open', (select count(*) from public.leads l join public.pipeline_stages s on s.id = l.stage_id
                   where l.org_id = p_org and l.owner_id = m.user_id and l.deleted_at is null and s.kind = 'open'),
          'gap', public.count_leads(p_org, jsonb_build_object('view', 'not_contacted', 'owner', m.user_id::text))) as g
        from public.memberships m join public.profiles p on p.id = m.user_id
        where m.org_id = p_org and m.status = 'active' and public.perm_scope(p_org, 'leads', 'view') = 'all') q), '[]'::jsonb),
    'recent_rivals', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', r.id, 'agency', a.name, 'property_type', r.property_type, 'bhk', r.bhk, 'location', loc.name,
               'price', r.price, 'currency', r.currency, 'observed_at', r.observed_at, 'source_type', r.source_type) as x
        from public.rival_listings r join public.agencies a on a.id = r.agency_id join public.locations loc on loc.id = r.location_id
        where r.org_id = p_org and r.deleted_at is null order by r.created_at desc limit 5) q), '[]'::jsonb),
    'upcoming_visits', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', v.id, 'lead_id', v.lead_id, 'lead_name', l.name, 'scheduled_at', v.scheduled_at,
               'property_text', v.property_text, 'status', v.status, 'agent_name', coalesce(nullif(p.name, ''), p.email)) as x
        from public.site_visits v join public.leads l on l.id = v.lead_id left join public.profiles p on p.id = v.agent_id
        where v.org_id = p_org and l.deleted_at is null and v.status in ('scheduled','confirmed','rescheduled')
          and v.scheduled_at >= v_today order by v.scheduled_at limit 8) q), '[]'::jsonb),
    'digest', (select jsonb_build_object('for_date', d.for_date, 'payload', d.payload, 'created_at', d.created_at)
               from public.digests d where d.org_id = p_org order by d.for_date desc limit 1));
end $$;

-- ---------------------------------------------------------------- Reports (formulas documented in docs/REPORTS.md)
-- All report functions are SECURITY INVOKER: RLS limits agents to their own leads automatically.
create or replace function public.report_cohort(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null)
returns setof public.leads language sql stable security invoker set search_path = '' as $$
  select l.* from public.leads l
  where l.org_id = p_org and l.deleted_at is null and l.duplicate_of is null
    and l.created_at >= p_from and l.created_at < p_to and (p_owner is null or l.owner_id = p_owner);
$$;

create or replace function public.report_funnel(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with c as (select id from public.report_cohort(p_org, p_from, p_to, p_owner)),
  n as (select count(*)::numeric as total from c)
  select jsonb_build_object('cohort', (select total from n), 'stages', coalesce(jsonb_agg(jsonb_build_object(
      'stage_id', s.id, 'key', s.key, 'label', s.label, 'kind', s.kind,
      'reached', (select count(distinct h.lead_id) from public.stage_history h join c on c.id = h.lead_id where h.to_stage_id = s.id),
      'pct', case when (select total from n) = 0 then null
                  else round(100 * (select count(distinct h.lead_id) from public.stage_history h join c on c.id = h.lead_id where h.to_stage_id = s.id) / (select total from n), 1) end)
    order by s.position), '[]'::jsonb))
  from public.pipeline_stages s where s.org_id = p_org;
$$;

create or replace function public.report_visit_to_close(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with c as (select * from public.report_cohort(p_org, p_from, p_to, p_owner)),
  v as (select c.* from c where exists (select 1 from public.site_visits sv where sv.lead_id = c.id and sv.status = 'visited')),
  w as (select v.* from v join public.pipeline_stages s on s.id = v.stage_id where s.kind = 'won' and v.won_at >= p_from::date and v.won_at < p_to::date + 1)
  select jsonb_build_object('visited', (select count(*) from v), 'won', (select count(*) from w),
    'rate', case when (select count(*) from v) = 0 then null else round(100.0 * (select count(*) from w) / (select count(*) from v), 1) end);
$$;

create or replace function public.report_leak(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with ended as (
    select l.id, l.lost_reason_id, s.kind as end_kind,
      (select h.changed_at from public.stage_history h where h.lead_id = l.id and h.to_stage_id = l.stage_id order by h.changed_at desc limit 1) as ended_at,
      (select h2.to_stage_id from public.stage_history h2 join public.pipeline_stages s2 on s2.id = h2.to_stage_id
        where h2.lead_id = l.id and s2.kind = 'open' order by h2.changed_at desc, h2.id desc limit 1) as last_open_stage
    from public.leads l join public.pipeline_stages s on s.id = l.stage_id
    where l.org_id = p_org and l.deleted_at is null and s.kind in ('lost','dormant') and (p_owner is null or l.owner_id = p_owner)),
  e as (select * from ended where ended_at >= p_from and ended_at < p_to)
  select jsonb_build_object(
    'total', (select count(*) from e),
    'lost', (select count(*) from e where end_kind = 'lost'),
    'dormant', (select count(*) from e where end_kind = 'dormant'),
    'by_stage', coalesce((select jsonb_agg(jsonb_build_object('stage_id', s.id, 'label', s.label, 'key', s.key,
                  'count', (select count(*) from e where e.last_open_stage = s.id)) order by s.position)
                from public.pipeline_stages s where s.org_id = p_org and s.kind = 'open'), '[]'::jsonb),
    'reasons', coalesce((select jsonb_agg(jsonb_build_object('reason_id', r.id, 'label', r.label, 'count', x.n) order by x.n desc)
                from (select lost_reason_id, count(*) as n from e where end_kind = 'lost' and lost_reason_id is not null group by lost_reason_id) x
                join public.reasons r on r.id = x.lost_reason_id), '[]'::jsonb));
$$;

create or replace function public.report_sources(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with c as (select c.*, s.kind from public.report_cohort(p_org, p_from, p_to, p_owner) c join public.pipeline_stages s on s.id = c.stage_id)
  select coalesce(jsonb_agg(x order by (x ->> 'leads')::int desc, x ->> 'source'), '[]'::jsonb) from (
    select jsonb_build_object(
      'source_id', c.source_id, 'source', coalesce(src.name, 'Unknown'),
      'leads', count(*),
      'contacted', count(*) filter (where c.first_response_at is not null),
      'contacted_pct', round(100.0 * count(*) filter (where c.first_response_at is not null) / count(*), 1),
      'visits', (select count(*) from public.site_visits sv where sv.status = 'visited' and sv.lead_id = any (array_agg(c.id))),
      'won', count(*) filter (where c.kind = 'won'),
      'win_rate', round(100.0 * count(*) filter (where c.kind = 'won') / count(*), 1)) as x
    from c left join public.lead_sources src on src.id = c.source_id
    group by c.source_id, src.name) q;
$$;

create or replace function public.report_leaderboard(p_org uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_sla interval;
begin
  if not public.has_permission(p_org, 'reports', 'team') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select make_interval(hours => coalesce((settings ->> 'sla_hours')::int, 2)) into v_sla from public.orgs where id = p_org;
  return coalesce((select jsonb_agg(x order by (x ->> 'won')::int desc, (x ->> 'contacts')::int desc) from (
    select jsonb_build_object('user_id', m.user_id, 'name', coalesce(nullif(p.name, ''), p.email), 'role', m.role,
      'leads', (select count(*) from public.report_cohort(p_org, p_from, p_to, m.user_id)),
      'contacts', (select count(*) from public.contact_events e where e.org_id = p_org and e.user_id = m.user_id and e.channel <> 'note'
                   and e.occurred_at >= p_from and e.occurred_at < p_to),
      'within_sla_pct', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where c.first_response_at - c.created_at <= v_sla) / count(*), 1) end
                         from public.report_cohort(p_org, p_from, p_to, m.user_id) c),
      'visits', (select count(*) from public.site_visits sv where sv.org_id = p_org and sv.agent_id = m.user_id and sv.status = 'visited'
                 and sv.scheduled_at >= p_from and sv.scheduled_at < p_to),
      'won', (select count(*) from public.leads l join public.pipeline_stages s on s.id = l.stage_id where l.org_id = p_org and l.owner_id = m.user_id
              and l.deleted_at is null and s.kind = 'won' and l.won_at >= p_from::date and l.won_at < p_to::date + 1),
      'median_first_response_min', (select round((percentile_cont(0.5) within group (order by extract(epoch from c.first_response_at - c.created_at) / 60))::numeric, 1)
                                    from public.report_cohort(p_org, p_from, p_to, m.user_id) c where c.first_response_at is not null)) as x
    from public.memberships m join public.profiles p on p.id = m.user_id
    where m.org_id = p_org and m.status = 'active') q), '[]'::jsonb);
end $$;

create or replace function public.report_contact_gap(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare o public.orgs; v_sla interval;
begin
  select * into o from public.orgs where id = p_org;
  v_sla := make_interval(hours => coalesce((o.settings ->> 'sla_hours')::int, 2));
  return jsonb_build_object(
    'overall', (select jsonb_build_object('open', count(*), 'gap', count(*) filter (where l.last_contacted_at is null and l.created_at < now() - v_sla and not l.is_invalid))
                from public.leads l join public.pipeline_stages s on s.id = l.stage_id
                where l.org_id = p_org and l.deleted_at is null and s.kind = 'open' and (p_owner is null or l.owner_id = p_owner)),
    'by_agent', coalesce((select jsonb_agg(x order by x ->> 'name') from (
        select jsonb_build_object('user_id', l.owner_id, 'name', coalesce(nullif(p.name, ''), p.email, 'Unassigned'),
          'open', count(*), 'gap', count(*) filter (where l.last_contacted_at is null and l.created_at < now() - v_sla and not l.is_invalid)) as x
        from public.leads l join public.pipeline_stages s on s.id = l.stage_id left join public.profiles p on p.id = l.owner_id
        where l.org_id = p_org and l.deleted_at is null and s.kind = 'open' and (p_owner is null or l.owner_id = p_owner)
        group by l.owner_id, p.name, p.email) q), '[]'::jsonb),
    'trend', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'eligible', d.eligible, 'gap', d.gap,
                  'pct', case when d.eligible = 0 then null else round(100.0 * d.gap / d.eligible, 1) end) order by d.day)
      from (select gs::date as day,
              (select count(*) from public.report_cohort(p_org, p_from, p_to, p_owner) c
                where c.created_at <= (gs + interval '1 day') - v_sla) as eligible,
              (select count(*) from public.report_cohort(p_org, p_from, p_to, p_owner) c
                where c.created_at <= (gs + interval '1 day') - v_sla
                  and (c.first_response_at is null or c.first_response_at > gs + interval '1 day')) as gap
            from generate_series(date_trunc('day', p_from at time zone o.timezone) at time zone o.timezone,
                                 least(p_to, now()) - interval '1 second', interval '1 day') gs) d), '[]'::jsonb));
end $$;

create or replace function public.report_response_time(p_org uuid, p_from timestamptz, p_to timestamptz, p_owner uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with c as (select * from public.report_cohort(p_org, p_from, p_to, p_owner)),
  r as (select extract(epoch from first_response_at - created_at) / 60 as mins from c where first_response_at is not null)
  select jsonb_build_object(
    'cohort', (select count(*) from c),
    'responded', (select count(*) from r),
    'no_response', (select count(*) from c where first_response_at is null),
    'median_min', (select round((percentile_cont(0.5) within group (order by mins))::numeric, 1) from r),
    'p90_min', (select round((percentile_cont(0.9) within group (order by mins))::numeric, 1) from r),
    'buckets', jsonb_build_array(
      jsonb_build_object('label', '< 15 min', 'count', (select count(*) from r where mins < 15)),
      jsonb_build_object('label', '15–60 min', 'count', (select count(*) from r where mins >= 15 and mins < 60)),
      jsonb_build_object('label', '1–2 h', 'count', (select count(*) from r where mins >= 60 and mins < 120)),
      jsonb_build_object('label', '2–24 h', 'count', (select count(*) from r where mins >= 120 and mins < 1440)),
      jsonb_build_object('label', '> 24 h', 'count', (select count(*) from r where mins >= 1440))));
$$;

-- ---------------------------------------------------------------- Global search
create or replace function public.global_search(p_org uuid, p_q text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_q text := btrim(coalesce(p_q, '')); v_digits text := regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g');
begin
  if char_length(v_q) < 2 then return jsonb_build_object('leads', '[]'::jsonb, 'agencies', '[]'::jsonb, 'locations', '[]'::jsonb, 'rivals', '[]'::jsonb); end if;
  return jsonb_build_object(
    'leads', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone_e164,
                'stage_label', c.stage_label, 'stage_key', c.stage_key, 'owner_name', c.owner_name) as x
       from public.lead_cards c where c.org_id = p_org and c.deleted_at is null
        and (c.name ilike '%' || v_q || '%' or (char_length(v_digits) >= 3 and c.phone_e164 like '%' || v_digits || '%'))
       order by (c.name ilike v_q || '%') desc, c.updated_at desc limit 8) q), '[]'::jsonb),
    'agencies', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', a.id, 'name', a.name, 'city', a.city) as x
       from public.agencies a where a.org_id = p_org and a.deleted_at is null and a.name ilike '%' || v_q || '%' order by a.name limit 5) q), '[]'::jsonb),
    'locations', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', l.id, 'name', l.name, 'city', l.city) as x
       from public.locations l where l.org_id = p_org and l.deleted_at is null and l.name ilike '%' || v_q || '%' order by l.name limit 5) q), '[]'::jsonb),
    'rivals', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', r.id, 'agency', a.name, 'location', loc.name,
                'property_type', r.property_type, 'bhk', r.bhk, 'price', r.price, 'currency', r.currency, 'observed_at', r.observed_at) as x
       from public.rival_listings r join public.agencies a on a.id = r.agency_id join public.locations loc on loc.id = r.location_id
       where r.org_id = p_org and r.deleted_at is null and (a.name ilike '%' || v_q || '%' or loc.name ilike '%' || v_q || '%')
       order by r.observed_at desc limit 5) q), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- Price bands
-- Current window: last p_days (default 60). Entries older than 30 days are stale and excluded unless p_include_stale.
-- Previous window (for trend): the p_days before that. Bands are only meaningful with n >= 3 (UI enforces the message).
create or replace function public.price_bands(p_org uuid, p_include_stale boolean default false, p_days int default 60) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with o as (select (now() at time zone timezone)::date as today from public.orgs where id = p_org),
  cur as (select r.* from public.rival_listings r, o where r.org_id = p_org and r.deleted_at is null and r.status = 'active'
            and r.observed_at > o.today - p_days and (p_include_stale or r.observed_at >= o.today - 30)),
  prev as (select r.* from public.rival_listings r, o where r.org_id = p_org and r.deleted_at is null
            and r.observed_at > o.today - 2 * p_days and r.observed_at <= o.today - p_days),
  c as (select property_type, location_id, count(*) as n,
               percentile_cont(0.5) within group (order by price) as median,
               percentile_cont(0.25) within group (order by price) as p25,
               percentile_cont(0.75) within group (order by price) as p75,
               min(price) as low, max(price) as high, max(currency) as currency
          from cur group by property_type, location_id),
  p as (select property_type, location_id, count(*) as n, percentile_cont(0.5) within group (order by price) as median
          from prev group by property_type, location_id)
  select coalesce(jsonb_agg(jsonb_build_object('property_type', c.property_type, 'location_id', c.location_id, 'location', loc.name,
      'n', c.n, 'median', round(c.median), 'p25', round(c.p25), 'p75', round(c.p75), 'low', c.low, 'high', c.high, 'currency', c.currency,
      'prev_n', coalesce(p.n, 0), 'prev_median', round(p.median),
      'trend', case when c.n >= 3 and coalesce(p.n, 0) >= 3 then sign(c.median - p.median) else null end)
      order by loc.name, c.property_type), '[]'::jsonb)
  from c join public.locations loc on loc.id = c.location_id
  left join p on p.property_type = c.property_type and p.location_id = c.location_id;
$$;

-- ---------------------------------------------------------------- Imports
-- p_rows: [{row_number, action:'create'|'merge'|'skip', merge_target, name, phone_e164, email, source_id, stage_id, owner_id,
--           budget_min, budget_max, location_ids, notes, property_type, bhk, created_at, raw}]
create or replace function public.commit_import(p_import_id uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare imp public.imports; r jsonb; v_created int := 0; v_merged int := 0; v_skipped int := 0; v_failed int := 0;
        v_default_stage uuid; v_err text; v_uid uuid := auth.uid();
begin
  select * into imp from public.imports where id = p_import_id for update;
  if imp.id is null or not public.has_permission(imp.org_id, 'import', 'create') or not public.org_writable(imp.org_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if imp.status in ('done','undone') then raise exception 'Import already finished' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Send at most 1000 rows per chunk' using errcode = '22023'; end if;
  update public.imports set status = 'committing' where id = imp.id;
  select id into v_default_stage from public.pipeline_stages where org_id = imp.org_id and key = 'new';

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if r ->> 'action' = 'skip' then
        v_skipped := v_skipped + 1;
      elsif r ->> 'action' = 'merge' then
        update public.leads l set
          email = coalesce(l.email, nullif(r ->> 'email', '')),
          source_id = coalesce(l.source_id, nullif(r ->> 'source_id', '')::uuid),
          budget_min = coalesce(l.budget_min, nullif(r ->> 'budget_min', '')::bigint),
          budget_max = coalesce(l.budget_max, nullif(r ->> 'budget_max', '')::bigint),
          property_type = coalesce(l.property_type, nullif(r ->> 'property_type', '')),
          bhk = coalesce(l.bhk, nullif(r ->> 'bhk', '')),
          preferred_location_ids = array(select distinct unnest(l.preferred_location_ids || coalesce(array(select jsonb_array_elements_text(r -> 'location_ids'))::uuid[], '{}'))),
          notes = nullif(concat_ws(E'\n\n', l.notes, nullif(r ->> 'notes', '')), '')
        where l.id = (r ->> 'merge_target')::uuid and l.org_id = imp.org_id and l.deleted_at is null;
        if not found then raise exception 'Merge target not found'; end if;
        v_merged := v_merged + 1;
      else
        insert into public.leads (org_id, name, phone_e164, email, source_id, stage_id, owner_id, budget_min, budget_max,
                                  preferred_location_ids, notes, property_type, bhk, created_at, import_id, created_by, currency,
                                  lost_reason_id, duplicate_of)
        select imp.org_id, btrim(r ->> 'name'), r ->> 'phone_e164', nullif(r ->> 'email', ''), nullif(r ->> 'source_id', '')::uuid,
               coalesce(nullif(r ->> 'stage_id', '')::uuid, v_default_stage), nullif(r ->> 'owner_id', '')::uuid,
               nullif(r ->> 'budget_min', '')::bigint, nullif(r ->> 'budget_max', '')::bigint,
               coalesce(array(select jsonb_array_elements_text(r -> 'location_ids'))::uuid[], '{}'),
               nullif(r ->> 'notes', ''), nullif(r ->> 'property_type', ''), nullif(r ->> 'bhk', ''),
               coalesce(nullif(r ->> 'created_at', '')::timestamptz, now()), imp.id, v_uid, o.currency,
               case when (select kind from public.pipeline_stages where id = nullif(r ->> 'stage_id', '')::uuid) = 'lost'
                    then (select id from public.reasons where org_id = imp.org_id and kind = 'lost' and label = 'Other' limit 1) end,
               nullif(r ->> 'duplicate_of', '')::uuid
        from public.orgs o where o.id = imp.org_id;
        v_created := v_created + 1;
      end if;
    exception when others then
      get stacked diagnostics v_err = message_text;
      v_failed := v_failed + 1;
      insert into public.import_rows (org_id, import_id, row_number, raw, error)
      values (imp.org_id, imp.id, coalesce((r ->> 'row_number')::int, 0), coalesce(r -> 'raw', r), v_err);
    end;
  end loop;

  update public.imports set stats = jsonb_build_object(
      'created', coalesce((stats ->> 'created')::int, 0) + v_created,
      'merged', coalesce((stats ->> 'merged')::int, 0) + v_merged,
      'skipped', coalesce((stats ->> 'skipped')::int, 0) + v_skipped,
      'failed', coalesce((stats ->> 'failed')::int, 0) + v_failed) || (stats - 'created' - 'merged' - 'skipped' - 'failed')
   where id = imp.id;
  return jsonb_build_object('created', v_created, 'merged', v_merged, 'skipped', v_skipped, 'failed', v_failed);
end $$;

create or replace function public.finish_import(p_import_id uuid, p_extra jsonb default '{}'::jsonb) returns public.imports
language plpgsql security definer set search_path = '' as $$
declare imp public.imports;
begin
  select * into imp from public.imports where id = p_import_id for update;
  if imp.id is null or not public.has_permission(imp.org_id, 'import', 'create') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.imports set status = 'done', completed_at = now(), stats = stats || coalesce(p_extra, '{}'::jsonb) where id = imp.id returning * into imp;
  insert into public.notifications (org_id, user_id, kind, title, body, link)
  values (imp.org_id, imp.created_by, 'import_finished', 'Import finished',
          format('%s created, %s merged, %s skipped, %s failed', imp.stats ->> 'created', imp.stats ->> 'merged', imp.stats ->> 'skipped', imp.stats ->> 'failed'),
          case when imp.kind = 'leads' then '/app/leads?import=' || imp.id else '/app/competitors' end);
  perform private.audit(imp.org_id, 'import.commit', imp.kind, imp.id::text, imp.stats);
  return imp;
end $$;

create or replace function public.undo_import(p_import_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare imp public.imports; v_n int;
begin
  select * into imp from public.imports where id = p_import_id for update;
  if imp.id is null or not public.has_permission(imp.org_id, 'import', 'create') or not public.org_writable(imp.org_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if imp.undone_at is not null then raise exception 'Already undone' using errcode = '22023'; end if;
  if imp.created_at < now() - interval '24 hours' then raise exception 'Undo is only available for 24 hours' using errcode = '22023'; end if;
  if imp.kind = 'leads' then
    update public.leads set deleted_at = now() where import_id = imp.id and deleted_at is null;
  else
    update public.rival_listings set deleted_at = now(), removed_reason = 'import undone' where import_id = imp.id and deleted_at is null;
  end if;
  get diagnostics v_n = row_count;
  update public.imports set undone_at = now(), status = 'undone' where id = imp.id;
  perform private.audit(imp.org_id, 'import.undo', imp.kind, imp.id::text, jsonb_build_object('rows', v_n));
  return v_n;
end $$;

-- p_rows: [{row_number, agency_name, property_type, bhk, area_sqft, location_name, price, observed_at, source_type, source_note, raw}]
create or replace function public.commit_rival_import(p_import_id uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare imp public.imports; r jsonb; v_agency uuid; v_loc uuid; v_ok int := 0; v_failed int := 0; v_err text; o public.orgs;
begin
  select * into imp from public.imports where id = p_import_id for update;
  if imp.id is null or imp.kind <> 'rivals' or not public.has_permission(imp.org_id, 'rivals', 'create') or not public.org_writable(imp.org_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Send at most 1000 rows per chunk' using errcode = '22023'; end if;
  select * into o from public.orgs where id = imp.org_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      select id into v_agency from public.agencies where org_id = imp.org_id and lower(name) = lower(btrim(r ->> 'agency_name')) and deleted_at is null;
      if v_agency is null then
        insert into public.agencies (org_id, name, city, created_by) values (imp.org_id, btrim(r ->> 'agency_name'), o.city, auth.uid()) returning id into v_agency;
      end if;
      select id into v_loc from public.locations where org_id = imp.org_id and lower(name) = lower(btrim(r ->> 'location_name')) and deleted_at is null;
      if v_loc is null then
        insert into public.locations (org_id, name, city) values (imp.org_id, btrim(r ->> 'location_name'), o.city) returning id into v_loc;
      end if;
      insert into public.rival_listings (org_id, agency_id, property_type, bhk, area_sqft, location_id, price, currency, observed_at,
                                         source_type, source_note, import_id, created_by)
      values (imp.org_id, v_agency, r ->> 'property_type', nullif(r ->> 'bhk', ''), nullif(r ->> 'area_sqft', '')::int, v_loc,
              (r ->> 'price')::bigint, o.currency, (r ->> 'observed_at')::date, r ->> 'source_type', nullif(r ->> 'source_note', ''), imp.id, auth.uid());
      v_ok := v_ok + 1;
    exception when others then
      get stacked diagnostics v_err = message_text;
      v_failed := v_failed + 1;
      insert into public.import_rows (org_id, import_id, row_number, raw, error)
      values (imp.org_id, imp.id, coalesce((r ->> 'row_number')::int, 0), coalesce(r -> 'raw', r), v_err);
    end;
  end loop;
  update public.imports set stats = jsonb_build_object('created', coalesce((stats ->> 'created')::int, 0) + v_ok,
                                                       'failed', coalesce((stats ->> 'failed')::int, 0) + v_failed) where id = imp.id;
  return jsonb_build_object('created', v_ok, 'failed', v_failed);
end $$;

-- ---------------------------------------------------------------- Public lead form (anon)
create or replace function public.public_form_info(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('org_name', o.name, 'city', o.city, 'logo_data_url', o.logo_data_url,
    'consent_text', ct.body, 'consent_version', ct.version)
  from public.orgs o
  left join lateral (select body, version from public.consent_texts c where c.org_id = o.id and c.language = 'en' order by version desc limit 1) ct on true
  where o.form_token = p_token and o.status = 'active' and (o.valid_until is null or o.valid_until >= current_date);
$$;

create or replace function public.submit_public_form(p_token text, p_name text, p_phone_e164 text, p_email text, p_interest text,
  p_message text, p_consent boolean, p_consent_version int, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orgs; v_lead uuid; v_source uuid; v_stage uuid; v_owner uuid; v_existing boolean := false; v_ver int; r record;
begin
  select * into o from public.orgs where form_token = p_token and status = 'active' and (valid_until is null or valid_until >= current_date);
  if o.id is null then raise exception 'Form not found' using errcode = 'P0002'; end if;
  if not public.check_rate_limit('form:' || o.id || ':' || coalesce(p_client, '-'), 5, 3600)
     or not public.check_rate_limit('form-org:' || o.id, 300, 3600) then
    raise exception 'Too many submissions, please try again later' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then raise exception 'Please enter your name' using errcode = '22023'; end if;
  if coalesce(p_phone_e164, '') !~ '^\+[1-9][0-9]{6,14}$' then raise exception 'Please enter a valid phone number' using errcode = '22023'; end if;
  if nullif(p_email, '') is not null and p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email' using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then raise exception 'Consent is required' using errcode = '22023'; end if;
  select max(version) into v_ver from public.consent_texts where org_id = o.id and language = 'en';

  select id into v_lead from public.leads where org_id = o.id and phone_e164 = p_phone_e164 and deleted_at is null and duplicate_of is null limit 1;
  if v_lead is not null then
    v_existing := true;
  else
    select id into v_source from public.lead_sources where org_id = o.id and lower(name) = 'website form' limit 1;
    select id into v_stage from public.pipeline_stages where org_id = o.id and key = 'new';
    select user_id into v_owner from public.memberships where org_id = o.id and role = 'owner' and status = 'active' order by created_at limit 1;
    insert into public.leads (org_id, name, phone_e164, email, source_id, stage_id, owner_id, notes, currency)
    values (o.id, btrim(p_name), p_phone_e164, nullif(btrim(p_email), ''), v_source, v_stage, v_owner,
            nullif(concat_ws(E'\n', nullif('Interest: ' || nullif(btrim(p_interest), ''), 'Interest: '), nullif(btrim(left(p_message, 1000)), '')), ''), o.currency)
    returning id into v_lead;
  end if;
  insert into public.consents (org_id, lead_id, channel, text_version, evidence)
  values (o.id, v_lead, 'web_form', coalesce(p_consent_version, v_ver), 'Public form submission');
  insert into public.contact_events (org_id, lead_id, user_id, channel, direction, outcome, note, source)
  values (o.id, v_lead, null, 'note', 'inbound', 'form_submitted',
          left(concat_ws(' · ', nullif(btrim(p_interest), ''), nullif(btrim(p_message), '')), 1000), 'form');
  for r in select user_id from public.memberships where org_id = o.id and status = 'active' and role in ('owner','manager') loop
    insert into public.notifications (org_id, user_id, kind, title, body, link)
    values (o.id, r.user_id, 'form_submitted', 'Lead form submitted: ' || btrim(p_name),
            case when v_existing then 'Existing lead submitted the form again' else null end, '/app/leads/' || v_lead);
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- Demo + takedown requests (anon, marketing site)
create or replace function public.submit_demo_request(p jsonb, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.check_rate_limit('demo:' || coalesce(p_client, '-'), 5, 3600) or not public.check_rate_limit('demo-all', 200, 3600) then
    raise exception 'Too many requests, please try again later' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if char_length(btrim(coalesce(p ->> 'name', ''))) not between 2 and 80 or char_length(btrim(coalesce(p ->> 'brokerage', ''))) not between 2 and 120
     or char_length(btrim(coalesce(p ->> 'city', ''))) not between 2 and 80 or coalesce(p ->> 'phone', '') !~ '^\+[1-9][0-9]{6,14}$'
     or not coalesce((p ->> 'consent')::boolean, false) or char_length(coalesce(p ->> 'message', '')) > 2000 then
    raise exception 'Please check the form fields' using errcode = '22023';
  end if;
  insert into public.demo_requests (name, brokerage, city, team_size, phone, best_time, message, consent)
  values (btrim(p ->> 'name'), btrim(p ->> 'brokerage'), btrim(p ->> 'city'), coalesce(p ->> 'team_size', ''), p ->> 'phone',
          nullif(p ->> 'best_time', ''), nullif(btrim(p ->> 'message'), ''), true);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.submit_takedown(p jsonb, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.check_rate_limit('takedown:' || coalesce(p_client, '-'), 5, 3600) then
    raise exception 'Too many requests, please try again later' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if char_length(btrim(coalesce(p ->> 'name', ''))) < 2 or char_length(btrim(coalesce(p ->> 'contact', ''))) < 5
     or char_length(btrim(coalesce(p ->> 'details', ''))) not between 10 and 3000 then
    raise exception 'Please check the form fields' using errcode = '22023';
  end if;
  insert into public.takedown_requests (name, contact, agency, details)
  values (btrim(p ->> 'name'), btrim(p ->> 'contact'), nullif(btrim(p ->> 'agency'), ''), btrim(p ->> 'details'));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- Quote sharing
create or replace function public.share_quote(p_quote uuid, p_revoke boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.quotes;
begin
  select * into q from public.quotes where id = p_quote;
  if q.id is null or not public.is_member(q.org_id) or not (q.lead_id is null or public.can_access_lead(q.lead_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_revoke then
    update public.quotes set share_revoked_at = now() where id = q.id returning * into q;
  else
    update public.quotes set share_token = encode(extensions.gen_random_bytes(18), 'hex'), share_expires_at = now() + interval '7 days',
                             share_revoked_at = null where id = q.id returning * into q;
  end if;
  return jsonb_build_object('share_token', q.share_token, 'share_expires_at', q.share_expires_at, 'share_revoked_at', q.share_revoked_at);
end $$;

create or replace function public.get_shared_quote(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('quote', jsonb_build_object('id', q.id, 'property_type', q.property_type, 'bhk', q.bhk, 'evidence', q.evidence,
           'low', q.low, 'median', q.median, 'high', q.high, 'quoted', q.quoted, 'currency', q.currency, 'notes', q.notes,
           'created_at', q.created_at, 'expires_at', q.share_expires_at,
           'locations', (select jsonb_agg(name) from public.locations where id = any (q.location_ids))),
         'lead_name', case when q.show_lead_name then (select name from public.leads where id = q.lead_id) end,
         'org', jsonb_build_object('name', o.name, 'city', o.city, 'logo_data_url', o.logo_data_url),
         'agent', (select coalesce(nullif(name, ''), email) from public.profiles where id = q.created_by))
  from public.quotes q join public.orgs o on o.id = q.org_id
  where q.share_token = p_token and q.share_revoked_at is null and q.share_expires_at > now() and o.status <> 'suspended';
$$;

-- ---------------------------------------------------------------- API keys + REST API (key auth, anon role)
create or replace function public.create_api_key(p_org uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text := 'cx_' || encode(extensions.gen_random_bytes(24), 'hex'); v_id uuid;
begin
  if not public.has_permission(p_org, 'api', 'manage') or not public.org_writable(p_org) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.api_keys (org_id, name, prefix, key_hash, created_by)
  values (p_org, btrim(p_name), left(v_key, 10), encode(extensions.digest(v_key, 'sha256'), 'hex'), auth.uid()) returning id into v_id;
  perform private.audit(p_org, 'api_key.create', 'api_key', v_id::text, jsonb_build_object('name', p_name));
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;

create or replace function private.api_org(p_key text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select k.org_id, k.id into v_org, v_id from public.api_keys k join public.orgs o on o.id = k.org_id
   where k.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex') and k.revoked_at is null and o.status = 'active';
  if v_org is null then raise exception 'Invalid API key' using errcode = '28000'; end if;
  if not public.check_rate_limit('api:' || v_id, 120, 60) then raise exception 'Rate limit exceeded (120 requests/minute)' using errcode = 'P0001', hint = 'rate_limited'; end if;
  if not public.org_writable(v_org) then raise exception 'Workspace is read-only' using errcode = '42501'; end if;
  update public.api_keys set last_used_at = now() where id = v_id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return v_org;
end $$;

create or replace function public.api_create_lead(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.api_org(p_key); v_id uuid; v_owner uuid; v_source uuid; v_stage uuid; o public.orgs;
begin
  select * into o from public.orgs where id = v_org;
  if nullif(p ->> 'owner_email', '') is not null then
    select m.user_id into v_owner from public.memberships m join auth.users u on u.id = m.user_id
     where m.org_id = v_org and m.status = 'active' and lower(u.email) = lower(p ->> 'owner_email');
    if v_owner is null then raise exception 'owner_email is not an active member' using errcode = '22023'; end if;
  end if;
  if nullif(p ->> 'source', '') is not null then
    select id into v_source from public.lead_sources where org_id = v_org and lower(name) = lower(p ->> 'source');
    if v_source is null then raise exception 'Unknown source' using errcode = '22023'; end if;
  end if;
  select id into v_stage from public.pipeline_stages where org_id = v_org and key = coalesce(nullif(p ->> 'stage', ''), 'new');
  if v_stage is null then raise exception 'Unknown stage' using errcode = '22023'; end if;
  if exists (select 1 from public.leads where org_id = v_org and phone_e164 = p ->> 'phone' and deleted_at is null and duplicate_of is null) then
    raise exception 'A lead with this phone already exists' using errcode = '23505';
  end if;
  insert into public.leads (org_id, name, phone_e164, email, source_id, stage_id, owner_id, budget_min, budget_max, property_type, bhk, notes, currency)
  values (v_org, btrim(p ->> 'name'), p ->> 'phone', nullif(p ->> 'email', ''), v_source, v_stage, v_owner,
          nullif(p ->> 'budget_min', '')::bigint, nullif(p ->> 'budget_max', '')::bigint, nullif(p ->> 'property_type', ''),
          nullif(p ->> 'bhk', ''), nullif(p ->> 'notes', ''), o.currency)
  returning id into v_id;
  if coalesce((p ->> 'consent')::boolean, false) then
    insert into public.consents (org_id, lead_id, channel, evidence) values (v_org, v_id, coalesce(nullif(p ->> 'consent_channel', ''), 'other'), 'Recorded via API');
  end if;
  return (select to_jsonb(c) from public.lead_cards c where c.id = v_id);
end $$;

create or replace function public.api_list_leads(p_key text, p_limit int default 50, p_offset int default 0, p_updated_since timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.api_org(p_key);
begin
  return jsonb_build_object('data', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone_e164, 'email', c.email, 'stage', c.stage_key,
        'source', c.source_name, 'owner', c.owner_name, 'is_hot', c.is_hot, 'budget_min', c.budget_min, 'budget_max', c.budget_max,
        'currency', c.currency, 'consent_status', c.consent_status, 'last_contacted_at', c.last_contacted_at,
        'created_at', c.created_at, 'updated_at', c.updated_at) as x
      from public.lead_cards c where c.org_id = v_org and c.deleted_at is null
        and (p_updated_since is null or c.updated_at >= p_updated_since)
      order by c.updated_at desc limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) q), '[]'::jsonb),
    'limit', least(greatest(p_limit, 1), 200), 'offset', greatest(p_offset, 0));
end $$;

create or replace function public.api_log_event(p_key text, p_lead uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.api_org(p_key); v_ev public.contact_events; v_at timestamptz;
begin
  if not exists (select 1 from public.leads where id = p_lead and org_id = v_org and deleted_at is null) then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  v_at := least(coalesce(nullif(p ->> 'occurred_at', '')::timestamptz, now()), now());
  insert into public.contact_events (id, org_id, lead_id, user_id, channel, direction, outcome, note, occurred_at, source)
  values (coalesce(nullif(p ->> 'id', '')::uuid, gen_random_uuid()), v_org, p_lead, null, p ->> 'channel',
          coalesce(nullif(p ->> 'direction', ''), 'outbound'), nullif(p ->> 'outcome', ''), nullif(p ->> 'note', ''), v_at, 'api')
  on conflict (id) do nothing
  returning * into v_ev;
  if v_ev.id is null then
    select * into v_ev from public.contact_events where id = (p ->> 'id')::uuid and org_id = v_org;
    return jsonb_build_object('event', to_jsonb(v_ev), 'duplicate', true);
  end if;
  if v_ev.channel <> 'note' then
    update public.leads set last_contacted_at = greatest(coalesce(last_contacted_at, v_at), v_at),
                            first_response_at = coalesce(first_response_at, v_at) where id = p_lead;
  end if;
  return jsonb_build_object('event', to_jsonb(v_ev), 'duplicate', false);
end $$;

create or replace function public.api_create_rival(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.api_org(p_key); v_agency uuid; v_loc uuid; v_id uuid; o public.orgs;
begin
  select * into o from public.orgs where id = v_org;
  select id into v_agency from public.agencies where org_id = v_org and lower(name) = lower(btrim(p ->> 'agency')) and deleted_at is null;
  if v_agency is null then insert into public.agencies (org_id, name, city) values (v_org, btrim(p ->> 'agency'), o.city) returning id into v_agency; end if;
  select id into v_loc from public.locations where org_id = v_org and lower(name) = lower(btrim(p ->> 'location')) and deleted_at is null;
  if v_loc is null then insert into public.locations (org_id, name, city) values (v_org, btrim(p ->> 'location'), o.city) returning id into v_loc; end if;
  insert into public.rival_listings (org_id, agency_id, property_type, bhk, area_sqft, location_id, price, currency, observed_at, source_type, source_note)
  values (v_org, v_agency, p ->> 'property_type', nullif(p ->> 'bhk', ''), nullif(p ->> 'area_sqft', '')::int, v_loc, (p ->> 'price')::bigint,
          o.currency, coalesce(nullif(p ->> 'observed_at', '')::date, current_date), p ->> 'source_type', nullif(p ->> 'source_note', ''))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- ---------------------------------------------------------------- Data rights (owner)
create or replace function public.request_data_action(p_org uuid, p_type text, p_subject text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_permission(p_org, 'data', 'manage') then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.data_requests (org_id, type, subject, requested_by) values (p_org, p_type, nullif(btrim(p_subject), ''), auth.uid()) returning id into v_id;
  perform private.audit(p_org, 'data_request.' || p_type, 'data_request', v_id::text, jsonb_build_object('subject', p_subject));
  return v_id;
end $$;

-- Full workspace export as JSON (owner; allowed even when expired/read-only).
create or replace function public.export_workspace(p_org uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.has_permission(p_org, 'data', 'manage') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'exported_at', now(),
    'org', (select to_jsonb(o) - 'form_token' from public.orgs o where o.id = p_org),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', p.email, 'name', p.name, 'role', m.role, 'status', m.status)), '[]') from public.memberships m join public.profiles p on p.id = m.user_id where m.org_id = p_org),
    'stages', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.pipeline_stages x where x.org_id = p_org),
    'locations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.locations x where x.org_id = p_org),
    'lead_sources', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.lead_sources x where x.org_id = p_org),
    'reasons', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.reasons x where x.org_id = p_org),
    'leads', (select coalesce(jsonb_agg(to_jsonb(x) - 'search'), '[]') from public.leads x where x.org_id = p_org),
    'contact_events', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.contact_events x where x.org_id = p_org),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.tasks x where x.org_id = p_org),
    'site_visits', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.site_visits x where x.org_id = p_org),
    'stage_history', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.stage_history x where x.org_id = p_org),
    'consents', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.consents x where x.org_id = p_org),
    'consent_texts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.consent_texts x where x.org_id = p_org),
    'agencies', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.agencies x where x.org_id = p_org),
    'rival_listings', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.rival_listings x where x.org_id = p_org),
    'quotes', (select coalesce(jsonb_agg(to_jsonb(x) - 'share_token'), '[]') from public.quotes x where x.org_id = p_org),
    'message_templates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.message_templates x where x.org_id = p_org),
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.audit_log x where x.org_id = p_org)
  ) into v;
  perform private.audit(p_org, 'export', 'workspace', p_org::text, null);
  return v;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.record_failed_login(text, text) to anon;
grant execute on function public.login_allowed(text, text) to anon;
grant execute on function public.public_form_info(text) to anon;
grant execute on function public.submit_public_form(text, text, text, text, text, text, boolean, int, text) to anon;
grant execute on function public.submit_demo_request(jsonb, text) to anon;
grant execute on function public.submit_takedown(jsonb, text) to anon;
grant execute on function public.get_shared_quote(text) to anon;
grant execute on function public.api_create_lead(text, jsonb) to anon;
grant execute on function public.api_list_leads(text, int, int, timestamptz) to anon;
grant execute on function public.api_log_event(text, uuid, jsonb) to anon;
grant execute on function public.api_create_rival(text, jsonb) to anon;
grant select on public.lead_cards to authenticated;
revoke all on public.lead_cards from anon;
