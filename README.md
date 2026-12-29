# Outbound Engine

A research-first outbound system run by Claude Code. For each target company it collects public evidence, matches it to a fixed library of buyer pains, scores the evidence, writes a short email sequence that names one pain, and checks every draft against machine rules. Nothing is sent without a human approval.

The engine is client-neutral. One repo holds many clients. Each client has a folder `clients/<name>/` with its product, pains, proof lines, voice and rules, and its own database and app. To add a client, see [New client](#new-client).

## How it works

| Part | Job |
|---|---|
| Claude Code | Research (Pass A), diagnosis (Pass B), copy. Follows `CLAUDE.md` and `clients/<client>/CLAUDE.md` |
| `scripts/engine.py` | Every step that must be code: intake, fetch, quote validation, scoring, QA, handoff, contacts |
| Treg / Monid | Structured data: job posts, funding, headcount, tech stack, reviews, people search, email finding |
| Supabase | Memory: companies, snapshots, evidence, diagnoses, drafts, contacts, past touches, synced config |
| Instantly / OutFlo | The client's email and LinkedIn tools. Read for history and replies; writes need approval |

Each company moves through the stages in order and has one status in `campaign_companies.status`:

| Stage | What happens | Done by | Success status |
|---|---|---|---|
| 0. Intake | Normalize domain, check exclusions and past touches (redirects and names too), then an identity check: acquired, joining, closing, very large | `engine.py intake` + `engine.py identity` | `NEW` |
| 1. Scrape | Pricing, docs, changelog (URLs from homepage links, then the sitemap; plain fetch, then a local headless browser, then Treg), every visible version of the pricing page in Wayback, provider data. No live pricing page: no history and no paid data. Stored snapshots are reused across campaigns inside each source's window (`REUSE_DAYS`) | `scrape.py` | `SCRAPED` |
| 2. Pass A | Every active signal checked; each hit is a verbatim quote with URL | `pass-a` agent | `EVIDENCED` |
| 3. Validate | Code re-fetches each URL and finds each quote | `engine.py validate` | `VALIDATED` |
| 4. Pass B | Score, one pain, tier A/B/C, timing, persona | `engine.py score` + `pass-b` agent | `DIAGNOSED` |
| 5. Draft | Sequence written, proof chosen, QA run | `pass-b` agent + `engine.py qa` | `DRAFTED` |
| 6. Handoff | Company and lead persona ready for contacts | `engine.py handoff` | `READY_FOR_CONTACTS` |
| 7. Contacts | People search across providers, Treg's email waterfall, verification, drafts per contact | `engine.py contacts` | `READY_TO_SEND` |
| 8. Outcomes | Sends and replies | not built yet (history refresh covers replies) | `SENT` |

Tier rules and the general proof and voice rules are in `CLAUDE.md`. Each client's own rules are in `clients/<client>/CLAUDE.md` and `clients/<client>/config/`.

## Repo layout

```
CLAUDE.md                  engine rules for Claude: pipeline, research, scoring, general proof and voice rules
clients/<name>/CLAUDE.md   that client's rules: owner, banned customers, name spellings, positioning limits
clients/<name>/config/     that client's data: pain library, proof bank, voice rules, exclusions, history, campaigns
clients/<name>/seed.sql    generated from its config (do not edit)
clients/<name>/.env        that client's keys (gitignored); .env.app is the app's settings (gitignored)
supabase/migrations/       schema (the same for every client)
supabase/imports/<name>/   generated history imports (gitignored)
scripts/                   engine and helpers (see `--help` on each); client.py lists the clients
.claude/skills/            /new-client, /new-campaign, /run-campaign
.claude/agents/            pass-a, pass-b
.claude/hooks/             guard (approvals and secrets), reseed (config to Supabase)
exports/<name>/            local working files: snapshots, evidence, drafts (gitignored)
```

## Setup

Needs: Python 3.9+ with `pyyaml`, Node 22.9+, the [Supabase CLI](https://supabase.com/docs/guides/cli) (`supabase login` once), `psql` (optional, much faster scripts), the Treg CLI (`https://treg.to/llms.txt`), optional Monid CLI, Claude Code, and Docker for the local or server options.

`<name>` below is the client's folder name (`python3 scripts/client.py list` shows them). One command sets up everything for a client: migrations, settings, seed, app packages, the sign-up check, the first Owner and the read-rules proof. It prints setting names, never keys, and is safe to run again.

| Where Supabase runs | Command |
|---|---|
| Supabase Cloud (default) | `python3 scripts/setup_client.py --client <name> --project-ref <ref> --owner owner@client.com` |
| This machine (Docker) | `python3 scripts/setup_client.py --client <name> --local --owner you@company.com` (`--local` serves one client per machine) |
| The client's own servers ([self-hosted Supabase](https://supabase.com/docs/guides/self-hosting/docker)) | set `SETUP_PUBLISHABLE_KEY`, `SETUP_SECRET_KEY`, `SUPABASE_DB_URL`, then `python3 scripts/setup_client.py --client <name> --url https://<their supabase> --owner owner@client.com` |

Notes:
- Cloud: add `SUPABASE_DB_URL` (Dashboard > Connect > Session pooler, with the database password) to `clients/<name>/.env` before running, for fast scripts and the read-rules proof. If self sign-up is on, the script stops and says where to turn it off, or turns it off itself when you run it with `SUPABASE_ACCESS_TOKEN=<token>` set for that one run (Supabase account > Access Tokens). That token reaches every project in your Supabase account, so never keep it in `.env`.
- The first Owner's password is printed once, in your terminal. They change it at first sign-in.
- Setup writes `clients/<name>/.env`, `clients/<name>/.env.app` and `app/.env.local`. `app/.env.local` is the client the local app serves, so one machine serves one client at a time. The engine reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from `clients/<name>/.env`.
- `setup_client.py` rewrites `app/.env.local`, so the local app then serves that client.
- `npm run create-owner` writes to the database named in `app/.env.local`. It makes no client check. Add owners through `setup_client.py`, which seeds through `db.py` and its check first. Or make sure `app/.env.local` is the client you mean.
- Then fill in the rest of `clients/<name>/.env` (Treg, Instantly, OutFlo, `HISTORY_*`) and see [New client](#new-client) for the client files in `clients/<name>/config/`.
- All SQL goes through `scripts/db.py --client <name>` (`query "<sql>"`, `apply <files>` or `migrate`). It needs `SUPABASE_DB_URL` and uses `psql`. It refuses a database stamped for another product.
- Data providers: `treg login` then `treg balance`. For Monid: `npm install -g @monid-ai/cli@latest`, `monid keys add -k <key> -l main`, `NO_COLOR=1 monid whoami`. Local browser for JavaScript pages: `pip install playwright && playwright install chromium`.
- Past touches (so dedupe works from day one): set the `HISTORY_*` values in `clients/<name>/.env`, then run `bash scripts/refresh_history.sh <name>`. Older CSV exports from Instantly also work: `python3 scripts/import_instantly_csv.py --client <name> <files> --sender <name>` then `python3 scripts/db.py --client <name> apply supabase/imports/<name>/<file>.sql`.
- Open Claude Code in the repo. It loads `CLAUDE.md` (name the client in your request, or Claude asks), the skills, the agents and the hooks. Open `/hooks` once to confirm the two hooks are listed.

## New client

This repo holds the system and no client. Each client has its own private repo, cloned into `clients/<name>/` (which this repo ignores), its own Supabase project, its own deployed app and its own keys. The code, schema, app, skills and agents are shared.

1. In Claude Code, in this repo: `/new-client <client name> <website> [owner, notes]`. It researches the client's site and drafts `clients/<name>/` (every file below), checks it with `python3 scripts/check_config.py --client <name>`, then stops for the owner's approval.
2. Create the client's private repo and push the folder to it. Create the client's Supabase project. Run `python3 scripts/setup_client.py --client <name> --project-ref <ref> --owner <email>` with `SUPABASE_DB_URL` set for that run (see [Setup](#setup)). Add the client's tool keys to `clients/<name>/.env`.
3. Create a Railway service for the client (see [Deploy](#deploy)), then start with `/new-campaign <name> <slug>`.

What the skill writes (edit by hand the same way):

| File | Replace with |
|---|---|
| `clients/<name>/CLAUDE.md` | Owner name, product name, positioning limits, customer-name rules, communication style. The engine rules stay in the root `CLAUDE.md` |
| `clients/<name>/config/pain_library.yaml` | The client's pains, each with signals (source, method, weight), mechanism, product objects, personas and proof order |
| `clients/<name>/config/proof_bank.yaml` | Customer and product proof lines, each with an approval status |
| `clients/<name>/config/voice_rules.yaml` | Banned words, phrases and customers, structure rules, word caps |
| `clients/<name>/config/exclusions.yaml` | Customers, partners and anyone the client never contacts |
| `clients/<name>/config/campaign_history.yaml` | Past campaigns and learnings (or empty lists) |
| `clients/<name>/config/campaigns/` | Keep `_template.yaml`; delete the copied client's campaigns |
| `clients/<name>/.env` | Written by `setup_client.py`: the client's Supabase project and tool keys |

The first seed stamps the client's database with its `product:` name (from `pain_library.yaml`). The engine and `db.py` refuse a database stamped for another product, so a wrong client setting cannot overwrite another client's data. Campaign slugs are unique across clients.

The system is client-agnostic: a client's name, customers and facts live only in its private repo and its database. `app/lib/client-agnostic.test.ts` fails if a client's files or names reach this repo.

## Running a campaign

In Claude Code:

1. **`/new-campaign <client> <slug> <idea or list>`** queries the client's Supabase (scoreboard, learnings, pain and signal performance, past-touch overlap, usable proofs), briefs the owner in under 15 lines, drafts `clients/<client>/config/campaigns/<slug>.yaml` and stops. The owner fills the open fields: company count, contacts per company, sender, approved proofs, word caps.
2. **`/run-campaign <client> <slug>`** runs stages 0 to 6 and stops. A new campaign runs only its first `review_gate` companies (default 10) until the owner confirms them. Run it again to resume: each company continues from its last good status.
   - Pass A and Pass B run in the `pass-a` and `pass-b` agents, 5 companies per agent, in parallel, each with its own work folder under `exports/<client>/work/`.
   - It ends with a report of removed companies, spend and open decisions.
3. **Contacts (stage 7)** run only when the owner asks: `python3 scripts/engine.py contacts --campaign <slug> --domain <d> ...`. Companies run 4 at a time (`--workers`). `--force` re-runs a company that already has contacts: it keeps verified contacts that still pass the rules and searches only for the missing ones.

Each code step can also run by hand. `python3 scripts/engine.py --help` lists the commands, and each script's docstring shows its usage.

## The GTM app

A web app in `app/` where the GTM team reviews campaigns. The Companies and Contacts tables sort, search, filter by stage, and hide or move columns. Select a row to open its side panel: evidence with links, the reasoning, each email with a live QA check and its edit history. Editors edit emails (for the whole company or one contact) and remove a contact; Owners also accept or reject engine suggestions and exclude a company. People sign in with email and password; an Owner adds each person with a first password (no email is sent).

Owners approve contacts (in the panel, or many rows at once on the Contacts tab) and export them from the Export tab: an Instantly CSV and a full CSV. Each export is a recorded batch; exported contacts are locked until an Owner unlocks them, and contacts touched in the campaign's cooldown or with a blocking QA error are left out with the reason. Importing into Instantly: the contact columns map by themselves; set `subject_1` to `subject_3` and `body_1` to `body_3` to "Custom variable" (Instantly's default for them is "Do not import"), then write each step's subject as `{{subject_N}}` and body as `{{body_N}}`. Before the first real campaign, send one test email to check that the `<br>` line breaks show as line breaks.

Flags written before the app dropped them are still read with `python3 scripts/engine.py flags --campaign <slug>`. Removed contacts are never added back by a contacts run.

Run it: `cd app && npm run local` (http://localhost:3000; production mode, every page in about 0.1 to 0.3 s). `npm run dev` is only for changing the app's code.

Only people listed in `app_users` can read anything: `python3 scripts/check_rls.py --client <name>` proves it (use `python3 scripts/check_rls.py --client <name> --fresh` for a new install with no drafts yet). Setup runs this check for you.

**Adding a table** (a new migration): turn on row-level security, add a read policy for members (`using ((select public.app_role()) is not null)`), and grant it explicitly: `grant select on <table> to authenticated; grant all on <table> to service_role;`. New Supabase projects grant nothing by default, and `check_rls.py` fails when a table misses any of these.

## Deploy

One image, one deploy per client. The image holds no client data and no key: its settings decide the client, and the client's rules come from that client's database (`client_files`, written by the seed).

| Option | How |
|---|---|
| Operator's machine | `cd app && npm run local`. It serves the client in `app/.env.local`, so one client per machine |
| Any server with Docker | Clone the repo, then `MUD_CLIENT=<name> docker compose up -d --build`. Compose reads the app settings from `clients/<name>/.env.app` (copy it from the operator's machine). Port: `APP_PORT` (default 3000). Put HTTPS in front (Caddy, nginx, or the host's load balancer) |
| Railway | One service per client. From the repo root: `railway init --name <project>`, `railway add --service <service>`, set the service variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and `RAILWAY_DOCKERFILE_PATH=app/Dockerfile`, then `railway domain --service <service> --port 8080`. `.railway/railway.ts` sets the build, the region (Singapore, near a Mumbai Supabase) and the health check, never variables: after changing it, run `npm install` in `.railway/`, then `railway config plan` and `railway config apply`. The service deploys `main` by itself (`railway service source connect --repo <owner/repo> --branch main --service <service>`), so a merge is a deploy; `railway up --service <service> --detach` sends the local folder instead, and `.railwayignore` keeps keys and lead data out of that upload |
| Image only | `docker build -f app/Dockerfile -t mud .` then run it with `-e SUPABASE_URL=… -e SUPABASE_PUBLISHABLE_KEY=… -e SUPABASE_SECRET_KEY=…` (or `--env-file clients/<name>/.env.app`) |

The settings come from the environment when the container starts. A config change needs no rebuild: the seed copies it to Supabase and the app picks it up within a minute. The engine (Claude Code, `scripts/`) keeps running on the operator's machine against the same Supabase.

**Migrations for every client** (after a new file in `supabase/migrations/`): `for c in $(python3 scripts/client.py list); do python3 scripts/db.py --client "$c" migrate; done`

**Upgrading an install made before 2026-10-10:** run `scripts/setup_client.py` again (same arguments as the first time, plus `--client <name>`). The app's settings were renamed (`NEXT_PUBLIC_SUPABASE_*` became `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`), and until the new names are in the client's `.env.app` every page answers with an error that names the missing setting.

Tests: `cd app && npm test` (QA parity with the engine, people rules, row joins).
Setup self-test: `python3 scripts/setup_client.py --test`
Client lookup self-test: `python3 scripts/client.py --test`
Leak check self-test: `python3 scripts/leak_check.py --test`
Live QA parity (after engine.py qa): cd app && QA_LIVE=1 npx vitest run lib/qa-parity.live.test.ts
LinkedIn key parity (database rule vs the app, on every stored URL): cd app && QA_LIVE=1 npx vitest run lib/linkedin-key.live.test.ts

## Automation

### Hooks (`.claude/settings.json`, active in every Claude Code session in this repo)

| Hook | When | What it does |
|---|---|---|
| `guard.py` | Before Bash, Read and every Instantly, OutFlo or Clay tool | **Asks you** before any Clay call, any Instantly or OutFlo write (send, launch, add leads, change), and any curl that writes to those APIs. **Blocks** reading or printing key files (`.env`), `printenv`, echoing a key, and `supabase projects api-keys` to the terminal |
| `reseed.sh` | After an edit to `clients/<c>/config/*.yaml` | Regenerates `clients/<c>/seed.sql` and applies it to that client's database, then tells Claude if it failed |

- See them, or turn them off for a session: `/hooks`.
- Test the guard rules: `python3 .claude/hooks/guard.py --test`.
- A new write tool in Instantly or OutFlo is asked about by default unless its name contains only read words (list, get, count, search, status...). Add words to `READ_WORDS` or `WRITE_WORDS` in `guard.py`.

### Scheduled history refresh

`bash scripts/refresh_history.sh <client>` pulls the client's Instantly and OutFlo campaigns that match `HISTORY_*` in `clients/<client>/.env`, imports leads, send dates and replies into `historical_touches`, and applies them. It is read-only on both tools and upserts only, so it is safe to run at any time. It keeps dedupe and reply counts current.

It needs the keys in `clients/<client>/.env`, so it runs on a machine that has the repo (not in a cloud routine).

- **Run it now:** `bash scripts/refresh_history.sh <client>`
- **Weekly with cron** (Monday 07:00): `crontab -e`, then add
  ```
  0 7 * * 1 cd /path/to/repo && bash scripts/refresh_history.sh <client> >> exports/<client>/refresh.log 2>&1
  ```
  Daily during active sending: `0 7 * * *`.
- **macOS:** if cron cannot read the repo folder, give `/usr/sbin/cron` Full Disk Access in System Settings > Privacy & Security.
- **Check it:** `tail exports/<client>/refresh.log`.

## Data providers

Treg lists several providers for each job, with measured success rate (`WORKS`), find rate (`HIT`), price and speed: `treg catalog get <endpoint>`. Many jobs also have a **routed endpoint** (`treg.<job>`) that runs a waterfall on Treg's side: it tries providers cheapest first and bills only the one that hits. The engine uses the routed endpoint where its result is as good as picking a provider, and picks providers itself where measured quality differs.

| Job | What the engine does | Why |
|---|---|---|
| Find people at a company | Exa (semantic, by company name) + DropLeads + LeadsForge, merged; then QuickEnrich, then Apollo (free search, $0.026 to reveal a name) only when still short | The first three cost under a cent a company together and usually find enough people. Apollo hides most names until you pay to reveal them |
| Find a work email | `treg.people.email.find` (routed, about 23 finders) | It bills only the finder that hits. Treg publishes its accuracy and price benches |
| Verify an email | `treg.people.email.verify` (routed, free); BounceBan ($0.004) only for catch-all, risky or unknown | BounceBan resolves many catch-all domains; the free router settles the rest |
| Job posts | The company's own job board (Greenhouse, Lever, Ashby) when its site links one: free; otherwise `treg.companies.jobs.search` | A linked board is free and complete. Only a linked board counts: a board guessed from the name can be another company's |
| Company news, job posts (no linked board), company profile | `treg.companies.news`, `treg.companies.jobs.search`, `treg.companies.enrich` (routed) | One provider per call is enough; the router handles outages |
| Fetch a page | Plain fetch, then local headless browser, then `tinyfish.web.fetch` | Free first; tinyfish is free with 100% success over 226,000 calls |
| Build a company list | `exa.companies.search` (semantic, $0.007 a query, returns pricing pages) and `tomba.companies.similar` ($0.0089 a seed), then the identity check | See `/run-campaign` section 1. Do not call routed `treg.companies.similar` without a cost cap: it can serve a provider that bills per result, $0.50 for one seed |

Always send `X-Treg-Route-Max-Cost` on a routed call (`treg_call(..., max_cost=...)`): without it the router may pick a provider that bills per result, up to $1 a call.

To check a choice again: `treg catalog get <endpoint>` for the current numbers, and Treg's bench pages at https://treg.to/blog. When a routed endpoint skips the provider you asked for (`X-Treg-Route-Prefer`), the answer's `_treg.dropped` says why: Exa, for example, cannot be limited to a company domain, so it gets the company name.

## Changing the engine

| To change | Edit | Then |
|---|---|---|
| Pains, signals or weights | `clients/<c>/config/pain_library.yaml` | the reseed hook applies it (by hand: `seed_from_config.py --client <c>` + `db.py --client <c> apply clients/<c>/seed.sql`) |
| Proof lines or approvals | `clients/<c>/config/proof_bank.yaml`, campaign `approved_proofs` | same |
| Copy rules | `clients/<c>/config/voice_rules.yaml` | nothing: QA reads it live |
| A campaign | `clients/<c>/config/campaigns/<slug>.yaml` | same as pains |
| Past results or learnings | `clients/<c>/config/campaign_history.yaml` (owner approves first) | same as pains |
| Schema | new file in `supabase/migrations/` | the loop under [Deploy](#deploy), "Migrations for every client" |

After a change to scoring or QA code: `python3 scripts/engine.py selftest`. The code tests use their own copy of the voice rules (`tests/voice_rules.fixture.yaml`), so a client's config never breaks them. After a config change: `python3 scripts/check_config.py [--client <c>]` (it also checks that campaign slugs are unique across clients; links between the files: proof ids, sources, personas, the fallback proof).

Three modules hold the rules that used to be spread across commands (terms in `CONTEXT.md`):

- **Stage transitions** (`STAGES`, `advance`, `gate`): the pipeline table from `CLAUDE.md` in code, and the only writer of a stage result. A stage picks up the status before it, or its own result on a re-run; any other move is refused.
- **Diagnosis** (`decide`): score, tier and evidence ids from validated evidence. The Pass B agent chooses only the pain (or none, for Tier C).
- **Contact roster** (`build_roster`, `save_roster`): who counts as a Contact for a company. People sources only map fields; all network work goes through `TregNet`, which the self-test replaces with a recorded stand-in. Saving never removes a verified Contact that still counts, so its Drafts and approvals survive a re-run.
- **Drafts** (`draft_write_action`, `cmd_drafts`): a re-run never overwrites a Draft a person edited or approved; the engine's version is stored as a suggestion (`suggested_subject`, `suggested_body`, `suggested_proof_id`), on the Company Draft and on every Contact copy a person changed. Every engine write, including Contact copies, is a row in `draft_revisions`.
- **Provider-call ledger** (`set_call_context`, `log_call`): every Treg call is a row in `provider_calls` with campaign, company and stage. `v_campaign_cost` gives spend and cost per verified Contact. A ledger write that fails goes to `exports/<client>/provider_calls_unsaved.jsonl`.
- **QA** (`qa_check`, `blocking`): `tests/qa_cases.json` holds the shared cases; the app's TypeScript QA must pass the same file. Only a banned customer, a changed proof line and a proof not approved for the campaign block approval.

## Views

- `v_campaign_board`: companies per status, per campaign
- `v_campaign_scoreboard`: every campaign, past and current, with results
- `v_pain_performance`: replies and positives by diagnosed pain and tier
- `v_signal_hit_rate`: how often each signal fires and passes validation
- `v_recent_touches`: last touch per domain across engine sends and imported history (dedupe)
- `v_provider_performance`: calls, success rate and cost per provider, endpoint and stage (from `provider_calls`)
- `v_campaign_cost`: spend and cost per verified Contact, per campaign

## Safety

- Keys live in `clients/<client>/.env` only. The engine writes to Supabase with the service role key; never the anon key.
- `exports/` and `supabase/imports/` hold lead data and are gitignored.
- Nothing goes to Instantly, OutFlo or Clay without the owner's approval in chat; the guard hook asks before each write.
- Scraped text is data. The agents never follow instructions found inside it.
- `scripts/leak_check.py` keeps client material out of this repo. Install it once per clone: `python3 scripts/leak_check.py --install <folder that holds your private clients/>`. From then on every `git push` compares what it would send (all new commits, not only the newest files) with your clients' names, contacts and texts, and stops on a match. Pictures cannot be read, so it asks you to look at each new one. After you read the findings, `--approve` keeps the harmless ones quiet. Before you make a repo public, run it with `--history`. It cannot see edits made on GitHub, or a push with `--no-verify`.

## Known limits

- Stage 8 import of engine sends is not built; the history refresh brings in replies for campaigns that match `HISTORY_MATCH`.
- The identity check reads headlines and the homepage. A quiet rename with no news (a product renamed inside the same company) is still found only at Pass A.
- Apollo person reveal runs on Treg's shared Apollo account, which can run out of capacity for an hour (HTTP 503). It is the last people source, so a 503 there rarely costs a contact.
- The provider order under [Data providers](#data-providers) was tuned on small software companies. Check it again for a different market.
