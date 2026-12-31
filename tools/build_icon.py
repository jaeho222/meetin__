"""탭 아이콘을 만든다. 서울 출발로 자동 색칠한 전국 지도 그림이다.

사용: PYTHONPATH=backend python3 tools/build_icon.py   (playwright와 Chrome 필요)
"""
import csv
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from app.draft import NationalRegion, draft_level

ROOT = Path(__file__).parent.parent
PUBLIC = ROOT / "frontend/public"
COLORS = ["#a9a9a9", "#b9e68f", "#3fae45", "#14641b"]     # 안 됨, 갈 수는 있음, 괜찮음, 좋음
FAR = {"울릉군", "신안군", "옹진군"}                        # 먼 섬까지 넣으면 지도가 너무 작아진다

regions = {
    r["code"]: NationalRegion(r["code"], float(r["lon"]), float(r["lat"]), r["island_group"] or None)
    for r in csv.DictReader(open(ROOT / "backend/data/regions.csv", encoding="utf-8"))
    if r["parent_code"] == "KR"
}
cells = json.load(open(PUBLIC / "map/KR.json", encoding="utf-8"))["cells"]
paths = "".join(
    f'<path d="{c["d"]}" fill="{(k := COLORS[draft_level(regions["11"], regions[c["code"]])])}" stroke="{k}"/>'
    for c in cells
)
page_html = f"""<body style="margin:0"><svg id="s" xmlns="http://www.w3.org/2000/svg" style="display:block">
<g stroke-width="10" stroke-linejoin="round">{paths}</g></svg>"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None, args=["--no-sandbox"])
    for name, size, margin, background in (("icon.png", 64, 0, None), ("apple-touch-icon.png", 180, 14, "#fff")):
        page = browser.new_page(viewport={"width": size, "height": size})
        page.set_content(page_html)
        page.evaluate(
            """([box, size, margin, background]) => {
              const [x0, y0, x1, y1] = box, s = document.getElementById('s')
              const side = Math.max(x1 - x0, y1 - y0) * size / (size - 2 * margin)
              s.setAttribute('width', size); s.setAttribute('height', size)
              s.setAttribute('viewBox', [(x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side].join(' '))
              if (background) document.body.style.background = background
            }""",
            [
                (lambda xs, ys: [min(xs) - 90, min(ys) - 160, max(xs) + 110, max(ys) + 70])(
                    [c["x"] for c in cells if c["name"] not in FAR], [c["y"] for c in cells if c["name"] not in FAR]
                ),
                size, margin, background,
            ],
        )
        page.screenshot(path=str(PUBLIC / name), omit_background=background is None)
    browser.close()
