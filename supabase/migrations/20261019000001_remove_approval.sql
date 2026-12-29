-- Approval and the export lock are gone (2026-10-12): Claude does the work, the app is for looking and checking.
-- drafts.approved, approved_by, approved_at and contacts.locked_batch_id stay as history; nothing reads or writes them.
-- locked_batch_id still records which export a contact went out in, so export_batch skips it next time.

drop trigger if exists drafts_locked_guard on drafts;
drop function if exists public.drafts_locked_guard();
drop function if exists public.approve_drafts(text, jsonb);
drop function if exists public.unlock_contact(uuid);

-- One export: every planned contact, or none. A contact counts only while it was not exported before, is not removed,
-- and every email draft still has exactly the text that goes into the file. No approval needed.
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
  marked as (
    update contacts k set locked_batch_id = b
    from r
    where k.contact_id = r.cid and k.campaign_id = p_campaign and k.locked_batch_id is null and k.removed_at is null
      and not exists (
        select 1 from drafts d
        where d.contact_id = k.contact_id and d.channel = 'email'
          and (d.body is distinct from r.row->>('body' || d.step) or d.subject is distinct from r.row->>('subject' || d.step)))
    returning k.contact_id)
  select count(*) into got from marked;
  if got <> want then
    raise exception 'export_conflict: % of % contacts changed while exporting', want - got, want;
  end if;
  insert into export_rows (batch_id, contact_id, draft_ids, row)
    select b, (x->>'contactId')::uuid, array(select jsonb_array_elements_text(x->'draftIds'))::uuid[], x
    from jsonb_array_elements(p_rows) x;
  return b;
end $$;
revoke execute on function public.export_batch(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.export_batch(text, text, jsonb, jsonb) to service_role;
