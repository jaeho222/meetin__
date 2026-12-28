"""서버의 시작점."""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI

from app.config import settings
from app.db import load_national, load_scopes
from app.errors import add_error_handlers
from app.routers import choices, health, meetings, results


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await asyncpg.create_pool(settings.database_url, min_size=1, max_size=8)
    app.state.national = await load_national(app.state.pool)
    app.state.scopes = await load_scopes(app.state.pool)
    yield
    await app.state.pool.close()


app = FastAPI(title="meetin", lifespan=lifespan)
add_error_handlers(app)
app.include_router(health.router, prefix="/api")
app.include_router(meetings.router, prefix="/api/meetings")
app.include_router(choices.router, prefix="/api/meetings")
app.include_router(results.router, prefix="/api/meetings")
