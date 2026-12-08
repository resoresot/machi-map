# AGENTS.md — machi-aruki（まち歩きマップ）

このリポジトリを開くすべてのAIエージェント（Codex / Claude Code 等）向けの基本ガイドです。

## 自分の街バージョンを作るとき
ユーザーから「自分の街で作って」「〇〇駅版に作り替えて」といった依頼があった場合は、**`.claude/skills/build-your-town/SKILL.md`** を最初に読み、記載された Phase 0 → Phase 6 の手順に沿って段階的に作業してください。

## プロジェクト構成と検証
詳細なディレクトリ構成・コマンド・基本ルールは `CLAUDE.md` および `README.md` を参照してください。
変更後は `npm run typecheck && npm test && npm run build && npm run verify:dist` で検証してから完了報告を行ってください。
