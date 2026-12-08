#!/usr/bin/env python3
"""Read alpha bounds from sprite masters and print the ICON_BOUNDS rows.

Run after build_assets.py. Pass --write to replace the table in bubbles.ts.
"""
import argparse
import json
from pathlib import Path
import re
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TABLE = ROOT / 'apps/web/src/map/bubbles.ts'
SPRITES = ROOT / 'assets/public/sprites'
HEADER = 'export const ICON_BOUNDS: Readonly<Record<string, IconBounds>> = {\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='replace the complete table in bubbles.ts')
    args = parser.parse_args()

    before, table = TABLE.read_text().split(HEADER, 1)
    rows, after = table.split('\n};', 1)
    ids = re.findall(r"^  '([^']+)': \[", rows, re.MULTILINE)
    if len(ids) != len(rows.splitlines()):
        parser.error('unexpected ICON_BOUNDS table syntax')
    winter = json.loads((ROOT / 'assets/source/winter-spots.json').read_text())
    ids = list(dict.fromkeys([*ids, *winter, *(f'{aid}.christmas' for aid in winter)]))

    measured = []
    missing = False
    for aid in ids:
        path = SPRITES / f'{aid}.png'
        if not path.is_file():
            print(f'missing {path.relative_to(ROOT)}', file=sys.stderr)
            missing = True
            continue
        with Image.open(path) as image:
            box = image.convert('RGBA').getchannel('A').getbbox()
            if box is None:
                print(f'empty alpha {path.relative_to(ROOT)}', file=sys.stderr)
                missing = True
                continue
            measured.append(f"  '{aid}': {list((*image.size, *box))},")
    if not args.write:
        print('\n'.join(measured))
    if missing:
        return 1
    if args.write:
        TABLE.write_text(before + HEADER + '\n'.join(measured) + '\n};' + after)
    return 0


if __name__ == '__main__':
    sys.exit(main())
