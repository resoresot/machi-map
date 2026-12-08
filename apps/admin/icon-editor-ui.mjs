import { Map, Marker, NavigationControl, ScaleControl } from '/maplibre/maplibre-gl.mjs';

const get = (id) => document.getElementById(id);
const search = get('search');
const results = get('results');
const levels = get('levels');
const publish = get('publish');
const reset = get('reset');
const reload = get('reload');
const openPublic = get('open-public');
const placeCenter = get('place-center');

const tabIcons = get('tab-icons');
const tabTrees = get('tab-trees');
const panelIcons = get('panel-icons');
const panelTrees = get('panel-trees');
const controlsIcons = get('controls-icons');
const controlsTrees = get('controls-trees');

const aerialToggle = get('aerial-toggle');
const aerialOpacity = get('aerial-opacity');
const aerialOpacityLabel = get('aerial-opacity-label');

const treeDatasetSelect = get('tree-dataset');
const treeSummary = get('tree-summary');
const treeTitle = get('tree-title');
const treeNote = get('tree-note');
const treeAddModeBtn = get('tree-add-mode');
const treeDeleteBtn = get('tree-delete');

const levelNames = { 0: '地盤高', 2: '2階', 3: '3階' };
const searchName = (value) => (value ?? '').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const samePosition = (a, b) => a?.lon === b?.lon && a?.lat === b?.lat && a?.level === b?.level;

let mode = 'icons'; // 'icons' | 'trees'
let state;
let map;
let mapReady = false;
let marker;
let selected;
let draft;
let pending = false;
let readBackRequired = false;

let treeData = null; // { datasets: [...], yards: [...] }
let activeDatasetKey = 'arterial';
let selectedTreeId = null;
let treeAddMode = false;
let treePending = false;

function status(message, error = false) {
  const output = get('status');
  output.textContent = message;
  output.classList.toggle('is-error', error);
  output.hidden = !message;
}

function setTreeStatus(message, error = false) {
  const output = get('tree-status');
  output.textContent = message;
  output.classList.toggle('is-error', error);
  output.hidden = !message;
}

function activeDataset() {
  return treeData?.datasets?.find((d) => d.key === activeDatasetKey) ?? null;
}

function selectedTree() {
  return activeDataset()?.trees?.find((t) => t.id === selectedTreeId) ?? null;
}

function updateAerialLayer() {
  if (!mapReady || !map.getLayer('editor-aerial')) return;
  const on = aerialToggle.checked;
  aerialOpacity.disabled = !on;
  const opacity = Number(aerialOpacity.value) / 100;
  aerialOpacityLabel.textContent = `${aerialOpacity.value}%`;
  map.setLayoutProperty('editor-aerial', 'visibility', on ? 'visible' : 'none');
  map.setPaintProperty('editor-aerial', 'raster-opacity', opacity);
}

function updateTreeLayers() {
  if (!mapReady) return;
  const ds = activeDataset();
  const visible = mode === 'trees' && !!ds;
  const fc = {
    type: 'FeatureCollection',
    features: (ds?.trees ?? []).map((t) => ({
      type: 'Feature',
      properties: { id: t.id, selected: t.id === selectedTreeId ? 1 : 0 },
      geometry: { type: 'Point', coordinates: [t.lon, t.lat] },
    })),
  };
  map.getSource('editor-trees')?.setData(fc);
  map.setLayoutProperty('editor-trees-circle', 'visibility', visible ? 'visible' : 'none');
  map.setLayoutProperty('editor-yards-fill', 'visibility', mode === 'trees' ? 'visible' : 'none');
  map.setLayoutProperty('editor-yards-line', 'visibility', mode === 'trees' ? 'visible' : 'none');
}

function renderTreeControls() {
  const ds = activeDataset();
  const tree = selectedTree();
  treeSummary.textContent = ds ? `${ds.label}：${ds.trees.length}本` : '街路樹を読み込み中…';
  treeAddModeBtn.classList.toggle('is-on', treeAddMode);
  treeAddModeBtn.textContent = treeAddMode ? '追加モード中（地図をタップ）' : '＋ 新しい木を追加';
  treeAddModeBtn.disabled = treePending || !ds;
  treeDeleteBtn.disabled = treePending || !tree;

  if (treeAddMode) {
    treeTitle.textContent = '新しい街路樹を追加';
    treeNote.textContent = '航空写真の木の位置をタップするか「地図の中央に置く」で追加します。';
  } else if (tree) {
    treeTitle.textContent = `選択中：${tree.id}`;
    treeNote.textContent = `座標 ${tree.lon.toFixed(6)}, ${tree.lat.toFixed(6)} — 移動先の地図をタップすると即保存します。`;
  } else {
    treeTitle.textContent = '街路樹をタップして選択';
    treeNote.textContent = '緑の丸をタップすると選択できます。黄色の枠は保育園の園庭です。';
  }

  if (mode === 'trees') {
    const canPlace = mapReady && !treePending && (treeAddMode || !!tree);
    placeCenter.hidden = !canPlace;
    placeCenter.textContent = treeAddMode ? '地図の中央に追加' : '地図の中央に移動';
    get('map').classList.toggle('is-editing', canPlace);
  }
  updateTreeLayers();
}

function renderControls() {
  if (mode === 'trees') {
    renderTreeControls();
    return;
  }
  const editable = mapReady && selected && !pending && !readBackRequired;
  const changed = draft && !samePosition(draft, selected.placement);
  search.disabled = pending || !state;
  levels.disabled = !editable || !draft;
  placeCenter.hidden = !editable;
  placeCenter.textContent = '地図の中央に置く';
  get('map').classList.toggle('is-editing', Boolean(editable));
  publish.disabled = !editable || !changed;
  publish.textContent = pending ? '処理中…' : '本番に反映';
  reset.hidden = !selected?.placement || readBackRequired;
  reset.disabled = pending;
  reload.hidden = !readBackRequired;
  reload.disabled = pending;
  openPublic.hidden = !selected || readBackRequired;
  if (selected) {
    openPublic.href = `${state.publicOrigin}/s/${encodeURIComponent(selected.id)}`;
    get('spot-name').textContent = selected.name;
    get('position-note').textContent = changed ? '変更を確認して、本番に反映できます。'
      : selected.placement ? '公開済みの配置です。地図をタップして位置を変更できます。'
        : '地図をタップしてアイコンを置いてください。';
  } else {
    get('spot-name').textContent = 'スポットを選んでください';
    get('position-note').textContent = '選んだスポットの近くに地図が移動します。';
  }
  updateTreeLayers();
}

function renderMarker() {
  marker?.remove();
  if (mode !== 'icons' || !selected || !map) return;
  const location = draft ?? { lon: selected.position[0], lat: selected.position[1], level: 0 };
  const container = document.createElement('div');
  const pin = document.createElement('div');
  const content = document.createElement('div');
  const badge = document.createElement('span');
  pin.className = 'editor-marker';
  content.className = 'marker-content';
  badge.className = 'marker-level';
  badge.textContent = !draft ? 'スポット位置' : levelNames[location.level];
  if (selected.icon?.startsWith('/a/')) {
    const img = document.createElement('img');
    img.src = `${state.publicOrigin}${selected.icon}`;
    img.alt = '';
    content.append(img);
  } else {
    content.textContent = '●';
  }
  content.append(badge);
  pin.append(content);
  container.append(pin);
  container.setAttribute('aria-hidden', 'true');
  container.style.pointerEvents = 'none';
  marker = new Marker({ element: container, anchor: 'bottom', offset: [0, -9] })
    .setLngLat([location.lon, location.lat]).addTo(map);
}

function renderResults() {
  if (!state) return;
  const words = searchName(search.value).trim().split(/\s+/);
  const matches = state.spots.filter(({ name, kana }) => words.every((word) => searchName(`${name} ${kana ?? ''}`).includes(word)));
  get('search-summary').textContent = matches.length ? `${matches.length}件` : '一致するスポットはありません。';
  results.replaceChildren(...matches.map((spot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = pending || readBackRequired;
    button.textContent = spot.name;
    button.setAttribute('aria-pressed', String(spot.id === selected?.id));
    button.onclick = () => {
      selectSpot(spot);
      results.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    };
    return button;
  }));
}

function selectSpot(spot) {
  if (selected?.id !== spot.id && draft && !samePosition(draft, selected.placement)
    && !window.confirm('編集中の配置を取り消して、別のスポットを開きますか？')) return;
  if (selected?.id !== spot.id) {
    selected = spot;
    draft = spot.placement;
    levels.querySelector(`[value="${draft?.level ?? spot.level}"]`).checked = true;
    status('');
  }
  const center = draft ? [draft.lon, draft.lat] : spot.position;
  map?.easeTo({ center, zoom: Math.max(18.3, map.getZoom()), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 370 });
  renderResults();
  renderMarker();
  renderControls();
}

function place({ lng, lat }) {
  if (mode === 'trees') {
    void handleTreeMapPlace({ lng, lat });
    return;
  }
  if (!selected || pending || !mapReady || readBackRequired) return;
  const [west, south, east, north] = state.bounds;
  if (lng < west || lng > east || lat < south || lat > north) {
    status('地図の対象範囲内に置いてください。', true);
    return;
  }
  draft = { lon: Number(lng.toFixed(7)), lat: Number(lat.toFixed(7)), level: Number(levels.querySelector(':checked').value) };
  status('');
  renderMarker();
  renderControls();
}

async function fetchJSON(path, options) {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error), { status: response.status });
  return body;
}

async function mutateTree(payload, successMsg) {
  treePending = true;
  setTreeStatus('保存中…');
  renderTreeControls();
  try {
    const res = await fetchJSON('/api/trees', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dataset: activeDatasetKey, ...payload }),
    });
    if (res.dataset) {
      treeData.datasets = treeData.datasets.map((d) => (d.key === res.dataset.key ? res.dataset : d));
    }
    if (res.addedId) selectedTreeId = res.addedId;
    if (payload.action === 'delete') selectedTreeId = null;
    setTreeStatus(successMsg);
  } catch (error) {
    setTreeStatus(error.message || '保存に失敗しました。', true);
  } finally {
    treePending = false;
    renderTreeControls();
  }
}

async function handleTreeMapPlace({ lng, lat }) {
  if (treePending || !mapReady || !activeDataset()) return;
  if (treeAddMode) {
    treeAddMode = false;
    await mutateTree({ action: 'add', lon: lng, lat }, '新しい街路樹を追加して保存しました（反映にはビルド＆デプロイが必要です）。');
  } else if (selectedTreeId) {
    await mutateTree({ action: 'move', id: selectedTreeId, lon: lng, lat }, `「${selectedTreeId}」の位置を保存しました。`);
  }
}

async function loadTrees() {
  try {
    treeData = await fetchJSON('/api/trees');
    treeDatasetSelect.replaceChildren(...treeData.datasets.map((d) => {
      const opt = document.createElement('option');
      opt.value = d.key;
      opt.textContent = `${d.label}（${d.trees.length}本）`;
      return opt;
    }));
    treeDatasetSelect.value = activeDatasetKey;
    if (mapReady) {
      const yardFc = {
        type: 'FeatureCollection',
        features: (treeData.yards ?? []).map((y) => ({
          type: 'Feature',
          properties: { id: y.id },
          geometry: { type: 'Polygon', coordinates: [y.yard] },
        })),
      };
      map.getSource('editor-yards')?.setData(yardFc);
    }
    renderTreeControls();
  } catch {
    setTreeStatus('街路樹データを読み込めませんでした。', true);
  }
}

function setMode(next) {
  mode = next;
  const isTrees = mode === 'trees';
  tabIcons.classList.toggle('is-active', !isTrees);
  tabIcons.setAttribute('aria-selected', String(!isTrees));
  tabTrees.classList.toggle('is-active', isTrees);
  tabTrees.setAttribute('aria-selected', String(isTrees));
  panelIcons.hidden = isTrees;
  panelTrees.hidden = !isTrees;
  controlsIcons.hidden = isTrees;
  controlsTrees.hidden = !isTrees;
  if (isTrees && !aerialToggle.checked) {
    aerialToggle.checked = true;
    updateAerialLayer();
  }
  if (isTrees && !treeData) void loadTrees();
  renderMarker();
  renderControls();
}

function initMap() {
  const [west, south, east, north] = state.bounds;
  const geographicBounds = [[west, south], [east, north]];
  map = new Map({
    container: 'map', style: '/style/ryokuen.json', center: state.center, zoom: 15.75,
    maxBounds: geographicBounds, renderWorldCopies: false, maxZoom: 21, maxPitch: 0, dragRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
  map.on('click', (event) => {
    if (mode === 'trees' && !treeAddMode) {
      const hit = map.queryRenderedFeatures(event.point, { layers: ['editor-trees-circle'] });
      if (hit.length > 0) {
        selectedTreeId = hit[0].properties.id;
        setTreeStatus('');
        renderTreeControls();
        return;
      }
    }
    place(event.lngLat);
  });
  map.on('load', () => {
    map.addSource('editor-aerial-src', {
      type: 'raster',
      tiles: ['https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg'],
      tileSize: 256,
      maxzoom: 18,
      attribution: '国土地理院 全国最新写真',
    });
    map.addLayer({
      id: 'editor-aerial',
      type: 'raster',
      source: 'editor-aerial-src',
      layout: { visibility: 'none' },
      paint: { 'raster-opacity': 0.65 },
    });
    map.addLayer({
      id: 'editor-building-footprints', type: 'fill', source: 'openmaptiles', 'source-layer': 'building',
      minzoom: 16, paint: { 'fill-color': '#d2bcac', 'fill-opacity': 0.45, 'fill-outline-color': '#9a7c6b' },
    });
    map.addSource('editor-yards', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'editor-yards-fill', type: 'fill', source: 'editor-yards',
      layout: { visibility: 'none' },
      paint: { 'fill-color': '#ffcf33', 'fill-opacity': 0.28 },
    });
    map.addLayer({
      id: 'editor-yards-line', type: 'line', source: 'editor-yards',
      layout: { visibility: 'none' },
      paint: { 'line-color': '#d98a00', 'line-width': 2 },
    });
    map.addSource('editor-trees', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'editor-trees-circle', type: 'circle', source: 'editor-trees',
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['case', ['==', ['get', 'selected'], 1], 9, 6],
        'circle-color': ['case', ['==', ['get', 'selected'], 1], '#d93838', '#2c8a47'],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    });
    mapReady = true;
    updateAerialLayer();
    if (treeData) {
      map.getSource('editor-yards')?.setData({
        type: 'FeatureCollection',
        features: (treeData.yards ?? []).map((y) => ({
          type: 'Feature',
          properties: { id: y.id },
          geometry: { type: 'Polygon', coordinates: [y.yard] },
        })),
      });
    }
    if (!readBackRequired) status('');
    renderControls();
  });
  map.on('error', () => {
    if (!mapReady && !readBackRequired) status('地図を表示できません。通信を確認してページを開き直してください。', true);
  });
}

async function loadState() {
  const selectedId = selected?.id;
  pending = true;
  renderControls();
  renderResults();
  try {
    state = await fetchJSON('/api/editor-state');
    state.spots.sort((a, b) => (a.kana || a.name).localeCompare(b.kana || b.name, 'ja'));
    if (!map) initMap();
    selected = null;
    draft = null;
    const spot = state.spots.find(({ id }) => id === selectedId);
    if (spot) selectSpot(spot);
    else { marker?.remove(); status(''); }
    readBackRequired = false;
    if (selectedId) status(spot ? '公開済みの位置を読み直しました。' : 'このスポットは現在公開されていません。');
  } catch {
    readBackRequired = true;
    status('公開データを読み込めませんでした。通信を確認して読み直してください。', true);
  } finally {
    pending = false;
    renderControls();
    renderResults();
  }
}

tabIcons.addEventListener('click', () => setMode('icons'));
tabTrees.addEventListener('click', () => setMode('trees'));
aerialToggle.addEventListener('change', updateAerialLayer);
aerialOpacity.addEventListener('input', updateAerialLayer);

treeDatasetSelect.addEventListener('change', () => {
  activeDatasetKey = treeDatasetSelect.value;
  selectedTreeId = null;
  treeAddMode = false;
  setTreeStatus('');
  renderTreeControls();
});

treeAddModeBtn.addEventListener('click', () => {
  treeAddMode = !treeAddMode;
  if (treeAddMode) selectedTreeId = null;
  setTreeStatus('');
  renderTreeControls();
});

treeDeleteBtn.addEventListener('click', () => {
  if (!selectedTreeId || treePending) return;
  if (window.confirm(`街路樹「${selectedTreeId}」を削除しますか？`)) {
    void mutateTree({ action: 'delete', id: selectedTreeId }, `「${selectedTreeId}」を削除しました。`);
  }
});

for (const btn of document.querySelectorAll('.jump-btn')) {
  btn.addEventListener('click', () => {
    const [lon, lat, zoom] = btn.dataset.jump.split(',').map(Number);
    map?.easeTo({ center: [lon, lat], zoom, duration: 350 });
  });
}

search.addEventListener('input', renderResults);
placeCenter.addEventListener('click', () => place(map.getCenter()));
levels.addEventListener('change', (event) => {
  if (draft) draft = { ...draft, level: Number(event.target.value) };
  renderMarker();
  renderControls();
});
reload.addEventListener('click', loadState);

async function savePlacement(resetToStandard) {
  pending = true;
  status('本番へ反映中…');
  renderControls();
  renderResults();
  try {
    const saved = await fetchJSON('/api/placements', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: selected.id, ...(resetToStandard ? { level: null } : draft), expected: selected.placement }),
    });
    selected.placement = saved.placement;
    draft = saved.placement;
    if (resetToStandard) {
      levels.querySelector(`[value="${selected.level}"]`).checked = true;
      map?.jumpTo({ center: selected.position });
    }
    status(resetToStandard ? `「${selected.name}」を本番の標準配置に戻しました。` : `「${selected.name}」の配置を本番に反映しました。`);
  } catch (error) {
    readBackRequired = error.status !== 400;
    status(error.status
      ? error.message
      : '反映結果を確認できませんでした。公開済みの位置を読み直してください。', true);
  } finally {
    pending = false;
    renderControls();
    renderResults();
    renderMarker();
  }
}

publish.addEventListener('click', () => {
  if (!publish.disabled) void savePlacement(false);
});
reset.addEventListener('click', () => {
  if (!reset.disabled && window.confirm(`本番の「${selected.name}」を標準の配置に戻しますか？`)) void savePlacement(true);
});

void loadState();
