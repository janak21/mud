#!/bin/sh
# Makes /tmp/pgdata: schema, example client and sample campaign. Runs inside the image build (demo/Dockerfile).
set -e
cd /mud
initdb -D /tmp/pgdata -U postgres --auth=trust --no-sync > /dev/null
cat >> /tmp/pgdata/postgresql.conf <<E
listen_addresses = ''
unix_socket_directories = '/tmp'
shared_buffers = 16MB
max_connections = 20
fsync = off
E
node /demo/start.mjs --build &
server=$!
until [ -f /tmp/demo-ready ]; do sleep 0.2; done
sql() { psql -h /tmp -U postgres -v ON_ERROR_STOP=1 -q "$@" > /dev/null; }
for f in supabase/migrations/*.sql; do sql -1 -f "$f"; done
mkdir -p clients
cp -r examples/clients/rotabell clients/rotabell
cat /tmp/demo-ready > clients/rotabell/.env
python3 scripts/seed_from_config.py --client rotabell
sql -f clients/rotabell/seed.sql
psql -h /tmp -U postgres -q -c "notify pgrst, 'reload schema'"
sleep 1
python3 scripts/demo.py --load > /dev/null
python3 scripts/demo.py > /tmp/demo-run.txt
sql -f /demo/readonly.sql
kill "$server"
wait "$server"
