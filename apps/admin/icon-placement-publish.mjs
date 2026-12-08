import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const workerDir = fileURLToPath(new URL('../../workers/public/', import.meta.url));
const exec = promisify(execFile);
const idPattern = /^[a-z0-9-]{1,80}$/;
const snapshotPattern = /^releases\/[a-z0-9-]+\/release\.json$/;
const validPoint = (p) => p && Number.isFinite(p.lon) && p.lon >= 122 && p.lon <= 154
  && Number.isFinite(p.lat) && p.lat >= 20 && p.lat <= 46 && [0, 2, 3].includes(p.level);

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

async function executeD1(statement) {
  const require = createRequire(join(workerDir, 'package.json'));
  const wrangler = join(dirname(require.resolve('wrangler/package.json')), 'bin/wrangler.js');
  const { stdout } = await exec(process.execPath, [wrangler, 'd1', 'execute', 'REPORTS_DB', '--remote', '--json', '--command', statement],
    { cwd: workerDir, timeout: 25000, maxBuffer: 1024 * 1024 });
  const [result] = JSON.parse(stdout);
  if (!result?.success || !Array.isArray(result.results)) throw new Error('D1 result unavailable');
  return result.results;
}

export function createPlacementPublisher({
  origin = process.env.EDITOR_PUBLIC_ORIGIN || 'http://127.0.0.1:8787',
  execute = executeD1,
  request = fetch,
} = {}) {
  const site = new URL(origin).origin;
  async function getJson(path) {
    try {
      const response = await request(new URL(path, site), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6500) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.json();
    } catch {
      throw problem(502, '本番マップに接続できませんでした。');
    }
  }

  return {
    async readPublishedPlacements() {
      const rows = await getJson('/api/v1/icon-placements');
      if (!Array.isArray(rows) || !rows.every((row) => row && idPattern.test(row.id) && validPoint(row))) {
        throw problem(502, '本番のアイコン位置を読み取れませんでした。');
      }
      return rows;
    },

    async publishPlacement({ id, lon, lat, level, expected } = {}) {
      const removing = level === null;
      if (typeof id !== 'string' || !idPattern.test(id) ||
          (!removing && !validPoint({ lon, lat, level })) ||
          (expected !== null && !validPoint(expected)) || (removing && expected === null)) {
        throw problem(400, 'スポット、座標、高さを確認してください。');
      }
      const manifest = await getJson('/releases/current.json');
      if (!snapshotPattern.test(manifest?.snapshotPath ?? '')) throw problem(502, '本番の掲載版を読み取れませんでした。');
      const release = await getJson('/' + manifest.snapshotPath);
      if (!release?.spots?.some((spot) => spot.id === id)) throw problem(404, 'このスポットは現在公開されていません。');
      const bounds = release.region?.sourceBounds;
      if (!removing && (!Array.isArray(bounds) || bounds.length !== 4 ||
        lon < bounds[0] || lat < bounds[1] || lon > bounds[2] || lat > bounds[3])) {
        throw problem(400, 'まちマップの範囲内で位置を選んでください。');
      }

      // Only constrained identifiers and numbers reach D1. The compare and
      // mutation are one statement, so two editors cannot overwrite silently.
      const where = expected ? `spot_id = '${id}' AND lon = ${expected.lon} AND lat = ${expected.lat} AND level = ${expected.level}` : '';
      const returning = ' RETURNING spot_id AS id, lon, lat, level';
      let statement;
      if (removing) statement = 'DELETE FROM icon_placements WHERE ' + where;
      else if (expected) statement =
        `UPDATE icon_placements SET lon = ${lon}, lat = ${lat}, level = ${level} WHERE ${where}`;
      else statement =
        `INSERT INTO icon_placements (spot_id, lon, lat, level) VALUES ('${id}', ${lon}, ${lat}, ${level}) ON CONFLICT (spot_id) DO NOTHING`;
      let rows;
      try {
        rows = await execute(statement + returning);
      } catch {
        throw problem(502, '公開結果を確認できませんでした。画面を読み直して現在の位置を確認してください。');
      }
      if (!rows.length) throw problem(409, '位置が別の画面で更新されました。読み直してから配置してください。');
      return removing ? null : rows[0];
    },
  };
}

export const { readPublishedPlacements, publishPlacement } = createPlacementPublisher();
