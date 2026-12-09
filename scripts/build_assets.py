#!/usr/bin/env python3
"""Cut approved source art, then publish the checked sprites, hashed web files and manifest.

The chosen source is the latest PNG in assets/source/gen/<id>/ unless selected.json pins it.
Publish only after every catalog source and every output referenced by the manifest exists.
"""
from concurrent.futures import ThreadPoolExecutor
import ctypes
import fcntl
import hashlib
import io
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'assets/source'
PUB = ROOT / 'assets/public/sprites'
WEB = ROOT / 'apps/web/public/a'
MANIFEST = ROOT / 'assets/rights/manifest.json'


def read_json(path):
    return json.loads(path.read_text())


def source_art(existing_ids=None):
    existing_ids = existing_ids or set()
    items = [{'id': 'shop.cake.v1', 'subject': 'base reference: patisserie (cake shop)'}]
    for name in ('sprites.json', 'sprites_v3.json', 'landmarks.json', 'ui.json'):
        path = SRC / name
        if path.exists():
            items.extend(read_json(path))
    pins = SRC / 'selected.json'
    selected = read_json(pins) if pins.exists() else {}
    found = []
    missing = False
    for item in items:
        aid = item['id']
        if aid == 'shop.cake.v1':
            source = SRC / 'refs/base_cake.png'
        elif aid in selected:
            source = SRC / 'gen' / aid / selected[aid]
        else:
            files = sorted((SRC / 'gen' / aid).glob('*.png'))
            source = files[-1] if files else None
        if source is None or not source.is_file():
            if aid in existing_ids:
                continue
            print('missing', aid, flush=True)
            missing = True
        else:
            found.append((item, source))
    if missing:
        raise SystemExit(1)
    return found


def publish_image(image, web, name, quality, *, exact=True):
    buffer = io.BytesIO()
    image.save(buffer, 'WEBP', quality=quality, method=6, exact=exact)
    contents = buffer.getvalue()
    digest = hashlib.sha256(contents).hexdigest()[:10]
    path = web / f'{name}.{digest}.webp'
    if not path.exists():
        path.write_bytes(contents)
    elif path.read_bytes() != contents:
        raise ValueError(f'content hash collision: {path.name}')
    return f'/a/{path.name}'


def visible_box(image):
    box = image.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    if box is None:
        raise ValueError('cut has no visible pixels')
    return box


def clear_white_matte(image):
    import cv2
    import numpy as np

    pixels = np.array(image.convert('RGBA'))
    rgb_min = pixels[..., :3].min(axis=2)
    rgb_max = pixels[..., :3].max(axis=2)
    matte = (pixels[..., 3] < 96) | ((rgb_min >= 230) & (rgb_max - rgb_min <= 19))
    # Clear only the outer connected region. White rice and highlights within the drawing remain opaque.
    boundary = np.pad(matte.astype(np.uint8), 1, constant_values=1)
    cv2.floodFill(boundary, None, (0, 0), 2, flags=4)
    pixels[boundary[1:-1, 1:-1] == 2, 3] = 0
    return Image.fromarray(pixels, 'RGBA')


def small_icon(image, item):
    left, top, right, bottom = visible_box(image)
    if not item.get('fullIcon'):
        fraction = 0.6 if '.v3' in item['id'] else 0.82
        bottom = top + max(1, int((bottom - top) * fraction))
    cropped = image.crop((left, top, right, bottom))
    cropped = cropped.crop(visible_box(cropped))
    side = max(cropped.size)
    square = Image.new('RGBA', (side, side))
    square.paste(cropped, ((side - cropped.width) // 2, (side - cropped.height) // 2))
    return square.resize((96, 96), Image.Resampling.LANCZOS)


def draw_asset(item, source, sprites, web):
    aid = item['id']
    kind = ('tree' if aid.startswith('deco.tree.') else 'ui' if aid.startswith(('ui.', 'deco.train'))
            else 'landmark' if aid.startswith('landmark.') else 'building')
    master = sprites / f'{aid}.png'
    is_ui = aid.startswith('ui.')
    if not is_ui or item.get('keyed'):
        cut_kind = 'ui' if is_ui else 'tree' if kind == 'tree' else 'building'
        args = [sys.executable, str(ROOT / 'scripts/cut_sprite.py'), str(source), aid, str(sprites), '--kind', cut_kind]
        for key, flag in (('width', '--width'), ('canvasW', '--canvas-w'), ('canvasH', '--canvas-h')):
            if key in item:
                args += [flag, str(item[key])]
        if aid.startswith(('deco.house.', 'deco.tree.', 'deco.mansion.', 'deco.sunstage.', 'deco.retail.')):
            args.append('--no-shadow')
        if aid.startswith('deco.retail.'):
            args.append('--no-upscale')
        with tempfile.TemporaryDirectory() as temp:
            if item.get('whiteMatte'):
                cut_source = Path(temp) / 'cut-source.png'
                with Image.open(source) as original:
                    clear_white_matte(original).save(cut_source)
                args[2] = str(cut_source)
            result = subprocess.run(args, capture_output=True, text=True, check=True)
        meta = json.loads(result.stdout.strip().splitlines()[-1])
        if meta['magentaPixels'] > 200 or any(meta['corners']):
            print('WARN key quality', aid, meta['magentaPixels'], meta['corners'])
    if is_ui:
        if item.get('keyed'):
            with Image.open(master) as keyed:
                image = keyed.copy()
        else:
            with Image.open(source) as original:
                w = 640 if item.get('wide') else 720
                image = original.convert('RGBA').resize((w, round(original.height * w / original.width)), Image.Resampling.LANCZOS)
            image.save(master, optimize=True)
        url = publish_image(image, web, aid, 80, exact=False)
        return dict(id=aid, url=url, url2x=url, detailUrl=url, width=image.width, height=image.height, pixelRatio=1, kind=kind)

    urls = {}
    for size in (128, 256):
        with Image.open(sprites / f'{aid}@{size}.webp') as image:
            urls[size] = publish_image(image, web, f'{aid}.{size}', 80)
    with Image.open(master) as image:
        detail = publish_image(image, web, f'{aid}.512', 82)
        icon = small_icon(image, item)
    icon.save(sprites / f'{aid}@icon.png')
    return dict(id=aid, url=urls[128], url2x=urls[256], detailUrl=detail,
                iconUrl=publish_image(icon, web, f'{aid}.icon', 90),
                width=meta['width'], height=meta['height'], pixelRatio=2, kind=kind)


def rights(item, source, approved):
    aid = item['id']
    return {
        'anchor': 'bottom',
        'isGeneric': not aid.startswith('landmark.'),
        'type': 'illustration',
        'license': 'original (generated for this project via ChatGPT image generation; project-owned use)',
        'source': {
            'tool': item.get('sourceTool', 'image generation (ChatGPT, logged-in account, no API billing)'),
            'conversation': None,
            'conversationNote': None if 'sourceTool' in item else 'genimage logs the same conversation URL for every run (2026-12-01); not a reliable per-image record',
            'original': str(source.relative_to(ROOT)),
            **({'matte': 'white-border-v1'} if item.get('whiteMatte') else {}),
            'prompt': item.get('subject'),
            'styleBlock': 'assets/source/style_block.txt',
            'reference': item.get('styleReference', 'assets/source/refs/mock_left_map.png (style only)' if aid == 'shop.cake.v1'
                                  else 'assets/source/refs/base_cake.png'),
        },
        'reference': item.get('reference'),
        'approvedAt': approved.get(aid),
        'rightsStatus': 'allowed' if aid in approved else 'unknown',
        'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    }


def winter_art(records, sprites, web, previous):
    by_id = {record['id']: record for record in records}
    source_dir = SRC / 'christmas-redraw'
    spots = read_json(SRC / 'winter-spots.json')
    spot_ids = set(spots)
    ids = spots + read_json(SRC / 'winter-scenery.json')
    missing = [base for base in ids if not (source_dir / f'{base}.png').is_file()]
    if missing:
        raise SystemExit('missing Christmas source illustrations:\n' + '\n'.join(missing))

    def publish_redraw(base):
        source = source_dir / f'{base}.png'
        aid = f'{base}.christmas'
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        cached = previous.get(aid)
        framing = 'painted-area-v1' if base in spot_ids else None
        reference_sha = by_id[base]['sha256'] if framing else None
        matte = by_id.get(base, {}).get('source', {}).get('matte')
        sprite_files = [f'{aid}{suffix}' for suffix in ('.png', '@128.webp', '@256.webp', '@icon.png')]
        if (cached and cached['sha256'] == digest and cached['source']['tool'] == 'OpenAI ImageGen'
                and cached['source'].get('framing') == framing
                and cached['source'].get('referenceSha256') == reference_sha
                and cached['source'].get('matte') == matte
                and all((PUB / name).is_file() for name in sprite_files)):
            for name in sprite_files:
                os.link(PUB / name, sprites / name)
            return cached
        if base.startswith('shiki-tree-'):
            # Runtime normal-season canopy sprites use a transparent square frame.
            edition = dict(width=512, height=512, pixelRatio=2, kind='tree',
                           approvedAt='2026-12-05', rightsStatus='allowed', isGeneric=True, anchor='bottom',
                           license='Original illustration generated for this project')
            normal_reference = 'apps/web/src/map/shiki-corridor.ts'
            size = (512, 512)
            box = (30, 22, 482, 500)
        else:
            edition = by_id[base]
            normal_reference = edition['source']['original']
            with Image.open(sprites / f'{base}.png') as original:
                size = original.size
                box = visible_box(original)

        with Image.open(source) as artwork:
            if artwork.mode != 'RGBA' or artwork.getchannel('A').getextrema()[0] > 32:
                raise ValueError(f'new Christmas artwork has no transparency: {base}')
            image = clear_white_matte(artwork) if matte else artwork
            crop = image.crop(visible_box(image))
            width, height = box[2] - box[0], box[3] - box[1]
            if framing:
                # A narrower Christmas composition should not shrink in both directions.
                # Match the painted footprint without stretching the art or moving its baseline.
                center = (box[0] + box[2]) / 2
                max_width = 2 * min(center, size[0] - center) - 8
                max_height = box[3] - 4
                scale = min(math.sqrt(width * height / (crop.width * crop.height)),
                            max_width / crop.width, max_height / crop.height)
                fit = crop.resize((round(crop.width * scale), round(crop.height * scale)), Image.Resampling.LANCZOS)
            else:
                fit = ImageOps.contain(crop, (width, height), Image.Resampling.LANCZOS)
            image = Image.new('RGBA', size)
            image.alpha_composite(fit, (round((box[0] + box[2] - fit.width) / 2), box[3] - fit.height))

        image.save(sprites / f'{aid}.png', optimize=True)
        urls = {}
        for size in (128, 256):
            scaled = image.resize((round(size * image.width / 512), round(size * image.height / 512)),
                                  Image.Resampling.LANCZOS)
            scaled.save(sprites / f'{aid}@{size}.webp', quality=90, method=6, exact=True)
            urls[size] = publish_image(scaled, web, f'{aid}.{size}', 80)
        icon = small_icon(image, {'id': aid, 'fullIcon': True})
        icon.save(sprites / f'{aid}@icon.png')
        return edition | {
            'id': aid, 'url': urls[128], 'url2x': urls[256],
            'detailUrl': publish_image(image, web, f'{aid}.512', 82),
            'iconUrl': publish_image(icon, web, f'{aid}.icon', 90),
            'source': {
                'tool': 'OpenAI ImageGen', 'original': str(source.relative_to(ROOT)),
                'reference': normal_reference, 'promptSet': 'assets/source/christmas-redraw/prompts.json',
                **({'matte': matte} if matte else {}),
                **({'framing': framing, 'referenceSha256': reference_sha} if framing else {}),
            },
            'sha256': digest,
        }

    with ThreadPoolExecutor(max_workers=5) as workers:
        return list(workers.map(publish_redraw, ids))


def check_references(records, web):
    for record in records:
        for field in ('url', 'url2x', 'detailUrl', 'iconUrl'):
            url = record.get(field)
            if field == 'iconUrl' and url is None:
                continue
            if not url or url != f'/a/{Path(url).name}' or not (web / Path(url).name).is_file():
                raise SystemExit(f"missing {record['id']} {field}: {url}")


def swap_directory(staged, live):
    if not live.exists():
        os.replace(staged, live)
        return
    # Exchange both directory entries in one syscall. Two ordinary renames would
    # leave a gap in which public/a is absent if the process is interrupted.
    libc = ctypes.CDLL(None, use_errno=True)
    src, dst = os.fsencode(staged), os.fsencode(live)
    if sys.platform == 'darwin':
        exchange = libc.renamex_np
        exchange.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint)
        result = exchange(src, dst, 0x00000002)  # RENAME_SWAP
    elif sys.platform == 'linux':
        exchange = libc.renameat2
        exchange.argtypes = (ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint)
        result = exchange(-100, src, -100, dst, 0x00000002)  # AT_FDCWD, RENAME_EXCHANGE
    else:
        raise RuntimeError(f'atomic directory exchange is unavailable on {sys.platform}')
    if result != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error), str(live))


def build(only_winter=False):
    existing_manifest = read_json(MANIFEST)['assets'] if MANIFEST.exists() else []
    existing_by_id = {r['id']: r for r in existing_manifest}
    sources = [] if only_winter else source_art(existing_ids=set(existing_by_id))
    rebuilt_ids = {item['id'] for item, _ in sources}
    approval_path = SRC / 'approved.json'
    approved = read_json(approval_path) if approval_path.exists() else {}
    with tempfile.TemporaryDirectory(prefix='.assets-build-', dir=ROOT) as temp:
        staging = Path(temp)
        web, sprites = staging / 'a', staging / 'sprites'
        # Existing releases retain their immutable hashed files. Newly encoded
        # files never overwrite these hard links, including inside staging.
        if WEB.exists():
            shutil.copytree(WEB, web, copy_function=os.link)
        else:
            web.mkdir()
        previous = {}
        if only_winter:
            shutil.copytree(PUB, sprites, copy_function=os.link,
                            ignore=shutil.ignore_patterns('*.christmas.*', '*.christmas@*'))
            records = []
            for record in existing_manifest:
                if record['id'].endswith('.christmas'):
                    previous[record['id']] = record
                else:
                    records.append(record)
        else:
            if PUB.exists():
                rebuilt_files = [f'{aid}{suffix}' for aid in rebuilt_ids
                                 for suffix in ('.png', '@128.webp', '@256.webp', '@icon.png')]
                if (SRC / 'christmas-redraw').exists():
                    rebuilt_files.extend(('*.christmas.*', '*.christmas@*'))
                shutil.copytree(PUB, sprites, copy_function=os.link, ignore=shutil.ignore_patterns(*rebuilt_files))
            else:
                sprites.mkdir()
            records = [r for r in existing_manifest if not r['id'].endswith('.christmas') and r['id'] not in rebuilt_ids]
            for record in existing_manifest:
                if record['id'].endswith('.christmas'):
                    previous[record['id']] = record
        for item, source in sources:
            try:
                records.append(draw_asset(item, source, sprites, web) | rights(item, source, approved))
            except (OSError, ValueError, IndexError, subprocess.CalledProcessError) as error:
                detail = error.stderr if isinstance(error, subprocess.CalledProcessError) else str(error)
                raise SystemExit(f"cut failed {item['id']}: {detail.strip()[-500:]}") from error
        if (SRC / 'christmas-redraw').exists():
            records.extend(winter_art(records, sprites, web, previous))
        else:
            records.extend(previous.values())
        check_references(records, web)
        manifest = staging / 'manifest.json'
        manifest.write_text(json.dumps({'generatedBy': 'scripts/build_assets.py', 'assets': records}, ensure_ascii=False, indent=1))
        total = sum(file.stat().st_size for file in web.iterdir() if file.is_file())
        WEB.parent.mkdir(parents=True, exist_ok=True)
        PUB.parent.mkdir(parents=True, exist_ok=True)
        swap_directory(web, WEB)
        swap_directory(sprites, PUB)
        os.replace(manifest, MANIFEST)
        print(f'assets={len(records)} approved={sum(bool(a["approvedAt"]) for a in records)} web_bytes={total}')


if __name__ == '__main__':
    # Lock a stable directory inode so builds cannot race around the exchanges.
    lock = os.open(MANIFEST.parent, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if sys.argv[1:] not in ([], ['--winter']):
            raise SystemExit('usage: scripts/build_assets.py [--winter]')
        build(only_winter=sys.argv[1:] == ['--winter'])
    finally:
        os.close(lock)
