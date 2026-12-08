// verify:dist — gate before any deploy: scans the build output (apps/web/dist) for things that must never ship.
// usage: node scripts/verify-dist.mjs [distDir]      selftest: node scripts/verify-dist.mjs --selftest
import { readdirSync, readFileSync, statSync, mkdtempSync, cpSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

export function verify(dist) {
  const errs = [];
  if (!existsSync(join(dist, 'index.html'))) return ['missing index.html'];
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(dist);
  const text = /\.(html|js|mjs|css|json|webmanifest|txt|svg|geojson)$/;
  for (const f of files) {
    const rel = relative(dist, f);
    if (statSync(f).size === 0) errs.push(`empty file: ${rel}`);
    if (/\.map$/.test(f)) errs.push(`source map shipped: ${rel}`);
    if (/(^|\/)(staging|raw|source|rights|\.env|\.dev\.vars|audit\.log)/.test(rel)) errs.push(`internal file shipped: ${rel}`);
    if (/\.(png|webp)$/.test(f)) {
      const b = readFileSync(f);
      if (b.includes(Buffer.from('/Users/')) || b.includes(Buffer.from('chatgpt.com/c/'))) errs.push(`metadata leak in image: ${rel}`);
    }
    if (!text.test(f)) continue;
    const s = readFileSync(f, 'utf8');
    if (/\/Users\/[a-z]/.test(s)) errs.push(`absolute local path in ${rel}`);
    if (/chatgpt\.com\/c\//.test(s)) errs.push(`generation conversation url in ${rel}`);
    if (/(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)/.test(s)) errs.push(`secret-like string in ${rel}`);
    if (/"(fixture|test|mock|sample)-[a-z0-9-]+"/.test(s) && rel.startsWith('releases/')) errs.push(`fixture id in ${rel}`);
    if (rel.endsWith('.json') || rel.endsWith('.webmanifest') || rel.endsWith('.geojson')) { try { JSON.parse(s); } catch { errs.push(`invalid JSON: ${rel}`); } }
    if (rel.startsWith('releases/') && rel.endsWith('release.json')) {
      const r = JSON.parse(s);
      if (/preview/.test(r.releaseId)) errs.push(`preview release shipped: ${rel}`);
      for (const sp of r.spots ?? []) for (const k of ['evidence', 'publishState', 'publishNote', 'version', 'createdAt']) if (k in sp) errs.push(`internal field ${k} in public spot ${sp.id}`);
    }
  }
  // current.json must point to a complete release whose hash matches
  const cur = join(dist, 'releases/current.json');
  if (!existsSync(cur)) errs.push('missing releases/current.json');
  else {
    const m = JSON.parse(readFileSync(cur, 'utf8'));
    const snap = join(dist, m.snapshotPath ?? '');
    if (!existsSync(snap)) errs.push(`current points to missing ${m.snapshotPath}`);
    else if (createHash('sha256').update(readFileSync(snap)).digest('hex') !== m.snapshotSha256) errs.push('current snapshot hash mismatch');
    else {
      // every public spot/feature needs its share card for this exact release (the Worker links to it)
      const r = JSON.parse(readFileSync(snap, 'utf8'));
      const need = [...(r.spots ?? []).map((x) => `s-${x.id}.png`), ...(r.features ?? []).map((x) => `f-${x.id}.png`)];
      const miss = need.filter((f) => !existsSync(join(dist, 'og', r.releaseId, f)));
      if (miss.length) errs.push(`missing share cards for ${r.releaseId}: ${miss.length} (e.g. ${miss[0]})`);
      if (!existsSync(join(dist, 'og/default.png'))) errs.push('missing og/default.png');
    }
  }
  if (!/<script type="module"/.test(readFileSync(join(dist, 'index.html'), 'utf8'))) errs.push('index.html has no entry script');
  return errs;
}

function selftest(dist) {
  const cases = [
    ['control', () => {}, null],
    ['absolute path', (d) => writeFileSync(join(d, 'leak.js'), 'const p="/Users/someone/x"'), /absolute local path/],
    ['conversation url', (d) => writeFileSync(join(d, 'x.json'), '{"u":"https://chatgpt.com/c/abc"}'), /conversation url/],
    ['source map', (d) => writeFileSync(join(d, 'a.js.map'), '{}'), /source map/],
    ['empty file', (d) => writeFileSync(join(d, 'empty.js'), ''), /empty file/],
    ['broken json', (d) => writeFileSync(join(d, 'bad.json'), '{'), /invalid JSON/],
    ['staging dir', (d) => writeFileSync(join(d, 'staging-notes.txt'), 'x'), /internal file/],
    ['secret', (d) => writeFileSync(join(d, 's.js'), 'k="sk-abcdefghijklmnopqrstuvwxyz1234"'), /secret-like/],
    ['no entry', (d) => writeFileSync(join(d, 'index.html'), '<html></html>'), /no entry script/],
    ['hash mismatch', (d) => { const m = JSON.parse(readFileSync(join(d, 'releases/current.json'))); writeFileSync(join(d, m.snapshotPath), readFileSync(join(d, m.snapshotPath), 'utf8') + ' '); }, /hash mismatch/],
    ['missing current', (d) => rmSync(join(d, 'releases/current.json')), /missing releases\/current/],
    ['image metadata', (d) => writeFileSync(join(d, 'meta.png'), Buffer.concat([Buffer.from([137, 80, 78, 71]), Buffer.from('/Users/x')])), /metadata leak/],
  ];
  let fail = 0;
  for (const [name, mutate, expect] of cases) {
    const d = mkdtempSync(join(tmpdir(), 'vd-')); cpSync(dist, d, { recursive: true }); mutate(d);
    const errs = verify(d); rmSync(d, { recursive: true, force: true });
    const ok = expect ? errs.some((e) => expect.test(e)) : errs.length === 0;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` → ${JSON.stringify(errs.slice(0, 3))}`}`);
    if (!ok) fail++;
  }
  return fail;
}

const dist = process.argv.find((a, i) => i > 1 && !a.startsWith('--')) ?? join(import.meta.dirname, '../apps/web/dist');
if (process.argv.includes('--selftest')) process.exit(selftest(dist) ? 1 : 0);
const errs = verify(dist);
if (errs.length) { console.error('DIST BLOCKED\n- ' + errs.join('\n- ')); process.exit(1); }
console.log(`dist ok: ${dist}`);
