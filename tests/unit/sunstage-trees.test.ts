import { describe, expect, it } from 'vitest';
import { createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import { LANDMARK_TREES, LANDMARK_TREE_SIZE, SUNSTAGE_TREES, landmarkTreeClearance } from '../../apps/web/src/map/landmark-trees';
import { shikiTreeClearance } from '../../apps/web/src/map/shiki-corridor';
import { METRES_PER_LAT, METRES_PER_LON } from '../../apps/web/src/map/station-buildings';

describe('Sun Stage mature park trees', () => {
  it('places large trees through both estates without duplicating the surveyed promenade trees', () => {
    for (const side of ['west', 'east']) {
      const trees = SUNSTAGE_TREES.features.filter(({ properties }) => properties.side === side);
      expect(trees.length).toBeGreaterThanOrEqual(9);
      expect(trees.every(({ geometry, properties }) => properties.diameter >= 9 &&
        shikiTreeClearance(geometry.coordinates, 5))).toBe(true);
    }
    expect(new Set(SUNSTAGE_TREES.features.map(({ id }) => id)).size).toBe(SUNSTAGE_TREES.features.length);
  });

  it('clears generic tree decorations beneath the mapped canopies and retains relative canopy widths across zooms', () => {
    const tree = SUNSTAGE_TREES.features[0];
    expect(landmarkTreeClearance(tree.geometry.coordinates, 1)).toBe(false);
    expect(landmarkTreeClearance([139.53, 35.44], 1)).toBe(true);
    const campusTrees = LANDMARK_TREES.features.filter(({ id }) => String(id).startsWith('ferris-tree-'));
    expect(campusTrees).toHaveLength(9);
    expect(campusTrees.every(({ geometry }) => !landmarkTreeClearance(geometry.coordinates, 1))).toBe(true);
    expect(campusTrees.filter(({ properties }) => Number(properties.v) === 4).map(({ id }) => id)).toEqual(['ferris-tree-n04']);
    const cedar = campusTrees.find(({ id }) => id === 'ferris-tree-n04')!;
    const northward = (cedar.geometry.coordinates[1] - 35.438938) * METRES_PER_LAT;
    expect(northward).toBeGreaterThan(5);
    expect(northward).toBeLessThan(10);
  });

  it('draws mapped canopy widths in local metres at every zoom', () => {
    const size = createPropertyExpression(LANDMARK_TREE_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
    if (size.result !== 'success') throw new Error(JSON.stringify(size.value));
    const widthAt = (zoom: number, diameter: number) =>
      40 * size.value.evaluate({ zoom }, { type: 1, properties: { diameter, v: 0 } });
    expect(widthAt(16, 18)).toBeCloseTo(18.54, 1);
    expect(widthAt(16, 18) / widthAt(16, 9)).toBeCloseTo(2);
    expect(widthAt(19.75, 18) / widthAt(18.75, 18)).toBeCloseTo(2);
  });

  it('leaves the two paved east-estate paths clear of mature tree trunks', () => {
    for (const [lon, lat] of [[139.524751, 35.442488], [139.526099, 35.440408]]) {
      expect(SUNSTAGE_TREES.features.every(({ geometry }) => {
        const [x, y] = geometry.coordinates;
        return Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) > 5;
      })).toBe(true);
    }
  });
});
