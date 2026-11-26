-- Let Connex staff flag a workspace as a demo/sandbox (excluded from customer stats; deletable).
create or replace function public.admin_set_demo(p_org uuid, p_is_demo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.orgs set is_demo = p_is_demo where id = p_org;
  perform private.audit(p_org, 'admin.set_demo', 'org', p_org::text, jsonb_build_object('is_demo', p_is_demo));
end $$;
revoke execute on function public.admin_set_demo(uuid, boolean) from public, anon;
grant execute on function public.admin_set_demo(uuid, boolean) to authenticated;
