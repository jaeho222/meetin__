import random

import pytest

from app.place import short_name

SEOUL, DAEJEON, BUSAN, SUWON, YEONGTONG = "11", "30", "26", "41110", "41117"


class Person:
    def __init__(self, b, url, name, **join):
        self.b, self.url = b, url
        self.id = b.post(f"{url}/participants", name=name, password="1234", **join).json()["id"]

    def paint(self, **levels):
        changes = [{"region_code": c.lstrip("_"), "level": v} for c, v in levels.items()]
        assert self.b.request("PATCH", f"{self.url}/my-choices", json={"changes": changes}).status_code == 204

    def results(self, scope="KR"):
        return self.b.get(f"{self.url}/results?scope={scope}").json()

    def decide(self, region, scope="KR"):
        return self.b.post(f"{self.url}/decisions", scope=scope, region_code=region)

    def undo(self, scope="KR"):
        return self.b.request("DELETE", f"{self.url}/decisions/{scope}")

    def exclude(self, person_id, excluded=True):
        return self.b.request("PATCH", f"{self.url}/participants/{person_id}", json={"excluded": excluded})


@pytest.fixture
def team(browser):
    """방장 민수와 친구 지훈, 서연"""
    host = browser()
    url = f"/api/meetings/{host.post('/api/meetings', title='모임').json()['slug']}"
    return [Person(host, url, "민수"), Person(browser(), url, "지훈"), Person(browser(), url, "서연")]


def top(results, n):
    return [r["code"] for r in results["regions"][:n]]


def test_ranking_rules(team):
    a, b, c = team
    a.paint(_11=3, _30=2, _26=3, _28=1)
    b.paint(_11=3, _30=2, _26=0, _28=3)
    c.paint(_11=0, _30=2, _26=3, _28=3)
    r = a.results()
    # 대전(최저 2) > 인천(최저 1, 평균 2.33) > 한 명씩 안 되는 부산과 서울(평균 같음, 코드 순)
    assert top(r, 4) == [DAEJEON, "28", SEOUL, BUSAN]
    seoul = r["regions"][2]
    assert seoul == {"code": SEOUL, "no_count": 1, "min": 0, "avg": 2.0, "levels": [3, 3, 0]}
    assert r["counted"] == [a.id, b.id, c.id] and len(r["regions"]) == 161


def test_unpainted_person_is_not_a_no(team):
    a, b, c = team
    a.paint(_11=3)
    b.paint(_11=2)
    r = a.results()
    assert r["not_painted"] == [c.id] and r["regions"][0]["no_count"] == 0


def test_same_as_simple_calculation(team):
    """SQL 결과를 파이썬으로 따로 계산한 값과 비교한다."""
    rng = random.Random(1)
    regions = [r["code"] for r in (team[0].paint(_11=1), team[0].results())[1]["regions"]]
    levels = [{code: rng.randint(0, 3) for code in regions} for _ in team]
    for person, own in zip(team, levels, strict=True):
        person.paint(**{f"_{c}": v for c, v in own.items()})

    def key(code):
        v = [own[code] for own in levels]
        return (v.count(0), -min(v), -sum(v), code)

    assert [r["code"] for r in team[0].results()["regions"]] == sorted(regions, key=key)


def test_nobody_painted(team):
    r = team[0].results()
    assert r["regions"] == [] and r["counted"] == [] and len(r["not_painted"]) == 3
    assert team[0].decide(SEOUL).json()["code"] == "no_choices"


def test_anyone_with_link_can_see_but_not_decide(team, browser):
    team[0].paint(_11=3)
    stranger = browser()
    assert stranger.get(f"{team[0].url}/results?scope=KR").status_code == 200
    r = stranger.post(f"{team[0].url}/decisions", scope="KR", region_code=SEOUL)
    assert r.status_code == 401
    assert stranger.request("DELETE", f"{team[0].url}/decisions/KR").status_code == 401


def test_decide_and_redo(team):
    a, b, _ = team
    a.paint(_11=3)
    assert b.decide(DAEJEON).status_code == 201
    r = a.results()
    assert r["decision"]["region_code"] == DAEJEON and r["decision"]["decided_by"] == b.id
    assert a.decide(SEOUL).json()["code"] == "already_decided"
    assert a.undo().status_code == 204 and a.undo().status_code == 204
    assert a.decide(SEOUL).status_code == 201 and a.results()["place"] == "서울"


def test_decide_only_inside_the_map(team):
    team[0].paint(_11=3)
    assert team[0].decide(YEONGTONG).json()["code"] == "unknown_region"
    assert team[0].decide(SEOUL, scope="47940").json()["code"] == "unknown_scope"


def test_place_fills_the_blank(team):
    a, *_ = team
    a.paint(_41110=3, _41117=3, _11=3, _11680=3)
    place = lambda: a.b.get(a.url).json()["place"]  # noqa: E731
    assert place() is None
    a.decide(YEONGTONG, scope=SUWON)
    assert place() == "수원 영통구"          # 도시 안에서만 정한 경우
    a.decide(SEOUL)
    assert place() == "서울"                 # 전국 결정이 우선
    a.undo()
    a.decide(SUWON)
    assert place() == "수원 영통구" == a.results()["place"]
    a.undo(SUWON)
    assert place() == "수원"


@pytest.mark.parametrize(
    ("name", "province", "expected"),
    [("대전", None, "대전"), ("수원시", "경기", "수원"), ("양양군", "강원", "양양"),
     ("고성군", "강원", "고성(강원)"), ("광주시", "경기", "광주(경기)"), ("광주", None, "광주")],
)
def test_short_name(name, province, expected):
    assert short_name(name, province) == expected


def test_only_host_can_exclude(team):
    a, b, c = team
    a.paint(_11=3)
    b.paint(_11=3)
    c.paint(_30=3)
    assert a.results()["regions"][0]["no_count"] == 1
    assert b.exclude(c.id).json()["code"] == "not_host"
    assert a.exclude(c.id).status_code == 204
    r = a.results()
    assert r["regions"][0]["no_count"] == 0 and r["counted"] == [a.id, b.id] and r["not_painted"] == []
    assert [p["excluded"] for p in r["participants"]] == [False, False, True]
    a.exclude(c.id, False)
    assert c.id in a.results()["counted"]


def test_cannot_exclude_everyone_or_strangers(team):
    a, b, c = team
    a.exclude(b.id)
    a.exclude(c.id)
    assert a.exclude(a.id).json()["code"] == "last_participant"
    assert a.exclude(999999).json()["code"] == "participant_not_found"
