-- The export's cooldown check matches LinkedIn history by person. Before, the app read every history row with a LinkedIn URL
-- (10k+, in pages) and matched them itself; now the database returns only the rows for the people being exported.
-- linkedin_key is the same rule as linkedinKey in app/lib/export.ts ("https://ke.linkedin.com/in/Ana/?x" -> "linkedin.com/in/ana");
-- the app still checks every returned row with its own rule. A parity test compares the two on every stored URL.

create or replace function public.linkedin_key(url text) returns text
language sql immutable as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(lower(regexp_replace(url, '^\s+|\s+$', '', 'g')), '^https?://', ''),
          '^([a-z0-9-]+\.)*linkedin\.com/', 'linkedin.com/'),
        '[?#].*$', ''),
      '/+$', ''),
    '')
$$;

-- shortcut: computes the key per row (a scan of historical_touches, a few ms at 10k rows); add an expression index on
-- linkedin_key(linkedin_url) if the table grows past ~100k rows
create or replace function public.linkedin_touches(p_keys text[])
returns table (email text, linkedin_url text, campaign_name text, last_sent_at timestamptz, first_sent_at timestamptz, imported_at timestamptz)
language sql stable as $$
  select t.email::text, t.linkedin_url, t.campaign_name, t.last_sent_at, t.first_sent_at, t.imported_at
  from historical_touches t
  where t.linkedin_url is not null and public.linkedin_key(t.linkedin_url) = any(p_keys)
$$;

-- only the server (secret key) reads touch history, as before
revoke execute on function public.linkedin_touches(text[]) from public, anon, authenticated;
grant execute on function public.linkedin_touches(text[]) to service_role;
