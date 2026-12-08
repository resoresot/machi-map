// Local-only admin tool (F12/J08). Binds to 127.0.0.1 and refuses any other Host/Origin, so it
// cannot be reached from the tailnet or the internet. Editorial truth stays in git-tracked JSON.
//   node apps/admin/server.mjs  →  http://127.0.0.1:5319/
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';

const ROOT = process.env.MACHI_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.ADMIN_PORT ?? 5319);
const HOST = '127.0.0.1';
const CSRF = randomBytes(24).toString('hex');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ID = /^[a-z0-9-]{1,80}$/;
const RID = /^[0-9]{8}-[0-9a-f]{10}(-preview)?$/;
const AUDIT = join(ROOT, 'data/audit.log.jsonl');

function writeAtomic(p, obj) { const t = `${p}.tmp-${process.pid}`; writeFileSync(t, JSON.stringify(obj, null, 1)); renameSync(t, p); }
function audit(action, entity, prev, next, diff) { appendFileSync(AUDIT, JSON.stringify({ at: new Date().toISOString(), actor: 'local-owner', action, entity, previousVersion: prev, nextVersion: next, diff }) + '\n'); }

const FIELDS = ['name', 'address', 'phone', 'officialUrl', 'hours', 'businessState', 'shortNote', 'description'];
function queue() {
  const staging = existsSync(join(ROOT, 'data/staging/spots_verified.json')) ? read(join(ROOT, 'data/staging/spots_verified.json')) : [];
  const items = [];
  for (const s of staging) {
    const p = join(ROOT, 'data/spots', `${s.id}.json`);
    const cur = existsSync(p) ? read(p).spot : null;
    const proposed = { name: s.name, address: s.address, phone: s.phone, officialUrl: s.officialUrl, hours: s.hours?.text ? { text: s.hours.text, closed: s.hours.closed } : null, businessState: s.businessState, shortNote: s.shortNote, description: s.description };
    const changes = [];
    for (const k of FIELDS) {
      const before = cur ? cur[k]?.value ?? null : null;
      const after = proposed[k] ?? null;
      if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ field: k, before, after });
    }
    if (!cur) items.push({ id: s.id, op: 'new', changes, evidence: s.evidence, position: s.position });
    else if (changes.length) items.push({ id: s.id, op: 'update', version: cur.version, changes, evidence: s.evidence, position: s.position, mapAssetId: cur.mapAssetId });
  }
  return items;
}

function decide(body) {
  const { id, decision, expectedVersion, fields } = body;
  if (!ID.test(id ?? '') || !['approve', 'reject', 'hold'].includes(decision)) return [400, { error: 'bad request' }];
  const p = join(ROOT, 'data/spots', `${id}.json`);
  if (!existsSync(p)) return [409, { error: 'new spots are imported with scripts/import_staging.py after review' }];
  const file = read(p);
  if (file.spot.version !== expectedVersion) return [409, { error: `version conflict: now ${file.spot.version}` }];
  if (decision !== 'approve') { audit(decision, `spot:${id}`, file.spot.version, file.spot.version, null); return [200, { ok: true }]; }
  const item = queue().find((q) => q.id === id);
  if (!item) return [409, { error: 'nothing to approve' }];
  const allowed = new Set(Array.isArray(fields) ? fields : []);
  const applied = item.changes.filter((c) => allowed.has(c.field));
  if (!applied.length) return [400, { error: 'select at least one field' }];
  for (const c of applied) {
    file.spot[c.field] = { ...file.spot[c.field], value: c.after, state: c.after == null ? 'unverified' : 'verified', checkedAt: new Date().toISOString().slice(0, 10) };
  }
  const prev = file.spot.version;
  file.spot.version = prev + 1; file.spot.updatedAt = new Date().toISOString().slice(0, 10);
  writeAtomic(p, file);
  audit('approve', `spot:${id}`, prev, file.spot.version, applied);
  return [200, { ok: true, version: file.spot.version }];
}

function releases() {
  const dir = join(ROOT, 'data/releases');
  const cur = existsSync(join(ROOT, 'apps/web/public/releases/current.json')) ? read(join(ROOT, 'apps/web/public/releases/current.json')).releaseId : null;
  const out = existsSync(dir) ? readdirSync(dir).filter((d) => RID.test(d)).sort().reverse().map((d) => {
    const r = existsSync(join(dir, d, 'report.json')) ? read(join(dir, d, 'report.json')) : {};
    const withdrawn = existsSync(join(dir, d, 'WITHDRAWN'));
    return { releaseId: d, current: d === cur, preview: !!r.preview, counts: r.counts, excluded: r.excluded?.length ?? 0, warnings: r.warnings ?? [], withdrawn, available: existsSync(join(ROOT, 'apps/web/public/releases', d, 'release.json')) };
  }) : [];
  return { current: cur, releases: out };
}

function rollback(body) {
  const { releaseId, expectedCurrentReleaseId } = body;
  if (!RID.test(releaseId ?? '')) return [400, { error: 'bad release id' }];
  const curPath = join(ROOT, 'apps/web/public/releases/current.json');
  const cur = existsSync(curPath) ? read(curPath).releaseId : null;
  if (cur !== expectedCurrentReleaseId) return [409, { error: `current changed: ${cur}` }];
  if (existsSync(join(ROOT, 'data/releases', releaseId, 'WITHDRAWN'))) return [409, { error: 'withdrawn release cannot be re-published' }];
  const relPath = join(ROOT, 'apps/web/public/releases', releaseId, 'release.json');
  const manPath = join(ROOT, 'data/releases', releaseId, 'manifest.json');
  if (!existsSync(relPath) || !existsSync(manPath)) return [404, { error: 'release files missing' }];
  const man = read(manPath);
  const sha = createHash('sha256').update(readFileSync(relPath)).digest('hex');
  if (sha !== man.snapshotSha256) return [409, { error: 'snapshot hash mismatch' }];
  writeAtomic(curPath, man);
  audit('rollback', `release:${releaseId}`, cur, releaseId, null);
  return [200, { ok: true, current: releaseId }];
}

function page() {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>まちマップ 管理(ローカル)</title><style>
body{font-family:system-ui,sans-serif;margin:0;background:#FFF9F1;color:#503B2C}header{padding:12px 16px;background:#fff;border-bottom:1px solid #E8DDCE;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
h1{font-size:17px;margin:0 12px 0 0}.tab{border:1.5px solid #E8DDCE;background:#fff;border-radius:99px;padding:8px 14px;font-weight:700;cursor:pointer}.tab.on{background:#C24F57;color:#fff;border-color:#C24F57}
main{padding:16px;max-width:980px;margin:auto}.card{background:#fff;border:1.5px solid #E8DDCE;border-radius:16px;padding:12px 14px;margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #EEE5D8;padding:6px;text-align:left;vertical-align:top}
.before{color:#8E2F36;text-decoration:line-through}.after{color:#2F6B2A;font-weight:700}button.act{min-height:40px;border-radius:12px;border:0;padding:0 14px;font-weight:700;margin-right:6px;cursor:pointer}.ok{background:#4F7A43;color:#fff}.ng{background:#eee}
.muted{color:#6E5F53;font-size:13px}.pill{display:inline-block;border-radius:99px;padding:0 8px;font-size:12px;background:#FCE2DF;color:#C24F57;font-weight:700}a{color:#2F6F92}
</style></head><body><header><h1>まちマップ 管理 <span class="muted">127.0.0.1 専用</span></h1><button class="tab on" data-t="queue">確認待ち</button><button class="tab" data-t="spots">掲載スポット</button><button class="tab" data-t="rel">公開履歴</button></header><main id="m"></main>
<script>const CSRF=${JSON.stringify(CSRF)};const $=s=>document.querySelector(s);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v==null?'<span class="muted">(なし)</span>':esc(typeof v==='object'?JSON.stringify(v):v);
async function api(p,b){const r=await fetch(p,b?{method:'POST',headers:{'content-type':'application/json','x-csrf':CSRF},body:JSON.stringify(b)}:{});return [r.status,await r.json()]}
async function show(t){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('on',b.dataset.t===t));const m=$('#m');
if(t==='queue'){const [,q]=await api('/api/queue');m.innerHTML=q.length?'':'<div class="card">確認待ちはありません。収集→ data/staging/ を更新すると、ここに差分が出ます。</div>';
for(const it of q){const d=document.createElement('div');d.className='card';d.innerHTML='<b>'+esc(it.id)+'</b> <span class="pill">'+(it.op==='new'?'新規':'変更')+'</span> <span class="muted">位置: '+esc(JSON.stringify(it.position))+'</span><table><tr><th></th><th>項目</th><th>旧</th><th>新</th></tr>'+it.changes.map(c=>'<tr><td><input type=checkbox value="'+esc(c.field)+'" checked></td><td>'+esc(c.field)+'</td><td class=before>'+fmt(c.before)+'</td><td class=after>'+fmt(c.after)+'</td></tr>').join('')+'</table><p class=muted>根拠: '+it.evidence.map(e=>e.url?'<a target=_blank rel=noopener href="'+esc(e.url)+'">'+esc(e.what)+'</a>':esc(e.what)).join(' / ')+'</p>'+(it.op==='update'?'<button class="act ok">選んだ項目を承認</button><button class="act ng" data-d=hold>保留</button><button class="act ng" data-d=reject>却下</button>':'<p class=muted>新規は scripts/import_staging.py で取り込みます(位置・絵の割当を assign.json で確認)。</p>');
m.appendChild(d);d.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const fields=[...d.querySelectorAll('input:checked')].map(i=>i.value);const [s,r]=await api('/api/decision',{id:it.id,decision:b.dataset.d||'approve',expectedVersion:it.version,fields});alert(s===200?'保存しました':r.error);show('queue')})}}
if(t==='spots'){const [,s]=await api('/api/spots');m.innerHTML='<div class=card><table><tr><th>ID</th><th>名前</th><th>種別</th><th>状態</th><th>版</th><th>確認日</th></tr>'+s.map(x=>'<tr><td>'+esc(x.id)+'</td><td>'+esc(x.name)+'</td><td>'+esc(x.category)+'</td><td>'+esc(x.publishState)+'</td><td>'+x.version+'</td><td>'+esc(x.checkedAt)+'</td></tr>').join('')+'</table></div>'}
if(t==='rel'){const [,r]=await api('/api/releases');m.innerHTML='<div class=card><p>現在の公開版(ローカル): <b>'+esc(r.current)+'</b></p><p class=muted>新しい公開版は <code>npm run release:prepare</code> で作ります。ここでは既存の完全な版へ戻せます(撤回済みの版は戻せません)。</p></div>'+r.releases.map(x=>'<div class=card><b>'+esc(x.releaseId)+'</b> '+(x.current?'<span class=pill>公開中</span>':'')+(x.preview?' <span class=pill>preview</span>':'')+(x.withdrawn?' <span class=pill>撤回済み</span>':'')+'<p class=muted>スポット '+(x.counts?.spots??'?')+' / 特集 '+(x.counts?.features??'?')+' / 除外 '+x.excluded+(x.warnings.length?' / 警告: '+esc(x.warnings.join('; ')):'')+'</p>'+(!x.current&&x.available&&!x.withdrawn?'<button class="act ok" data-r="'+esc(x.releaseId)+'">この版に戻す</button>':'')+'</div>').join('');
m.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{if(!confirm(b.dataset.r+' に戻しますか?'))return;const [s,x]=await api('/api/rollback',{releaseId:b.dataset.r,expectedCurrentReleaseId:r.current});alert(s===200?'戻しました':x.error);show('rel')})}}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>show(b.dataset.t));show('queue');</script></body></html>`;
}

export function makeServer() {
  return createServer(async (req, res) => {
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const host = req.headers.host ?? '';
    if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) return send(421, { error: 'local only' });
    if (req.socket.remoteAddress && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return send(403, { error: 'local only' });
    const url = new URL(req.url, `http://${host}`);
    if (req.method === 'GET' && url.pathname === '/') return send(200, page(), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/queue') return send(200, queue());
    if (req.method === 'GET' && url.pathname === '/api/releases') return send(200, releases());
    if (req.method === 'GET' && url.pathname === '/api/spots') return send(200, readdirSync(join(ROOT, 'data/spots')).filter((f) => f.endsWith('.json')).map((f) => { const s = read(join(ROOT, 'data/spots', f)).spot; return { id: s.id, name: s.name.value, category: s.category, publishState: s.publishState, version: s.version, checkedAt: s.name.checkedAt }; }));
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (req.headers['x-csrf'] !== CSRF || (origin && origin !== `http://${host}`)) return send(403, { error: 'csrf' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) return send(413, { error: 'too large' }); }
      let body; try { body = JSON.parse(raw); } catch { return send(400, { error: 'bad json' }); }
      if (url.pathname === '/api/decision') { const [s, b] = decide(body); return send(s, b); }
      if (url.pathname === '/api/rollback') { const [s, b] = rollback(body); return send(s, b); }
    }
    return send(404, { error: 'not found' });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  makeServer().listen(PORT, HOST, () => console.log(`admin: http://${HOST}:${PORT}/ (local only)`));
}
