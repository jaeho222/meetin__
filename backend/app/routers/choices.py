"""내 색칠 불러오기와 저장 (API 명세 A5, A6)."""
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.db import Conn, Scopes
from app.errors import ApiError
from app.routers.meetings import require_me, touch

router = APIRouter()

MAX_CHANGES = 200


class MyChoices(BaseModel):
    scope: str
    levels: dict[str, int]


class Change(BaseModel):
    region_code: str
    level: Literal[0, 1, 2, 3]


class ChangesIn(BaseModel):
    changes: Annotated[list[Change], Field(min_length=1, max_length=MAX_CHANGES)]


@router.get("/{slug}/my-choices")
async def my_choices(slug: str, scope: str, conn: Conn, scopes: Scopes, request: Request) -> MyChoices:
    if scope not in scopes:
        raise ApiError(422, "unknown_scope", "전국이나 도시 지도가 아님")
    _, me = await require_me(conn, request, slug)
    rows = await conn.fetch(
        "SELECT region_code, level FROM choice "
        "WHERE participant_id = $1 AND level > 0 AND region_code = ANY($2::text[])",
        me, list(scopes[scope]),
    )
    return MyChoices(scope=scope, levels={r["region_code"]: r["level"] for r in rows})


@router.patch("/{slug}/my-choices", status_code=204)
async def save_choices(slug: str, body: ChangesIn, conn: Conn, scopes: Scopes, request: Request) -> None:
    levels = {c.region_code: c.level for c in body.changes}
    if len(levels) != len(body.changes):
        raise ApiError(422, "duplicate_region", "같은 칸이 두 번 들어 있음")
    if not all(any(code in cells for cells in scopes.values()) for code in levels):
        raise ApiError(422, "unknown_region", "없는 지역")
    meeting_id, me = await require_me(conn, request, slug)
    codes = sorted(levels)      # 항상 같은 순서로 저장해야 동시에 저장할 때 서로 기다리다 멈추지 않는다
    async with conn.transaction():
        await conn.execute(
            """
            INSERT INTO choice (participant_id, region_code, level)
            SELECT $1, code, level FROM unnest($2::text[], $3::smallint[]) AS t(code, level)
            ON CONFLICT (participant_id, region_code) DO UPDATE SET level = excluded.level, updated_at = now()
            """,
            me, codes, [levels[c] for c in codes],
        )
        await touch(conn, meeting_id)
