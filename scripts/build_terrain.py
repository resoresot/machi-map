#!/usr/bin/env python3
"""Convert local GSI z15 tiles into a terrarium pyramid, flat shade and a height grid.

Uses Pillow, NumPy and SciPy. Run from any directory against the checked-in sources.
"""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/raw/gsi_dem"
OUTPUT = ROOT / "apps/web/public/dem"
ZOOM, SIZE = 15, 256
X0, X1, Y0, Y1 = 29081, 29087, 12927, 12933
PREFERENCE = ("dem5a", "dem5b", "dem5c")
STEP = 8
RAIL = ROOT / "data/raw/osm/rail_20261204.json"


def smooth_viaduct_ground(heights):
    """Smooth narrow embankment and DEM spikes under the open rail corridor."""
    source = json.loads(RAIL.read_text())["elements"]
    influence = np.zeros(heights.shape, dtype=bool)
    world = 2 ** ZOOM * SIZE
    for element in source:
        if element.get("tags", {}).get("bridge") != "yes" or element["id"] not in (145522643, 145522646):
            continue
        pixels = [((p["lon"] + 180) / 360 * world - X0 * SIZE,
                   (1 - np.arcsinh(np.tan(np.radians(p["lat"]))) / np.pi) / 2 * world - Y0 * SIZE)
                  for p in element["geometry"]]
        for (x, y), (u, v) in zip(pixels, pixels[1:]):
            steps = max(2, int(np.hypot(u - x, v - y) * 2))
            influence[np.rint(np.linspace(y, v, steps)).astype(int), np.rint(np.linspace(x, u, steps)).astype(int)] = True
    distance = distance_transform_edt(~influence)
    mix = np.clip(1 - distance / 18, 0, 1)
    mix = mix * mix * (3 - 2 * mix)
    return heights + mix * (gaussian_filter(heights, 3.2) - heights)


def mosaic():
    result = np.full(((Y1 - Y0) * SIZE, (X1 - X0) * SIZE), np.nan, dtype=np.float32)
    inputs = {}
    for path in sorted(SOURCE.glob("*.png")):
        match = re.fullmatch(r"(dem5[abc])(?:_png)?_(\d+)_(\d+)", path.stem)
        if match:
            kind, x, y = match.groups()
            inputs[kind, int(x), int(y)] = path
    for y in range(Y0, Y1):
        for x in range(X0, X1):
            row, col = (y - Y0) * SIZE, (x - X0) * SIZE
            tile = result[row:row + SIZE, col:col + SIZE]
            for kind in PREFERENCE:
                path = inputs.get((kind, x, y))
                if not path:
                    continue
                rgb = np.asarray(Image.open(path).convert("RGB"), dtype=np.int32)
                value = (rgb[:, :, 0] << 16) + (rgb[:, :, 1] << 8) + rgb[:, :, 2]
                fill = np.isnan(tile) & (value != 1 << 23)
                tile[fill] = np.where(value < 1 << 23, value, value - (1 << 24))[fill] * 0.01
    missing = np.isnan(result)
    if missing.all():
        raise ValueError("No valid GSI elevations found")
    if missing.any():
        indices = distance_transform_edt(missing, return_distances=False, return_indices=True)
        result[missing] = result[tuple(indices[:, missing])]
    return result, int(missing.sum())


def terrarium(heights):
    # Eighth-metre precision is finer than the grid and keeps the PNGs small.
    values = np.clip(np.rint((heights + 32768) * 8) * 32, 0, (1 << 24) - 1).astype(np.uint32)
    return Image.fromarray(np.stack([values >> 16, values >> 8, values], axis=-1).astype(np.uint8))


def shade(heights):
    # Four fixed inks. Keep level areas transparent and quantify broad slopes,
    # so the relief reads like a printed map beneath the road casing.
    south, east = np.gradient(gaussian_filter(heights, 12))
    light = (south + east) * 0.7071
    bands = np.digitize(light, [-0.70, -0.22, 0.22, 0.70]).astype(np.uint8)
    image = Image.fromarray(bands)
    image.putpalette([255, 252, 221, 255, 252, 221, 0, 0, 0, 92, 87, 68, 92, 87, 68])
    image.info["transparency"] = bytes([43, 22, 0, 15, 27])
    return image


def main():
    heights, filled = mosaic()
    baseline = float(np.floor(np.percentile(heights, 2) / 5) * 5)
    heights = smooth_viaduct_ground(gaussian_filter(heights, 1.3) - baseline)
    rows, cols = heights.shape
    def edge_distance(length):
        axis = np.arange(length)
        return np.minimum(axis, axis[::-1])
    taper = np.clip(np.minimum(edge_distance(rows)[:, None], edge_distance(cols)[None, :]) / 128, 0, 1)
    heights *= taper * taper * (3 - 2 * taper)
    inks = shade(heights)
    total = {"terrain": 0, "shade": 0}
    for z in range(12, ZOOM + 1):
        down = 2 ** (ZOOM - z)
        for x in range(X0 // down, (X1 - 1) // down + 1):
            for y in range(Y0 // down, (Y1 - 1) // down + 1):
                left, top = (x * down - X0) * SIZE, (y * down - Y0) * SIZE
                side = SIZE * down
                tile = np.zeros((side, side), dtype=np.float32)
                l, r = max(left, 0), min(left + side, cols)
                t, b = max(top, 0), min(top + side, rows)
                if r > l and b > t:
                    tile[t - top:b - top, l - left:r - left] = heights[t:b, l:r]
                averaged = tile.reshape(SIZE, down, SIZE, down).mean(axis=(1, 3))
                # PIL pads out-of-bounds crop areas with index zero. Use the
                # transparent band there so there are no rectangles in the shade.
                ink = Image.new("P", (side, side), 2)
                ink.putpalette(inks.getpalette())
                ink.info.update(inks.info)
                if r > l and b > t:
                    ink.paste(inks.crop((l, t, r, b)), (l - left, t - top))
                ink = ink.resize((SIZE, SIZE), Image.Resampling.NEAREST)
                for kind, image in (("terrain", terrarium(averaged)), ("shade", ink)):
                    base = OUTPUT if kind == "terrain" else OUTPUT / kind
                    path = base / str(z) / str(x) / f"{y}.png"
                    path.parent.mkdir(parents=True, exist_ok=True)
                    image.save(path, optimize=True, **({"bits": 4} if kind == "shade" else {}))
                    total[kind] += path.stat().st_size
    # Sample on the tile's pixel-edge grid, midway between DEM pixel centres.
    padded = np.pad(heights, ((1, 1), (1, 1)), mode="edge")
    grid = sum(padded[y:y + rows + 1:STEP, x:x + cols + 1:STEP] for y in (0, 1) for x in (0, 1)) / 4
    meta = {"zoom": ZOOM, "x": X0, "y": Y0, "width": grid.shape[1], "height": grid.shape[0],
            "step": STEP, "bounds": [X0, Y0, X1, Y1], "baselineMetres": baseline}
    (OUTPUT / "grid.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    grid_file = OUTPUT / "grid.bin"
    grid_file.write_bytes(np.rint(grid * 10).astype("<i2").tobytes())
    print(f"baseline {baseline:g} m, filled {filled} pixels, relief {heights.min():.1f}..{heights.max():.1f} m")
    print(f"terrain {total['terrain']:,} B, shade {total['shade']:,} B, grid {grid_file.stat().st_size:,} B")


if __name__ == "__main__":
    main()
