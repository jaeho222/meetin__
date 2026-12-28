"""서버와 DB가 살아 있는지 확인하는 요청."""
from fastapi import APIRouter
from pydantic import BaseModel

from app.db import Conn

router = APIRouter()


class Health(BaseModel):
    status: str
    national_regions: int
    cities: int


@router.get("/health")
async def health(conn: Conn) -> Health:
    row = await conn.fetchrow(
        """
        SELECT count(*) AS national_regions,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM region c WHERE c.parent_code = r.code)) AS cities
        FROM region r WHERE r.parent_code = 'KR'
        """
    )
    return Health(status="ok", **row)
