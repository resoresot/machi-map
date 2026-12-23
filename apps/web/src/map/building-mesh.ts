import type { FeatureCollection, Point, Polygon } from 'geojson';
import { MercatorCoordinate } from 'maplibre-gl';
import { METRES_PER_LAT, METRES_PER_LON, pointAlong, ringCentre, STATION_FLOOR_METRES, STATION_ROOFS, type StationBuilding } from './station-buildings';
import type { GroundHeight, Position } from './terrain';
import { distanceM, samplesAlong, shikiTrackGround, STATION_HEIGHT, trackElevation, viaductGround, VIADUCT_DECK_OFFSET, type RailData } from './rail';
import { SHIKI_RAIL_PORTAL } from './shiki-corridor';
import { shikiBrickBridge, shikiPromenade3D, shikiRailPortal } from './shiki-structures';
import { RYOKUENTOSHI_STATION_OSM_ID, ryokuentoshiStationFaces, STATION_SCENE_ANCHOR, STATION_SCENE_ANGLE } from './ryokuentoshi-station';
import sunStage from '../../../../packages/map-style/sunstage.json';
import sceneryLandmarks from '../../../../packages/map-style/scenery-landmarks.json';
import campusModels from '../../../../packages/map-style/campus-models.json';

type XY = [number, number];
type XYZ = [number, number, number];
type Triangle = [number, number, number];
type HouseProperties = { v: number; s: number; w?: number; lod?: 'coarse' | 'medium' | 'detail'; osm?: number };
export type CampusFootprints = FeatureCollection<Polygon, { osm: number; campus: string; name: string; levels: number }>;
export type HousePoints = FeatureCollection<Point, HouseProperties>;
type Block = typeof sunStage.blocks[number];

export const SUNSTAGE_BLOCKS = sunStage.blocks;
export const SCENERY_ORIGIN: XY = [139.523, 35.44];
export const BUILDING_VERTEX_FLOATS = 15;

// Shared with buildings-shaders.ts through GLSL constants.
export const Material = {
  Plain: 0,
  SunStage: 4,
  Station: 7,
  Steel: 8,
  Glass: 9,
  Paving: 10,
  Foliage: 11,
  SunStageRoofEquipment: 12,
} as const;

type MaterialId = typeof Material[keyof typeof Material];
type Surface = readonly [MaterialId, XYZ];

const ORIGIN = MercatorCoordinate.fromLngLat(SCENERY_ORIGIN);
// Preserve the map's vertical scale while allowing building-specific floor counts.
const SUNSTAGE_FLOOR_METRES = 4;
// The 8-pixel height grid smooths dips that are present in the displayed DEM.
const TERRAIN_FOOTING_MARGIN = 2.1;
// Clean hand-drawn white facade with pale cool shadow and crisp roof to match the reference style.
const SUN_TILE: XYZ = [0.97, 0.97, 0.96];
const SUN_TILE_EAST: XYZ = [0.92, 0.94, 0.96];
const SUN_ROOF: XYZ = [0.98, 0.98, 0.97];

export type BuildingMesh = { vertices: Float32Array; opaqueCount: number; translucentCount: number; railCount: number; stationCount: number; viaductGround: number };

const cross = (a: XY, b: XY, c: XY) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// The OSM roofs are simple rings. Clip convex ears without bridging the concave corners.
function triangulate(ring: XY[]): Triangle[] {
  const remaining = ring.map((_, i) => i);
  const triangles: Triangle[] = [];
  while (remaining.length > 3) {
    const ear = remaining.findIndex((b, i, indices) => {
      const a = indices[(i + indices.length - 1) % indices.length];
      const c = indices[(i + 1) % indices.length];
      const [p, q, r] = [ring[a], ring[b], ring[c]];
      return cross(p, q, r) > 1e-6 && !indices.some((j) =>
        j !== a && j !== b && j !== c &&
        cross(p, q, ring[j]) >= 0 && cross(q, r, ring[j]) >= 0 && cross(r, p, ring[j]) >= 0);
    });
    if (ear < 0) throw new Error('Invalid building roof ring');
    triangles.push([remaining[(ear + remaining.length - 1) % remaining.length], remaining[ear],
      remaining[(ear + 1) % remaining.length]]);
    remaining.splice(ear, 1);
  }
  triangles.push([remaining[0], remaining[1], remaining[2]]);
  return triangles;
}

const pointAt = ([x, y]: XY, z: number): XYZ => [x, y, z];
const rectangle = (w: number, d: number, x = 0, y = 0): XY[] =>
  [[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]];

function localPlane(points: XYZ[]): XY[] {
  const relative = points.map(([x, y, z]) => [x - points[0][0], y - points[0][1], z - points[0][2]] as XYZ);
  const [dx, dy, dz] = relative[1];
  const length = Math.hypot(dx, dy, dz);
  const u = relative.map(([x, y, z]) => (x * dx + y * dy + z * dz) / length);
  // Coordinates are measured along the face, even on a sloping roof.
  const basis = relative[2].map((v, i) => v - u[2] * relative[1][i] / length);
  const height = Math.hypot(...basis);
  return relative.map(([x, y, z], i) => [u[i], (x * basis[0] + y * basis[1] + z * basis[2]) / height]);
}

class Building {
  private readonly anchor: MercatorCoordinate;
  private readonly latitude: number;
  private readonly metre: number;
  private readonly cos: number;
  private readonly sin: number;
  private readonly ground: number;
  private readonly heightAt: GroundHeight;

  constructor(private readonly vertices: number[], [lon, lat]: XY, heightAt: GroundHeight, angle = 0, datum?: number) {
    this.anchor = MercatorCoordinate.fromLngLat([lon, lat]);
    this.latitude = lat;
    this.metre = this.anchor.meterInMercatorCoordinateUnits();
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
    this.heightAt = heightAt;
    this.ground = datum ?? heightAt([lon, lat]);
  }

  private footing([x, y]: XY) {
    const east = x * this.cos - y * this.sin;
    const north = x * this.sin + y * this.cos;
    return Math.min(this.ground, this.heightAt([
      (this.anchor.x + east / METRES_PER_LON / 360) * 360 - 180,
      this.latitude + north / METRES_PER_LAT,
    ]));
  }

  face(points: XYZ[], [material, rgb]: Surface, uv?: XY[], detail = 0, boundary?: boolean[], foundationDrop = 0, vertexGround?: number[]) {
    const plane = localPlane(points);
    const edges = plane.map((a, i) => {
      const b = plane[(i + 1) % plane.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return (p: XY) => boundary?.[i] === false ? -1 : Math.max(0, cross(a, b, p) / length);
    });

    for (let i = 1; i < points.length - 1; i++) {
      for (const j of [0, i, i + 1]) {
        const [x, y, z] = points[j];
        const east = x * this.cos - y * this.sin;
        const north = x * this.sin + y * this.cos;
        const px = east / METRES_PER_LON / 360;
        const lat = this.latitude + north / METRES_PER_LAT;
        const py = MercatorCoordinate.fromLngLat([0, lat]).y;
        // Lower only the buried edge of foundations on sloping ground. Upper floors stay level.
        const base = vertexGround?.[j] ?? (z < 0 ? this.footing([x, y]) - foundationDrop - TERRAIN_FOOTING_MARGIN : this.ground);
        const [s, t] = (uv ?? plane)[j];
        // Disabled edges have a negative constant distance, masked by the shader.
        const distances = edges.map((distance) => distance(plane[j]));
        if (distances.length === 3) distances.push(-1);
        this.vertices.push((this.anchor.x - ORIGIN.x) + px, py - ORIGIN.y, z * this.metre,
          s, t, detail, ...distances, material, ...rgb, base * this.metre);
      }
    }
  }

  walls(ring: XY[], bottom: number, top: number, surface: Surface, floors = 0, hasFront = false,
    skipEdge?: (a: XY, b: XY) => boolean) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (skipEdge?.(a, b)) return;
      const bays = Math.max(1, Math.round(width / (floors > 2 ? 4.2 : 3.4)));
      const shade = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 1 : 0.94;
      const color = surface[1].map((value) => value * shade) as XYZ;
      const detail = Number((hasFront && i === 0) || (surface[0] === Material.SunStage && width >= 8));
      // A straight footing can bridge a dip even if both corners are buried.
      // Sample along the edge and lower the buried edge only, keeping the eaves level.
      let foundationDrop = 0;
      if (bottom < 0) {
        const start = this.footing(a), end = this.footing(b);
        const steps = Math.ceil(width / 0.75);
        for (let j = 1; j < steps; j++) {
          const f = j / steps;
          const sample: XY = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          foundationDrop = Math.max(foundationDrop, start + (end - start) * f - this.footing(sample));
        }
      }
      this.face([pointAt(a, bottom), pointAt(b, bottom), pointAt(b, top), pointAt(a, top)], [surface[0], color],
        [[0, 0], [bays, 0], [bays, floors], [0, floors]], detail, undefined, foundationDrop);
    });
  }

  box(ring: XY[], bottom: number, top: number, sides: Surface, roof: Surface, floors = 0, hasFront = false) {
    this.walls(ring, bottom, top, sides, floors, hasFront);
    this.face(ring.map((p) => pointAt(p, top)), roof);
  }

  roof(ring: XY[], top: number, surface: Surface, flatFootprint = true,
    hideEdge?: (a: XY, b: XY) => boolean) {
    for (const corners of triangulate(ring)) {
      // A negative detail value marks the main roof for the 2D projection.
      this.face(corners.map((i) => pointAt(ring[i], top)), surface, undefined, flatFootprint ? -1 : 0,
        corners.map((i, k) => {
          const j = corners[(k + 1) % 3];
          return (i + 1) % ring.length === j && !hideEdge?.(ring[i], ring[j]);
        }));
    }
  }
}

function clipEast(ring: XY[], cut: number, keep: 1 | -1): XY[] {
  return ring.flatMap<XY>((a, index) => {
    const b = ring[(index + 1) % ring.length];
    const inside = keep * (a[0] - cut) >= 0;
    const nextInside = keep * (b[0] - cut) >= 0;
    if (inside === nextInside) return inside ? [a] : [];
    const intersection: XY = [cut, a[1] + (b[1] - a[1]) * (cut - a[0]) / (b[0] - a[0])];
    return inside ? [a, intersection] : [intersection];
  });
}

function addSunStage(vertices: number[], block: Block, heightAt: GroundHeight) {
  const building = new Building(vertices, [block.lon, block.lat], heightAt);
  const ring = block.g as XY[];
  const signedArea = ring.reduce((sum, p, i) => sum + cross([0, 0], p, ring[(i + 1) % ring.length]), 0);
  const ccw = signedArea > 0 ? ring : [...ring].reverse();
  const tile = block.id === 'e9' || block.id === 'e10' || block.id === 'e11' ? SUN_TILE_EAST : SUN_TILE;
  const cuts = block.steps.map(({ east }) => east);
  const levelling = [block.levels, ...block.steps.map(({ levels }) => levels)];
  const heightAtEast = (east: number) =>
    levelling[cuts.filter((cut) => cut <= east).length] * SUNSTAGE_FLOOR_METRES;
  const sameCut = (a: XY, b: XY) => a[0] === b[0] && cuts.includes(a[0]);

  for (const [i, levels] of levelling.entries()) {
    const west = i === 0 ? ccw : clipEast(ccw, cuts[i - 1], 1);
    const wing = i < cuts.length ? clipEast(west, cuts[i], -1) : west;
    const top = levels * SUNSTAGE_FLOOR_METRES;
    building.walls(wing, -2, top, [Material.SunStage, tile], levels, false, sameCut);
    building.roof(wing, top, [Material.Plain, SUN_ROOF], true, sameCut);

    if (i >= cuts.length) continue;
    const lower = levelling[i + 1] * SUNSTAGE_FLOOR_METRES;
    for (const [j, a] of wing.entries()) {
      const b = wing[(j + 1) % wing.length];
      if (a[0] !== cuts[i] || b[0] !== cuts[i]) continue;
      building.face([pointAt(a, lower), pointAt(b, lower), pointAt(b, top), pointAt(a, top)],
        [Material.Plain, tile]);
    }
  }

  for (const { east, north, width, depth, rise } of block.roofCores) {
    const base = heightAtEast(east);
    const core = rectangle(width, depth, east, north);
    building.walls(core, base, base + rise, [Material.Plain, tile]);
    building.roof(core, base + rise, [Material.SunStageRoofEquipment, SUN_ROOF]);
  }
}

const CONCRETE: Surface = [Material.Station, [0.97, 0.94, 0.88]];
const PALE_CONCRETE: Surface = [Material.Plain, [0.99, 0.98, 0.95]];
const YAMAMOTO_CONCRETE: Surface = [Material.Station, [0.77, 0.77, 0.76]];
const YAMAMOTO_SLAB: Surface = [Material.Plain, [0.88, 0.88, 0.875]];
const YAMAMOTO_ARCADE: Surface = [Material.Plain, [0.62, 0.62, 0.615]];
const STEEL: Surface = [Material.Steel, [0.64, 0.71, 0.73]];
const GLASS: Surface = [Material.Glass, [0.57, 0.78, 0.87]];
const DECK: Surface = [Material.Plain, [0.82, 0.79, 0.73]];
const BALLAST: Surface = [Material.Plain, [0.88, 0.84, 0.77]];
const RAIL_INK: Surface = [Material.Plain, [0.23, 0.21, 0.19]];
const SLEEPER: Surface = [Material.Plain, [0.49, 0.40, 0.32]];
const RETAIL_WALL: Surface = [Material.Station, [0.89, 0.90, 0.83]];
const RETAIL_ROOF: Surface = [Material.Plain, [0.94, 0.92, 0.87]];
const GUSTO_TILES: Surface = [Material.Plain, [0.86, 0.76, 0.63]];
const GUSTO_WINDOW: Surface = [Material.Glass, [0.55, 0.67, 0.72]];

function addStationUpperFloors(vertices: number[], centre: Position, groundRing: XY[], heightAt: GroundHeight,
  profile: typeof STATION_ROOFS[string], isAnnex: boolean) {
  const angle = (isAnnex ? 0 : profile.angle ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const ring = groundRing.map(([x, y]): XY => [x * cos + y * sin, -x * sin + y * cos]);
  if (ring.reduce((sum, p, i) => sum + cross([0, 0], p, ring[(i + 1) % ring.length]), 0) < 0) ring.reverse();
  const west = Math.min(...ring.map(([x]) => x)), east = Math.max(...ring.map(([x]) => x));
  const south = Math.min(...ring.map(([, y]) => y)), north = Math.max(...ring.map(([, y]) => y));
  const building = new Building(vertices, centre, heightAt, angle);
  const base = profile.base * STATION_FLOOR_METRES;
  const swap = (points: XY[]) => points.map(([x, y]): XY => [y, x]);
  const metal: Surface = [Material.Plain, [0.76, 0.78, 0.77]];

  for (const [u0, v0, u1, v1, levels, style] of (isAnnex ? profile.annex ?? [] : profile.upper)) {
    const x0 = west + (east - west) * u0, x1 = west + (east - west) * u1;
    const y0 = south + (north - south) * v0, y1 = south + (north - south) * v1;
    const cut = (points: XY[], a: number, b: number) => clipEast(clipEast(points, a, 1), b, -1);
    const volume = swap(cut(swap(cut(ring, x0, x1)), y0, y1));
    const top = levels * STATION_FLOOR_METRES;
    if (volume.length < 3) continue;
    if (!style || style === 'barrel') {
      building.walls(volume, base, top, YAMAMOTO_CONCRETE, Math.max(1, Math.round(levels - profile.base)));
      building.roof(volume, top, YAMAMOTO_SLAB, false);
    }
    if (!style) continue;

    const segments = style === 'lean-to' ? 1 : 6;
    const rise = style === 'lean-to' ? 3.0 : style === 'barrel' ? 1.30 : 0.85;
    const roof = (t: number) => top + 0.18 + rise * (style === 'lean-to' ? t : Math.sin(t * Math.PI));
    const xs = volume.map(([x]) => x), ys = volume.map(([, y]) => y);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [front, back] = [Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i < segments; i++) {
      const a = i / segments, b = (i + 1) / segments;
      const low = front + (back - front) * a, high = front + (back - front) * b;
      const bays = Math.max(2, Math.round((right - left) / 1.45));
      const clipped = swap(cut(swap(volume), low, high));
      const panel = clipped.filter(([x, y], j) => {
        const previous = clipped.at(j - 1)!;
        return Math.hypot(x - previous[0], y - previous[1]) > 1e-6;
      });
      if (panel.length < 3) continue;
      const chord = ([x, y]: XY): XYZ => [x, y, roof(a) + (roof(b) - roof(a)) * (y - low) / (high - low)];
      for (const corners of triangulate(panel)) {
        const points = corners.map((j) => panel[j]);
        building.face(points.map(chord), style === 'barrel' ? metal : GLASS,
          points.map(([x, y]) => [bays * (x - left) / (right - left), (y - low) / (high - low)]), 1,
          corners.map((j, k) => (j + 1) % panel.length === corners[(k + 1) % 3]));
      }
    }
    if (style !== 'barrel') {
      for (const x of [left + 0.25, right - 0.25]) {
        for (const y of [front + 0.3, back - 0.3]) {
          building.box(rectangle(0.24, 0.24, x, y), base, top + 0.18, STEEL, STEEL);
        }
      }
    }
  }
}

function addStationBuilding(vertices: number[], landmark: StationBuilding, heightAt: GroundHeight) {
  for (const part of landmark.parts) {
    const centre = ringCentre(part.ring);
    const local = part.ring.map(([lon, lat]): XY => [(lon - centre[0]) * METRES_PER_LON, (lat - centre[1]) * METRES_PER_LAT]);
    const frontIndex = part.front ?? local.reduce((longest, a, i) => {
      const length = ([x, y]: XY, [u, v]: XY) => Math.hypot(x - u, y - v);
      return length(a, local[(i + 1) % local.length]) > length(local[longest], local[(longest + 1) % local.length]) ? i : longest;
    }, 0);
    const a = local[frontIndex], b = local[(frontIndex + 1) % local.length];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const direction = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const ring = local.map(([x, y]): XY => [x * cos + y * sin, -x * sin + y * cos]);
    const edge = ring[frontIndex], next = ring[(frontIndex + 1) % ring.length];
    const area = ring.reduce((sum, p, i) => sum + cross([0, 0], p, ring[(i + 1) % ring.length]), 0);
    const ccw = area > 0 ? ring : [...ring].reverse();
    const inward = Math.sign(area);
    const building = new Building(vertices, centre, heightAt, angle);
    const profile = STATION_ROOFS[landmark.name];
    const top = profile.base * STATION_FLOOR_METRES;
    const arcade = STATION_FLOOR_METRES;

    building.walls(ccw, arcade, top, YAMAMOTO_CONCRETE, Math.round((top - arcade) / arcade));
    building.roof(ccw, top, YAMAMOTO_SLAB);
    // A recessed wall reads through the concrete columns as a shaded arcade.
    const recess = ccw.map(([x, y]): XY => [0.84 * x, 0.84 * y]);
    building.walls(recess, -1.3, arcade, YAMAMOTO_ARCADE);
    for (const [x, y] of ccw) {
      building.box(rectangle(0.95, 0.95, x * 0.94, y * 0.94), -1.3, arcade, YAMAMOTO_SLAB, YAMAMOTO_SLAB);
    }
    const bays = Math.max(2, Math.round(direction / 5.4));
    for (let bay = 1; bay < bays; bay++) {
      const x = edge[0] + direction * bay / bays;
      building.box(rectangle(0.82, 0.82, x, edge[1] + inward * 0.6), -1.3, arcade, YAMAMOTO_SLAB, YAMAMOTO_SLAB);
    }
    const [mid, y] = [(edge[0] + next[0]) / 2, edge[1]];

    // Offset the steel galleries from the wall so each casts a distinct edge.
    const balconyWidth = direction * 0.83;
    const railY = y - inward * 1.0;
    for (let z = arcade; z + 0.5 < top; z += arcade) {
      building.box(rectangle(balconyWidth, 1.48, mid, y - inward * 0.49), z - 0.22, z, STEEL, STEEL);
      const x0 = mid - balconyWidth / 2, x1 = mid + balconyWidth / 2;
      building.face([[x0, railY, z + 0.07], [x1, railY, z + 0.07], [x1, railY, z + 0.98], [x0, railY, z + 0.98]],
        STEEL, [[0, 0], [bays, 0], [bays, 1], [0, 1]], 1);
    }

    if (part.front !== null && landmark.name !== 'G・F') {
      const stepWidth = Math.min(0.22 * direction, 5.4);
      for (let level = 0; level < (landmark.name === 'OBERISK' ? 3 : 2); level++) {
        const sign = level % 2 ? -1 : 1;
        const z = level * arcade;
        const x0 = mid + direction * 0.27 - sign * stepWidth / 2;
        const x1 = x0 + sign * stepWidth;
        const stairY = y - inward * 1.45;
        building.face([[x0, stairY, z], [x1, stairY, z + arcade], [x1, stairY, z + arcade + 0.75], [x0, stairY, z + 0.75]], STEEL,
          [[0, 0], [4, 0], [4, 1], [0, 1]], 1);
        building.face([[x0, stairY, z], [x1, stairY, z + arcade], [x1, stairY + inward * 1.2, z + arcade], [x0, stairY + inward * 1.2, z]], STEEL);
      }
    }

    if (part.front !== null && landmark.name === 'LOGGIA') {
      const screen = (i: number) => [mid + (i / 8 - 0.5) * direction * 0.88, y - inward * (0.45 + 2.55 * Math.sin(i * Math.PI / 8))];
      for (let i = 0; i < 8; i++) {
        const [x0, y0] = screen(i), [x1, y1] = screen(i + 1);
        building.face([[x0, y0, arcade], [x1, y1, arcade], [x1, y1, top + 0.9], [x0, y0, top + 0.9]], GLASS,
          [[0, 0], [1, 0], [1, landmark.floors], [0, landmark.floors]], 1);
      }
    }

    addStationUpperFloors(vertices, centre, local, heightAt, profile, part.front === null);
  }
}

function closedRing(ring: number[][]): Position[] {
  const first = ring[0], last = ring.at(-1)!;
  return (first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring) as Position[];
}

function localPoint([lon, lat]: Position, centre: Position): XY {
  return [(lon - centre[0]) * METRES_PER_LON, (lat - centre[1]) * METRES_PER_LAT];
}

function addFootprint(vertices: number[], coordinates: number[][], bottom: number, top: number, heightAt: GroundHeight,
  walls: Surface, storeys: number, roof = PALE_CONCRETE) {
  const points = closedRing(coordinates);
  const centre = ringCentre(points);
  const ring = points.map((p) => localPoint(p, centre));
  const area = ring.reduce((sum, p, i) => sum + cross([0, 0], p, ring[(i + 1) % ring.length]), 0);
  if (area < 0) ring.reverse();
  const building = new Building(vertices, centre, heightAt);
  building.walls(ring, bottom, top, walls, storeys);
  building.roof(ring, top, roof);
}

function addShoppingBuilding(vertices: number[], landmark: StationBuilding, heightAt: GroundHeight) {
  const part = landmark.parts[0];
  const centre = ringCentre(part.ring);
  const ring = part.ring.map((point) => localPoint(point, centre));
  const building = new Building(vertices, centre, heightAt);
  const life = landmark.osmId === 543224505;
  const storeys = landmark.floors;
  const floor = STATION_FLOOR_METRES;
  const top = storeys * floor;
  const front = life ? [7, 8, 9] : [3, 4, 5];
  const passageEdges = new Set(front.map((index) => ring[index]));
  const ccw = [...ring].reverse();

  building.walls(ccw, -1.3, floor, RETAIL_WALL, 1);
  building.walls(ccw, floor, top, RETAIL_WALL, storeys - 1, false, (_, b) => passageEdges.has(b));
  building.roof(ccw, top, life ? [Material.Plain, [0.91, 0.90, 0.87]] : RETAIL_ROOF);
  for (const index of front) {
    const [x, y] = ring[index];
    const [u, v] = ring[(index + 1) % ring.length];
    const length = Math.hypot(u - x, v - y);
    if (length < 2) {
      building.face([[x, y, floor], [u, v, floor], [u, v, top], [x, y, top]], RETAIL_WALL);
      continue;
    }
    const at = (along: number, inset: number, z: number): XYZ => [x + (u - x) * along + (v - y) * inset / length,
      y + (v - y) * along - (u - x) * inset / length, z];
    const wall = (inset: number, low: number, high: number, surface: Surface) => {
      const bays = Math.max(1, Math.round(length / 3.2));
      building.face([at(0, inset, low), at(1, inset, low), at(1, inset, high), at(0, inset, high)],
        surface, [[0, 0], [bays, 0], [bays, 1], [0, 1]]);
    };
    wall(2.0, floor, top, RETAIL_WALL);
    wall(0, floor, floor + 0.40, PALE_CONCRETE);
    wall(0, top - 0.34, top, PALE_CONCRETE);
    wall(0.16, floor + 0.40, floor + 1.10, GLASS);
    building.face([at(0, 0, floor), at(1, 0, floor), at(1, 2, floor), at(0, 2, floor)], RETAIL_ROOF);
    const bays = Math.max(1, Math.round(length / 6.5));
    for (let bay = 0; bay <= bays; bay++) {
      const x0 = Math.max(0, bay / bays - 0.24 / length);
      const x1 = Math.min(1, bay / bays + 0.24 / length);
      const columns = [at(x0, 0.05, 0), at(x1, 0.05, 0), at(x1, 0.58, 0), at(x0, 0.58, 0)];
      building.box(columns.reverse().map(([a, b]): XY => [a, b]), floor, top - 0.34, PALE_CONCRETE, PALE_CONCRETE);
    }
  }
}

function addGusto(vertices: number[], landmark: StationBuilding, heightAt: GroundHeight) {
  const part = landmark.parts[0];
  const centre = ringCentre(part.ring);
  const ring = part.ring.map((point) => localPoint(point, centre));
  const building = new Building(vertices, centre, heightAt);
  const floor = STATION_FLOOR_METRES;
  const top = landmark.floors * floor;
  const ccw = [...ring].reverse();
  // The restaurant occupies the upper floor. The street-level slab is supported by columns around the parking area.
  building.walls(ccw, floor, top, GUSTO_TILES);
  building.roof(ccw, top, [Material.Plain, [0.78, 0.82, 0.82]]);
  building.roof(ccw, floor, GUSTO_TILES, false);
  for (const corner of [0, 1, 2, 7]) {
    const [x, y] = ring[corner];
    building.box(rectangle(0.85, 0.85, x * 0.89, y * 0.89), -1.3, floor, GUSTO_TILES, GUSTO_TILES);
  }
  const front = part.front!;
  const [x0, y0] = ring[front], [x1, y1] = ring[(front + 1) % ring.length];
  const width = Math.hypot(x1 - x0, y1 - y0);
  const frontage = (along: number, out: number, z: number): XYZ =>
    [x0 + (x1 - x0) * along - (y1 - y0) * out / width,
      y0 + (y1 - y0) * along + (x1 - x0) * out / width, z];
  building.face([frontage(0.09, 0.04, floor + 0.9), frontage(0.91, 0.04, floor + 0.9),
    frontage(0.91, 0.04, top - 0.45), frontage(0.09, 0.04, top - 0.45)], GUSTO_WINDOW,
  [[0, 0], [4, 0], [4, 1], [0, 1]], 1);

  // Street-side access runs parallel to the upper dining room, outside the parking bays.
  const steps = 17;
  for (let step = 0; step < steps; step++) {
    const a = 0.16 + 0.68 * step / steps, b = 0.16 + 0.68 * (step + 1) / steps;
    const z = floor * (1 - step / steps), lower = z - floor / steps;
    building.face([frontage(a, 0.22, z), frontage(b, 0.22, z), frontage(b, 1.46, z), frontage(a, 1.46, z)], DECK);
    building.face([frontage(b, 0.22, z), frontage(b, 0.22, lower), frontage(b, 1.46, lower), frontage(b, 1.46, z)], DECK);
  }
  building.face([frontage(0.16, 1.46, floor), frontage(0.84, 1.46, 0),
    frontage(0.84, 1.46, 0.9), frontage(0.16, 1.46, floor + 0.9)], STEEL,
  [[0, 0], [9, 0], [9, 1], [0, 1]], 1);
}

const SUNSTAGE_CENTRE_IDS = new Set([
  'sunstage-east-community-centre',
  'sunstage-west-management-centre',
]);

function addSceneryLandmarks(vertices: number[], heightAt: GroundHeight) {
  for (const { id, ring: coordinates, height, glassEdges, storefrontEdge, balconies, wallColour, roofColour, roofForms, facadePanels } of sceneryLandmarks) {
    if (!SUNSTAGE_CENTRE_IDS.has(id)) continue;
    const ring = coordinates as Position[];
    const centre = ringCentre(ring);
    const local = ring.map((point) => localPoint(point, centre));
    const winding = Math.sign(local.reduce((sum, point, i) => sum + cross([0, 0], point, local[(i + 1) % local.length]), 0));
    // The east-facing shop opens onto the uphill side. The rendered DEM at
    // that entrance is around 0.65m higher than the coarser height grid.
    const entrance = storefrontEdge === undefined ? undefined : pointAlong(ring[storefrontEdge], ring[storefrontEdge + 1], 0.5);
    const datum = entrance && Math.max(heightAt(centre), heightAt(entrance) + 0.65);
    const building = new Building(vertices, centre, heightAt, 0, datum);
    const ccw = winding > 0 ? local : [...local].reverse();
    const floors = Math.round(height / STATION_FLOOR_METRES);
    const walls: Surface = wallColour ? [Material.Plain, wallColour as XYZ]
      : balconies ? [Material.Station, balconies.wall as XYZ] : CONCRETE;
    building.walls(ccw, -1.3, height, walls, floors);
    building.roof(ccw, height, roofColour ? [Material.Plain, roofColour as XYZ] : PALE_CONCRETE);
    for (const part of roofForms ?? []) {
      const { ring, eave, rise, colour } = part;
      const form = ring.map((point) => localPoint(point as Position, centre));
      const paint: Surface = [Material.Plain, colour as XYZ];
      if ('peak' in part) {
        const ridge = pointAt(localPoint(part.peak as Position, centre), eave + rise);
        for (const [i, a] of form.entries()) {
          const b = form[(i + 1) % form.length];
          const shade = b[1] < a[1] ? 0.85 : 1;
          building.face([pointAt(a, eave), pointAt(b, eave), ridge],
            [Material.Plain, paint[1].map((value) => value * shade) as XYZ], undefined, 0, [true, false, false]);
        }
      } else if ('gable' in part) {
        const [sw, se, ne, nw] = form;
        const south = pointAt(pointAlong(sw, se, 0.5), eave + rise);
        const north = pointAt(pointAlong(nw, ne, 0.5), eave + rise);
        const [a, b, c, d] = form.map((point) => pointAt(point, eave));
        building.face([a, south, north, d], paint);
        const shaded: Surface = [Material.Plain, paint[1].map((value) => value * 0.89) as XYZ];
        building.face([south, b, c, north], shaded);
        building.face([a, b, south], walls);
        building.face([c, d, north], walls);
      } else {
        const grounded = part.grounded ?? false;
        building.walls(form, eave, eave + rise, grounded ? walls : paint);
        building.roof(form, eave + rise, paint, grounded);
      }
    }
    const panel = (edge: number, bottom: number, top: number, surface: Surface, inset: number,
      depth = 0.04, end = 1 - inset, windowBays?: number) => {
      const [x, y] = local[edge];
      const [u, v] = local[(edge + 1) % local.length];
      const [dx, dy] = [u - x, v - y];
      const width = Math.hypot(dx, dy);
      const point = (along: number, z: number, offset = depth): XYZ =>
        [x + dx * along + winding * dy * offset / width, y + dy * along - winding * dx * offset / width, z];
      const bays = windowBays ?? Math.max(1, Math.round(width / 2.4));
      building.face([point(inset, bottom), point(end, bottom), point(end, top), point(inset, top)],
        surface, [[0, 0], [bays, 0], [bays, 1], [0, 1]], 1);
      if (depth > 0.04) {
        building.face([point(inset, bottom, 0), point(end, bottom, 0),
          point(end, bottom), point(inset, bottom)], PALE_CONCRETE);
      }
    };
    for (const { edge, bottom, top, span, colour, bays } of facadePanels ?? []) {
      panel(edge, bottom, top, [Material.Glass, colour as XYZ], span[0], 0.04, span[1], bays);
    }
    for (const edge of glassEdges ?? []) {
      const glazing: Surface = [Material.Glass, [0.34, 0.48, 0.50]];
      const mullion: Surface = [Material.Plain, [0.76, 0.77, 0.73]];
      const bottom = 0.55, top = height - 0.4;
      panel(edge, bottom, top, glazing, 0.01);
      for (const fraction of [0.25, 0.50, 0.75]) {
        const z = bottom + (top - bottom) * fraction;
        panel(edge, z - 0.07, z + 0.07, mullion, 0.01, 0.10);
      }
    }
    if (storefrontEdge !== undefined) {
      panel(storefrontEdge, 0.35, 2.4, [Material.Glass, [0.62, 0.75, 0.75]], 0.08);
      panel(storefrontEdge, 2.55, 3.65, [Material.Plain, [0.22, 0.49, 0.38]], 0.05);
    }
    if (balconies) {
      const shade: Surface = [Material.Glass, [0.43, 0.43, 0.40]];
      const rail: Surface = [Material.Steel, balconies.rail as XYZ];
      for (const edge of balconies.edges) {
        const next = local[(edge + 1) % local.length];
        const [x, y] = local[edge];
        const inset = Math.min(0.12, 0.32 / Math.hypot(next[0] - x, next[1] - y));
        for (let floor = 1; floor < floors; floor++) {
          const z = floor * height / floors;
          panel(edge, z, z + 2.5, shade, inset);
          panel(edge, z - 0.05, z + 1.0, rail, inset, 0.37);
        }
      }
    }
  }
}

export function selectedCampusFootprints(campus?: CampusFootprints) {
  return campus?.features.filter(({ properties }) => CAMPUS_PROFILES.has(properties.osm)) ?? [];
}

const CAMPUS_COLOURS = {
  light: [0.94, 0.93, 0.89], warm: [0.95, 0.88, 0.75], stone: [0.77, 0.77, 0.72], sand: [0.82, 0.70, 0.52],
  rose: [0.67, 0.40, 0.36], dark: [0.40, 0.45, 0.45], zinc: [0.78, 0.83, 0.83], wood: [0.70, 0.47, 0.30],
  solar: [0.39, 0.52, 0.55], garden: [0.53, 0.65, 0.51], yellow: [0.94, 0.73, 0.21],
} satisfies Record<string, XYZ>;
type CampusColour = keyof typeof CAMPUS_COLOURS;
type RoofShape = { roof?: 'gable' | 'barrel' | 'shed'; roofAxis?: 'north'; rise?: number };
type CampusPart = RoofShape & { bounds: number[]; height: number; color: CampusColour; wall?: CampusColour; cross?: boolean };
type CampusFacade = { edges: number[]; bottom: number; top: number; color: CampusColour; depth?: number; span?: number[]; slats?: number };
type CampusProfile = RoofShape & {
  osm: number; eaves: number; levels: number; angle?: number; roofColor: CampusColour; wall?: CampusColour;
  parts?: CampusPart[]; facades?: CampusFacade[]; bridge?: { corners: number[]; clearance: number }; windowless?: boolean;
};
const CAMPUS_PROFILES = new Map(Object.values(campusModels).flatMap(({ buildings }) =>
  (buildings as CampusProfile[]).map((item) => [item.osm, item] as const)));

function clipBox(ring: XY[], [west, south, east, north]: number[]) {
  const swap = (points: XY[]) => points.map(([x, y]): XY => [y, x]);
  const crossSection = (points: XY[], first: number, last: number) => clipEast(clipEast(points, first, 1), last, -1);
  const clipped = swap(crossSection(swap(crossSection(ring, west, east)), south, north));
  return clipped.filter(([x, y], i) => {
    const [a, b] = clipped.at(i - 1)!;
    return Math.hypot(x - a, y - b) > 0.00001;
  });
}

function addCampusVolume(building: Building, ring: XY[], bottom: number, eaves: number,
  walls: Surface, cap: Surface, floors: number, shape: RoofShape, flatFootprint: boolean,
  skipEdge?: (a: XY, b: XY) => boolean) {
  building.walls(ring, bottom, eaves, walls, floors, false, skipEdge);
  if (!shape.roof || !shape.rise) {
    building.roof(ring, eaves, cap, flatFootprint);
    return;
  }
  const axis = shape.roofAxis === 'north' ? 1 : 0;
  const low = Math.min(...ring.map((p) => p[axis])), high = Math.max(...ring.map((p) => p[axis]));
  const count = shape.roof === 'barrel' ? 8 : shape.roof === 'gable' ? 2 : 1;
  const height = (t: number) => eaves + shape.rise! * (shape.roof === 'shed' ? t
    : shape.roof === 'gable' ? 1 - Math.abs(2 * t - 1) : Math.sin(t * Math.PI));
  const edge = (a: XY, b: XY) => ring.some((p, i) =>
    Math.abs(cross(p, ring[(i + 1) % ring.length], a)) < 0.0001
      && Math.abs(cross(p, ring[(i + 1) % ring.length], b)) < 0.0001);
  for (let i = 0; i < count; i++) {
    const start = low + (high - low) * i / count, end = low + (high - low) * (i + 1) / count;
    const band = clipBox(ring, axis ? [-Infinity, start, Infinity, end] : [start, -Infinity, end, Infinity]);
    if (band.length < 3) continue;
    const slope = (height((i + 1) / count) - height(i / count)) / (end - start);
    const upper = (p: XY) => pointAt(p, height(i / count) + (p[axis] - start) * slope);
    const shade = 1 - Math.max(0, Math.min(0.14, slope * 0.50));
    const roofPaint: Surface = [cap[0], cap[1].map((value) => value * shade) as XYZ];
    for (const [j, a] of band.entries()) {
      const b = band[(j + 1) % band.length];
      if (!edge(a, b)) continue;
      const topA = upper(a), topB = upper(b);
      if (topA[2] > eaves + 0.00001 && topB[2] > eaves + 0.00001) {
        building.face([pointAt(a, eaves), pointAt(b, eaves), topB, topA], walls);
      } else if (topB[2] > eaves + 0.00001) {
        building.face([pointAt(a, eaves), pointAt(b, eaves), topB], walls);
      } else if (topA[2] > eaves + 0.00001) {
        building.face([pointAt(a, eaves), pointAt(b, eaves), topA], walls);
      }
    }
    for (const triangle of triangulate(band)) {
      building.face(triangle.map((j) => upper(band[j])), roofPaint, undefined, flatFootprint ? -1 : 0,
        triangle.map((j, k) => edge(band[j], band[triangle[(k + 1) % 3]])));
    }
  }
}

function addCampusBuilding(vertices: number[], feature: CampusFootprints['features'][number], heightAt: GroundHeight) {
  const profile = CAMPUS_PROFILES.get(feature.properties.osm)!;
  const coordinates = closedRing(feature.geometry.coordinates[0]);
  const centre = ringCentre(coordinates);
  const angle = (profile.angle ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const edgeOrder = coordinates.map((point): XY => {
    const [x, y] = localPoint(point, centre);
    return [x * cos + y * sin, -x * sin + y * cos];
  });
  const winding = Math.sign(edgeOrder.reduce((sum, p, i) => sum + cross([0, 0], p, edgeOrder[(i + 1) % edgeOrder.length]), 0));
  const ring = winding > 0 ? edgeOrder : [...edgeOrder].reverse();
  const building = new Building(vertices, centre, heightAt, angle);
  const paint = (colour: CampusColour, windows = false): Surface =>
    [windows ? Material.Station : Material.Plain, CAMPUS_COLOURS[colour]];
  const facade = paint(profile.wall ?? 'light', !profile.windowless);
  const floorCount = Math.min(profile.levels, Math.max(1, Math.round(profile.eaves / 3.3)));
  const bridge = profile.bridge && profile.bridge.corners.map((i) => edgeOrder[i]);
  addCampusVolume(building, ring, -1.3, profile.eaves, facade, paint(profile.roofColor), floorCount, profile, true,
    bridge && ((a, b) => bridge.includes(a) && bridge.includes(b)));
  if (bridge && profile.bridge) {
    const clearance = profile.bridge.clearance;
    const [a, b, c, d] = bridge;
    const bridgeRing = winding > 0 ? bridge : [d, c, b, a];
    building.face(bridgeRing.map((p) => pointAt(p, clearance)), paint('warm'));
    for (const [from, to] of [[a, b], [c, d]]) {
      building.face([pointAt(from, clearance), pointAt(to, clearance), pointAt(to, profile.eaves), pointAt(from, profile.eaves)], GLASS,
        [[0, 0], [10, 0], [10, 2], [0, 2]], 1);
    }
    for (const t of [0.14, 0.83]) {
      const x = (a[0] + d[0]) / 2 * (1 - t) + (b[0] + c[0]) / 2 * t;
      const y = (a[1] + d[1]) / 2 * (1 - t) + (b[1] + c[1]) / 2 * t;
      building.box(rectangle(1.12, 1.12, x, y), -1.3, clearance, paint('yellow'), paint('yellow'));
    }
  }
  const west = Math.min(...ring.map(([x]) => x)), east = Math.max(...ring.map(([x]) => x));
  const south = Math.min(...ring.map(([, y]) => y)), north = Math.max(...ring.map(([, y]) => y));
  for (const part of profile.parts ?? []) {
    const [u, v, w, h] = part.bounds;
    const patch = clipBox(ring, [west + (east - west) * u, south + (north - south) * v,
      west + (east - west) * w, south + (north - south) * h]);
    if (patch.length < 3) continue;
    const bottom = profile.eaves + (profile.rise ?? 0);
    if (part.height <= bottom) continue;
    const side = part.wall ? paint(part.wall) : part.height - bottom > 1.8 ? facade : paint(part.color);
    addCampusVolume(building, patch, bottom, part.height, side, paint(part.color), 1, part, false);
    if (part.cross) {
      const [x, y] = ringCentre(patch);
      const pewter = paint('dark');
      building.box(rectangle(0.18, 0.18, x, y), part.height, part.height + 2.5, pewter, pewter);
      building.box(rectangle(1.54, 0.18, x, y), part.height + 1.52, part.height + 1.7, pewter, pewter);
    }
  }
  for (const { edges, bottom, top, color, depth = 0.08, span = [0, 1], slats = 0 } of profile.facades ?? []) {
    for (const edge of edges) {
      const [a, b] = [edgeOrder[edge], edgeOrder[(edge + 1) % edgeOrder.length]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const length = Math.hypot(dx, dy);
      const at = (step: number, offset: number): XY => [a[0] + dx * step + winding * dy * offset / length,
        a[1] + dy * step - winding * dx * offset / length];
      const [first, last] = span;
      const band = [at(first, -0.02), at(last, -0.02), at(last, depth), at(first, depth)];
      if (winding > 0) band.reverse();
      building.box(band, bottom, top, paint(color), paint(color));
      for (let j = 1; j <= slats; j++) {
        const fraction = first + (last - first) * j / (slats + 1);
        const [x, y] = at(fraction, depth + 0.035);
        building.box(rectangle(0.075, 0.075, x, y), bottom, top, paint('light'), paint('light'));
      }
    }
  }
}

function addRail(vertices: number[], rail: RailData, datum: number, heightAt: GroundHeight) {
  for (const { geometry, properties: { kind, osm } } of rail.features) {
    if (geometry.type === 'Polygon' && (kind === 'station' || kind === 'platform')) {
      if (kind === 'station' && osm === RYOKUENTOSHI_STATION_OSM_ID) continue;
      const station = kind === 'station';
      const base = VIADUCT_DECK_OFFSET + (station ? 1.0 : 0.06);
      addFootprint(vertices, geometry.coordinates[0], base, base + (station ? STATION_HEIGHT : 0.95),
        () => datum, station ? CONCRETE : DECK, station ? 2 : 0);
      continue;
    }
    if (geometry.type === 'Point' && kind === 'pier') {
      const position = geometry.coordinates as Position;
      const foot = heightAt(position);
      const column = new Building(vertices, position, () => foot);
      const top = VIADUCT_DECK_OFFSET - 1.35;
      const corners = rectangle(2.6, 3.6);
      for (const [i, a] of corners.entries()) {
        const b = corners[(i + 1) % corners.length];
        column.face([pointAt(a, -1.8), pointAt(b, -1.8), pointAt(b, top), pointAt(a, top)], DECK,
          undefined, 0, undefined, 0, [foot - 1, foot - 1, datum, datum]);
      }
      continue;
    }
    if (geometry.type !== 'LineString' || (kind !== 'bridge' && kind !== 'approach')) continue;
    const line = geometry.coordinates as Position[];
    const onBridge = kind === 'bridge';
    const end = line.at(-1)!;
    const portal = distanceM(end, SHIKI_RAIL_PORTAL.coordinate) < 5 ? shikiTrackGround(heightAt) : heightAt(end);
    const samples = samplesAlong(line, 3.8);
    if (samples.length < 2) continue;
    const origin = line[0];
    const build = new Building(vertices, origin, () => datum);
    const track = samples.map(({ position, t }, i) => {
      const before = samples[Math.max(0, i - 1)].position;
      const after = samples[Math.min(samples.length - 1, i + 1)].position;
      const [dx, dy] = localPoint(after, before);
      const length = Math.hypot(dx, dy);
      const { ground, offset } = trackElevation(onBridge ? 0 : t, datum, portal);
      const [x, y] = localPoint(position, origin);
      return { ground, offset, point: (across: number, up: number, along = 0): XYZ =>
        [x - dy / length * across + dx / length * along, y + dx / length * across + dy / length * along, offset + up] };
    });
    for (let i = 1; i < track.length; i++) {
      const a = track[i - 1], b = track[i];
      const across = onBridge ? 2.65 : 1.75;
      const strip = (left: number, right: number, up: number, material: Surface) =>
        build.face([a.point(left, up), b.point(left, up), b.point(right, up), a.point(right, up)], material,
          undefined, 0, [false, false, false, false], 0, [a.ground, b.ground, b.ground, a.ground]);
      strip(-across, across, 0, BALLAST);
      if (onBridge) {
        for (const side of [-across, across]) {
          build.face([a.point(side, -1.65), b.point(side, -1.65), b.point(side, 0), a.point(side, 0)], DECK,
            undefined, 0, [true, false, true, false], 0, [a.ground, b.ground, b.ground, a.ground]);
        }
      }
      build.face([a.point(-1.22, 0.06, 0.32), a.point(1.22, 0.06, 0.32), a.point(1.22, 0.06, 0.91), a.point(-1.22, 0.06, 0.91)],
        SLEEPER, undefined, 0, [false, false, false, false], 0, [a.ground, a.ground, a.ground, a.ground]);
      for (const rail of [-0.535, 0.535]) strip(rail - 0.18, rail + 0.18, 0.11, RAIL_INK);
    }
  }
}

export function buildBuildingMesh(
  campus?: CampusFootprints,
  rail?: RailData,
  heightAt: GroundHeight = () => 0,
): BuildingMesh {
  const vertices: number[] = [];
  const appendStructure = ({ anchor, angle, faces }: ReturnType<typeof shikiBrickBridge>, ground?: number) => {
    const structure = new Building(vertices, anchor, heightAt, angle, ground);
    for (const { vertices, color, terrainAt, outline, paving, foliage } of faces) {
      const surface: Surface = [foliage ? Material.Foliage : paving ? Material.Paving : Material.Plain, color];
      if (vertices.length > 4) {
        const ring = vertices.map(([x, y]): XY => [x, y]);
        for (const triangle of triangulate(ring)) {
          const points = triangle.map((index) => vertices[index]);
          structure.face(points, surface, paving ? triangle.map((index) => ring[index]) : undefined, 0, [false, false, false]);
        }
      } else {
        structure.face(vertices, surface, paving ? vertices.map(([x, y]) => [x, y]) : undefined,
          0, outline, 0, terrainAt?.map(heightAt));
      }
    }
  };
  appendStructure(shikiBrickBridge());
  appendStructure(shikiPromenade3D());
  const opaqueCount = vertices.length / BUILDING_VERTEX_FLOATS;
  // Non-SunStage buildings (station blocks, retail, schools/nurseries, and surrounding
  // apartments/facilities) are rendered as hand-drawn 2D sprites rather than 3D meshes.
  // Keep Sun Stage (17 blocks + east/west centres), railway viaduct/station, and Shiki structures in 3D.
  void [campus, addStationBuilding, addShoppingBuilding, addGusto, addCampusBuilding];
  addSceneryLandmarks(vertices, heightAt);
  for (const block of SUNSTAGE_BLOCKS) addSunStage(vertices, block, heightAt);
  const translucentCount = vertices.length / BUILDING_VERTEX_FLOATS - opaqueCount;
  const railGround = rail ? viaductGround(rail, heightAt) : 0;
  if (rail) {
    addRail(vertices, rail, railGround, heightAt);
    appendStructure(shikiRailPortal(), shikiTrackGround(heightAt));
  }
  const stationStart = vertices.length / BUILDING_VERTEX_FLOATS;
  if (rail?.features.some(({ geometry, properties }) => geometry.type === 'Polygon' &&
    properties.kind === 'station' && properties.osm === RYOKUENTOSHI_STATION_OSM_ID)) {
    const station = new Building(vertices, STATION_SCENE_ANCHOR, heightAt, STATION_SCENE_ANGLE, railGround);
    for (const { points, colour, topDown, outline } of ryokuentoshiStationFaces()) {
      station.face(points, [Material.Plain, colour], undefined, topDown ? -1 : 0, outline);
    }
  }
  const stationCount = vertices.length / BUILDING_VERTEX_FLOATS - stationStart;
  const railCount = vertices.length / BUILDING_VERTEX_FLOATS - opaqueCount - translucentCount;
  return { vertices: new Float32Array(vertices), opaqueCount, translucentCount, railCount, stationCount, viaductGround: railGround };
}
