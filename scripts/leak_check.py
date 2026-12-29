"""Stops client material from leaving with this repo. Compares it with the private files on this machine.

    python3 scripts/leak_check.py --install <folder> [...]  # once per clone: where the private files are, and the pre-push hook
    python3 scripts/leak_check.py                           # check the files here now
    python3 scripts/leak_check.py --history                 # check every commit of every branch and tag (before going public)
    python3 scripts/leak_check.py --approve                 # after reading the findings: these are fine, do not report them again
    python3 scripts/leak_check.py --test

A private folder holds clients/<name>/ (config and CLAUDE.md) and, when there are any, exports/ and supabase/imports/ (lead
data). This repo's own clients/, exports/ and supabase/imports/ always count too. It looks for:

- names: clients, their customers, people, emails, domains, pains, proof ids, campaigns, and each line of leak-check/terms.txt
- copied text: any 6 words in a row that a client's config or CLAUDE.md also has
- pictures and other files it cannot read: each new one has to be looked at once

The hook checks all that a push would send: every new version of every file, file names, commit messages, authors and branch
names. So a name that a later commit removed still stops the push. It also stops the push when a private folder is missing.
It cannot help with `git push --no-verify`, or with edits made on GitHub itself.

The settings, the approvals (hashes) and terms.txt stay in .git/, never in the repo.
"""
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

import yaml

RUN = 6  # words in a row
MAIL_HOSTS = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "live.com", "proton.me", "protonmail.com", "me.com", "aol.com"}
ADDRESS = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:[\w-]+\.)+[a-z]{2,24}")
PROFILE = re.compile(r"linkedin\.com/in/([\w%-]+)")
SQL_ROW = re.compile(r"insert into historical_touches \(([^)]*)\) values \((.*?)\) on conflict", re.S)
SQL_VALUE = re.compile(r"'((?:[^']|'')*)'|([^,'\s][^,']*)")
HOOK = '#!/bin/sh\n# Installed by scripts/leak_check.py: stops a push that holds client material.\nexec python3 "$(git rev-parse --show-toplevel)/scripts/leak_check.py" --hook "$@"\n'


def words(text):
    text = unicodedata.normalize("NFKD", text.replace("’", "'")).lower()
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", "".join(c for c in text if not unicodedata.combining(c)))


def git(repo, *args, stdin=None, check=True):
    r = subprocess.run(["git", "-C", str(repo), *args], input=stdin, capture_output=True)
    if check and r.returncode:
        sys.exit(f"git {args[0]} failed: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout


# --- what must not leave

class Private:
    """Names as word tuples, addresses as whole tokens, and every 6-word run of the clients' own texts."""

    def __init__(self):
        self.names, self.addresses, self.runs, self.first = {}, {}, {}, {}

    def name(self, kind, *values, least=1):
        for v in values:
            w = tuple(words(str(v or "")))
            if len(w) >= least and len("".join(w)) > 2 and w not in self.names:
                self.names[w] = kind
                self.first.setdefault(w[0], set()).add(len(w))

    def address(self, kind, *values):
        for v in values:
            v = re.sub(r"^(https?://)?(www\.)?", "", str(v or "").strip().lower()).split("/")[0]
            if "." in v and v not in MAIL_HOSTS:
                self.addresses.setdefault(v, kind)

    def text(self, source, text):
        w = words(text)
        for i in range(len(w) - RUN + 1):
            self.runs.setdefault(tuple(w[i:i + RUN]), source)

    def person(self, first, last, email, linkedin=None, company=None, domain=None):
        if first and last:
            self.name("person", f"{first} {last}", least=2)
        self.address("person's email", email)
        self.address("lead", domain)
        self.name("lead", company, least=2)  # a one-word company is found by its domain: the word alone is often plain English
        m = PROFILE.search(linkedin or "")
        if m:
            self.addresses.setdefault("in/" + m.group(1).lower(), "person's LinkedIn")


def read_client(p, folder):
    def config(name):
        f = folder / "config" / f"{name}.yaml"
        return (yaml.safe_load(f.read_text()) or {}) if f.is_file() else {}
    p.name("client", folder.name)
    rules = folder / "CLAUDE.md"
    if rules.is_file():
        p.text(f"{folder.name}/CLAUDE.md", rules.read_text())
        owner = re.search(r"Owner: ([^.\n]+)\.", rules.read_text())
        p.name("person", owner and owner[1])
    for f in sorted((folder / "config").rglob("*.yaml")):
        p.text(f"{folder.name}/{f.relative_to(folder)}", f.read_text())
    library = config("pain_library")
    p.name("client", library.get("product"))
    for x in library.get("pains") or []:
        p.name("pain", x.get("name"), x.get("slug"), x.get("angle"))
        p.name("signal", *(s.get("signal") for s in x.get("signals") or []))
    p.name("pain group", *(library.get("fork_options") or {}))
    for x in config("exclusions").get("exclusions") or []:
        p.name("client's customer", x.get("company"))
        p.address("client's customer", x.get("domain"))
    bank = config("proof_bank")
    p.name("client's customer", *(bank.get("never_reference_as_customers") or []), *(config("voice_rules").get("banned_customers") or []))
    for x in bank.get("proofs") or []:
        p.name("proof id", x.get("id"))
        p.name("client's customer", x.get("customer"))
    for x in config("campaign_history").get("campaigns") or []:
        p.name("campaign", x.get("name"), least=2)
        p.name("person", x.get("sender"))
    for f in (folder / "config" / "campaigns").glob("[!_]*.yaml"):
        p.name("person", (yaml.safe_load(f.read_text()) or {}).get("sender"))


def product(folder):
    f = folder / "config" / "pain_library.yaml"
    return (yaml.safe_load(f.read_text()) or {}).get("product") if f.is_file() else None


def is_example(repo, folder):
    """clients/rotabell copied from examples/clients/rotabell is public already. Same folder name and same product, or it counts as private."""
    public = repo / "examples" / "clients" / folder.name
    return public.is_dir() and product(public) is not None and product(public) == product(folder)


def read_leads(p, root, skip=()):
    exports = root / "exports"
    for f in exports.rglob("*") if exports.is_dir() else []:
        if f.relative_to(exports).parts[0] in skip:
            continue
        # a file or folder named after a domain (acme.com.json, acme.com.scores.txt, acme.com/): a company some campaign researched
        domain = re.sub(r"(\.(json|jsonl|txt|md|csv|html|log|scores|manifest|notes))+$", "", f.name)
        if re.fullmatch(r"([a-z0-9-]+\.)+[a-z]{2,10}", domain):
            p.address("target", domain)
            label = domain.split(".")[0]
            if len(label) >= 5:
                p.name("target", label)
        if f.suffix == ".json":
            try:
                read_json(p, json.loads(f.read_text(errors="replace")))
            except ValueError:
                pass
        elif f.suffix == ".csv":
            with f.open(errors="replace", newline="") as fh:
                for row in csv.DictReader(fh):
                    read_row(p, {re.sub(r"[^a-z]", "", (k or "").lower()): v for k, v in row.items() if isinstance(v, str)})
    imports = root / "supabase" / "imports"
    for f in imports.rglob("*.sql") if imports.is_dir() else []:
        for cols, vals in SQL_ROW.findall(f.read_text(errors="replace")):
            got = [a.replace("''", "'") if b == "" else None for a, b in SQL_VALUE.findall(vals)]
            row = {c.strip().replace("_", ""): v for c, v in zip(cols.split(","), got)}
            read_row(p, row)
            p.name("campaign", row.get("campaignname"), least=2)


def read_row(p, r):
    p.person(r.get("firstname"), r.get("lastname"), r.get("email"), r.get("linkedinurl") or r.get("linkedin"), r.get("companyname") or r.get("company"),
             r.get("domain") or r.get("companydomain") or r.get("website"))


def read_json(p, o):
    if isinstance(o, dict):
        if any(k in o for k in ("email", "linkedin", "linkedin_url")):
            full = o.get("full_name") or o.get("name")
            if isinstance(full, str):
                p.name("person", full, least=2)
            read_row(p, {k.replace("_", ""): v for k, v in o.items() if isinstance(v, str)})
        for v in o.values():
            read_json(p, v)
    elif isinstance(o, list):
        for v in o:
            read_json(p, v)


# --- looking for it

def find(p, text):
    """(kind, what, key) for each thing found. The key is what an approval remembers."""
    low = text.lower()
    for m in ADDRESS.finditer(low):
        t = m.group(0)
        host = t.split("@")[-1]
        parts = host.split(".")
        for a in dict.fromkeys([t, *(".".join(parts[i:]) for i in range(len(parts) - 1))]):  # docs.acme.com is acme.com too
            if a in p.addresses:
                yield p.addresses[a], a, "address " + a
    for m in PROFILE.finditer(low):
        a = "in/" + m[1]
        if a in p.addresses:
            yield p.addresses[a], a, "address " + a
    w = words(text)
    for i, x in enumerate(w):
        for n in p.first.get(x, ()):
            t = tuple(w[i:i + n])
            if t in p.names:
                yield p.names[t], " ".join(t), "name " + " ".join(t)
    i = 0
    while i <= len(w) - RUN:
        j = i
        while j <= len(w) - RUN and tuple(w[j:j + RUN]) in p.runs:
            j += 1
        if j > i:
            yield f"same words as {p.runs[tuple(w[i:i + RUN])]}", " ".join(w[i:j + RUN - 1]), "text " + " ".join(w[i:j + RUN - 1])
        i = max(j, i + 1)


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


def look(p, items, approved):
    """items: (where, bytes or None for a name only). Findings as {key: (kind, what, [places])}."""
    out = {}
    def add(kind, what, key, where):
        if digest(key) not in approved:
            out.setdefault(key, (kind, what, []))[2].append(where)
    for where, body in items:
        if body is None:
            hits = find(p, where)
        elif b"\0" in body[:8000]:
            add("cannot be read, look at it", where, "file " + hashlib.sha256(body).hexdigest(), where)
            continue
        else:
            hits = find(p, body.decode("utf-8", "replace"))
        for kind, what, key in hits:
            add(kind, what, key, where)
    return out


# --- what to look at

def files_here(repo):
    for f in git(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard").decode().split("\0"):
        if f and (repo / f).is_file():
            yield f, None
            yield f, (repo / f).read_bytes()


def commits(repo, *revs):
    """Everything these revisions would send: messages, authors, file names, and every version of every file."""
    log = git(repo, "log", "--format=%h%x00%an <%ae>%n%cn <%ce>%n%B%x01", *revs).decode("utf-8", "replace")
    for entry in log.split("\x01"):
        if "\0" in entry:
            sha, text = entry.strip().split("\0", 1)
            yield f"commit {sha}", text.encode()
    for f in set(git(repo, "log", "--format=", "--name-only", "-m", "--root", "-z", *revs).decode("utf-8", "replace").split("\0")):
        if f.strip():
            yield f.strip(), None
    lines = git(repo, "rev-list", "--objects", *revs).decode("utf-8", "replace").splitlines()
    yield from contents(repo, dict((line.split(" ", 1) + [""])[:2] for line in lines))


def contents(repo, objects):
    """{object id: file name} -> the files among them, read in one go."""
    raw = git(repo, "cat-file", "--batch", stdin="".join(f"{o}\n" for o in objects).encode())
    at = 0
    while at < len(raw):
        end = raw.index(b"\n", at)
        sha, kind, size = raw[at:end].decode().split(" ")
        body = raw[end + 1:end + 1 + int(size)]
        at = end + 2 + int(size)
        if kind in ("blob", "tag"):
            yield f"{objects[sha] or kind} ({sha[:7]})", body


def pushed(repo, remote, lines):
    """What a push sends, from the lines git gives the pre-push hook: <local ref> <local sha> <remote ref> <remote sha>."""
    for line in lines:
        local_ref, local, remote_ref, there = line.split()
        if set(local) == {"0"}:
            continue  # a deleted branch sends nothing
        yield remote_ref, None
        known = ["--not", f"--remotes={remote}"]
        if set(there) != {"0"} and subprocess.run(["git", "-C", str(repo), "cat-file", "-e", there], capture_output=True).returncode == 0:
            known.append(there)
        yield from commits(repo, local, *known)
        # the newest files in full: a private name can be younger than a file that went out before
        tree = [e.split("\t", 1) for e in git(repo, "ls-tree", "-r", "-z", local).decode("utf-8", "replace").split("\0") if e]
        for _, f in tree:
            yield f, None
        yield from contents(repo, {meta.split()[2]: f for meta, f in tree if meta.split()[1] == "blob"})


# --- the command

def home(repo):
    d = Path(git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir").decode().strip()) / "leak-check"
    d.mkdir(exist_ok=True)
    return d


def load(repo):
    folders = [Path(x) for x in git(repo, "config", "--get-all", "mud.private", check=False).decode().splitlines() if x]
    p = Private()
    for f in folders:
        if not (f / "clients").is_dir():
            sys.exit(f"leak check: the private folder {f} is missing or has no clients/. Nothing was checked.")
    clients = 0
    for root in [repo, *folders]:
        skip = set()
        for c in sorted((root / "clients").glob("*/config")) if (root / "clients").is_dir() else []:
            if is_example(repo, c.parent):
                skip.add(c.parent.name)
                continue
            read_client(p, c.parent)
            clients += 1
        read_leads(p, root, skip)
    terms = home(repo) / "terms.txt"
    for t in terms.read_text().splitlines() if terms.is_file() else []:
        if t.strip() and not t.startswith("#"):
            (p.address if "." in t and " " not in t.strip() else p.name)("terms.txt", t.strip())
    if not clients:
        sys.exit("leak check: no client found to compare with. Run --install with the folder that holds clients/. Nothing was checked.")
    return p


def approvals(repo):
    f = home(repo) / "approved.json"
    return f, set(json.loads(f.read_text())) if f.is_file() else set()


def install(repo, folders):
    if not folders:
        sys.exit("--install needs the folder that holds the private clients/")
    paths = [Path(f).expanduser().resolve() for f in folders]
    for f in paths:
        if not (f / "clients").is_dir():
            sys.exit(f"{f} has no clients/ folder")
    hook = Path(git(repo, "rev-parse", "--path-format=absolute", "--git-path", "hooks").decode().strip()) / "pre-push"
    if hook.exists() and "leak_check.py" not in hook.read_text(errors="replace"):
        sys.exit(f"{hook} exists already. Add this line to it by hand:\n{HOOK.splitlines()[-1]}")
    git(repo, "config", "--unset-all", "mud.private", check=False)
    for f in paths:
        git(repo, "config", "--add", "mud.private", str(f))
    hook.parent.mkdir(exist_ok=True)
    hook.write_text(HOOK)
    hook.chmod(0o755)
    print(f"installed: every push from this clone is checked against {', '.join(map(str, paths))}")


def main(argv, repo, stdin=None):
    mode = argv[0] if argv else ""
    if mode == "--install":
        return install(repo, argv[1:]) or 0
    if mode not in ("", "--history", "--approve", "--hook"):
        sys.exit(__doc__)
    p = load(repo)
    file, approved = approvals(repo)
    if mode == "--hook":
        items = pushed(repo, argv[1], stdin if stdin is not None else sys.stdin.read().splitlines())
    elif mode == "--history" or argv[1:] == ["--history"]:
        items = commits(repo, "--branches", "--tags", "--remotes")
    else:
        items = files_here(repo)
    found = look(p, items, approved)
    if mode == "--approve":
        file.write_text(json.dumps(sorted(approved | {digest(k) for k in found}), indent=0))
        print(f"approved {len(found)} findings: they are not reported again in this clone")
        return 0
    for kind, what, places in sorted(found.values()):
        places = list(dict.fromkeys(places))
        print(f"{kind}: {what[:200]}\n    {', '.join(places[:3])}{f' and {len(places) - 3} more' if len(places) > 3 else ''}")
    size = f"{len(p.names) + len(p.addresses):,} names and {len(p.runs):,} phrases"
    if found:
        print(f"\nleak check: {len(found)} findings against {size}." + (" The push was stopped: nothing was sent." if mode == "--hook" else ""))
        print("Fix them (a pushed commit keeps its old files, so rewrite the commit). Fine as they are? python3 scripts/leak_check.py --approve" + (" --history" if mode in ("--hook", "--history") else ""))
        return 1
    print(f"leak check: clean against {size}")
    return 0


def test():
    import contextlib
    import io
    with tempfile.TemporaryDirectory() as d:
        base = Path(d).resolve()
        private, repo, remote = base / "private", base / "repo", base / "remote.git"
        cfg = private / "clients" / "wonkacorp" / "config"
        (cfg / "campaigns").mkdir(parents=True)
        (cfg / "pain_library.yaml").write_text("product: Wonkacorp\npains:\n  - {id: 1, name: Melting stock, slug: melting_stock, angle: Bars that never reach the shop, definition: Every warm truck costs the factory a full day of sales}\n")
        (cfg / "exclusions.yaml").write_text("exclusions:\n  - {company: Slugworth, domain: slugworth.test}\n")
        (cfg.parent / "CLAUDE.md").write_text("# Rules\nOwner: Charlie.\n")
        (private / "exports" / "drafts").mkdir(parents=True)
        (private / "exports" / "drafts" / "gloopfoods.test.json").write_text('[{"name": "Augustus Gloop", "email": "augustus@gloopfoods.test"}]')
        (private / "exports" / "leads.csv").write_text("First Name,Last Name,Email\nViolet,Beauregarde,violet@gum.test\n")
        (private / "supabase" / "imports").mkdir(parents=True)
        (private / "supabase" / "imports" / "a.sql").write_text("insert into historical_touches (campaign_name, email, linkedin_url, first_name, last_name) values ('Golden ticket', "
                                                              "'mike@tv.test', 'https://www.linkedin.com/in/mike-tv', 'Mike', 'O''Teavee') on conflict (x) do nothing;\n")
        repo.mkdir()
        git(base, "init", "-q", "--bare", str(remote))
        for a in (["init", "-q", "-b", "main"], ["config", "user.name", "T"], ["config", "user.email", "t@example.com"], ["remote", "add", "origin", str(remote)]):
            git(repo, *a)

        def commit(files, message="work"):
            for f, body in files.items():
                (repo / f).parent.mkdir(parents=True, exist_ok=True)
                (repo / f).write_bytes(body if isinstance(body, bytes) else body.encode()) if body is not None else (repo / f).unlink()
            git(repo, "add", "-A")
            git(repo, "commit", "-q", "-m", message)

        def said(*argv, stdin=None):
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                try:
                    code = main(list(argv), repo, stdin)
                except SystemExit as e:
                    code = e.code if isinstance(e.code, int) else print(e.code) or 1
            return code, out.getvalue()

        def push():
            head = git(repo, "rev-parse", "HEAD").decode().strip()
            there = git(repo, "rev-parse", "-q", "--verify", "origin/main", check=False).decode().strip() or "0" * 40
            return said("--hook", "origin", str(remote), stdin=[f"refs/heads/main {head} refs/heads/main {there}"])

        def undo():
            git(repo, "reset", "-q", "--hard", "HEAD~1")

        (repo / "a.md").write_text("Hello\n")
        assert "no client found" in said()[1]  # nothing to compare with is a failure, never a pass
        assert said("--install", str(base / "nowhere"))[0] == 1
        assert said("--install", str(private))[0] == 0
        commit({"a.md": "Hello\n"})
        assert push()[0] == 0, push()
        git(repo, "push", "-q", "--no-verify", "origin", "main")

        for where, line in (("examples/clients", "product: Bucketco"), ("clients", "product: Bucketco")):  # the public example, copied to try it
            (repo / where / "bucketco" / "config").mkdir(parents=True)
            (repo / where / "bucketco" / "config" / "pain_library.yaml").write_text(line + "\n")
        assert said()[0] == 0
        (repo / "clients" / "bucketco" / "config" / "pain_library.yaml").write_text("product: Veruca Salt\n")  # the copy became a real client
        (repo / "examples" / "note.md").write_text("Veruca Salt")
        assert said()[0] == 1
        for x in ("clients", "examples"):
            shutil.rmtree(repo / x)

        for name, files, message, expect in (
                ("client", {"b.md": "for WonkaCorp"}, "work", "client: wonkacorp"), ("customer", {"b.md": "x", "c.ts": 'const a = "Slugworth";'}, "work", "slugworth"),
                ("domain", {"b.md": "see docs.slugworth.test/x"}, "work", "slugworth.test"), ("target", {"b.md": "https://gloopfoods.test/pricing"}, "work", "target: gloopfoods.test"),
                ("person", {"b.md": "ask Augustus  Gloop"}, "work", "person: augustus gloop"), ("csv lead", {"b.md": "violet beauregarde"}, "work", "violet beauregarde"),
                ("sql lead", {"b.md": "Mike O’Teavee"}, "work", "mike o'teavee"), ("linkedin", {"b.md": "linkedin.com/in/mike-tv/"}, "work", "in/mike-tv"),
                ("email", {"b.md": "mike@tv.test"}, "work", "mike@tv.test"), ("slug", {"b.py": "melting_stock = 1"}, "work", "pain: melting stock"),
                ("copied", {"b.md": "They said every warm truck costs the factory a lot"}, "work", "same words as wonkacorp/config/pain_library.yaml: every warm truck costs the factory a"),
                ("file name", {"slugworth.md": "x"}, "work", "slugworth.md"), ("message", {"b.md": "x"}, "fix for Slugworth", "commit "),
                ("picture", {"b.png": b"\x89PNG\0\0"}, "work", "look at it: b.png")):
            commit(files, message)
            code, out = push()
            assert code == 1 and expect in out and "nothing was sent" in out, (name, code, out)
            undo()

        commit({"b.md": "for Wonkacorp"})
        commit({"b.md": "for a client"})
        code, out = push()
        assert code == 1 and "wonkacorp" in out, out  # gone from the files, still in the history
        assert said()[0] == 0 and said("--history")[0] == 1
        undo(), undo()

        r = subprocess.run(["git", "-C", str(repo), "push", "-q", "origin", "HEAD:refs/heads/slugworth"], capture_output=True, text=True)
        assert (repo / "scripts").exists() is False and r.returncode, r  # the real hook runs; with no script it stops the push

        commit({"b.md": "a slugworth on purpose", "b.png": b"\x89PNG\0\0"})
        assert said()[0] == 1 and said("--approve")[0] == 0 and push()[0] == 0, push()
        commit({"c.md": "for Wonkacorp"})
        assert push()[0] == 1  # an approval covers what was read, nothing else
        undo()
        private.rename(base / "moved")
        assert push()[0] == 1 and "missing" in push()[1]
    print("leak_check self-test ok")


if __name__ == "__main__":
    os.environ.pop("GIT_DIR", None)  # git sets it for a hook, and it would win over -C
    if sys.argv[1:] == ["--test"]:
        test()
    else:
        sys.exit(main(sys.argv[1:], Path(__file__).resolve().parent.parent))
