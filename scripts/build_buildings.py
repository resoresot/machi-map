#!/usr/bin/env python3
"""Build pastel-roofed miniature building GeoJSON for central Ryokuentoshi (850m) from OSM.

Uses deterministic OSM feature IDs to assign 5 soft storybook roof colours (Fable D2-1),
compresses real heights without inventing tall towers, and excludes buildings directly
underneath published shop/landmark sprites so sprites sit flush on the ground.
Output is ODbL-derived (OpenStreetMap contributors).
usage: python3 -I scripts/build_buildings.py data/raw/osm/buildings_20261202.json apps/web/public/data/buildings.geojson
"""
import glob, json, math, os, re, sys

src, out = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAT0 = 35.44
MX = 111320 * math.cos(math.radians(LAT0))
MY = 110540

# Load published non-park spot positions so buildings right under shop sprites are omitted
spot_pts = []
for f in glob.glob(os.path.join(root, 'data/spots/*.json')):
    s = json.load(open(f))['spot']
    if s.get('publishState') != 'published':
        continue
    if s.get('category') in ('park', 'walk'):
        continue
    pos = s.get('position', {}).get('value')
    if pos:
        spot_pts.append((pos[0], pos[1]))

def parse_height(tags):
    h = tags.get('height')
    if h:
        m = re.search(r'(\d+(?:\.\d+)?)', str(h))
        if m:
            return min(12.0, max(3.6, float(m.group(1)) * 0.55))
    lv = tags.get('building:levels')
    if lv:
        m = re.search(r'(\d+(?:\.\d+)?)', str(lv))
        if m:
            return min(12.0, max(3.6, float(m.group(1)) * 1.9))
    return 4.6

def near_spot(cx, cy):
    for sx, sy in spot_pts:
        if math.hypot((cx - sx) * MX, (cy - sy) * MY) < 13.5:
            return True
    return False

d = json.load(open(src))
feats = []
skipped_under = 0
for el in d.get('elements', []):
    if el.get('type') != 'way' or 'geometry' not in el:
        continue
    g = el['geometry']
    if len(g) < 4:
        continue
    ring = [[round(p['lon'], 6), round(p['lat'], 6)] for p in g]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    cx = sum(p[0] for p in ring[:-1]) / (len(ring) - 1)
    cy = sum(p[1] for p in ring[:-1]) / (len(ring) - 1)
    if near_spot(cx, cy):
        skipped_under += 1
        continue
    eid = int(el.get('id', 0))
    # Golden-ratio hash of OSM way id -> 5 deterministic pastel roof colours
    c = int(((eid * 0.6180339887) % 1.0) * 5)
    h = round(parse_height(el.get('tags', {})), 1)
    feats.append({
        'type': 'Feature',
        'id': eid,
        'geometry': {'type': 'Polygon', 'coordinates': [ring]},
        'properties': {'c': c, 'h': h, 'hr': round(h + 0.6, 1)},
    })

os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump({
    'type': 'FeatureCollection',
    'attribution': '© OpenStreetMap contributors (ODbL).',
    'features': feats,
}, open(out, 'w'), separators=(',', ':'))
print(f'buildings={len(feats)} skipped_under_spots={skipped_under} bytes={os.path.getsize(out)}')
