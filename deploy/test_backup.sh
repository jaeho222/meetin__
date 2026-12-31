#!/usr/bin/env bash
# backup.sh를 진짜 Docker로 확인한다. GitHub 자동 검사에서만 쓴다 (서비스를 껐다 켠다).
set -euo pipefail
cd "$(dirname "$0")/.."
[ "${CI:-}" = true ] || { echo "자동 검사에서만 실행하세요." >&2; exit 1; }
printf 'DOMAIN=%s\nPOSTGRES_PASSWORD=%s\nSECRET_KEY=%s\n' "$DOMAIN" "$POSTGRES_PASSWORD" "$SECRET_KEY" > .env
count() { find backups -type f 2>/dev/null | wc -l; }
pass() { echo "통과 $1"; }

./deploy/backup.sh
[ "$(count)" = 1 ]
gunzip -c backups/*.sql.gz > /tmp/dump.sql
grep -q '배포 확인' /tmp/dump.sql
grep -q 'PostgreSQL database dump complete' /tmp/dump.sql
pass "켜진 DB: 모임까지 들어 있는 백업"

docker compose exec -T db createdb -U app restored
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U app restored < /tmp/dump.sql > /dev/null
[ "$(docker compose exec -T db psql -tA -U app restored -c "SELECT count(*) FROM meeting WHERE title = '배포 확인'")" = 1 ]
pass "백업으로 복원"

docker compose stop db
sleep 1
./deploy/backup.sh
[ "$(count)" = 2 ]
pass "꺼진 DB: 켜고 백업"

mv .env env.away
if ./deploy/backup.sh; then echo "실패 상태 확인이 안 되는데 성공으로 끝남"; exit 1; fi
# 가짜 git을 앞에 두어, 백업에 실패한 뒤 다음 단계(git pull)로 넘어가는지 본다
mkdir -p /tmp/fake
printf '#!/bin/sh\ntouch /tmp/fake/called\n' > /tmp/fake/git
chmod +x /tmp/fake/git
if PATH="/tmp/fake:$PATH" ./deploy/update.sh; then echo "실패 백업 없이 업데이트됨"; exit 1; fi
if [ -e /tmp/fake/called ]; then echo "실패 백업에 실패했는데 다음 단계로 넘어감"; exit 1; fi
mv env.away .env
[ "$(count)" = 2 ]
pass "상태 확인 실패: 백업도 업데이트도 멈춤"

docker compose exec -T db psql -q -U app postgres -c 'ALTER DATABASE app RENAME TO app_away' 2>/dev/null ||
  { docker compose stop backend; docker compose exec -T db psql -q -U app postgres -c 'ALTER DATABASE app RENAME TO app_away'; }
if ./deploy/backup.sh; then echo "실패 덤프가 안 됐는데 성공으로 끝남"; exit 1; fi
[ "$(count)" = 2 ]
pass "덤프 실패: 실패로 끝나고 빈 파일도 안 남음"
docker compose exec -T db psql -q -U app postgres -c 'ALTER DATABASE app_away RENAME TO app'
docker compose up --detach --no-build --wait --wait-timeout 90
