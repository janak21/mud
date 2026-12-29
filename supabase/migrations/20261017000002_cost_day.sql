-- Cost page filters: v_cost_lines gets the UTC day of each call, so a date range and a daily chart are exact.
-- Same columns as before in the same order, day added at the end; the grain is now one row per day (was per week).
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
       (called_at at time zone 'utc')::date                               as day
from provider_calls
group by 1, 2, 3, 4, 5, 12;
alter view v_cost_lines set (security_invoker = true);
revoke all on v_cost_lines from anon;
grant select on v_cost_lines to authenticated, service_role;
