import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);
import type { PublicSpot, Release } from '@machi/domain';
import type { MapRelease } from '../lib/release';
import type { FeatureCollection } from 'geojson';
import { floors as floorData } from '../lib/spot-floors';
import sunStageGrounds from '../../../../packages/map-style/sunstage-grounds.json';
import { bubbleImage, hasSpotBubble, fitSpritePadding, iconScale, KODOMO_SPOT_ID, mapSpotName, spriteAnchorY, spriteBounds, spriteCssPx, spriteSize, WIDE_KODOMO_ASSET } from './bubbles';
import { assetById, spotMapArtwork } from '../lib/assets';
import type { HIGASHITAYA_VIEWPOINT } from '../lib/scenic-viewpoint';
import { withBase } from '../lib/base';
import { inBounds } from '../lib/geo';
import { type SeasonMode } from '../lib/season';
import { addSceneryImage, availableScenery, availableTreeImage, LEGACY_SCENERY_IDS, HERO_TREE_ID, HERO_TREE_SCALE, RESIDENTIAL_TREE_SIZE, SCENERY_IDS, sceneryIconSize, STREET_TREE_ID, STREET_TREE_SCALE, TREE_IDS, TREE_SCALE, WINTER_TREE_IDS } from './scenery';
import { buildBuildingMesh, type CampusFootprints } from './building-mesh';
import { BUILDINGS_LAYER_ID, BuildingsLayer } from './buildings-layer';
import { groundMetresToPixels } from './geographic-size';
import { facilityTagPoint, facilityAt, facilityFootprints, type FacilityTag } from './facility-tags';
import { bindSpotInteractions } from './spot-interactions';
import { REN_IDS, renOffsets, spotPriority, hiddenSpotIds, type SpotArtwork } from './spot-collisions';
import { loadSpotImages } from './spot-images';
import { addTerrainStyle, loadHeightGrid, SHADE_LAYER, SHADE_SOURCE, TERRAIN_EXAGGERATION, TERRAIN_SOURCE, type Position } from './terrain';
import { buildingSpotAnchors, FIXED_STREET_IDS, SEPARATE_SPOT_TOUCH_PX } from './spot-anchors';
import { addShikiCorridorStyle, addShikiWinterImage, setShikiTreeSeason, SHIKI_LOOKOUT_FLAT_LAYERS, WINTER_SHIKI_IDS } from './shiki-corridor';
import { addSunStageEntranceStyle } from './sunstage-entrance';
import { addNurseryYards } from './nursery-yards';
import { addFerrisCedarImages, FERRIS_CEDAR, LANDMARK_TREES, LANDMARK_TREE_SIZE } from './landmark-trees';
import { STATION_EAST_ISLAND, STATION_TREES } from './station-trees';
import { addHouseImage, HOUSE_ASSET_IDS, HOUSE_ICON_OPACITY, HOUSE_ICON_SIZE, houseIcon } from './houses';
import { addResidentialHouseLayer, displayedWatercolorSeason, isWatercolorAsset, loadWatercolorImage, spriteAssetId, watercolorAssetIds, watercolorUrl } from './watercolor';
import type { MansionPoint } from './mansion-points';
import { CAR_ASSET_IDS, carIcon, mansionFeatures, NURSERY_SCHOOL_ASSET_IDS, NURSERY_SCHOOL_FEATURES, NURSERY_SCHOOL_SIZE, nurseryDisplayIcon, PARKING_CAR_SIZE, PARKING_CARS } from './parking-cars';
import { LANDMARK_BUILDING_ASSET_IDS, LANDMARK_BUILDING_FEATURES, LANDMARK_BUILDING_SIZE, LANDMARK_OFFSET, landmarkBuildingIcon } from './landmark-buildings';
import { applyHanddrawnMapTextures } from './map-textures';
import { STATION_ICON_POSITION, VIADUCT_MIN_ZOOM, type RailData } from './rail';

type ScreenPoint = { x: number; y: number };
type SpotPin = ScreenPoint & { id: string; building?: string; centered: boolean; w: number; h: number; keyboard: boolean };
declare const __MANSION_POINTS__: MansionPoint[];
const STATION_ID = 'ryokuentoshi-station';
const STREET_IDS = new Set<string>(FIXED_STREET_IDS);
const layoutPosition = (id: string, x: number, y: number) => ({
  'data-map-anchor': id, 'data-layout-x': x, 'data-layout-y': y,
});
const layoutZoomBand = (zoom: number) => [VIADUCT_MIN_ZOOM, 14.9, 15.3, 15.4, 15.6, 16, 16.6, 16.8, 17.45, 18, 19, 20]
  .filter((threshold) => zoom >= threshold).length;

export type LocateResult = 'ok' | 'denied' | 'outside' | 'inaccurate' | 'unavailable' | 'timeout';
export type MapHandle = {
  focusSpot: (id: string, opts?: { animate?: boolean }) => void;
  fitSpots: (ids: string[]) => void;
  resetNorth: () => void;
  zoomBy: (d: number) => void;
  toggle2D: () => boolean;
  locate: () => Promise<LocateResult>;
  getState: () => unknown;
};

type ParentingVenue = { id: string; position: Position; name: string };

type Props = {
  release: MapRelease;
  visibleIds: Set<string>;
  selectedId: string | null;
  bottomPadding: number;
  rightPadding: number;
  categoryFiltered: boolean;
  season: SeasonMode;
  initial2D?: boolean;
  hidden?: boolean;
  parentingVenue?: ParentingVenue | null;
  scenicViewpoint?: typeof HIGASHITAYA_VIEWPOINT | null;
  onSelect: (id: string | null, opts?: { direct?: boolean }) => void;
  onSelectMany?: (ids: string[]) => void;
  onUserLocation?: (position: [number, number] | null) => void;
  onMapError: () => void;
  onReady: () => void;
  onOutside: (outside: boolean) => void;
  onBearingChange?: (bearing: number) => void;
};

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
type PaintProp = 'background-color' | 'fill-color' | 'line-color';
const SEASON_PALETTE: Record<SeasonMode, Record<string, [PaintProp, string]>> = {
  normal: {
    ground: ['background-color', '#F7F4EC'],
    school: ['fill-color', '#F6F4EE'],
    'school-edge': ['line-color', '#3B3A38'],
  },
  christmas: {
    ground: ['background-color', '#F8F4EC'],
    school: ['fill-color', '#F4EEE4'],
    'school-edge': ['line-color', '#3E3A36'],
  },
};

function treeIcon(map: maplibregl.Map, mode: SeasonMode): maplibregl.ExpressionSpecification {
  const [round, tall, sakura, shrub] = TREE_IDS.map((id) => availableTreeImage(map, id, mode));
  const cedar = mode === 'christmas' ? `${FERRIS_CEDAR}.christmas` : FERRIS_CEDAR;
  return ['match', ['get', 'v'], 1, tall, 2, sakura, 3, shrub, 4, cedar, round];
}

const SCENERY_LAYOUT = {
  'icon-anchor': 'bottom',
  'icon-allow-overlap': true,
  'icon-ignore-placement': true,
  'icon-pitch-alignment': 'viewport',
  'icon-rotation-alignment': 'viewport',
  'symbol-z-order': 'viewport-y',
} satisfies NonNullable<maplibregl.SymbolLayerSpecification['layout']>;

const FILTERED_MIN_ZOOM = 11.5;
const SELECTED_SPRITE_SCALE = 1.3;
const SELECTED_SPRITE_ANCHOR_OFFSET = 0.03;
const selectedSpriteOffset = (id: string, height: number) => id === KODOMO_SPOT_ID ? 0 : height * SELECTED_SPRITE_ANCHOR_OFFSET;
const TOP_CONTROLS_HEIGHT = 92;
const BOTTOM_CONTROLS_HEIGHT = 120;

function spotAssetId(release: Release, spot: PublicSpot): string {
  if (spot.id === STATION_ID) {
    return assetById(release, 'landmark.station.train.v1') ? 'landmark.station.train.v1' : 'deco.train.v1';
  }
  return spot.id === KODOMO_SPOT_ID && assetById(release, WIDE_KODOMO_ASSET) ? WIDE_KODOMO_ASSET : spot.mapAssetId;
}

function overlayAsset(release: Release, spot: PublicSpot, season: SeasonMode) {
  const base = spotAssetId(release, spot);
  return spotMapArtwork(release, spot, season, base);
}

function layoutId(asset: ReturnType<typeof overlayAsset>) {
  return asset?.layoutAssetId ?? asset?.id;
}

export const MapView = forwardRef<MapHandle, Props>(function MapView(props, ref) {
  const { release, visibleIds, selectedId, bottomPadding, rightPadding, categoryFiltered, season, hidden: mapHidden = false,
    parentingVenue, scenicViewpoint, onSelect, onSelectMany, onMapError, onReady, onOutside, onUserLocation, onBearingChange } = props;
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const buildingsRef = useRef<BuildingsLayer | null>(null);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<{ x: number; y: number } | null>(null);
  const [pins, setPins] = useState<SpotPin[]>([]);
  const [facility, setFacility] = useState<(FacilityTag & ScreenPoint) | null>(null);
  const facilityRef = useRef<FacilityTag | null>(null);
  const is2D = useRef(Boolean(props.initial2D));
  const spotsById = useRef(new Map<string, PublicSpot>());
  spotsById.current = new Map(release.spots.map((s) => [s.id, s]));
  const live = useRef({ visibleIds, selectedId, bottomPadding, rightPadding, categoryFiltered, season,
    mapHidden, parentingVenue, scenicViewpoint, onSelect, onSelectMany, onOutside, onBearingChange });
  live.current = { visibleIds, selectedId, bottomPadding, rightPadding, categoryFiltered, season,
    mapHidden, parentingVenue, scenicViewpoint, onSelect, onSelectMany, onOutside, onBearingChange };
  const meRef = useRef<[number, number] | null>(null);
  const relayoutRef = useRef<() => void>(() => {});
  const captureOverlaysRef = useRef<() => void>(() => {});
  const applySeasonRef = useRef<(m: SeasonMode) => void>(() => {});
  const pickSpotRef = useRef<(x: number, y: number, pinId?: string) => void>(() => {});
  const syncTerrainRef = useRef<() => void>(() => {});
  const fitView = useRef(false);
  const focusPositionRef = useRef<(spot: PublicSpot) => Position>((spot) => spot.position);

  useEffect(() => {
    const r = release.region;
    const buildingAnchors = buildingSpotAnchors(release.spots, floorData, release.iconPlacements);
    const spotPosition = (spot: PublicSpot) => buildingAnchors.get(spot.id)?.position ??
      (spot.id === STATION_ID ? STATION_ICON_POSITION : spot.position);
    focusPositionRef.current = spotPosition;
    const zoom = Math.min(r.camera.zoom, 16.32);
    const pitch = Math.min(r.camera.pitch, 32);
    // Later siblings paint in front. Keep landmarks visible, then order geographically.
    const paintOrder = [...release.spots].sort((a, b) =>
      spotPriority(a.id) - spotPriority(b.id) || spotPosition(b)[1] - spotPosition(a)[1] || a.id.localeCompare(b.id));
    const animateIn = !is2D.current && !reduceMotion() && !live.current.parentingVenue && !live.current.selectedId && !live.current.categoryFiltered;
    const map = new maplibregl.Map({
      container: el.current!, style: withBase('/style/ryokuen.json'),
      center: r.camera.home ?? r.center, zoom: animateIn ? zoom - 0.6 : zoom, pitch: is2D.current ? 0 : pitch, bearing: r.camera.bearing,
      minZoom: r.camera.minZoom, maxZoom: r.camera.maxZoom, maxPitch: 60, dragRotate: true, touchPitch: !is2D.current, pitchWithRotate: false, bearingSnap: 7,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      attributionControl: false, fadeDuration: 150,
      canvasContextAttributes: { preserveDrawingBuffer: /[?&]capture=1/.test(location.search) },
    });
    // the station sits a little below the middle: the view looks north along 四季の径 rather than at the reservoir
    map.setPadding({ top: Math.round((el.current?.clientHeight ?? 700) * 0.25), bottom: 0, left: 0, right: 0 });
    map.jumpTo({ center: r.camera.home ?? r.center });
    // MapLibre prepends controls in the bottom corners, so add the scale last.
    map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: '' }), 'bottom-left');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 80, unit: 'metric' }), 'bottom-left');
    mapRef.current = map;
    (window as unknown as { __map?: maplibregl.Map }).__map = map;

    let failed = false;
    const fail = () => { if (!failed) { failed = true; onMapError(); } };
    const failTimer = window.setTimeout(() => { if (!map.isStyleLoaded()) fail(); }, 15000);
    // tiles come from OpenFreeMap: if the tile source keeps failing and nothing has loaded, fall back to the list
    let tileErrors = 0, tilesOk = false;
    map.on('data', (e) => { const x = e as { sourceId?: string; tile?: unknown; dataType?: string }; if (x.sourceId === 'openmaptiles' && x.tile) tilesOk = true; });
    map.on('sourcedata', (e) => { const x = e as { sourceId?: string; tile?: unknown }; if (x.sourceId === 'openmaptiles' && x.tile) tilesOk = true; });
    const abort = new AbortController();
    let terrainUnavailable = false;
    let terrainTimer = 0;
    let terrainDataOK = false;
    const gridAbort = new AbortController();
    const gridTimer = window.setTimeout(() => gridAbort.abort(), 8000);
    abort.signal.addEventListener('abort', () => gridAbort.abort(), { once: true });
    const terrain = loadHeightGrid(gridAbort.signal).catch(() => null).finally(() => window.clearTimeout(gridTimer));
    function disableTerrain() {
      terrainUnavailable = true;
      window.clearTimeout(terrainTimer);
      syncTerrainRef.current();
    }
    map.on('sourcedata', (e) => {
      if (e.sourceId === TERRAIN_SOURCE && e.tile?.dem) {
        terrainDataOK = true;
        window.clearTimeout(terrainTimer);
      }
    });
    map.on('error', (e) => {
      const msg = String(e.error?.message ?? '');
      const sourceId = (e as unknown as { sourceId?: string }).sourceId;
      if (sourceId === TERRAIN_SOURCE || /\/dem\/(?:\d+\/)/.test(msg)) { setTimeout(disableTerrain, 0); return; }
      if (sourceId === SHADE_SOURCE || /\/dem\/shade\//.test(msg)) return;
      if ((e as unknown as { sourceId?: string }).sourceId === 'openmaptiles' || /tiles\.openfreemap/.test(msg)) { tileErrors++; if (tileErrors >= 4 && !tilesOk) fail(); return; }
      if (!map.isStyleLoaded() && /style|fetch|network|load/i.test(msg)) fail();
    });

    let buildings: BuildingsLayer | undefined;
    const addBuildings = () => {
      if (!buildings || map.getLayer(BUILDINGS_LAYER_ID)) return;
      buildings.setSeason(live.current.season);
      buildings.setFlat(is2D.current);
      buildings.setPaused(live.current.mapHidden);
      try {
        map.addLayer(buildings);
      } catch (error) {
        console.warn('Unable to add 3D buildings to the map', error);
      }
    };
    const loadGeoJSON = async <T,>(path: string): Promise<T> => {
      const response = await fetch(withBase(path), { signal: abort.signal });
      if (!response.ok) throw new Error(`Scenery data HTTP ${response.status}: ${path}`);
      return response.json();
    };
    const campusFootprints = loadGeoJSON<CampusFootprints>('/data/campus_buildings.geojson').catch(() => undefined);
    let facilities = facilityFootprints();
    void campusFootprints.then((campus) => { facilities = facilityFootprints(campus); });
    const railway = loadGeoJSON<RailData>('/data/rail.geojson').catch(() => undefined);
    let terrainGrid: Awaited<typeof terrain> = null;
    let railIn3D: boolean | undefined;
    function syncRailStyle() {
      if (!map.getLayer('surveyed-rail-bed')) return;
      const rendered = Boolean(buildings?.drawsViaduct && !is2D.current && map.getZoom() >= VIADUCT_MIN_ZOOM);
      if (rendered === railIn3D) return;
      railIn3D = rendered;
      const filter: maplibregl.FilterSpecification = ['all', ['==', ['geometry-type'], 'LineString'],
        rendered ? ['==', ['get', 'kind'], 'surface'] : true];
      for (const id of ['surveyed-rail-bed', 'surveyed-rail-track', 'surveyed-rail-ties']) map.setFilter(id, filter);
      for (const id of SHIKI_LOOKOUT_FLAT_LAYERS) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', rendered ? 'none' : 'visible');
      }
    }
    syncTerrainRef.current = () => {
      if (abort.signal.aborted) return;
      const flat = is2D.current;
      buildings?.setFlat(flat);
      syncRailStyle();
      if (flat) map.touchPitch.disable();
      else map.touchPitch.enable();
      if (!map.getSource(TERRAIN_SOURCE) || !map.getLayer(SHADE_LAYER)) return;
      const enabled = !flat && !terrainUnavailable;
      if (enabled && !map.getTerrain()) {
        map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
        if (!terrainDataOK) terrainTimer = window.setTimeout(disableTerrain, 8000);
      } else if (!enabled && map.getTerrain()) {
        window.clearTimeout(terrainTimer);
        map.setTerrain(null);
      }
      map.setLayoutProperty(SHADE_LAYER, 'visibility', enabled ? 'visible' : 'none');
    };

    function projectSpot(spot: PublicSpot) {
      const anchor = buildingAnchors.get(spot.id);
      if (anchor) {
        const altitude = anchor.height + (map.getTerrain() ? (terrainGrid?.heightAt(anchor.ground) ?? 0) * TERRAIN_EXAGGERATION : 0);
        return (!is2D.current && buildings?.projectAltitude(anchor.position, altitude)) || map.project(anchor.position);
      }
      if (spot.id === STATION_ID) {
        const roof = !is2D.current && map.getZoom() >= VIADUCT_MIN_ZOOM && buildings?.drawsViaduct &&
          buildings.projectAltitude(STATION_ICON_POSITION, buildings.stationIconAltitude());
        if (roof) return roof;
      }
      return map.project(spotPosition(spot));
    }

    // Project on every camera update, including pinch, terrain changes and bearing.
    function anchorForSpot(spot: PublicSpot): ScreenPoint {
      const point = projectSpot(spot);
      if (!REN_IDS.includes(spot.id)) return point;
      const pair = REN_IDS.flatMap(id => {
        const item = spotsById.current.get(id);
        if (!item || !live.current.visibleIds.has(id)) return [];
        const projected = item === spot ? point : projectSpot(item);
        const { w, h, anchorY, offsetY } = spotMetrics(item, projected);
        return [{ id, x: projected.x - w / 2, y: projected.y - h * anchorY + offsetY, w, h }];
      });
      const shift = renOffsets(pair).get(spot.id);
      return shift ? { x: point.x + shift.x, y: point.y + shift.y } : point;
    }

    const usesClosePin = (spot: PublicSpot) => buildingAnchors.has(spot.id) || STREET_IDS.has(spot.id) ||
      (spot.id === STATION_ID && live.current.selectedId !== STATION_ID);

    function spotMetrics(spot: PublicSpot, point: ScreenPoint) {
      const { selectedId, season } = live.current;
      const zoom = map.getZoom();
      const centered = usesClosePin(spot);
      const assetId = layoutId(overlayAsset(release, spot, season)) ?? spotAssetId(release, spot);
      const selected = spot.id === selectedId && !live.current.scenicViewpoint;
      const scale = iconScale(spot.id, spot.category, assetId, zoom);
      const spriteScale = scale * (selected && !centered ? SELECTED_SPRITE_SCALE : 1);
      const diameter = spriteCssPx(zoom);
      const { w, h } = spriteSize(assetId, spriteScale, diameter);
      const anchorY = centered ? 0.5 : spriteAnchorY(spot.id, assetId);
      const offsetY = selected && !centered ? selectedSpriteOffset(spot.id, h) : 0;
      return { centered, w, h, anchorY, offsetY, bounds: spriteBounds({
        ...point, id: spot.id, category: spot.category, assetId, centered, bubble: hasSpotBubble(spot.category), spriteScale, spriteOffsetY: offsetY,
      }, diameter) };
    }

    let artworkSeason: SeasonMode | undefined;
    let buildingArtworkSeason: SeasonMode | undefined;
    const applySeason = (mode: SeasonMode) => {
      if (!map.getLayer('trees')) return;
      if (artworkSeason && artworkSeason !== mode) {
        for (const id of [...currentHouseAssets(mode), ...currentTreeAssets(mode)]) {
          images?.missing(id);
        }
      }
      artworkSeason = mode;
      buildingArtworkSeason = displayedWatercolorSeason(id => map.hasImage(id), mode, buildingArtworkSeason);
      const pal = SEASON_PALETTE[mode];
      for (const [layer, [prop, val]] of Object.entries(pal)) {
        if (map.getLayer(layer)) map.setPaintProperty(layer, prop, val);
      }
      const isXmas = mode === 'christmas';
      if (map.getLayer('house-symbols')) map.setLayoutProperty('house-symbols', 'icon-image', houseIcon(map, buildingArtworkSeason));
      if (map.getLayer('non-sunstage-mansions')) map.setLayoutProperty('non-sunstage-mansions', 'icon-image', houseIcon(map, buildingArtworkSeason));
      if (map.getLayer('nursery-school-sprites')) map.setLayoutProperty('nursery-school-sprites', 'icon-image', nurseryDisplayIcon(map));
      if (map.getLayer('landmark-building-sprites')) map.setLayoutProperty('landmark-building-sprites', 'icon-image', landmarkBuildingIcon(map, buildingArtworkSeason));
      if (map.getLayer('parking-cars')) map.setLayoutProperty('parking-cars', 'icon-image', carIcon(map));
      setShikiTreeSeason(map, mode);
      buildings?.setSeason(mode);
      map.setLayoutProperty('trees', 'icon-image', treeIcon(map, mode));
      map.setLayoutProperty('landmark-trees', 'icon-image', treeIcon(map, mode));
      map.setLayoutProperty('station-trees', 'icon-image', treeIcon(map, mode));
      map.setLayoutProperty('residential-trees', 'icon-image', ['match', ['get', 'v'], 3, availableTreeImage(map, TREE_IDS[3], mode), availableTreeImage(map, TREE_IDS[0], mode)]);
      map.setLayoutProperty('street-trees', 'icon-image', availableTreeImage(map, STREET_TREE_ID, mode));
      const hero = availableTreeImage(map, HERO_TREE_ID, mode);
      map.setLayoutProperty('xmas-hero-trees', 'icon-image', hero);
      map.setLayoutProperty('xmas-hero-trees', 'visibility', isXmas ? 'visible' : 'none');
      map.setPaintProperty('xmas-hero-trees', 'icon-opacity', isXmas && map.hasImage(hero) ? 0.70 : 0);
      if (map.getLayer('shiki-line')) {
        const shikiActive = live.current.selectedId === 'shiki-no-michi';
        map.setPaintProperty('shiki-line', 'line-color', shikiActive ? '#C94967' : isXmas ? '#C93B48' : '#EE9FB4');
        map.setPaintProperty('shiki-line', 'line-opacity', shikiActive ? 0.95 : isXmas ? 0.88 : 0.8);
      }
      if (map.getLayer('shiki-lights')) {
        map.setPaintProperty('shiki-lights', 'line-opacity', isXmas ? 0.96 : 0);
      }
    };
    applySeasonRef.current = applySeason;
    const layoutAnchors = new Map<string, { point: ScreenPoint; project: () => ScreenPoint }>();
    let mounted: {
      element: HTMLElement; x: number; y: number; anchor: { point: ScreenPoint; project: () => ScreenPoint };
      artwork?: HTMLElement; button?: HTMLButtonElement; spot?: PublicSpot;
    }[] = [];
    const rememberAnchor = (id: string, project: () => ScreenPoint) => {
      const point = project();
      layoutAnchors.set(id, { point, project });
      return point;
    };
    captureOverlaysRef.current = () => {
      mounted = [...(el.current?.parentElement?.querySelectorAll<HTMLElement>('[data-map-anchor]') ?? [])].flatMap((element) => {
        const anchor = layoutAnchors.get(element.dataset.mapAnchor!);
        const artwork = element.querySelector<HTMLElement>('.shop-artwork') ?? undefined;
        const button = element.querySelector<HTMLButtonElement>('[data-close-spot]') ?? undefined;
        return anchor ? [{ element, x: Number(element.dataset.layoutX), y: Number(element.dataset.layoutY),
          anchor, artwork, button, spot: spotsById.current.get(element.dataset.mapSpot ?? '') }] : [];
      });
      followAnchors();
    };
    let artworkBounds: SpotArtwork[] = [];
    let hidden = new Set<string>();
    const followAnchors = () => {
      let drifted = false;
      const frame: SpotArtwork[] = [];
      for (const { element, x, y, anchor, artwork, button, spot } of mounted) {
        const point = anchor.project();
        const dx = point.x - anchor.point.x, dy = point.y - anchor.point.y;
        if (element.dataset.mapAnchor !== 'facility-tag' && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) drifted = true;
        const translate = `${x + dx}px ${y + dy}px`;
        if (element.style.translate !== translate) element.style.translate = translate;
        if (artwork && spot) {
          const { w, h, anchorY, offsetY, bounds } = spotMetrics(spot, point);
          if (live.current.visibleIds.has(spot.id)) {
            frame.push({ ...bounds, x: bounds.x + x - anchor.point.x, y: bounds.y + y - anchor.point.y,
              building: buildingAnchors.get(spot.id)?.building });
          }
          // Update the existing DOM node during a pinch instead of rerendering React.
          const width = `${w}px`, height = `${h}px`, translate = `${-w / 2}px ${-h * anchorY + offsetY}px`;
          if (artwork.style.width !== width) artwork.style.width = width;
          if (artwork.style.height !== height) artwork.style.height = height;
          if (artwork.style.translate !== translate) artwork.style.translate = translate;
          if (button) {
            const diameter = `${Math.max(SEPARATE_SPOT_TOUCH_PX, Math.min(w, h))}px`;
            if (button.style.width !== diameter) button.style.width = diameter;
            if (button.style.height !== diameter) button.style.height = diameter;
          }
        }
      }
      artworkBounds = frame;
      hidden = hiddenSpotIds(frame, live.current.selectedId);
      for (const { element, spot } of mounted) {
        if (!spot) continue;
        const suppressed = hidden.has(spot.id);
        if (element.inert !== suppressed) element.inert = suppressed;
        const visibility = suppressed ? 'hidden' : '';
        if (element.style.visibility !== visibility) element.style.visibility = visibility;
      }
      return drifted;
    };
    const layoutFacility = () => {
      const tag = facilityRef.current;
      if (!tag) { setFacility(null); return; }
      const distance = ([lng, lat]: number[]) => Math.hypot((lng - tag.position[0]) * 90700, (lat - tag.position[1]) * 110540);
      const sprite = NURSERY_SCHOOL_FEATURES.features
        .filter(f => f.properties.id.startsWith(tag.subtitle === '保育園' ? 'deco.nursery.' : 'deco.school.'))
        .sort((a, b) => distance(a.geometry.coordinates) - distance(b.geometry.coordinates))[0];
      const point = rememberAnchor('facility-tag', () => {
        const tap = map.project(tag.position);
        const picture = map.project(sprite.geometry.coordinates as Position);
        const image = map.getImage(sprite.properties.id)?.data;
        const pictureHeight = groundMetresToPixels(sprite.properties.w, map.getZoom()) * (image ? image.height / image.width : 1);
        const width = map.getCanvas().clientWidth - live.current.rightPadding;
        const height = map.getCanvas().clientHeight - live.current.bottomPadding;
        return facilityTagPoint(tap, { width, height }, { x: picture.x, y: picture.y, height: pictureHeight });
      });
      setFacility({ ...tag, ...point });
    };
    const relayout = () => {
      if (!map.getLayer('trees') || abort.signal.aborted || live.current.mapHidden) return;
      layoutAnchors.clear();
      const { visibleIds, selectedId, bottomPadding, rightPadding } = live.current;
      const width = map.getCanvas().clientWidth - rightPadding;
      const height = map.getCanvas().clientHeight - bottomPadding;
      const points: SpotPin[] = [];
      for (const spot of paintOrder) {
        if (!visibleIds.has(spot.id)) continue;
        const point = rememberAnchor(spot.id, () => anchorForSpot(spot));
        const { centered, w, h, bounds } = spotMetrics(spot, point);
        const keyboard = bounds.x + bounds.w > 0 && bounds.x < width && bounds.y + bounds.h > 0 && bounds.y < height;
        points.push({ id: spot.id, ...point, centered, w, h, keyboard, building: buildingAnchors.get(spot.id)?.building });
      }
      setPins(points);
      layoutFacility();
      if (map.getLayer('shiki-line')) {
        const shikiActive = selectedId === 'shiki-no-michi';
        const isXmas = live.current.season === 'christmas';
        map.setPaintProperty('shiki-line', 'line-color', shikiActive ? '#C94967' : isXmas ? '#C93B48' : '#EE9FB4');
        map.setPaintProperty('shiki-line', 'line-opacity', shikiActive ? 0.95 : isXmas ? 0.88 : 0.8);
      }
      const mePosition = meRef.current;
      setMe(mePosition ? rememberAnchor('user-location', () => map.project(mePosition)) : null);
      const c = map.getCenter();
      live.current.onOutside(!inBounds([c.lng, c.lat], r.sourceBounds));
    };
    relayoutRef.current = relayout;
    let styleGeneration = 0;
    let images: ReturnType<typeof loadSpotImages> | undefined;
    let imageFrame = 0;
    const currentHouseAssets = (mode: SeasonMode) => [
      ...watercolorAssetIds(mode),
      ...HOUSE_ASSET_IDS.filter(id => !isWatercolorAsset(id) && id.endsWith('.christmas') === (mode === 'christmas')),
    ];
    const currentTreeAssets = (mode: SeasonMode) =>
      mode === 'christmas' ? [...WINTER_TREE_IDS, ...WINTER_SHIKI_IDS] : [...TREE_IDS, STREET_TREE_ID];
    map.on('styleimagemissing', ({ id }) => images?.missing(spriteAssetId(id)));
    const cancelImageRefresh = () => {
      cancelAnimationFrame(imageFrame);
      imageFrame = 0;
    };
    map.on('webglcontextlost', () => {
      styleGeneration++;
      images?.dispose();
      cancelImageRefresh();
    });
    map.on('style.load', () => {
      const generation = ++styleGeneration;
      window.clearTimeout(failTimer);
      images?.dispose();
      cancelImageRefresh();
      artworkSeason = undefined;
      buildingArtworkSeason = undefined;
      const isCurrentStyle = () => !abort.signal.aborted && styleGeneration === generation;
      const restoring = !!map.getLayer('trees');
      railIn3D = undefined;
      void applyHanddrawnMapTextures(map, isCurrentStyle);
      const houseAssets = new Set<string>([...HOUSE_ASSET_IDS, ...watercolorAssetIds('normal'), ...watercolorAssetIds('christmas'), ...CAR_ASSET_IDS, ...NURSERY_SCHOOL_ASSET_IDS, ...LANDMARK_BUILDING_ASSET_IDS]);
      const scenery = new Set([...SCENERY_IDS, ...WINTER_TREE_IDS, ...WINTER_SHIKI_IDS, ...Object.values(LEGACY_SCENERY_IDS), ...houseAssets]);
      const hasArtwork = (id: string) => map.hasImage(id);
      const known = (ids: Iterable<string>) => [...ids].filter((id) => isWatercolorAsset(id) || assetById(release, id));
      const mode = live.current.season;
      const startupScenery = (season: SeasonMode) => [
        ...currentTreeAssets(season), ...currentHouseAssets(season), ...CAR_ASSET_IDS, ...NURSERY_SCHOOL_ASSET_IDS,
        ...LANDMARK_BUILDING_ASSET_IDS.filter(id => !isWatercolorAsset(id)),
      ];
      images = loadSpotImages([], restoring ? known(startupScenery(mode)) : [], async (id) => {
        if (isWatercolorAsset(id)) {
          const local = watercolorUrl(id);
          if (!local) throw new Error(`Missing watercolor: ${id}`);
          const img = await loadWatercolorImage(local);
          if (isCurrentStyle() && !hasArtwork(id)) addHouseImage(map, id, img);
          return;
        }
        const a = assetById(release, id)!;
        const isHero = id === HERO_TREE_ID || id === `${HERO_TREE_ID}.christmas` || id === LEGACY_SCENERY_IDS[HERO_TREE_ID];
        const detailed = LANDMARK_BUILDING_ASSET_IDS.includes(id) || NURSERY_SCHOOL_ASSET_IDS.some(asset => asset === id);
        const url = !isHero && !houseAssets.has(id) ? a.url : a.url2x;
        const [img, facade] = await Promise.all([
          detailed && a.detailUrl ? map.loadImage(a.detailUrl).catch(() => map.loadImage(url)) : map.loadImage(url),
          id === 'building.ryokuen-east-loggia-south.v1'
            ? loadWatercolorImage(new URL('./watercolor/loggia-south-windows.svg', import.meta.url).href).catch(() => undefined)
            : undefined,
        ]);
        if (!isCurrentStyle() || hasArtwork(id)) return;
        if (houseAssets.has(id)) addHouseImage(map, id, img.data, facade);
        else if (WINTER_SHIKI_IDS.includes(id)) addShikiWinterImage(map, id, img.data);
        else addSceneryImage(map, id, img.data, isHero);
      }, (id) => isCurrentStyle() && hasArtwork(id), () => {
        if (imageFrame) return;
        imageFrame = requestAnimationFrame(() => {
          imageFrame = 0;
          if (!isCurrentStyle()) return;
          applySeason(live.current.season);
          if (!map.isMoving()) relayout();
        });
      }, known(scenery));

      if (restoring) {
        addBuildings();
        syncTerrainRef.current();
        applySeason(live.current.season);
        relayout();
        return;
      }
      // Give the first interactive pictures a frame before terrain, building
      // meshes and the remaining scenery compete for the same map workers.
      const foreground = new Promise<void>((resolve) => {
        const finish = () => {
          window.clearInterval(check);
          window.clearTimeout(timeout);
          abort.signal.removeEventListener('abort', finish);
          resolve();
        };
        const check = window.setInterval(() => {
          const pictures = el.current?.parentElement?.querySelectorAll<HTMLImageElement>('[data-map-spot] img') ?? [];
          if ([...pictures].filter((img) => img.complete && img.naturalWidth > 0).length >= 3) finish();
        }, 120);
        const timeout = window.setTimeout(finish, live.current.categoryFiltered || live.current.selectedId ? 800 : 5000);
        abort.signal.addEventListener('abort', finish, { once: true });
      });
      void foreground.then(() => {
        if (!isCurrentStyle()) return;
        for (const id of known(startupScenery(live.current.season))) images?.missing(id);
        for (const [id, name] of [['residential-trees', 'residential-trees'], ['greenery', 'greenery'], ['xmas-hero-trees', 'xmas_trees']]) {
          map.getSource<maplibregl.GeoJSONSource>(id)?.setData(withBase(`/data/scenery/${name}.geojson`));
        }
      });
      window.setTimeout(() => { if (!tilesOk && isCurrentStyle()) fail(); }, 12000);
      // Start with a flat map. A slow or missing DEM must never block spot interactions.
      void foreground.then(() => terrain).then((grid) => {
        if (!isCurrentStyle()) return;
        terrainGrid = grid;
        if (grid && !map.getSource(TERRAIN_SOURCE)) {
          try {
            addTerrainStyle(map, grid.bounds);
            syncTerrainRef.current();
          } catch (error) {
            disableTerrain();
            console.warn('GSI terrain is unavailable', error);
          }
        }
      });
      void Promise.all([campusFootprints, railway, terrain, foreground]).then(([campus, rail, grid]) => {
        if (!isCurrentStyle()) return;
        try {
          buildings = new BuildingsLayer(buildBuildingMesh(campus, rail, grid?.heightAt), Boolean(rail));
          buildingsRef.current = buildings;
          addBuildings();
        } catch (error) {
          console.warn('Unable to build landmark scenery', error);
        }
        syncRailStyle();
        if (!map.isMoving()) relayout();
      });
      // Shiki-no-Michi (四季の径) full promenade corridor from OSM
      map.addSource('shiki', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      fetch(withBase('/data/shiki.geojson')).then((r) => r.json()).then((g) => {
        if (mapRef.current === map) (map.getSource('shiki') as maplibregl.GeoJSONSource | undefined)?.setData(g);
      }).catch(() => {});
      map.addLayer({ id: 'shiki-approach', type: 'line', source: 'shiki', filter: ['==', ['get', 'approach'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#A69682', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 18, 6],
          'line-opacity': 0.72, 'line-dasharray': [1.5, 1.1] } });
      map.addLayer({ id: 'shiki-casing', type: 'line', source: 'shiki', filter: ['all', ['!=', ['get', 'underpass'], true], ['!=', ['get', 'approach'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFFDF9', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 16, 11, 18, 20], 'line-opacity': 0.9 } });
      map.addLayer({ id: 'shiki-line', type: 'line', source: 'shiki', filter: ['all', ['!=', ['get', 'underpass'], true], ['!=', ['get', 'approach'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#EE9FB4', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3.5, 16, 6.5, 18, 12], 'line-opacity': 0.78 } });
      map.addLayer({ id: 'shiki-lights', type: 'line', source: 'shiki', filter: ['all', ['!=', ['get', 'underpass'], true], ['!=', ['get', 'approach'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFE488', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2.2, 16, 3.8, 18, 6.5], 'line-dasharray': [0.1, 2.2], 'line-opacity': 0 } });
      addShikiCorridorStyle(map, undefined, live.current.season);
      addResidentialHouseLayer(map, release.spots.map(spotPosition), mode, SCENERY_LAYOUT,
        withBase('/data/scenery/house-tiles'), id => images?.missing(id),
        __MANSION_POINTS__.map(([lon, lat]) => [lon, lat]));
      map.addSource('non-sunstage-mansions', { type: 'geojson', data: mansionFeatures(__MANSION_POINTS__) });
      map.addLayer({ id: 'non-sunstage-mansions', type: 'symbol', source: 'non-sunstage-mansions', minzoom: 13,
        layout: { ...SCENERY_LAYOUT, 'icon-image': houseIcon(map, mode), 'icon-size': HOUSE_ICON_SIZE },
        paint: { 'icon-opacity': HOUSE_ICON_OPACITY } });
      map.addSource('nursery-school-sprites', { type: 'geojson', data: NURSERY_SCHOOL_FEATURES });
      map.addLayer({ id: 'nursery-school-sprites', type: 'symbol', source: 'nursery-school-sprites', minzoom: 14.4,
        layout: { ...SCENERY_LAYOUT, 'icon-image': nurseryDisplayIcon(map), 'icon-size': NURSERY_SCHOOL_SIZE },
        paint: { 'icon-opacity': ['case', ['==', ['get', 'id'], 'deco.nursery.shogakukan.v1'], 0.82, 0.9] } });
      map.addSource('landmark-building-sprites', { type: 'geojson', data: LANDMARK_BUILDING_FEATURES });
      map.addLayer({ id: 'landmark-building-sprites', type: 'symbol', source: 'landmark-building-sprites', minzoom: 14.2,
        layout: { ...SCENERY_LAYOUT, 'icon-image': landmarkBuildingIcon(map, mode), 'icon-size': LANDMARK_BUILDING_SIZE, 'icon-offset': LANDMARK_OFFSET },
        paint: { 'icon-opacity': 0.86 } });
      map.addSource('parking-cars', { type: 'geojson', data: PARKING_CARS });
      map.addLayer({ id: 'parking-cars', type: 'symbol', source: 'parking-cars', minzoom: 15.2,
        layout: { ...SCENERY_LAYOUT, 'icon-image': carIcon(map), 'icon-size': PARKING_CAR_SIZE },
        paint: { 'icon-opacity': 0.96 } });
      map.addSource('sunstage-grounds', { type: 'geojson', data: sunStageGrounds as FeatureCollection });
      map.addLayer({ id: 'sunstage-water', type: 'fill', source: 'sunstage-grounds', minzoom: 15,
        filter: ['==', ['get', 'kind'], 'pond'],
        paint: { 'fill-color': '#A1D4DC', 'fill-opacity': 0.86, 'fill-outline-color': '#638D91' } });
      addFerrisCedarImages(map);
      map.addSource('landmark-trees', { type: 'geojson', data: LANDMARK_TREES, maxzoom: 19 });
      map.addLayer({ id: 'landmark-trees', type: 'symbol', source: 'landmark-trees', minzoom: 15.5,
        layout: { ...SCENERY_LAYOUT, 'icon-image': treeIcon(map, mode), 'icon-size': LANDMARK_TREE_SIZE },
        paint: { 'icon-opacity': 0.88 } });
      map.addSource('station-east-island', { type: 'geojson', data: STATION_EAST_ISLAND });
      map.addLayer({ id: 'station-east-island', type: 'fill', source: 'station-east-island', minzoom: 15.5,
        paint: { 'fill-color': '#91AB75', 'fill-opacity': 0.83, 'fill-outline-color': '#74876A' } });
      map.addSource('station-trees', { type: 'geojson', data: STATION_TREES, maxzoom: 19 });
      map.addLayer({ id: 'station-trees', type: 'symbol', source: 'station-trees', minzoom: 15.5,
        layout: { ...SCENERY_LAYOUT, 'icon-image': treeIcon(map, mode), 'icon-size': LANDMARK_TREE_SIZE },
        paint: { 'icon-opacity': 0.95 } });
      addSunStageEntranceStyle(map);
      map.addSource('surveyed-rail', { type: 'geojson', data: withBase('/data/rail.geojson') });
      for (const id of ['surveyed-rail-bed', 'surveyed-rail-track', 'surveyed-rail-ties']) {
        const bed = id.endsWith('bed'), ties = id.endsWith('ties');
        map.addLayer({ id, type: 'line', source: 'surveyed-rail', ...(ties ? { minzoom: 15 } : {}), paint: {
          'line-color': bed ? '#FFF9EB' : '#383029',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, bed ? 1.25 : 0.65, 19, bed ? 6.8 : ties ? 4.9 : 1.4],
          ...(ties ? { 'line-dasharray': [0.28, 0.9] } : !bed ? { 'line-gap-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 0.6, 19, 4.6] } : {}),
        } });
      }
      syncRailStyle();
      map.addSource('residential-trees', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'residential-trees', type: 'symbol', source: 'residential-trees', minzoom: 14.8,
        filter: ['!=', ['get', 'v'], 8],
        layout: { ...SCENERY_LAYOUT,
          'icon-image': ['match', ['get', 'v'], 3, availableTreeImage(map, TREE_IDS[3], mode), availableTreeImage(map, TREE_IDS[0], mode)],
          'icon-size': RESIDENTIAL_TREE_SIZE },
        paint: { 'icon-opacity': 0.75 } });
      map.addLayer({ id: 'street-trees', type: 'symbol', source: 'residential-trees',
        filter: ['==', ['get', 'v'], 8],
        layout: { ...SCENERY_LAYOUT, 'icon-image': availableTreeImage(map, STREET_TREE_ID, mode),
          'icon-size': sceneryIconSize(STREET_TREE_SCALE) },
        paint: { 'icon-opacity': 0.83 } });
      map.addSource('greenery', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'trees', type: 'symbol', source: 'greenery', minzoom: 14.6,
        layout: { ...SCENERY_LAYOUT, 'icon-image': treeIcon(map, mode), 'icon-size': sceneryIconSize(TREE_SCALE) },
        paint: { 'icon-opacity': 0.80 } });
      map.addSource('xmas-hero-trees', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'xmas-hero-trees', type: 'symbol', source: 'xmas-hero-trees', minzoom: 14.6,
        layout: { ...SCENERY_LAYOUT, visibility: mode === 'christmas' ? 'visible' : 'none',
          'icon-image': availableScenery(map, HERO_TREE_ID), 'icon-size': sceneryIconSize(HERO_TREE_SCALE) },
        paint: { 'icon-opacity': 0 } });
      addNurseryYards(map, 'landmark-trees');
      // Bottom-anchored building illustrations must occlude trees behind their roofs.
      for (const layer of ['non-sunstage-mansions', 'nursery-school-sprites', 'landmark-building-sprites', 'parking-cars']) {
        map.moveLayer(layer);
      }
      addBuildings();
      applySeason(live.current.season);
      pickSpotRef.current = bindSpotInteractions(map, () => ({
        ...live.current,
        artwork: artworkBounds,
        hidden,
        findFacility: (x, y) => {
          const { lng, lat } = map.unproject([x, y]);
          return facilityAt(facilities, [lng, lat]);
        },
        onFacility: (tag) => {
          facilityRef.current = tag;
          layoutFacility();
        },
      }));
      setReady(true);
      onReady();
      relayout();
      requestAnimationFrame(() => {
        if (!animateIn || live.current.parentingVenue || live.current.categoryFiltered || live.current.selectedId || fitView.current) return;
        map.easeTo({ zoom, pitch, duration: 1500, easing: (t) => 1 - Math.pow(1 - t, 3) });
      });
    });

    let zoomBand = layoutZoomBand(map.getZoom());
    map.on('movestart', (event) => { fitView.current = (event as typeof event & { spotFit?: boolean }).spotFit === true; });
    map.on('move', followAnchors);
    // Use the frame that drew 3D scenery to refresh altitude anchors when DEM data changes the projection.
    map.on('render', () => {
      if (followAnchors() && !map.isMoving()) relayout();
    });
    map.on('zoom', () => {
      syncRailStyle();
      const band = layoutZoomBand(map.getZoom());
      if (zoomBand !== band) { zoomBand = band; relayout(); }
    });
    map.on('resize', () => {
      if (map.isMoving()) followAnchors();
      else relayout();
    });
    map.on('moveend', () => {
      live.current.onBearingChange?.(map.getBearing());
      relayout();
    });
    return () => {
      abort.abort();
      images?.dispose();
      cancelAnimationFrame(imageFrame);
      window.clearTimeout(failTimer);
      window.clearTimeout(terrainTimer);
      mapRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedId) facilityRef.current = null;
    relayoutRef.current();
  }, [visibleIds, selectedId, scenicViewpoint, categoryFiltered, ready]);
  useEffect(() => { if (ready) { applySeasonRef.current(season); relayoutRef.current(); } }, [season, ready]);
  useEffect(() => { relayoutRef.current(); }, [bottomPadding, rightPadding]);
  useLayoutEffect(() => {
    captureOverlaysRef.current();
  }, [pins, me, facility]);

  const venueMarker = useRef<maplibregl.Marker | null>(null);
  const venueId = parentingVenue?.id;
  const venueName = parentingVenue?.name;
  const [venueLng, venueLat] = parentingVenue?.position ?? [];
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !venueId || !venueName || venueLng === undefined || venueLat === undefined) return;
    const marker = new maplibregl.Marker({ color: '#a13a59', anchor: 'bottom' }).setLngLat([venueLng, venueLat]).addTo(map);
    const element = marker.getElement();
    element.dataset.parentingVenue = venueId;
    element.setAttribute('aria-label', venueName);
    element.style.pointerEvents = 'none';
    venueMarker.current = marker;
    return () => {
      marker.remove();
      venueMarker.current = null;
    };
  }, [ready, venueId, venueName, venueLng, venueLat]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = venueMarker.current;
    if (!ready || !map || !marker) return;
    const { left = 0, right = 0, top = 0, bottom = 0 } = map.getPadding();
    map.easeTo({
      center: marker.getLngLat(),
      zoom: Math.max(map.getZoom(), 16.3),
      offset: [(right - left - rightPadding) / 2, (30 - top + bottom - bottomPadding) / 2],
      duration: reduceMotion() ? 0 : 450,
    });
  }, [ready, venueId, venueLng, venueLat, bottomPadding, rightPadding]);

  useEffect(() => {
    buildingsRef.current?.setPaused(mapHidden);
    if (!mapHidden) relayoutRef.current();
  }, [mapHidden]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || mapHidden || !scenicViewpoint) return;
    const asset = assetById(release, scenicViewpoint.assetId);
    if (!asset) return;
    const element = document.createElement('div');
    element.className = 'scenic-viewpoint-pin';
    element.dataset.scenicViewpoint = scenicViewpoint.spotId;
    element.addEventListener('click', (event) => event.stopPropagation());
    const img = document.createElement('img');
    img.src = asset.url2x;
    img.alt = scenicViewpoint.name;
    img.draggable = false;
    element.append(img);
    const marker = new maplibregl.Marker({ element, anchor: 'bottom' })
      .setLngLat(scenicViewpoint.position).addTo(map);
    return () => { marker.remove(); };
  }, [ready, mapHidden, release, scenicViewpoint]);

  useImperativeHandle(ref, () => {
    const pad = () => ({ top: live.current.categoryFiltered ? 68 : 30, left: 0, right: live.current.rightPadding, bottom: live.current.bottomPadding });
    const h: MapHandle = {
      focusSpot(id, opts) {
        const map = mapRef.current; const s = spotsById.current.get(id); if (!map || !s) return;
        const viewpoint = live.current.scenicViewpoint;
        const scenicPosition = viewpoint?.spotId === id ? viewpoint.position : undefined;
        const zoom = scenicPosition ? 17.7 : Math.max(map.getZoom(), s.minZoom + 0.3, 16.3);
        const position = scenicPosition ?? focusPositionRef.current(s);
        const padding = pad();
        if (opts?.animate === false || reduceMotion()) {
          map.jumpTo({ center: position, zoom, padding });
          return;
        }
        map.easeTo({ center: position, zoom, padding, duration: 650 });
        // If another camera move interrupts the focus, keep the terrain-projected spot above the sheet.
        map.once('moveend', () => {
          const pt = map.project(position);
          const H = map.getCanvas().clientHeight - live.current.bottomPadding;
          if (live.current.selectedId === id && (pt.y < 60 || pt.y > H - 10)) map.jumpTo({ center: position, zoom: Math.max(map.getZoom(), zoom), padding });
        });
      },
      fitSpots(ids) {
        const map = mapRef.current; if (!map) return;
        const spots = ids.map((id) => spotsById.current.get(id)).filter((spot) => spot !== undefined);
        if (!spots.length) return;
        const b = spots.reduce((bounds, spot) => bounds.extend(focusPositionRef.current(spot)), new maplibregl.LngLatBounds());
        const { rightPadding, bottomPadding, season } = live.current;
        // Let the explicit overview include faraway results. Keep the lower floor
        // afterward so clearing a filter cannot force a zoom change.
        map.setMinZoom(Math.min(map.getMinZoom(), FILTERED_MIN_ZOOM));
        is2D.current = true;
        syncTerrainRef.current();
        const fit = { pitch: 0, absolutePadding: true, linear: true, maxZoom: 17 } as const;
        const padding = fitSpritePadding(
          spots.map((spot) => ({
            id: spot.id, assetId: layoutId(overlayAsset(release, spot, season)), category: spot.category,
          })),
          { top: TOP_CONTROLS_HEIGHT, right: rightPadding, bottom: BOTTOM_CONTROLS_HEIGHT + bottomPadding },
          (padding) => map.cameraForBounds(b, { ...fit, padding })?.zoom,
        );
        fitView.current = true;
        map.fitBounds(b, { ...fit, padding, duration: reduceMotion() ? 0 : 700 }, { spotFit: true });
      },
      resetNorth() {
        const map = mapRef.current; if (!map) return;
        map.easeTo({ bearing: 0, duration: reduceMotion() ? 0 : 450 });
      },
      zoomBy(d) { const map = mapRef.current; if (map) map.easeTo({ zoom: map.getZoom() + d, duration: reduceMotion() ? 0 : 250 }); },
      toggle2D() {
        const map = mapRef.current; if (!map) return is2D.current;
        is2D.current = !is2D.current;
        syncTerrainRef.current();
        map.easeTo({ pitch: is2D.current ? 0 : Math.min(release.region.camera.pitch, 32), duration: reduceMotion() ? 0 : 500 });
        return is2D.current;
      },
      locate() {
        return new Promise<LocateResult>((resolve) => {
          const clearLocation = () => {
            meRef.current = null;
            onUserLocation?.(null);
            relayoutRef.current();
          };
          if (!('geolocation' in navigator)) {
            clearLocation();
            return resolve('unavailable');
          }
          navigator.geolocation.getCurrentPosition((pos) => {
            const p: [number, number] = [pos.coords.longitude, pos.coords.latitude];
            if (!inBounds(p, release.region.sourceBounds)) {
              clearLocation();
              return resolve('outside');
            }
            meRef.current = p; // memory only: never stored, sent or shared
            onUserLocation?.(p);
            mapRef.current?.easeTo({ center: p, zoom: Math.max(16.4, mapRef.current.getZoom()), duration: reduceMotion() ? 0 : 600 });
            relayoutRef.current();
            resolve(pos.coords.accuracy > 100 ? 'inaccurate' : 'ok');
          }, (err) => {
            clearLocation();
            resolve(err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable');
          },
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 30000 });
        });
      },
      getState() {
        const map = mapRef.current; if (!map) return null;
        const c = map.getCenter();
        const canvas = map.getCanvas().getBoundingClientRect();
        const stage = el.current?.parentElement;
        const pins = new Map([...stage?.querySelectorAll<HTMLElement>('[data-map-spot]') ?? []].map((pin) => {
          const { x, y } = pin.getBoundingClientRect();
          return [pin.dataset.mapSpot!, { x: x - canvas.x, y: y - canvas.y }];
        }));
        const renderedSpots = [...stage?.querySelectorAll<HTMLImageElement>('[data-map-spot] img') ?? []].flatMap((img) => {
          const rect = img.getBoundingClientRect();
          const anchor = img.closest<HTMLElement>('[data-map-spot]')!;
          return !anchor.inert && img.complete && img.naturalWidth && rect.right > canvas.left && rect.left < canvas.right &&
            rect.bottom > canvas.top && rect.top < canvas.bottom ? [anchor.dataset.mapSpot!] : [];
        });
        return { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), loaded: map.loaded(), renderedSpots,
          projected: release.spots.map((s) => ({ id: s.id, ...(pins.get(s.id) ?? map.project(focusPositionRef.current(s))) })) };
      },
    };
    return h;
  }, [release, onUserLocation]);

  const selectPin = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) {
      onSelect(id, { direct: true });
      return;
    }
    const canvas = mapRef.current?.getCanvas().getBoundingClientRect();
    if (canvas) pickSpotRef.current(event.clientX - canvas.left, event.clientY - canvas.top, id);
  };
  return (
    <>
      <div ref={el} className="map" role="region" aria-label="緑園都市の地図" />
      <div className="close-spots">
        {pins.map(({ id, x, y, building, centered, w, h, keyboard }) => {
          const spot = spotsById.current.get(id)!;
          const asset = overlayAsset(release, spot, season);
          const selected = id === selectedId && !scenicViewpoint;
          const target = Math.max(SEPARATE_SPOT_TOUCH_PX, Math.min(w, h));
          const anchorY = centered ? 0.5 : spriteAnchorY(id, layoutId(asset));
          const offsetY = selected && !centered ? selectedSpriteOffset(id, h) : 0;
          const hasBubble = hasSpotBubble(spot.category);
          const artClass = `${hasBubble ? ' has-bubble' : ''}${selected && !centered ? ` sel-sprite${id === KODOMO_SPOT_ID ? ' is-centered' : ''}` : ''}`;
          const label = mapSpotName(id, spot.name);
          return (
            <div key={id} className={`close-spot-anchor${selected && centered ? ' is-selected' : ''}`}
              data-map-spot={id} {...layoutPosition(id, x, y)} style={{ translate: `${x}px ${y}px` }}>
              {asset && <div className={`shop-artwork${artClass}`} aria-hidden="true"
                style={{ width: w, height: h, translate: `${-w / 2}px ${-h * anchorY + offsetY}px` }}>
                {hasBubble && <svg className="shop-bubble-bg" viewBox="0 0 100 106" preserveAspectRatio="none">
                  <path d="M50 6 C75 5.5, 93.5 22, 94 46 C94.5 69, 78 85, 55.5 87.5 L50 99 L44.5 87.5 C22 85.5, 6 69.5, 6 46.5 C6 22.5, 25 6.5, 50 6 Z"
                    fill="rgba(255,254,250,0.58)" stroke="rgba(68,63,58,0.42)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="38 4.5 28 3.5 48 4 34 3.5" />
                </svg>}
                <img src={asset.url2x} alt="" decoding="async" loading="lazy" draggable={false}
                  style={hasBubble ? { transform: bubbleImage(layoutId(asset)).transform } : undefined} />
                {selected && !centered && <>
                  <span className="sel-spark s1" /><span className="sel-spark s2" /><span className="sel-spark s3" />
                </>}
              </div>}
              {centered ? <button type="button" data-close-spot={id} data-building={building} aria-label={label}
                className="close-spot" tabIndex={keyboard && !selected ? 0 : -1}
                style={{ width: target, height: target, translate: '-50% -50%' }} onClick={(event) => selectPin(id, event)} />
                : keyboard && !selected && <button type="button" className="map-keyboard-spot" data-keyboard-spot={id}
                  aria-label={label} onClick={() => onSelect(id, { direct: true })}
                  style={{ width: w, height: h, translate: `${-w / 2}px ${-h * anchorY}px` }} />}
            </div>
          );
        })}
      </div>
      {facility && <div className="facility-tag" {...layoutPosition('facility-tag', facility.x, facility.y)}
        style={{ translate: `${facility.x}px ${facility.y}px` }}>
        <div role="status"><strong>{facility.title}</strong><small>{facility.subtitle}</small></div>
        <button type="button" aria-label="施設名を閉じる" onClick={() => {
          facilityRef.current = null;
          setFacility(null);
        }}>×</button>
      </div>}
      {me && <div className="me-dot" {...layoutPosition('user-location', me.x - 11, me.y - 11)} style={{ translate: `${Math.round(me.x - 11)}px ${Math.round(me.y - 11)}px` }} role="img" aria-label="現在地" />}
    </>
  );
});
