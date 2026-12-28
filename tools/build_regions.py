"""프로토타입 지도 칸에 행정구역 코드와 좌표를 붙인다. (경계 자료가 바뀔 때만 실행)

사용: python tools/build_regions.py <index.html> <cities.json> <emd.parquet>
필요: pip install pyarrow shapely pyproj numpy
원본: https://github.com/vuski/admdongkor (parquet/emd_20261001.parquet)

지역 코드 규칙
  KR            전국
  GJ            광주 (2026년 전남과 합쳐져 공식 코드가 없어 직접 정함)
  2자리         특별시·광역시·세종 (예: 11 서울)
  5자리         시·군, 그리고 시 안의 구 (예: 46150 순천시, 41111 수원시 장안구)
  10자리        구가 없는 시의 읍·면·동
"""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from pyproj import CRS, Transformer
from shapely import from_wkb, union_all

ROOT = Path(__file__).resolve().parent.parent
SIDO = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천",
        "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
        "경기도": "경기", "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북", "충청남도": "충남",
        "전북특별자치도": "전북", "전라북도": "전북", "전라남도": "전남", "경상북도": "경북",
        "경상남도": "경남", "제주특별자치도": "제주"}
METRO = {"서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종"}

html, cities_path, emd_path = sys.argv[1:4]
source = Path(html).read_text(encoding="utf-8")
national = json.loads(re.search(r"const NAT=(\[[\s\S]*?\]);\n</script>", source)[1])
cities = {c[0]: c for c in json.loads(Path(cities_path).read_text(encoding="utf-8"))}

rows = pq.read_table(emd_path).to_pylist()
crs = CRS.from_epsg(5179)       # 원본 좌표계 (KGD2002 / Unified CS)

# 원본을 (시도, 시군구 이름) 단위로 묶기. "수원시장안구"처럼 붙어 있으면 시와 구로 나눈다.
units = defaultdict(list)      # (시도, 전국 칸 이름) -> 행
for r in rows:
    if r["sidonm"] == "전남광주통합특별시":     # 행정상 하나지만 지도에서는 광주와 전남을 나눈다
        sido = "광주" if r["sggnm"].endswith("구") else "전남"
    else:
        sido = SIDO[r["sidonm"]]
    m = re.match(r"^(.+시)\s*(.+구)$", r["sggnm"])
    top, gu = (sido, r["sggnm"]) if sido in METRO else (m[1], m[2]) if m else (r["sggnm"], None)
    if sido == "세종":
        gu = None
    r.update(gu=gu, shape=from_wkb(r["geom"]))
    units[("광역시" if sido in METRO else sido, top)].append(r)

to_wgs = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
errors, out, nat_cells = [], [("KR", "", "전국", "", "", "", "")], []
map_dir = ROOT / "frontend/public/map"
map_dir.mkdir(parents=True, exist_ok=True)

# 지도 좌표 -> 원본 좌표 (배율과 이동만 다르다)
pts, xy = [], []
for r in national:
    g = units.get((r[0], r[1]))
    if not g:
        errors.append(f"전국 칸 없음 {r[0]} {r[1]}")
        continue
    c = union_all([x["shape"] for x in g]).centroid
    pts.append((r[3], r[4])); xy.append((c.x, c.y))
pts, xy = np.array(pts, float), np.array(xy)


def fit(a, b):
    k, c = np.polyfit(a, b, 1)
    for _ in range(3):           # 라벨을 옮긴 칸은 빼고 다시 맞춘다
        e = np.abs(k * a + c - b)
        keep = e <= np.percentile(e, 70)
        k, c = np.polyfit(a[keep], b[keep], 1)
    return k, c


kx, cx = fit(pts[:, 0], xy[:, 0]); ky, cy = fit(pts[:, 1], xy[:, 1])
print(f"지도 1칸 = 가로 {kx:.1f}m, 세로 {ky:.1f}m")


def cell(code, r):
    return {"code": code, "name": r[1], "label": r[2], "x": r[3], "y": r[4], "area": r[5], "d": r[6]}


for r in national:
    g = units.get((r[0], r[1]))
    if not g:
        continue
    metro = r[0] == "광역시"
    has_gu = any(x["gu"] for x in g)
    code = "GJ" if r[1] == "광주" else g[0]["sidocd"] if metro else g[0]["sggcd"][:4] + "0" if has_gu else g[0]["sggcd"]
    if not metro and len({x["sggcd"][:4] if has_gu else x["sggcd"] for x in g}) != 1:
        errors.append(f"코드가 하나로 안 모임 {r[1]} {sorted({x['sggcd'] for x in g})}")
    lon, lat = to_wgs.transform(kx * r[3] + cx, ky * r[4] + cy)
    island = "jeju" if r[0] == "제주" else "ulleung" if r[1] == "울릉군" else ""
    out.append((code, "KR", r[1], "" if metro else r[0], f"{lon:.5f}", f"{lat:.5f}", island))
    nat_cells.append(cell(code, r) | {"province": "" if metro else r[0], "city": r[1] in cities})
    if r[1] not in cities:
        continue
    names = {}
    for x in g:
        names[x["gu"] or x["emdnm"]] = x["sggcd"] if x["gu"] else x["emdcd"]
    _, _, w, h, cells = cities[r[1]]
    mine = {c[1] for c in cells}
    if mine != set(names):
        errors.append(f"{r[1]}: 지도에만 {sorted(mine - set(names))}, 원본에만 {sorted(set(names) - mine)}")
        continue
    data = [cell(names[c[1]], c) for c in cells]
    out += [(d["code"], code, d["name"], "", "", "", "") for d in data]
    (map_dir / f"{code}.json").write_text(
        json.dumps({"code": code, "name": r[1], "width": w, "height": h, "cells": data}, ensure_ascii=False,
                   separators=(",", ":")), encoding="utf-8")

(map_dir / "KR.json").write_text(json.dumps({"code": "KR", "name": "전국", "width": 1950, "height": 3016, "x0": 330,
    "cells": nat_cells}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
codes = [o[0] for o in out]
if len(codes) != len(set(codes)):
    errors.append(f"겹치는 코드 {sorted({c for c in codes if codes.count(c) > 1})}")
csv_path = ROOT / "backend/data/regions.csv"
csv_path.parent.mkdir(parents=True, exist_ok=True)
with csv_path.open("w", encoding="utf-8", newline="") as f:
    csv.writer(f, lineterminator="\n").writerows([("code", "parent_code", "name", "province", "lon", "lat", "island_group"), *out])
print("전국", len(nat_cells), "| 도시", len(list(map_dir.glob('*.json'))) - 1, "| 전체", len(out))
sys.exit("\n".join(errors) if errors else 0)
