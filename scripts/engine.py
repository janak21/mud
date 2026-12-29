"""Pipeline code steps for the outbound engine. Claude Code does research and copy; this does the rest.

    python scripts/engine.py intake   --campaign spring-launch --company example.com "Example" <archetype>
    python scripts/engine.py identity --campaign spring-launch --domain example.com [more domains]
    python scripts/engine.py fetch    --campaign spring-launch --domain example.com --source pricing_page --url https://example.com/pricing [--via browser|tinyfish]
    python scripts/engine.py pull     --campaign spring-launch --domain example.com [--only job_posts funding]
    python scripts/engine.py history  --campaign spring-launch --domain example.com --url https://example.com/pricing
    python scripts/engine.py snapshot --campaign spring-launch --domain example.com --source job_posts --file jobs.json \
                                      --provider treg --endpoint treg.companies.jobs.search --run-id <id> --cost 0.009 [--url U]
    python scripts/engine.py evidence --campaign spring-launch --domain example.com --file pass_a.json
    python scripts/engine.py validate --campaign spring-launch
    python scripts/engine.py score    --campaign spring-launch [--domain example.com]
    python scripts/engine.py qa-file  --campaign spring-launch --file exports/<client>/drafts/example.com.json
    python scripts/engine.py diagnose --campaign spring-launch --domain example.com --file pass_b.json
    python scripts/engine.py drafts   --campaign spring-launch --domain example.com --file drafts.json
    python scripts/engine.py qa       --campaign spring-launch
    python scripts/engine.py handoff  --campaign spring-launch
    python scripts/engine.py contacts --campaign spring-launch --domain example.com [more domains]
    python scripts/engine.py status   --campaign spring-launch --domain example.com --status SCRAPED [--detail "..."]
    python scripts/engine.py flags    --campaign spring-launch [--resolve <flag_id> --note "rewrote step 1"]
    (diagnose with "tier": "STOP" in the file records a fit stop as PASS_B_FAILED)
    python scripts/engine.py selftest

Config comes from clients/<client>/config and keys from clients/<client>/.env. The client comes from the campaign.
Writes with the service role key. Fetched page text is also saved under exports/<client>/snapshots/<domain>/
so it can be read for Pass A.
"""
import argparse
import contextvars
import hashlib
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from html import unescape
from html.parser import HTMLParser
from pathlib import Path

import client

ROOT = Path(__file__).resolve().parent.parent
CLIENT = None  # set in main() from --campaign
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"


# --------------------------------------------------------------------------- helpers
def load_env():
    return CLIENT.env()


def snap_dir():
    return CLIENT.exports / "snapshots"


_STAMP_CHECKED = False
_STAMP_BUSY = False  # recursion guard: the check itself goes through rest()


def rest(method, path, body=None, params=None, prefer="return=representation"):
    global _STAMP_CHECKED, _STAMP_BUSY
    if not _STAMP_CHECKED and not _STAMP_BUSY:
        _STAMP_BUSY = True
        try:
            client.check_stamp(CLIENT, rest("POST", "rpc/client_product", body={}))
            _STAMP_CHECKED = True  # only after the check passed: a swallowed exit must not skip it next time
        finally:
            _STAMP_BUSY = False
    env = load_env()
    url = f"{env['SUPABASE_URL']}/rest/v1/{path}"
    if params:
        url += "?" + urllib.parse.urlencode(params)
    key = env["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": prefer}
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        hint = f"; run python3 scripts/db.py --client {CLIENT.name} migrate" if path == "rpc/client_product" else ""
        sys.exit(f"Supabase {method} {path} failed: {e.code} {e.read().decode()[:500]}{hint}")


def norm_domain(d):
    d = re.sub(r"^https?://", "", d.strip().lower()).split("/")[0]
    return d[4:] if d.startswith("www.") else d


def company(domain):
    rows = rest("GET", "companies", params={"domain": f"eq.{norm_domain(domain)}", "select": "*"})
    if not rows:
        sys.exit(f"{domain}: not in companies. Run intake first.")
    return rows[0]


# --------------------------------------------------------------------------- stage transitions
# The CLAUDE.md pipeline table: stage -> (statuses it works on, success status, failure status).
# A stage may re-run on its own results. A failure carries forward: no stage picks up another stage's failure,
# and no stage moves a company that is already further down the pipeline.
STAGES = {
    "intake":   ((), "NEW", "DUPLICATE"),
    "scrape":   (("NEW",), "SCRAPED", "SCRAPE_FAILED"),
    "pass_a":   (("SCRAPED",), "EVIDENCED", "PASS_A_FAILED"),
    "validate": (("EVIDENCED",), "VALIDATED", "VALIDATION_FAILED"),
    "pass_b":   (("VALIDATED",), "DIAGNOSED", "PASS_B_FAILED"),
    "draft":    (("DIAGNOSED",), "DRAFTED", "QA_FAILED"),
    "handoff":  (("DRAFTED",), "READY_FOR_CONTACTS", None),
    "contacts": (("READY_FOR_CONTACTS",), "READY_TO_SEND", "NO_CONTACTS"),
    "outcomes": (("READY_TO_SEND",), "SENT", None),
}


def works_on(stage, rerun=True):
    """Statuses a stage may pick up: the one before it, plus its own results when re-running."""
    before, ok, fail = STAGES[stage]
    return set(before) | ({ok, fail} - {None} if rerun else set())


def stage_of(status):
    """(stage, ok) whose result is this status. EXCLUDED is the owner's decision and belongs to no stage."""
    for stage, (_, ok, fail) in STAGES.items():
        if status in (ok, fail):
            return stage, status == ok
    raise ValueError(f"no stage ends in {status}")


def can_move(stage, current):
    return current in works_on(stage)


def gate(campaign, stage, rerun=False):
    """company_ids this stage works on now."""
    sts = ",".join(sorted(works_on(stage, rerun)))
    return [r["company_id"] for r in rest("GET", "campaign_companies", params={"campaign_id": f"eq.{campaign}", "status": f"in.({sts})", "select": "company_id"})]


def _write_status(campaign, company_id, status, detail, current, extra=None):
    # only if the status is still the one we read: two runs at once cannot both move a company
    rest("PATCH", "campaign_companies", {"status": status, "status_detail": detail, **(extra or {})},
         params={"campaign_id": f"eq.{campaign}", "company_id": f"eq.{company_id}", "status": f"eq.{current}"}, prefer="return=minimal")


def current_status(campaign, company_id):
    return rest("GET", "campaign_companies", params={"campaign_id": f"eq.{campaign}", "company_id": f"eq.{company_id}", "select": "status"})[0]["status"]


def advance(campaign, company_id, stage, ok, detail=None, extra=None):
    """The only writer of a stage result. Returns False, and changes nothing, when the company is not at a status
    this stage works on (an earlier failure, an exclusion, or a company already further down the pipeline)."""
    cur = current_status(campaign, company_id)
    target = STAGES[stage][1] if ok else STAGES[stage][2]
    if target is None:
        raise ValueError(f"{stage} has no failure status")
    if not can_move(stage, cur):
        print(f"  {company_id[:8]}: is {cur}; {stage} does not move it to {target}")
        return False
    _write_status(campaign, company_id, target, detail, cur, extra)
    return True


def exclude(campaign, company_id, reason):
    """The owner's exclusion: allowed from any status except SENT."""
    cur = current_status(campaign, company_id)
    if cur == "SENT":
        raise ValueError("a SENT company cannot be excluded")
    _write_status(campaign, company_id, "EXCLUDED", reason, cur)


class _Text(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "template", "head"}
    BLOCK = {"p", "div", "br", "li", "ul", "ol", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6",
             "section", "article", "header", "footer", "table", "dt", "dd", "blockquote", "pre", "main", "nav"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self.skip = max(0, self.skip - 1)
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)


def html_to_text(html):
    p = _Text()
    p.feed(html)
    lines = (re.sub(r"\s+", " ", line).strip() for line in "".join(p.out).splitlines())
    return "\n".join(line for line in lines if line)


def fetch_raw(url):
    """(body, content type) of one plain GET."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*"})
    with urllib.request.urlopen(req, timeout=45) as r:
        body = r.read()
        if r.headers.get("Content-Encoding") == "gzip" or body[:2] == b"\x1f\x8b":
            import gzip
            body = gzip.decompress(body)
        return body.decode(r.headers.get_content_charset() or "utf-8", "replace"), r.headers.get("Content-Type", "")


def fetch_text(url):
    raw, ctype = fetch_raw(url)
    return raw if "html" not in ctype and not raw.lstrip().startswith("<") else html_to_text(raw)


def squash(s):
    """Normalise for quote matching: case, whitespace and typographic quotes only."""
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"').replace(" ", " ")
    return re.sub(r"\s+", " ", s).strip().lower()


def save_local(domain, source, snapshot_id, text):
    path = snap_dir() / domain / f"{source}-{snapshot_id[:8]}.txt"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


# --------------------------------------------------------------------------- stages
def cmd_intake(a):
    camp = rest("GET", "campaigns", params={"campaign_id": f"eq.{a.campaign}", "select": "config"})[0]["config"]
    cooldown = (camp.get("dedupe") or {}).get("cooldown_days", 45)
    for domain, name, archetype in a.company:
        domain = norm_domain(domain)
        c = rest("POST", "companies", {"domain": domain, "name": name}, params={"on_conflict": "domain"},
                 prefer="return=representation,resolution=merge-duplicates")[0]
        existing = rest("GET", "campaign_companies", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}", "select": "status"})
        if existing:
            print(f"{domain}: already in {a.campaign} as {existing[0]['status']}, skipped")
            continue
        status, detail = "NEW", None
        # A company can move domains (acme.xyz -> acme.ai). Check the redirect target and the name too.
        domains = {domain}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"https://{domain}", headers={"User-Agent": UA}), timeout=30) as r:
                domains.add(norm_domain(r.geturl()))
        except Exception:
            pass
        dlist = "(" + ",".join(f'"{d}"' for d in domains) + ")"
        excl = rest("GET", "exclusions", params={"domain": f"in.{dlist}", "select": "reason,scope"})
        touch = rest("GET", "v_recent_touches", params={"domain": f"in.{dlist}", "select": "last_touched_at,campaigns", "order": "last_touched_at.desc"})
        by_name = rest("GET", "historical_touches", params={"company_name": f"ilike.{name}", "select": "campaign_name,last_sent_at,first_sent_at,imported_at",
                                                            "order": "imported_at.desc", "limit": "1"})
        if excl:
            status, detail = "EXCLUDED", f"{excl[0]['scope']}: {excl[0]['reason']}"
        elif touch:
            last = datetime.fromisoformat(touch[0]["last_touched_at"])
            if last > datetime.now(timezone.utc) - timedelta(days=cooldown):
                status, detail = "DUPLICATE", f"touched {last.date()} in {touch[0]['campaigns']} (domains checked: {sorted(domains)})"
        elif by_name:
            h = by_name[0]
            last = datetime.fromisoformat(h["last_sent_at"] or h["first_sent_at"] or h["imported_at"])
            if last > datetime.now(timezone.utc) - timedelta(days=cooldown):
                status, detail = "DUPLICATE", f"company name '{name}' touched {last.date()} in {h['campaign_name']}"
        rest("POST", "campaign_companies", {"campaign_id": a.campaign, "company_id": c["company_id"], "archetype": archetype,
                                             "status": status, "status_detail": detail}, prefer="return=minimal")
        print(f"{domain}: {status}" + (f" ({detail})" if detail else ""))


def insert_snapshot(company_id, source, url, content, provider, endpoint=None, run_id=None, cost=None, ok=True, error=None):
    content = (content or "").replace("\x00", "")  # Postgres text cannot hold NUL
    return rest("POST", "snapshots", {
        "company_id": company_id, "source": source, "url": url, "content": content,
        "content_hash": hashlib.sha256(content.encode()).hexdigest() if content else None,
        "provider": provider, "provider_endpoint": endpoint, "provider_run_id": run_id, "cost_usd": cost,
        "ok": ok, "error": error})[0]["snapshot_id"]


# --------------------------------------------------------------------------- provider-call ledger
# Every paid provider call is logged with who it was for. Set once per company (and per thread) with set_call_context.
_CALL_CTX = contextvars.ContextVar("call_ctx", default={})


def set_call_context(**ctx):
    """campaign_id, company_id and stage for the provider calls that follow (in this thread)."""
    return _CALL_CTX.set(dict(ctx))


def call_row(endpoint, run_id, cost, status, served_by=None, error=None):
    ok = bool(status) and status < 400
    return {**_CALL_CTX.get(), "provider": "treg", "endpoint": endpoint, "served_by": served_by, "provider_run_id": run_id,
            "http_status": status, "cost_usd": round(cost or 0, 6), "ok": ok, "error": None if ok else (error or f"http {status}")[:500]}


def log_call(row):
    """Write one ledger row. If Supabase refuses it, keep it in exports/ so a paid call is never lost."""
    try:
        rest("POST", "provider_calls", row, prefer="return=minimal")
    except (SystemExit, Exception) as e:
        f = CLIENT.exports / "provider_calls_unsaved.jsonl"
        f.parent.mkdir(parents=True, exist_ok=True)
        with f.open("a") as fh:
            fh.write(json.dumps(row | {"save_error": str(e)[:200]}) + "\n")


def treg_call(endpoint, data=None, query=None, max_cost=None, method=None, headers=None):
    """One Treg catalog call. Returns (result, call_id, cost_usd, http_status). `headers` adds request headers,
    e.g. {"X-Treg-Route-Prefer": "exa", "X-Treg-Route-Waterfall": "0"} to pin one child of a routed endpoint."""
    import subprocess
    cmd = ["treg", "--json", "call", endpoint]
    if data is not None:
        cmd += ["--method", "POST", "--data", json.dumps(data)]
    elif method:
        cmd += ["--method", method]
    for k, v in (query or {}).items():
        cmd += ["--query", f"{k}={v}"]
    if max_cost:
        cmd += ["--header", f"X-Treg-Route-Max-Cost: {max_cost}"]
    for k, v in (headers or {}).items():
        cmd += ["--header", f"{k}: {v}"]
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
    except subprocess.TimeoutExpired:  # Treg may still bill a call that hung, so it is logged as failed
        log_call(call_row(endpoint, None, 0.0, None, error="timed out after 240 s; Treg may still bill it"))
        raise RuntimeError(f"treg {endpoint}: timed out after 240 s")
    try:
        d = json.loads(p.stdout, strict=False)
        if not isinstance(d, dict):
            raise ValueError(f"not a JSON object: {p.stdout.strip()[:80]}")
    except ValueError:  # logged out, network down, CLI error: not an answer
        why = (p.stderr or p.stdout or "no output").strip()[-300:]
        log_call(call_row(endpoint, None, 0.0, None, error=why))
        raise RuntimeError(f"treg {endpoint}: {why}")
    meta, res = d.get("_treg", {}), d.get("result")
    cost, status = (meta.get("charged_micro") or 0) / 1e6, meta.get("http_status")
    served = ((res.get("_treg") or {}).get("served_by")) if isinstance(res, dict) else None
    log_call(call_row(endpoint, meta.get("call_id"), cost, status, served, json.dumps(res)[:300] if res is not None else None))
    return res, meta.get("call_id"), cost, status


def fetch_tinyfish(url):
    """Pages that need JavaScript or block plain fetches: Treg's tinyfish.web.fetch (free, highest measured success)."""
    res, call_id, cost, _ = treg_call("tinyfish.web.fetch", {"urls": [url], "format": "markdown", "ttl": 0})
    res = res or {}
    meta = {"call_id": call_id, "charged_micro": cost * 1e6}
    page = (res.get("results") or [{}])[0]
    text = page.get("text") or page.get("markdown") or page.get("content") or ""
    err = None if text else json.dumps(res)[:500]
    return text, err, meta.get("call_id"), (meta.get("charged_micro") or 0) / 1e6


_EXPAND_JS = """() => {
  document.querySelectorAll('details').forEach(d => d.open = true);
  for (const el of document.querySelectorAll('button[aria-expanded="false"], [role="button"][aria-expanded="false"]')) {
    if (!el.closest('nav, header')) { try { el.click() } catch (e) {} }
  }
}"""


def fetch_browser(url):
    """Render in local headless Chromium (Playwright), open FAQ and accordion items, return the visible text. Free.
    Needs: pip install playwright && playwright install chromium"""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        try:
            pg = b.new_page(user_agent=UA)
            pg.goto(url, wait_until="load", timeout=45000)
            pg.wait_for_timeout(2500)
            start = pg.url
            pg.evaluate(_EXPAND_JS)
            pg.wait_for_timeout(1500)
            if pg.url != start:  # a click navigated away: take the page without expanding
                pg.goto(start, wait_until="load", timeout=45000)
                pg.wait_for_timeout(2500)
            text = pg.inner_text("body")
        finally:
            b.close()
    return "\n".join(re.sub(r"\s+", " ", l).strip() for l in text.splitlines() if l.strip())


_PRICE_RE = re.compile(r"[$€£₹¥]\s?\d|\d[\d,.]*\s?(usd|eur|inr|/\s?(mo|month|yr|year|min|hr|hour)|per (month|user|seat|minute|hour|call|request))", re.I)


# Days an ok snapshot is reused instead of fetched again, in any campaign of the client. Pages stay at 7 (the live pricing
# page rule); provider data that changes slowly lasts longer. A campaign's `reuse_days` overrides any source.
REUSE_DAYS = {"job_posts": 14, "funding": 15, "reviews_community": 15, "headcount": 30, "github_stack": 30}


def reuse_days(campaign, source):
    return {**REUSE_DAYS, **(cfg(f"campaigns/{campaign}.yaml").get("reuse_days") or {})}.get(source, 7)


def cmd_fetch(a):
    c = company(a.domain)
    set_call_context(campaign_id=a.campaign, company_id=c["company_id"], stage="scrape")
    days = reuse_days(a.campaign, a.source)
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    for url in a.url:
        recent = rest("GET", "snapshots", params={"company_id": f"eq.{c['company_id']}", "url": f"eq.{url}", "ok": "is.true",
                                                   "fetched_at": f"gte.{since}", "select": "snapshot_id,content"})
        if recent and not a.force:
            path = save_local(c["domain"], a.source, recent[0]["snapshot_id"], recent[0]["content"] or "")
            print(f"{url}: fetched in the last {days} days, reused {recent[0]['snapshot_id']} -> {path.relative_to(ROOT)}")
            continue
        provider, endpoint, run_id, cost = "web_fetch", None, None, None
        try:
            if a.via == "tinyfish":
                provider, endpoint = "treg", "tinyfish.web.fetch"
                text, err, run_id, cost = fetch_tinyfish(url)
            elif a.via == "browser":
                provider, endpoint = "browser", "playwright.chromium"
                text, err = fetch_browser(url), None
            else:
                text, err = fetch_text(url), None
            ok = not err
            if ok and len(text) < 200:
                ok, err = False, f"only {len(text)} chars of text (page probably renders with JavaScript)"
            elif ok and not a.via and a.source == "pricing_page" and not _PRICE_RE.search(text):
                ok, err = False, "no prices in the plain HTML (probably rendered with JavaScript): fetch again with --via browser"
        except Exception as e:  # network or HTTP error: still logged, the bake-off view needs failures
            text, ok, err = "", False, str(e)[:500]
        sid = insert_snapshot(c["company_id"], a.source, url, text, provider, endpoint, run_id, cost, ok=ok, error=err)
        path = save_local(c["domain"], a.source, sid, text) if text else None
        print(f"{url}: {'ok' if ok else 'FAILED ' + err} {len(text)} chars, snapshot {sid}" + (f" -> {path.relative_to(ROOT)}" if path else ""))


def _jobs_text(r):
    rows = ((r or {}).get("output") or {}).get("jobs") or []
    out = []
    for j in rows:
        at = j.get("attributes") or j
        out.append(f"TITLE: {at.get('title')}\nURL: {at.get('url')}\nFIRST SEEN: {at.get('first_seen_at')}\n{at.get('description') or ''}\n---")
    return "\n".join(out), len(rows)


def _funding_text(r):
    rows = (r or {}).get("data") or []
    out = []
    for f in rows:
        at = f.get("attributes") or {}
        out.append(f"DATE: {at.get('effective_date')}  TYPE: {at.get('financing_type')} ({at.get('financing_type_normalized')})  "
                   f"AMOUNT: {at.get('amount')} {at.get('amount_normalized') or ''}  SOURCE: {(at.get('sources') or [{}])[0].get('url') if at.get('sources') else ''}")
    return "\n".join(out), len(rows)


def _reddit_text(r):
    rows = (r or {}).get("posts") or (r or {}).get("data") or []
    out = [f"URL: {p.get('url') or p.get('permalink')}\nSUBREDDIT: {p.get('subreddit')}  DATE: {p.get('created_utc') or p.get('created_at')}\n"
           f"TITLE: {p.get('title')}\n{p.get('selftext') or p.get('body') or ''}\n---" for p in rows]
    return "\n".join(out), len(rows)


# Public job boards: free, and the company's own list of open roles. Only a board linked from the company's own site
# counts: a board guessed from the name can belong to another company (bird -> Bird the scooter company).
# shortcut: Greenhouse, Lever and Ashby, found in raw HTML only; a careers page that loads its board with JavaScript
# falls back to Treg. Add Workable or a browser render when coverage matters.
BOARDS = {
    "greenhouse": (r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board(?:/js)?\?for=)?([\w-]+)",
                   "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true"),
    "lever": (r"jobs\.lever\.co/([\w.-]+)", "https://api.lever.co/v0/postings/{}?mode=json"),
    "ashby": (r"jobs\.ashbyhq\.com/([\w.-]+)", "https://api.ashbyhq.com/posting-api/job-board/{}"),
}


def board_in(html):
    """(board, slug) of the first job board link in a page, or None."""
    for board, (pattern, _) in BOARDS.items():
        slugs = [s.strip(".") for s in re.findall(pattern, html) if s.lower() not in ("embed", "api", "jobs")]
        if slugs:
            return board, slugs[0]
    return None


def find_board(domain):
    """The job board linked from the company's homepage or from up to two of its careers pages, or None."""
    pages, read = [f"https://{domain}"], 0
    while pages and read < 3:
        url = pages.pop(0)
        read += 1
        try:
            page = fetch_raw(url)[0]
        except Exception:
            continue
        if found := board_in(page):
            return found
        pages += [u for u in (urllib.parse.urljoin(url, h) for h in re.findall(r'href=["\']([^"\'#]*(?:careers|jobs|join)[^"\'#]*)', page, re.I))
                  if domain in urllib.parse.urlparse(u).netloc][:2]
    return None


def board_text(board, data, full=25):
    """Job posts from a board's API answer in the job_posts layout, newest first. Every open role is listed; the
    newest `full` keep their description, so a large company stays readable."""
    if board == "greenhouse":
        jobs = [(j.get("title"), j.get("absolute_url"), j.get("first_published") or j.get("updated_at"),
                 html_to_text(unescape(j.get("content") or ""))) for j in data.get("jobs") or []]
    elif board == "lever":
        jobs = [(j.get("text"), j.get("hostedUrl"), datetime.fromtimestamp(j["createdAt"] / 1000, timezone.utc).isoformat() if j.get("createdAt") else None,
                 "\n".join([j.get("descriptionPlain") or ""] + [f"{x.get('text')}\n{html_to_text(x.get('content') or '')}" for x in j.get("lists") or []]
                           + [j.get("additionalPlain") or ""]).strip()) for j in (data if isinstance(data, list) else [])]
    else:
        jobs = [(j.get("title"), j.get("jobUrl"), j.get("publishedAt"), j.get("descriptionPlain") or "")
                for j in data.get("jobs") or [] if j.get("isListed", True)]
    jobs.sort(key=lambda j: j[2] or "", reverse=True)
    return "\n".join(f"TITLE: {t}\nURL: {u}\nFIRST SEEN: {s}\n" + (d if i < full else "(older role: description not stored)") + "\n---"
                     for i, (t, u, s, d) in enumerate(jobs)), len(jobs)


def pain_sources(lib):
    """The snapshot sources a client's pain library reads: active signals, context modifiers and timing signals."""
    used = {s["source"] for p in lib.get("pains") or [] for s in p.get("signals") or [] if s.get("active", True)}
    used |= {x for m in lib.get("context_modifiers") or [] for x in m.get("sources") or []}
    return used | {t["source"] for t in lib.get("timing_signals") or []}  # check_config makes every timing signal name one


def cmd_pull(a):
    """Provider sources for one company through Treg: job posts, headcount, funding, tech stack, community posts.
    Only the ones this client's pain library reads: a paid source no signal uses is never bought."""
    c = company(a.domain)
    set_call_context(campaign_id=a.campaign, company_id=c["company_id"], stage="scrape")
    name = c["name"] or c["domain"]
    lib = cfg("pain_library.yaml")
    used, topic = pain_sources(lib), lib.get("community_query") or ""  # topic: the client's pain words for the community search
    plan = [
        ("job_posts", "treg.companies.jobs.search", dict(data={"domain": c["domain"], "name": name, "limit": 25}, max_cost=0.15,  # pinned: PredictLeads bills per call, the route's first choice bills per row
                                                         headers={"X-Treg-Route-Prefer": "predictleads", "X-Treg-Route-Waterfall": "0"}), _jobs_text),
        ("headcount", "treg.companies.enrich", dict(data={"domain": c["domain"]}, max_cost=0.03),
         lambda r: (json.dumps((r or {}).get("output") or {}, indent=1), 1 if (r or {}).get("output") else 0)),
        ("funding", "predictleads.companies.financing_events", dict(query={"company_id_or_domain": c["domain"], "limit": 50}), _funding_text),
        ("github_stack", "tomba.companies.tech_stack", dict(query={"domain": c["domain"]}),
         lambda r: ("\n".join(f"{t.get('name')} ({', '.join(x.get('name') for x in t.get('categories') or [])})" for t in (r or {}).get("data") or []),
                    len((r or {}).get("data") or []))),
        ("reviews_community", "scrapecreators.reddit.search.posts", dict(query={"query": f'"{name}" {topic}'.strip(), "sort": "relevance", "timeframe": "year"}), _reddit_text),
    ]
    for source, endpoint, kw, fmt in plan:
        if a.only and source not in a.only:
            continue
        if not a.only and source not in used:
            print(f"{c['domain']} {source}: no signal in this client's pain library reads it, not bought")
            continue
        days = reuse_days(a.campaign, source)
        since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        recent = [] if a.force else rest("GET", "snapshots", params={"company_id": f"eq.{c['company_id']}", "source": f"eq.{source}",
                                                                      "fetched_at": f"gte.{since}", "select": "snapshot_id,content,ok,error", "order": "fetched_at.desc", "limit": "1"})
        if recent and not recent[0]["ok"] and (recent[0]["error"] or "").startswith("no rows (http 200)"):
            print(f"{c['domain']} {source}: the provider had no rows in the last {days} days, not asked again")  # an answer, not a failure
            continue
        if recent and recent[0]["ok"]:  # the local copy too: the snapshot may come from another campaign or another machine, and Pass A reads files
            path = save_local(c["domain"], source, recent[0]["snapshot_id"], recent[0]["content"] or "")
            print(f"{c['domain']} {source}: fetched in the last {days} days, reused {recent[0]['snapshot_id'][:8]} -> {path.relative_to(ROOT)}")
            continue
        if source == "job_posts" and (board := find_board(c["domain"])):  # the company's own board first: free
            api = BOARDS[board[0]][1].format(board[1])
            try:
                text, n = board_text(board[0], json.loads(fetch_raw(api)[0]))
                sid = insert_snapshot(c["company_id"], source, api, text, "ats", f"{board[0]}.jobs", None, 0, ok=n > 0,
                                      error=None if n else "no rows (http 200): the company's own job board lists no open roles")
                path = save_local(c["domain"], source, sid, text) if text else None
                print(f"{c['domain']} {source}: {board[0]} board {board[1]}, {n} roles $0 snapshot {sid[:8]}" + (f" -> {path.relative_to(ROOT)}" if path else ""))
                continue
            except Exception as e:  # a board that moved or broke: Treg finds the posts instead
                print(f"{c['domain']} {source}: {board[0]} board {board[1]} failed ({str(e)[:80]}), asking Treg")
        try:
            res, call_id, cost, status = treg_call(endpoint, **kw)
            text, n = fmt(res)
            ok, err = n > 0, None if n > 0 else f"no rows (http {status}): {json.dumps(res)[:300]}"
        except Exception as e:
            text, n, call_id, cost, ok, err = "", 0, None, None, False, str(e)[:500]
        sid = insert_snapshot(c["company_id"], source, None, text, "treg", endpoint, call_id, cost, ok=ok, error=err)
        path = save_local(c["domain"], source, sid, text) if text else None
        print(f"{c['domain']} {source}: {'ok' if ok else 'FAILED ' + str(err)[:120]} {n} rows ${cost} snapshot {sid[:8]}" + (f" -> {path.relative_to(ROOT)}" if path else ""))


def visible_versions(rows, url, n):
    """Read up to n captures spread across the window and keep each one whose visible text differs from the one before.
    A JavaScript page that is empty in the raw capture is rendered from the replay in the browser."""
    picks = sorted({round(i * (len(rows) - 1) / max(1, n - 1)) for i in range(min(n, len(rows)))})
    out = []
    for i in picks:
        ts = rows[i][0]
        text = fetch_text(f"https://web.archive.org/web/{ts}id_/{url}")
        if len(text) < 200:
            try:
                text = fetch_browser(f"https://web.archive.org/web/{ts}/{url}")
            except Exception:
                pass
        if len(text) >= 200 and (not out or squash(text) != squash(out[-1][1])):  # an empty JavaScript shell is not a version
            out.append((ts, text))
    return out


def cmd_history(a):
    """page_history from the Wayback Machine: distinct captures of the pricing page in the window, plus the oldest one's text.
    Captures differ on any byte (scripts, CSS), so Pass A must compare the visible text before it claims a pricing change."""
    c = company(a.domain)
    since = (datetime.now(timezone.utc) - timedelta(days=a.days)).strftime("%Y%m%d")
    cdx = f"https://web.archive.org/cdx/search/cdx?url={urllib.parse.quote(a.url, safe='')}&from={since}&output=json&collapse=digest&fl=timestamp,statuscode"
    try:
        import time
        for attempt in range(3):  # the Wayback index often answers 503 for a moment
            try:
                with urllib.request.urlopen(urllib.request.Request(cdx, headers={"User-Agent": UA}), timeout=60) as r:
                    rows = [x for x in json.loads(r.read() or b"[]")[1:] if x[1] == "200"]
                break
            except urllib.error.HTTPError as e:
                if e.code != 503 or attempt == 2:
                    raise
                time.sleep(15)
        if not rows:
            raise ValueError(f"no captures since {since}")
        versions = visible_versions(rows, a.url, a.captures)
        content = (f"DISTINCT CAPTURES SINCE {since}: {len(rows)}\nTIMESTAMPS: {', '.join(x[0] for x in rows)}\n"
                   f"CAPTURES READ: {', '.join(v[0] for v in versions)} (oldest first). DISTINCT VISIBLE VERSIONS: {len(versions)}\n"
                   "Each version below has different visible text from the one before it (scripts and CSS ignored). "
                   "Compare the newest version with the live pricing page for one more change.\n\n"
                   + "\n\n".join(f"=== VERSION {i} CAPTURE {ts} ===\n{text}" for i, (ts, text) in enumerate(versions, 1)))
        ok, err = True, None
    except Exception as e:
        content, ok, err = "", False, str(e)[:500]
    sid = insert_snapshot(c["company_id"], "page_history", a.url, content, "wayback", "cdx+id_", None, 0, ok=ok, error=err)
    path = save_local(c["domain"], "page_history", sid, content) if content else None
    print(f"{c['domain']} page_history: {'ok ' + content.splitlines()[0] if ok else 'FAILED ' + err} snapshot {sid[:8]}" + (f" -> {path.relative_to(ROOT)}" if path else ""))


def cmd_snapshot(a):
    c = company(a.domain)
    content = Path(a.file).read_text()
    sid = insert_snapshot(c["company_id"], a.source, a.url, content, a.provider, a.endpoint, a.run_id, a.cost,
                          ok=not a.failed, error=a.error)
    path = save_local(c["domain"], a.source, sid, content)
    print(f"{a.domain} {a.source}: snapshot {sid} ({a.provider} {a.endpoint}, ${a.cost}) -> {path.relative_to(ROOT)}")


def cmd_evidence(a):
    c = company(a.domain)
    if not can_move("pass_a", current_status(a.campaign, c["company_id"])):
        sys.exit(f"{a.domain}: is {current_status(a.campaign, c['company_id'])}, Pass A evidence not loaded")
    try:
        rows = json.loads(Path(a.file).read_text())
        bad = [r["signal_id"] for r in rows if len(r["quote"]) > 300]
        if bad:
            raise ValueError(f"quote over 300 characters for {', '.join(bad)}")
    except (OSError, ValueError, KeyError, TypeError) as e:  # an unreadable Pass A answer is the stage's failure
        advance(a.campaign, c["company_id"], "pass_a", False, f"Pass A output rejected: {str(e)[:200]}")
        print(f"{a.domain}: PASS_A_FAILED ({e})"); return
    if rows:
        rest("POST", "evidence", [{"campaign_id": a.campaign, "company_id": c["company_id"], **{k: r[k] for k in
              ("pain_id", "signal_id", "weight", "quote", "url", "snapshot_id")}} for r in rows], prefer="return=minimal")
    advance(a.campaign, c["company_id"], "pass_a", True, f"{len(rows)} evidence rows")
    print(f"{a.domain}: {len(rows)} evidence rows, EVIDENCED")


def cmd_validate(a):
    todo = set(gate(a.campaign, "validate", rerun=True))
    rows = [r for r in rest("GET", "evidence", params={"campaign_id": f"eq.{a.campaign}", "validated": "is.null",
                                                         "select": "evidence_id,company_id,quote,url,snapshot_id"}) if r["company_id"] in todo]
    fetch_failed = {}
    snaps = {}
    for r in rows:
        if r["snapshot_id"] and r["snapshot_id"] not in snaps:
            snaps[r["snapshot_id"]] = rest("GET", "snapshots", params={"snapshot_id": f"eq.{r['snapshot_id']}", "select": "provider,content"})[0]
    live = {}
    for r in rows:
        q = squash(r["quote"])
        snap = snaps.get(r["snapshot_id"])
        rendered = bool(snap and snap["provider"] == "browser")  # a rendered page is re-rendered, never trusted from storage
        key = (r["url"], rendered)
        if key not in live:
            try:
                live[key] = squash(fetch_browser(r["url"]) if rendered else fetch_text(r["url"]))
            except Exception as e:
                live[key] = e
        page = live[key]
        if isinstance(page, str) and q in page:
            ok, note = True, "quote found on live page"
        elif snap and snap["provider"] not in ("web_fetch", "browser") and q in squash(snap["content"] or ""):
            # Provider data (job posts, reviews) is often not fetchable as plain HTML. Match the stored provider response.
            ok, note = True, f"quote found in stored {snap['provider']} response; live page " + ("did not contain it" if isinstance(page, str) else f"failed: {str(page)[:120]}")
        else:
            ok, note = False, "quote not on live page" if isinstance(page, str) else f"live fetch failed: {str(page)[:200]}"
        fetch_failed.setdefault(r["company_id"], []).append(not ok and not isinstance(page, str))
        rest("PATCH", "evidence", {"validated": ok, "validated_at": datetime.now(timezone.utc).isoformat(), "validation_note": note},
             params={"evidence_id": f"eq.{r['evidence_id']}"}, prefer="return=minimal")
        print(f"{'PASS' if ok else 'FAIL'} {r['evidence_id'][:8]} {r['url']}: {note}")
    # every company at EVIDENCED moves, also one whose Pass A found nothing (an empty answer is a valid result).
    # It fails only when no row could be checked at all: every live fetch failed and nothing matched a stored response.
    for cid in set(gate(a.campaign, "validate")) | set(fetch_failed):
        mine = rest("GET", "evidence", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{cid}", "select": "validated"})
        passed = sum(1 for m in mine if m["validated"])
        cant = fetch_failed.get(cid) or []
        if cant and all(cant):
            advance(a.campaign, cid, "validate", False, f"0 of {len(mine)} rows could be checked: every live fetch failed")
        else:
            advance(a.campaign, cid, "validate", True, f"{passed} of {len(mine)} evidence rows validated")


def score_pains(evidence, requires, points):
    """Tier points per pain from validated evidence.
    `points` maps signal_id to its current library points (0 when the signal is off), so a weight change re-scores old evidence.
    Paired rule: a signal with `requires` counts only if every required signal is validated for the company.
    Independence rule: signals from the same URL count once (the strongest of them)."""
    valid = [e for e in evidence if e["validated"]]
    have = {e["signal_id"] for e in valid if points.get(e["signal_id"])}
    scores = {}
    for pain in {e["pain_id"] for e in valid}:
        by_url = {}
        for e in valid:
            if e["pain_id"] != pain or not set(requires.get(e["signal_id"]) or []) <= have:
                continue
            by_url[e["url"]] = max(by_url.get(e["url"], 0), points.get(e["signal_id"], 0))
        scores[pain] = sum(by_url.values())
    return scores


def signal_points(lib):
    pts = {"strong": lib["scoring"]["strong"], "weak": lib["scoring"]["weak"]}
    return {s["id"]: 0 if s.get("active") is False else pts[s["weight"]] for p in lib["pains"] for s in p["signals"]}


def tier_for(score, lib):
    s = lib["scoring"]
    return "A" if score >= s["tier_a_min"] else "B" if score >= s["tier_b_min"] else "C"


def cmd_score(a):
    lib = cfg("pain_library.yaml")
    requires = {s["id"]: s.get("requires") for p in lib["pains"] for s in p["signals"]}
    sev = {p["id"]: p["severity"] for p in lib["pains"]}
    names = {p["id"]: p["name"] for p in lib["pains"]}
    points = signal_points(lib)
    ev = rest("GET", "evidence", params={"campaign_id": f"eq.{a.campaign}", "select": "evidence_id,company_id,pain_id,signal_id,weight,url,validated"})
    comps = {c["company_id"]: c["domain"] for c in rest("GET", "companies", params={"select": "company_id,domain"})}
    for cid in sorted({e["company_id"] for e in ev}, key=lambda x: comps[x]):
        if a.domain and comps[cid] not in a.domain:
            continue
        mine = [e for e in ev if e["company_id"] == cid]
        scores = score_pains(mine, requires, points)
        ranked = sorted(scores.items(), key=lambda kv: (-kv[1], -sev[kv[0]]))
        print(f"{comps[cid]}: {sum(1 for e in mine if e['validated'])}/{len(mine)} validated")
        for pain, sc in ranked:
            ids = [e["evidence_id"] for e in mine if e["pain_id"] == pain and e["validated"]]
            print(f"   pain {pain} {names[pain]} (severity {sev[pain]}): {sc} points -> Tier {tier_for(sc, lib)}  evidence {ids}")


def decide(evidence, lib, pain_id):
    """The Diagnosis from validated evidence and the agent's pain choice. The agent chooses only the pain:
    one with the top score and, among those, the top severity (specificity, the last tie-break, is its judgement),
    or None for a Tier C fork email (also used to move a company down when the pain's premise is false).
    Score, Tier and evidence ids always come from the evidence. Raises ValueError for a choice the rules forbid."""
    requires = {sg["id"]: sg.get("requires") for p in lib["pains"] for sg in p["signals"]}
    points = signal_points(lib)
    sev = {p["id"]: p["severity"] for p in lib["pains"]}
    scores = score_pains(evidence, requires, points)
    valid = [e for e in evidence if e["validated"]]
    top = max(scores.values(), default=0)
    if pain_id is None:
        return {"pain_id": None, "tier": "C", "score": top, "evidence_ids": [e["evidence_id"] for e in valid]}
    if pain_id not in scores:
        raise ValueError(f"pain {pain_id} has no validated evidence")
    if tier_for(scores[pain_id], lib) == "C":
        raise ValueError(f"pain {pain_id} scores {scores[pain_id]}, under the Tier B minimum: Tier C asserts no pain (pain_id null)")
    tied = [x for x, sc in scores.items() if sc == top]
    allowed = sorted(x for x in tied if sev[x] == max(sev[t] for t in tied))
    if pain_id not in allowed:
        raise ValueError(f"pain {pain_id} ({scores[pain_id]} points, severity {sev[pain_id]}) is not a top pain; choose from {allowed} or null")
    have = {e["signal_id"] for e in valid if points.get(e["signal_id"])}
    ids = [e["evidence_id"] for e in valid if e["pain_id"] == pain_id and points.get(e["signal_id"])
           and set(requires.get(e["signal_id"]) or []) <= have]
    return {"pain_id": pain_id, "tier": tier_for(scores[pain_id], lib), "score": scores[pain_id], "evidence_ids": ids}


def cmd_diagnose(a):
    c = company(a.domain)
    d = json.loads(Path(a.file).read_text())
    if d.get("tier") == "STOP":  # Pass B found the company is not a fit (acquired, wrong company, nothing the product could serve)
        advance(a.campaign, c["company_id"], "pass_b", False, f"fit stop: {d.get('rationale')}")
        print(f"{a.domain}: fit stop, PASS_B_FAILED")
        return
    ev = rest("GET", "evidence", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}",
                                         "select": "evidence_id,pain_id,signal_id,url,validated"})
    try:
        x = decide(ev, cfg("pain_library.yaml"), d.get("pain_id"))
    except ValueError as e:
        advance(a.campaign, c["company_id"], "pass_b", False, f"Pass B choice rejected: {e}")
        print(f"{a.domain}: PASS_B_FAILED ({e})"); return
    said = {k: d.get(k) for k in ("tier", "score") if d.get(k) is not None and d.get(k) != x[k]}
    if said:
        print(f"{a.domain}: the agent wrote {said}; the evidence gives tier {x['tier']}, score {x['score']} (stored)")
    body = {"campaign_id": a.campaign, "company_id": c["company_id"], **x, "context_modifiers": d.get("context_modifiers") or [],
            "timing_signals": d.get("timing_signals") or [], "timing_score": d.get("timing_score") or 0,
            "lead_persona": d.get("lead_persona"), "rationale": d.get("rationale"), "unmatched_notes": d.get("unmatched_notes"),
            "model": d.get("model")}
    cur = current_status(a.campaign, c["company_id"])
    if not can_move("pass_b", cur):
        print(f"{a.domain}: is {cur}, diagnosis not stored"); return
    rest("POST", "diagnoses", body, params={"on_conflict": "campaign_id,company_id"}, prefer="return=minimal,resolution=merge-duplicates")
    advance(a.campaign, c["company_id"], "pass_b", True, f"Tier {x['tier']}, pain {x['pain_id']}, score {x['score']}",
            extra={"priority_score": d.get("timing_score") or 0})
    print(f"{a.domain}: Tier {x['tier']} pain {x['pain_id']} score {x['score']}, DIAGNOSED")


def suggestion(subject, body, proof_id, recipe):
    """The engine's version beside a Draft a person edited; the Owner accepts or rejects it as a whole.
    recipe is the hash of the settings that wrote it: accepting it makes the Draft current under them."""
    return {"suggested_subject": subject, "suggested_body": body, "suggested_proof_id": proof_id,
            "suggested_at": datetime.now(timezone.utc).isoformat(), "suggested_recipe_hash": recipe}


def draft_write_action(existing, subject, body, proof_id):
    """What a pipeline re-run may do to a stored Company Draft. Human work wins: a Draft a person edited
    is never replaced; the engine's version goes beside it as a suggestion for the Owner to accept or reject."""
    if existing is None:
        return "insert"
    if (existing["subject"], existing["body"], existing["proof_id"]) == (subject, body, proof_id):
        return "same"
    return "suggest" if existing["human_edited"] else "update"


def recipe_hash(step):
    """The settings that wrote a step's Draft: md5 of structure|word_cap|model. app/lib/recipe.ts and the runs migration
    compute the same (tests/run_cases.json). A Draft whose hash differs from its step's current one is out of date."""
    s = step or {}
    cap = s.get("word_cap")
    return hashlib.md5(f"{s.get('structure') or ''}|{'' if cap is None else cap}|{s.get('model') or ''}".encode()).hexdigest()


def cmd_drafts(a):
    c = company(a.domain)
    rows = json.loads(Path(a.file).read_text())
    try:
        steps = {s["step"]: s for s in (cfg(f"campaigns/{a.campaign}.yaml").get("sequence") or [])}
    except FileNotFoundError:  # the self-test runs on a temp client
        steps = {}
    q = {"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}"}
    stored = {(d["step"], d["channel"]): d for d in rest("GET", "drafts", params=q | {
        "contact_id": "is.null", "select": "draft_id,step,channel,subject,body,proof_id,human_edited"})}
    counts = {}
    for r in rows:
        ch, subj, body, pid = r.get("channel", "email"), r.get("subject"), r["body"], r.get("proof_id")
        cur = stored.get((r["step"], ch))
        # Claude Code writes the Draft, not the step's model (that one is for runs from the app): the hash says so, and a
        # Draft written here shows out of date while the step names a model
        h = recipe_hash(dict(steps.get(r["step"]) or {}, model=None)) if ch == "email" else None
        act = draft_write_action(cur, subj, body, pid)
        if act == "update":
            change = {"subject": subj, "body": body, "proof_id": pid, "qa_passed": None, "qa_errors": [], "word_count": None,
                      "recipe_hash": h}
            # checked again at write time: a person may have edited it since it was read
            if not rest("PATCH", "drafts", change, params={"draft_id": f"eq.{cur['draft_id']}", "human_edited": "is.false"}):
                act = "suggest"
        counts[act] = counts.get(act, 0) + 1
        if act == "insert":
            d = rest("POST", "drafts", {"campaign_id": a.campaign, "company_id": c["company_id"], "step": r["step"], "channel": ch,
                                        "subject": subj, "body": body, "proof_id": pid, "recipe_hash": h})[0]
            rest("POST", "draft_revisions", {"draft_id": d["draft_id"], "subject": subj, "body": body, "kind": "engine", "author": "engine"},
                 prefer="return=minimal")
        elif act == "update":
            copies = q | {"step": f"eq.{r['step']}", "channel": f"eq.{ch}", "contact_id": "not.is.null"}
            # Contact copies follow their Company Draft, except a copy a person changed
            followed = rest("PATCH", "drafts", change, params=copies | {"human_edited": "is.false"}) or []
            rest("POST", "draft_revisions", [{"draft_id": x, "subject": subj, "body": body, "kind": "engine", "author": "engine"}
                                             for x in [cur["draft_id"]] + [f["draft_id"] for f in followed]], prefer="return=minimal")
            # ... and a copy a person changed keeps its text, with the engine's version beside it
            rest("PATCH", "drafts", suggestion(subj, body, pid, h), params=copies | {"human_edited": "is.true"},
                 prefer="return=minimal")
        elif act == "suggest":
            rest("PATCH", "drafts", suggestion(subj, body, pid, h), params={"draft_id": f"eq.{cur['draft_id']}"}, prefer="return=minimal")
    print(f"{a.domain}: " + ", ".join(f"{n} {k}" for k, n in sorted(counts.items())) + ". Run qa next.")


# --------------------------------------------------------------------------- QA
def load_yaml(path):
    import yaml  # pyyaml, already required by the seed script
    return yaml.safe_load((ROOT / path).read_text())


def cfg(name):
    """A file from this client's config folder, e.g. cfg("pain_library.yaml") or cfg(f"campaigns/{slug}.yaml")."""
    import yaml
    return yaml.safe_load((CLIENT.config / name).read_text())


def qa_check(body, step, channel, word_cap, rules, proof_line=None, proof_ok=True, subject=None):
    errors = []
    text = body + ("\n" + subject if subject else "")
    low = text.lower()
    for ch in rules["banned_characters"]:
        if ch in text:
            errors.append(f"banned character {ch!r}")
    for w in rules["banned_words"]:
        if re.search(rf"\b{re.escape(w)}\b", low):
            errors.append(f"banned word '{w}'")
    for p in rules["banned_phrases"]:
        if p.lower() in low:
            errors.append(f"banned phrase '{p}'")
    for cust in rules["banned_customers"]:
        if re.search(rf"\b{re.escape(cust.lower())}\b", low):
            errors.append(f"banned customer '{cust}'")
    for bp in rules["banned_patterns"]:
        if re.search(bp["pattern"], text):
            errors.append(bp["reason"])
    lines = [line for line in body.splitlines() if line.strip()]
    # A sentence end is . or ? then a space then a new word. "Zeta.ai launches" has no space after the dot.
    next_word = r"[.?]\s+[a-z]" if channel == "linkedin_dm" else r"[.?]\s+[A-Z]"
    for line in lines:
        if re.search(next_word, line):
            errors.append(f"more than one sentence on a line: {line[:60]!r}")
    first = lines[0] if lines else ""
    if re.match(r"(hi|hey|hello|dear)\b", first.lower()):
        errors.append("greeting line")
    if step == 1 and channel == "email" and not any(first.startswith(o) for o in rules["structure"]["email_1_openers"]):
        errors.append("email 1 must open with 'I saw' or 'I noticed'")
    cased = body
    for name in rules["structure"].get("linkedin_keep_case") or []:  # a name the client keeps cased even in an all-lowercase DM
        cased = cased.replace(name, name.lower())
    if channel == "linkedin_dm" and cased != body.lower():
        errors.append("LinkedIn DM must be lowercase")
    if body.count("?") > rules["structure"]["max_questions_per_email"]:
        errors.append(f"{body.count('?')} questions, max {rules['structure']['max_questions_per_email']}")
    words = len(re.findall(r"\S+", body))
    if word_cap and words > word_cap:
        errors.append(f"{words} words, cap {word_cap}")
    # Word for word, but a line break may separate the proof's sentences (one sentence per line).
    if proof_line is not None and re.sub(r"\s+", " ", proof_line) not in re.sub(r"\s+", " ", body):
        errors.append("proof line not used word for word")
    if not proof_ok:
        errors.append("proof not approved for this campaign")
    return errors, words


# These rules block export ; every other QA error only warns.
QA_BLOCKING = ("banned customer", "proof line not used word for word", "proof not approved for this campaign", "unknown proof_id")


def blocking(errors):
    """The QA errors that stop a Draft from being exported."""
    return [e for e in errors if e.startswith(QA_BLOCKING)]


def proof_usable(p, campaign, approved):
    """approved anywhere; per_campaign_approval only if the campaign lists it; scoped only in its campaigns; reply_only never."""
    return not p["reply_only"] and (p["status"] == "approved" or (p["status"] == "per_campaign_approval" and p["proof_id"] in approved)
                                    or (p["status"] == "scoped" and campaign in (p["scope"] or [])))


def cmd_qa_file(a):
    """QA a drafts JSON file before it is loaded (Pass B agents use this). Reads the YAML config, not Supabase."""
    rules = cfg("voice_rules.yaml")
    camp = cfg(f"campaigns/{a.campaign}.yaml")
    caps = {s["step"]: s.get("word_cap") for s in camp.get("sequence", [])}
    approved = set(camp.get("approved_proofs") or [])
    proofs = {p["id"]: {"proof_id": p["id"], "status": p["status"], "line": p["line"], "scope": p.get("scope"),
                        "reply_only": bool(p.get("reply_only"))} for p in cfg("proof_bank.yaml")["proofs"]}
    bad = 0
    for f in a.file:
        for r in json.loads(Path(f).read_text()):
            p = proofs.get(r.get("proof_id")) if r.get("proof_id") else None
            channel = r.get("channel", "email")
            cap = caps.get(r["step"]) or rules["default_word_caps"].get(channel)
            errors, words = qa_check(r["body"], r["step"], channel, cap, rules, p["line"] if p else None,
                                     p is None or proof_usable(p, a.campaign, approved), r.get("subject"))
            if r.get("proof_id") and p is None:
                errors.append(f"unknown proof_id {r['proof_id']}")
            bad += bool(errors)
            print(f"{Path(f).stem} step {r['step']} ({words} words): {'; '.join(errors) if errors else 'PASS'}")
    sys.exit(1 if bad else 0)


def cmd_qa(a):
    rules = cfg("voice_rules.yaml")
    camp = rest("GET", "campaigns", params={"campaign_id": f"eq.{a.campaign}", "select": "config"})[0]["config"]
    caps = {s["step"]: s.get("word_cap") for s in camp.get("sequence", [])}
    approved = set(camp.get("approved_proofs") or [])
    proofs = {p["proof_id"]: p for p in rest("GET", "proof_bank", params={"select": "proof_id,status,line,scope,reply_only"})}
    drafts = rest("GET", "drafts", params={"campaign_id": f"eq.{a.campaign}", "select": "draft_id,company_id,step,channel,subject,body,proof_id"})
    failed_companies, all_companies = set(), set()
    for d in drafts:
        all_companies.add(d["company_id"])
        p = proofs.get(d["proof_id"]) if d["proof_id"] else None
        proof_ok = p is None or proof_usable(p, a.campaign, approved)
        cap = caps.get(d["step"]) or rules["default_word_caps"].get(d["channel"])
        errors, words = qa_check(d["body"], d["step"], d["channel"], cap, rules, p["line"] if p else None, proof_ok, d["subject"])
        rest("PATCH", "drafts", {"qa_passed": not errors, "qa_errors": errors, "word_count": words},
             params={"draft_id": f"eq.{d['draft_id']}"}, prefer="return=minimal")
        if errors:
            failed_companies.add(d["company_id"])
        print(f"{'PASS' if not errors else 'FAIL'} step {d['step']} {d['draft_id'][:8]} ({words} words){': ' + '; '.join(errors) if errors else ''}")
    if a.set_status:  # companies already past drafting keep their status (advance refuses to move them back)
        for cid in all_companies:
            advance(a.campaign, cid, "draft", cid not in failed_companies,
                    "QA errors on one or more steps" if cid in failed_companies else "all steps passed QA")


def cmd_handoff(a):
    """Stage 6: every DRAFTED company (Tier C too) goes to the Clay contact request, then READY_FOR_CONTACTS."""
    import csv
    lib = cfg("pain_library.yaml")
    pains = {p["id"]: p for p in lib["pains"]}
    camp = rest("GET", "campaigns", params={"campaign_id": f"eq.{a.campaign}", "select": "config"})[0]["config"]
    need = (camp.get("scope") or {}).get("contacts_per_company", 2)
    ids = ",".join(gate(a.campaign, "handoff", rerun=True))
    comps = {c["company_id"]: c for c in rest("GET", "companies", params={"company_id": f"in.({ids})", "select": "company_id,domain,name"})}
    dx = rest("GET", "diagnoses", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"in.({ids})", "select": "*"})
    order = {"A": 0, "B": 1, "C": 2}
    out = CLIENT.exports / "handoff" / f"{a.campaign}_contacts_request.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["domain", "company", "tier", "pain", "lead_persona", "secondary_personas", "contacts_needed", "timing_score"])
        for d in sorted(dx, key=lambda d: (order[d["tier"]], -(d["timing_score"] or 0), comps[d["company_id"]]["domain"])):
            p = pains.get(d["pain_id"]) or {}
            sec = [x for x in (p.get("lead_personas", []) + p.get("secondary_personas", [])) if x != d["lead_persona"]]
            w.writerow([comps[d["company_id"]]["domain"], comps[d["company_id"]]["name"], d["tier"], p.get("name", "Fork (no pain asserted)"),
                        d["lead_persona"], "|".join(sec), need, d["timing_score"] or 0])
            advance(a.campaign, d["company_id"], "handoff", True, f"Tier {d['tier']}, lead persona {d['lead_persona']}, in {out.name}")
    print(f"{len(dx)} companies -> {out.relative_to(ROOT)}, READY_FOR_CONTACTS")


# --------------------------------------------------------------------------- stage 7: contacts (Treg)
_PERSONA_RE = [  # first match wins; order matters ("Co-founder & CTO" is ENGINEERING, not FOUNDER_CEO)
    ("ENGINEERING", r"\bcto\b|chief technology|\b(vp|vice president|head|director)\b.*\b(engineering|platform|infrastructure)\b|\bengineering (director|lead)\b"),
    ("FINANCE", r"\bcfo\b|chief financial|\b(vp|vice president|head|director)\b.*\bfinance\b|\bfinance director\b|financial controller"),
    ("PRODUCT", r"\bcpo\b|chief product|\b(vp|vice president|head|director)\b.*\bproduct\b"),
    ("REVENUE_GTM", r"\bcro\b|chief revenue|\b(vp|vice president|head|director)\b.*\b(sales|revenue|revops)\b"),
    ("OPERATIONS", r"\bcoo\b|chief operating|\b(vp|vice president|head|director)\b.*\boperations\b"),
    ("FOUNDER_CEO", r"\bceo\b|chief executive|\bco-?founder\b|\bfounder\b"),
]
_NOT_A_LEADER = r"\b(assistant|intern|former|ex-|advisor|adviser|board|investor|associate|recruit|business partner|partner to|chief of staff|marketing|cmo|chief marketing|forward deployed|solutions?|enablement|customer (engineering|success|support|experience))\b|founder \(|founder at\b"  # "Co-Founder (OtherCo)" is another company


def classify_title(title):
    """(persona, rank) for a job title, rank 0 = C-level or founder, 3 = director. None if no persona or not a leader."""
    t = (title or "").lower()
    if not t or re.search(_NOT_A_LEADER, t):
        return None
    for persona, rx in _PERSONA_RE:
        if re.search(rx, t):
            rank = 0 if re.search(r"\bc[a-z]o\b|chief|founder", t) else 1 if re.search(r"\bvp\b|vice president", t) else 2 if "head" in t else 3
            return persona, rank
    return None


def email_matches_company(email, domain, name):
    """The email must be at the company: same domain, or the same name on another TLD (widgetco.uk for WidgetCo)."""
    host = email.split("@")[-1].lower()
    label = host.split(".")[-2] if host.count(".") >= 1 else host
    # another TLD counts only when the label equals the company name or domain label (chattable.uk for Chattable).
    # A substring is not enough: edge.example is not HarborEdge, chattabl.example is not Chattable.
    return host == domain or host.endswith("." + domain) or (len(label) >= 4 and label in {_norm(name), _norm(domain.split(".")[0])})


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)


def find_email(first, last, domain, linkedin):
    """Treg's routed email finder: it tries its finders cheapest first and bills only the one that hits.
    Returns (email, provider, cost)."""
    body = {"first_name": first, "last_name": last, "domain": domain} | ({"linkedin_url": linkedin} if linkedin else {})
    r, _, cost, _ = treg_call("treg.people.email.find", data=body, max_cost=0.03)  # some finders bill per call, so a miss can cost
    out = (r or {}).get("output") or {} if isinstance(r, dict) else {}
    e = str(out.get("email") or "")
    served = ((r or {}).get("_treg") or {}).get("served_by") or "treg"
    return (e, served.split(".")[0], cost) if _EMAIL_RE.match(e) else (None, None, cost)


def verify_email(email):
    """Treg's routed verifier first (free). Only a catch-all, risky or unknown answer goes on to BounceBan ($0.004),
    which resolves many catch-all domains (Google Workspace) to deliverable or not."""
    import time
    r, _, c, _ = treg_call("treg.people.email.verify", data={"email": email}, max_cost=0.01)
    out = (r or {}).get("output") if isinstance(r, dict) else None
    st = str((out or {}).get("status") or "unknown").lower().replace("-", "_")
    first = {"valid": "valid", "accept_all": "catch_all", "catch_all": "catch_all", "invalid": "invalid", "risky": "risky"}.get(st, "unknown")
    if first in ("valid", "invalid"):
        return first, c
    try:
        r, _, c2, _ = treg_call("bounceban.people.email.verify", query={"email": email}); c += c2
        for _ in range(8):
            if not isinstance(r, dict) or r.get("result") or r.get("status") not in ("verifying", "pending", None):
                break
            time.sleep(5)
            r, _, c2, _ = treg_call("bounceban.people.email.verify.status", query={"id": r.get("id")}); c += c2
        res = str((r or {}).get("result") or "").lower()
        if res:
            return {"deliverable": "valid", "undeliverable": "invalid", "risky": "risky"}.get(res, first), c
    except Exception:
        pass
    return first, c


_LEADER_SENIORITIES = ["owner", "founder", "c_suite", "partner", "vp", "head", "director"]


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def same_company(employer, c):
    """Does an employer name from a profile mean this company? Equal names match ('Vexo', 'Vexo.ai'). Otherwise one
    contains the other, and the shorter one must be 5+ characters and most of the longer: 'Plain' = 'Plain AI',
    but 'Edge' is not 'HarborEdge' and '042 Agency' is not '042'.
    # shortcut: name heuristic; the email domain check later is the second guard."""
    e = _norm(employer)
    keys = {k for k in (_norm(c.get("name")), _norm(c["domain"].split(".")[0]), _norm(c["domain"])) if k}
    for k in keys:
        short, long_ = sorted((e, k), key=len)
        if e == k or (len(short) >= 5 and short in long_ and len(short) >= 0.6 * len(long_)):
            return True
    return False


def _people_rows(res):
    return ((res or {}).get("output") or {}).get("people") or [] if isinstance(res, dict) else []


def _lead(first, last, title, linkedin, src, apollo_id=None, employer=None, employer_domain=None, by_domain=True):
    """A person as a source reports them. `employer` / `employer_domain`: who the source says employs them.
    `by_domain`: the source searched by the company's domain, so a missing employer is still this company."""
    return {"first": first, "last": (last or "").rstrip(".") or None, "title": title, "linkedin": (linkedin or "").split("?")[0] or None,
            "apollo_id": apollo_id, "src": src, "employer": employer or None,
            "employer_domain": norm_domain(employer_domain) if employer_domain else None, "by_domain": by_domain}


# --- people sources: one provider each, field mapping only. Who counts as a Contact is decided by the roster.
def people_exa(c, size):
    """Exa people search: semantic, by company name. One lead per current job; the roster checks the employer."""
    q = f"founders, executives, VPs and heads of engineering, product or finance at {c.get('name') or c['domain']} ({c['domain']})"
    res, cid, cost, _ = treg_call("treg.people.search", data={"q": q, "limit": size}, max_cost=0.02,
                                  headers={"X-Treg-Route-Prefer": "exa", "X-Treg-Route-Waterfall": "0"})
    out = []
    for x in _people_rows(res):
        pr = ((x.get("entities") or [{}])[0].get("properties") or {})
        for w in pr.get("workHistory") or []:
            if not (w.get("dates") or {}).get("to"):
                out.append(_lead(pr.get("firstName"), pr.get("lastName"), w.get("title"), x.get("url"), "exa",
                                 employer=(w.get("company") or {}).get("name"), by_domain=False))
    return out, cost, cid


def people_by_domain(c, prov, size):
    """One free domain-scoped provider through Treg's people router (DropLeads, LeadsForge, QuickEnrich)."""
    res, cid, cost, _ = treg_call("treg.people.search", data={"company_domain": c["domain"], "limit": size}, max_cost=0.01,
                                  headers={"X-Treg-Route-Prefer": prov, "X-Treg-Route-Waterfall": "0"})
    out = []
    for x in _people_rows(res):
        if prov == "leadsforge":
            out.append(_lead(x.get("firstName"), x.get("lastName"), x.get("jobTitle"), x.get("linkedinUrl"), prov,
                             employer_domain=(x.get("company") or {}).get("domain")))
        elif prov == "dropleads":
            out.append(_lead(x.get("firstName"), x.get("lastName"), x.get("title"), x.get("linkedinUrl"), prov, employer=x.get("companyName")))
        else:  # quickenrich
            out.append(_lead(x.get("first_name"), x.get("last_name"), x.get("title"), x.get("employee_linkedin"), prov,
                             employer_domain=x.get("company_url")))
    return out, cost, cid


def people_apollo(c, size):
    """Apollo search: free, by domain, but last names are hidden; a reveal ($0.026) fills them in for the people we pick."""
    res, cid, cost, _ = treg_call("apollo.people.search", data={"q_organization_domains_list": [c["domain"]],
                                  "person_seniorities": _LEADER_SENIORITIES, "per_page": min(size, 100)})
    out = []
    for p in (res or {}).get("people") or []:
        last = p.get("last_name_obfuscated") or ""
        out.append(_lead(p.get("first_name"), None if "*" in last else last, p.get("title"), None, "apollo", p.get("id")))
    return out, cost, cid


def apollo_reveal(lead):
    """Apollo person enrich for a lead from Apollo search: full name, LinkedIn and Apollo's email ($0.026 on a match).
    Returns (lead or None, cost, http_status). Apollo's 'email_not_unlocked@...' placeholder is not an email."""
    res, _, cost, status = treg_call("apollo.people.enrich", query={"id": lead["apollo_id"]}, method="POST")
    p = (res or {}).get("person") if isinstance(res, dict) else None
    if not p or not p.get("last_name"):
        return None, cost, status
    email = (p.get("email") or "").lower()
    if "not_unlocked" in email or not _EMAIL_RE.match(email):
        email = None
    return lead | {"first": p.get("first_name") or lead["first"], "last": p["last_name"], "title": p.get("title") or lead["title"],
                   "linkedin": (p.get("linkedin_url") or "").split("?")[0] or None, "email": email}, cost, status


# Cheapest good mix first; the last 2 run only when the first 3 find too few people. Measure again for a new market.
PEOPLE_SOURCES = ["exa", "dropleads", "leadsforge", "quickenrich", "apollo"]
ALWAYS_SEARCHED = 3


class TregNet:
    """The roster's only way out: Treg calls and the touch history. A test passes a stand-in with the same methods."""

    def __init__(self, cooldown):
        self.cooldown = cooldown

    def search(self, source, c, size):
        return people_exa(c, size) if source == "exa" else people_apollo(c, size) if source == "apollo" else people_by_domain(c, source, size)

    def reveal(self, lead):
        return apollo_reveal(lead)

    def find(self, lead, c):
        return find_email(lead["first"], lead["last"], c["domain"], lead["linkedin"])

    def verify(self, email):
        return verify_email(email)

    def touched(self, lead, c):
        """(campaign_name, date) of an earlier touch of this person, or None."""
        qv = lambda v: '"' + str(v).replace('"', "") + '"'  # PostgREST quoting for names with spaces or dots
        same_name = f"and(first_name.ilike.{qv(lead['first'])},last_name.ilike.{qv(lead['last'])},domain.eq.{qv(c['domain'])})"
        li = lead["linkedin"]
        prior = rest("GET", "historical_touches", params={"or": f"(linkedin_url.eq.{qv(li)},{same_name})" if li else f"({same_name})",
                                                          "select": "campaign_name,last_sent_at,first_sent_at,imported_at", "limit": "1"})
        if not prior:
            return None
        h = prior[0]
        return h["campaign_name"], datetime.fromisoformat(h["last_sent_at"] or h["first_sent_at"] or h["imported_at"])


def at_company(lead, c):
    """Does the source place this person at this company? An employer the source names must match the company;
    a source that names none is trusted only when it searched by the company's domain."""
    if lead["employer_domain"]:
        return lead["employer_domain"] == c["domain"] or lead["employer_domain"].endswith("." + c["domain"])
    if lead["employer"]:
        return same_company(lead["employer"], c)
    return lead["by_domain"]


def eligible(contact, c):
    """A stored or new Contact still counts: a leader's title and an email at the company."""
    return bool(contact.get("email")) and email_matches_company(contact["email"], c["domain"], c["name"]) and bool(classify_title(contact["title"]))


def build_roster(c, need, order, kept, net, size=25, max_tries=5, cooldown=45):
    """The Contact roster for one company: up to `need` verified Contacts in the wanted personas.
    `kept`: Contacts already stored (dicts with contact_id); verified ones that still count are kept first, and
    when they fill the roster no paid search runs. Returns picked (kept + new), held (catch-all or unknown emails,
    for the owner), notes, spend and counts. Writes nothing; save_roster does."""
    r = {"picked": [], "held": [], "notes": [], "spend": 0.0, "calls": [], "leads": 0, "candidates": 0, "tried": 0}
    seen = set()
    # people the team removed: never kept, never added back (by email or by full name)
    removed = {x.lower() for k in kept if k.get("removed_at") for x in (k.get("email") or "", k["full_name"]) if x}
    for k in kept:
        if not k.get("removed_at") and k.get("email_status") == "valid" and len(r["picked"]) < need and eligible(k, c):
            r["picked"].append(k | {"kept": True}); seen.update({k["email"].lower(), k["full_name"].lower()})
    if len(r["picked"]) >= need:
        return r
    personas = {x["persona"] for x in r["picked"]}
    leads, keys = [], set()

    def wanted(l):
        k = classify_title(l["title"])
        return k and k[0] in order[:3] and l["first"] and (l["last"] or l["apollo_id"]) and at_company(l, c)

    for i, src in enumerate(PEOPLE_SOURCES):
        if i >= ALWAYS_SEARCHED and sum(1 for l in leads if l["last"] and wanted(l)) + len(r["picked"]) >= need:
            break
        try:
            rows, cost, cid = net.search(src, c, size)
        except Exception as e:  # one provider failing never stops the others
            rows, cost, cid = [], 0.0, f"{src} error: {str(e)[:60]}"
        r["spend"] += cost; r["calls"].append(cid)
        for l in rows:
            key = _norm(l["first"]) + "|" + (_norm(l["last"]) or "t:" + _norm(l["title"]))  # one person from two sources is one lead
            if l["first"] and key not in keys:
                keys.add(key); leads.append(l)
    r["leads"] = len(leads)
    cands = sorted(((order.index(classify_title(l["title"])[0]), classify_title(l["title"])[1], l) for l in leads if wanted(l)),
                   key=lambda x: (x[0], x[1], x[2]["src"] == "apollo"))  # free full names before paid Apollo reveals
    r["candidates"] = len(cands)
    apollo_down = False
    for _, _, l in cands:
        if len(r["picked"]) >= need or r["tried"] >= max_tries:
            break
        persona = classify_title(l["title"])[0]
        if persona in personas and any(classify_title(x[2]["title"])[0] not in personas for x in cands):
            continue  # the next Contact comes from a different persona when one exists
        if l["src"] == "apollo":
            if apollo_down:
                continue
            r["tried"] += 1
            l2, c0, st = net.reveal(l); r["spend"] += c0
            if st == 503:  # Treg's Apollo capacity is out: use the other candidates for the rest of this run
                apollo_down = True; r["notes"].append("apollo enrich unavailable (503)"); continue
            if not l2:
                r["notes"].append(f"apollo could not reveal {l['first']} ({l['title']})"); continue
            l = l2
        name = f"{l['first']} {l['last']}".strip()
        if name.lower() in removed:  # checked after a reveal too: Apollo gives the full name only then
            r["notes"].append(f"skipped {name}: removed by the team"); continue
        if name.lower() in seen:  # the same person from another source, e.g. an Apollo reveal
            continue
        seen.add(name.lower())
        prior = net.touched(l, c)
        if prior:
            if prior[1] > datetime.now(timezone.utc) - timedelta(days=cooldown):
                r["notes"].append(f"skipped {name}: touched {prior[1].date()} in {prior[0]}"); continue
            r["notes"].append(f"{name} was touched {prior[1].date()} in {prior[0]} (outside cooldown)")
        if l["src"] != "apollo":
            r["tried"] += 1
        email, prov, c1 = (l["email"], "apollo", 0.0) if l.get("email") else net.find(l, c); r["spend"] += c1
        if not email:
            r["notes"].append(f"no email for {name}"); continue
        new = {"full_name": name, "title": l["title"], "persona": persona, "linkedin_url": l["linkedin"], "email": email.lower(),
               "source": f"treg:{l['src']}+{prov}"}
        if not eligible(new, c):
            r["notes"].append(f"{name}: {email} is not at {c['domain']}"); continue
        if new["email"] in removed:
            r["notes"].append(f"skipped {name}: {email} removed by the team"); continue
        if new["email"] in seen:
            r["notes"].append(f"{name}: {email} already used"); continue
        seen.add(new["email"])
        status, c2 = net.verify(new["email"]); r["spend"] += c2
        new["email_status"] = status
        if status != "valid":
            r["notes"].append(f"{name}: {email} is {status}")
            if status in ("catch_all", "unknown"):
                r["held"].append(new)
            continue
        r["picked"].append(new); personas.add(persona)
    return r


def save_roster(campaign, c, roster, existing):
    """Store a roster without losing work: kept Contacts and their Drafts are untouched. A verified Contact that no
    longer counts is removed.
    Held Contacts from an earlier run are replaced. New Contacts get a copy of the company's Drafts.
    # shortcut: several requests, not one transaction; a crash mid-save leaves a partial roster that a re-run repairs."""
    keep = {x["contact_id"] for x in roster["picked"] if x.get("kept")}
    for e in existing:
        if e["contact_id"] in keep or e.get("removed_at"):  # a removed row is the team's record; it stays
            continue
        rest("DELETE", "contacts", params={"contact_id": f"eq.{e['contact_id']}"}, prefer="return=minimal")
    cols = ("full_name", "title", "persona", "linkedin_url", "email", "email_status", "source")
    if roster["held"]:  # not verified: stored for the owner to decide, no drafts
        rest("POST", "contacts", [{"company_id": c["company_id"], "campaign_id": campaign, **{k: h[k] for k in cols}} for h in roster["held"]],
             prefer="return=minimal,resolution=ignore-duplicates")
    new = [x for x in roster["picked"] if not x.get("kept")]
    if new:
        rows = rest("POST", "contacts", [{"company_id": c["company_id"], "campaign_id": campaign, **{k: x[k] for k in cols}} for x in new])
        base = rest("GET", "drafts", params={"campaign_id": f"eq.{campaign}", "company_id": f"eq.{c['company_id']}", "contact_id": "is.null", "select": "*"})
        copies = rest("POST", "drafts", [{k: d[k] for k in ("campaign_id", "company_id", "step", "channel", "subject", "body", "proof_id", "word_count", "qa_passed", "qa_errors")}
                                         | {"contact_id": row["contact_id"]} for row in rows for d in base]) or []
        if copies:  # each copy's history starts with the text it was copied with
            rest("POST", "draft_revisions", [{"draft_id": x["draft_id"], "subject": x["subject"], "body": x["body"], "kind": "engine",
                                              "author": "engine: copied from the company draft"} for x in copies], prefer="return=minimal")


def cmd_contacts(a):
    """Stage 7 through Treg: a Contact roster per company, verified emails only, Drafts copied per new Contact.
    Works on READY_FOR_CONTACTS; --force also re-runs companies at READY_TO_SEND or NO_CONTACTS (a top-up)."""
    lib = cfg("pain_library.yaml")
    pains = {p["id"]: p for p in lib["pains"]}
    camp = rest("GET", "campaigns", params={"campaign_id": f"eq.{a.campaign}", "select": "config"})[0]["config"]
    need = (camp.get("scope") or {}).get("contacts_per_company", 2)
    cooldown = (camp.get("dedupe") or {}).get("cooldown_days", 45)
    log = CLIENT.exports / "contacts" / f"{a.campaign}_runs.jsonl"
    log.parent.mkdir(parents=True, exist_ok=True)
    open_ids = set(gate(a.campaign, "contacts", rerun=a.force))
    net = TregNet(cooldown)

    def one(domain):
        c = company(domain)
        set_call_context(campaign_id=a.campaign, company_id=c["company_id"], stage="contacts")
        if c["company_id"] not in open_ids:
            print(f"{domain}: is {current_status(a.campaign, c['company_id'])}, skipped" + ("" if a.force else " (--force re-runs a finished company)")); return
        dx = rest("GET", "diagnoses", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}", "select": "*"})[0]
        p = pains.get(dx["pain_id"]) or {}
        order = list(dict.fromkeys([dx["lead_persona"]] + p.get("lead_personas", []) + p.get("secondary_personas", []) + ["FOUNDER_CEO", "ENGINEERING", "PRODUCT"]))
        existing = rest("GET", "contacts", params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}",
                                                    "select": "contact_id,full_name,title,persona,linkedin_url,email,email_status,source,removed_at"})
        r = build_roster(c, need, order, existing, net, a.size, a.max_tries, cooldown)
        with log.open("a") as f:
            f.write(json.dumps({"at": datetime.now(timezone.utc).isoformat(), "domain": c["domain"], "search_call": ",".join(str(x) for x in r["calls"] if x),
                                "leads": r["leads"], "candidates": r["candidates"], "tried": r["tried"], "kept": [x["full_name"] for x in r["picked"] if x.get("kept")],
                                "picked": [x["full_name"] for x in r["picked"]], "held": [f"{x['full_name']} ({x['email_status']})" for x in r["held"]],
                                "notes": r["notes"], "cost_usd": round(r["spend"], 5)}) + "\n")
        save_roster(a.campaign, c, r, existing)
        held = ", ".join(f"{x['full_name']} ({x['email_status']})" for x in r["held"])
        held_note = f" Held, not verified: {held}." if held else ""
        if not r["picked"]:
            advance(a.campaign, c["company_id"], "contacts", False, f"0 verified contacts from {r['candidates']} candidates, {r['tried']} email lookups.{held_note} " + "; ".join(r["notes"])[:300])
            print(f"{domain}: NO_CONTACTS ({r['candidates']} candidates, {r['tried']} tried) ${r['spend']:.4f}"); return
        advance(a.campaign, c["company_id"], "contacts", True, f"{len(r['picked'])} of {need} verified contacts: " + ", ".join(f"{x['full_name']} ({x['persona']})" for x in r["picked"]) + held_note)
        print(f"{domain}: READY_TO_SEND {len(r['picked'])}/{need}: " + "; ".join(f"{x['full_name']}, {x['title']} [{x['persona']}] {x['email']}" + (" (kept)" if x.get("kept") else "") for x in r["picked"]) + f"  ${r['spend']:.4f}")

    from concurrent.futures import ThreadPoolExecutor

    def safe(domain):  # one company failing never stops the others
        try:
            one(domain)
        except Exception as e:
            print(f"{domain}: ERROR {str(e)[:200]}", flush=True)

    # each routed email lookup can take 30 to 45 s while Treg works down its finders, so companies run side by side
    with ThreadPoolExecutor(max(1, a.workers)) as ex:
        list(ex.map(safe, a.domain))


# --------------------------------------------------------------------------- stage 0: identity check
_GONE_RE = r"\b(is joining|has joined|is now part of|now part of|acquired by|has been acquired|is being acquired|merged with|is shutting down|has shut down|is winding down|has been discontinued)\b"


def news_flags(titles, name):
    """Headlines that say this company was bought, merged, renamed or closed.
    strong: the company is the object of the deal ("X acquired by Y", "Y acquires X"). weak: a deal word near the name."""
    n = re.escape(name.lower())
    strong, weak = [], []
    for t in dict.fromkeys(titles):
        tl = t.lower()
        if not re.search(rf"\b{n}\b", tl):
            continue
        if re.search(rf"\b{n}\b.{{0,60}}\b(acquired by|is joining|joins|to join|merges with|shuts down|is shutting down|rebrands|renamed)\b(?!.{{0,40}}\b(partner|program|network|alliance|accelerator|cohort|marketplace)\b)"
                     rf"|\b(acquires|acquired|to acquire|buys|bought|snaps up)\b.{{0,60}}\b{n}\b", tl):
            strong.append(t)
        elif re.search(r"\b(acqui\w*|merger|deal|joins|joining|rebrand\w*|renam\w*)\b", tl):
            weak.append(t)
    return strong, weak


def cmd_identity(a):
    """Cheap fit check before the scrape: is this the company we think, and does it still exist on its own?
    Homepage text (free), company profile (thecompaniesapi, about $0.002) and news (treg.companies.news, about $0.01).
    It never changes a status: warnings go to status_detail as IDENTITY:, and the run decides to exclude or keep."""
    for domain in a.domain:
        c = company(domain)
        set_call_context(campaign_id=a.campaign, company_id=c["company_id"], stage="intake")
        name = c.get("name") or domain.split(".")[0]
        warn, spend = [], 0.0
        home = ""
        try:  # homepage: redirect and banners such as "X is joining Y"
            with urllib.request.urlopen(urllib.request.Request(f"https://{domain}", headers={"User-Agent": UA}), timeout=30) as r:
                final = norm_domain(r.geturl())
                home = html_to_text(r.read().decode("utf-8", "replace"))
            if final != domain:
                warn.append(f"redirects to {final}")
        except Exception:
            pass
        try:  # always render too: acquisition banners are often added by JavaScript ("Acme is now part of Globex")
            home = fetch_browser(f"https://{domain}") + "\n" + home
        except Exception as e:
            if not home:
                warn.append(f"homepage unreachable: {str(e)[:80]}")
        for line in home.splitlines():
            if re.search(_GONE_RE, line, re.I) and len(line) < 300:
                warn.append(f"homepage: {line[:160]}")
                break
        res, call_id, cost, status = treg_call("thecompaniesapi.companies.enrich", query={"domain": domain}); spend += cost
        about = (res or {}).get("about") or {}
        if about:
            prof = {"name": about.get("name"), "name_alts": (about.get("nameAlts") or [])[:5], "employees": about.get("totalEmployeesExact") or about.get("totalEmployees"),
                    "founded": about.get("yearFounded"), "linkedin": ((res.get("socials") or {}).get("linkedin") or {}).get("url"),
                    "country": (((res.get("locations") or {}).get("headquarters") or {}).get("country") or {}).get("name")}
            sid = insert_snapshot(c["company_id"], "headcount", None, json.dumps(prof, indent=1), "treg", "thecompaniesapi.companies.enrich", call_id, cost)
            save_local(c["domain"], "headcount", sid, json.dumps(prof, indent=1))
            if isinstance(prof["employees"], int) and prof["employees"] > 1000:
                warn.append(f"very large: {prof['employees']} employees")
            if prof["name"] and name.lower() not in (prof["name"] + " " + " ".join(prof["name_alts"])).lower():
                warn.append(f"profile name is '{prof['name']}'")
        res, call_id, cost, status = treg_call("treg.companies.news", data={"domain": domain, "limit": 20}, max_cost=0.02); spend += cost
        arts = (((res or {}).get("output") or {}).get("articles")) or []
        text = "\n".join(f"DATE: {x.get('published_date')}  TITLE: {x.get('title')}\nURL: {x.get('url')}\n{x.get('ai_summary') or ''}\n---" for x in arts)
        sid = insert_snapshot(c["company_id"], "news", None, text, "treg", "treg.companies.news", call_id, cost, ok=bool(arts),
                              error=None if arts else f"no articles (http {status})")
        if text:
            save_local(c["domain"], "news", sid, text)
        strong, weak = news_flags([x.get("title") or "" for x in arts], name)
        warn += [f"news: {t[:140]}" for t in strong] + [f"news (weak): {t[:140]}" for t in weak[:2]]
        if warn:
            rest("PATCH", "campaign_companies", {"status_detail": ("IDENTITY: " + "; ".join(warn))[:900]},
                 params={"campaign_id": f"eq.{a.campaign}", "company_id": f"eq.{c['company_id']}", "status": "eq.NEW"}, prefer="return=minimal")
        level = "STRONG" if strong or any(w.startswith("homepage:") for w in warn) else "warn" if warn else "clean"
        print(f"{domain}: {level} ${spend:.4f}" + (f"  {'; '.join(warn)}" if warn else ""))


def cmd_flags(a):
    """Open flags from the GTM app, oldest first, for Claude Code to act on. --resolve closes one with a note."""
    if a.resolve:
        if not a.note:
            sys.exit("--resolve needs --note: say what was done")
        rest("PATCH", "flags", {"status": "resolved", "resolution": a.note, "resolved_at": datetime.now(timezone.utc).isoformat()},
             params={"flag_id": f"eq.{a.resolve}", "campaign_id": f"eq.{a.campaign}"}, prefer="return=minimal")
        print(f"{a.resolve}: resolved"); return
    flags = rest("GET", "flags", params={"campaign_id": f"eq.{a.campaign}", "status": "eq.open", "order": "created_at.asc",
                                         "select": "flag_id,company_id,contact_id,draft_id,note,created_by,created_at"})
    ids = ",".join({f["company_id"] for f in flags})
    domains = {c["company_id"]: c["domain"] for c in rest("GET", "companies", params={"company_id": f"in.({ids})", "select": "company_id,domain"})} if ids else {}
    dids = ",".join({f["draft_id"] for f in flags if f["draft_id"]})
    steps = {d["draft_id"]: d["step"] for d in rest("GET", "drafts", params={"draft_id": f"in.({dids})", "select": "draft_id,step"})} if dids else {}
    for f in flags:
        where = f"step {steps[f['draft_id']]}" if f["draft_id"] in steps else "contact" if f["contact_id"] else "company"
        print(f"{f['flag_id']}  {domains.get(f['company_id'], '?'):22} {where:8} {f['created_by']} ({f['created_at'][:10]}): {f['note']}")
    print(f"{len(flags)} open flags")


def cmd_status(a):
    """A stage result written by hand (SCRAPED after the scrape script, EXCLUDED by the owner). It follows the stage
    table; --force writes any status and is for the owner's corrections only."""
    cid = company(a.domain)["company_id"]
    if a.force:
        cur = current_status(a.campaign, cid)
        _write_status(a.campaign, cid, a.status, a.detail, cur)
        print(f"{a.domain}: {cur} -> {a.status} (forced)"); return
    if a.status == "EXCLUDED":
        exclude(a.campaign, cid, a.detail); print(f"{a.domain}: EXCLUDED"); return
    stage, ok = stage_of(a.status)
    print(f"{a.domain}: {a.status}" if advance(a.campaign, cid, stage, ok, a.detail) else f"{a.domain}: not moved")


def cmd_selftest(_):
    global CLIENT
    import tempfile
    CLIENT = client.Client("selftest", Path(tempfile.mkdtemp()))  # the self-test never writes into a real client's folder
    rules = load_yaml("tests/voice_rules.fixture.yaml")  # fixed rules, so client config never breaks the code tests
    import scrape  # stage 1 helpers: root domain, and when a browser retry cannot help
    assert [scrape.root_of(h) for h in ("docs.acme.ai", "www.acme.co.in", "acme.com.au", "app.acme.io")] == \
        ["acme.ai", "acme.co.in", "acme.com.au", "acme.io"]
    assert scrape.NO_HOST.search("FAILED <urlopen error [Errno 8] nodename nor servname provided, or not known>")
    assert not scrape.NO_HOST.search("FAILED HTTP Error 403: Forbidden")
    (CLIENT.config / "campaigns").mkdir(parents=True)
    (CLIENT.config / "campaigns" / "c.yaml").write_text("reuse_days: {job_posts: 3}\n")
    assert [reuse_days("c", s) for s in ("job_posts", "funding", "pricing_page")] == [3, 15, 7]
    lib = {"pains": [{"signals": [{"source": "job_posts"}, {"source": "github_stack", "active": False}]}],
           "context_modifiers": [{"sources": ["reviews_community"]}], "timing_signals": [{"source": "funding"}]}
    assert pain_sources(lib) == {"job_posts", "reviews_community", "funding"}  # an inactive signal buys nothing
    assert board_in('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme">') == ("greenhouse", "acme")
    assert board_in('<a href="https://jobs.ashbyhq.com/acme-ai">Careers</a>') == ("ashby", "acme-ai")
    assert board_in('<a href="https://jobs.lever.co/acme/123">') == ("lever", "acme") and board_in("<a href='/careers'>") is None
    text, n = board_text("greenhouse", {"jobs": [
        {"title": "Old", "absolute_url": "u1", "first_published": "2026-01-01T00:00:00Z", "content": "&lt;p&gt;Old role&lt;/p&gt;"},
        {"title": "Reliability Engineer", "absolute_url": "u2", "first_published": "2026-09-01T00:00:00Z", "content": "&lt;p&gt;Own &amp;amp; run the on-call rota&lt;/p&gt;"}]}, full=1)
    assert n == 2 and text.startswith("TITLE: Reliability Engineer\nURL: u2\nFIRST SEEN: 2026-09-01") and "Own & run the on-call rota" in text, text  # Greenhouse escapes twice
    assert "Old role" not in text and "TITLE: Old" in text  # past `full`, a role keeps its title, not its description
    text, n = board_text("lever", [{"text": "RevOps", "hostedUrl": "u", "createdAt": 1788199939703, "descriptionPlain": "Own revenue ops",
                                    "lists": [{"text": "You will", "content": "<li>reconcile usage</li>"}]}])
    assert n == 1 and "FIRST SEEN: 2026-" in text and "reconcile usage" in text, text
    assert board_text("ashby", {"jobs": [{"title": "Hidden", "isListed": False}, {"title": "AE", "jobUrl": "u", "publishedAt": "p", "descriptionPlain": "d"}]})[1] == 1
    assert board_text("lever", {"ok": False}) == ("", 0)  # an error answer is no rows, not a crash
    # Shared QA cases: the app's TypeScript QA must pass the same file (error text, not counts)
    for case in json.loads((ROOT / "tests" / "qa_cases.json").read_text()):
        errs, words = qa_check(case["body"], case["step"], case["channel"], case["word_cap"], rules,
                               case.get("proof_line"), case.get("proof_ok", True), case.get("subject"))
        assert errs == case["expect_errors"], (case["name"], errs)
        assert words == case["expect_words"], (case["name"], words)
        assert blocking(errs) == case["expect_blocking"], (case["name"], blocking(errs))
    runs = json.loads((ROOT / "tests" / "run_cases.json").read_text())
    for case in runs["recipe_hash"]:
        assert recipe_hash(case["step"]) == case["expect"], (case["name"], recipe_hash(case["step"]))
    for case in runs["draft_write"]:
        got = draft_write_action(case["existing"], case["subject"], case["body"], case["proof_id"])
        assert got == case["expect"], (case["name"], got)
    good = "I saw your status page lists 12 open incidents.\nRunbooks usually live in wikis.\nWant access?"
    assert qa_check(good, 1, "email", 90, rules)[0] == [], qa_check(good, 1, "email", 90, rules)
    bad = "Hi there!\nThis is a robust platform. We helped Umbra grow.\nWhy? How?"
    errs = qa_check(bad, 1, "email", 5, rules)[0]
    for needle in ["'!'", "robust", "we helped", "Umbra.io", "greeting", "more than one sentence", "questions", "words, cap", "I saw"]:
        assert any(needle in e for e in errs), (needle, errs)
    assert qa_check("I saw Umbra.io pricing.\nIt is fine.", 1, "email", 90, rules, proof_line="X")[0] == ["proof line not used word for word"]
    assert qa_check("I saw it.\nPS: A b.\nC d.", 1, "email", 90, rules, proof_line="A b. C d.")[0] == []
    assert qa_check("I saw it.\nPS: A b.\nC e.", 1, "email", 90, rules, proof_line="A b. C d.")[0] == ["proof line not used word for word"]
    assert html_to_text("<html><head><title>x</title></head><body><p>Hello <b>you</b></p><script>bad()</script><li>Two</li></body></html>") == "Hello you\nTwo"
    assert squash("It’s  \n here") == "it's here"
    assert norm_domain("https://www.Example.com/pricing") == "example.com"
    pts = {"p7_s2": 2, "p1_s1": 2, "p1_s5": 1, "p1_s2": 2, "p2_s3": 0, "p2_s1": 1}
    ev = [{"pain_id": 7, "signal_id": "p7_s2", "url": "u1", "validated": True},       # needs p7_s1: not present
          {"pain_id": 1, "signal_id": "p1_s1", "url": "u2", "validated": True},
          {"pain_id": 1, "signal_id": "p1_s5", "url": "u2", "validated": True},       # same URL: counts once
          {"pain_id": 1, "signal_id": "p1_s2", "url": "u3", "validated": False},      # not validated
          {"pain_id": 2, "signal_id": "p2_s3", "url": "u4", "validated": True},       # signal off: 0 points
          {"pain_id": 2, "signal_id": "p2_s1", "url": "u5", "validated": True}]       # library weight (weak), not the row's
    assert score_pains(ev, {"p7_s2": ["p7_s1"]}, pts) == {7: 0, 1: 2, 2: 1}, score_pains(ev, {"p7_s2": ["p7_s1"]}, pts)
    lib = {"scoring": {"strong": 2, "weak": 1}, "pains": [{"signals": [  # inline, so a client's own library never breaks this
        {"id": "a", "weight": "strong"}, {"id": "b", "weight": "weak"}, {"id": "c", "weight": "strong", "active": False}]}]}
    assert signal_points(lib) == {"a": 2, "b": 1, "c": 0}, signal_points(lib)
    assert classify_title("Co-founder & CTO") == ("ENGINEERING", 0)
    assert classify_title("VP of Finance") == ("FINANCE", 1)
    assert classify_title("Head of Product, Voice") == ("PRODUCT", 2)
    assert classify_title("Founder and CEO") == ("FOUNDER_CEO", 0)
    assert _EMAIL_RE.match("first.last@example.com") and not _EMAIL_RE.match("N/A") and not _EMAIL_RE.match("no-results-found")
    assert email_matches_company("x@widgetco.uk", "getwidgetco.com", "WidgetCo") and not email_matches_company("x@other.com", "ringwell.example", "Ringwell")
    assert email_matches_company("x@example.com", "example.com", "Example") and classify_title("Director Solution Engineering EMEA") is None
    acme = {"name": "Acme AI", "domain": "acme.ai"}
    assert same_company("Acme AI", acme) and same_company("ACME AI Inc.", acme) and not same_company("Globex", acme) and not same_company("", acme)
    assert not email_matches_company("x@edge.example", "harboredge.example", "HarborEdge") and email_matches_company("x@ringwell.test", "ringwell.example", "Ringwell")
    assert not email_matches_company("x@chattabl.example", "getchattable.example", "Chattable") and email_matches_company("x@chattable.test", "getchattable.example", "Chattable")
    assert classify_title("Co-founder at Globex and Country Head (SA)") is None and classify_title("Co-Founder & CTO")[0] == "ENGINEERING"
    assert not same_company("Edge", {"name": "HarborEdge", "domain": "harboredge.example"}) and same_company("Vexo", {"name": "Vexo", "domain": "vexo.example"})
    assert same_company("Vexo.example", {"name": "Vexo", "domain": "vexo.example"}) and same_company("HarborEdge", {"name": "HarborEdge", "domain": "harboredge.example"})
    zero = {"name": "042", "domain": "042agent.example"}
    assert not same_company("042 Agency", zero) and not same_company("Studio 042", zero) and same_company("042agent", zero)
    assert same_company("Plain", {"name": "Plain AI", "domain": "plain.example"}) and same_company("A/B Kit", {"name": "A/B Kit", "domain": "abkit.example"})
    assert classify_title("Head of Customer Engineering") is None and classify_title("Head of Platform") == ("ENGINEERING", 2)
    assert classify_title("Co Founder & CMO") is None and classify_title("Head of Forward Deployed Engineering, UK&I") is None
    assert classify_title("Co-Founder (Globex), Expansions") is None and classify_title("Co-founder & CTO") == ("ENGINEERING", 0)
    assert classify_title("Head of Product (AI Customer Analytics)") == ("PRODUCT", 2)
    assert classify_title("Executive Business Partner to CEO & CTO") is None and classify_title("Director Product Marketing") is None
    assert classify_title("Executive Assistant to the CEO") is None and classify_title("Software Engineer") is None
    st, wk = news_flags(["Oslo alerting startup Northvane, formerly known as Fernly, acquired by Halden",
                         "Software Group Halden Acquires On-Call Platform Northvane", "Northvane launches a new app"], "Northvane")
    assert len(st) == 2 and not wk, (st, wk)
    st, wk = news_flags(["Globex's Northvane Deal Signals a Shift in Incident Tools", "Northvane raises $40M"], "Northvane")
    assert not st and len(wk) == 1, (st, wk)
    assert not news_flags(["Acme acquires Beta"], "Gamma")[0]
    assert not news_flags(["acme.ai Joins Globex Partner Network as a Select Partner"], "acme.ai")[0]
    assert re.search(_GONE_RE, "acme.ai is joining Globex", re.I) and not re.search(_GONE_RE, "Join our team", re.I)
    assert _PRICE_RE.search("Pro $49/mo") and _PRICE_RE.search("0.05 per minute") and not _PRICE_RE.search("Contact sales for pricing")

    # Stage transitions: the CLAUDE.md table, no database
    assert not can_move("draft", "READY_TO_SEND") and can_move("draft", "QA_FAILED") and can_move("draft", "DIAGNOSED")
    assert not can_move("validate", "EXCLUDED") and not can_move("pass_b", "PASS_A_FAILED") and can_move("scrape", "NEW")
    assert stage_of("SCRAPED") == ("scrape", True) and stage_of("NO_CONTACTS") == ("contacts", False)
    assert works_on("contacts", rerun=False) == {"READY_FOR_CONTACTS"} and "READY_TO_SEND" in works_on("contacts")

    # Diagnosis: evidence in, Tier out; the agent only picks the pain
    lib = {"scoring": {"strong": 2, "weak": 1, "tier_a_min": 4, "tier_b_min": 2},
           "pains": [{"id": 1, "severity": 3, "signals": [{"id": "a", "weight": "strong"}, {"id": "b", "weight": "strong"}]},
                     {"id": 2, "severity": 2, "signals": [{"id": "c", "weight": "strong"}, {"id": "d", "weight": "weak", "requires": ["e"]}]},
                     {"id": 3, "severity": 3, "signals": [{"id": "e", "weight": "weak"}, {"id": "f", "weight": "strong", "active": False}]}]}
    ev = lambda i, pain, sig, url, ok=True: {"evidence_id": i, "pain_id": pain, "signal_id": sig, "url": url, "validated": ok}
    E = [ev("1", 1, "a", "u1"), ev("2", 1, "b", "u2"), ev("3", 2, "c", "u3"), ev("4", 2, "d", "u4"), ev("5", 1, "a", "u5", False)]
    assert decide(E, lib, 1) == {"pain_id": 1, "tier": "A", "score": 4, "evidence_ids": ["1", "2"]}
    for bad in (2, 3, 9):  # not the top pain; no evidence; unknown
        try:
            decide(E, lib, bad); raise AssertionError(bad)
        except ValueError:
            pass
    assert decide(E, lib, None)["tier"] == "C" and decide(E, lib, None)["score"] == 4  # moved down: no pain asserted
    try:
        decide([ev("6", 3, "e", "u6")], lib, 3); raise AssertionError("tier C with a pain")
    except ValueError:
        pass
    tie = [ev("7", 1, "a", "u7"), ev("8", 2, "c", "u8")]  # 2 points each: severity 3 beats 2
    assert decide(tie, lib, 1)["tier"] == "B"
    try:
        decide(tie, lib, 2); raise AssertionError("severity tie-break")
    except ValueError:
        pass

    # Contact roster through a recorded stand-in for Treg: no network
    class Net:
        def __init__(self, people, emails):
            self.people, self.emails, self.searched, self.found = people, emails, [], []
        def search(self, src, c, size):
            self.searched.append(src); return self.people.get(src, []), 0.001, src
        def reveal(self, l):
            return None, 0.0, 200
        def find(self, l, c):
            self.found.append(l["first"]); return self.emails.get(l["first"]), "fake", 0.005
        def verify(self, e):
            return ("catch_all" if e.startswith("held") else "valid"), 0.0
        def touched(self, l, c):
            return None
    co = {"company_id": "x", "domain": "harboredge.example", "name": "HarborEdge"}
    order = ["ENGINEERING", "FOUNDER_CEO", "PRODUCT"]
    kept = [{"contact_id": "k1", "full_name": "Ana Old", "title": "CEO", "persona": "FOUNDER_CEO", "email": "ana@harboredge.example", "email_status": "valid"},
            {"contact_id": "k2", "full_name": "Bo Wrong", "title": "CEO", "persona": "FOUNDER_CEO", "email": "bo@edge.example", "email_status": "valid"}]
    people = {"exa": [_lead("Sol", "Wrong", "CEO & Co-Founder", None, "exa", employer="Edge", by_domain=False),
                      _lead("Cy", "Tech", "CTO", None, "exa", employer="HarborEdge", by_domain=False)],
              "dropleads": [_lead("Cy", "Tech", "Chief Technology Officer", None, "dropleads", employer="HarborEdge")],
              "leadsforge": [_lead("Di", "Away", "VP Engineering", None, "leadsforge", employer_domain="other.com")]}
    n = Net(people, {"Cy": "cy@harboredge.example", "Sol": "sol@edge.example"})
    r = build_roster(co, 2, order, kept, n)
    assert [x["full_name"] for x in r["picked"]] == ["Ana Old", "Cy Tech"], r["picked"]  # wrong-company kept contact dropped
    assert n.found == ["Cy"] and "Sol" not in n.found and "Di" not in n.found  # wrong employers never cost a lookup
    assert n.searched == ["exa", "dropleads", "leadsforge"]  # QuickEnrich and Apollo skipped: roster already full
    n2 = Net(people, {})
    full = build_roster(co, 1, order, kept, n2)
    assert n2.searched == [] and full["picked"][0]["kept"]  # enough kept Contacts: no paid search at all
    held = build_roster(co, 2, order, [], Net({"exa": [_lead("Cy", "Tech", "CTO", None, "exa", employer="HarborEdge", by_domain=False)]},
                                               {"Cy": "held@harboredge.example"}))
    assert held["picked"] == [] and held["held"][0]["email_status"] == "catch_all"

    # A removed Contact is never kept and never found again, also when Apollo reveals the name only after the search
    gone = [{"contact_id": "k3", "full_name": "Cy Tech", "title": "CTO", "persona": "ENGINEERING", "email": "cy@harboredge.example",
             "email_status": "valid", "removed_at": "2026-10-10T00:00:00+00:00"}]
    n3 = Net(people, {"Cy": "cy@harboredge.example"})
    r3 = build_roster(co, 2, order, gone, n3)
    assert all(x["full_name"] != "Cy Tech" for x in r3["picked"]) and "Cy" not in n3.found, r3
    assert any("removed by the team" in x for x in r3["notes"]), r3["notes"]

    class RevealNet(Net):
        def reveal(self, l):
            return l | {"last": "Tech", "email": None}, 0.026, 200
    n4 = RevealNet({"apollo": [_lead("Cy", None, "CTO", None, "apollo", "ap1")]}, {"Cy": "cy@harboredge.example"})
    r4 = build_roster(co, 1, order, gone, n4)
    assert r4["picked"] == [] and n4.found == [] and any("removed by the team" in x for x in r4["notes"]), r4

    # Provider-call ledger: who a call was for, and nothing lost when the ledger write fails
    tok = set_call_context(campaign_id="c1", company_id="x", stage="contacts")
    row = call_row("treg.people.email.find", "id1", 0.0089, 200, "tomba.people.email.find")
    _CALL_CTX.reset(tok)
    assert row["campaign_id"] == "c1" and row["stage"] == "contacts" and row["ok"] is True and row["served_by"] == "tomba.people.email.find"
    assert call_row("x.y", None, 0, 503)["ok"] is False and "campaign_id" not in call_row("x.y", None, 0, 200)

    unsaved = CLIENT.exports / "provider_calls_unsaved.jsonl"
    real_rest = globals()["rest"]
    globals()["rest"] = lambda *a, **k: sys.exit("Supabase POST provider_calls failed: 503")
    try:
        log_call(call_row("selftest.endpoint", None, 0.01, 200))
    finally:
        globals()["rest"] = real_rest
    assert "selftest.endpoint" in unsaved.read_text().splitlines()[-1]

    # A wrong-database exit must not mark the stamp check done, even when a caller (log_call) swallows it
    class _Resp:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'"product: Other"'
    CLIENT.config.mkdir(parents=True, exist_ok=True)
    (CLIENT.config / "pain_library.yaml").write_text("product: Selftest\n")
    real_open, real_env, calls = urllib.request.urlopen, globals()["load_env"], []
    urllib.request.urlopen = lambda req, timeout=None: (calls.append(req.full_url), _Resp())[1]
    globals()["load_env"] = lambda: {"SUPABASE_URL": "http://x", "SUPABASE_SERVICE_ROLE_KEY": "k"}
    try:
        for _ in range(2):
            try:
                rest("GET", "t"); raise AssertionError("rest() ran on the wrong database")
            except SystemExit as e:
                assert "Other" in str(e), e
        assert len(calls) == 2 and all(u.endswith("rpc/client_product") for u in calls), calls
    finally:
        urllib.request.urlopen, globals()["load_env"] = real_open, real_env
        globals()["_STAMP_CHECKED"] = globals()["_STAMP_BUSY"] = False

    import subprocess
    real_run, logged, real_log = subprocess.run, [], globals()["log_call"]
    subprocess.run = lambda *a, **k: subprocess.CompletedProcess(a[0], 1, stdout="", stderr="not logged in")
    globals()["log_call"] = logged.append
    try:
        treg_call("selftest.endpoint"); raise AssertionError("treg_call accepted output that is not JSON")
    except RuntimeError as ex:
        assert "not logged in" in str(ex)
    finally:
        subprocess.run, globals()["log_call"] = real_run, real_log
    assert logged and logged[0]["ok"] is False and "not logged in" in logged[0]["error"], logged
    # a timed-out call and an answer that is JSON but not an object are failed calls too, and both are logged
    for fake, needle in ((lambda *a, **k: (_ for _ in ()).throw(subprocess.TimeoutExpired(a[0], 240)), "timed out"),
                         (lambda *a, **k: subprocess.CompletedProcess(a[0], 0, stdout="null", stderr=""), "null")):
        logged.clear()
        subprocess.run, globals()["log_call"] = fake, logged.append
        try:
            treg_call("selftest.endpoint"); raise AssertionError(f"treg_call accepted {needle}")
        except RuntimeError:
            pass
        finally:
            subprocess.run, globals()["log_call"] = real_run, real_log
        assert logged and logged[0]["ok"] is False and needle in logged[0]["error"], (needle, logged)

    # Engine re-runs: a person's edit is never overwritten; the engine's version becomes a suggestion
    d0 = {"subject": "S", "body": "B", "proof_id": None, "human_edited": False}
    assert draft_write_action(None, "S", "B", None) == "insert"
    assert draft_write_action(d0, "S", "B", None) == "same"
    assert draft_write_action(d0, "S", "B2", None) == "update"
    assert draft_write_action(d0, "S", "B", "northwind_quiet_nights") == "update"
    assert draft_write_action(d0 | {"human_edited": True}, "S", "B2", None) == "suggest"
    assert draft_write_action(d0 | {"approved": True}, "S", "B2", None) == "update"  # an old approval protects nothing

    # What the draft writes send to Supabase, through a recording stand-in for rest()
    sent = []
    def fake_rest(method, path, body=None, params=None, prefer="return=representation"):
        sent.append((method, path, body, params or {}))
        if path == "companies":
            return [{"company_id": "x", "domain": "d.io", "name": "D"}]
        if method == "GET" and path == "drafts":
            return fake_rest.stored
        if method == "POST" and path == "contacts":
            return [{"contact_id": "n1"}]
        if method == "POST" and path == "drafts":
            return [{"draft_id": "cp9", "subject": "S", "body": "B"}]
        if method == "PATCH" and path == "drafts" and "representation" in prefer:
            if fake_rest.lost and "draft_id" in (params or {}):
                return []  # the guarded write found the Draft changed
            return [{"draft_id": "cp1"}]  # the copy that followed its Company Draft
        return []
    fake_rest.lost = False
    fake_rest.stored = [{"campaign_id": "c", "company_id": "x", "step": 1, "channel": "email", "subject": "S", "body": "B",
                         "proof_id": None, "word_count": 1, "qa_passed": True, "qa_errors": []}]
    real_rest = globals()["rest"]
    globals()["rest"] = fake_rest
    try:
        # a new Contact's copies start their history
        save_roster("c", {"company_id": "x"}, {"picked": [{"full_name": "N M", "title": "CTO", "persona": "ENGINEERING", "linkedin_url": None,
                    "email": "n@d.io", "email_status": "valid", "source": "t"}], "held": [], "notes": []}, [])
        revs = [b for m, p, b, _ in sent if m == "POST" and p == "draft_revisions"]
        assert revs and revs[0][0]["draft_id"] == "cp9" and revs[0][0]["kind"] == "engine", revs

        # update: the copy that followed gets a revision; copies a person changed get a suggestion with the proof
        import contextlib, io, tempfile
        f = Path(tempfile.mkstemp(suffix=".json")[1])
        f.write_text(json.dumps([{"step": 1, "subject": "S", "body": "B2", "proof_id": "named_customers"}]))
        sent.clear()
        fake_rest.stored = [{"draft_id": "co1", "step": 1, "channel": "email", "subject": "S", "body": "B", "proof_id": None,
                             "human_edited": False}]
        with contextlib.redirect_stdout(io.StringIO()):
            cmd_drafts(argparse.Namespace(campaign="c", domain="d.io", file=str(f)))
        rev_ids = [r["draft_id"] for m, p, b, _ in sent if m == "POST" and p == "draft_revisions" for r in (b if isinstance(b, list) else [b])]
        assert rev_ids == ["co1", "cp1"], rev_ids
        sug = [(b, q) for m, p, b, q in sent if m == "PATCH" and "suggested_body" in (b or {})]
        assert sug and sug[0][1].get("human_edited") == "is.true" and sug[0][0]["suggested_proof_id"] == "named_customers", sug
        assert sug[0][0]["suggested_recipe_hash"] == recipe_hash(None), sug  # the temp client has no campaign file: empty settings

        # suggest: an edited Company Draft gets the engine's proof too
        sent.clear()
        fake_rest.stored[0]["human_edited"] = True
        with contextlib.redirect_stdout(io.StringIO()):
            cmd_drafts(argparse.Namespace(campaign="c", domain="d.io", file=str(f)))
        sug = [b for m, p, b, _ in sent if m == "PATCH" and "suggested_body" in (b or {})]
        assert sug and sug[0]["suggested_proof_id"] == "named_customers" and sug[0]["suggested_recipe_hash"] == recipe_hash(None), sug

        # a person edited it after the read: the guarded write changes no row, so the engine's text goes in as a suggestion
        sent.clear()
        fake_rest.stored[0]["human_edited"] = False
        fake_rest.lost = True
        with contextlib.redirect_stdout(io.StringIO()):
            cmd_drafts(argparse.Namespace(campaign="c", domain="d.io", file=str(f)))
        fake_rest.lost = False
        assert [q for m, p, b, q in sent if m == "PATCH" and "body" in (b or {})][0].get("human_edited") == "is.false", sent
        assert any(m == "PATCH" and "suggested_body" in (b or {}) and q.get("draft_id") == "eq.co1" for m, p, b, q in sent), sent
        assert not [b for m, p, b, _ in sent if p == "draft_revisions"], sent  # nothing was replaced
        f.unlink()
    finally:
        globals()["rest"] = real_rest
    print("selftest ok")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("intake"); s.add_argument("--campaign", required=True)
    s.add_argument("--company", nargs=3, action="append", required=True, metavar=("DOMAIN", "NAME", "ARCHETYPE"))
    s = sub.add_parser("fetch"); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True)
    s.add_argument("--source", required=True); s.add_argument("--url", nargs="+", required=True); s.add_argument("--force", action="store_true")
    s.add_argument("--via", choices=["browser", "tinyfish"], help="browser: local headless Chromium (free); tinyfish: through Treg")
    s = sub.add_parser("pull"); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True)
    s.add_argument("--only", nargs="+", help="subset of: job_posts headcount funding github_stack reviews_community")
    s.add_argument("--force", action="store_true", help="fetch again even if fetched in the last 7 days")
    s = sub.add_parser("history"); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True)
    s.add_argument("--url", required=True); s.add_argument("--days", type=int, default=183)
    s.add_argument("--captures", type=int, default=4, help="captures to read, spread across the window")
    s = sub.add_parser("identity"); s.add_argument("--campaign", required=True); s.add_argument("--domain", nargs="+", required=True)
    s = sub.add_parser("snapshot"); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True)
    s.add_argument("--source", required=True); s.add_argument("--file", required=True); s.add_argument("--provider", required=True)
    s.add_argument("--endpoint"); s.add_argument("--run-id"); s.add_argument("--cost", type=float); s.add_argument("--url")
    s.add_argument("--failed", action="store_true"); s.add_argument("--error")
    for name in ("evidence", "diagnose", "drafts"):
        s = sub.add_parser(name); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True); s.add_argument("--file", required=True)
    s = sub.add_parser("validate"); s.add_argument("--campaign", required=True)
    s = sub.add_parser("score"); s.add_argument("--campaign", required=True); s.add_argument("--domain", nargs="+")
    s = sub.add_parser("qa-file"); s.add_argument("--campaign", required=True); s.add_argument("--file", nargs="+", required=True)
    s = sub.add_parser("qa"); s.add_argument("--campaign", required=True); s.add_argument("--set-status", action="store_true")
    s = sub.add_parser("handoff"); s.add_argument("--campaign", required=True)
    s = sub.add_parser("contacts"); s.add_argument("--campaign", required=True); s.add_argument("--domain", nargs="+", required=True)
    s.add_argument("--size", type=int, default=25, help="people search rows (each row is billed)"); s.add_argument("--max-tries", type=int, default=5)
    s.add_argument("--force", action="store_true", help="re-run a company that is past READY_FOR_CONTACTS")
    s.add_argument("--workers", type=int, default=4, help="companies processed at the same time")
    s = sub.add_parser("status"); s.add_argument("--campaign", required=True); s.add_argument("--domain", required=True)
    s.add_argument("--status", required=True); s.add_argument("--detail")
    s.add_argument("--force", action="store_true", help="write any status, outside the stage table (owner corrections)")
    s = sub.add_parser("flags"); s.add_argument("--campaign", required=True)
    s.add_argument("--resolve", help="flag_id to close"); s.add_argument("--note", help="what was done (required with --resolve)")
    sub.add_parser("selftest")
    a = ap.parse_args()
    global CLIENT
    if a.cmd != "selftest":
        CLIENT = client.pick(campaign=a.campaign)
    globals()[f"cmd_{a.cmd.replace('-', '_')}"](a)


if __name__ == "__main__":
    sys.stdout.reconfigure(line_buffering=True)  # progress shows as it happens, also when piped or in the background
    main()
