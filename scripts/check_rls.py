"""Row-level security check for the GTM app: a signed-in person reads campaign data only while listed in app_users
and not disabled, and can write nothing directly.

    python3 scripts/check_rls.py --client NAME          # an install with campaign data
    python3 scripts/check_rls.py --client NAME --fresh  # a new install: no drafts yet

Needs SUPABASE_DB_URL (psql mode of scripts/db.py). Changes nothing: every check runs inside a transaction that is
rolled back, including the test auth user it creates.
"""
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import client  # noqa: E402
import db  # noqa: E402

db.use(client.pick(sys.argv[sys.argv.index("--client") + 1] if "--client" in sys.argv else None))

UID = str(uuid.uuid4())
CLAIMS = '{"sub": "%s", "role": "authenticated"}' % UID
AS_USER = f"set local role authenticated; select set_config('request.jwt.claims', '{CLAIMS}', true);"
SQL = f"""
begin;
insert into auth.users (id, email, aud, role) values ('{UID}', 'rls-check@example.com', 'authenticated', 'authenticated');
{AS_USER}
select 'outsider_companies', count(*) from companies;
reset role;
insert into app_users (email, user_id, role) values ('rls-check@example.com', '{UID}', 'editor');
{AS_USER}
select 'member_companies', count(*) from companies;
select 'member_drafts', count(*) from drafts;
select 'member_export_batches', count(*) from export_batches;
select 'member_app_users', count(*) from app_users;
-- a direct write changes nothing: refused by the table rights (or, on an older grant set, filtered by the read rules)
do $$ declare n int; begin
  update companies set name = name; get diagnostics n = row_count; perform set_config('rls.member_updates', n::text, true);
exception when insufficient_privilege then perform set_config('rls.member_updates', '0', true);
end $$;
select 'member_updates', current_setting('rls.member_updates')::int;
reset role;
update app_users set disabled_at = now() where user_id = '{UID}';
{AS_USER}
select 'disabled_companies', count(*) from companies;
reset role;
insert into app_users (email, role, disabled_at) values ('owner-guard@example.com', 'owner', null);
create temp table owner_guard (blocked int) on commit drop;
do $$ begin
  update app_users set disabled_at = now() where role = 'owner';
exception when raise_exception then
  insert into owner_guard values (1);
end $$;
select 'owner_guard_blocked', count(*) from owner_guard;
-- the server-only functions (export, touch history, pain save) stay closed to the browser's roles
select 'open_server_functions', count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('export_batch', 'linkedin_touches', 'linkedin_keys_for_test', 'client_product', 'save_pain_from_app')
   and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'));
-- ...and the server role can run them (new projects grant nothing by default)
select 'server_role_functions', count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('export_batch', 'linkedin_touches', 'linkedin_keys_for_test', 'client_product', 'save_pain_from_app')
   and has_function_privilege('service_role', p.oid, 'execute');
-- every table has row-level security; a signed-in person can read every table and view (policies pick the rows) and write
-- none; a visitor who is not signed in has no table rights; the server role can write every table
select 'tables_without_rls', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
select 'member_unreadable', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r', 'v') and not has_table_privilege('authenticated', c.oid, 'select')
   and c.relname <> 'v_outreach';  -- counts over past outreach, read with the secret key after a member check
select 'member_writable', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'insert, update, delete');
select 'anon_tables', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r', 'v') and has_table_privilege('anon', c.oid, 'select, insert, update, delete');
select 'server_unwritable', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not has_table_privilege('service_role', c.oid, 'select, insert, update, delete');
rollback;
"""


def run():
    db._check()  # wrong database stops here, before any SQL
    url = db._db_url()
    if not url:
        sys.exit("SUPABASE_DB_URL is not set: this check needs psql mode")
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as f:
        f.write(SQL)
    out = db._psql(url, "-t", "-A", "-F", "|", "-f", f.name)
    return {k: int(v) for k, v in (line.split("|") for line in out.splitlines() if "|" in line)}


if __name__ == "__main__":
    r = run()
    total = int(db.query("select count(*) n from companies")[0]["n"])
    expect = {"outsider_companies": 0, "member_companies": total, "member_app_users": 1, "member_updates": 0, "disabled_companies": 0,
              "owner_guard_blocked": 1, "open_server_functions": 0, "server_role_functions": 5, "tables_without_rls": 0,
              "member_unreadable": 0, "member_writable": 0, "anon_tables": 0, "server_unwritable": 0}
    bad = {k: (r.get(k), v) for k, v in expect.items() if r.get(k) != v}
    assert "--fresh" in sys.argv or r.get("member_drafts", 0) > 0, r  # a new install has no drafts yet
    assert r.get("member_export_batches", -1) >= 0, r
    assert not bad, f"row-level security wrong (got, expected): {bad}"
    print(f"rls check ok: outsider 0, member {total} companies, disabled 0, direct update 0, last Owner kept, server functions closed to the browser and open to the server, table rights as expected")
