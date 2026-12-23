// release:prepare — validate the editorial data and build an immutable public snapshot.
// usage: tsx scripts/release-prepare.ts [--region <id>] [--preview] [--no-activate]
//   --region <id> region config in config/regions/<id>.json (default: ryokuentoshi)
//   --preview     allow assets whose rights are not yet approved (local preview only; release marked preview)
//   --no-activate build the snapshot but do not switch releases/current.json
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Evidence, Feature, Manifest, Release, Spot, type PublicAsset, type PublicFeature, type PublicSpot } from '../packages/domain/src/index.ts';
import { GROUPS } from '../apps/web/src/lib/catalog.ts';
import { XMAS_ASSET_MAP } from '../apps/web/src/lib/season.ts';
import { HIGASHITAYA_VIEWPOINT, SCENIC_FEATURE_ID } from '../apps/web/src/lib/scenic-viewpoint.ts';
import { HOUSE_ASSET_IDS } from '../apps/web/src/map/houses.ts';
import { CAR_ASSET_IDS, EXTRA_MANSION_ASSET_IDS, NURSERY_SCHOOL_ASSET_IDS } from '../apps/web/src/map/parking-cars.ts';
import { LANDMARK_BUILDING_ASSET_IDS } from '../apps/web/src/map/landmark-buildings.ts';
import { WINTER_SHIKI_IDS } from '../apps/web/src/map/shiki-corridor.ts';
import { SCENERY_IDS, WINTER_TREE_IDS } from '../apps/web/src/map/scenery.ts';

const ROOT = process.env.MACHI_ROOT ?? join(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const args = new Set(argv);
const regionFlagIdx = argv.indexOf('--region');
const REGION_ID = (regionFlagIdx >= 0 && argv[regionFlagIdx + 1]) || process.env.MACHI_REGION || 'ryokuentoshi';
const PREVIEW = args.has('--preview');
const errors: string[] = [];
const warn: string[] = [];
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

const region = readJson(join(ROOT, `config/regions/${REGION_ID}.json`));
const SpotFile = z.object({ spot: Spot.extend({ publishNote: z.string().optional() }), evidence: z.array(Evidence), featureHint: z.array(z.string()).optional() });
const files = readdirSync(join(ROOT, 'data/spots')).filter((f) => f.endsWith('.json')).sort();
const spots: z.infer<typeof SpotFile>[] = [];
for (const f of files) {
  const r = SpotFile.safeParse(readJson(join(ROOT, 'data/spots', f)));
  if (!r.success) { errors.push(`${f}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`); continue; }
  if (r.data.spot.id + '.json' !== f) errors.push(`${f}: id/file mismatch`);
  if (/^(fixture|test|mock|sample)-/.test(r.data.spot.id)) errors.push(`${f}: fixture id must not be released`);
  if (r.data.spot.regionId !== region.id) continue;
  spots.push(r.data);
}
const assetsManifest = readJson(join(ROOT, 'assets/rights/manifest.json')).assets as (PublicAsset & { approvedAt: string | null; rightsStatus: string })[];
const assetMap = new Map(assetsManifest.map((a) => [a.id, a]));
// preview only: while new designs are still being generated, borrow the previous design (reported as a warning)
if (PREVIEW) for (const a of [...assetMap.values()]) {
  const v3 = a.id.replace(/\.v[12]$/, '.v3');
  if (v3 !== a.id && !assetMap.has(v3)) { assetMap.set(v3, { ...a, id: v3 }); warn.push(`preview: ${v3} borrowed from ${a.id}`); }
}
if (PREVIEW && !assetMap.has('landmark.station.v1') && assetMap.has('public.facility.v1')) assetMap.set('landmark.station.v1', { ...assetMap.get('public.facility.v1')!, id: 'landmark.station.v1' });
if (PREVIEW && !assetMap.has('public.post.v3') && assetMap.has('public.facility.v1')) assetMap.set('public.post.v3', { ...assetMap.get('public.facility.v1')!, id: 'public.post.v3' });

// ---------- publish rules (要件 6/7, 設計 5.2) ----------
const published: PublicSpot[] = [];
const excluded: { id: string; reason: string }[] = [];
const evLabel = (e: z.infer<typeof Evidence>) => {
  if (e.sourceType === 'osm') return { label: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' };
  if (!e.url) return { label: e.sourceType === 'field' ? '現地確認' : '編集部確認', url: null };
  const host = new URL(e.url).hostname.replace(/^www\./, '');
  const known: [string, string][] = [
    ['pamatoco.city.yokohama.lg.jp', '横浜市パマトコ'],
    ['city.yokohama.lg.jp', '横浜市'],
    ['blog.sotetsu-re.co.jp', '相鉄線に乗ろう‼'],
    ['sotetsu-re.co.jp', '相鉄不動産'],
    ['sotetsu-life.com', '相鉄ライフ'],
    ['sotetsu.co.jp', '相鉄'],
    ['location.sevenbank.co.jp', 'セブン銀行'],
    ['maps.lawsonbank.jp', 'ローソン銀行'],
    ['nichimen.or.jp', '日本麺類業団体連合会'],
    ['mapion.co.jp', 'マピオン電話帳'],
    ['map.yahoo.co.jp', 'Yahoo!マップ'],
    ['homes.co.jp', 'LIFULL HOME’S'],
    ['itp.ne.jp', 'iタウンページ'],
    ['lawson.co.jp', 'ローソン'],
    ['msearch.gsi.go.jp', '国土地理院 住所検索'],
  ];
  const hit = known.find(([h]) => host === h || host.endsWith('.' + h));
  return { label: hit ? hit[1] : e.sourceType === 'other' ? '参考資料' : '公式サイト', url: e.url };
};
for (const { spot: s, evidence } of spots) {
  const why = (r: string) => excluded.push({ id: s.id, reason: r });
  if (s.publishState !== 'published') { why(`publishState=${s.publishState}${s.publishNote ? ` (${s.publishNote})` : ''}`); continue; }
  if (s.name.state !== 'verified' || !s.name.value) { why('name not verified'); continue; }
  if (s.position.state !== 'verified' || !s.position.value) { why('position not verified'); continue; }
  if (!['operating'].includes(s.businessState.value ?? '') && !['park', 'walk', 'station', 'public'].includes(s.category)) { why(`businessState=${s.businessState.value}`); continue; }
  const evIds = new Set(evidence.map((e) => e.id));
  for (const [k, f] of Object.entries({ name: s.name, position: s.position, address: s.address, hours: s.hours, phone: s.phone, officialUrl: s.officialUrl, shortNote: s.shortNote, tagline: s.tagline, description: s.description })) {
    if (f.value != null && f.state === 'verified' && !f.evidenceIds.length) errors.push(`${s.id}.${k}: verified value without evidence`);
    for (const id of f.evidenceIds) if (!evIds.has(id)) errors.push(`${s.id}.${k}: unknown evidence ${id}`);
  }
  if (evidence.some((e) => e.rightsStatus !== 'allowed')) { why('evidence rights not allowed'); continue; }
  if (evidence.some((e) => e.url && /tabelog|hotpepper|retty|gnavi|google\.(com|co\.jp)\/maps/.test(e.url))) errors.push(`${s.id}: prohibited evidence source`);
  const asset = assetMap.get(s.mapAssetId);
  if (!asset) { errors.push(`${s.id}: map asset ${s.mapAssetId} missing`); continue; }
  if (!asset.approvedAt && !PREVIEW) errors.push(`${s.id}: asset ${s.mapAssetId} rights not approved`);
  const v = <T,>(f: { value: T | null; state: string }) => (f.state === 'verified' ? f.value : null);
  const amenities = s.amenities
    .filter((a) => (a.value === 'yes' || a.value === 'no' || a.value === 'conditional') && a.evidenceIds.length > 0)
    .flatMap((a) => {
      const e = evidence.find((x) => x.id === a.evidenceIds[0]);
      if (!e) { errors.push(`${s.id}.amenities.${a.key}: unknown evidence ${a.evidenceIds[0]}`); return []; }
      return [{ key: a.key, value: a.value as 'yes' | 'no' | 'conditional', note: a.note ?? null, checkedAt: a.checkedAt, source: evLabel(e).label }];
    });
  const seen = new Set<string>();
  const sources = evidence.map((e) => ({ ...evLabel(e), checkedAt: e.checkedAt, license: e.license })).filter((x) => (seen.has(x.label + x.url) ? false : (seen.add(x.label + x.url), true)));
  const checkedDates = [s.name, s.position, s.hours].map((f) => f.checkedAt).filter(Boolean) as string[];
  published.push({
    id: s.id, name: s.name.value, kana: s.kana, category: s.category, tags: s.tags,
    position: s.position.value, positionPrecision: s.positionPrecision, entrance: v(s.entrance),
    address: v(s.address), phone: v(s.phone), officialUrl: v(s.officialUrl), hours: v(s.hours), hoursCheckedAt: s.hours.value ? s.hours.checkedAt : null,
    businessState: s.businessState.value ?? 'unknown', shortNote: v(s.shortNote), tagline: v(s.tagline), description: v(s.description), amenities,
    mapAssetId: s.mapAssetId, assetIsGeneric: asset.isGeneric, priority: s.priority, minZoom: s.minZoom, updatedAt: s.updatedAt,
    checkedAt: checkedDates.sort().at(-1) ?? null, sources,
  });
}

// ---------- build-time thinning: a spot appears only from a zoom where it keeps ~40px from higher-priority ones ----------
const mpp = (z: number, lat: number) => (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
const dM = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110540);
const order = [...published].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
const placed: PublicSpot[] = [];
const groupKey = (s: PublicSpot) => `${s.position[0].toFixed(5)},${s.position[1].toFixed(5)}`;
for (const s of order) {
  let z = s.minZoom;
  const sameBuilding = placed.find((p) => groupKey(p) === groupKey(s));
  if (sameBuilding) { s.minZoom = Math.max(z, sameBuilding.minZoom); placed.push(s); continue; } // shown via the building's place list
  while (z < 18.4 && placed.some((p) => p.minZoom <= z && groupKey(p) !== groupKey(s) && dM(p.position, s.position) < 28 * mpp(z, s.position[1]))) z += 0.3;
  s.minZoom = Math.round(z * 10) / 10;
  placed.push(s);
}

// ---------- features ----------
const pubIds = new Set(published.map((s) => s.id));
const features: PublicFeature[] = [];
for (const f of readdirSync(join(ROOT, 'data/features')).filter((x) => x.endsWith('.json')).sort()) {
  const r = Feature.safeParse(readJson(join(ROOT, 'data/features', f)));
  if (!r.success) { errors.push(`feature ${f}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`); continue; }
  const x = r.data;
  if (x.regionId !== region.id) continue;
  if (x.publishState !== 'published') continue;
  const ids = x.spotIds.filter((id) => pubIds.has(id));
  const dropped = x.spotIds.filter((id) => !pubIds.has(id));
  if (dropped.length) warn.push(`feature ${x.id}: dropped unpublished spots ${dropped.join(',')}`);
  if (ids.length < 2) { warn.push(`feature ${x.id}: fewer than 2 spots → not published`); continue; }
  const a = assetMap.get(x.assetId);
  if (a && !a.approvedAt && !PREVIEW) errors.push(`feature ${x.id}: asset ${x.assetId} rights not approved`);
  features.push({ id: x.id, title: x.title, kicker: x.kicker, summary: x.summary, spotIds: ids, spotNotes: Object.fromEntries(Object.entries(x.spotNotes).filter(([k]) => ids.includes(k))), assetId: a ? x.assetId : '', checkedAt: x.checkedAt });
}

// ---------- assets actually referenced ----------
const used = new Set<string>([...published.map((s) => s.mapAssetId), ...features.map((f) => f.assetId).filter(Boolean),
  ...SCENERY_IDS, ...WINTER_TREE_IDS, ...WINTER_SHIKI_IDS, ...HOUSE_ASSET_IDS, ...CAR_ASSET_IDS, ...EXTRA_MANSION_ASSET_IDS, ...NURSERY_SCHOOL_ASSET_IDS, ...LANDMARK_BUILDING_ASSET_IDS, ...Object.values(XMAS_ASSET_MAP), ...GROUPS.flatMap(({ icon }) => icon ? [icon] : []),
  'deco.tree.xmas.pine.v1', 'deco.tree.xmas.shrub.v1', 'deco.train.v1',
  'ui.header.town.v1', 'ui.header.town.christmas.v1', 'ui.empty.favorites.v1', 'ui.icon.v1']);
if (features.some((f) => f.id === SCENIC_FEATURE_ID && f.spotIds.includes(HIGASHITAYA_VIEWPOINT.spotId))) {
  used.add(HIGASHITAYA_VIEWPOINT.assetId);
}
const assets: PublicAsset[] = [];
for (const id of used) {
  const a = assetMap.get(id);
  if (!a) { warn.push(`asset ${id} not built yet`); continue; }
  if (!a.approvedAt && !PREVIEW) { errors.push(`asset ${id} rights not approved`); continue; }
  assets.push({ id: a.id, url: a.url, url2x: a.url2x, detailUrl: a.detailUrl, ...(a.iconUrl ? { iconUrl: a.iconUrl } : {}), width: a.width, height: a.height, pixelRatio: a.pixelRatio, anchor: 'bottom', isGeneric: a.isGeneric, kind: a.kind });
  for (const u of [a.url, a.url2x, a.detailUrl, a.iconUrl]) if (u && !existsSync(join(ROOT, 'apps/web/public', u))) errors.push(`asset file missing: ${u}`);
}

if (errors.length) { console.error('RELEASE BLOCKED\n- ' + errors.join('\n- ')); process.exit(1); }

const publishedAt = new Date().toISOString();
const attribution = [
  { label: '© OpenStreetMap contributors（地図データ・一部の位置、ODbL）', url: 'https://www.openstreetmap.org/copyright' },
  { label: 'OpenFreeMap（地図タイル配信）', url: 'https://openfreemap.org/' },
  { label: '© OpenMapTiles（タイルスキーマ）', url: 'https://www.openmaptiles.org/' },
  { label: '国土地理院 住所検索（一部スポットの位置の目安）', url: 'https://msearch.gsi.go.jp/' },
];
const body = { schemaVersion: 1 as const, region: { id: region.id, name: region.name, center: region.center, sourceBounds: region.sourceBounds, radiusM: region.radiusM, camera: region.camera },
  spots: published.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)), features, assets: assets.sort((a, b) => a.id.localeCompare(b.id)), attribution };
const contentHash = createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 10);
const releaseId = `${publishedAt.slice(0, 10).replace(/-/g, '')}-${contentHash}${PREVIEW ? '-preview' : ''}`;
const release = Release.parse({ ...body, releaseId, publishedAt });
const text = JSON.stringify(release);
const sha = createHash('sha256').update(text).digest('hex');
const relDir = join(ROOT, 'apps/web/public/releases', releaseId);
mkdirSync(relDir, { recursive: true });
writeFileSync(join(relDir, 'release.json'), text);
const manifest = Manifest.parse({ schemaVersion: 1, releaseId, regionId: region.id, publishedAt, snapshotPath: `releases/${releaseId}/release.json`, snapshotSha256: sha,
  counts: { spots: release.spots.length, features: release.features.length, assets: release.assets.length } });
writeFileSync(join(relDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
// keep the editorial copy + report for history/rollback
const hist = join(ROOT, 'data/releases', releaseId);
mkdirSync(hist, { recursive: true });
writeFileSync(join(hist, 'manifest.json'), JSON.stringify(manifest, null, 1));
writeFileSync(join(hist, 'report.json'), JSON.stringify({ releaseId, preview: PREVIEW, counts: manifest.counts, excluded, warnings: warn,
  byCategory: Object.fromEntries([...new Set(release.spots.map((s) => s.category))].map((c) => [c, release.spots.filter((s) => s.category === c).length])) }, null, 1));
if (!PREVIEW) {
  // preview snapshots never ship: remove them from the public folder once a real release exists
  for (const d of readdirSync(join(ROOT, 'apps/web/public/releases'))) if (d.endsWith('-preview')) rmSync(join(ROOT, 'apps/web/public/releases', d), { recursive: true, force: true });
}
if (!args.has('--no-activate')) {
  // current.json is switched last, after every file of the release exists (no half-new release)
  writeFileSync(join(ROOT, 'apps/web/public/releases/current.json'), JSON.stringify(manifest, null, 1));
}
console.log(JSON.stringify({ releaseId, counts: manifest.counts, excluded: excluded.length, warnings: warn }, null, 1));
