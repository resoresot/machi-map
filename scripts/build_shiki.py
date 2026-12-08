#!/usr/bin/env python3
"""Extract the full Shiki-no-Michi (四季の径) promenade geometry from OSM XML.
Includes the named ways plus the directly continuing unnamed pedestrian/footway
segments north to the Ryokuen 6-chome intersection (near Hard Off, ~1.0 km total).
Output is ODbL-derived (OpenStreetMap contributors).
usage: python3 -I scripts/build_shiki.py data/raw/osm/shiki_corridor_20261202.osm apps/web/public/data/shiki.geojson
"""
import json, os, sys
from pathlib import Path
import xml.etree.ElementTree as ET

SHIKI_WAY_IDS = {
    '197724678',  # 駅東口側アプローチ
    '810480562',  # 四季の径（南区間・named）
    '166701047',  # 四季の径（中区間・named）
    '166701051',  # レンガアーチ南側の階段
    '166701057',  # レンガアーチ下・南半分
    '166705841',  # レンガアーチ下・北半分
    '166705843',  # レンガアーチ北側の階段
    '166705855',  # 連続遊歩道（中北区間）
    '166705871',  # 連続歩行者専用道路
    '166705845',  # 北区間〜緑園6丁目交差点（ハードオフ付近）
}
UNDERPASS_WAY_IDS = {'166701057', '166705841'}
# The promenade takes over above the railway here. The OSM name currently
# also covers the station-side approach, which has a different role on the map.
CORRIDOR = Path(__file__).resolve().parents[1] / 'packages/map-style/shiki-corridor.json'
PORTAL_LATITUDE = json.loads(CORRIDOR.read_text(encoding='utf-8'))['railPortal']['coordinate'][1]


def promenade_segments(way, coords):
    if way == '197724678':
        return [(int(way), coords, True)]
    if way != '810480562':
        return [(int(way), coords, False)]
    for index, (a, b) in enumerate(zip(coords, coords[1:])):
        if a[1] <= PORTAL_LATITUDE < b[1]:
            t = (PORTAL_LATITUDE - a[1]) / (b[1] - a[1])
            split = [round(a[0] + t * (b[0] - a[0]), 7), PORTAL_LATITUDE]
            return [(int(way), coords[:index + 1] + [split], True),
                    (way + '-promenade', [split] + coords[index + 1:], False)]
    raise ValueError('Rail portal does not cross the station approach')

src, out = sys.argv[1], sys.argv[2]
root = ET.parse(src).getroot()
nodes = {n.attrib['id']: [float(n.attrib['lon']), float(n.attrib['lat'])] for n in root.findall('node')}

feats = []
for w in root.findall('way'):
    wid = w.attrib['id']
    if wid in SHIKI_WAY_IDS:
        coords = [nodes[nd.attrib['ref']] for nd in w.findall('nd') if nd.attrib['ref'] in nodes]
        if len(coords) >= 2:
            for feature_id, segment, approach in promenade_segments(wid, coords):
                feats.append({
                    'type': 'Feature',
                    'id': feature_id,
                    'geometry': {'type': 'LineString', 'coordinates': segment},
                    'properties': {
                        'name': '四季の径への連絡路' if approach else '四季の径',
                        'approach': approach,
                        'underpass': wid in UNDERPASS_WAY_IDS,
                        'steps': w.find("tag[@k='highway'][@v='steps']") is not None,
                    },
                })

os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump({
    'type': 'FeatureCollection',
    'attribution': '© OpenStreetMap contributors (ODbL).',
    'features': feats,
}, open(out, 'w'), separators=(',', ':'))
print(f'shiki_ways={len(feats)} bytes={os.path.getsize(out)}')
