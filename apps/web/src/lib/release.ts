import { IconPlacement, Manifest, Release, type Release as ReleaseT } from '@machi/domain';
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
  const placements = fetch(`${base}/api/v1/icon-placements`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then(async (response) => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return [];
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) return [];
      return rows.flatMap((row) => {
        const result = IconPlacement.safeParse(row);
        return result.success ? [result.data] : [];
      });
    }).catch(() => []);
  try {
    const mr = await fetch(`${base}/releases/current.json`, { cache: 'no-cache' });
    if (!mr.ok) throw new Error(`manifest ${mr.status}`);
    const manifest = Manifest.parse(await mr.json());
    const sr = await fetch(`${base}/${manifest.snapshotPath}`);
    if (!sr.ok) throw new Error(`snapshot ${sr.status}`);
    const buf = await sr.arrayBuffer();
    if ((await sha256Hex(buf)) !== manifest.snapshotSha256) throw new Error('snapshot hash mismatch');
    const release = Release.parse(JSON.parse(new TextDecoder().decode(buf)));
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(release)); } catch { /* storage full/private */ }
    return { release: { ...release, iconPlacements: await placements }, fromCache: false, publishedAt: release.publishedAt };
  } catch (e) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const release = Release.parse(JSON.parse(raw));
        return { release, fromCache: true, publishedAt: release.publishedAt };
      }
    } catch { /* corrupt cache: ignore */ }
    throw e;
  }
}
