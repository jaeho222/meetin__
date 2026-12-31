"""마지막 활동 90일이 지난 모임을 지우고, 통계용 숫자 한 줄만 남긴다."""
import asyncio
import logging

import asyncpg

KEEP_DAYS = 90
EVERY_SECONDS = 24 * 60 * 60
log = logging.getLogger("uvicorn.error")

# 삭제와 저장을 한 문장으로 처리해서 한쪽만 되는 일이 없다.
# 이름, 출발지, 지역, 모임 주소는 남기지 않는다.
PURGE = """
WITH old AS (
  DELETE FROM meeting WHERE last_activity_at < now() - make_interval(days => $1)
  RETURNING id, created_at
), saved AS (
  INSERT INTO meeting_stats (created_month, participants, painted, decided, auto_cells, edited_cells)
  SELECT date_trunc('month', o.created_at AT TIME ZONE 'Asia/Seoul')::date,
         (SELECT count(*) FROM participant p WHERE p.meeting_id = o.id),
         (SELECT count(*) FROM participant p WHERE p.meeting_id = o.id
            AND EXISTS (SELECT 1 FROM choice c WHERE c.participant_id = p.id AND c.level > 0)),
         EXISTS (SELECT 1 FROM decision d WHERE d.meeting_id = o.id),
         x.auto_cells, x.edited_cells
  FROM old o
  CROSS JOIN LATERAL (
    SELECT count(c.auto_level) AS auto_cells,
           count(*) FILTER (WHERE c.level <> c.auto_level) AS edited_cells
    FROM participant p JOIN choice c ON c.participant_id = p.id
    WHERE p.meeting_id = o.id
  ) x
  RETURNING 1
)
SELECT count(*) FROM saved
"""


async def purge_old_meetings(pool: asyncpg.Pool | asyncpg.Connection) -> int:
    return await pool.fetchval(PURGE, KEEP_DAYS)


async def purge_every_day(pool: asyncpg.Pool) -> None:
    """서버가 켜질 때 한 번, 그 뒤 하루에 한 번. 실패해도 서버는 계속 돌고 다음 날 다시 한다."""
    while True:
        try:
            log.info("오래된 모임 %d개 삭제", await purge_old_meetings(pool))
        except Exception:
            log.exception("오래된 모임 삭제 실패")
        await asyncio.sleep(EVERY_SECONDS)
