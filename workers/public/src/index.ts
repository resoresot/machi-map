// Public Worker: static assets + deep-link OG + 訂正受付. There is deliberately NO admin route here
// (editing happens in git + the local admin tool; see docs/decisions).
export interface Env {
  ASSETS: Fetcher;
  REPORTS_DB: D1Database;
  SITE_ORIGIN?: string;
  REPORT_SALT?: string;
}

type Manifest = { releaseId: string; snapshotPath: string; snapshotSha256: string };
type PubSpot = { id: string; name: string; shortNote: string | null; description: string | null; category: string };
type PubFeature = { id: string; title: string; summary: string };
type ReleaseLite = { releaseId: string; spots: PubSpot[]; features: PubFeature[] };

const ID_RE = /^[a-z0-9-]{1,80}$/;
const KINDS = new Set(['info', 'amenity', 'closed', 'owner', 'other']);

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'", // MapLibre sets inline styles on markers/canvas
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://tiles.openfreemap.org",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

function withHeaders(res: Response, extra: Record<string, string> = {}): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, ...extra })) r.headers.set(k, v);
  return r;
}
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  withHeaders(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } }));
const err = (status: number, code: string, message: string) => json(status, { error: { code, message, requestId: crypto.randomUUID() } });

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

async function loadRelease(env: Env, origin: string): Promise<ReleaseLite | null> {
  try {
    const m = await env.ASSETS.fetch(new Request(`${origin}/releases/current.json`));
    if (!m.ok) return null;
    const man = (await m.json()) as Manifest;
    if (!/^releases\/[A-Za-z0-9-]+\/release\.json$/.test(man.snapshotPath)) return null;
    const r = await env.ASSETS.fetch(new Request(`${origin}/${man.snapshotPath}`));
    if (!r.ok) return null;
    return (await r.json()) as ReleaseLite;
  } catch { return null; }
}

/** Serve the SPA shell for a deep link with server-side OG tags for public items only. */
async function deepLink(req: Request, env: Env, kind: 's' | 'f' | 'home', id: string): Promise<Response> {
  const url = new URL(req.url);
  const shell = await env.ASSETS.fetch(new Request(`${url.origin}/index.html`));
  const home = kind === 'home';
  const rel = !home && ID_RE.test(id) ? await loadRelease(env, url.origin) : null;
  const item = rel ? (kind === 's' ? rel.spots.find((s) => s.id === id) : rel.features.find((f) => f.id === id)) : undefined;
  const origin = env.SITE_ORIGIN || url.origin;
  let title = '緑園都市のまちマップ';
  let desc = '緑園都市のまちを、小さなミニチュアの地図で。子どもと行けるお店や公園を見つけて、保存・共有できます。';
  let image = `${origin}/og/default.png`;
  if (item && rel) {
    if (kind === 's') { const s = item as PubSpot; title = `${s.name}｜緑園都市のまちマップ`; desc = s.shortNote ? `${s.shortNote}。${s.description ?? ''}` : (s.description ?? desc); }
    else { const f = item as PubFeature; title = `${f.title}｜緑園都市のまちマップ`; desc = f.summary; }
    image = `${origin}/og/${rel.releaseId}/${kind}-${id}.png`;
  }
  const meta = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="緑園都市のまちマップ">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(desc.slice(0, 160))}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta property="og:url" content="${escapeHtml(home ? `${origin}/` : `${origin}/${kind}/${id}`)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...(item || home ? [] : ['<meta name="robots" content="noindex">']),
  ].join('');
  const html = (await shell.text()).replace('</head>', `${meta}</head>`).replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
  return withHeaders(new Response(html, { status: item || home ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } }));
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleReport(req: Request, env: Env, now = new Date()): Promise<Response> {
  const ct = req.headers.get('content-type') ?? '';
  if (!ct.startsWith('application/json')) return err(415, 'unsupported_media_type', 'JSON only');
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return err(403, 'forbidden_origin', 'cross-origin posts are not accepted');
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > 4096) return err(413, 'too_large', 'request too large');
  let body: Record<string, unknown>;
  try { const t = await req.text(); if (t.length > 4096) return err(413, 'too_large', 'request too large'); body = JSON.parse(t); } catch { return err(400, 'bad_json', 'invalid JSON'); }
  if (!body || typeof body !== 'object') return err(400, 'bad_request', 'invalid body');
  // honeypot: bots fill the hidden "website" field → pretend success, store nothing
  if (typeof body.website === 'string' && body.website.trim() !== '') return json(201, { ok: true });
  const spotId = body.spotId == null ? null : String(body.spotId);
  if (spotId !== null && !ID_RE.test(spotId)) return err(400, 'bad_spot', 'invalid spot id');
  const kind = String(body.kind ?? '');
  if (!KINDS.has(kind)) return err(400, 'bad_kind', 'invalid kind');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const chars = [...message].length;
  if (chars < 10 || chars > 500) return err(400, 'bad_length', 'message must be 10–500 characters');
  // rate limit per client (hashed with the date; the raw IP is never stored)
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const day = now.toISOString().slice(0, 10);
  const clientHash = (await sha256Hex(`${day}:${ip}:${env.REPORT_SALT || 'ryokuen'}`)).slice(0, 32);
  const since = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const recent = await env.REPORTS_DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE client_hash = ?1 AND received_at > ?2').bind(clientHash, since).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 3) return err(429, 'rate_limited', 'too many reports, try later');
  const daily = await env.REPORTS_DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE received_at >= ?1').bind(`${day}T00:00:00.000Z`).first<{ n: number }>();
  if ((daily?.n ?? 0) >= 100) return err(429, 'daily_limit', 'daily report limit reached, try tomorrow');
  await env.REPORTS_DB.prepare('INSERT INTO reports (id, spot_id, kind, message, state, client_hash, received_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(crypto.randomUUID(), spotId, kind, message, 'new', clientHash, now.toISOString()).run();
  return json(201, { ok: true });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/api/v1/reports') {
        if (req.method !== 'POST') return err(405, 'method_not_allowed', 'POST only');
        return await handleReport(req, env);
      }
      if (p === '/api/v1/current') {
        const r = await env.ASSETS.fetch(new Request(`${url.origin}/releases/current.json`));
        return withHeaders(r, { 'cache-control': 'public, max-age=60' });
      }
      if (p === '/api/v1/icon-placements') {
        if (req.method !== 'GET') return err(405, 'method_not_allowed', 'GET only');
        const { results } = await env.REPORTS_DB.prepare('SELECT spot_id AS id, lon, lat, level FROM icon_placements ORDER BY spot_id').all<{ id: string; lon: number; lat: number; level: number }>();
        if (!results.length) return json(200, []);
        const release = await loadRelease(env, url.origin);
        if (!release) return err(503, 'snapshot_unavailable', 'current release unavailable');
        const live = new Set(release.spots.map(({ id }) => id));
        return json(200, results.filter(({ id }) => live.has(id)));
      }
      if (p.startsWith('/api/')) return err(404, 'not_found', 'no such endpoint');
      let m = p.match(/^\/s\/([^/]+)\/?$/);
      if (m) return await deepLink(req, env, 's', m[1]);
      m = p.match(/^\/f\/([^/]+)\/?$/);
      if (m) return await deepLink(req, env, 'f', m[1]);
      if (p === '/') return await deepLink(req, env, 'home', '');
      const res = await env.ASSETS.fetch(req);
      const immutable = /^\/(a|fonts|releases\/[A-Za-z0-9-]+)\//.test(p) && !p.endsWith('current.json');
      const extra: Record<string, string> = {};
      if (immutable) extra['cache-control'] = 'public, max-age=31536000, immutable';
      if (p.endsWith('.json')) extra['content-type'] = 'application/json; charset=utf-8';
      return withHeaders(res, extra);
    } catch {
      return err(500, 'internal', 'unexpected error');
    }
  },
} satisfies ExportedHandler<Env>;
