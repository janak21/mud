-- Soft removal: a Contact the team removed stays stored, so a later contacts run cannot add the person back.
alter table contacts
  add column removed_at     timestamptz,
  add column removed_by     text,
  add column removed_reason text;
