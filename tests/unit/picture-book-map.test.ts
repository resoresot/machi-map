import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { iconScale, mapSpotName, spriteCssPx, WIDE_KODOMO_ASSET, WIDE_KODOMO_ZOOM_STOPS } from '../../apps/web/src/map/bubbles';
import { fixedPinDiameter, FIXED_STREET_IDS } from '../../apps/web/src/map/spot-anchors';
import { spotFloor } from '../../apps/web/src/lib/spot-floors';
import { METRES_PER_LAT, METRES_PER_LON, STATION_BUILDINGS } from '../../apps/web/src/map/station-buildings';
import { HOUSE_ICON_SIZE, houseSpritePx } from '../../apps/web/src/map/houses';
import type { HousePoints } from '../../apps/web/src/map/building-mesh';
import { isStaleCheck } from '../../apps/web/src/lib/hours';
import { seasonalAssetId } from '../../apps/web/src/lib/season';
import { AMENITY_FILTERS, hasAmenity } from '../../apps/web/src/lib/catalog';
import type { PublicSpot } from '@machi/domain';
import { createPropertyExpression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const houses: HousePoints = read('apps/web/public/data/houses.geojson');
const assigned = read('data/assign.json');

function gapFromRoad([lon, lat]: number[], a: { lon: number; lat: number }, b: { lon: number; lat: number }) {
  const dx = (b.lon - a.lon) * METRES_PER_LON, dy = (b.lat - a.lat) * METRES_PER_LAT;
  const x = (lon - a.lon) * METRES_PER_LON, y = (lat - a.lat) * METRES_PER_LAT;
  const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - dx * t, y - dy * t);
}

describe('picture-book map', () => {
  it('keeps generated houses off the south station parking and the Shiki rail portal', () => {
    const clear = (lon: number, lat: number, radius: number) => houses.features.every(({ geometry, properties }) => {
      const [x, y] = geometry.coordinates;
      return !properties.lod || Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) > radius;
    });
    expect(clear(139.52230, 35.43889, 13)).toBe(true);
    expect(clear(139.5228886, 35.441875, 6)).toBe(true);
  });

  it('uses the same physical width for a house in wide and close views', () => {
    const result = createPropertyExpression(HOUSE_ICON_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
    if (result.result !== 'success') throw new Error(JSON.stringify(result.value));
    for (const zoom of [14.5, 15.5, 15.75, 16, 16.5, 17, 19.4, 20]) {
      for (const v of [5, 6, 7, 9]) {
        const width = result.value.evaluate({ zoom }, { type: 1, properties: { w: 13, v, lod: 'coarse' } }) * 64;
        expect(width).toBeCloseTo(houseSpritePx(v === 5 ? 11.05 : v === 6 || v === 7 ? 14.56 : 13.000293333333333, zoom));
      }
    }
  });

  it('keeps the fixed edge anchor while adjusting the picture size', () => {
    const point = {x: -30, y: 50};
    expect(fixedPinDiameter(point, [{x: -20, y: 50}])).toBe(12);
    expect(point).toEqual({x: -30, y: 50});
  });

  it('orders the verified street shops south to north and preserves their individual coordinates', () => {
    const positions = ['restaurant-r', 'cafe-curry-hygge', 'totaru-tei'].map((id) =>
      JSON.parse(readFileSync(`data/spots/${id}.json`, 'utf8')).spot.position.value);
    expect(positions).toEqual([[139.525459, 35.443695], [139.525472, 35.443784], [139.525519, 35.443881]]);
    const ids = [...FIXED_STREET_IDS];
    expect(ids).toEqual(['restaurant-r', 'cafe-curry-hygge', 'totaru-tei']);
    expect(fixedPinDiameter({x: 45, y: 80}, [{x: 48, y: 107}])).toBeLessThan(27);
    expect(fixedPinDiameter({x: 45, y: 80}, [{x: 48, y: 140}])).toBe(42);
    // Research data stays in the development repository; compare with it only where it exists.
    const STAGING = 'data/staging/spots_verified.json';
    const staging = existsSync(STAGING) ? read(STAGING) as { id: string; position: { value: number[] } }[] : null;
    for (const [i, id] of ids.entries()) {
      expect(assigned.position[id].value).toEqual(positions[i]);
      if (staging) expect(staging.find((row) => row.id === id)?.position.value).toEqual(positions[i]);
    }
    expect(assigned.position['restaurant-r']).toMatchObject({ sourceType: 'official', precision: 'approx' });
    expect(assigned.position['cafe-curry-hygge'].evidenceUrl).toMatch(/\/7574575762$/);
    expect(assigned.position['totaru-tei'].evidenceUrl).toMatch(/\/7574575759$/);
  });

  it('splits PRADO and AMNIS into their own surveyed outlines', () => {
    expect(STATION_BUILDINGS.find(({ name }) => name === 'PRADO')?.parts).toHaveLength(1);
    expect(STATION_BUILDINGS.find(({ name }) => name === 'AMNIS')?.osmId).toBe(810480583);
  });

  it('scales artwork with ground distance between the overview and the legibility cap', () => {
    for (const [z, px] of [[11.5,21], [14.5,23.30769], [15,23.69231], [15.4,24], [16,36.3772], [16.4,48], [16.65,56], [17.4,56], [18,56], [19.4,56], [20,56]]) {
      expect(spriteCssPx(z)).toBeCloseTo(px);
    }
    const [, fullZoom] = WIDE_KODOMO_ZOOM_STOPS;
    expect(spriteCssPx(fullZoom - 1, WIDE_KODOMO_ASSET)).toBeCloseTo(spriteCssPx(fullZoom) / 2);
    expect(spriteCssPx(20, WIDE_KODOMO_ASSET)).toBeCloseTo(spriteCssPx(20));
  });

  it('uses 55 percent of the previous playground width', () => {
    expect(iconScale('kodomo-shizen-koen', 'park', WIDE_KODOMO_ASSET)).toBeCloseTo(1.1);
  });

  it('covers surveyed and unmapped lots with a lower symbol count at the overview zoom', () => {
    const detail = houses.features.filter(({ properties }) => properties.lod === 'detail');
    const medium = houses.features.filter(({ properties }) => properties.lod === 'medium');
    const coarse = houses.features.filter(({ properties }) => properties.lod === 'coarse');
    const osm = read('data/raw/osm/buildings_20261202.json').elements as { id: number; tags?: { building?: string } }[];
    const footprintIds = new Set(osm.filter((way) => way.tags?.building === 'house').map(({ id }) => id));
    expect(detail.filter(({ properties }) => footprintIds.has(properties.osm ?? -1)).length).toBeGreaterThan(2900);
    expect(detail.filter(({ properties }) => !properties.osm).length).toBeGreaterThan(500);
    expect(medium.length).toBeLessThan(detail.length);
    expect(coarse.length).toBeLessThan(medium.length);
    const coverage = (features: HousePoints['features']) => features.reduce((sum, { properties }) => sum + properties.w! ** 2, 0);
    expect(coverage(coarse) / coverage(detail)).toBeGreaterThan(0.8);
    expect(houseSpritePx(19, 17.4) / houseSpritePx(19, 16.4)).toBeCloseTo(2);
    expect(new Set(detail.map(({ properties }) => properties.v)).size).toBe(18);
  });

  it('keeps all house tiers out of surveyed roads', () => {
    const roads = read('data/raw/osm/roads_20261204.json').elements as {
      tags: { highway: string }; geometry: { lon: number; lat: number }[];
    }[];
    const spans = roads.flatMap(({ tags, geometry }) => geometry.slice(1).map((b, i) =>
      ({ a: geometry[i], b, radius: tags.highway === 'tertiary' ? 6 : 3.7 }))).filter(({ a, b }) => a.lat !== b.lat || a.lon !== b.lon);
    let minGap = Infinity;
    for (const { geometry, properties } of houses.features) {
      if (!properties.lod) continue;
      const [lon, lat] = geometry.coordinates;
      for (const { a, b, radius } of spans) {
        if (lon < Math.min(a.lon, b.lon) - 0.0005 || lon > Math.max(a.lon, b.lon) + 0.0005 ||
          lat < Math.min(a.lat, b.lat) - 0.0005 || lat > Math.max(a.lat, b.lat) + 0.0005) continue;
        minGap = Math.min(minGap, gapFromRoad(geometry.coordinates, a, b) - radius - properties.w! / 2);
      }
    }
    expect(minGap).toBeGreaterThan(0.2);
  });

  it('keeps the residential area north of the old survey edge visible at every tile zoom', () => {
    const north = houses.features.filter(({ geometry }) => {
      const [lon, lat] = geometry.coordinates;
      return lon >= 139.515 && lon <= 139.530 && lat >= 35.4473 && lat <= 35.4515;
    });
    for (const lod of ['detail', 'medium', 'coarse']) {
      expect(north.filter(({ properties }) => properties.lod === lod).length, lod).toBeGreaterThan(20);
    }
  });

  it('fills a northern block where the mapped footprints have no specific building type', () => {
    const block = houses.features.filter(({ geometry }) => {
      const [lon, lat] = geometry.coordinates;
      return Math.abs(lon - 139.52153) < 0.00048 && Math.abs(lat - 35.44910) < 0.00040;
    });
    for (const lod of ['detail', 'medium', 'coarse']) {
      expect(block.filter(({ properties }) => properties.lod === lod).length, lod).toBeGreaterThan(2);
    }
  });

  it('keeps the four surveyed residential rows north of Sugodai Park visible at every zoom', () => {
    const streets = houses.features.filter(({ geometry }) => {
      const [lon, lat] = geometry.coordinates;
      return lon >= 139.5219 && lon <= 139.52545 && lat >= 35.44565 && lat <= 35.44655;
    });
    for (const [lod, count] of [['detail', 50], ['medium', 18], ['coarse', 8]] as const) {
      expect(streets.filter(({ properties }) => properties.lod === lod).length, lod).toBeGreaterThanOrEqual(count);
    }
    expect(streets.filter(({ properties }) => properties.lod === 'detail' && properties.osm).length).toBeGreaterThanOrEqual(50);
  });

  it('keeps every residential symbol wide enough to read without putting a house in a narrow gap', () => {
    for (const [lod, minimum] of [['detail', 9], ['medium', 11], ['coarse', 14]] as const) {
      const widths = houses.features.filter(({ properties }) => properties.lod === lod &&
        properties.v !== 6 && properties.v !== 7).map(({ properties }) => properties.w!);
      expect(Math.min(...widths), lod).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('keeps the larger house across the east road from Gyomu Super at its surveyed position', () => {
    for (const lod of ['coarse', 'medium', 'detail']) {
      const house = houses.features.find(({ properties }) => properties.lod === lod && properties.osm === 1119349880);
      expect(house?.geometry.coordinates, lod).toEqual([139.5263588, 35.4468784]);
      expect(house?.properties.w, lod).toBeGreaterThanOrEqual(18);
    }
  });

  it('accepts a continuous house width expression in the map style', () => {
    const base = read('apps/web/public/style/ryokuen.json');
    base.sources.houses = { type: 'vector', tiles: ['/data/scenery/house-tiles/{z}/{x}/{y}.pbf'] };
    base.layers.push({ id: 'test-houses', type: 'symbol', source: 'houses', 'source-layer': 'houses',
      layout: { 'icon-size': HOUSE_ICON_SIZE, 'icon-image': 'deco.house.p01.v1' } });
    expect(validateStyleMin(base)).toEqual([]);
  });

  it('keeps detached-home illustrations outside the whole Sun Stage estate', () => {
    const grounds = read('packages/map-style/sunstage-grounds.json');
    const [[first, ...points]]: number[][][] =
      grounds.features.find(({ properties }: { properties: { kind: string } }) => properties.kind === 'estate-boundary').geometry.coordinates;
    const lines = [first, ...points];
    const isInside = ([x, y]: number[]) => points.reduce((inside, [lon, lat], index) => {
      const [a, b] = lines[index];
      return (lat > y) !== (b > y) && x < (a - lon) * (y - lat) / (b - lat) + lon ? !inside : inside;
    }, false);
    expect(houses.features.filter(({ geometry, properties }) => properties.lod && isInside(geometry.coordinates))).toHaveLength(0);
  });

  it('reads the three published second-floor facilities from the same floor data', () => {
    const floors = read('data/floors.json');
    for (const id of ['mitocha-ryokuentoshi', 'pikkoro-hiroba', 'ryokuen-kouryu-center']) {
      expect(spotFloor(floors, id)).toBe(2);
    }
    expect(spotFloor(floors, 'unknown')).toBe(0);
  });

  it('uses the familiar title for the cookie workshop', () => {
    expect(mapSpotName('piglet5-cookie', 'クッキー工房piglet')).toBe('クッキー工房');
  });

  it('keeps the approved storefronts and train as bases for the seasonal illustrations', () => {
    const approved = read('assets/source/approved.json');
    for (const [id, asset] of [
      ['duemani', 'shop.duemani.v1'], ['restaurant-r', 'shop.restaurant-r.v1'], ['ryokuentoshi-station', 'landmark.station.train.v1'],
    ]) {
      expect(assigned.sprite[id]).toBe(asset);
      expect(read(`data/spots/${id}.json`).spot.mapAssetId).toBe(asset);
      expect(approved[asset]).toBe('2026-12-04');
      expect(seasonalAssetId(asset, 'normal')).toBe(asset);
      expect(seasonalAssetId(asset, 'christmas')).toBe(`${asset}.christmas`);
    }
  });

  it('pairs the revised shop pictures with winter editions and keeps Watts out of publication', () => {
    for (const [id, asset] of [
      ['kfc-ryokuentoshi', 'shop.kfc.chicken.v2'],
      ['lawson-izumi-ryokuen-4', 'shop.convenience.lawson.books.v2'],
      ['patisserie-la-verdure', 'shop.verdure.facade-cake.v1'],
      ['le-jardin-du-vert', 'shop.duvert.roof-bread.v2'],
      ['anella-cafe-ryokuentoshi', 'shop.anella.dog-cat-coffee.v2'],
      ['torisho-ryokuentoshi', 'shop.food.yakitori.v1'],
    ]) {
      expect(assigned.sprite[id]).toBe(asset);
      expect(read(`data/spots/${id}.json`).spot.mapAssetId).toBe(asset);
      expect(seasonalAssetId(asset, 'normal')).toBe(asset);
      expect(seasonalAssetId(asset, 'christmas')).toBe(`${asset}.christmas`);
    }
    const id = 'watts-with-ryokuentoshi';
    expect(assigned.withdrawn[id]).toBeTruthy();
    expect(read(`data/spots/${id}.json`).spot.publishState).toBe('withdrawn');
  });

  it('flags a check only after 90 days, including places with no published URL', () => {
    const now = Date.parse('2026-12-04T00:00:00Z');
    expect(isStaleCheck('2026-09-05', now)).toBe(false);
    expect(isStaleCheck('2026-09-04', now)).toBe(true);
    expect(isStaleCheck(null, now)).toBe(false);
  });

  it('limits the toilet filter to public toilets while keeping diaper_change on shops', () => {
    expect(AMENITY_FILTERS.find((f) => f.key === 'toilet')?.label).toBe('公衆トイレ');
    const spot = (category: PublicSpot['category'], amenities: PublicSpot['amenities']) =>
      ({ category, amenities } as PublicSpot);
    expect(hasAmenity(spot('park', [{ key: 'toilet', value: 'yes' }]), 'toilet')).toBe(true);
    expect(hasAmenity(spot('walk', [{ key: 'toilet', value: 'yes' }]), 'toilet')).toBe(true);
    expect(hasAmenity(spot('station', [{ key: 'toilet', value: 'yes' }]), 'toilet')).toBe(false);
    expect(hasAmenity(spot('cafe', [{ key: 'toilet', value: 'conditional' }]), 'toilet')).toBe(false);
    expect(hasAmenity(spot('bakery', [{ key: 'toilet', value: 'conditional' }]), 'toilet')).toBe(false);
    expect(hasAmenity(spot('food', [{ key: 'diaper_change', value: 'yes' }]), 'diaper_change')).toBe(true);
    expect(hasAmenity(spot('park', [{ key: 'diaper_change', value: 'conditional' }]), 'diaper_change')).toBe(false);
  });
});
