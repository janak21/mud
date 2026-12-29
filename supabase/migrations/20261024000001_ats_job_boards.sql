-- Stage 1 reads job posts from the company's own public job board (Greenhouse, Lever, Ashby) before Treg: provider 'ats'.
alter table snapshots drop constraint snapshots_provider_check;
alter table snapshots add constraint snapshots_provider_check check (provider in ('web_fetch','monid','treg','wayback','browser','ats'));
