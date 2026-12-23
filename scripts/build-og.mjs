// build:og — renders share cards (1200×630) for every published spot and feature of the current
// release, from our own HTML/CSS (no map canvas capture → no CORS/WebGL issues), plus /og/default.png
// from a real screenshot of the running app (attribution visible). usage: node scripts/build-og.mjs [appUrl]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PUB = join(ROOT, 'apps/web/public');
const cur = JSON.parse(readFileSync(join(PUB, 'releases/current.json'), 'utf8'));
const rel = JSON.parse(readFileSync(join(PUB, cur.snapshotPath), 'utf8'));
const out = join(PUB, 'og', rel.releaseId);
mkdirSync(out, { recursive: true });
const asset = (id) => rel.assets.find((a) => a.id === id);
const appUrl = process.argv[2];
if (!appUrl) { console.error('usage: node scripts/build-og.mjs <running app url, e.g. http://127.0.0.1:5318>'); process.exit(2); }
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
/** Embed local public files directly as data URIs so setContent never produces broken images. */
const dataUri = (publicPath) => {
  const full = join(PUB, publicPath.replace(/^\//, ''));
  const mime = MIME[extname(full).toLowerCase()] ?? 'application/octet-stream';
  return `data:${mime};base64,${readFileSync(full).toString('base64')}`;
};
const fileUri = (full) => `data:${MIME[extname(full).toLowerCase()]};base64,${readFileSync(full).toString('base64')}`;
// Pick the same ordinary artwork the app shows (apps/web/src/lib/assets.ts): the per-spot binding,
// then a repainted normal facade, then the release asset, then the sprite master outside the release.
const ordinaryBySpot = JSON.parse(readFileSync(join(ROOT, 'apps/web/src/lib/shop-art/ordinary-by-spot.json'), 'utf8'));
const spotArt = (s) => {
  const id = ordinaryBySpot[s.id] ?? s.mapAssetId;
  const facade = join(ROOT, 'apps/web/src/lib/shop-art', `${id}.normal.webp`);
  if (existsSync(facade)) return fileUri(facade);
  if (asset(id)) return dataUri(asset(id).detailUrl);
  const master = join(ROOT, 'assets/public/sprites', `${id}.png`);
  if (existsSync(master)) return fileUri(master);
  return asset(s.mapAssetId) ? dataUri(asset(s.mapAssetId).detailUrl) : null;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const font = dataUri('/fonts/ZenMaruGothic-Bold.subset.woff2');
const fontM = dataUri('/fonts/ZenMaruGothic-Medium.subset.woff2');
const paperTex = dataUri('/tex/paper.webp');
const CAT = { cake: 'ケーキ・焼き菓子', bakery: 'パン', cafe: 'カフェ', food: 'ごはん', park: '公園', walk: '散歩道', station: '駅', grocery: 'スーパー', convenience: 'コンビニ', pharmacy: 'ドラッグストア', shop: 'お店', public: '公共施設', toilet: 'トイレ', other: 'スポット' };

const card = ({ kicker, title, note, imgs, cover }) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Z;font-weight:700;src:url(${font})}@font-face{font-family:Z;font-weight:500;src:url(${fontM})}
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;font-family:Z,sans-serif;color:#503B2C;background:linear-gradient(180deg,#E3F1F7 0%,#F3F7EC 45%,#FFF9F1 100%);position:relative;overflow:hidden}
.paper{position:absolute;inset:0;background:url(${paperTex});mix-blend-mode:multiply;opacity:.5}
.awning{position:absolute;top:0;left:0;right:0;height:34px;background:repeating-linear-gradient(90deg,#F3A7AE 0 40px,#FFFDF8 40px 80px);-webkit-mask:radial-gradient(20px 14px at 20px 20px,#000 98%,transparent 100%) 0 14px/40px 20px repeat-x,linear-gradient(#000,#000) 0 0/100% 20px no-repeat}
.ground{position:absolute;left:-40px;right:-40px;bottom:-60px;height:230px;border-radius:50%;background:#DCEAC2}
.txt{position:absolute;left:70px;top:96px;width:560px}
.kicker{font-size:28px;color:#C24F57;font-weight:700}.title{font-size:${title.length > 14 ? 54 : 66}px;font-weight:700;line-height:1.2;margin:10px 0 18px;text-shadow:0 3px 0 #fff}
.note{display:inline-block;font-size:30px;font-weight:700;background:#FDE6E6;border-radius:30px 30px 30px 8px;padding:12px 24px;max-width:560px;line-height:1.4}
.imgs{position:absolute;right:40px;bottom:40px;width:520px;height:460px;display:flex;align-items:flex-end;justify-content:center}
.imgs img{width:${imgs.length > 1 ? 250 : 450}px;max-height:440px;object-fit:contain;margin:0 -30px;filter:drop-shadow(0 6px 6px rgba(84,61,33,.15))}
.cover{position:absolute;right:50px;top:70px;width:520px;height:347px;border-radius:30px;object-fit:cover;border:8px solid #fff;box-shadow:0 10px 24px rgba(84,61,33,.18)}
.brand{position:absolute;left:70px;bottom:46px;font-size:30px;font-weight:700;display:flex;align-items:center;gap:10px}
.brand small{font-size:18px;color:#6E5F53;font-weight:500}
.credit{position:absolute;right:24px;bottom:12px;font-size:15px;color:#6E5F53;font-weight:500}
</style></head><body><div class="ground"></div><div class="paper"></div><div class="awning"></div>
<div class="txt"><div class="kicker">${esc(kicker)}</div><div class="title">${esc(title)}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}</div>
${cover ? `<img class="cover" src="${cover}">` : `<div class="imgs">${imgs.map((u) => `<img src="${u}">`).join('')}</div>`}
<div class="brand"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round"><path d="M12 21v-8" stroke="#5E8A4A"/><path d="M12 13c0-4 2.5-6.5 7-6.5 0 4.3-2.6 6.5-7 6.5z" fill="#9CC37E" stroke="#5E8A4A"/><path d="M12 15.5c0-3.3-2-5.3-5.6-5.3 0 3.5 2.1 5.3 5.6 5.3z" fill="#B7D79A" stroke="#5E8A4A"/></svg>${esc(rel.region.name)}のまちマップ<small>イラストはイメージです</small></div>
</body></html>`;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
let n = 0;
const assertImagesLoaded = async (label) => {
  const broken = await p.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).length);
  if (broken > 0) throw new Error(`OG card ${label} has ${broken} broken image(s)`);
};
for (const s of rel.spots) {
  const art = spotArt(s);
  await p.setContent(card({ kicker: CAT[s.category] ?? 'スポット', title: s.name, note: s.shortNote, imgs: art ? [art] : [] }), { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await assertImagesLoaded(`s-${s.id}`);
  await p.screenshot({ path: join(out, `s-${s.id}.png`) }); n++;
}
for (const f of rel.features) {
  const a = asset(f.assetId);
  const imgs = f.spotIds.slice(0, 2).map((id) => { const s = rel.spots.find((x) => x.id === id); return s ? spotArt(s) : null; }).filter(Boolean);
  await p.setContent(card({ kicker: `特集・${f.kicker}`, title: f.title, note: `${f.spotIds.length}か所をまとめました`, imgs, cover: a ? dataUri(a.detailUrl) : null }), { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await assertImagesLoaded(`f-${f.id}`);
  await p.screenshot({ path: join(out, `f-${f.id}.png`) }); n++;
}
// default OG: capture the real initial map (desktop layout) once tiles & sprites have settled
{
  const q = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await q.goto(`${appUrl}/?capture=1`, { waitUntil: 'domcontentloaded' });
  const [cx, cy] = rel.region.center;
  const stationId = rel.spots
    .filter((s) => s.category === 'station')
    .sort((a, b) => Math.hypot(a.position[0] - cx, a.position[1] - cy) - Math.hypot(b.position[0] - cx, b.position[1] - cy))[0]?.id ?? null;
  const minSpots = Math.min(4, rel.spots.length);
  await q.waitForFunction(({ stationId: sid, minSpots: min }) => {
    const m = window.__map;
    if (!m || !m.loaded()) return false;
    const pictures = [...document.querySelectorAll('[data-map-spot] img')];
    const station = sid ? document.querySelector(`[data-map-spot="${sid}"] img`) : null;
    const loadedCount = pictures.filter((img) => img.complete && img.naturalWidth > 0).length;
    return loadedCount >= min && (!station || (station.complete && station.naturalWidth > 0));
  }, { stationId, minSpots }, { timeout: 25_000 });
  await q.waitForTimeout(1200);
  const defPath = join(PUB, 'og/default.png');
  await q.screenshot({ path: defPath });
  const bytes = statSync(defPath).size;
  if (bytes < 40_000) throw new Error(`default OG looks blank (${bytes} bytes)`);
  n++;
}
await b.close();
console.log(`og images: ${n} → ${out}`);
