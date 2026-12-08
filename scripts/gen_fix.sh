#!/bin/bash
cd "$(dirname "$0")/../assets/source"
until grep -q QUEUE_DONE gen/_queue.log; do sleep 20; done
STYLE_FILE=style_block_v3.txt ../../scripts/gen_sprites_checked.sh sprites_v3.json
echo FIX_DONE
