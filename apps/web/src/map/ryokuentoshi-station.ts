import { VIADUCT_DECK_OFFSET } from './rail';
import type { Position } from './terrain';

export const RYOKUENTOSHI_STATION_OSM_ID = 810204724;

// Centreline and canopies registered against OSM way 810204724 and the yellow
// roofs in GSI seamlessphoto tiles 18/232668/{103442,103443}.
// https://maps.gsi.go.jp/#19/35.43944/139.52188/&base=seamlessphoto
// The operator plan confirms the paired garden decks and platform-level access.
// https://cdn.sotetsu.co.jp/media/2023/train/stations/ryokuentoshi_01.pdf
// Photos resolve the glass roof panels, chamfered yellow frames and brick walk.
// https://bunshun.jp/articles/photo/13205?pn=11
// https://tetsudo-ch.com/9997490.html
// https://blog.fmyokohama.jp/machikado/2025/03/post-f88d.html
export const STATION_SCENE_ANCHOR: Position = [139.5218816, 35.4394435];
export const STATION_SCENE_ANGLE = -25 * Math.PI / 180;

type XY = [number, number];
type XYZ = [number, number, number];
type Paint = [number, number, number];
type Shrub = [x: number, y: number, width: number, length: number, height: number];
type PlantingBed = { edge: XY[]; ground: Paint; shrubs: Shrub[] };
type Terrace = { room: XY; rail: XY[]; beds: PlantingBed[] };
export type StationFace = {
  points: XYZ[];
  colour: Paint;
  topDown?: boolean;
  outline?: boolean[];
};

const PAVING: Paint = [0.72, 0.48, 0.35];
const STONE: Paint = [0.86, 0.83, 0.74];
const WHITE: Paint = [0.98, 0.97, 0.93];
const SIDING: Paint = [0.88, 0.88, 0.83];
const STEEL: Paint = [0.58, 0.64, 0.62];
const GLASS: Paint = [0.44, 0.64, 0.68];
const YELLOW: Paint = [1.0, 0.73, 0.16];
const PLATFORM = VIADUCT_DECK_OFFSET + 1.02;
const DECK = PLATFORM + 0.02;
const SOIL = DECK + 0.18;
const CURB: Paint = [0.63, 0.61, 0.54];
const LEAF_TONES: Paint[] = [[0.28, 0.36, 0.18], [0.36, 0.45, 0.21], [0.45, 0.52, 0.25], [0.50, 0.56, 0.26]];
const at = ([x, y]: XY, z: number): XYZ => [x, y, z];
const rect = (x0: number, y0: number, x1: number, y1: number): XY[] =>
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// The plan places the gardens beside the glass windbreaks. Align the room
// centres to the two yellow roofs in the aerial image, then follow the curb
// and vegetation visible in platform photographs on each side.
// https://sagami-railsite.com/maniac/station/16979/
// https://yokohamawestern1125.blog.jp/archives/25419914.html
const TERRACES: Terrace[] = [
  {
    room: [-14.7, -4.7],
    rail: [[-11.9, 19], [-15.2, 18.8], [-17.13, 16.75], [-18.15, 13.05],
      [-18.15, -5.7], [-17.1, -7.75], [-14.5, -8.15]],
    beds: [
      {
        edge: [[-14.28, -1.85], [-10.8, -1.85], [-11.36, 16.55], [-13.76, 16.3],
          [-14.69, 13.7], [-15.03, 9.4], [-15.06, 2.35]],
        ground: [0.41, 0.43, 0.25],
        shrubs: [[-13, 2.25, 1.19, 1.38, 0.92], [-13.48, 4.05, 1.45, 1.8, 1.19],
          [-12.46, 5.7, 0.83, 1.18, 0.74], [-12.7, 11.75, 0.9, 1.12, 0.64],
          [-13.2, 13.4, 1.31, 1.62, 1.28], [-12.86, 15.07, 1, 1.04, 0.94]],
      },
    ],
  },
  {
    room: [14.9, 4.8],
    rail: [[14.9, 1.35], [17.18, 2.35], [17.98, 5.6], [17.64, 14.7],
      [17.05, 22.6], [16.62, 26.55], [15.35, 29.25], [13.35, 30.25]],
    beds: [
      {
        edge: [[11.38, 7.92], [13.68, 7.92], [14.54, 9.75], [14.92, 13.85],
          [14.6, 18.8], [13.98, 21.18], [12.77, 22.55], [10.91, 22.78]],
        ground: [0.43, 0.47, 0.25],
        shrubs: [[13.04, 11.48, 1.4, 1.62, 1.36], [13.5, 13.1, 1.31, 1.68, 1.19],
          [12.94, 14.67, 1.4, 1.53, 1.29], [13.32, 16.3, 1.22, 1.42, 1.06],
          [12.6, 19.45, 1.06, 1.36, 0.88], [12.13, 21.04, 0.77, 1.06, 1.07]],
      },
      {
        edge: [[10.83, 24.95], [12.05, 24.3], [14.4, 24.2], [16.39, 25.23],
          [16.22, 26.48], [15.12, 28.9], [13.23, 29.66], [10.68, 29.66]],
        ground: [0.42, 0.44, 0.23],
        shrubs: [[15, 26.6, 1.17, 1.15, 1.14], [13.71, 27.55, 1.12, 1.53, 1.4],
          [11.91, 28.35, 1.04, 1.16, 1.33]],
      },
    ],
  },
];

export function ryokuentoshiStationFaces(): StationFace[] {
  const faces: StationFace[] = [];
  const face = (points: XYZ[], colour: Paint, topDown = false, outline?: boolean[]) =>
    faces.push({ points, colour, topDown, outline });
  const slab = (ring: XY[], bottom: number, top: number, wall: Paint, cap: Paint, topDown = false) => {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      face([at(a, bottom), at(b, bottom), at(b, top), at(a, top)], wall);
    }
    // The renderer stores at most four contour edges per face.
    for (let i = 1; i < ring.length - 1; i++) {
      face([at(ring[0], top), at(ring[i], top), at(ring[i + 1], top)],
        cap, topDown, [i === 1, true, i === ring.length - 2]);
    }
  };
  const railBeam = (a: XY, b: XY, bottom: number, top: number, width: number, colour: Paint) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (a[1] - b[1]) * width / (2 * length);
    const dy = (b[0] - a[0]) * width / (2 * length);
    slab([[a[0] - dx, a[1] - dy], [b[0] - dx, b[1] - dy],
      [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]], bottom, top, colour, colour);
  };
  const plantBed = ({ edge, ground, shrubs }: PlantingBed) => {
    const [cx, cy] = edge.reduce(([x, y], [bx, by]) => [x + bx / edge.length, y + by / edge.length], [0, 0]);
    const inside: XY[] = edge.map(([x, y]) => [cx + (x - cx) * 0.92, cy + (y - cy) * 0.991]);
    for (const [i, a] of edge.entries()) {
      const next = (i + 1) % edge.length;
      const b = edge[next];
      face([at(a, DECK), at(b, DECK), at(b, SOIL), at(a, SOIL)], CURB);
      face([at(a, SOIL), at(b, SOIL), at(inside[next], SOIL), at(inside[i], SOIL)],
        CURB, true, [true, false, false, false]);
    }
    for (const [i, point] of inside.entries()) {
      const tint = (i % 3 - 1) * 0.026;
      face([[cx, cy, SOIL], at(point, SOIL), at(inside[(i + 1) % inside.length], SOIL)],
        [ground[0] + tint, ground[1] + tint, ground[2]], true, [false, false, false]);
    }
    for (const [i, [x, y, rx, ry, height]] of shrubs.entries()) {
      // Wide clipped shrubs with a rounded shoulder and a diffuse, uneven
      // crown. Their canopies meet only where several shrubs grow together.
      const ring = (radius: number, z: number): XYZ[] => Array.from({ length: 12 }, (_, j) => {
        const angle = (j + i * 0.43) * Math.PI / 6;
        const r = radius * (1 + 0.075 * Math.sin(j * 3 + i));
        return [x + r * rx * Math.cos(angle), y + r * ry * Math.sin(angle),
          SOIL + height * (z + 0.06 * Math.sin(j * 1.7 + i))];
      });
      const foot = ring(0.82, 0.06);
      const shoulder = ring(1, 0.50);
      const top = ring(0.69, 0.86);
      const edgeFree = [false, false, false, false];
      for (const [j, a] of foot.entries()) {
        const next = (j + 1) % foot.length;
        const tint = (j + i) % 5;
        face([a, foot[next], shoulder[next], shoulder[j]], LEAF_TONES[tint === 0 ? 1 : 0], true, edgeFree);
        face([shoulder[j], shoulder[next], top[next], top[j]], LEAF_TONES[tint === 1 ? 1 : 2], true, edgeFree);
        face([top[j], top[next], [x, y, SOIL + height]], LEAF_TONES[tint === 0 ? 2 : 3], true, edgeFree);
      }
    }
  };

  // The concourse ceiling carries the rails at track level. The platform
  // and garden surfaces sit above it on either side.
  slab(rect(-13.6, -19, 13.8, 29), PLATFORM - 2.25, VIADUCT_DECK_OFFSET - 0.02, SIDING, STONE);
  for (const [south, north] of [[-17, 4], [14.5, 27]]) {
    slab(rect(-11.8, south, 12.1, north), -1.3, PLATFORM - 2.23, SIDING, STONE);
    for (const x of [-11.9, 12.2]) {
      face([[x, south + 0.5, 2.9], [x, north - 0.5, 2.9],
        [x, north - 0.5, 5.65], [x, south + 0.5, 5.65]], GLASS);
    }
  }
  for (const x of [-11.3, -4.6, 4.2, 11.4]) {
    slab(rect(x - 0.48, 8.5, x + 0.48, 9.55), -1.3, PLATFORM - 2.2, WHITE, WHITE);
  }

  // On the rotary side the station has a continuous two-level arcade. Trace
  // the east elevation along its slanted edge instead of the train centreline.
  // https://www.sotetsu-locationguide.jp/station/ryokuentoshi/
  const eastFront = (y: number) => 14.85 - (y + 11) * 0.074;
  const eastStrip = (south: number, north: number, inset: number, depth: number): XY[] =>
    [[eastFront(south) - inset - depth, south], [eastFront(south) - inset, south],
      [eastFront(north) - inset, north], [eastFront(north) - inset - depth, north]];
  slab(eastStrip(-11, 31, 0, 3.2), 3.12, 3.82, WHITE, STONE, true);
  slab(eastStrip(-11, 31, -0.26, 3.55), PLATFORM - 0.90, PLATFORM - 0.31, WHITE, STONE, true);
  for (let y = -10.8; y < 31; y += 5.85) {
    const end = Math.min(31, y + 0.52);
    slab(eastStrip(y, end, 0, 0.55), -1.3, PLATFORM - 0.84, WHITE, WHITE);
    const next = Math.min(30.85, y + 5.7);
    if (next > end) {
      const frontAt = (v: number, z: number): XYZ => [eastFront(v) - 0.36, v, z];
      face([frontAt(end, 3.82), frontAt(next, 3.82), frontAt(next, 4.73), frontAt(end, 4.73)], GLASS);
    }
  }

  // Both train halls have a shallow barrel roof, leaving a visible slot
  // between the roof halves over the paired tracks.
  for (const [left, right, glassSide] of [[-11.7, -2.1, -1], [0.8, 10.3, 1]]) {
    const south = -30.8, north = 36.6;
    const eaves = PLATFORM + 3.5;
    const canopyPoint = (fraction: number, y: number, z: number): XYZ =>
      [left + (right - left) * fraction + 2.3 * (north - y) / (north - south), y, z];
    const roof = (f: number, y: number) => canopyPoint(f, y, eaves + 1.95 * Math.sin(Math.PI * f));
    const colours: Paint[] = [[0.70, 0.67, 0.57], [0.78, 0.75, 0.66], [0.83, 0.80, 0.71], [0.82, 0.79, 0.69], [0.77, 0.74, 0.63], [0.71, 0.68, 0.57]];
    for (const [i, colour] of colours.entries()) {
      const a = i / colours.length, b = (i + 1) / colours.length;
      face([roof(a, south), roof(b, south), roof(b, north), roof(a, north)], colour,
        true, [true, i === colours.length - 1, true, i === 0]);
    }
    const outer = glassSide === -1 ? 0 : 1;
    const facade = (low: number, high: number, colour: Paint) => {
      face([canopyPoint(outer, south, low), canopyPoint(outer, north, low),
        canopyPoint(outer, north, high), canopyPoint(outer, south, high)], colour);
    };
    facade(PLATFORM - 0.35, PLATFORM + 0.38, WHITE);
    facade(PLATFORM + 0.38, eaves - 0.45, GLASS);
    facade(eaves - 0.45, eaves, WHITE);
    const frame = outer + glassSide * 0.006;
    for (let y = south + 3; y < north; y += 5.3) {
      face([canopyPoint(frame, y, PLATFORM + 0.38), canopyPoint(frame, y + 0.15, PLATFORM + 0.38),
        canopyPoint(frame, y + 0.15, eaves - 0.45), canopyPoint(frame, y, eaves - 0.45)], STEEL);
    }
  }

  for (const { room: [x, y], rail, beds } of TERRACES) {
    // Perimeter paths wrap around the stone-edged planting beds.
    const west = x < 0;
    const edge: XY[] = west ? [...rail, [-10.1, -8.15], [-10.84, 19]] :
      [...rail, [10.25, 30.25], [10.55, 1.35]];
    slab(edge, DECK - 0.7, DECK, WHITE, PAVING, true);
    for (let i = 1; i < rail.length; i++) {
      const a = rail[i - 1], b = rail[i];
      railBeam(a, b, DECK, DECK + 0.52, 0.2, SIDING);
      railBeam(a, b, DECK + 1.08, DECK + 1.15, 0.1, STEEL);
      const posts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.47);
      for (let j = 0; j <= posts; j++) {
        const t = j / posts;
        const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
        slab(rect(px - 0.025, py - 0.025, px + 0.025, py + 0.025),
          DECK + 0.51, DECK + 1.09, STEEL, STEEL);
      }
    }
    for (const bed of beds) plantBed(bed);

    // The waiting room has clipped corners, large panes and a yellow frame
    // that continues from the uprights up the faceted glazed roof.
    const house: XY[] = [[-1.56, -2.35], [1.56, -2.35], [2.7, -1.16], [2.7, 1.16], [1.56, 2.35],
      [-1.56, 2.35], [-2.7, 1.16], [-2.7, -1.16]].map(([dx, dy]) => [x + dx, y + dy]);
    const wallTop = PLATFORM + 2.55, ridge = wallTop + 1.95;
    slab(house, PLATFORM + 0.02, PLATFORM + 0.68, STONE, STONE);
    for (const [i, a] of house.entries()) {
      const b = house[(i + 1) % house.length];
      const clipped = i % 2 === 1;
      face([at(a, PLATFORM + 0.68), at(b, PLATFORM + 0.68), at(b, wallTop - 0.34), at(a, wallTop - 0.34)],
        clipped ? YELLOW : [0.67, 0.73, 0.67], false, [false, true, false, true]);
      face([at(a, wallTop - 0.34), at(b, wallTop - 0.34), at(b, wallTop), at(a, wallTop)], YELLOW);
      const tip = ([px, py]: XY): XYZ => [x + (px - x) * 0.17, y + (py - y) * 0.17, ridge];
      face([at(a, wallTop), at(b, wallTop), tip(b), tip(a)], clipped ? YELLOW : [0.63, 0.74, 0.70],
        true, [true, false, false, false]);
    }
    slab(house.map(([px, py]) => [x + (px - x) * 0.17, y + (py - y) * 0.17]), ridge - 0.04, ridge, YELLOW, YELLOW, true);
  }
  return faces;
}
