#!/usr/bin/env bash
# Back up the Inkset production database to /home/ubuntu/backups/inkset.
# Runs daily via crontab; keeps 14 days of archives.
#
# The database lives in the wechat-theme-db container, so pg_dump runs inside
# it and its stdout is redirected out here. Custom format (-Fc) so a single
# table can be restored with pg_restore when a full restore is too much.
set -uo pipefail

CONTAINER="wechat-theme-db"
DB_USER="postgres"
DB_NAME="wechat_themes"
DEST="/home/ubuntu/backups/inkset"
LOGF="$DEST/backup.log"
mkdir -p "$DEST"
chmod 700 "$DEST"

ts=$(date +%Y%m%d-%H%M%S)
out="$DEST/inkset-$ts.pgcustom"

if ! docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
  echo "[$(date -Is)] FAILED: container $CONTAINER is not running" >>"$LOGF"
  exit 1
fi

# --no-owner / --no-privileges because the restore target may use a different
# role name; the schema and data are what matters.
if ! nice -n 19 docker exec "$CONTAINER" \
    pg_dump -U "$DB_USER" -d "$DB_NAME" --format=custom --no-owner --no-privileges \
    >"$out" 2>>"$LOGF"; then
  echo "[$(date -Is)] FAILED: pg_dump exited non-zero" >>"$LOGF"
  rm -f "$out"
  exit 1
fi

# A dump that cannot be listed is not a backup. This also catches the case
# where the container is up but the database is gone.
if ! docker exec -i "$CONTAINER" pg_restore -l <"$out" >/dev/null 2>>"$LOGF"; then
  echo "[$(date -Is)] FAILED: dump is not readable by pg_restore" >>"$LOGF"
  rm -f "$out"
  exit 1
fi

if [ ! -s "$out" ]; then
  echo "[$(date -Is)] FAILED: dump is empty" >>"$LOGF"
  rm -f "$out"
  exit 1
fi

chmod 600 "$out"
find "$DEST" -maxdepth 1 -name 'inkset-*.pgcustom' -mtime +14 -delete
echo "[$(date -Is)] OK $(du -h "$out" | cut -f1) $out" >>"$LOGF"
