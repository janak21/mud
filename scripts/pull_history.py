"""Pull past campaign leads from Instantly and OutFlo into CSVs for import_instantly_csv.py.

Usage:
    python scripts/pull_history.py --client NAME --since 2026-07-01 --match "alex|^yc 2024$" --exclude test
    python scripts/import_instantly_csv.py --client NAME exports/NAME/instantly/*.csv --sender NAME --source instantly_api
    python scripts/import_instantly_csv.py --client NAME exports/NAME/outflo/*.csv --sender NAME --source outflo_api

Reads INSTANTLY_API_KEY and OUTFLO_API_KEY from clients/<client>/.env. Read-only: never changes either tool.
--match and --exclude are case-insensitive regexes on the campaign name. --list prints the
campaigns that would be pulled and stops.
"""
import argparse
import csv
import json
import re
import sys
import urllib.request
from pathlib import Path

import client

ROOT = Path(__file__).resolve().parent.parent
HEADERS = ["email", "first name", "last name", "company name", "website", "campaign name",
           "lead status", "last contacted", "replied", "linkedin url"]

INSTANTLY_INTEREST = {1: "interested", 2: "meeting booked", 3: "meeting completed", 4: "won",
                      0: "out of office", -1: "not interested", -2: "wrong person", -3: "lost"}
INSTANTLY_STATUS = {1: "active", 2: "paused", 3: "completed", -1: "bounced", -2: "unsubscribed", -3: "skipped"}


def call(url, headers, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={**headers, "Content-Type": "application/json", "User-Agent": "mud-outbound/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def instantly_campaigns(h):
    out, cursor = [], None
    while True:
        url = "https://api.instantly.ai/api/v2/campaigns?limit=100" + (f"&starting_after={cursor}" if cursor else "")
        d = call(url, h)
        out += [{"id": c["id"], "name": c["name"], "created": c["timestamp_created"]} for c in d["items"]]
        cursor = d.get("next_starting_after")
        if not cursor or not d["items"]:
            return out


def instantly_leads(h, campaign):
    cursor = None
    while True:
        body = {"campaign": campaign["id"], "limit": 100, **({"starting_after": cursor} if cursor else {})}
        d = call("https://api.instantly.ai/api/v2/leads/list", h, body)
        for l in d["items"]:
            p = l.get("payload") or {}
            status = INSTANTLY_INTEREST.get(l.get("lt_interest_status")) or INSTANTLY_STATUS.get(l.get("status"), "")
            yield [l.get("email"), l.get("first_name"), l.get("last_name"), l.get("company_name"),
                   l.get("website") or l.get("company_domain"), campaign["name"], status,
                   l.get("timestamp_last_contact"), (l.get("email_reply_count") or 0) > 0,
                   p.get("linkedIn") or p.get("LinkedIn Profile") or p.get("linkedin")]
        cursor = d.get("next_starting_after")
        if not cursor or not d["items"]:
            return


def outflo_campaigns(h):
    d = call("https://api.outflo.io/api/public/campaigns", h)["data"]
    # Suffix so a LinkedIn campaign never collides with the Instantly campaign of the same name.
    return [{"id": c["id"], "name": f"{c['name']} (LinkedIn)", "created": c["createdAt"]} for c in d["campaigns"]]


def outflo_leads(h, campaign, reply_values):
    # The endpoint returns every lead at once; page anyway in case that changes.
    seen, page = set(), 1
    while True:
        d = call(f"https://api.outflo.io/api/public/campaigns/{campaign['id']}/leads?page={page}&limit=500", h)["data"]
        new = [l for l in d["leads"] if l["id"] not in seen]
        for l in new:
            seen.add(l["id"])
            reply = l.get("Reply Status") or ""
            reply_values.add(reply)
            yield [l.get("Work Email") or l.get("Email"), l.get("First Name"), l.get("Last Name"),
                   l.get("Company Name"), l.get("Company Domain") or l.get("Domain"), campaign["name"],
                   l.get("Overall Status"), l.get("Last Action At"),
                   reply.strip().lower() == "replied",
                   l.get("linkedinUrl") or l.get("LinkedIn Profile")]
        if not new or len(seen) >= d.get("total", 0):
            return
        page += 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--client", help="client name (else MUD_CLIENT)")
    ap.add_argument("--since", required=True, help="Only campaigns created on or after this date (YYYY-MM-DD)")
    ap.add_argument("--match", default=".", help="Regex the campaign name must match")
    ap.add_argument("--exclude", help="Regex that drops a campaign")
    ap.add_argument("--tool", choices=["instantly", "outflo", "both"], default="both")
    ap.add_argument("--list", action="store_true", help="Print selected campaigns and stop")
    args = ap.parse_args()

    C = client.pick(args.client)
    env = C.env()
    tools = {
        "instantly": ({"Authorization": f"Bearer {env.get('INSTANTLY_API_KEY', '')}"}, instantly_campaigns, instantly_leads),
        "outflo": ({"x-api-key": env.get("OUTFLO_API_KEY", "")}, outflo_campaigns, outflo_leads),
    }
    keep = lambda c: (c["created"][:10] >= args.since and re.search(args.match, c["name"], re.I)
                      and not (args.exclude and re.search(args.exclude, c["name"], re.I)))

    for tool in (["instantly", "outflo"] if args.tool == "both" else [args.tool]):
        headers, list_campaigns, list_leads = tools[tool]
        if not env.get(f"{tool.upper()}_API_KEY"):
            sys.exit(f"{tool}: {tool.upper()}_API_KEY missing from clients/{C.name}/.env")
        selected = sorted(filter(keep, list_campaigns(headers)), key=lambda c: c["created"])
        print(f"{tool}: {len(selected)} campaigns")
        reply_values = set()
        for c in selected:
            if args.list:
                print(f"  {c['created'][:10]}  {c['name']}")
                continue
            rows = list(list_leads(headers, c, reply_values) if tool == "outflo" else list_leads(headers, c))
            path = C.exports / tool / f"{slug(c['name'])}.csv"
            path.parent.mkdir(parents=True, exist_ok=True)
            with open(path, "w", newline="") as f:
                w = csv.writer(f)
                w.writerow(HEADERS)
                w.writerows(rows)
            print(f"  {c['created'][:10]}  {c['name']}: {len(rows)} leads -> {path.relative_to(ROOT)}")
        if reply_values:
            print(f"  OutFlo reply statuses seen (only 'Replied' counts as a reply): {sorted(reply_values)}")


if __name__ == "__main__":
    main()
