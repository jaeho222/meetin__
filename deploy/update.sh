#!/usr/bin/env bash
# 새 버전을 받아 실행한다. 사용: ./deploy/update.sh   (이전 버전으로: TAG=커밋번호 ./deploy/update.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(sudo --preserve-env=TAG docker compose -f compose.prod.yaml)

# 바꾸기 전에 DB를 백업하고 최근 7개만 남긴다
if [ -n "$("${compose[@]}" ps --quiet --status running db)" ]; then
  mkdir -p backups
  chmod 700 backups
  file="backups/$(date +%Y%m%d-%H%M%S).sql.gz"
  "${compose[@]}" exec -T db pg_dump -U app app | gzip > "$file"
  echo "백업: $file"
  find backups -name '*.sql.gz' | sort -r | tail -n +8 | while read -r old; do rm -- "$old"; done
fi

git pull --ff-only
"${compose[@]}" pull
"${compose[@]}" up --detach --no-build --wait --wait-timeout 180 --remove-orphans
sudo docker image prune --force >/dev/null
"${compose[@]}" ps
