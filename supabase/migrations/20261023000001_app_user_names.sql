-- A person's name, shown in the account menu and on the Team page. The app asks for it when an Owner adds someone;
-- people added before have none until an Owner sets it, so the column stays nullable and the app shows the email instead.
alter table app_users add column name text check (name is null or char_length(btrim(name)) between 1 and 100);
