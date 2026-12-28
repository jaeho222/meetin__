"""서버의 시작점."""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI

from app.config import settings
from app.routers import health


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await asyncpg.create_pool(settings.database_url, min_size=1, max_size=8)
    yield
    await app.state.pool.close()


app = FastAPI(title="meetin", lifespan=lifespan)
app.include_router(health.router, prefix="/api")
