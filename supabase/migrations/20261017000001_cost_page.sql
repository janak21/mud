-- Cost page: the client's fixed tools, and the provider-call ledger grouped for the client-level
-- Cost page. New objects only, plus one column at the end of v_campaign_cost. Read by every member; written by the seed.
create table fixed_costs (
  tool        text primary key,
  monthly_usd numeric(10,2) not null check (monthly_usd >= 0),
  since       date not null,
  until       date,
  note        text,
  check (until is null or until >= since)
);
alter table fixed_costs enable row level security;
create policy app_read on fixed_costs for select to authenticated using ((select public.app_role()) is not null);
revoke all on fixed_costs from anon;
grant select on fixed_costs to authenticated;
grant all on fixed_costs to service_role;

-- One row per campaign, week (Monday, UTC), stage, provider and endpoint. failed_cost_usd: spend on calls that failed.
create view v_cost_lines as
select campaign_id,
       date_trunc('week', called_at at time zone 'utc')::date              as week,
       coalesce(stage, 'other')                                           as stage,
       provider,
       endpoint,
       count(*)::int                                                      as calls,
       count(*) filter (where ok)::int                                    as ok_calls,
       round(sum(cost_usd)::numeric, 6)                                   as cost_usd,
       round(coalesce(sum(cost_usd) filter (where not ok), 0)::numeric, 6) as failed_cost_usd,
       min(called_at)                                                     as first_call_at,
       max(called_at)                                                     as last_call_at
from provider_calls
group by 1, 2, 3, 4, 5;
alter view v_cost_lines set (security_invoker = true);
revoke all on v_cost_lines from anon;
grant select on v_cost_lines to authenticated, service_role;

-- Same view as before, with the campaign's company count added at the end (existing readers name their columns).
create or replace view v_campaign_cost as
select c.campaign_id,
       coalesce(p.total, 0)::numeric(10,2)                              as total_cost_usd,
       coalesce(k.verified, 0)::int                                     as verified_contacts,
       round((coalesce(p.total, 0) / nullif(k.verified, 0))::numeric, 4) as cost_per_contact_usd,
       coalesce(n.companies, 0)::int                                    as companies
from campaigns c
left join (select campaign_id, sum(cost_usd) total from provider_calls group by campaign_id) p using (campaign_id)
left join (select campaign_id, count(*) verified from contacts
           where email_status = 'valid' and removed_at is null group by campaign_id) k using (campaign_id)
left join (select campaign_id, count(*) companies from campaign_companies group by campaign_id) n using (campaign_id);
alter view v_campaign_cost set (security_invoker = true);
