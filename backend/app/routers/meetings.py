"""모임 만들기, 정보 보기, 입장, 재입장 (API 명세 A1~A4)."""
import secrets
from datetime import date, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

import asyncpg
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field, StringConstraints

from app.db import Conn, National, Pool
from app.draft import draft_level
from app.errors import ApiError
from app.place import decided_place
from app.purge import KEEP_DAYS
from app.security import hash_password, read_cookie, set_cookie, verify_password

router = APIRouter()

ICONS = ["🦊", "🐻", "🐰", "🐯", "🐼", "🐸", "🦉", "🐳", "🦌", "🐧"]
EXTRA_ICON = "🐾"

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12)]
Password = Annotated[str, StringConstraints(pattern=r"^[0-9]{4}$")]


class MeetingIn(BaseModel):
    title: Title


class MeetingCreated(BaseModel):
    slug: str
    title: str


class ParticipantOut(BaseModel):
    id: int
    name: str
    icon: str
    origin_code: str | None
    is_host: bool
    excluded: bool


class MeetingOut(BaseModel):
    title: str
    place: str | None        # 결정된 곳. 화면의 meetin__ 빈칸을 채운다
    delete_after: date
    me: int | None
    participants: list[ParticipantOut]


class JoinIn(BaseModel):
    name: Name
    password: Password
    origin_code: str | None = None
    allow_same_name: bool = False


class Joined(BaseModel):
    id: int
    auto_painted: bool


class SessionIn(BaseModel):
    participant_id: int = Field(ge=1, le=2**63 - 1)
    password: Password


class SessionOut(BaseModel):
    id: int


async def find_meeting(conn: asyncpg.Connection | asyncpg.Pool, slug: str) -> asyncpg.Record:
    row = await conn.fetchrow("SELECT id, title, last_activity_at FROM meeting WHERE slug = $1", slug)
    if row is None:
        raise ApiError(404, "meeting_not_found", "없거나 삭제된 모임")
    return row


async def list_participants(conn: asyncpg.Connection, meeting_id: int) -> list[ParticipantOut]:
    rows = await conn.fetch(
        "SELECT id, name, icon, origin_code, is_host, excluded FROM participant WHERE meeting_id = $1 ORDER BY id",
        meeting_id,
    )
    return [ParticipantOut(**r) for r in rows]


@router.post("", status_code=201)
async def create_meeting(body: MeetingIn, conn: Conn, response: Response) -> MeetingCreated:
    slug = secrets.token_urlsafe(16)      # 추측할 수 없는 22자
    meeting_id = await conn.fetchval(
        "INSERT INTO meeting (slug, title) VALUES ($1, $2) RETURNING id", slug, body.title
    )
    set_cookie(response, "host", slug, meeting_id)
    return MeetingCreated(slug=slug, title=body.title)


@router.get("/{slug}")
async def get_meeting(slug: str, conn: Conn, request: Request) -> MeetingOut:
    meeting = await find_meeting(conn, slug)
    people = await list_participants(conn, meeting["id"])
    me = read_cookie(request, "me", slug)
    last_day = meeting["last_activity_at"].astimezone(ZoneInfo("Asia/Seoul")).date()
    return MeetingOut(
        title=meeting["title"],
        place=await decided_place(conn, meeting["id"]),
        delete_after=last_day + timedelta(days=KEEP_DAYS),
        me=me if any(p.id == me for p in people) else None,
        participants=people,
    )


@router.post("/{slug}/participants", status_code=201)
async def join(
    slug: str, body: JoinIn, pool: Pool, national: National, request: Request, response: Response
) -> Joined:
    if body.origin_code is not None and body.origin_code not in national:
        raise ApiError(422, "unknown_origin", "출발지는 전국 지도의 시·군이어야 함")
    meeting = await find_meeting(pool, slug)
    password_hash = await hash_password(body.password)

    async with pool.acquire() as conn, conn.transaction():
        # 모임 행을 잠가서, 동시에 입장해도 한 명씩 차례로 처리한다 (방장, 아이콘, 같은 이름 확인)
        if not await conn.fetchval("SELECT 1 FROM meeting WHERE id = $1 FOR UPDATE", meeting["id"]):
            raise ApiError(404, "meeting_not_found", "없거나 삭제된 모임")
        people = await conn.fetch(
            "SELECT id, name, icon, is_host FROM participant WHERE meeting_id = $1 ORDER BY id", meeting["id"]
        )
        same = [p["id"] for p in people if p["name"] == body.name]
        if same and not body.allow_same_name:
            raise ApiError(409, "same_name", "같은 이름 있음", candidates=same)

        used = {p["icon"] for p in people}
        is_creator = read_cookie(request, "host", slug) == meeting["id"]
        participant_id = await conn.fetchval(
            """
            INSERT INTO participant (meeting_id, name, password_hash, origin_code, icon, is_host)
            VALUES ($1, $2, $3, $4, $5, $6) RETURNING id
            """,
            meeting["id"], body.name, password_hash, body.origin_code,
            next((i for i in ICONS if i not in used), EXTRA_ICON),
            is_creator and not any(p["is_host"] for p in people),
        )
        if body.origin_code is not None:
            origin = national[body.origin_code]
            await conn.execute(
                """
                INSERT INTO choice (participant_id, region_code, level, auto_level)
                SELECT $1, code, level, level FROM unnest($2::text[], $3::smallint[]) AS t(code, level)
                """,
                participant_id, list(national), [draft_level(origin, r) for r in national.values()],
            )
        await touch(conn, meeting["id"])

    set_cookie(response, "me", slug, participant_id)
    return Joined(id=participant_id, auto_painted=body.origin_code is not None)


@router.post("/{slug}/session")
async def rejoin(slug: str, body: SessionIn, pool: Pool, response: Response) -> SessionOut:
    meeting = await find_meeting(pool, slug)
    password_hash = await pool.fetchval(
        "SELECT password_hash FROM participant WHERE id = $1 AND meeting_id = $2",
        body.participant_id, meeting["id"],
    )
    if password_hash is None:
        raise ApiError(404, "participant_not_found", "이 모임에 없는 참여자")
    if not await verify_password(password_hash, body.password):
        raise ApiError(401, "wrong_password", "비밀번호 틀림")
    await touch(pool, meeting["id"])
    set_cookie(response, "me", slug, body.participant_id)
    return SessionOut(id=body.participant_id)


async def require_me(conn: asyncpg.Connection, request: Request, slug: str) -> tuple[int, int]:
    """입장한 사람만 통과. (모임 번호, 참여자 번호)를 돌려준다."""
    meeting = await find_meeting(conn, slug)
    me = await conn.fetchval(
        "SELECT id FROM participant WHERE id = $1 AND meeting_id = $2", read_cookie(request, "me", slug), meeting["id"]
    )
    if me is None:
        raise ApiError(401, "not_joined", "입장하지 않음")
    return meeting["id"], me


async def touch(conn: asyncpg.Connection | asyncpg.Pool, meeting_id: int) -> None:
    """마지막 활동 시각을 갱신한다. 90일 자동 삭제의 기준이 된다."""
    await conn.execute("UPDATE meeting SET last_activity_at = now() WHERE id = $1", meeting_id)
