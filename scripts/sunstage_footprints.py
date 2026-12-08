"""OSM footprint clearings shared by the decorative house and greenery builders."""
import json
import math
from pathlib import Path

_DATA = Path(__file__).resolve().parents[1] / 'packages/map-style/sunstage.json'
_BLOCKS = json.loads(_DATA.read_text(encoding='utf-8'))['blocks']
_METRES_PER_LON = 111320 * math.cos(math.radians(35.44))
_METRES_PER_LAT = 110540
_MARGIN = 4
SUNSTAGE_BUILDING_NAMES = frozenset(block['name'] for block in _BLOCKS)


def _contains_or_near(ring, x, y):
    inside = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        if length_sq:
            t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length_sq))
            if (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= _MARGIN ** 2:
                return True
        if (ay > y) != (by > y) and x < ax + dx * (y - ay) / dy:
            inside = not inside
    return inside


def in_sunstage(lon, lat):
    for block in _BLOCKS:
        x = (lon - block['lon']) * _METRES_PER_LON
        y = (lat - block['lat']) * _METRES_PER_LAT
        if abs(x) <= block['w'] / 2 + _MARGIN and -_MARGIN <= y <= block['d'] + _MARGIN:
            if _contains_or_near(block['g'], x, y):
                return True
    return False
