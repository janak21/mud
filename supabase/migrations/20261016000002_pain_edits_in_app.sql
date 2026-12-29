-- Owners edit the pain library in the app. The app writes Supabase only; the next Claude Code session pulls the edited
-- pains into config/pain_library.yaml (scripts: app/scripts/pull-pains.ts, run by the SessionStart hook).
-- - product_objects and proof: the two pain fields the YAML had and the database did not, so a pain round-trips whole.
-- - app_edited_at: set by an app save, cleared by the pull. While any pain has it, the seed refuses to run (it would
--   overwrite the app's edit with the older YAML).
-- Safe to run twice (it was first applied by hand, before supabase db push recorded it).
alter table pain_library
  add column if not exists product_objects text[] not null default '{}',
  add column if not exists proof             text[] not null default '{}',
  add column if not exists app_edited_at     timestamptz,
  add column if not exists app_edited_by     text;

-- One pain and its signals in one transaction. The server has already checked the form (lib/pain-edit.ts) and picked
-- the ids; a new pain is an insert, so two people adding a pain at once get an error, not one pain over the other.
-- A signal never moves to another pain, and none is deleted (evidence points at them): a signal goes away by turning off.
create or replace function public.save_pain_from_app(p_by text, p_pain jsonb)
returns int language plpgsql set search_path = public as $$
declare
  pid int := (p_pain->>'pain_id')::int;
  s jsonb;
  txt text[];
begin
  if (p_pain->>'is_new')::boolean then
    insert into pain_library (pain_id, slug, name, definition, severity, angle, mechanism, lead_personas,
                              secondary_personas, product_objects, proof, app_edited_at, app_edited_by)
    values (pid, p_pain->>'slug', p_pain->>'name', p_pain->>'definition', (p_pain->>'severity')::int, p_pain->>'angle',
            p_pain->>'mechanism',
            array(select jsonb_array_elements_text(p_pain->'lead_personas')),
            array(select jsonb_array_elements_text(p_pain->'secondary_personas')),
            array(select jsonb_array_elements_text(p_pain->'product_objects')),
            array(select jsonb_array_elements_text(p_pain->'proof')), now(), p_by);
  else
    update pain_library set name = p_pain->>'name', definition = p_pain->>'definition', severity = (p_pain->>'severity')::int,
      angle = p_pain->>'angle', mechanism = p_pain->>'mechanism',
      lead_personas = array(select jsonb_array_elements_text(p_pain->'lead_personas')),
      secondary_personas = array(select jsonb_array_elements_text(p_pain->'secondary_personas')),
      product_objects = array(select jsonb_array_elements_text(p_pain->'product_objects')),
      proof = array(select jsonb_array_elements_text(p_pain->'proof')),
      app_edited_at = now(), app_edited_by = p_by
    where pain_id = pid;
    if not found then raise exception 'Pain % is not in the library', pid; end if;
  end if;
  for s in select * from jsonb_array_elements(p_pain->'signals') loop
    txt := array(select jsonb_array_elements_text(s->'requires'));
    insert into pain_signals (signal_id, pain_id, signal, source, method, weight, requires, active)
    values (s->>'signal_id', pid, s->>'signal', s->>'source', s->>'method', s->>'weight', txt, (s->>'active')::boolean)
    on conflict (signal_id) do update set signal = excluded.signal, source = excluded.source, method = excluded.method,
      weight = excluded.weight, requires = excluded.requires, active = excluded.active
    where pain_signals.pain_id = excluded.pain_id;
    if not found then raise exception 'Signal % belongs to another pain', s->>'signal_id'; end if;
  end loop;
  return pid;
end $$;

revoke execute on function public.save_pain_from_app(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_pain_from_app(text, jsonb) to service_role;
