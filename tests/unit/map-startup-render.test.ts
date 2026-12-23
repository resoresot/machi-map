import type { CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import { expect, it } from 'vitest';
import { addResidentialHouseLayer, watercolorAssetIds } from '../../apps/web/src/map/watercolor';
import { BuildingsLayer } from '../../apps/web/src/map/buildings-layer';

it('starts the residential tiles and current art during layer setup even if foreground pictures are pending', () => {
  const sources: string[] = [], layers: { id: string; layout: { visibility?: string } }[] = [], queued: string[] = [];
  const map = {
    addSource(id: string) { sources.push(id); },
    addLayer(layer: typeof layers[number]) { layers.push(layer); },
    hasImage: () => false,
  } as unknown as MapLibreMap;
  addResidentialHouseLayer(map, [], 'christmas', {}, '/data/scenery/house-tiles', id => queued.push(id));
  expect(sources).toEqual(['houses']);
  expect(layers).toHaveLength(1);
  expect(layers[0].id).toBe('house-symbols');
  expect(layers[0].layout.visibility).not.toBe('none');
  expect(queued).toEqual(watercolorAssetIds('christmas'));
});

it('renders pitched Sun Stage against its own depth at zoom 16.7 and composites over terrain', () => {
  const layer = new BuildingsLayer({
    vertices: new Float32Array(), opaqueCount: 3, translucentCount: 6, railCount: 9, stationCount: 3, viaductGround: 0,
  }, true);
  let attachment: unknown = 'map-frame';
  let depthTest = true;
  const uniforms = new Map<string, number>();
  const draws: { start: number; count: number; attachment: unknown; depth: boolean; scale?: number; watercolor?: number; composite?: number }[] = [];
  const frame = {};
  const context = {
    DRAW_FRAMEBUFFER_BINDING: 1, VIEWPORT: 2, COLOR_WRITEMASK: 3, DEPTH_TEST: 4,
    ACTIVE_TEXTURE: 5, TEXTURE0: 33984, FRAMEBUFFER_COMPLETE: 36053,
    DEPTH_RANGE: 6,
    isContextLost: () => false,
    getParameter: (name: number) => {
      if (name === 1) return attachment;
      if (name === 2) return [0, 0, 780, 1060];
      if (name === 3) return [true, true, true, true];
      if (name === 5) return 33984;
      if (name === 6) return [0, 1];
    },
    getBufferParameter: () => 0,
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createVertexArray: () => ({}),
    createFramebuffer: () => frame, createTexture: () => ({}), createRenderbuffer: () => ({}),
    checkFramebufferStatus: () => 36053,
    bindFramebuffer: (_: number, target: unknown) => { attachment = target; },
    isEnabled: (flag: number) => flag === 4 && depthTest,
    disable: (flag: number) => { if (flag === 4) depthTest = false; },
    enable: (flag: number) => { if (flag === 4) depthTest = true; },
    getShaderParameter: () => true, getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
    uniform1f: (name: string, value: number) => uniforms.set(name, value),
    uniform1i: (name: string, value: number) => uniforms.set(name, value),
    drawArrays: (_mode: number, start: number, count: number) => draws.push({
      start, count, attachment, depth: depthTest, scale: uniforms.get('u_heightScale'),
      watercolor: uniforms.get('u_watercolor'), composite: uniforms.get('u_composite'),
    }),
  };
  const gl = new Proxy(context, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as WebGL2RenderingContext;
  const map = { getZoom: () => 16.7, getPitch: () => 32, getPixelRatio: () => 2, getTerrain: () => ({}) } as unknown as MapLibreMap;
  layer.onAdd(map, gl);
  layer.render(gl, { defaultProjectionData: { mainMatrix: new Float64Array(16) } } as CustomRenderMethodInput);
  const sunStage = draws.filter(draw => draw.start === 3 && draw.count === 6);
  expect(sunStage).toHaveLength(2);
  for (const draw of sunStage) {
    expect(draw.attachment).toBe(frame);
    expect(draw.depth).toBe(true);
    expect(draw.scale).toBe(1);
    expect(draw.watercolor).toBe(1);
  }
  expect(draws.find(draw => draw.start === 9 && draw.count === 9)?.watercolor).toBe(1);
  expect(draws.at(-1)).toMatchObject({ attachment: 'map-frame', depth: false, composite: 1 });
  expect([attachment, depthTest]).toEqual(['map-frame', true]);
});
