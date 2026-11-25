-- Row Level Security for every table. Helpers are SECURITY DEFINER + STABLE and only ever
-- answer questions about the *calling* user, so exposing them via RPC leaks nothing.

-- ---------------------------------------------------------------- helpers
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

-- Role of the caller in an org; null if not an active member or the org is suspended.
create or replace function public.my_role(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.memberships m
  join public.orgs o on o.id = m.org_id
  where m.org_id = p_org and m.user_id = (select auth.uid())
    and m.status = 'active' and o.status <> 'suspended';
$$;

create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.my_role(p_org) is not null;
$$;

-- Writable = active and not past valid_until. Expired orgs are read-only (export still works).
create or replace function public.org_writable(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orgs o where o.id = p_org and o.status = 'active'
                 and (o.valid_until is null or o.valid_until >= (now() at time zone o.timezone)::date));
$$;

create or replace function public.perm_scope(p_org uuid, p_resource text, p_action text) returns text
language sql stable security definer set search_path = '' as $$
  select rp.scope from public.role_permissions rp
  where rp.role = public.my_role(p_org) and rp.resource = p_resource and rp.action = p_action;
$$;

create or replace function public.has_permission(p_org uuid, p_resource text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.perm_scope(p_org, p_resource, p_action) is not null;
$$;

create or replace function public.org_setting(p_org uuid, p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select o.settings -> p_key from public.orgs o where o.id = p_org;
$$;

-- Can the caller see a lead with this org/owner? (V1: one team per org, so 'team' == 'all'.)
create or replace function public.can_view_lead_row(p_org uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case public.perm_scope(p_org, 'leads', 'view')
    when 'all' then true
    when 'team' then true
    when 'own' then p_owner = (select auth.uid())
         or (p_owner is null and coalesce((public.org_setting(p_org, 'shared_pool'))::boolean, false))
    else false end;
$$;

create or replace function public.can_access_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.can_view_lead_row(l.org_id, l.owner_id) from public.leads l where l.id = p_lead), false);
$$;

create or replace function public.can_write_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.can_view_lead_row(l.org_id, l.owner_id) and public.org_writable(l.org_id)
                   from public.leads l where l.id = p_lead and l.deleted_at is null), false);
$$;

-- ---------------------------------------------------------------- enable RLS everywhere
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- private schema is never exposed
revoke all on all tables in schema private from anon, authenticated;

-- ---------------------------------------------------------------- platform tables
create policy orgs_select on public.orgs for select to authenticated using (public.is_member(id));
create policy orgs_update on public.orgs for update to authenticated
  using (public.has_permission(id, 'settings', 'update') and public.org_writable(id))
  with check (public.has_permission(id, 'settings', 'update'));
-- org_admin, payments_log, demo_requests, takedown_requests, rate_limits: no policies -> only
-- SECURITY DEFINER RPCs (which check is_platform_admin) and service_role can touch them.

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = (select auth.uid()));

create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid()) or exists (
    select 1 from public.memberships a join public.memberships b on a.org_id = b.org_id
    where a.user_id = (select auth.uid()) and a.status = 'active' and b.user_id = profiles.id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy memberships_select on public.memberships for select to authenticated using (public.is_member(org_id));
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_permission(org_id, 'team', 'manage') and public.org_writable(org_id))
  with check (public.has_permission(org_id, 'team', 'manage'));

create policy role_permissions_read on public.role_permissions for select to authenticated using (true);

-- ---------------------------------------------------------------- org config tables
do $$ declare t text; begin
  foreach t in array array['pipeline_stages','lead_sources','reasons','message_templates','consent_texts'] loop
    execute format($f$create policy %1$s_select on public.%1$s for select to authenticated using (public.is_member(org_id))$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$s for insert to authenticated with check (public.has_permission(org_id, 'settings', 'update') and public.org_writable(org_id))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$s for update to authenticated using (public.has_permission(org_id, 'settings', 'update') and public.org_writable(org_id)) with check (public.has_permission(org_id, 'settings', 'update'))$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$s for delete to authenticated using (public.has_permission(org_id, 'settings', 'update') and public.org_writable(org_id))$f$, t);
  end loop;
end $$;

-- locations & agencies: anyone who can add rival listings may create them inline.
create policy locations_select on public.locations for select to authenticated using (public.is_member(org_id));
create policy locations_insert on public.locations for insert to authenticated
  with check ((public.has_permission(org_id, 'settings', 'update') or public.has_permission(org_id, 'rivals', 'create')) and public.org_writable(org_id));
create policy locations_update on public.locations for update to authenticated
  using (public.has_permission(org_id, 'settings', 'update') and public.org_writable(org_id))
  with check (public.has_permission(org_id, 'settings', 'update'));

create policy agencies_select on public.agencies for select to authenticated using (public.is_member(org_id));
create policy agencies_insert on public.agencies for insert to authenticated
  with check (public.has_permission(org_id, 'rivals', 'create') and public.org_writable(org_id));
create policy agencies_update on public.agencies for update to authenticated
  using (public.has_permission(org_id, 'rivals', 'update') and public.org_writable(org_id))
  with check (public.has_permission(org_id, 'rivals', 'update'));

-- ---------------------------------------------------------------- leads & children
create policy leads_select on public.leads for select to authenticated using (
  public.can_view_lead_row(org_id, owner_id)
  and (deleted_at is null or public.has_permission(org_id, 'leads', 'delete')));
create policy leads_insert on public.leads for insert to authenticated with check (
  public.has_permission(org_id, 'leads', 'create') and public.org_writable(org_id)
  and (owner_id = (select auth.uid()) or public.has_permission(org_id, 'leads', 'assign')));
create policy leads_update on public.leads for update to authenticated
  using (public.can_view_lead_row(org_id, owner_id) and public.has_permission(org_id, 'leads', 'update') and public.org_writable(org_id))
  with check (public.has_permission(org_id, 'leads', 'update')
    and (owner_id = (select auth.uid()) or public.has_permission(org_id, 'leads', 'assign')
         or (owner_id is null and coalesce((public.org_setting(org_id, 'shared_pool'))::boolean, false))));
-- no DELETE policy: leads are soft-deleted (deleted_at) and erased only by the erasure RPC.

create policy contact_events_select on public.contact_events for select to authenticated using (public.can_access_lead(lead_id));
create policy contact_events_insert on public.contact_events for insert to authenticated with check (
  user_id = (select auth.uid()) and public.is_member(org_id) and public.can_write_lead(lead_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.org_id = contact_events.org_id));
-- no UPDATE / DELETE policies: the ledger is append-only.

create policy tasks_select on public.tasks for select to authenticated using (
  public.is_member(org_id) and (assignee_id = (select auth.uid()) or (lead_id is not null and public.can_access_lead(lead_id))
                                or (lead_id is null and public.perm_scope(org_id, 'leads', 'view') = 'all')));
create policy tasks_insert on public.tasks for insert to authenticated with check (
  public.is_member(org_id) and public.org_writable(org_id)
  and (lead_id is null or (public.can_write_lead(lead_id) and exists (select 1 from public.leads l where l.id = lead_id and l.org_id = tasks.org_id)))
  and (assignee_id = (select auth.uid()) or public.has_permission(org_id, 'leads', 'assign')));
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_member(org_id) and public.org_writable(org_id)
         and (assignee_id = (select auth.uid()) or (lead_id is not null and public.can_write_lead(lead_id))))
  with check (public.is_member(org_id));

create policy site_visits_select on public.site_visits for select to authenticated using (
  public.is_member(org_id) and (agent_id = (select auth.uid()) or public.can_access_lead(lead_id)));
create policy site_visits_insert on public.site_visits for insert to authenticated with check (
  public.is_member(org_id) and public.can_write_lead(lead_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.org_id = site_visits.org_id));
create policy site_visits_update on public.site_visits for update to authenticated
  using (public.is_member(org_id) and public.org_writable(org_id) and (agent_id = (select auth.uid()) or public.can_write_lead(lead_id)))
  with check (public.is_member(org_id));

create policy stage_history_select on public.stage_history for select to authenticated using (public.can_access_lead(lead_id));
-- inserts only via trigger (security definer); no update/delete.

create policy consents_select on public.consents for select to authenticated using (public.can_access_lead(lead_id));
create policy consents_insert on public.consents for insert to authenticated with check (
  public.is_member(org_id) and public.can_write_lead(lead_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.org_id = consents.org_id));
create policy consents_update on public.consents for update to authenticated
  using (public.can_write_lead(lead_id)) with check (public.is_member(org_id));

create policy saved_views_all on public.saved_views for all to authenticated
  using (user_id = (select auth.uid()) and public.is_member(org_id))
  with check (user_id = (select auth.uid()) and public.is_member(org_id));

-- ---------------------------------------------------------------- market intel
create policy rival_listings_select on public.rival_listings for select to authenticated using (
  public.is_member(org_id) and (deleted_at is null or public.has_permission(org_id, 'rivals', 'update')));
create policy rival_listings_insert on public.rival_listings for insert to authenticated with check (
  public.has_permission(org_id, 'rivals', 'create') and public.org_writable(org_id)
  and exists (select 1 from public.agencies a where a.id = agency_id and a.org_id = rival_listings.org_id)
  and exists (select 1 from public.locations l where l.id = location_id and l.org_id = rival_listings.org_id));
create policy rival_listings_update on public.rival_listings for update to authenticated
  using (public.has_permission(org_id, 'rivals', 'update') and public.org_writable(org_id))
  with check (public.has_permission(org_id, 'rivals', 'update'));

create policy quotes_select on public.quotes for select to authenticated using (
  public.is_member(org_id) and (lead_id is null or public.can_access_lead(lead_id)));
create policy quotes_insert on public.quotes for insert to authenticated with check (
  public.has_permission(org_id, 'quotes', 'create') and public.org_writable(org_id)
  and (lead_id is null or (public.can_write_lead(lead_id) and exists (select 1 from public.leads l where l.id = lead_id and l.org_id = quotes.org_id))));
create policy quotes_update on public.quotes for update to authenticated
  using (public.is_member(org_id) and public.org_writable(org_id)
         and (created_by = (select auth.uid()) or public.has_permission(org_id, 'leads', 'assign')))
  with check (public.is_member(org_id));

-- ---------------------------------------------------------------- imports
create policy imports_select on public.imports for select to authenticated using (public.has_permission(org_id, 'import', 'create'));
create policy imports_insert on public.imports for insert to authenticated with check (
  public.has_permission(org_id, 'import', 'create') and public.org_writable(org_id) and created_by = (select auth.uid()));
create policy import_rows_select on public.import_rows for select to authenticated using (public.has_permission(org_id, 'import', 'create'));

-- ---------------------------------------------------------------- per-user
create policy notifications_select on public.notifications for select to authenticated using (user_id = (select auth.uid()) and public.is_member(org_id));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy push_subscriptions_all on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_member(org_id));

create policy digests_select on public.digests for select to authenticated using (public.has_permission(org_id, 'reports', 'team'));

-- ---------------------------------------------------------------- owner-only
create policy api_keys_select on public.api_keys for select to authenticated using (public.has_permission(org_id, 'api', 'manage'));
create policy api_keys_update on public.api_keys for update to authenticated
  using (public.has_permission(org_id, 'api', 'manage')) with check (public.has_permission(org_id, 'api', 'manage'));

create policy webhooks_select on public.webhooks for select to authenticated using (public.has_permission(org_id, 'api', 'manage'));
create policy webhooks_insert on public.webhooks for insert to authenticated with check (public.has_permission(org_id, 'api', 'manage') and public.org_writable(org_id));
create policy webhooks_update on public.webhooks for update to authenticated
  using (public.has_permission(org_id, 'api', 'manage')) with check (public.has_permission(org_id, 'api', 'manage'));
create policy webhooks_delete on public.webhooks for delete to authenticated using (public.has_permission(org_id, 'api', 'manage'));
create policy webhook_deliveries_select on public.webhook_deliveries for select to authenticated using (public.has_permission(org_id, 'api', 'manage'));

create policy audit_log_select on public.audit_log for select to authenticated using (org_id is not null and public.has_permission(org_id, 'audit', 'view'));
-- no insert/update/delete policies: written only by SECURITY DEFINER code.

create policy data_requests_select on public.data_requests for select to authenticated using (public.has_permission(org_id, 'data', 'manage'));

-- ---------------------------------------------------------------- grants
-- Table privileges for API roles (RLS still decides rows). anon gets nothing on tables.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- contact_events / stage_history / audit_log: belt and braces on top of missing policies.
revoke update, delete on public.contact_events, public.stage_history, public.audit_log from authenticated;
revoke all on public.rate_limits, public.demo_requests, public.takedown_requests, public.org_admin, public.payments_log from authenticated;
