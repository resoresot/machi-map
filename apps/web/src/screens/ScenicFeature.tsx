import type { PublicFeature, PublicSpot, Release } from '@machi/domain';
import { scenicSpotImage } from '../lib/assets';
import { formatJaDate } from '../lib/civil-date';
import { directionsUrl } from '../lib/routing';
import { HIGASHITAYA_VIEWPOINT } from '../lib/scenic-viewpoint';
import { IBack, IMap, IPin, IShare } from '../components/icons';
import './scenic-feature.css';

type SceneCopy = {
  sub: string;
  body: string;
  where: string;
};

const SCENES: Record<string, SceneCopy> = {
  'shiki-train-plaza': {
    sub: '線路の先に、駅と電車を正面から',
    body: '四季の径を歩いていくと、視界が開ける三角の広場に出ます。フェンスの向こうには、木々の間をまっすぐ抜ける線路。緑園都市駅のホームへ出入りする相鉄線の電車を、正面からゆっくり眺められます。',
    where: '三角広場のフェンス際、南の緑園都市駅の方を向いて',
  },
  'inaridani-tree-lined-street': {
    sub: '谷を下って、向こうの丘へ続く並木道',
    body: '稲荷谷公園の南側、西へ一度下ってから遊水池の交差点の先でもう一度丘へ上っていく坂道です。道の両脇に続く街路樹と、向かい側の斜面に重なる家並みを一直線に見渡せます。',
    where: '公園南の北側歩道から、西の遊水池とその先の丘を望む',
  },
  'shiki-north-entrance': {
    sub: '木立の間を抜ける遊歩道の入口',
    body: '緑園6丁目の交差点から少し中へ入ると、車の音が遠のいて木立に囲まれた遊歩道になります。中央の白い舗装が木々の間を駅の方へまっすぐ伸びていて、歩き出しが気持ちいい場所です。',
    where: '緑園6丁目交差点側から少し入り、南の駅方面を向いて',
  },
  'ryokuen-higashitaya-koen': {
    sub: '高台の坂道から、相鉄線とサン・ステージを望む',
    body: '緑園東田谷公園と相鉄線の間にある坂道からの眺めです。線路の向こうに遊水池があり、その奥にサン・ステージの街並みが見渡せます。',
    where: '緑園東田谷公園と相鉄線の間の坂道',
  },
};

function spotGoUrl(spot: PublicSpot) {
  if (spot.id === HIGASHITAYA_VIEWPOINT.spotId) {
    return directionsUrl({ entrance: null, position: HIGASHITAYA_VIEWPOINT.position });
  }
  return spot.positionPrecision !== 'approx'
    ? directionsUrl(spot)
    : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${spot.name} ${spot.address ?? ''}`.trim() })}`;
}

export function ScenicFeature({ feature, release, onBack, onShare, onOpenSpot }: {
  feature: PublicFeature;
  release: Release;
  onBack: () => void;
  onShare: () => void;
  onOpenSpot: (id: string) => void;
}) {
  const spots = feature.spotIds
    .map((id) => release.spots.find((entry) => entry.id === id))
    .filter((s): s is PublicSpot => !!s);

  return (
    <article className="page scenic-feature" aria-labelledby="page-title">
      <nav className="scenic-feature-nav" aria-label="絶景スポットの記事">
        <button type="button" onClick={onBack}><IBack size={18} />特集一覧</button>
        <button type="button" onClick={onShare}><IShare size={18} />共有</button>
      </nav>

      <header className="scenic-feature-cover">
        <div className="scenic-feature-titles">
          <p>{feature.kicker}</p>
          <h1 id="page-title" tabIndex={-1}>{feature.title}</h1>
        </div>
        <p className="scenic-feature-lead">
          いつもの散歩道でも、少し立ち止まって見上げると気持ちのいい眺めに出会えます。駅から北へ約1kmつづく遊歩道「四季の径」の2か所と、坂と高台の2か所——緑園都市を歩きながら立ち寄りたい、4つの景色です。
        </p>
      </header>

      <div className="scenic-scenes">
        {spots.map((spot, idx) => {
          const scene = SCENES[spot.id];
          const where = scene?.where ?? feature.spotNotes[spot.id];
          return (
            <section className="scenic-feature-scene" key={spot.id} aria-labelledby={`scenic-title-${spot.id}`}>
              <figure className="scenic-photo">
                <img src={scenicSpotImage(spot.id)} alt={`${spot.name}の眺め`} loading={idx === 0 ? 'eager' : 'lazy'} width={960} height={600} />
              </figure>
              <div className="scenic-feature-copy">
                {scene && <p className="scenic-sub">{scene.sub}</p>}
                <h2 id={`scenic-title-${spot.id}`}>{spot.name}</h2>
                <p className="scenic-desc">{scene?.body ?? spot.description}</p>
                {where && <p className="scenic-where"><span>立ち位置</span>{where}</p>}
                <div className="scenic-actions">
                  <a className="scenic-link scenic-link-go" href={spotGoUrl(spot)} target="_blank" rel="noopener noreferrer">
                    <IPin size={14} />Googleマップで経路
                  </a>
                  <button type="button" className="scenic-link" onClick={() => onOpenSpot(spot.id)}>
                    <IMap size={14} />マップで見る
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <footer className="scenic-feature-footer">
        <p>イラストは現地の風景をもとに描いたイメージです。掲載情報は <time dateTime={feature.checkedAt}>{formatJaDate(feature.checkedAt)}</time> 時点で確認しました。</p>
      </footer>
    </article>
  );
}
