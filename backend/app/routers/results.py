"""결과 보기, 지역 결정, 결과에서 빼기 (API 명세 A7~A10)."""
from datetime import datetime

import asyncpg
from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.db import Conn, Scopes
from app.errors import ApiError
from app.place import decided_place
from app.routers.meetings import ParticipantOut, find_meeting, list_participants, require_me, touch

router = APIRouter()

# 계산에 넣는 사람: 결과에서 빠지지 않았고, 이 범위에서 한 칸이라도 칠한 사람.
# 하나도 안 칠한 사람을 "안 됨"으로 세면 갈 수 있는 곳이 0이 되어버린다.
COUNTED = """
    SELECT p.id FROM participant p
    WHERE p.meeting_id = $1 AND NOT p.excluded AND EXISTS (
      SELECT 1 FROM choice c JOIN region r ON r.code = c.region_code
      WHERE c.participant_id = p.id AND c.level > 0 AND r.parent_code = $2)
"""

# 순위: "안 됨"이 적은 순 -> 가장 낮은 점수가 높은 순 -> 평균이 높은 순
RANKING = f"""
WITH counted AS ({COUNTED})
SELECT r.code,
       count(*) FILTER (WHERE coalesce(c.level, 0) = 0) AS no_count,
       min(coalesce(c.level, 0)) AS min,
       avg(coalesce(c.level, 0)) AS avg,
       array_agg(coalesce(c.level, 0) ORDER BY p.id) AS levels
FROM region r
CROSS JOIN counted p
LEFT JOIN choice c ON c.participant_id = p.id AND c.region_code = r.code
WHERE r.parent_code = $2
GROUP BY r.code
ORDER BY no_count, min DESC, avg DESC, r.code
"""


class RegionResult(BaseModel):
    code: str
    no_count: int
    min: int
    avg: float
    levels: list[int]       # counted와 같은 순서


class Decision(BaseModel):
    region_code: str
    decided_by: int
    decided_at: datetime


class Results(BaseModel):
    scope: str
    place: str | None
    participants: list[ParticipantOut]
    counted: list[int]
    not_painted: list[int]
    regions: list[RegionResult]
    decision: Decision | None


class DecisionIn(BaseModel):
    scope: str
    region_code: str


class ExcludeIn(BaseModel):
    excluded: bool


def check_scope(scopes: dict[str, frozenset[str]], scope: str) -> None:
    if scope not in scopes:
        raise ApiError(422, "unknown_scope", "전국이나 도시 지도가 아님")


@router.get("/{slug}/results")
async def get_results(slug: str, scope: str, conn: Conn, scopes: Scopes) -> Results:
    check_scope(scopes, scope)
    # 여러 번 나눠 읽는 동안 누가 색칠해도 모두 같은 시점의 데이터를 읽는다
    async with conn.transaction(isolation="repeatable_read", readonly=True):
        meeting = await find_meeting(conn, slug)
        people = await list_participants(conn, meeting["id"])
        counted = [r["id"] for r in await conn.fetch(COUNTED + " ORDER BY p.id", meeting["id"], scope)]
        regions = await conn.fetch(RANKING, meeting["id"], scope) if counted else []
        decision = await conn.fetchrow(
            "SELECT region_code, decided_by, decided_at FROM decision WHERE meeting_id = $1 AND scope_code = $2",
            meeting["id"], scope,
        )
        place = await decided_place(conn, meeting["id"])
    return Results(
        scope=scope,
        place=place,
        participants=people,
        counted=counted,
        not_painted=[p.id for p in people if not p.excluded and p.id not in counted],
        regions=[RegionResult(**{**r, "avg": round(float(r["avg"]), 2)}) for r in regions],
        decision=Decision(**decision) if decision else None,
    )


@router.post("/{slug}/decisions", status_code=201)
async def decide(slug: str, body: DecisionIn, conn: Conn, scopes: Scopes, request: Request) -> Decision:
    check_scope(scopes, body.scope)
    if body.region_code not in scopes[body.scope]:
        raise ApiError(422, "unknown_region", "이 지도에 없는 지역")
    meeting_id, me = await require_me(conn, request, slug)
    async with conn.transaction():
        await lock_meeting(conn, meeting_id)
        if not await conn.fetchval(f"SELECT EXISTS ({COUNTED})", meeting_id, body.scope):
            raise ApiError(409, "no_choices", "아직 색칠한 사람 없음")
        # 두 명이 동시에 눌러도 먼저 온 것만 저장된다
        row = await conn.fetchrow(
            """
            INSERT INTO decision (meeting_id, scope_code, region_code, decided_by) VALUES ($1, $2, $3, $4)
            ON CONFLICT (meeting_id, scope_code) DO NOTHING
            RETURNING region_code, decided_by, decided_at
            """,
            meeting_id, body.scope, body.region_code, me,
        )
        if row is None:
            raise ApiError(409, "already_decided", "이미 결정됨")
        await touch(conn, meeting_id)
    return Decision(**row)


@router.delete("/{slug}/decisions/{scope}", status_code=204)
async def undo_decision(slug: str, scope: str, conn: Conn, scopes: Scopes, request: Request) -> None:
    check_scope(scopes, scope)
    meeting_id, _ = await require_me(conn, request, slug)
    async with conn.transaction():
        await conn.execute("DELETE FROM decision WHERE meeting_id = $1 AND scope_code = $2", meeting_id, scope)
        await touch(conn, meeting_id)


@router.patch("/{slug}/participants/{participant_id}", status_code=204)
async def exclude(slug: str, participant_id: int, body: ExcludeIn, conn: Conn, request: Request) -> None:
    meeting_id, me = await require_me(conn, request, slug)
    async with conn.transaction():
        await lock_meeting(conn, meeting_id)
        people = {
            r["id"]: r
            for r in await conn.fetch("SELECT id, is_host, excluded FROM participant WHERE meeting_id = $1", meeting_id)
        }
        if not people[me]["is_host"]:
            raise ApiError(403, "not_host", "방장만 가능")
        if participant_id not in people:
            raise ApiError(404, "participant_not_found", "이 모임에 없는 참여자")
        if body.excluded and not any(not p["excluded"] for i, p in people.items() if i != participant_id):
            raise ApiError(409, "last_participant", "최소 1명 필요")
        await conn.execute("UPDATE participant SET excluded = $2 WHERE id = $1", participant_id, body.excluded)
        await touch(conn, meeting_id)


async def lock_meeting(conn: asyncpg.Connection, meeting_id: int) -> None:
    """같은 모임을 바꾸는 요청을 한 번에 하나씩 처리한다."""
    await conn.execute("SELECT 1 FROM meeting WHERE id = $1 FOR UPDATE", meeting_id)
