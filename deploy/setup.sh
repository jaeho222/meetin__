#!/usr/bin/env bash
# 새 서버(Ubuntu)에서 처음 한 번만 실행한다. 여러 번 실행해도 이미 된 것은 건너뛴다.
# 사용: ./deploy/setup.sh meetinblank.com
set -euo pipefail
cd "$(dirname "$0")/.."
domain="${1:?사용: ./deploy/setup.sh 도메인}"

# 메모리가 잠깐 넘쳐도 꺼지지 않도록 디스크에 예비 공간(스왑) 1GB
if ! sudo swapon --show | grep -q .; then
  sudo fallocate -l 1G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi

# 비밀값은 서버에서 만들고 서버에만 둔다. GitHub에는 올리지 않는다
if [ ! -f .env ]; then
  umask 077
  cat > .env <<EOF
DOMAIN=$domain
POSTGRES_PASSWORD=$(openssl rand -hex 24)
SECRET_KEY=$(openssl rand -hex 32)
EOF
  echo ".env를 만들었습니다. SECRET_KEY를 잃어버리면 모두 비밀번호로 다시 들어올 수 없으니 따로 보관하세요."
fi

./deploy/update.sh
