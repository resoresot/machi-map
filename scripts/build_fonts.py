#!/usr/bin/env python3
"""Subset Zen Maru Gothic (OFL) to the characters the app can show: UI source text, the current
release, kana/ASCII. Run with .venv-tools/bin/python scripts/build_fonts.py"""
import glob, json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
chars = set()
for f in glob.glob(f'{ROOT}/apps/web/src/**/*.ts*', recursive=True) + glob.glob(f'{ROOT}/apps/web/index.html') + glob.glob(f'{ROOT}/packages/domain/src/*.ts'):
    chars |= set(open(f, encoding='utf-8').read())
cur = json.load(open(f'{ROOT}/apps/web/public/releases/current.json'))
chars |= set(open(f"{ROOT}/apps/web/public/{cur['snapshotPath']}", encoding='utf-8').read())
for a, b in [(0x20, 0x7e), (0x3000, 0x30ff), (0xff01, 0xff5e), (0x2010, 0x2027), (0x2190, 0x2193), (0x25a0, 0x25ff), (0x2600, 0x2669)]:
    chars |= {chr(c) for c in range(a, b + 1)}
chars = {c for c in chars if ord(c) >= 0x20}
txt = f'{ROOT}/assets/fonts/subset_chars.txt'
open(txt, 'w', encoding='utf-8').write(''.join(sorted(chars)))
out = f'{ROOT}/apps/web/public/fonts'; os.makedirs(out, exist_ok=True)
for w in ('Medium', 'Bold'):
    subprocess.run([sys.executable, '-m', 'fontTools.subset', f'{ROOT}/assets/fonts/ZenMaruGothic-{w}.ttf', f'--text-file={txt}', '--flavor=woff2',
                    f'--output-file={out}/ZenMaruGothic-{w}.subset.woff2', '--layout-features=*', '--no-hinting'], check=True)
import shutil; shutil.copy(f'{ROOT}/assets/fonts/OFL.txt', f'{out}/OFL.txt')
print(len(chars), 'chars', {f: os.path.getsize(f'{out}/{f}') for f in os.listdir(out)})
