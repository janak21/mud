"""Write exports/<client>/pass_a/<domain>.manifest.json for every SCRAPED company in a campaign: the ok snapshots,
newest per source + URL, with the local text file Pass A reads.

    python scripts/manifests.py --campaign <slug> [--domain acme.ai ...]
"""
import argparse
import json
import sys
from pathlib import Path

import client
import db

ROOT = Path(__file__).resolve().parent.parent
q = db.query


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--campaign", required=True)
    ap.add_argument("--domain", nargs="+")
    a = ap.parse_args()
    C = client.pick(campaign=a.campaign)
    db.use(C)
    camp = a.campaign.replace("'", "''")
    rows = q(f"""select c.domain, s.snapshot_id::text, s.source, s.url, s.provider, s.fetched_at
                 from campaign_companies cc join companies c using (company_id) join snapshots s using (company_id)
                 where cc.campaign_id = '{camp}' and cc.status = 'SCRAPED' and s.ok
                 order by s.fetched_at desc""")
    by = {}
    for r in rows:
        if a.domain and r["domain"] not in a.domain:
            continue
        m = by.setdefault(r["domain"], {})
        key = (r["source"], r["url"])
        if key in m:
            continue
        f = C.exports / "snapshots" / r["domain"] / f"{r['source']}-{r['snapshot_id'][:8]}.txt"
        if not f.exists():
            sys.exit(f"missing local file {f}")
        m[key] = {"file": str(f.relative_to(ROOT)), "provider": r["provider"], "snapshot_id": r["snapshot_id"],
                  "source": r["source"], "url": r["url"]}
    out = C.exports / "pass_a"
    out.mkdir(parents=True, exist_ok=True)
    for d, m in sorted(by.items()):
        (out / f"{d}.manifest.json").write_text(json.dumps(sorted(m.values(), key=lambda x: x["file"]), indent=1))
        print(d, len(m), sorted({x["source"] for x in m.values()}))


if __name__ == "__main__":
    main()
