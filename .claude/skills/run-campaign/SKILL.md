---
name: run-campaign
description: Run or resume a campaign through the pipeline (stages 0 to 6), stopping at the review gate. Resumes each company from its last good stage.
disable-model-invocation: true
argument-hint: <client> <slug> [company count]
---

Run the pipeline in `CLAUDE.md` for one campaign. This skill is the command sequence; `CLAUDE.md` and `clients/<client>/CLAUDE.md` hold the rules and win on any conflict. The owner is the person `clients/<client>/CLAUDE.md` names. Read both files first.

Arguments: `$ARGUMENTS` (client name, slug, then optional company count; default is the config's `scope.company_count`). The client must be in `python3 scripts/client.py list`, and the slug must be one of its campaigns. Work files go in `exports/<client>/`. `engine.py`, `scrape.py` and `manifests.py` find the client from `--campaign`; `db.py` needs `--client <client>`.

## 0. Preflight

- `clients/<client>/config/campaigns/<slug>.yaml` has `company_count`, `contacts_per_company`, `sender` and every `word_cap` set. A null field: stop and ask the owner.
- Provider balance: `treg balance` (and `NO_COLOR=1 monid whoami` when Monid is the primary). A zero balance on the primary means the fallback; both zero: stop and ask.
- Status board: `python3 scripts/db.py --client <client> query "select c.domain, cc.status, cc.status_detail from campaign_companies cc join companies c using (company_id) where cc.campaign_id = '<slug>' order by 2"`.
- **Review gate**: a campaign whose owner has not confirmed the first `review_gate` companies in this chat runs only that many. Count every company with a status past `NEW`, including failures.
- Flags still open from before the GTM app dropped them: `python3 scripts/engine.py flags --campaign <slug>`. Act on each one (a rewrite is a new drafts file; `engine.py drafts` stores it as a suggestion when a person already edited the draft), then close it with `--resolve <flag_id> --note "<what was done>"`.

Every stage below works only on companies whose status is the one before it (or its own result, on a re-run). The engine enforces this: `advance` refuses any other move and prints why, so a failed status carries forward and a finished company is never moved back. `engine.py status --force` writes any status and is for the owner's corrections only.

## 1. List and intake (stage 0)

Build candidates from the config's `list_source` with the provider, cheapest route first (check the price, run 10 to 25 items first). Measured routes on Treg (docs/guide.md, Data providers):

- `exa.companies.search` with a description of the buyer, for example "logistics software companies with round-the-clock support": $0.007 a query. Run several phrasings and merge by domain.
- `tomba.companies.similar` with one seed domain (the best Tier A companies so far): $0.0089 a seed.
- Never a routed `treg.*` call without `X-Treg-Route-Max-Cost` (in code: `max_cost=`). Uncapped, `treg.companies.similar` cost $0.50 for one seed.

Then:

    python3 scripts/engine.py intake --campaign <slug> --company <domain> "<Name>" <archetype> [--company ...]

Then the identity check on every `NEW` company (about $0.01 each), before any paid scrape:

    python3 scripts/engine.py identity --campaign <slug> --domain <NEW domains>

`STRONG` means the homepage or a headline says the company was acquired, is joining another company or is closing: read the line, and when it is true set `--status EXCLUDED --detail "<reason>"`. `warn` (a redirect, a weak deal headline, a very large company, a different profile name) is a judgment call: keep it, and name it in the final report.

Take extra candidates: about 1 in 4 companies is lost at identity, scrape or Pass A. Replace each `EXCLUDED` or `DUPLICATE` from the pool.

## 2. Scrape (stage 1)

    printf '%s\n' <NEW domains> | xargs -P 6 -I{} python3 scripts/scrape.py --campaign <slug> --domain {}

Then each company needs an ok `pricing_page` snapshot (research rule: no pain line without the live pricing page):

    python3 scripts/db.py --client <client> query "select c.domain from campaign_companies cc join companies c using (company_id) where cc.campaign_id = '<slug>' and cc.status = 'NEW' and not exists (select 1 from snapshots s where s.company_id = c.company_id and s.source = 'pricing_page' and s.ok)"

`scrape.py` skips history and the paid pull for these. For each one, look for the real pricing URL in `exports/<client>/scrape_logs/<domain>.log` and fetch it with `engine.py fetch --source pricing_page --url <url>`, then run `engine.py history --url <url>` and `engine.py pull`; still none: `engine.py status ... --status SCRAPE_FAILED --detail "no live pricing page"` and replace the company. Set the rest to `SCRAPED` with `engine.py status`.

## 3. Pass A (stage 2)

    python3 scripts/manifests.py --campaign <slug>

Start `pass-a` agents in parallel, 5 domains each. Each prompt gives: the client name, the slug, its domains, today's date, and its own work folder `exports/<client>/work/pass_a_<n>/`. When each returns:

- A fit warning of acquired, joining another company, shut down or wrong company: `--status EXCLUDED` with the reason, and replace it from the pool.
- The others: `python3 scripts/engine.py evidence --campaign <slug> --domain <d> --file exports/<client>/pass_a/<d>.json`.

## 4. Validate and score (stage 3)

    python3 scripts/engine.py validate --campaign <slug>
    python3 scripts/engine.py score --campaign <slug> --domain <d> > exports/<client>/pass_b/<d>.scores.txt   # one per VALIDATED company

## 5. Pass B and drafts (stages 4 and 5)

Start `pass-b` agents in parallel, 5 domains each. Each prompt gives the client name and its own work folder `exports/<client>/work/pass_b_<n>/`. Give them reviewed example domains: one per tier from companies whose drafts the owner reviewed, or, on the first run, none. Then per domain:

    python3 scripts/engine.py diagnose --campaign <slug> --domain <d> --file exports/<client>/pass_b/<d>.json   # a STOP or a rejected pain becomes PASS_B_FAILED; tier and score come from the evidence
    python3 scripts/engine.py drafts   --campaign <slug> --domain <d> --file exports/<client>/drafts/<d>.json
    python3 scripts/engine.py qa --campaign <slug> --set-status

Read every step 1 yourself. Check each stated fact against its quote. A `QA_FAILED` company gets one rewrite, then QA again.

## 6. Handoff (stage 6)

    python3 scripts/engine.py handoff --campaign <slug>

## 7. Review

Then tell the owner the campaign is ready to review in the GTM app (Companies tab), and stop.

## Stop

Report to the owner: tier counts, validated quotes, QA passes, provider spend, every removed company with its reason, and each decision only the owner can make. The run ends here.

Stage 7 (contacts) runs only when the owner asks for it in chat: `python3 scripts/engine.py contacts --campaign <slug> --domain <d> ...`. Sending (stage 8) needs the owner's approval of each draft in chat; the guard hook asks before any Instantly, OutFlo or Clay write.
