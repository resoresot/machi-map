import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';

const PORT = 5329;
const LOOPBACK = '127.0.0.1';
const appFile = (name) => new URL(name, import.meta.url);
const maplibre = new URL('./', import.meta.resolve('maplibre-gl'));
const staticFiles = new Map([
  ['/', [appFile('icon-editor.html'), 'text/html; charset=utf-8', 'no-store']],
  ['/icon-editor.css', [appFile('icon-editor.css'), 'text/css; charset=utf-8', 'private, no-cache']],
  ['/icon-editor-ui.mjs', [appFile('icon-editor-ui.mjs'), 'text/javascript; charset=utf-8', 'private, no-cache']],
  ['/style/ryokuen.json', [appFile('../web/public/style/ryokuen.json'), 'application/json; charset=utf-8', 'private, no-cache']],
  ...['maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'].map((file) => [
    `/maplibre/${file}`,
    [new URL(file, maplibre), file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'private, max-age=86400'],
  ]),
]);

const staticCache = new Map();

function pickEncoding(req) {
  const accept = req.headers['accept-encoding'] || '';
  if (accept.includes('br')) return 'br';
  if (accept.includes('gzip')) return 'gzip';
  return null;
}

function compressBuffer(buf, encoding) {
  if (encoding === 'br') {
    return brotliCompressSync(buf, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } });
  }
  if (encoding === 'gzip') {
    return gzipSync(buf, { level: 6 });
  }
  return buf;
}

async function loadStaticAsset(path, file) {
  const st = await stat(file);
  const cached = staticCache.get(path);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached;
  const raw = await readFile(file);
  const entry = {
    mtimeMs: st.mtimeMs,
    size: st.size,
    etag: `W/"${st.size}-${Math.floor(st.mtimeMs)}"`,
    raw,
    br: null,
    gzip: null,
  };
  staticCache.set(path, entry);
  return entry;
}

const GEN_DIR = appFile('../../assets/source/gen/');
const AERIAL_DIR = appFile('../../assets/source/aerial/');
const PUB_SPRITES_DIR = appFile('../../assets/public/sprites/');
const SPOTS_DIR = appFile('../../data/spots/');
const GENERATED_FILE = 'z_20261211_loose.png';

const SAMPLE_SOFT_ITEMS = [
  ['deco.mansion.wide.v1', '新マンション: 横長4階（サンステージ以外用）'],
  ['deco.mansion.lshape.v1', '新マンション: L字4階（サンステージ以外用）'],
  ['deco.mansion.low.v1', '新マンション: 低層3階（サンステージ以外用）'],
  ['deco.car.blue.v1', '新アイテム: 水色の車（駐車場用）'],
  ['deco.car.red.v1', '新アイテム: 赤い車（駐車場用）'],
  ['deco.car.yellow.v1', '新アイテム: 黄色い車（駐車場用）'],
  ['deco.car.white.v1', '新アイテム: 白い車（駐車場用）'],
  ['deco.nursery.naeba.v1', '新保育園: 緑園なえば保育園 本園'],
  ['deco.nursery.naeba-baby.v1', '新保育園: 緑園なえば保育園 あかちゃんのいえ'],
  ['deco.nursery.shogakukan.v1', '新保育園: 小学館アカデミーりょくえんとし保育園'],
  ['deco.nursery.kashiwa.v1', '新保育園: 柏保育園'],
  ['deco.nursery.rumbiny.v1', '新保育園: 横浜ルンビニー保育園'],
  ['deco.school.ferris.v1', '新学校: フェリス女学院大学'],
  ['deco.school.ryokuen-gakuen.v1', '新学校: 横浜市立緑園学園'],
];

function generatedCategory(id) {
  if (id.startsWith('deco.car.')) return 'car';
  if (id.startsWith('deco.house.') || id.startsWith('deco.mansion.')) return 'house';
  if (id.startsWith('deco.tree.')) return 'tree';
  if (id.startsWith('shop.')) return 'shop';
  return 'spot';
}

let spotNamesCache = null;

async function readSpotNamesByAsset() {
  try {
    const dirStat = await stat(SPOTS_DIR);
    if (spotNamesCache && spotNamesCache.mtimeMs === dirStat.mtimeMs && (Date.now() - spotNamesCache.checkedAt) < 30000) {
      return spotNamesCache.map;
    }
    const files = (await readdir(SPOTS_DIR)).filter((f) => f.endsWith('.json'));
    const parsedList = await Promise.all(
      files.map((file) => readFile(new URL(file, SPOTS_DIR), 'utf8').then((text) => JSON.parse(text)).catch(() => null)),
    );
    const map = new Map();
    for (const parsed of parsedList) {
      const spot = parsed?.spot;
      if (spot?.publishState !== 'published' || !spot?.mapAssetId) continue;
      const name = spot?.name?.value;
      if (!name) continue;
      const list = map.get(spot.mapAssetId) ?? [];
      list.push(name);
      map.set(spot.mapAssetId, list);
    }
    spotNamesCache = { mtimeMs: dirStat.mtimeMs, checkedAt: Date.now(), map };
    return map;
  } catch {
    return new Map();
  }
}

const ACTIVE_HOUSE_IDS = [
  'deco.house.a.v2', 'deco.house.b.v2', 'deco.house.c.v2',
  ...Array.from({ length: 12 }, (_, i) => `deco.house.p${String(i + 1).padStart(2, '0')}.v1`),
  'deco.mansion.v2', 'deco.house.redtile.v1', 'deco.house.brick.v1',
];
const ACTIVE_TREE_IDS = [
  'deco.tree.round.v2', 'deco.tree.tall.v2', 'deco.tree.sakura.v2',
  'deco.tree.shrub.v2', 'deco.tree.street.v1',
];

async function latestGenFile(id) {
  try {
    const files = (await readdir(new URL(`${id}/`, GEN_DIR))).filter((f) => f.endsWith('.png')).sort();
    return files.at(-1) ?? null;
  } catch {
    return null;
  }
}

async function safeMtime(fileUrl) {
  try {
    return Math.floor((await stat(fileUrl)).mtimeMs);
  } catch {
    return 0;
  }
}

async function resolveGeneratedImageTarget(id, { wantThumb = false, wantCut = false } = {}) {
  if (wantThumb) {
    for (const [suffix, type] of [['@128.webp', 'image/webp'], ['@256.webp', 'image/webp'], ['.png', 'image/png']]) {
      const candidate = new URL(`${id}${suffix}`, PUB_SPRITES_DIR);
      try {
        const st = await stat(candidate);
        return { url: candidate, type, st };
      } catch { /* try next */ }
    }
    const latest = await latestGenFile(id);
    if (latest) {
      const candidate = new URL(`${id}/${latest}`, GEN_DIR);
      const st = await stat(candidate);
      return { url: candidate, type: 'image/png', st };
    }
    return null;
  }
  if (wantCut) {
    const candidate = new URL(`${id}.png`, PUB_SPRITES_DIR);
    const st = await stat(candidate);
    return { url: candidate, type: 'image/png', st };
  }
  const latest = await latestGenFile(id);
  const candidate = latest ? new URL(`${id}/${latest}`, GEN_DIR) : new URL(`${id}.png`, PUB_SPRITES_DIR);
  const st = await stat(candidate);
  return { url: candidate, type: 'image/png', st };
}

async function listGeneratedImages() {
  const [spotNames, pubFiles] = await Promise.all([
    readSpotNamesByAsset(),
    readdir(PUB_SPRITES_DIR).catch(() => []),
  ]);
  const pubSet = new Set(pubFiles);
  const sampleLabels = new Map(SAMPLE_SOFT_ITEMS);
  const activeIds = [...new Set([...SAMPLE_SOFT_ITEMS.map(([id]) => id), ...ACTIVE_HOUSE_IDS, ...ACTIVE_TREE_IDS, ...spotNames.keys()])];
  const rawItems = await Promise.all(activeIds.map(async (id) => {
    const latest = await latestGenFile(id);
    const isNew = Boolean(latest && latest.startsWith('z_20261211_loose'));
    const hasCut = pubSet.has(`${id}.png`);
    const has128 = pubSet.has(`${id}@128.webp`);
    const has256 = pubSet.has(`${id}@256.webp`);
    if (!hasCut && !latest) return null;

    const thumbTarget = has128
      ? new URL(`${id}@128.webp`, PUB_SPRITES_DIR)
      : has256
        ? new URL(`${id}@256.webp`, PUB_SPRITES_DIR)
        : hasCut
          ? new URL(`${id}.png`, PUB_SPRITES_DIR)
          : new URL(`${id}/${latest}`, GEN_DIR);
    const cutTarget = hasCut ? new URL(`${id}.png`, PUB_SPRITES_DIR) : new URL(`${id}/${latest}`, GEN_DIR);
    const rawTarget = latest ? new URL(`${id}/${latest}`, GEN_DIR) : new URL(`${id}.png`, PUB_SPRITES_DIR);

    const uniqueTargets = new Map();
    for (const u of [thumbTarget, cutTarget, rawTarget]) {
      if (!uniqueTargets.has(u.href)) uniqueTargets.set(u.href, safeMtime(u));
    }
    const [thumbVer, cutVer, rawVer] = await Promise.all([
      uniqueTargets.get(thumbTarget.href),
      uniqueTargets.get(cutTarget.href),
      uniqueTargets.get(rawTarget.href),
    ]);

    const enc = encodeURIComponent(id);
    const hasThumb = has128 || has256 || hasCut;
    return {
      id,
      category: generatedCategory(id),
      names: sampleLabels.has(id) ? [sampleLabels.get(id)] : (spotNames.get(id) ?? []),
      isNew,
      sourceFile: latest,
      hasCut,
      thumbUrl: hasThumb ? `/api/generated-image/${enc}?thumb=1&v=${thumbVer}` : `/api/generated-image/${enc}?v=${rawVer}`,
      rawUrl: `/api/generated-image/${enc}?v=${rawVer}`,
      cutUrl: hasCut ? `/api/generated-image/${enc}?cut=1&v=${cutVer}` : `/api/generated-image/${enc}?v=${rawVer}`,
    };
  }));
  const items = rawItems.filter(Boolean);
  const order = { house: 0, tree: 1, car: 2, shop: 3, spot: 4 };
  items.sort((a, b) => (order[a.category] - order[b.category]) || a.id.localeCompare(b.id));
  return items;
}

const TREE_DATASETS = new Map([
  ['arterial', { label: '幹線道路の街路樹', file: appFile('../../packages/map-style/arterial-street-trees.json'), kind: 'geojson' }],
  ['inaridani', { label: '稲荷谷の並木道', file: appFile('../../packages/map-style/inaridani-street-trees.json'), kind: 'geojson' }],
  ['station', { label: '駅前の木', file: appFile('../../packages/map-style/station-trees.json'), kind: 'geojson' }],
]);

function parseOrigin(value, label, { allowLoopbackHttp = false } = {}) {
  const url = new URL(value);
  const isLoopback = url.protocol === 'http:' && (url.hostname === LOOPBACK || url.hostname === 'localhost');
  if (url.origin !== value || (url.protocol !== 'https:' && !(allowLoopbackHttp && isLoopback))) {
    throw new Error(`${label} requires an exact HTTPS origin${allowLoopbackHttp ? ' or loopback HTTP origin' : ''}`);
  }
  return url;
}

const PUBLIC_RELEASE_TTL_MS = 30000;
const publicReleaseCache = new Map();

async function loadPublicRelease(publicOrigin) {
  const now = Date.now();
  const cached = publicReleaseCache.get(publicOrigin);
  if (cached?.data && (now - cached.fetchedAt) < PUBLIC_RELEASE_TTL_MS) {
    return cached.data;
  }
  if (cached?.inflight) return cached.inflight;

  const inflight = (async () => {
    async function load(path) {
      const res = await fetch(`${publicOrigin}${path}`, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error('public release unavailable');
      return res.json();
    }
    const manifest = await load('/releases/current.json');
    if (!/^releases\/[a-z\d-]+\/release\.json$/i.test(manifest.snapshotPath)) throw new Error('invalid release snapshot');
    const data = await load(`/${manifest.snapshotPath}`);
    publicReleaseCache.set(publicOrigin, { data, fetchedAt: Date.now(), inflight: null });
    return data;
  })().catch((err) => {
    const current = publicReleaseCache.get(publicOrigin);
    if (current?.inflight === inflight) {
      if (current.data) current.inflight = null;
      else publicReleaseCache.delete(publicOrigin);
    }
    throw err;
  });

  publicReleaseCache.set(publicOrigin, { data: cached?.data ?? null, fetchedAt: cached?.fetchedAt ?? 0, inflight });
  return inflight;
}

const AERIAL_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function resolveLocalAerialOverlay() {
  try {
    const metaUrl = new URL('overlay.json', AERIAL_DIR);
    const meta = JSON.parse(await readFile(metaUrl, 'utf8'));
    if (typeof meta?.image !== 'string' || !/^[a-z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(meta.image)) return null;
    const ext = meta.image.slice(meta.image.lastIndexOf('.')).toLowerCase();
    const type = AERIAL_MIME[ext];
    if (!type) return null;
    let coordinates = null;
    if (Array.isArray(meta.coordinates) && meta.coordinates.length === 4
      && meta.coordinates.every((pt) => Array.isArray(pt) && pt.length === 2 && pt.every(Number.isFinite))) {
      coordinates = meta.coordinates;
    } else if (Array.isArray(meta.bounds) && meta.bounds.length === 4 && meta.bounds.every(Number.isFinite)) {
      const [w, s, e, n] = meta.bounds;
      coordinates = [[w, n], [e, n], [e, s], [w, s]];
    }
    if (!coordinates) return null;
    const imgUrl = new URL(meta.image, AERIAL_DIR);
    const st = await stat(imgUrl);
    return {
      imgUrl,
      type,
      st,
      coordinates,
      attribution: typeof meta.attribution === 'string' ? meta.attribution : 'ローカル航空写真',
    };
  } catch {
    return null;
  }
}

function isOwnerRequest(req, origin, tailscaleLogin) {
  const headers = req.headersDistinct;
  const exact = (name, value) => headers[name]?.length === 1 && headers[name][0] === value;
  const sameOrigin = req.method === 'GET' && !headers.origin || exact('origin', origin.origin);
  if (req.socket.remoteAddress !== LOOPBACK || !exact('host', origin.host) || !sameOrigin) return false;
  if (!tailscaleLogin) {
    // Local loopback mode: refuse proxied requests so it cannot be accidentally exposed without auth.
    return !headers['x-forwarded-host'] && !headers['x-forwarded-for'] && !headers['x-forwarded-proto'];
  }
  const hasAlias = Object.keys(headers).some((name) => /^tailscale-(?:user-|app-capabilities)/.test(name.replaceAll('_', '-')) && name.includes('_'));
  return !hasAlias && exact('x-forwarded-host', origin.host) &&
    exact('x-forwarded-proto', 'https') && exact('tailscale-user-login', tailscaleLogin);
}

function isPosition(value) {
  return Number.isFinite(value?.lon) && Math.abs(value.lon) <= 180 &&
    Number.isFinite(value?.lat) && Math.abs(value.lat) <= 90 && [0, 2, 3].includes(value.level);
}

function isLonLat(value) {
  return Number.isFinite(value?.lon) && Math.abs(value.lon) <= 180 &&
    Number.isFinite(value?.lat) && Math.abs(value.lat) <= 90;
}

function positionOnly({ lon, lat, level }) {
  return { lon, lat, level };
}

let floorsCache = null;

async function readFloorData() {
  const file = appFile('../../data/floors.json');
  const st = await stat(file);
  if (floorsCache && floorsCache.mtimeMs === st.mtimeMs && floorsCache.size === st.size) {
    return floorsCache.data;
  }
  const data = JSON.parse(await readFile(file, 'utf8'));
  floorsCache = { mtimeMs: st.mtimeMs, size: st.size, data };
  return data;
}

async function readNurseryYards() {
  try {
    return JSON.parse(await readFile(appFile('../../packages/map-style/nursery-yards.json'), 'utf8'));
  } catch {
    return [];
  }
}

async function readTreeDataset(key) {
  const meta = TREE_DATASETS.get(key);
  if (!meta) return null;
  const raw = JSON.parse(await readFile(meta.file, 'utf8'));
  const features = Array.isArray(raw.features) ? raw.features : [];
  return {
    key,
    label: meta.label,
    trees: features.map((f, index) => ({
      id: String(f.id ?? `${key}-${index + 1}`),
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      route: f.properties?.route ?? null,
      side: f.properties?.side ?? null,
    })),
  };
}

async function mutateTreeDataset(key, body, bounds) {
  const meta = TREE_DATASETS.get(key);
  if (!meta) return { status: 404, data: { error: '対象のデータセットが見つかりません。' } };
  const raw = JSON.parse(await readFile(meta.file, 'utf8'));
  const features = Array.isArray(raw.features) ? raw.features : [];
  const [west, south, east, north] = bounds;
  const inBounds = (lon, lat) => lon >= west && lon <= east && lat >= south && lat <= north;

  if (body.action === 'move') {
    if (typeof body.id !== 'string' || !isLonLat(body) || !inBounds(body.lon, body.lat)) {
      return { status: 400, data: { error: '移動先の座標を確認してください。' } };
    }
    const target = features.find((f, idx) => String(f.id ?? `${key}-${idx + 1}`) === body.id);
    if (!target) return { status: 404, data: { error: '選択した街路樹が見つかりません。' } };
    target.geometry.coordinates = [Number(body.lon.toFixed(7)), Number(body.lat.toFixed(7))];
  } else if (body.action === 'add') {
    if (!isLonLat(body) || !inBounds(body.lon, body.lat)) {
      return { status: 400, data: { error: '追加する座標を確認してください。' } };
    }
    const templateProps = features[0]?.properties ? { ...features[0].properties } : { v: 8, s: 1.0 };
    const newId = `custom-${key}-${Date.now()}`;
    features.push({
      type: 'Feature',
      id: newId,
      properties: templateProps,
      geometry: { type: 'Point', coordinates: [Number(body.lon.toFixed(7)), Number(body.lat.toFixed(7))] },
    });
    raw.features = features;
    await writeFile(meta.file, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
    return { status: 200, data: { addedId: newId, dataset: await readTreeDataset(key) } };
  } else if (body.action === 'delete') {
    if (typeof body.id !== 'string') return { status: 400, data: { error: '削除する街路樹を指定してください。' } };
    const next = features.filter((f, idx) => String(f.id ?? `${key}-${idx + 1}`) !== body.id);
    if (next.length === features.length) return { status: 404, data: { error: '選択した街路樹が見つかりません。' } };
    raw.features = next;
  } else {
    return { status: 400, data: { error: '不正な操作です。' } };
  }

  await writeFile(meta.file, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
  return { status: 200, data: { dataset: await readTreeDataset(key) } };
}

function initialDisplay(position, floor) {
  const point = floor?.displayAnchor?.position;
  return {
    position: Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) ? point : position,
    level: [2, 3].includes(floor?.floor) ? floor.floor : 0,
  };
}

async function readBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 4096) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

export function makeIconEditorServer({
  origin = `http://${LOOPBACK}:${PORT}`, tailscaleLogin = '', publicOrigin = `http://${LOOPBACK}:8787`,
  readPublishedPlacements, publishPlacement,
  readPublicRelease = () => loadPublicRelease(publicOrigin), readFloors = readFloorData,
}) {
  const remoteMode = Boolean(tailscaleLogin);
  if (remoteMode && !/^[^\s,]+$/.test(tailscaleLogin)) throw new Error('EDITOR_TAILSCALE_LOGIN is invalid');
  const url = parseOrigin(origin, 'EDITOR_ORIGIN', { allowLoopbackHttp: !remoteMode });
  if (!remoteMode && url.protocol !== 'http:') throw new Error('Local mode requires a loopback HTTP EDITOR_ORIGIN');
  parseOrigin(publicOrigin, 'EDITOR_PUBLIC_ORIGIN', { allowLoopbackHttp: true });
  const headers = {
    'cache-control': 'no-store',
    'content-security-policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://tiles.openfreemap.org https://cyberjapandata.gsi.go.jp; img-src 'self' data: blob: ${publicOrigin} https://cyberjapandata.gsi.go.jp; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  };

  let cachedTreeBounds = null;
  let cachedTreeBoundsAt = 0;

  return createServer({ requestTimeout: 15000 }, async (req, res) => {
    const reply = (status, type, data, extraHeaders = null) => {
      res.writeHead(status, { ...headers, 'content-type': type, ...extraHeaders });
      res.end(data);
    };
    const json = (status, data) => {
      const text = JSON.stringify(data);
      const buf = Buffer.from(text, 'utf8');
      const enc = buf.length >= 1024 ? pickEncoding(req) : null;
      if (enc) {
        return reply(status, 'application/json; charset=utf-8', compressBuffer(buf, enc), {
          'content-encoding': enc,
          vary: 'accept-encoding',
        });
      }
      return reply(status, 'application/json; charset=utf-8', buf);
    };
    if (!isOwnerRequest(req, url, tailscaleLogin)) return json(403, { error: 'アクセスを許可できません。' });
    const path = req.url.split('?', 1)[0];

    try {
      if (req.method === 'GET' && staticFiles.has(path)) {
        const [file, type, cacheControl] = staticFiles.get(path);
        const entry = await loadStaticAsset(path, file);
        const isNoStore = cacheControl === 'no-store';
        if (!isNoStore && req.headers['if-none-match'] === entry.etag) {
          res.writeHead(304, { ...headers, 'cache-control': cacheControl, etag: entry.etag, vary: 'accept-encoding' });
          res.end();
          return;
        }
        const enc = entry.raw.length >= 1024 ? pickEncoding(req) : null;
        let payload = entry.raw;
        const extra = { 'cache-control': cacheControl, vary: 'accept-encoding' };
        if (!isNoStore) extra.etag = entry.etag;
        if (enc) {
          if (!entry[enc]) entry[enc] = compressBuffer(entry.raw, enc);
          payload = entry[enc];
          extra['content-encoding'] = enc;
        }
        return reply(200, type, payload, extra);
      }
      if (req.method === 'GET' && path === '/api/editor-state') {
        const [release, placements, floors] = await Promise.all([readPublicRelease(), readPublishedPlacements(), readFloors()]);
        cachedTreeBounds = release.region.sourceBounds;
        cachedTreeBoundsAt = Date.now();
        const byId = new Map(placements.map((p) => [p.id, positionOnly(p)]));
        const assets = new Map(release.assets.map((asset) => [asset.id, asset.iconUrl]));
        return json(200, {
          publicOrigin,
          center: release.region.center,
          bounds: release.region.sourceBounds,
          spots: release.spots.map(({ id, name, kana, position, mapAssetId }) => ({
            id, name, kana, ...initialDisplay(position, floors[id]), icon: assets.get(mapAssetId), placement: byId.get(id) ?? null,
          })),
        });
      }
      if (req.method === 'GET' && path === '/api/generated-images') {
        const items = await listGeneratedImages();
        return json(200, { items });
      }
      if (req.method === 'GET' && path.startsWith('/api/generated-image/')) {
        const id = decodeURIComponent(path.slice('/api/generated-image/'.length));
        if (!/^[a-z0-9._-]+$/i.test(id)) return json(400, { error: '不正なIDです。' });
        const query = req.url.includes('?') ? new URLSearchParams(req.url.split('?', 2)[1]) : null;
        const wantThumb = query?.get('thumb') === '1';
        const wantCut = query?.get('cut') === '1';
        const hasVersion = Boolean(query?.get('v'));
        try {
          const resolved = await resolveGeneratedImageTarget(id, { wantThumb, wantCut });
          if (!resolved) return json(404, { error: '画像が見つかりません。' });
          const etag = `W/"${resolved.st.size}-${Math.floor(resolved.st.mtimeMs)}"`;
          const cacheControl = hasVersion ? 'private, max-age=3600' : 'private, no-cache';
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { ...headers, 'cache-control': cacheControl, etag });
            res.end();
            return;
          }
          return reply(200, resolved.type, await readFile(resolved.url), {
            'cache-control': cacheControl,
            etag,
          });
        } catch {
          return json(404, { error: '画像が見つかりません。' });
        }
      }
      if (req.method === 'GET' && path === '/api/aerial-overlay') {
        const local = await resolveLocalAerialOverlay();
        if (!local) return json(200, { available: false });
        const ver = Math.floor(local.st.mtimeMs);
        return json(200, {
          available: true,
          url: `/api/aerial-overlay/image?v=${ver}`,
          coordinates: local.coordinates,
          attribution: local.attribution,
        });
      }
      if (req.method === 'GET' && path === '/api/aerial-overlay/image') {
        const local = await resolveLocalAerialOverlay();
        if (!local) return json(404, { error: 'ローカル航空写真が見つかりません。' });
        const etag = `W/"${local.st.size}-${Math.floor(local.st.mtimeMs)}"`;
        const hasVersion = req.url.includes('?v=') || req.url.includes('&v=');
        const cacheControl = hasVersion ? 'private, max-age=3600' : 'private, no-cache';
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ...headers, 'cache-control': cacheControl, etag });
          res.end();
          return;
        }
        return reply(200, local.type, await readFile(local.imgUrl), {
          'cache-control': cacheControl,
          etag,
        });
      }
      if (req.method === 'GET' && path === '/api/trees') {
        const [datasets, yards] = await Promise.all([
          Promise.all([...TREE_DATASETS.keys()].map((key) => readTreeDataset(key))),
          readNurseryYards(),
        ]);
        return json(200, { datasets, yards });
      }
      if (req.method === 'POST' && path === '/api/trees') {
        if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return json(415, { error: '形式が違います。' });
        const body = await readBody(req);
        if (!body || typeof body.dataset !== 'string') return json(400, { error: 'リクエスト内容を確認してください。' });
        let bounds = cachedTreeBounds;
        if (!bounds || (Date.now() - cachedTreeBoundsAt) > 60000) {
          const release = await readPublicRelease();
          bounds = release.region.sourceBounds;
          cachedTreeBounds = bounds;
          cachedTreeBoundsAt = Date.now();
        }
        const result = await mutateTreeDataset(body.dataset, body, bounds);
        return json(result.status, result.data);
      }
      if (req.method === 'POST' && path === '/api/placements') {
        if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return json(415, { error: '公開内容の形式が違います。' });
        const body = await readBody(req);
        const resetting = body?.level === null;
        if (typeof body?.id !== 'string' || (resetting ? !isPosition(body.expected)
          : !isPosition(body) || !(body.expected === null || isPosition(body.expected)))) {
          return json(400, { error: '地図上の位置と高さを確認してください。' });
        }
        const release = await readPublicRelease();
        if (!release.spots.some(({ id }) => id === body.id)) return json(404, { error: 'このスポットは現在公開されていません。' });
        const [west, south, east, north] = release.region.sourceBounds;
        if (!resetting && (body.lon < west || body.lon > east || body.lat < south || body.lat > north)) {
          return json(400, { error: '地図の対象範囲内に置いてください。' });
        }
        const published = await publishPlacement({
          id: body.id, ...(resetting ? { level: null } : positionOnly(body)), expected: body.expected && positionOnly(body.expected),
        });
        return json(200, { placement: published === null ? null : positionOnly(published) });
      }
      return json(404, { error: 'ページが見つかりません。' });
    } catch (error) {
      if (error.status === 409) return json(409, { error: '別の操作で位置が更新されました。公開済みの位置を読み直してください。' });
      if (error.status === 404) return json(404, { error: 'このスポットは現在公開されていません。' });
      if (error.status === 400) return json(400, { error: '地図上の位置と高さを確認してください。' });
      console.error('Icon editor request failed', req.method, path, error.name);
      return json(502, { error: '公開データの状態を確認できません。公開済みの位置を読み直してください。' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readPublishedPlacements, publishPlacement } = await import('./icon-placement-publish.mjs');
  const tailscaleLogin = process.env.EDITOR_TAILSCALE_LOGIN || '';
  const origin = process.env.EDITOR_ORIGIN || `http://${LOOPBACK}:${PORT}`;
  const publicOrigin = process.env.EDITOR_PUBLIC_ORIGIN || `http://${LOOPBACK}:8787`;
  makeIconEditorServer({
    origin,
    tailscaleLogin,
    publicOrigin,
    readPublishedPlacements,
    publishPlacement,
  }).listen(PORT, LOOPBACK, () => {
    const mode = tailscaleLogin ? `tailscale (${origin})` : `local (${origin})`;
    console.log(`Icon editor listening on ${LOOPBACK}:${PORT} [${mode}]`);
  });
}
