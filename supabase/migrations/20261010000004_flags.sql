-- A note from the GTM team on a company, contact or draft, for Claude Code to act on.
create table flags (
  flag_id     uuid primary key default gen_random_uuid(),
  campaign_id text not null references campaigns(campaign_id) on delete cascade,
  company_id  uuid not null references companies(company_id) on delete cascade,
  contact_id  uuid references contacts(contact_id) on delete cascade,
  draft_id    uuid references drafts(draft_id) on delete set null,
  note        text not null,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  status      text not null default 'open' check (status in ('open', 'resolved')),
  resolution  text,
  resolved_at timestamptz
);
create index on flags (campaign_id, status);
alter table flags enable row level security;
