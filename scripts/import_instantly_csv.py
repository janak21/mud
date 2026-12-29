"""Turn Instantly lead exports into SQL for the historical_touches table.

Usage:
    python scripts/import_instantly_csv.py --client NAME exports/NAME/*.csv
    python scripts/import_instantly_csv.py spring.csv --campaign "Spring list" --sender NAME
    python scripts/import_instantly_csv.py --client NAME exports/NAME/outflo/*.csv --sender NAME --source outflo_api

Writes supabase/imports/<client>/<source>_<timestamp>.sql. Apply it with psql or the Supabase SQL editor.
Upserts on (campaign_name, email), or (campaign_name, linkedin_url) for rows with no email,
so re-importing the same export is safe.

Column names differ between Instantly export types, so each field is matched against a list
of likely headers (case-insensitive). If the email column can't be found, the script stops and
prints the headers it saw (a LinkedIn URL column also works, for LinkedIn touches). If a campaign column is missing, pass --campaign.
"""
import argparse
import csv
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import client

ROOT = Path(__file__).resolve().parent.parent

CANDIDATES = {
    "email": ["email", "lead email", "email address"],
    "first_name": ["first name", "firstname", "first_name"],
    "last_name": ["last name", "lastname", "last_name"],
    "company_name": ["company name", "company", "companyname", "company_name"],
    "website": ["website", "company website", "domain", "company domain"],
    "campaign": ["campaign name", "campaign", "campaign_name"],
    "status": ["lead status", "status", "interest status"],
    "first_sent": ["first contacted", "first email sent", "timestamp created", "added on"],
    "last_sent": ["last contacted", "timestamp last contact", "last email sent", "last step sent"],
    "replied": ["replied", "reply count", "email reply count", "timestamp last reply"],
    "linkedin_url": ["linkedin url", "linkedin profile", "linkedin", "linkedin_url"],
}

POSITIVE_STATUSES = {"interested", "meeting booked", "meeting completed", "won"}
FREE_MAIL = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com"}


def q(value):
    if value is None or value == "":
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    return "'" + str(value).replace("'", "''") + "'"


def find(headers, field):
    lowered = {h.strip().lower(): h for h in headers}
    for cand in CANDIDATES[field]:
        if cand in lowered:
            return lowered[cand]
    return None


def domain_from(website, email):
    if website:
        d = re.sub(r"^https?://", "", website.strip().lower()).split("/")[0]
        d = d[4:] if d.startswith("www.") else d
        if "." in d:
            return d
    if email and "@" in email:
        d = email.split("@", 1)[1].strip().lower()
        if d not in FREE_MAIL:
            return d
    return None


def normalize_linkedin(url):
    url = url.strip().lower().split("?", 1)[0].rstrip("/")
    if "linkedin.com/" not in url:
        return None
    return "https://www.linkedin.com/" + url.split("linkedin.com/", 1)[1]


def parse_ts(value):
    if not value:
        return None
    value = value.strip()
    for fmt in ("%Y-%m-%dT%H:%M:%S.%fZ", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S%z",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%m/%d/%Y %H:%M", "%m/%d/%Y", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(value, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.isoformat()
        except ValueError:
            continue
    return None


def truthy_reply(value):
    if value is None or str(value).strip() == "":
        return None
    v = str(value).strip().lower()
    if v in {"true", "yes", "1"}:
        return True
    if v in {"false", "no", "0"}:
        return False
    if v.isdigit():
        return int(v) > 0
    return parse_ts(v) is not None  # a reply timestamp means they replied


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--client", help="client name (else MUD_CLIENT); not --campaign, which is a past campaign's name")
    ap.add_argument("--campaign", help="Campaign name to use when the export has no campaign column")
    ap.add_argument("--sender", help="Sender identity for these rows (a person's first name)")
    ap.add_argument("--source", default="instantly_csv", help="historical_touches.source (instantly_csv, instantly_api, outflo_api)")
    args = ap.parse_args()
    OUT_DIR = client.pick(args.client).imports

    rows, skipped = [], 0
    for path in args.files:
        with open(path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            headers = reader.fieldnames or []
            cols = {k: find(headers, k) for k in CANDIDATES}
            if not cols["email"] and not cols["linkedin_url"]:
                sys.exit(f"{path}: no email or LinkedIn column found. Headers seen: {headers}")
            if not cols["campaign"] and not args.campaign:
                sys.exit(f"{path}: no campaign column found. Re-run with --campaign \"<name>\"")
            for r in reader:
                get = lambda k: (r.get(cols[k]) or "").strip() if cols[k] else ""
                email = get("email").lower()
                email = email if "@" in email else None
                linkedin = normalize_linkedin(get("linkedin_url"))
                if not email and not linkedin:
                    skipped += 1
                    continue
                status = get("status")
                rows.append({
                    "campaign_name": get("campaign") or args.campaign,
                    "email": email,
                    "linkedin_url": linkedin,
                    "source": args.source,
                    "domain": domain_from(get("website"), email),
                    "first_name": get("first_name"),
                    "last_name": get("last_name"),
                    "company_name": get("company_name"),
                    "sender": args.sender,
                    "lead_status": status,
                    "first_sent_at": parse_ts(get("first_sent")),
                    "last_sent_at": parse_ts(get("last_sent")),
                    "replied": truthy_reply(get("replied")),
                    "interested": (status.lower() in POSITIVE_STATUSES) if status else None,
                })

    if not rows:
        sys.exit("No rows with a valid email or LinkedIn URL found.")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out = OUT_DIR / f"{args.source}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.sql"
    cols = ["campaign_name", "email", "linkedin_url", "source", "domain", "first_name", "last_name", "company_name", "sender",
            "lead_status", "first_sent_at", "last_sent_at", "replied", "interested"]
    updates = ", ".join(f"{c} = coalesce(excluded.{c}, historical_touches.{c})" for c in cols[2:])
    lines = ["-- Generated by scripts/import_instantly_csv.py", "begin;"]
    for r in rows:
        vals = ", ".join(q(r[c]) for c in cols)
        target = "(campaign_name, email)" if r["email"] else "(campaign_name, linkedin_url) where email is null"
        lines.append(f"insert into historical_touches ({', '.join(cols)}) values ({vals}) "
                     f"on conflict {target} do update set {updates};")
    lines += ["commit;", ""]
    out.write_text("\n".join(lines))

    no_domain = sum(1 for r in rows if not r["domain"])
    no_date = sum(1 for r in rows if not r["first_sent_at"] and not r["last_sent_at"])
    print(f"Wrote {out.relative_to(ROOT)}: {len(rows)} rows, {skipped} skipped (no email or LinkedIn URL)")
    print(f"  {len(set(r['campaign_name'] for r in rows))} campaigns, {no_domain} rows without a usable domain, "
          f"{no_date} rows without a send date (dedupe will treat them as touched on import day)")


if __name__ == "__main__":
    main()
