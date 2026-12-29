-- People who can sign in to the GTM app, and the read rules for them.
-- Sign-in is email + password; Supabase Auth holds the password, this table holds the role.
create table app_users (
  email                citext primary key,
  user_id              uuid unique references auth.users(id) on delete cascade,
  role                 text not null check (role in ('owner', 'editor')),
  must_change_password boolean not null default true,
  disabled_at          timestamptz,
  created_by           text,
  created_at           timestamptz not null default now()
);
alter table app_users enable row level security;

-- The signed-in person's role; null when not listed or disabled. security definer: policies call it without
-- reading app_users through app_users' own policy.
create function public.app_role() returns text
language sql stable security definer set search_path = public
as $$ select role from app_users where user_id = auth.uid() and disabled_at is null $$;
revoke all on function public.app_role() from public;
grant execute on function public.app_role() to authenticated;

-- Read-only access for listed people. Writes go through the app's server, which uses the secret key.
do $$
declare t text;
begin
  foreach t in array array['campaigns', 'campaign_companies', 'companies', 'diagnoses', 'evidence', 'drafts', 'draft_revisions',
                           'contacts', 'flags', 'pain_library', 'pain_signals', 'proof_bank', 'provider_calls', 'campaign_proof_approvals'] loop
    execute format('create policy app_read on %I for select to authenticated using (public.app_role() is not null)', t);
  end loop;
end $$;

create policy app_users_read on app_users for select to authenticated
  using (user_id = auth.uid() or public.app_role() = 'owner');
