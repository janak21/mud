-- Past outreach for Analytics: one row per list, channel and month of last contact, with counts only. Rows with no send
-- date keep a null month, so the page can say how many it leaves out. historical_touches has no read policy for the app,
-- so this runs as the caller and only the service role can read it; the page checks the person first.
create view v_outreach with (security_invoker = true) as
select to_char(last_sent_at at time zone 'UTC', 'YYYY-MM') as month,
       campaign_name,
       case source when 'outflo_api' then 'LinkedIn' else 'Email' end as channel,
       count(*)::int as people,
       count(*) filter (where replied)::int as replied,
       count(*) filter (where interested)::int as interested
from historical_touches
group by 1, 2, 3;

grant select on v_outreach to service_role;
