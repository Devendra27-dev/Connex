-- Settings helpers that touch several tables atomically or need a narrower permission than orgs.update.
create or replace function public.merge_locations(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.locations where id = p_from;
  if v_org is null or v_org <> (select org_id from public.locations where id = p_into) or p_from = p_into then
    raise exception 'Locations not found' using errcode = 'P0002';
  end if;
  if not public.has_permission(v_org, 'settings', 'update') or not public.org_writable(v_org) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.rival_listings set location_id = p_into where location_id = p_from;
  update public.site_visits set location_id = p_into where location_id = p_from;
  update public.leads set won_location_id = p_into where won_location_id = p_from;
  update public.leads set preferred_location_ids = array(select distinct unnest(array_replace(preferred_location_ids, p_from, p_into)))
   where p_from = any (preferred_location_ids);
  update public.quotes set location_ids = array(select distinct unnest(array_replace(location_ids, p_from, p_into))) where p_from = any (location_ids);
  update public.locations set deleted_at = now(), merged_into = p_into where id = p_from;
  perform private.audit(v_org, 'settings.location_merge', 'location', p_from::text, jsonb_build_object('into', p_into));
end $$;

create or replace function public.rotate_form_token(p_org uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v text := encode(extensions.gen_random_bytes(12), 'hex');
begin
  if not public.has_permission(p_org, 'form', 'manage') or not public.org_writable(p_org) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.orgs set form_token = v where id = p_org;
  perform private.audit(p_org, 'settings.form_token_rotated', 'org', p_org::text, null);
  return v;
end $$;

-- managers need the form token to show the embed snippet, but cannot read other org settings via update rights
create or replace function public.form_token(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select form_token from public.orgs where id = p_org and public.has_permission(p_org, 'form', 'manage');
$$;

revoke execute on function public.merge_locations(uuid, uuid), public.rotate_form_token(uuid), public.form_token(uuid) from public, anon;
grant execute on function public.merge_locations(uuid, uuid), public.rotate_form_token(uuid), public.form_token(uuid) to authenticated;
