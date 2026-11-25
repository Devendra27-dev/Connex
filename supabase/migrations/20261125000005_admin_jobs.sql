-- Super Admin console, erasure, site-visit reminders and background jobs (pg_cron + pg_net).

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.notifications add column if not exists pushed_at timestamptz;

-- ---------------------------------------------------------------- shared export builder
create or replace function private.build_export(p_org uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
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
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.audit_log x where x.org_id = p_org));
$$;

create or replace function public.export_workspace(p_org uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission(p_org, 'data', 'manage') then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform private.audit(p_org, 'export', 'workspace', p_org::text, null);
  return private.build_export(p_org);
end $$;

-- ---------------------------------------------------------------- erasure
create or replace function private.anonymise_lead(p_lead uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.leads set
    name = 'Erased lead', phone_e164 = '+9' || lpad((floor(random() * 1e12))::bigint::text, 12, '0'),
    alt_phone_e164 = null, email = null, notes = null, tags = '{}', custom = '{}'::jsonb, lost_note = null,
    deleted_at = coalesce(deleted_at, now()), duplicate_of = null
  where id = p_lead;
  update public.contact_events set note = null where lead_id = p_lead;
  update public.site_visits set outcome_note = null where lead_id = p_lead;
  update public.tasks set title = null where lead_id = p_lead;
  update public.consents set evidence = 'erased' where lead_id = p_lead;
  update public.quotes set notes = null, show_lead_name = false, share_revoked_at = coalesce(share_revoked_at, now()) where lead_id = p_lead;
end $$;

-- ---------------------------------------------------------------- site-visit reminder task (2 h before)
create or replace function private.site_visits_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_assignee uuid;
begin
  if tg_op = 'UPDATE' and new.scheduled_at = old.scheduled_at and new.status = old.status and new.agent_id is not distinct from old.agent_id then
    return null;
  end if;
  update public.tasks set status = 'cancelled' where site_visit_id = new.id and kind = 'visit_reminder' and status = 'open';
  if new.status in ('scheduled','confirmed','rescheduled') and new.scheduled_at - interval '2 hours' > now() - interval '5 minutes' then
    select coalesce(new.agent_id, l.owner_id, new.created_by) into v_assignee from public.leads l where l.id = new.lead_id;
    insert into public.tasks (org_id, lead_id, assignee_id, type, title, due_at, kind, site_visit_id, created_by)
    values (new.org_id, new.lead_id, v_assignee, 'visit', 'Site visit in 2 h: ' || new.property_text,
            greatest(new.scheduled_at - interval '2 hours', now()), 'visit_reminder', new.id, auth.uid());
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status and new.status = 'visited' then
    insert into public.contact_events (org_id, lead_id, user_id, channel, outcome, note, occurred_at)
    values (new.org_id, new.lead_id, auth.uid(), 'visit', 'connected', left('Site visit: ' || new.property_text || coalesce(' — ' || new.outcome_note, ''), 1000), least(new.scheduled_at, now()));
    update public.leads set last_contacted_at = greatest(coalesce(last_contacted_at, least(new.scheduled_at, now())), least(new.scheduled_at, now())),
                            first_response_at = coalesce(first_response_at, least(new.scheduled_at, now()))
     where id = new.lead_id;
  end if;
  return null;
end $$;
create trigger site_visits_after after insert or update on public.site_visits for each row execute function private.site_visits_after();

create or replace function private.site_visits_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := coalesce(new.created_by, auth.uid());
  if new.agent_id is not null and not exists (select 1 from public.memberships where org_id = new.org_id and user_id = new.agent_id) then
    raise exception 'Agent is not a member of this workspace' using errcode = '23514';
  end if;
  if new.location_id is not null and not exists (select 1 from public.locations where id = new.location_id and org_id = new.org_id) then
    raise exception 'Location does not belong to this workspace' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger site_visits_guard before insert or update on public.site_visits for each row execute function private.site_visits_guard();

create or replace function private.tasks_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := coalesce(new.created_by, auth.uid());
  if new.assignee_id is not null and not exists (select 1 from public.memberships where org_id = new.org_id and user_id = new.assignee_id) then
    raise exception 'Assignee is not a member of this workspace' using errcode = '23514';
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if tg_op = 'UPDATE' and new.due_at <> old.due_at then new.reminded_at := null; end if;
  return new;
end $$;
create trigger tasks_guard before insert or update on public.tasks for each row execute function private.tasks_guard();

-- keep leads.next_followup_at in sync with the earliest open task
create or replace function private.tasks_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.lead_id is not null then
    update public.leads set next_followup_at = (select min(due_at) from public.tasks where lead_id = new.lead_id and status = 'open')
     where id = new.lead_id;
  end if;
  return null;
end $$;
create trigger tasks_after after insert or update on public.tasks for each row execute function private.tasks_after();

-- ---------------------------------------------------------------- platform admin bootstrap (run once from the SQL editor)
create or replace function private.make_platform_admin(p_email text, p_password text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    if p_password is null then raise exception 'User does not exist; pass a password to create it'; end if;
    v_uid := private.create_auth_user(p_email, p_password);
    update public.profiles set name = 'Connex Admin', must_change_password = false where id = v_uid;
  end if;
  insert into public.platform_admins (user_id) values (v_uid) on conflict do nothing;
  return v_uid;
end $$;

create or replace function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Connex admins only' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------- Super Admin RPCs (no lead content is ever returned)
create or replace function public.admin_list_orgs(p_q text default null, p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(x order by x ->> 'created_at' desc) from (
    select jsonb_build_object('id', o.id, 'name', o.name, 'city', o.city, 'country', o.country, 'status', o.status,
      'expired', (o.valid_until is not null and o.valid_until < current_date),
      'seat_limit', o.seat_limit, 'seats_used', (select count(*) from public.memberships m where m.org_id = o.id and m.status = 'active'),
      'valid_until', o.valid_until, 'last_active_at', o.last_active_at, 'is_demo', o.is_demo,
      'leads', (select count(*) from public.leads l where l.org_id = o.id and l.deleted_at is null),
      'created_at', o.created_at) as x
    from public.orgs o
    where (p_q is null or o.name ilike '%' || p_q || '%' or o.city ilike '%' || p_q || '%')
      and (p_status is null or o.status = p_status)) q), '[]'::jsonb);
end $$;

create or replace function public.admin_get_org(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'org', to_jsonb(o) - 'logo_data_url',
    'internal_notes', (select internal_notes from public.org_admin where org_id = o.id),
    'seats_used', (select count(*) from public.memberships m where m.org_id = o.id and m.status = 'active'),
    'leads', (select count(*) from public.leads l where l.org_id = o.id and l.deleted_at is null),
    'contact_events_30d', (select count(*) from public.contact_events e where e.org_id = o.id and e.occurred_at > now() - interval '30 days'),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', p.name, 'email', p.email, 'role', m.role,
                  'status', m.status, 'last_sign_in_at', u.last_sign_in_at) order by m.role, p.name), '[]')
                from public.memberships m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id where m.org_id = o.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(pl) order by pl.paid_on desc), '[]') from public.payments_log pl where pl.org_id = o.id),
    'data_requests', (select coalesce(jsonb_agg(to_jsonb(d) order by d.requested_at desc), '[]') from public.data_requests d where d.org_id = o.id))
  from public.orgs o where o.id = p_org);
end $$;

-- p: {name, city, country, timezone, currency, seat_limit, valid_until, features, owner_name, owner_email, temp_password, is_demo}
create or replace function public.admin_create_org(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_uid uuid; v_existing boolean := false;
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p ->> 'owner_name', ''))) < 2 then raise exception 'Owner name is required' using errcode = '22023'; end if;
  insert into public.orgs (name, city, country, timezone, currency, seat_limit, valid_until, features, is_demo)
  values (btrim(p ->> 'name'), nullif(btrim(p ->> 'city'), ''), coalesce(nullif(p ->> 'country', ''), 'IN'),
          coalesce(nullif(p ->> 'timezone', ''), 'Asia/Kolkata'), coalesce(nullif(p ->> 'currency', ''), 'INR'),
          nullif(p ->> 'seat_limit', '')::int, nullif(p ->> 'valid_until', '')::date,
          '{"rival_entries_cap": null, "portal_manual_allowed": false}'::jsonb || coalesce(p -> 'features', '{}'::jsonb),
          coalesce((p ->> 'is_demo')::boolean, false))
  returning id into v_org;
  perform private.seed_org_defaults(v_org);
  select id into v_uid from auth.users where lower(email) = lower(btrim(p ->> 'owner_email'));
  if v_uid is null then
    v_uid := private.create_auth_user(p ->> 'owner_email', p ->> 'temp_password');
    update public.profiles set name = btrim(p ->> 'owner_name'), must_change_password = true where id = v_uid;
  else
    v_existing := true;
  end if;
  insert into public.memberships (org_id, user_id, role) values (v_org, v_uid, 'owner');
  perform private.audit(v_org, 'admin.create_workspace', 'org', v_org::text, p - 'temp_password');
  return jsonb_build_object('org_id', v_org, 'owner_user_id', v_uid, 'existing_user', v_existing);
end $$;

-- p: any of {name, city, status, seat_limit, valid_until, features, internal_notes}
create or replace function public.admin_update_org(p_org uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object('status', status, 'seat_limit', seat_limit, 'valid_until', valid_until, 'features', features) into v_before from public.orgs where id = p_org;
  update public.orgs set
    name = coalesce(nullif(btrim(p ->> 'name'), ''), name),
    city = case when p ? 'city' then nullif(btrim(p ->> 'city'), '') else city end,
    status = coalesce(nullif(p ->> 'status', ''), status),
    seat_limit = case when p ? 'seat_limit' then nullif(p ->> 'seat_limit', '')::int else seat_limit end,
    valid_until = case when p ? 'valid_until' then nullif(p ->> 'valid_until', '')::date else valid_until end,
    features = case when p ? 'features' then features || (p -> 'features') else features end
  where id = p_org;
  if p ? 'internal_notes' then
    insert into public.org_admin (org_id, internal_notes) values (p_org, coalesce(p ->> 'internal_notes', ''))
    on conflict (org_id) do update set internal_notes = excluded.internal_notes;
  end if;
  perform private.audit(p_org, 'admin.update_workspace', 'org', p_org::text, jsonb_build_object('before', v_before, 'change', p - 'internal_notes'));
  return public.admin_get_org(p_org);
end $$;

create or replace function public.admin_add_payment(p_org uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  insert into public.payments_log (org_id, paid_on, amount, currency, mode, note, created_by)
  values (p_org, (p ->> 'paid_on')::date, (p ->> 'amount')::bigint, coalesce(nullif(p ->> 'currency', ''), 'INR'),
          nullif(p ->> 'mode', ''), nullif(p ->> 'note', ''), auth.uid());
  perform private.audit(p_org, 'admin.payment_logged', 'org', p_org::text, null);
end $$;

create or replace function public.admin_delete_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  perform private.require_admin();
  delete from public.payments_log where id = p_id returning org_id into v_org;
  perform private.audit(v_org, 'admin.payment_deleted', 'payment', p_id::text, null);
end $$;

create or replace function public.admin_reset_password(p_org uuid, p_user uuid, p_temp_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if not exists (select 1 from public.memberships where org_id = p_org and user_id = p_user) then raise exception 'Not a member' using errcode = '42501'; end if;
  perform private.set_auth_password(p_user, p_temp_password);
  perform private.audit(p_org, 'admin.password_reset', 'membership', p_user::text, null);
end $$;

create or replace function public.admin_export_org(p_org uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.audit(p_org, 'admin.export', 'org', p_org::text, null);
  return private.build_export(p_org);
end $$;

create or replace function public.admin_list_data_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('org_name', o.name) order by d.requested_at desc)
    from public.data_requests d join public.orgs o on o.id = d.org_id), '[]'::jsonb);
end $$;

-- Erasure: subject = phone (E.164) for a single data principal; workspace_deletion anonymises every lead and suspends.
create or replace function public.admin_fulfil_data_request(p_id uuid, p_status text, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.data_requests; r record; v_n int := 0;
begin
  perform private.require_admin();
  select * into d from public.data_requests where id = p_id for update;
  if d.id is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  if p_status = 'completed' and d.type = 'erasure' then
    for r in select id from public.leads where org_id = d.org_id and (phone_e164 = d.subject or alt_phone_e164 = d.subject or id::text = d.subject or lower(email) = lower(d.subject)) loop
      perform private.anonymise_lead(r.id); v_n := v_n + 1;
    end loop;
  elsif p_status = 'completed' and d.type = 'workspace_deletion' then
    for r in select id from public.leads where org_id = d.org_id loop perform private.anonymise_lead(r.id); v_n := v_n + 1; end loop;
    update public.rival_listings set source_note = null where org_id = d.org_id;
    update public.orgs set status = 'suspended', name = 'Erased workspace', logo_data_url = null, legal_name = null where id = d.org_id;
    update public.memberships set status = 'deactivated' where org_id = d.org_id and role <> 'owner';
  end if;
  update public.data_requests set status = p_status, notes = p_notes, completed_at = case when p_status in ('completed','rejected') then now() end where id = p_id;
  perform private.audit(d.org_id, 'admin.data_request.' || p_status, 'data_request', p_id::text, jsonb_build_object('type', d.type, 'records', v_n));
  return jsonb_build_object('records_anonymised', v_n);
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'orgs', (select count(*) from public.orgs where not is_demo),
    'orgs_active', (select count(*) from public.orgs where status = 'active' and not is_demo and (valid_until is null or valid_until >= current_date)),
    'active_users_7d', (select count(distinct u.id) from auth.users u join public.memberships m on m.user_id = u.id where u.last_sign_in_at > now() - interval '7 days'),
    'leads_7d', (select count(*) from public.leads where created_at > now() - interval '7 days'),
    'leads_30d', (select count(*) from public.leads where created_at > now() - interval '30 days'),
    'contact_events_7d', (select count(*) from public.contact_events where occurred_at > now() - interval '7 days'),
    'contact_events_30d', (select count(*) from public.contact_events where occurred_at > now() - interval '30 days'),
    'webhook_failures_7d', (select count(*) from public.webhook_deliveries where status = 'failed' and updated_at > now() - interval '7 days'),
    'import_failures_7d', (select count(*) from public.import_rows ir join public.imports i on i.id = ir.import_id where i.created_at > now() - interval '7 days'),
    'demo_requests_new', (select count(*) from public.demo_requests where status = 'new'),
    'takedowns_open', (select count(*) from public.takedown_requests where status in ('new','in_review')),
    'data_requests_open', (select count(*) from public.data_requests where status in ('requested','in_progress')));
end $$;

create or replace function public.admin_list_demo_requests(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at desc) from public.demo_requests d where p_status is null or d.status = p_status), '[]'::jsonb);
end $$;

create or replace function public.admin_update_demo_request(p_id uuid, p_status text, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.demo_requests set status = p_status, notes = p_notes where id = p_id;
  perform private.audit(null, 'admin.demo_request.update', 'demo_request', p_id::text, jsonb_build_object('status', p_status));
end $$;

create or replace function public.admin_list_takedowns() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from public.takedown_requests t), '[]'::jsonb);
end $$;

create or replace function public.admin_update_takedown(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.takedown_requests set status = p_status where id = p_id;
  perform private.audit(null, 'admin.takedown.update', 'takedown_request', p_id::text, jsonb_build_object('status', p_status));
end $$;

create or replace function public.admin_audit_log(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('org_name', o.name) order by a.at desc) from (
    select * from public.audit_log where action like 'admin.%' order by at desc limit least(p_limit, 1000)) a
    left join public.orgs o on o.id = a.org_id), '[]'::jsonb);
end $$;

-- Demo workspaces only: hard delete (used by the idempotent seed script).
create or replace function public.admin_delete_demo_org(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform private.require_admin();
  if not exists (select 1 from public.orgs where id = p_org and is_demo) then raise exception 'Only demo workspaces can be deleted' using errcode = '42501'; end if;
  create temporary table if not exists _demo_users (id uuid) on commit drop;
  insert into _demo_users select user_id from public.memberships m where m.org_id = p_org
    and not exists (select 1 from public.memberships m2 where m2.user_id = m.user_id and m2.org_id <> p_org)
    and not exists (select 1 from public.platform_admins pa where pa.user_id = m.user_id);
  delete from public.orgs where id = p_org;
  delete from auth.users where id in (select id from _demo_users);
end $$;

-- ---------------------------------------------------------------- jobs
create or replace function private.dispatch_webhooks() returns void
language plpgsql security definer set search_path = '' as $$
declare d record; v_body text; v_req bigint;
begin
  -- collect finished requests
  for d in select wd.id, wd.attempts, r.status_code, r.error_msg, r.timed_out
             from public.webhook_deliveries wd join net._http_response r on r.id = wd.net_request_id
            where wd.status = 'in_flight' loop
    if d.status_code between 200 and 299 then
      update public.webhook_deliveries set status = 'succeeded', response_code = d.status_code, last_error = null where id = d.id;
    elsif d.attempts >= 4 then
      update public.webhook_deliveries set status = 'failed', response_code = d.status_code,
        last_error = coalesce(d.error_msg, case when d.timed_out then 'timeout' end, 'HTTP ' || d.status_code) where id = d.id;
    else
      update public.webhook_deliveries set status = 'pending', response_code = d.status_code,
        last_error = coalesce(d.error_msg, case when d.timed_out then 'timeout' end, 'HTTP ' || d.status_code),
        next_attempt_at = now() + (power(4, d.attempts - 1) || ' minutes')::interval where id = d.id;
    end if;
  end loop;
  -- requests that never got a response row within 10 minutes count as failed attempts
  update public.webhook_deliveries set status = case when attempts >= 4 then 'failed' else 'pending' end, last_error = 'no response',
         next_attempt_at = now() + interval '5 minutes'
   where status = 'in_flight' and updated_at < now() - interval '10 minutes';
  -- send due deliveries (3 retries after the first attempt, backoff 1, 4, 16 min)
  for d in select wd.*, w.url, w.secret from public.webhook_deliveries wd join public.webhooks w on w.id = wd.webhook_id
            where wd.status = 'pending' and wd.next_attempt_at <= now() and w.active order by wd.created_at limit 50 loop
    v_body := d.payload::text;
    select net.http_post(url := d.url, body := d.payload,
      headers := jsonb_build_object('Content-Type', 'application/json', 'User-Agent', 'Connex-Webhooks/1',
        'X-Connex-Event', d.event, 'X-Connex-Delivery', d.id::text,
        'X-Connex-Signature', 'sha256=' || encode(extensions.hmac(v_body, d.secret, 'sha256'), 'hex')),
      timeout_milliseconds := 5000) into v_req;
    update public.webhook_deliveries set status = 'in_flight', attempts = attempts + 1, net_request_id = v_req where id = d.id;
  end loop;
end $$;

create or replace function private.notify_due_tasks() returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  with due as (
    update public.tasks t set reminded_at = now()
     where t.status = 'open' and t.reminded_at is null and t.due_at <= now() and t.due_at > now() - interval '1 day' and t.assignee_id is not null
    returning t.*)
  insert into public.notifications (org_id, user_id, kind, title, body, link, dedupe_key)
  select due.org_id, due.assignee_id, case when due.kind = 'visit_reminder' then 'visit_reminder' else 'followup_due' end,
         coalesce(due.title, 'Follow-up due'), l.name, '/app/leads/' || due.lead_id, 'task:' || due.id || ':' || extract(epoch from due.due_at)::bigint
    from due left join public.leads l on l.id = due.lead_id
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function private.build_digest_payload(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orgs; v_today timestamptz; v_sla interval;
begin
  select * into o from public.orgs where id = p_org;
  v_today := date_trunc('day', now() at time zone o.timezone) at time zone o.timezone;
  v_sla := make_interval(hours => coalesce((o.settings ->> 'sla_hours')::int, 2));
  return jsonb_build_object(
    'new_leads_today', (select count(*) from public.leads where org_id = p_org and deleted_at is null and created_at >= v_today),
    'contacts_today', (select count(*) from public.contact_events where org_id = p_org and channel <> 'note' and occurred_at >= v_today),
    'not_contacted_now', (select count(*) from public.leads l join public.pipeline_stages s on s.id = l.stage_id
                          where l.org_id = p_org and l.deleted_at is null and s.kind = 'open' and not l.is_invalid
                            and ((l.last_contacted_at is null and l.created_at < now() - v_sla)
                              or l.last_contacted_at < now() - make_interval(days => coalesce((o.settings ->> 'no_contact_days')::int, 7)))),
    'overdue_followups', (select count(*) from public.tasks where org_id = p_org and status = 'open' and due_at < now()),
    'hot_leads', (select count(*) from public.leads l join public.pipeline_stages s on s.id = l.stage_id
                  where l.org_id = p_org and l.deleted_at is null and s.kind = 'open' and (l.is_hot or s.key = 'negotiation')),
    'visits_tomorrow', (select count(*) from public.site_visits where org_id = p_org and status in ('scheduled','confirmed','rescheduled')
                        and scheduled_at >= v_today + interval '1 day' and scheduled_at < v_today + interval '2 days'),
    'won_today', (select count(*) from public.stage_history h join public.pipeline_stages s on s.id = h.to_stage_id
                  where h.org_id = p_org and s.kind = 'won' and h.changed_at >= v_today),
    'rival_entries_today', (select count(*) from public.rival_listings where org_id = p_org and deleted_at is null and created_at >= v_today),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(nullif(p.name, ''), p.email),
                 'contacts', (select count(*) from public.contact_events e where e.org_id = p_org and e.user_id = m.user_id and e.channel <> 'note' and e.occurred_at >= v_today)))
               from public.memberships m join public.profiles p on p.id = m.user_id where m.org_id = p_org and m.status = 'active'), '[]'::jsonb));
end $$;

create or replace function private.build_digests() returns int
language plpgsql security definer set search_path = '' as $$
declare o record; v_n int := 0;
begin
  for o in select id, timezone, settings from public.orgs
            where status = 'active' and extract(hour from now() at time zone timezone) >= coalesce((settings ->> 'digest_hour')::int, 20) loop
    insert into public.digests (org_id, for_date, payload)
    values (o.id, (now() at time zone o.timezone)::date, private.build_digest_payload(o.id))
    on conflict (org_id, for_date) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

create or replace function public.digest_preview(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission(p_org, 'reports', 'team') then raise exception 'Not allowed' using errcode = '42501'; end if;
  return private.build_digest_payload(p_org);
end $$;

-- ---------------------------------------------------------------- cron bridge for the Next.js app (push + email)
create or replace function private.set_cron_secret(p_secret text, p_site_url text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.app_config (key, value) values ('cron_secret_sha256', encode(extensions.digest(p_secret, 'sha256'), 'hex'))
  on conflict (key) do update set value = excluded.value;
  if p_site_url is not null then
    insert into private.app_config (key, value) values ('site_url', rtrim(p_site_url, '/')) on conflict (key) do update set value = excluded.value;
    insert into private.app_config (key, value) values ('cron_secret_plain_for_ping', p_secret) on conflict (key) do update set value = excluded.value;
  end if;
end $$;

create or replace function private.check_cron_secret(p_secret text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_secret is null or not exists (select 1 from private.app_config where key = 'cron_secret_sha256'
                                      and value = encode(extensions.digest(p_secret, 'sha256'), 'hex')) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public.cron_run(p_secret text, p_job text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_cron_secret(p_secret);
  if p_job = 'webhooks' then perform private.dispatch_webhooks(); return '{"ok":true}';
  elsif p_job = 'reminders' then return jsonb_build_object('notified', private.notify_due_tasks());
  elsif p_job = 'digests' then return jsonb_build_object('built', private.build_digests());
  elsif p_job = 'cleanup' then
    delete from public.rate_limits where window_start < now() - interval '1 day';
    delete from public.import_rows where import_id in (select id from public.imports where created_at < now() - interval '30 days');
    delete from net._http_response where created < now() - interval '7 days';
    return '{"ok":true}';
  end if;
  raise exception 'Unknown job' using errcode = '22023';
end $$;

create or replace function public.cron_pending_pushes(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_cron_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link,
            'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
                              from public.push_subscriptions s where s.user_id = n.user_id and s.org_id = n.org_id)))
    from (select * from public.notifications where pushed_at is null and created_at > now() - interval '1 hour' order by created_at limit 200) n), '[]'::jsonb);
end $$;

create or replace function public.cron_mark_pushed(p_secret text, p_ids uuid[], p_dead_endpoints text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_cron_secret(p_secret);
  update public.notifications set pushed_at = now() where id = any (p_ids);
  delete from public.push_subscriptions where endpoint = any (p_dead_endpoints);
end $$;

create or replace function public.cron_pending_digest_emails(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_cron_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'org_name', o.name, 'for_date', d.for_date, 'payload', d.payload,
            'recipients', (select coalesce(jsonb_agg(p.email), '[]') from public.memberships m join public.profiles p on p.id = m.user_id
                           where m.org_id = d.org_id and m.status = 'active' and m.role = 'owner')))
    from public.digests d join public.orgs o on o.id = d.org_id
    where d.emailed_at is null and d.created_at > now() - interval '1 day'), '[]'::jsonb);
end $$;

create or replace function public.cron_mark_digest_emailed(p_secret text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_cron_secret(p_secret);
  update public.digests set emailed_at = now() where id = any (p_ids);
end $$;

-- pg_cron -> app ping (push + email delivery), only once site_url + secret are configured
create or replace function private.ping_app(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.app_config where key = 'site_url';
  select value into v_secret from private.app_config where key = 'cron_secret_plain_for_ping';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := v_url || p_path, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret), timeout_milliseconds := 10000);
end $$;

select cron.schedule('connex-webhooks', '* * * * *', 'select private.dispatch_webhooks()');
select cron.schedule('connex-reminders', '* * * * *', 'select private.notify_due_tasks()');
select cron.schedule('connex-digests', '*/15 * * * *', 'select private.build_digests()');
select cron.schedule('connex-push', '*/2 * * * *', $c$select private.ping_app('/api/cron/push')$c$);
select cron.schedule('connex-digest-email', '7,37 * * * *', $c$select private.ping_app('/api/cron/digest-email')$c$);
select cron.schedule('connex-cleanup', '17 3 * * *', $c$select public.cron_run((select value from private.app_config where key = 'cron_secret_plain_for_ping'), 'cleanup') where exists (select 1 from private.app_config where key = 'cron_secret_plain_for_ping')$c$);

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
grant execute on function public.cron_run(text, text) to anon;
grant execute on function public.cron_pending_pushes(text) to anon;
grant execute on function public.cron_mark_pushed(text, uuid[], text[]) to anon;
grant execute on function public.cron_pending_digest_emails(text) to anon;
grant execute on function public.cron_mark_digest_emailed(text, uuid[]) to anon;
