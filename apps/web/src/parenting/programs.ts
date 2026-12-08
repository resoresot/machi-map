export type Venue = {
  id: string;
  name: string;
  position: [number, number];
  address: string;
};

type Source = { url?: string; label: string };
type Occurrence = { date: string; time?: string; note?: string };
type Rule = {
  days: number[];
  from: string;
  through: string;
  except?: string[];
};

export type Program = {
  id: string;
  title: string;
  venue: Venue;
  room?: string;
  time: string;
  ages: string;
  admission: 'walk-in' | 'call' | 'call-same-day' | 'booking';
  how: string;
  fee?: string;
  note?: string;
  source: Source;
  phone?: string;
  booking?: Source;
  dates?: Occurrence[];
  rule?: Rule;
  scheduleNote?: string;
  todayOnly?: boolean;
  registration?: { from: string; through: string; label: string };
};

const city = 'https://www.city.yokohama.lg.jp';
const izumi = `${city}/izumi/kosodate_kyoiku/kosodateshien/kosodate-sou`;
const kashiwaInfo = `${city}/asahi/kosodate_kyoiku/hoiku/hoikuen/kashiwahoikuen`;
const naebaInfo = 'https://izumi-naeba.net/ryokuen/growing';
const pikkoroSite = 'https://www.pikkoro-hiroba.com/';
const pikkoroNewsletter = { url: `${pikkoroSite}ピッコロ通信/2026年12月号/`, label: 'ピッコロ通信 12月号' };

const naeba: Venue = { id: 'ryokuen-naeba-hoikuen', name: '緑園なえば保育園', position: [139.5265631, 35.4401473], address: '泉区緑園4-4' };
const kashiwa: Venue = { id: 'kashiwa-hoikuen', name: '柏保育園', position: [139.5242805, 35.4497351], address: '旭区柏町59-1' };
const pikkoro: Venue = { id: 'pikkoro-hiroba', name: 'ピッコロひろば', position: [139.5234, 35.439324], address: '泉区緑園4-1-6' };
const kouryu: Venue = { id: 'ryokuen-kouryu-center', name: '緑園地域交流センター', position: [139.526642, 35.439457], address: '泉区緑園4-6-1' };
const genkids: Venue = { id: 'genkids-ryokuentoshi-hoikuen', name: 'GENKIDS緑園都市保育園', position: [139.5207025, 35.4390571], address: '泉区緑園2-1-3 プラード2階' };
const shopro: Venue = { id: 'shopro-ryokuentoshi-hoikuen', name: '小学館アカデミーりょくえんとし保育園', position: [139.5206019, 35.4384077], address: '泉区緑園2-2-3' };
const rumbiny: Venue = { id: 'yokohama-rumbiny-hoikuen', name: '横浜ルンビニー保育園', position: [139.51325, 35.43575], address: '泉区新橋町1175-1' };
const shinbashiComiha: Venue = { id: 'shinbashi-community-house', name: '新橋コミュニティハウス', position: [139.5175784, 35.4311819], address: '泉区新橋町33-1' };
const shinbashiCare: Venue = { id: 'shinbashi-care-plaza', name: '新橋地域ケアプラザ', position: [139.5175784, 35.4311819], address: '泉区新橋町33-1' };
const kodomoOutdoor: Venue = { id: 'kodomo-shizen-outdoor', name: 'こども自然公園青少年野外活動センター', position: [139.5315783, 35.447197], address: '旭区大池町65-1' };
const genkidsSource = { url: 'https://list.nihonhoiku.co.jp/nursery/detail/ryokuentoshi/', label: 'GENKIDS緑園都市保育園（園内掲示・案内）' };
const shoproSource = { url: 'https://hoiku.shopro.co.jp/hoiku/shisetsu/ryokuentoshi/', label: '小学館アカデミーりょくえんとし保育園（園内掲示・案内）' };
const shinbashiNewsletter = {
  url: 'https://nakagawa-com.net/shinbashi/magazine/%e6%96%b0%e6%a9%8b%e3%82%b3%e3%83%9f%e3%83%8f%e3%83%8b%e3%83%a5%e3%83%bc%e3%82%b9%ef%bc%91%ef%bc%92%e6%9c%88%e5%8f%b7/',
  label: '新橋コミハニュース 12月号',
};
const kodomoOutdoorSite = 'https://yokohama-sport.jp/kodomo-yc-ysa';
const kodomoOutdoorBooking = { url: `${kodomoOutdoorSite}/event/`, label: '教室・イベント申込案内' };
const pikkoroPlayTime = '10:00〜12:00／12:30〜15:00';
const pikkoroEvent = {
  venue: pikkoro, room: 'ジスタス 2階', admission: 'booking', phone: '045-813-7323', source: pikkoroNewsletter,
} as const;
const kashiwaSource = { url: `${kashiwaInfo}.files/0052_20260424.pdf`, label: '柏保育園 令和8年度案内' };
const pamatoco = {
  url: 'https://pamatoco.city.yokohama.lg.jp/ctz/globalSearchResult?freeWord=%E6%9F%8F%E4%BF%9D%E8%82%B2%E5%9C%92',
  label: 'パマトコで探す',
};
const ryokuenBabiesDates = ['2026-05-28', '2026-06-25', '2026-07-23', '2026-09-24', '2026-10-22', '2026-11-26', '2026-12-24', '2027-01-28', '2027-02-25', '2027-03-25'];
const inDecember = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;

// 各主催者の期間が明示された資料をもとに転記。check-updates.mjs --stamp で確認日を更新。
export const PARENTING_CHECKED_AT = '2026-12-08';

export const programs: Program[] = [
  {
    id: 'penguin', title: 'ぺんぎんおやこ広場',
    venue: kouryu,
    room: '2階 中会議室', time: '10:00〜11:30', ages: '赤ちゃん〜就学前の親子',
    admission: 'walk-in', how: '予約不要。時間内の出入り自由', note: 'スリッパ持参。祝日・年末年始（12/29〜1/3）はお休み。警報や休館で中止の場合あり',
    phone: '045-800-2447', source: { url: `${izumi}.html#shiensya`, label: '泉区の開催案内' },
    todayOnly: true,
    rule: { days: [5], from: '2026-04-01', through: '2027-03-31', except: ['2026-08-14', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'] },
  },
  {
    id: 'penguin-shinbashi', title: 'ぺんぎんおやこ広場',
    venue: shinbashiCare, room: '多目的ホール', time: '10:00〜11:30', ages: '赤ちゃん〜就学前の親子',
    admission: 'walk-in', how: '予約不要。時間内の出入り自由', fee: '無料',
    note: 'スリッパ持参。祝日・年末年始（12/29〜1/3）・7/21はお休み。駐車場なし。警報や休館で中止の場合あり',
    phone: '045-800-2447', source: { url: `${izumi}.html#shiensya`, label: '泉区の開催案内' },
    todayOnly: true,
    rule: {
      days: [2], from: '2026-04-01', through: '2027-03-31',
      except: ['2026-07-21', '2026-09-22', '2026-11-03', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-02-23'],
    },
  },
  {
    id: 'gurin', title: '親と子のいばしょ「ぐりん」',
    venue: kouryu, room: '2階', time: '10:00〜11:30', ages: '乳幼児とその保護者、妊婦とその家族',
    admission: 'walk-in', how: '予約不要。当日受付でそのまま参加できます', fee: '無料',
    note: '手遊びや絵本の読み聞かせ、季節のイベントなど。8月はお休み',
    phone: '045-812-6113', source: { label: '緑園地域交流センター 館内掲示・予定表（問合せ: 045-812-6113）' },
    dates: [
      '2026-04-16', '2026-05-21', '2026-06-18', '2026-07-16',
      '2026-09-17', '2026-10-15', '2026-11-19', '2026-12-17',
      '2027-01-21', '2027-02-18', '2027-03-18',
    ].map((date) => ({ date })),
  },
  {
    id: 'joyplus-english', title: 'フェリス女学院大学E.S.S.と一緒に英語で遊ぼう！',
    venue: kouryu, room: '小中会議室', time: '13:00〜15:00', ages: '親子・地域の方（先着50名）',
    admission: 'booking', how: '事前申込制（先着50名・同伴者含む）。スリッパ等上履き持参', fee: '無料',
    note: '英語の絵本朗読・○×ゲーム・世界の国名BINGO大会（景品あり）・英会話（緑園ジョイプラス交流会）',
    source: { label: '緑園ジョイプラス交流会 案内チラシ（館内掲示）' },
    dates: [{ date: '2026-12-12' }],
  },
  {
    id: 'baby-class', title: '赤ちゃん教室',
    // OpenStreetMap building 810204731, matched with the venue drawing in the flyer.
    venue: { id: 'ryokuen-2chome-hall', name: '緑園二丁目自治会館', position: [139.520085, 35.436656], address: '泉区緑園2-14-8' },
    room: '1階 会議室', time: '10:00〜11:20', ages: '第1子の0歳児と養育者、妊娠中の方',
    admission: 'walk-in', how: '予約不要。直接会場へ（1家族1会場）',
    note: '対象地域は緑園・池の谷・岡津町。バスタオル持参', phone: '045-800-2447',
    source: { url: `${izumi}.files/0049_20261002.pdf`, label: '泉区 令和8年度日程' },
    dates: ryokuenBabiesDates.map((date) => ({ date })),
  },
  {
    id: 'naeba-yard', title: '園庭開放', venue: naeba, room: '園庭',
    time: '10:00〜11:30', ages: '地域の親子',
    admission: 'walk-in', how: '園庭のノートに記名。保護者が見守り',
    note: '園行事で変更あり。園舎・駐車場は利用できません', phone: '045-810-6131',
    source: { url: 'https://izumi-naeba.net/data/202408/bin66b0783dbb49c.pdf', label: '園庭開放の案内' },
    todayOnly: true,
    rule: { days: [4, 6], from: '2026-04-01', through: '2027-03-31' },
    scheduleNote: '園のウェブ案内と詳細PDFに共通する曜日を掲載。火曜は園へお問い合わせください。',
  },
  {
    id: 'naeba-tsukushi', title: 'つくしの会', venue: naeba,
    time: '10:00〜11:15', ages: '0〜5歳児と保護者',
    admission: 'call-same-day', how: '園へ電話で予約（当日の参加も相談可）',
    note: '終了後、希望者は親子で保育園の給食を食べられます（親子500円・事前予約先着3〜4組）', phone: '045-810-6131',
    source: { url: naebaInfo, label: '緑園なえば保育園 令和8年度つくしの会予定表' },
    dates: [
      { date: '2026-10-06', note: 'おやつ作り' },
      { date: '2026-10-13', note: '自由あそび' },
      { date: '2026-10-27', note: 'ハロウィン' },
      { date: '2026-11-07', note: 'クッキング（土曜開催）' },
      { date: '2026-11-10', note: '大池公園ピクニック' },
      { date: '2026-11-17', note: 'だしを知る（味噌汁づくり）' },
      { date: '2026-11-24', note: '自由あそび' },
      { date: '2026-11-27', note: 'みかん狩り（金曜開催）' },
      { date: '2026-12-01', note: '自由あそび' },
      { date: '2026-12-08', note: 'クリスマスリース作り' },
      { date: '2026-12-15', note: '自由あそび' },
      { date: '2026-12-22', note: 'クリスマス会' },
      { date: '2027-01-07', note: 'もちつき大会（木曜・保育園行事に参加）' },
      { date: '2027-01-12', note: '自由あそび' },
      { date: '2027-01-19', note: 'おやつ作り' },
      { date: '2027-01-26', note: '自由あそび' },
      { date: '2027-02-02', note: '節分' },
      { date: '2027-02-09', note: '自由あそび' },
      { date: '2027-02-16', note: '自由あそび' },
      { date: '2027-03-02', note: 'ひなまつり' },
      { date: '2027-03-06', note: '音楽会（土曜開催）' },
      { date: '2027-03-09', note: '思い出写真立て作り' },
      { date: '2027-03-23' },
    ],
  },
  {
    id: 'naeba-monday', title: 'マタニティ＆ベビーあつまれ・自由開放', venue: naeba,
    room: '保育室・ホール・園庭', time: '9:30〜11:30', ages: '未就学児と保護者・妊娠中の方',
    admission: 'walk-in', how: '予約不要。どなたでも参加できます',
    note: '第1月曜日はマタニティの方やベビーを対象にお話し会を実施（自由開放も同時実施）', phone: '045-810-6131',
    source: { url: naebaInfo, label: '緑園なえば保育園 園内掲示' },
    todayOnly: true,
    rule: { days: [1], from: '2026-04-01', through: '2027-03-31', except: ['2026-12-28', '2027-01-04'] },
  },
  {
    id: 'naeba-wednesday', title: '保育園のお友達とあそぼう', venue: naeba,
    time: '9:30〜11:30', ages: '未就学児と保護者',
    admission: 'call', how: '事前に園へ電話で予約', fee: '給食費 200円（子どものみ）',
    note: '保育園のお友達と一緒に親子で保育園体験・給食体験ができます', phone: '045-810-6131',
    source: { url: naebaInfo, label: '緑園なえば保育園 園内掲示' },
    todayOnly: true,
    rule: { days: [3], from: '2026-04-01', through: '2027-03-31', except: ['2026-12-30'] },
  },
  {
    id: 'genkids-yard', title: '園庭開放', venue: genkids, room: '園庭',
    time: '午前', ages: '地域の親子',
    admission: 'call', how: '前日10時までに園へ電話で予約',
    note: '雨天中止。掲載日以外の日程も随時受付', phone: '045-814-5495',
    source: genkidsSource,
    dates: [
      '2026-06-02', '2026-06-11', '2026-06-18', '2026-06-24', '2026-06-26', '2026-06-29',
      '2026-09-01', '2026-09-07', '2026-09-15', '2026-09-24', '2026-09-25', '2026-09-29',
      '2026-10-07', '2026-10-16', '2026-10-19', '2026-10-22', '2026-10-27', '2026-10-30',
      '2026-11-04', '2026-11-18', '2026-11-26', '2026-11-27',
      '2026-12-22', '2026-12-24',
      '2027-01-22', '2027-01-26', '2027-02-24', '2027-02-26', '2027-03-10', '2027-03-26',
    ].map((date) => ({ date })),
  },
  {
    id: 'shopro-birthday', title: 'おたんじょうかい', venue: shopro,
    time: '9:45〜（0〜1歳）／10:00〜（2〜5歳）', ages: '0〜5歳児と保護者',
    admission: 'call', how: '予定日の1か月前から電話で予約（平日10:00〜17:00）',
    note: 'お誕生月でなくても参加できます（0〜1歳は15分程度、2〜5歳は30分程度）', phone: '045-812-7112',
    source: shoproSource,
    dates: [
      '2026-04-22', '2026-05-20', '2026-06-17', '2026-07-03', '2026-08-19', '2026-09-16',
      '2026-10-21', '2026-11-25', '2026-12-24', '2027-01-20', '2027-02-03', '2027-03-02',
    ].map((date) => ({ date })),
  },
  {
    id: 'shopro-reading', title: '読み聞かせ', venue: shopro,
    time: '10:00〜11:00', ages: '0〜5歳児と保護者（親子10組）',
    admission: 'call', how: '予定日の1か月前から電話で予約（平日10:00〜17:00）',
    phone: '045-812-7112', source: shoproSource,
    dates: ['2026-05-02', '2026-07-04', '2026-09-05', '2026-11-07', '2027-01-09'].map((date) => ({ date })),
  },
  {
    id: 'shopro-events', title: '保育園に遊びに来ませんか（季節イベント・体験）', venue: shopro,
    time: '9:30〜／9:45〜／10:00〜', ages: '0〜5歳児と保護者',
    admission: 'call', how: '予定日の1か月前から電話で予約（平日10:00〜17:00）',
    phone: '045-812-7112', source: shoproSource,
    dates: [
      { date: '2026-06-27', time: '10:00〜', note: '栄養相談・身体測定（0〜2歳児 7組）' },
      { date: '2026-10-24', time: '9:45〜', note: '運動遊び（1〜2歳児 親子10組）' },
      { date: '2026-10-31', time: '9:45〜／10:00〜', note: 'ハロウィン（0〜2歳 9:45〜／3〜5歳 10:00〜 各5組）' },
      { date: '2027-03-19', time: '9:30〜', note: '保育園体験（0〜2歳児 親子5組）' },
    ],
  },
  {
    id: 'kashiwa-yard', title: '園庭開放', venue: kashiwa, room: '園庭',
    time: '10:00〜12:00', ages: '近くに住む0〜5歳の親子',
    admission: 'walk-in', how: '予約不要。直接園へ',
    note: '園行事や暑さ指数によって中止の場合あり', phone: '045-361-8887', source: kashiwaSource,
    todayOnly: true,
    rule: { days: [1, 2, 3, 4, 5], from: '2026-04-20', through: '2027-03-17' },
  },
  {
    id: 'kashiwa-hall', title: 'ホールであそぼう', venue: kashiwa, room: 'ホール',
    time: '10:00〜12:00', ages: '近くに住む0〜5歳の親子',
    admission: 'walk-in', how: '予約不要。直接園へ', note: '身体計測もできます', phone: '045-361-8887', source: kashiwaSource,
    dates: ['2026-04-16', '2026-10-22', '2026-12-17'].map((date) => ({ date })),
  },
  {
    id: 'kashiwa-lesson', title: '育児講座', venue: kashiwa,
    time: '10:00〜11:00', ages: '近くに住む0〜5歳の親子',
    admission: 'booking', how: '前月15日からパマトコで申込（定員5組）', booking: pamatoco, source: kashiwaSource,
    dates: [
      { date: '2026-05-21', note: '絵本を題材に、きんぎょを作る工作' },
      { date: '2026-09-03', note: '水遊び' },
      { date: '2026-11-19', note: '調理員から食事についてのお話' },
    ],
  },
  {
    id: 'kashiwa-exchange', title: '交流保育', venue: kashiwa,
    time: '10:00〜11:00', ages: '近くに住む0〜5歳の親子',
    admission: 'booking', how: '前月15日からパマトコで申込（定員5組）', booking: pamatoco, source: kashiwaSource,
    dates: [
      { date: '2026-06-18', note: 'どろんこ遊び。雨天はホール遊び' },
      { date: '2026-07-07', note: '七夕の集会と笹飾りづくり' },
      { date: '2027-01-21', note: '絵本を題材に、だるまの福笑いづくり' },
      { date: '2027-03-02', note: '絵本を題材に、とび跳ねるおもちゃづくり' },
    ],
  },
  {
    id: 'pikkoro-play', title: 'ひろばの自由利用', venue: pikkoro, room: 'ジスタス 2階',
    time: pikkoroPlayTime, ages: '主に0〜3歳。就学前の親子、妊娠中の方も利用可',
    admission: 'walk-in', how: '通常利用は予約不要。ランチ枠のみ予約制',
    fee: '初回無料体験あり／ビジター1家族300円／会員1家族100円（年会費1,000円）',
    source: pikkoroNewsletter, phone: '045-813-7323',
    todayOnly: true,
    dates: [
      ...[2, 4, 9, 11, 12, 14, 23, 24, 25].map((day) => ({ date: inDecember(day) })),
      ...[5, 7, 10, 16, 21].map((day) => ({ date: inDecember(day), time: '12:30〜15:00', note: '午前中はイベントのため午後から利用できます' })),
      { date: '2027-01-04' },
    ],
    scheduleNote: '掲載日以外の開館日は月ごとの通信に掲載。12月26日〜1月3日は冬休み。',
  },
  {
    ...pikkoroEvent, id: 'pikkoro-baby', title: '赤ちゃんタイム',
    time: '10:30〜11:15', ages: '歩き始め頃までの子と保護者（上のお子さんの同伴不可）',
    how: '電話またはひろばで予約（定員8組）', fee: '200円',
    dates: [{ date: '2026-12-07', note: '受付10:15から。保育士と赤ちゃんのおもちゃ作り' }, { date: '2027-01-18', note: '栄養士のお話' }],
  },
  {
    ...pikkoroEvent, id: 'pikkoro-piyo', title: 'ぴよぴよひろば',
    time: '10:00〜12:00', ages: '0〜1歳児と保護者（上のお子さんの同伴不可）',
    how: '電話またはひろばで予約（定員8組）', fee: '会員100円／非会員200円',
    dates: [{ date: '2026-12-21' }, { date: '2027-01-25' }],
  },
  {
    ...pikkoroEvent, id: 'pikkoro-xmas', title: 'クリスマス会',
    time: '10:00〜12:00／12:30〜15:00', ages: 'ひろばの会員親子',
    how: '会員向け。電話予約（各回6組）', note: '会の開始は午前11:30、午後14:30',
    dates: [17, 18, 19].map((day) => ({ date: inDecember(day) })),
  },
  {
    ...pikkoroEvent, id: 'pikkoro-reading', title: '絵本の読み聞かせ会',
    time: '10:30〜11:30', ages: 'ひろばの会員親子',
    how: '会員向け。電話予約（定員6組）', dates: [{ date: '2026-12-05' }],
  },
  {
    ...pikkoroEvent, id: 'pikkoro-yoga', title: 'リラックスヨガ',
    time: '10:30〜11:15', ages: 'ひろばの会員親子',
    how: '会員向け。ひろばで参加費を添えて予約（先着5組）', fee: '500円', phone: undefined,
    booking: { url: `${pikkoroSite}予約の方法/`, label: '予約の案内' }, dates: [{ date: '2026-12-10' }],
  },
  {
    ...pikkoroEvent, id: 'pikkoro-rhythm', title: '親子リトミック・お誕生会',
    time: '10:30〜11:00', ages: 'ひろばの会員親子',
    how: '会員向け。電話またはひろばで予約（先着8組）', dates: [{ date: '2026-12-16' }],
  },
  {
    ...pikkoroEvent, id: 'pikkoro-wall', title: 'クリスマスの壁飾りづくり',
    time: '開催時刻の掲載なし', ages: '対象年齢の掲載なし',
    how: '電話で予約受付（先着10組）', source: { url: pikkoroSite, label: 'ピッコロひろばのお知らせ' },
    dates: [{ date: '2026-12-12' }],
  },
  {
    id: 'rumbiny-yard', title: '園庭開放', venue: rumbiny, room: '園庭',
    time: '10:00〜11:00', ages: '1〜3歳児と保護者（定員3組）',
    admission: 'call', how: '参加希望日の前週金曜12:00までに電話で予約（平日10:00〜15:00）',
    note: '雨天中止（当日朝9時までに連絡）。動きやすい服装で帽子・タオル・飲み物持参。車の場合は観音寺の第一駐車場を利用可',
    phone: '045-811-1312', source: { url: 'https://www.yokohama-rumbiny.net/pdf/EnteiKaihou.pdf', label: '横浜ルンビニー保育園 2026年度園庭開放' },
    dates: [
      '2026-04-21', '2026-05-26', '2026-06-23', '2026-10-20', '2026-11-17',
      '2026-12-15', '2027-01-20', '2027-02-22', '2027-03-16',
    ].map((date) => ({ date })),
  },
  {
    id: 'shinbashi-arigato', title: 'ありがとうまつり 作品実技発表会', venue: shinbashiComiha,
    time: '10:00〜14:00', ages: '地域のどなたでも（親子参加可）',
    admission: 'walk-in', how: '予約不要。直接会場へ（駐車場なし）',
    note: '新橋地域ケアプラザ共催。12/13は模擬店（カレー・とん汁・おしるこ等）・実技発表会（10:20〜12:05）・体験コーナー（10:00〜12:30受付、先着各12名：羊毛フェルト700円・ツリー500円・カード200円）あり',
    phone: '045-392-5538', source: shinbashiNewsletter,
    dates: [
      { date: '2026-12-12', note: '作品展示' },
      { date: '2026-12-13', note: '作品展示・模擬店・実技発表会・体験コーナー' },
    ],
  },
  {
    id: 'shinbashi-toy-hospital', title: 'おもちゃの病院 ドクトルベアーズ', venue: shinbashiComiha,
    time: '10:00〜12:00（受付11:00まで）', ages: '地域のどなたでも',
    admission: 'walk-in', how: '予約不要。直接会場へ（駐車場なし）',
    phone: '090-1216-0579', source: shinbashiNewsletter,
    dates: [
      { date: '2026-12-05', note: '12/5は受付のみ' },
      { date: '2027-01-04' },
    ],
  },
  {
    id: 'kodomo-yakiimo', title: '焼いも体験コーナー', venue: kodomoOutdoor, room: 'きりかぶ広場・野外炊事場',
    time: '10:00〜14:00（受付9:45〜）', ages: 'どなたでも（先着60組）',
    admission: 'walk-in', how: '当日受付（9:45開始・先着60組）', fee: 'サツマイモ1本 230円（アルミホイル付き）',
    note: '落ち葉焚きで楽しむ焼いも体験。雨天中止の場合あり（公式サイト・Instagram要確認）。12/6は雨天予報のため中止',
    phone: '045-811-8444', source: { url: `${kodomoOutdoorSite}/yakiimo/`, label: 'こども自然公園青少年野外活動センター' },
    dates: [{ date: '2026-12-12' }, { date: '2026-12-20' }],
    scheduleNote: '1〜3月の日程は公式サイトで随時案内。',
  },
  {
    id: 'kodomo-ohisama', title: 'おひさまクラブ（幼児のための親子自然教室）', venue: kodomoOutdoor,
    time: '14:00〜16:00', ages: '4歳以上の未就学児と保護者（各期20組）',
    admission: 'booking', how: '公式サイトまたは往復はがきで申込（多数抽選）。Ⅳ期受付は12/4〜12/18',
    fee: 'Ⅳ期 1組 7,200円（全6回・追加大人3,900円／子ども2,800円／3歳以下300円）',
    note: '自然遊び・たき火でおやつ作り・自然物のクラフトなど',
    phone: '045-811-8444', source: { url: `${kodomoOutdoorSite}/information/497/`, label: 'こども自然公園青少年野外活動センター' },
    booking: kodomoOutdoorBooking,
    registration: { from: '2026-12-04', through: '2026-12-18', label: '申込 12/4〜12/18' },
    dates: ['2027-01-20', '2027-01-27', '2027-02-03', '2027-02-17', '2027-02-24', '2027-03-03'].map((date) => ({
      date, note: 'Ⅳ期（全6回・12/4〜12/18申込）',
    })),
  },
  {
    id: 'kodomo-eco-camp', title: 'あったかエコなデイキャンプ', venue: kodomoOutdoor,
    time: '9:30〜15:30', ages: '小学1〜6年生（定員42人）',
    admission: 'booking', how: '公式サイトまたは往復はがきで申込（受付期間 12/18〜1/8・多数抽選）',
    fee: '3,500円', note: 'エコを意識した野外炊事・野外ゲーム・クラフト',
    phone: '045-811-8444', source: { url: `${kodomoOutdoorSite}/children/482/`, label: 'こども自然公園青少年野外活動センター' },
    booking: kodomoOutdoorBooking,
    registration: { from: '2026-12-18', through: '2027-01-08', label: '申込 12/18〜1/8' },
    dates: [{ date: '2027-02-14' }],
  },
];

export const programsById = new Map(programs.map((program) => [program.id, program]));
