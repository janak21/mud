-- The client's own rules, as the files say them. They live in the client's private repo, never in this one, and the seed
-- copies them here, so one app image serves any client and an edit shows with no deploy. Only the seed writes this table.
create table client_files (
  name       text primary key check (name in ('voice_rules', 'pain_library', 'client_rules')),
  body       text not null,
  updated_at timestamptz not null default now()
);
alter table client_files enable row level security;
create policy app_read on client_files for select to authenticated using ((select public.app_role()) is not null);
grant select on client_files to authenticated;
grant all on client_files to service_role;
