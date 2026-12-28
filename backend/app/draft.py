"""출발지로 전국 지도의 초안을 칠한다. 이동시간이 아니라 직선거리로 추정한다."""
from dataclasses import dataclass
from math import asin, cos, radians, sin, sqrt


@dataclass(frozen=True)
class NationalRegion:
    code: str
    lon: float
    lat: float
    island_group: str | None


def distance_km(a: NationalRegion, b: NationalRegion) -> float:
    lat1, lat2 = radians(a.lat), radians(b.lat)
    h = sin((lat1 - lat2) / 2) ** 2 + cos(lat1) * cos(lat2) * sin(radians(a.lon - b.lon) / 2) ** 2
    return 2 * 6371 * asin(sqrt(h))


def draft_level(origin: NationalRegion, target: NationalRegion) -> int:
    """3 좋음, 2 괜찮음, 1 갈 수는 있음, 0 안 됨"""
    if origin.island_group != target.island_group:      # 제주, 울릉은 육지와 서로 안 됨
        return 0
    km = distance_km(origin, target)
    return 3 if km <= 70 else 2 if km <= 150 else 1 if km <= 250 else 0
