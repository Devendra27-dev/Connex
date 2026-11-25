-- profiles_guard must only restrict direct API writes, not trusted SECURITY DEFINER RPCs.
-- As an INVOKER trigger, current_user is 'authenticated' for API writes and 'postgres' inside definer RPCs.
create or replace function private.profiles_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.email is distinct from old.email or new.must_change_password is distinct from old.must_change_password) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
