#!/bin/sh
# Hourly database dump. Old dumps are kept; they are a few kilobytes each.
trap 'exit 0' TERM INT
while true; do
  file="/backups/kpfc-$(date -u +%Y%m%d-%H%M%S).dump"
  # Dump to a side file first, so a half-written dump never looks like a good one.
  if pg_dump -Fc -f /backups/in-progress && mv /backups/in-progress "$file"; then
    echo "saved $file"
  else
    echo "BACKUP FAILED" >&2
  fi
  sleep 3600 &
  wait $!
done
