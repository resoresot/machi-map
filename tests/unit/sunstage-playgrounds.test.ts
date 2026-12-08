import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import grounds from '../../packages/map-style/sunstage-grounds.json';

it('publishes both playgrounds at the approximate positions in the grounds data', () => {
  for (const [id, artwork] of [
    ['sunstage-west-train-playground', 'deco.playground.rail.v1'],
    ['sunstage-east-swing', 'deco.playground.swing-rocker.v2'],
  ]) {
    const place = grounds.features.find((feature) => feature.id === id)!;
    const { spot } = JSON.parse(readFileSync(`data/spots/${id}.json`, 'utf8'));
    expect(spot).toMatchObject({
      id, mapAssetId: artwork, category: 'park', publishState: 'published',
      position: { value: place.geometry.coordinates }, positionPrecision: 'approx',
      amenities: [{ key: 'playground', value: 'yes' }],
    });
  }
});

it('supports the East playground nickname and equipment description with their respective sources', () => {
  const { spot, evidence } = JSON.parse(readFileSync('data/spots/sunstage-east-swing.json', 'utf8'));
  expect(spot.name.value).toBe('ブランコ公園（東の街）');
  expect(spot.name.note).toContain('物件資料での呼称');
  expect(spot.description.value).toContain('青と緑の丸い揺れる遊具');
  expect(spot.description.value).toContain('現地で見た方によると');
  const descriptionSources = evidence.filter(({ id }: { id: string }) => spot.description.evidenceIds.includes(id));
  expect(descriptionSources.map(({ sourceType }: { sourceType: string }) => sourceType)).toEqual(['other', 'field']);
});
