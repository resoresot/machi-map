import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { watercolorAssetIds, watercolorUrl } from '../../apps/web/src/map/watercolor';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Release } from '@machi/domain';
import { createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import { spotArtwork, spotMapArtwork } from '../../apps/web/src/lib/assets';
import { spriteBounds, spriteCssPx, iconScale } from '../../apps/web/src/map/bubbles';
import { PARKING_CARS } from '../../apps/web/src/map/parking-cars';
import * as houses from '../../apps/web/src/map/houses';

const json = (path: string) => JSON.parse(readFileSync('apps/web/public/' + path, 'utf8'));
const release: Release = json(json('releases/current.json').snapshotPath);

it('only shows sourced rows in surface lots', () => {
  expect(PARKING_CARS.features).toHaveLength(18);
  expect(new Set(PARKING_CARS.features.map(f => f.properties.source)).size).toBe(5);
  for (const car of PARKING_CARS.features) {
    expect(car.properties).toMatchObject({ surface: true, source: expect.any(String) });
    expect(PARKING_CARS.features.filter(other => other.properties.source === car.properties.source).length).toBeGreaterThan(1);
  }
});

it('gives the three airy playgrounds at least a cafe frame and the same zoom curve', () => {
  for (const season of ['normal','christmas'] as const) {
    for (const id of ['banana-koen','sunstage-east-swing','sunstage-west-train-playground','a-cafe-ryokuen']) {
      const spot = release.spots.find(s => s.id === id)!;
      const assetId = spotMapArtwork(release, spot, season)!.id;
      const category = spot.category;
      const frames = [14,15.4,16,16.65,18,20].map(zoom => {
        const spriteScale = iconScale(id,category,assetId,zoom);
        const px = spriteCssPx(zoom);
        const box = spriteBounds({id,category,assetId,spriteScale,bubble:category==='cafe',x:0,y:0},px);
        if (category === 'park') {
          expect(spriteScale,id).toBeGreaterThanOrEqual(1);
          expect(box.h/px,id).toBeGreaterThanOrEqual(.70);
          expect(box.w/px,id).toBeLessThan(1.16);
        }
        return box.w / px;
      });
      for (const w of frames) expect(w).toBeCloseTo(frames[0]);
    }
  }
});

it('covers all 46 shops, Pikkoro and three normal facades with complete redraws', async () => {
  const shops = release.spots.filter(s => s.mapAssetId.startsWith('shop.'));
  expect(shops).toHaveLength(46);
  const facades = ['shop.verdure.facade-cake.v1', 'shop.duvert.roof-bread.v2', 'shop.restaurant-r.v1'];
  const dir = 'apps/web/src/lib/shop-art/';
  const missing: string[] = [];
  const owners = new Map<string, string>();
  const pikkoro = release.spots.find(s => s.id === 'pikkoro-hiroba')!;
  for (const spot of [...shops, pikkoro]) {
    const normal = spotMapArtwork(release, spot, 'normal')!;
    const winter = spotMapArtwork(release, spot, 'christmas')!;
    expect(winter.id).toBe(spot.mapAssetId + '.christmas');
    for (const mode of ['christmas', 'normal'] as const) {
      if (mode === 'normal' && !facades.includes(normal.id)) continue;
      const asset = mode === 'normal' ? normal : winter;
      const override = spot.id + '.christmas';
      const names = (stem: string) => [stem + '@256.webp', stem + '.webp'];
      const specific = spot !== pikkoro && mode === 'christmas' && names(override).some(file => existsSync(dir + file));
      const files = names(specific ? override : normal.id + '.' + mode);
      const absent = files.filter(file => !existsSync(dir + file));
      if (absent.length) {
        missing.push(spot.id + ' → ' + absent.join(', '));
        continue;
      }
      expect(asset.url2x).toMatch('/shop-art/' + files[0]);
      expect(asset.detailUrl).toMatch('/shop-art/' + files[1]);
      expect(spotArtwork(release, spot, mode)?.detailUrl).toBe(asset.detailUrl);
      expect((await sharp(dir + files[0]).metadata()).width).toBe(256);
      for (const file of files) {
        const pixels = await sharp(dir + file).resize(56).raw().toBuffer();
        const hash = createHash('sha256').update(pixels).digest('hex');
        const owner = normal.id + '.' + mode;
        expect(owners.get(hash) ?? owner, file).toBe(owner);
        owners.set(hash, owner);
      }
    }
    expect(spotMapArtwork(release, spot, 'normal')).toEqual(normal);
    expect(spotArtwork(release, spot, 'normal')?.detailUrl).toBe(normal.detailUrl);
  }
  expect(missing).toEqual([]);
});

it('ships 17 painted homes and 6 apartments with distinct winter color and stable silhouettes', async () => {
  const ids = watercolorAssetIds('christmas').filter(id => id.endsWith('.christmas'));
  expect(ids.filter(id => id.startsWith('deco.house.'))).toHaveLength(17);
  expect(ids).toHaveLength(23);
  const art = async (path: string) => {
    const {data,info:{width,height}} = await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    let left=width, right=0, top=height, bottom=0, area=0, warm=0;
    for (let i=0; i<width*height; i++) {
      if (data[4*i+3] <= 24) continue;
      left=Math.min(left,i%width); right=Math.max(right,i%width+1);
      top=Math.min(top,Math.floor(i/width)); bottom=Math.max(bottom,Math.floor(i/width)+1);
      area+=data[4*i+3]/255;
      // Warm highlights in the lower part of the painting, including the garden.
      if (i >= Math.floor(height*.68)*width && data[4*i+3]>200 && data[4*i]>235 &&
        data[4*i+1]>165 && data[4*i+2]<130 && data[4*i+1]-data[4*i+2]>65) warm++;
    }
    const w=right-left, h=bottom-top;
    const rgb = await sharp(path).extract({left,top,width:w,height:h}).resize(64,64,{fit:'fill'})
      .flatten({background:'#fff'}).raw().toBuffer();
    return {rgb, warm, aspect:h/w, size:Math.sqrt(area)/w};
  };
  const hashes = new Set<string>();
  for (const id of ids) {
    const base = id.replace('.christmas','');
    const local = (key: string) => 'apps/web/src/map/watercolor/' + watercolorUrl(key)!.split('/').pop();
    const normal = await art(watercolorUrl(base) ? local(base) : 'apps/web/public' + release.assets.find(a => a.id === base)!.url2x);
    const winter = await art(local(id));
    hashes.add(createHash('sha256').update(winter.rgb).digest('hex'));
    const diff = winter.rgb.reduce((sum,c,i) => sum + Math.abs(c-normal.rgb[i]),0) / winter.rgb.length;
    expect(winter.warm,id).toBeGreaterThan(10);
    expect(diff,id).toBeGreaterThan(10);
    expect(Math.abs(winter.size/normal.size - 1),id).toBeLessThan(.1);
    expect(Math.abs(winter.aspect/normal.aspect - 1),id).toBeLessThan(.15);
  }
  expect(hashes.size).toBe(23);
});

it('narrows painted size spread in both seasons without losing the previous mean', async () => {
  const expr = createPropertyExpression(houses.HOUSE_ICON_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
  if (expr.result === 'error') throw Error(JSON.stringify(expr.value));
  const plots: {properties:{v:number;w:number}}[] = json('data/houses.geojson').features;
  // Match trimBuildingImage's alpha threshold. Measure the actual art independently
  // of the rounded constants in the MapLibre expression, in v=9..23 order.
  for (const suffix of ['', '-winter']) {
    const coverage = await Promise.all([10,11,12,13,14,15,16,17,18,19,20,21,1,2,3].map(async n => {
      const path = 'apps/web/src/map/watercolor/' + String(n).padStart(2,'0') + suffix + '.webp';
      const {data,info:{width}} = await sharp(path).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
      let left = width, right = 0, area = 0;
      data.forEach((alpha, i) => {
        if (alpha <= 24) return;
        left = Math.min(left, i % width);
        right = Math.max(right, i % width + 1);
        area += alpha / 255;
      });
      return Math.sqrt(area) / (right - left);
    }));
    const before = [], after = [];
    for (const {properties} of plots) {
      const {v,w} = properties;
      if (v < 9) continue;
      const old = Math.min(v===14?15.95:18.15, Math.max(10,Math.min(w*1.12,10+2.32*(w-10))))*.85*(v===14?.86:1);
      const width = 64*expr.value.evaluate({zoom:16},{type:1,properties})/houses.houseSpritePx(1);
      before.push(old*coverage[v-9]); after.push(width*coverage[v-9]);
    }
    const mean = (a:number[]) => a.reduce((s,x)=>s+x,0)/a.length;
    const sd = (a:number[]) => { const m = mean(a); return Math.sqrt(mean(a.map(x=>(x-m)**2))); };
    expect(mean(after)/mean(before)).toBeCloseTo(1, 2);
    expect(sd(after)).toBeLessThan(sd(before)*.8);
  }
});
