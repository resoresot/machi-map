import { readFileSync } from 'node:fs';
import { MercatorCoordinate } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { BUILDING_VERTEX_FLOATS, buildBuildingMesh, SCENERY_ORIGIN, selectedCampusFootprints, SUNSTAGE_BLOCKS, type CampusFootprints, type HousePoints } from '../../apps/web/src/map/building-mesh';
import { BUILDINGS_LAYER_ID, BuildingsLayer, LANDMARK_OPACITY } from '../../apps/web/src/map/buildings-layer';
import { METRES_PER_LAT, METRES_PER_LON, RETAIL_BUILDINGS, STATION_BUILDINGS } from '../../apps/web/src/map/station-buildings';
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

  it('draws the building meshes in a single translucent pass', () => {
    const mesh = buildBuildingMesh(campus, rail);
    expect(new BuildingsLayer(mesh)).toMatchObject({ id: BUILDINGS_LAYER_ID, type: 'custom', renderingMode: '3d' });
    expect(LANDMARK_OPACITY).toBeGreaterThan(0.5);
    expect(LANDMARK_OPACITY).toBeLessThan(0.8);
    expect(mesh.vertices.every(Number.isFinite)).toBe(true);
    expect(mesh.opaqueCount).toBeGreaterThan(0);
    expect(mesh.opaqueCount).toBeLessThan(mesh.translucentCount);
    const opaque = vertexPositions(mesh, 0, mesh.opaqueCount);
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const { parts } of STATION_BUILDINGS) {
      for (const { ring } of parts) {
        const corner = ring[0];
        expect(translucent.some((point) => point[2] > 0 && distanceTo(point, corner) < 0.03)).toBe(true);
        expect(opaque.some((point) => distanceTo(point, corner) < 0.03)).toBe(false);
      }
    }
  });

  it('uses the seven Yamamoto geometries, reviewed campuses and nurseries, and the station footprint', () => {
    expect(STATION_BUILDINGS.map(({ name, osmId }) => [name, osmId])).toEqual([
      ['XYSTUS', 11162344], ['PRADO', 11162345], ['AMNIS', 810480583], ['ARCUS', 810480576],
      ['OBERISK', 543224510], ['LOGGIA', 543224512], ['G・F', 810480581],
    ]);
    expect(new Set(selectedCampusFootprints(campus).map(({ properties }) => properties.campus)))
      .toEqual(new Set(['ferris', 'ryokuen-gakuen', 'nursery']));
    expect(rail.features.filter(({ properties }) => properties.kind === 'station').map(({ properties }) => properties.osm))
      .toEqual([810204724]);
    const meshes = [buildBuildingMesh(), buildBuildingMesh(campus), buildBuildingMesh(campus, rail)];
    expect(meshes[1].opaqueCount).toBe(meshes[0].opaqueCount);
    expect(meshes[1].translucentCount).toBeGreaterThan(meshes[0].translucentCount);
    expect(meshes[2].opaqueCount).toBe(meshes[1].opaqueCount);
    expect(meshes[2].translucentCount).toBe(meshes[1].translucentCount);
    expect(meshes[2].railCount).toBeGreaterThan(0);
    expect(meshes[2].vertices.subarray(0, meshes[1].vertices.length)).toEqual(meshes[1].vertices);
    expect(meshes[2].vertices.length - meshes[1].vertices.length).toBe(meshes[2].railCount * BUILDING_VERTEX_FLOATS);
  });

  it('draws each independent nursery at its real footprint and removes the generic house there', () => {
    const selected = selectedCampusFootprints(campus);
    const mesh = buildBuildingMesh(campus);
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const id of [810204681, 909080239, 902248882, 810162034, 823020310]) {
      const feature = selected.find(({ properties }) => properties.osm === id);
      expect(feature?.properties.campus, String(id)).toBe('nursery');
      expect(houses.features.some(({ properties }) => properties.osm === id)).toBe(false);
      for (const point of feature!.geometry.coordinates[0]) {
        expect(translucent.some((vertex) => vertex[2] > 3 * metres && distanceTo(vertex, point) < 0.03)).toBe(true);
      }
    }
  });

  it('separates the new Gakuen wings and gives the four-storey building its own height', () => {
    const selected = selectedCampusFootprints(campus);
    const school = selected.filter(({ properties }) => properties.campus === 'ryokuen-gakuen');
    expect(school.map(({ properties }) => properties.osm).sort()).toEqual([1119349891, 1119349892, 1119349893, 522441344]);
    expect(school.find(({ properties }) => properties.osm === 1119349891)?.properties.levels).toBe(4);
    expect(selected.some(({ properties }) => [543223862, 543224004, 810204699].includes(properties.osm))).toBe(false);
  });

  it('keeps the XYSTUS roof divided into raised wings and lower open terraces', () => {
    const mesh = buildBuildingMesh();
    const main = STATION_BUILDINGS.find(({ name }) => name === 'XYSTUS')!.parts[1];
    const bounds = [139.523435, 35.43932, 139.523751, 35.43957];
    const terrace = new Set<string>();
    const roofHeights = new Set<number>();
    for (let i = mesh.opaqueCount * BUILDING_VERTEX_FLOATS; i < mesh.vertices.length; i += BUILDING_VERTEX_FLOATS) {
      const [x, y, z, , , flatRoof] = mesh.vertices.subarray(i, i + 6);
      const { lng, lat } = new MercatorCoordinate(origin.x + x, origin.y + y).toLngLat();
      if (lng > bounds[0] && lng < bounds[2] && lat > bounds[1] && lat < bounds[3]) {
        if (flatRoof >= 0) roofHeights.add(Math.round(z / metres));
        if (flatRoof < 0 && Math.abs(z / metres - 10.65) < 0.05) terrace.add(`${lng},${lat}`);
      }
    }
    expect(main.ring).toHaveLength(4);
    expect(terrace.size).toBeGreaterThan(2);
    expect(roofHeights.has(18)).toBe(true);
    expect(roofHeights.has(19)).toBe(true);
  });

  it('draws the east community centre and the grocery building at their OSM roof corners', () => {
    const mesh = buildBuildingMesh();
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const [id, minHeight] of [[292511766, 5], [810162046, 12]]) {
      const ring = osm.find((element) => element.id === id)!.geometry!.slice(0, -1);
      for (const { lon, lat } of ring) {
        expect(translucent.some((point) => point[2] / metres > minHeight && distanceTo(point, [lon, lat]) < 0.03)).toBe(true);
      }
    }
  });

  it('uses the Central Fitness footprint once and gives its roof a raised teal section', () => {
    const osmWay = 810204690;
    const ring = osm.find(({ id }) => id === osmWay)!.geometry!.slice(0, -1);
    const mesh = buildBuildingMesh();
    const opaque = vertexPositions(mesh, 0, mesh.opaqueCount);
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    const landmarks: { osmWay: number }[] = read('packages/map-style/scenery-landmarks.json');
    expect(landmarks.filter((landmark) => landmark.osmWay === osmWay)).toHaveLength(1);
    expect(houses.features.some(({ properties }) => properties.osm === osmWay)).toBe(false);
    for (const { lon, lat } of ring) {
      expect(translucent.some((point, index) => point[2] / metres > 8 &&
        mesh.vertices[(mesh.opaqueCount + index) * BUILDING_VERTEX_FLOATS + 5] < 0 && distanceTo(point, [lon, lat]) < 0.03)).toBe(true);
      expect(opaque.some((point) => distanceTo(point, [lon, lat]) < 0.03)).toBe(false);
    }
    const roof = translucent.flatMap((point, i) => {
      if (distanceTo(point, [139.522746, 35.4403777]) > 27 || point[2] / metres < 12) return [];
      const [r, g, b] = mesh.vertices.subarray((mesh.opaqueCount + i) * BUILDING_VERTEX_FLOATS + 11, (mesh.opaqueCount + i) * BUILDING_VERTEX_FLOATS + 14);
      return g > r + 0.1 && b > r + 0.1 ? [point[2]] : [];
    });
    expect((Math.max(...roof) - Math.min(...roof)) / metres).toBeCloseTo(1.55, 1);
  });

  it('draws the buildings between the east rotary and LOGGIA with their surveyed outlines', () => {
    const mesh = buildBuildingMesh();
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const id of [810204711, 543224511, 543224513, 289965008, 289964948]) {
      const ring = osm.find((element) => element.id === id)!.geometry!.slice(0, -1);
      expect(houses.features.some(({ properties }) => properties.osm === id)).toBe(false);
      for (const { lon, lat } of ring) {
        expect(translucent.some((point) => point[2] / metres > 4 && distanceTo(point, [lon, lat]) < 0.03)).toBe(true);
      }
    }
  });

  it('uses the surveyed apartment wings across from Du Vert and next to the station west exit', () => {
    const mesh = buildBuildingMesh();
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const [id, minHeight, maxHeight] of [[342225541, 19, 22], [177575789, 22, 26]]) {
      const ring = osm.find((element) => element.id === id)!.geometry!.slice(0, -1);
      for (const { lon, lat } of ring) {
        expect(translucent.some((point) => point[2] / metres >= minHeight &&
          point[2] / metres <= maxHeight && distanceTo(point, [lon, lat]) < 0.03), String(id)).toBe(true);
      }
      expect(houses.features.some(({ properties }) => properties.osm === id), String(id)).toBe(false);
    }
  });

  it('aligns the grocery floor to its street-facing side on sloping ground', () => {
    const mesh = buildBuildingMesh(undefined, undefined, ([lon]) => lon > 139.52582 ? 9 : 2);
    const corner = [139.5255367, 35.4468993];
    const eave = Array.from({ length: mesh.translucentCount }, (_, i) => (mesh.opaqueCount + i) * BUILDING_VERTEX_FLOATS).find((i) => {
      const point = Array.from(mesh.vertices.subarray(i, i + 3));
      return point[2] / metres > 12 && distanceTo(point, corner) < 0.03;
    })!;
    expect(mesh.vertices[eave + 14] / metres).toBeGreaterThan(8.9);
  });

  it('extrudes the verified footprints for the three separate retail buildings', () => {
    expect(RETAIL_BUILDINGS.map(({ osmId }) => osmId)).toEqual([543224505, 543224509, 543224507]);
    const mesh = buildBuildingMesh();
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    for (const { osmId } of RETAIL_BUILDINGS) {
      const ring = osm.find((element) => element.id === osmId)!.geometry!.slice(0, -1);
      for (const { lon, lat } of ring) {
        expect(translucent.some((point) => point[2] / metres > 5 && distanceTo(point, [lon, lat]) < 0.03)).toBe(true);
      }
    }
  });

  it('renders an upper floor above the open parking level at Gusto', () => {
    const mesh = buildBuildingMesh();
    const translucent = vertexPositions(mesh, mesh.opaqueCount, mesh.opaqueCount + mesh.translucentCount);
    const streetCorner = [139.5237721, 35.4394441];
    const atCorner = translucent.filter((point) => distanceTo(point, streetCorner) < 0.03);
    expect(atCorner.some((point) => point[2] / metres > 3 && point[2] / metres < 4)).toBe(true);
    expect(atCorner.every((point) => point[2] / metres > 3)).toBe(true);
  });

  it('uses only the main Gusto roof for the georeferenced 2D footprint', () => {
    const mesh = buildBuildingMesh();
    const ring = osm.find((element) => element.id === 543224507)!.geometry!.slice(0, -1);
    for (const { lon, lat } of ring) {
      const flatRoofHeights = [];
      for (let i = mesh.opaqueCount * BUILDING_VERTEX_FLOATS; i < mesh.vertices.length; i += BUILDING_VERTEX_FLOATS) {
        const point = mesh.vertices.subarray(i, i + 6);
        // The flat-roof flag shares the surface detail attribute.
        if (point[5] < 0 && distanceTo(Array.from(point), [lon, lat]) < 0.03) flatRoofHeights.push(point[2] / metres);
      }
      expect(flatRoofHeights.length).toBeGreaterThan(0);
      expect(flatRoofHeights.every((height) => height > 7)).toBe(true);
    }
  });

  it('fills all 17 original OSM roofs including their concave outlines', () => {
    const mesh = buildBuildingMesh();
    expect(SUNSTAGE_BLOCKS).toHaveLength(17);
    expect(new Set(SUNSTAGE_BLOCKS.map((block) => block.id)).size).toBe(17);
    const roofs: number[][][] = [];
    for (let i = mesh.opaqueCount; i < mesh.opaqueCount + mesh.translucentCount; i += 3) {
      if (mesh.vertices[i * BUILDING_VERTEX_FLOATS + 5] < 0) roofs.push(vertexPositions(mesh, i, i + 3));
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
