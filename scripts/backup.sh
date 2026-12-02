#!/bin/sh
# Daily backups of the database and attachments. Backups older than
# BACKUP_KEEP_DAYS are deleted, so removed content does not outlive its deletion date by long.
set -eu
umask 077
while true; do
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  pg_dump -h db -U webcite -d webcite -Fc -f "/backups/webcite-$stamp.dump.partial"
  mv "/backups/webcite-$stamp.dump.partial" "/backups/webcite-$stamp.dump"
  if [ -n "$(ls -A /data/attachments 2>/dev/null)" ]; then
    tar -czf "/backups/attachments-$stamp.tar.gz.partial" -C /data attachments
    mv "/backups/attachments-$stamp.tar.gz.partial" "/backups/attachments-$stamp.tar.gz"
  fi
  find /backups -type f \( -name 'webcite-*.dump' -o -name 'attachments-*.tar.gz' \) -mtime "+$BACKUP_KEEP_DAYS" -delete
  echo "{\"event\":\"backup_finished\",\"time\":\"$stamp\"}"
  # BACKUP_ONCE=1 makes one backup and stops, for testing.
  [ "${BACKUP_ONCE:-}" = "1" ] && exit 0
  sleep 86400
done
