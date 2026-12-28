"""DB 연결. 요청마다 새로 연결하지 않고, 미리 만들어 둔 연결을 돌려쓴다(연결 풀)."""
from collections.abc import AsyncIterator
from typing import Annotated

import asyncpg
from fastapi import Depends, Request


async def get_conn(request: Request) -> AsyncIterator[asyncpg.Connection]:
    async with request.app.state.pool.acquire() as conn:
        yield conn


Conn = Annotated[asyncpg.Connection, Depends(get_conn)]
