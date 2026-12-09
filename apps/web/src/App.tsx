import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PublicFeature, PublicSpot } from '@machi/domain';
import type { MapHandle } from './map/MapView';
import { BottomSheet, type SheetState } from './components/BottomSheet';
import { SpotDetail } from './components/SpotDetail';
import { ICompass, IGrid, IInfo, ILayers, ILocate, IMinus, IPlus, ISprout, IXmasGarland, IXmasTree } from './components/icons';
import { AboutScreen, FavoritesScreen, FeatureScreen, FeaturesScreen, Gone, ListScreen, SpotRow } from './screens/Screens';
import { loadRelease, type MapRelease } from './lib/release';
import { navigate, useRoute } from './lib/router';
import { COURSE_SPOT_LIMIT } from './lib/router-parse';
import { ALWAYS_VISIBLE, AMENITY_FILTERS, GROUPS, THEME, matchesAmenities, matchesGroup, type AmenityFilterKey, type GroupId } from './lib/catalog';
import { assetById } from './lib/assets';
import { HIGASHITAYA_VIEWPOINT, SCENIC_FEATURE_ID } from './lib/scenic-viewpoint';
import { shareLink } from './lib/share';
import { withBase } from './lib/base';
import type { Venue } from './parenting/programs';
import { registrationState } from './parenting/registrations';
import { japanDate } from './lib/civil-date';
import { loadSeason, saveSeason, seasonalAssetId, type SeasonMode } from './lib/season';

const MapView = lazy(() => import('./map/MapView').then((m) => ({ default: m.MapView })));
const ReportScreen = lazy(() => import('./screens/Report').then((m) => ({ default: m.ReportScreen })));
const ParentingPage = lazy(() => import('./parenting/Parenting').then((m) => ({ default: m.ParentingPage })));
const ParentingMapDetail = lazy(() => import('./parenting/Parenting').then((m) => ({ default: m.ParentingMapDetail })));
const LIST_ONLY_MAP_IDS = new Set(['shiki-no-michi', 'shiki-train-plaza', 'shiki-north-entrance', 'inaridani-tree-lined-street']);

type PlaceList = { ids: string[]; kind: 'nearby' | 'course' };

function useWide() {
  const q = '(min-width: 900px)';
  const [w, setW] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return w;
}

export function App() {
  const [state, setState] = useState<{ release: MapRelease; fromCache: boolean } | 'loading' | 'error'>('loading');
  const load = useCallback(() => {
    setState('loading');
    loadRelease().then((r) => setState({ release: r.release, fromCache: r.fromCache })).catch(() => setState('error'));
  }, []);
  useEffect(load, [load]);
  if (state === 'loading') return <Splash />;
  if (state === 'error') return <FatalError onRetry={load} />;
  return <Shell release={state.release} fromCache={state.fromCache} />;
}

function Splash() {
  return <div className="splash" role="status"><ISprout size={40} /><p>まちを組み立てています…</p></div>;
}
function FatalError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="splash err" role="alert">
      <p className="empty-title">まちの情報を読み込めませんでした</p>
      <p>通信状態を確認して、もう一度お試しください。初めて開くときはインターネット接続が必要です。</p>
      <button type="button" className="btn-primary" onClick={onRetry}>もう一度読み込む</button>
    </div>
  );
}

const VISITED_KEY = 'ryokuen:visited:v1';

function isLowSpecDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 3;
  const lowCpu = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
  return lowMem || lowCpu;
}

function shouldStart2D(): boolean {
  let visited = false;
  try {
    visited = localStorage.getItem(VISITED_KEY) === '1';
    if (!visited) localStorage.setItem(VISITED_KEY, '1');
  } catch { /* ignore storage errors */ }
  // First-time visitors always get the 3D miniature intro (station + Sun Stage);
  // returning visits on low-spec devices start in lightweight 2D.
  return visited && isLowSpecDevice();
}

function Shell({ release, fromCache }: { release: MapRelease; fromCache: boolean }) {
  const route = useRoute();
  const wide = useWide();
  const mapRef = useRef<MapHandle>(null);
  const [group, setGroup] = useState<GroupId>('all');
  const [amenityFilter, setAmenityFilter] = useState<AmenityFilterKey[]>([]);
  const [featureFilter, setFeatureFilter] = useState<PublicFeature | null>(null);
  const [courseFilter, setCourseFilter] = useState<string[] | null>(() => route.name === 'map' ? route.courseIds ?? null : null);
  const [courseTitle, setCourseTitle] = useState<string | null>(null);
  const inAppCourseRef = useRef<{ param: string; ids: string[]; title: string } | null>(null);
  const [returnFeature, setReturnFeature] = useState<{ spotId: string; id: string; title: string } | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [listSortByLocation, setListSortByLocation] = useState(true);
  const [sheetH, setSheetH] = useState(0);
  const [sheetState, setSheetState] = useState<SheetState>('peek');
  const [mapFailed, setMapFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [outside, setOutside] = useState(false);
  const [is2D, setIs2D] = useState(shouldStart2D);
  const [bearing, setBearing] = useState(0);
  const [season, setSeason] = useState<SeasonMode>(() => loadSeason());
  const [toast, setToast] = useState<string | null>(null);
  const [parentingVenue, setParentingVenue] = useState<Venue | null>(null);
  const unseenParenting = useSyncExternalStore(
    registrationState.subscribe,
    () => registrationState.unseenCount(japanDate()),
  );
  const parentingMap = route.name === 'parenting-map';
  const [placeList, setPlaceList] = useState<PlaceList | null>(null);
  const [placeListOrigin, setPlaceListOrigin] = useState<{ spotId: string; list: PlaceList } | null>(null);
  const [pendingFit, setPendingFit] = useState<string[] | null>(null);
  const toastTimer = useRef(0);
  const showToast = useCallback((m: string) => { setToast(m); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), 2800); }, []);
  const spotsById = useMemo(() => new Map(release.spots.map((s) => [s.id, s])), [release]);

  const selectedId = route.name === 'map' ? route.spotId : null;
  const selected = selectedId ? spotsById.get(selectedId) ?? null : null;
  const scenicViewpoint = selected?.id === HIGASHITAYA_VIEWPOINT.spotId
    && returnFeature?.spotId === selectedId && returnFeature.id === SCENIC_FEATURE_ID
    && assetById(release, HIGASHITAYA_VIEWPOINT.assetId) ? HIGASHITAYA_VIEWPOINT : null;
  const goneSpot = route.name === 'map' && !!route.spotId && !selected;
  const returnList = placeListOrigin?.spotId === selectedId ? placeListOrigin.list : null;
  const placeListTitleRef = useRef<HTMLParagraphElement>(null);
  const mapOverview = route.name === 'map' && !route.spotId;
  const featureId = route.name === 'map' ? route.featureId : null;
  const courseParam = route.name === 'map' ? route.courseIds?.join(',') : undefined;
  const courseSpots = useMemo(() => courseFilter?.filter((id) => spotsById.has(id)) ?? null, [courseFilter, spotsById]);
  const mapPath = courseFilter ? `/?spots=${courseFilter.slice(0, COURSE_SPOT_LIMIT).join(',')}` : featureFilter ? `/?feature=${featureFilter.id}` : '/';
  const categoryFiltered = courseFilter !== null || featureFilter !== null || group !== 'all' || amenityFilter.length > 0;

  useEffect(() => {
    if (!mapOverview) return;
    if (courseParam) {
      const inApp = inAppCourseRef.current;
      const ids = inApp && inApp.param === courseParam ? inApp.ids : courseParam.split(',');
      if (!inApp || inApp.param !== courseParam) {
        inAppCourseRef.current = null;
        setCourseTitle(null);
      }
      setCourseFilter(ids);
      setFeatureFilter(null);
      setGroup('all');
      setAmenityFilter([]);
      setPendingFit(ids.filter((id) => spotsById.has(id)));
    } else {
      inAppCourseRef.current = null;
      setCourseTitle(null);
      setCourseFilter(null);
    }
  }, [mapOverview, courseParam, spotsById]);

  useEffect(() => {
    if (!returnList) setPlaceListOrigin(null);
    if (route.name !== 'map') {
      setPlaceList(null);
      if (route.name === 'parenting-map') {
        setFeatureFilter(null);
        setGroup('all');
        setAmenityFilter([]);
        setPendingFit(null);
      }
      setCourseFilter(null);
    }
  }, [returnList, route.name]);

  useEffect(() => {
    if (placeList?.kind === 'course') placeListTitleRef.current?.focus({ preventScroll: true });
  }, [placeList]);

  useEffect(() => {
    if (!mapReady || mapFailed || !pendingFit?.length || route.name !== 'map' || selectedId) return;
    // Wait for the map and the padding of the closed panel to settle before fitting.
    const frame = requestAnimationFrame(() => {
      mapRef.current?.fitSpots(pendingFit);
      setIs2D(true);
      setPendingFit(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [mapReady, mapFailed, pendingFit, route.name, selectedId, sheetH]);

  useEffect(() => {
    if (!mapOverview) return;
    if (featureId) {
      const f = release.features.find((x) => x.id === featureId);
      if (f) {
        setFeatureFilter(f);
        setGroup('all');
        setAmenityFilter([]);
        setPendingFit(f.spotIds.filter((id) => spotsById.has(id)));
      }
    } else {
      setFeatureFilter(null);
    }
  }, [mapOverview, featureId, release, spotsById]);

  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of release.spots) {
      if (courseSpots) { if (courseSpots.includes(s.id) || ALWAYS_VISIBLE.includes(s.category)) ids.add(s.id); }
      else if (featureFilter) { if (featureFilter.spotIds.includes(s.id) || ALWAYS_VISIBLE.includes(s.category)) ids.add(s.id); }
      else if ((matchesGroup(s, group) && matchesAmenities(s, amenityFilter)) || ALWAYS_VISIBLE.includes(s.category)) ids.add(s.id);
    }
    if (selected) ids.add(selected.id);
    return ids;
  }, [release, group, amenityFilter, featureFilter, courseSpots, selected]);
  const explicitMapIds = useMemo(() => {
    const ids = new Set<string>();
    if (featureFilter) for (const id of featureFilter.spotIds) ids.add(id);
    if (courseSpots) for (const id of courseSpots) ids.add(id);
    if (selectedId) ids.add(selectedId);
    return ids;
  }, [featureFilter, courseSpots, selectedId]);
  const visibleMapIds = useMemo(() =>
    new Set([...visibleIds].filter((id) =>
      !id.endsWith('-hoikuen')
      && (!LIST_ONLY_MAP_IDS.has(id) || explicitMapIds.has(id))
      && id !== parentingVenue?.id,
    )), [visibleIds, explicitMapIds, parentingVenue?.id]);
  const filterCount = useMemo(() => {
    if (courseSpots) return courseSpots.length;
    if (featureFilter) return featureFilter.spotIds.filter((id) => spotsById.has(id)).length;
    if (amenityFilter.length > 0) return release.spots.filter((s) => matchesGroup(s, group) && matchesAmenities(s, amenityFilter)).length;
    return [...visibleIds].filter((id) => !ALWAYS_VISIBLE.includes(spotsById.get(id)!.category)).length;
  }, [courseSpots, featureFilter, amenityFilter, release, group, visibleIds, spotsById]);

  const lastFocused = useRef<string | null>(null);
  useEffect(() => {
    const focusKey = scenicViewpoint?.assetId ?? selectedId;
    if (!mapReady || !selectedId || !selected || lastFocused.current === focusKey) return;
    if (!wide && sheetH === 0) return; // wait until the sheet has a height so the spot lands in the visible part
    lastFocused.current = focusKey;
    mapRef.current?.focusSpot(selectedId);
  }, [selectedId, selected, scenicViewpoint, mapReady, sheetH, wide]);
  useEffect(() => { if (!selectedId) lastFocused.current = null; }, [selectedId]);
  useEffect(() => {
    if (returnFeature && returnFeature.spotId !== selectedId) setReturnFeature(null);
  }, [selectedId, returnFeature]);

  useEffect(() => {
    const titles: Record<string, string> = { features: '特集', parenting: '子育て', 'parenting-map': '子育ての会場', favorites: 'お気に入り', list: 'さがす', about: 'このマップについて', report: '訂正・掲載のご連絡' };
    const t = selected ? selected.name : route.name === 'feature' ? release.features.find((f) => f.id === route.id)?.title : titles[route.name];
    document.title = t ? `${t}｜緑園都市のまちマップ` : '緑園都市のまちマップ';
  }, [route, selected, release]);

  const onSelect = useCallback((id: string | null, opts?: { direct?: boolean }) => {
    if (scenicViewpoint && id === scenicViewpoint.spotId) {
      setReturnFeature(null);
      return;
    }
    if (id !== selectedId) { setPlaceListOrigin(null); setReturnFeature(null); }
    if (id) {
      const s = spotsById.get(id);
      if (!s) return;
      const near = release.spots.filter((x) => x.id !== id && visibleMapIds.has(x.id) && Math.abs(x.position[0] - s.position[0]) < 0.00003 && Math.abs(x.position[1] - s.position[1]) < 0.00003);
      if (!opts?.direct && near.length && selectedId !== id) { setPlaceList({ ids: [id, ...near.map((x) => x.id)], kind: 'nearby' }); return; }
      setPlaceList(null);
      navigate(`/s/${id}`, { replace: route.name === 'map' && !!route.spotId });
    } else {
      setPlaceList(null);
      if (route.name === 'map' && route.spotId) {
        if (courseFilter) history.back();
        else navigate(mapPath);
      }
    }
  }, [route, spotsById, release, visibleMapIds, selectedId, courseFilter, mapPath, scenicViewpoint]);

  const selectCategory = (id: GroupId) => {
    setPendingFit(null);
    setCourseFilter(null);
    setFeatureFilter(null);
    setGroup(id);
    setAmenityFilter([]);
    setPlaceList(null);
    setPlaceListOrigin(null);
    if (route.name !== 'map' || route.featureId || courseFilter || (id !== 'all' && route.spotId)) navigate('/');
  };

  const showFilteredOnMap = (nextGroup: GroupId, nextAmenities: AmenityFilterKey[]) => {
    setCourseFilter(null);
    setFeatureFilter(null);
    setGroup(nextGroup);
    setAmenityFilter(nextAmenities);
    setPlaceList(null);
    setPlaceListOrigin(null);
    navigate('/');
    const ids = (nextGroup === 'all' && nextAmenities.length === 0) ? [] : release.spots
      .filter((s) => (nextAmenities.length > 0 || !ALWAYS_VISIBLE.includes(s.category)) && matchesGroup(s, nextGroup) && matchesAmenities(s, nextAmenities))
      .map((s) => s.id);
    setPendingFit(ids.length ? ids : null);
  };

  const openPlaceSpot = (id: string) => {
    if (!placeList) return;
    setPlaceListOrigin({ spotId: id, list: placeList });
    setPlaceList(null);
    navigate(`/s/${id}`, { replace: !!selectedId });
  };

  const returnToPlaceList = () => {
    setPlaceList(returnList);
    setPlaceListOrigin(null);
    if (courseFilter) history.back();
    else navigate(mapPath, { replace: true });
  };

  const share = useCallback(async (title: string, text: string, path: string, failure = '共有できませんでした。アドレスバーのURLをコピーしてください') => {
    const r = await shareLink({ title, text, path });
    if (r === 'copied') showToast('リンクをコピーしました');
    else if (r === 'failed') showToast(failure);
  }, [showToast]);
  const shareSpot = (s: PublicSpot) => share(`${s.name}｜緑園都市のまちマップ`, `${s.name}${s.shortNote ? `（${s.shortNote}）` : ''} #緑園都市のまちマップ`, `/s/${s.id}`);
  const shareFeature = (f: PublicFeature) => share(`${f.title}｜緑園都市のまちマップ`, `特集「${f.title}」 #緑園都市のまちマップ`, `/f/${f.id}`);
  const shareFavorites = (path: string, count: number) => {
    const text = `緑園都市のお気に入りスポット（${count}か所）`;
    return share(text, text, withBase(path), '共有できませんでした。「マップで見る」を開いてURLをコピーしてください');
  };
  const showFeatureOnMap = (f: PublicFeature) => {
    setCourseFilter(null);
    setCourseTitle(null);
    setFeatureFilter(f);
    setGroup('all');
    setAmenityFilter([]);
    setPendingFit(f.spotIds);
    navigate(`/?feature=${f.id}`);
  };
  const showCourseOnMap = (spotIds: string[], title: string) => {
    const unique = [...new Set(spotIds)];
    const param = unique.slice(0, COURSE_SPOT_LIMIT).join(',');
    inAppCourseRef.current = { param, ids: unique, title };
    setCourseTitle(title);
    setCourseFilter(unique);
    setFeatureFilter(null);
    setGroup('all');
    setAmenityFilter([]);
    setPendingFit(unique);
    navigate(`/?spots=${param}`);
  };
  const clearFilters = () => {
    setPendingFit(null);
    setCourseFilter(null);
    setCourseTitle(null);
    setFeatureFilter(null);
    setGroup('all');
    setAmenityFilter([]);
    setPlaceList(null);
    setPlaceListOrigin(null);
    if (route.name === 'map' && (route.featureId || courseFilter)) navigate('/');
  };
  const showFilteredList = () => {
    if (courseSpots) {
      setPlaceList({ ids: courseSpots, kind: 'course' });
      if (selectedId) history.back();
    } else if (featureFilter) {
      setPlaceList({ ids: featureFilter.spotIds.filter((id) => spotsById.has(id)), kind: 'course' });
      if (selectedId) history.back();
    } else navigate('/list');
  };

  const locate = async (stayOnPage = false) => {
    if (!stayOnPage && route.name !== 'map') navigate('/');
    let r = await mapRef.current?.locate();
    if (!r) {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        r = 'unavailable';
      } else {
        r = await new Promise<'ok' | 'inaccurate' | 'denied' | 'timeout'>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setUserLocation([pos.coords.longitude, pos.coords.latitude]);
              resolve(pos.coords.accuracy > 150 ? 'inaccurate' : 'ok');
            },
            (err) => resolve(err.code === err.PERMISSION_DENIED ? 'denied' : 'timeout'),
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
          );
        });
      }
    }
    const msg: Record<string, string> = {
      ok: stayOnPage ? '現在地から近い順に並べ替えました' : '',
      inaccurate: '現在地の精度が低いため、位置はおおよそです',
      denied: '現在地を表示するには位置情報を許可してください', outside: '現在地はこのマップの掲載範囲外です',
      timeout: '現在地を取得できませんでした。もう一度お試しください', unavailable: 'この端末では現在地を使えません',
    };
    if (r && msg[r]) showToast(msg[r]);
  };

  const returnToParenting = () => {
    if (route.name !== 'parenting-map') return;
    if (typeof history.state?.parentingOrigin === 'string') { history.back(); return; }
    const query = new URLSearchParams({ view: route.view, ...(route.date ? { date: route.date } : {}) });
    navigate(route.view === 'today' ? '/parenting' : `/parenting?${query}`, {
      replace: true, state: { parentingFocus: route.programId },
    });
  };
  const tab = route.name === 'feature' ? 'features' : parentingMap ? 'parenting' : route.name;
  const page = (() => {
    switch (route.name) {
      case 'parenting': return <Suspense fallback={<p className="page" role="status">予定を読み込んでいます…</p>}><ParentingPage view={route.view} date={route.date} /></Suspense>;
      case 'features': return <FeaturesScreen release={release} season={season} nav={navigate} />;
      case 'feature': return <FeatureScreen id={route.id} release={release} season={season} nav={navigate} onShowOnMap={showFeatureOnMap} onShowCourse={showCourseOnMap} onOpenSpot={(sid, f) => { setGroup('all'); setAmenityFilter([]); setCourseFilter(null); setCourseTitle(null); setFeatureFilter(null); setReturnFeature({ spotId: sid, id: f.id, title: f.title }); navigate(`/s/${sid}`); }} onShare={shareFeature} />;
      case 'favorites': return <FavoritesScreen release={release} season={season} nav={navigate} onShowOnMap={(ids) => showCourseOnMap(ids, 'お気に入り')} onShareFavorites={shareFavorites} />;
      case 'list': return <ListScreen release={release} season={season} nav={navigate} initialQ={route.q} origin={listSortByLocation && userLocation ? userLocation : release.region.center} isCurrentLocation={listSortByLocation && userLocation !== null} initialGroup={group} initialAmenities={amenityFilter} onShowOnMap={showFilteredOnMap} onShowSearchOnMap={showCourseOnMap} onLocate={() => { setListSortByLocation(true); void locate(true); }} onResetOrigin={() => { setListSortByLocation(false); showToast('緑園都市駅から近い順に戻しました'); }} />;
      case 'about': return <AboutScreen release={release} nav={navigate} />;
      case 'report': return <Suspense fallback={<p className="page" role="status">読み込み中…</p>}><ReportScreen release={release} spotId={route.spotId} nav={navigate} /></Suspense>;
      default: return goneSpot ? <Gone nav={navigate} what="スポット" /> : null;
    }
  })();
  const isMapHidden = Boolean(page) && (!wide || route.name === 'feature');
  const [mapMounted, setMapMounted] = useState(() => !isMapHidden);
  useEffect(() => { if (!isMapHidden) setMapMounted(true); }, [isMapHidden]);
  useEffect(() => { if (page && route.name !== 'parenting') document.getElementById('page-title')?.focus({ preventScroll: true }); }, [route.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectSeason = (next: SeasonMode) => {
    if (next === season) return;
    setSeason(next);
    saveSeason(next);
    showToast(next === 'christmas' ? 'クリスマスモードにしました' : '通常モードに戻しました');
  };

  const headerArt = assetById(release, season === 'christmas' ? 'ui.header.town.christmas.v1' : 'ui.header.town.v1') ?? assetById(release, 'ui.header.town.v1');
  const panelOpen = (!!selected || parentingMap) && !page;
  const rightPad = wide && (panelOpen || page) ? 420 : 0;
  const placeListTitle = placeList?.kind === 'course'
    ? (featureFilter ? `特集「${featureFilter.title}」` : (courseTitle ?? '共有されたスポット'))
    : 'この場所のお店';
  const filterLabel = courseSpots ? (courseTitle ?? '共有されたスポット') : featureFilter ? `特集「${featureFilter.title}」`
    : [group !== 'all' ? GROUPS.find((g) => g.id === group)!.label : null, ...amenityFilter.map((k) => AMENITY_FILTERS.find((f) => f.key === k)!.label)].filter(Boolean).join('・');

  return (
    <div className={`app${wide ? ' is-wide' : ''}${page ? ' is-page' : ''}`} data-season={season}>
      <header className="top">
        {season === 'christmas' && <IXmasGarland className="brand-garland" />}
        <div className="brand">
          {headerArt && <img className="brand-art" src={headerArt.detailUrl} alt="" aria-hidden="true" />}
          <a href="/" className="brand-link" onClick={(e) => { e.preventDefault(); clearFilters(); navigate('/'); }}>
            <span className="brand-kicker">{season === 'christmas' ? '＼ クリスマスさんぽ ／' : '＼ 子連れで楽しむ ／'}</span>
            <span className="brand-title">{season === 'christmas' && <IXmasTree size={19} className="brand-xmas-ic" />}緑園都市<small>の</small>まちマップ{season === 'christmas' ? <IXmasTree size={19} className="brand-xmas-ic" /> : <ISprout size={22} />}</span>
          </a>
        </div>
        {!page && <nav className="chips" aria-label="カテゴリ">
          {GROUPS.map((g) => {
            const a = g.icon ? (
              assetById(release, seasonalAssetId(g.icon, season)) ?? assetById(release, g.icon)
              // Previously published snapshots still carry the building-era category icons.
              ?? assetById(release, seasonalAssetId(g.icon.replace(/\.v4$/, '.v3'), season))
              ?? assetById(release, g.icon.replace(/\.v4$/, '.v3'))
            ) : null;
            const on = !courseFilter && !featureFilter && group === g.id;
            return (
              <button key={g.id} type="button" className={`chip${on ? ' is-on' : ''}`} aria-pressed={on}
                onClick={() => selectCategory(g.id)}>
                {a ? <img src={a.iconUrl ?? a.url} alt="" width={28} height={28} /> : <IGrid size={18} />}<span>{g.label}</span>
              </button>
            );
          })}
        </nav>}
      </header>

      <main className="stage" inert={isMapHidden} style={{ '--map-panel-height': `${wide ? 0 : sheetH}px`, '--map-panel-width': `${rightPad}px` } as React.CSSProperties}>
        {!mapFailed ? (
          mapMounted && (
            <Suspense fallback={null}>
              <MapView ref={mapRef} release={release} visibleIds={visibleMapIds} selectedId={selectedId}
                scenicViewpoint={scenicViewpoint} parentingVenue={parentingMap ? parentingVenue : null}
                bottomPadding={wide ? 0 : sheetH} rightPadding={rightPad} categoryFiltered={categoryFiltered} season={season} initial2D={is2D} hidden={isMapHidden}
                onSelect={onSelect} onSelectMany={(ids) => {
                  const all = new Set<string>(ids);
                  for (const id of ids) {
                    const s = spotsById.get(id); if (!s) continue;
                    for (const x of release.spots) if (visibleMapIds.has(x.id) && Math.abs(x.position[0] - s.position[0]) < 0.00003 && Math.abs(x.position[1] - s.position[1]) < 0.00003) all.add(x.id);
                  }
                  setPlaceList({ ids: [...all], kind: 'nearby' });
                }}
                onMapError={() => setMapFailed(true)} onReady={() => setMapReady(true)} onOutside={setOutside} onUserLocation={setUserLocation} onBearingChange={setBearing} />
            </Suspense>
          )
        ) : (
          <MapFallback release={release} />
        )}
        {categoryFiltered && !page && (
          <div className="filter-banner">
            <span role="status">{filterLabel}<span className="filter-count">・{filterCount}か所</span></span>
          </div>
        )}
        {categoryFiltered && !page && !panelOpen && !placeList && (
          <button type="button" className="filter-list-btn" onClick={showFilteredList} aria-label="絞り込み結果を一覧で見る">{filterCount}か所を一覧で見る</button>
        )}
        {fromCache && <div className="stale-banner" role="status">通信できないため、前回読み込んだ情報（{release.publishedAt.slice(0, 10)}公開）を表示しています</div>}
        {outside && !mapFailed && !page && (
          <div className="outside-banner" role="status">ここは掲載範囲の外です。お店がないわけではありません。</div>
        )}
        {!mapFailed && (wide || !panelOpen) && (
          <div className="map-ctrls" style={{ bottom: (wide ? 0 : sheetH) + 22, right: rightPad + 10 }}>
            {Math.abs(bearing) > 1 && (
              <button type="button" className="ctrl ctrl-compass" onClick={() => mapRef.current?.resetNorth()} aria-label="北を上に戻す">
                <ICompass size={22} bearing={bearing} />
              </button>
            )}
            <button type="button" className="ctrl" onClick={() => mapRef.current?.zoomBy(0.8)} aria-label="拡大"><IPlus /></button>
            <button type="button" className="ctrl" onClick={() => mapRef.current?.zoomBy(-0.8)} aria-label="縮小"><IMinus /></button>
          </div>
        )}
        {(wide || !panelOpen) && (
          <div className="map-top-ctrls" style={{ right: rightPad + 8 }}>
            <div className="map-top-row">
              {!page && !mapFailed && <button type="button" className="ctrl-sm" onClick={() => locate(false)} aria-label="現在地を表示"><ILocate size={17} /><small>現在地</small></button>}
              {!mapFailed && <button type="button" className={`ctrl-sm${is2D ? ' is-on' : ''}`} onClick={() => setIs2D(!!mapRef.current?.toggle2D())} aria-pressed={is2D} aria-label={is2D ? '立体表示に戻す' : '真上から見る'}><ILayers size={15} /><small>{is2D ? '3D' : '2D'}</small></button>}
              <button type="button" className="ctrl-sm" onClick={() => navigate('/about')} aria-label="このマップについて"><IInfo size={17} /></button>
            </div>
            <div className="season-switch" role="group" aria-label="季節表示の切替">
              <button type="button" className={`season-opt${season === 'normal' ? ' is-active' : ''}`} onClick={() => selectSeason('normal')} aria-pressed={season === 'normal'} aria-label="通常モードに戻す">通常</button>
              <button type="button" className={`season-opt is-xmas${season === 'christmas' ? ' is-active' : ''}`} onClick={() => selectSeason('christmas')} aria-pressed={season === 'christmas'} aria-label="クリスマスモードにする"><IXmasTree size={13} /><span>Xmas</span></button>
            </div>
          </div>
        )}
        {placeList && (
          <div className="place-list" role="dialog" aria-label={placeListTitle}>
            <p className="place-list-title" tabIndex={placeList.kind === 'course' ? -1 : undefined} ref={placeListTitleRef}>{placeListTitle}</p>
            {placeList.ids.length > 0 ? (
              <ul className="spot-list">{placeList.ids.map((id) => <SpotRow key={id} s={spotsById.get(id)!} release={release} season={season} onOpen={() => openPlaceSpot(id)} />)}</ul>
            ) : <p>このリンクに公開中のスポットはありません。</p>}
            <button type="button" className="btn-ghost" onClick={() => setPlaceList(null)}>閉じる</button>
          </div>
        )}
      </main>

      <BottomSheet open={panelOpen} wide={wide} onClose={parentingMap ? returnToParenting : () => onSelect(null)} onHeight={setSheetH} label={parentingMap ? '会場の案内' : selected ? `${selected.name}の詳細` : '詳細'} resetKey={parentingMap ? route.programId : selectedId ?? ''}
        state={sheetState} onStateChange={setSheetState}
        style={selected ? ({ ['--stripe' as string]: THEME[selected.category].stripe, ['--soft' as string]: THEME[selected.category].soft } as React.CSSProperties) : undefined}>
        {parentingMap && <Suspense fallback={<p className="page" role="status">会場を読み込んでいます…</p>}>
          <ParentingMapDetail programId={route.programId} date={route.date} onVenue={setParentingVenue} onReturn={returnToParenting} />
        </Suspense>}
        {selected && <SpotDetail spot={selected} release={release} season={season} onShare={shareSpot} onToast={showToast} onNavigate={navigate} isPeek={!wide && sheetState === 'peek'} onExpand={() => setSheetState('full')}
          placeListCount={returnList?.ids.length} placeListKind={returnList?.kind} onPlaceListBack={returnToPlaceList}
          returnFeature={returnFeature?.spotId === selectedId ? returnFeature : null} onReturnToFeature={() => { const rf = returnFeature; setReturnFeature(null); if (rf) navigate(`/f/${rf.id}`); }} />}
      </BottomSheet>

      {page && <div className={`page-layer${wide ? ' is-wide' : ''}`}>{page}</div>}

      <nav className="bottom-nav" aria-label="メイン">
        {([
          ['map', 'map', 'マップ', mapPath],
          ['list', 'search', 'さがす', '/list'],
          ['parenting', 'parenting', '子育て', '/parenting'],
          ['features', 'features', '特集', '/features'],
          ['favorites', 'favorites', 'お気に入り', '/favorites'],
        ] as const).map(([id, icon, label, path]) => (
          <button key={id} type="button" className={tab === id ? 'is-on' : ''} aria-current={tab === id ? 'page' : undefined}
            onClick={() => navigate(path)}>
            <span className="nav-icon-wrap">
              <img className="nav-icon" src={withBase(`/icons/nav/${icon}.webp`)} alt="" aria-hidden="true" width={26} height={26} />
              {id === 'parenting' && unseenParenting > 0 && (
                <span className="nav-badge" aria-label={`受付中のイベント${unseenParenting}件`}>{unseenParenting}</span>
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="toast" role="status" aria-live="polite">{toast && <span>{toast}</span>}</div>
    </div>
  );
}

function MapFallback({ release }: { release: MapRelease }) {
  return (
    <div className="map-fallback" role="alert">
      <p className="empty-title">地図を表示できませんでした</p>
      <p>地図の配信元に接続できません。掲載しているスポットは一覧から見られます。</p>
      <div className="btn-row">
        <button type="button" className="btn-primary" onClick={() => location.reload()}>再読み込み</button>
        <button type="button" className="btn-ghost" onClick={() => navigate('/list')}>一覧で見る（{release.spots.length}か所）</button>
      </div>
    </div>
  );
}
