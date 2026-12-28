"""결정된 곳의 이름. meetin__ 의 빈칸에 들어간다. 예: 대전, 수원 영통구"""
import re

import asyncpg

AMBIGUOUS = {"고성군", "광주시"}      # 고성군은 강원과 경남에 있고, 경기 광주시는 광주와 헷갈린다


def short_name(name: str, province: str | None) -> str:
    """수원시 -> 수원, 고성군(강원) -> 고성(강원)"""
    short = re.sub(r"(?<=..)[시군]$", "", name)
    return f"{short}({province})" if name in AMBIGUOUS else short


async def decided_place(conn: asyncpg.Connection, meeting_id: int) -> str | None:
    """전국 결정이 우선이고, 그 도시 안까지 정했으면 붙인다. 도시 안에서만 정했으면 가장 최근 것을 쓴다."""
    rows = await conn.fetch(
        """
        SELECT d.scope_code, d.region_code, r.name, r.province, s.name AS scope_name, s.province AS scope_province
        FROM decision d JOIN region r ON r.code = d.region_code JOIN region s ON s.code = d.scope_code
        WHERE d.meeting_id = $1 ORDER BY d.decided_at DESC
        """,
        meeting_id,
    )
    inside = {r["scope_code"]: r for r in rows if r["scope_code"] != "KR"}
    national = next((r for r in rows if r["scope_code"] == "KR"), None)
    if national is None:
        latest = next(iter(inside.values()), None)
        return latest and f"{short_name(latest['scope_name'], latest['scope_province'])} {latest['name']}"
    city = short_name(national["name"], national["province"])
    district = inside.get(national["region_code"])
    return f"{city} {district['name']}" if district else city
