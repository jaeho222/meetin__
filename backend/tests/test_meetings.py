import pytest

SEOUL, GANGNAM, JEJU, ULLEUNG = "11", "11680", "50110", "47940"


@pytest.fixture
def host(browser):
    """모임을 만든 브라우저. url은 그 모임의 API 주소."""
    b = browser()
    r = b.post("/api/meetings", title="  연말 모임  ")
    assert r.status_code == 201 and r.json()["title"] == "연말 모임"
    b.url = f"/api/meetings/{r.json()['slug']}"
    return b


def join(b, url, name="민수", password="1234", **more):
    return b.post(f"{url}/participants", name=name, password=password, **more)


def me(b, url):
    return b.get(url).json()["me"]


def test_slug_is_long_and_random(browser):
    slugs = {browser().post("/api/meetings", title="모임").json()["slug"] for _ in range(20)}
    assert len(slugs) == 20 and all(len(s) == 22 for s in slugs)


@pytest.mark.parametrize("title", ["", "   ", "가" * 25])
def test_bad_title(browser, title):
    r = browser().post("/api/meetings", title=title)
    assert r.status_code == 422 and r.json()["code"] == "invalid_input"


def test_unknown_meeting(browser):
    r = browser().get("/api/meetings/nothing")
    assert r.status_code == 404 and r.json()["code"] == "meeting_not_found"


def test_creator_becomes_host_even_if_friend_joins_first(host, browser):
    friend = browser()
    assert join(friend, host.url, "친구").status_code == 201
    assert join(host, host.url, "방장").status_code == 201
    assert join(host, host.url, "또 입장").status_code == 201
    people = host.get(host.url).json()["participants"]
    assert [p["is_host"] for p in people] == [False, True, False]
    assert len({p["icon"] for p in people}) == 3


def test_same_browser_continues(host, browser):
    assert me(host, host.url) is None
    pid = join(host, host.url).json()["id"]
    assert me(host, host.url) == pid
    assert me(browser(), host.url) is None


def test_auto_paint(host, run_sql):
    pid = join(host, host.url, origin_code=SEOUL).json()["id"]
    rows = {r["region_code"]: r for r in run_sql(f"SELECT * FROM choice WHERE participant_id = {pid}")}
    assert len(rows) == 161 and all(r["level"] == r["auto_level"] for r in rows.values())
    assert [rows[c]["level"] for c in (SEOUL, "30", "26", JEJU, ULLEUNG)] == [3, 2, 0, 0, 0]


def test_no_origin_means_no_paint(host, run_sql):
    r = join(host, host.url).json()
    assert r["auto_painted"] is False
    assert run_sql(f"SELECT 1 FROM choice WHERE participant_id = {r['id']}") == []


@pytest.mark.parametrize("code", [GANGNAM, "KR", "없는코드"])
def test_origin_must_be_national_region(host, code):
    r = join(host, host.url, origin_code=code)
    assert r.status_code == 422 and r.json()["code"] == "unknown_origin"


@pytest.mark.parametrize("password", ["", "123", "12345", "12a4", "１２３４", "1234\n"])
def test_password_must_be_four_digits(host, password):
    r = join(host, host.url, password=password)
    assert r.status_code == 422 and r.json()["fields"] == ["password"]


def test_same_name_and_password_never_enters_someone_else(host, browser):
    first = join(host, host.url).json()["id"]
    other = browser()
    r = join(other, host.url)
    assert r.status_code == 409 and r.json()["code"] == "same_name" and r.json()["candidates"] == [first]
    assert me(other, host.url) is None
    second = join(other, host.url, allow_same_name=True).json()["id"]
    assert second != first and me(other, host.url) == second


def test_rejoin_needs_password(host, browser):
    pid = join(host, host.url).json()["id"]
    phone = browser()
    r = phone.post(f"{host.url}/session", participant_id=pid, password="9999")
    assert r.status_code == 401 and r.json()["code"] == "wrong_password" and me(phone, host.url) is None
    assert phone.post(f"{host.url}/session", participant_id=pid, password="1234").status_code == 200
    assert me(phone, host.url) == pid


def test_cannot_use_participant_or_cookie_of_another_meeting(host, browser):
    pid = join(host, host.url).json()["id"]
    b = browser()
    other = f"/api/meetings/{b.post('/api/meetings', title='다른 모임').json()['slug']}"
    r = b.post(f"{other}/session", participant_id=pid, password="1234")
    assert r.status_code == 404 and r.json()["code"] == "participant_not_found"

    slug, other_slug = host.url.split("/")[-1], other.split("/")[-1]
    stolen = host.cookies.get(f"me_{slug}")
    b.cookies.set(f"me_{other_slug}", stolen)
    assert me(b, other) is None


def test_forged_cookie_is_ignored(host, browser):
    pid = join(host, host.url).json()["id"]
    slug = host.url.split("/")[-1]
    for value in (str(pid), f'["{slug}",{pid}]', host.cookies.get(f"me_{slug}")[:-2] + "xx"):
        thief = browser()
        thief.cookies.set(f"me_{slug}", value)
        assert me(thief, host.url) is None


def test_password_is_hashed_and_never_returned(host, run_sql):
    pid = join(host, host.url).json()["id"]
    stored = run_sql(f"SELECT password_hash FROM participant WHERE id = {pid}")[0]["password_hash"]
    assert stored.startswith("$argon2id$") and "1234" not in host.get(host.url).text
    assert "password" not in host.get(host.url).text


def test_cookies_are_hidden_from_scripts(host):
    header = join(host, host.url).headers["set-cookie"].lower()
    assert "httponly" in header and "samesite=lax" in header and f"path={host.url.lower()}" in header
