import { lazy, Suspense, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { CATEGORY_LABEL, normalizeForSearch, type PublicFeature, type PublicSpot, type Release } from '@machi/domain';
import { assetById, seasonalArtwork } from '../lib/assets';
import { withBase } from '../lib/base';
import { formatJaDate } from '../lib/civil-date';
import { AMENITY_FILTERS, GROUPS, matchesAmenities, matchesGroup, type AmenityFilterKey, type GroupId } from '../lib/catalog';
import { favorites } from '../lib/favorites';
import { distanceM, formatWalkingDistance } from '../lib/geo';
import { COURSE_SPOT_LIMIT } from '../lib/router-parse';
import { IBack, IHeart, ILocate, IMinus, ISearch, IShare } from '../components/icons';
import { mapSpotName } from '../map/bubbles';
import type { SeasonMode } from '../lib/season';
const ScenicFeature = lazy(() => import('./ScenicFeature').then((m) => ({ default: m.ScenicFeature })));
const FeatureGuide = lazy(() => import('./FeatureGuide').then((m) => ({ default: m.FeatureGuide })));

type Nav = (to: string) => void;

export function Page({ title, onBack, children, className = '', art }: { title: string; onBack?: () => void; children: ReactNode; className?: string; art?: ReactNode }) {
  return (
    <section className={`page ${className}`} aria-labelledby="page-title">
      <header className="page-head">
        {onBack && <button type="button" className="icon-btn" onClick={onBack} aria-label="戻る"><IBack /></button>}
        <h1 id="page-title" tabIndex={-1}>{title}</h1>
        {art}
      </header>
      <div className="page-body">{children}</div>
    </section>
  );
}

export function SpotRow({ s, release, season, onOpen, extra, note, amenityNote }: { s: PublicSpot; release: Release; season: SeasonMode; onOpen: () => void; extra?: ReactNode; note?: string | null; amenityNote?: string | null }) {
  const a = seasonalArtwork(release, s.mapAssetId, season);
  return (
    <li className="spot-row">
      <button type="button" className="spot-row-main" onClick={onOpen}>
        {a && <span className="spot-row-artwork">
          <img src={a.url} alt="" width={56} height={56} loading="lazy" />
        </span>}
        <span className="spot-row-text">
          <span className="spot-row-cat">{CATEGORY_LABEL[s.category]}</span>
          <span className="spot-row-name">{mapSpotName(s.id, s.name)}</span>
          {(note ?? s.shortNote) && <span className="spot-row-note">{note ?? s.shortNote}</span>}
          {amenityNote && <span className="spot-row-amenity">{amenityNote}</span>}
        </span>
      </button>
      {extra}
    </li>
  );
}

// ---------------- 特集 ----------------
export function FeaturesScreen({ release, season, nav }: { release: Release; season: SeasonMode; nav: Nav }) {
  return (
    <Page title="特集" className="page-features">
      <ul className="feature-cards">
        {release.features.map((f) => {
          const a = assetById(release, f.assetId);
          const coverUrl = f.id === 'scenic-spots' ? withBase('/images/scenic/shiki-train-plaza.webp') : a?.detailUrl;
          return (
            <li key={f.id}>
              <button type="button" className="feature-card" onClick={() => nav(`/f/${f.id}`)}>
                <span className="feature-cover">{coverUrl ? <img src={coverUrl} alt="" loading="lazy" /> : <CoverCollage f={f} release={release} season={season} />}</span>
                <span className="feature-text">
                  <span className="feature-kicker">{f.kicker}</span>
                  <span className="feature-title">{f.title}</span>
                  <span className="feature-summary">{f.summary}</span>
                  <span className="feature-meta">{f.spotIds.length}か所・{formatJaDate(f.checkedAt)} 確認</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

function CoverCollage({ f, release, season }: { f: PublicFeature; release: Release; season: SeasonMode }) {
  return <span className="collage">{f.spotIds.slice(0, 3).map((id) => { const s = release.spots.find((x) => x.id === id); const a = s && seasonalArtwork(release, s.mapAssetId, season); return a ? <img key={id} src={a.url2x} alt="" /> : null; })}</span>;
}

export function FeatureScreen({ id, release, season, nav, onShowOnMap, onShowCourse, onOpenSpot, onShare }: { id: string; release: Release; season: SeasonMode; nav: Nav; onShowOnMap: (f: PublicFeature) => void; onShowCourse?: (spotIds: string[], title: string) => void; onOpenSpot?: (id: string, feature: PublicFeature) => void; onShare: (f: PublicFeature) => void }) {
  const f = release.features.find((x) => x.id === id);
  if (!f) return <Gone nav={nav} what="特集" />;
  const openSpot = (sid: string) => (onOpenSpot ? onOpenSpot(sid, f) : nav(`/s/${sid}`));
  if (f.id === 'scenic-spots') {
    return <Suspense fallback={<p className="page" role="status">特集を読み込んでいます…</p>}><ScenicFeature feature={f} release={release} onBack={() => nav('/features')} onShare={() => onShare(f)} onOpenSpot={openSpot} /></Suspense>;
  }
  if (f.id === 'shiki-no-michi-walk' || f.id === 'park-erabi' || f.id === 'oyatsu') {
    return (
      <Suspense fallback={<p className="page" role="status">特集を読み込んでいます…</p>}>
        <FeatureGuide
          feature={f}
          release={release}
          season={season}
          onBack={() => nav('/features')}
          onShowOnMap={onShowOnMap}
          onShowCourse={(spotIds, title) => onShowCourse ? onShowCourse(spotIds, title) : nav(`/?spots=${spotIds.join(',')}`)}
          onShare={onShare}
          onOpenSpot={openSpot}
        />
      </Suspense>
    );
  }
  const a = assetById(release, f.assetId);
  const spots = f.spotIds.map((sid) => release.spots.find((s) => s.id === sid)).filter(Boolean) as PublicSpot[];
  return (
    <Page title={f.title} onBack={() => nav('/features')} className="page-feature">
      <div className="feature-hero">{a ? <img src={a.detailUrl} alt="" /> : <CoverCollage f={f} release={release} season={season} />}</div>
      <p className="feature-kicker">{f.kicker}</p>
      <p className="lead">{f.summary}</p>
      <div className="btn-row">
        <button type="button" className="btn-primary" onClick={() => onShowOnMap(f)}>マップで見る</button>
        <button type="button" className="btn-ghost" onClick={() => onShare(f)}><IShare size={18} />共有</button>
      </div>
      <ol className="spot-list numbered">
        {spots.map((s) => <SpotRow key={s.id} s={s} release={release} season={season} note={f.spotNotes[s.id] ?? null} onOpen={() => nav(`/s/${s.id}`)} />)}
      </ol>
      <p className="fine">掲載情報は {formatJaDate(f.checkedAt)} 時点で確認したものです。距離や所要時間は掲載していません。</p>
    </Page>
  );
}

// ---------------- お気に入り ----------------
export function FavoritesScreen({ release, season, nav, onShowOnMap, onShareFavorites }: { release: Release; season: SeasonMode; nav: Nav; onShowOnMap?: (ids: string[]) => void; onShareFavorites: (path: string, count: number) => void }) {
  const ids = useSyncExternalStore(favorites.subscribe, favorites.ids);
  const byId = new Map(release.spots.map((s) => [s.id, s]));
  const publishedIds = ids.filter((id) => byId.has(id));
  const shareIds = publishedIds.slice(0, COURSE_SPOT_LIMIT);
  const sharePath = `/?spots=${shareIds.join(',')}`;
  const empty = assetById(release, 'ui.empty.favorites.v1');
  return (
    <Page title="お気に入り" className="page-favorites">
      {!favorites.persistent() && <p className="notice">この端末では保存できないため、画面を閉じるまでの一時保存になっています。</p>}
      {publishedIds.length > 0 && (
        <>
          <div className="btn-row">
            <button type="button" className="btn-primary" onClick={() => onShowOnMap ? onShowOnMap(shareIds) : nav(sharePath)}>マップで見る</button>
            <button type="button" className="btn-ghost" onClick={() => onShareFavorites(sharePath, shareIds.length)}><IShare size={18} />お気に入り（{shareIds.length}か所）を共有</button>
          </div>
          {publishedIds.length > 1 && <p className="fine">↑↓で回る順番を並べ替えてから共有できます。</p>}
          {publishedIds.length > COURSE_SPOT_LIMIT && <p className="fine">共有リンクには、一覧の上から公開中の{COURSE_SPOT_LIMIT}か所が入ります。</p>}
        </>
      )}
      {ids.length === 0 ? (
        <div className="empty">
          {empty && <img src={empty.detailUrl} alt="" width={220} height={220} />}
          <p className="empty-title">まだ保存したスポットはありません</p>
          <p>気になるお店や公園の <IHeart size={16} /> を押すと、ここにまとまります。登録は必要ありません。</p>
          <button type="button" className="btn-primary" onClick={() => nav('/')}>マップでさがす</button>
        </div>
      ) : (
        <ul className="spot-list">
          {ids.map((id, idx) => {
            const s = byId.get(id);
            if (!s) return (
              <li key={id} className="spot-row is-gone"><span className="spot-row-main"><span className="spot-row-text"><span className="spot-row-name">現在掲載していないスポット</span><span className="spot-row-note">閉店・掲載終了などで表示できません</span></span></span>
                <button type="button" className="row-action" onClick={() => favorites.toggle(id)} aria-label="お気に入りから外す"><IMinus size={18} /></button></li>
            );
            return (
              <SpotRow key={id} s={s} release={release} season={season} onOpen={() => nav(`/s/${id}`)} extra={
                <span className="fav-row-actions">
                  {ids.length > 1 && (
                    <>
                      <button type="button" className="fav-move" disabled={idx === 0} onClick={() => favorites.move(id, -1)} aria-label={`${s.name}を1つ上へ`}>↑</button>
                      <button type="button" className="fav-move" disabled={idx === ids.length - 1} onClick={() => favorites.move(id, 1)} aria-label={`${s.name}を1つ下へ`}>↓</button>
                    </>
                  )}
                  <button type="button" className="row-action is-on" onClick={() => favorites.toggle(id)} aria-label={`${s.name}をお気に入りから外す`}><IHeart size={20} filled /></button>
                </span>
              } />
            );
          })}
        </ul>
      )}
      <p className="fine">お気に入りはこの端末に保存されます。公開中のお気に入りスポットを最大{COURSE_SPOT_LIMIT}か所共有できます。</p>
    </Page>
  );
}

// ---------------- 検索・一覧 ----------------
export function ListScreen({ release, season, nav, initialQ, origin, isCurrentLocation, initialGroup = 'all', initialAmenities = [], onShowOnMap, onShowSearchOnMap, onLocate, onResetOrigin }: {
  release: Release;
  season: SeasonMode;
  nav: Nav;
  initialQ: string;
  origin: [number, number];
  isCurrentLocation: boolean;
  initialGroup?: GroupId;
  initialAmenities?: AmenityFilterKey[];
  onShowOnMap?: (group: GroupId, amenities: AmenityFilterKey[]) => void;
  onShowSearchOnMap?: (spotIds: string[], title: string) => void;
  onLocate?: () => void;
  onResetOrigin?: () => void;
}) {
  const [q, setQ] = useState(initialQ);
  const [g, setG] = useState<GroupId>(initialGroup);
  const [amenities, setAmenities] = useState<AmenityFilterKey[]>(initialAmenities);
  const toggleAmenity = (key: AmenityFilterKey) => {
    setAmenities((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };
  const results = useMemo(() => {
    const nq = normalizeForSearch(q);
    return release.spots
      .filter((s) => matchesGroup(s, g) && matchesAmenities(s, amenities))
      .map((s) => {
        const hay = [s.name, s.kana ?? '', CATEGORY_LABEL[s.category], s.shortNote ?? '', s.description ?? ''].map(normalizeForSearch);
        const score = !nq ? 1 : hay[0].includes(nq) || hay[1].includes(nq) ? 3 : hay[2].includes(nq) ? 2 : hay[3].includes(nq) || hay[4].includes(nq) ? 1 : 0;
        return { s, score, d: distanceM(origin, s.position) };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.d - b.d);
  }, [q, g, amenities, release, origin]);
  const hasFilter = g !== 'all' || amenities.length > 0;
  return (
    <Page title="さがす" className="page-list">
      <label className="search-field">
        <ISearch size={20} />
        <span className="sr-only">店名・ジャンルで検索</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="店名・ジャンル（例：パン、公園）" enterKeyHint="search" maxLength={40} />
      </label>
      <div className="chips small" role="group" aria-label="カテゴリで絞り込み">
        {GROUPS.map((x) => <button key={x.id} type="button" className={`chip${g === x.id ? ' is-on' : ''}`} aria-pressed={g === x.id} onClick={() => setG(x.id)}>{x.label}</button>)}
      </div>
      <div className="chips small amenity-chips" role="group" aria-label="子連れ設備で絞り込み">
        {AMENITY_FILTERS.map((f) => {
          const on = amenities.includes(f.key);
          const next = on ? amenities : [...amenities, f.key];
          const cnt = release.spots.filter((s) => matchesGroup(s, g) && matchesAmenities(s, next)).length;
          return (
            <button key={f.key} type="button" className={`chip chip-amenity${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggleAmenity(f.key)}>
              <span>{f.label}</span>
              <small className="chip-cnt">{cnt}</small>
            </button>
          );
        })}
      </div>
      <div className="list-bar">
        <p className="count" aria-live="polite">{results.length}件{q && `「${q}」`}・{isCurrentLocation ? '現在地' : '緑園都市駅'}から近い順（直線距離）</p>
        <div className="list-bar-actions">
          {isCurrentLocation && onResetOrigin ? (
            <button type="button" className="btn-locate-sort" onClick={onResetOrigin}>駅からに戻す</button>
          ) : !isCurrentLocation && onLocate && (
            <button type="button" className="btn-locate-sort" onClick={onLocate}><ILocate size={14} />現在地順</button>
          )}
          {onShowOnMap && hasFilter && !q && results.length > 0 && (
            <button type="button" className="btn-map-apply" onClick={() => onShowOnMap(g, amenities)}>マップで見る</button>
          )}
          {onShowSearchOnMap && q.trim() && results.length > 0 && (
            <button type="button" className="btn-map-apply" onClick={() => onShowSearchOnMap(results.map((x) => x.s.id), `「${q.trim()}」の検索結果`)}>マップで見る</button>
          )}
        </div>
      </div>
      {amenities.length > 0 && <p className="fine amenity-filter-note">設備を確認できたスポットだけを表示しています（表示がないお店も未確認の場合があります）。</p>}
      {results.length === 0 ? (
        <div className="empty small">
          <p className="empty-title">見つかりませんでした</p>
          <p>緑園都市駅と南万騎が原駅の周辺を中心に、近隣で情報を確認できたスポットを掲載しています。</p>
          <button type="button" className="btn-ghost" onClick={() => { setQ(''); setG('all'); setAmenities([]); }}>条件をクリア</button>
        </div>
      ) : (
        <ul className="spot-list">
          {results.map(({ s, d }) => {
            const { distance, walking } = formatWalkingDistance(d);
            const matchedNote = amenities.length > 0
              ? amenities
                  .map((k) => {
                    const a = s.amenities.find((x) => x.key === k && (x.value === 'yes' || x.value === 'conditional'));
                    if (!a?.note) return null;
                    return a.value === 'conditional' ? `条件あり：${a.note}` : a.note;
                  })
                  .filter(Boolean)
                  .join(' / ') || null
              : null;
            return <SpotRow key={s.id} s={s} release={release} season={season} onOpen={() => nav(`/s/${s.id}`)} amenityNote={matchedNote}
              extra={<span className="row-dist"><span>{distance}</span>{' '}<span>{walking}</span></span>} />;
          })}
        </ul>
      )}
    </Page>
  );
}

// ---------------- このマップについて ----------------
export function AboutScreen({ release, nav }: { release: Release; nav: Nav }) {
  const counts = release.spots.length;
  return (
    <Page title="このマップについて" onBack={() => nav('/')} className="page-about">
      <div className="about-card about-hero">
        <p className="about-lead">緑園都市のまちを、旅先みたいに歩いてみるための小さな地図です。</p>
        <p>公式サイトなどで確認できたお店・公園 {counts} か所を、手描き風のイラストで並べています。</p>
      </div>

      <section className="about-section" aria-labelledby="about-report">
        <h2 id="about-report">情報の訂正・掲載リクエスト</h2>
        <div className="about-card about-action">
          <p>営業時間や設備の違い、新しく載せてほしいスポットがあればお知らせください。確認のうえ反映します。</p>
          <button type="button" className="btn-ghost about-action-btn" onClick={() => nav('/report')}>訂正・掲載のご連絡</button>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-home">
        <h2 id="about-home">ホーム画面に追加する</h2>
        <div className="about-card">
          <dl className="about-dl compact">
            <div>
              <dt>iPhone（Safari）</dt>
              <dd>共有ボタン →「ホーム画面に追加」</dd>
            </div>
            <div>
              <dt>Android（Chrome）</dt>
              <dd>右上のメニュー →「ホーム画面に追加」</dd>
            </div>
          </dl>
          <p className="fine about-note">アプリのようにすぐ開けます（初回と情報の更新には通信が必要です）。</p>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-guide">
        <h2 id="about-guide">ご利用のまえに</h2>
        <div className="about-card">
          <dl className="about-dl">
            <div>
              <dt>掲載情報・ピンの位置</dt>
              <dd>各店舗や自治体などの公式情報で確認しています（確認日は各詳細へ）。すべてのお店を網羅するものではありません。臨時休業や祝日の営業は公式情報でご確認ください。公園など広いスポットのピンは区域の中心を示しています（入口は地図アプリのルートでご確認ください）。</dd>
            </div>
            <div>
              <dt>子連れ設備・イラスト</dt>
              <dd>設備は確認できたものだけ表示しています（表示がないものは「未確認」です）。建物・木・外観のイラストはイメージです。</dd>
            </div>
            <div>
              <dt>プライバシーと現在地</dt>
              <dd>登録不要で、広告や解析の追跡はしていません。お気に入りと現在地座標は端末内だけで扱い、運営サーバへ送信・保存しません（地図移動時のタイル取得範囲は地図配信元に伝わります）。</dd>
            </div>
          </dl>
          <details className="about-more">
            <summary>通信・共有のくわしい仕様</summary>
            <ul className="about-list">
              <li>お気に入り画面から共有すると、公開中スポットのIDが最大{COURSE_SPOT_LIMIT}件リンクに含まれます（通常の共有には含まれません）。</li>
              <li>地図画像の読み込みには OpenFreeMap を利用するため、表示範囲などの通常通信が配信元に伝わります。「ルート案内」は Google マップを開きます。</li>
            </ul>
          </details>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-maker">
        <h2 id="about-maker">つくった人</h2>
        <div className="about-card maker">
          <div className="about-maker-head">
            <p className="about-maker-name">構造の人</p>
            <a className="about-maker-handle" href="https://x.com/kouzou_no_hito" target="_blank" rel="noopener noreferrer">@kouzou_no_hito</a>
          </div>
          <p className="about-maker-bio">
            コードを書かず、ClaudeCode・Codexでアプリやツールを自作する非エンジニア。<br />
            ・実際に試して壊れた失敗と、直した設計<br />
            ・公式資料・論文から読み解く使い道と注意点<br />
            AIを「質問する道具」から「仕事を任せられる仕組み」へ変える実践を発信。
          </p>
          <a className="btn-ghost about-maker-link" href="https://x.com/kouzou_no_hito" target="_blank" rel="noopener noreferrer">X（@kouzou_no_hito）を見る</a>
        </div>
      </section>

      <footer className="about-credits fine">
        <p>
          地図出典：
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> /{' '}
          <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> /{' '}
          <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> /{' '}
          <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">国土地理院（標高タイル・空中写真を参照）</a>
        </p>
        <p>
          OpenStreetMap 由来の位置情報は ODbL に従い<a href={`/releases/${release.releaseId}/release.json`} target="_blank" rel="noopener noreferrer">公開版データ</a>で提供しています。
        </p>
        <p>公開版 {release.releaseId}（{release.publishedAt.slice(0, 10)}）</p>
      </footer>
    </Page>
  );
}

export function Gone({ nav, what }: { nav: Nav; what: string }) {
  return (
    <Page title={`この${what}は表示できません`} onBack={() => nav('/')} className="page-gone">
      <div className="empty">
        <p>掲載を終了したか、アドレスが正しくない可能性があります。</p>
        <button type="button" className="btn-primary" onClick={() => nav('/')}>マップに戻る</button>
      </div>
    </Page>
  );
}
