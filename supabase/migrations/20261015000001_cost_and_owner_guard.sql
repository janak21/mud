-- keep_one_owner had no fixed search_path; pin it like every other function here.
alter function public.keep_one_owner() set search_path = public;

-- Spend per campaign, stage and provider for the app's Cost tab (provider_calls is the ledger).
create view v_campaign_cost_by_stage as
select campaign_id, stage, provider,
       count(*)::int                         as calls,
       count(*) filter (where ok)::int       as ok_calls,
       round(sum(cost_usd)::numeric, 6)      as cost_usd,
       min(called_at)                        as first_call_at
from provider_calls
where campaign_id is not null
group by campaign_id, stage, provider;
alter view v_campaign_cost_by_stage set (security_invoker = true);
