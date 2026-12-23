# CLAUDE.md — machi-map（まちマップ）

このリポジトリは、実際の地図（OpenStreetMap + MapLibre GL JS + 自前WebGL2レイヤー）の上に手描き風のスポットとミニチュア3D建物を重ねて見せる、地域向けまち歩きマップの実装です（現在は「緑園都市のまちマップ」として稼働中）。

## 自分の街バージョンを作りたい場合
ユーザーが「自分の街（〇〇駅）で作って」「このリポジトリをベースに別エリアのマップを作りたい」と依頼した場合は、**必ず `.claude/skills/build-your-town/SKILL.md` を読み込み、Phase 0 から順次進めてください。**

## プロジェクト構造
- `apps/web/`: 住民向けフロントエンド（React + Vite + MapLibre GL JS + WebGL2カスタムレイヤー、PWA）
- `apps/admin/`: ローカル管理ツール＆アイコン位置微調整エディタ（127.0.0.1 専用）
- `workers/public/`: 公開 Cloudflare Worker（静的配信、OGP生成、訂正フォームAPI `reports`・公開配置 `icon_placements` → D1）
- `packages/domain/`: スポット・特集・リリースのスキーマ（Zod）
- `packages/map-style/`: 地図スタイル・ランドマーク／植栽の配置データ
- `data/spots/`, `data/features/`: 公開データの正本
- `assets/source/`: 画風プロンプト（`style_block*.txt`）・基準絵（`refs/`）・承認リスト
- `scripts/`: OSM取得、アセット加工、フォントサブセット、リリース作成、公開前検証（`verify-dist.mjs`）

## よく使うコマンド
```sh
npm ci
npm run dev              # ローカル開発サーバ
npm run typecheck        # 型チェック（web + worker）
npm test                 # 単体テスト
npx tsx scripts/release-prepare.ts --region <your-region>  # データ検証と公開スナップショット生成
npm run build:fonts      # 日本語フォントサブセット再生成
npm run build            # 本番ビルド
npm run verify:dist      # 公開前ゲート（機密・パス漏れ・破損チェック）
```

## 変更時の基本ルール
- テキストやスポットを追加・変更したら `npm run build:fonts` を実行してフォントサブセットを更新する。
- 公開前には `npm run typecheck && npm test && npm run build && npm run verify:dist` をすべて通す。
- 外部公開（`wrangler deploy` 等）はユーザーの明示的な指示・承認を得てから実行する。
- 公開は `npm run publish:release -- "<英語の要約>"`（または `publish:fast`）だけで行い、`wrangler deploy` を直接打たない。コミット済みの状態からしか公開できず、本番の確認と公開リポジトリの更新まで続けて行う。
- 作業途中の変更はブランチに置き、master に未コミットのまま残さない。本番の版は手元の `current.json` ではなく本番 URL で確かめる。
- 公開リポジトリに入れないものは `.publicignore` で管理する。公開リポジトリは手で編集しない。
