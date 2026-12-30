-- Runs last, when the sample data is in. The app then signs in as these two roles and no other:
--   authenticated  the visitor, one listed person (Guest); reads through the same row rules as any client's team
--   demo_server    in place of service_role: reads every table, writes none
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'guest@rotabell.example');
insert into app_users (email, name, user_id, role, must_change_password) values ('guest@rotabell.example', 'Guest', '00000000-0000-4000-8000-000000000001', 'owner', false);

create role demo_server nologin bypassrls;
grant usage on schema public to demo_server;
grant select on all tables in schema public to demo_server;
-- functions: only the two that read. The rest write, and would fail on the missing table rights anyway
revoke execute on all functions in schema public from public, anon;
grant execute on function public.client_product(), public.linkedin_touches(text[]) to demo_server;
grant execute on function public.app_role() to authenticated;
-- the text type that ignores capitals (citext) compares through its own functions: they only read their arguments
do $$
declare f regprocedure;
begin
  for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid = d.refobjid
    where e.extname = 'citext' and d.deptype = 'e' and d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_extension'::regclass
  loop execute format('grant execute on function %s to demo_server, authenticated', f); end loop;
end $$;

create role demo_api login noinherit;
grant demo_server, authenticated, anon to demo_api;

-- The build stops here if any role the app can use may write anything.
do $$
declare bad text;
begin
  select string_agg(r || ' on ' || c.relname, ', ') into bad from pg_class c, unnest(array['demo_server', 'authenticated', 'anon', 'demo_api']) r
    where c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace) and c.relkind in ('r', 'v', 'm', 'p')
      and (has_table_privilege(r, c.oid, 'insert') or has_table_privilege(r, c.oid, 'update') or has_table_privilege(r, c.oid, 'delete') or has_table_privilege(r, c.oid, 'truncate'));
  if bad is not null then raise exception 'the demo is not read only: %', bad; end if;
end $$;
