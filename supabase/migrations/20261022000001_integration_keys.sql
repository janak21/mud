-- Sequencer keys in the app (2026-10-13): an Owner saves the Instantly and OutFlo API keys on the Integrations page instead
-- of in Railway's variables. They are kept like the HubSpot connection: sealed by the app (AES-GCM, HUBSPOT_TOKEN_KEY)
-- before they are stored, in a table no signed-in person can read. Needs 20261021000001_hubspot.sql first.

alter table integrations drop constraint if exists integrations_provider_check;
alter table integrations add constraint integrations_provider_check check (provider in ('hubspot', 'instantly', 'outflo'));
alter table integrations add column if not exists hint text; -- the key's last 4 characters, so an Owner can tell keys apart
comment on column integrations.refresh_token is 'Sealed secret (iv.tag.ciphertext): HubSpot''s refresh token, or the Instantly or OutFlo API key';
