import { describe, expect, it } from 'vitest';
import { STATION_TREES, stationTreeClearance } from '../../apps/web/src/map/station-trees';

describe('Ryokuentoshi station forecourt plantings', () => {
  it('keeps three eastern island cherries and the western camphor at their respective plazas', () => {
    const cherries = STATION_TREES.features.filter(({ properties }) => properties.v === 2);
    expect(cherries).toHaveLength(3);
    expect(cherries.every(({ geometry }) => geometry.coordinates[0] > 139.5223)).toBe(true);
    const camphor = STATION_TREES.features.find(({ properties }) => properties.v === 0)!;
    expect(camphor.geometry.coordinates[0]).toBeLessThan(139.5217);
    expect(camphor.properties.diameter).toBeGreaterThan(15);
    expect(stationTreeClearance(camphor.geometry.coordinates, 0)).toBe(false);
    expect(stationTreeClearance([139.525, 35.443], 0)).toBe(true);
  });
});
