-- Runs started from the app: a person edits an email
-- step's settings and runs it on chosen companies. The app's server does the work (one process per client install);
-- these tables are its queue and its record. Nothing here runs on its own.

alter table campaigns
  add column if not exists config_edited_at timestamptz,  -- set by an app save of a step's settings, cleared by the pull
  add column if not exists config_edited_by text;

alter table drafts add column if not exists recipe_hash text; -- md5(structure|word_cap|model) of the settings that wrote it
-- the hash of the settings that wrote the pending suggestion: accepting it makes the Draft current under them
alter table drafts add column if not exists suggested_recipe_hash text;

-- Every email Draft so far was written under its campaign's current settings (same formula as app/lib/recipe.ts).
update drafts d
set recipe_hash = md5(coalesce(s->>'structure', '') || '|' || coalesce(s->>'word_cap', '') || '|' || coalesce(s->>'model', ''))
from campaigns c, jsonb_array_elements(coalesce(c.config->'sequence', '[]'::jsonb)) s
where d.campaign_id = c.campaign_id and d.channel = 'email' and (s->>'step')::int = d.step and d.recipe_hash is null;

create table if not exists runs (
  run_id       uuid primary key default gen_random_uuid(),
  campaign_id  text not null references campaigns(campaign_id) on delete cascade,
  step         int  not null,
  model        text not null,
  recipe_hash  text not null,
  scope_label  text not null,                 -- what the person picked, e.g. "First 10 rows in the view"
  requested_by text not null,                 -- the person's email, as draft_revisions.author
  status       text not null default 'queued' check (status in ('queued','running','done','stopped')),
  stop_reason  text,
  total        int  not null,
  done         int  not null default 0,
  failed       int  not null default 0,
  cost_usd     numeric(10,6) not null default 0,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists runs_campaign_created_idx on runs (campaign_id, created_at desc);

create table if not exists run_items (
  run_id      uuid not null references runs(run_id) on delete cascade,
  company_id  uuid not null references companies(company_id) on delete cascade,
  position    int  not null,                  -- the row's place in the person's view: items run in that order
  status      text not null default 'queued' check (status in ('queued','running','done','failed','cancelled')),
  outcome     text check (outcome in ('replaced','suggested','unchanged')),
  error       text,
  cost_usd    numeric(10,6) not null default 0,
  started_at  timestamptz,
  finished_at timestamptz,
  primary key (run_id, company_id)
);
create index if not exists run_items_open_idx on run_items (status) where status in ('queued', 'running');

-- The latest run of each cell (campaign, company, step): the cell's run state in the grid.
create or replace view v_cell_runs with (security_invoker = true) as
select distinct on (r.campaign_id, i.company_id, r.step)
  r.campaign_id, i.company_id, r.step, r.run_id, r.model, i.status, i.outcome, i.error, i.finished_at
from run_items i join runs r on r.run_id = i.run_id
order by r.campaign_id, i.company_id, r.step, r.created_at desc;

-- The next queued item, claimed by exactly one worker even when two app processes share the database.
create or replace function public.claim_run_item()
returns table (claimed_run uuid, claimed_company uuid) language plpgsql set search_path = public as $$
declare r uuid; c uuid;
begin
  select i.run_id, i.company_id into r, c
  from run_items i join runs u on u.run_id = i.run_id
  where i.status = 'queued' and u.status in ('queued', 'running')
  order by u.created_at, i.position
  limit 1 for update of i skip locked;
  if r is null then return; end if;
  update run_items set status = 'running', started_at = now() where run_items.run_id = r and run_items.company_id = c;
  update runs set status = 'running' where runs.run_id = r and runs.status = 'queued';
  claimed_run := r; claimed_company := c;
  return next;
end $$;

-- One item's result, and the run's counters in the same statement order, so two workers never lose a count.
create or replace function public.finish_run_item(p_run uuid, p_company uuid, p_status text, p_outcome text, p_error text, p_cost numeric)
returns void language plpgsql set search_path = public as $$
begin
  update run_items set status = p_status, outcome = p_outcome, error = p_error, cost_usd = coalesce(p_cost, 0), finished_at = now()
  where run_id = p_run and company_id = p_company and status = 'running';
  if not found then return; end if;
  update runs set done = done + (p_status = 'done')::int, failed = failed + (p_status = 'failed')::int,
                  cost_usd = cost_usd + coalesce(p_cost, 0)
  where run_id = p_run;
  update runs set status = 'done', finished_at = now()
  where run_id = p_run and status = 'running'
    and not exists (select 1 from run_items where run_id = p_run and status in ('queued', 'running'));
end $$;

-- Stop: queued items are cancelled; items in flight see the stop before they write and end cancelled. The run stays stopped.
create or replace function public.stop_run(p_run uuid, p_reason text)
returns void language plpgsql set search_path = public as $$
begin
  update run_items set status = 'cancelled', finished_at = now() where run_id = p_run and status = 'queued';
  update runs set status = 'stopped', stop_reason = p_reason, finished_at = coalesce(finished_at, now())
  where run_id = p_run and status in ('queued', 'running');
end $$;

-- After a server restart: items left running longer than p_minutes go back to the queue.
create or replace function public.requeue_stale_run_items(p_minutes int)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  update run_items i set status = 'queued', started_at = null
  from runs u
  where u.run_id = i.run_id and u.status in ('queued', 'running') and i.status = 'running'
    and i.started_at < now() - make_interval(mins => p_minutes);
  get diagnostics n = row_count;
  -- a stopped run's stale items will never be worked again: close them
  update run_items i set status = 'cancelled', finished_at = now()
  from runs u
  where u.run_id = i.run_id and u.status = 'stopped' and i.status = 'running'
    and i.started_at < now() - make_interval(mins => p_minutes);
  return n;
end $$;

-- An email step's settings saved in the app. The next Claude Code session pulls them into the campaign's YAML
-- (app/scripts/pull-pains.ts); until then config_edited_at is set and the seed refuses to run.
create or replace function public.save_step_from_app(p_campaign text, p_step int, p_structure text, p_word_cap int, p_model text, p_by text)
returns void language plpgsql set search_path = public as $$
begin
  update campaigns set
    config = jsonb_set(config, '{sequence}', (
      select jsonb_agg(
        case when (s->>'step')::int = p_step
          then ((s || jsonb_build_object('structure', p_structure, 'word_cap', p_word_cap)) - 'model')
               || (case when p_model is null then '{}'::jsonb else jsonb_build_object('model', p_model) end)
          else s end
        order by o)
      from jsonb_array_elements(config->'sequence') with ordinality t(s, o))),
    config_edited_at = now(), config_edited_by = p_by
  where campaign_id = p_campaign
    and exists (select 1 from jsonb_array_elements(config->'sequence') s
                where (s->>'step')::int = p_step and coalesce(s->>'channel', 'email') = 'email');
  if not found then raise exception 'Step % is not an email step of campaign %', p_step, p_campaign; end if;
end $$;

alter table runs enable row level security;
alter table run_items enable row level security;
drop policy if exists app_read on runs;
create policy app_read on runs for select to authenticated using ((select public.app_role()) is not null);
drop policy if exists app_read on run_items;
create policy app_read on run_items for select to authenticated using ((select public.app_role()) is not null);
grant select on runs, run_items, v_cell_runs to authenticated;
grant all on runs, run_items, v_cell_runs to service_role;

revoke execute on function public.claim_run_item(), public.finish_run_item(uuid, uuid, text, text, text, numeric),
  public.stop_run(uuid, text), public.requeue_stale_run_items(int),
  public.save_step_from_app(text, int, text, int, text, text) from public, anon, authenticated;
grant execute on function public.claim_run_item(), public.finish_run_item(uuid, uuid, text, text, text, numeric),
  public.stop_run(uuid, text), public.requeue_stale_run_items(int),
  public.save_step_from_app(text, int, text, int, text, text) to service_role;
