"""Run SQL on one client's Supabase database (SUPABASE_DB_URL in clients/<client>/.env, Dashboard > Connect > Session pooler).

    python3 scripts/db.py --client acme query "select ..."     # JSON rows on stdout
    python3 scripts/db.py --client acme apply clients/acme/seed.sql ...
    python3 scripts/db.py --client acme migrate                 # apply supabase/migrations (supabase db push --db-url)
    python3 scripts/db.py --test
MUD_CLIENT=acme works in place of --client. The password goes to psql through PGPASSWORD, never on the command line.
Before the first statement it checks that the database is this client's (client_product()).
"""
import json
import os
import subprocess
import sys
import urllib.parse
from pathlib import Path

import client

ROOT = client.ROOT
_C = None          # the client, set by use()
_CHECKED = False   # client_product() checked in this process


def use(c):
    global _C, _CHECKED
    _C, _CHECKED = c, False


def _db_url():
    url = _C.env().get("SUPABASE_DB_URL")
    if not url:
        sys.exit(f"SUPABASE_DB_URL is missing from clients/{_C.name}/.env (Dashboard > Connect > Session pooler, with the password)")
    return url


def _sslmode(url):
    """An sslmode in the URL wins (a self-hosted Postgres may have no TLS); else none on this machine, required elsewhere."""
    u = urllib.parse.urlparse(url)
    given = urllib.parse.parse_qs(u.query).get("sslmode")
    if given:
        return given[0]
    return "disable" if u.hostname in ("localhost", "127.0.0.1", "::1", "host.docker.internal") else "require"


def _psql(url, *args):
    u = urllib.parse.urlparse(url)
    env = os.environ | {"PGPASSWORD": urllib.parse.unquote(u.password or ""), "PGSSLMODE": _sslmode(url)}
    cmd = ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-h", u.hostname, "-p", str(u.port or 5432),
           "-U", urllib.parse.unquote(u.username or "postgres"), "-d", u.path.lstrip("/") or "postgres", *args]
    r = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if r.returncode:
        raise RuntimeError(r.stderr.strip()[-800:])
    return r.stdout


def _check():
    global _CHECKED
    if not _CHECKED:
        _CHECKED = True
        out = _psql(_db_url(), "-t", "-A", "-c", "select to_regprocedure('public.client_product()') is not null").strip()
        stamp = _psql(_db_url(), "-t", "-A", "-c", "select public.client_product()").strip() if out == "t" else None
        client.check_stamp(_C, stamp or None)


def query(sql):
    """Rows of a select as a list of dicts. Other statements return []."""
    _check()
    sql, url = sql.strip().rstrip(";"), _db_url()
    if sql.lower().startswith(("select", "with")):
        return json.loads(_psql(url, "-t", "-A", "-c", f"select coalesce(json_agg(t), '[]'::json) from ({sql}) t") or "[]")
    _psql(url, "-c", sql)
    return []


def apply(path):
    _check()
    _psql(_db_url(), "-f", str(path))
    print(f"{Path(path).name}: applied")


def migrate():
    _check()
    r = subprocess.run(["supabase", "db", "push", "--db-url", _db_url(), "--yes"], cwd=ROOT, text=True)
    if r.returncode:
        sys.exit("supabase db push failed")


def main():
    args = sys.argv[1:]
    if args == ["--test"]:
        assert _sslmode("postgresql://u:p@db.example.com:5432/postgres?sslmode=disable") == "disable"
        assert _sslmode("postgresql://u:p@db.example.com:5432/postgres") == "require"
        assert _sslmode("postgresql://postgres:postgres@127.0.0.1:54322/postgres") == "disable"
        versions = [f.name.split("_")[0] for f in (ROOT / "supabase" / "migrations").glob("*.sql")]
        assert len(versions) == len(set(versions)), f"two migrations share a version, so a new database stops halfway: {sorted({v for v in versions if versions.count(v) > 1})}"
        print("db self-test ok")
        return
    flag = None
    if args[:1] == ["--client"] and len(args) > 1:
        flag, args = args[1], args[2:]
    use(client.pick(flag))
    if args[:1] == ["query"] and len(args) == 2:
        print(json.dumps(query(args[1]), indent=1, default=str))
    elif args[:1] == ["apply"] and len(args) > 1:
        for f in args[1:]:
            apply(f)
    elif args == ["migrate"]:
        migrate()
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
