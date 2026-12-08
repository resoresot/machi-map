#!/usr/bin/env python3
"""admin import: data/staging/spots_verified.json + data/assign.json → data/spots/<id>.json
Each file = {"spot": Spot (設計書5.2), "evidence": Evidence[]}. Re-runnable: an existing file keeps its
createdAt and its version only increments when the spot content actually changed (no duplicates).
usage: python3 -I scripts/import_staging.py [--as-of 2026-12-01]
"""
import datetime, hashlib, json, math, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AS_OF = sys.argv[sys.argv.index('--as-of') + 1] if '--as-of' in sys.argv else datetime.date.today().isoformat()
staging = json.load(open(f'{ROOT}/data/staging/spots_verified.json'))
assign = json.load(open(f'{ROOT}/data/assign.json'))
byid = {s['id']: s for s in staging}
STATION = (139.5218816, 35.4394435)

def dist(a, b):
    return math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians(35.44)), (a[1] - b[1]) * 110540)

def fact(v, ev, state='verified', note=None):
    f = {'value': v, 'state': state if v is not None else 'unverified', 'evidenceIds': ev if v is not None else [], 'checkedAt': AS_OF if v is not None else None}
    if note: f['note'] = note
    return f

def evidence_for(s):
    out = []
    for i, e in enumerate(s.get('evidence', [])):
        url = e.get('url') or None
        osm = url is None or 'openstreetmap' in (url or '') or 'osm' in e.get('what', '').lower()
        st = 'osm' if (url is None or 'openstreetmap.org' in (url or '')) and 'OSM' in e.get('what', '') else (
             'municipal' if url and 'city.yokohama' in url else 'official')
        out.append({'id': f"{s['id']}-e{i+1}", 'sourceType': st, 'url': url if (url or '').startswith('http') else None,
                    'sourceRecordId': (s['position'].get('source') or None) if st == 'osm' else None,
                    'retrievedAt': e.get('retrievedAt', AS_OF), 'checkedAt': e.get('retrievedAt', AS_OF),
                    'license': 'ODbL-1.0 (© OpenStreetMap contributors)' if st == 'osm' else '事実の確認のみ(文章・画像は転載しない)',
                    'evidenceNote': e.get('what', ''), 'rawHash': None, 'rightsStatus': 'allowed'})
    return out

def ev_ids_for_url(evs, url):
    ids = [e['id'] for e in evs if url and e['url'] == url]
    return ids

def min_zoom(pri):
    return 14.8 if pri >= 80 else 15.4 if pri >= 50 else 15.9 if pri >= 35 else 16.4

written = changed = 0
for s in staging:
    sid = s['id']
    evs = evidence_for(s)
    off = [e['id'] for e in evs if e['sourceType'] != 'osm']
    osm_ev = [e['id'] for e in evs if e['sourceType'] == 'osm']
    pos = s['position']
    ov = assign['position'].get(sid)
    if ov:
        if 'sameAs' in ov:
            value = byid[ov['sameAs']]['position']['value']
        else:
            value = ov['value']
        address_lookup = 'gsi' in ov['source']
        explicit_url = ov.get('evidenceUrl')
        source_type = ov.get('sourceType', 'other' if address_lookup else 'osm')
        url = explicit_url or ('https://msearch.gsi.go.jp/address-search/AddressSearch' if address_lookup else None)
        license = ('ODbL-1.0 (© OpenStreetMap contributors)' if source_type == 'osm' else
                   '国土地理院 住所検索API(位置の目安として利用)' if address_lookup else '事実の確認のみ(文章・画像は転載しない)')
        evs.append({'id': f'{sid}-pos', 'sourceType': source_type, 'url': url,
                    'sourceRecordId': ov['source'] if source_type == 'osm' and explicit_url else None,
                    'retrievedAt': AS_OF, 'checkedAt': AS_OF, 'license': license,
                    'evidenceNote': ov['source'], 'rawHash': None, 'rightsStatus': 'allowed'})
        position = fact(value, [f'{sid}-pos'], 'verified', ov['source'])
        precision = ov['precision']
    else:
        if pos['state'] != 'verified' or not pos['value']:
            print('SKIP (no position)', sid); continue
        position = fact(pos['value'], osm_ev or off, 'verified', pos.get('source'))
        precision = 'area' if (pos.get('source') or '').startswith('osm:w') else 'building'
    hours = s.get('hours') or {}
    hours_v = {'text': hours.get('text'), 'closed': hours.get('closed')} if hours.get('text') else None
    amen = []
    for a in s.get('amenities', []):
        v = a['value']
        if v not in ('yes', 'no', 'conditional', 'unknown', 'na'): v = 'unknown'
        ids = ev_ids_for_url(evs, a.get('evidenceUrl')) if v in ('yes', 'no', 'conditional') else []
        if v in ('yes', 'no', 'conditional') and not ids:
            v = 'unknown'  # no evidence → not shown (要件: 根拠なしの断定禁止)
        item = {'key': a['key'], 'value': v, 'evidenceIds': ids, 'checkedAt': AS_OF if ids else None}
        if a.get('note') and v in ('yes', 'no', 'conditional'): item['note'] = a['note']
        amen.append(item)
    pri = int(s.get('priorityHint', 30))
    draft_reason = assign['draft'].get(sid)
    spot = {
        'id': sid, 'regionId': s.get('regionId') or os.environ.get('MACHI_REGION') or 'ryokuentoshi',
        'name': fact(s['name'], off), 'kana': s.get('kana'),
        'category': s['category'], 'tags': [t for t in s.get('tags', []) if t != s['category'] and t in ('cake','bakery','cafe','food','park','walk','station','grocery','convenience','pharmacy','shop','public','toilet','other')],
        'position': position, 'positionPrecision': precision,
        'entrance': fact(None, []),
        'address': fact(s.get('address'), off), 'phone': fact(s.get('phone'), off), 'officialUrl': fact(s.get('officialUrl'), off),
        'hours': fact(hours_v, off), 'businessState': fact(s.get('businessState', 'unknown'), off),
        'shortNote': fact(s.get('shortNote'), off), 'tagline': fact(s.get('tagline', assign.get('tagline', {}).get(sid)), off), 'description': fact(s.get('description'), off),
        'amenities': amen, 'assets': [], 'mapAssetId': assign['sprite'][sid],
        'priority': pri, 'minZoom': min_zoom(pri),
        'publishState': 'draft' if draft_reason else 'published',
        'version': 1, 'createdAt': AS_OF, 'updatedAt': AS_OF,
    }
    if draft_reason: spot['publishNote'] = draft_reason
    if s.get('_draft'): spot['publishState'] = 'draft'; spot['publishNote'] = s['_draft']
    withdrawal = assign.get('withdrawn', {}).get(sid)
    if withdrawal:
        spot['publishState'] = 'withdrawn'
        spot['publishNote'] = withdrawal
    path = f'{ROOT}/data/spots/{sid}.json'
    body = {'spot': spot, 'evidence': evs, 'featureHint': s.get('featureHint', [])}
    if os.path.exists(path):
        old = json.load(open(path))
        o = dict(old['spot']); n = dict(spot)
        for k in ('version', 'createdAt', 'updatedAt'): o.pop(k, None); n.pop(k, None)
        if o == n and old['evidence'] == evs:
            continue
        spot['version'] = old['spot']['version'] + 1; spot['createdAt'] = old['spot']['createdAt']; changed += 1
    json.dump(body, open(path, 'w'), ensure_ascii=False, indent=1)
    written += 1
print(f'written={written} changed={changed} total_staging={len(staging)}')
