#!/bin/sh
# Restores the newest backup into a temporary database and compares row counts
# with the live database, then deletes the temporary database. Run from the project folder:
#   docker compose --profile prod run --rm --entrypoint sh backup /restore-test.sh
set -eu
latest=$(ls -1t /backups/webcite-*.dump 2>/dev/null | head -1)
[ -n "$latest" ] || { echo "No backups found"; exit 1; }
psql -h db -U webcite -d postgres -qc "DROP DATABASE IF EXISTS webcite_restore_test WITH (FORCE)"
psql -h db -U webcite -d postgres -qc "CREATE DATABASE webcite_restore_test TEMPLATE template0"
pg_restore -h db -U webcite -d webcite_restore_test --no-owner "$latest"
for table in threads posts post_versions passages search_entries corrections; do
  live=$(psql -h db -U webcite -d webcite -Atc "select count(*) from $table")
  restored=$(psql -h db -U webcite -d webcite_restore_test -Atc "select count(*) from $table")
  echo "$table: live $live, restored $restored"
done
psql -h db -U webcite -d webcite_restore_test -Atc "select 'search works: ' || count(*) from search_entries where text &&& 'act'"
psql -h db -U webcite -d postgres -qc "DROP DATABASE webcite_restore_test WITH (FORCE)"
echo "Restore test finished using $(basename "$latest")"
