-- Tightens 20261015000002. New Supabase projects no longer expose new tables or functions to the API roles
-- by default, so each right the app needs is granted here, and nothing more:
-- - service_role (the server's secret key): every table and sequence, and the server-only functions. It needs these
--   explicit grants on new projects; older projects (this one) had them by default.
-- - authenticated (a signed-in person): read only. Every write goes through the server with the secret key, and the
--   read policies decide which rows come back.
-- - anon (not signed in): nothing.
-- No default privileges: a new table gets its grants in its own migration (check_rls.py fails when one is missing).
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function public.export_batch(text, text, jsonb, jsonb), public.approve_drafts(text, jsonb),
  public.unlock_contact(uuid) to service_role;
