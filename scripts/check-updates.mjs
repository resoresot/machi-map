#!/usr/bin/env node
/**
 * Monthly / weekly low-effort update checker for 緑園都市のまちマップ.
 * 1. Fetches unread user reports from Cloudflare D1 (REPORTS_DB).
 * 2. Checks the 4 fixed local parenting event sources for new newsletters/posts/PDFs.
 * 3. With --urls, checks HTTP liveness of published spot officialUrls (flags 404/410/errors).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATE_PATH = join(ROOT, 'data/staging/update_check_state.json');
const PROGRAMS_PATH = join(ROOT, 'apps/web/src/parenting/programs.ts');
const CHECK_URLS = process.argv.includes('--urls');
const STAMP_DATE = process.argv.includes('--stamp');
const SAVE_STATE = !process.argv.includes('--no-save');

function jstDate() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const EVENT_SOURCES = [
  {
    id: 'pikkoro',
    name: 'ピッコロひろば（ピッコロ通信）',
    url: 'https://www.pikkoro-hiroba.com/',
    pattern: /href="([^"]*(?:ピッコロ通信|%E3%83%94%E3%83%83%E3%82%B3%E3%83%AD|202\d)[^"]*)"/gi,
  },
  {
    id: 'shinbashi',
    name: '新橋コミュニティハウス（新橋コミハニュース）',
    url: 'https://nakagawa-com.net/shinbashi/magazine/',
    pattern: /href="(https:\/\/nakagawa-com\.net\/shinbashi\/magazine\/[^"]+)"/gi,
  },
  {
    id: 'kodomo-outdoor',
    name: 'こども自然公園青少年野外活動センター',
    url: 'https://yokohama-sport.jp/kodomo-yc-ysa/',
    pattern: /href="(https:\/\/yokohama-sport\.jp\/kodomo-yc-ysa\/information\/\d+\/)"/gi,
  },
  {
    id: 'izumi-kosodate',
    name: '横浜市泉区 子育て支援（ぺんぎん・赤ちゃん教室等）',
    url: 'https://www.city.yokohama.lg.jp/izumi/kosodate_kyoiku/kosodateshien/kosodate-sou.html',
    pattern: /href="([^"]*\.files\/[^"]+\.pdf)"/gi,
  },
];

function loadState() {
  if (!existsSync(STATE_PATH)) return { sources: {}, checkedAt: null };
  try { return JSON.parse(readFileSync(STATE_PATH, 'utf8')); }
  catch { return { sources: {}, checkedAt: null }; }
}

function checkReports() {
  console.log('\n=== 1. 未確認の訂正・掲載リクエスト（D1 REPORTS_DB） ===');
  try {
    const out = execFileSync(
      'npm',
      [
        '-w', 'workers/public', 'exec', '--', 'wrangler', 'd1', 'execute',
        'ryokuen-machi-map-reports', '--remote', '--json', '--command',
        "SELECT id, spot_id, kind, message, received_at FROM reports WHERE state = 'new' ORDER BY received_at DESC LIMIT 20",
      ],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const parsed = JSON.parse(out);
    const rows = parsed?.[0]?.results ?? [];
    if (!rows.length) {
      console.log('未確認のレポートはありません（0件）');
      return;
    }
    console.log(`未確認レポート: ${rows.length}件`);
    for (const r of rows) {
      console.log(`- [${r.received_at?.slice(0, 10)}] (${r.kind}) ${r.spot_id ?? '全体'}: ${r.message}`);
    }
  } catch (err) {
    console.log('D1取得をスキップしました（オフラインまたは認証未設定）:', err.message.split('\n')[0]);
  }
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'curl/8.0 (ryokuen-machi-map update-check)' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function checkEventSources(prev) {
  console.log('\n=== 2. 子育てイベント固定4ソースの新着チェック ===');
  const nextSources = { ...(prev.sources ?? {}) };
  let changes = 0;
  let errors = 0;

  for (const src of EVENT_SOURCES) {
    try {
      const html = await fetchText(src.url);
      const found = [...new Set([...html.matchAll(src.pattern)].map((m) => m[1]))].slice(0, 15);
      const oldList = prev.sources?.[src.id] ?? null;
      if (!oldList) {
        console.log(`- [初回記録] ${src.name}: ${found.length}件のリンクを記録`);
      } else {
        const added = found.filter((u) => !oldList.includes(u));
        if (added.length) {
          changes += added.length;
          console.log(`- [新着 ${added.length}件] ${src.name}`);
          for (const u of added) console.log(`    + ${u}`);
        } else {
          console.log(`- [変化なし] ${src.name}`);
        }
      }
      nextSources[src.id] = found;
    } catch (err) {
      errors += 1;
      console.log(`- [取得エラー] ${src.name}: ${err.message}`);
    }
  }

  const today = jstDate();
  if (SAVE_STATE) {
    mkdirSync(dirname(STATE_PATH), { recursive: true });
    writeFileSync(STATE_PATH, JSON.stringify({ checkedAt: new Date().toISOString(), checkedDateJst: today, sources: nextSources }, null, 2) + '\n');
  }
  if (STAMP_DATE && errors === 0 && changes === 0 && existsSync(PROGRAMS_PATH)) {
    const src = readFileSync(PROGRAMS_PATH, 'utf8');
    const updated = src.replace(
      /export const PARENTING_CHECKED_AT = '\d{4}-\d{2}-\d{2}';/,
      `export const PARENTING_CHECKED_AT = '${today}';`,
    );
    if (updated !== src) {
      writeFileSync(PROGRAMS_PATH, updated);
      console.log(`確認日を更新しました: PARENTING_CHECKED_AT = '${today}'`);
    } else {
      console.log(`確認日は最新です: PARENTING_CHECKED_AT = '${today}'`);
    }
  } else if (STAMP_DATE && (errors > 0 || changes > 0)) {
    console.log(`確認日の自動更新を保留しました（新着 ${changes}件 / エラー ${errors}件 — 内容反映後に更新してください）`);
  }
  if (prev.checkedAt) {
    console.log(`（前回チェック: ${prev.checkedAt.slice(0, 10)} / 新着合計: ${changes}件）`);
  }
}

async function checkSpotUrls() {
  console.log('\n=== 3. 公開スポット公式URLの死活チェック（404/エラーのみ表示） ===');
  const dir = join(ROOT, 'data/spots');
  const spots = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).spot)
    .filter((s) => s.publishState === 'published' && s.officialUrl?.value);

  const issues = [];
  const queue = [...spots];
  const worker = async () => {
    while (queue.length) {
      const s = queue.shift();
      const url = s.officialUrl.value;
      try {
        let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'curl/8.0' } });
        if (res.status === 405 || res.status === 403) {
          res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'curl/8.0' } });
        }
        if (res.status === 404 || res.status === 410 || res.status >= 500) {
          issues.push(`${s.name.value} (${s.id}): HTTP ${res.status} — ${url}`);
        }
      } catch (err) {
        issues.push(`${s.name.value} (${s.id}): ${err.name === 'TimeoutError' ? 'タイムアウト' : err.message} — ${url}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`確認対象: ${spots.length}件 / 要確認: ${issues.length}件`);
  for (const line of issues) console.log(`- ${line}`);
}

const state = loadState();
checkReports();
await checkEventSources(state);
if (CHECK_URLS) await checkSpotUrls();
