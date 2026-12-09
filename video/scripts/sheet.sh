#!/usr/bin/env bash
# Contact sheet of one scene: a frame every N (default 45), small, tiled 4 across. Usage: scripts/sheet.sh <scene-id> [every]
set -euo pipefail
id=$1; every=${2:-45}
dir=out/sheet-$id; rm -rf "$dir"; mkdir -p "$dir"
npx remotion render "$id" "$dir" --sequence --image-format=jpeg --scale=0.25 --every-nth-frame="$every" --concurrency=1 --muted --log=error
ffmpeg -loglevel error -y -pattern_type glob -i "$dir/*.jpeg" -vf "tile=4x$(( ( $(ls "$dir" | wc -l) + 3 ) / 4 )):padding=6:color=gray" -frames:v 1 "out/sheet-$id.jpg"
echo "out/sheet-$id.jpg"
