import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { hiddenSpotIds } from '../../apps/web/src/map/spot-collisions';
import { facilityAt, facilityFootprints } from '../../apps/web/src/map/facility-tags';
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
    expect(onSelectMany).toHaveBeenLastCalledWith(['rear', 'front']);
    pick(117, 10, 'shop');
    expect(onSelectMany).toHaveBeenLastCalledWith(['tenant', 'shop']);
    pick(0, 10);
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});
