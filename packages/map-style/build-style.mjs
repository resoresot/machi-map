// Builds the self-managed "ryokuen" MapLibre style from OpenMapTiles source-layers
// served by OpenFreeMap. Vendor reference: vendor/liberty.json (sha256 recorded in
// vendor/SOURCE.md). Layer ids are ours; only source-layer names/classes come from
// the OpenMapTiles schema, verified against liberty.json on 2026-12-01.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const vendor = JSON.parse(readFileSync(join(here, 'vendor/liberty.json'), 'utf8'));
const out = process.argv[2] ?? join(here, '../../apps/web/public/style/ryokuen.json');

const C = {
  ground: '#F7F4EC', residential: '#FBF8F0', school: '#F2ECDE', schoolEdge: '#4A4640',
  park: '#B4DF92', parkEdge: '#3F6340', wood: '#8EC97B', grass: '#CCE7AF', pitch: '#E7D9BF',
  water: '#78C7EC', waterEdge: '#3B6073',
  road: '#DFDCD4', major: '#D5D1C8', roadWash: '#EAE7E0', roadEdge: '#4D4944', path: '#E7E3DA',
  rail: '#262423', railBed: '#FCFBF7',
};
const z = (stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()];
const notBT = ['match', ['get', 'brunnel'], ['bridge', 'tunnel'], false, true];
const isLine = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
const S = 'openmaptiles';
const roadPair = (id, classes, w, fill, edge, edgeExtra) => [
  { id: `${id}-casing`, type: 'line', source: S, 'source-layer': 'transportation', filter: ['all', isLine, cls(...classes), ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': edge, 'line-opacity': 0.72, 'line-dasharray': [12, 0.85, 6.5, 0.65], 'line-width': z(w.map(([zz, ww]) => [zz, ww + edgeExtra(zz)])) } },
  { id, type: 'line', source: S, 'source-layer': 'transportation', filter: ['all', isLine, cls(...classes), ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': fill, 'line-width': z(w) } },
  { id: `${id}-wash`, type: 'line', source: S, 'source-layer': 'transportation', minzoom: 14.5, filter: ['all', isLine, cls(...classes), ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.roadWash, 'line-opacity': 0.42, 'line-dasharray': [4.5, 2.2, 2.0, 1.6], 'line-width': z(w.map(([zz, ww]) => [zz, Math.max(0.8, ww * 0.56)])) } },
];
const edge = (zz) => (zz >= 17 ? 1.9 : zz >= 15 ? 1.4 : 0.9);

const layers = [
  { id: 'ground', type: 'background', paint: { 'background-color': C.ground } },
  { id: 'residential', type: 'fill', source: S, 'source-layer': 'landuse', filter: cls('residential', 'suburb', 'neighbourhood'), paint: { 'fill-color': ['step', ['zoom'], '#EFE9DB', 14.6, C.residential] } },
  { id: 'school', type: 'fill', source: S, 'source-layer': 'landuse', filter: cls('school', 'university', 'college', 'kindergarten', 'hospital'), paint: { 'fill-color': C.school } },
  { id: 'school-edge', type: 'line', source: S, 'source-layer': 'landuse', filter: cls('school', 'university', 'college'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.schoolEdge, 'line-opacity': 0.7, 'line-dasharray': [7, 1.3, 4, 0.9], 'line-width': z([[14, 0.7], [16, 1.0], [18, 1.4]]) } },
  { id: 'grass', type: 'fill', source: S, 'source-layer': 'landcover', filter: cls('grass', 'farmland'), paint: { 'fill-color': C.grass } },
  { id: 'wood', type: 'fill', source: S, 'source-layer': 'landcover', filter: cls('wood', 'forest'), paint: { 'fill-color': C.wood } },
  { id: 'park', type: 'fill', source: S, 'source-layer': 'park', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': C.park } },
  { id: 'park-edge', type: 'line', source: S, 'source-layer': 'park', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.parkEdge, 'line-opacity': 0.72, 'line-dasharray': [8, 1.4, 4.5, 1.0], 'line-width': z([[14, 0.65], [18, 1.4]]) } },
  { id: 'pitch', type: 'fill', source: S, 'source-layer': 'landuse', filter: cls('pitch', 'stadium', 'playground'), paint: { 'fill-color': C.pitch } },
  { id: 'water', type: 'fill', source: S, 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': C.water, 'fill-outline-color': C.waterEdge } },
  { id: 'waterway-edge', type: 'line', source: S, 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.waterEdge, 'line-width': z([[13, 1.8], [18, 7.6]]) } },
  { id: 'waterway', type: 'line', source: S, 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.water, 'line-width': z([[13, 1], [18, 6]]) } },
  { id: 'road-area', type: 'fill', source: S, 'source-layer': 'transportation', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': C.road, 'fill-outline-color': C.roadEdge } },
  { id: 'path', type: 'line', source: S, 'source-layer': 'transportation', minzoom: 14, filter: ['all', isLine, cls('path', 'pedestrian'), notBT], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.path, 'line-width': z([[14, 1], [16, 2.5], [18, 6], [19, 9]]) } },
  ...roadPair('road-service', ['service', 'track'], [[14, 1.2], [16, 3.5], [18, 7], [19, 10]], C.road, C.roadEdge, edge),
  ...roadPair('road-minor', ['minor'], [[13, 1.2], [15, 5], [16, 7], [18, 15], [19, 21]], C.road, C.roadEdge, edge),
  ...roadPair('road-major', ['tertiary', 'secondary', 'primary', 'trunk', 'motorway'], [[11, 1.4], [14, 4.5], [16, 11], [18, 23], [19, 32]], C.major, C.roadEdge, edge),
  { id: 'rail-bed', type: 'line', source: S, 'source-layer': 'transportation', filter: ['all', isLine, cls('transit'), ['!=', ['get', 'brunnel'], 'tunnel']],
    paint: { 'line-color': C.railBed, 'line-width': z([[13, 1.1], [16, 4.6], [18, 8], [19, 11]]) } },
  { id: 'rail', type: 'line', source: S, 'source-layer': 'transportation', filter: ['all', isLine, cls('transit'), ['!=', ['get', 'brunnel'], 'tunnel']],
    paint: { 'line-color': C.rail, 'line-gap-width': z([[13, 0], [16, 2.8], [18, 5.4], [19, 7.8]]), 'line-width': z([[13, 0.8], [16, 0.9], [18, 1.3], [19, 1.6]]) } },
  { id: 'rail-sleepers', type: 'line', source: S, 'source-layer': 'transportation', minzoom: 15, filter: ['all', isLine, cls('transit'), ['!=', ['get', 'brunnel'], 'tunnel']],
    paint: { 'line-color': C.rail, 'line-dasharray': [0.18, 0.78], 'line-width': z([[15, 3], [16, 5.6], [18, 10], [19, 13.5]]) } },
];

const style = {
  version: 8,
  name: 'ryokuen-miniature',
  metadata: { generatedFrom: 'OpenFreeMap liberty (layer schema reference only)', generatedAt: new Date().toISOString().slice(0, 10) },
  sources: { [S]: { type: 'vector', url: vendor.sources.openmaptiles.url, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">国土地理院</a>' } },
  glyphs: vendor.glyphs,
  layers,
};
writeFileSync(out, JSON.stringify(style, null, 1));
console.log('wrote', out, layers.length, 'layers');
