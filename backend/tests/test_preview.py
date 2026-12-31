def test_preview_shows_escaped_title(browser):
    b = browser()
    slug = b.post("/api/meetings", title='신년회 "><script>').json()["slug"]
    r = b.get(f"/api/preview/m/{slug}")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    assert 'property="og:title" content="신년회 &quot;&gt;&lt;script&gt;"' in r.text and "<script>" not in r.text
    assert "모임 장소 정하기" in r.text


def test_preview_of_missing_meeting(browser):
    assert 'content="meetin__"' in browser().get("/api/preview/m/nothing").text
