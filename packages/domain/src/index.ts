// Domain contract (全体設計書 5.2). Editorial source of truth lives in data/spots/*.json and is
// validated with these schemas; the public release is an allow-list projection of it.
import { z } from 'zod';

export const CATEGORIES = ['cake', 'bakery', 'cafe', 'food', 'park', 'walk', 'station', 'grocery', 'convenience', 'pharmacy', 'shop', 'public', 'toilet', 'other'] as const;
export const Category = z.enum(CATEGORIES);
export type Category = z.infer<typeof Category>;

export const FactState = z.enum(['verified', 'unverified', 'conflict', 'stale']);
export const AmenityValue = z.enum(['yes', 'no', 'conditional', 'unknown', 'na']);
export const BusinessState = z.enum(['operating', 'temporarily_closed', 'closed', 'unknown']);
export const PublishState = z.enum(['draft', 'review', 'approved', 'published', 'withdrawn']);
export const AMENITY_KEYS = ['stroller', 'highchair', 'kids_menu', 'nursing_room', 'diaper_change', 'toilet', 'playground', 'parking', 'step_free', 'shade'] as const;
export const AmenityKey = z.enum(AMENITY_KEYS);

const lng = z.number().min(122).max(154);
const lat = z.number().min(20).max(46);
export const Point = z.tuple([lng, lat]);
export type Point = z.infer<typeof Point>;
export const IconPlacement = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  lon: lng,
  lat,
  level: z.union([z.literal(0), z.literal(2), z.literal(3)]),
});
export type IconPlacement = z.infer<typeof IconPlacement>;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/);
const httpUrl = z.string().url().refine((u) => /^https?:\/\//.test(u), 'http(s) only');

export const Evidence = z.object({
  id: z.string().min(1),
  sourceType: z.enum(['osm', 'overture', 'municipal', 'official', 'owner', 'field', 'other']),
  url: httpUrl.nullable(),
  sourceRecordId: z.string().nullable(),
  retrievedAt: isoDate,
  checkedAt: isoDate.nullable(),
  license: z.string().min(1),
  evidenceNote: z.string(),
  rawHash: z.string().nullable(),
  rightsStatus: z.enum(['allowed', 'restricted', 'unknown']),
});
export type Evidence = z.infer<typeof Evidence>;

export const fact = <T extends z.ZodTypeAny>(t: T) =>
  z.object({ value: t.nullable(), state: FactState, evidenceIds: z.array(z.string()), checkedAt: isoDate.nullable(), note: z.string().optional() });

export const Amenity = z.object({ key: AmenityKey, value: AmenityValue, evidenceIds: z.array(z.string()), checkedAt: isoDate.nullable(), note: z.string().optional() });
export type Amenity = z.infer<typeof Amenity>;

export const HoursValue = z.object({ text: z.string().nullable(), closed: z.string().nullable() });

export const Spot = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  regionId: z.string(),
  name: fact(z.string().min(1)),
  kana: z.string().nullable(),
  category: Category,
  tags: z.array(Category),
  position: fact(Point),
  positionPrecision: z.enum(['entrance', 'building', 'area', 'approx']),
  entrance: fact(Point),
  address: fact(z.string()),
  phone: fact(z.string()),
  officialUrl: fact(httpUrl),
  hours: fact(HoursValue),
  businessState: fact(BusinessState),
  shortNote: fact(z.string().max(24)),
  tagline: fact(z.string().max(12)),
  description: fact(z.string().max(120)),
  amenities: z.array(Amenity),
  assets: z.array(z.string()),
  mapAssetId: z.string(),
  priority: z.number().int().min(0).max(100),
  minZoom: z.number().min(10).max(20),
  publishState: PublishState,
  version: z.number().int().min(1),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type Spot = z.infer<typeof Spot>;

export const Feature = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  regionId: z.string(),
  title: z.string().min(1).max(30),
  kicker: z.string().max(30),
  summary: z.string().min(1).max(160),
  spotIds: z.array(z.string()).min(1),
  spotNotes: z.record(z.string(), z.string().max(60)).default({}),
  assetId: z.string(),
  evidenceIds: z.array(z.string()),
  checkedAt: isoDate,
  publishState: PublishState,
  version: z.number().int().min(1),
});
export type Feature = z.infer<typeof Feature>;

// ---------- public release (allow-list projection) ----------
export const PublicAmenity = z.object({ key: AmenityKey, value: z.enum(['yes', 'no', 'conditional']), note: z.string().nullable(), checkedAt: isoDate.nullable(), source: z.string() });
export const PublicSpot = z.object({
  id: z.string(),
  name: z.string(),
  kana: z.string().nullable(),
  category: Category,
  tags: z.array(Category),
  position: Point,
  positionPrecision: z.enum(['entrance', 'building', 'area', 'approx']),
  entrance: Point.nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  officialUrl: httpUrl.nullable(),
  hours: HoursValue.nullable(),
  hoursCheckedAt: isoDate.nullable(),
  businessState: BusinessState,
  shortNote: z.string().nullable(),
  tagline: z.string().max(12).nullable(),
  description: z.string().nullable(),
  amenities: z.array(PublicAmenity),
  mapAssetId: z.string(),
  assetIsGeneric: z.boolean(),
  priority: z.number(),
  minZoom: z.number(),
  updatedAt: isoDate,
  checkedAt: isoDate.nullable(),
  sources: z.array(z.object({ label: z.string(), url: httpUrl.nullable(), checkedAt: isoDate.nullable(), license: z.string() })),
});
export type PublicSpot = z.infer<typeof PublicSpot>;

export const PublicFeature = z.object({ id: z.string(), title: z.string(), kicker: z.string(), summary: z.string(), spotIds: z.array(z.string()).min(2), spotNotes: z.record(z.string(), z.string()), assetId: z.string(), checkedAt: isoDate });
export type PublicFeature = z.infer<typeof PublicFeature>;

export const PublicAsset = z.object({ id: z.string(), url: z.string(), url2x: z.string(), detailUrl: z.string(), iconUrl: z.string().optional(), width: z.number(), height: z.number(), pixelRatio: z.number(), anchor: z.literal('bottom'), isGeneric: z.boolean(), kind: z.enum(['building', 'tree', 'ui', 'landmark']) });
export type PublicAsset = z.infer<typeof PublicAsset>;

export const Region = z.object({ id: z.string(), name: z.string(), center: Point, sourceBounds: z.tuple([lng, lat, lng, lat]), radiusM: z.number(), camera: z.object({ zoom: z.number(), pitch: z.number(), bearing: z.number(), minZoom: z.number(), maxZoom: z.number(), home: Point.optional() }) });

export const Release = z.object({
  schemaVersion: z.literal(1),
  releaseId: z.string(),
  publishedAt: z.string(),
  region: Region,
  spots: z.array(PublicSpot),
  features: z.array(PublicFeature),
  assets: z.array(PublicAsset),
  attribution: z.array(z.object({ label: z.string(), url: httpUrl })),
});
export type Release = z.infer<typeof Release>;

export const Manifest = z.object({
  schemaVersion: z.literal(1), releaseId: z.string(), regionId: z.string(), publishedAt: z.string(),
  snapshotPath: z.string(), snapshotSha256: z.string().regex(/^[0-9a-f]{64}$/), counts: z.object({ spots: z.number(), features: z.number(), assets: z.number() }),
});
export type Manifest = z.infer<typeof Manifest>;

export const CATEGORY_LABEL: Record<Category, string> = {
  cake: 'ケーキ・焼き菓子', bakery: 'パン', cafe: 'カフェ', food: 'ごはん', park: '公園', walk: '散歩道', station: '駅',
  grocery: 'スーパー', convenience: 'コンビニ', pharmacy: 'ドラッグストア・薬局', shop: 'お店', public: '公共施設', toilet: 'トイレ', other: 'スポット',
};
export const AMENITY_LABEL: Record<z.infer<typeof AmenityKey>, string> = {
  stroller: 'ベビーカー', highchair: 'キッズチェア', kids_menu: 'キッズメニュー', nursing_room: '授乳室', diaper_change: 'おむつ替え台',
  toilet: 'トイレ', playground: '遊具', parking: '駐車場', step_free: '段差なし', shade: '日陰',
};

/** Normalise for search: NFKC, lower, katakana→hiragana, strip spaces/dots. */
export function normalizeForSearch(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s・･.\-ー〜~]/g, '');
}
