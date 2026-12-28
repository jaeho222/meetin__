"""DB 연결. 요청마다 새로 연결하지 않고, 미리 만들어 둔 연결을 돌려쓴다(연결 풀)."""
from collections.abc import AsyncIterator
from typing import Annotated

import asyncpg
from fastapi import Depends, Request

from app.draft import NationalRegion


def get_pool(request: Request) -> asyncpg.Pool:
    return request.app.state.pool


async def get_conn(request: Request) -> AsyncIterator[asyncpg.Connection]:
    async with request.app.state.pool.acquire() as conn:
        yield conn


def get_national(request: Request) -> dict[str, NationalRegion]:
    return request.app.state.national


async def load_national(pool: asyncpg.Pool) -> dict[str, NationalRegion]:
    """전국 161칸은 바뀌지 않으므로 서버가 켜질 때 한 번만 읽는다."""
    rows = await pool.fetch("SELECT code, lon, lat, island_group FROM region WHERE parent_code = 'KR'")
    return {r["code"]: NationalRegion(**r) for r in rows}


Conn = Annotated[asyncpg.Connection, Depends(get_conn)]
Pool = Annotated[asyncpg.Pool, Depends(get_pool)]
National = Annotated[dict[str, NationalRegion], Depends(get_national)]
