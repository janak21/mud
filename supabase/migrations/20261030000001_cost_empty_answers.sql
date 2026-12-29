-- Cost page: what a call that bought nothing really was. Providers charge for an empty answer, which is an answer and not a
-- failure ("no rows (http 200)", written by the engine), and a stopped run pays for what had already run (the app writes
-- not ok with no error only for a cancelled item, lib/run-store.ts). Anything else not ok is an error.
-- Same columns as before in the same order, the four new ones at the end; failed_cost_usd stays all spend on not-ok calls.
create or replace view v_cost_lines as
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
       max(called_at)                                                     as last_call_at,
       (called_at at time zone 'utc')::date                               as day,
       count(*) filter (where not ok and error like 'no rows (http 200)%')::int as empty_calls,
       round(coalesce(sum(cost_usd) filter (where not ok and error like 'no rows (http 200)%'), 0)::numeric, 6) as empty_cost_usd,
       count(*) filter (where not ok and error is null)::int              as stopped_calls,
       round(coalesce(sum(cost_usd) filter (where not ok and error is null), 0)::numeric, 6) as stopped_cost_usd
from provider_calls
group by 1, 2, 3, 4, 5, 12;
alter view v_cost_lines set (security_invoker = true);
revoke all on v_cost_lines from anon;
grant select on v_cost_lines to authenticated, service_role;
