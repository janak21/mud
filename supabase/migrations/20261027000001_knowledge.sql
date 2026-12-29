-- What Claude knows about the client that no other table holds: written in clients/<client>/config/knowledge.yaml and
-- copied here by the seed, so the app shows it without a deploy. Never edited here. No pipeline stage reads it.
-- status: draft = Claude wrote it and the client owner has not confirmed it; confirmed = they have;
-- live = the page's data lives in another table and this row only carries what still needs checking.
create table knowledge_pages (
  slug       text primary key,
  title      text not null,
  status     text not null check (status in ('draft', 'confirmed', 'live')),
  body       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table knowledge_pages enable row level security;
create policy app_read on knowledge_pages for select to authenticated using ((select public.app_role()) is not null);
grant select on knowledge_pages to authenticated;
grant all on knowledge_pages to service_role;

-- The Knowledge section shows the never-contact list, so members may read it. Signed-in people already had the grant.
create policy app_read on exclusions for select to authenticated using ((select public.app_role()) is not null);
