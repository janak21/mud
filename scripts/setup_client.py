"""Set up the engine and the GTM app for one client, start to finish. Prints setting names, never key values.

    python3 scripts/setup_client.py --client NAME --project-ref REF --owner owner@client.com   # Supabase Cloud;
        SUPABASE_DB_URL (Session pooler URL) must be in clients/NAME/.env or in the environment
    python3 scripts/setup_client.py --client NAME --local --owner you@company.com   # Supabase on this machine (needs Docker); one client per machine
    python3 scripts/setup_client.py --client NAME --url https://db.client.com --owner ...   # self-hosted Supabase; set
        SETUP_PUBLISHABLE_KEY, SETUP_SECRET_KEY and SUPABASE_DB_URL in the environment first
    python3 scripts/setup_client.py --test

The folder clients/NAME must exist already (/new-client makes it).
Steps: connect and apply migrations, write clients/NAME/.env, clients/NAME/.env.app and app/.env.local, seed the client's
config into Supabase, install the app, check self sign-up is off, create the first Owner, prove the read rules
(scripts/check_rls.py), print how to start.
Safe to run again: migrations and the seed are idempotent, the env files keep every other line, an existing Owner is kept.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import client

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable


def merge_env(text, updates, drop=()):
    """Set KEY=value lines in an env file's text: replace each key where it is, append new keys, remove the `drop` keys,
    keep everything else (comments included)."""
    lines, seen = [], set()
    for line in text.splitlines():
        key = line.split("=", 1)[0].strip()
        live = "=" in line and not line.lstrip().startswith("#")
        if live and key in drop:
            continue
        if live and key in updates:
            line = f"{key}={updates[key]}"
            seen.add(key)
        lines.append(line)
    lines += [f"{k}={v}" for k, v in updates.items() if k not in seen]
    return "\n".join(lines) + "\n"


def db_url_for_ref(db_url, ref):
    """True when a Supabase Cloud connection string points at project `ref` (pooler user or direct host)."""
    u = urllib.parse.urlparse(db_url)
    return urllib.parse.unquote(u.username or "") == f"postgres.{ref}" or (u.hostname or "") == f"db.{ref}.supabase.co"


def moved_project(file_env, db_url, ref):
    """A problem string when the client's key file already points at another Supabase than this run, else None."""
    old_ref = file_env.get("SUPABASE_PROJECT_REF")
    old_host = urllib.parse.urlparse(file_env.get("SUPABASE_URL") or "").hostname or ""
    if file_env.get("SUPABASE_DB_URL") and file_env["SUPABASE_DB_URL"] != db_url:
        return "SUPABASE_DB_URL"
    if old_ref and old_ref != ref:
        return "SUPABASE_PROJECT_REF"
    if old_host.endswith(".supabase.co") and old_host != f"{ref}.supabase.co":
        return "SUPABASE_URL"
    return None


def write_private(path, text):
    """Write a file that holds keys: mode 0o600 from the first byte."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    path.chmod(0o600)  # an older file keeps its old mode otherwise


def read_env(path):
    env = {}
    for line in path.read_text().splitlines() if path.exists() else []:
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip("'\"")
    return env


def masked(key):
    return any(ch in key for ch in "•*")


def keys_from_api_list(items):
    """`supabase projects api-keys --reveal -o json` -> (publishable, secret)."""
    pick = {k["type"]: k["api_key"] for k in items if k.get("type") in ("publishable", "secret")}
    if set(pick) != {"publishable", "secret"}:
        raise SystemExit("the project has no publishable/secret key pair: create them in the dashboard (Project Settings > API Keys)")
    if masked(pick["secret"]):
        raise SystemExit("the secret key came back masked: update the Supabase CLI so `api-keys --reveal` works")
    return pick["publishable"], pick["secret"]


def keys_from_status(st):
    """`supabase status -o json` -> (url, publishable, secret, db_url). Newer CLIs name the keys PUBLISHABLE/SECRET."""
    pub = st.get("PUBLISHABLE_KEY") or st.get("ANON_KEY")
    sec = st.get("SECRET_KEY") or st.get("SERVICE_ROLE_KEY")
    if not (st.get("API_URL") and pub and sec and st.get("DB_URL")):
        raise SystemExit(f"`supabase status` is missing fields; it returned: {', '.join(sorted(st))}")
    return st["API_URL"], pub, sec, st["DB_URL"]


def signup_disabled(settings):
    return settings.get("disable_signup") is True


def run(cmd, cwd=ROOT, capture=False, env=None):
    """Run a command; with capture=True its output is returned and never printed (it may hold keys)."""
    print("  $", " ".join(str(c) for c in cmd if not str(c).startswith(("postgres://", "postgresql://"))))
    r = subprocess.run(cmd, cwd=cwd, text=True, capture_output=capture, env=env)
    if r.returncode:
        raise SystemExit(f"failed: {cmd[0]} {cmd[1] if len(cmd) > 1 else ''} (exit {r.returncode})"
                         + (f"\n{r.stderr.strip()[-600:]}" if capture and r.stderr else ""))
    return r.stdout if capture else ""


def get_json(url, headers, method="GET", body=None):
    req = urllib.request.Request(url, headers=headers, method=method, data=json.dumps(body).encode() if body else None)
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return json.loads(raw) if raw else None


def app_settings(name, url, pub, sec):
    """The settings the app needs for one client."""
    return {"SUPABASE_URL": url, "SUPABASE_PUBLISHABLE_KEY": pub, "SUPABASE_SECRET_KEY": sec, "MUD_CLIENT": name}


def connect(a, C):
    """Apply migrations; return url, publishable, secret, db_url (or None) and the project ref (cloud only)."""
    if a.project_ref:
        db_url = os.environ.get("SUPABASE_DB_URL") or read_env(C.env_file).get("SUPABASE_DB_URL") or None
        if not db_url:
            raise SystemExit("set SUPABASE_DB_URL (Dashboard > Connect > Session pooler, with the database password) "
                             "in the environment for this run, then run again")
        if not db_url_for_ref(db_url, a.project_ref):
            raise SystemExit(f"SUPABASE_DB_URL (in the environment or clients/{C.name}/.env) belongs to another project, not {a.project_ref}. "
                             "Set the right project's Session pooler URL (Dashboard > Connect), then run again.")
        bad = moved_project(read_env(C.env_file), db_url, a.project_ref)
        if bad:
            raise SystemExit(f"clients/{C.name}/.env has a {bad} for another Supabase than {a.project_ref}. Nothing was changed. "
                             f"To move this client on purpose, edit or remove the SUPABASE_URL, SUPABASE_PROJECT_REF and SUPABASE_DB_URL lines in clients/{C.name}/.env first.")
        run(["supabase", "db", "push", "--db-url", db_url, "--yes"])
        pub, sec = keys_from_api_list(json.loads(run(["supabase", "projects", "api-keys", "--project-ref", a.project_ref, "--reveal", "-o", "json"], capture=True)))
        return f"https://{a.project_ref}.supabase.co", pub, sec, db_url, a.project_ref
    if a.local:
        if not shutil.which("docker"):
            raise SystemExit("--local needs Docker (Docker Desktop on a Mac): install and start it, then run again")
        print("  starting Supabase in Docker (the first start downloads its images and can take several minutes)")
        run(["supabase", "start"], capture=True)  # its output lists the local keys, so it is not shown
        run(["supabase", "db", "push", "--local", "--yes"])
        url, pub, sec, db_url = keys_from_status(json.loads(run(["supabase", "status", "-o", "json"], capture=True)))
        return url, pub, sec, db_url, None
    if not a.url.startswith(("http://", "https://")):
        raise SystemExit(f"--url needs the full address of the Supabase API, for example https://supabase.client.com (got {a.url})")
    pub, sec, db_url = (os.environ.get(k, "").strip() for k in ("SETUP_PUBLISHABLE_KEY", "SETUP_SECRET_KEY", "SUPABASE_DB_URL"))
    if not (pub and sec and db_url):
        raise SystemExit("--url needs SETUP_PUBLISHABLE_KEY, SETUP_SECRET_KEY and SUPABASE_DB_URL in the environment")
    run(["supabase", "db", "push", "--db-url", db_url, "--yes"])
    return a.url.rstrip("/"), pub, sec, db_url, None


def write_settings(C, url, pub, sec, db_url, ref):
    env_path = C.env_file
    base = env_path.read_text() if env_path.exists() else (ROOT / ".env.example").read_text()
    updates = {"SUPABASE_URL": url, "SUPABASE_SERVICE_ROLE_KEY": sec}
    if ref:
        updates["SUPABASE_PROJECT_REF"] = ref
    if db_url:
        updates["SUPABASE_DB_URL"] = db_url
    if env_path.exists() and read_env(env_path).get("SUPABASE_URL") not in (None, "", url):
        backup = C.dir / ".env.bak"  # this run points the engine at another Supabase: keep the old settings
        write_private(backup, env_path.read_text())
        print(f"  clients/{C.name}/.env pointed at another Supabase; the old file is kept as .env.bak")
    write_private(env_path, merge_env(base, updates))
    # no ENGINE_ROOT: the app finds config/ from app/ by default, and the Docker image sets its own (/engine)
    app = app_settings(C.name, url, pub, sec)
    write_private(C.app_env_file, merge_env(C.app_env_file.read_text() if C.app_env_file.exists() else "", app, drop=("ENGINE_ROOT",)))
    local = ROOT / "app" / ".env.local"  # the local app serves this client
    write_private(local, merge_env(local.read_text() if local.exists() else "", app, drop=("ENGINE_ROOT",)))
    print(f"  wrote clients/{C.name}/.env ({', '.join(updates)}), clients/{C.name}/.env.app and app/.env.local ({', '.join(app)})")


def check_signup(url, pub, ref, a_local=False):
    settings = get_json(f"{url}/auth/v1/settings", {"apikey": pub})
    if signup_disabled(settings):
        print("  self sign-up is off")
        return
    # an account-wide token, so it is read from this run's environment only, never from .env
    token = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
    if ref and token:
        get_json(f"https://api.supabase.com/v1/projects/{ref}/config/auth",
                 {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}, "PATCH", {"disable_signup": True})
        for _ in range(6):  # the change can take a few seconds to reach the auth service
            if signup_disabled(get_json(f"{url}/auth/v1/settings", {"apikey": pub})):
                print("  self sign-up turned off")
                return
            time.sleep(2)
    if ref:
        where = ("Supabase dashboard > Authentication > Sign In / Providers: turn off \"Allow new users to sign up\""
                 " (or run again with SUPABASE_ACCESS_TOKEN=<token> set for that run only)")
    elif a_local:
        where = "check `enable_signup = false` under [auth] in supabase/config.toml, then `supabase stop && supabase start`"
    else:
        where = "set GOTRUE_DISABLE_SIGNUP=true for the auth service of the self-hosted Supabase"
    raise SystemExit(f"self sign-up is still on, so anyone with the app's address could make an account. {where}. Then run this again.")


def active_owners(url, sec):
    return get_json(f"{url}/rest/v1/app_users?select=email&role=eq.owner&disabled_at=is.null", {"apikey": sec, "Authorization": f"Bearer {sec}"}) or []


def create_owner(url, sec, email, name=None):
    owners = active_owners(url, sec)
    if owners:
        print(f"  an active Owner exists ({owners[0]['email']}); kept")
        return
    q = urllib.parse.quote(email.strip().lower(), safe="@")
    row = get_json(f"{url}/rest/v1/app_users?select=role,disabled_at&email=eq.{q}", {"apikey": sec, "Authorization": f"Bearer {sec}"})
    if row:
        print(f"  WARNING: {email} is already in the app as {'a turned-off ' if row[0]['disabled_at'] else 'an '}{row[0]['role']}, and there is "
              "no active Owner. Run again with --owner <another email>, or change that person in the database (app_users).")
        return
    run(["npm", "run", "create-owner", "--", email, *([name] if name else [])], cwd=ROOT / "app")  # prints the first password once, in this terminal


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group()
    ap.add_argument("--client", help="the client to set up (a folder in clients/); else MUD_CLIENT")
    mode.add_argument("--project-ref", help="Supabase Cloud project; SUPABASE_DB_URL is needed too")
    mode.add_argument("--local", action="store_true", help="Supabase in Docker; serves one client per machine")
    mode.add_argument("--url", help="self-hosted Supabase API address")
    ap.add_argument("--owner", help="email of the first Owner (skipped when an active Owner exists)")
    ap.add_argument("--owner-name", help="the first Owner's name, shown in the app (an Owner can set it later on the Team page)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return selftest()
    if not (a.project_ref or a.local or a.url):
        ap.error("choose --project-ref REF, --local or --url URL")
    C = client.pick(a.client)
    for tool in ("supabase", "node", "npm"):
        if not shutil.which(tool):
            raise SystemExit(f"{tool} is not installed (see docs/guide.md > Setup)")
    print("1/7 Supabase: connect and apply migrations")
    url, pub, sec, db_url, ref = connect(a, C)
    print("2/7 settings")
    write_settings(C, url, pub, sec, db_url, ref)
    print(f"3/7 seed clients/{C.name}/config into Supabase")
    run([PY, "scripts/seed_from_config.py", "--client", C.name])
    run([PY, "scripts/db.py", "--client", C.name, "apply", str(C.seed)])
    print("4/7 app packages")
    run(["npm", "ci"] if not (ROOT / "app" / "node_modules").exists() else ["npm", "install", "--no-audit", "--no-fund"], cwd=ROOT / "app")
    print("5/7 self sign-up")
    check_signup(url, pub, ref, a_local=a.local)
    print("6/7 first Owner")
    if a.owner:
        create_owner(url, sec, a.owner, a.owner_name)
    elif active_owners(url, sec):
        print("  skipped (no --owner); an active Owner exists")
    else:
        print("  WARNING: there is no Owner yet, so nobody can sign in. Run again with --owner owner@client.com")
    print("7/7 read rules")
    if db_url and shutil.which("psql"):
        run([PY, "scripts/check_rls.py", "--client", C.name, "--fresh"])  # --fresh: a new install has no drafts yet
    else:
        print(f"  skipped: needs psql and SUPABASE_DB_URL in clients/{C.name}/.env (Dashboard > Connect > Session pooler)")
    print(f"\nDone. Start the app for {C.name}:  cd app && npm run local   (http://localhost:3000)\n"
          f"On a server:  MUD_CLIENT={C.name} docker compose up -d --build\n"
          f"On Railway:  one service per client, with the variable MUD_CLIENT={C.name}   (docs/guide.md > Deploy)")


def selftest():
    text = "# keys\nSUPABASE_URL=old\nHISTORY_SINCE=2026-01-01\n#SUPABASE_DB_URL=commented\n"
    out = merge_env(text, {"SUPABASE_URL": "new", "SUPABASE_DB_URL": "pg"})
    assert "SUPABASE_URL=new" in out and "SUPABASE_URL=old" not in out, out
    assert "HISTORY_SINCE=2026-01-01" in out and "# keys" in out and "#SUPABASE_DB_URL=commented" in out, out
    assert out.count("SUPABASE_DB_URL=pg") == 1 and out.endswith("SUPABASE_DB_URL=pg\n"), out
    assert merge_env(out, {"SUPABASE_URL": "new", "SUPABASE_DB_URL": "pg"}) == out  # running again changes nothing
    assert merge_env("", {"A": "1"}) == "A=1\n"
    dropped = merge_env("A=1\nENGINE_ROOT=/x\n# ENGINE_ROOT=kept comment\n", {"A": "2"}, drop=("ENGINE_ROOT",))
    assert dropped == "A=2\n# ENGINE_ROOT=kept comment\n", dropped
    assert db_url_for_ref("postgresql://postgres.abc123:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres", "abc123")
    assert db_url_for_ref("postgresql://postgres:pw@db.abc123.supabase.co:5432/postgres", "abc123")
    assert not db_url_for_ref("postgresql://postgres.other99:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres", "abc123")
    assert keys_from_api_list([{"type": "publishable", "api_key": "p"}, {"type": "secret", "api_key": "s"}, {"type": "legacy", "api_key": "x"}]) == ("p", "s")
    for bad in ([{"type": "publishable", "api_key": "p"}], [{"type": "publishable", "api_key": "p"}, {"type": "secret", "api_key": "sb_secret_••••"}]):
        try:
            keys_from_api_list(bad)
            raise AssertionError("should have stopped")
        except SystemExit:
            pass
    st = {"API_URL": "http://127.0.0.1:54321", "DB_URL": "postgresql://postgres:postgres@127.0.0.1:54322/postgres", "ANON_KEY": "a", "SERVICE_ROLE_KEY": "s"}
    assert keys_from_status(st) == ("http://127.0.0.1:54321", "a", "s", st["DB_URL"])
    assert keys_from_status(st | {"PUBLISHABLE_KEY": "p", "SECRET_KEY": "k"})[1:3] == ("p", "k")
    assert signup_disabled({"disable_signup": True}) and not signup_disabled({"disable_signup": False}) and not signup_disabled({})
    ok = {"SUPABASE_DB_URL": "postgresql://postgres.abc:pw@h:5432/postgres", "SUPABASE_PROJECT_REF": "abc", "SUPABASE_URL": "https://abc.supabase.co"}
    assert moved_project({}, ok["SUPABASE_DB_URL"], "abc") is None and moved_project(ok, ok["SUPABASE_DB_URL"], "abc") is None
    assert "SUPABASE_DB_URL" in moved_project(ok, "postgresql://postgres.abc:other@h:5432/postgres", "abc")
    assert "SUPABASE_PROJECT_REF" in moved_project({"SUPABASE_PROJECT_REF": "old"}, "x", "abc")
    assert "SUPABASE_URL" in moved_project({"SUPABASE_URL": "https://old.supabase.co"}, "x", "abc")
    assert moved_project({"SUPABASE_URL": "http://127.0.0.1:54321"}, "x", "abc") is None  # not a cloud address: no ref to compare
    assert "pw" not in moved_project(ok, "postgresql://postgres.abc:other@h:5432/postgres", "abc")
    assert app_settings("acme","https://x.supabase.co", "pk", "sk") == {
        "SUPABASE_URL": "https://x.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "pk", "SUPABASE_SECRET_KEY": "sk", "MUD_CLIENT": "acme"}
    print("setup self-test ok")


if __name__ == "__main__":
    main()
