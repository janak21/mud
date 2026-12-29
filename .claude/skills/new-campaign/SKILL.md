---
name: new-campaign
description: Brief the owner from Supabase and draft clients/<client>/config/campaigns/<slug>.yaml for a new outbound campaign of one client, then stop for approval.
disable-model-invocation: true
argument-hint: <client> <slug> [idea, target list or list source]
---

Follow "New campaign protocol" in `CLAUDE.md`. This skill is the exact query set and the stop point. The owner is the person `clients/<client>/CLAUDE.md` names; write to them in the language style that file sets.

Arguments: `$ARGUMENTS` (the client first, then the slug, then the idea or list). The client must be in `python3 scripts/client.py list`. The slug must not exist in any client: `python3 scripts/check_config.py` fails on a duplicate.

## 1. Query Supabase

Run each with `python3 scripts/db.py --client <client> query "<sql>"`:

1. `select * from v_campaign_scoreboard order by origin, campaign_id;`
2. `select learning_id, scope, learning from learnings where status = 'active';`
3. `select * from v_pain_performance;` and `select * from v_signal_hit_rate order by hits desc;`
4. Only when a target list exists (domains in the arguments or a file): `select domain, last_touched_at, campaigns from v_recent_touches where domain in (...);`. No list yet: count the domains inside the template cooldown with `select count(*) from v_recent_touches where last_touched_at > now() - interval '45 days';` and say the overlap check waits for the list.
5. `select proof_id, status, customer, pains, scope from proof_bank where not reply_only;`

A query that errors on a column name: run `select * from <view> limit 1` and adapt; the view is the source of truth, not this file.

## 2. Brief the owner, under 15 lines

One line per query: the fact that shapes this campaign. A null metric is reported as null, never estimated. Name the proofs usable for the pains this campaign will likely hit, and which ones need `approved_proofs`.

## 3. Draft the config

Copy `clients/<client>/config/campaigns/_template.yaml` to `clients/<client>/config/campaigns/<slug>.yaml`. Fill what the arguments and the briefing support. Leave `company_count`, `contacts_per_company`, `sender`, `approved_proofs` and `word_cap` as `null` or `[]` unless the owner already gave them in this chat. Set `status: draft`.

The PostToolUse hook re-seeds Supabase when the file is written; read its message and report a failure.

## 4. Stop

End with a short list of the open fields the owner must decide (count, contacts per company, sender, proofs, word caps, list source). Building starts only after the owner answers, through `/run-campaign <slug>`.
