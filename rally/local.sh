#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
db="$PWD/runtime"
mkdir -p "$db"
if [ ! -e "$db/pg/PG_VERSION" ]; then
    initdb -D "$db/pg" --encoding=UTF8 --locale=C --auth-local=peer --auth-host=reject
    cat >> "$db/pg/postgresql.conf" <<EOF
listen_addresses = ''
unix_socket_directories = '$db'
unix_socket_permissions = 0700
max_connections = 18
shared_buffers = '64MB'
EOF
fi
if ! pg_ctl -D "$db/pg" status >/dev/null; then
  pg_ctl -D "$db/pg" -l "$db/postgres.log" start
fi
for name in rally_local rally_test; do
  if ! psql -h "$db" -d postgres -Atc "select 1 from pg_database where datname='$name'" | grep -qx 1; then
    createdb -h "$db" "$name"
  fi
  psql -h "$db" -d "$name" -v ON_ERROR_STOP=1 -f 001.sql
done
# Local-only permission to read the player's clean staging tree.
export RALLY_PERSONAL_PC=1
exec node server.ts
