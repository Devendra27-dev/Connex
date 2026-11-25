-- Fixes from Supabase security advisors.
alter function private.touch_updated_at() set search_path = '';
alter function private.default_settings() set search_path = '';

-- pg_net must not live in public (functions are in schema "net" either way).
select cron.unschedule('connex-webhooks');
select cron.unschedule('connex-push');
select cron.unschedule('connex-digest-email');
drop extension if exists pg_net;
create extension pg_net with schema extensions;
select cron.schedule('connex-webhooks', '* * * * *', 'select private.dispatch_webhooks()');
select cron.schedule('connex-push', '*/2 * * * *', $c$select private.ping_app('/api/cron/push')$c$);
select cron.schedule('connex-digest-email', '7,37 * * * *', $c$select private.ping_app('/api/cron/digest-email')$c$);

-- Admin/platform-only tables: explicit deny-all for API roles (only SECURITY DEFINER RPCs touch them).
create policy demo_requests_deny on public.demo_requests for all to anon, authenticated using (false) with check (false);
create policy org_admin_deny on public.org_admin for all to anon, authenticated using (false) with check (false);
create policy payments_log_deny on public.payments_log for all to anon, authenticated using (false) with check (false);
create policy rate_limits_deny on public.rate_limits for all to anon, authenticated using (false) with check (false);
create policy takedown_requests_deny on public.takedown_requests for all to anon, authenticated using (false) with check (false);
