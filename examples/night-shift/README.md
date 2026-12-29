# Sample campaign

Seven invented companies for `python3 scripts/demo.py`. Each file holds what a real run would collect from outside:

- `pages`: the company's web pages, and `provider_data`: what a paid data provider would return
- `pass_a`, `pass_b`, `drafts`: example answers, in the shape the Claude Code agents give
- `people`: what a people search would return

Everything else (exclusions, quote checks, scores, tiers, copy checks, contact rules, statuses) is worked out by `scripts/engine.py` during the run. No company, person or quote here is real.
