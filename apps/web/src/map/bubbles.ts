import winterBounds from '../lib/shop-art/winter-bounds.json';
import ordinaryBySpot from '../lib/shop-art/ordinary-by-spot.json';

type SpritePosition = {
  id: string; assetId?: string; category: string; x: number; y: number;
  spriteScale?: number; spriteOffsetY?: number; centered?: boolean; bubble?: boolean;
};
type SpriteBounds = { id: string; x: number; y: number; w: number; h: number };

/** Nicknames people use when choosing a park. The official name stays, with this in parentheses. */
export const FAMILIAR_NAME: Record<string, string> = {
  'ryokuen-shinmeidani-koen': 'ヘビ公園',
};
const MAP_NAMES: Readonly<Record<string, string>> = {
  'ren-omocha-bunko': 'おもちゃ文庫',
  'ren-kongari-kobo': 'こんがり工房',
  'piglet5-cookie': 'クッキー工房',
};

export function mapSpotName(id: string, name: string): string {
  if (MAP_NAMES[id]) return MAP_NAMES[id];
  const nick = FAMILIAR_NAME[id];
  if (!nick || name.includes(`（${nick}）`)) return name;
  return `${name}（${nick}）`;
}

/**
 * Picture size for parks, from verified area. 1 matches a neighborhood playground.
 * Sources: パマトコ notes on the spot files, and 横浜市「こども自然公園」464,118㎡.
 * Open play equipment needs more room than a solid illustration at the same zoom.
 */
export const PARK_ICON_SCALE: Record<string, number> = {
  'banana-koen': 1.15,
  'sunstage-west-train-playground': 1.15,
  'sunstage-east-swing': 1.18,
  'ryokuen-sugodai-koen': 1.05,
  'ryokuen-shinmeidani-koen': 1.08,
  'ryokuen-higashi-koen': 1.22,
  'shinbashi-tenjin-no-mori-koen': 1.32,
  'kodomo-shizen-koen': 0.7975,
};

export const WIDE_KODOMO_ASSET = 'park.kodomo.wide.v1';
export const KODOMO_SPOT_ID = 'kodomo-shizen-koen';
const WIDE_KODOMO_MIN_ZOOM = 11.5;
const WIDE_KODOMO_FULL_ZOOM = 15.4;
const ASSET_SCALE: Record<string, number> = {
  [WIDE_KODOMO_ASSET]: 1.1,
};

export function iconScale(id: string, category: string, assetId?: string, zoom?: number): number {
  const baseId = assetId && (winterArt.get(assetId)?.base ?? assetId.replace(/\.christmas$/, ''));
  const correction = assetId && baseId && assetId !== baseId ? winterScale(baseId, assetId) : 1;
  if (category !== 'park') return correction;
  const scale = correction * ((baseId && ASSET_SCALE[baseId]) || PARK_ICON_SCALE[id] || 1);
  if (zoom === undefined || baseId !== WIDE_KODOMO_ASSET) return scale;
  // Layout uses the shared sprite pixel size, so adjust the wide park relative to it.
  return scale * spriteCssPx(zoom, baseId) / spriteCssPx(zoom);
}

type IconBounds = readonly [width: number, height: number, left: number, top: number, right: number, bottom: number];
// Canvas size and exclusive alpha bounds (alpha > 0) in assets/public/sprites/*.png.
// Before the new art is built, its full canvas reserves space conservatively.
// scripts/measure_icons.py --write replaces these bounds from the built masters.
export const ICON_BOUNDS: Readonly<Record<string, IconBounds>> = {
  'scenic.inaridani-tree-lined-street.v1': [512, 512, 36, 124, 476, 512],
  'scenic.ryokuen-higashitaya-koen.v1': [512, 512, 36, 171, 476, 512],
  'scenic.shiki-north-entrance.v1': [512, 512, 36, 131, 476, 512],
  'scenic.shiki-train-plaza.v1': [512, 512, 36, 107, 476, 512],
  'shop.kfc.chicken.v1': [512, 512, 36, 89, 476, 502],
  'shop.north-plain.soft-coffee.v1': [512, 512, 46, 27, 466, 512],
  'shop.verdure.chocolate.v1': [512, 512, 73, 27, 442, 512],
  'shop.hearth.cafe.v1': [512, 512, 36, 164, 476, 512],
  'shop.kongari.bread-coffee.v1': [512, 512, 35, 149, 476, 512],
  'shop.duvert.roof-bread.v1': [512, 512, 36, 46, 489, 512],
  'shop.anella.dog-coffee.v1': [512, 512, 29, 29, 489, 512],
  'shop.duvert.roof-bread.v2': [512, 512, 36, 59, 488, 512],
  'shop.verdure.facade-cake.v1': [512, 512, 29, 112, 489, 512],
  'shop.convenience.lawson.books.v2': [512, 512, 30, 206, 476, 512],
  'shop.kfc.chicken.v2': [512, 512, 74, 27, 437, 512],
  'shop.convenience.lawson.books.v1': [512, 512, 36, 140, 488, 510],
  'shop.convenience.lawson.v2': [512, 512, 36, 148, 478, 512],
  'shop.convenience.family.v2': [512, 512, 63, 27, 443, 512],
  'shop.convenience.seven.v2': [512, 512, 36, 149, 476, 512],
  'shop.convenience.seven.v1': [512, 512, 30, 84, 489, 512],
  'shop.convenience.family.v1': [512, 512, 36, 48, 476, 512],
  'shop.convenience.lawson.v1': [512, 512, 48, 27, 475, 512],
  'shop.restaurant-r.v1': [512, 512, 34, 93, 483, 512],
  'shop.duemani.v1': [512, 512, 32, 40, 476, 512],
  'landmark.station.train.v1': [512, 512, 29, 126, 476, 511],
  'landmark.station.v1': [512, 512, 31, 117, 480, 512],
  'landmark.station.xmas.v1': [512, 512, 32, 105, 480, 512],
  'park.banana.curve.v1': [640, 480, 19, 24, 624, 480],
  'park.banana.v1': [512, 512, 28, 155, 487, 512],
  'park.dome.v1': [512, 512, 36, 231, 476, 512],
  'park.ground.v1': [512, 512, 36, 120, 476, 512],
  'park.hebi.v1': [616, 512, 11, 130, 597, 512],
  'park.higashitaya.v1': [420, 660, 7, 163, 418, 660],
  'park.higashitaya.v2': [512, 512, 15, 58, 501, 512],
  'park.inaridani.v1': [680, 512, 16, 146, 665, 512],
  'park.inaridani.v2': [720, 512, 21, 127, 708, 512],
  'park.kitanoiri.v1': [430, 680, 10, 189, 426, 680],
  'park.kodomo.scene.v1': [870, 590, 23, 214, 844, 590],
  'park.kodomo.toride.v1': [820, 615, 23, 35, 801, 615],
  'park.kodomo.wide.v1': [1200, 800, 14, 50, 1182, 800],
  'park.play.v1': [512, 512, 30, 60, 484, 512],
  'park.play.xmas.v1': [512, 512, 29, 55, 484, 512],
  'park.sugodai.tall.v1': [400, 692, 12, 196, 388, 692],
  'park.tenjin.forest.v1': [620, 530, 18, 57, 601, 530],
  'public.facility.v3': [512, 512, 29, 27, 476, 512],
  'public.facility.v4': [512, 512, 31, 41, 488, 512],
  'public.post.v3': [512, 512, 33, 27, 471, 512],
  'public.post.v4': [512, 512, 75, 27, 442, 512],
  'shop.bakery.v3': [512, 512, 48, 27, 468, 512],
  'shop.bakery.v4': [512, 512, 29, 206, 488, 512],
  'shop.bakery.xmas.v1': [512, 512, 43, 27, 473, 512],
  'shop.bakery.xmas.v2': [512, 512, 29, 164, 476, 512],
  'shop.beans.v1': [512, 512, 42, 118, 466, 512],
  'shop.cafe.v3': [512, 512, 48, 27, 469, 512],
  'shop.cafe.v4': [512, 512, 60, 27, 452, 512],
  'shop.cafe.xmas.v1': [512, 512, 55, 27, 462, 512],
  'shop.cafe.xmas.v2': [512, 512, 36, 67, 476, 512],
  'shop.cake.v3': [512, 512, 49, 27, 467, 512],
  'shop.cake.v4': [512, 512, 29, 30, 485, 512],
  'shop.cake.xmas.v1': [512, 512, 47, 27, 469, 512],
  'shop.cake.xmas.v2': [512, 512, 33, 28, 484, 512],
  'shop.convenience.v3': [512, 512, 42, 27, 475, 512],
  'shop.convenience.v4': [512, 512, 35, 27, 478, 512],
  'shop.florist.v1': [512, 512, 30, 88, 476, 512],
  'shop.florist.v2': [512, 512, 37, 27, 474, 511],
  'shop.food.men.v3': [512, 512, 52, 27, 465, 512],
  'shop.food.men.v4': [512, 512, 70, 27, 451, 512],
  'shop.food.soba.v1': [512, 512, 36, 106, 476, 512],
  'shop.food.bento.v1': [512, 512, 36, 139, 476, 512],
  'shop.food.teishoku.v1': [512, 512, 32, 153, 476, 512],
  'public.pikkoro.v1': [512, 512, 36, 160, 476, 512],
  'shop.food.wa.v3': [512, 512, 45, 27, 472, 512],
  'shop.food.wa.v4': [512, 512, 36, 129, 476, 512],
  'shop.food.yo.v3': [512, 512, 40, 27, 477, 512],
  'shop.food.yo.v4': [512, 512, 36, 135, 476, 512],
  'shop.grocery.v3': [512, 512, 29, 39, 476, 512],
  'shop.grocery.v4': [512, 512, 36, 53, 476, 512],
  'shop.pharmacy.v3': [512, 512, 40, 27, 476, 512],
  'shop.pharmacy.v4': [512, 512, 36, 70, 488, 512],
  'shop.snack.v3': [512, 512, 29, 35, 476, 512],
  'shop.snack.v4': [512, 512, 36, 199, 476, 512],
  'shop.wagashi.v1': [512, 512, 35, 27, 482, 512],
  'shop.wagashi.v2': [512, 512, 36, 162, 476, 512],
  'shop.zakka.v3': [512, 512, 37, 27, 477, 512],
  'shop.zakka.v4': [512, 512, 36, 51, 476, 512],
  'walk.path.v1': [512, 512, 34, 108, 476, 512],
  'public.toys.v1': [512, 512, 29, 144, 476, 512],
  'shop.curry.v1': [512, 512, 36, 163, 476, 512],
  'shop.cookie.v1': [512, 512, 36, 171, 476, 512],
  'shop.food.chuka.v1': [512, 512, 36, 111, 476, 512],
  'deco.playground.rail.v1': [512, 512, 29, 158, 484, 512],
  'deco.playground.swing.v1': [512, 512, 30, 162, 488, 512],
  'landmark.station.train.v1.christmas': [512, 512, 62, 77, 451, 498],
  'shop.verdure.facade-cake.v1.christmas': [512, 512, 30, 107, 482, 498],
  'walk.path.v1.christmas': [512, 512, 36, 107, 475, 498],
  'park.kodomo.wide.v1.christmas': [1200, 800, 35, 218, 1165, 787],
  'shop.duvert.roof-bread.v2.christmas': [512, 512, 34, 71, 478, 499],
  'shop.cafe.v4.christmas': [512, 512, 46, 60, 467, 498],
  'shop.north-plain.soft-coffee.v1.christmas': [512, 512, 98, 4, 415, 498],
  'shop.duemani.v1.christmas': [512, 512, 38, 36, 474, 498],
  'shop.restaurant-r.v1.christmas': [512, 512, 64, 35, 449, 498],
  'public.facility.v4.christmas': [512, 512, 16, 79, 496, 498],
  'public.toys.v1.christmas': [512, 512, 67, 86, 445, 498],
  'park.sugodai.tall.v1.christmas': [400, 692, 25, 316, 375, 678],
  'shop.hearth.cafe.v1.christmas': [512, 512, 64, 115, 448, 498],
  'park.banana.v1.christmas': [512, 512, 48, 104, 464, 498],
  'shop.curry.v1.christmas': [512, 512, 47, 145, 465, 498],
  'shop.cookie.v1.christmas': [512, 512, 70, 110, 441, 498],
  'park.tenjin.forest.v1.christmas': [620, 530, 32, 35, 588, 516],
  'shop.beans.v1.christmas': [512, 512, 56, 99, 456, 498],
  'shop.snack.v4.christmas': [512, 512, 61, 218, 451, 498],
  'shop.convenience.lawson.books.v2.christmas': [512, 512, 52, 98, 460, 498],
  'shop.kongari.bread-coffee.v1.christmas': [512, 512, 62, 104, 451, 498],
  'shop.food.chuka.v1.christmas': [512, 512, 48, 88, 463, 498],
  'shop.anella.dog-coffee.v1.christmas': [512, 512, 37, 27, 475, 498],
  'shop.food.men.v4.christmas': [512, 512, 46, 82, 466, 498],
  'shop.food.yo.v4.christmas': [512, 512, 29, 146, 483, 498],
  'shop.food.wa.v4.christmas': [512, 512, 38, 126, 474, 498],
  'park.ground.v1.christmas': [512, 512, 38, 117, 474, 498],
  'shop.wagashi.v2.christmas': [512, 512, 64, 113, 448, 498],
  'shop.convenience.seven.v2.christmas': [512, 512, 46, 133, 467, 498],
  'shop.kfc.chicken.v2.christmas': [512, 512, 61, 126, 451, 498],
  'shop.convenience.lawson.v2.christmas': [512, 512, 62, 100, 449, 498],
  'shop.florist.v2.christmas': [512, 512, 46, 7, 466, 498],
  'shop.bakery.v4.christmas': [512, 512, 58, 172, 453, 498],
  'shop.grocery.v4.christmas': [512, 512, 44, 35, 467, 498],
  'shop.food.soba.v1.christmas': [512, 512, 29, 119, 483, 498],
  'shop.food.bento.v1.christmas': [512, 512, 46, 122, 467, 498],
  'shop.food.teishoku.v1.christmas': [512, 512, 49, 132, 463, 498],
  'public.pikkoro.v1.christmas': [512, 512, 48, 141, 465, 498],
  'shop.convenience.family.v2.christmas': [512, 512, 46, 29, 466, 498],
  'shop.convenience.v4.christmas': [512, 512, 34, 45, 478, 498],
  'park.higashitaya.v2.christmas': [512, 512, 5, 57, 506, 498],
  'park.inaridani.v2.christmas': [720, 512, 28, 138, 691, 498],
  'park.kitanoiri.v1.christmas': [430, 680, 66, 244, 363, 666],
  'park.dome.v1.christmas': [512, 512, 80, 165, 432, 498],
  'park.hebi.v1.christmas': [616, 512, 53, 80, 562, 498],
  'shop.pharmacy.v4.christmas': [512, 512, 55, 29, 457, 498],
  'deco.playground.rail.v1.christmas': [512, 512, 16, 186, 496, 498],
  'deco.playground.swing.v1.christmas': [512, 512, 36, 162, 476, 498],
  'shop.cake.v4.christmas': [512, 512, 29, 45, 483, 499],
  'park.play.v1.christmas': [512, 512, 28, 74, 483, 498],
  'shop.anella.dog-cat-coffee.v2': [512, 512, 36, 143, 486, 512],
  'shop.food.yakitori.v1': [512, 512, 36, 165, 476, 512],
  'shop.anella.dog-cat-coffee.v2.christmas': [512, 512, 57, 106, 455, 498],
  'shop.food.yakitori.v1.christmas': [512, 512, 65, 114, 447, 498],
  'shop.hygge.soup-curry.v1': [512, 512, 36, 120, 484, 512],
  'shop.hygge.soup-curry.v1.christmas': [512, 512, 34, 122, 477, 498],
  'deco.playground.swing-rocker.v2': [512, 512, 34, 155, 483, 512],
  'deco.playground.swing-rocker.v2.christmas': [512, 512, 8, 193, 504, 498],
  'shop.augusta.soft-gelato.v1': [512, 512, 78, 27, 433, 512],
  'shop.augusta.soft-gelato.v1.christmas': [512, 512, 128, 4, 382, 498],
  'shop.kyuemontei.kominka-french.v1': [512, 512, 34, 77, 484, 512],
  'shop.inohanatei.kominka-washoku.v1': [512, 512, 36, 75, 476, 512],
  'shop.bosco.pasta.v1': [512, 512, 36, 186, 476, 512],
  'shop.kyuemontei.kominka-french.v1.christmas': [512, 512, 22, 103, 491, 498],
  'shop.inohanatei.kominka-washoku.v1.christmas': [512, 512, 40, 68, 473, 498],
  'shop.bosco.pasta.v1.christmas': [512, 512, 50, 166, 463, 498],
  'park.train-lookout.v1': [512, 512, 36, 65, 476, 512],
  'park.train-lookout.v1.christmas': [512, 512, 34, 69, 477, 498],
};

const SQUARE_ICON: IconBounds = [512, 512, 0, 0, 512, 512];

// Keep local WebP geometry separate from identically named release PNGs.
const winterArt = new Map<string, { base: string; bounds: IconBounds }>();
const ordinaryIds: Readonly<Record<string, string>> = ordinaryBySpot;
for (const [stem, values] of Object.entries<number[]>(winterBounds)) {
  const key = stem.replace(/\.christmas$/, '');
  const [w, h, l, t, r, b] = values;
  winterArt.set('shop-art/' + stem, { base: ordinaryIds[key] ?? key, bounds: [w, h, l, t, r, b] });
}

function iconBounds(assetId: string | undefined): IconBounds {
  return (assetId && (winterArt.get(assetId)?.bounds ?? ICON_BOUNDS[assetId])) || SQUARE_ICON;
}

function bubbleFit([width, height, left, top, right, bottom]: IconBounds) {
  return Math.min(0.82 * width / (right - left), 0.78 * height / (bottom - top));
}

function winterScale(base: string, winter: string) {
  const area = ([, , left, top, right, bottom]: IconBounds) => (right - left) * (bottom - top);
  const normalBounds = iconBounds(base);
  const winterBounds = iconBounds(winter);
  const ratio = Math.sqrt(area(winterBounds) / area(normalBounds));
  // The local paintings are fitted inside the bubble, so their stored padding
  // drops out of the visible size calculation.
  if (winterArt.has(winter)) return bubbleFit(normalBounds) / (ratio * bubbleFit(winterBounds));
  return ratio < 0.9 ? 1 / ratio : 1;
}

export function spriteAnchorY(id: string, assetId?: string) {
  if (id !== KODOMO_SPOT_ID) return 1;
  const [, height, , top, , bottom] = iconBounds(assetId);
  return (top + bottom) / (2 * height);
}

export function spriteSize(assetId: string | undefined, scale: number, spritePx: number): { w: number; h: number } {
  const [width, height] = iconBounds(assetId);
  const px = spritePx * scale / 512;
  return { w: width * px, h: height * px };
}

export function hasSpotBubble(category: string) {
  return category !== 'park' && category !== 'walk' && category !== 'station';
}

// SVG body y=6..87.5 in a 106-unit viewBox, placed 1% below the canvas top.
// Fractions are relative to the unscaled image, with transform-origin at top left.
export function bubbleImage(assetId?: string) {
  const bounds = iconBounds(assetId);
  const [width, height, left, top, right, bottom] = bounds;
  const scale = bubbleFit(bounds);
  const dx = 0.5 - scale * (left + right) / (2 * width);
  const dy = 0.4775 - scale * (top + bottom) / (2 * height);
  return { dx, dy, scale, transform: `translate(${dx * 100}%, ${dy * 100}%) scale(${scale})` };
}

export function spriteBounds(it: SpritePosition, spritePx: number): SpriteBounds {
  const [width, height, left, top, right, bottom] = iconBounds(it.assetId);
  const px = spritePx * (it.spriteScale ?? iconScale(it.id, it.category, it.assetId)) / 512;
  const { dx, dy, scale } = it.bubble ? bubbleImage(it.assetId) : { dx: 0, dy: 0, scale: 1 };
  const anchor = it.centered ? 0.5 : spriteAnchorY(it.id, it.assetId);
  return {
    id: it.id,
    x: it.x + (left * scale + (dx - 0.5) * width) * px,
    y: it.y + (it.spriteOffsetY ?? 0) + (top * scale + (dy - anchor) * height) * px,
    w: (right - left) * px * scale,
    h: (bottom - top) * px * scale,
  };
}

// Scale spot artwork smoothly with map zoom (2x per zoom level) up to a comfortable cap
// so dense spots separate cleanly when zooming in.
export const SPOT_SCALE_STOPS = [
  [11.5, 0.16], [15.4, 0.19], [16.65, 0.44], [20, 0.44],
] as const;
export const WIDE_KODOMO_ZOOM_STOPS = [
  WIDE_KODOMO_MIN_ZOOM, WIDE_KODOMO_FULL_ZOOM,
  ...SPOT_SCALE_STOPS.map(([zoom]) => zoom).filter((zoom) => zoom > WIDE_KODOMO_FULL_ZOOM),
];

const BASE_SPOT_ZOOM = 15.4;
const BASE_SPOT_PX = 24;
const MAX_SPOT_PX = 56;

export function spriteCssPx(zoom: number, assetId?: string): number {
  if (assetId === WIDE_KODOMO_ASSET && zoom < WIDE_KODOMO_FULL_ZOOM) {
    const parkZoom = Math.max(zoom, WIDE_KODOMO_MIN_ZOOM);
    return BASE_SPOT_PX * 2 ** (parkZoom - BASE_SPOT_ZOOM);
  }
  if (zoom <= BASE_SPOT_ZOOM) {
    const t = Math.max(0, Math.min(1, (zoom - 11.5) / (BASE_SPOT_ZOOM - 11.5)));
    return 21 + t * (BASE_SPOT_PX - 21);
  }
  return Math.min(MAX_SPOT_PX, BASE_SPOT_PX * 2 ** (zoom - BASE_SPOT_ZOOM));
}

type FitPadding = { top: number; left: number; right: number; bottom: number };

export function fitSpritePadding(
  spots: Pick<SpritePosition, 'id' | 'assetId' | 'category'>[],
  controls: Omit<FitPadding, 'left'>,
  fitZoom: (padding: FitPadding) => number | undefined,
): FitPadding {
  const paddingAt = (zoom: number): FitPadding => {
    const spritePx = spriteCssPx(zoom);
    let side = 0;
    let above = 0;
    let below = 0;
    for (const spot of spots) {
      const spriteScale = iconScale(spot.id, spot.category, spot.assetId, zoom);
      const picture = spriteBounds({ ...spot, x: 0, y: 0, spriteScale, bubble: hasSpotBubble(spot.category) }, spritePx);
      side = Math.max(side, Math.ceil(Math.max(-picture.x, picture.x + picture.w) + 10));
      above = Math.max(above, Math.ceil(-picture.y + 8));
      below = Math.max(below, Math.ceil(picture.y + picture.h + 8));
    }
    return { top: controls.top + above, left: side, right: controls.right + side, bottom: controls.bottom + below };
  };

  // Bigger pictures require more padding, which lowers the fit zoom. Find the smallest
  // padding that still fits the artwork at that zoom, including the wide park's earlier ramp.
  let low: number = spots.some((spot) => spot.assetId === WIDE_KODOMO_ASSET) ? WIDE_KODOMO_MIN_ZOOM : SPOT_SCALE_STOPS[0][0];
  let high: number = SPOT_SCALE_STOPS[SPOT_SCALE_STOPS.length - 1][0];
  const small = paddingAt(low);
  if ((fitZoom(small) ?? -Infinity) <= low) return small;
  const large = paddingAt(high);
  if ((fitZoom(large) ?? -Infinity) >= high) return large;
  while (high - low > 0.01) {
    const mid = (low + high) / 2;
    if ((fitZoom(paddingAt(mid)) ?? -Infinity) > mid) low = mid;
    else high = mid;
  }
  return paddingAt(high);
}
