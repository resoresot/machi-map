import { LANDMARK_BUILDING_FEATURES, landmarkBuildingIcon } from '../../apps/web/src/map/landmark-buildings';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { hiddenSpotIds, spotPriority, nearbyTitle, sunStageScale } from '../../apps/web/src/map/spot-collisions';
import { facilityTagPoint, facilityTagY, facilityAt, facilityFootprints } from '../../apps/web/src/map/facility-tags';
import { bindSpotInteractions } from '../../apps/web/src/map/spot-interactions';

const art = (id: string, x: number, y = 0, w = 30, h = 30, building?: string) =>
  ({ id, x, y, w, h, building });

describe('map spot collisions', () => {
  it('hides the rear artwork at exactly one third of its own area', () => {
    expect(hiddenSpotIds([art('rear', 0), art('front', 20.1)], null)).toEqual(new Set());
    expect(hiddenSpotIds([art('rear', 0), art('front', 20)], null)).toEqual(new Set(['rear']));
    expect(hiddenSpotIds([art('rear', 0), art('front', 0, 0, 8, 80)], null)).toEqual(new Set());
  });

  it('applies DOM paint order and lets only visible foreground artwork cover the rear', () => {
    expect(hiddenSpotIds([art('rear', 0), art('middle', 16), art('front', 32)], null)).toEqual(new Set(['middle']));
    expect(hiddenSpotIds([art('rear', 0), art('front', 10)], 'rear')).toEqual(new Set());
  });

  it('shows the rear artwork again when the projected position separates at another bearing or zoom', () => {
    const markers = (bearing: number, zoomScale: number) => {
      const angle = bearing * Math.PI / 180;
      return [art('rear', 0), art('front', Math.cos(angle) * 36 * zoomScale, Math.sin(angle) * 18 * zoomScale)];
    };
    expect(hiddenSpotIds(markers(90, 1), null)).toEqual(new Set(['rear']));
    expect(hiddenSpotIds(markers(0, 1), null)).toEqual(new Set());
    expect(hiddenSpotIds(markers(90, 2), null)).toEqual(new Set());
  });

  it('finds the reviewed school, nursery building and nursery yard polygons', () => {
    const campus = JSON.parse(readFileSync('apps/web/public/data/campus_buildings.geojson', 'utf8'));
    const footprints = facilityFootprints(campus);
    expect(footprints).toHaveLength(campus.features.length + 3);
    expect(facilityAt(footprints, [139.52596168, 35.43616102])).toMatchObject({
      title: 'フェリス女学院大学', subtitle: '緑園キャンパス',
    });
    expect(facilityAt(footprints, [139.52630468, 35.44433662])).toMatchObject({
      title: '横浜市立緑園学園', subtitle: '義務教育学校',
    });
    expect(facilityAt(footprints, [139.52666907, 35.44014516])?.title).toBe('緑園なえば保育園 本園');
    expect(facilityAt(footprints, [139.52676188, 35.44004713])?.title).toBe('緑園なえば保育園');
    expect(facilityAt(footprints, [139.52420622, 35.44968144])?.title).toBe('柏保育園');
    expect(facilityAt(footprints, [139.5129469, 35.4349955])?.title).toBe('横浜ルンビニー保育園');
    expect(facilityAt(footprints, [139.530, 35.435])).toBeNull();
  });

  it('picks a facility on otherwise empty map ground and gives visible spots priority', () => {
    const facility = { title: '柏保育園', subtitle: '保育園', position: [139.524, 35.449] as [number, number] };
    const onFacility = vi.fn();
    const onSelect = vi.fn();
    const pick = bindSpotInteractions({ on: vi.fn() } as never, () => ({
      artwork: [art('park', 0)], onSelect, onFacility,
      findFacility: (x) => x < 100 ? facility : null,
    }));
    pick(40, 10);
    expect(onFacility).toHaveBeenLastCalledWith(facility);
    expect(onSelect).toHaveBeenLastCalledWith(null);
    pick(10, 10);
    expect(onFacility).toHaveBeenLastCalledWith(null);
    expect(onSelect).toHaveBeenLastCalledWith('park', undefined);
    pick(110, 10);
    expect(onFacility).toHaveBeenLastCalledWith(null);
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('offers hidden candidates on drawn overlap and on a displayed marker in their building', () => {
    const onSelect = vi.fn();
    const onSelectMany = vi.fn();
    const map = { on: vi.fn() };
    const pick = bindSpotInteractions(map as never, () => ({
      artwork: [art('rear', 0), art('front', 20), art('tenant', 65, 0, 30, 30, 'a'), art('shop', 85, 0, 30, 30, 'a')],
      hidden: new Set(['rear', 'tenant']), onSelect, onSelectMany,
    }));
    pick(25, 10);
    expect(onSelectMany).toHaveBeenLastCalledWith(['front', 'rear']);
    pick(117, 10, 'shop');
    expect(onSelectMany).toHaveBeenLastCalledWith(['shop', 'tenant']);
    pick(0, 10);
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});

it('prefers the top painted picture over a transparent button edge and retains both hits', () => {
  const onSelect = vi.fn(), onSelectMany = vi.fn();
  const pick = bindSpotInteractions({ on: vi.fn() } as never, () => ({
    artwork: [art('shop', 0), art('station', 24)], onSelect, onSelectMany,
  }));
  pick(26, 8);
  expect(onSelectMany).toHaveBeenLastCalledWith(['station', 'shop']);
  pick(26, 8, 'shop');
  expect(onSelectMany).toHaveBeenLastCalledWith(['shop', 'station']);
  pick(33, 8, 'shop');
  expect(onSelect).toHaveBeenCalledWith('station', { direct: true });
  expect(onSelectMany).toHaveBeenCalledTimes(2);
});

it('keeps the train and animals ahead of nearby food and describes mixed lists accurately', () => {
  expect(spotPriority('ryokuentoshi-station')).toBeGreaterThan(spotPriority('bakery'));
  expect(spotPriority('anella-cafe-ryokuentoshi')).toBeGreaterThan(spotPriority('cafe'));
  expect(nearbyTitle(['bakery', 'station'])).toBe('この場所のスポット');
  expect(nearbyTitle(['public', 'food'])).toBe('この場所のスポット');
  expect(nearbyTitle(['cafe', 'food'])).toBe('この場所のお店');
});

it('preserves full tower height from overview through close zoom', () => {
  expect(sunStageScale(16.32)).toBe(1);
  expect(sunStageScale(16.35)).toBe(1);
  expect(sunStageScale(17.5)).toBe(1);
  expect(sunStageScale(19)).toBe(1);
  expect(LANDMARK_BUILDING_FEATURES.features.find(f => f.properties.name === '相鉄ライフ緑園都市')!.properties.w).toBeLessThanOrEqual(68);
});

it('clears the roof and falls below the picture near the top edge', () => {
  expect(facilityTagY(350, 120, 600)).toBeLessThanOrEqual(230);
  expect(facilityTagY(150, 120, 600)).toBeGreaterThanOrEqual(210);
});

it('follows the tapped location horizontally and falls back to it when the picture leaves the viewport', () => {
  const viewport = { width: 390, height: 664 };
  const picture = { x: 20, y: 350, height: 120 };
  expect(facilityTagPoint({ x: 195, y: 332 }, viewport, picture)).toEqual({ x: 195, y: 230 });
  expect(facilityTagPoint({ x: 170, y: 332 }, viewport, { ...picture, x: -5 })).toEqual({ x: 170, y: 332 });
  expect(facilityTagPoint({ x: 195, y: 12 }, viewport, { ...picture, y: -5 })).toEqual({ x: 195, y: 68 });
  expect(facilityTagPoint({ x: -5, y: 332 }, viewport, picture)).toEqual({ x: -300, y: -100 });
});

it('uses a filtered overview and the full illustration on approach', () => {
  const icon = landmarkBuildingIcon({ hasImage: () => true } as never);
  expect(icon[0]).toBe('step');
  expect(icon[2]).toContain('building.sotetsu-life.v1:medium');
  expect(icon[4]).toContain('building.sotetsu-life.v1');
});
