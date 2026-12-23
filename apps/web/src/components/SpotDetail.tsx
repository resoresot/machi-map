import { useRef, useSyncExternalStore } from 'react';
import { AMENITY_LABEL, CATEGORY_LABEL, type PublicSpot, type Release } from '@machi/domain';
import { spotArtwork } from '../lib/assets';
import { HIGASHITAYA_VIEWPOINT, SCENIC_FEATURE_ID } from '../lib/scenic-viewpoint';
import { THEME } from '../lib/catalog';
import { formatJaDate } from '../lib/civil-date';
import { favorites } from '../lib/favorites';
import { distanceM, formatDistance } from '../lib/geo';
import { directionsUrl, safeHttpUrl, telHref } from '../lib/routing';
import type { SeasonMode } from '../lib/season';
import { floors, spotFloor } from '../lib/spot-floors';
import { FAMILIAR_NAME, mapSpotName } from '../map/bubbles';
import { AmenityIcon, IClock, IEdit, IExternal, IHeart, IPhone, IPin, IShare } from './icons';

const VALUE_LABEL = { yes: 'あり', no: 'なし', conditional: '条件あり' } as const;
const CHILD_AMENITY_KEYS = new Set(['diaper_change', 'nursing_room', 'stroller', 'playground', 'highchair', 'kids_menu']);

function AmenityChip({ amenity, labelOverride }: { amenity: PublicSpot['amenities'][number]; labelOverride?: string }) {
  const { key, value, note } = amenity;
  const label = labelOverride ?? (value === 'yes' ? AMENITY_LABEL[key] : `${AMENITY_LABEL[key]}：${VALUE_LABEL[value]}`);
  return (
    <li className={`q-am v-${value}`} title={note ?? label}>
      <AmenityIcon k={key} size={15} />
      <span>{label}</span>
    </li>
  );
}

export function useFavorite(id: string | null) {
  return useSyncExternalStore(favorites.subscribe, () => (id ? favorites.has(id) : false));
}

export function SpotDetail({ spot, release, season = 'normal', onShare, onToast, onNavigate, isPeek, onExpand, nearbyTitle, placeListCount, placeListKind, onPlaceListBack, returnFeature, onReturnToFeature }: {
  spot: PublicSpot; release: Release; season?: SeasonMode; onShare: (s: PublicSpot) => void; onToast: (m: string) => void; onNavigate: (to: string) => void;
  isPeek?: boolean; onExpand?: () => void;
  nearbyTitle?: string; placeListCount?: number; placeListKind?: 'nearby' | 'course'; onPlaceListBack?: () => void;
  returnFeature?: { id: string; title: string } | null; onReturnToFeature?: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fav = useFavorite(spot.id);
  const theme = THEME[spot.category];
  const asset = spotArtwork(release, spot, season, returnFeature?.id === SCENIC_FEATURE_ID);
  const artRatio = asset && asset.width > 0 && asset.height > 0 ? `${asset.width} / ${asset.height}` : undefined;
  const fromStation = distanceM(release.region.center, spot.position);
  const shown = spot.amenities.filter((a) => a.value !== 'no' || a.key === 'toilet' || a.key === 'parking');
  const childAmenities = shown.filter((a) => CHILD_AMENITY_KEYS.has(a.key) && (a.value === 'yes' || a.value === 'conditional'));
  const hasReceptionElevator = spot.id === 'ryokuen-kouryu-center';
  const otherAmenities = shown.filter((a) => !CHILD_AMENITY_KEYS.has(a.key));
  const toiletAmenity = shown.find((a) => a.key === 'toilet' && (a.value === 'yes' || a.value === 'conditional'));
  const diaperAmenity = shown.find((a) => a.key === 'diaper_change' && (a.value === 'yes' || a.value === 'conditional'));
  const toiletDetails = [toiletAmenity?.note, diaperAmenity?.note].filter((n): n is string => !!n);
  const extraNotes = shown.filter((a) => a.note && a.key !== 'toilet' && a.key !== 'diaper_change'
    && !(hasReceptionElevator && a.key === 'step_free'));
  const site = safeHttpUrl(spot.officialUrl);
  const checkedDate = spot.checkedAt?.slice(0, 10);
  const name = mapSpotName(spot.id, spot.name);
  const floor = spotFloor(floors, spot.id);
  const nickname = FAMILIAR_NAME[spot.id];
  const nameSuffix = nickname ? `（${nickname}）` : '';
  const title = nameSuffix && name.endsWith(nameSuffix) ? <>{name.slice(0, -nameSuffix.length)}<br />{nameSuffix}</> : name;
  const tel = telHref(spot.phone);
  const precise = spot.positionPrecision !== 'approx';
  const isScenicViewpoint = returnFeature?.id === SCENIC_FEATURE_ID && spot.id === HIGASHITAYA_VIEWPOINT.spotId;
  const goUrl = isScenicViewpoint
    ? directionsUrl({ entrance: null, position: HIGASHITAYA_VIEWPOINT.position })
    : precise
      ? directionsUrl(spot)
      : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${spot.name} ${spot.address ?? ''}`.trim() })}`;
  const isStation = spot.category === 'station';
  const isPlace = spot.category === 'park' || spot.category === 'walk' || isStation;
  const toggleFav = () => { const on = favorites.toggle(spot.id); onToast(on ? (favorites.persistent() ? 'お気に入りに保存しました' : 'この画面を閉じるまで保存します(端末に保存できませんでした)') : 'お気に入りから外しました'); };

  return (
    <article className={`detail${isPeek ? ' is-peek' : ''}${spot.category === 'park' ? ' is-park' : ''}`} style={{ ['--stripe' as string]: theme.stripe, ['--soft' as string]: theme.soft, ['--cat' as string]: theme.ink }} aria-labelledby="detail-title">
      {placeListCount && onPlaceListBack ? (
        <button type="button" className="detail-place-back text-link" onClick={onPlaceListBack}>
          ← {placeListKind === 'course' ? '一覧に戻る' : `${nearbyTitle}（${placeListCount}件）に戻る`}
        </button>
      ) : returnFeature && onReturnToFeature && (
        <button type="button" className="detail-place-back text-link" onClick={onReturnToFeature}>
          ← 特集「{returnFeature.title}」に戻る
        </button>
      )}
      <div className="detail-stage">
        {asset && (
          <figure className="media-art" style={{ aspectRatio: artRatio }}>
            <img src={asset.detailUrl} alt={`${spot.name}のイラスト`} />
          </figure>
        )}
        <div className="detail-copy">
          <div className="cat-row">
            <span className="cat-pill">{CATEGORY_LABEL[spot.category]}</span>
            {floor > 0 && <span className="note-meta-pill">{floor}F</span>}
            {!isStation && <span className="note-meta-pill">駅から {formatDistance(fromStation)}</span>}
          </div>
          <h2 ref={titleRef} id="detail-title" className="detail-name" tabIndex={-1}>
            {site ? <a href={site} target="_blank" rel="noopener noreferrer">{title}<IExternal size={13} /></a> : title}
          </h2>
          {spot.shortNote && <p className="detail-note">{spot.shortNote}</p>}
          {childAmenities.length > 0 && (
            <ul className="kids-zone" aria-label="子連れの設備">
              {childAmenities.map((a) => <AmenityChip key={a.key} amenity={a} />)}
            </ul>
          )}
        </div>
        <button type="button" className={`fav-btn${fav ? ' is-on' : ''}`} onClick={toggleFav} aria-pressed={fav} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに保存'}>
          <IHeart filled={fav} size={22} />
        </button>
      </div>

      {isPeek && (
        <>
          {spot.hours?.text && (
            <p className="peek-hours">
              <IClock size={15} />
              <span className="sr-only">営業時間</span>
              <span className="peek-hours-text">
                {spot.hours.text.split(/(?<=、)/).map((part, index) => <span key={index}>{part.trimStart()}</span>)}
              </span>
            </p>
          )}
          {spot.hours?.closed && <p className="peek-closed">定休：{spot.hours.closed}</p>}
          {toiletDetails.length > 0 && (
            <p className="peek-toilet">
              <AmenityIcon k="toilet" size={14} />
              <span>{toiletDetails[0]}</span>
            </p>
          )}
          <div className="peek-actions">
            <a className="peek-go" href={goUrl} target="_blank" rel="noopener noreferrer"><IPin size={16} />ルート案内</a>
            <button type="button" className="peek-more" onClick={() => { onExpand?.(); titleRef.current?.focus({ preventScroll: true }); }}>詳しく見る</button>
            <button type="button" className="peek-share" aria-label="共有" onClick={() => onShare(spot)}><IShare size={18} /></button>
          </div>
        </>
      )}

      <div className="detail-extra" hidden={isPeek}>
        {spot.description && <p className="detail-desc">{spot.description}</p>}

        {spot.hours?.text && (
          <dl className="info-rows">
            <div className="info-row"><dt><IClock size={16} /><span className="sr-only">{isPlace ? '開いている時間' : '通常の営業時間'}</span></dt>
              <dd>{spot.hours.text}{spot.hours.closed && <span className="muted">（定休：{spot.hours.closed}）</span>}</dd>
            </div>
          </dl>
        )}

        {otherAmenities.length > 0 && (
          <ul className="quick" aria-label="設備">
            {otherAmenities.map((a) => (
              <AmenityChip key={a.key} amenity={a} labelOverride={hasReceptionElevator && a.key === 'step_free' ? 'エレベーター（受付に連絡）' : undefined} />
            ))}
          </ul>
        )}
        {toiletDetails.length > 0 && (
          <div className="toilet-guide" aria-label="トイレの種類・設備">
            <p className="toilet-guide-head"><AmenityIcon k="toilet" size={14} /><span>トイレ案内</span></p>
            <ul className="toilet-guide-list">
              {toiletDetails.map((text, i) => <li key={i}>{text}</li>)}
            </ul>
          </div>
        )}
        <p className="amenity-report">
          <button type="button" className="text-link" onClick={() => onNavigate(`/report?spot=${spot.id}`)}><IEdit size={13} />知っていたら教える</button>
        </p>
        {extraNotes.length > 0 && (
          <ul className="amenity-notes" aria-label="設備の補足">
            {extraNotes.map((a) => <li key={a.key}>{AMENITY_LABEL[a.key]}：{a.note}</li>)}
          </ul>
        )}

        <p className="info-checked">
          情報確認日 {checkedDate ? <time dateTime={checkedDate}>{formatJaDate(checkedDate)}</time> : '未確認'}
        </p>
      </div>

      {!isPeek && <div className="cta-bar">
        <a className="cta-go" href={goUrl} target="_blank" rel="noopener noreferrer"><IPin size={22} /><span>ルート案内<small>Googleマップで経路</small></span></a>
        {tel && <a className="cta-sub" href={tel}><IPhone size={20} /><span>電話</span></a>}
        <button type="button" className="cta-sub" onClick={() => onShare(spot)}><IShare size={20} /><span>共有</span></button>
      </div>}
    </article>
  );
}
