-- Cover every foreign key in public with an index (advisor 0001). Idempotent.
do $$
declare r record; v_name text;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname, a.attname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) = 1
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop
    v_name := left(replace(r.tbl::text, 'public.', '') || '_' || r.attname || '_fk_idx', 63);
    execute format('create index if not exists %I on %s (%I)', v_name, r.tbl, r.attname);
  end loop;
end $$;
