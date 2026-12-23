import { expect, type Locator, type Page } from '@playwright/test';
export type MapState = { center: [number, number]; zoom: number; pitch: number; bearing: number; loaded: boolean; renderedSpots: string[]; };
export async function mapState(page: Page): Promise<MapState> {
  return page.evaluate(() => {
    const m = (window as unknown as { __map: { getCenter(): { lng: number; lat: number }; getZoom(): number; getPitch(): number; getBearing(): number; loaded(): boolean; getCanvas(): HTMLCanvasElement; project(p: [number, number]): { x: number; y: number } } }).__map;
    const c = m.getCenter();
    const canvas = m.getCanvas().getBoundingClientRect();
    const pinIds = [...document.querySelectorAll<HTMLElement>('[data-map-spot] img')].flatMap((pin) => {
      const r = pin.getBoundingClientRect();
      return r.right > canvas.left && r.left < canvas.right && r.bottom > canvas.top && r.top < canvas.bottom
        ? [pin.closest<HTMLElement>('[data-map-spot]')!.dataset.mapSpot!] : [];
    });
    return { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), loaded: m.loaded(),
      renderedSpots: pinIds } as never;
  });
}
export async function waitMapSettled(page: Page) {
  await page.waitForFunction(() => { const m = (window as unknown as { __map?: { loaded(): boolean; isMoving(): boolean; getLayer(id: string): unknown } }).__map; return !!m && !!m.getLayer('trees') && !!document.querySelector('[data-map-spot]') && !m.isMoving(); }, null, { timeout: 45_000 });
  await page.waitForTimeout(1800);
}
export const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export async function shot(page: Page, name: string) {
  await page.screenshot({ path: `docs/verification/screens/${name}.png` });
}
export async function noGeoPrompt(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __geoCalls: number }).__geoCalls = 0;
    const g = navigator.geolocation;
    if (g) { const orig = g.getCurrentPosition.bind(g); g.getCurrentPosition = (...a: Parameters<typeof orig>) => { (window as unknown as { __geoCalls: number }).__geoCalls++; return orig(...a); }; }
  });
}
export { expect };

export async function expectInsideViewport(image: Locator) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const epsilon = 0.01; // Fractional CSS coordinates can land just beyond the viewport boundary.
    return box.width > 0 && box.height > 0 && box.left >= -epsilon && box.top >= -epsilon &&
      box.right <= window.innerWidth + epsilon && box.bottom <= window.innerHeight + epsilon;
  })).toBe(true);
}

export async function visibleImageBounds(image: Locator) {
  await expectInsideViewport(image);
  return image.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = document.createElement('canvas');
    const width = canvas.width = img.naturalWidth;
    const height = canvas.height = img.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(img, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    if (right <= left || bottom <= top) throw new Error('絵の可視範囲を測れません');
    const box = img.getBoundingClientRect();
    return {
      x: box.x + left / width * box.width,
      y: box.y + top / height * box.height,
      w: (right - left) / width * box.width,
      h: (bottom - top) / height * box.height,
    };
  });
}
