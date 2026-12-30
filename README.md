<p align="center"><img src="app/public/mud-mark.png" alt="" width="96"></p>
<h1 align="center">Mud</h1>
<p align="center">An outbound engine that has to prove what it says.<br>Claude Code does the research. Code checks every quote. A person decides what gets sent.</p>
<p align="center"><a href="https://mud-demo.vercel.app"><b>Open the live demo</b></a></p>

Mud finds out which problem a company really has, from its own public pages, and drafts a short email about that one problem. It is two things:

- **An engine** that Claude Code runs: it reads a company's pricing page, docs, changelog and job posts, writes down exact quotes, and picks one problem from a list you wrote.
- **A web app** where your team sees every company, quote, score, email and cost, edits the copy, and exports the contacts.

![The review app: Fieldnote dropped to Tier B because one of its two quotes is not on the page](docs/images/app.webp)

AI agents do the reading and the writing. Everything that must be right is plain code: a quote that is not on the page is dropped, a tier comes only from quotes that were found, and a customer line with a changed number is blocked.

## Try it in a minute

No keys, no database, no network. This runs an invented client's campaign through the real engine:

```bash
git clone https://github.com/janak21/mud.git && cd mud
pip install pyyaml
python3 scripts/demo.py
```

Seven invented companies go in. Watch what the engine does with them:

| Company | What happens |
|---|---|
| Northwind | Already a customer, so it is left out before anything is paid for |
| Quillport, Orbitline, Tesseract Ledger | Two strong quotes each: Tier A |
| Fieldnote | The agent made up one of its two quotes. The check finds that, and the company drops to Tier B |
| Quillon | One weak sign only: Tier C, an email that asks instead of claiming. No leader is found |
| Marlowe Maps | Just bought by another company, so the agent stops |

The agents' answers in the demo are examples stored in [`examples/night-shift/`](examples/night-shift). Every check, score, tier and status is worked out while it runs.

## See it in the app

The quickest way needs only Docker. It is the live demo, with the same invented companies, read only:

```bash
docker build -f demo/Dockerfile -t mud-demo . && docker run --rm -p 3000:3000 mud-demo    # http://localhost:3000
```

To edit, add people and run it like a client's install, you need Docker, Node 22.9+, the [Supabase CLI](https://supabase.com/docs/guides/cli) and `psql`. Everything stays on your machine.

```bash
cp -r examples/clients/rotabell clients/rotabell
python3 scripts/setup_client.py --client rotabell --local --owner you@example.com   # prints your first password once
python3 scripts/demo.py --load
cd app && npm run local                                                             # http://localhost:3000
```

The first run downloads Supabase's Docker images (a few gigabytes). To stop and remove it: `supabase stop --no-backup`.

## How it works

```mermaid
flowchart LR
  L[Company list] --> I[Intake<br/>customers and past contacts out]
  I --> S[Scrape<br/>pages, job posts, news]
  S --> A{{Agent: Pass A<br/>exact quotes}}
  A --> V[Validate<br/>is the quote on the page?]
  V --> D{{Agent: Pass B<br/>one problem, three emails}}
  D --> Q[Score and QA<br/>tier, copy rules, customer lines]
  Q --> C[Contacts<br/>verified emails only]
  C --> R([A person reviews in the app])
  R --> X[Export or push a draft campaign]
  DB[(Supabase)] --- S
  DB --- Q
  DB --- R
```

Boxes are code, hexagons are Claude Code agents. Each company has one status and moves one stage at a time, so a run can stop anywhere and carry on later.

| Part | Where | Built with |
|---|---|---|
| Engine | [`scripts/engine.py`](scripts/engine.py) | Python, standard library and PyYAML |
| Agents, skills and guard hooks | [`.claude/`](.claude) | Claude Code |
| Database, access rules, job queue | [`supabase/migrations/`](supabase/migrations) | Postgres on Supabase, row-level security |
| Review app | [`app/`](app) | Next.js, React, Tailwind, AG Grid |
| Live demo | [`demo/`](demo) | One container: the app, Postgres and PostgREST |

Some choices worth a look:

- **Agents never score themselves.** They suggest; `decide()` works out the tier from validated quotes and overrules them.
- **A person's edit always wins.** A new engine run puts its version next to an edited email as a suggestion.
- **The QA rules exist twice**, in Python for the engine and in TypeScript for the live check in the app. Both must pass the same cases in [`tests/qa_cases.json`](tests/qa_cases.json).
- **Every paid call is a row**, so the Cost page can say what a verified contact cost and what bought nothing.
- **Nothing is sent.** The app creates draft campaigns only, and a hook makes Claude Code ask before any write to an email tool.

## Use it for your own outreach

You need [Claude Code](https://claude.com/claude-code), a Supabase project and a [Treg](https://treg.to/llms.txt) account for paid company and contact data. Instantly, OutFlo, HubSpot and OpenRouter are optional.

In Claude Code, in this folder:

1. `/new-client <name> <website>` researches the product and drafts its problem list, customer lines and voice rules. You approve them.
2. `python3 scripts/setup_client.py --client <name> --project-ref <ref> --owner <email>` sets up its database and app.
3. `/new-campaign <name> <slug> <idea>` and then `/run-campaign <name> <slug>`. It stops after the first 10 companies for your review.

Each client lives in its own private repo inside `clients/`, which this repo ignores. [`scripts/leak_check.py`](scripts/leak_check.py) can stop a `git push` that would carry a client's names or texts out.

The [guide](docs/guide.md) covers setup, deploys, data providers and every command. [CONTEXT.md](CONTEXT.md) explains the words used in the code.

## Tests

```bash
cd app && npm ci && npm test                # the app
python3 scripts/engine.py selftest          # the engine
python3 scripts/demo.py --test              # the example campaign, end to end
```

GitHub runs these on every push, sets up the example client on a real database, and builds the demo.

## Licence

[MIT](LICENSE). The Instantly and OutFlo logos in the app belong to their owners. Built by [Janak Sawale](https://janak.site).
