-- LinkedIn touches (OutFlo) often have no email. Allow a LinkedIn URL instead.
-- Unique constraints treat nulls as distinct, so email-only and LinkedIn-only rows coexist.
alter table historical_touches alter column email drop not null;
alter table historical_touches add column linkedin_url text;
alter table historical_touches add constraint historical_touches_contact_present
  check (email is not null or linkedin_url is not null);
alter table historical_touches add constraint historical_touches_campaign_name_linkedin_url_key
  unique (campaign_name, linkedin_url);
