-- Outbound engine: initial schema
-- Companies are global (one row per domain) so dedupe works across every campaign.
-- Everything campaign-specific hangs off campaign_companies.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference data (seeded from config/ by scripts/seed_from_config.py)
-- ---------------------------------------------------------------------------
create table pain_library (
  pain_id             int primary key,
  slug                text not null unique,
  name                text not null,
  definition          text not null,
  severity            int  not null check (severity between 1 and 3),
  angle               text not null,
  mechanism text not null,
  lead_personas       text[] not null default '{}',
  secondary_personas  text[] not null default '{}',
  active              boolean not null default true
);

create table pain_signals (
  signal_id  text primary key,
  pain_id    int  not null references pain_library(pain_id),
  signal     text not null,
  source     text not null check (source in ('pricing_page','docs','changelog','job_posts','github_stack','reviews_community','page_history')),
  method     text not null check (method in ('web','provider_data','snapshot_diff')),
  weight     text not null check (weight in ('strong','weak')),
  requires   text[] not null default '{}',
  active     boolean not null default true
);

create table proof_bank (
  proof_id    text primary key,
  kind        text not null default 'customer' check (kind in ('customer','product')),
  customer    text not null,
  status      text not null check (status in ('approved','per_campaign_approval','scoped','retired')),
  line        text not null,
  pains       int[] not null default '{}',
  scope       text[] not null default '{}',
  is_fallback boolean not null default false,
  reply_only  boolean not null default false,
  source      text not null
);

create table exclusions (
  domain   citext primary key,
  company  text not null,
  scope    text not null check (scope in ('all_outbound','cold_only')),
  reason   text not null,
  verified boolean not null default false
);

-- ---------------------------------------------------------------------------
-- Campaigns
-- ---------------------------------------------------------------------------
create table campaigns (
  campaign_id  text primary key,                 -- slug, matches config/campaigns/<slug>.yaml
  name         text not null,
  status       text not null default 'draft' check (status in ('draft','pilot','live','paused','done')),
  sender       text,
  config       jsonb not null default '{}',      -- snapshot of the campaign yaml at run time
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger trg_campaigns_updated before update on campaigns for each row execute function set_updated_at();

create table campaign_proof_approvals (
  campaign_id  text not null references campaigns(campaign_id) on delete cascade,
  proof_id     text not null references proof_bank(proof_id),
  approved_by  text not null,
  approved_at  timestamptz not null default now(),
  primary key (campaign_id, proof_id)
);

-- ---------------------------------------------------------------------------
-- Companies and per-campaign state
-- ---------------------------------------------------------------------------
create table companies (
  company_id     uuid primary key default gen_random_uuid(),
  domain         citext not null unique,
  name           text,
  hq_country     text,
  first_seen_at  timestamptz not null default now()
);

create table campaign_companies (
  campaign_id     text not null references campaigns(campaign_id) on delete cascade,
  company_id      uuid not null references companies(company_id) on delete cascade,
  archetype       text,
  status          text not null default 'NEW' check (status in (
                    'NEW','EXCLUDED','DUPLICATE',
                    'SCRAPED','SCRAPE_FAILED',
                    'EVIDENCED','PASS_A_FAILED',
                    'VALIDATED','VALIDATION_FAILED',
                    'DIAGNOSED','PASS_B_FAILED',
                    'DRAFTED','QA_FAILED',
                    'READY_FOR_CONTACTS','NO_CONTACTS',
                    'READY_TO_SEND','SENT')),
  status_detail   text,
  priority_score  int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (campaign_id, company_id)
);
create index on campaign_companies (campaign_id, status);
create trigger trg_cc_updated before update on campaign_companies for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Research
-- ---------------------------------------------------------------------------
create table snapshots (
  snapshot_id   uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(company_id) on delete cascade,
  source        text not null check (source in ('pricing_page','docs','changelog','job_posts','github_stack','reviews_community','page_history','funding','headcount')),
  url           text,
  content       text,
  content_hash  text,
  provider          text not null check (provider in ('web_fetch','monid','treg','wayback')),
  provider_endpoint text,
  provider_run_id   text,
  cost_usd          numeric(10,4),
  ok                boolean not null default true,
  error             text,
  fetched_at    timestamptz not null default now()
);
create index on snapshots (company_id, source, fetched_at desc);

create table evidence (
  evidence_id      uuid primary key default gen_random_uuid(),
  campaign_id      text not null references campaigns(campaign_id) on delete cascade,
  company_id       uuid not null references companies(company_id) on delete cascade,
  pain_id          int  not null references pain_library(pain_id),
  signal_id        text not null references pain_signals(signal_id),
  weight           text not null check (weight in ('strong','weak')),
  quote            text not null check (char_length(quote) <= 300),
  url              text not null,
  snapshot_id      uuid references snapshots(snapshot_id),
  validated        boolean,                  -- null = not checked yet
  validated_at     timestamptz,
  validation_note  text,
  created_at       timestamptz not null default now()
);
create index on evidence (campaign_id, company_id);

create table diagnoses (
  campaign_id        text not null references campaigns(campaign_id) on delete cascade,
  company_id         uuid not null references companies(company_id) on delete cascade,
  pain_id            int references pain_library(pain_id),     -- null for Tier C
  tier               text not null check (tier in ('A','B','C')),
  score              int  not null default 0,
  evidence_ids       uuid[] not null default '{}',
  context_modifiers  text[] not null default '{}',
  timing_signals     text[] not null default '{}',
  timing_score       int not null default 0,
  lead_persona       text,
  rationale          text,
  unmatched_notes    text,
  model              text,
  created_at         timestamptz not null default now(),
  primary key (campaign_id, company_id),
  check ((tier = 'C') or (pain_id is not null))
);

-- ---------------------------------------------------------------------------
-- People, drafts, outcomes
-- ---------------------------------------------------------------------------
create table contacts (
  contact_id    uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(company_id) on delete cascade,
  campaign_id   text not null references campaigns(campaign_id) on delete cascade,
  full_name     text not null,
  title         text,
  persona       text,
  linkedin_url  text,
  email         citext,
  email_status  text check (email_status in ('valid','catch_all','risky','invalid','unknown')),
  source        text not null default 'clay',
  created_at    timestamptz not null default now(),
  unique (campaign_id, email)
);

create table drafts (
  draft_id     uuid primary key default gen_random_uuid(),
  campaign_id  text not null references campaigns(campaign_id) on delete cascade,
  company_id   uuid not null references companies(company_id) on delete cascade,
  contact_id   uuid references contacts(contact_id) on delete cascade,  -- null until contacts are sourced
  step         int  not null check (step between 1 and 10),
  channel      text not null check (channel in ('email','linkedin_dm')),
  subject      text,
  body         text not null,
  proof_id     text references proof_bank(proof_id),
  word_count   int,
  qa_passed    boolean,
  qa_errors    text[] not null default '{}',
  approved     boolean not null default false,  -- set by the client owner only
  created_at   timestamptz not null default now()
);
create index on drafts (campaign_id, company_id, step);

create table outcomes (
  outcome_id      uuid primary key default gen_random_uuid(),
  campaign_id     text not null references campaigns(campaign_id) on delete cascade,
  company_id      uuid not null references companies(company_id) on delete cascade,
  contact_id      uuid references contacts(contact_id) on delete set null,
  draft_id        uuid references drafts(draft_id) on delete set null,
  step            int,
  sent_at         timestamptz,
  replied_at      timestamptz,
  reply_type      text check (reply_type in ('positive','neutral','negative','ooo','bounce','unsubscribe')),
  meeting_booked  boolean not null default false,
  notes           text,
  created_at      timestamptz not null default now()
);
create index on outcomes (company_id, sent_at desc);

-- ---------------------------------------------------------------------------
-- History from before the engine (seeded from config/campaign_history.yaml
-- and imported from Instantly CSV exports)
-- ---------------------------------------------------------------------------
create table campaign_history (
  campaign_id       text primary key,
  name              text not null,
  status            text check (status in ('live','done','paused','building','architected')),
  sender            text,
  list_source       text,
  offer             text,
  cta_ladder        text,
  proof_used        text,
  notes             text,
  companies         int,
  contacts          int,
  sends             int,      -- contacts reached
  replies           int,
  positive_replies  int,
  meetings          int,
  updated_at        timestamptz not null default now()
);
create trigger trg_ch_updated before update on campaign_history for each row execute function set_updated_at();

create table learnings (
  learning_id  text primary key,
  scope        text not null check (scope in ('offer','list','copy','persona','proof','process','pain','signal')),
  learning     text not null,
  campaigns    text[] not null default '{}',
  status       text not null default 'active' check (status in ('active','retired')),
  recorded_at  timestamptz not null default now()
);

create table historical_touches (
  touch_id        uuid primary key default gen_random_uuid(),
  campaign_name   text not null,
  email           citext not null,
  domain          citext,
  first_name      text,
  last_name       text,
  company_name    text,
  sender          text,
  lead_status     text,
  first_sent_at   timestamptz,
  last_sent_at    timestamptz,
  replied         boolean,
  interested      boolean,
  source          text not null default 'instantly_csv',
  imported_at     timestamptz not null default now(),
  unique (campaign_name, email)
);
create index on historical_touches (domain);

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------

-- Dedupe: last touch per domain across engine campaigns and imported history.
-- Imported rows with no send date fall back to the import date, which errs on the side of not re-contacting.
create view v_recent_touches as
with touches as (
  select c.domain, o.campaign_id as campaign, o.sent_at as touched_at
  from outcomes o join companies c on c.company_id = o.company_id
  where o.sent_at is not null
  union all
  select h.domain, h.campaign_name, coalesce(h.last_sent_at, h.first_sent_at, h.imported_at)
  from historical_touches h
  where h.domain is not null
)
select domain,
       max(touched_at)               as last_touched_at,
       array_agg(distinct campaign)  as campaigns,
       count(*)                      as touches
from touches
group by domain;

-- Pruning loop: how each pain performs once sent
create view v_pain_performance as
select d.campaign_id,
       d.tier,
       d.pain_id,
       p.name                                                         as pain_name,
       count(distinct d.company_id)                                   as companies_diagnosed,
       count(distinct o.company_id) filter (where o.sent_at is not null)       as companies_sent,
       count(distinct o.company_id) filter (where o.replied_at is not null
                                              and o.reply_type in ('positive','neutral','negative')) as companies_replied,
       count(distinct o.company_id) filter (where o.reply_type = 'positive')   as companies_positive,
       count(distinct o.company_id) filter (where o.meeting_booked)            as companies_meetings
from diagnoses d
left join pain_library p on p.pain_id = d.pain_id
left join outcomes o on o.campaign_id = d.campaign_id and o.company_id = d.company_id
group by d.campaign_id, d.tier, d.pain_id, p.name;

-- Signal quality: how often each signal fires and survives validation
create view v_signal_hit_rate as
select e.campaign_id,
       e.signal_id,
       s.pain_id,
       s.signal,
       count(*)                                  as hits,
       count(*) filter (where e.validated)       as validated_hits,
       count(*) filter (where e.validated = false) as failed_validation
from evidence e
join pain_signals s on s.signal_id = e.signal_id
group by e.campaign_id, e.signal_id, s.pain_id, s.signal;

-- Pipeline status board per campaign
create view v_campaign_board as
select campaign_id, status, count(*) as companies
from campaign_companies
group by campaign_id, status;

-- Every campaign, past and present, on one board. sends = contacts reached.
create view v_campaign_scoreboard as
select 'history'::text as origin, campaign_id, name, status, offer, companies, sends, replies, positive_replies, meetings
from campaign_history
union all
select 'engine', c.campaign_id, c.name, c.status, c.config->'offer'->>'type',
       (select count(*) from campaign_companies cc where cc.campaign_id = c.campaign_id)::int,
       count(distinct o.contact_id) filter (where o.sent_at is not null)::int,
       count(distinct o.contact_id) filter (where o.reply_type in ('positive','neutral','negative'))::int,
       count(distinct o.contact_id) filter (where o.reply_type = 'positive')::int,
       count(distinct o.contact_id) filter (where o.meeting_booked)::int
from campaigns c
left join outcomes o on o.campaign_id = c.campaign_id
group by c.campaign_id, c.name, c.status, c.config;

-- Data provider bake-off: reliability and cost per provider and source
create view v_provider_performance as
select provider,
       source,
       count(*)                                    as calls,
       round(avg(case when ok then 1 else 0 end)::numeric, 3) as success_rate,
       round(avg(cost_usd)::numeric, 4)            as avg_cost_usd,
       round(sum(cost_usd)::numeric, 2)            as total_cost_usd
from snapshots
group by provider, source;

-- ---------------------------------------------------------------------------
-- Security: RLS on, no public policies. The engine uses the service role key.
-- ---------------------------------------------------------------------------
alter table pain_library             enable row level security;
alter table pain_signals             enable row level security;
alter table proof_bank               enable row level security;
alter table exclusions               enable row level security;
alter table campaigns                enable row level security;
alter table campaign_proof_approvals enable row level security;
alter table companies                enable row level security;
alter table campaign_companies       enable row level security;
alter table snapshots                enable row level security;
alter table evidence                 enable row level security;
alter table diagnoses                enable row level security;
alter table contacts                 enable row level security;
alter table drafts                   enable row level security;
alter table outcomes                 enable row level security;
alter table campaign_history         enable row level security;
alter table learnings                enable row level security;
alter table historical_touches       enable row level security;

-- Views run with the caller's permissions so RLS still applies through them
alter view v_recent_touches   set (security_invoker = true);
alter view v_pain_performance set (security_invoker = true);
alter view v_signal_hit_rate  set (security_invoker = true);
alter view v_campaign_board   set (security_invoker = true);
alter view v_campaign_scoreboard   set (security_invoker = true);
alter view v_provider_performance  set (security_invoker = true);
