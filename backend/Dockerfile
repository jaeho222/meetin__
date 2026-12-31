FROM python:3.13-slim AS base
WORKDIR /code
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --create-home app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# 개발용: 테스트 도구까지 넣는다
FROM base AS dev
COPY requirements-dev.txt ./
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY . .
USER app

# 배포용: 실행에 필요한 것만 넣는다
FROM base AS prod
# 몰렸을 때 파이썬이 쥐고 있는 메모리를 줄인다 (300명 시험에서 197MB -> 158MB)
ENV MALLOC_ARENA_MAX=2
COPY alembic.ini ./
COPY migrations ./migrations
COPY data ./data
COPY app ./app
USER app
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log"]
