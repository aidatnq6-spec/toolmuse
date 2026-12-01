#!/usr/bin/env bash
# Daily Postgres backup kept for 14 days. Cron (03:30 every day):
#   30 3 * * * /opt/muse/scripts/backup-db.sh >> /opt/muse/backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p backups
file="backups/muse-$(date +%F).sql.gz"
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U muse --no-owner muse | gzip > "$file.tmp"
mv "$file.tmp" "$file"
find backups -name 'muse-*.sql.gz' -mtime +14 -delete
echo "$(date -Is) backup ok: $file ($(du -h "$file" | cut -f1))"
