#!/bin/sh
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE dharti_app LOGIN PASSWORD '${APP_DB_PASSWORD:-dharti_app}';
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE DATABASE dharti_test OWNER "$POSTGRES_USER";
SQL
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname dharti_test -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"
