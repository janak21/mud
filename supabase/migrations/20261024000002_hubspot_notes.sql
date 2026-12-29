-- Mud notes in HubSpot (2026-10-14): one note per company on its HubSpot timeline with the diagnosis and every validated
-- signal. hubspot_links remembers each note (mud_key = company_id) like it remembers companies and people, so a push
-- updates the same note and skips it when nothing changed. Needs 20261021000001_hubspot.sql first.

alter table hubspot_links drop constraint if exists hubspot_links_kind_check;
alter table hubspot_links add constraint hubspot_links_kind_check check (kind in ('company', 'contact', 'note'));
