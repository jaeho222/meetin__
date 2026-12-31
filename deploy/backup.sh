#!/usr/bin/env bash
# DB를 backups/에 백업하고 최근 7개만 남긴다. 백업하지 못하면 0이 아닌 값으로 끝난다.
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(sudo --preserve-env=TAG docker compose -f compose.prod.yaml)
trap 'echo "백업하지 못했습니다." >&2' ERR

# 처음 설치라 DB가 아직 없으면 백업할 것도 없다
volume="$(sudo docker volume ls --quiet --filter 'name=^meetin-prod_db-data$')"
if [ -z "$volume" ]; then
  echo "아직 DB가 없어 백업을 건너뜁니다."
  exit 0
fi

# 상태를 묻는 것부터 실패하면 여기서 멈춘다. DB가 꺼져 있으면 켜고 나서 백업한다
running="$("${compose[@]}" ps --quiet --status running db)"
if [ -z "$running" ]; then
  echo "DB가 꺼져 있어 먼저 켭니다."
  "${compose[@]}" up --detach --no-build --wait --wait-timeout 90 db
fi

mkdir -p backups
chmod 700 backups
file="backups/$(date +%Y%m%d-%H%M%S).sql.gz"
# 다 끝난 것만 .sql.gz 이름을 갖게 해서, 만들다 만 파일이 정상 백업을 밀어내지 않게 한다
trap 'rm -f -- "$file.part"' EXIT
"${compose[@]}" exec -T db pg_dump -U app app | gzip > "$file.part"
# 중간에 끊긴 백업을 성공으로 치지 않는다. pg_dump는 끝까지 썼을 때만 이 문구를 남긴다
gunzip -c "$file.part" | tail -n 5 | grep 'PostgreSQL database dump complete' > /dev/null
mv -- "$file.part" "$file"
echo "백업: $file"
find backups -maxdepth 1 -type f -name '*.sql.gz' | sort -r | tail -n +8 | while read -r old; do rm -- "$old"; done ||
  echo "오래된 백업을 지우지 못했습니다. 새 백업은 정상입니다." >&2
