-- Every paid data-provider call, from every stage, in one table. The cost panel and the provider bake-off read it.
create table provider_calls (
  call_id          uuid primary key default gen_random_uuid(),
  campaign_id      text references campaigns(campaign_id) on delete set null,
  company_id       uuid references companies(company_id) on delete set null,
  stage            text,
  provider         text not null,
  endpoint         text not null,
  served_by        text,
  provider_run_id  text,
  http_status      int,
  cost_usd         numeric(10,6) not null default 0,
  ok               boolean not null,
  error            text,
  called_at        timestamptz not null default now()
);
create index on provider_calls (campaign_id, stage);
alter table provider_calls enable row level security;

-- Backfill: provider snapshots logged before the ledger existed (stage from the source; campaign from the company's campaign)
insert into provider_calls (campaign_id, company_id, stage, provider, endpoint, provider_run_id, cost_usd, ok, error, called_at)
select (select cc.campaign_id from campaign_companies cc where cc.company_id = s.company_id order by cc.created_at limit 1),
       s.company_id, case when s.source = 'news' then 'intake' else 'scrape' end, s.provider,
       coalesce(s.provider_endpoint, s.provider), s.provider_run_id, coalesce(s.cost_usd, 0), s.ok, s.error, s.fetched_at
from snapshots s
where s.provider in ('treg', 'monid');

drop view v_provider_performance;
create view v_provider_performance as
select provider, endpoint, stage,
       count(*)                                               as calls,
       round(avg(case when ok then 1 else 0 end)::numeric, 3) as success_rate,
       round(avg(cost_usd)::numeric, 4)                       as avg_cost_usd,
       round(sum(cost_usd)::numeric, 2)                       as total_cost_usd
from provider_calls
group by provider, endpoint, stage;
alter view v_provider_performance set (security_invoker = true);

create view v_campaign_cost as
select c.campaign_id,
       coalesce(p.total, 0)::numeric(10,2)                              as total_cost_usd,
       coalesce(k.verified, 0)::int                                     as verified_contacts,
       round((coalesce(p.total, 0) / nullif(k.verified, 0))::numeric, 4) as cost_per_contact_usd
from campaigns c
left join (select campaign_id, sum(cost_usd) total from provider_calls group by campaign_id) p using (campaign_id)
left join (select campaign_id, count(*) verified from contacts
           where email_status = 'valid' and removed_at is null group by campaign_id) k using (campaign_id);
alter view v_campaign_cost set (security_invoker = true);
