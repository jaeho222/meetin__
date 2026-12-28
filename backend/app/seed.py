"""data/regions.csv를 region 테이블에 넣는다. 여러 번 실행해도 결과가 같다.

실행: python -m app.seed
"""
import asyncio
import csv
from pathlib import Path

import asyncpg

from app.config import settings

CSV_PATH = Path(__file__).resolve().parent.parent / "data" / "regions.csv"


def read_regions() -> list[tuple]:
    with CSV_PATH.open(encoding="utf-8", newline="") as f:
        return [
            (
                r["code"], r["parent_code"] or None, r["name"], r["province"] or None,
                float(r["lon"]) if r["lon"] else None, float(r["lat"]) if r["lat"] else None,
                r["island_group"] or None,
            )
            for r in csv.DictReader(f)
        ]


async def seed() -> int:
    rows = read_regions()
    conn = await asyncpg.connect(settings.database_url)
    try:
        async with conn.transaction():
            await conn.executemany(
                """
                INSERT INTO region (code, parent_code, name, province, lon, lat, island_group)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (code) DO UPDATE SET
                  parent_code = excluded.parent_code, name = excluded.name, province = excluded.province,
                  lon = excluded.lon, lat = excluded.lat, island_group = excluded.island_group
                """,
                rows,
            )
    finally:
        await conn.close()
    return len(rows)


if __name__ == "__main__":
    print(f"지역 {asyncio.run(seed())}개 저장")
