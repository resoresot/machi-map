import { expect, type Page } from '@playwright/test';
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
