-- Permission matrix, org defaults, guard triggers and core RPCs.

-- ---------------------------------------------------------------- permission matrix
insert into public.role_permissions (role, resource, action, scope) values
  -- leads
  ('agent','leads','view','own'),   ('manager','leads','view','all'),   ('owner','leads','view','all'),
  ('agent','leads','create','own'), ('manager','leads','create','all'), ('owner','leads','create','all'),
  ('agent','leads','update','own'), ('manager','leads','update','all'), ('owner','leads','update','all'),
  ('agent','leads','delete','own'), ('manager','leads','delete','all'), ('owner','leads','delete','all'),
                                    ('manager','leads','assign','all'), ('owner','leads','assign','all'),
                                    ('manager','leads','bulk','all'),   ('owner','leads','bulk','all'),
                                    ('manager','leads','export','all'), ('owner','leads','export','all'),
                                    ('manager','leads','create_duplicate','all'), ('owner','leads','create_duplicate','all'),
  -- rivals
  ('agent','rivals','create','all'), ('manager','rivals','create','all'), ('owner','rivals','create','all'),
                                     ('manager','rivals','update','all'), ('owner','rivals','update','all'),
                                     ('manager','rivals','verify','all'), ('owner','rivals','verify','all'),
                                     ('manager','rivals','remove','all'), ('owner','rivals','remove','all'),
  ('agent','quotes','create','own'), ('manager','quotes','create','all'), ('owner','quotes','create','all'),
  -- reports
  ('agent','reports','own','own'), ('manager','reports','own','all'), ('owner','reports','own','all'),
                                   ('manager','reports','team','all'), ('owner','reports','team','all'),
  -- data in
  ('manager','import','create','all'), ('owner','import','create','all'),
  ('manager','form','manage','all'),   ('owner','form','manage','all'),
  -- admin
  ('owner','settings','update','all'),
  ('owner','team','manage','all'),
  ('owner','audit','view','all'),
  ('owner','api','manage','all'),
  ('owner','data','manage','all');

-- ---------------------------------------------------------------- audit
create or replace function private.audit(p_org uuid, p_action text, p_entity text, p_entity_id text, p_diff jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_label text;
begin
  select coalesce(nullif(p.name, ''), p.email) into v_label from public.profiles p where p.id = auth.uid();
  insert into public.audit_log (org_id, actor_id, actor_label, action, entity, entity_id, diff, ip)
  values (p_org, auth.uid(), coalesce(v_label, case when auth.uid() is null then 'system' end), p_action, p_entity, p_entity_id, p_diff,
          nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for');
end $$;

-- ---------------------------------------------------------------- org defaults
create or replace function private.default_settings() returns jsonb language sql immutable as $$
  select '{"sla_hours": 2, "no_contact_days": 7, "dormant_days": 30, "auto_stage_on_contact": true,
           "shared_pool": false, "working_hours": null, "digest_hour": 20,
           "portal_manual_enabled": false, "portal_manual_accepted_at": null, "portal_manual_accepted_by": null,
           "consent_text_version": 1, "whatsapp_default_text": "Hi {name}, this is {agent} from {brokerage}. "}'::jsonb;
$$;

create or replace function private.seed_org_defaults(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orgs set settings = private.default_settings() || settings where id = p_org;
  insert into public.pipeline_stages (org_id, key, label, kind, position, color) values
    (p_org,'new','New','open',1,'#0A0A0A'),
    (p_org,'contacted','Contacted','open',2,'#3A3A3A'),
    (p_org,'site_visit','Site Visit','open',3,'#5A5A5A'),
    (p_org,'negotiation','Negotiation','open',4,'#E10600'),
    (p_org,'won','Closed — Won','won',5,'#0F7B3F'),
    (p_org,'lost','Closed — Lost','lost',6,'#8A8A8A'),
    (p_org,'dormant','Dormant','dormant',7,'#B5B5B5')
  on conflict (org_id, key) do nothing;
  insert into public.lead_sources (org_id, name, position)
  select p_org, s, ord from unnest(array['99acres','MagicBricks','Housing.com','Facebook/Instagram','Google','Walk-in','Referral','WhatsApp','Website form','Other']) with ordinality as t(s, ord)
  on conflict do nothing;
  if not exists (select 1 from public.reasons where org_id = p_org) then
    insert into public.reasons (org_id, kind, label, position)
    select p_org, 'lost', s, ord from unnest(array['Price too high','Bought elsewhere','Not responding','Loan rejected','Postponed','Wrong requirement','Other']) with ordinality as t(s, ord);
    insert into public.reasons (org_id, kind, label, position)
    select p_org, 'win', s, ord from unnest(array['Right price','Fast follow-up','Good location match','Referral trust','Other']) with ordinality as t(s, ord);
  end if;
  if not exists (select 1 from public.consent_texts where org_id = p_org) then
    insert into public.consent_texts (org_id, language, version, body) values (p_org, 'en', 1,
      'I agree that this brokerage may contact me by phone, WhatsApp or email about properties matching my enquiry. I can withdraw this consent at any time by telling the brokerage.');
  end if;
  if not exists (select 1 from public.message_templates where org_id = p_org) then
    insert into public.message_templates (org_id, name, body) values
      (p_org, 'First contact', 'Hi {name}, this is {agent} from {brokerage}. Thanks for your enquiry — when is a good time to talk about {property}?'),
      (p_org, 'Follow-up', 'Hi {name}, {agent} here. Just checking in on your property search. Shall I share a few new options?'),
      (p_org, 'Revive', 'Hi {name}, it''s {agent} from {brokerage}. Prices in your preferred area have moved recently — would you like an update?');
  end if;
  insert into public.org_admin (org_id) values (p_org) on conflict do nothing;
end $$;

-- ---------------------------------------------------------------- org guard
create or replace function private.orgs_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.status, new.seat_limit, new.valid_until, new.features, new.is_demo)
     is distinct from (old.status, old.seat_limit, old.valid_until, old.features, old.is_demo)
     and auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'Only Connex can change workspace access settings' using errcode = '42501';
  end if;
  if new.settings is distinct from old.settings or new.name is distinct from old.name
     or new.timezone is distinct from old.timezone or new.currency is distinct from old.currency then
    if auth.uid() is not null then
      perform private.audit(new.id, 'settings.change', 'org', new.id::text,
        jsonb_build_object('before', jsonb_build_object('name', old.name, 'timezone', old.timezone, 'currency', old.currency, 'settings', old.settings),
                           'after', jsonb_build_object('name', new.name, 'timezone', new.timezone, 'currency', new.currency, 'settings', new.settings)));
    end if;
  end if;
  return new;
end $$;
create trigger orgs_guard before update on public.orgs for each row execute function private.orgs_guard();

-- ---------------------------------------------------------------- membership guard (seats, last owner, audit)
create or replace function private.memberships_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_limit int; v_active int; v_owners int;
begin
  if tg_op = 'UPDATE' and (new.org_id <> old.org_id or new.user_id <> old.user_id) then
    raise exception 'Membership org/user cannot change' using errcode = '42501';
  end if;
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    select seat_limit into v_limit from public.orgs where id = new.org_id;
    select count(*) into v_active from public.memberships where org_id = new.org_id and status = 'active' and id <> new.id;
    if v_limit is not null and v_active >= v_limit then
      raise exception 'Seat limit reached — contact Connex' using errcode = 'P0001', hint = 'seat_limit';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.role = 'owner' and (new.role <> 'owner' or new.status <> 'active') then
    select count(*) into v_owners from public.memberships where org_id = new.org_id and role = 'owner' and status = 'active' and id <> new.id;
    if v_owners = 0 then
      raise exception 'A workspace needs at least one active owner' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.user_id = auth.uid() and new.role <> old.role then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.role <> old.role then
    perform private.audit(new.org_id, 'role.change', 'membership', new.user_id::text, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status then
    perform private.audit(new.org_id, case when new.status = 'active' then 'member.activate' else 'member.deactivate' end, 'membership', new.user_id::text, null);
  end if;
  return new;
end $$;
create trigger memberships_guard before insert or update on public.memberships for each row execute function private.memberships_guard();

-- ---------------------------------------------------------------- lead guard
create or replace function private.leads_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_kind text; v_stage_org uuid; v_uid uuid := auth.uid(); v_pool boolean;
begin
  select kind, org_id into v_kind, v_stage_org from public.pipeline_stages where id = new.stage_id;
  if v_stage_org is distinct from new.org_id then
    raise exception 'Stage does not belong to this workspace' using errcode = '23514';
  end if;
  if new.source_id is not null and not exists (select 1 from public.lead_sources where id = new.source_id and org_id = new.org_id) then
    raise exception 'Source does not belong to this workspace' using errcode = '23514';
  end if;
  if new.owner_id is not null and not exists (select 1 from public.memberships where org_id = new.org_id and user_id = new.owner_id) then
    raise exception 'Owner is not a member of this workspace' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, v_uid);
    if new.duplicate_of is not null and v_uid is not null and not public.has_permission(new.org_id, 'leads', 'create_duplicate') then
      raise exception 'Only owners and managers can create a duplicate lead' using errcode = '42501';
    end if;
  else
    if new.org_id <> old.org_id then raise exception 'Lead workspace cannot change' using errcode = '42501'; end if;
    if new.owner_id is distinct from old.owner_id and v_uid is not null then
      v_pool := coalesce((public.org_setting(new.org_id, 'shared_pool'))::boolean, false);
      if not public.has_permission(new.org_id, 'leads', 'assign')
         and not (old.owner_id is null and new.owner_id = v_uid and v_pool) then
        raise exception 'You cannot reassign this lead' using errcode = '42501';
      end if;
      perform private.audit(new.org_id, 'lead.reassign', 'lead', new.id::text, jsonb_build_object('from', old.owner_id, 'to', new.owner_id));
    end if;
    if new.deleted_at is not null and old.deleted_at is null then
      if v_uid is not null and not public.has_permission(new.org_id, 'leads', 'delete') then
        raise exception 'You cannot delete this lead' using errcode = '42501';
      end if;
      perform private.audit(new.org_id, 'lead.delete', 'lead', new.id::text, null);
    end if;
    if new.consent_status is distinct from old.consent_status then
      perform private.audit(new.org_id, 'consent.change', 'lead', new.id::text, jsonb_build_object('from', old.consent_status, 'to', new.consent_status));
    end if;
  end if;

  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    if v_kind = 'won' then
      if new.won_price is null or new.won_property_type is null or new.won_location_id is null or new.won_at is null then
        raise exception 'Closing details required: agreed price, property type, location and date' using errcode = '23514', hint = 'won_fields';
      end if;
    elsif v_kind = 'lost' then
      if new.lost_reason_id is null then
        raise exception 'A lost reason is required' using errcode = '23514', hint = 'lost_reason';
      end if;
    end if;
    new.dormant_since := case when v_kind = 'dormant' then coalesce(new.dormant_since, now()) else null end;
    if v_kind <> 'dormant' then new.revive_at := null; end if;
  end if;
  if new.won_location_id is not null and not exists (select 1 from public.locations where id = new.won_location_id and org_id = new.org_id) then
    raise exception 'Location does not belong to this workspace' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger leads_guard before insert or update on public.leads for each row execute function private.leads_guard();

-- after: stage history, notifications, webhooks
create or replace function private.leads_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_from uuid; v_reason text := nullif(current_setting('connex.stage_reason', true), '');
begin
  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    v_from := case when tg_op = 'INSERT' then null else old.stage_id end;
    insert into public.stage_history (org_id, lead_id, from_stage_id, to_stage_id, changed_by, changed_at, reason)
    values (new.org_id, new.id, v_from, new.stage_id, auth.uid(),
            case when tg_op = 'INSERT' then new.created_at else now() end, v_reason);
    if tg_op = 'UPDATE' then
      perform private.audit(new.org_id, 'stage.change', 'lead', new.id::text, jsonb_build_object('from', old.stage_id, 'to', new.stage_id, 'reason', v_reason));
      perform private.enqueue_webhook(new.org_id, 'stage.changed', jsonb_build_object(
        'lead_id', new.id, 'from', (select key from public.pipeline_stages where id = old.stage_id),
        'to', (select key from public.pipeline_stages where id = new.stage_id), 'changed_at', now()));
    end if;
  end if;
  if tg_op = 'INSERT' then
    perform private.enqueue_webhook(new.org_id, 'lead.created', jsonb_build_object(
      'lead_id', new.id, 'name', new.name, 'phone', new.phone_e164, 'email', new.email,
      'source', (select name from public.lead_sources where id = new.source_id), 'created_at', new.created_at));
  end if;
  if new.owner_id is not null and new.owner_id is distinct from auth.uid() and new.deleted_at is null
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) and new.import_id is null then
    insert into public.notifications (org_id, user_id, kind, title, body, link)
    values (new.org_id, new.owner_id, 'lead_assigned', 'New lead assigned: ' || new.name, null, '/app/leads/' || new.id);
  end if;
  return null;
end $$;

-- webhook enqueue (dispatch lives in the jobs migration)
create or replace function private.enqueue_webhook(p_org uuid, p_event text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.webhook_deliveries (org_id, webhook_id, event, payload)
  select w.org_id, w.id, p_event, jsonb_build_object('event', p_event, 'org_id', p_org, 'data', p_data, 'sent_at', now())
  from public.webhooks w where w.org_id = p_org and w.active and p_event = any (w.events);
$$;

create trigger leads_after after insert or update on public.leads for each row execute function private.leads_after();

-- ---------------------------------------------------------------- rival guard
create or replace function private.rivals_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orgs; v_cap int; v_count int;
begin
  select * into o from public.orgs where id = new.org_id;
  if new.observed_at > (now() at time zone o.timezone)::date then
    raise exception 'Date seen cannot be in the future' using errcode = '23514';
  end if;
  if new.currency = 'INR' and (new.price < 10000000 or new.price > 500000000000) then
    raise exception 'Price must be between ₹1 L and ₹500 Cr' using errcode = '23514';
  end if;
  if new.source_type = 'portal_manual' and (tg_op = 'INSERT' or old.source_type <> 'portal_manual') then
    if o.country <> 'IN' or not coalesce((o.features ->> 'portal_manual_allowed')::boolean, false)
       or not coalesce((o.settings ->> 'portal_manual_enabled')::boolean, false)
       or (o.settings ->> 'portal_manual_accepted_at') is null then
      raise exception 'The "portal (manual)" source is not enabled for this workspace' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    v_cap := nullif(o.features ->> 'rival_entries_cap', '')::int;
    if v_cap is not null then
      select count(*) into v_count from public.rival_listings where org_id = new.org_id and deleted_at is null;
      if v_count >= v_cap then
        raise exception 'Rival entry limit (%) reached — contact Connex', v_cap using errcode = 'P0001';
      end if;
    end if;
  else
    if new.org_id <> old.org_id then raise exception 'Workspace cannot change' using errcode = '42501'; end if;
    if new.deleted_at is not null and old.deleted_at is null then
      perform private.audit(new.org_id, 'rival.remove', 'rival_listing', new.id::text, jsonb_build_object('reason', new.removed_reason));
    end if;
  end if;
  return new;
end $$;
create trigger rivals_guard before insert or update on public.rival_listings for each row execute function private.rivals_guard();

-- ---------------------------------------------------------------- consents
create or replace function private.consents_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  select case when exists (select 1 from public.consents c where c.lead_id = new.lead_id and c.withdrawn_at is not null
                            and not exists (select 1 from public.consents c2 where c2.lead_id = new.lead_id and c2.given_at > c.withdrawn_at and c2.withdrawn_at is null))
              then 'withdrawn'
              when exists (select 1 from public.consents c where c.lead_id = new.lead_id and c.withdrawn_at is null) then 'given'
              else 'none' end into v_status;
  update public.leads set consent_status = v_status where id = new.lead_id and consent_status is distinct from v_status;
  return null;
end $$;
create trigger consents_after after insert or update on public.consents for each row execute function private.consents_after();

create or replace function private.consents_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- only the withdrawal timestamp may change on an existing consent record
  if (new.lead_id, new.org_id, new.purpose, new.channel, new.text_version, new.given_at)
     is distinct from (old.lead_id, old.org_id, old.purpose, old.channel, old.text_version, old.given_at) then
    raise exception 'Consent records are immutable; record a new one instead' using errcode = '42501';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'Consent already withdrawn' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger consents_guard before update on public.consents for each row execute function private.consents_guard();

-- ---------------------------------------------------------------- profile guard
create or replace function private.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (new.email is distinct from old.email or new.must_change_password is distinct from old.must_change_password) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function private.profiles_guard();

-- ---------------------------------------------------------------- core RPCs
-- Atomic contact logging. p_id is a client-generated UUID => idempotent (offline queue safe).
create or replace function public.log_contact_event(
  p_id uuid, p_lead_id uuid, p_channel text, p_outcome text default null, p_note text default null,
  p_next_followup_at timestamptz default null, p_is_hot boolean default null,
  p_stage_id uuid default null, p_stage_payload jsonb default '{}'::jsonb,
  p_occurred_at timestamptz default null, p_corrects_event_id uuid default null,
  p_followup_type text default 'call'
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_lead public.leads; v_event public.contact_events; v_org public.orgs; v_uid uuid := auth.uid();
  v_at timestamptz := least(coalesce(p_occurred_at, now()), now());
  v_is_contact boolean := p_channel <> 'note';
  v_new_stage uuid; v_stage_key text; v_contacted uuid; v_assignee uuid;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into v_event from public.contact_events where id = p_id;
  if found then
    return jsonb_build_object('event', to_jsonb(v_event), 'duplicate', true);
  end if;

  select * into v_lead from public.leads where id = p_lead_id and deleted_at is null for update;
  if not found or not public.can_write_lead(p_lead_id) then
    raise exception 'Lead not found or read-only' using errcode = '42501';
  end if;
  select * into v_org from public.orgs where id = v_lead.org_id;

  if p_corrects_event_id is not null and not exists (select 1 from public.contact_events where id = p_corrects_event_id and lead_id = p_lead_id) then
    raise exception 'Corrected entry must belong to the same lead' using errcode = '23514';
  end if;
  if p_channel = 'whatsapp' and v_lead.consent_status = 'withdrawn' and p_outcome in ('message_sent') then
    raise exception 'Consent withdrawn — messaging is blocked for this lead' using errcode = '42501';
  end if;

  insert into public.contact_events (id, org_id, lead_id, user_id, channel, outcome, note, occurred_at, corrects_event_id)
  values (p_id, v_lead.org_id, p_lead_id, v_uid, p_channel, p_outcome, nullif(btrim(p_note), ''), v_at, p_corrects_event_id)
  returning * into v_event;

  -- stage: explicit change wins; otherwise auto-move New -> Contacted on first real contact
  select key into v_stage_key from public.pipeline_stages where id = v_lead.stage_id;
  v_new_stage := p_stage_id;
  if v_new_stage is null and v_is_contact and v_stage_key = 'new'
     and coalesce((v_org.settings ->> 'auto_stage_on_contact')::boolean, true) then
    select id into v_contacted from public.pipeline_stages where org_id = v_lead.org_id and key = 'contacted';
    v_new_stage := v_contacted;
  end if;
  if v_new_stage is not null and v_new_stage <> v_lead.stage_id then
    perform set_config('connex.stage_reason', coalesce(p_stage_payload ->> 'reason', case when p_stage_id is null then 'auto: first contact' end, ''), true);
  end if;

  update public.leads set
    last_contacted_at = case when v_is_contact then greatest(coalesce(last_contacted_at, v_at), v_at) else last_contacted_at end,
    last_contacted_by = case when v_is_contact and (last_contacted_at is null or v_at >= last_contacted_at) then v_uid else last_contacted_by end,
    first_response_at = case when v_is_contact and first_response_at is null then v_at else first_response_at end,
    is_hot = coalesce(p_is_hot, is_hot),
    is_invalid = case when p_outcome = 'wrong_number' and coalesce((p_stage_payload ->> 'mark_invalid')::boolean, false) then true else is_invalid end,
    stage_id = coalesce(v_new_stage, stage_id),
    lost_reason_id = coalesce(nullif(p_stage_payload ->> 'lost_reason_id', '')::uuid, lost_reason_id),
    lost_note = coalesce(nullif(p_stage_payload ->> 'lost_note', ''), lost_note),
    revive_at = coalesce(nullif(p_stage_payload ->> 'revive_at', '')::date, revive_at),
    won_price = coalesce(nullif(p_stage_payload ->> 'won_price', '')::bigint, won_price),
    won_listed_price = coalesce(nullif(p_stage_payload ->> 'won_listed_price', '')::bigint, won_listed_price),
    won_property_type = coalesce(nullif(p_stage_payload ->> 'won_property_type', ''), won_property_type),
    won_location_id = coalesce(nullif(p_stage_payload ->> 'won_location_id', '')::uuid, won_location_id),
    won_at = coalesce(nullif(p_stage_payload ->> 'won_at', '')::date, won_at),
    next_followup_at = case when p_next_followup_at is not null then p_next_followup_at else next_followup_at end
  where id = p_lead_id;
  perform set_config('connex.stage_reason', '', true);

  if p_next_followup_at is not null then
    update public.tasks set status = 'cancelled', updated_at = now()
     where lead_id = p_lead_id and kind = 'followup' and status = 'open';
    v_assignee := coalesce(v_lead.owner_id, v_uid);
    if v_assignee <> v_uid and not public.has_permission(v_lead.org_id, 'leads', 'assign') then v_assignee := v_uid; end if;
    insert into public.tasks (org_id, lead_id, assignee_id, type, title, due_at, kind, created_by)
    values (v_lead.org_id, p_lead_id, v_assignee, coalesce(p_followup_type, 'call'), 'Follow up with ' || v_lead.name, p_next_followup_at, 'followup', v_uid);
  end if;

  return jsonb_build_object('event', to_jsonb(v_event), 'duplicate', false);
end $$;

-- Stage change with validation (also enforced by trigger) + optimistic concurrency.
create or replace function public.change_stage(p_lead_id uuid, p_stage_id uuid, p_payload jsonb default '{}'::jsonb,
                                               p_expected_updated_at timestamptz default null) returns public.leads
language plpgsql security invoker set search_path = '' as $$
declare v_lead public.leads;
begin
  select * into v_lead from public.leads where id = p_lead_id and deleted_at is null for update;
  if not found then raise exception 'Lead not found' using errcode = 'P0002'; end if;
  if p_expected_updated_at is not null and date_trunc('milliseconds', v_lead.updated_at) <> date_trunc('milliseconds', p_expected_updated_at) then
    raise exception 'This lead changed, reload' using errcode = '40001', hint = 'conflict';
  end if;
  perform set_config('connex.stage_reason', coalesce(p_payload ->> 'reason', ''), true);
  update public.leads set
    stage_id = p_stage_id,
    lost_reason_id = case when p_payload ? 'lost_reason_id' then nullif(p_payload ->> 'lost_reason_id', '')::uuid else lost_reason_id end,
    lost_note = case when p_payload ? 'lost_note' then nullif(p_payload ->> 'lost_note', '') else lost_note end,
    revive_at = case when p_payload ? 'revive_at' then nullif(p_payload ->> 'revive_at', '')::date else revive_at end,
    won_price = case when p_payload ? 'won_price' then nullif(p_payload ->> 'won_price', '')::bigint else won_price end,
    won_listed_price = case when p_payload ? 'won_listed_price' then nullif(p_payload ->> 'won_listed_price', '')::bigint else won_listed_price end,
    won_property_type = case when p_payload ? 'won_property_type' then nullif(p_payload ->> 'won_property_type', '') else won_property_type end,
    won_location_id = case when p_payload ? 'won_location_id' then nullif(p_payload ->> 'won_location_id', '')::uuid else won_location_id end,
    won_at = case when p_payload ? 'won_at' then nullif(p_payload ->> 'won_at', '')::date else won_at end
  where id = p_lead_id
  returning * into v_lead;
  perform set_config('connex.stage_reason', '', true);
  if v_lead.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return v_lead;
end $$;

-- Duplicate lookup that works even when the caller cannot see the other lead (agents).
create or replace function public.find_duplicate(p_org uuid, p_phone text, p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  if not public.is_member(p_org) then return null; end if;
  select l.id, l.name, l.owner_id, l.last_contacted_at, s.label as stage_label, s.key as stage_key,
         coalesce(nullif(p.name, ''), p.email) as owner_name
    into r
    from public.leads l join public.pipeline_stages s on s.id = l.stage_id
    left join public.profiles p on p.id = l.owner_id
   where l.org_id = p_org and l.phone_e164 = p_phone and l.deleted_at is null and l.duplicate_of is null
     and (p_exclude is null or l.id <> p_exclude)
   limit 1;
  if r.id is null then return null; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'owner_name', r.owner_name, 'stage_label', r.stage_label,
    'stage_key', r.stage_key, 'last_contacted_at', r.last_contacted_at,
    'can_open', public.can_view_lead_row(p_org, r.owner_id),
    'can_merge', public.has_permission(p_org, 'leads', 'assign'),
    'can_create_anyway', public.has_permission(p_org, 'leads', 'create_duplicate'));
end $$;

-- Merge p_source into p_target. Children move; target keeps earliest created date; audited.
create or replace function public.merge_leads(p_target uuid, p_source uuid) returns public.leads
language plpgsql security definer set search_path = '' as $$
declare t public.leads; s public.leads;
begin
  select * into t from public.leads where id = p_target and deleted_at is null for update;
  select * into s from public.leads where id = p_source and deleted_at is null for update;
  if t.id is null or s.id is null or t.org_id <> s.org_id or t.id = s.id then
    raise exception 'Leads not found' using errcode = 'P0002';
  end if;
  if not public.has_permission(t.org_id, 'leads', 'assign') or not public.org_writable(t.org_id) then
    raise exception 'Only owners and managers can merge leads' using errcode = '42501';
  end if;
  update public.contact_events set lead_id = t.id where lead_id = s.id;
  update public.tasks set lead_id = t.id where lead_id = s.id;
  update public.site_visits set lead_id = t.id where lead_id = s.id;
  update public.consents set lead_id = t.id where lead_id = s.id;
  update public.quotes set lead_id = t.id where lead_id = s.id;
  update public.stage_history set lead_id = t.id where lead_id = s.id;
  update public.leads set deleted_at = now(), duplicate_of = t.id where id = s.id;
  update public.leads set
    created_at = least(t.created_at, s.created_at),
    email = coalesce(t.email, s.email),
    alt_phone_e164 = coalesce(t.alt_phone_e164, case when s.phone_e164 <> t.phone_e164 then s.phone_e164 else s.alt_phone_e164 end),
    source_id = coalesce(t.source_id, s.source_id),
    purpose = coalesce(t.purpose, s.purpose),
    property_type = coalesce(t.property_type, s.property_type),
    bhk = coalesce(t.bhk, s.bhk),
    budget_min = coalesce(t.budget_min, s.budget_min),
    budget_max = coalesce(t.budget_max, s.budget_max),
    timeline = coalesce(t.timeline, s.timeline),
    preferred_location_ids = array(select distinct unnest(t.preferred_location_ids || s.preferred_location_ids)),
    tags = array(select distinct unnest(t.tags || s.tags)),
    notes = nullif(concat_ws(E'\n\n', t.notes, s.notes), ''),
    is_hot = t.is_hot or s.is_hot,
    first_response_at = least(t.first_response_at, s.first_response_at),
    last_contacted_at = greatest(t.last_contacted_at, s.last_contacted_at)
  where id = t.id returning * into t;
  perform private.audit(t.org_id, 'lead.merge', 'lead', t.id::text, jsonb_build_object('merged', s.id));
  return t;
end $$;

-- Bulk actions (owner/manager). Returns affected count.
create or replace function public.bulk_update_leads(p_org uuid, p_ids uuid[], p_action text, p_value jsonb default '{}'::jsonb)
returns int language plpgsql security invoker set search_path = '' as $$
declare v_count int; v_kind text;
begin
  if not public.has_permission(p_org, 'leads', 'bulk') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if array_length(p_ids, 1) > 1000 then raise exception 'Too many leads selected (max 1000)' using errcode = '22023'; end if;
  if p_action = 'assign' then
    update public.leads set owner_id = nullif(p_value ->> 'owner_id', '')::uuid where org_id = p_org and id = any (p_ids) and deleted_at is null;
  elsif p_action = 'stage' then
    select kind into v_kind from public.pipeline_stages where id = (p_value ->> 'stage_id')::uuid and org_id = p_org;
    if v_kind = 'won' then raise exception 'Mark leads Won one at a time (closing details required)' using errcode = '22023'; end if;
    perform set_config('connex.stage_reason', coalesce(p_value ->> 'reason', 'bulk'), true);
    update public.leads set stage_id = (p_value ->> 'stage_id')::uuid,
      lost_reason_id = case when v_kind = 'lost' then (p_value ->> 'lost_reason_id')::uuid else lost_reason_id end
     where org_id = p_org and id = any (p_ids) and deleted_at is null and stage_id <> (p_value ->> 'stage_id')::uuid;
    perform set_config('connex.stage_reason', '', true);
  elsif p_action = 'add_tag' then
    update public.leads set tags = array(select distinct unnest(tags || array[p_value ->> 'tag']))
     where org_id = p_org and id = any (p_ids) and deleted_at is null;
  elsif p_action = 'hot' then
    update public.leads set is_hot = (p_value ->> 'is_hot')::boolean where org_id = p_org and id = any (p_ids) and deleted_at is null;
  elsif p_action = 'delete' then
    update public.leads set deleted_at = now() where org_id = p_org and id = any (p_ids) and deleted_at is null;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function public.log_export(p_org uuid, p_kind text, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.has_permission(p_org, 'leads', 'export') or public.has_permission(p_org, 'data', 'manage') or public.has_permission(p_org, 'reports', 'team')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.audit(p_org, 'export', p_kind, null, jsonb_build_object('rows', p_rows));
end $$;

-- ---------------------------------------------------------------- rate limiting (no Redis)
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); v_count int;
begin
  if char_length(p_key) > 200 then return false; end if;
  insert into public.rate_limits (key, window_start, count) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
  return v_count <= p_max;
end $$;

-- ---------------------------------------------------------------- auth helpers
-- Creates a confirmed email/password auth user directly (no service key / email provider needed).
create or replace function private.create_auth_user(p_email text, p_password text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(btrim(p_email));
begin
  if char_length(p_password) < 10 then raise exception 'Password must be at least 10 characters' using errcode = '22023'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Invalid email' using errcode = '22023'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'A user with this email already exists' using errcode = '23505', hint = 'email_exists';
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());
  return v_id;
end $$;

create or replace function private.set_auth_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(p_password) < 10 then raise exception 'Password must be at least 10 characters' using errcode = '22023'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  update public.profiles set must_change_password = true where id = p_user;
end $$;

-- profile row for every auth user
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name) values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Everything the app shell needs about the caller (includes suspended/expired orgs so the UI can explain).
create or replace function public.my_workspaces() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'is_platform_admin', public.is_platform_admin(),
    'profile', (select jsonb_build_object('name', p.name, 'email', p.email, 'phone', p.phone, 'must_change_password', p.must_change_password)
                from public.profiles p where p.id = auth.uid()),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object(
        'org_id', o.id, 'name', o.name, 'role', m.role, 'status', o.status, 'valid_until', o.valid_until,
        'expired', (o.status = 'expired' or (o.valid_until is not null and o.valid_until < (now() at time zone o.timezone)::date)),
        'onboarding_completed', o.onboarding_completed_at is not null, 'onboarding_step', o.onboarding_step,
        'timezone', o.timezone, 'currency', o.currency, 'country', o.country, 'city', o.city, 'is_demo', o.is_demo,
        'settings', o.settings, 'features', o.features, 'seat_limit', o.seat_limit, 'logo_data_url', o.logo_data_url
      ) order by o.name)
      from public.memberships m join public.orgs o on o.id = m.org_id
      where m.user_id = auth.uid() and m.status = 'active'), '[]'::jsonb));
$$;

create or replace function public.mark_password_changed() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set must_change_password = false where id = auth.uid();
end $$;

create or replace function public.record_login() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select org_id from public.memberships where user_id = auth.uid() and status = 'active' loop
    perform private.audit(r.org_id, 'auth.login', 'user', auth.uid()::text, null);
    update public.orgs set last_active_at = now() where id = r.org_id;
  end loop;
end $$;

-- Called (anonymously) after a failed password attempt. Throttled; audits only for real users.
create or replace function public.record_failed_login(p_email text, p_client text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; r record; v_ok boolean;
begin
  v_ok := public.check_rate_limit('login:' || lower(btrim(p_email)), 10, 900)
      and public.check_rate_limit('login-ip:' || coalesce(p_client, '-'), 30, 900);
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is not null then
    for r in select org_id from public.memberships where user_id = v_uid and status = 'active' loop
      insert into public.audit_log (org_id, actor_id, actor_label, action, entity, entity_id)
      values (r.org_id, v_uid, lower(btrim(p_email)), 'auth.failed_login', 'user', v_uid::text);
    end loop;
  end if;
  return v_ok;
end $$;

-- Pre-login throttle check (does not consume a slot).
create or replace function public.login_allowed(p_email text, p_client text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(count) from public.rate_limits where key = 'login:' || lower(btrim(p_email)) and window_start > now() - interval '15 minutes'), 0) < 10
     and coalesce((select sum(count) from public.rate_limits where key = 'login-ip:' || coalesce(p_client, '-') and window_start > now() - interval '15 minutes'), 0) < 30;
$$;

-- Workspace status for a login attempt (lets the login page explain "paused").
create or replace function public.workspace_status_for_login() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_platform_admin() then 'admin'
    when exists (select 1 from public.memberships m join public.orgs o on o.id = m.org_id
                 where m.user_id = auth.uid() and m.status = 'active' and o.status <> 'suspended') then 'ok'
    when exists (select 1 from public.memberships m join public.orgs o on o.id = m.org_id
                 where m.user_id = auth.uid() and m.status = 'active' and o.status = 'suspended') then 'suspended'
    else 'no_workspace' end;
$$;

-- ---------------------------------------------------------------- team management
create or replace function public.create_member(p_org uuid, p_email text, p_name text, p_role text, p_temp_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_existing boolean := false;
begin
  if not public.has_permission(p_org, 'team', 'manage') or not public.org_writable(p_org) then
    raise exception 'Only the workspace owner can invite people' using errcode = '42501';
  end if;
  if p_role not in ('owner','manager','agent') then raise exception 'Invalid role' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Name is required' using errcode = '22023'; end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    v_uid := private.create_auth_user(p_email, p_temp_password);
    update public.profiles set name = btrim(p_name), must_change_password = true where id = v_uid;
  else
    v_existing := true;
    if exists (select 1 from public.memberships where org_id = p_org and user_id = v_uid) then
      raise exception 'This person is already in the workspace' using errcode = '23505';
    end if;
  end if;
  insert into public.memberships (org_id, user_id, role) values (p_org, v_uid, p_role);
  perform private.audit(p_org, 'member.invite', 'membership', v_uid::text, jsonb_build_object('role', p_role, 'email', lower(btrim(p_email))));
  return jsonb_build_object('user_id', v_uid, 'existing_user', v_existing);
end $$;

create or replace function public.reset_member_password(p_org uuid, p_user uuid, p_temp_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission(p_org, 'team', 'manage') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.memberships where org_id = p_org and user_id = p_user) then
    raise exception 'Not a member of this workspace' using errcode = '42501';
  end if;
  if exists (select 1 from public.platform_admins where user_id = p_user) then raise exception 'Not allowed' using errcode = '42501'; end if;
  -- a user in several workspaces can only be reset by Connex (prevents cross-tenant takeover)
  if (select count(*) from public.memberships where user_id = p_user) > 1 then
    raise exception 'This person belongs to more than one workspace — ask Connex to reset their password' using errcode = '42501';
  end if;
  perform private.set_auth_password(p_user, p_temp_password);
  perform private.audit(p_org, 'member.password_reset', 'membership', p_user::text, null);
end $$;

-- ---------------------------------------------------------------- onboarding
create or replace function public.complete_onboarding(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission(p_org, 'settings', 'update') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.orgs set onboarding_completed_at = coalesce(onboarding_completed_at, now()) where id = p_org;
end $$;

-- function privileges: helpers callable by signed-in users; nothing in private is reachable.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.record_failed_login(text, text) to anon;
grant execute on function public.login_allowed(text, text) to anon;
