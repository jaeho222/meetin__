"""테스트 준비: 테스트용 DB에 테이블과 지역 데이터를 넣는다.

개발용 DB를 건드리지 않도록 이름이 _test로 끝나는 DB를 따로 만들어 쓴다.
"""
import asyncio
import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import asyncpg
import httpx
import pytest

base = urlsplit(os.environ.get("DATABASE_URL", "postgresql://app:devpassword@localhost:5432/app"))
TEST_URL = urlunsplit(base._replace(path=base.path + "_test"))
os.environ["COOKIE_SECURE"] = "false"
os.environ["DATABASE_URL"] = TEST_URL   # app을 불러오기 전에 바꿔야 한다


async def _recreate() -> None:
    conn = await asyncpg.connect(urlunsplit(base))
    name = base.path.lstrip("/") + "_test"
    await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    await conn.execute(f'CREATE DATABASE "{name}"')
    await conn.close()


@pytest.fixture(scope="session")
def database() -> str:
    from alembic import command
    from alembic.config import Config

    from app.seed import seed

    asyncio.run(_recreate())
    command.upgrade(Config(str(Path(__file__).parent.parent / "alembic.ini")), "head")
    asyncio.run(seed())
    asyncio.run(seed())   # 두 번 넣어도 문제없어야 한다
    return TEST_URL


@pytest.fixture
def client(database):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


class Browser:
    """쿠키를 따로 가진 브라우저 한 대. 여러 사람이 들어오는 상황을 흉내 낸다."""

    def __init__(self, client):
        self.client = client
        self.cookies = httpx.Cookies()

    def request(self, method: str, url: str, **kwargs):
        self.client.cookies = self.cookies
        response = self.client.request(method, url, **kwargs)
        self.cookies = self.client.cookies
        return response

    def get(self, url: str):
        return self.request("GET", url)

    def post(self, url: str, **json):
        return self.request("POST", url, json=json)


@pytest.fixture
def browser(client):
    """browser()를 부를 때마다 새 브라우저를 연다."""
    return lambda: Browser(client)


@pytest.fixture
def run_sql(database):
    """SQL을 실행하고 되돌린다. 테스트끼리 데이터가 섞이지 않는다."""

    def run(*statements: str) -> list:
        async def go() -> list:
            conn = await asyncpg.connect(database)
            tx = conn.transaction()
            await tx.start()
            try:
                rows = []
                for s in statements:
                    rows = await conn.fetch(s)
                return rows
            finally:
                await tx.rollback()
                await conn.close()

        return asyncio.run(go())

    return run
