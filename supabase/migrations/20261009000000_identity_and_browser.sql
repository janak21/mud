-- Intake identity check stores company news; stage 1 can render pages in a local headless browser.
alter table snapshots drop constraint snapshots_source_check;
alter table snapshots add constraint snapshots_source_check check (source in
  ('pricing_page','docs','changelog','job_posts','github_stack','reviews_community','page_history','funding','headcount','news'));

alter table snapshots drop constraint snapshots_provider_check;
alter table snapshots add constraint snapshots_provider_check check (provider in ('web_fetch','monid','treg','wayback','browser'));
