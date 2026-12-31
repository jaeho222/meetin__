# meetin__

모임 장소 결정 서비스

각자 갈 만한 지역을 지도에 칠하고, 겹쳐 보고, 만날 지역을 정하는 서비스. when2meet의 지역 버전.
지역이 정해지면 이름의 빈칸이 채워진다. `meetin__` → `meetin 대전`

현재 상태: 핵심 기능 완성 (모임 만들기, 입장, 색칠, 결과, 지역 결정). 배포 준비 중 (meetinblank.com).

## 실행

Docker Desktop을 켠 뒤:

```
docker compose up --build
```

| 주소 | 내용 |
|---|---|
| http://localhost:5173 | 화면. 모임 이름을 넣고 만들기 |
| http://localhost:8000/docs | API 문서 (FastAPI가 자동으로 만듦) |

DB 직접 보기: `docker compose exec db psql -U app`

라이브러리가 추가된 수정을 받은 뒤에는 `docker compose up --build -V`로 다시 실행한다.

끄기: `Ctrl+C`. DB 내용까지 지우기: `docker compose down -v`

## 테스트

```
docker compose exec backend pytest
docker compose exec backend ruff check .
docker compose exec frontend npm test
docker compose exec frontend npm run build
```

## 배포

서버 한 대(Ubuntu, 메모리 1GB)에서 DB, 서버, 웹 서버를 Docker로 실행한다. 이미지는 `main`에 합칠 때 GitHub이 만들고, 서버는 받아서 실행만 한다.

처음 한 번 (도메인이 서버 주소를 가리키고, 80·443 포트가 열려 있어야 HTTPS 인증서를 받는다):

```
git clone https://github.com/jaeho222/meetin__.git
cd meetin__
./deploy/setup.sh meetinblank.com
```

| 할 일 | 명령 |
|---|---|
| 새 버전 올리기 (DB 백업 포함) | `./deploy/update.sh` |
| DB만 백업하기 | `./deploy/backup.sh` |
| 이전 버전으로 되돌리기 | `TAG=커밋번호 ./deploy/update.sh` |
| 잘 되는지 확인 (시험 모임이 하나 생김) | `python3 deploy/smoke_test.py https://meetinblank.com` |
| 로그 보기 | `sudo docker compose -f compose.prod.yaml logs --tail 100` |

마지막 활동 90일이 지난 모임은 서버가 하루에 한 번 지우고, 통계용 숫자만 남긴다.

## 구조

```
backend/              서버 (Python, FastAPI)
  app/main.py         시작점
  app/routers/        요청별 처리
  app/db.py           DB 연결
  app/seed.py         지역 데이터 넣기
  app/purge.py        오래된 모임 삭제
  migrations/         테이블 구조 변경 기록
  data/regions.csv    지역 1,401개 (코드, 이름, 좌표)
  tests/
frontend/             화면 (TypeScript, React)
  src/
  public/map/         지도 모양. 전국 KR.json, 도시별 {코드}.json
  Caddyfile           배포용 웹 서버 설정 (HTTPS)
tools/                경계 자료가 바뀔 때만 쓰는 변환 도구
compose.yaml          개발용 실행 (DB, 서버, 화면)
compose.prod.yaml     배포용 실행
deploy/               서버 준비, 새 버전 올리기, 확인
.github/workflows/    GitHub에서 자동 검사
```

## 지도 자료 출처

통계청 SGIS 행정동 경계(공공누리 1유형), 가공 [vuski/admdongkor](https://github.com/vuski/admdongkor) ver20261001, CC BY 4.0
