// usage: node tools/shot.mjs <url> <out.png> [w] [h] [waitMs] [evalJs]
import { chromium, webkit } from '@playwright/test';
const [url, out, w = '390', h = '844', wait = '6000', js] = process.argv.slice(2);
const engine = process.env.ENGINE === 'webkit' ? webkit : chromium;
const b = await engine.launch({ args: engine === chromium ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
p.on('console', (m) => { if (m.type() === 'error') console.log('console.error:', m.text().slice(0, 200)); });
await p.goto(url);
await p.waitForTimeout(+wait);
if (js) console.log(JSON.stringify(await p.evaluate(js), null, 1));
await p.screenshot({ path: out });
await b.close();
