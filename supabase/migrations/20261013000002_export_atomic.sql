-- Export, approval and unlock each run as one transaction, and the database itself refuses any
-- change to an exported (locked) contact's emails, whoever writes (the app or the engine).

-- One export: lock every planned contact, or none. A contact counts only while it is still unlocked, not removed, and
-- every email draft is approved with exactly the text that goes into the file. Two exports at once: the second one waits
-- on the row locks, then finds the contacts locked and rolls back.
create or replace function public.export_batch(p_campaign text, p_by text, p_left_out jsonb, p_rows jsonb)
returns uuid language plpgsql set search_path = public as $$
declare
  b uuid;
  want int := jsonb_array_length(p_rows);
  got int;
begin
  insert into export_batches (campaign_id, created_by, row_count, left_out) values (p_campaign, p_by, want, p_left_out)
    returning batch_id into b;
  with r as (select (x->>'contactId')::uuid as cid, x as row from jsonb_array_elements(p_rows) x),
  locked as (
    update contacts k set locked_batch_id = b
    from r
    where k.contact_id = r.cid and k.campaign_id = p_campaign and k.locked_batch_id is null and k.removed_at is null
      and not exists (
        select 1 from drafts d
        where d.contact_id = k.contact_id and d.channel = 'email'
          and (not d.approved or d.body is distinct from r.row->>('body' || d.step) or d.subject is distinct from r.row->>('subject' || d.step)))
    returning k.contact_id)
  select count(*) into got from locked;
  if got <> want then
    raise exception 'export_conflict: % of % contacts changed while exporting', want - got, want;
  end if;
  insert into export_rows (batch_id, contact_id, draft_ids, row)
    select b, (x->>'contactId')::uuid, array(select jsonb_array_elements_text(x->'draftIds'))::uuid[], x
    from jsonb_array_elements(p_rows) x;
  return b;
end $$;

-- Approve only drafts whose text is still what the Owner checked; all or nothing.
create or replace function public.approve_drafts(p_by text, p_items jsonb)
returns int language plpgsql set search_path = public as $$
declare
  want int := jsonb_array_length(p_items);
  got int;
begin
  with i as (select (x->>'draftId')::uuid as id, x->>'subject' as subject, x->>'body' as body from jsonb_array_elements(p_items) x),
  done as (
    update drafts d set approved = true, approved_by = p_by, approved_at = now()
    from i where d.draft_id = i.id and d.body = i.body and d.subject is not distinct from i.subject
    returning d.draft_id)
  select count(*) into got from done;
  if got <> want then
    raise exception 'approve_conflict: % of % emails changed before the approval', want - got, want;
  end if;
  return got;
end $$;

-- Unlock clears the lock and the approval together, so an unlocked contact always needs a new approval.
create or replace function public.unlock_contact(p_contact uuid)
returns void language plpgsql set search_path = public as $$
begin
  update contacts set locked_batch_id = null where contact_id = p_contact;
  update drafts set approved = false, approved_by = null, approved_at = null where contact_id = p_contact;
end $$;

-- The guard: while a contact is locked, its drafts' text, proof and approval cannot change and they cannot be deleted.
-- QA results and engine suggestions may still be written.
create or replace function public.drafts_locked_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.contact_id is not null and exists (select 1 from contacts where contact_id = old.contact_id and locked_batch_id is not null) then
    if tg_op = 'DELETE' then
      raise exception 'locked: contact % was exported; unlock it first', old.contact_id;
    end if;
    if new.body is distinct from old.body or new.subject is distinct from old.subject or new.proof_id is distinct from old.proof_id
       or new.approved is distinct from old.approved or new.channel is distinct from old.channel or new.step is distinct from old.step then
      raise exception 'locked: contact % was exported; unlock it first', old.contact_id;
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger drafts_locked_guard before update or delete on drafts for each row execute function public.drafts_locked_guard();

-- Only the server (secret key) calls these.
revoke execute on function public.export_batch(text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.approve_drafts(text, jsonb) from public, anon, authenticated;
revoke execute on function public.unlock_contact(uuid) from public, anon, authenticated;
