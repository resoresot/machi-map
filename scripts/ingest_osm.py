#!/usr/bin/env python3
"""ingest (F15 P0): re-runnable OSM POI fetch for a region + diff against the previous snapshot.

usage: python3 -I scripts/ingest_osm.py --region ryokuentoshi [--as-of YYYY-MM-DD] [--dry-run]
- Overpass public instance, low frequency: exponential backoff on 429/5xx, honours Retry-After.
- Never overwrites a good snapshot with an empty/failed one (keeps the last snapshot).
- Writes data/raw/osm/osm_<date>.json (+ .meta.json with sha256, url, query, license) and
  data/staging/osm_diff_<date>.json (new / removed / changed named POIs) for human review.
  Nothing is published from here: candidates go through import → review → release.
"""
import datetime, glob, hashlib, json, os, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
def arg(name, default=None):
    return args[args.index(name) + 1] if name in args else default
region_id = arg('--region', 'ryokuentoshi')
as_of = arg('--as-of', datetime.date.today().isoformat())
region = json.load(open(f'{ROOT}/config/regions/{region_id}.json'))
w, s, e, n = region['sourceBounds']
bbox = f'{s},{w},{n},{e}'  # Overpass order: south,west,north,east
query = f"""[out:json][timeout:90];
(
  nwr["shop"]({bbox});
  nwr["amenity"~"^(cafe|restaurant|fast_food|ice_cream|library|toilets|pharmacy|community_centre|post_office|bank|townhall|clinic)$"]({bbox});
  nwr["leisure"~"^(park|playground|garden|sports_centre)$"]({bbox});
  nwr["railway"~"^(station|halt)$"]({bbox});
  nwr["highway"~"^(footway|pedestrian|path)$"]["name"]({bbox});
);
out center tags;"""
ENDPOINT = 'https://overpass-api.de/api/interpreter'
UA = 'machi-aruki-ingest/1.0 (low-frequency local research)'

def fetch():
    delay = 10
    for attempt in range(6):
        try:
            req = urllib.request.Request(ENDPOINT, data=urllib.parse.urlencode({'data': query}).encode(), headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=150) as r:
                body = r.read()
            d = json.loads(body)
            if not isinstance(d.get('elements'), list) or not d['elements']:
                raise ValueError('empty result')
            return body, d
        except urllib.error.HTTPError as ex:
            ra = ex.headers.get('Retry-After') if ex.headers else None
            wait = int(ra) if ra and ra.isdigit() else delay
            print(f'HTTP {ex.code}; retry in {wait}s', file=sys.stderr)
        except Exception as ex:  # network / json / empty
            wait = delay
            print(f'{type(ex).__name__}: {ex}; retry in {wait}s', file=sys.stderr)
        time.sleep(wait); delay = min(delay * 2, 300)
    return None, None

def key(el): return f"{el['type'][0]}{el['id']}"
def summary(el):
    t = el.get('tags', {})
    lat = el.get('lat') or el.get('center', {}).get('lat'); lon = el.get('lon') or el.get('center', {}).get('lon')
    kind = next((f'{k}={t[k]}' for k in ('railway', 'shop', 'amenity', 'leisure', 'highway') if k in t), '?')
    return {'osm': key(el), 'name': t.get('name'), 'kind': kind, 'position': [lon, lat], 'website': t.get('website'), 'opening_hours': t.get('opening_hours')}

prev_files = sorted(glob.glob(f'{ROOT}/data/raw/osm/osm_{region_id}_*.json'))
prev_files = [p for p in prev_files if not p.endswith('.meta.json')]
body, data = fetch()
if data is None:
    print(json.dumps({'ok': False, 'reason': 'overpass unavailable; kept last snapshot', 'last': os.path.basename(prev_files[-1]) if prev_files else None}, ensure_ascii=False))
    sys.exit(2)
stamp = as_of.replace('-', '')
out = f'{ROOT}/data/raw/osm/osm_{region_id}_{stamp}.json'
sha = hashlib.sha256(body).hexdigest()
if '--dry-run' not in args:
    open(out, 'wb').write(body)
    json.dump({'retrievedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'endpoint': ENDPOINT, 'query': query, 'sha256': sha,
               'osmBase': data.get('osm3s', {}).get('timestamp_osm_base'), 'license': 'ODbL-1.0 © OpenStreetMap contributors', 'count': len(data['elements'])},
              open(out.replace('.json', '.meta.json'), 'w'), ensure_ascii=False, indent=1)
new = {key(el): summary(el) for el in data['elements'] if el.get('tags', {}).get('name')}
base = [p for p in prev_files if p != out]
diff = {'asOf': as_of, 'current': os.path.basename(out), 'previous': None, 'added': [], 'removed': [], 'changed': []}
if base:
    old_d = json.load(open(base[-1]))
    old = {key(el): summary(el) for el in old_d['elements'] if el.get('tags', {}).get('name')}
    diff['previous'] = os.path.basename(base[-1])
    diff['added'] = [new[k] for k in sorted(new.keys() - old.keys())]
    diff['removed'] = [old[k] for k in sorted(old.keys() - new.keys())]  # disappearing from OSM is NOT proof of closure
    for k in sorted(new.keys() & old.keys()):
        ch = {f: [old[k][f], new[k][f]] for f in ('name', 'kind', 'website', 'opening_hours') if old[k][f] != new[k][f]}
        if ch: diff['changed'].append({'osm': k, 'changes': ch})
if '--dry-run' not in args:
    os.makedirs(f'{ROOT}/data/staging', exist_ok=True)
    json.dump(diff, open(f'{ROOT}/data/staging/osm_diff_{stamp}.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps({'ok': True, 'snapshot': os.path.basename(out), 'sha256': sha, 'named': len(new), 'added': len(diff['added']), 'removed': len(diff['removed']), 'changed': len(diff['changed'])}, ensure_ascii=False))
