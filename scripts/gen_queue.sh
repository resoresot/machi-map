#!/bin/bash
# after batch 1: distinct shop icons (v3) first, then landmark and UI art
cd "$(dirname "$0")/../assets/source"
while pgrep -f "gen_sprites.sh sprites.json" >/dev/null; do sleep 20; done
STYLE_FILE=style_block_v3.txt ../../scripts/gen_sprites.sh sprites_v3.json
../../scripts/gen_sprites.sh landmarks.json
../../scripts/gen_sprites.sh ui.json
echo QUEUE_DONE
