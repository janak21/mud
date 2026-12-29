-- Which client this database belongs to: the stamp scripts/seed_from_config.py writes on pain_library ("product: <name>").
-- The engine, scripts/db.py and the app read it before any work, so a key file pointing at another client's database stops
-- them. Server role only, like the other server functions.
create or replace function public.client_product() returns text
  language sql stable security definer set search_path = ''
as $$ select obj_description('public.pain_library'::regclass, 'pg_class') $$;
revoke all on function public.client_product() from public, anon, authenticated;
grant execute on function public.client_product() to service_role;
