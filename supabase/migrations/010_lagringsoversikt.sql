-- Lagringsoversikt for administratorer: hvor stor databasen er, og hvor mye som ligger i fillagringen.
-- Gir bare tall (ingen innhold). Kjør i Supabase › SQL Editor.
create or replace function public.storage_usage() returns jsonb
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not (public.is_superadmin() or exists (select 1 from public.memberships where user_id = auth.uid() and role = 'admin')) then
    raise exception 'Bare for administratorer';
  end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', bucket_id, 'files', n, 'bytes', b) order by b desc)
      from (select bucket_id, count(*) as n, coalesce(sum((metadata ->> 'size')::bigint), 0) as b
            from storage.objects group by bucket_id) x), '[]'::jsonb),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object('table', relname, 'bytes', b, 'rows', r) order by b desc)
      from (select c.relname, pg_total_relation_size(c.oid) as b, greatest(c.reltuples, 0)::bigint as r
            from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            where ns.nspname = 'public' and c.relkind = 'r'
            order by 2 desc limit 12) t), '[]'::jsonb),
    'measured_at', now());
end $$;
revoke all on function public.storage_usage() from public, anon;
grant execute on function public.storage_usage() to authenticated;
