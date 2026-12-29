"""Run the example campaign through the real engine: no keys, no network, no database.

    python3 scripts/demo.py                    # in memory: prints every stage
    python3 scripts/demo.py --load             # the same run, written to the example client's Supabase, so the app has rows
    python3 scripts/demo.py --test

The companies are in examples/night-shift/, the client in examples/clients/rotabell/. This file swaps out only what lies
outside the engine: web pages, the paid data providers, the agents' answers and (without --load) the database. Every check,
score, tier and status below comes from scripts/engine.py, the same code a real campaign runs.
"""
import argparse
import contextlib
import io
import json
import sys
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace as Args

import yaml

import client
import engine

ROOT = client.ROOT
CAMPAIGN = "night-shift"
EXAMPLE = client.Client("rotabell", ROOT / "examples")
OFFLINE = "no network in the demo"


class Memory:
    """The few Supabase answers the engine needs, from lists in memory: eq, in, is, order, limit, upsert, patch, delete."""

    KEYS = {"companies": "company_id", "snapshots": "snapshot_id", "evidence": "evidence_id", "drafts": "draft_id", "contacts": "contact_id"}
    NEW = {"evidence": {"validated": None}, "drafts": {"contact_id": None, "human_edited": False}, "contacts": {"removed_at": None}}

    def __init__(self, c):
        read = lambda name: yaml.safe_load((c.config / f"{name}.yaml").read_text())
        self.t = {"campaigns": [{"campaign_id": CAMPAIGN, "config": read(f"campaigns/{CAMPAIGN}")}],
                  "exclusions": read("exclusions")["exclusions"],
                  "proof_bank": [{"scope": None, "reply_only": False, **p, "proof_id": p["id"]} for p in read("proof_bank")["proofs"]]}

    @staticmethod
    def match(row, params):
        for k, v in params.items():
            if k in ("select", "order", "limit", "on_conflict", "or"):
                continue
            op, _, want = v.partition(".")
            have = row.get(k)
            if op == "not":
                ok = have is not None
            elif op == "is":
                ok = have is {"null": None, "true": True, "false": False}[want]
            elif op == "in":
                ok = str(have) in [x.strip('"') for x in want[1:-1].split(",")]
            elif op == "gte":
                ok = str(have) >= want
            else:
                ok = op in ("eq", "ilike") and str(have).lower() == want.lower()
            if not ok:
                return False
        return True

    def rest(self, method, path, body=None, params=None, prefer="return=representation"):
        params = params or {}
        table = self.t.setdefault(path, [])
        if method == "POST":
            out = []
            for new in body if isinstance(body, list) else [body]:
                keys = (params.get("on_conflict") or "").split(",")
                old = next((r for r in table if keys[0] and all(r.get(k) == new.get(k) for k in keys)), None)
                if old is None:
                    old = {**self.NEW.get(path, {}), "fetched_at": datetime.now(timezone.utc).isoformat()}
                    if path in self.KEYS:
                        old[self.KEYS[path]] = str(uuid.uuid4())
                    table.append(old)
                old.update(new)
                out.append(dict(old))
            return out
        hit = [r for r in table if self.match(r, params)]
        if method == "PATCH":
            for r in hit:
                r.update(body)
        if method == "DELETE":
            self.t[path] = [r for r in table if r not in hit]
        return [dict(r) for r in hit][:int(params.get("limit") or 10**6)]


class People:
    """Stands in for engine.TregNet: the people in each company's file, at the price a real search would cost."""

    def __init__(self, companies):
        self.of = {c["domain"]: c.get("people") or [] for c in companies}
        self.status = {p["email"]: p.get("verify", "valid") for c in companies for p in c.get("people") or []}

    def search(self, source, c, size):
        engine.log_call(engine.call_row("exa.people.search", None, 0.007 if source == "exa" else 0, 200, "exa"))
        rows = self.of[c["domain"]] if source == "exa" else []
        return [engine._lead(p["first"], p["last"], p["title"], None, "exa", employer=p.get("employer", c["name"]), by_domain=False) for p in rows], 0.007 if rows else 0.0, source

    def reveal(self, lead):
        return None, 0.0, 200

    def find(self, lead, c):
        engine.log_call(engine.call_row("treg.people.email.find", None, 0.0056, 200, "example.email.find"))
        return next((p["email"] for p in self.of[c["domain"]] if p["first"] == lead["first"]), None), "example", 0.0056

    def verify(self, email):
        engine.log_call(engine.call_row("treg.people.email.verify", None, 0, 200, "example.email.verify"))
        return self.status[email], 0.0

    def touched(self, lead, c):
        return None


def companies():
    return [yaml.safe_load(f.read_text()) for f in sorted((ROOT / "examples" / CAMPAIGN).glob("*.yaml"))]


def head(n, title, why):
    print(f"\n\033[1m{n}. {title}\033[0m\n   {why}\n" if sys.stdout.isatty() else f"\n{n}. {title}\n   {why}\n")


@contextlib.contextmanager
def quiet(summary):
    """Hold back the engine's line for each file or email: print only what failed, then one summary line."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        yield
    for line in out.getvalue().splitlines():
        if "FAIL" in line:
            print(line)
    print(summary())


def put(folder, name, data):
    f = engine.CLIENT.exports / folder / name
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(data if isinstance(data, str) else json.dumps(data, indent=1))
    return str(f)


def status(domain):
    return engine.current_status(CAMPAIGN, engine.company(domain)["company_id"])


def run(offline):
    todo = companies()
    pages = {p["url"]: engine.html_to_text(p["html"]) for c in todo for p in c["pages"]}

    def fetch(url):
        if url not in pages:
            raise OSError(OFFLINE)
        return pages[url]

    def closed(*args, **kw):
        raise OSError(OFFLINE)

    swapped = {"fetch_text": fetch, "fetch_browser": closed, "treg_call": closed, "TregNet": lambda cooldown: People(todo)}
    real, opener = {k: getattr(engine, k) for k in swapped}, urllib.request.urlopen
    vars(engine).update(swapped)
    if offline:  # nothing can reach the network; with --load the engine still has to reach Supabase
        urllib.request.urlopen = closed
    try:
        stages(todo)
    finally:
        vars(engine).update(real)
        urllib.request.urlopen = opener


def stages(todo):
    head(1, "Intake", "Each company is checked against the client's customers and earlier campaigns before anything is paid for.")
    engine.cmd_intake(Args(campaign=CAMPAIGN, company=[(c["domain"], c["name"], c["archetype"]) for c in todo]))
    todo = [c for c in todo if status(c["domain"]) == "NEW"]

    head(2, "Scrape", "Pages and provider data are stored as snapshots, with what each one cost.")
    shots = {}
    for c in todo:
        cost = sum(p["cost"] for p in c["provider_data"])
        with quiet(lambda: f"{c['domain']}: {len(c['pages'])} pages, {len(c['provider_data'])} provider answers, ${cost:.3f}"):
            for p in c["pages"]:
                engine.cmd_fetch(Args(campaign=CAMPAIGN, domain=c["domain"], source=p["source"], url=[p["url"]], via=None, force=False))
            cid = engine.company(c["domain"])["company_id"]
            engine.set_call_context(campaign_id=CAMPAIGN, company_id=cid, stage="scrape")
            for p in c["provider_data"]:
                engine.log_call(engine.call_row(p["endpoint"], None, p["cost"], 200, p["endpoint"]))
                engine.cmd_snapshot(Args(campaign=CAMPAIGN, domain=c["domain"], source=p["source"], url=p["url"], provider=p["provider"], endpoint=p["endpoint"],
                                         run_id=None, cost=p["cost"], failed=False, error=None, file=put("work", f"{c['domain']}.{p['source']}.txt", p["text"])))
        for r in engine.rest("GET", "snapshots", params={"company_id": f"eq.{cid}", "select": "snapshot_id,url"}):
            shots[r["url"]] = r["snapshot_id"]
        with contextlib.redirect_stdout(io.StringIO()):
            engine.cmd_status(Args(campaign=CAMPAIGN, domain=c["domain"], status="SCRAPED", detail=None, force=False))

    head(3, "Pass A: evidence", "An agent reads the snapshots and writes down exact quotes. The answers here are stored examples.")
    for c in todo:
        rows = [{**{k: r[k] for k in ("pain_id", "signal_id", "weight", "quote")}, "url": r["page"], "snapshot_id": shots[r["page"]]} for r in c["pass_a"]]
        engine.cmd_evidence(Args(campaign=CAMPAIGN, domain=c["domain"], file=put("pass_a", f"{c['domain']}.json", rows)))

    head(4, "Validate", "Code opens each page again and looks for each quote. The agent made one of them up: watch the FAIL.")
    engine.cmd_validate(Args(campaign=CAMPAIGN))

    head(5, "Score", "Points come from validated quotes only. 4 points is Tier A, 2 is Tier B, less is Tier C.")
    engine.cmd_score(Args(campaign=CAMPAIGN, domain=None))

    head(6, "Pass B: diagnosis", "The agent picks the problem. The engine works out the tier itself and overrules the agent when the quotes do not support it.")
    for c in todo:
        engine.cmd_diagnose(Args(campaign=CAMPAIGN, domain=c["domain"], file=put("pass_b", f"{c['domain']}.json", c["pass_b"])))
    todo = [c for c in todo if status(c["domain"]) == "DIAGNOSED"]

    head(7, "Copy check", "A first draft with a hype word and a changed customer number. The check stops it, so the agent writes it again.")
    for c in todo:
        if c.get("first_try"):
            with contextlib.suppress(SystemExit):  # qa-file exits 1 when a draft fails
                engine.cmd_qa_file(Args(campaign=CAMPAIGN, file=[put("drafts", f"{c['domain']}.first_try.json", c["first_try"])]))

    head(8, "Drafts and QA", "Three emails for each company, checked against the client's voice rules and approved customer lines.")
    for c in todo:
        rows = [{"subject": None, "proof_id": None, **d} for d in c["drafts"]]
        engine.cmd_drafts(Args(campaign=CAMPAIGN, domain=c["domain"], file=put("drafts", f"{c['domain']}.json", rows)))
    with quiet(lambda: f"{sum(len(c['drafts']) for c in todo)} emails checked"):
        engine.cmd_qa(Args(campaign=CAMPAIGN, set_status=True))

    head(9, "Contacts", "Leaders with a verified email at that company. Wrong employers and unverified emails are left out.")
    engine.cmd_handoff(Args(campaign=CAMPAIGN))
    engine.cmd_contacts(Args(campaign=CAMPAIGN, domain=[c["domain"] for c in todo], size=25, max_tries=5, force=False, workers=1))


def result():
    """{domain: (status, tier, pain name)} of every company in the campaign, and the people ready to send to."""
    names = {p["id"]: p["name"] for p in engine.cfg("pain_library.yaml")["pains"]}
    domain = {c["company_id"]: c["domain"] for c in engine.rest("GET", "companies", params={"select": "company_id,domain"})}
    q = {"campaign_id": f"eq.{CAMPAIGN}", "select": "*"}
    dx = {d["company_id"]: d for d in engine.rest("GET", "diagnoses", params=q)}
    rows = {domain[r["company_id"]]: (r["status"], (dx.get(r["company_id"]) or {}).get("tier"), names.get((dx.get(r["company_id"]) or {}).get("pain_id")))
            for r in engine.rest("GET", "campaign_companies", params=q)}
    return rows, [c for c in engine.rest("GET", "contacts", params=q) if c["email_status"] == "valid"]


def show():
    rows, people = result()
    head(10, "Result", "Nothing was sent: a person reviews this in the app and exports it.")
    for d, (st, tier, pain) in sorted(rows.items(), key=lambda kv: (kv[1][1] or "Z", kv[0])):
        print(f"   {d:<28}{('Tier ' + tier) if tier else '-':<8}{pain or '-':<18}{st}")
    first = next(d for d in engine.rest("GET", "drafts", params={"campaign_id": f"eq.{CAMPAIGN}", "contact_id": "is.null", "step": "eq.1", "select": "*"}) if d["subject"] == "The muted channel")
    print(f"\n   {len(people)} people ready. One of the emails:\n\n   Subject: {first['subject']}\n")
    print("\n".join("   " + line for line in first["body"].splitlines()))


def in_memory():
    engine.CLIENT, engine.rest = EXAMPLE, Memory(EXAMPLE).rest


def load():
    c = client.pick(campaign=CAMPAIGN)
    if c.product != EXAMPLE.product:
        sys.exit(f"clients/{c.name} is not the example client. The sample companies go only into its database.")
    engine.CLIENT = c
    if engine.rest("GET", "campaign_companies", params={"campaign_id": f"eq.{CAMPAIGN}", "select": "company_id", "limit": "1"}):
        sys.exit(f"The database of clients/{c.name} has the sample companies already. Nothing was changed.")


def test():
    real = engine.rest, engine.CLIENT
    in_memory()
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out):
            run(offline=True)
            show()
        rows, people = result()
    finally:
        engine.rest, engine.CLIENT = real
    text = out.getvalue()
    assert rows == {
        "quillport.example": ("READY_TO_SEND", "A", "Alert noise"), "orbitline.example": ("READY_TO_SEND", "A", "Silent outages"),
        "tesseract-ledger.example": ("READY_TO_SEND", "A", "Reports by hand"), "fieldnote.example": ("READY_TO_SEND", "B", "Runbook drift"),
        "quillon.example": ("NO_CONTACTS", "C", None), "marlowe-maps.example": ("PASS_B_FAILED", None, None), "northwind.example": ("EXCLUDED", None, None)}, rows
    assert text.count("\nFAIL ") == 1 and "quote not on live page" in text  # only the made-up quote
    assert "banned word 'robust'" in text and "proof line not used word for word" in text
    assert "the agent wrote {'tier': 'A', 'score': 4}; the evidence gives tier B, score 2" in text, text
    assert sorted(p["full_name"] for p in people) == ["Aiko Brandvold", "Dev Achterberg", "Felix Dunmore", "Jonas Pettibone", "Mara Olsson", "Noor Castellan", "Priya Halvorsen"], people
    print("demo self-test ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--load", action="store_true", help="write the run to the example client's Supabase")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        test()
    else:
        load() if a.load else in_memory()
        run(offline=not a.load)
        show()
