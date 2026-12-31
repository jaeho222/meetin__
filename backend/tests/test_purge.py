import asyncio

import asyncpg

from app.purge import purge_old_meetings

SEOUL, DAEJEON = "11", "30"


def purge(database, *before: str) -> tuple[int, list, set]:
    """되돌릴 연결 하나에서 준비 -> 삭제 -> 확인까지 한다."""

    async def go():
        conn = await asyncpg.connect(database)
        tx = conn.transaction()
        await tx.start()
        try:
            await conn.execute("DELETE FROM meeting; DELETE FROM meeting_stats")
            for sql in before:
                await conn.execute(sql)
            count = await purge_old_meetings(conn)
            again = await purge_old_meetings(conn)
            stats = [tuple(r)[1:] for r in await conn.fetch("SELECT * FROM meeting_stats ORDER BY participants DESC")]
            left = {r["title"] for r in await conn.fetch("SELECT title FROM meeting")}
            orphans = await conn.fetchval("SELECT count(*) FROM choice")
            assert again == 0 and orphans == 0
            return count, stats, left
        finally:
            await tx.rollback()
            await conn.close()

    return asyncio.run(go())


def test_old_meetings_become_numbers(database):
    count, stats, left = purge(
        database,
        """INSERT INTO meeting (slug, title, created_at, last_activity_at) VALUES
           ('old-0123456789abcdefgh', '91일', '2026-01-31 16:00+00', now() - interval '91 days'),
           ('emp-0123456789abcdefgh', '빈 모임', '2026-02-10', now() - interval '200 days'),
           ('new-0123456789abcdefgh', '89일', '2026-02-10', now() - interval '89 days')""",
        """INSERT INTO participant (meeting_id, name, password_hash, icon)
           SELECT id, n, 'x', 'i' FROM meeting, unnest(ARRAY['가', '나', '다']) n WHERE title = '91일'""",
        f"""INSERT INTO choice (participant_id, region_code, level, auto_level)
            SELECT id, '{SEOUL}', 3, 1 FROM participant WHERE name IN ('가', '나')""",
        f"""INSERT INTO choice (participant_id, region_code, level, auto_level)
            SELECT id, '{DAEJEON}', 2, NULL FROM participant WHERE name = '가'""",
        f"""INSERT INTO decision (meeting_id, scope_code, region_code, decided_by)
            SELECT meeting_id, 'KR', '{SEOUL}', id FROM participant WHERE name = '가'""",
    )
    assert count == 2 and left == {"89일"}
    # (만든 달, 참여자, 칠한 사람, 결정, 자동 색칠 칸, 고친 칸). 한국 시간으로는 2월 1일에 만든 모임
    assert [(str(s[0]), *s[1:]) for s in stats] == [("2026-02-01", 3, 2, True, 2, 2), ("2026-02-01", 0, 0, False, 0, 0)]
