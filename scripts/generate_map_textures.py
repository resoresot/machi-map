#!/usr/bin/env python3
"""Generate seamless hand-drawn watercolor & paper map textures for machi-map."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/textures"
OUT.mkdir(parents=True, exist_ok=True)


def tileable_noise(size: int, freq: int, seed: int) -> np.ndarray:
    """Periodic smooth value noise on [0, 1] that tiles seamlessly."""
    rng = np.random.default_rng(seed)
    grid = rng.random((freq, freq), dtype=np.float32)
    ys = np.linspace(0, freq, size, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, freq, size, endpoint=False, dtype=np.float32)
    y0 = np.floor(ys).astype(int) % freq
    x0 = np.floor(xs).astype(int) % freq
    y1 = (y0 + 1) % freq
    x1 = (x0 + 1) % freq
    fy = ys - np.floor(ys)
    fx = xs - np.floor(xs)
    # Smoothstep
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    v00 = grid[np.ix_(y0, x0)]
    v10 = grid[np.ix_(y0, x1)]
    v01 = grid[np.ix_(y1, x0)]
    v11 = grid[np.ix_(y1, x1)]
    top = v00 * (1 - fx[None, :]) + v10 * fx[None, :]
    bot = v01 * (1 - fx[None, :]) + v11 * fx[None, :]
    return top * (1 - fy[:, None]) + bot * fy[:, None]


def fbm_tile(size: int, seed: int, freqs=(3, 6, 12, 24), weights=(0.45, 0.3, 0.16, 0.09)) -> np.ndarray:
    acc = np.zeros((size, size), dtype=np.float32)
    for i, (f, w) in enumerate(zip(freqs, weights)):
        acc += tileable_noise(size, f, seed + i * 97) * w
    acc = (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)
    return acc


def watercolor_tile(
    base_rgb: tuple[int, int, int],
    light_rgb: tuple[int, int, int],
    dark_rgb: tuple[int, int, int],
    seed: int,
    size: int = 256,
    grain: float = 0.035,
    bloom: float = 0.35,
) -> Image.Image:
    n1 = fbm_tile(size, seed, (3, 6, 12), (0.55, 0.30, 0.15))
    n2 = fbm_tile(size, seed + 501, (4, 8, 16), (0.50, 0.32, 0.18))
    paper = tileable_noise(size, 64, seed + 901) * 0.6 + tileable_noise(size, 128, seed + 955) * 0.4

    # Soft watercolor wash blotches
    wash = np.clip((n1 - 0.5) * 1.45 + 0.5, 0.0, 1.0)
    # Subtle pigment pooling edge around wash transitions
    edge = 1.0 - np.abs(n2 - 0.5) * 2.0
    edge = np.power(np.clip(edge, 0.0, 1.0), 3.0) * bloom

    base = np.array(base_rgb, dtype=np.float32)
    light = np.array(light_rgb, dtype=np.float32)
    dark = np.array(dark_rgb, dtype=np.float32)

    img = np.empty((size, size, 3), dtype=np.float32)
    for c in range(3):
        lo = base[c] * (1 - wash) + light[c] * wash
        hi = lo * (1 - edge) + dark[c] * edge
        # Fine watercolor paper fiber grain
        hi += (paper - 0.5) * 255.0 * grain
        img[:, :, c] = np.clip(hi, 0, 255)

    return Image.fromarray(img.astype(np.uint8), mode="RGB")


def make_water_tile(size: int = 256) -> Image.Image:
    base = watercolor_tile(
        base_rgb=(122, 200, 236),
        light_rgb=(156, 220, 247),
        dark_rgb=(96, 178, 222),
        seed=404,
        size=size,
        grain=0.025,
        bloom=0.28,
    ).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    # Hand-drawn loose white wavelets (tiled seamlessly via wrap)
    waves = [
        (24, 38, 34, 3.2),
        (146, 52, 28, 2.8),
        (74, 108, 40, 3.5),
        (206, 126, 30, 2.6),
        (36, 180, 36, 3.0),
        (158, 198, 42, 3.4),
        (110, 238, 26, 2.5),
    ]
    for wx, wy, length, amp in waves:
        pts = []
        steps = 16
        for i in range(steps + 1):
            t = i / steps
            x = wx + t * length
            y = wy + math.sin(t * math.pi * 2.2) * amp
            pts.append((x, y))
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                shifted = [(x + ox, y + oy) for x, y in pts]
                draw.line(shifted, fill=(255, 255, 255, 165), width=2, joint="curve")
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=0.4))
    out = Image.alpha_composite(base, overlay).convert("RGB")
    return out


def make_park_tile(base_rgb, light_rgb, dark_rgb, seed: int, size: int = 256, tufts: int = 18) -> Image.Image:
    base = watercolor_tile(base_rgb, light_rgb, dark_rgb, seed=seed, size=size, grain=0.032, bloom=0.32).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = np.random.default_rng(seed + 77)
    # Subtle loose hand-drawn grass ticks
    for _ in range(tufts):
        cx = float(rng.uniform(8, size - 8))
        cy = float(rng.uniform(8, size - 8))
        col = (
            max(0, dark_rgb[0] - 32),
            max(0, dark_rgb[1] - 28),
            max(0, dark_rgb[2] - 28),
            92,
        )
        for dx, dy in [(-3.5, -5.5), (0.2, -7.0), (3.6, -5.0)]:
            draw.line([(cx, cy), (cx + dx, cy + dy)], fill=col, width=1)
    return Image.alpha_composite(base, overlay).convert("RGB")


def make_pitch_tile(size: int = 256) -> Image.Image:
    # Warm sandy school ground / playground watercolor texture
    base = watercolor_tile(
        base_rgb=(231, 217, 191),
        light_rgb=(245, 237, 220),
        dark_rgb=(210, 191, 161),
        seed=512,
        size=size,
        grain=0.042,
        bloom=0.30,
    ).convert("RGBA")
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = np.random.default_rng(599)
    # Very faint hand-drawn chalk track/sand specks
    for _ in range(45):
        x = float(rng.uniform(0, size))
        y = float(rng.uniform(0, size))
        r = float(rng.uniform(0.7, 1.5))
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(182, 160, 130, 52))
    return Image.alpha_composite(base, overlay).convert("RGB")


def make_paper_tile(size: int = 256) -> Image.Image:
    return watercolor_tile(
        base_rgb=(247, 244, 236),
        light_rgb=(252, 250, 244),
        dark_rgb=(239, 233, 220),
        seed=101,
        size=size,
        grain=0.028,
        bloom=0.22,
    )


def make_school_tile(size: int = 256) -> Image.Image:
    return watercolor_tile(
        base_rgb=(242, 236, 222),
        light_rgb=(250, 247, 239),
        dark_rgb=(228, 218, 198),
        seed=205,
        size=size,
        grain=0.032,
        bloom=0.25,
    )


def make_road_tile(size: int = 256) -> Image.Image:
    # Soft hand-drawn warm grey watercolor wash for roads/plazas
    return watercolor_tile(
        base_rgb=(218, 214, 206),
        light_rgb=(232, 229, 222),
        dark_rgb=(199, 194, 185),
        seed=611,
        size=size,
        grain=0.045,
        bloom=0.34,
    )


def main():
    textures = {
        "paper-ground.png": make_paper_tile(256),
        "wc-school.png": make_school_tile(256),
        "wc-park.png": make_park_tile((180, 223, 146), (206, 238, 174), (146, 198, 114), seed=301, tufts=20),
        "wc-wood.png": make_park_tile((144, 201, 123), (174, 221, 148), (110, 174, 96), seed=302, tufts=26),
        "wc-grass.png": make_park_tile((204, 231, 175), (224, 243, 198), (176, 212, 144), seed=303, tufts=12),
        "wc-pitch.png": make_pitch_tile(256),
        "wc-water.png": make_water_tile(256),
        "wc-road.png": make_road_tile(256),
    }
    for name, img in textures.items():
        path = OUT / name
        img.save(path, optimize=True)
        print(f"wrote {path} ({img.size[0]}x{img.size[1]}, {path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
