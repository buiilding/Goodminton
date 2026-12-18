#!/bin/sh
set -eu
node scripts/record.js --video
ffmpeg -loglevel error -y -framerate 125/4 -start_number 1 -i output/playwright/stroke/%04d.png -frames:v 300 -pix_fmt yuv420p -c:v libx264 -crf 17 -movflags +faststart output/overhead.mp4
