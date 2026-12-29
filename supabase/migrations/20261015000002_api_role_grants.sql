-- Table and sequence rights for the API roles. Supabase Cloud grants these by default; newer local and self-hosted images
-- do not, and the app then gets "permission denied" (found by setup_client.py --local). Row-level security is on for every
-- table and every view is security_invoker, so these rights let the read rules decide each row, as on the cloud.
-- Functions are left alone on purpose: export_batch, approve_drafts, unlock_contact and linkedin_touches stay server-only
-- (check_rls.py proves it).
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
