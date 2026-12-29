-- Push to HubSpot (2026-10-13).
-- (1) integrations: the OAuth connection an Owner makes on the Integrations page. One row per service. The refresh token is
--     sealed by the app (AES-GCM, HUBSPOT_TOKEN_KEY) before it is stored, and no signed-in person can read the row: only the
--     server's secret key.
-- (2) hubspot_links: each Mud company (by company_id) and person (by email) that went to a HubSpot account, with HubSpot's
--     id and a fingerprint of what was sent. A push skips a record whose fingerprint is unchanged, and updates (never
--     re-creates) one that changed. Keyed by the HubSpot account, so connecting a different account starts fresh.

create table if not exists integrations (
  provider text primary key check (provider in ('hubspot')),
  account_id text not null,          -- HubSpot's hub id (portal)
  account_name text,                 -- e.g. acme.hubspot.com, when HubSpot says
  refresh_token text not null,       -- sealed: iv.tag.ciphertext, base64url
  connected_by text not null,
  connected_at timestamptz not null default now()
);

create table if not exists hubspot_links (
  portal_id text not null,
  kind text not null check (kind in ('company', 'contact')),
  mud_key text not null,             -- company_id, or the person's email in lower case
  hubspot_id text not null,
  hash text not null,                -- fingerprint of the properties sent; '' = push again next time
  pushed_by text not null,
  pushed_at timestamptz not null default now(),
  primary key (portal_id, kind, mud_key)
);

alter table integrations enable row level security;
alter table hubspot_links enable row level security;
-- integrations: no read policy, so a signed-in person sees no rows (the select right only satisfies check_rls.py)
drop policy if exists app_read on hubspot_links;
create policy app_read on hubspot_links for select to authenticated using ((select public.app_role()) is not null);
grant select on integrations, hubspot_links to authenticated;
grant all on integrations, hubspot_links to service_role;
