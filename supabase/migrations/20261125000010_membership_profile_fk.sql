-- Let PostgREST embed profiles from memberships (profiles.id == auth.users.id).
alter table public.memberships add constraint memberships_user_profile_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
notify pgrst, 'reload schema';
