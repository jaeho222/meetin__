import json
from pathlib import Path

import asyncpg
import pytest

MAP_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "map"

MEETING = "INSERT INTO meeting (slug, title) VALUES ('test-slug-0123456789ab', '모임')"
PEOPLE = """
INSERT INTO participant (meeting_id, name, password_hash, icon, is_host)
SELECT id, '민수', 'hash', '🦊', true FROM meeting WHERE slug = 'test-slug-0123456789ab'
"""


def decide(scope: str, region: str) -> str:
    return f"""
    INSERT INTO decision (meeting_id, scope_code, region_code, decided_by)
    SELECT p.meeting_id, '{scope}', '{region}', p.id FROM participant p JOIN meeting m ON m.id = p.meeting_id
    WHERE m.slug = 'test-slug-0123456789ab'
    """


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "national_regions": 161, "cities": 85}


@pytest.mark.skipif(not MAP_DIR.exists(), reason="백엔드 컨테이너 안에는 화면 폴더가 없음")
def test_map_files_match_database(run_sql):
    rows = run_sql("SELECT parent_code, code FROM region WHERE parent_code IS NOT NULL")
    in_db = {(r["parent_code"], r["code"]) for r in rows}
    maps = [json.loads(p.read_text(encoding="utf-8")) for p in MAP_DIR.glob("*.json")]
    assert in_db == {(m["code"], c["code"]) for m in maps for c in m["cells"]}


def test_national_regions_have_coordinates(run_sql):
    assert run_sql("SELECT code FROM region WHERE parent_code = 'KR' AND (lon IS NULL OR lat IS NULL)") == []


def test_only_one_host(run_sql):
    with pytest.raises(asyncpg.UniqueViolationError):
        run_sql(MEETING, PEOPLE, PEOPLE)


def test_decision_must_be_inside_scope(run_sql):
    run_sql(MEETING, PEOPLE, decide("KR", "12150"))            # 전국에서 순천시
    with pytest.raises(asyncpg.ForeignKeyViolationError):
        run_sql(MEETING, PEOPLE, decide("KR", "11680"))        # 전국에서 강남구는 안 됨


def test_password_is_required(run_sql):
    with pytest.raises(asyncpg.NotNullViolationError):
        run_sql(MEETING, PEOPLE.replace("'hash'", "NULL"))
