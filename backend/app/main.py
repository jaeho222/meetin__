"""서버의 시작점."""
import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

import asyncpg
from fastapi import FastAPI

from app.config import settings
from app.db import load_national, load_scopes
from app.errors import add_error_handlers
from app.purge import purge_every_day
from app.routers import choices, health, meetings, preview, results


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await asyncpg.create_pool(settings.database_url, min_size=1, max_size=8)
    app.state.national = await load_national(app.state.pool)
    app.state.scopes = await load_scopes(app.state.pool)
    purge = asyncio.create_task(purge_every_day(app.state.pool))
    yield
    purge.cancel()
    with suppress(asyncio.CancelledError):
        await purge
    await app.state.pool.close()


app = FastAPI(title="meetin", lifespan=lifespan)
add_error_handlers(app)
app.include_router(health.router, prefix="/api")
app.include_router(meetings.router, prefix="/api/meetings")
app.include_router(choices.router, prefix="/api/meetings")
app.include_router(results.router, prefix="/api/meetings")
app.include_router(preview.router, prefix="/api/preview")
