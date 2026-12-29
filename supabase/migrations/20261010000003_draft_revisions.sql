-- Human work wins over engine re-runs, with a full edit history.
alter table drafts
  add column human_edited      boolean not null default false,
  add column suggested_subject text,
  add column suggested_body    text,
  add column suggested_at      timestamptz,
  add column approved_by       text,
  add column approved_at       timestamptz;

create table draft_revisions (
  revision_id uuid primary key default gen_random_uuid(),
  draft_id    uuid not null references drafts(draft_id) on delete cascade,
  subject     text,
  body        text not null,
  kind        text not null check (kind in ('engine', 'human', 'suggestion_accepted')),
  author      text not null,
  created_at  timestamptz not null default now()
);
create index on draft_revisions (draft_id, created_at);
alter table draft_revisions enable row level security;

-- Every existing Draft starts its history with the engine's text
insert into draft_revisions (draft_id, subject, body, kind, author, created_at)
select draft_id, subject, body, 'engine', 'engine', created_at from drafts;
