import { expect, it } from 'vitest';
import { availableTreeImage, SCENERY_IDS, WINTER_TREE_IDS } from '../../apps/web/src/map/scenery';

it('resolves a whole seasonal tree sprite without changing the normal tree or its legacy fallback', () => {
  const tree = 'deco.tree.round.v2';
  const legacy = 'deco.tree.round.v1';
  const winter = `${tree}.christmas`;
  const images = new Set([legacy]);
  const map = { hasImage: (id: string) => images.has(id) };
  expect(availableTreeImage(map, tree, 'christmas')).toBe(legacy);
  images.add(winter);
  expect(availableTreeImage(map, tree, 'christmas')).toBe(winter);
  expect(availableTreeImage(map, tree, 'normal')).toBe(legacy);
  expect(WINTER_TREE_IDS).toHaveLength(SCENERY_IDS.length);
});
