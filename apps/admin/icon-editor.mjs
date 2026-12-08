import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const PORT = 5329;
const LOOPBACK = '127.0.0.1';
const appFile = (name) => new URL(name, import.meta.url);
const maplibre = new URL('./', import.meta.resolve('maplibre-gl'));
const staticFiles = new Map([
  ['/', [appFile('icon-editor.html'), 'text/html; charset=utf-8']],
  ['/icon-editor.css', [appFile('icon-editor.css'), 'text/css; charset=utf-8']],
  ['/icon-editor-ui.mjs', [appFile('icon-editor-ui.mjs'), 'text/javascript; charset=utf-8']],
  ['/style/ryokuen.json', [appFile('../web/public/style/ryokuen.json'), 'application/json; charset=utf-8']],
  ...['maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'].map((file) => [
    `/maplibre/${file}`,
    [new URL(file, maplibre), file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8'],
  ]),
]);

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

async function loadPublicRelease(publicOrigin) {
  async function load(path) {
    const res = await fetch(`${publicOrigin}${path}`, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error('public release unavailable');
    return res.json();
  }
  const manifest = await load('/releases/current.json');
  if (!/^releases\/[a-z\d-]+\/release\.json$/i.test(manifest.snapshotPath)) throw new Error('invalid release snapshot');
  return load(`/${manifest.snapshotPath}`);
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

async function readFloorData() {
  return JSON.parse(await readFile(appFile('../../data/floors.json'), 'utf8'));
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

  return createServer({ requestTimeout: 15000 }, async (req, res) => {
    const reply = (status, type, data) => { res.writeHead(status, { ...headers, 'content-type': type }); res.end(data); };
    const json = (status, data) => reply(status, 'application/json; charset=utf-8', JSON.stringify(data));
    if (!isOwnerRequest(req, url, tailscaleLogin)) return json(403, { error: 'アクセスを許可できません。' });
    const path = req.url.split('?', 1)[0];

    try {
      if (req.method === 'GET' && staticFiles.has(path)) {
        const [file, type] = staticFiles.get(path);
        return reply(200, type, await readFile(file));
      }
      if (req.method === 'GET' && path === '/api/editor-state') {
        const [release, placements, floors] = await Promise.all([readPublicRelease(), readPublishedPlacements(), readFloors()]);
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
        const release = await readPublicRelease();
        const result = await mutateTreeDataset(body.dataset, body, release.region.sourceBounds);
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
