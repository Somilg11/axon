#!/bin/sh
# Runs once, on an empty data volume, before any migration. The migrations create
# axon_app with a published default password only if the role does not exist yet.
set -eu
psql -v ON_ERROR_STOP=1 -v password="$AXON_APP_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE axon_app LOGIN PASSWORD :'password';
SQL
