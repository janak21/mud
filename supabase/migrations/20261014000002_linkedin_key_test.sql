-- For the parity test (app/lib/linkedin-key.live.test.ts): linkedin_key on a list of URLs, in the same order. Server only.
create or replace function public.linkedin_keys_for_test(p_urls text[]) returns text[]
language sql immutable as $$
  select coalesce(array_agg(public.linkedin_key(u) order by i), '{}') from unnest(p_urls) with ordinality as x(u, i)
$$;
revoke execute on function public.linkedin_keys_for_test(text[]) from public, anon, authenticated;
grant execute on function public.linkedin_keys_for_test(text[]) to service_role;
