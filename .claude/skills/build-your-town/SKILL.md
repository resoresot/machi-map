---
name: build-your-town
description: このリポジトリ（緑園都市のまちマップ）をベースに、指定された駅・エリア版のミニチュアまち歩きマップを段階的に構築・検証・公開するためのワークフロー。ユーザーが「自分の街で作りたい」「〇〇駅版を作って」と依頼したときに使う。
---

# Build Your Town — 自分の街のミニチュアまちマップを作る

このスキルは、`machi-aruki` の仕組みをそのまま活かして、**別の駅・エリアのまちマップを近い完成度まで順次仕上げる**ための手順書です。
一気に全部を作り替えると破綻しやすいため、**Phase 0 → Phase 6 を1段階ずつ確認しながら進めます。**

---

## Phase 0: 対象エリアと環境の確認（最初に3つだけ聞く）

着手前に、ユーザーへ次の3点を確認します（回答が揃っていればすぐ Phase 1 へ）。

1. **対象の駅・エリア名と中心範囲**（例：「〇〇駅を中心に徒歩15分圏内」）
2. **主な利用者と切り口**（例：「子連れのお出かけ・公園・おやつ」「休日のカフェ散歩」など）
3. **使える制作ツール**
   - **2Dイラスト生成**: ① 同梱の汎用カテゴリアイコンを流用（ツール不要・最短） / ② 画像生成APIやMCPで自動生成 / ③ Web版ChatGPT・Gemini等で生成して `assets/source/` に配置
   - **3Dランドマーク（任意）**: ① 標準のMapLibre地図＋OSMベースのみ（ツール不要） / ② Blender（または Blender MCP）で駅舎や象徴的な建物を作り込む

---

## Phase 1: 土台の差し替えと最小起動（まず自分の駅を映す）

最初に「自分の駅が中心に表示され、スポットが数件ピン表示される最小構成」を動かします。

### 1-1. 地域設定ファイルを作成する
- `config/regions/ryokuentoshi.json` をコピーして `config/regions/<your-region>.json` を作り、`id`・`name`・`center`（`[lng, lat]`）・`sourceBounds`・`camera` を新しい駅に書き換える。
- `apps/web/index.html`、`apps/web/public/manifest.webmanifest`、`apps/web/src/App.tsx`（ブランド名・シェア文言・`localStorage` キー）、`apps/web/src/screens/Screens.tsx`（駅名文言・「つくった人」プロフィール）、`workers/public/src/index.ts` のサイトタイトル・説明文・出典表記を自分の街向けに変更する。

### 1-2. 緑園都市固有の装飾レイヤーを外す
緑園都市専用の3D装飾・固有データは、`apps/web/src/map/MapView.tsx` と `apps/web/src/map/building-mesh.ts` から読み込まれています。別タウンの Phase 1 では描画を無効化し、OpenFreeMap / OSM ベースの標準地図＋スポットピンでエラーなく動く最小構成にします（`scripts/release-prepare.ts` がインポートする `HOUSE_ASSET_IDS` / `SCENERY_IDS` / `WINTER_*` のエクスポート名自体は空配列で残しておくとビルドが壊れません）：
- `apps/web/src/map/building-mesh.ts` / `ryokuentoshi-station.ts` / `shiki-structures.ts` / `station-buildings.ts` / `rail.ts` / `spot-anchors.ts`
- `packages/map-style/sunstage*.json`、`shiki-corridor.json`、`campus-*.json`、`station-*.json`、`inaridani-street-trees.json`、`nursery-yards.json`、`arterial-street-trees.json`、`scenery-landmarks.json`

### 1-3. 最小3スポットで初回スナップショットを作って起動確認
- `npm run dev` は `apps/web/public/releases/current.json` が指す公開スナップショットを読む仕組みです。
- まず対象駅＋近隣公園など **3スポット** を `regionId: "<your-region>"` で `data/spots/<spot-id>.json` に登録し、次を実行する：
  ```sh
  npx tsx scripts/release-prepare.ts --region <your-region> --preview
  npm run dev
  ```
- **Phase 1 完了条件**: `npm run dev` で自分の駅周辺の地図が開き、新しい地域のスポットだけが表示されること（緑園都市のスポットが混ざらないこと）。

---

## Phase 2: 公式情報に基づくスポット収集と登録

目標：まずは **20〜40スポット**（駅・主要公園・カフェ・パン・スイーツ・ごはん・コンビニ・公共施設）を正確に登録します。

- 候補の洗い出しには `npm run ingest -- --region <your-region>`（OSM Overpass からPOI候補を取得）を活用できる。
- 各施設・店舗・自治体の**公式サイト・公式SNS・現地案内**から名称・住所・営業時間・定休日・子連れ設備（トイレ、おむつ替え台、駐車場、段差なし等）を確認し、`data/spots/<spot-id>.json`（`regionId: "<your-region>"`）を作成する。
- 確認日（`YYYY-MM-DD`）は `Spot` の各ファクト（`name.checkedAt`、`position.checkedAt`、`hours.checkedAt` 等）および `evidence[].checkedAt` に記録する。
- 確認できた設備だけを `yes` / `conditional` で記載し、未確認項目は無理に埋めない。
- **Phase 2 完了条件**: `npx tsx scripts/release-prepare.ts --region <your-region>` がエラー0で通ること。

---

## Phase 3: 手描きイラスト（2Dアイコン）の整備

まずは同梱の汎用アイコンで全体を動かしたうえで、**その街らしさを出すために「スポットごとの特徴を映した専用アイコン」へ育てていきます。**

### 専用アイコンの作り方（特徴抽出 → 統一画風生成 → 目視承認）
1. **特徴を1〜2個に絞って抽出する**: Phase 2 で調べた公式情報・現地写真から、そのお店や公園を象徴するモチーフを拾う（例：看板メニュー、特徴的な遊具、外観の屋根や看板の色など）。
2. **画風を揃えてプロンプトを組む**: `assets/source/style_block.txt`（または `style_block_v3.txt`）の画風指定と基準絵（`assets/source/refs/base_cake.png`）に、抽出した特徴を1〜2文で足して生成する。
3. **カタログ登録＋目視承認＋自動仕上げ**:
   - 生成画像を `assets/source/gen/<asset-id>/` に保存し、`scripts/build_assets.py` が参照するカタログJSONへ新規アセットIDを登録する。
   - 合格したIDを `assets/source/approved.json` に追記してから `npm run build:assets` を実行する（背景透過・512px整列・影付け・WebP化・権利台帳更新を自動処理。`build_assets.py` は macOS / Linux 環境向け）。

### 環境別の進め方（Phase 0 で確認したツールに合わせる）
- **ルートA（最短・ツール不要）**: 同梱の汎用カテゴリアイコン（`shop.cafe.v4`、`shop.bakery.v4`、`shop.cake.v4`、`shop.food.yo.v4`、`park.play.v1`、`shop.convenience.v4`、`shop.grocery.v4` 等）をそのまま `mapAssetId` に割り当てる。
- **ルートB（画像生成API / MCP あり）**: 上記の手順でAIが1枚ずつ自動生成 → ユーザーが目視承認 → `npm run build:assets`。
- **ルートC（Web版の画像生成AIのみ）**: AIがスポットごとの特徴を織り込んだプロンプト一覧を出力 → ユーザーが生成画像を `assets/source/gen/<asset-id>/` に配置 → `npm run build:assets`。

---

## Phase 4: 街ならではの3Dランドマーク（任意・Blender環境がある場合）

標準の地図表示だけでも十分ミニチュア感が出ますが、Blender（または Blender MCP）がある環境では、**駅舎や街を象徴する建物・公園1〜3か所**を作り込むと一気にその街らしさが出ます。

- **参照する正統なデータソース**:
  - **国土交通省 PLATEAU（3D都市モデル）**: 対象自治体の公開データセット（ライセンス条件を各データセットで確認のうえ出典明記）から正確な建物外形・高さ・屋根形状を取り込み、ミニチュア調にデフォルメ・軽量化する。
  - **国土地理院の空中写真（地理院タイル `seamlessphoto`）**: 屋根形状・広場・並木配置の照合に利用（出典を `/about` に明記）。
  - **OpenStreetMap（ODbL）** および **自分で現地撮影した写真**。
- 作成したモデルはローポリ・軽量化し、既存の自前 WebGL2 レイヤー（`apps/web/src/map/buildings-layer.ts` / `building-mesh.ts`）に組み込むか、必要に応じて MapLibre の `fill-extrusion` レイヤーで表示する。

---

## Phase 5: 特集記事・地域カレンダーの作成

スポットが揃ったら、その街を歩きたくなる「切り口」を作ります。

- **特集（`data/features/*.json` ＋ `apps/web/src/screens/FeatureGuide.tsx` / `ScenicFeature.tsx`）**:
  - `regionId: "<your-region>"` で2〜4本作成（例：「定番の散歩コース」「目的別の公園えらび」「気分で選ぶおやつ」「街の絶景スポット」）。
  - 散歩コース以外は無理にコース化せず、目的・気分ごとのカテゴリガイドにすると使いやすい。
- **子育て・地域イベントカレンダー（`apps/web/src/parenting/programs.ts`）**:
  - 地域の自治体・保育園・子育て支援拠点・地区センターの公式予定表から転記し、`PARENTING_CHECKED_AT` に確認日を記録する。
  - 子育てカレンダーを使わないテーマの街マップなら、ボトムナビから外すか「イベント」タブに差し替えてよい。
- 最後に `npm run build:fonts` で、自分の街の漢字を含めた日本語サブセットフォントを再生成する。

---

## Phase 6: 現地目線の仕上げ・品質点検・本番公開

AIが自動構築した土台を、**地元の人の目線で数往復チューニングする仕上げ工程**を通すことで、実用レベルまで引き上げます。

1. **現地目線の仕上げ工程（人間とAIの往復）**:
   - **ピンの位置微調整**: 公開前は `data/spots/<id>.json` の座標を調整（公開後も `EDITOR_PUBLIC_ORIGIN=https://<your-map> npm run dev:icon-editor` でローカル `http://127.0.0.1:5329` からドラッグ微調整可能）。
   - **現地ならではの情報・写真の反映**: ネットに載っていない絶景の立ち位置、園庭開放の掲示板情報、実際に歩いて気づいた段差・トイレ補足などを反映する。
   - **別視点での通しチェック**: スマホ幅（360〜390px）で「初めて来た人」「子連れ」などのペルソナを想定して全機能を操作し、文字切れ・重なり・表記ゆれ・データの矛盾を洗い出して直す。
2. **リリース生成・OG画像生成・自動検証**:
   - `tests/unit/` には緑園都市版の回帰テストも含まれるため、別駅版では `tests/unit/worker.test.ts` 等の期待タイトルを自分の街に合わせて更新したうえでテストを実行する。
   ```sh
   npm run typecheck
   npm test
   npx tsx scripts/release-prepare.ts --region <your-region>
   npm run build:fonts
   npm run build
   # 初回マシンでは Playwright 用 Chromium を導入してから OG 画像を生成
   npx playwright install chromium
   # 別ターミナルでプレビューを起動してからOG画像を生成
   npm -w apps/web run preview -- --port 5318
   npm run build:og -- http://127.0.0.1:5318
   npm run build
   npm run verify:dist
   ```
   - 過去バージョンのフォルダ（`apps/web/public/releases/` や `apps/web/public/og/` の旧リリース）は、公開前に現行リリースだけを残して整理しておく。
3. **Cloudflare Workers 公開と継続運用（ユーザー承認のうえ実行）**:
   - `workers/public/wrangler.jsonc` の `name` と D1 データベース名・`database_id` を自分のプロジェクト用に変更する。
   - 初回セットアップとデプロイ：
     ```sh
     npm -w workers/public exec -- wrangler d1 create <your-db-name>
     npm -w workers/public run db:migrate:remote
     npm -w workers/public exec -- wrangler deploy
     ```
   - 公開後の確認：
     - `/api/v1/current` が HTTP 200 で自分の `regionId` と最新 `releaseId` を返すこと
     - `/`・`/list`・`/about` に自分の街名が表示され、セキュリティヘッダー（CSP / X-Frame-Options 等）が付与されていること
   - 公開後の情報鮮度維持には、`scripts/check-updates.mjs` の D1 名と監視URLを自分の街向けに差し替えて使う。
