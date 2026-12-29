-- Moves every stored time by the same amount, so the newest provider call happened now.
do $$
declare
  late interval := now() - (select max(called_at) from provider_calls);
  c record;
  cols text;
begin
  for c in select t.table_name from information_schema.tables t where t.table_schema = 'public' and t.table_type = 'BASE TABLE' loop
    select string_agg(format('%1$I = %1$I + $1', column_name), ', ') into cols from information_schema.columns
      where table_schema = 'public' and table_name = c.table_name and data_type = 'timestamp with time zone' and is_generated = 'NEVER';
    if cols is not null then execute format('update %I set %s', c.table_name, cols) using late; end if;
  end loop;
end $$;
