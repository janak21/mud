-- Push to sequencer (2026-10-12).
-- A batch now goes to one sequencer, and a contact goes to each sequencer once per campaign: pushed to Instantly, they can
-- still go to OutFlo. A row the sequencer rejected keeps its error and does not count, so it can be pushed again.
-- Needs 20261019000001_remove_approval.sql first.

alter table export_batches
  add column if not exists destination text not null default 'instantly' check (destination in ('instantly', 'outflo')),
  add column if not exists target_id text,   -- the sequencer's campaign id
  add column if not exists target_name text,
  add column if not exists status text not null default 'done' check (status in ('pushing', 'done', 'partial', 'failed'));
alter table export_rows
  add column if not exists remote_id text,   -- the sequencer's lead id
  add column if not exists push_error text;

drop function if exists public.export_batch(text, text, jsonb, jsonb);

-- One batch: every planned contact, or none. A contact counts only while it is not removed, has not gone to this sequencer
-- in this campaign before (rows that failed don't count), and every email draft still has exactly the text in the row.
create or replace function public.export_batch(p_campaign text, p_by text, p_left_out jsonb, p_rows jsonb, p_destination text, p_status text)
returns uuid language plpgsql set search_path = public as $$
declare
  b uuid;
  want int := jsonb_array_length(p_rows);
  got int;
begin
  -- two people pushing the same campaign to the same sequencer take turns, so nobody goes out twice
  perform pg_advisory_xact_lock(hashtext('export_batch:' || p_campaign || ':' || p_destination));
  insert into export_batches (campaign_id, created_by, row_count, left_out, destination, status)
    values (p_campaign, p_by, want, p_left_out, p_destination, p_status)
    returning batch_id into b;
  with r as (select (x->>'contactId')::uuid as cid, x as row from jsonb_array_elements(p_rows) x)
  select count(*) into got
  from r join contacts k on k.contact_id = r.cid
  where k.campaign_id = p_campaign and k.removed_at is null
    and not exists (
      select 1 from export_rows x join export_batches eb on eb.batch_id = x.batch_id
      where x.contact_id = k.contact_id and eb.campaign_id = p_campaign and eb.destination = p_destination
        and eb.batch_id <> b and x.push_error is null)
    and not exists (
      select 1 from drafts d
      where d.contact_id = k.contact_id and d.channel = 'email'
        and (d.body is distinct from r.row->>('body' || d.step) or d.subject is distinct from r.row->>('subject' || d.step)));
  if got <> want then
    raise exception 'export_conflict: % of % contacts changed while exporting', want - got, want;
  end if;
  update contacts set locked_batch_id = b  -- history: the last batch a contact went out in
    where contact_id in (select (x->>'contactId')::uuid from jsonb_array_elements(p_rows) x);
  insert into export_rows (batch_id, contact_id, draft_ids, row)
    select b, (x->>'contactId')::uuid, array(select jsonb_array_elements_text(x->'draftIds'))::uuid[], x
    from jsonb_array_elements(p_rows) x;
  return b;
end $$;
revoke execute on function public.export_batch(text, text, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.export_batch(text, text, jsonb, jsonb, text, text) to service_role;

-- After the sequencer answers: its campaign, and each contact's lead id or error, in one statement.
-- p_results: [{"contactId": uuid, "remoteId": text|null, "error": text|null}]
create or replace function public.finish_push(p_batch uuid, p_target_id text, p_target_name text, p_results jsonb)
returns void language plpgsql set search_path = public as $$
begin
  update export_rows x set remote_id = r->>'remoteId', push_error = r->>'error'
    from jsonb_array_elements(p_results) r
    where x.batch_id = p_batch and x.contact_id = (r->>'contactId')::uuid;
  update export_batches set target_id = p_target_id, target_name = p_target_name,
    status = case
      when not exists (select 1 from export_rows where batch_id = p_batch and push_error is not null) then 'done'
      when exists (select 1 from export_rows where batch_id = p_batch and push_error is null) then 'partial'
      else 'failed' end
    where batch_id = p_batch;
end $$;
revoke execute on function public.finish_push(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.finish_push(uuid, text, text, jsonb) to service_role;
