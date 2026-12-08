import type { PublicFeature, PublicSpot, Release } from '@machi/domain';
import { assetById, seasonalArtwork } from '../lib/assets';
import { formatJaDate } from '../lib/civil-date';
import type { SeasonMode } from '../lib/season';
import { IBack, IMap, IShare } from '../components/icons';
import './feature-guide.css';

type GuideItem = {
  spotId: string;
  tag: string;
  headline: string;
  body: string;
};

type GuideGroup = {
  id: string;
  kicker: string;
  title: string;
  lead: string;
  items: GuideItem[];
};

type InfoBox = {
  title: string;
  lead: string;
  items: { label: string; text: string }[];
};

type GuideContent = {
  mode: 'course' | 'sections';
  lead: string;
  infoBox?: InfoBox;
  groups: GuideGroup[];
};

const GUIDES: Record<string, GuideContent> = {
  'shiki-no-michi-walk': {
    mode: 'course',
    lead: '駅から北へ約1kmつづく、車の入らない歩行者専用の遊歩道「四季の径」。沿道の公園やパン屋さんに寄り道しながら駅側から北へたどる、ちょうどいい半日さんぽコースです。',
    infoBox: {
      title: '北から南へめぐる「4つの季節ゾーン」',
      lead: '1989年に横浜市まちなみ景観賞を受賞した緑園都市のシンボル的な遊歩道です。北の入口から駅側へ向かって春夏秋冬の樹種が植えられ、季節の絵タイルやレンガアーチも点在します。',
      items: [
        { label: '春ゾーン（北側）', text: 'サクラやコブシが迎えてくれる入口周辺' },
        { label: '夏ゾーン（須郷台付近）', text: 'サルスベリやアジサイが彩る区間' },
        { label: '秋ゾーン（中ほど）', text: 'イチョウやコナラ・モミジなどが色づく並木' },
        { label: '冬ゾーン（アーチ南側）', text: 'ツバキや常緑樹が冬も緑を保つ区間' },
      ],
    },
    groups: [
      {
        id: 'shiki-halfday',
        kicker: 'おすすめモデルコース',
        title: '駅から北上！電車・公園・焼きたてパンの半日さんぽ',
        lead: '緑園都市駅からスタートして、相鉄線を眺めながら坂を上り、公園とパン屋さんを巡って北の入口まで歩く王道ルートです。',
        items: [
          {
            spotId: 'ryokuentoshi-station',
            tag: 'スタート',
            headline: 'サン・ステージ沿いの並木道から坂を上る',
            body: '駅を出たらサン・ステージ西の街に沿うイチョウとヤマモモの並木道へ。左手に相鉄線の線路を望みながら、ゆるやかな上り坂を歩きます。',
          },
          {
            spotId: 'shiki-train-plaza',
            tag: 'ひと休み',
            headline: '電車広場（三角広場）で相鉄線を見送る',
            body: '坂を上り切った先にある三角広場。フェンス越しに駅へ出入りする電車を正面から眺められる、子どもにも大人気の休憩スポットです。',
          },
          {
            spotId: 'banana-koen',
            tag: 'あそぶ',
            headline: 'バナナ公園でまずひと遊び',
            body: 'サン・ステージ西の街の中にある、バナナ型の複合遊具が目印の公園。四季の径からすぐ立ち寄れて、小さい子も遊びやすい広さです。',
          },
          {
            spotId: 'le-jardin-du-vert',
            tag: 'お昼・おやつ',
            headline: 'ル・ジャルダン・デュ・ヴェールで焼きたてパンを調達',
            body: '四季の径の駅寄り区間から近い人気ベーカリー。お昼用のパンや甘いおやつを買っておけば、次の公園でピクニック気分が楽しめます。',
          },
          {
            spotId: 'ryokuen-sugodai-koen',
            tag: '季節を歩く',
            headline: '四季の径へ戻り、レンガアーチを抜けて須郷台公園へ',
            body: 'ツバキの冬ゾーンからレンガアーチのトンネルをくぐり、イチョウやモミジの秋ゾーン、サルスベリやアジサイの夏ゾーンへ。赤い屋根のおうち遊具と12星座タイルのある須郷台公園でもうひと遊び。',
          },
          {
            spotId: 'shiki-north-entrance',
            tag: 'ゴール',
            headline: '春ゾーンを抜けて北の入口へ',
            body: 'サクラやコブシが並ぶ春ゾーンを歩いて木立のトンネルを抜けると、緑園6丁目の北の入口に到着です。',
          },
          {
            spotId: 'kodomo-shizen-koen',
            tag: 'もう少し歩ける日は',
            headline: '足を延ばしてこども自然公園へ',
            body: '北の入口からさらに北へ進むと、大型遊具「とりでの森」や広い芝生があるこども自然公園（大池公園）につながります。',
          },
        ],
      },
    ],
  },
  'park-erabi': {
    mode: 'sections',
    lead: '大型アスレチックからユニークな幼児向け遊具、ボール遊びができる大広場、電車が見える高台まで。緑園都市の公園を「今日の遊び方・目的」ごとに整理しました。',
    groups: [
      {
        id: 'park-athletic',
        kicker: '目的 1 · 小学生〜たっぷり体を動かしたい日',
        title: '大型遊具・アスレチックのある公園',
        lead: 'しっかり体を動かして遊びたい週末に。どちらもトイレがあるので長時間の滞在でも安心です。',
        items: [
          {
            spotId: 'kodomo-shizen-koen',
            tag: '大型遊具・駐車場・おむつ台',
            headline: '「とりでの森」で本格アスレチック',
            body: '6〜12歳向けの大型遊具や広い芝生広場、おむつ交換台・駐車場までそろった、一日遊べる大きな公園です。',
          },
          {
            spotId: 'shinbashi-tenjin-no-mori-koen',
            tag: '森の遊具・トイレ',
            headline: '林の中のネット＆クライミング遊具',
            body: '木陰の気持ちいい林の中にネットやクライミング遊具があり、少しスリルのある遊びが楽しめます。',
          },
        ],
      },
      {
        id: 'park-toddler',
        kicker: '目的 2 · 未就学児とユニークな遊具で遊ぶ',
        title: '小さい子とのんびり遊べる公園',
        lead: '見た目も楽しい複合遊具やブランコがあり、ごっこ遊びやすべり台デビューにぴったりです。',
        items: [
          {
            spotId: 'banana-koen',
            tag: 'バナナ型遊具',
            headline: 'すべり台デビューに人気のバナナ遊具',
            body: 'サン・ステージ西の街にある明るい公園。かわいいバナナ型の複合遊具は小さい子にも遊びやすいサイズ感です。',
          },
          {
            spotId: 'ryokuen-sugodai-koen',
            tag: 'おうち遊具・12星座',
            headline: '赤い屋根のおうち遊具と12星座タイル',
            body: '四季の径のすぐ横。おうち型遊具でごっこ遊びをしたり、円形広場の12星座タイルを探したりして過ごせます。',
          },
          {
            spotId: 'ryokuen-inaridani-koen',
            tag: '4連ブランコ',
            headline: '遊水池そばの谷戸でブランコ＆大小すべり台',
            body: '坂を下った静かな谷戸にある公園。4連ブランコと高さの違うすべり台があり、のびのび遊べます。',
          },
        ],
      },
      {
        id: 'park-ground',
        kicker: '目的 3 · ボール遊び・鬼ごっこで走り回る',
        title: '広いグラウンドや丘でのびのび遊べる公園',
        lead: 'キャッチボールやサッカー、鬼ごっこなど、遊具よりも広いスペースで思いっきり走りたい日に。',
        items: [
          {
            spotId: 'ryokuen-higashi-koen',
            tag: '多目的グラウンド・おむつ台',
            headline: 'ボール遊びができる広い多目的グラウンド',
            body: '団体予約のない時間にのびのびボール遊びができます。多目的トイレにおむつ交換台もあります。',
          },
          {
            spotId: 'ryokuen-koyasudani-koen',
            tag: '鬼ごっこ向き',
            headline: '住宅街の丘と珍しい半円ジャンプ遊具',
            body: '丘の地形を生かした見通しのいい公園。半円形のジャンプ遊具もあり、走り回って遊べます。',
          },
          {
            spotId: 'ryokuen-shinmeidani-koen',
            tag: '通称ヘビ公園',
            headline: '壁打ちできる広場と高台の夕焼け',
            body: '壁打ちができる広い広場と、夕方の空がきれいに見える高台が特徴の公園です。',
          },
        ],
      },
      {
        id: 'park-view',
        kicker: '目的 4 · 電車と景色を眺めながら過ごす',
        title: '相鉄線が見える開放的な高台の公園',
        lead: '乗りものが好きな子とのお散歩や、気持ちいい風を感じたいときに。',
        items: [
          {
            spotId: 'ryokuen-higashitaya-koen',
            tag: '高台・枝垂れ桜',
            headline: '相鉄線とサン・ステージを望む高台の公園',
            body: '駅の南側、坂を上った高台。目の前の相鉄線越しに街並みを見渡せ、丸太階段の先には平均台やすべり台もあります。',
          },
        ],
      },
    ],
  },
  oyatsu: {
    mode: 'sections',
    lead: '冷たいソフトクリームでひと息つきたい日、焼きたてパンを買いたい日、手土産やおうち用の甘いものを選びたい日。そのときの気分に合わせて選べる8軒です。営業日はお出かけ前に各公式情報でご確認ください。',
    groups: [
      {
        id: 'oyatsu-cold-cafe',
        kicker: '気分 1 · ひんやりスイーツ＆ひと休み',
        title: 'ソフトクリーム・ジェラート・カフェ',
        lead: 'お散歩の途中や買い物帰りに、すぐ食べたり座って休憩したりできるお店です。',
        items: [
          {
            spotId: 'north-plain-farm-ryokuen',
            tag: '駅直結・牛乳ソフト',
            headline: 'ノースプレインファーム緑園',
            body: '相鉄ライフ1階。北海道の牧場の牛乳を使ったソフトクリームで、駅に着いてすぐひんやりひと息つけます。',
          },
          {
            spotId: 'augusta-milk-farm',
            tag: '牧場ジェラート',
            headline: 'オーガスタミルクファーム',
            body: '相澤良牧場直営のスイーツ店。濃厚なソフトクリームや季節のジェラートを目当てに立ち寄りたい一軒です。',
          },
          {
            spotId: 'keys-cafe-ryokuentoshi',
            tag: '駅前カフェ',
            headline: 'KEY’S CAFÉ 横浜緑園都市店',
            body: '駅前のビル1階にある立ち寄りやすいカフェ。お買い物や散歩の合間に座って休憩したいときに便利です。',
          },
        ],
      },
      {
        id: 'oyatsu-bakery',
        kicker: '気分 2 · 焼きたての香りに誘われて',
        title: 'おやつにもお昼にもうれしいパン屋さん',
        lead: '甘い菓子パンから食事パンまで。公園ピクニックのお供にもぴったりです。',
        items: [
          {
            spotId: 'le-jardin-du-vert',
            tag: '緑園都市',
            headline: 'ル・ジャルダン・デュ・ヴェール',
            body: 'パティスリー・ラ・ベルデュールが2007年に開いた人気ベーカリー。おやつパンも食事パンも充実しています。',
          },
          {
            spotId: 'hearth-brown-minamimakigahara',
            tag: '南万騎が原駅前',
            headline: 'ハースブラウン 南万騎が原店',
            body: 'となりの南万騎が原駅すぐのベーカリー。駅利用やこども自然公園帰りに気軽に立ち寄れます。',
          },
        ],
      },
      {
        id: 'oyatsu-gift',
        kicker: '気分 3 · おうち用・手土産に',
        title: 'ケーキ・和菓子・手づくりクッキー',
        lead: 'ちょっと特別な日のおやつや、お友だちの家へ持っていく手土産選びに。',
        items: [
          {
            spotId: 'patisserie-la-verdure',
            tag: 'ケーキ・焼き菓子',
            headline: 'パティスリー・ラ・ベルデュール',
            body: '緑園都市を代表する洋菓子店。生ケーキのほか、焼き菓子やショコラ、ジェラートもそろいます。',
          },
          {
            spotId: 'sousaku-wagashi-koyama',
            tag: '和菓子',
            headline: '創作和菓子 こやま',
            body: '気分を変えて和のおやつにしたい日に。季節ごとの和菓子が手土産にも喜ばれます。',
          },
          {
            spotId: 'piglet5-cookie',
            tag: '手づくりクッキー',
            headline: 'クッキー工房piglet',
            body: '子どもと一緒に食べやすい素朴な手づくりクッキー。おうち用のおやつに気軽に買えます。',
          },
        ],
      },
    ],
  },
};

function SpotGuideCard({ item, index, spot, release, season, onOpenSpot }: {
  item: GuideItem;
  index?: number;
  spot: PublicSpot;
  release: Release;
  season: SeasonMode;
  onOpenSpot: (id: string) => void;
}) {
  const art = seasonalArtwork(release, spot.mapAssetId, season);
  return (
    <li className="fg-stop">
      {typeof index === 'number' && <span className="fg-step-num" aria-hidden="true">{index + 1}</span>}
      <button type="button" className="fg-stop-card" onClick={() => onOpenSpot(spot.id)}>
        <div className="fg-stop-top">
          {art && <img className="fg-stop-art" src={art.iconUrl ?? art.url2x} alt="" width={48} height={48} loading="lazy" />}
          <div className="fg-stop-meta">
            <span className="fg-stop-tag">{item.tag}</span>
            <span className="fg-stop-name">{spot.name}</span>
          </div>
        </div>
        <h3 className="fg-stop-headline">{item.headline}</h3>
        <p className="fg-stop-body">{item.body}</p>
        <span className="fg-stop-more">くわしく見る ›</span>
      </button>
    </li>
  );
}

export function FeatureGuide({ feature, release, season, onBack, onShowOnMap, onShowCourse, onShare, onOpenSpot }: {
  feature: PublicFeature;
  release: Release;
  season: SeasonMode;
  onBack: () => void;
  onShowOnMap: (f: PublicFeature) => void;
  onShowCourse: (spotIds: string[], title: string) => void;
  onShare: (f: PublicFeature) => void;
  onOpenSpot: (id: string) => void;
}) {
  const guide = GUIDES[feature.id];
  const byId = new Map(release.spots.map((s) => [s.id, s]));
  const hero = assetById(release, feature.assetId);

  if (!guide) return null;

  const isCourse = guide.mode === 'course';

  return (
    <article className="page feature-guide" aria-labelledby="page-title">
      <nav className="fg-nav" aria-label={`${feature.title}のメニュー`}>
        <button type="button" onClick={onBack}><IBack size={18} />特集一覧</button>
        <button type="button" onClick={() => onShare(feature)}><IShare size={18} />共有</button>
      </nav>

      <header className="fg-cover">
        {hero && (
          <div className="fg-hero">
            <img src={hero.detailUrl} alt="" />
          </div>
        )}
        <p className="fg-kicker">{feature.kicker}</p>
        <h1 id="page-title" tabIndex={-1}>{feature.title}</h1>
        <p className="fg-lead">{guide.lead}</p>
        <div className="fg-top-actions">
          <button type="button" className="btn-primary" onClick={() => onShowOnMap(feature)}>
            <IMap size={16} />{isCourse ? `コース全${feature.spotIds.length}か所をマップで見る` : `全${feature.spotIds.length}か所をマップで見る`}
          </button>
        </div>
      </header>

      {guide.infoBox && (
        <aside className="fg-info-box" aria-labelledby="fg-info-title">
          <h2 id="fg-info-title">{guide.infoBox.title}</h2>
          <p className="fg-info-lead">{guide.infoBox.lead}</p>
          <dl className="fg-season-dl">
            {guide.infoBox.items.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.text}</dd>
              </div>
            ))}
          </dl>
        </aside>
      )}

      {guide.groups.map((group) => {
        const resolved = group.items
          .map((item) => ({ item, spot: byId.get(item.spotId) }))
          .filter((x): x is { item: GuideItem; spot: PublicSpot } => !!x.spot);
        const ids = resolved.map((x) => x.spot.id);
        return (
          <section key={group.id} className="fg-course" aria-labelledby={`fg-group-${group.id}`}>
            <div className="fg-course-head">
              <p className="fg-course-kicker">{group.kicker}</p>
              <h2 id={`fg-group-${group.id}`}>{group.title}</h2>
              <p className="fg-course-lead">{group.lead}</p>
            </div>
            {isCourse ? (
              <ol className="fg-timeline">
                {resolved.map(({ item, spot }, idx) => (
                  <SpotGuideCard key={spot.id} item={item} index={idx} spot={spot} release={release} season={season} onOpenSpot={onOpenSpot} />
                ))}
              </ol>
            ) : (
              <ul className="fg-extra-list">
                {resolved.map(({ item, spot }) => (
                  <SpotGuideCard key={spot.id} item={item} spot={spot} release={release} season={season} onOpenSpot={onOpenSpot} />
                ))}
              </ul>
            )}
            {!isCourse && ids.length > 1 && (
              <div className="fg-course-foot">
                <button type="button" className="btn-ghost" onClick={() => onShowCourse(ids, group.title)}>
                  <IMap size={15} />この{ids.length}か所をマップで見る
                </button>
              </div>
            )}
          </section>
        );
      })}

      <footer className="fg-footer">
        <p>掲載情報は <time dateTime={feature.checkedAt}>{formatJaDate(feature.checkedAt)}</time> 時点で確認したものです。距離や所要時間は掲載していません。営業時間・休業日はお出かけ前に各公式情報でご確認ください。</p>
      </footer>
    </article>
  );
}
