import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import spots from '../../assets/source/winter-spots.json';
import scenery from '../../assets/source/winter-scenery.json';

const manifest = JSON.parse(readFileSync('assets/rights/manifest.json', 'utf8'));
const seasonal = manifest.assets.filter(({ id }: { id: string }) => id.endsWith('.christmas'));
// The generated originals are not committed; they exist only where the artwork was made.
const SOURCE_DIR = 'assets/source/christmas-redraw';

it('publishes independently generated source illustrations for every Christmas sprite', () => {
  expect(seasonal.map(({ id }: { id: string }) => id).sort()).toEqual(
    [...spots, ...scenery].map((id) => `${id}.christmas`).sort(),
  );
  for (const asset of seasonal) {
    expect(asset.source.tool, asset.id).toBe('OpenAI ImageGen');
    expect(asset.source.original, asset.id).toMatch(/^assets\/source\/christmas-redraw\/.+\.png$/);
  }
});

it.skipIf(!existsSync(SOURCE_DIR))('matches each Christmas sprite to its original illustration (skipped without the local source art)', () => {
  for (const asset of seasonal) {
    const source = readFileSync(asset.source.original);
    expect(createHash('sha256').update(source).digest('hex'), asset.id).toBe(asset.sha256);
  }
});
