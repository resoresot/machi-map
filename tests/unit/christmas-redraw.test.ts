import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import spots from '../../assets/source/winter-spots.json';
import scenery from '../../assets/source/winter-scenery.json';

it('publishes independently generated source illustrations for every Christmas sprite', () => {
  const path = 'assets/rights/manifest.json';
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  const seasonal = manifest.assets.filter(({ id }: { id: string }) => id.endsWith('.christmas'));
  expect(seasonal.map(({ id }: { id: string }) => id).sort()).toEqual(
    [...spots, ...scenery].map((id) => `${id}.christmas`).sort(),
  );
  for (const asset of seasonal) {
    expect(asset.source.tool, asset.id).toBe('OpenAI ImageGen');
    expect(asset.source.original, asset.id).toMatch(/^assets\/source\/christmas-redraw\/.+\.png$/);
    const source = readFileSync(asset.source.original);
    expect(createHash('sha256').update(source).digest('hex'), asset.id).toBe(asset.sha256);
  }
});
