-- One person can appear under two emails in a campaign with the same LinkedIn URL.
-- LinkedIn uniqueness only matters for rows that have no email.
alter table historical_touches drop constraint historical_touches_campaign_name_linkedin_url_key;
create unique index historical_touches_campaign_linkedin_no_email
  on historical_touches (campaign_name, linkedin_url) where email is null;
