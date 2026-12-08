import { lookoutCircle, SHIKI_BRICK_BRIDGE, SHIKI_RAIL_ANGLE, SHIKI_RAIL_LOOKOUT, SHIKI_RAIL_PORTAL, SHIKI_TREES } from './shiki-corridor';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';
import type { Position } from './terrain';

const SHIKI_PROMENADE_LINES: Position[][] = [
  [[139.522986, 35.441875], [139.5229919, 35.4421199]],
  [[139.5229919, 35.4421199], [139.5231633, 35.4425545], [139.5233634, 35.4430617]],
  [[139.5233634, 35.4430617], [139.5233941, 35.4431416]],
  [[139.5234398, 35.4432606], [139.5234704, 35.4433435]],
  [[139.5234704, 35.4433435], [139.5235463, 35.4435441], [139.5236514, 35.443822], [139.523693, 35.4438668], [139.5238027, 35.4441517], [139.5238381, 35.4442439], [139.5238405, 35.4442995], [139.5239894, 35.4446688], [139.5240259, 35.4447235], [139.524042, 35.4447891]],
  [[139.524042, 35.4447891], [139.5242992, 35.4454183]],
  [[139.5242992, 35.4454183], [139.5244681, 35.4458509], [139.5245141, 35.4459089], [139.5245599, 35.446022], [139.524676, 35.4463087], [139.5246827, 35.4463862], [139.5247887, 35.4466449], [139.5248996, 35.4469157], [139.524949, 35.4469975], [139.5250723, 35.4472925], [139.525140, 35.447457]],
];

type XYZ = [number, number, number];
type Surface = { vertices: XYZ[]; color: XYZ; terrainAt?: Position[]; outline?: boolean[]; paving?: boolean; foliage?: boolean };
type Structure = { anchor: Position; angle: number; faces: Surface[] };

const BRICK: XYZ = [0.63, 0.37, 0.28];
const ARCH_RING: XYZ = [0.76, 0.48, 0.35];
const ARCH_INTERIOR: XYZ = [0.45, 0.33, 0.28];
const ROAD: XYZ = [0.88, 0.87, 0.85];
const SIDEWALK: XYZ = [0.73, 0.67, 0.58];
const CONCRETE: XYZ = [0.62, 0.61, 0.56];
const VOID: XYZ = [0.20, 0.21, 0.19];
const LOOKOUT_PAVING: XYZ = [0.85, 0.84, 0.80];
const LOOKOUT_STONE: XYZ = [0.64, 0.62, 0.57];
const LOOKOUT_SEAT: XYZ = [0.62, 0.47, 0.40];
const LOOKOUT_GREEN: XYZ = [0.47, 0.54, 0.32];
const LOOKOUT_METAL: XYZ = [0.66, 0.69, 0.67];
const WOOD: XYZ = [0.38, 0.31, 0.23];
const LAMP_POST: XYZ = [0.24, 0.34, 0.28];
const LEAF_BASE: XYZ = [0.38, 0.56, 0.28];
const LEAF_LIGHT: XYZ = [0.48, 0.65, 0.34];
const LEAF_SHADE: XYZ = [0.31, 0.48, 0.24];
const PROMENADE_INLAY: XYZ = [0.91, 0.91, 0.88];
const PROMENADE_ASPHALT: XYZ = [0.36, 0.37, 0.38];
const PROMENADE_CURB: XYZ = [0.60, 0.59, 0.57];
const PROMENADE_HEDGE: XYZ = [0.36, 0.48, 0.28];

const radians = (degrees: number) => degrees * Math.PI / 180;
const quad = (color: XYZ, a: XYZ, b: XYZ, c: XYZ, d: XYZ): Surface => ({ color, vertices: [a, b, c, d] });

function archProfile(width: number, spring: number, rise: number) {
  return Array.from({ length: 11 }, (_, i) => {
    const angle = Math.PI * (1 - i / 10);
    return [Math.cos(angle) * width / 2, spring + Math.sin(angle) * rise] as const;
  });
}

function archFaces(span: number, profile: ReturnType<typeof archProfile>, level: number, depth: number,
    brick: boolean, centreAt: (depth: number) => number = () => 0) {
  const wall = brick ? BRICK : CONCRETE;
  const recess = brick ? ARCH_INTERIOR : VOID;
  const faces: Surface[] = [];
  const half = profile.at(-1)![0];
  for (const y of [0, depth]) {
    const centre = centreAt(y);
    // The opening stays clear from the ground to the springline between the jambs.
    for (const side of [-1, 1]) {
      const outside = side * span / 2, inside = centre + side * half;
      faces.push(quad(wall, [outside, y, -0.5], [inside, y, -0.5], [inside, y, level], [outside, y, level]));
    }
    for (let i = 1; i < profile.length; i++) {
      const [a, z0] = profile[i - 1], [b, z1] = profile[i];
      const x0 = centre + a, x1 = centre + b;
      const band = brick ? 0.32 : 0.14;
      faces.push(quad(wall, [x0, y, z0 + band], [x1, y, z1 + band], [x1, y, level], [x0, y, level]));
      faces.push(quad(brick ? ARCH_RING : CONCRETE, [x0, y, z0], [x1, y, z1], [x1, y, z1 + band], [x0, y, z0 + band]));
    }
  }
  for (const side of [-1, 1]) {
    const x = side * half;
    const x0 = x + centreAt(0), x1 = x + centreAt(depth);
    const top = profile[0][1];
    faces.push(quad(recess, [x0, 0, -0.5], [x1, depth, -0.5], [x1, depth, top], [x0, 0, top]));
    const outside = side * span / 2;
    faces.push(quad(wall, [outside, 0, -0.5], [outside, depth, -0.5], [outside, depth, level], [outside, 0, level]));
  }
  for (let i = 1; i < profile.length; i++) {
    const [x0, z0] = profile[i - 1], [x1, z1] = profile[i];
    const a = centreAt(0), b = centreAt(depth);
    faces.push(quad(recess, [x0 + a, 0, z0], [x1 + a, 0, z1], [x1 + b, depth, z1], [x0 + b, depth, z0]));
  }
  return faces;
}

export function shikiBrickBridge(): Structure {
  const { coordinate: anchor, deckAngle, span, walkway, roadwayWidth, roadApproach } = SHIKI_BRICK_BRIDGE;
  const angle = radians(deckAngle);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function local([lon, lat]: number[]) {
    const x = (lon - anchor[0]) * METRES_PER_LON, y = (lat - anchor[1]) * METRES_PER_LAT;
    return [x * cos + y * sin, y * cos - x * sin];
  }
  const [southX, southY] = local(walkway[0]);
  const [northX, northY] = local(walkway.at(-1)!);
  const depth = northY - southY;
  const profile = archProfile(7.8, 1.2, 1.85);
  const level = 3.7;
  const edge = span / 2;
  const faces = archFaces(span, profile, level, depth, true, (y) => southX + (northX - southX) * y / depth)
    .map(({ color, vertices }): Surface => ({ color, vertices: vertices.map(([x, y, z]) => [x, y + southY, z]) }));
  const halfRoad = roadwayWidth / 2;
  faces.push({ ...quad(ROAD, [-edge, -halfRoad, level], [edge, -halfRoad, level],
    [edge, halfRoad, level], [-edge, halfRoad, level]), outline: [false, false, false, false] });
  for (const [y, laneEdge] of [[southY, -halfRoad], [northY, halfRoad]]) {
    faces.push({ ...quad(SIDEWALK, [-edge, y, level], [edge, y, level],
      [edge, laneEdge, level], [-edge, laneEdge, level]), outline: [true, false, true, false] });
    faces.push(quad(BRICK, [-edge, y, level], [edge, y, level], [edge, y, level + 0.55], [-edge, y, level + 0.55]));
  }
  // Grade the ends into the mapped road. The outside ends follow the terrain,
  // while the inside ends stay flush with the deck over the pedestrian arch.
  const geographic = (x: number, y: number): Position => [
    anchor[0] + (x * cos - y * sin) / METRES_PER_LON,
    anchor[1] + (x * sin + y * cos) / METRES_PER_LAT,
  ];
  for (const side of [-1, 1]) {
    const inner = side * edge, outer = side * (edge + roadApproach);
    faces.push({ ...quad(ROAD,
      [inner, -halfRoad, level], [outer, -halfRoad, 0.06], [outer, halfRoad, 0.06], [inner, halfRoad, level]),
      terrainAt: [anchor, geographic(outer, -halfRoad), geographic(outer, halfRoad), anchor],
      outline: [true, false, true, false],
    });
  }
  return { anchor, angle, faces };
}

export function shikiRailPortal(): Structure {
  const { coordinate: anchor } = SHIKI_RAIL_PORTAL;
  const span = 12.8, depth = 4, level = 5.8;
  const profile = archProfile(9.5, 2.2, 3.25);
  const faces = archFaces(span, profile, level, depth, false);
  // A dark recessed lining behind the mouth gives the two open tracks a readable end.
  const y = 0.18;
  const left = profile[0], right = profile.at(-1)!;
  faces.push(quad(VOID, [left[0], y, 0.12], [right[0], y, 0.12], [right[0], y, right[1]], [left[0], y, left[1]]));
  for (let i = 1; i < profile.length; i++) {
    const [x0, z0] = profile[i - 1], [x1, z1] = profile[i];
    const vertices: XYZ[] = [[x0, y, left[1]], [x1, y, left[1]]];
    if (i < profile.length - 1) vertices.push([x1, y, z1]);
    if (i > 1) vertices.push([x0, y, z0]);
    faces.push({ color: VOID, vertices });
  }
  const { outline, apron, fence, planter, planterRadius, entranceMedallion, entranceMedallionRadius } = SHIKI_RAIL_LOOKOUT;
  const point = ([x, y]: number[], z: number): XYZ => [x, y, z];
  const top = (ring: number[][], z: number, color: XYZ, paving = false) => {
    faces.push({ vertices: ring.map((vertex) => point(vertex, z)), color, paving,
      outline: ring.map(() => false) });
  };
  const sides = (ring: number[][], bottom: number, top: number, color: XYZ) => {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      faces.push(quad(color, point(a, bottom), point(b, bottom), point(b, top), point(a, top)));
    });
  };
  const strip = (a: number[], b: number[], bottom: number, top: number, color: XYZ) =>
    faces.push({ ...quad(color, point(a, bottom), point(b, bottom), point(b, top), point(a, top)),
      outline: [false, false, false, false] });
  const box = (x: number, y: number, width: number, length: number, bottom: number, height: number, color: XYZ) => {
    const ring = [[x, y], [x + width, y], [x + width, y + length], [x, y + length]];
    sides(ring, bottom, height, color);
    top(ring, height, color);
  };
  const cylinder = (centre: number[], radius: number, bottom: number, height: number, color: XYZ) => {
    const ring = lookoutCircle(centre, radius);
    ring.forEach((a, i) => strip(a, ring[(i + 1) % ring.length], bottom, height, color));
    top(ring, height, color);
  };

  // Concrete wings extend the mouth into the retaining walls of the cutting.
  // Buried ends blend into the slope on the station side.
  for (const side of [-1, 1]) {
    const edge = side * span / 2;
    const outer = edge + side * 1.1;
    faces.push(quad(CONCRETE, [edge, -24, -1], [edge, 0, -1], [edge, 0, level], [edge, -24, 2.9]));
    faces.push(quad(LOOKOUT_STONE, [edge, -24, 2.9], [edge, 0, level], [outer, 0, level], [outer, -24, 2.9]));
  }

  // Plaza reached from the north via the stepped entrance, immediately above
  // the roof of the tunnel. Its planted lip is on the station side.
  top(outline, level + 0.035, LOOKOUT_PAVING, true);
  top(apron, level, LOOKOUT_GREEN);
  const rim = outline.slice(0, 5);
  for (let i = 1; i < rim.length; i++) {
    strip(rim[i - 1], rim[i], level, level + 0.34, LOOKOUT_STONE);
    strip(rim[i - 1], rim[i], level + 0.34, level + 0.46, LOOKOUT_SEAT);
  }
  for (let i = 0; i < 5; i++) {
    const width = 8 - 0.2 * i;
    box(-width / 2, 16.5 + i * 0.5, width, 0.5, level - 0.15, level + 0.18 * (i + 1), LOOKOUT_PAVING);
  }
  const entryLevel = level + 0.9;
  top([[-3.6, 19], [3.6, 19], [3.3, 26], [-3.6, 26]], entryLevel, LOOKOUT_PAVING, true);
  top(lookoutCircle(entranceMedallion, entranceMedallionRadius), entryLevel + 0.015, LOOKOUT_STONE);
  top(lookoutCircle(entranceMedallion, entranceMedallionRadius * 0.75), entryLevel + 0.025, LOOKOUT_SEAT);
  for (const x of [-2.4, 0, 2.4]) cylinder([x, 19.7], 0.085, entryLevel, entryLevel + 0.75, LOOKOUT_METAL);
  cylinder(planter, planterRadius, level, level + 0.24, LOOKOUT_SEAT);
  cylinder(planter, planterRadius * 0.81, level + 0.24, level + 1.24, LOOKOUT_STONE);
  cylinder(planter, planterRadius * 0.78, level + 1.23, level + 1.46, LOOKOUT_GREEN);
  cylinder(planter, 0.16, level + 1.45, level + 3.7, WOOD);
  const [px, py] = planter;
  for (const [dx, dy] of [[-1.15, -0.25], [1.15, 0.6], [-0.4, 0.94], [0.7, -0.85]]) {
    const a = [px, py], b = [px + dx, py + dy];
    faces.push({ ...quad(WOOD, point(a, level + 2.7), point(b, level + 3.95),
      point(b, level + 4.03), point(a, level + 2.94)), outline: [false, false, false, false] });
  }
  // Layered leafy canopy over the central planter tree so the crown reads clearly in 3D and 2D.
  const foliageCluster = (centre: number[], radius: number, baseZ: number, height: number, color: XYZ) => {
    const lower = lookoutCircle(centre, radius * 0.78);
    const mid = lookoutCircle(centre, radius);
    const upper = lookoutCircle(centre, radius * 0.62);
    const midZ = baseZ + height * 0.42;
    const upperZ = baseZ + height * 0.84;
    const topZ = baseZ + height;
    const band = (ringA: number[][], zA: number, ringB: number[][], zB: number, shade: number) => {
      const shaded = color.map((c) => c * shade) as XYZ;
      ringA.forEach((a, i) => {
        const next = (i + 1) % ringA.length;
        faces.push({
          ...quad(shaded, point(a, zA), point(ringA[next], zA), point(ringB[next], zB), point(ringB[i], zB)),
          outline: [false, false, false, false],
          foliage: true,
        });
      });
    };
    band(lower, baseZ, mid, midZ, 0.88);
    band(mid, midZ, upper, upperZ, 1.0);
    faces.push({
      vertices: upper.map((v) => point(v, topZ)),
      color: color.map((c) => Math.min(1, c * 1.06)) as XYZ,
      outline: upper.map(() => false),
      foliage: true,
    });
  };
  foliageCluster([px, py], 1.75, level + 3.15, 2.05, LEAF_BASE);
  foliageCluster([px - 1.15, py - 0.25], 1.18, level + 3.45, 1.35, LEAF_SHADE);
  foliageCluster([px + 1.15, py + 0.6], 1.2, level + 3.5, 1.4, LEAF_LIGHT);
  foliageCluster([px - 0.4, py + 0.94], 1.1, level + 3.55, 1.3, LEAF_BASE);
  foliageCluster([px + 0.7, py - 0.85], 1.12, level + 3.45, 1.3, LEAF_SHADE);
  foliageCluster([px - 0.08, py + 0.1], 1.1, level + 4.35, 1.15, LEAF_LIGHT);

  // Low clipped hedge ring atop the stone circular planter (matching the real plaza).
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = planterRadius * 0.54;
    foliageCluster([px + Math.cos(a) * r, py + Math.sin(a) * r], 0.34, level + 1.32, 0.42, LEAF_SHADE);
  }

  // Handrails along the north steps.
  for (const side of [-1, 1]) {
    const hx = side * 3.65;
    faces.push({
      ...quad(LOOKOUT_METAL, [hx, 16.5, level + 0.85], [hx, 19.0, entryLevel + 0.85],
        [hx, 19.0, entryLevel + 0.93], [hx, 16.5, level + 0.93]),
      outline: [false, false, false, false],
    });
    box(hx - 0.04, 16.46, 0.08, 0.08, level, level + 0.9, LOOKOUT_METAL);
    box(hx - 0.04, 18.96, 0.08, 0.08, entryLevel, entryLevel + 0.9, LOOKOUT_METAL);
  }

  // Low brick curb beneath the viewing fence + chain-link fence with post caps.
  const [fenceLeft, fenceRight] = fence;
  const fenceTop = level + 1.23;
  const meshStart = level + 0.24, meshEnd = fenceTop - 0.04;
  box(fenceLeft[0], -0.14, fenceRight[0] - fenceLeft[0], 0.28, level, level + 0.24, BRICK);
  strip(fenceLeft, fenceRight, fenceTop - 0.08, fenceTop, LOOKOUT_METAL);
  strip(fenceLeft, fenceRight, meshStart, meshStart + 0.055, LOOKOUT_METAL);
  for (let x = fenceLeft[0]; x <= fenceRight[0] + 0.01; x += (fenceRight[0] - fenceLeft[0]) / 5) {
    box(x - 0.06, -0.07, 0.12, 0.14, level, fenceTop + 0.04, LOOKOUT_METAL);
    box(x - 0.085, -0.095, 0.17, 0.19, fenceTop + 0.04, fenceTop + 0.12, LAMP_POST);
  }
  for (let x = fenceLeft[0]; x <= fenceRight[0]; x += 0.35) {
    for (const slope of [-0.6, 0.6]) {
      const end = x + slope;
      const clip = Math.max(fenceLeft[0], Math.min(end, fenceRight[0]));
      const high = meshStart + (meshEnd - meshStart) * (clip - x) / slope;
      if (high > meshStart + 0.04) {
        faces.push({ ...quad(LOOKOUT_METAL, [x, 0, meshStart], [clip, 0, high],
          [clip, 0, high + 0.019], [x, 0, meshStart + 0.019]), outline: [false, false, false, false] });
      }
    }
  }
  return { anchor, angle: SHIKI_RAIL_ANGLE, faces };
}

const SPECIES_3D: Record<string, { color: XYZ; accent: XYZ; height: number; radius: number; cone?: boolean }> = {
  sakura: { color: [0.96, 0.78, 0.84], accent: [0.99, 0.89, 0.92], height: 5.4, radius: 2.2 },
  yaezakura: { color: [0.92, 0.62, 0.73], accent: [0.97, 0.76, 0.84], height: 5.6, radius: 2.3 },
  ginkgo: { color: [0.94, 0.78, 0.32], accent: [0.98, 0.88, 0.46], height: 6.4, radius: 1.9 },
  maple: { color: [0.82, 0.35, 0.27], accent: [0.92, 0.48, 0.34], height: 4.8, radius: 1.75 },
  metasequoia: { color: [0.68, 0.46, 0.25], accent: [0.78, 0.56, 0.32], height: 9.2, radius: 1.85, cone: true },
  zelkova: { color: [0.46, 0.64, 0.34], accent: [0.58, 0.74, 0.42], height: 7.4, radius: 2.6 },
  yamamomo: { color: [0.27, 0.48, 0.31], accent: [0.36, 0.58, 0.38], height: 5.0, radius: 1.85 },
};

function circleRing(cx: number, cy: number, radius: number, sides = 8): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius];
  });
}

export function shikiPromenade3D(): Structure {
  const anchor: Position = SHIKI_RAIL_PORTAL.coordinate;
  const faces: Surface[] = [];
  const toLocal = ([lon, lat]: number[]): [number, number] => [
    (lon - anchor[0]) * METRES_PER_LON,
    (lat - anchor[1]) * METRES_PER_LAT,
  ];
  const toGeo = (x: number, y: number): Position => [
    anchor[0] + x / METRES_PER_LON,
    anchor[1] + y / METRES_PER_LAT,
  ];

  // 1. 3D promenade matching real Shiki-no-Michi: charcoal asphalt with a centered off-white tiled ribbon following the path straight through each bend, stone curbs, and low hedges, meeting the northern road squarely.
  const halfW = 2.05;
  const curbW = 0.2;
  const hedgeW = 0.65;
  const tileHalf = 0.62;
  for (const coords of SHIKI_PROMENADE_LINES) {
    const pts = coords.map(toLocal);
    const segNormals: [number, number][] = [];
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
      const len = Math.hypot(dx, dy) || 1;
      segNormals.push([-dy / len, dx / len]);
    }
    const vertNormals: [number, number][] = pts.map((_, i) => {
      if (i === 0) return segNormals[0];
      if (i === pts.length - 1) return segNormals[segNormals.length - 1];
      const ax = segNormals[i - 1][0] + segNormals[i][0];
      const ay = segNormals[i - 1][1] + segNormals[i][1];
      const len = Math.hypot(ax, ay) || 1;
      return [ax / len, ay / len];
    });
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.4) continue;
      const na = vertNormals[i - 1], nb = vertNormals[i];
      const stripQuad = (u0: number, u1: number, z: number, color: XYZ, paving = false) => {
        const q0: [number, number] = [a[0] + na[0] * u0, a[1] + na[1] * u0];
        const q1: [number, number] = [a[0] + na[0] * u1, a[1] + na[1] * u1];
        const q2: [number, number] = [b[0] + nb[0] * u1, b[1] + nb[1] * u1];
        const q3: [number, number] = [b[0] + nb[0] * u0, b[1] + nb[1] * u0];
        faces.push({
          color,
          vertices: [
            [q0[0], q0[1], z], [q1[0], q1[1], z],
            [q2[0], q2[1], z], [q3[0], q3[1], z],
          ],
          terrainAt: [q0, q1, q2, q3].map(([x, y]) => toGeo(x, y)),
          paving,
          outline: [false, false, false, false],
        });
      };
      // Charcoal asphalt + straight centered off-white square tile strip + curbs + hedges.
      stripQuad(-halfW, halfW, 0.07, PROMENADE_ASPHALT, false);
      stripQuad(-tileHalf, tileHalf, 0.10, PROMENADE_INLAY, true);
      stripQuad(-halfW - curbW, -halfW, 0.18, PROMENADE_CURB, false);
      stripQuad(halfW, halfW + curbW, 0.18, PROMENADE_CURB, false);
      stripQuad(-halfW - curbW - hedgeW, -halfW - curbW, 0.42, PROMENADE_HEDGE, false);
      stripQuad(halfW + curbW, halfW + curbW + hedgeW, 0.42, PROMENADE_HEDGE, false);
    }
  }

  // 2. 3D trees along the entire Shiki-no-Michi corridor.
  const addCluster = (cx: number, cy: number, radius: number, baseZ: number, h: number, color: XYZ, geo: Position) => {
    const lower = circleRing(cx, cy, radius * 0.72, 7);
    const mid = circleRing(cx, cy, radius, 7);
    const upper = circleRing(cx, cy, radius * 0.54, 7);
    const midZ = baseZ + h * 0.44;
    const topZ = baseZ + h;
    const t4: Position[] = [geo, geo, geo, geo];
    for (let i = 0; i < lower.length; i++) {
      const next = (i + 1) % lower.length;
      faces.push({
        color: color.map((c) => c * 0.88) as XYZ,
        vertices: [
          [lower[i][0], lower[i][1], baseZ], [lower[next][0], lower[next][1], baseZ],
          [mid[next][0], mid[next][1], midZ], [mid[i][0], mid[i][1], midZ],
        ],
        terrainAt: t4,
        outline: [false, false, false, false],
        foliage: true,
      });
      faces.push({
        color,
        vertices: [
          [mid[i][0], mid[i][1], midZ], [mid[next][0], mid[next][1], midZ],
          [upper[next][0], upper[next][1], topZ], [upper[i][0], upper[i][1], topZ],
        ],
        terrainAt: t4,
        outline: [false, false, false, false],
        foliage: true,
      });
    }
  };

  for (const tree of SHIKI_TREES.features) {
    const geo = tree.geometry.coordinates as Position;
    const [tx, ty] = toLocal(geo);
    const spec = SPECIES_3D[tree.properties.species] ?? SPECIES_3D.zelkova;
    const trunkH = spec.cone ? spec.height * 0.35 : spec.height * 0.46;
    const trunkR = spec.cone ? 0.24 : 0.2;
    const trunkRing = circleRing(tx, ty, trunkR, 5);
    const t4: Position[] = [geo, geo, geo, geo];
    for (let i = 0; i < trunkRing.length; i++) {
      const next = (i + 1) % trunkRing.length;
      faces.push({
        color: WOOD,
        vertices: [
          [trunkRing[i][0], trunkRing[i][1], -0.2], [trunkRing[next][0], trunkRing[next][1], -0.2],
          [trunkRing[next][0], trunkRing[next][1], trunkH], [trunkRing[i][0], trunkRing[i][1], trunkH],
        ],
        terrainAt: t4,
        outline: [false, false, false, false],
      });
    }
    if (spec.cone) {
      addCluster(tx, ty, spec.radius, trunkH * 0.75, spec.height * 0.34, spec.color, geo);
      addCluster(tx, ty, spec.radius * 0.72, trunkH * 0.75 + spec.height * 0.25, spec.height * 0.32, spec.accent, geo);
      addCluster(tx, ty, spec.radius * 0.42, trunkH * 0.75 + spec.height * 0.48, spec.height * 0.24, spec.accent, geo);
    } else {
      const crownH = spec.height - trunkH * 0.8;
      addCluster(tx, ty, spec.radius, trunkH * 0.85, crownH * 0.72, spec.color, geo);
      addCluster(tx + spec.radius * 0.28, ty + spec.radius * 0.18, spec.radius * 0.68, trunkH + crownH * 0.24, crownH * 0.56, spec.accent, geo);
    }
  }

  // 3. North entrance slim metal bollards (4 bollards aligned across the straight entrance before the road).
  const northPrev = toLocal([139.5250723, 35.4472925]);
  const northEnd = toLocal([139.525140, 35.447457]);
  const ndx = northEnd[0] - northPrev[0], ndy = northEnd[1] - northPrev[1];
  const nLen = Math.hypot(ndx, ndy) || 1;
  const nnx = -ndy / nLen, nny = ndx / nLen;
  for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
    const bx = northEnd[0] + nnx * offset, by = northEnd[1] + nny * offset;
    const bGeo = toGeo(bx, by);
    const ring = circleRing(bx, by, 0.085, 6);
    const t4: Position[] = [bGeo, bGeo, bGeo, bGeo];
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      faces.push({
        color: LOOKOUT_METAL,
        vertices: [
          [ring[i][0], ring[i][1], 0], [ring[next][0], ring[next][1], 0],
          [ring[next][0], ring[next][1], 0.78], [ring[i][0], ring[i][1], 0.78],
        ],
        terrainAt: t4,
        outline: [false, false, false, false],
      });
    }
  }

  return { anchor, angle: 0, faces };
}
