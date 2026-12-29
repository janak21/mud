"""Stage 1 for one or more companies: find the pricing, docs and changelog URLs from the homepage links (then the sitemap),
then run the engine's fetch (plain, then the local browser, then Treg tinyfish), history (Wayback) and pull (provider data).

    python scripts/scrape.py --campaign <slug> --domain acme.ai [more domains]
    # in parallel, 6 at a time:
    cat domains.txt | xargs -P 6 -I{} python scripts/scrape.py --campaign <slug> --domain {}

Logs go to exports/<client>/scrape_logs/<domain>.log. A company with no live pricing page cannot get a pain line, so it gets
no history and no paid pull: find its real pricing URL in the log, fetch it with `engine.py fetch`, then run `engine.py history`
and `engine.py pull`; or mark it SCRAPE_FAILED.
"""
import argparse
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import client

ROOT = Path(__file__).resolve().parent.parent
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
PRICING = r"/pric"
DOCS = r"//docs\.|/docs\b|//developers?\.|/developers?\b|//help\.|/help\b"
CHANGELOG = r"changelog|release-notes|/releases\b|whats-new|/updates\b"
BLOG = r"/blog\b|/news\b"
NO_HOST = re.compile(r"nodename nor servname|Name or service not known|Temporary failure in name resolution|getaddrinfo failed")


def root_of(host):
    """The registrable domain of a host: docs.acme.ai -> acme.ai, www.acme.co.in -> acme.co.in.
    shortcut: knows only the common two-label country suffixes (co.uk, com.au, ...), use a public-suffix list if one is missed."""
    parts = host.lower().removeprefix("www.").split(".")
    n = 3 if len(parts) > 2 and re.fullmatch(r"(co|com|net|org|ac|gov|edu)\.[a-z]{2}", ".".join(parts[-2:])) else 2
    return ".".join(parts[-n:])


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
        return r.read().decode("utf-8", "replace"), r.geturl()


def sitemap_pages(base, limit=5):
    """Page URLs from the sitemaps robots.txt names, or /sitemap.xml. Reads at most `limit` sitemap files, page sitemaps
    before post, blog and tag ones. Any error returns what was found."""
    try:
        maps = re.findall(r"(?im)^sitemap:\s*(\S+)", get(f"https://{base}/robots.txt")[0])
    except Exception:
        maps = []
    maps, pages = maps or [f"https://{base}/sitemap.xml"], set()
    for _ in range(limit):
        if not maps:
            break
        try:
            xml = get(maps.pop(0))[0]
        except Exception:
            continue
        locs = [u.replace("&amp;", "&") for u in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml)]
        if "<sitemapindex" in xml:
            maps = sorted(maps + locs, key=lambda u: bool(re.search(r"post|blog|tag|categor|author|news", u)))
        else:
            pages.update(locs)
    return pages


def scrape(campaign, d, log):
    def run(*args):
        out = subprocess.run([sys.executable, "scripts/engine.py", *args, "--campaign", campaign, "--domain", d],
                             cwd=ROOT, capture_output=True, text=True, timeout=600)
        text = "\n".join(l for l in (out.stdout + out.stderr).splitlines() if not l.startswith("Init"))
        log.write(" ".join(args) + "\n" + text + "\n")
        log.flush()
        return text

    try:
        html, final = get(f"https://{d}")
    except Exception as e:
        html, final = "", f"https://{d}"
        log.write(f"homepage failed: {e}\n")
    base = urllib.parse.urlparse(final).netloc.removeprefix("www.")
    root_dom = root_of(base)

    def ours(hrefs, page):
        out = set()
        for h in hrefs:
            u = urllib.parse.urljoin(page, h).split("?")[0].rstrip("/")
            if root_dom in urllib.parse.urlparse(u).netloc and not re.search(r"\.(png|jpe?g|svg|css|js|ico|woff2?|pdf)$", u):
                out.add(u)
        return out

    links = ours(re.findall(r'href=["\']([^"\'#]+)', html), final)
    shallow = set()  # sitemap pages one or two path segments deep: a second choice, so a blog post about pricing never beats /pricing
    if not all(any(re.search(p, u, re.I) for u in links) for p in (PRICING, DOCS, CHANGELOG)):
        shallow = {u for u in ours(sitemap_pages(base), final) if urllib.parse.urlparse(u).path.strip("/").count("/") < 2}

    def pick(pattern, fallback):
        for pool in (links, shallow):
            hits = sorted((u for u in pool if re.search(pattern, u, re.I)), key=len)
            if hits:
                return hits[0]
        return fallback

    urls = {
        "pricing_page": pick(PRICING, f"https://{base}/pricing"),
        "docs": pick(DOCS, f"https://docs.{root_dom}"),
        "changelog": pick(CHANGELOG, None) or pick(BLOG, f"https://{base}/blog"),
    }
    log.write(f"final {final}, {len(links)} links, {len(shallow)} sitemap pages, picked {urls}\n")
    ok = {}
    for source, url in urls.items():  # plain fetch, then the local browser (free), then Treg's browser fetch
        out = run("fetch", "--source", source, "--url", url)
        if "FAILED" in out and not NO_HOST.search(out):  # a host that does not exist is not fixed by a browser
            out = run("fetch", "--source", source, "--url", url, "--via", "browser", "--force")
            if "FAILED" in out:
                out = run("fetch", "--source", source, "--url", url, "--via", "tinyfish", "--force")
        ok[source] = "FAILED" not in out
    if not ok["pricing_page"]:  # research rule: no pain line without the live pricing page, so paid data would be wasted
        log.write("no live pricing page: history and pull skipped\n")
        return False
    run("history", "--url", urls["pricing_page"])
    run("pull")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--campaign", required=True)
    ap.add_argument("--domain", nargs="+", required=True)
    a = ap.parse_args()
    C = client.pick(campaign=a.campaign)
    logs = C.exports / "scrape_logs"
    logs.mkdir(parents=True, exist_ok=True)
    for d in a.domain:
        with open(logs / f"{d}.log", "w") as log:
            print(d, "done" if scrape(a.campaign, d, log) else "no live pricing page: no paid pull, see the log")


if __name__ == "__main__":
    main()
