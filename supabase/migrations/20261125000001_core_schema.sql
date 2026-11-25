-- Connex core schema. Multi-tenant: every tenant table carries org_id and has RLS enabled
-- (policies live in 20261125000002_rls.sql). Money = bigint minor units + currency char(3).
-- Phones = E.164 text. Timestamps = timestamptz.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- platform
create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  legal_name text,
  city text,
  country char(2) not null default 'IN',
  timezone text not null default 'Asia/Kolkata',
  currency char(3) not null default 'INR' check (currency in ('INR','USD','GBP')),
  week_start smallint not null default 1 check (week_start between 0 and 6),
  status text not null default 'active' check (status in ('active','suspended','expired')),
  seat_limit int check (seat_limit is null or seat_limit > 0),
  valid_until date,
  features jsonb not null default '{"rival_entries_cap": null, "portal_manual_allowed": false}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  logo_data_url text check (logo_data_url is null or char_length(logo_data_url) < 300000),
  form_token text unique default encode(extensions.gen_random_bytes(12), 'hex'),
  onboarding_step int not null default 0,
  onboarding_completed_at timestamptz,
  is_demo boolean not null default false,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Admin-only data about a customer; never readable by the customer.
create table public.org_admin (
  org_id uuid primary key references public.orgs(id) on delete cascade,
  internal_notes text not null default '',
  updated_at timestamptz not null default now()
);

create table public.payments_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  paid_on date not null,
  amount bigint not null check (amount >= 0),
  currency char(3) not null default 'INR',
  mode text,
  note text check (note is null or char_length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  phone text,
  locale text not null default 'en',
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','agent')),
  status text not null default 'active' check (status in ('active','deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index on public.memberships (user_id) where status = 'active';

-- Global permission matrix (role x resource x action -> scope). Same for every org in V1.
create table public.role_permissions (
  role text not null check (role in ('owner','manager','agent')),
  resource text not null,
  action text not null,
  scope text not null check (scope in ('own','team','all')),
  primary key (role, resource, action)
);

-- ---------------------------------------------------------------- org config
create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  key text not null check (key in ('new','contacted','site_visit','negotiation','won','lost','dormant')),
  label text not null check (char_length(label) between 1 and 40),
  kind text not null check (kind in ('open','won','lost','dormant')),
  position int not null,
  color text not null default '#0A0A0A',
  unique (org_id, key)
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  city text,
  name text not null check (char_length(name) between 1 and 80),
  pincode text,
  merged_into uuid references public.locations(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index locations_org_name_uq on public.locations (org_id, lower(name)) where deleted_at is null;

create table public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  position int not null default 0,
  archived boolean not null default false
);
create unique index lead_sources_org_name_uq on public.lead_sources (org_id, lower(name));

create table public.reasons (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  kind text not null check (kind in ('lost','win')),
  label text not null check (char_length(label) between 1 and 60),
  position int not null default 0,
  archived boolean not null default false
);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 1000),
  language text not null default 'en',
  created_at timestamptz not null default now()
);

create table public.consent_texts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  language text not null default 'en',
  version int not null,
  body text not null check (char_length(body) between 10 and 3000),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (org_id, language, version)
);

-- ---------------------------------------------------------------- leads
create table public.imports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  kind text not null default 'leads' check (kind in ('leads','rivals')),
  filename text,
  mapping jsonb not null default '{}'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','committing','done','undone','failed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  undone_at timestamptz
);

create table public.import_rows (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs(id) on delete cascade,
  import_id uuid not null references public.imports(id) on delete cascade,
  row_number int not null,
  raw jsonb not null,
  error text not null
);
create index on public.import_rows (import_id);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  alt_phone_e164 text check (alt_phone_e164 is null or alt_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source_id uuid references public.lead_sources(id),
  stage_id uuid not null references public.pipeline_stages(id),
  owner_id uuid references auth.users(id),
  is_hot boolean not null default false,
  purpose text check (purpose in ('buy','rent','invest')),
  property_type text check (property_type in ('apartment','independent_house','plot','commercial_shop','commercial_office','other')),
  bhk text check (bhk in ('1','1.5','2','2.5','3','3.5','4','4+')),
  budget_min bigint check (budget_min is null or budget_min >= 0),
  budget_max bigint check (budget_max is null or budget_max >= 0),
  currency char(3) not null default 'INR',
  preferred_location_ids uuid[] not null default '{}',
  timeline text check (timeline in ('immediate','1_3_months','3_6_months','exploring')),
  notes text check (notes is null or char_length(notes) <= 5000),
  tags text[] not null default '{}',
  consent_status text not null default 'none' check (consent_status in ('none','given','withdrawn')),
  is_invalid boolean not null default false,
  first_response_at timestamptz,
  last_contacted_at timestamptz,
  last_contacted_by uuid references auth.users(id),
  next_followup_at timestamptz,
  dormant_since timestamptz,
  revive_at date,
  lost_reason_id uuid references public.reasons(id),
  lost_note text check (lost_note is null or char_length(lost_note) <= 500),
  won_price bigint check (won_price is null or won_price > 0),
  won_listed_price bigint check (won_listed_price is null or won_listed_price > 0),
  won_property_type text,
  won_location_id uuid references public.locations(id),
  won_at date,
  import_id uuid references public.imports(id),
  duplicate_of uuid references public.leads(id),
  custom jsonb not null default '{}'::jsonb,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(phone_e164,'') || ' ' || coalesce(email,'') || ' ' || coalesce(notes,''))
  ) stored,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (budget_min is null or budget_max is null or budget_min <= budget_max)
);
create unique index leads_org_phone_uq on public.leads (org_id, phone_e164) where deleted_at is null and duplicate_of is null;
create index leads_org_phone_idx on public.leads (org_id, phone_e164);
create index leads_org_stage_idx on public.leads (org_id, stage_id) where deleted_at is null;
create index leads_org_owner_stage_idx on public.leads (org_id, owner_id, stage_id) where deleted_at is null;
create index leads_org_followup_idx on public.leads (org_id, next_followup_at) where deleted_at is null;
create index leads_org_lastcontact_idx on public.leads (org_id, last_contacted_at) where deleted_at is null;
create index leads_org_created_idx on public.leads (org_id, created_at desc) where deleted_at is null;
create index leads_search_idx on public.leads using gin (search);
create index leads_name_trgm_idx on public.leads using gin (name extensions.gin_trgm_ops);
create index leads_phone_trgm_idx on public.leads using gin (phone_e164 extensions.gin_trgm_ops);
create index leads_import_idx on public.leads (import_id) where import_id is not null;
create index leads_prefloc_idx on public.leads using gin (preferred_location_ids);

-- The Contact Ledger. Append-only (no UPDATE/DELETE policy for anyone; see rls migration).
create table public.contact_events (
  id uuid primary key default gen_random_uuid(),           -- client-generated = idempotency key
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  user_id uuid references auth.users(id),
  channel text not null check (channel in ('call','whatsapp','sms','email','visit','walkin','note')),
  direction text not null default 'outbound' check (direction in ('outbound','inbound')),
  outcome text check (outcome in ('connected','no_answer','busy','wrong_number','interested','not_interested','visit_booked','callback_requested','message_sent','message_replied','form_submitted')),
  note text check (note is null or char_length(note) <= 1000),
  occurred_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','api','form','import')),
  corrects_event_id uuid references public.contact_events(id),
  created_at timestamptz not null default now()
);
create index contact_events_lead_idx on public.contact_events (lead_id, occurred_at desc);
create index contact_events_org_idx on public.contact_events (org_id, occurred_at desc);
create index contact_events_user_idx on public.contact_events (org_id, user_id, occurred_at desc);

create table public.site_visits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  property_text text not null check (char_length(property_text) between 1 and 200),
  location_id uuid references public.locations(id),
  scheduled_at timestamptz not null,
  agent_id uuid references auth.users(id),
  status text not null default 'scheduled' check (status in ('scheduled','confirmed','visited','no_show','rescheduled','cancelled')),
  outcome_note text check (outcome_note is null or char_length(outcome_note) <= 1000),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index site_visits_org_sched_idx on public.site_visits (org_id, scheduled_at);
create index site_visits_lead_idx on public.site_visits (lead_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  assignee_id uuid references auth.users(id),
  type text not null default 'call' check (type in ('call','whatsapp','visit','other')),
  title text check (title is null or char_length(title) <= 200),
  due_at timestamptz not null,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  kind text not null default 'manual' check (kind in ('manual','followup','visit_reminder')),
  site_visit_id uuid references public.site_visits(id) on delete cascade,
  completed_at timestamptz,
  reminded_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_org_assignee_due_idx on public.tasks (org_id, assignee_id, due_at) where status = 'open';
create index tasks_lead_idx on public.tasks (lead_id);

create table public.stage_history (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_stage_id uuid references public.pipeline_stages(id),
  to_stage_id uuid not null references public.pipeline_stages(id),
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now(),
  reason text
);
create index stage_history_lead_idx on public.stage_history (lead_id, changed_at);
create index stage_history_org_idx on public.stage_history (org_id, changed_at);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  purpose text not null default 'contact_about_property',
  basis text not null default 'consent',
  channel text not null check (channel in ('call','whatsapp','sms','email','web_form','in_person','other')),
  text_version int,
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  evidence text check (evidence is null or char_length(evidence) <= 500),
  recorded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index consents_lead_idx on public.consents (lead_id);

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- market intel
create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  city text,
  notes text check (notes is null or char_length(notes) <= 1000),
  watched boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index agencies_org_name_uq on public.agencies (org_id, lower(name)) where deleted_at is null;
create index agencies_name_trgm_idx on public.agencies using gin (name extensions.gin_trgm_ops);
create index locations_name_trgm_idx on public.locations using gin (name extensions.gin_trgm_ops);

-- Business facts only. Deliberately NO seller/owner name, phone, description, photos or URLs.
create table public.rival_listings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  agency_id uuid not null references public.agencies(id),
  property_type text not null check (property_type in ('apartment','independent_house','plot','commercial_shop','commercial_office','other')),
  bhk text check (bhk in ('1','1.5','2','2.5','3','3.5','4','4+')),
  area_sqft int check (area_sqft is null or area_sqft between 50 and 1000000),
  location_id uuid not null references public.locations(id),
  price bigint not null check (price > 0),
  currency char(3) not null default 'INR',
  observed_at date not null,
  source_type text not null check (source_type in ('own_observation','client_provided','partner','licensed','public_register','portal_manual')),
  source_note text check (source_note is null or char_length(source_note) <= 200),
  status text not null default 'active' check (status in ('active','sold','withdrawn')),
  verified_at timestamptz,
  verified_by uuid references auth.users(id),
  import_id uuid references public.imports(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  removed_reason text
);
create index rival_listings_org_loc_type_idx on public.rival_listings (org_id, location_id, property_type, observed_at desc) where deleted_at is null;
create index rival_listings_org_obs_idx on public.rival_listings (org_id, observed_at desc) where deleted_at is null;
create index rival_listings_agency_idx on public.rival_listings (agency_id);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  property_type text not null,
  bhk text,
  location_ids uuid[] not null default '{}',
  rival_ids uuid[] not null default '{}',
  evidence jsonb not null default '[]'::jsonb,   -- snapshot of included rows at save time
  low bigint, median bigint, high bigint,
  quoted bigint not null check (quoted > 0),
  currency char(3) not null default 'INR',
  notes text check (notes is null or char_length(notes) <= 1000),
  show_lead_name boolean not null default true,
  share_token text unique,
  share_expires_at timestamptz,
  share_revoked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index quotes_lead_idx on public.quotes (lead_id);

-- ---------------------------------------------------------------- comms / integrations
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('lead_assigned','followup_due','form_submitted','import_finished','visit_reminder','system')),
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create unique index notifications_dedupe_uq on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table public.digests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  for_date date not null,
  payload jsonb not null,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, for_date)
);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.webhooks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  url text not null check (url ~ '^https://'),
  events text[] not null default '{lead.created,stage.changed}',
  secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  webhook_id uuid not null references public.webhooks(id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','in_flight','succeeded','failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  net_request_id bigint,
  response_code int,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index webhook_deliveries_due_idx on public.webhook_deliveries (status, next_attempt_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.orgs(id) on delete cascade,
  actor_id uuid,
  actor_label text,
  action text not null,
  entity text,
  entity_id text,
  diff jsonb,
  ip text,
  at timestamptz not null default now()
);
create index audit_log_org_idx on public.audit_log (org_id, at desc);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  type text not null check (type in ('export','erasure','workspace_deletion')),
  status text not null default 'requested' check (status in ('requested','in_progress','completed','rejected')),
  subject text check (subject is null or char_length(subject) <= 300),
  requested_by uuid references auth.users(id),
  requested_at timestamptz not null default now(),
  due_by date not null default (current_date + 30),
  completed_at timestamptz,
  notes text
);

-- ---------------------------------------------------------------- public / platform
create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brokerage text not null,
  city text not null,
  team_size text not null,
  phone text not null,
  best_time text,
  message text,
  consent boolean not null,
  status text not null default 'new' check (status in ('new','contacted','demo_done','won','lost')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.takedown_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text not null,
  agency text,
  details text not null,
  status text not null default 'new' check (status in ('new','in_review','removed','rejected')),
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table private.app_config (
  key text primary key,
  value text not null
);

-- ---------------------------------------------------------------- updated_at
create or replace function private.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['orgs','profiles','memberships','leads','site_visits','tasks','rival_listings','demo_requests','webhook_deliveries','org_admin'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function private.touch_updated_at()', t, t);
  end loop;
end $$;
