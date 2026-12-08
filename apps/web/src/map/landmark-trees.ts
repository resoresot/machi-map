import type { FeatureCollection, Point } from 'geojson';
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import sunStage from '../../../../packages/map-style/sunstage-trees.json';
import campus from '../../../../packages/map-style/campus-trees.json';
import corridor from '../../../../packages/map-style/shiki-corridor.json';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';

type LandmarkTree = { diameter: number; v: 0 | 1 | 4 };
type SunStageTree = LandmarkTree & { side: 'west' | 'east' };
export const SUNSTAGE_TREES = sunStage as FeatureCollection<Point, SunStageTree>;
export const LANDMARK_TREES: FeatureCollection<Point, LandmarkTree> = {
  type: 'FeatureCollection',
  features: [
    ...SUNSTAGE_TREES.features,
    ...(campus as FeatureCollection<Point, LandmarkTree>).features,
    ...corridor.aerialTrees as FeatureCollection<Point, LandmarkTree>['features'],
  ],
};

// Visible alpha widths on the tree sprites, registered at pixel ratio 2.
const canopyScale: ExpressionSpecification = ['match', ['get', 'v'], 1, 2 / 62, 4, 2 / 68, 2 / 80];
export const LANDMARK_TREE_SIZE = geographicIconSize(['*', canopyScale, ['get', 'diameter'], groundMetresToPixels(1)]);

export function landmarkTreeClearance([lon, lat]: number[], margin: number) {
  return LANDMARK_TREES.features.every(({ geometry, properties }) => {
    const [x, y] = geometry.coordinates;
    return Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) >= properties.diameter / 2 + margin;
  });
}

export const FERRIS_CEDAR = 'landmark.ferris-cedar';

function paintFerrisIllumination(context: CanvasRenderingContext2D) {
  // Pointed light and closely spaced strands on the broad cone visible in the
  // 2026 campus photograph. The foliage shows through the blue-white light.
  const shape = new Path2D('M48 17 C42 19 38 23 33 32 C24 47 15 73 11 98 L10 110 Q25 116 46 115 Q69 117 86 110 C82 84 74 58 63 36 C57 24 53 19 48 17 Z');
  const foliage = context.createLinearGradient(27, 24, 73, 116);
  foliage.addColorStop(0, '#859f97');
  foliage.addColorStop(0.5, '#42665e');
  foliage.addColorStop(1, '#304e48');
  context.fillStyle = foliage;
  context.fill(shape);
  context.strokeStyle = '#365753';
  context.lineWidth = 0.9;
  context.stroke(shape);
  context.save();
  context.clip(shape);
  for (let strand = -13; strand <= 13; strand++) {
    const phase = ((strand * 7 + 104) % 13) / 13;
    context.beginPath();
    context.moveTo(48 + strand * 0.18, 18);
    context.quadraticCurveTo(48 + strand * 1.95, 56, 48 + strand * 2.9, 113);
    context.strokeStyle = '#a7cfff45';
    context.lineWidth = 0.65;
    context.stroke();
    for (let bulb = 0; bulb < 30; bulb++) {
      const t = (bulb + 0.16 + 0.74 * phase + 0.20 * Math.sin(strand * 6.1 + bulb * 1.27)) / 30;
      const x = 48 + strand * (0.18 + 3.42 * t - 0.7 * t * t) + 0.65 * Math.sin(strand * 1.7 + bulb * 0.8);
      const y = 19 + 95 * t;
      const glint = (strand + bulb) % 5 === 0;
      context.beginPath();
      context.arc(x, y, glint ? 1.8 : 1.25, 0, Math.PI * 2);
      context.fillStyle = '#b3d4ff70';
      context.fill();
      context.beginPath();
      context.ellipse(x, y, glint ? 0.62 : 0.46, glint ? 1.16 : 0.77, 0, 0, Math.PI * 2);
      context.fillStyle = glint ? '#ffffff' : '#edf4ff';
      context.fill();
    }
  }
  context.restore();
  const star = new Path2D('M48 3 L49.2 10 L52 13 L49.3 15 L48 22 L46.7 15 L44 13 L46.8 10 Z');
  context.shadowColor = '#b8dbff';
  context.shadowBlur = 8;
  context.fillStyle = '#fcfeff';
  context.fill(star);
  context.shadowBlur = 0;
}

export function addFerrisCedarImages(map: MapLibreMap) {
  const crown = new Path2D('M47 14 Q53 20 55 32 L60 42 Q55 44 62 53 L67 63 L64 65 L73 80 L69 84 L81 102 Q78 111 64 110 Q57 114 49 111 Q39 114 33 111 Q22 113 14 106 L21 96 L25 85 L25 81 L31 70 L29 66 L36 55 L35 51 L41 42 L39 40 Q46 28 47 14 Z');
  for (const winter of [false, true]) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 256;
    const context = canvas.getContext('2d')!;
    context.scale(2, 2);
    context.fillStyle = '#705244';
    context.fill(new Path2D('M44 125 L46 72 L52 72 L53 125 Z'));
    if (winter) {
      paintFerrisIllumination(context);
      map.addImage(`${FERRIS_CEDAR}.christmas`, context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 4 });
      continue;
    }
    const colours = context.createLinearGradient(18, 20, 73, 111);
    colours.addColorStop(0, '#739969');
    colours.addColorStop(1, '#285646');
    context.fillStyle = colours;
    context.fill(crown);
    context.strokeStyle = '#294C46';
    context.lineWidth = 1.8;
    context.stroke(crown);
    context.save();
    context.clip(crown);
    context.lineCap = 'round';
    for (let y = 33; y < 110; y += 9) {
      const span = (y - 16) * 0.38;
      context.strokeStyle = y % 2 ? '#497856' : '#406B53';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(48 - span, y + 3);
      context.quadraticCurveTo(48 - span * 0.52, y + 1, 48, y - 4);
      context.quadraticCurveTo(48 + span * 0.55, y + 2, 48 + span, y + 3);
      context.stroke();
    }
    context.restore();
    map.addImage(FERRIS_CEDAR, context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 4 });
  }
}
