// T17: reproducible perf measurement. Network ≈ "Fast 3G"(1.6Mbps/750kbps, RTT 150ms) + CPU 4x slowdown, 390x844, cold cache.
// Renders with SwiftShader (software GL) — slower than a real phone GPU, so frame rates here are a lower bound.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:8787/';
const PROFILES = { '4g': { latency: 20, down: 4e6, up: 3e6, label: 'Regular-4G-like 4Mbps/20ms RTT' }, 'fast3g': { latency: 150, down: 1.6e6, up: 750e3, label: 'Fast3G-like 1.6Mbps/150ms RTT' } };
const prof = PROFILES[process.argv[3] ?? '4g'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: prof.latency, downloadThroughput: prof.down / 8, uploadThroughput: prof.up / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
let bytes = 0; p.on('response', async (r) => { try { const h = await r.allHeaders(); bytes += Number(h['content-length'] ?? 0); } catch {} });
const t0 = Date.now();
await p.goto(url, { waitUntil: 'commit' });
await p.waitForSelector('.boot, .splash, .top', { timeout: 60000 }); const shell = Date.now() - t0;
await p.waitForFunction(() => !!window.__map?.getLayer('spots'), null, { timeout: 90000 }); const spotsReady = Date.now() - t0;
await p.waitForFunction(() => document.querySelectorAll('.bubble').length > 0, null, { timeout: 90000 }); const interactive = Date.now() - t0;
await p.waitForTimeout(3000);
// pan for ~2 s and count animation frames
const fps = await p.evaluate(async () => {
  let frames = 0; let run = true; const tick = () => { frames++; if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  const m = window.__map; const start = performance.now();
  await new Promise((res) => { m.panBy([0, -300], { duration: 2000 }); setTimeout(res, 2100); });
  run = false; return Math.round(frames / ((performance.now() - start) / 1000));
});
const out = { date: new Date().toISOString(), url, conditions: `${prof.label}, CPU x4, 390x844 DPR2, cold, SW blocked, SwiftShader`, shellVisibleMs: shell, mapAndSpotsMs: spotsReady, firstBubblesMs: interactive, panFps: fps, transferredBytesApprox: bytes };
console.log(out); writeFileSync(`docs/verification/perf-${process.argv[3] ?? '4g'}.json`, JSON.stringify(out, null, 1));
await b.close();
