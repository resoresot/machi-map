#!/usr/bin/env python3
"""Generate decorative tree points INSIDE real OSM green polygons (park/wood/forest/grass).

Trees are schematic decoration (要件5: 装飾は模式的と分かるように). They are only placed
inside polygons that OSM marks as green, plus real natural=tree / tree_row features.
Output is ODbL-derived (OpenStreetMap contributors).
usage: python3 -I scripts/build_greenery.py data/raw/osm/green_20261201.json apps/web/public/data/greenery.geojson
"""
import glob, json, math, os, random, sys

# Isolated mode (-I) leaves sibling modules off sys.path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sunstage_footprints import in_sunstage

src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
LAT0 = 35.44
MX = 111320 * math.cos(math.radians(LAT0)); MY = 110540

# Keep a small clearing around published spot icons so decorative trees never bury clickable parks/shops.
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spot_clearings = []
for sp in sorted(glob.glob(os.path.join(ROOT, 'data/spots/*.json'))):
    try:
        rec = json.load(open(sp))['spot']
        if rec.get('publishState') == 'published' and rec.get('position', {}).get('value'):
            lon, lat = rec['position']['value']
            # Parks get a wider clearing so their playground/plaza icon stands out cleanly in the green area.
            radius = 28 if rec.get('category') in ('park', 'walk') else 16
            spot_clearings.append((lon, lat, radius))
    except Exception:
        pass

# Keep the enlarged buildings and the authored street rows clear of the greenery icons.
house_clearances = {0: 22, 1: 22, 2: 22, 5: 24, 6: 24, 7: 24, 8: 20}
houses_path = os.path.join(ROOT, 'apps/web/public/data/houses.geojson')
if os.path.exists(houses_path):
    try:
        for hf in json.load(open(houses_path)).get('features', []):
            v = hf.get('properties', {}).get('v')
            if v in house_clearances:
                lon, lat = hf['geometry']['coordinates']
                spot_clearings.append((lon, lat, house_clearances[v]))
    except Exception:
        pass

def near_spot(x, y):
    return any(math.hypot((x - sx) * MX, (y - sy) * MY) < r for sx, sy, r in spot_clearings)

def near_edge(ring, x, y, margin):
    for (ax, ay), (bx, by) in zip(ring, ring[1:]):
        dx, dy = (bx - ax) * MX, (by - ay) * MY
        length_sq = dx * dx + dy * dy
        if length_sq:
            px, py = (x - ax) * MX, (y - ay) * MY
            t = min(1, max(0, (px * dx + py * dy) / length_sq))
            if math.hypot(px - t * dx, py - t * dy) < margin:
                return True
    return False

def ring_contains(ring, x, y):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi:
            inside = not inside
        j = i
    return inside

def polys(el):
    if el['type'] == 'way' and 'geometry' in el:
        g = [(p['lon'], p['lat']) for p in el['geometry']]
        if len(g) > 3 and g[0] == g[-1]:
            yield [g], []
    elif el['type'] == 'relation':
        outers, inners = [], []
        for m in el.get('members', []):
            if 'geometry' not in m: continue
            g = [(p['lon'], p['lat']) for p in m['geometry']]
            (inners if m.get('role') == 'inner' else outers).append(g)
        # outer ways may be split; only use closed ones
        closed = [g for g in outers if len(g) > 3 and g[0] == g[-1]]
        if closed:
            yield closed, [g for g in inners if len(g) > 3 and g[0] == g[-1]]

rng = random.Random(20261201)
water = []
if len(sys.argv) > 3:
    for el in json.load(open(sys.argv[3]))['elements']:
        t = el.get('tags', {})
        if el['type'] == 'way' and (t.get('natural') == 'water' or t.get('landuse') == 'reservoir') and 'geometry' in el:
            g = [(q['lon'], q['lat']) for q in el['geometry']]
            if len(g) > 3: water.append(g)
def in_water(x, y): return any(ring_contains(w, x, y) for w in water)
feats = []
for el in d['elements']:
    t = el.get('tags', {})
    kind = t.get('leisure') or t.get('landuse') or t.get('natural')
    if el['type'] == 'node' and kind == 'tree':
        feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [el['lon'], el['lat']]},
                      'properties': {'v': rng.choice([0, 1]), 's': 1.0}})
        continue
    if kind == 'tree_row' and 'geometry' in el:
        g = el['geometry']
        for a, b in zip(g, g[1:]):
            dist = math.hypot((b['lon'] - a['lon']) * MX, (b['lat'] - a['lat']) * MY)
            slots = max(1, int(dist // 18))
            for k in range(slots):
                f = k / slots
                feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [a['lon'] + (b['lon'] - a['lon']) * f, a['lat'] + (b['lat'] - a['lat']) * f]},
                              'properties': {'v': rng.choice([0, 1]), 's': 0.9}})
        continue
    if kind in ('golf_course', 'playground'): continue
    # Green fill represents the canopy. Sparse symbols give it texture without filling the screen with ink.
    spacing = {'wood': 50, 'forest': 50, 'scrub': 44, 'park': 36, 'garden': 32, 'recreation_ground': 46, 'grass': 50}.get(kind)
    if not spacing: continue
    for outers, inners in polys(el):
        for ring in outers:
            xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
            area_bbox = (max(xs) - min(xs)) * MX * (max(ys) - min(ys)) * MY
            if area_bbox < 250: continue
            sx = spacing / MX; sy = spacing / MY
            y = min(ys) + sy / 2
            row = 0
            while y < max(ys):
                x = min(xs) + (sx / 2 if row % 2 else 0)
                while x < max(xs):
                    jx = x + rng.uniform(-0.35, 0.35) * sx; jy = y + rng.uniform(-0.35, 0.35) * sy
                    if ring_contains(ring, jx, jy) and not any(ring_contains(h, jx, jy) for h in inners):
                        # Measure against the whole boundary, including internal road corridors.
                        edge_ok = not near_edge(ring, jx, jy, 6) and not any(near_edge(h, jx, jy, 6) for h in inners)
                        if edge_ok:
                            feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [round(jx, 6), round(jy, 6)]},
                                          'properties': {'v': rng.choice([0, 0, 0, 1, 1, 1, 3, 0, 1, 2, 3]) if kind != 'park' else rng.choice([0, 0, 1, 1, 0, 3, 2, 0, 1, 3]), 's': round(rng.uniform(0.7, 1.25), 1)}})
                    x += sx
                y += sy; row += 1

feats = [f for f in feats if not any(check(*f['geometry']['coordinates']) for check in (in_water, near_spot, in_sunstage))]
json.dump({'type': 'FeatureCollection', 'attribution': '© OpenStreetMap contributors (ODbL). Tree positions are schematic decoration inside OSM green areas, not surveyed trees.',
           'features': feats}, open(out, 'w'), separators=(',', ':'))
print(len(feats), 'trees')
