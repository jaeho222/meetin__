import pytest

SEOUL, GANGNAM, SUNCHEON, NAGAN = "11", "11680", "12150", "1215038000"


@pytest.fixture
def me(browser):
    b = browser()
    b.url = f"/api/meetings/{b.post('/api/meetings', title='모임').json()['slug']}"
    b.id = b.post(f"{b.url}/participants", name="민수", password="1234").json()["id"]
    return b


def paint(b, url, **levels):
    changes = [{"region_code": code.lstrip("_"), "level": level} for code, level in levels.items()]
    return b.request("PATCH", f"{url}/my-choices", json={"changes": changes})


def levels(b, scope):
    return b.get(f"{b.url}/my-choices?scope={scope}").json()["levels"]


def test_paint_and_load_by_scope(me):
    assert paint(me, me.url, _11=3, _11680=2, _1215038000=1).status_code == 204
    assert levels(me, "KR") == {SEOUL: 3}
    assert levels(me, SEOUL) == {GANGNAM: 2}
    assert levels(me, SUNCHEON) == {NAGAN: 1}


def test_repaint_and_erase(me):
    paint(me, me.url, _11=3)
    paint(me, me.url, _11=1)
    assert levels(me, "KR") == {SEOUL: 1}
    paint(me, me.url, _11=0)
    assert levels(me, "KR") == {}


def test_auto_level_is_kept_after_repaint(browser, run_sql):
    b = browser()
    url = f"/api/meetings/{b.post('/api/meetings', title='모임').json()['slug']}"
    pid = b.post(f"{url}/participants", name="민수", password="1234", origin_code=SEOUL).json()["id"]
    paint(b, url, _11=0)
    row = run_sql(f"SELECT level, auto_level FROM choice WHERE participant_id = {pid} AND region_code = '{SEOUL}'")[0]
    assert (row["level"], row["auto_level"]) == (0, 3)


def test_only_my_own_choices_change(me, browser):
    friend = browser()
    friend.url = me.url
    friend.post(f"{me.url}/participants", name="친구", password="1234")
    paint(me, me.url, _11=3)
    paint(friend, me.url, _11=1)
    assert levels(me, "KR") == {SEOUL: 3} and levels(friend, "KR") == {SEOUL: 1}


def test_must_join_first(me, browser):
    stranger = browser()
    r = paint(stranger, me.url, _11=3)
    assert r.status_code == 401 and r.json()["code"] == "not_joined"
    assert stranger.get(f"{me.url}/my-choices?scope=KR").status_code == 401


@pytest.mark.parametrize("scope", ["47940", GANGNAM, "없음", ""])
def test_scope_must_be_a_map(me, scope):
    r = me.get(f"{me.url}/my-choices?scope={scope}")
    assert r.status_code == 422 and r.json()["code"] == "unknown_scope"


@pytest.mark.parametrize(
    "changes",
    [
        [],
        [{"region_code": SEOUL, "level": 4}],
        [{"region_code": SEOUL, "level": -1}],
        [{"region_code": "KR", "level": 1}],
        [{"region_code": "없음", "level": 1}],
        [{"region_code": SEOUL, "level": 1}, {"region_code": SEOUL, "level": 2}],
        [{"region_code": str(i), "level": 1} for i in range(201)],
    ],
)
def test_bad_changes_are_rejected(me, changes):
    assert me.request("PATCH", f"{me.url}/my-choices", json={"changes": changes}).status_code == 422
    assert levels(me, "KR") == {}


def test_painting_postpones_deletion(me, run_sql):
    slug = me.url.split("/")[-1]
    before = run_sql(f"SELECT last_activity_at FROM meeting WHERE slug = '{slug}'")[0][0]
    paint(me, me.url, _11=3)
    assert run_sql(f"SELECT last_activity_at FROM meeting WHERE slug = '{slug}'")[0][0] > before
