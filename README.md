# 緑園都市のまちマップ

緑園都市駅のまわりを、実際の地図(OpenStreetMap)の上に手描き風の小さなお店や公園を並べて見せる、子育て世帯向けのまち歩き地図です。正本の資料は `docs/source/`(要件定義・全体設計・UIモック)、技術判断は `docs/decisions/` にあります。

## AIに読ませて、自分の街のマップを作る

このリポジトリには、**Claude Code / Codex などのAIエージェントが段階的に別エリア版を構築するためのスキル**（`.claude/skills/build-your-town/SKILL.md`）を同梱しています。

1. このリポジトリを clone して、Claude Code や Codex で開きます。
2. 次のように話しかけてみてください（AIが Phase 0 → Phase 6 を順番に進めます）：

```text
.claude/skills/build-your-town/SKILL.md に沿って、〇〇駅周辺のまちマップを作りたいです。まずは Phase 0 から始めてください。
```

- **AIが一気通貫で作る土台（Phase 1〜2・5〜6）**: `config/regions/<your-region>.json` の作成から、OpenFreeMap / OSM ベースの地図表示、公式情報に基づくスポット登録、特集・地域カレンダー、OG生成・検証、Cloudflare Workers 公開まで順次進められます。
- **その街らしく育て上げる仕上げ工程（Phase 3〜4・6）**:
  - **スポット固有の手描きアイコン**: 調査したお店・公園の特徴（看板メニュー、遊具、外観など）をプロンプトに織り込んで統一画風で生成し、目視承認のうえ `npm run build:assets` で透過・影付けまで自動仕上げします（まずは同梱の汎用アイコンで動かす最短ルートも選択可）。
  - **特注3Dランドマーク（任意）**: Blender 環境がある場合、国交省 PLATEAU・国土地理院空中写真・現地写真をもとに街を象徴する建物を数か所作り込めます。
  - **現地目線の微調整**: 座標微調整やスマホ幅でのペルソナ別通しレビュー、定期更新チェックまでスキル内に工程として組み込んでいます。
- **動作要件**: Node.js 22 以上。Python スクリプトを使う場合は `python3 -m pip install -r scripts/requirements.txt` で依存を入れられます。

## 構成

- 住民向けアプリ: `apps/web`(React + Vite + MapLibre GL JS、PWA)
- 公開 Worker: `workers/public`(静的配信、深いリンクの OGP、訂正受付 `reports` と公開配置 `icon_placements` の2テーブル)。**管理用の経路は持ちません。**
- 管理ツール: `apps/admin`(127.0.0.1 専用。確認待ちの差分→承認、公開履歴→ロールバック)
- データの正本: `data/spots/*.json` と `data/features/*.json`(git 管理。Zod で検証)
- 素材: `assets/source`(生成原本とプロンプト)→ `assets/public` / `apps/web/public/a`(配信用)、権利台帳 `assets/rights/manifest.json`

## 起動

```sh
npm ci
npm run dev              # http://127.0.0.1:5317/
npm run dev:admin        # http://127.0.0.1:5319/ (このMacからのみ)
npm run dev:worker       # build → ローカルD1にmigration → wrangler dev http://127.0.0.1:8787/
```

`dev` で表示するのは `apps/web/public/releases/current.json` が指す公開版です。

## データの更新手順

1. 取得: `npm run ingest -- --region ryokuentoshi`
   - Overpass を低頻度で使います。失敗しても前回の取得結果は残ります。
   - 前回との差分は `data/staging/osm_diff_<日付>.json` に出ます。
2. 確認: 候補ごとに公式情報を開き、`data/staging/spots_verified.json` に記録します。
   - 記録するのは、名称・位置・営業中の根拠・設備の根拠です。
   - 食べログなどのグルメサイト、Googleマップの口コミは根拠にしません。
3. 絵と位置の割り当て: `data/assign.json`
   - 住所から位置を決めたスポットは「目安」と表示します。
   - 建物内の表示位置は配置資料と手動調整を反映します。
4. 取込: `npm run import:staging`
   - 何度実行しても重複しません。内容が変わったスポットだけ版が上がります。
   - 既存スポットの変更は、`npm run dev:admin` の「確認待ち」で項目ごとに承認します。
5. 検証: `npm run validate:data`
6. 公開版の作成: `npm run release:prepare`
   - 権利未承認の素材、根拠のない値、試験用ID、禁止された情報源が1件でもあれば止まります。
   - `current.json` は、全ファイルが揃ったあとで最後に切り替えます。
7. 共有画像: `npm run build:og -- http://127.0.0.1:5318`
   - 地図の画面を撮るため、事前に `npm run build` と `npm -w apps/web run preview` が必要です。
8. 書体: `npm run build:fonts`
   - 公開版に出てくる文字だけに絞った書体を作り直します。

### 地図の絵の位置を調整する

`npm run dev:icon-editor` は、位置編集専用の画面をローカル（`http://127.0.0.1:5329`）で起動します。`EDITOR_PUBLIC_ORIGIN` に公開マップの URL（省略時はローカルの `http://127.0.0.1:8787`）を指定すれば、特別なツールなしで自分の PC のブラウザからそのまま位置調整できます（プロキシ経由のアクセスは既定で拒否されます）。

任意でスマホなど別端末からアクセスしたい場合のみ、Tailscale Serve を併用して `EDITOR_ORIGIN`（HTTPS オリジン）と `EDITOR_TAILSCALE_LOGIN`（許可するログイン名）を設定できます。

スポットを検索し、地図上で絵の位置を選んだ後、地盤高・2階・3階を選びます。「本番に反映」で保存した配置は、公開マップを開き直すと反映されます。案内先の住所・経路座標はスポットの原データを使います。公開側は現在掲載中のスポットの配置を読み取り専用で配信します。

## 素材(イラスト)

背景の戸建て17種と集合住宅6種は、クリスマスモードで庭木や建物の飾りまで描き込んだ水彩画に切り替わります。[原画の対応表と冬版の書き出し手順](assets/source/ryokuen-watercolor/README.md)を参照してください。

- 生成: 任意の画像生成AIに `assets/source/style_block*.txt` と基準絵 `assets/source/refs/base_cake.png` を渡して1枚ずつ作ります（生成画像は `assets/source/gen/<asset-id>/` に配置）。
- 仕上げ: `npm run build:assets`
  - マゼンタの背景を抜き、512px のキャンバスの底辺中央に置いて、影を付けます。
  - 配信用の WebP(内容のハッシュを含むファイル名)と権利台帳を出力します。
- 承認: 目で見て合格した素材の ID と日付を `assets/source/approved.json` に入れます。未承認の素材は公開版に入りません。
- 一般の樹木は、OSM の緑地や住宅地に配置した装飾です。四季の径の並木・交差部は現地観察に基づく樹種を表示し、幹の位置や並木の本数は地図用に概略化しています。立体交差と出典は `packages/map-style/shiki-corridor.json` に記録しています。電車は装飾です。
- 住宅の絵は、駅周辺の OSM 建物データと Geofabrik の関東版から切り出した `data/raw/osm/scenery_20261205.json` を使って配置します。用途の記録がない小規模な建物も、住宅道路沿いなら街並みの絵に使います。再生成は `python3 -I scripts/build_houses.py data/raw/osm/buildings_20261202.json apps/web/public/data/houses.geojson` を NumPy、Pillow、SciPy が入った環境で実行します。そのあと `npm run build:scenery` で住宅のベクトルタイルと配信用の樹木データを生成します。
- サン・ステージ緑園都市の遊具・水景・入口植栽は `packages/map-style/sunstage-grounds.json`、管理棟と業務スーパーの建物は `packages/map-style/scenery-landmarks.json` に出典を記録しています。駅周辺のフロア案内から置いた店の絵の位置は `data/floors.json` の `displayAnchor`、道案内は各スポットの位置データを使います。
- サン・ステージ内で目立つ大きな木は航空写真と敷地・建物の外形を照合して配置しています。概略の樹冠位置・直径と出典は `packages/map-style/sunstage-trees.json` に記録しています。
- 緑園都市駅の両ロータリーの植栽は `packages/map-style/station-trees.json` に、緑園稲荷谷公園南の街路樹は `packages/map-style/inaridani-street-trees.json` に出典と配置の根拠を記録しています。

## テスト

```sh
npm run typecheck
npm test                  # unit: スキーマ/公開ルール/訂正API/OGP/管理ツール
npx playwright test       # e2e: T01〜T11・T18(Chromium 360/390/430/1280, WebKit 390)
```

結果の証跡は `docs/verification/` に置きます。

## 公開・ロールバック(本人の承認が必要)

Cloudflare Workers への公開・ロールバックは、本人の承認なしには行いません。

- **公開:**
  - Cloudflare に新しい Worker `ryokuen-machi-map` と D1 データベース `ryokuen-machi-map-reports` を作ります。
  - `wrangler d1 create`、`wrangler.jsonc` の `database_id` の書き換え、`wrangler d1 migrations apply --remote`、`npm run build && wrangler deploy` の順です。
  - 既存の Worker・ドメイン・設定は変更しません。
- **2回目以降の公開:** `npm run publish:release -- "<公開リポジトリ用の英語の要約>"`(データ更新なしは `publish:fast`)。
  - コミットしていない変更があると止まります。作業途中のものはブランチに置き、master は本番に出せる状態に保ちます。
  - 公開スナップショット・共有カード・フォントは自動でコミットし、公開後に `deploy-<日時>` のタグを付けます。
  - `.publish.local`(コミットしない)に `PUBLISH_ORIGIN` を書くと、公開後に本番の版とプログラムが今回のビルドと同じかを確かめます。
  - `PUBLIC_REPO` を書くと、`scripts/export-public.sh` が `.publicignore` に書いたもの以外を公開リポジトリへ写し、`database_id` を仮の値にしてプッシュします。公開リポジトリは手で直さず、本番も公開リポジトリからは出しません。
  - 中身の確認だけなら `bash scripts/publish.sh --dry-run fast` です(コミット・公開・プッシュはしません)。
- **ロールバック:**
  - 公開済み: `wrangler versions list` → `wrangler rollback <version-id>` で、Worker と公開版のデータを同時に戻します。
  - ローカル: 管理ツールの「公開履歴」から、既存の完全な版に戻せます。
  - 撤回した版(`data/releases/<id>/WITHDRAWN`)は戻せません。
- **緊急の掲載停止:**
  1. 該当スポットの `publishState` を `withdrawn` にします。
  2. `release:prepare` を実行し、`apps/web/public/releases/` と `apps/web/public/og/` から停止前の旧版ディレクトリを削除してから再ビルド・デプロイします（旧版URLからの再取得を防ぎます）。
  3. ローカル履歴のロールバック抑止のため、停止前の `data/releases/<id>/` に `WITHDRAWN` を置きます。
  - 利用者の端末に残ったキャッシュは回収できません。

## ライセンス

| 対象 | ライセンス・扱い |
|---|---|
| 地図データ | © OpenStreetMap contributors(ODbL)。位置情報の一部も OSM 由来で、`/about` と `release.json` に出典を示しています |
| 地図タイル | OpenFreeMap / OpenMapTiles |
| 書体 | Zen Maru Gothic(SIL OFL 1.1、`apps/web/public/fonts/OFL.txt`) |
| イラスト | 本プロジェクトのために生成したもの。台帳は `assets/rights/manifest.json` |
