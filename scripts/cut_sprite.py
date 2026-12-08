#!/usr/bin/env python3
"""Magenta-key a generated sprite, normalise it onto a canvas (bottom-centre anchor),
optionally add a uniform soft contact shadow, and export map/detail sizes.

usage: cut_sprite.py <in.png> <asset-id> <out-dir> [--kind building|tree|ui] [--width 0.86]
       [--canvas-w 512] [--canvas-h 512] [--no-shadow]
Writes a PNG master, half-size @256.webp, quarter-size @128.webp, and prints JSON meta.
"""
import argparse, hashlib, json, sys
import numpy as np, cv2
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('id'); ap.add_argument('outdir')
ap.add_argument('--kind', default='building'); ap.add_argument('--width', type=float, default=None)
ap.add_argument('--canvas-w', type=int, default=512)
ap.add_argument('--canvas-h', type=int, default=512)
ap.add_argument('--no-shadow', action='store_true')
ap.add_argument('--no-upscale', action='store_true')
a = ap.parse_args()
canvas_w, canvas_h = a.canvas_w, a.canvas_h
if canvas_w < 1 or canvas_h < 1:
    ap.error('canvas dimensions must be positive')

im = cv2.imread(a.src, cv2.IMREAD_UNCHANGED)
if im.shape[2] == 4 and im[..., 3].min() < 250:
    rgba = cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA)          # real alpha delivered
else:
    bgr = im[..., :3].astype(np.float32)
    b, g, r = bgr[..., 0], bgr[..., 1], bgr[..., 2]
    # magenta-ness: high R and B, low G
    mag = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)
    alpha = 1.0 - np.clip((mag - 0.28) / (0.62 - 0.28), 0, 1)
    # keep only the largest connected opaque region family (drop speckles)
    m = (alpha > 0.5).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        keep = np.zeros_like(m)
        big = stats[1:, cv2.CC_STAT_AREA].max()
        for k in range(1, n):
            if stats[k, cv2.CC_STAT_AREA] >= max(400, big * 0.004): keep[lab == k] = 1
        keep = cv2.dilate(keep, np.ones((5, 5), np.uint8))
        alpha = alpha * keep
    # de-spill: remove magenta cast on semi-transparent edge pixels
    spill = np.clip(np.minimum(r, b) - g, 0, None) * (1 - alpha) 
    g2 = g + spill * 0.0
    r2 = r - spill * 0.9; b2 = b - spill * 0.9
    edge = (alpha < 0.98)
    rr = np.where(edge, np.minimum(r2, np.maximum(g2, r2 * 0.0 + g2 + 40)), r)
    bb = np.where(edge, np.minimum(b2, g2 + 30), b)
    a8 = (alpha * 255).astype(np.uint8)
    a8 = cv2.erode(a8, np.ones((2, 2), np.uint8))
    rgba = np.dstack([rr.clip(0, 255), g.clip(0, 255), bb.clip(0, 255), a8]).astype(np.uint8)

ys, xs = np.where(rgba[..., 3] > 8)
crop = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
pil = Image.fromarray(crop, 'RGBA')
tw = a.width or {'building': 0.86, 'tree': 0.62, 'ui': 0.96}.get(a.kind, 0.86)
scale = min(canvas_w * tw / pil.width, canvas_h * 0.92 / pil.height)
if a.no_upscale:
    scale = min(1, scale)
pil = pil.resize((max(1, round(pil.width * scale)), max(1, round(pil.height * scale))), Image.LANCZOS)
canvas = Image.new('RGBA', (canvas_w, canvas_h), (0, 0, 0, 0))
base_y = canvas_h - 14
x0 = (canvas_w - pil.width) // 2; y0 = base_y - pil.height
if a.kind != 'ui' and not a.no_shadow:
    # silhouette-hugging contact shadow so isometric / diamond footprints sit flush on the ground without a floating gap
    a_mask = pil.split()[3]
    sh_full = Image.new('L', (canvas_w, canvas_h), 0)
    sh_full.paste(a_mask, (x0 + 3, y0 + 4))
    # keep shadow mainly near the lower contact band (bottom 28% of the sprite) to avoid a heavy drop-shadow sticker look
    sh_arr = np.asarray(sh_full, dtype=np.float32)
    band_top = max(0, base_y - int(pil.height * 0.28))
    grad = np.zeros((canvas_h, 1), dtype=np.float32)
    if base_y > band_top:
        ys_band = np.arange(band_top, canvas_h, dtype=np.float32)
        grad[band_top:, 0] = np.clip((ys_band - band_top) / max(1.0, (base_y - band_top)), 0.0, 1.0)
    sh_arr = (sh_arr * grad * 0.22).clip(0, 255).astype(np.uint8)
    sh = Image.fromarray(sh_arr, 'L').filter(ImageFilter.GaussianBlur(5))
    shadow = Image.new('RGBA', (canvas_w, canvas_h), (92, 72, 50, 0)); shadow.putalpha(sh)
    canvas = Image.alpha_composite(canvas, shadow)
layer = Image.new('RGBA', (canvas_w, canvas_h), (0, 0, 0, 0)); layer.paste(pil, (x0, y0), pil)
canvas = Image.alpha_composite(canvas, layer)
import os
os.makedirs(a.outdir, exist_ok=True)
p512 = f'{a.outdir}/{a.id}.png'; canvas.save(p512, optimize=True)
out = {}
for px, divisor in ((256, 2), (128, 4)):
    p = f'{a.outdir}/{a.id}@{px}.webp'
    size = (max(1, round(canvas_w / divisor)), max(1, round(canvas_h / divisor)))
    canvas.resize(size, Image.LANCZOS).save(p, 'WEBP', quality=90, method=6, exact=True)
    out[px] = p
arr = np.asarray(canvas)
corners = [int(arr[0, 0, 3]), int(arr[0, -1, 3]), int(arr[-1, 0, 3]), int(arr[-1, -1, 3])]
mag_left = int(((arr[..., 0] > 200) & (arr[..., 2] > 200) & (arr[..., 1] < 80) & (arr[..., 3] > 40)).sum())
print(json.dumps({'id': a.id, 'master': p512, 'sha256': hashlib.sha256(open(p512, 'rb').read()).hexdigest(),
                  'width': canvas_w, 'height': canvas_h, 'anchor': 'bottom', 'baseOffsetPx': 14, 'corners': corners, 'magentaPixels': mag_left}))
