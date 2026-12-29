"""Which client a command runs for, and where that client's files live.

Each client is a folder clients/<name>/: config/ (pain library, proof bank, voice rules, exclusions, history, campaigns),
CLAUDE.md (the client's rules), seed.sql (generated), .env (engine keys) and .env.app (app keys). The two key files are
gitignored. Work files go to exports/<name>/ and imports to supabase/imports/<name>/ (both gitignored).

The client comes from --client, else MUD_CLIENT, else the client whose config has the --campaign. There is no default.

    python3 scripts/client.py list      # client names, one per line
    python3 scripts/client.py --test
"""
import os
import re
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")


def names(root=ROOT):
    return sorted(p.parent.name for p in (root / "clients").glob("*/config") if p.is_dir() and NAME.fullmatch(p.parent.name))


def owners(campaign, root=ROOT):
    return [n for n in names(root) if (root / "clients" / n / "config" / "campaigns" / f"{campaign}.yaml").is_file()]


@dataclass(frozen=True)
class Client:
    name: str
    root: Path = ROOT

    @property
    def dir(self): return self.root / "clients" / self.name
    @property
    def config(self): return self.dir / "config"
    @property
    def env_file(self): return self.dir / ".env"
    @property
    def app_env_file(self): return self.dir / ".env.app"
    @property
    def seed(self): return self.dir / "seed.sql"
    @property
    def exports(self): return self.root / "exports" / self.name
    @property
    def imports(self): return self.root / "supabase" / "imports" / self.name

    @property
    def product(self):
        import yaml  # PyYAML, already required by the seed script; the product line may carry a comment
        return str((yaml.safe_load((self.config / "pain_library.yaml").read_text()) or {}).get("product") or "").strip()

    def env(self):
        if not self.env_file.exists():
            sys.exit(f"clients/{self.name}/.env is missing: run python3 scripts/setup_client.py --client {self.name} ...")
        out = {}
        for line in self.env_file.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip("'\"")
        return out


def pick(flag=None, campaign=None, environ=os.environ, root=ROOT):
    """The client for this command. Exits with the reason when it cannot tell."""
    known = names(root)
    name = (flag or environ.get("MUD_CLIENT") or "").strip()
    if campaign:
        own = owners(campaign, root)
        if not own:
            sys.exit(f"no client has config/campaigns/{campaign}.yaml (clients: {', '.join(known) or 'none'})")
        if len(own) > 1:
            sys.exit(f"campaign {campaign} is in more than one client ({', '.join(own)}): slugs must be unique, run check_config.py")
        if name and name != own[0]:
            sys.exit(f"campaign {campaign} belongs to client {own[0]}, not {name}")
        name = own[0]
    if not name:
        sys.exit(f"choose a client: --client <name> or MUD_CLIENT=<name> (clients: {', '.join(known) or 'none'})")
    if name not in known:
        sys.exit(f"unknown client {name!r} (clients: {', '.join(known) or 'none'})")
    return Client(name, root)


def check_stamp(c, stamp):
    """Stop unless the database is this client's. No stamp yet (a new database before its first seed) passes."""
    want = f"product: {c.product}"
    if stamp and stamp != want:
        sys.exit(f"clients/{c.name}/.env points at the database of {stamp.removeprefix('product: ')!r}, not {c.product!r}. "
                 f"Fix the Supabase settings in clients/{c.name}/.env. Nothing was read or written.")


def _test():
    with tempfile.TemporaryDirectory() as t:
        root = Path(t)
        for n, camps in (("acme", ["spring"]), ("beta", ["fall"]), ("_template", ["x"])):
            (root / "clients" / n / "config" / "campaigns").mkdir(parents=True)
            (root / "clients" / n / "config" / "pain_library.yaml").write_text(f"product: {n.title()}   # a comment, as in the real file\n")
            for s in camps:
                (root / "clients" / n / "config" / "campaigns" / f"{s}.yaml").write_text(f"slug: {s}\n")
        (root / "clients" / "Bad Name" / "config").mkdir(parents=True)

        def dies(**kw):
            try:
                pick(root=root, environ=kw.pop("environ", {}), **kw)
            except SystemExit as e:
                return str(e)
            raise AssertionError(f"expected a stop for {kw}")

        assert names(root) == ["acme", "beta"]
        assert "choose a client" in dies() and "acme, beta" in dies()           # never a default
        assert pick("acme", root=root, environ={}).name == "acme"
        assert pick(root=root, environ={"MUD_CLIENT": "beta"}).name == "beta"
        assert pick("acme", root=root, environ={"MUD_CLIENT": "beta"}).name == "acme"  # the flag wins
        assert pick(campaign="fall", root=root, environ={}).name == "beta"      # the campaign names its client
        assert "belongs to client beta" in dies(flag="acme", campaign="fall")
        assert "no client has" in dies(campaign="nope")
        assert "unknown client" in dies(flag="zeta") and "unknown client" in dies(flag="_template")
        c = Client("acme", root)
        assert c.product == "Acme" and c.exports == root / "exports" / "acme" and c.imports == root / "supabase" / "imports" / "acme"
        check_stamp(c, None)
        check_stamp(c, "product: Acme")
        try:
            check_stamp(c, "product: Globex")
            raise AssertionError("a wrong stamp must stop")
        except SystemExit as e:
            assert "'Globex', not 'Acme'" in str(e)
        (root / "clients" / "beta" / "config" / "campaigns" / "spring.yaml").write_text("slug: spring\n")
        assert "more than one client" in dies(campaign="spring")
    print("client self-test ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        _test()
    elif sys.argv[1:] == ["list"]:
        print("\n".join(names()))
    else:
        sys.exit(__doc__)
