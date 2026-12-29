-- A team's saved views of a table: a name, and the filters, sort and columns it brings back. Everyone on the team sees
-- them. The app writes with the service role after checking the person; signed-in people only read.
create table table_views (
  view_id    uuid primary key default gen_random_uuid(),
  table_key  text not null check (table_key in ('companies', 'contacts', 'crm-companies', 'crm-people')),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  state      jsonb not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index table_views_name on table_views (table_key, lower(name));

alter table table_views enable row level security;
create policy app_read on table_views for select to authenticated using ((select public.app_role()) is not null);
grant select on table_views to authenticated;
grant all on table_views to service_role;
