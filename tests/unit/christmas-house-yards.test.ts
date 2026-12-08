import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import type { Map } from 'maplibre-gl';
import { expect, it } from 'vitest';
import { HOUSE_ASSET_IDS, houseIcon } from '../../apps/web/src/map/houses';

it('uses the seasonal house image at overview and max zoom', () => {
  const map = { hasImage: (id: string) => HOUSE_ASSET_IDS.includes(id) } as Map;
  const asset = (mode: 'normal' | 'christmas', v: number, zoom: number) => {
    const expression = createExpression(houseIcon(map, mode), 'layers[0].layout.icon-image');
    if (expression.result === 'error') throw new Error(JSON.stringify(expression.value));
    return expression.value.evaluate({ zoom }, { properties: { v } });
  };
  for (const variant of [0, 5, 6, 7, ...Array.from({ length: 15 }, (_, i) => 9 + i)]) {
    const base = asset('normal', variant, 20);
    expect(asset('christmas', variant, 20)).toBe(`${base}.christmas`);
    expect(asset('christmas', variant, 16)).toBe(`${base}.christmas:small`);
    expect(asset('christmas', variant, 14.5)).toBe(`${base}.christmas:${[6, 7].includes(variant) ? 'small' : 'overview'}`);
  }
});
