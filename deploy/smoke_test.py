"""켜진 서비스가 처음부터 끝까지 되는지 확인한다. 시험 모임이 하나 생긴다.

사용: python3 deploy/smoke_test.py https://meetinblank.com
"""
import json
import ssl
import sys
import time
import urllib.error
import urllib.request
from http.cookiejar import CookieJar

base = sys.argv[1].rstrip("/")
tls = ssl.create_default_context()
if base == "https://localhost":      # 자동 검사에서는 임시 인증서를 쓴다
    tls.check_hostname, tls.verify_mode = False, ssl.CERT_NONE


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def browser():
    return urllib.request.build_opener(
        urllib.request.HTTPSHandler(context=tls), urllib.request.HTTPCookieProcessor(CookieJar()), NoRedirect()
    )


def call(b, method, path, body=None, agent="meetin-smoke-test"):
    request = urllib.request.Request(base + path, method=method, headers={"User-Agent": agent})
    if body is not None:
        request.data = json.dumps(body).encode()
        request.add_header("Content-Type", "application/json")
    try:
        with b.open(request, timeout=15) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def check(name, ok, detail=""):
    print("통과" if ok else "실패", name, "" if ok else detail)
    if not ok:
        sys.exit(1)


me, stranger = browser(), browser()
for _ in range(30):                  # 처음 켜면 HTTPS 인증서를 받는 데 잠깐 걸린다
    try:
        status, _, body = call(me, "GET", "/api/health")
        break
    except urllib.error.URLError as e:
        status, body = 0, e
        time.sleep(2)
check("서버와 DB", status == 200 and json.loads(body)["national_regions"] == 161, body)

status, headers, page = call(me, "GET", "/")
check("첫 화면", status == 200 and b"meetin__" in page and "no-referrer" in headers["Referrer-Policy"], headers)
check("첫 화면은 검색에 나와도 됨", headers["X-Robots-Tag"] is None)
status, headers, page = call(me, "GET", "/m/anything")
check("모임 주소로 바로 들어가기, 검색 제외", status == 200 and headers["X-Robots-Tag"] == "noindex", headers)
status, headers, _ = call(me, "GET", "/map/KR.json")
check("지도 파일", status == 200 and "max-age=86400" in headers["Cache-Control"], headers)
check("내부 문서는 밖에서 안 보임", b'"openapi"' not in call(me, "GET", "/openapi.json")[2])

slug = json.loads(call(me, "POST", "/api/meetings", {"title": "배포 확인"})[2])["slug"]
api = f"/api/meetings/{slug}"
bot, person = "facebookexternalhit/1.1; kakaotalk-scrap/1.0", "Mozilla/5.0 KAKAOTALK 11.0"
check("링크 미리보기에 모임 이름", "배포 확인" in call(stranger, "GET", f"/m/{slug}", agent=bot)[2].decode())
check("카카오톡으로 들어온 사람은 평소 화면", b'id="root"' in call(stranger, "GET", f"/m/{slug}", agent=person)[2])
person = {"name": "확인", "password": "1234", "origin_code": "11"}
status, headers, body = call(me, "POST", f"{api}/participants", person)
check("입장, 안전한 쿠키", status == 201 and "Secure" in headers["Set-Cookie"], body)
meeting = json.loads(call(me, "GET", api)[2])
check("쿠키로 나를 알아봄, 방장", meeting["me"] is not None and meeting["participants"][0]["is_host"], meeting)
paint = {"changes": [{"region_code": "30", "level": 3}]}
check("다른 사람은 색칠 못 함", call(stranger, "PATCH", f"{api}/my-choices", paint)[0] == 401)
check("색칠", call(me, "PATCH", f"{api}/my-choices", paint)[0] == 204)
check("결정", call(me, "POST", f"{api}/decisions", {"scope": "KR", "region_code": "30"})[0] == 201)
result = json.loads(call(stranger, "GET", f"{api}/results?scope=KR")[2])
check("결과와 빈칸 채우기", result["place"] == "대전" and len(result["regions"]) == 161, result["place"])
