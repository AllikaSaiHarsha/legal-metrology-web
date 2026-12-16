#!/bin/sh
# Runs only on a fresh PostgreSQL data volume. The app never uses the superuser.
(
  set -eu
  psql -v ON_ERROR_STOP=1 -U postgres -d rounds <<'SQL'
\getenv app_password APP_DB_PASSWORD
CREATE ROLE rounds LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER DATABASE rounds OWNER TO rounds;
REVOKE ALL ON DATABASE rounds FROM PUBLIC;
GRANT CONNECT ON DATABASE rounds TO rounds;
ALTER SCHEMA public OWNER TO rounds;
SQL
)
