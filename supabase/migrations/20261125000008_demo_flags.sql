-- Demo workspaces (is_demo) are never real customers: their seeded users skip the forced password change.
create or replace function private.demo_user_fix() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.orgs where id = new.org_id and is_demo) then
    update public.profiles set must_change_password = false where id = new.user_id;
  end if;
  return null;
end $$;
create trigger memberships_demo_fix after insert on public.memberships for each row execute function private.demo_user_fix();
revoke execute on function private.demo_user_fix() from public, anon, authenticated;
