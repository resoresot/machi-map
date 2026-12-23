import { IconPlacement, Manifest, Release, type Release as ReleaseT } from '@machi/domain';
import ryokuen from './ryokuentoshi-placements.json';
import { BASE } from './base';

export type MapRelease = ReleaseT & { iconPlacements?: readonly IconPlacement[] };
export type LoadedRelease = { release: MapRelease; fromCache: boolean; publishedAt: string };
const CACHE_KEY = 'ryokuen:last-release:v1';

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Load current manifest → snapshot, verify sha256 + schema. Falls back to the last complete
 *  release kept in localStorage (never a half-new/half-old mix). */
export async function loadRelease(base = BASE): Promise<LoadedRelease> {
  const releaseKey = base ? `${CACHE_KEY}:${base}` : CACHE_KEY;
  const placements = fetch(`${base}/api/v1/icon-placements`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async (response) => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) return;
      const valid = payload.flatMap((row) => {
        const result = IconPlacement.safeParse(row);
        return result.success ? [result.data] : [];
      });
      const invalidCount = payload.length - valid.length;
      if (invalidCount) console.warn(`[icon-placements] Ignored ${invalidCount} invalid row(s)`);
      if (valid.length || payload.length === 0) return valid;
    }).catch(() => undefined);

  async function complete(release: ReleaseT, fromCache: boolean): Promise<LoadedRelease> {
    const region = release.region.id;
    const key = `${releaseKey}:placements:${region}`;
    let rows = await placements;
    if (rows) {
      try { localStorage.setItem(key, JSON.stringify(rows)); } catch { /* private storage */ }
    } else {
      try { rows = IconPlacement.array().parse(JSON.parse(localStorage.getItem(key) ?? 'null')); }
      catch { rows = region === 'ryokuentoshi' ? IconPlacement.array().parse(ryokuen) : []; }
    }
    return { release: { ...release, iconPlacements: rows }, fromCache, publishedAt: release.publishedAt };
  }
  try {
    const mr = await fetch(`${base}/releases/current.json`, { cache: 'no-cache' });
    if (!mr.ok) throw new Error(`manifest ${mr.status}`);
    const manifest = Manifest.parse(await mr.json());
    const sr = await fetch(`${base}/${manifest.snapshotPath}`);
    if (!sr.ok) throw new Error(`snapshot ${sr.status}`);
    const buf = await sr.arrayBuffer();
    if ((await sha256Hex(buf)) !== manifest.snapshotSha256) throw new Error('snapshot hash mismatch');
    const release = Release.parse(JSON.parse(new TextDecoder().decode(buf)));
    try { localStorage.setItem(releaseKey, JSON.stringify(release)); } catch { /* storage full/private */ }
    return complete(release, false);
  } catch (e) {
    try {
      const raw = localStorage.getItem(releaseKey);
      if (raw) {
        const release = Release.parse(JSON.parse(raw));
        return complete(release, true);
      }
    } catch { /* corrupt cache: ignore */ }
    throw e;
  }
}
