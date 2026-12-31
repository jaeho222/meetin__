#!/usr/bin/env bash
# 새 버전을 받아 실행한다. 사용: ./deploy/update.sh   (이전 버전으로: TAG=커밋번호 ./deploy/update.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(sudo --preserve-env=TAG docker compose -f compose.prod.yaml)

# 바꾸기 전에 DB를 백업한다. 백업하지 못하면 업데이트하지 않는다
./deploy/backup.sh

git pull --ff-only
"${compose[@]}" pull
"${compose[@]}" up --detach --no-build --wait --wait-timeout 180 --remove-orphans
sudo docker image prune --force >/dev/null
"${compose[@]}" ps
