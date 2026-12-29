-- Export batches. A batch records who exported what, and each row keeps the exact values
-- written to the files, so a file can be downloaded again and always shows what went to Instantly.
create table export_batches (
  batch_id    uuid primary key default gen_random_uuid(),
  campaign_id text not null references campaigns(campaign_id) on delete cascade,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  row_count   int not null,
  left_out    jsonb not null default '[]'  -- approved contacts held back, with the reason
);
create index on export_batches (campaign_id, created_at desc);

create table export_rows (
  row_id     uuid primary key default gen_random_uuid(),
  batch_id   uuid not null references export_batches(batch_id) on delete cascade,
  contact_id uuid references contacts(contact_id) on delete set null,
  draft_ids  uuid[] not null,
  row        jsonb not null
);
create index on export_rows (batch_id);

-- An exported contact is locked until an Owner unlocks it.
alter table contacts add column locked_batch_id uuid references export_batches(batch_id) on delete set null;

alter table export_batches enable row level security;
alter table export_rows enable row level security;
create policy app_read on export_batches for select to authenticated using ((select public.app_role()) is not null);
create policy app_read on export_rows for select to authenticated using ((select public.app_role()) is not null);
