-- (1) Rows and cells reload by what changed: the tables behind a Companies or Contacts row, and run items, carry
--     updated_at, so the app asks for "changed since" instead of re-reading a whole campaign (app/lib/live.ts).
-- (2) Two missing indexes: a contact's drafts (the Contacts sheet), and a company's run items (v_cell_runs).
-- (3) app_errors: server, action, worker and browser errors, shown on the Errors page; kept 30 days.
-- (4) step_edits: every save of an email step's settings from the app, with what it replaced, so a bad edit can be undone.

-- (1)
do $$
declare t text;
begin
  foreach t in array array['drafts', 'contacts', 'diagnoses', 'flags', 'companies', 'run_items'] loop
    execute format('alter table %I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('create or replace trigger trg_%s_updated before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;
create index if not exists drafts_campaign_updated_idx on drafts (campaign_id, updated_at);
create index if not exists contacts_campaign_updated_idx on contacts (campaign_id, updated_at);

-- (2)
create index if not exists drafts_contact_id_idx on drafts (contact_id);
create index if not exists run_items_company_id_idx on run_items (company_id);

-- (3)
create table if not exists app_errors (
  error_id   bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  source     text not null check (source in ('server', 'action', 'route', 'worker', 'browser')),
  message    text not null,
  detail     text,           -- stack, digest or the failing item, trimmed
  path       text,
  user_email text
);
create index if not exists app_errors_at_idx on app_errors (at desc);

create or replace function public.log_app_error(p_source text, p_message text, p_detail text, p_path text, p_user text)
returns void language plpgsql set search_path = public as $$
begin
  insert into app_errors (source, message, detail, path, user_email)
  values (p_source, left(coalesce(p_message, ''), 2000), left(p_detail, 4000), left(p_path, 500), p_user);
  delete from app_errors where at < now() - interval '30 days';
end $$;

-- (4)
create table if not exists step_edits (
  edit_id     bigint generated always as identity primary key,
  campaign_id text not null references campaigns(campaign_id) on delete cascade,
  step        int  not null,
  before      jsonb not null,   -- {structure, word_cap, model} as they were
  after       jsonb not null,
  edited_by   text not null,
  edited_at   timestamptz not null default now()
);
create index if not exists step_edits_campaign_step_idx on step_edits (campaign_id, step, edited_at desc);

-- Same as 20261017000003_runs.sql, plus the step_edits row.
create or replace function public.save_step_from_app(p_campaign text, p_step int, p_structure text, p_word_cap int, p_model text, p_by text)
returns void language plpgsql set search_path = public as $$
declare old jsonb;
begin
  select s into old from campaigns c, jsonb_array_elements(c.config->'sequence') s
  where c.campaign_id = p_campaign and (s->>'step')::int = p_step and coalesce(s->>'channel', 'email') = 'email';
  if old is null then raise exception 'Step % is not an email step of campaign %', p_step, p_campaign; end if;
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
  where campaign_id = p_campaign;
  insert into step_edits (campaign_id, step, before, after, edited_by) values (p_campaign, p_step,
    jsonb_build_object('structure', old->>'structure', 'word_cap', (old->>'word_cap')::int, 'model', old->>'model'),
    jsonb_build_object('structure', p_structure, 'word_cap', p_word_cap, 'model', p_model), p_by);
end $$;

alter table app_errors enable row level security;
alter table step_edits enable row level security;
drop policy if exists app_read on app_errors;
create policy app_read on app_errors for select to authenticated using ((select public.app_role()) is not null);
drop policy if exists app_read on step_edits;
create policy app_read on step_edits for select to authenticated using ((select public.app_role()) is not null);
grant select on app_errors, step_edits to authenticated;
grant all on app_errors, step_edits to service_role;

revoke execute on function public.log_app_error(text, text, text, text, text), public.save_step_from_app(text, int, text, int, text, text) from public, anon, authenticated;
grant execute on function public.log_app_error(text, text, text, text, text), public.save_step_from_app(text, int, text, int, text, text) to service_role;
