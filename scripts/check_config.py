"""Check clients/<client>/config/*.yaml for broken references before it is seeded or run.

    python3 scripts/check_config.py          # prints each problem, exits 1 if any
    python3 scripts/check_config.py --test   # self-test

The database checks values (source, weight, status); this checks what it cannot: links between the files.
"""
import sys
from datetime import date
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import client  # noqa: E402
from engine import _PERSONA_RE  # noqa: E402  the contact step's persona labels are the only valid ones

PERSONAS = {p for p, _ in _PERSONA_RE}
STATUSES = {"approved", "per_campaign_approval", "scoped", "retired"}


def problems(pains, proofs, excl):
    out = []
    if not str(pains.get("product") or "").strip():
        out.append("pain_library: no `product:` line")
    sources = {s["id"]: s["method"] for s in pains.get("sources", [])}
    proof_ids = {p["id"] for p in proofs.get("proofs", [])}
    signal_ids = [s["id"] for p in pains.get("pains", []) for s in p.get("signals", [])]
    out += [f"pain_library: signal id {i} used twice" for i in {i for i in signal_ids if signal_ids.count(i) > 1}]
    for p in pains.get("pains", []):
        where = f"pain {p.get('id')} ({p.get('name')})"
        for k in ("slug", "name", "definition", "severity", "angle", "mechanism", "product_objects", "lead_personas", "signals"):
            if not p.get(k):
                out.append(f"{where}: missing {k}")
        out += [f"{where}: unknown persona {x}" for x in (p.get("lead_personas") or []) + (p.get("secondary_personas") or []) if x not in PERSONAS]
        out += [f"{where}: proof {x} is not in proof_bank" for x in p.get("proof") or [] if x not in proof_ids]
        for s in p.get("signals") or []:
            if s.get("source") not in sources:
                out.append(f"{where}: signal {s['id']} has unknown source {s.get('source')}")
            elif s.get("method") != sources[s["source"]]:
                out.append(f"{where}: signal {s['id']} method {s.get('method')} does not match source {s['source']} ({sources[s['source']]})")
            if s.get("weight") not in ("strong", "weak"):
                out.append(f"{where}: signal {s['id']} weight must be strong or weak")
            out += [f"{where}: signal {s['id']} requires unknown {r}" for r in s.get("requires") or [] if r not in signal_ids]
    known = set(sources) | {"funding", "headcount", "news"}  # provider data that feeds timing, not pain signals
    out += [f"timing signal {t.get('id')}: source {t.get('source')} must be one of {sorted(known)}"
            for t in pains.get("timing_signals") or [] if t.get("source") not in known]
    out += [f"context modifier {m.get('id')}: unknown source {x}" for m in pains.get("context_modifiers") or [] for x in m.get("sources") or [] if x not in known]
    if "named_customers" not in proof_ids:
        out.append("proof_bank: no `named_customers` line (the fallback proof for Tier C and unapproved pains)")
    for p in proofs.get("proofs", []):
        if p.get("status") not in STATUSES:
            out.append(f"proof {p['id']}: status must be one of {sorted(STATUSES)}")
        if not p.get("line") or not p.get("source"):
            out.append(f"proof {p['id']}: needs a line and a source (a line without a source does not ship)")
    out += [f"exclusions: {e.get('company')} has no domain" for e in excl.get("exclusions") or [] if not e.get("domain")]
    return out


def duplicate_slugs(by_client):
    """by_client: {client: [slug, ...]} -> problems for any slug used by more than one client."""
    seen = {}
    for c, slugs in by_client.items():
        for s in slugs:
            seen.setdefault(s, []).append(c)
    return [f"campaign slug {s} is in clients {', '.join(sorted(cs))}: slugs must be unique" for s, cs in sorted(seen.items()) if len(cs) > 1]


def fixed_cost_problems(doc):
    """doc: fixed_costs.yaml as loaded ({} when the file is missing) -> problems. A free plan is 0, so 0 is allowed."""
    if not isinstance(doc, dict):
        return ["fixed_costs: the file must be a mapping with a `tools:` list"]
    out, seen = [], set()
    for i, t in enumerate(doc.get("tools") or []):
        if not isinstance(t, dict):
            out.append(f"fixed_costs: tool #{i + 1}: must be a mapping")
            continue
        name = str(t.get("tool") or "").strip()
        where = f"fixed_costs: {name or f'tool #{i + 1}'}"
        if not name:
            out.append(f"{where}: missing tool")
        elif name in seen:
            out.append(f"{where}: listed twice")
        seen.add(name)
        m, since, until = t.get("monthly_usd"), t.get("since"), t.get("until")
        if isinstance(m, bool) or not isinstance(m, (int, float)) or m < 0:
            out.append(f"{where}: monthly_usd must be a number, 0 or more")
        elif round(m, 2) != m:
            out.append(f"{where}: monthly_usd has more than 2 decimals")
        if not isinstance(since, date):
            out.append(f"{where}: since must be a date (YYYY-MM-DD)")
        if until is not None and not isinstance(until, date):
            out.append(f"{where}: until must be a date or null")
        elif isinstance(since, date) and until is not None and until < since:
            out.append(f"{where}: until is before since")
    return out


def main():
    if "--test" in sys.argv:
        good = ({"product": "Acme", "sources": [{"id": "pricing_page", "method": "web"}],
                 "pains": [{"id": 1, "slug": "x", "name": "X", "definition": "d", "severity": 2, "angle": "a", "mechanism": "m",
                            "product_objects": ["rota"], "lead_personas": ["ENGINEERING"], "proof": ["named_customers"],
                            "signals": [{"id": "p1_s1", "source": "pricing_page", "method": "web", "weight": "strong"}]}],
                 "timing_signals": [{"id": "t_funding", "source": "funding"}]},
                {"proofs": [{"id": "named_customers", "status": "approved", "line": "L", "source": "S"}]}, {"exclusions": []})
        assert problems(*good) == [], problems(*good)
        bad = yaml.safe_load(yaml.safe_dump(good))
        bad[0]["pains"][0]["proof"] = ["gone"]; bad[0]["pains"][0]["lead_personas"] = ["CMO"]
        bad[0]["pains"][0]["signals"][0].update(source="tiktok", requires=["p9_s9"]); bad[1]["proofs"][0]["id"] = "other"
        bad[0]["timing_signals"][0]["source"] = None
        got = problems(*bad)
        assert len(got) == 6 and any("timing signal t_funding" in g for g in got) and any("proof gone" in g for g in got) and any("named_customers" in g for g in got), got
        assert duplicate_slugs({"acme": ["a", "b"], "beta": ["c"]}) == []
        assert duplicate_slugs({"acme": ["a"], "beta": ["a"]}) == ["campaign slug a is in clients acme, beta: slugs must be unique"]
        assert fixed_cost_problems({}) == []
        ok = {"tools": [{"tool": "Supabase", "monthly_usd": 0, "since": date(2026, 10, 2), "until": None, "note": "Free tier"},
                        {"tool": "Treg", "monthly_usd": 49.5, "since": date(2026, 9, 1), "until": date(2026, 10, 1)}]}
        assert fixed_cost_problems(ok) == [], fixed_cost_problems(ok)
        bad = {"tools": [{"tool": "A", "monthly_usd": -1, "since": "soon"},
                         {"tool": "A", "monthly_usd": "x", "since": date(2026, 10, 7), "until": date(2026, 10, 1)},
                         {"monthly_usd": True, "since": date(2026, 1, 1), "until": "later"}]}
        got = fixed_cost_problems(bad)
        assert got == ["fixed_costs: A: monthly_usd must be a number, 0 or more",
                       "fixed_costs: A: since must be a date (YYYY-MM-DD)",
                       "fixed_costs: A: listed twice",
                       "fixed_costs: A: monthly_usd must be a number, 0 or more",
                       "fixed_costs: A: until is before since",
                       "fixed_costs: tool #3: missing tool",
                       "fixed_costs: tool #3: monthly_usd must be a number, 0 or more",
                       "fixed_costs: tool #3: until must be a date or null"], got
        assert fixed_cost_problems([]) == ["fixed_costs: the file must be a mapping with a `tools:` list"]
        assert fixed_cost_problems({"tools": ["x"]}) == ["fixed_costs: tool #1: must be a mapping"]
        assert fixed_cost_problems({"tools": [{"tool": "B", "monthly_usd": 1.234, "since": date(2026, 1, 1)}]}) == \
            ["fixed_costs: B: monthly_usd has more than 2 decimals"]
        print("check_config self-test ok"); return
    flag = sys.argv[sys.argv.index("--client") + 1] if "--client" in sys.argv else None
    out = []
    for name in [client.pick(flag).name] if flag else client.names():
        cfg = client.Client(name).config
        load = lambda n: yaml.safe_load((cfg / n).read_text()) or {}
        out += [f"{name}: {line}" for line in problems(load("pain_library.yaml"), load("proof_bank.yaml"), load("exclusions.yaml"))]
        fc = cfg / "fixed_costs.yaml"
        out += [f"{name}: {line}" for line in fixed_cost_problems(yaml.safe_load(fc.read_text()) or {} if fc.exists() else {})]
    out += duplicate_slugs({n: [p.stem for p in (client.Client(n).config / "campaigns").glob("*.yaml") if not p.name.startswith("_")]
                            for n in client.names()})
    for line in out:
        print(line)
    print(f"config check: {len(out)} problem(s)" if out else "config check ok")
    sys.exit(1 if out else 0)


if __name__ == "__main__":
    main()
