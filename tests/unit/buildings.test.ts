import { readFileSync } from 'node:fs';
import { MercatorCoordinate, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { BUILDING_VERTEX_FLOATS, Material, buildBuildingMesh, SCENERY_ORIGIN, selectedCampusFootprints, SUNSTAGE_BLOCKS, type CampusFootprints, type HousePoints } from '../../apps/web/src/map/building-mesh';
import { BUILDINGS_LAYER_ID, BuildingsLayer, LANDMARK_OPACITY } from '../../apps/web/src/map/buildings-layer';
import { BUILDINGS_VERTEX_SHADER } from '../../apps/web/src/map/buildings-shaders';
import { METRES_PER_LAT, METRES_PER_LON, RETAIL_BUILDINGS, STATION_BUILDINGS } from '../../apps/web/src/map/station-buildings';
import { LANDMARK_BUILDING_ASSET_IDS, LANDMARK_BUILDING_FEATURES } from '../../apps/web/src/map/landmark-buildings';
import { buildingClearance } from '../../apps/web/src/map/scenery';
import type { RailData } from '../../apps/web/src/map/rail';

const read = (path: string) => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const houses: HousePoints = read('apps/web/public/data/houses.geojson');
const campus: CampusFootprints = read('apps/web/public/data/campus_buildings.geojson');
const rail: RailData = read('apps/web/public/data/rail.geojson');
const origin = MercatorCoordinate.fromLngLat(SCENERY_ORIGIN);
const metres = origin.meterInMercatorCoordinateUnits();
const osm: { id: number; tags?: { name?: string }; geometry?: { lon: number; lat: number }[] }[] = read('data/raw/osm/buildings_20261202.json').elements;
const vertexPositions = (mesh: ReturnType<typeof buildBuildingMesh>, start: number, end: number) =>
  Array.from({ length: end - start }, (_, i) => {
    const offset = (start + i) * BUILDING_VERTEX_FLOATS;
    return Array.from(mesh.vertices.subarray(offset, offset + 3));
  });
const distanceTo = ([x, y]: number[], [lon, lat]: number[]) => {
  const { lng, lat: vertexLat } = new MercatorCoordinate(origin.x + x, origin.y + y).toLngLat();
  return Math.hypot((lng - lon) * METRES_PER_LON, (vertexLat - lat) * METRES_PER_LAT);
};

describe('background building meshes', () => {
  it('uses the same terrain depth correction in both translucent draws, without lifting their projected height', () => {
    const layer = new BuildingsLayer({
      vertices: new Float32Array(0), opaqueCount: 3, translucentCount: 6, railCount: 9, stationCount: 3, viaductGround: 0,
    }, true);
    const uniforms = new Map<string, number>();
    const draws: { start: number; count: number; depthOnly: number; heightScale: number; lift: number }[] = [];
    let zoom = 16.32;
    let terrain = true;
    const context = {
      isContextLost: () => false,
      getParameter: () => [true, true, true, true],
      getBufferParameter: () => 0,
      createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createVertexArray: () => ({}),
      getShaderParameter: () => true, getProgramParameter: () => true,
      getUniformLocation: (_program: unknown, name: string) => name,
      uniform1f: (name: string, value: number) => uniforms.set(name, value),
      uniform1i: (name: string, value: number) => uniforms.set(name, value),
      drawArrays: (_mode: number, start: number, count: number) => draws.push({
        start, count, depthOnly: uniforms.get('u_depthOnly')!,
        heightScale: uniforms.get('u_heightScale')!, lift: uniforms.get('u_terrainDepthLift')!,
      }),
    };
    const gl = new Proxy(context, {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    }) as unknown as WebGL2RenderingContext;
    layer.onAdd({ getZoom: () => zoom, getPixelRatio: () => 1, getTerrain: () => terrain, triggerRepaint() {} } as unknown as MapLibreMap, gl);
    const projection = { defaultProjectionData: { mainMatrix: new Float64Array(16) } } as CustomRenderMethodInput;
    const draw = () => {
      draws.length = 0;
      layer.render(gl, projection);
      return draws.filter(({ start, count }) => start === 3 && count === 6);
    };

    const overview = draw();
    expect(overview.map(({ depthOnly, heightScale }) => [depthOnly, heightScale])).toEqual([[1, 1], [0, 1]]);
    expect(overview[0].lift / metres).toBeGreaterThan(7);
    expect(overview[0].lift / metres).toBeLessThanOrEqual(10);
    expect(overview[1].lift).toBe(overview[0].lift);
    expect(draws.filter(({ start }) => start !== 3).map(({ lift }) => lift)).toEqual([0, 0]);

    zoom = 17.5;
    expect(draw()[0].lift).toBeLessThan(overview[0].lift);
    zoom = 18.5;
    expect(draw().map(({ lift, heightScale }) => [lift, heightScale])).toEqual([[0, 1], [0, 1]]);
    zoom = 16.32;
    layer.setFlat(true);
    expect(draw().map(({ lift }) => lift)).toEqual([0, 0]);
    layer.setFlat(false);
    terrain = false;
    expect(draw().map(({ lift }) => lift)).toEqual([0, 0]);
  });

  it('changes only clip-space z using depth from the lifted projection', () => {
    expect(BUILDINGS_VERTEX_SHADER).toContain('u_matrix[2].zw * u_terrainDepthLift');
    expect(BUILDINGS_VERTEX_SHADER.match(/gl_Position\.\w+\s*=/g)).toEqual(['gl_Position.z =']);
    expect(BUILDINGS_VERTEX_SHADER).toContain('liftedDepth.x / liftedDepth.y * gl_Position.w');
  });

  it('excludes ornamental tree points inside rendered building lots', () => {
    const clears = buildingClearance(houses);
    expect(clears([139.5218134, 35.4386365], 8)).toBe(false);
    expect(clears([139.5234993, 35.4397105], 8)).toBe(false);
    expect(clears([139.535, 35.45], 8)).toBe(true);
  });

  it('draws the east and west Sun Stage management centres as distinct low buildings', () => {
    const mesh = buildBuildingMesh();
    const vertices = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    const east = osm.find(({ id }) => id === 292511766)!.geometry!.slice(0, -1);
    const west = osm.find(({ id }) => id === 810204719)!.geometry!.slice(0, -1);
    for (const { lon, lat } of [...east, ...west]) {
      expect(vertices.some((v) => v[2] > 4 * metres && distanceTo(v, [lon, lat]) < 0.03)).toBe(true);
    }
    const near = (location: number[]) => vertices.filter((v) => distanceTo(v, location) < 5).map((v) => v[2] / metres);
    expect(Math.max(...near([139.524748, 35.440324]))).toBeGreaterThan(8);
    const westRoofShoulder = near([139.522751, 35.440841]);
    expect(Math.max(...westRoofShoulder)).toBeGreaterThan(5.5);
    expect(Math.max(...westRoofShoulder)).toBeLessThan(8);
    const clears = buildingClearance({ type: 'FeatureCollection', features: [] });
    expect(clears([139.524748, 35.440324], 0)).toBe(false);
    expect(clears([139.5229092, 35.4408755], 0)).toBe(false);
  });

  it('draws the Sun Stage building meshes in a single translucent pass and keeps non-SunStage landmarks as 2D sprites', () => {
    const mesh = buildBuildingMesh(campus, rail);
    expect(new BuildingsLayer(mesh)).toMatchObject({ id: BUILDINGS_LAYER_ID, type: 'custom', renderingMode: '3d' });
    expect(LANDMARK_OPACITY).toBeGreaterThan(0.5);
    expect(LANDMARK_OPACITY).toBeLessThan(0.96);
    expect(mesh.vertices.every(Number.isFinite)).toBe(true);
    expect(mesh.opaqueCount).toBeGreaterThan(0);
    expect(mesh.translucentCount).toBeGreaterThan(0);
    expect(LANDMARK_BUILDING_ASSET_IDS).toHaveLength(19);
    expect(LANDMARK_BUILDING_FEATURES.features).toHaveLength(19);
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    // Station retail/Yamamoto buildings are no longer extruded in 3D (rendered as hand-drawn sprites instead).
    for (const { parts } of STATION_BUILDINGS) {
      const corner = parts[0].ring[0];
      expect(translucent.some((point) => point[2] > 0 && distanceTo(point, corner) < 0.03)).toBe(false);
    }
  });

  it('keeps the seven Yamamoto metadata entries, campus footprints metadata, and the 3D rail/station mesh', () => {
    expect(STATION_BUILDINGS.map(({ name, osmId }) => [name, osmId])).toEqual([
      ['XYSTUS', 11162344], ['PRADO', 11162345], ['AMNIS', 810480583], ['ARCUS', 810480576],
      ['OBERISK', 543224510], ['LOGGIA', 543224512], ['G・F', 810480581],
    ]);
    expect(RETAIL_BUILDINGS.map(({ osmId }) => osmId)).toEqual([543224505, 543224509, 543224507]);
    expect(new Set(selectedCampusFootprints(campus).map(({ properties }) => properties.campus)))
      .toEqual(new Set(['ferris', 'ryokuen-gakuen', 'nursery']));
    expect(rail.features.filter(({ properties }) => properties.kind === 'station').map(({ properties }) => properties.osm))
      .toEqual([810204724]);
    const meshes = [buildBuildingMesh(), buildBuildingMesh(campus), buildBuildingMesh(campus, rail)];
    expect(meshes[1].opaqueCount).toBe(meshes[0].opaqueCount);
    expect(meshes[1].translucentCount).toBe(meshes[0].translucentCount);
    expect(meshes[2].opaqueCount).toBe(meshes[1].opaqueCount);
    expect(meshes[2].translucentCount).toBe(meshes[1].translucentCount);
    expect(meshes[2].railCount).toBeGreaterThan(0);
    expect(meshes[2].vertices.subarray(0, meshes[1].vertices.length)).toEqual(meshes[1].vertices);
    expect(meshes[2].vertices.length - meshes[1].vertices.length).toBe(meshes[2].railCount * BUILDING_VERTEX_FLOATS);
  });

  it('removes generic detached house markers at independent nursery footprints', () => {
    const selected = selectedCampusFootprints(campus);
    for (const id of [810204681, 909080239, 902248882, 810162034, 823020310]) {
      const feature = selected.find(({ properties }) => properties.osm === id);
      expect(feature?.properties.campus, String(id)).toBe('nursery');
      expect(houses.features.some(({ properties }) => properties.osm === id)).toBe(false);
    }
  });

  it('separates the new Gakuen wings and gives the four-storey building its own height', () => {
    const selected = selectedCampusFootprints(campus);
    const school = selected.filter(({ properties }) => properties.campus === 'ryokuen-gakuen');
    expect(school.map(({ properties }) => properties.osm).sort()).toEqual([1119349891, 1119349892, 1119349893, 522441344]);
    expect(school.find(({ properties }) => properties.osm === 1119349891)?.properties.levels).toBe(4);
    expect(selected.some(({ properties }) => [543223862, 543224004, 810204699].includes(properties.osm))).toBe(false);
  });

  it('keeps non-SunStage landmarks out of generic detached house markers', () => {
    for (const id of [810204690, 810204711, 543224511, 543224513, 289965008, 289964948, 342225541, 177575789]) {
      expect(houses.features.some(({ properties }) => properties.osm === id), String(id)).toBe(false);
    }
  });

  it('fills all 17 original OSM roofs including their concave outlines', () => {
    const mesh = buildBuildingMesh();
    expect(SUNSTAGE_BLOCKS).toHaveLength(17);
    expect(new Set(SUNSTAGE_BLOCKS.map((block) => block.id)).size).toBe(17);
    const roofs: number[][][] = [];
    for (let i = mesh.opaqueCount; i < mesh.opaqueCount + mesh.translucentCount; i += 3) {
      const offset = i * BUILDING_VERTEX_FLOATS;
      // Equipment has its own footprint on top of the surveyed main roof.
      if (mesh.vertices[offset + 5] < 0 && mesh.vertices[offset + 10] !== Material.SunStageRoofEquipment) {
        roofs.push(vertexPositions(mesh, i, i + 3));
      }
    }
    const area = (a: number[], b: number[], c: number[]) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    for (const block of SUNSTAGE_BLOCKS) {
      const ring = osm.find((element) => element.tags?.name === block.name)!.geometry!.slice(0, -1);
      expect(ring).toHaveLength(block.g.length);
      const ground = ring.map(({ lon, lat }) => MercatorCoordinate.fromLngLat([lon, lat])).map(({ x, y }) => [x - origin.x, y - origin.y]);
      const roof = roofs.filter((triangle) => {
        const x = triangle.reduce((sum, p) => sum + p[0], 0) / 3;
        const y = triangle.reduce((sum, p) => sum + p[1], 0) / 3;
        return ground.reduce((inside, [a, b], i) => {
          const [c, d] = ground[(i + 1) % ground.length];
          return (b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b) ? !inside : inside;
        }, false);
      });
      for (const corner of ring) {
        const nearest = roof.flat().reduce((min, point) =>
          Math.min(min, distanceTo(point, [corner.lon, corner.lat])), Infinity);
        expect(nearest, block.id).toBeLessThan(0.02);
      }
      const drawnArea = roof.reduce((sum, [a, b, c]) => sum + Math.abs(area(a, b, c)), 0);
      const osmArea = Math.abs(ground.reduce((sum, a, i) => sum + area([0, 0], a, ground[(i + 1) % ground.length]), 0));
      expect(drawnArea / osmArea, block.id).toBeCloseTo(1, 4);
    }
  });
});

it('maps the north frontage with its published storey counts and raised roof sections', () => {
  expect(SUNSTAGE_BLOCKS.filter(({ id }) => ['e9', 'e10', 'e11'].includes(id))
    .map(({ levels, steps }) => [levels, ...steps.map(s => s.levels)]))
    .toEqual([[10, 9, 8], [13, 12, 11], [14, 13, 12]]);
  const mesh = buildBuildingMesh();
  const start = mesh.opaqueCount;
  const end = start + mesh.translucentCount;
  const positions = vertexPositions(mesh, start, end);
  for (const block of SUNSTAGE_BLOCKS) {
    const level = block.levels;
    const highest = block.roofCores[0];
    const corner = [
      block.lon + (highest.east - highest.width / 2) / METRES_PER_LON,
      block.lat + (highest.north - highest.depth / 2) / METRES_PER_LAT,
    ];
    expect(positions.some((point) => distanceTo(point, corner) < 0.08 &&
      point[2] / metres > level * 4 + 1.5), block.id).toBe(true);
  }
});

it('keeps every surveyed rooftop equipment cap visible in the flat winter projection', () => {
  const mesh = buildBuildingMesh();
  const roofCores = new Map<number, number>();
  for (let i = mesh.opaqueCount; i < mesh.opaqueCount + mesh.translucentCount; i++) {
    const offset = i * BUILDING_VERTEX_FLOATS;
    const material = mesh.vertices[offset + 10];
    if (material !== Material.SunStageRoofEquipment) continue;
    expect(mesh.vertices[offset + 5]).toBeLessThan(0);
    const z = mesh.vertices[offset + 2];
    roofCores.set(z, (roofCores.get(z) ?? 0) + 1);
  }
  expect([...roofCores.values()].reduce((sum, n) => sum + n, 0)).toBe(
    SUNSTAGE_BLOCKS.reduce((sum, block) => sum + block.roofCores.length * 6, 0),
  );
  expect(roofCores.size).toBeGreaterThan(1);
});

it('keeps Sun Stage walls sufficiently opaque for blue windows over trees', () => {
  expect(LANDMARK_OPACITY).toBeGreaterThanOrEqual(0.87);
  expect(LANDMARK_OPACITY).toBeLessThan(0.96);
});
