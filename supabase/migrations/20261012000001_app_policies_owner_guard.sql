-- (1) The read policies called app_role() once per row; inside a select Postgres calls it once per query.
-- (2) An install always keeps one active Owner, also when two Owners turn each other off at the same moment.
do $$
declare t text;
begin
  foreach t in array array['campaigns', 'campaign_companies', 'companies', 'diagnoses', 'evidence', 'drafts', 'draft_revisions',
                           'contacts', 'flags', 'pain_library', 'pain_signals', 'proof_bank', 'provider_calls', 'campaign_proof_approvals'] loop
    execute format('drop policy app_read on %I', t);
    execute format('create policy app_read on %I for select to authenticated using ((select public.app_role()) is not null)', t);
  end loop;
end $$;

drop policy app_users_read on app_users;
create policy app_users_read on app_users for select to authenticated
  using (user_id = (select auth.uid()) or (select public.app_role()) = 'owner');

create function public.keep_one_owner() returns trigger
language plpgsql as $$
begin
  if old.role = 'owner' and old.disabled_at is null
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.disabled_at is not null) then
    -- lock every active Owner row, so two such changes run one after the other
    perform 1 from app_users where role = 'owner' and disabled_at is null for update;
    if not exists (select 1 from app_users where role = 'owner' and disabled_at is null and email <> old.email) then
      raise exception 'The last active Owner cannot be removed.';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger keep_one_owner before update or delete on app_users
  for each row execute function public.keep_one_owner();
